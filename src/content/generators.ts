// Seeded content generators (ISL-22, addendum A1 "procedural expansion"). Pure and deterministic: the same (seed, input)
// always yields the same records, so a save only needs the galaxy seed. Outputs are ordinary schema records that
// validatePack accepts; they inherit `ref` (and so the research entry) from the authored record they derive from.
//   hullVariant / yardVariants   hull variants from a part grammar (armour, drive or bay swaps)
//   qualityVariant               manufacturer quality tiers and faults for non-weapon modules
//   minorGroups                  2-4 minor groups (clans, unions, cults, cartels) per system
//   expandChains                 event chains from authored templates, `{pool}` slots filled from seeded picks (M5)

import { Rng } from '../core/rng';
import { sizeClassOfHull } from './schema';
import type { ChainTemplate, EventChain, Faction, ModuleDef, QualityTier, ShipDef } from './schema';

const hashStr = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** Independent stream per (seed, key): inserting or removing other records never changes this one's roll. */
const streamFor = (seed: number, key: string) => new Rng((seed ^ hashStr(key)) >>> 0);
const r1 = (n: number) => Math.round(n * 10) / 10;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

// ---------------------------------------------------------------- hull variants

export type VariantKind = 'armoured' | 'tuned' | 'hauler' | 'gunboat';
export const VARIANT_KINDS: readonly VariantKind[] = ['armoured', 'tuned', 'hauler', 'gunboat'];

interface VariantRule {
  suffix: string; tag: string;
  mul: Partial<Record<'cost' | 'hull' | 'mass' | 'cargo' | 'fuel' | 'accel' | 'turn' | 'speed' | 'power', number>>;
  /** Slot swaps: take one from `from`, give one to `to`. Skipped when `from` has none, so the total never grows. */
  swap: { from: keyof ShipDef['slots']; to: keyof ShipDef['slots'] };
  desc: string;
}
/** The part grammar: each variant trades one slot for another and shifts the matching stats. */
const RULES: Record<VariantKind, VariantRule> = {
  armoured: { suffix: 'Bulwark', tag: 'ar', mul: { cost: 1.25, hull: 1.25, mass: 1.12, accel: 0.92, turn: 0.95 }, swap: { from: 'U', to: 'D' }, desc: 'Yard-armoured: extra plating and a defence bay in place of a utility bay.' },
  tuned: { suffix: 'Swift', tag: 'tu', mul: { cost: 1.2, hull: 0.92, accel: 1.12, turn: 1.05, speed: 1.08 }, swap: { from: 'U', to: 'C' }, desc: 'Drive-swapped: a bigger engine bay buys speed at the cost of hull and cargo room.' },
  hauler: { suffix: 'Long-Haul', tag: 'hl', mul: { cost: 1.1, cargo: 1.35, fuel: 1.1, accel: 0.93, speed: 0.96 }, swap: { from: 'W', to: 'U' }, desc: 'Bay-swapped: a weapon mount given over to cargo and utility space.' },
  gunboat: { suffix: 'Gun', tag: 'gb', mul: { cost: 1.15, cargo: 0.7, mass: 1.05, turn: 0.97 }, swap: { from: 'U', to: 'W' }, desc: 'Weapons-swapped: a utility bay converted to an extra hardpoint.' },
};

/** Derive one variant of an authored hull. `seed` jitters stats by up to +-4% so two yards' variants differ a little. */
export function hullVariant(base: ShipDef, kind: VariantKind, seed = 0): ShipDef {
  const rule = RULES[kind];
  const rng = streamFor(seed, `${base.id}:${kind}`);
  const j = () => 1 + (rng.next() - 0.5) * 0.08;
  const m = (key: keyof VariantRule['mul'], v: number) => v * (rule.mul[key] ?? 1) * j();
  const slots = { ...base.slots };
  if (slots[rule.swap.from] > 0) { slots[rule.swap.from]--; slots[rule.swap.to]++; }
  const hull = Math.max(1, Math.round(m('hull', base.hull)));
  const { stdModules: _std, ...rest } = base; void _std; // a stock loadout fitted the old slots; variants are sold bare
  return {
    ...rest,
    id: `${base.id}-${rule.tag}`, name: `${base.name} ${rule.suffix}`, slots, variantOf: base.id,
    cost: Math.round(m('cost', base.cost) / 50) * 50 || 50, hull, sizeClass: sizeClassOfHull(hull), mass: Math.max(1, Math.round(m('mass', base.mass))),
    cargo: Math.round(m('cargo', base.cargo)), fuel: Math.max(0, r1(m('fuel', base.fuel))),
    accel: Math.max(1, Math.round(m('accel', base.accel))), turn: r1(Math.max(0.1, m('turn', base.turn))), speed: Math.max(1, Math.round(m('speed', base.speed))),
    desc: `${base.desc} ${rule.desc}`,
  };
}

/** The variants a faction's yard stocks for a set of hulls: 1-2 per hull, kinds chosen from the seed. */
export function yardVariants(hulls: readonly ShipDef[], yardSeed: number): ShipDef[] {
  const out: ShipDef[] = [];
  for (const h of hulls) {
    if (h.variantOf) continue; // never variants of variants
    const rng = streamFor(yardSeed, `yard:${h.id}`);
    const first = VARIANT_KINDS[rng.int(VARIANT_KINDS.length)];
    out.push(hullVariant(h, first, yardSeed));
    if (rng.next() < 0.5) {
      const second = VARIANT_KINDS[rng.int(VARIANT_KINDS.length)];
      if (second !== first) out.push(hullVariant(h, second, yardSeed));
    }
  }
  return out;
}

// ---------------------------------------------------------------- manufacturer quality tiers and faults

export interface QualityTierDef {
  label: string;
  /** Multiplier on positive stats (what the module gives). */
  stat: number;
  /** Multipliers on price, mass and power draw (draw only, generated power uses `stat`). */
  cost: number; mass: number; draw: number;
  /** Chance of a fault; faulty parts are 15% cheaper. */
  faultChance: number;
}
export const QUALITY: Record<QualityTier, QualityTierDef> = {
  surplus: { label: 'Surplus', stat: 0.88, cost: 0.6, mass: 1.1, draw: 1.1, faultChance: 0.4 },
  standard: { label: 'Standard', stat: 1, cost: 1, mass: 1, draw: 1, faultChance: 0.06 },
  prime: { label: 'Prime', stat: 1.12, cost: 1.5, mass: 0.95, draw: 0.92, faultChance: 0 },
  masterwork: { label: 'Masterwork', stat: 1.25, cost: 2.6, mass: 0.88, draw: 0.85, faultChance: 0 },
};

export interface FaultDef { id: string; name: string; stat?: number; mass?: number; draw?: number; }
export const FAULTS: readonly FaultDef[] = [
  { id: 'derated', name: 'Derated', stat: 0.88 },
  { id: 'power-hungry', name: 'Power-Hungry', draw: 1.25 },
  { id: 'heavy-cast', name: 'Heavy-Cast', mass: 1.25 },
  { id: 'flaky', name: 'Flaky', stat: 0.95, draw: 1.1 },
];

/** Original in-game makers. Each ships one tier of part; `faction` ties it to a yard if it has one. */
export interface Manufacturer { id: string; name: string; tier: QualityTier; faction?: string; }
export const MANUFACTURERS: readonly Manufacturer[] = [
  { id: 'scrapline', name: 'Scrapline Reclamation', tier: 'surplus' },
  { id: 'dunmark', name: 'Dunmark Works', tier: 'surplus' },
  { id: 'harbour-gear', name: 'Harbourgear Supply', tier: 'standard' },
  { id: 'kestrel-fab', name: 'Kestrel Fabrication', tier: 'standard' },
  { id: 'orrin-ind', name: 'Orrin Industrial', tier: 'standard' },
  { id: 'vael-dyn', name: 'Vael Dynamics', tier: 'prime' },
  { id: 'meridian-eng', name: 'Meridian Engineering', tier: 'prime', faction: 'concord' },
  { id: 'ostrava-house', name: 'House Ostrava Precision', tier: 'prime', faction: 'combine' },
  { id: 'lumen-atelier', name: 'Lumen Atelier', tier: 'masterwork', faction: 'covenant' },
  { id: 'aurelian-lab', name: 'Aurelian Laboratories', tier: 'masterwork' },
];

/** A manufacturer's version of an authored non-weapon module. Weapon modules are not varied (their records carry the figures). */
export function qualityVariant(base: ModuleDef, maker: Manufacturer, seed = 0): ModuleDef {
  if (base.weaponId || base.w) throw new Error(`qualityVariant: '${base.id}' is a weapon module`);
  const q = QUALITY[maker.tier];
  const rng = streamFor(seed, `${base.id}:${maker.id}`);
  const fault = rng.next() < q.faultChance ? FAULTS[rng.int(FAULTS.length)] : undefined;
  const stat = q.stat * (fault?.stat ?? 1);
  const s: Record<string, number> = {};
  for (const k of Object.keys(base.s)) s[k] = r3(k === 'resist' ? Math.min(0.6, base.s[k] * stat) : base.s[k] * stat);
  // Negative power is draw (scaled by tier and fault); positive power is output (scaled by the stat factor).
  const power = base.power < 0 ? Math.round(base.power * q.draw * (fault?.draw ?? 1)) : Math.round(base.power * stat);
  const { core: _c, ...rest } = base; void _c;
  return {
    ...rest, id: `${base.id}~${maker.id}`, name: `${maker.name} ${base.name}${fault ? ` (${fault.name})` : ''}`,
    cost: Math.max(50, Math.round(base.cost * q.cost * (fault ? 0.85 : 1) / 50) * 50), mass: Math.max(1, Math.round(base.mass * q.mass * (fault?.mass ?? 1))), power, s,
    variantOf: base.id, tier: maker.tier, maker: maker.id, ...(fault ? { fault: fault.id } : {}),
    // Sold by makers' outfitters, so not an orphan even though no hull stocks it.
    core: true,
  };
}

/** The makers that stock a module: `n` distinct picks from the seed, independent of every other module's roll. */
export function makersFor(baseId: string, seed: number, n = 2): Manufacturer[] {
  const rng = streamFor(seed, `makers:${baseId}`);
  const pool = MANUFACTURERS.slice(); const out: Manufacturer[] = [];
  for (let i = 0; i < n && pool.length; i++) out.push(pool.splice(rng.int(pool.length), 1)[0]);
  return out;
}

// ---------------------------------------------------------------- minor groups

export type MinorKind = 'clan' | 'union' | 'cult' | 'cartel';
export const MINOR_KINDS: readonly MinorKind[] = ['clan', 'union', 'cult', 'cartel'];

const NAME_A = ['Ash', 'Brine', 'Cinder', 'Dusk', 'Ember', 'Fathom', 'Gale', 'Hollow', 'Iron', 'Juniper', 'Kelp', 'Lode', 'Marrow', 'Nettle', 'Onyx', 'Pike', 'Quill', 'Rime', 'Sable', 'Tallow', 'Umber', 'Vesper', 'Wren', 'Yarrow'];
const NAME_B: Record<MinorKind, string[]> = {
  clan: ['Kin', 'Household', 'Lineage', 'Wake', 'Family', 'Reach'],
  union: ['Haulers\' Union', 'Dockworkers\' Guild', 'Miners\' Brotherhood', 'Pilots\' Local', 'Riggers\' Union', 'Welders\' Guild'],
  cult: ['Congregation', 'Vigil', 'Chorus', 'Order', 'Communion', 'Covenant of the Deep'],
  cartel: ['Syndicate', 'Consortium', 'Exchange', 'Holdings', 'Brokers', 'Combine of Friends'],
};
const BLURB: Record<MinorKind, string[]> = {
  clan: ['A ship-bound family with its own customs and long memory.', 'A multi-generation crew that trades favours before credits.'],
  union: ['A labour body that sets the rates on one corner of the lanes.', 'Workers who strike by parking their ships across the traffic.'],
  cult: ['Believers who read meaning into the stars and the silences between them.', 'A small order with a large fleet of borrowed hulls.'],
  cartel: ['A quiet trading ring that owns more of the local market than it admits.', 'Brokers who sell protection, and sometimes the lack of it.'],
};
const SHAPES = ['wedge', 'spine', 'box', 'twin', 'ring', 'saucer', 'dart'] as const;

/**
 * The 2-4 minor groups of one system. Ids are `m<system>-<n>-<kind>`, so they never collide with the authored factions.
 * `parents` are the major factions that may have local influence; a minor group inherits its parent's enemies but at
 * a milder start reputation. Cartels may turn out to be pirates.
 */
export function minorGroups(galaxySeed: number, systemId: number, parents: readonly Faction[]): Faction[] {
  const rng = streamFor(galaxySeed, `minor:${systemId}`);
  const count = 2 + rng.int(3);
  const used = new Set<string>();
  const out: Faction[] = [];
  for (let n = 0; n < count; n++) {
    const kind = MINOR_KINDS[rng.int(MINOR_KINDS.length)];
    let name = '';
    for (let tries = 0; tries < 8; tries++) {
      const a = NAME_A[rng.int(NAME_A.length)], b = NAME_B[kind][rng.int(NAME_B[kind].length)];
      name = `${a} ${b}`;
      if (!used.has(name)) break;
    }
    if (used.has(name)) name += ` ${n + 1}`;
    used.add(name);
    const parent = parents.length ? parents[rng.int(parents.length)] : undefined;
    const pirate = kind === 'cartel' && rng.next() < 0.25;
    const hue = rng.next();
    out.push({
      id: `m${systemId}-${n}-${kind}`, name, short: name.split(' ')[0], minor: true, pirate: pirate || undefined,
      color: hsl(hue, 0.55, 0.6), style: SHAPES[rng.int(SHAPES.length)],
      startRep: pirate ? -40 : kind === 'cult' ? -5 : Math.round(rng.range(-5, 10)),
      enemies: parent ? parent.enemies.slice() : [],
      desc: `${BLURB[kind][rng.int(BLURB[kind].length)]}${parent ? ` Leans toward the ${parent.short}.` : ''}`,
    });
  }
  return out;
}

function hsl(h: number, s: number, l: number): number {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h * 12) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

// ---------------------------------------------------------------- chain templates (M5)

/** `{name}` slots in template text. */
export const POOL_SLOT = /\{([A-Za-z][\w-]*)\}/g;
/** Default number of chains generated per template. */
export const CHAIN_VARIANTS = 3;

/**
 * Expands each template into `perTemplate` chains with stable ids `tplId~0..n-1`. Within one chain every `{pool}`
 * slot takes the same seeded pick, so a name stays consistent from step to step; picks differ between variants where
 * the pools allow. Text with no slot, ids, links and effects are copied unchanged, so a valid template gives valid chains.
 */
export function expandChains(templates: readonly ChainTemplate[], seed: number, perTemplate = CHAIN_VARIANTS): EventChain[] {
  const out: EventChain[] = [];
  for (const t of templates) {
    const names = Object.keys(t.pools).sort();
    const used = new Set<string>();
    for (let n = 0; n < perTemplate; n++) {
      const rng = streamFor(seed, `chain:${t.id}~${n}`);
      let pick: Record<string, string> = {};
      for (let tries = 0; tries < 8; tries++) {
        pick = {};
        for (const k of names) { const pool = t.pools[k]; pick[k] = pool.length ? pool[rng.int(pool.length)] : ''; }
        if (!used.has(JSON.stringify(pick))) break;
      }
      used.add(JSON.stringify(pick));
      const fill = (text: string) => text.replace(POOL_SLOT, (m, k: string) => (k in pick ? pick[k] : m));
      out.push({
        id: `${t.id}~${n}`, title: fill(t.title), where: t.where, start: t.start,
        ...(t.tags ? { tags: t.tags.slice() } : {}), ...(t.requires ? { requires: t.requires } : {}),
        steps: t.steps.map(st => ({
          id: st.id, title: fill(st.title), text: fill(st.text),
          choices: st.choices.map(c => ({
            ...c, label: fill(c.label), ...(c.needLabel ? { needLabel: fill(c.needLabel) } : {}),
            outcomes: c.outcomes.map(o => ({ ...o, text: fill(o.text) })),
          })),
        })),
      });
    }
  }
  return out;
}
