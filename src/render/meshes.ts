// Procedural 3D models and textures. No art assets: every ship, station and world is built from parameters.
import * as THREE from 'three';
import { shipLength } from '../sim/game/arena';
import { ShipDef } from '../content/tables';
import { keep } from './dispose';
import { hullMaterials } from './materials';
import { RNG, makeNoise, TAU } from '../core/util';
import { buildShip, ShipGeom as GrammarGeom, LOD_FROM_SIZE_CLASS } from './shipGrammar';
import { Fit, NO_FIT, fitOf, fitKey } from './shipFit';
import { stationGeometry } from './stationGen';

/** A ship's merged geometry plus, for capital ships (ISL-146), the far-away level of detail drawn past LOD_DISTANCE lengths. */
export interface ShipGeom extends GrammarGeom { lod?: { body: THREE.BufferGeometry; lights: THREE.BufferGeometry | null } }
/** Distance, in hull lengths, past which a capital ship switches to its far mesh. */
export const LOD_DISTANCE = 14;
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

/** Per-system cache of merged ship geometry, keyed by hull, style faction and visible fit. dispose() frees it all when the system is left. */
export class ShipKit {
  private geo = new Map<string, ShipGeom>();
  get(def: ShipDef, faction?: string, mods?: readonly string[]): ShipGeom {
    const fit = fitOf(mods), key = `${def.id}|${def.faction ?? faction ?? ''}|${fitKey(fit)}`;
    let g = this.geo.get(key);
    if (!g) { g = shipGeometry(def, faction, fit); this.geo.set(key, g); }
    return g;
  }
  get size() { return this.geo.size; }
  dispose() { for (const g of this.geo.values()) { g.body.dispose(); g.lights?.dispose(); g.lod?.body.dispose(); g.lod?.lights?.dispose(); } this.geo.clear(); }
}

/** Merged ship geometry for a hull: faction style and fitted modules shape it, the livery colours do not. Owned by a ShipKit. Capital ships also get their far mesh. */
export function shipGeometry(def: ShipDef, faction?: string, fit: Fit = NO_FIT): ShipGeom {
  const { geom } = buildShip(def, faction, fit);
  const out: ShipGeom = { ...geom, body: keep(geom.body), lights: geom.lights ? keep(geom.lights) : null };
  if (def.sizeClass >= LOD_FROM_SIZE_CLASS) { const far = buildShip(def, faction, fit, 1).geom; out.lod = { body: keep(far.body), lights: far.lights ? keep(far.lights) : null }; }
  return out;
}

/**
 * A ship as a group of two meshes (hull, lights). The geometry is shared with the kit and never disposed with the ship.
 * A capital ship's group holds a THREE.LOD instead: the full meshes up close, the far meshes beyond LOD_DISTANCE lengths (ISL-146).
 */
export function shipMesh(def: ShipDef, faction: string, kit: ShipKit, lit = true, mods?: readonly string[]): THREE.Group {
  const g = kit.get(def, faction, mods), mats = hullMaterials(faction), grp = new THREE.Group();
  const level = (body: THREE.BufferGeometry, lights: THREE.BufferGeometry | null) => {
    const lv = new THREE.Group(); lv.add(new THREE.Mesh(body, mats.body)); if (lit && lights) lv.add(new THREE.Mesh(lights, mats.lights)); return lv;
  };
  if (g.lod) { const lod = new THREE.LOD(); lod.addLevel(level(g.body, g.lights), 0); lod.addLevel(level(g.lod.body, g.lod.lights), g.len * LOD_DISTANCE); grp.add(lod); }
  else { grp.add(new THREE.Mesh(g.body, mats.body)); if (lit && g.lights) grp.add(new THREE.Mesh(g.lights, mats.lights)); }
  grp.userData.len = g.len; grp.userData.engines = g.engines; grp.userData.fit = mods ? fitKey(fitOf(mods)) : '-';
  grp.rotation.order = 'YXZ';
  return grp;
}

export function stationMesh(type: string, color: number, radius: number, faction = 'independent', seed = 0): THREE.Group {
  const g = new THREE.Group();
  const spin = new THREE.Group(); g.add(spin);
  const { body, lights } = stationGeometry(type, faction, radius, seed);
  const mats = hullMaterials(faction);
  spin.add(new THREE.Mesh(body, mats.body));
  if (lights) spin.add(new THREE.Mesh(lights, mats.lights));
  const beacon = glowSprite(color, radius * 0.9, 0.9); beacon.position.y = radius * 0.6; g.add(beacon);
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
