// Ship manufacturer generator (ISL-146, addendum E9). About 300 makers are derived from the 30 design languages, deterministically
// from the galaxy seed: each maker is one point inside its language's ranges (stratified, so the ten makers of a language spread
// across the ranges instead of clumping), with an original name, a home point on the map, faction ties, a tech level, a lore
// line and the classes it builds. makerHull() is the hull variant a maker sells: a base hull in a tech tier Mk I-V and a size
// S/M/L/XL/capital, with a parseable id so a save needs only the id. Pure content: no sim, no three.js.
import { Rng } from '../core/rng';
import { FACTIONS } from './data/factions';
import { DESIGN_LANGUAGES, DESIGN_LANGUAGE } from './data/designLanguages';
import { SHIP_CLASSES, HULL_CLASS, shipClassOf } from './data/shipClasses';
import { SHIPS, SHIP } from './data/hulls';
import { sizeClassOfHull, MK_LABEL, DECK_RULES } from './schema';
import type { DesignLanguage, DecalRule, DeckRule, EngineLayout, FinRule, HabRule, HullPrimitive, MkTier, NoseKind, PanelPattern, RadiatorLayout, ShipClassId, ShipDef, SizeVariant, Symmetry, WindowPattern, WingRule } from './schema';

const hashStr = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const streamFor = (seed: number, key: string) => new Rng((seed ^ hashStr(key)) >>> 0);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** The design decisions one manufacturer made inside its language: every enumeration picked, every range resolved to a number. */
export interface MakerParams {
  primitive: HullPrimitive; symmetry: Symmetry; nose: NoseKind; hab: HabRule; wings: WingRule; fins: FinRule; deck: DeckRule;
  engines: EngineLayout; radiators: RadiatorLayout; windows: WindowPattern; panels: PanelPattern; decal: DecalRule;
  beam: number; depth: number; taper: number; tailTaper: number; fwdAt: number; wingSpan: number; wingSweep: number; radSpan: number; nozzleR: number; greeble: number; extraRadiators: number;
}

export interface ShipMaker {
  id: string; name: string; short: string;
  language: string;
  /** Home point on the galaxy map, as fractions 0..1 of the map window (sim/game/shipyards.ts turns it into a region). */
  home: { u: number; v: number };
  /** Original name of the home yard or world. */
  homeName: string;
  /** Faction ids the maker has ties to (0-2). Faction hulls of these factions may be built; enemies of these do not stock the maker. */
  factions: string[];
  /** Tech level 1..5 of the yard; it builds Mk tiers up to this and is stocked where the site's tech allows. */
  tech: MkTier;
  lore: string;
  classes: ShipClassId[];
  params: MakerParams;
}

export const MAKER_COUNT = 300;
export const DEFAULT_MAKER_SEED = 7741; // GALAXY_SEED (expand.ts); kept here so this module has no import cycle with expand.ts

// ---------------------------------------------------------------- names (original)

const SYL_A = ['Ar', 'Bel', 'Cor', 'Dan', 'Est', 'Fal', 'Gar', 'Hal', 'Ir', 'Jor', 'Kel', 'Lor', 'Mar', 'Nor', 'Os', 'Per', 'Quen', 'Rav', 'Sel', 'Tor', 'Ul', 'Vel', 'Wen', 'Yar', 'Zel'];
const SYL_B = ['an', 'brook', 'den', 'ek', 'ford', 'gard', 'holm', 'ick', 'ley', 'mond', 'nar', 'ost', 'rin', 'sen', 'tan', 'ver', 'wick', 'yn'];
const WORDS = ['Anvil', 'Aster', 'Beacon', 'Caldera', 'Compass', 'Delta', 'Ember', 'Fathom', 'Ferrous', 'Gale', 'Granite', 'Halcyon', 'Harbour', 'Hearth', 'Keel', 'Lode', 'Nimbus', 'Orbit', 'Pennant', 'Pinion', 'Quartz', 'Riven', 'Sextant', 'Tiller', 'Umber', 'Vantage', 'Verdant', 'Wake', 'Zenith', 'Cobalt', 'Mantle', 'Strand', 'Furrow', 'Lintel', 'Osprey', 'Plinth', 'Rudder'];
const SUFFIX = ['Yards', 'Hullworks', 'Shipwrights', 'Spaceframes', 'Orbital', 'Drydocks', 'Keelworks', 'Naval', 'Astronautic', 'Foundry', 'Heavy Industries', 'Marine', 'Fabrication', 'Aerospace', 'Slipways', 'Engineering', 'Consortium', 'Collective'];
const PLACE_A = ['Port ', 'New ', 'Upper ', 'Far ', 'High ', 'Old ', '', '', '', ''];
const PLACE_B = ['Reach', 'Anchorage', 'Landing', 'Haven', 'Station', 'Roads', 'Cross', 'Hold', 'Yard', 'Point'];

const surname = (r: Rng) => SYL_A[r.int(SYL_A.length)] + SYL_B[r.int(SYL_B.length)];
function makerName(r: Rng): { name: string; short: string } {
  const style = r.int(6);
  if (style === 0) { const s = surname(r); return { name: `${s} ${SUFFIX[r.int(SUFFIX.length)]}`, short: s }; }
  if (style === 1) { const a = surname(r), b = surname(r); return { name: `${a}-${b} ${SUFFIX[r.int(SUFFIX.length)]}`, short: `${a}-${b}` }; }
  if (style === 2) { const w = WORDS[r.int(WORDS.length)]; return { name: `${w} ${SUFFIX[r.int(SUFFIX.length)]}`, short: w }; }
  if (style === 3) { const a = surname(r), b = surname(r); return { name: `${a} & ${b}`, short: a }; }
  if (style === 4) { const w = WORDS[r.int(WORDS.length)], s = surname(r); return { name: `${s} ${w} Works`, short: s }; }
  const w = WORDS[r.int(WORDS.length)], w2 = WORDS[r.int(WORDS.length)]; return { name: `${w}${w2.toLowerCase()} ${SUFFIX[r.int(SUFFIX.length)]}`, short: `${w}${w2.toLowerCase()}` };
}
const placeName = (r: Rng) => { const a = PLACE_A[r.int(PLACE_A.length)], s = surname(r); return r.next() < 0.5 ? `${a}${s}` : `${s} ${PLACE_B[r.int(PLACE_B.length)]}`; };
const slug = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------------------------------------------------------------- lore

const ORIGIN = ['Began as a repair slip at {home}', 'Founded by {short} family welders out of {home}', 'A spin-off of the {home} naval arsenal', 'Grew out of a salvage co-operative at {home}', 'Chartered at {home} to build for the local lanes',
  'Started with one drydock at {home} and a loan nobody expected repaid', 'The yard at {home} that outlived three owners', 'A former mining-rig builder at {home}'];
const TRAIT: Record<string, string[]> = {
  warship: ['its hulls are built around the gun deck first and the crew second', 'every design is a warship even when it is sold as a hauler', 'it sells to navies first and asks questions never'],
  hauler: ['it builds for the freight rates, not the parades', 'tonnage per credit is the only figure its brochures quote', 'its hulls are famous for arriving late and intact'],
  industrial: ['its ships are tools with engines, and it does not apologise for the look', 'it builds the rigs other yards refit', 'nothing it sells is pretty and all of it is still flying'],
  mixed: ['it builds a little of everything and copies nobody', 'it is known for odd proportions that turn out to make sense', 'it refuses faction contracts that come with design notes attached'],
};
const TECH_LINE: Record<MkTier, string> = { 1: 'Expect surplus-grade fittings and honest welds.', 2: 'Solid work at the price, rarely more.', 3: 'A respected mid-tier yard with a long order book.', 4: 'Its Mk IV builds are the benchmark on the lanes it serves.', 5: 'Among the few yards trusted with Mk V capital work.' };

// ---------------------------------------------------------------- the generator

/** A per-language permutation of the strata, so stratum assignment differs per parameter (a Latin hypercube over the language's makers). */
function strataPerm(seed: number, lang: string, param: string, n: number): number[] {
  const r = streamFor(seed, `strata:${lang}:${param}`), a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/**
 * The stratum of maker k in a ranged parameter: a rank-1 lattice, (k * m + o) mod n with m coprime to n and a different m per
 * parameter (the i-th coprime for the i-th parameter), plus a seeded offset. Unlike a random permutation this guarantees two
 * makers of one language that sit close in beam sit far apart in depth and taper, so no pair is a near-copy in every proportion.
 */
function latticeStratum(seed: number, lang: string, param: string, paramIndex: number, k: number, n: number): number {
  if (n < 2) return 0;
  const cop: number[] = []; for (let m = 1; m < n; m++) if (gcd(m, n) === 1) cop.push(m);
  const m = cop[paramIndex % cop.length], o = streamFor(seed, `lattice:${lang}:${param}`).int(n);
  return (k * m + o) % n;
}
const RANGE_ORDER = ['beam', 'depth', 'taper', 'tailTaper', 'fwdAt', 'wingSpan', 'wingSweep', 'radSpan', 'nozzleR', 'greeble', 'radiators'] as const;

const CLASS_BY_GROUP = { warship: SHIP_CLASSES.filter(c => c.group === 'warship'), hauler: SHIP_CLASSES.filter(c => c.group === 'hauler'), industrial: SHIP_CLASSES.filter(c => c.group === 'industrial') };
/** Classes a maker may build at its tech: capital warships need a serious yard. */
const CLASS_MIN_TECH: Partial<Record<ShipClassId, number>> = { battleship: 4, carrier: 4, battlecruiser: 3, cruiser: 2, destroyer: 2, tanker: 2, ore: 2 };
const WAR_LEANING = new Set(['needle', 'delta', 'hammerhead', 'tower']), HAUL_LEANING = new Set(['brick', 'cluster']);

function makeOne(seed: number, i: number, lang: DesignLanguage, k: number, strata: number, used: Set<string>): ShipMaker {
  const r = streamFor(seed, `maker:${i}`);
  // ---- enumerations: a mixed-radix walk over primitive x engines x symmetry so the language's makers cover the main combinations;
  // every other field is spread over the language's makers by its own permutation, so neighbours in the walk differ elsewhere too.
  let code = k;
  const take = <T,>(opts: readonly T[]): T => { const v = opts[code % opts.length]; code = Math.floor(code / opts.length); return v; };
  const pick = <T,>(opts: readonly T[]): T => opts[r.int(opts.length)];
  const spread = <T,>(field: string, opts: readonly T[]): T => opts[strataPerm(seed, lang.id, `enum:${field}`, strata)[k % strata] % opts.length];
  const primitive = take(lang.primitives), engines = take(lang.engines), symmetry = take(lang.symmetry);
  // the deck rule cycles with its own period (seeded phase), so it lines up with the walk's period only every lcm(walk, decks) makers:
  // two makers of one language that share primitive, engines and symmetry then still carry a different deckhouse
  const decks = lang.decks ?? DECK_RULES, deck = decks[(k + streamFor(seed, `deck:${lang.id}`).int(decks.length)) % decks.length];
  // ---- ranges: one stratum per parameter on the lattice, a random point inside it
  const sv = (param: keyof DesignLanguage['ranges']): number => {
    const [lo, hi] = lang.ranges[param], s = latticeStratum(seed, lang.id, param, RANGE_ORDER.indexOf(param), k % strata, strata);
    return lo + (hi - lo) * ((s + r.next()) / strata);
  };
  const extraRadiators = Math.round(sv('radiators'));
  const params: MakerParams = {
    primitive, symmetry, engines, deck, nose: spread('nose', lang.nose), hab: spread('hab', lang.hab), wings: spread('wings', lang.wings), fins: spread('fins', lang.fins),
    radiators: spread('radiators', lang.radiators), windows: spread('windows', lang.windows), panels: spread('panels', lang.panels), decal: pick(lang.decals),
    beam: r3(sv('beam')), depth: r3(sv('depth')), taper: r3(sv('taper')), tailTaper: r3(sv('tailTaper')), fwdAt: r3(sv('fwdAt')), wingSpan: r3(sv('wingSpan')), wingSweep: r3(sv('wingSweep')),
    radSpan: r3(sv('radSpan')), nozzleR: r3(sv('nozzleR')), greeble: r3(sv('greeble')), extraRadiators,
  };
  // ---- identity
  let nm = makerName(r); for (let t = 0; t < 12 && used.has(nm.name); t++) nm = makerName(r);
  if (used.has(nm.name)) nm = { name: `${nm.name} ${i}`, short: nm.short }; used.add(nm.name);
  const id = slug(nm.name);
  const techRoll = r.next(); const tech: MkTier = techRoll < 0.15 ? 1 : techRoll < 0.4 ? 2 : techRoll < 0.7 ? 3 : techRoll < 0.9 ? 4 : 5;
  const majors = FACTIONS.filter(f => !f.minor && f.id !== 'independent');
  const factions: string[] = [];
  const nTies = r.next() < 0.3 ? 0 : r.next() < 0.7 ? 1 : 2;
  for (let t = 0; t < nTies * 3 && factions.length < nTies; t++) {
    const f = pick(majors);
    if (f.pirate && !lang.jagged) continue; // only the ragged languages build for raiders
    if (factions.includes(f.id) || factions.some(x => majors.find(m => m.id === x)!.enemies.includes(f.id) || f.enemies.includes(x))) continue;
    factions.push(f.id);
  }
  // ---- classes: the silhouette leans the yard toward warships or haulers; 2-5 classes, within its tech
  const lean = WAR_LEANING.has(lang.silhouette) ? 0.7 : HAUL_LEANING.has(lang.silhouette) ? 0.25 : 0.5;
  const pool = [...CLASS_BY_GROUP.warship.map(c => ({ c, w: lean })), ...CLASS_BY_GROUP.hauler.map(c => ({ c, w: (1 - lean) * 0.6 })), ...CLASS_BY_GROUP.industrial.map(c => ({ c, w: (1 - lean) * 0.4 }))]
    .filter(x => (CLASS_MIN_TECH[x.c.id] ?? 1) <= tech);
  const n = 2 + r.int(4), classes: ShipClassId[] = [];
  for (let t = 0; t < 40 && classes.length < n; t++) {
    const tot = pool.reduce((a, x) => a + x.w, 0); let x = r.next() * tot;
    for (const p of pool) { x -= p.w; if (x <= 0) { if (!classes.includes(p.c.id)) classes.push(p.c.id); break; } }
  }
  classes.sort();
  const group = classes.every(c => CLASS_BY_GROUP.warship.some(w => w.id === c)) ? 'warship' : classes.every(c => CLASS_BY_GROUP.hauler.some(w => w.id === c)) ? 'hauler'
    : classes.every(c => CLASS_BY_GROUP.industrial.some(w => w.id === c)) ? 'industrial' : 'mixed';
  const homeName = placeName(r);
  const lore = `${pick(ORIGIN).replace('{home}', homeName).replace('{short}', nm.short)}; ${pick(TRAIT[group])}. ${TECH_LINE[tech]}`;
  return { id, name: nm.name, short: nm.short, language: lang.id, home: { u: r3(r.next()), v: r3(r.next()) }, homeName, factions, tech, lore, classes, params };
}

const cache = new Map<string, readonly ShipMaker[]>();
/** The manufacturers of a galaxy. Deterministic in (seed, n); maker i always uses language i mod 30. */
export function shipMakers(seed = DEFAULT_MAKER_SEED, n = MAKER_COUNT): readonly ShipMaker[] {
  const key = `${seed}|${n}`; const hit = cache.get(key); if (hit) return hit;
  const L = DESIGN_LANGUAGES.length, strata = Math.max(1, Math.ceil(n / L)), used = new Set<string>(), out: ShipMaker[] = [];
  for (let i = 0; i < n; i++) out.push(makeOne(seed, i, DESIGN_LANGUAGES[i % L], Math.floor(i / L), strata, used));
  cache.set(key, out); return out;
}
let byId: Map<string, ShipMaker> | null = null, byIdSeed = -1;
/** A maker by id for the default galaxy seed, or undefined. */
export function shipMakerById(id: string, seed = DEFAULT_MAKER_SEED): ShipMaker | undefined {
  if (!byId || byIdSeed !== seed) { byId = new Map(shipMakers(seed).map(m => [m.id, m])); byIdSeed = seed; }
  return byId.get(id);
}
export const languageOf = (m: ShipMaker): DesignLanguage => DESIGN_LANGUAGE[m.language];

// ---------------------------------------------------------------- Mk tiers and size variants

/** Stat multipliers per size variant (hull, mass and cargo scale together; handling falls off; price climbs faster than size). */
export const SIZE_MUL: Record<SizeVariant, number> = { S: 0.8, M: 1, L: 1.2, XL: 1.45, capital: 1.8 };
export const SIZE_LABEL: Record<SizeVariant, string> = { S: 'S', M: 'M', L: 'L', XL: 'XL', capital: 'Capital' };
const SIZE_CODE: Record<SizeVariant, string> = { S: 'S', M: 'M', L: 'L', XL: 'XL', capital: 'C' };
const CODE_SIZE: Record<string, SizeVariant> = { S: 'S', M: 'M', L: 'L', XL: 'XL', C: 'capital' };
/** Per Mk step above Mk II: hull, drive and power improve; price climbs. Mk I is the budget build below the authored hull. */
export const MK_STEP = { hull: 0.07, drive: 0.05, power: 4, cost: 1.3 } as const;

/** Sizes a base hull may be built in: capital only from size class 4 up, so a fighter never becomes a capital ship. */
export const sizesFor = (base: ShipDef): SizeVariant[] => base.sizeClass >= 4 ? ['S', 'M', 'L', 'XL', 'capital'] : base.sizeClass >= 2 ? ['S', 'M', 'L', 'XL'] : ['S', 'M', 'L'];

export const makerHullId = (baseId: string, makerId: string, mk: MkTier, size: SizeVariant) => `${baseId}~${makerId}~m${mk}${SIZE_CODE[size]}`;
const ID_RE = /^([a-z0-9-]+)~([a-z0-9-]+)~m([1-5])(S|M|L|XL|C)$/;
/** The parts of a generated maker hull id, or null when the id is not one. */
export function parseMakerHullId(id: string): { base: string; maker: string; mk: MkTier; size: SizeVariant } | null {
  const m = ID_RE.exec(id); if (!m) return null;
  return { base: m[1], maker: m[2], mk: +m[3] as MkTier, size: CODE_SIZE[m[4]] };
}

/**
 * A manufacturer's build of an authored hull: Mk tier and size applied to the stats, the maker's design language on the mesh (via
 * `maker`), `variantOf` so the research entry is the base hull's. Sold bare (no stdModules). Pure in its inputs.
 */
export function makerHull(base: ShipDef, maker: ShipMaker, mk: MkTier, size: SizeVariant): ShipDef {
  if (base.variantOf) throw new Error(`makerHull: '${base.id}' is already a variant`);
  const sm = SIZE_MUL[size], mkd = mk - 2;
  const hull = Math.max(1, Math.round(base.hull * sm * (1 + MK_STEP.hull * mkd)));
  const slots = { ...base.slots };
  const steps = size === 'S' ? -1 : size === 'L' ? 1 : size === 'XL' ? 2 : size === 'capital' ? 3 : 0;
  if (steps < 0) { if (slots.U > 1) slots.U--; else if (slots.C > 1) slots.C--; }
  for (let i = 0; i < steps; i++) { if (i % 2 === 0) slots.U++; else slots.D++; }
  const { stdModules: _std, ...rest } = base; void _std;
  const handling = Math.pow(1 / sm, 0.4) * (1 + MK_STEP.drive * mkd);
  return {
    ...rest,
    id: makerHullId(base.id, maker.id, mk, size),
    name: `${maker.short} ${base.name} ${MK_LABEL[mk]}${size === 'M' ? '' : ` ${SIZE_LABEL[size]}`}`,
    variantOf: base.id, maker: maker.id, mk, sizeVariant: size, slots,
    hull, sizeClass: sizeClassOfHull(hull),
    mass: Math.max(1, Math.round(base.mass * sm * (1 - 0.02 * mkd))),
    cargo: Math.round(base.cargo * sm), fuel: Math.round(base.fuel * Math.sqrt(sm) * 10) / 10,
    cost: Math.max(50, Math.round(base.cost * Math.pow(sm, 1.2) * Math.pow(MK_STEP.cost, mkd) / 50) * 50),
    accel: Math.max(1, Math.round(base.accel * handling)), turn: Math.round(Math.max(0.1, base.turn * handling) * 10) / 10, speed: Math.max(1, Math.round(base.speed * (1 + MK_STEP.drive * mkd))),
    power: Math.round(base.power * sm + MK_STEP.power * mkd),
    tech: Math.max(base.tech, mk),
    desc: `${base.desc} Built by ${maker.name} in the ${languageOf(maker).name} manner: ${languageOf(maker).summary.split(';')[0].toLowerCase()}.`,
  };
}

/** Authored base hulls a maker builds: in one of its classes, and either unaligned or of a faction it has ties to. */
export function makerBases(maker: ShipMaker): ShipDef[] {
  return SHIPS.filter(b => !b.variantOf && maker.classes.includes(HULL_CLASS[b.id] ?? shipClassOf(b).id) && (!b.faction || maker.factions.includes(b.faction)));
}

const hullCache = new Map<string, ShipDef>();
const HULL_CACHE_MAX = 4096;
/** The SHIP fallback: rebuilds a maker hull from its id (base, maker, Mk, size), or undefined if the id is not one or names unknown parts. */
export function resolveMakerHull(id: string, seed = DEFAULT_MAKER_SEED): ShipDef | undefined {
  const hit = hullCache.get(id); if (hit) return hit;
  const p = parseMakerHullId(id); if (!p) return undefined;
  const base = SHIP[p.base], maker = shipMakerById(p.maker, seed);
  if (!base || base.variantOf || !maker || !sizesFor(base).includes(p.size)) return undefined;
  const h = makerHull(base, maker, p.mk, p.size);
  if (hullCache.size >= HULL_CACHE_MAX) hullCache.clear();
  hullCache.set(id, h); return h;
}
