// Player station models (ISL-120): the ISL-53 station kit assembled from the parts a holding's modules call for
// (parts/playerParts.ts). One merged body and one merged light geometry per station, in the player livery, deterministic in
// (seed, part list). The scene rebuilds the geometry when the part list changes; materials are the shared hull set.
import * as THREE from 'three';
import { PartBuilder, Zone, LightKind } from './hull';
import { RNG, TAU } from '../core/util';
import { resolveStyle } from './factionStyle';
import { hullMaterials } from './materials';
import { glowSprite } from './meshes';
import * as S from './parts/stationParts';
import type { StationCtx } from './parts/stationParts';
import { ring, spoke } from './parts/primitives';
import { PART_PLACEMENT, PlayerPart, RADIAL_SLOTS } from './parts/playerParts';
import type { StationGeom } from './stationGen';

/** The livery every player station wears (the player's ship colours and chevron decal). */
export const PLAYER_LIVERY = 'player';

/**
 * A PartBuilder that places what it is given: each part is moved by `m` before it reaches the station's builder. `dark`
 * draws everything in the dark zone and `unlit` drops the lights (a skeleton under construction, a module a raid knocked out).
 * `box` collects the bounds of the parts since the last reset, so scaffolding can be fitted round them.
 */
class Placed extends PartBuilder {
  m = new THREE.Matrix4(); box = new THREE.Box3(); dark = false; unlit = false;
  constructor(private readonly out: PartBuilder) { super(); }
  part(zone: Zone, g: THREE.BufferGeometry, x = 0, y = 0, z = 0) {
    g.translate(x, y, z); g.applyMatrix4(this.m); g.computeBoundingBox(); this.box.union(g.boundingBox!);
    this.out.part(this.dark ? Zone.Dark : zone, g);
  }
  light(kind: LightKind, g: THREE.BufferGeometry, x: number, y: number, z: number, phase = -1) {
    if (this.unlit) { g.dispose(); return; }
    g.translate(x, y, z); g.applyMatrix4(this.m); this.out.light(kind, g, 0, 0, 0, phase);
  }
}

const levelScale = (level: number) => 1 + 0.22 * (level - 1);
/** Radial slot j: six round the upper tier, six round the lower, between the dock arms. */
function radialSlot(j: number, phase: number): { a: number; y: number; d: number } {
  return { a: phase + 0.3 + ((j % 6) + 0.5) * TAU / 6, y: j < 6 ? 0.2 : -0.24, d: j < 6 ? 1.08 : 1.22 };
}

/** Merged geometry of a player station with `parts`, built to `radius` from `seed`. */
export function playerStationGeometry(parts: readonly PlayerPart[], seed: number, radius: number): StationGeom {
  const { style } = resolveStyle(PLAYER_LIVERY), r = new RNG(seed >>> 0 || 1), R = radius;
  const out = new PartBuilder(), pb = new Placed(out);
  const c: StationCtx = { pb, R, r, style, tags: [] };
  const phase = r.range(0, TAU);
  const at = new THREE.Matrix4(), rot = new THREE.Matrix4(), scl = new THREE.Matrix4();
  for (const p of parts) {
    // where the part goes, in the station frame
    const k = levelScale(p.level) * (p.kind === 'yardFrame' ? 0.75 : 1);
    at.identity(); rot.identity(); scl.makeScale(k, k, k);
    if (p.kind === 'yardFrame') at.makeTranslation(0, -R * 0.62, 0);
    if (p.kind === 'dockArms') rot.makeRotationY(-phase);
    if (p.kind === 'gateRing') rot.makeRotationY(-(phase + 0.3 + TAU / 6)); // between two radial slots, clear of the dock arms
    if (PART_PLACEMENT[p.kind] === 'radial' && p.slot < RADIAL_SLOTS) {
      const s = radialSlot(p.slot, phase);
      rot.makeRotationY(-s.a); at.makeTranslation(Math.cos(s.a) * R * s.d, R * s.y, Math.sin(s.a) * R * s.d);
      // the truss back to the hub: unscaled, lit or not like its module
      pb.m.copy(at).multiply(rot); pb.dark = p.building; pb.unlit = true;
      pb.part(Zone.Dark, spoke(R * (s.d - 0.2), R * 0.035, Math.PI), 0, 0, 0);
    }
    pb.m.copy(at).multiply(rot).multiply(scl); pb.box.makeEmpty(); pb.dark = p.building; pb.unlit = p.building || p.damaged;
    drawPart(c, p);
    if (p.building && !pb.box.isEmpty()) {
      pb.m.identity(); pb.dark = false; pb.unlit = false;
      const pad = R * 0.03, min = pb.box.min.clone().subScalar(pad), max = pb.box.max.clone().addScalar(pad);
      S.scaffold(c, min, max);
    }
  }
  const { body, lights } = out.build(1 / (R * 0.9));
  return { body, lights, tags: c.tags };
}

function drawPart(c: StationCtx, p: PlayerPart): void {
  switch (p.kind) {
    case 'beacon': S.markerBuoy(c); return;
    case 'hub': S.core(c, 0.7, 0.22); c.pb.light(LightKind.Faction, ring(c.R * 0.225, c.R * 0.012, 16, 4), 0, 0, 0); S.crest(c); return;
    case 'dockArms': S.dockArms(c, 3, 1.15, -0.06); return;
    case 'habRing': {
      const k = p.slot, y = k === 0 ? 0 : (k % 2 ? 1 : -1) * 0.2 * Math.ceil(k / 2);
      S.habRing(c, k === 0 ? 0.82 : 0.68, y, k === 0 ? 0.1 : 0.08, k === 0 ? 4 : 6); return;
    }
    case 'yardFrame': S.drydock(c); return;
    case 'marketSpire': S.marketSpire(c); return;
    case 'reactor': S.reactorPod(c); return;
    case 'tanks': S.tankBundle(c); return;
    case 'factory': S.factoryBlock(c, p.level); return;
    case 'turret': S.turretMount(c); return;
    case 'dish': S.dishMast(c); return;
    case 'rigBoom': S.rigBoom(c, p.level); return;
    case 'smelter': S.smelterBlock(c, p.level); return;
    case 'containers': S.containerStack(c, p.level); return;
    case 'habPods': S.habPods(c); return;
    case 'gateRing': S.gateRing(c, p.module === 'gate_l' ? 'l' : p.module === 'gate_m' ? 'm' : 's'); return;
  }
}

/** The station's two meshes (hull, lights) for `parts`, in the player livery. Geometry is the caller's to dispose. */
function stationMeshes(parts: readonly PlayerPart[], seed: number, radius: number): THREE.Mesh[] {
  const { body, lights, tags } = playerStationGeometry(parts, seed, radius), mats = hullMaterials(PLAYER_LIVERY);
  const hull = new THREE.Mesh(body, mats.body); hull.userData.tags = tags;
  return lights ? [hull, new THREE.Mesh(lights, mats.lights)] : [hull];
}

/** A player station as a group: the spinning model, and a green beacon glow. `key` is the parts signature it was built from. */
export function playerStationMesh(parts: readonly PlayerPart[], key: string, seed: number, radius: number, color: number): THREE.Group {
  const g = new THREE.Group(), spin = new THREE.Group(); g.add(spin);
  for (const m of stationMeshes(parts, seed, radius)) spin.add(m);
  const beacon = glowSprite(color, radius * 0.7, 0.8); beacon.position.y = radius * 0.6; g.add(beacon);
  g.userData.spin = spin; g.userData.key = key; g.userData.player = true;
  return g;
}

/** Swaps the model of a player station group built by playerStationMesh for `parts`, freeing the old geometry. No-op if unchanged. */
export function rebuildPlayerStation(g: THREE.Group, parts: readonly PlayerPart[], key: string, seed: number, radius: number): boolean {
  if (g.userData.key === key) return false;
  const spin = g.userData.spin as THREE.Group;
  for (const m of [...spin.children]) { m.removeFromParent(); (m as THREE.Mesh).geometry?.dispose(); } // materials are the shared hull set
  for (const m of stationMeshes(parts, seed, radius)) spin.add(m);
  g.userData.key = key;
  return true;
}
