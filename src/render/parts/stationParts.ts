// Reusable station parts (ISL-53, addendum B2). The station generator composes these by type and faction; player-built stations
// (B5, M6) assemble the same parts from the modules the player places. Stations spin about Y; R is the station radius.
import * as THREE from 'three';
import { PartBuilder, Zone, LightKind } from '../hull';
import { RNG, TAU } from '../../core/util';
import type { FactionStyle } from '../factionStyle';
import { box, rod, ring, spoke, disc, taperBox } from './primitives';

export interface StationCtx { pb: PartBuilder; R: number; r: RNG; style: FactionStyle; tags: string[] }

const ringSegs = (c: StationCtx) => c.style.cross === 'round' ? 28 : c.style.cross === 'angular' ? 8 : 12;
const tag = (c: StationCtx, t: string) => { c.tags.push(t); };

/** The central spindle every station hangs from. */
export function core(c: StationCtx, h = 0.7, r = 0.22, zone = Zone.Paint) {
  const { pb, R } = c; tag(c, 'core');
  pb.part(zone, new THREE.CylinderGeometry(R * r, R * r, R * h, c.style.cross === 'round' ? 12 : 8));
  pb.part(Zone.Dark, new THREE.CylinderGeometry(R * r * 0.6, R * r * 0.6, R * (h + 0.3), 6));
}

/** A hab or structural ring with a faction running-light band and spokes down to the core. */
export function habRing(c: StationCtx, radius = 0.85, y = 0, thick = 0.09, spokes = 4, zone = Zone.Paint) {
  const { pb, R } = c; tag(c, `ring${spokes}`);
  pb.part(zone, ring(R * radius, R * thick, ringSegs(c), 6), 0, y * R, 0);
  pb.light(LightKind.Faction, ring(R * radius, R * thick * 0.25, ringSegs(c), 4), 0, y * R + R * thick * 0.9, 0);
  for (let i = 0; i < spokes; i++) pb.part(Zone.Dark, spoke(R * radius, R * 0.05, i * TAU / spokes + TAU / (spokes * 2)), 0, y * R, 0);
}

/** Docking arms: a boom out from the core ending in a bay clamp and a strobe. */
export function dockArms(c: StationCtx, n: number, reach = 1.1, y = 0, zone = Zone.Secondary) {
  const { pb, R } = c; tag(c, `arms${n}`);
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n + 0.3;
    pb.part(Zone.Dark, new THREE.BoxGeometry(R * reach * 0.8, R * 0.08, R * 0.12).rotateY(-a), Math.cos(a) * R * reach * 0.4, y * R, Math.sin(a) * R * reach * 0.4);
    pb.part(zone, new THREE.BoxGeometry(R * 0.22, R * 0.3, R * 0.5).rotateY(-a), Math.cos(a) * R * reach, y * R, Math.sin(a) * R * reach);
    pb.light(LightKind.Strobe, box(R * 0.04, R * 0.04, R * 0.04), Math.cos(a) * R * (reach + 0.12), y * R + R * 0.18, Math.sin(a) * R * (reach + 0.12), i / n);
  }
}

/** A cluster of storage tanks around the core: cylinders (cross: angular) or domes of icosahedra. */
export function tankFarm(c: StationCtx, n: number, radius = 0.55, spherical = false) {
  const { pb, R, r } = c; tag(c, spherical ? `spheres${n}` : `tanks${n}`);
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n, x = Math.cos(a) * R * radius, z = Math.sin(a) * R * radius, zone = i % 3 === 0 ? Zone.Secondary : Zone.Paint;
    if (spherical) pb.part(zone, new THREE.IcosahedronGeometry(R * 0.17, 1), x, 0, z);
    else pb.part(zone, new THREE.CylinderGeometry(R * 0.15, R * 0.15, R * r.range(0.4, 0.62), 8), x, 0, z);
  }
  pb.part(Zone.Dark, ring(R * radius, R * 0.025, 12, 4));
}

/** Smelter stacks with a glowing throat. */
export function smelterStacks(c: StationCtx, n: number) {
  const { pb, R } = c; tag(c, `stacks${n}`);
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n + 0.5, x = Math.cos(a) * R * 0.32, z = Math.sin(a) * R * 0.32;
    pb.part(Zone.Dark, new THREE.CylinderGeometry(R * 0.035, R * 0.05, R * 0.55, 6), x, R * 0.45, z);
    pb.light(LightKind.Engine, box(R * 0.05, R * 0.02, R * 0.05), x, R * 0.74, z);
  }
}

/** Two gantry beams with ribs and a half-built hull between them. */
export function drydock(c: StationCtx) {
  const { pb, R } = c; tag(c, 'drydock');
  for (const s of [-1, 1]) {
    pb.part(Zone.Dark, box(R * 1.5, R * 0.08, R * 0.08), 0, R * 0.25, s * R * 0.32);
    pb.part(Zone.Dark, box(R * 1.5, R * 0.08, R * 0.08), 0, -R * 0.25, s * R * 0.32);
    for (let i = 0; i < 5; i++) pb.part(Zone.Secondary, box(R * 0.05, R * 0.58, R * 0.05), (i - 2) * R * 0.32, 0, s * R * 0.32);
  }
  pb.part(Zone.Paint, taperBox(R * 1.1, R * 0.34, R * 0.2, 0.3, 0.8), R * 0.1, 0, 0);
  pb.light(LightKind.Faction, box(R * 0.9, R * 0.02, R * 0.02), R * 0.1, R * 0.12, R * 0.17);
}

/** Armoured turret nests on the rim. */
export function turretNests(c: StationCtx, n: number, radius = 0.9) {
  const { pb, R } = c; tag(c, `nests${n}`);
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n, x = Math.cos(a) * R * radius, z = Math.sin(a) * R * radius;
    pb.part(Zone.Dark, disc(R * 0.09, R * 0.06, 8), x, R * 0.1, z);
    pb.part(Zone.Dark, rod(R * 0.2, R * 0.014, 6).rotateY(-a), x + Math.cos(a) * R * 0.1, R * 0.15, z + Math.sin(a) * R * 0.1);
    pb.part(Zone.Dark, rod(R * 0.2, R * 0.014, 6).rotateY(-a), x + Math.cos(a) * R * 0.1 - Math.sin(a) * R * 0.03, R * 0.15, z + Math.sin(a) * R * 0.1 + Math.cos(a) * R * 0.03);
  }
}

/** Sensor dishes on masts. */
export function dishArray(c: StationCtx, n: number) {
  const { pb, R } = c; tag(c, `dishes${n}`);
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n, x = Math.cos(a) * R * 0.45, z = Math.sin(a) * R * 0.45;
    pb.part(Zone.Dark, rod(R * 0.5, R * 0.015, 4).rotateZ(Math.PI / 2), x, R * 0.35, z);
    pb.part(Zone.Secondary, new THREE.SphereGeometry(R * 0.16, 10, 5, 0, TAU, 0, Math.PI / 2.4).rotateX(Math.PI), x, R * 0.62, z);
  }
}

/** Solar wings out of the core's sides. */
export function solarWings(c: StationCtx, span = 1) {
  const { pb, R } = c; tag(c, 'solar');
  for (const s of [-1, 1]) pb.part(Zone.Secondary, box(R * 0.5, R * 0.015, R * 0.7 * span), 0, -R * 0.38, s * R * (0.5 + 0.35 * span));
}

/** A tower with a lit observation deck. */
export function tower(c: StationCtx, h = 0.5) {
  const { pb, R } = c; tag(c, 'tower');
  pb.part(Zone.Paint, new THREE.CylinderGeometry(R * 0.06, R * 0.1, R * h, 6), 0, R * (0.35 + h / 2), 0);
  pb.part(Zone.Secondary, new THREE.CylinderGeometry(R * 0.14, R * 0.09, R * 0.1, 8), 0, R * (0.38 + h), 0);
  pb.light(LightKind.Glass, new THREE.CylinderGeometry(R * 0.145, R * 0.145, R * 0.03, 8), 0, R * (0.38 + h), 0);
}

/** A ragged rock core with welded plates and a mast: pirate dens and mining stations. */
export function rockCore(c: StationCtx, size = 0.7) {
  const { pb, R, r } = c; tag(c, 'rock');
  const g = new THREE.IcosahedronGeometry(R * size, 1), p = g.attributes.position, dir = new Map<string, number>();
  for (let i = 0; i < p.count; i++) { // displace by direction so shared corners stay joined
    const key = `${Math.round(p.getX(i) * 50)},${Math.round(p.getY(i) * 50)},${Math.round(p.getZ(i) * 50)}`;
    let k = dir.get(key); if (k === undefined) { k = r.range(0.7, 1.15); dir.set(key, k); }
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k);
  }
  g.computeVertexNormals(); pb.part(Zone.Dark, g);
}

/** Scrap plates, containers and antennas welded on: pirate dens. */
export function scrapPlates(c: StationCtx, n: number) {
  const { pb, R, r } = c; tag(c, `scrap${n}`);
  for (let i = 0; i < n; i++) {
    const a = i * 1.3 + r.range(-0.2, 0.2), d = R * r.range(0.6, 0.85);
    pb.part(i % 2 ? Zone.Secondary : Zone.Dark, new THREE.BoxGeometry(R * r.range(0.3, 0.55), R * 0.12, R * r.range(0.12, 0.2)).rotateY(-a), Math.cos(a) * d, Math.sin(i * 2.1) * R * 0.15, Math.sin(a) * d);
  }
  pb.part(Zone.Dark, rod(R * 0.6, R * 0.012, 4).rotateZ(Math.PI / 2), R * 0.1, R * 0.6, 0);
  pb.light(LightKind.Port, box(R * 0.05, R * 0.05, R * 0.05), R * 0.1, R * 0.92, 0, 0.3);
}

/** A ring of hab modules (cylinders) instead of a continuous ring. */
export function habModules(c: StationCtx, n: number, radius = 0.7) {
  const { pb, R } = c; tag(c, `habmods${n}`);
  for (let i = 0; i < n; i++) { const a = i * TAU / n; pb.part(i % 2 ? Zone.Secondary : Zone.Paint, new THREE.CylinderGeometry(R * 0.1, R * 0.1, R * 0.32, 8).rotateX(Math.PI / 2).rotateY(-a + Math.PI / 2), Math.cos(a) * R * radius, 0, Math.sin(a) * R * radius); }
  for (let i = 0; i < n; i += 2) pb.part(Zone.Dark, spoke(R * radius, R * 0.04, i * TAU / n));
}

/** A faction crest: the faction's decal drawn on the core cap. */
export function crest(c: StationCtx) {
  const { pb, R, style } = c, y = R * 0.352, t = R * 0.01; tag(c, `crest-${style.decal}`);
  pb.part(Zone.Secondary, box(R * 0.3, t, R * 0.05), 0, y, 0);
  if (style.decal !== 'stripe') pb.part(Zone.Secondary, box(R * 0.05, t, R * 0.3), 0, y, 0);
}
