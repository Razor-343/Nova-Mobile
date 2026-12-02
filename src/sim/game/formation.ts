// Galaxy formation (Addendum E2, ISL-145): real data decides what kind of star stands where. A position in the galaxy gives its
// stellar population (thin disc, thick disc, halo or bulge), the population gives the star's age and metallicity, star formation
// follows the spiral arms (young stars on the arms, older ones between them), and metallicity falls outward from the core. The
// system generator (systemGen.ts) draws the star from the IMF with this age, and its planets with this metallicity. Mass and age
// then decide how many Antecedent gates the star holds (gateCount), which the gate network (gateNet.ts) and the dark systems read.
//
// Pure functions of their inputs plus one switch: `isFormed()`. Games started before ISL-145 (saves before v14) keep the stars they
// were made with (drawn with no population, so every body id stays put); new games are "formed", and so is the galaxy before any
// game is loaded. The switch is world data (Addendum D5), set from the save like the layout (state.ts setPlayer, save/galaxySize.ts),
// and every cache that depends on it is cleared when it flips. Both kinds of galaxy have the gate network (gateNet.ts).
// Every figure is a FORMATION or JUMPGATE parameter with a research note (docs/research/galaxy-formation.md, jump-gates.md).
import { FORMATION as F } from '../../content/data/formation';
import { JUMPGATE as J } from '../../content/data/jumpgates';
import { hashStr } from '../../core/util';

// ---------------------------------------------------------------- the switch

let formed = true;
const hooks: (() => void)[] = [];
export const isFormed = (): boolean => formed;
/** Turns the formation model on or off (new games on, games started before ISL-145 off). Clears every dependent cache. */
export function setFormed(on: boolean): void {
  if (on === formed) return;
  formed = on; for (const f of hooks) f();
}
/** Registers a cache to clear when the switch flips (galaxy, sectors, systems, dark systems, stars). */
export function onFormedChange(f: () => void): void { hooks.push(f); }

// ---------------------------------------------------------------- populations

export type Component = 'thin' | 'thick' | 'halo' | 'bulge';
export const COMPONENT_LABEL: Record<Component, string> = { thin: 'Thin disc', thick: 'Thick disc', halo: 'Halo', bulge: 'Bulge and bar' };
/** Where a system stands, as the population model needs it: galactocentric radius (kpc), arm strength 0..1 and the bar-and-bulge share 0..1. */
export interface Where { rKpc: number; arm: number; core: number }
/** The population a system's star belongs to: its component, metallicity [Fe/H] (dex) and the age range (Gyr) its star is drawn from. */
export interface Population {
  comp: Component; feh: number; age: readonly [number, number];
  /** Arm strength where it stands, and whether its star is young (born on an arm). */
  arm: number; young: boolean;
  /** For the gate network: true draws a star that holds gates (a lane system), false one that holds none (a dark system). */
  gated?: boolean;
}

/** A uniform number in [0, 1) from a seed and a tag (the population never draws from a system's own RNG streams). */
function u01(seed: number, tag: string): number { return (hashStr(`isl145|${tag}|${seed}`) >>> 0) / 4294967296; }   // numerics: 2^32
/** A standard normal deviate from two hashed uniforms (Box-Muller). */
function gauss(seed: number, tag: string): number {
  const a = Math.max(1e-12, u01(seed, tag + 'a')), b = u01(seed, tag + 'b');
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);   // numerics: Box-Muller
}
const clamp = (v: number, [lo, hi]: readonly number[]) => Math.max(lo, Math.min(hi, v));

/** The halo's share against the disc at a radius: the local share (at the Sun) carried out by the halo's power law against the disc's exponential. */
export function haloShare(rKpc: number): number {
  const r = Math.max(F.haloCoreKpc, rKpc);
  const ratio = F.haloLocalFrac * Math.pow(r / F.sunRadiusKpc, -F.haloSlope) / Math.exp(-(r - F.sunRadiusKpc) / F.scaleLengthKpc);
  return ratio / (1 + ratio);
}
/** Young share of the thin disc at a given arm strength: star formation is concentrated on the arms. */
export const youngShare = (arm: number): number => F.youngShare[0] + (F.youngShare[1] - F.youngShare[0]) * Math.max(0, Math.min(1, arm));
/** Mean thin-disc [Fe/H] at a radius: the radial gradient through the solar value. */
export const discFeh = (rKpc: number): number => F.fehSun + F.fehGradient * (rKpc - F.sunRadiusKpc);

/** The population of the system with this seed standing at `w`. Pure in (seed, w). */
export function populationAt(seed: number, w: Where): Population {
  // The bar and bulge take their share of the density first (galaxyShape.ts); the halo's share is against the disc it is measured against.
  const halo = haloShare(w.rKpc), x = u01(seed, 'comp');
  let comp: Component;
  if (x < w.core) comp = 'bulge';
  else if (x < w.core + (1 - w.core) * halo) comp = 'halo';
  else comp = u01(seed, 'thick') < F.thickFrac ? 'thick' : 'thin';
  const g = gauss(seed, 'feh');
  let feh: number, age: readonly [number, number], young = false;
  if (comp === 'thin') {
    feh = discFeh(w.rKpc) + F.fehScatter * g;
    young = u01(seed, 'young') < youngShare(w.arm);
    age = young ? [F.thinAge[0], F.youngAgeGyr] : [F.thinAge[0], F.thinAge[1]];
  } else if (comp === 'thick') { feh = F.fehThick + F.fehScatter * g; age = [F.thickAge[0], F.thickAge[1]]; }
  else if (comp === 'halo') { feh = F.fehHalo + F.fehWideScatter * g; age = [F.haloAge[0], F.haloAge[1]]; }
  else { feh = F.fehBulge + F.fehWideScatter * g; age = [F.bulgeAge[0], F.bulgeAge[1]]; }
  return { comp, feh: clamp(feh, F.fehRange), age, arm: w.arm, young };
}

/** Giant-planet occurrence relative to a solar-metallicity star (Fischer & Valenti 2005), kept inside giantFehClamp. */
export const giantFactor = (feh: number): number => clamp(Math.pow(10, F.giantFehExp * feh), F.giantFehClamp);

// ---------------------------------------------------------------- gates per star

/** What gateCount needs to know about a star (systemGen's Star has all of it). */
export interface GateStar { kind: string; mass: number; ageGyr: number }
/** How settled a star is: main-sequence stars by age, evolved stars and remnants by kind. */
function stability(s: GateStar): number {
  const k = s.kind as keyof typeof J.stability;
  return k in J.stability ? J.stability[k] : Math.min(1, s.ageGyr / J.stableAgeGyr);
}
/** The gate count before rounding: grows with the depth of the well (log2 of mass over the reference), scaled by how settled the star is, plus the old-star bonus. */
export function gateCapacity(s: GateStar): number {
  const depth = Math.log2(Math.max(1e-6, s.mass) / J.depthMassSun);
  return (J.capBase + J.capSlope * depth + (depth > 0 && s.ageGyr >= J.oldAgeGyr ? J.oldBonus : 0)) * stability(s);
}
/** Gates a star holds, 0..maxGates: the capacity plus a fraction drawn from `seed`, rounded down. Red dwarfs rarely hold one; old heavy stars are hubs. */
export function gateCount(s: GateStar, seed: number): number {
  return Math.max(0, Math.min(J.maxGates, Math.floor(gateCapacity(s) + u01(seed, 'gates'))));
}

// ---------------------------------------------------------------- landmarks

export interface Landmark { id: string; kind: 'cluster' | 'core'; name: string; xKpc: number; yKpc: number; massSun: number }
/** Globular clusters of a galaxy of `systems` stars: the Milky Way's count in proportion (at least one), in the halo by its density law. Positions in kpc, projected on the disc plane. */
export function globularClusters(systems: number, galaxySeed: number): Landmark[] {
  const n = Math.max(1, Math.round(F.globularClusters * systems / F.milkyWaySystems));
  const [a, b] = F.clusterRadiusKpc, p = 1 - F.clusterSlope + 2;   // dN/dr ∝ r^2 r^-slope: inverse CDF of a power law
  const out: Landmark[] = [];
  for (let k = 0; k < n; k++) {
    const s = galaxySeed + k, u = u01(s, 'gcr');
    const r = Math.pow(Math.pow(a, p) + u * (Math.pow(b, p) - Math.pow(a, p)), 1 / p);
    const cosT = 2 * u01(s, 'gct') - 1, sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT)), ph = 2 * Math.PI * u01(s, 'gcp');   // numerics: an isotropic direction
    out.push({ id: `gc:${k}`, kind: 'cluster', name: '', xKpc: r * sinT * Math.cos(ph), yKpc: r * sinT * Math.sin(ph), massSun: F.clusterMass[0] * Math.pow(F.clusterMass[1] / F.clusterMass[0], u01(s, 'gcm')) });
  }
  return out;
}
/** The central supermassive black hole. */
export const coreHole = (): Landmark => ({ id: 'core', kind: 'core', name: '', xKpc: 0, yKpc: 0, massSun: F.smbhMass });
