// Seeded ship part grammar (ISL-53, addendum B2). A hull is assembled from a plan chosen by role, size class and faction:
// spine, forward section, hab ring or modules, drive cluster, radiators, wings or pylons and detail parts. The plan is pure data
// (planShip), its structural signature is what tests compare, and buildShip turns plan + fit into one merged geometry per
// material. Everything is deterministic in (hull id, style faction, fit).
// ISL-146 (addendum E9): a manufacturer build (def.maker) takes its shape from the maker's design language instead of the hull's
// authored shape and faction style: hull primitive, symmetry, nose, fins, engine and radiator layout, window and panel patterns,
// with the maker's own proportions. Tech tier (Mk I-V) and size variant add visible fittings. buildShip(..., lod = 1) is the
// far-away mesh for capital ships: the same silhouette without greebles, lights or fittings.
import * as THREE from 'three';
import { PartBuilder, Zone, LightKind } from './hull';
import { RNG, hashStr, TAU } from '../core/util';
import { shipLength } from '../sim/game/arena';
import type { DeckRule, EngineLayout, FinRule, HullPrimitive, MkTier, PanelPattern, RadiatorLayout, ShipDef, SizeVariant, Symmetry, WindowPattern } from '../content/schema';
import { resolveHullStyle, DecalKind, Cross, FwdKind, HabKind, WingKind } from './factionStyle';
import { Fit, NO_FIT, withVariant } from './shipFit';
import { addMounts } from './parts/mounts';
import { taperBox, tube, wing, rod, disc, ring, spoke, box } from './parts/primitives';

export type SpineKind = 'blade' | 'wedge' | 'block' | 'twin' | 'disc' | 'trunk' | 'spindle' | 'hammer' | 'cathedral' | 'lattice' | 'needle' | 'pod';
export type DriveKind = EngineLayout;
export type Extra = 'cargo' | 'tanks' | 'hangar' | 'cells' | 'drill' | 'array' | 'stacks' | 'spikes' | 'citadel' | 'windows' | 'pipes' | 'belt' | 'mast' | 'pods';

/** The authored hull shape fixes the silhouette family; faction, role and size class decide everything on top of it. */
const SHAPE_SPINE: Record<string, SpineKind> = { dart: 'blade', wedge: 'wedge', box: 'block', twin: 'twin', saucer: 'disc', ring: 'spindle', spine: 'trunk' };
/** A design language's hull primitive picks the spine for a manufacturer build. */
const PRIM_SPINE: Record<HullPrimitive, SpineKind> = { slab: 'block', wedge: 'wedge', cylinder: 'blade', twin: 'twin', disc: 'disc', spindle: 'spindle', trunk: 'trunk', hammer: 'hammer', cathedral: 'cathedral', lattice: 'lattice', needle: 'needle', pod: 'pod' };
/** Base proportions per spine: beam and depth as a fraction of length, nose taper. */
const BASE: Record<SpineKind, { beam: number; depth: number; taper: number }> = {
  blade: { beam: 0.2, depth: 0.13, taper: 0.12 }, wedge: { beam: 0.46, depth: 0.14, taper: 0.12 }, block: { beam: 0.32, depth: 0.22, taper: 0.6 },
  twin: { beam: 0.16, depth: 0.16, taper: 0.3 }, disc: { beam: 0.8, depth: 0.1, taper: 1 }, trunk: { beam: 0.12, depth: 0.11, taper: 0.35 }, spindle: { beam: 0.12, depth: 0.12, taper: 0.15 },
  hammer: { beam: 0.2, depth: 0.15, taper: 0.55 }, cathedral: { beam: 0.17, depth: 0.2, taper: 0.4 }, lattice: { beam: 0.2, depth: 0.18, taper: 0.9 }, needle: { beam: 0.11, depth: 0.09, taper: 0.08 }, pod: { beam: 0.13, depth: 0.13, taper: 0.6 },
};
/** Stern taper per spine: the classic grammar's constants; a manufacturer build multiplies them by its language's tailTaper. */
const TAIL: Record<SpineKind, number> = { blade: 0.7, needle: 0.5, wedge: 0.85, block: 0.95, twin: 0.8, disc: 1, trunk: 0.9, spindle: 0.7, hammer: 0.7, cathedral: 0.85, lattice: 1, pod: 1 };

export interface ShipPlan {
  id: string; /** Faction whose design language shaped the hull (the hull's own faction, else the one it flies for). */ style: string;
  parent: string; sizeClass: number; role: ShipDef['role']; L: number; seed: number;
  spine: SpineKind; cross: Cross; fwd: FwdKind; hab: HabKind; wings: WingKind; drive: DriveKind; nozzles: number;
  radiators: number; extras: Extra[]; decal: DecalKind; jagged: boolean; detail: number;
  /** Continuous proportions, all as a fraction of length (the two tapers are ratios of the hull section at the nose and stern). */
  beam: number; depth: number; taper: number; tailTaper: number; fwdAt: number; habR: number; wingSpan: number; wingSweep: number; radSpan: number; nozzleR: number;
  /** Manufacturer language (ISL-146). Classic faction hulls carry the defaults: bilateral, no fins, flank radiators, no window or panel pattern, a forward deckhouse, Mk II, size M. */
  maker?: string; symmetry: Symmetry; fins: FinRule; deck: DeckRule; radLayout: RadiatorLayout; windows: WindowPattern; panels: PanelPattern; mk: MkTier; sizeVariant: SizeVariant;
}

const q = (v: number, step = 0.05) => Math.round(v / step);
const SIZE_STEPS: Record<SizeVariant, number> = { S: -1, M: 0, L: 1, XL: 2, capital: 3 };

export function planShip(def: ShipDef, faction?: string): ShipPlan {
  const styleId = def.faction ?? faction ?? 'independent';
  const { style, parent, twist, maker } = resolveHullStyle(styleId, def.maker);
  const lang = maker ? style.lang : undefined;
  // a variant keeps its base hull's design; its swaps show as fittings. A maker build is seeded by maker too, so each yard's build of one hull differs.
  const seedKey = `${def.variantOf ?? def.id}|${styleId}${maker ? `|${maker.id}` : ''}`;
  const r = new RNG(seedKey);
  const sc = def.sizeClass, role = def.role, cls = def.cls;
  const spine = lang ? PRIM_SPINE[lang.primitive] : SHAPE_SPINE[def.shape] ?? 'blade', base = BASE[spine];
  const has = (re: RegExp) => re.test(cls);
  const j = (a = 0.8, b = 1.25) => r.range(a, b);
  const mk: MkTier = def.mk ?? 2, sizeVariant: SizeVariant = def.sizeVariant ?? 'M';

  let fwd: FwdKind, hab: HabKind, wings: WingKind, nozzles: number, drive: DriveKind, radiators: number;
  const habs = style.hab.filter(h => h !== 'none');
  if (!lang) {
    fwd = spine === 'disc' ? 'cockpit' : r.pick(role === 'war' && sc >= 3 ? [...style.fwd, 'prow' as FwdKind] : style.fwd);
    hab = def.shape === 'ring' ? (sc >= 5 && habs.includes('wheel') ? 'wheel' : 'ring')
      : role === 'civ' ? (habs.length ? (sc >= 5 && habs.includes('wheel') ? 'wheel' : r.pick(habs)) : 'modules')
      : sc >= 3 && role !== 'war' && habs.length ? r.pick(style.hab) : sc >= 4 && habs.length ? r.pick(style.hab) : 'none';
    wings = spine === 'disc' || (spine === 'block' && role !== 'war') ? 'none' : r.pick(style.wings);
    nozzles = [0, r.int(1, 2), r.int(2, 3), r.int(3, 4), r.int(4, 5), r.int(5, 6), r.int(6, 8)][sc];
    drive = nozzles === 1 ? 'single' : nozzles === 2 ? 'twin' : nozzles <= 4 ? 'cluster' : 'bank';
    radiators = (role === 'war' ? Math.max(0, sc - 2) : sc >= 4 ? 1 : 0) + (role === 'explore' ? 1 : 0) + (sc >= 3 ? r.int(0, 1) : 0);
  } else {
    // the maker decided: one nose, one hab rule, one wing rule, one engine layout. Role and size still gate what makes sense.
    fwd = spine === 'disc' && style.fwd[0] !== 'dish' ? 'cockpit' : style.fwd[0];
    const h0 = style.hab[0];
    hab = (h0 === 'ring' || h0 === 'wheel') && sc <= 1 ? 'none' : h0 === 'wheel' && sc < 4 ? 'ring' : h0 === 'none' && role === 'civ' && sc >= 3 ? 'modules' : h0;
    wings = spine === 'disc' ? 'none' : style.wings[0];
    const n = [0, r.int(1, 2), r.int(2, 3), r.int(3, 4), r.int(4, 5), r.int(5, 6), r.int(6, 8)][sc];
    drive = lang.engines;
    nozzles = drive === 'single' ? 1 : drive === 'twin' ? 2 : drive === 'outboard' ? (sc >= 4 ? 4 : 2) : drive === 'ring' ? Math.max(lang.symmetry === 'radial3' ? 3 : 4, n) : drive === 'bank' ? Math.max(4, n) : Math.max(3, n);
    radiators = (role === 'war' ? Math.max(0, sc - 2) : sc >= 4 ? 1 : 0) + (role === 'explore' ? 1 : 0) + lang.extraRadiators;
    if (lang.radiators === 'none') radiators = 0; else if (lang.radiators !== 'flank' && radiators === 0) radiators = 1;
  }

  const extras: Extra[] = [];
  if (role === 'trade') extras.push(has(/tanker|crude/i) ? 'tanks' : 'cargo');
  if (role === 'mine') extras.push(has(/factory|processor|platform|excavator|titan/i) ? 'stacks' : 'drill', has(/carrier|barge|dredge/i) ? 'cargo' : 'tanks');
  if (role === 'explore') extras.push('array');
  if (role === 'civ' && sc >= 3 && !lang) extras.push('windows');
  if (role === 'war' && has(/missile|arsenal|torpedo|gunship cruiser/i)) extras.push('cells');
  if (has(/carrier|mothership/i)) extras.push('hangar');
  if (style.jagged || twist === 3) extras.push('spikes');
  if (role === 'war' && sc >= 5) extras.push('citadel');
  if (has(/tanker|crude/i) && !extras.includes('tanks')) extras.push('tanks');
  // Mk tier and size show on the hull: a Mk I has its plumbing outside, a Mk IV+ a sensor mast, a Mk V an armour belt; big builds carry flank pods.
  if (mk === 1) extras.push('pipes');
  if (mk >= 4) extras.push('mast');
  if (mk === 5) extras.push('belt');
  if (SIZE_STEPS[sizeVariant] > 0) extras.push('pods');

  const wingK = spine === 'wedge' ? 0.5 : 1;
  return {
    id: def.id, style: styleId, parent, sizeClass: sc, role, L: shipLength(def), seed: hashStr(seedKey),
    spine, cross: style.cross, fwd, hab, wings, drive, nozzles, radiators, extras: [...new Set(extras)], decal: style.decal, jagged: !!style.jagged, detail: style.detail * (0.7 + 0.15 * mk),
    ...(lang ? {
      beam: base.beam * style.beam * j(0.96, 1.04), depth: base.depth * lang.depth * j(0.96, 1.04), taper: Math.min(1, base.taper * lang.taper), tailTaper: Math.min(1, Math.max(0.3, TAIL[spine] * lang.tailTaper)),
      fwdAt: lang.fwdAt, habR: j(0.2, 0.34), wingSpan: lang.wingSpan * wingK, wingSweep: lang.wingSweep, radSpan: lang.radSpan, nozzleR: lang.nozzleR / Math.sqrt(Math.max(1, nozzles) / 2),
      maker: maker!.id, symmetry: lang.symmetry, fins: lang.fins, deck: lang.deck, radLayout: lang.radiators, windows: lang.windows, panels: lang.panels,
    } : {
      beam: base.beam * style.beam * j(), depth: base.depth * j(0.85, 1.2), taper: Math.min(1, base.taper * j(0.8, 1.3)), tailTaper: TAIL[spine],
      fwdAt: j(0.16, 0.34), habR: j(0.2, 0.34), wingSpan: j(0.16, 0.5) * wingK, wingSweep: j(0.1, 0.32), radSpan: j(0.14, 0.3), nozzleR: j(0.028, 0.05) / Math.sqrt(Math.max(1, nozzles) / 2),
      symmetry: 'bilateral' as Symmetry, fins: 'none' as FinRule, deck: 'fore' as DeckRule, radLayout: 'flank' as RadiatorLayout, windows: 'none' as WindowPattern, panels: 'smooth' as PanelPattern,
    }),
    mk, sizeVariant,
  };
}

/** Structural signature: the part set plus quantised proportions. Two base hulls of one size class must never share one. */
export function planSignature(p: ShipPlan): string {
  const lang = p.maker ? `/${p.symmetry}.${p.fins}.${p.deck}.${p.radLayout}.${p.windows}.${p.panels}.tt${q(p.tailTaper)}` : '';
  return [p.spine, p.cross, p.fwd, p.hab, p.wings, `${p.drive}${p.nozzles}`, `rad${p.radiators}`, [...p.extras].sort().join('+') || '-', p.decal,
    `b${q(p.beam)}d${q(p.depth, 0.02)}t${q(p.taper)}f${q(p.fwdAt, 0.04)}h${q(p.habR, 0.04)}w${q(p.wingSpan)}s${q(p.wingSweep, 0.04)}r${q(p.radSpan, 0.04)}n${q(p.nozzleR, 0.006)}`].join('/') + lang;
}

/** Merged ship geometry for a hull in a style and fit. Owned by a ShipKit. */
export interface ShipGeom { body: THREE.BufferGeometry; lights: THREE.BufferGeometry | null; engines: number[][]; len: number; }

/** Hull-local frame shared with the mount builder: where the upper, lower and side surfaces are, and where parts have been put. */
export interface BuildCtx { pb: PartBuilder; plan: ShipPlan; L: number; r: RNG; engines: number[][]; top: number; bot: number; half: number; noseX: number; nozzleY: number }

/** Size classes that get a far-away mesh (THREE.LOD in meshes.ts). */
export const LOD_FROM_SIZE_CLASS = 5;

export function buildShip(def: ShipDef, faction?: string, fit: Fit = NO_FIT, lod = 0): { geom: ShipGeom; plan: ShipPlan } {
  return buildFromPlan(def, planShip(def, faction), fit, lod);
}

/** The geometry of a given plan (buildShip is planShip, then this): a test or a tool can vary one plan field and build again. */
export function buildFromPlan(def: ShipDef, plan: ShipPlan, fit: Fit = NO_FIT, lod = 0): { geom: ShipGeom; plan: ShipPlan } {
  const { L } = plan, far = lod > 0;
  const r = new RNG(plan.seed ^ 0x5bd1e995);
  const pb = new PartBuilder(), engines: number[][] = [];
  const P = (z: Zone, g: THREE.BufferGeometry, x = 0, y = 0, zz = 0) => pb.part(z, g, x, y, zz);
  const seg = far ? 6 : plan.sizeClass >= 3 ? 10 : 8;
  const body = (len: number, w: number, h: number, nt: number, tt: number) => plan.cross === 'round' ? tube(len, w, h, nt, tt, seg) : taperBox(len, w, h, nt, tt);
  const W = L * plan.beam, H = L * plan.depth;
  let half = W / 2, top = H / 2;
  const radialN = plan.symmetry === 'radial3' ? 3 : plan.symmetry === 'radial4' ? 4 : 0, asym = plan.symmetry === 'asymmetric', stacked = plan.symmetry === 'stacked';
  /** `n` copies of a part spun about the spine (the part is given in the +Y, +Z half-plane at (x, y, z)). */
  const radial = (zone: Zone, g: THREE.BufferGeometry, x: number, y: number, z: number, n: number, phase = 0) => {
    for (let i = 0; i < n; i++) { const c = i === n - 1 ? g : g.clone(); c.translate(0, y, z); c.rotateX(phase + i * TAU / n); P(zone, c, x, 0, 0); }
  };

  // ---- spine
  const tt = plan.tailTaper, mk = !!plan.maker;
  /**
   * The deckhouse on a slab, twin, lattice or disc hull: where the language puts it. Classic hulls keep the ISL-53 forward house
   * (and their `top`), so their meshes are unchanged; a maker build raises `top` to the house so masts and greebles sit on it.
   */
  const deckhouse = (y: number, wk = 0.75, hk = 0.55) => {
    const d = plan.deck, len = L * 0.2, shift = mk ? (plan.fwdAt - 0.22) * L * 0.8 : 0; // a maker's forward-section setting slides its house along the hull
    if (d === 'flat') { if (mk) { P(Zone.Secondary, box(L * 0.46, H * 0.14, W * 0.72), shift, y - H * hk * 0.5 + H * 0.07, 0); top = Math.max(top, y - H * hk * 0.5 + H * 0.14); } return; }
    if (d === 'stepped') { P(Zone.Paint, box(L * 0.42, H * 0.3, W * 0.98), L * 0.22 + shift * 0.5, y - H * hk * 0.5 + H * 0.35, 0); P(Zone.Secondary, taperBox(L * 0.14, W * wk, H * hk * 1.3, 0.8, 0.9), -L * 0.3 + shift * 0.5, y + H * hk * 0.15, 0); top = Math.max(top, y + H * hk * 0.8); return; }
    const x = (d === 'fore' ? L * 0.3 : d === 'mid' ? 0 : -L * 0.32) + shift, tall = d === 'aft' ? 1.6 : d === 'mid' ? 1.25 : 1;
    P(Zone.Secondary, taperBox(len, W * wk, H * hk * tall, d === 'fore' ? 0.6 : 0.85, d === 'fore' ? 1 : 0.9), x, y + H * hk * (tall - 1) / 2, 0);
    if (mk) top = Math.max(top, y + H * hk * tall * 0.5);
  };
  switch (plan.spine) {
    case 'blade': P(Zone.Paint, body(L, W, H, plan.taper, tt)); break;
    case 'needle': P(Zone.Paint, body(L, W, H, plan.taper, tt)); P(Zone.Dark, new THREE.ConeGeometry(W * 0.35, L * 0.1, 6).rotateZ(-Math.PI / 2), L * 0.54, 0, 0); break;
    case 'wedge': { // the dorsal hump is the wedge's deckhouse: a maker's deck rule places it (classic hulls: amidships-aft)
      P(Zone.Paint, body(L, W, H, plan.taper, tt));
      const d = mk ? plan.deck : 'mid', hx = d === 'fore' ? L * 0.06 : d === 'aft' ? -L * 0.28 : -L * 0.12;
      if (d !== 'flat') P(Zone.Dark, taperBox(L * (d === 'stepped' ? 0.3 : 0.45), W * 0.43, H * 0.7, 0.4, 0.8), hx, H * 0.7, 0);
      if (d === 'stepped') P(Zone.Dark, taperBox(L * 0.2, W * 0.3, H * 0.5, 0.5, 0.9), L * 0.18, H * 0.6, 0);
      top = d === 'flat' ? H * 0.55 : H * 1.05; break;
    }
    case 'block': P(Zone.Paint, body(L, W, H, plan.taper, tt)); top = H * 0.95; deckhouse(H * 0.65); break;
    case 'twin': {
      const off = mk ? L * plan.beam * 1.25 : L * 0.2; pb.pair(Zone.Paint, body(L, W, H, plan.taper, tt), 0, 0, off);
      P(Zone.Dark, box(L * 0.4, H * 0.45, off * 2), -L * 0.05, 0, 0); top = H * 0.8; half = off + W / 2;
      if (mk) deckhouse(H * 0.45, 0.85, 0.75); else P(Zone.Secondary, taperBox(L * 0.36, W * 0.85, H * 0.75, 0.35), L * 0.1, H * 0.45, 0); break;
    }
    case 'disc': {
      // a maker's saucer: its beam sets the radius, its nose taper how much of a cone the top is, its tail taper the boom, its deck rule a turret
      const R = mk ? W / 2 : L * 0.4, topR = mk ? 0.4 + 0.5 * plan.taper : 0.82, boom = mk ? L * (0.2 + 0.35 * tt) : L * 0.5;
      P(Zone.Paint, new THREE.CylinderGeometry(R * topR, R, H, far ? 10 : 14), L * 0.08, 0, 0);
      P(Zone.Secondary, taperBox(boom, W * (mk ? 0.12 + 0.1 * (1 - tt) : 0.2), H * 0.9, 1, 0.7), L * 0.08 - R - boom * 0.5 + L * 0.02 * (mk ? 0 : 1) + (mk ? 0 : (-L * 0.3) - (L * 0.08 - R - boom * 0.5 + L * 0.02)), 0, 0);
      half = R; top = H * 0.55;
      if (mk && plan.deck !== 'fore' && plan.deck !== 'flat') { const x = plan.deck === 'mid' ? L * 0.08 : plan.deck === 'aft' ? L * 0.08 - R * 0.6 : L * 0.08 + R * 0.5; P(Zone.Secondary, disc(R * (plan.deck === 'stepped' ? 0.5 : 0.3), H * 0.8, far ? 8 : 10), x, H * 0.5, 0); top = H * 0.9; }
      break;
    }
    case 'trunk':
      P(Zone.Paint, body(L, W, H, plan.taper, tt)); P(Zone.Paint, taperBox(L * 0.3, W * 2.2, H * 1.35, 0.3, 0.9), L * 0.3, 0, 0);
      P(Zone.Dark, taperBox(L * 0.34, W * 2.8, H * 1.5, 0.8, 0.9), -L * 0.3, 0, 0); half = W * 1.4; top = H * 0.75; break;
    case 'spindle': P(Zone.Paint, tube(L, W, H, plan.taper, tt, seg)); break;
    case 'hammer': // a slim body with a wide blunt head: bridge and sensors live in the head
      P(Zone.Paint, body(L * 0.78, W, H, 0.9, tt), -L * 0.11, 0, 0);
      P(Zone.Dark, taperBox(L * 0.24, W * 2.1, H * 1.15, 0.75, 0.9), L * 0.37, 0, 0);
      P(Zone.Secondary, box(L * 0.1, H * 0.5, W * 1.7), L * 0.34, H * 0.7, 0); top = H * 0.6; break;
    case 'cathedral': // decks stacked upward: the hull is taller than it is wide
      P(Zone.Paint, body(L, W, H, plan.taper, tt));
      P(Zone.Secondary, taperBox(L * 0.62, W * 0.72, H * 0.8, 0.55, 0.85), -L * 0.08, H * 0.85, 0);
      P(Zone.Dark, taperBox(L * 0.38, W * 0.45, H * 0.65, 0.5, 0.85), -L * 0.14, H * 1.55, 0); top = H * 1.9; break;
    case 'lattice': { // an open truss: longerons, frames and end modules
      const lw = W * 0.055;
      P(Zone.Dark, rod(L * 0.92, W * 0.1, 6), 0, 0, 0);
      for (const [sy, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) P(Zone.Dark, box(L * 0.8, lw, lw), -L * 0.04, sy * H * 0.42, sz * W * 0.42);
      const frames = far ? 2 : 3 + (plan.sizeClass >> 1);
      for (let i = 0; i < frames; i++) P(Zone.Secondary, box(L * 0.02, H * 0.92, W * 0.92), -L * 0.42 + i * L * 0.76 / Math.max(1, frames - 1), 0, 0);
      P(Zone.Paint, taperBox(L * 0.22, W * 0.95, H * 0.95, plan.taper, 0.9), L * 0.4, 0, 0);
      P(Zone.Paint, box(L * 0.18, H * 0.85, W * 0.85), -L * 0.4, 0, 0); top = H * 0.46;
      if (mk && plan.deck !== 'fore') deckhouse(H * 0.46, 0.6, 0.5); break;
    }
    case 'pod': { // short tanks and spheres bundled around a core
      P(Zone.Dark, rod(L, W * 0.3, 6), 0, 0, 0);
      const n = far ? 3 : 3 + Math.min(2, plan.sizeClass >> 1), sr = Math.max(W, H) * 0.62;
      for (let i = 0; i < n; i++) {
        const x = -L * 0.3 + i * L * 0.6 / Math.max(1, n - 1), g = i % 2 ? new THREE.SphereGeometry(sr, far ? 6 : 8, far ? 4 : 6) : rod(L * 0.16, sr * 0.8, far ? 6 : 8);
        if (radialN) radial(i % 2 ? Zone.Paint : Zone.Secondary, g, x, sr * 0.9, 0, radialN, i * 0.4);
        else pb.pair(i % 2 ? Zone.Paint : Zone.Secondary, g, x, (i % 2 ? 1 : -1) * sr * 0.3, sr * 0.9);
      }
      P(Zone.Paint, taperBox(L * 0.2, W * 0.9, H * 0.9, plan.taper, 0.8), L * 0.42, 0, 0); half = W * 0.5 + sr * 1.3; top = Math.max(H / 2, sr * 1.3); break;
    }
  }
  const bot = -Math.max(top * 0.8, H * 0.5);

  // ---- forward section
  const noseX = L * 0.5, noseZ = asym ? half * 0.45 : 0; // an asymmetric build puts its bridge to one side
  if (plan.fwd === 'bridge') {
    P(Zone.Secondary, box(L * 0.1, L * 0.05 + H * 0.2, L * 0.09), L * plan.fwdAt - L * 0.05, top + L * 0.025, noseZ);
    if (!far) pb.light(LightKind.Glass, taperBox(L * 0.09, L * 0.03, L * 0.07, 0.4, 0.8), L * plan.fwdAt - L * 0.01, top + L * 0.05 + H * 0.1, noseZ);
  } else if (plan.fwd === 'prow') {
    P(Zone.Dark, taperBox(L * 0.18, W * 0.85, H * 1.1, 0.3, 1), L * 0.42, 0, 0);
    if (!far) pb.light(LightKind.Glass, taperBox(L * 0.1, L * 0.03, L * 0.05, 0.3, 0.6), L * 0.18, top + L * 0.012, noseZ);
  } else if (plan.fwd === 'dish') {
    P(Zone.Secondary, rod(L * 0.06, L * 0.012, 5), L * plan.fwdAt, top + L * 0.03, noseZ);
    P(Zone.Secondary, disc(L * 0.055, L * 0.008, far ? 8 : 10), L * plan.fwdAt, top + L * 0.06, noseZ);
    if (!far) pb.light(LightKind.Glass, taperBox(L * 0.1, L * 0.03, L * 0.05, 0.3, 0.6), L * 0.18, top + L * 0.012, noseZ);
  } else if (plan.fwd === 'ram') { // a long armoured spike with the glass well back
    P(Zone.Dark, new THREE.ConeGeometry(Math.min(W, H) * 0.4, L * 0.22, 6).rotateZ(-Math.PI / 2), noseX + L * 0.08, 0, 0);
    P(Zone.Dark, box(L * 0.1, H * 1.15, W * 1.1), L * 0.42, 0, 0);
    if (!far) pb.light(LightKind.Glass, taperBox(L * 0.08, L * 0.025, L * 0.05, 0.3, 0.6), L * 0.1, top + L * 0.01, noseZ);
  } else if (plan.fwd === 'blunt') { // a flat face and a low wheelhouse
    P(Zone.Secondary, box(L * 0.07, H * 1.08, W * 1.08), L * 0.45, 0, 0);
    P(Zone.Dark, box(L * 0.08, L * 0.03 + H * 0.15, L * 0.07), L * plan.fwdAt, top + L * 0.018, noseZ);
    if (!far) pb.light(LightKind.Glass, box(L * 0.03, L * 0.02, L * 0.06), L * plan.fwdAt + L * 0.045, top + L * 0.025, noseZ);
  } else if (plan.spine !== 'disc') { if (!far) pb.light(LightKind.Glass, taperBox(L * 0.14, L * 0.07, L * 0.05, 0.3, 0.6), L * 0.18, top + L * 0.012, noseZ); }
  else if (!far) pb.light(LightKind.Glass, new THREE.SphereGeometry(L * 0.16, 10, 6, 0, TAU, 0, Math.PI / 2), L * 0.08, H * 0.5, 0);
  if (asym) P(Zone.Dark, taperBox(L * 0.55, W * 0.28, H * 0.5, 0.6, 0.8), -L * 0.05, 0, -(half + W * 0.16)); // the counterweight boom on the other side

  // ---- hab ring, wheel or modules
  if (plan.hab === 'ring' || plan.hab === 'wheel') {
    const R = L * plan.habR * (plan.hab === 'wheel' ? 1.5 : 1), x = -L * 0.08;
    P(Zone.Secondary, ring(R, L * (plan.hab === 'wheel' ? 0.04 : 0.03), far ? 12 : 18, far ? 4 : 5).rotateZ(Math.PI / 2), x, 0, 0);
    // rings turn about the spine axis: ring() lies in XZ, so tip it to face X
    for (let i = 0; i < (plan.hab === 'wheel' ? 4 : 2); i++) P(Zone.Dark, spoke(R, L * 0.012, 0).rotateY(-Math.PI / 2).rotateX(i * TAU / (plan.hab === 'wheel' ? 4 : 2)), x, 0, 0);
    half = Math.max(half, R); top = Math.max(top, R * 0.6);
  } else if (plan.hab === 'modules') {
    const n = 2 + (plan.sizeClass >> 1);
    if (radialN) for (let i = 0; i < n; i++) radial(Zone.Secondary, rod(L * 0.11, L * 0.035, far ? 5 : 7), -L * 0.28 + i * L * 0.5 / n, 0, half + L * 0.035, radialN, i * 0.3);
    else if (stacked) for (let i = 0; i < n; i++) { P(Zone.Secondary, rod(L * 0.11, L * 0.035, far ? 5 : 7), -L * 0.28 + i * L * 0.5 / n, top + L * 0.035, 0); P(Zone.Secondary, rod(L * 0.11, L * 0.035, far ? 5 : 7), -L * 0.28 + i * L * 0.5 / n, bot - L * 0.035, 0); }
    else for (let i = 0; i < n; i++) pb.pair(Zone.Secondary, rod(L * 0.11, L * 0.035, far ? 5 : 7), -L * 0.28 + i * L * 0.5 / n, 0, half + L * 0.035);
    if (!stacked) half += L * 0.07; else top += L * 0.07;
  }

  // ---- wings and pylons (one side only on an asymmetric build; spun about the spine on a radial one)
  const span = L * plan.wingSpan, wx = -L * 0.12;
  const sides = (zone: Zone, g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    if (radialN) radial(zone, g, x, y, z, radialN, Math.PI / 2); else if (asym) P(zone, g, x, y, z); else pb.pair(zone, g, x, y, z);
  };
  if (plan.wings === 'swept') sides(Zone.Paint, wing(span, L * 0.4, L * plan.wingSweep, L * 0.035), wx, 0, half * 0.6);
  else if (plan.wings === 'delta') sides(Zone.Paint, wing(span * 1.1, L * 0.58, L * plan.wingSweep * 1.4, L * 0.03), -L * 0.2, 0, half * 0.5);
  else if (plan.wings === 'canard') { sides(Zone.Paint, wing(span * 0.7, L * 0.3, L * plan.wingSweep, L * 0.03), -L * 0.22, 0, half * 0.6); sides(Zone.Secondary, wing(span * 0.35, L * 0.12, L * plan.wingSweep * 0.5, L * 0.02), L * 0.3, top * 0.3, half * 0.7); }
  else if (plan.wings === 'pylon') {
    sides(Zone.Secondary, box(L * 0.2, L * 0.03, span * 0.8), wx + L * 0.05, 0, half * 0.6 + span * 0.4);
    sides(Zone.Dark, rod(L * 0.26, L * 0.032, far ? 5 : 7), wx + L * 0.05, 0, half * 0.6 + span * 0.85);
  } else if (plan.wings === 'fin') {
    P(Zone.Paint, wing(L * (0.1 + plan.wingSpan * 0.3), L * 0.3, L * 0.18, L * 0.025).rotateX(-Math.PI / 2), -L * 0.32, top * 0.6, 0);
    sides(Zone.Secondary, wing(L * plan.wingSpan * 0.5, L * 0.26, L * 0.2, L * 0.025).rotateX(0.5), -L * 0.28, 0, half * 0.5);
  } else if (plan.wings === 'strake') sides(Zone.Secondary, wing(L * 0.1 + span * 0.35, L * 0.34, L * 0.05, L * 0.03), L * 0.12, 0, half * 0.8);
  const wingZ = plan.wings === 'none' ? 0 : half * 0.6 + span * 0.6;

  // ---- fins (ISL-146): tail surfaces apart from the wings
  const finG = (k = 1) => wing(L * (0.08 + plan.wingSpan * 0.25) * k, L * 0.26, L * 0.14, L * 0.022);
  if (plan.fins === 'dorsal') P(Zone.Paint, finG().rotateX(-Math.PI / 2), -L * 0.36, top * 0.7, 0);
  else if (plan.fins === 'ventral') P(Zone.Paint, finG().rotateX(Math.PI / 2), -L * 0.36, bot * 0.7, 0);
  else if (plan.fins === 'twin') pb.pair(Zone.Paint, finG(0.8).rotateX(-Math.PI / 2 + 0.55), -L * 0.36, top * 0.6, half * 0.45);
  else if (plan.fins === 'x') radial(Zone.Paint, finG(0.8).rotateX(-Math.PI / 2), -L * 0.36, Math.max(top, half) * 0.5, 0, 4, Math.PI / 4);
  if (stacked && plan.fins === 'dorsal') P(Zone.Paint, finG().rotateX(Math.PI / 2), -L * 0.36, bot * 0.7, 0); // a stacked build mirrors its fin below

  // ---- radiators: panels held off the hull, edge-on to the nose. Layout by language: flank, dorsal (upright), wrap (rings), tail (fletching)
  const t = L * 0.007;
  for (let i = 0; i < plan.radiators; i++) {
    const x = -L * 0.3 + i * L * 0.5 / Math.max(2, plan.radiators);
    if (plan.radLayout === 'dorsal') { P(Zone.Dark, box(L * 0.1, L * plan.radSpan, t), x, top + L * plan.radSpan * 0.5, 0); if (stacked || i % 2) P(Zone.Dark, box(L * 0.1, L * plan.radSpan, t), x, bot - L * plan.radSpan * 0.5, 0); }
    else if (plan.radLayout === 'wrap') {
      // a flat annulus around the hull body: sized off the body's own section, not the tower, wings or hab ring that raised `top`
      // and `half` (a stacked cathedral once got a solid plate wider than the ship here). A twin hull wraps both hulls.
      const bodyR = Math.max(W, H) * 0.5, inner = (plan.spine === 'twin' ? Math.max(bodyR, half) : bodyR) * 0.95, w = L * plan.radSpan * 0.5;
      const g = ring(inner + w / 2, w / 2, far ? 8 : 12, 4).rotateZ(Math.PI / 2); g.scale(0.2, 1, 1); P(Zone.Dark, g, x, 0, 0);
    }
    else if (plan.radLayout === 'tail') radial(Zone.Dark, box(L * 0.14, L * plan.radSpan * 0.8, t), -L * 0.38 + i * L * 0.04, Math.max(top, half) * 0.6 + L * plan.radSpan * 0.4, 0, radialN || 4, i % 2 ? Math.PI / 4 : 0);
    else if (radialN) radial(Zone.Dark, box(L * 0.1, t, L * plan.radSpan), x, 0, half + L * plan.radSpan * 0.5, radialN);
    else pb.pair(Zone.Dark, box(L * 0.1, t, L * plan.radSpan), x, top * 0.35 * (i % 2 ? -1 : 1), half + L * plan.radSpan * 0.5);
  }

  // ---- role extras
  const exs = plan.extras;
  if (exs.includes('cargo')) {
    const cols = plan.spine === 'block' || plan.spine === 'twin' ? 3 : 2, rows = far ? 2 : 2 + plan.sizeClass, cw = (half * 1.6) / cols;
    for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++)
      if (r.chance(0.82)) P((i + k) % 3 === 0 ? Zone.Secondary : Zone.Dark, box(L * 0.7 / rows * 0.9, L * 0.05, cw * 0.9), -L * 0.38 + i * L * 0.7 / rows, top + L * 0.028, (k - (cols - 1) / 2) * cw);
  }
  if (exs.includes('tanks')) for (let i = 0; i < 2 + (plan.sizeClass >> 1); i++) pb.pair(Zone.Paint, rod(L * 0.2, L * 0.055, far ? 6 : 9), -L * 0.28 + i * L * 0.22, -L * 0.01, half + L * 0.055);
  if (exs.includes('stacks')) for (let i = 0; i < 3; i++) P(Zone.Dark, rod(L * 0.16, L * 0.022, 6).rotateZ(Math.PI / 2), -L * 0.22 + i * L * 0.1, top + L * 0.08, (i - 1) * half * 0.4);
  if (exs.includes('drill')) { P(Zone.Secondary, new THREE.ConeGeometry(L * 0.07, L * 0.16, 7).rotateZ(-Math.PI / 2), noseX + L * 0.02, 0, 0); pb.pair(Zone.Dark, box(L * 0.2, L * 0.02, L * 0.02), noseX - L * 0.1, 0, L * 0.06); }
  if (exs.includes('array')) {
    P(Zone.Secondary, rod(L * 0.2, L * 0.008, 4).rotateZ(Math.PI / 2), -L * 0.05, top + L * 0.1, 0);
    P(Zone.Paint, disc(L * 0.1, L * 0.008, far ? 8 : 12), -L * 0.05, top + L * 0.2, 0);
  }
  if (exs.includes('hangar')) {
    for (let s = -1; s <= 1; s += 2) {
      P(Zone.Dark, box(L * 0.3, H * 0.55, L * 0.012), -L * 0.05, -H * 0.1, s * (half + L * 0.002));
      if (!far) pb.light(LightKind.Faction, box(L * 0.28, L * 0.006, L * 0.004), -L * 0.05, -H * 0.1 + H * 0.32, s * (half + L * 0.008));
    }
  }
  if (exs.includes('cells') && !far) {
    const n = 2 + plan.sizeClass;
    for (let i = 0; i < n; i++) P(Zone.Dark, box(L * 0.05, L * 0.012, L * 0.07), L * 0.05 + (i % 3) * L * 0.07, top + L * 0.006, (Math.floor(i / 3) - 0.5) * L * 0.09);
  }
  if (exs.includes('citadel')) P(Zone.Secondary, taperBox(L * 0.2, W * 1.1, L * 0.05, 0.5, 0.9), -L * 0.02, top + L * 0.025, 0);
  if (exs.includes('spikes') && !far) for (let i = 0; i < 3 + plan.sizeClass; i++) pb.pair(Zone.Dark, new THREE.ConeGeometry(L * 0.012, L * r.range(0.05, 0.12), 4).rotateZ(-Math.PI / 2 + r.range(-0.4, 0.4)), L * r.range(-0.3, 0.35), r.range(-0.4, 0.4) * H, half * r.range(0.55, 1) + L * 0.012);
  if (exs.includes('windows') && !far) for (let i = 0; i < 5; i++) pb.light(LightKind.Faction, box(L * 0.04, L * 0.008, L * 0.004), -L * 0.28 + i * L * 0.1, H * 0.2, half + L * 0.002), pb.light(LightKind.Faction, box(L * 0.04, L * 0.008, L * 0.004), -L * 0.28 + i * L * 0.1, H * 0.2, -half - L * 0.002);
  // Mk and size fittings (ISL-146)
  if (exs.includes('pipes')) pb.pair(Zone.Dark, rod(L * 0.5, L * 0.012, 5), -L * 0.08, top * 0.5, half + L * 0.012); // Mk I: plumbing run outside the hull
  if (exs.includes('mast')) { P(Zone.Dark, rod(L * 0.14, L * 0.006, 4).rotateZ(Math.PI / 2), -L * 0.22, top + L * 0.07, 0); P(Zone.Secondary, box(L * 0.03, L * 0.012, L * 0.05), -L * 0.22, top + L * 0.14, 0); } // Mk IV+: sensor mast
  if (exs.includes('belt')) pb.pair(Zone.Paint, box(L * 0.5, (top - bot) * 0.5, L * 0.014), -L * 0.02, (top + bot) / 2, half + L * 0.005); // Mk V: armour belt
  if (exs.includes('pods')) for (let i = 0; i < SIZE_STEPS[plan.sizeVariant]; i++) pb.pair(Zone.Secondary, rod(L * 0.18, L * 0.03, far ? 5 : 7), -L * 0.3 + i * L * 0.2, bot * 0.5, half + L * 0.03 + L * 0.012 * i); // L/XL/capital: flank pods per size step

  // ---- window and panel patterns (ISL-146): the maker's skin
  if (!far) {
    // window bands and frame rings hug the hull body (its own section, not the wings or hab ring that widened `half` and `top`)
    const wy = top * 0.55, nw = 4 + plan.sizeClass, bodyR = Math.max(W, H) * 0.5;
    if (plan.windows === 'strip') for (const s of [1, -1]) pb.light(LightKind.Faction, box(L * 0.42, L * 0.006, L * 0.004), -L * 0.02, wy, s * (half + L * 0.002));
    else if (plan.windows === 'dots') for (let i = 0; i < nw; i++) for (const s of [1, -1]) pb.light(LightKind.Faction, box(L * 0.014, L * 0.01, L * 0.004), -L * 0.3 + i * L * 0.5 / nw, wy, s * (half + L * 0.002));
    else if (plan.windows === 'bands') for (let i = 0; i < 2 + (plan.sizeClass >> 2); i++) pb.light(LightKind.Faction, ring(bodyR * 0.98, L * 0.004, 10, 3).rotateZ(Math.PI / 2), -L * 0.2 + i * L * 0.22, 0, 0);
    if (plan.panels === 'plated') for (let i = 0; i < 3; i++) pb.pair(Zone.Paint, box(L * 0.12, (top - bot) * 0.35, L * 0.006), -L * 0.26 + i * L * 0.2, (top + bot) / 2 + (i % 2 ? 1 : -1) * top * 0.15, half + L * 0.002);
    else if (plan.panels === 'ribbed') for (let i = 0; i < 3 + (plan.sizeClass >> 1); i++) P(Zone.Dark, ring(bodyR * 0.96 + L * 0.006, L * 0.006, 10, 3).rotateZ(Math.PI / 2), -L * 0.3 + i * L * 0.6 / (3 + (plan.sizeClass >> 1)), 0, 0);
    else if (plan.panels === 'riveted') for (let i = 0; i < 6; i++) pb.pair(Zone.Dark, box(L * 0.012, L * 0.012, L * 0.006), -L * 0.32 + i * L * 0.11, top * 0.3, half + L * 0.002);
  }

  // ---- greebles scale with size and the faction's love of detail
  const greebles = far ? 0 : Math.round(plan.sizeClass * 3 * plan.detail);
  for (let i = 0; i < greebles; i++) P(Zone.Dark, box(L * r.range(0.03, 0.08), L * 0.03, L * r.range(0.03, 0.08)), L * r.range(-0.35, 0.25), top + L * 0.012, L * r.range(-0.08, 0.08));
  if (!far) addDecals(pb, plan, top, half);

  // ---- drive cluster
  const nr = L * plan.nozzleR, n = plan.nozzles, ey = 0, rearX = -L * 0.5;
  const nozzleAt = (y: number, z: number, big = 1, x = rearX) => {
    P(Zone.Dark, rod(L * 0.07, nr * big, far ? 4 : 8, nr * big * 0.75), x + L * 0.025, y, z);
    pb.light(LightKind.Engine, box(L * 0.025, nr * big * 1.2, nr * big * 1.2), x - L * 0.008, y, z); engines.push([x - L * 0.005, y, z]);
  };
  const zspan = Math.max(nr * 2.2, Math.min(half * 0.9, nr * 2.6 * n));
  if (plan.drive === 'single') nozzleAt(ey, 0, 1.3 + (plan.maker ? plan.sizeClass * 0.12 : 0));
  else if (plan.drive === 'twin') { nozzleAt(ey, zspan * 0.5); nozzleAt(ey, -zspan * 0.5); }
  else if (plan.drive === 'cluster') { nozzleAt(ey, 0, 1.15); for (let i = 1; i < n; i++) { const a = i / (n - 1) * Math.PI - Math.PI / 2 + 0.2; nozzleAt(Math.min(top * 0.9, zspan * 0.7) * Math.cos(a) * 0.6, zspan * 0.8 * Math.sin(a)); } }
  else if (plan.drive === 'ring') { const R = Math.max(nr * 1.6, Math.min(half, top) * 0.7); for (let i = 0; i < n; i++) { const a = i / n * TAU + Math.PI / 2; nozzleAt(R * Math.sin(a), R * Math.cos(a)); } }
  else if (plan.drive === 'outboard') { // nozzle pods on pylons out past the flanks
    const rows = n / 2, zOut = half + L * 0.1;
    for (let i = 0; i < rows; i++) { const y = rows > 1 ? ((i % 2) - 0.5) * top * 1.2 : 0; pb.pair(Zone.Secondary, box(L * 0.12, L * 0.02, zOut - half + L * 0.02), rearX + L * 0.12, y, half + (zOut - half) / 2); nozzleAt(y, zOut, 0.9, rearX + L * 0.06); nozzleAt(y, -zOut, 0.9, rearX + L * 0.06); }
  }
  else if (stacked) for (let i = 0; i < n; i++) nozzleAt(((i % 2) - 0.5) * Math.max(nr * 2.4, top * 0.9), ((Math.floor(i / 2) - (Math.ceil(n / 2) - 1) / 2) / Math.max(1, Math.ceil(n / 2) - 1)) * zspan * 1.6);
  else for (let i = 0; i < n; i++) nozzleAt(((i % 2) - 0.5) * nr * 1.2 + top * 0.1, ((i - (n - 1) / 2) / Math.max(1, n - 1)) * zspan * 2);

  // ---- fitted modules: mounts at hardpoints, armour, extra drive, pods
  const ctx: BuildCtx = { pb, plan, L, r, engines, top, bot, half, noseX, nozzleY: ey };
  if (!far) addMounts(ctx, withVariant(def, fit), wingZ);

  // ---- lights: nozzle cores (above), nav lights on the extremities, a strobe and faction running lights
  if (!far) {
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
  }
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
