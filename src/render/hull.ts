// Merges procedural parts into one geometry per material (design 4.7: <=150 draw calls, 10-25 meshes per ship before).
// A part belongs to a paint zone (one-hot vertex colour, resolved to faction colours by the hull material) or is a light
// (kind and blink phase attributes, drawn by the unlit light material). UVs are box-projected so panel detail has a constant world size.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export enum Zone { Paint = 0, Secondary = 1, Dark = 2 }
export enum LightKind { Faction = 0, Port = 1, Starboard = 2, Strobe = 3, Glass = 4, Engine = 5 }

const ONE_HOT: number[][] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export class PartBuilder {
  private body: THREE.BufferGeometry[] = [];
  private lit: THREE.BufferGeometry[] = [];

  private prep(g: THREE.BufferGeometry, x: number, y: number, z: number, keepUv: boolean): THREE.BufferGeometry {
    const c = g.index ? g.toNonIndexed() : g;
    if (c !== g) g.dispose();
    c.translate(x, y, z);
    for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal' && !(keepUv && k === 'uv')) c.deleteAttribute(k);
    return c;
  }
  /** Add a solid part. The geometry is consumed. */
  part(zone: Zone, g: THREE.BufferGeometry, x = 0, y = 0, z = 0) {
    const c = this.prep(g, x, y, z, false), n = c.attributes.position.count, col = new Float32Array(n * 3), oh = ONE_HOT[zone];
    for (let i = 0; i < n; i++) col.set(oh, i * 3);
    c.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.body.push(c);
  }
  /** Add a part and its mirror image across the XY plane (z -> -z). */
  pair(zone: Zone, g: THREE.BufferGeometry, x: number, y: number, z: number) {
    const m = g.clone(); m.scale(1, 1, -1);
    // mirroring reverses the winding; swap two vertices per triangle to restore outward faces
    const idx = m.index; if (idx) for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 2)); idx.setX(i + 2, a); }
    else { const p = m.attributes.position; for (let i = 0; i < p.count; i += 3) { const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i); p.setXYZ(i, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, ax, ay, az); } }
    m.computeVertexNormals();
    this.part(zone, g, x, y, z); this.part(zone, m, x, y, -z);
  }
  /** Add an emissive part. phase < 0 is steady, otherwise it blinks offset by phase (0..1). */
  light(kind: LightKind, g: THREE.BufferGeometry, x: number, y: number, z: number, phase = -1) {
    const c = this.prep(g, x, y, z, false), n = c.attributes.position.count;
    c.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
    c.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(n).fill(phase), 1));
    this.lit.push(c);
  }
  /** Bounding box of the solid parts so far, for placing lights on the hull. */
  bounds(): THREE.Box3 { const b = new THREE.Box3(); for (const g of this.body) { g.computeBoundingBox(); b.union(g.boundingBox!); } return b; }

  build(uvScale: number): { body: THREE.BufferGeometry; lights: THREE.BufferGeometry | null } {
    const body = mergeGeometries(this.body, false)!;
    boxProjectUVs(body, uvScale);
    const lights = this.lit.length ? mergeGeometries(this.lit, false) : null;
    for (const g of this.body) g.dispose(); for (const g of this.lit) g.dispose();
    this.body = []; this.lit = [];
    return { body, lights };
  }
}

/** Pure-ish: writes a `uv` attribute by projecting along each vertex's dominant normal axis. */
export function boxProjectUVs(g: THREE.BufferGeometry, scale: number) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
