// Procedural 3D models and textures. No art assets: every ship, station and world is built from parameters.
import * as THREE from 'three';
import { shipLength } from '../sim/game/arena';
import { ShipDef } from '../content/tables';
import { keep } from './dispose';
import { PartBuilder, Zone, LightKind } from './hull';
import { hullMaterials } from './materials';
import { RNG, makeNoise, hashStr, lerp, TAU } from '../core/util';

const texCache = new Map<string, THREE.Texture>();

export function glowTexture(): THREE.Texture {
  const hit = texCache.get('glow'); if (hit) return hit;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.55)'); grd.addColorStop(0.6, 'rgba(255,255,255,0.12)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = keep(new THREE.CanvasTexture(c)); texCache.set('glow', t); return t;
}

export function glowSprite(color: number, size: number, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }));
  s.scale.set(size, size, 1); return s;
}

/** A box that narrows toward the nose (+X). The basic hull building block. */
function taperBox(len: number, w: number, h: number, noseTaper: number, tailTaper = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(len, h, w, 5, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) / len + 0.5;
    const k = t > 0.5 ? lerp(1, noseTaper, Math.pow((t - 0.5) * 2, 1.4)) : lerp(tailTaper, 1, t * 2);
    p.setY(i, p.getY(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals(); return g;
}
/** A swept wing lying in the XZ plane, extending to +Z. */
function wing(span: number, chord: number, sweep: number, thick: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(chord, thick, span, 1, 1, 3);
  g.translate(0, 0, span / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) / span;
    p.setX(i, p.getX(i) * lerp(1, 0.45, z) - z * sweep);
    p.setY(i, p.getY(i) * lerp(1, 0.4, z));
  }
  g.computeVertexNormals(); return g;
}



/** Merged ship geometry for a hull: faction-independent, so ships of one hull share it. Owned by a ShipKit. */
export interface ShipGeom { body: THREE.BufferGeometry; lights: THREE.BufferGeometry | null; engines: number[][]; len: number; }

export function shipGeometry(def: ShipDef): ShipGeom {
  const r = new RNG(hashStr(def.id));
  const L = shipLength(def);
  const pb = new PartBuilder();
  const P = (z: Zone, g: THREE.BufferGeometry, x = 0, y = 0, zz = 0) => pb.part(z, g, x, y, zz);
  const engines: number[][] = [];
  const s = def.shape;
  if (s === 'dart') {
    P(Zone.Paint, taperBox(L, L * 0.2, L * 0.13, 0.08, 0.7));
    pb.pair(Zone.Paint, wing(L * 0.42, L * 0.5, L * 0.3, L * 0.035), -L * 0.12, 0, L * 0.07);
    P(Zone.Secondary, taperBox(L * 0.5, L * 0.07, L * 0.07, 0.3), -L * 0.05, L * 0.07, 0);
    engines.push([-L * 0.5, 0, L * 0.06], [-L * 0.5, 0, -L * 0.06]);
  } else if (s === 'wedge') {
    P(Zone.Paint, taperBox(L, L * 0.46, L * 0.14, 0.12, 0.85));
    P(Zone.Dark, taperBox(L * 0.45, L * 0.2, L * 0.1, 0.4, 0.8), -L * 0.12, L * 0.1, 0);
    pb.pair(Zone.Secondary, wing(L * 0.22, L * 0.4, L * 0.16, L * 0.04), -L * 0.25, 0, L * 0.2);
    engines.push([-L * 0.5, 0, L * 0.14], [-L * 0.5, 0, -L * 0.14], [-L * 0.5, 0, 0]);
  } else if (s === 'box') {
    P(Zone.Paint, taperBox(L, L * 0.32, L * 0.22, 0.6, 0.95));
    P(Zone.Secondary, taperBox(L * 0.2, L * 0.24, L * 0.12, 0.6), L * 0.3, L * 0.14, 0);
    const n = def.size + 1;
    for (let i = 0; i < n; i++) pb.pair(Zone.Dark, new THREE.BoxGeometry(L * 0.5 / n, L * 0.2, L * 0.1), -L * 0.35 + i * (L * 0.62 / n), 0, L * 0.2);
    engines.push([-L * 0.5, 0, L * 0.09], [-L * 0.5, 0, -L * 0.09]);
  } else if (s === 'twin') {
    pb.pair(Zone.Paint, taperBox(L, L * 0.16, L * 0.16, 0.3, 0.8), 0, 0, L * 0.2);
    P(Zone.Dark, new THREE.BoxGeometry(L * 0.4, L * 0.07, L * 0.36), -L * 0.05, 0, 0);
    P(Zone.Secondary, taperBox(L * 0.36, L * 0.14, L * 0.12, 0.35), L * 0.1, L * 0.06, 0);
    engines.push([-L * 0.5, 0, L * 0.2], [-L * 0.5, 0, -L * 0.2]);
  } else if (s === 'saucer') {
    P(Zone.Paint, new THREE.CylinderGeometry(L * 0.36, L * 0.44, L * 0.1, 14), L * 0.08, 0, 0);
    pb.light(LightKind.Glass, new THREE.SphereGeometry(L * 0.16, 12, 8, 0, TAU, 0, Math.PI / 2), L * 0.08, L * 0.04, 0);
    P(Zone.Secondary, taperBox(L * 0.5, L * 0.16, L * 0.09, 1, 0.7), -L * 0.3, 0, 0);
    engines.push([-L * 0.55, 0, 0]);
  } else if (s === 'ring') {
    P(Zone.Paint, taperBox(L, L * 0.12, L * 0.12, 0.15, 0.7));
    const tor = new THREE.TorusGeometry(L * 0.26, L * 0.035, 6, 20); tor.rotateY(Math.PI / 2);
    P(Zone.Secondary, tor, -L * 0.08, 0, 0);
    pb.pair(Zone.Dark, new THREE.BoxGeometry(L * 0.05, L * 0.03, L * 0.26), -L * 0.08, 0, L * 0.13);
    engines.push([-L * 0.5, 0, 0]);
  } else { // spine: long keel with blocks, used for capital ships
    P(Zone.Paint, taperBox(L, L * 0.13, L * 0.11, 0.35, 0.9));
    P(Zone.Paint, taperBox(L * 0.3, L * 0.26, L * 0.15, 0.3, 0.9), L * 0.3, 0, 0);
    P(Zone.Dark, taperBox(L * 0.34, L * 0.34, L * 0.18, 0.8, 0.9), -L * 0.3, 0, 0);
    P(Zone.Secondary, new THREE.BoxGeometry(L * 0.12, L * 0.1, L * 0.1), -L * 0.05, L * 0.1, 0);
    pb.pair(Zone.Secondary, wing(L * 0.18, L * 0.3, L * 0.1, L * 0.03), L * 0.05, 0, L * 0.06);
    engines.push([-L * 0.48, 0, L * 0.11], [-L * 0.48, 0, -L * 0.11], [-L * 0.48, L * 0.03, 0]);
  }
  if (s !== 'saucer') pb.light(LightKind.Glass, taperBox(L * 0.14, L * 0.07, L * 0.05, 0.3, 0.6), L * (s === 'box' ? 0.36 : 0.18), L * (s === 'box' ? 0.2 : 0.075), 0);
  // Greebles break up large hulls
  for (let i = 0; i < def.size * 3; i++) P(Zone.Dark, new THREE.BoxGeometry(L * r.range(0.03, 0.08), L * 0.03, L * r.range(0.03, 0.08)), L * r.range(-0.35, 0.25), L * 0.07, L * r.range(-0.08, 0.08));
  // Lights: nozzle cores, nav lights on the extremities (red to port, green to starboard), a white strobe, and faction-coloured running lights.
  const bb = pb.bounds(), nl = L * 0.018;
  for (const e of engines) pb.light(LightKind.Engine, new THREE.BoxGeometry(L * 0.025, L * 0.04, L * 0.04), e[0] - L * 0.005, e[1], e[2]);
  const wz = Math.max(bb.max.z, L * 0.08);
  pb.light(LightKind.Port, new THREE.BoxGeometry(nl, nl, nl), bb.min.x * 0.15, 0, wz, r.next());
  pb.light(LightKind.Starboard, new THREE.BoxGeometry(nl, nl, nl), bb.min.x * 0.15, 0, -wz, r.next());
  pb.light(LightKind.Strobe, new THREE.BoxGeometry(nl, nl, nl), bb.min.x * 0.8, bb.max.y + nl, 0, r.next());
  for (let i = 0; i < def.size; i++) {
    const x = L * (0.25 - i * 0.22), y = bb.max.y * 0.6;
    pb.light(LightKind.Faction, new THREE.BoxGeometry(L * 0.07, nl * 0.6, nl * 0.6), x, y, wz * 0.35, -1);
    pb.light(LightKind.Faction, new THREE.BoxGeometry(L * 0.07, nl * 0.6, nl * 0.6), x, y, -wz * 0.35, -1);
  }
  if (def.size >= 3) { pb.light(LightKind.Strobe, new THREE.BoxGeometry(nl, nl, nl), L * 0.45, 0, 0, r.next()); pb.light(LightKind.Port, new THREE.BoxGeometry(nl, nl, nl), -L * 0.2, bb.max.y, wz * 0.4, r.next()); }
  const { body, lights } = pb.build(1 / (L * 0.34));
  return { body: keep(body), lights: lights ? keep(lights) : null, engines, len: L };
}

/** Per-system cache of merged ship geometry. dispose() frees it all when the system is left. */
export class ShipKit {
  private geo = new Map<string, ShipGeom>();
  get(def: ShipDef): ShipGeom { let g = this.geo.get(def.id); if (!g) { g = shipGeometry(def); this.geo.set(def.id, g); } return g; }
  get size() { return this.geo.size; }
  dispose() { for (const g of this.geo.values()) { g.body.dispose(); g.lights?.dispose(); } this.geo.clear(); }
}

/** A ship as a group of two meshes (hull, lights). The geometry is shared with the kit and never disposed with the ship. */
export function shipMesh(def: ShipDef, faction: string, kit: ShipKit, lit = true): THREE.Group {
  const g = kit.get(def), mats = hullMaterials(faction), grp = new THREE.Group();
  grp.add(new THREE.Mesh(g.body, mats.body));
  if (lit && g.lights) grp.add(new THREE.Mesh(g.lights, mats.lights));
  grp.userData.len = g.len; grp.userData.engines = g.engines;
  grp.rotation.order = 'YXZ';
  return grp;
}

export function stationMesh(type: string, color: number, radius: number, faction = 'independent'): THREE.Group {
  const g = new THREE.Group();
  const pb = new PartBuilder();
  const R = radius;
  const spin = new THREE.Group(); g.add(spin);
  const rot = (geo: THREE.BufferGeometry, rx = 0, ry = 0) => { geo.rotateX(rx); geo.rotateY(ry); return geo; };
  pb.part(Zone.Paint, new THREE.CylinderGeometry(R * 0.22, R * 0.22, R * 0.7, 10));
  if (type === 'tradehub' || type === 'habitat' || type === 'research') {
    const n = type === 'habitat' ? 2 : 1;
    for (let i = 0; i < n; i++) pb.part(i ? Zone.Dark : Zone.Paint, rot(new THREE.TorusGeometry(R * (0.85 - i * 0.3), R * 0.09, 8, 28), Math.PI / 2), 0, i * R * 0.2, 0);
    for (let i = 0; i < 4; i++) pb.part(Zone.Dark, rot(new THREE.BoxGeometry(R * 1.7, R * 0.05, R * 0.05), 0, i * Math.PI / 4));
    pb.light(LightKind.Faction, rot(new THREE.TorusGeometry(R * 0.85, R * 0.02, 4, 28), Math.PI / 2), 0, R * 0.1, 0);
    if (type === 'research') pb.part(Zone.Secondary, rot(new THREE.SphereGeometry(R * 0.35, 12, 6, 0, TAU, 0, Math.PI / 2.5), Math.PI), 0, R * 0.5, 0);
  } else if (type === 'shipyard' || type === 'military') {
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      pb.part(type === 'military' ? Zone.Dark : Zone.Paint, rot(new THREE.BoxGeometry(R * 1.1, R * 0.1, R * 0.14), 0, -a), Math.cos(a) * R * 0.6, 0, Math.sin(a) * R * 0.6);
      pb.part(Zone.Secondary, rot(new THREE.BoxGeometry(R * 0.2, R * 0.3, R * 0.5), 0, -a), Math.cos(a) * R * 1.1, 0, Math.sin(a) * R * 1.1);
      pb.light(LightKind.Strobe, new THREE.BoxGeometry(R * 0.04, R * 0.04, R * 0.04), Math.cos(a) * R * 1.22, R * 0.18, Math.sin(a) * R * 1.22, i / 4);
    }
    pb.part(Zone.Paint, new THREE.CylinderGeometry(R * 0.4, R * 0.3, R * 0.2, 8), 0, R * 0.35, 0);
  } else if (type === 'pirate') {
    pb.part(Zone.Dark, asteroidGeometry(R * 0.7, 91));
    for (let i = 0; i < 5; i++) pb.part(i % 2 ? Zone.Secondary : Zone.Dark, rot(new THREE.BoxGeometry(R * 0.5, R * 0.12, R * 0.16), 0, -i * 1.3), Math.cos(i * 1.3) * R * 0.75, Math.sin(i * 2.1) * R * 0.15, Math.sin(i * 1.3) * R * 0.75);
    pb.light(LightKind.Port, new THREE.BoxGeometry(R * 0.05, R * 0.05, R * 0.05), R * 0.5, R * 0.4, 0, 0.3);
  } else { // industrial: refinery, fuel depot, mining station
    for (let i = 0; i < 6; i++) pb.part(i % 3 === 0 ? Zone.Secondary : Zone.Paint, new THREE.CylinderGeometry(R * 0.16, R * 0.16, R * 0.5, 8), Math.cos(i * Math.PI / 3) * R * 0.55, 0, Math.sin(i * Math.PI / 3) * R * 0.55);
    pb.part(Zone.Dark, rot(new THREE.TorusGeometry(R * 0.55, R * 0.03, 4, 6), Math.PI / 2));
  }
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; pb.light(LightKind.Faction, new THREE.BoxGeometry(R * 0.06, R * 0.06, R * 0.06), Math.cos(a) * R * 0.3, R * 0.38, Math.sin(a) * R * 0.3, i / 4); }
  const { body, lights } = pb.build(1 / (R * 0.9));
  const mats = hullMaterials(faction);
  spin.add(new THREE.Mesh(body, mats.body));
  if (lights) spin.add(new THREE.Mesh(lights, mats.lights));
  const beacon = glowSprite(color, R * 0.9, 0.9); beacon.position.y = R * 0.6; g.add(beacon);
  g.userData.spin = spin;
  return g;
}

export function asteroidGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, 1);
  const n = makeNoise(seed); const p = g.attributes.position;
  // Icosahedron geometry is non-indexed; displace by direction so shared corners stay joined.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.62 + 0.75 * n((x / radius + 2) * 1.3, (y / radius + 2) * 1.3 + (z / radius) * 0.9, 2, 64);
    p.setXYZ(i, x * k, y * k * 0.8, z * k);
  }
  g.computeVertexNormals(); return g;
}

export const ROID_COLORS: Record<string, number> = { rock: 0x7b7167, metal: 0x9a8f86, ice: 0xbcd9e6, crystal: 0x8f7fd0 };

export { planetMesh } from './planet';

export function starMesh(radius: number, color: number): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45) })));
  g.add(glowSprite(color, radius * 7, 0.9));
  g.add(glowSprite(0xffffff, radius * 3.4, 0.7));
  return g;
}

export function starfield(seed: number): THREE.Points {
  const r = new RNG(seed); const n = 2600; const pos = new Float32Array(n * 3); const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = r.range(-1, 1), th = r.range(0, TAU), s = Math.sqrt(1 - u * u);
    pos[i * 3] = s * Math.cos(th) * 900; pos[i * 3 + 1] = u * 900; pos[i * 3 + 2] = s * Math.sin(th) * 900;
    const b = r.range(0.35, 1), tint = r.next();
    col[i * 3] = b * (tint < 0.2 ? 1 : 0.85); col[i * 3 + 1] = b * 0.9; col[i * 3 + 2] = b * (tint > 0.75 ? 1 : 0.85);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, depthWrite: false, depthTest: false }));
  pts.renderOrder = -10; pts.frustumCulled = false;
  return pts;
}

export { shipLength };
