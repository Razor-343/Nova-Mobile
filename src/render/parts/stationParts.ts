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

// ---------------------------------------------------------------- module parts (ISL-120 player stations)
// Drawn in a slot's own frame: origin at the slot, +X pointing away from the hub, Y up. playerStation.ts places, scales and
// rotates them (a radial truss back to the hub is its job, not theirs). `level` adds visible extras on upgradeable modules.

/** A reactor sphere with radiator fins and a glowing containment band. */
export function reactorPod(c: StationCtx) {
  const { pb, R } = c; tag(c, 'reactor');
  pb.part(Zone.Secondary, new THREE.IcosahedronGeometry(R * 0.14, 1));
  pb.light(LightKind.Engine, ring(R * 0.145, R * 0.014, 16, 4), 0, 0, 0);
  pb.pair(Zone.Dark, box(R * 0.22, R * 0.012, R * 0.14), R * 0.05, 0, R * 0.2);
  pb.pair(Zone.Dark, box(R * 0.24, R * 0.3, R * 0.01), R * 0.05, 0, R * 0.2);
}

/** A bundle of three upright storage tanks with a band round them. */
export function tankBundle(c: StationCtx) {
  const { pb, R } = c; tag(c, 'tanks');
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3;
    pb.part(i ? Zone.Paint : Zone.Secondary, new THREE.CylinderGeometry(R * 0.075, R * 0.075, R * 0.38, 10), Math.cos(a) * R * 0.08, 0, Math.sin(a) * R * 0.08);
  }
  pb.part(Zone.Dark, ring(R * 0.16, R * 0.016, 12, 4));
}

/** A factory block with ribs and a stack per level, throats glowing. */
export function factoryBlock(c: StationCtx, level = 1) {
  const { pb, R } = c; tag(c, `factory${level}`);
  pb.part(Zone.Paint, box(R * 0.34, R * 0.18, R * 0.26));
  for (let i = -1; i <= 1; i++) pb.part(Zone.Dark, box(R * 0.03, R * 0.2, R * 0.28), i * R * 0.11, 0, 0);
  pb.light(LightKind.Glass, box(R * 0.3, R * 0.025, R * 0.005), 0, R * 0.03, R * 0.131);
  for (let i = 0; i < 1 + level; i++) {
    const x = (i - level / 2) * R * 0.1;
    pb.part(Zone.Dark, new THREE.CylinderGeometry(R * 0.025, R * 0.035, R * 0.24, 6), x, R * 0.2, -R * 0.06);
    pb.light(LightKind.Engine, box(R * 0.04, R * 0.015, R * 0.04), x, R * 0.325, -R * 0.06);
  }
}

/** A gun turret: a ring mount with twin barrels pointing outward and a red running light. */
export function turretMount(c: StationCtx) {
  const { pb, R } = c; tag(c, 'turret');
  pb.part(Zone.Dark, disc(R * 0.1, R * 0.06, 8));
  pb.part(Zone.Secondary, box(R * 0.12, R * 0.07, R * 0.1), 0, R * 0.06, 0);
  pb.pair(Zone.Dark, rod(R * 0.24, R * 0.016, 6), R * 0.16, R * 0.07, R * 0.03);
  pb.light(LightKind.Port, box(R * 0.03, R * 0.03, R * 0.03), -R * 0.04, R * 0.12, 0, 0.5);
}

/** A sensor dish on a mast, facing out and up, with a lit feed. */
export function dishMast(c: StationCtx) {
  const { pb, R } = c; tag(c, 'dish');
  pb.part(Zone.Dark, new THREE.CylinderGeometry(R * 0.015, R * 0.02, R * 0.36, 5), 0, R * 0.12, 0);
  pb.part(Zone.Secondary, new THREE.SphereGeometry(R * 0.17, 12, 5, 0, TAU, 0, Math.PI / 2.4).rotateX(Math.PI).rotateZ(-0.6), R * 0.04, R * 0.36, 0);
  pb.light(LightKind.Glass, box(R * 0.03, R * 0.03, R * 0.03), R * 0.12, R * 0.42, 0);
}

/** The market: a spire on the hub with a lit trading deck and a ring of shop windows. */
export function marketSpire(c: StationCtx) {
  const { pb, R } = c; tower(c, 0.42); tag(c, 'market');
  pb.part(Zone.Secondary, new THREE.CylinderGeometry(R * 0.3, R * 0.3, R * 0.05, 16), 0, R * 0.3, 0);
  pb.light(LightKind.Glass, ring(R * 0.3, R * 0.012, 24, 4), 0, R * 0.3, 0);
  for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + TAU / 8; pb.light(LightKind.Faction, box(R * 0.05, R * 0.08, R * 0.005).rotateY(-a + Math.PI / 2), Math.cos(a) * R * 0.11, R * 0.52, Math.sin(a) * R * 0.11); }
}

/** A mining rig: a boom ending in a drill head (cone pointing out) per level, the bit glowing. */
export function rigBoom(c: StationCtx, level = 1) {
  const { pb, R } = c; tag(c, `rig${level}`);
  for (let i = 0; i < level; i++) {
    const z = (i - (level - 1) / 2) * R * 0.12;
    pb.part(Zone.Dark, rod(R * 0.42, R * 0.02, 6), R * 0.12, 0, z);
    pb.part(Zone.Secondary, new THREE.CylinderGeometry(R * 0.06, R * 0.06, R * 0.1, 8).rotateZ(-Math.PI / 2), R * 0.32, 0, z);
    pb.part(Zone.Dark, new THREE.ConeGeometry(R * 0.06, R * 0.14, 8).rotateZ(-Math.PI / 2), R * 0.44, 0, z);
    pb.light(LightKind.Engine, box(R * 0.02, R * 0.02, R * 0.02), R * 0.52, 0, z);
  }
  pb.part(Zone.Paint, box(R * 0.12, R * 0.12, R * 0.1 + R * 0.12 * (level - 1)));
}

/** A refinery: a furnace block with a smelter stack per level. */
export function smelterBlock(c: StationCtx, level = 1) {
  const { pb, R } = c; tag(c, `smelter${level}`);
  pb.part(Zone.Secondary, new THREE.CylinderGeometry(R * 0.12, R * 0.14, R * 0.16, 8));
  for (let i = 0; i < 1 + level; i++) {
    const a = i * TAU / (1 + level), x = Math.cos(a) * R * 0.07, z = Math.sin(a) * R * 0.07;
    pb.part(Zone.Dark, new THREE.CylinderGeometry(R * 0.03, R * 0.045, R * 0.34, 6), x, R * 0.24, z);
    pb.light(LightKind.Engine, box(R * 0.045, R * 0.015, R * 0.045), x, R * 0.415, z);
  }
}

/** A depot: a rack of cargo containers, a layer per level. */
export function containerStack(c: StationCtx, level = 1) {
  const { pb, R } = c; tag(c, `containers${level}`);
  pb.part(Zone.Dark, box(R * 0.3, R * 0.02, R * 0.22), 0, -R * 0.07, 0);
  for (let l = 0; l < level; l++) for (let i = 0; i < 4; i++)
    pb.part((i + l) % 2 ? Zone.Secondary : Zone.Paint, box(R * 0.13, R * 0.1, R * 0.09), (i % 2 - 0.5) * R * 0.14, -R * 0.01 + l * R * 0.105, (Math.floor(i / 2) - 0.5) * R * 0.1);
}

/** Prefab hab pods: two capsules side by side with lit windows. */
export function habPods(c: StationCtx) {
  const { pb, R } = c; tag(c, 'habpods');
  for (const z of [-1, 1]) {
    pb.part(z > 0 ? Zone.Paint : Zone.Secondary, new THREE.CapsuleGeometry(R * 0.06, R * 0.2, 3, 8).rotateZ(Math.PI / 2), 0, 0, z * R * 0.07);
    pb.light(LightKind.Glass, box(R * 0.18, R * 0.015, R * 0.005), 0, R * 0.02, z * R * 0.132);
  }
}

/** A gateway (ISL-67): a ring stood off the station on a boom, facing along the orbit, sized s/m/l, its throat lit. */
export function gateRing(c: StationCtx, size: 's' | 'm' | 'l') {
  const { pb, R } = c; tag(c, `gate_${size}`);
  const gr = R * (size === 'l' ? 0.46 : size === 'm' ? 0.38 : 0.3), x = R * 1.45, segs = size === 'l' ? 32 : 24;
  const boom = x - gr - R * 0.2; pb.part(Zone.Dark, rod(boom, R * 0.025, 6), R * 0.2 + boom / 2, 0, 0);
  pb.part(Zone.Paint, ring(gr, R * 0.05, segs, 6).rotateX(Math.PI / 2), x, 0, 0);
  pb.part(Zone.Secondary, ring(gr * 1.08, R * 0.02, segs, 4).rotateX(Math.PI / 2), x, 0, 0);
  pb.light(LightKind.Glass, ring(gr * 0.9, R * 0.008, segs, 3).rotateX(Math.PI / 2), x, 0, 0);
  const nodes = size === 'l' ? 8 : size === 'm' ? 6 : 4;
  for (let i = 0; i < nodes; i++) { const a = i * TAU / nodes; pb.light(LightKind.Faction, box(R * 0.04, R * 0.04, R * 0.04), x + Math.cos(a) * gr, Math.sin(a) * gr, 0); }
}

/** An empty orbital slot: a marker buoy with strobes and a faint ring round the slot. */
export function markerBuoy(c: StationCtx) {
  const { pb, R } = c; tag(c, 'beacon');
  pb.part(Zone.Secondary, new THREE.OctahedronGeometry(R * 0.08));
  pb.part(Zone.Dark, new THREE.CylinderGeometry(R * 0.01, R * 0.01, R * 0.4, 4));
  pb.part(Zone.Dark, rod(R * 0.3, R * 0.01, 4));
  pb.light(LightKind.Strobe, box(R * 0.03, R * 0.03, R * 0.03), 0, R * 0.22, 0, 0);
  pb.light(LightKind.Strobe, box(R * 0.03, R * 0.03, R * 0.03), 0, -R * 0.22, 0, 0.5);
  pb.light(LightKind.Faction, ring(R * 0.9, R * 0.006, 48, 3), 0, 0, 0);
}

/** Construction scaffolding: a braced frame round a box (min/max corners) with blinking corner strobes. */
export function scaffold(c: StationCtx, min: THREE.Vector3, max: THREE.Vector3) {
  const { pb, R } = c; tag(c, 'scaffold');
  const t = R * 0.012, sx = max.x - min.x, sy = max.y - min.y, sz = max.z - min.z, cx = (min.x + max.x) / 2, cy = (min.y + max.y) / 2, cz = (min.z + max.z) / 2;
  for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) pb.part(Zone.Dark, box(sx, t, t), cx, y, z);
  for (const x of [min.x, max.x]) for (const z of [min.z, max.z]) pb.part(Zone.Dark, box(t, sy, t), x, cy, z);
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) pb.part(Zone.Dark, box(t, t, sz), x, y, cz);
  // one diagonal brace per side face
  for (const z of [min.z, max.z]) { const g = box(Math.hypot(sx, sy), t, t); g.rotateZ(Math.atan2(sy, sx)); pb.part(Zone.Dark, g, cx, cy, z); }
  for (const x of [min.x, max.x]) { const g = box(t, t, Math.hypot(sz, sy)); g.rotateX(-Math.atan2(sy, sz)); pb.part(Zone.Dark, g, x, cy, cz); }
  let i = 0; for (const x of [min.x, max.x]) for (const z of [min.z, max.z]) pb.light(LightKind.Strobe, box(R * 0.025, R * 0.025, R * 0.025), x, max.y + R * 0.02, z, (i++) / 4);
}
