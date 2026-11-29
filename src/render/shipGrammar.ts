// Seeded ship part grammar (ISL-53, addendum B2). A hull is assembled from a plan chosen by role, size class and faction:
// spine, forward section, hab ring or modules, drive cluster, radiators, wings or pylons and detail parts. The plan is pure data
// (planShip), its structural signature is what tests compare, and buildShip turns plan + fit into one merged geometry per
// material. Everything is deterministic in (hull id, style faction, fit).
import * as THREE from 'three';
import { PartBuilder, Zone, LightKind } from './hull';
import { RNG, hashStr, TAU } from '../core/util';
import { shipLength } from '../sim/game/arena';
import type { ShipDef } from '../content/schema';
import { resolveStyle, DecalKind, Cross, FwdKind, HabKind, WingKind } from './factionStyle';
import { Fit, NO_FIT, withVariant } from './shipFit';
import { addMounts } from './parts/mounts';
import { taperBox, tube, wing, rod, disc, ring, spoke, box } from './parts/primitives';

export type SpineKind = 'blade' | 'wedge' | 'block' | 'twin' | 'disc' | 'trunk' | 'spindle';
export type DriveKind = 'single' | 'twin' | 'cluster' | 'bank';
export type Extra = 'cargo' | 'tanks' | 'hangar' | 'cells' | 'drill' | 'array' | 'stacks' | 'spikes' | 'citadel' | 'windows';

/** The authored hull shape fixes the silhouette family; faction, role and size class decide everything on top of it. */
const SHAPE_SPINE: Record<string, SpineKind> = { dart: 'blade', wedge: 'wedge', box: 'block', twin: 'twin', saucer: 'disc', ring: 'spindle', spine: 'trunk' };
/** Base proportions per spine: beam and depth as a fraction of length, nose taper. */
const BASE: Record<SpineKind, { beam: number; depth: number; taper: number }> = {
  blade: { beam: 0.2, depth: 0.13, taper: 0.12 }, wedge: { beam: 0.46, depth: 0.14, taper: 0.12 }, block: { beam: 0.32, depth: 0.22, taper: 0.6 },
  twin: { beam: 0.16, depth: 0.16, taper: 0.3 }, disc: { beam: 0.8, depth: 0.1, taper: 1 }, trunk: { beam: 0.12, depth: 0.11, taper: 0.35 }, spindle: { beam: 0.12, depth: 0.12, taper: 0.15 },
};

export interface ShipPlan {
  id: string; /** Faction whose design language shaped the hull (the hull's own faction, else the one it flies for). */ style: string;
  parent: string; sizeClass: number; role: ShipDef['role']; L: number; seed: number;
  spine: SpineKind; cross: Cross; fwd: FwdKind; hab: HabKind; wings: WingKind; drive: DriveKind; nozzles: number;
  radiators: number; extras: Extra[]; decal: DecalKind; jagged: boolean; detail: number;
  /** Continuous proportions, all as a fraction of length. */
  beam: number; depth: number; taper: number; fwdAt: number; habR: number; wingSpan: number; wingSweep: number; radSpan: number; nozzleR: number;
}

const q = (v: number, step = 0.05) => Math.round(v / step);

export function planShip(def: ShipDef, faction?: string): ShipPlan {
  const styleId = def.faction ?? faction ?? 'independent';
  const { style, parent, twist } = resolveStyle(styleId);
  const r = new RNG(`${def.variantOf ?? def.id}|${styleId}`); // a variant keeps its base hull's design; its swaps show as fittings
  const sc = def.sizeClass, role = def.role, cls = def.cls;
  const spine = SHAPE_SPINE[def.shape] ?? 'blade', base = BASE[spine];
  const has = (re: RegExp) => re.test(cls);
  const j = (a = 0.8, b = 1.25) => r.range(a, b);

  const fwd = spine === 'disc' ? 'cockpit' : r.pick(role === 'war' && sc >= 3 ? [...style.fwd, 'prow' as FwdKind] : style.fwd);
  const habs = style.hab.filter(h => h !== 'none');
  const hab: HabKind = def.shape === 'ring' ? (sc >= 5 && habs.includes('wheel') ? 'wheel' : 'ring')
    : role === 'civ' ? (habs.length ? (sc >= 5 && habs.includes('wheel') ? 'wheel' : r.pick(habs)) : 'modules')
    : sc >= 3 && role !== 'war' && habs.length ? r.pick(style.hab) : sc >= 4 && habs.length ? r.pick(style.hab) : 'none';
  const wings: WingKind = spine === 'disc' || (spine === 'block' && role !== 'war') ? 'none' : r.pick(style.wings);
  const nozzles = [0, r.int(1, 2), r.int(2, 3), r.int(3, 4), r.int(4, 5), r.int(5, 6), r.int(6, 8)][sc];
  const drive: DriveKind = nozzles === 1 ? 'single' : nozzles === 2 ? 'twin' : nozzles <= 4 ? 'cluster' : 'bank';
  const radiators = (role === 'war' ? Math.max(0, sc - 2) : sc >= 4 ? 1 : 0) + (role === 'explore' ? 1 : 0) + (sc >= 3 ? r.int(0, 1) : 0);

  const extras: Extra[] = [];
  if (role === 'trade') extras.push(has(/tanker|crude/i) ? 'tanks' : 'cargo');
  if (role === 'mine') extras.push(has(/factory|processor|platform|excavator|titan/i) ? 'stacks' : 'drill', has(/carrier|barge|dredge/i) ? 'cargo' : 'tanks');
  if (role === 'explore') extras.push('array');
  if (role === 'civ' && sc >= 3) extras.push('windows');
  if (role === 'war' && has(/missile|arsenal|torpedo|gunship cruiser/i)) extras.push('cells');
  if (has(/carrier|mothership/i)) extras.push('hangar');
  if (style.jagged || twist === 3) extras.push('spikes');
  if (role === 'war' && sc >= 5) extras.push('citadel');
  if (has(/tanker|crude/i) && !extras.includes('tanks')) extras.push('tanks');

  return {
    id: def.id, style: styleId, parent, sizeClass: sc, role, L: shipLength(def), seed: hashStr(`${def.variantOf ?? def.id}|${styleId}`),
    spine, cross: style.cross, fwd, hab, wings, drive, nozzles, radiators, extras: [...new Set(extras)], decal: style.decal, jagged: !!style.jagged, detail: style.detail,
    beam: base.beam * style.beam * j(), depth: base.depth * j(0.85, 1.2), taper: Math.min(1, base.taper * j(0.8, 1.3)),
    fwdAt: j(0.16, 0.34), habR: j(0.2, 0.34), wingSpan: j(0.16, 0.5) * (spine === 'wedge' ? 0.5 : 1), wingSweep: j(0.1, 0.32), radSpan: j(0.14, 0.3), nozzleR: j(0.028, 0.05) / Math.sqrt(Math.max(1, nozzles) / 2),
  };
}

/** Structural signature: the part set plus quantised proportions. Two base hulls of one size class must never share one. */
export function planSignature(p: ShipPlan): string {
  return [p.spine, p.cross, p.fwd, p.hab, p.wings, `${p.drive}${p.nozzles}`, `rad${p.radiators}`, [...p.extras].sort().join('+') || '-', p.decal,
    `b${q(p.beam)}d${q(p.depth, 0.02)}t${q(p.taper)}f${q(p.fwdAt, 0.04)}h${q(p.habR, 0.04)}w${q(p.wingSpan)}s${q(p.wingSweep, 0.04)}r${q(p.radSpan, 0.04)}n${q(p.nozzleR, 0.006)}`].join('/');
}

/** Merged ship geometry for a hull in a style and fit. Owned by a ShipKit. */
export interface ShipGeom { body: THREE.BufferGeometry; lights: THREE.BufferGeometry | null; engines: number[][]; len: number; }

/** Hull-local frame shared with the mount builder: where the upper, lower and side surfaces are, and where parts have been put. */
export interface BuildCtx { pb: PartBuilder; plan: ShipPlan; L: number; r: RNG; engines: number[][]; top: number; bot: number; half: number; noseX: number; nozzleY: number }

export function buildShip(def: ShipDef, faction?: string, fit: Fit = NO_FIT): { geom: ShipGeom; plan: ShipPlan } {
  const plan = planShip(def, faction), { L } = plan;
  const r = new RNG(plan.seed ^ 0x5bd1e995);
  const pb = new PartBuilder(), engines: number[][] = [];
  const P = (z: Zone, g: THREE.BufferGeometry, x = 0, y = 0, zz = 0) => pb.part(z, g, x, y, zz);
  const body = (len: number, w: number, h: number, nt: number, tt: number) => plan.cross === 'round' ? tube(len, w, h, nt, tt, plan.sizeClass >= 3 ? 10 : 8) : taperBox(len, w, h, nt, tt);
  const W = L * plan.beam, H = L * plan.depth;
  let half = W / 2, top = H / 2;

  // ---- spine
  switch (plan.spine) {
    case 'blade': P(Zone.Paint, body(L, W, H, plan.taper, 0.7)); break;
    case 'wedge': P(Zone.Paint, body(L, W, H, plan.taper, 0.85)); P(Zone.Dark, taperBox(L * 0.45, W * 0.43, H * 0.7, 0.4, 0.8), -L * 0.12, H * 0.7, 0); top = H * 1.05; break;
    case 'block': P(Zone.Paint, body(L, W, H, plan.taper, 0.95)); P(Zone.Secondary, taperBox(L * 0.2, W * 0.75, H * 0.55, 0.6), L * 0.3, H * 0.65, 0); top = H * 0.95; break;
    case 'twin': {
      const off = L * 0.2; pb.pair(Zone.Paint, body(L, W, H, plan.taper, 0.8), 0, 0, off);
      P(Zone.Dark, box(L * 0.4, H * 0.45, off * 2), -L * 0.05, 0, 0); P(Zone.Secondary, taperBox(L * 0.36, W * 0.85, H * 0.75, 0.35), L * 0.1, H * 0.45, 0); half = off + W / 2; top = H * 0.8; break;
    }
    case 'disc': {
      const R = L * 0.4;
      P(Zone.Paint, new THREE.CylinderGeometry(R * 0.82, R, H, 14), L * 0.08, 0, 0);
      P(Zone.Secondary, taperBox(L * 0.5, W * 0.2, H * 0.9, 1, 0.7), -L * 0.3, 0, 0); half = R; top = H * 0.55; break;
    }
    case 'trunk':
      P(Zone.Paint, body(L, W, H, plan.taper, 0.9)); P(Zone.Paint, taperBox(L * 0.3, W * 2.2, H * 1.35, 0.3, 0.9), L * 0.3, 0, 0);
      P(Zone.Dark, taperBox(L * 0.34, W * 2.8, H * 1.5, 0.8, 0.9), -L * 0.3, 0, 0); half = W * 1.4; top = H * 0.75; break;
    case 'spindle': P(Zone.Paint, tube(L, W, H, plan.taper, 0.7, 8)); break;
  }
  const bot = -Math.max(top * 0.8, H * 0.5);

  // ---- forward section
  const noseX = L * 0.5;
  if (plan.fwd === 'bridge') {
    P(Zone.Secondary, box(L * 0.1, L * 0.05 + H * 0.2, L * 0.09), L * plan.fwdAt - L * 0.05, top + L * 0.025, 0);
    pb.light(LightKind.Glass, taperBox(L * 0.09, L * 0.03, L * 0.07, 0.4, 0.8), L * plan.fwdAt - L * 0.01, top + L * 0.05 + H * 0.1, 0);
  } else if (plan.fwd === 'prow') {
    P(Zone.Dark, taperBox(L * 0.18, W * 0.85, H * 1.1, 0.3, 1), L * 0.42, 0, 0);
    pb.light(LightKind.Glass, taperBox(L * 0.1, L * 0.03, L * 0.05, 0.3, 0.6), L * 0.18, top + L * 0.012, 0);
  } else if (plan.fwd === 'dish') {
    P(Zone.Secondary, rod(L * 0.06, L * 0.012, 5), L * plan.fwdAt, top + L * 0.03, 0);
    P(Zone.Secondary, disc(L * 0.055, L * 0.008, 10), L * plan.fwdAt, top + L * 0.06, 0);
    pb.light(LightKind.Glass, taperBox(L * 0.1, L * 0.03, L * 0.05, 0.3, 0.6), L * 0.18, top + L * 0.012, 0);
  } else if (plan.spine !== 'disc') pb.light(LightKind.Glass, taperBox(L * 0.14, L * 0.07, L * 0.05, 0.3, 0.6), L * 0.18, top + L * 0.012, 0);
  else pb.light(LightKind.Glass, new THREE.SphereGeometry(L * 0.16, 10, 6, 0, TAU, 0, Math.PI / 2), L * 0.08, H * 0.5, 0);

  // ---- hab ring, wheel or modules
  if (plan.hab === 'ring' || plan.hab === 'wheel') {
    const R = L * plan.habR * (plan.hab === 'wheel' ? 1.5 : 1), x = -L * 0.08;
    P(Zone.Secondary, ring(R, L * (plan.hab === 'wheel' ? 0.04 : 0.03), 18, 5).rotateZ(Math.PI / 2), x, 0, 0);
    // rings turn about the spine axis: ring() lies in XZ, so tip it to face X
    for (let i = 0; i < (plan.hab === 'wheel' ? 4 : 2); i++) P(Zone.Dark, spoke(R, L * 0.012, 0).rotateY(-Math.PI / 2).rotateX(i * TAU / (plan.hab === 'wheel' ? 4 : 2)), x, 0, 0);
    half = Math.max(half, R); top = Math.max(top, R * 0.6);
  } else if (plan.hab === 'modules') {
    const n = 2 + (plan.sizeClass >> 1);
    for (let i = 0; i < n; i++) pb.pair(Zone.Secondary, rod(L * 0.11, L * 0.035, 7), -L * 0.28 + i * L * 0.5 / n, 0, half + L * 0.035);
    half += L * 0.07;
  }

  // ---- wings and pylons
  const span = L * plan.wingSpan, wx = -L * 0.12;
  if (plan.wings === 'swept') pb.pair(Zone.Paint, wing(span, L * 0.4, L * plan.wingSweep, L * 0.035), wx, 0, half * 0.6);
  else if (plan.wings === 'pylon') {
    pb.pair(Zone.Secondary, box(L * 0.2, L * 0.03, span * 0.8), wx + L * 0.05, 0, half * 0.6 + span * 0.4);
    pb.pair(Zone.Dark, rod(L * 0.26, L * 0.032, 7), wx + L * 0.05, 0, half * 0.6 + span * 0.85);
  } else if (plan.wings === 'fin') {
    P(Zone.Paint, wing(L * (0.1 + plan.wingSpan * 0.3), L * 0.3, L * 0.18, L * 0.025).rotateX(-Math.PI / 2), -L * 0.32, top * 0.6, 0);
    pb.pair(Zone.Secondary, wing(L * plan.wingSpan * 0.5, L * 0.26, L * 0.2, L * 0.025).rotateX(0.5), -L * 0.28, 0, half * 0.5);
  } else if (plan.wings === 'strake') pb.pair(Zone.Secondary, wing(L * 0.1 + span * 0.35, L * 0.34, L * 0.05, L * 0.03), L * 0.12, 0, half * 0.8);
  const wingZ = plan.wings === 'none' ? 0 : half * 0.6 + span * 0.6;

  // ---- radiators: flat panels held off the flanks, edge-on to the nose
  for (let i = 0; i < plan.radiators; i++) {
    const x = -L * 0.3 + i * L * 0.5 / Math.max(2, plan.radiators), t = L * 0.007;
    pb.pair(Zone.Dark, box(L * 0.1, t, L * plan.radSpan), x, top * 0.35 * (i % 2 ? -1 : 1), half + L * plan.radSpan * 0.5);
  }

  // ---- role extras
  const exs = plan.extras;
  if (exs.includes('cargo')) {
    const cols = plan.spine === 'block' || plan.spine === 'twin' ? 3 : 2, rows = 2 + plan.sizeClass, cw = (half * 1.6) / cols;
    for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++)
      if (r.chance(0.82)) P((i + k) % 3 === 0 ? Zone.Secondary : Zone.Dark, box(L * 0.7 / rows * 0.9, L * 0.05, cw * 0.9), -L * 0.38 + i * L * 0.7 / rows, top + L * 0.028, (k - (cols - 1) / 2) * cw);
  }
  if (exs.includes('tanks')) for (let i = 0; i < 2 + (plan.sizeClass >> 1); i++) pb.pair(Zone.Paint, rod(L * 0.2, L * 0.055, 9), -L * 0.28 + i * L * 0.22, -L * 0.01, half + L * 0.055);
  if (exs.includes('stacks')) for (let i = 0; i < 3; i++) P(Zone.Dark, rod(L * 0.16, L * 0.022, 6).rotateZ(Math.PI / 2), -L * 0.22 + i * L * 0.1, top + L * 0.08, (i - 1) * half * 0.4);
  if (exs.includes('drill')) { P(Zone.Secondary, new THREE.ConeGeometry(L * 0.07, L * 0.16, 7).rotateZ(-Math.PI / 2), noseX + L * 0.02, 0, 0); pb.pair(Zone.Dark, box(L * 0.2, L * 0.02, L * 0.02), noseX - L * 0.1, 0, L * 0.06); }
  if (exs.includes('array')) {
    P(Zone.Secondary, rod(L * 0.2, L * 0.008, 4).rotateZ(Math.PI / 2), -L * 0.05, top + L * 0.1, 0);
    P(Zone.Paint, disc(L * 0.1, L * 0.008, 12), -L * 0.05, top + L * 0.2, 0);
  }
  if (exs.includes('hangar')) {
    for (let s = -1; s <= 1; s += 2) {
      P(Zone.Dark, box(L * 0.3, H * 0.55, L * 0.012), -L * 0.05, -H * 0.1, s * (half + L * 0.002));
      pb.light(LightKind.Faction, box(L * 0.28, L * 0.006, L * 0.004), -L * 0.05, -H * 0.1 + H * 0.32, s * (half + L * 0.008));
    }
  }
  if (exs.includes('cells')) {
    const n = 2 + plan.sizeClass;
    for (let i = 0; i < n; i++) P(Zone.Dark, box(L * 0.05, L * 0.012, L * 0.07), L * 0.05 + (i % 3) * L * 0.07, top + L * 0.006, (Math.floor(i / 3) - 0.5) * L * 0.09);
  }
  if (exs.includes('citadel')) P(Zone.Secondary, taperBox(L * 0.2, W * 1.1, L * 0.05, 0.5, 0.9), -L * 0.02, top + L * 0.025, 0);
  if (exs.includes('spikes')) for (let i = 0; i < 3 + plan.sizeClass; i++) pb.pair(Zone.Dark, new THREE.ConeGeometry(L * 0.012, L * r.range(0.05, 0.12), 4).rotateZ(-Math.PI / 2 + r.range(-0.4, 0.4)), L * r.range(-0.3, 0.35), r.range(-0.4, 0.4) * H, half * r.range(0.55, 1) + L * 0.012);
  if (exs.includes('windows')) for (let i = 0; i < 5; i++) pb.light(LightKind.Faction, box(L * 0.04, L * 0.008, L * 0.004), -L * 0.28 + i * L * 0.1, H * 0.2, half + L * 0.002), pb.light(LightKind.Faction, box(L * 0.04, L * 0.008, L * 0.004), -L * 0.28 + i * L * 0.1, H * 0.2, -half - L * 0.002);

  // ---- greebles scale with size and the faction's love of detail
  const greebles = Math.round(plan.sizeClass * 3 * plan.detail);
  for (let i = 0; i < greebles; i++) P(Zone.Dark, box(L * r.range(0.03, 0.08), L * 0.03, L * r.range(0.03, 0.08)), L * r.range(-0.35, 0.25), top + L * 0.012, L * r.range(-0.08, 0.08));
  addDecals(pb, plan, top, half);

  // ---- drive cluster
  const nr = L * plan.nozzleR, n = plan.nozzles, ey = 0, rearX = -L * 0.5;
  const nozzleAt = (y: number, z: number, big = 1) => {
    P(Zone.Dark, rod(L * 0.07, nr * big, 8, nr * big * 0.75), rearX + L * 0.025, y, z);
    pb.light(LightKind.Engine, box(L * 0.025, nr * big * 1.2, nr * big * 1.2), rearX - L * 0.008, y, z); engines.push([rearX - L * 0.005, y, z]);
  };
  const zspan = Math.max(nr * 2.2, Math.min(half * 0.9, nr * 2.6 * n)) ;
  if (plan.drive === 'single') nozzleAt(ey, 0, 1.3);
  else if (plan.drive === 'twin') { nozzleAt(ey, zspan * 0.5); nozzleAt(ey, -zspan * 0.5); }
  else if (plan.drive === 'cluster') { nozzleAt(ey, 0, 1.15); for (let i = 1; i < n; i++) { const a = i / (n - 1) * Math.PI - Math.PI / 2 + 0.2; nozzleAt(Math.min(top * 0.9, zspan * 0.7) * Math.cos(a) * 0.6, zspan * 0.8 * Math.sin(a)); } }
  else for (let i = 0; i < n; i++) nozzleAt(((i % 2) - 0.5) * nr * 1.2 + top * 0.1, ((i - (n - 1) / 2) / Math.max(1, n - 1)) * zspan * 2);

  // ---- fitted modules: mounts at hardpoints, armour, extra drive, pods
  const ctx: BuildCtx = { pb, plan, L, r, engines, top, bot, half, noseX, nozzleY: ey };
  addMounts(ctx, withVariant(def, fit), wingZ);

  // ---- lights: nozzle cores (above), nav lights on the extremities, a strobe and faction running lights
  const bb = pb.bounds(), nl = L * 0.018;
  const wz = Math.max(bb.max.z, L * 0.08);
  pb.light(LightKind.Port, box(nl, nl, nl), bb.min.x * 0.15, 0, wz, r.next());
  pb.light(LightKind.Starboard, box(nl, nl, nl), bb.min.x * 0.15, 0, -wz, r.next());
  pb.light(LightKind.Strobe, box(nl, nl, nl), bb.min.x * 0.8, bb.max.y + nl, 0, r.next());
  for (let i = 0; i < Math.min(3, Math.ceil(plan.sizeClass / 2)); i++) {
    const x = L * (0.25 - i * 0.22), y = bb.max.y * 0.6;
    pb.light(LightKind.Faction, box(L * 0.07, nl * 0.6, nl * 0.6), x, y, wz * 0.35, -1);
    pb.light(LightKind.Faction, box(L * 0.07, nl * 0.6, nl * 0.6), x, y, -wz * 0.35, -1);
  }
  if (plan.sizeClass >= 4) { pb.light(LightKind.Strobe, box(nl, nl, nl), L * 0.45, 0, 0, r.next()); pb.light(LightKind.Port, box(nl, nl, nl), -L * 0.2, bb.max.y, wz * 0.4, r.next()); }
  const { body: bodyGeo, lights } = pb.build(1 / (L * 0.34));
  return { geom: { body: bodyGeo, lights, engines, len: L }, plan };
}

/** The faction's decal set, drawn as thin raised marks on the upper hull in the secondary colour. */
function addDecals(pb: PartBuilder, p: ShipPlan, top: number, half: number) {
  const { L } = p, y = top + L * 0.004, t = L * 0.004;
  switch (p.decal) {
    case 'stripe': pb.part(Zone.Secondary, box(L * 0.5, t, L * 0.02), -L * 0.1, y, half * 0.3); pb.part(Zone.Secondary, box(L * 0.5, t, L * 0.02), -L * 0.1, y, -half * 0.3); break;
    case 'chevron': for (let i = 0; i < 2; i++) pb.pair(Zone.Secondary, box(L * 0.1, t, L * 0.02).rotateY(0.6), L * (0.0 - i * 0.1), y, half * 0.3); break;
    case 'roundel': pb.part(Zone.Secondary, disc(L * 0.045, t, 10), -L * 0.12, y, half * 0.45); break;
    case 'hazard': for (let i = 0; i < 4; i++) pb.part(Zone.Secondary, box(L * 0.03, t, half * 1.2).rotateY(0.5), -L * 0.28 + i * L * 0.06, y, 0); break;
    case 'glyph': pb.part(Zone.Secondary, box(L * 0.1, t, L * 0.012), -L * 0.1, y, 0); pb.part(Zone.Secondary, box(L * 0.012, t, L * 0.07), -L * 0.1, y, 0); break;
    case 'cross': pb.part(Zone.Secondary, box(L * 0.09, t, L * 0.026), -L * 0.15, y, 0); pb.part(Zone.Secondary, box(L * 0.026, t, L * 0.09), -L * 0.15, y, 0); break;
  }
}
