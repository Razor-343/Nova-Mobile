// Fitted modules made visible (ISL-53): weapons at hardpoints sized by their mount (XS..Spinal), armour plates, extra drive pods,
// cargo pods and utility gear, plus the radiators extra reactors need. Pure geometry, added to the ship's PartBuilder.
import * as THREE from 'three';
import { Zone, LightKind } from '../hull';
import type { Fit, FitWeapon } from '../shipFit';
import type { BuildCtx } from '../shipGrammar';
import type { HardpointSize } from '../../content/schema';
import { box, rod, disc, ring } from './primitives';

/** Visual scale of a mount size (1 = a medium mount). */
export const MOUNT_SCALE: Record<HardpointSize, number> = { XS: 0.5, S: 0.7, M: 1, L: 1.5, XL: 2.1, Spinal: 3 };
export const MAX_VISIBLE_WEAPONS = 16;

export function addMounts(c: BuildCtx, fit: Fit, wingZ: number) {
  const { pb, L, top, bot, half, engines } = c;
  const ws = fit.weapons.slice(0, MAX_VISIBLE_WEAPONS);
  let nf = 0, nt = 0, spinal = false;
  for (const w of ws) {
    const k = MOUNT_SCALE[w.size];
    if (w.mount === 'turret') { turret(c, w, k, nt++); continue; }
    if (w.size === 'Spinal') { if (!spinal) { spinal = true; pb.part(Zone.Dark, rod(L * 0.55, L * 0.02, 8), L * 0.25, 0, 0); pb.light(LightKind.Faction, box(L * 0.01, L * 0.012, L * 0.012), L * 0.53, 0, 0); } continue; }
    fixed(c, w, k, nf++, wingZ);
  }
  // armour plates bulge out of the flanks
  for (let i = 0; i < Math.min(6, fit.armour); i++) {
    const s = i % 2 ? -1 : 1;
    pb.part(Zone.Paint, box(L * 0.13, (top - bot) * 0.9, L * 0.016), L * (0.22 - 0.1 * (i >> 1)), (top + bot) / 2 * 0.6, s * (half + L * 0.006));
  }
  // an extra drive module is a nozzle pod on a pylon beside the main cluster
  for (let i = 0; i < Math.min(3, fit.drives); i++) {
    const z = half + L * (0.05 + i * 0.045), nr = L * 0.03;
    pb.pair(Zone.Secondary, box(L * 0.14, L * 0.015, z - half + L * 0.02), -L * 0.4, 0, half + (z - half) / 2);
    pb.pair(Zone.Dark, rod(L * 0.1, nr, 8, nr * 0.75), -L * 0.46, 0, z);
    pb.light(LightKind.Engine, box(L * 0.025, nr * 1.2, nr * 1.2), -L * 0.515, 0, z); pb.light(LightKind.Engine, box(L * 0.025, nr * 1.2, nr * 1.2), -L * 0.515, 0, -z);
    engines.push([-L * 0.51, 0, z], [-L * 0.51, 0, -z]);
  }
  // cargo and cabin pods hang under the belly in rows of three
  const pods = Math.min(6, fit.pods);
  for (let i = 0; i < pods; i++) pb.part(i % 2 ? Zone.Secondary : Zone.Paint, rod(L * 0.16, L * 0.032, 7), L * (0.08 - 0.19 * (i / 3 | 0)), bot - L * 0.03, ((i % 3) - 1) * L * 0.07);
  if (fit.scoop) pb.part(Zone.Secondary, ring(L * 0.05, L * 0.01, 14, 4).rotateZ(Math.PI / 2), L * 0.46, 0, 0);
  if (fit.scanner) { pb.part(Zone.Secondary, rod(L * 0.05, L * 0.006, 4).rotateZ(Math.PI / 2), -L * 0.18, top + L * 0.025, half * 0.4); pb.part(Zone.Paint, disc(L * 0.045, L * 0.006, 10), -L * 0.18, top + L * 0.055, half * 0.4); }
  if (fit.tractor) pb.part(Zone.Dark, new THREE.ConeGeometry(L * 0.03, L * 0.07, 6).rotateZ(Math.PI / 2), L * 0.34, bot - L * 0.012, 0);
  if (fit.drones) for (let s = -1; s <= 1; s += 2) pb.part(Zone.Secondary, box(L * 0.05, L * 0.02, L * 0.035), L * 0.02, bot - L * 0.008, s * L * 0.05);
  if (fit.refinery) pb.part(Zone.Paint, rod(L * 0.16, L * 0.034, 8), -L * 0.22, top + L * 0.03, -half * 0.45);
  // more reactors run hotter: extra radiator panels
  for (let i = 0; i < Math.min(2, fit.reactors >> 1); i++) pb.pair(Zone.Dark, box(L * 0.09, L * 0.007, L * 0.18), -L * (0.12 + i * 0.12), (i ? -1 : 1) * top * 0.3, half + L * 0.09);
}

function fixed(c: BuildCtx, w: FitWeapon, k: number, i: number, wingZ: number) {
  const { pb, L, half, top } = c, side = i % 2 ? -1 : 1, row = i >> 1;
  const len = Math.min(L * 0.3, L * 0.07 * k + L * 0.03), rad = Math.max(L * 0.006, L * 0.007 * k);
  const x = L * (0.3 - row * 0.075), z = side * Math.max(half * 0.7, wingZ ? Math.min(wingZ, half + L * 0.1) : 0), y = (row % 2 ? -1 : 1) * top * 0.25;
  if (w.family === 'missile' || w.family === 'rocket') { pb.part(Zone.Dark, box(len * 0.8, rad * 3.2, rad * 3.6), x, y, z); for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) pb.part(Zone.Secondary, box(rad * 0.5, rad * 1.1, rad * 1.1), x + len * 0.4, y + (a - 0.5) * rad * 1.4, z + (b - 0.5) * rad * 1.5); return; }
  if (w.family === 'torpedo') { pb.part(Zone.Dark, rod(len * 1.4, rad * 1.7, 8), x + len * 0.2, y, z); pb.part(Zone.Secondary, disc(rad * 1.9, rad * 0.5, 8).rotateZ(Math.PI / 2), x + len * 0.9, y, z); return; }
  pb.part(Zone.Dark, box(len * 0.45, rad * 2.6, rad * 3), x, y, z);
  pb.part(Zone.Dark, rod(len, rad, 6), x + len * 0.5, y, z);
  if (w.family === 'laser') pb.light(LightKind.Faction, box(rad * 1.2, rad * 1.2, rad * 1.2), x + len, y, z);
}

function turret(c: BuildCtx, w: FitWeapon, k: number, i: number) {
  const { pb, L, half, top, bot } = c, up = i % 2 === 0, st = i >> 1;
  const x = L * (0.28 - 0.1 * (st >> 1)), z = st === 0 ? 0 : (st % 2 ? 1 : -1) * half * 0.45;
  const y = up ? top : bot, d = up ? 1 : -1, r = Math.max(L * 0.012, L * 0.014 * k);
  pb.part(Zone.Secondary, disc(r * 1.15, r * 0.7, 8), x, y + d * r * 0.2, z);
  if (w.family === 'missile' || w.family === 'rocket' || w.family === 'torpedo') {
    pb.part(Zone.Dark, box(r * 2.6, r * 1.1, r * 2.2), x, y + d * r * 0.9, z);
    pb.part(Zone.Secondary, box(r * 0.4, r * 0.7, r * 1.6), x + r * 1.3, y + d * r * 0.9, z); return;
  }
  const len = Math.min(L * 0.18, r * 4.5);
  for (const s of w.size === 'XS' || w.size === 'S' ? [0] : [-1, 1]) pb.part(Zone.Dark, rod(len, r * (w.size === 'XS' ? 0.3 : 0.38), 6), x + len * 0.55, y + d * r * 0.9, z + s * r * 0.55);
  pb.part(Zone.Dark, box(r * 1.6, r * 0.9, r * 1.8), x, y + d * r * 0.8, z);
  if (w.family === 'laser') pb.light(LightKind.Faction, box(r * 0.4, r * 0.4, r * 0.4), x + len * 1.1, y + d * r * 0.9, z);
}
