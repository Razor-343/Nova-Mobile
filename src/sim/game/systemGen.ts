// Real star systems (Addendum C2, ISL-63). A system is a pure function of its seed: stars drawn from the present-day
// population (Kroupa IMF thinned by lifetime over the disc's age), binaries at measured rates, planets laid out by the frost
// line, Kepler III and period-ratio spacing, moons inside their Hill spheres, belts as continuous rings with resonant gaps,
// Trojan swarms, a Kuiper belt and scattered disc, comets, dwarf planets and Lagrange points, and three boundaries.
//
// Units are real: AU for orbits around the star, km for radii and for moon / ring orbits around a planet, seconds for
// periods. src/sim/game/scale.ts converts to game units. Every figure is an ASTRO parameter with a research note.
//
// This is world data (Addendum D5): it holds no pilot state, and every body, belt and Lagrange point has a stable id built
// from its place in the structure (`<sys>:p2m1`), never from a running counter, so ids survive changes elsewhere.
// ISL-145: in a formed galaxy a system also has a stellar population (formation.ts): its star's age comes from it, its giant
// planets follow its metallicity, and the primary is drawn to agree with whether the system holds Antecedent gates.
import { RNG, TAU, hashStr, ROMAN } from '../../core/util';
import { ASTRO, PHYS } from '../../content/data/astro';
import { JUMPGATE } from '../../content/data/jumpgates';
import {
  SpecClass, binaryFraction, equilibriumTemp, frostLine, gravitationalEdge, habitableZone, heliopause, hillRadius, imfMass, lagrange,
  lifetimeGyr, luminosity, orbitPos3, pTypeLimit, periodS, planetRadius, resonanceInner, resonanceOuter, sTypeLimit, semiMajorAU,
  specClass, starColor, stellarRadius, surfaceGravity, teff,
} from './astro';
import { type GateStar, type Population, gateCount, giantFactor } from './formation';

export type StarKind = 'main' | 'giant' | 'whitedwarf' | 'neutron' | 'blackhole';
export interface Star {
  id: string; name: string; kind: StarKind;
  /** Spectral class letter for main-sequence stars; 'D' white dwarf, 'N' neutron star, 'K III' style for giants. */
  spec: string; label: string;
  mass: number; lum: number; radiusSun: number; radiusKm: number; teff: number; color: number; ageGyr: number; lifetimeGyr: number;
}
export interface Orbit {
  aAU: number; e: number; inclDeg: number; w: number; M0: number; periodS: number;
  /** Longitude of the ascending node (radians) in the parent's reference plane (ISL-147). Absent reads as 0. */
  node?: number;
}
export type RBodyKind = 'planet' | 'moon' | 'dwarf' | 'comet' | 'companion';
export interface RBody {
  id: string; kind: RBodyKind; sub: string; name: string;
  /** Parent body id; null means the primary star. Moon orbits are in km around the parent (orbit.aAU is still AU). */
  parent: string | null; orbit: Orbit;
  massE: number; radiusKm: number; grav: number; teq: number;
  /** Ring id when the planet has rings. */
  ring?: string;
}
export type BeltKind = 'main' | 'trojan' | 'kuiper' | 'scattered' | 'debris' | 'ring';
export interface Patch { id: string; aAU: number; angle: number; halfAngle: number; comp: string }
export interface Belt {
  id: string; kind: BeltKind; name: string;
  /** For rings: the planet; for Trojans: the giant they share an orbit with; else null (the star). */
  parent: string | null;
  /** Radial span: AU around the star, or km around the planet for rings. */
  inner: number; outer: number;
  /** Resonance gaps [centre, half-width] in the same unit. */
  gaps: [number, number][];
  /** Trojan swarms only: angular offset from the giant (+60 L4, -60 L5, radians) and half-extent. */
  arc?: { offset: number; halfAngle: number };
  comp: string; patches: Patch[];
  /** Typical object eccentricity (scattered disc objects are eccentric). */
  ecc: number;
}
export interface LPoint { id: string; body: string; n: 1 | 2 | 3 | 4 | 5; name: string; distAU: number; angle: number }
export interface Boundaries { planetaryAU: number; heliopauseAU: number; gravEdgeAU: number }
export type Zone = 'planetary' | 'heliosphere' | 'oort' | 'interstellar';
export interface Binary { aAU: number; e: number; mu: number; type: 'S' | 'P'; periodS: number }
export interface RealSystem {
  sysId: number; seed: number; name: string;
  stars: Star[]; binary: Binary | null; totalMass: number;
  bodies: RBody[]; belts: Belt[]; lagrange: LPoint[];
  frostAU: number; hzAU: [number, number]; bounds: Boundaries;
  /** The stellar population the system belongs to (ISL-145 formed galaxies only): component, [Fe/H] and age range. */
  pop?: Population;
}

const ROCKY = new Set(['lava', 'barren', 'desert', 'terran', 'ocean', 'jungle', 'toxic', 'ice']);
export const isGiant = (b: RBody) => b.sub === 'gas' || b.sub === 'icegiant';
export const isRocky = (b: RBody) => ROCKY.has(b.sub);

/** Main-sequence colour name, as on the map and HUD. */
const CLASS_LABEL: Record<SpecClass, string> = {
  M: 'Red dwarf', K: 'Orange dwarf', G: 'Yellow dwarf', F: 'Yellow-white star', A: 'White star', B: 'Blue-white star', O: 'Blue giant',
};

// ---------------------------------------------------------------- random helpers

const between = (r: RNG, [a, b]: readonly number[]) => r.range(a, b);
const logUniform = (r: RNG, [a, b]: readonly number[]) => Math.exp(r.range(Math.log(a), Math.log(b)));
const intIn = (r: RNG, [a, b]: readonly number[]) => r.int(a, b);
function gauss(r: RNG): number { const u = Math.max(1e-12, r.next()); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * r.next()); }
function rayleigh(r: RNG, sigma: number, max: number): number { return Math.min(max, sigma * Math.sqrt(-2 * Math.log(Math.max(1e-12, 1 - r.next())))); }

// ---------------------------------------------------------------- stars

/**
 * A star of the present-day population: IMF mass, age uniform over the disc's life (or over its population's ages, ISL-145);
 * dead stars become giants or remnants. `holes` lets the heaviest progenitors collapse to black holes (formed galaxies only, so
 * games started before ISL-145 keep every star they had).
 */
function drawStar(r: RNG, id: string, name: string, mass?: number, age?: number, holes = false): Star {
  return dress(drawCore(r, mass, age, holes), id, name);
}

/** What a star draw decides, and every number it takes from the RNG (the giant's and remnants' T and L; NaN on the main sequence). */
interface StarDraw { kind: StarKind; mass: number; ageGyr: number; life: number; T: number; L: number }
/** The draws of `drawStar` alone: the gate layer needs only kind, mass and age for a whole sector of stars (gateNet.ts). */
function drawCore(r: RNG, mass?: number, age?: number, holes = false): StarDraw {
  const m = mass ?? imfMass(r.next());
  const ageGyr = age ?? r.next() * ASTRO.discAgeGyr;
  const life = lifetimeGyr(m);
  if (ageGyr < life) return { kind: 'main', mass: m, ageGyr, life, T: NaN, L: NaN };
  if (ageGyr < life * (1 + ASTRO.giantPhaseFrac)) {
    const g = ASTRO.redGiant, T = between(r, g.teff), L = logUniform(r, g.lum);
    return { kind: 'giant', mass: Math.min(g.mass[1], Math.max(g.mass[0], m)), ageGyr, life, T, L };
  }
  if (m < ASTRO.neutronStarMinMass) return { kind: 'whitedwarf', mass: ASTRO.whiteDwarf.mass, ageGyr, life, T: logUniform(r, ASTRO.whiteDwarf.teffRange), L: NaN };
  if (holes && m >= ASTRO.blackHoleMinMass) return { kind: 'blackhole', mass: between(r, ASTRO.blackHole.mass), ageGyr, life, T: NaN, L: NaN };
  return { kind: 'neutron', mass: ASTRO.neutronStar.mass, ageGyr, life, T: logUniform(r, ASTRO.neutronStar.teffRange), L: NaN };
}
/** The full star of a draw: class, luminosity, radius, temperature and colour. */
function dress(d: StarDraw, id: string, name: string): Star {
  const { ageGyr, life } = d;
  const mk = (spec: string, label: string, lum: number, rad: number, T: number): Star =>
    ({ id, name, kind: d.kind, spec, label, mass: d.mass, lum, radiusSun: rad, radiusKm: rad * PHYS.SUN_RADIUS_KM, teff: T, color: starColor(T), ageGyr, lifetimeGyr: life });
  if (d.kind === 'main') {
    const L = luminosity(d.mass), R = stellarRadius(d.mass), cls = specClass(d.mass);
    return mk(cls, CLASS_LABEL[cls], L, R, teff(L, R));
  }
  if (d.kind === 'giant') {
    const R = Math.sqrt(d.L) * Math.pow(ASTRO.sunTeff / d.T, 2);          // Stefan-Boltzmann: L = R^2 T^4
    return mk('K III', 'Red giant', d.L, R, d.T);
  }
  if (d.kind === 'whitedwarf') { const w = ASTRO.whiteDwarf; return mk('D', 'White dwarf', w.radius * w.radius * Math.pow(d.T / ASTRO.sunTeff, 4), w.radius, d.T); }
  if (d.kind === 'blackhole') { const h = ASTRO.blackHole; return mk('BH', 'Black hole', h.lum, d.mass * h.kmPerSunMass / PHYS.SUN_RADIUS_KM, h.teff); }   // Schwarzschild radius
  const R = ASTRO.neutronStar.radiusKm / PHYS.SUN_RADIUS_KM;
  return mk('N', 'Neutron star', R * R * Math.pow(d.T / ASTRO.sunTeff, 4), R, d.T);
}

/**
 * The primary of a system. With a population (formed galaxies, ISL-145) its age comes from the population, and the IMF draw is
 * repeated until the star agrees with `pop.gated`: a lane system's star holds at least one Antecedent gate, a dark system's none.
 * Every star is still an IMF draw, so lane and dark systems together keep the IMF's mix (gateNet.ts, docs/research/jump-gates.md).
 */
function drawPrimary(sr: RNG, seed: number, id: string, name: string, pop?: Population): Star { return dress(drawPrimaryCore(sr, seed, pop), id, name); }
function drawPrimaryCore(sr: RNG, seed: number, pop?: Population): StarDraw {
  if (!pop) return drawCore(sr);
  let s = drawCore(sr, undefined, between(sr, pop.age), true);
  for (let k = 1; k < JUMPGATE.primaryDraws && pop.gated !== undefined && (gateCount(s, seed) > 0) !== pop.gated; k++) s = drawCore(sr, undefined, between(sr, pop.age), true);
  return s;
}

/** The primary star of a system seed. Exported so the galaxy layer can show the same star the system generator builds. */
export function primaryStar(seed: number, name = '', pop?: Population): Star { return drawPrimary(starRng(seed), seed, `${seed}:s0`, name, pop); }
/** The kind, mass and age of `primaryStar(seed, '', pop)` without building the rest of it (gate counts for whole sectors). */
export function primaryGateStar(seed: number, pop?: Population): GateStar { return drawPrimaryCore(starRng(seed), seed, pop); }
const starRng = (seed: number) => new RNG(hashStr(`isl63-star:${seed}`));

// ---------------------------------------------------------------- the generator

export interface SystemInput { id: number; seed: number; name: string; /** ISL-145: the population of a formed galaxy (absent before it). */ pop?: Population }

const cache = new Map<string, RealSystem>();
/** Real system for a galaxy system. Cached; pure in (id, seed, name). */
export function realSystem(inp: SystemInput): RealSystem {
  const p = inp.pop, k = `${inp.id}|${inp.seed}|${inp.name}${p ? `|${p.comp}|${p.feh}|${p.age[0]}|${p.age[1]}|${p.gated}` : ''}`;
  let s = cache.get(k);
  if (!s) { s = generateRealSystem(inp); if (cache.size > 64) cache.clear(); cache.set(k, s); }
  return s;
}

export function generateRealSystem({ id, seed, name, pop }: SystemInput): RealSystem {
  const sr = starRng(seed);
  const primary = drawPrimary(sr, seed, `${id}:s0`, name, pop);
  // Generation after the primary uses its own stream, so adding a draw here never changes which star the galaxy shows.
  const r = new RNG(hashStr(`isl63-sys:${seed}`));
  const stars: Star[] = [primary];
  const bodies: RBody[] = [], belts: Belt[] = [], lpts: LPoint[] = [];

  // ---- companion star
  let binary: Binary | null = null;
  const evolved = primary.kind !== 'main';
  const progenitor = evolved ? Math.max(primary.mass, 1) : primary.mass;   // multiplicity follows the birth mass
  if (r.chance(binaryFraction(progenitor))) {
    const [mu0, sd] = ASTRO.binaryLogPeriod, [lo, hi] = ASTRO.binaryLogPeriodRange;
    const logP = Math.min(hi, Math.max(lo, mu0 + sd * gauss(r)));
    const q = between(r, ASTRO.binaryMassRatio);
    const m2 = Math.max(ASTRO.starMassRange[0], q * progenitor);
    const comp = drawStar(r, `${id}:s1`, `${name} B`, m2, primary.ageGyr, !!pop);
    const pDays = 10 ** logP, total = primary.mass + comp.mass;
    const e = pDays < ASTRO.binaryCircularDays ? 0 : r.range(0, ASTRO.binaryEccMax);
    const aAU = semiMajorAU(pDays, total);
    const mu = comp.mass / total;
    stars.push(comp);
    // Planets circle both stars when the pair is tight enough that the stable circumbinary zone starts inside the frost line.
    const type: 'S' | 'P' = pTypeLimit(aAU, e, mu) < frostLine(primary.lum + comp.lum) * ASTRO.circumbinaryFrostFrac ? 'P' : 'S';
    binary = { aAU, e, mu, type, periodS: pDays * PHYS.DAY_S };
    const orbit: Orbit = { aAU, e, inclDeg: 0, w: r.range(0, TAU), M0: r.range(0, TAU), periodS: pDays * PHYS.DAY_S };
    bodies.push({ id: comp.id, kind: 'companion', sub: comp.kind, name: comp.name, parent: null, orbit, massE: comp.mass / PHYS.EARTH_MASS_SUN,
      radiusKm: comp.radiusKm, grav: 0, teq: comp.teff });
  }
  const totalMass = stars.reduce((s, x) => s + x.mass, 0);
  // Planets orbit the primary (S-type) or the pair (P-type); either way they feel this mass and light.
  const hostMass = binary?.type === 'P' ? totalMass : primary.mass;
  const hostLum = binary?.type === 'P' ? primary.lum + stars[1].lum : primary.lum;
  const frost = frostLine(hostLum), hz = habitableZone(hostLum);
  const cls = primary.kind === 'main' ? primary.spec : 'K';
  let minA = Math.max(semiMajorAU(logUniform(r, cls === 'M' ? ASTRO.innerPeriodDaysM : ASTRO.innerPeriodDays), hostMass), ASTRO.innerMinStellarRadii * primary.radiusKm / PHYS.AU_KM);
  let maxA = Infinity;
  if (binary?.type === 'P') minA = Math.max(minA, pTypeLimit(binary.aAU, binary.e, binary.mu) * ASTRO.beltClearance);
  if (binary?.type === 'S') maxA = sTypeLimit(binary.aAU, binary.e, binary.mu);

  // ---- planets: rocky inside the frost line, gas giants near and past it, ice giants further out
  const count = intIn(r, cls === 'M' ? ASTRO.planetCount.M : cls === 'K' ? ASTRO.planetCount.K : ASTRO.planetCount.G);
  const [ga, gb, gcap] = ASTRO.gasGiantOccurrence;
  const [x2, x3] = ASTRO.gasGiantExtra;
  // Giant planets are commoner around metal-rich stars (ISL-145: Fischer & Valenti 2005); a galaxy without populations keeps the solar rate.
  const nGas = r.chance(Math.min(gcap, (ga + gb * hostMass) * (pop ? giantFactor(pop.feh) : 1))) ? 1 + (r.chance(x2) ? 1 : 0) + (r.chance(x3) ? 1 : 0) : 0;
  const nIce = r.chance(ASTRO.iceGiantChance) ? r.int(1, 2) : 0;
  const ratio = (kind: 'rocky' | 'giant') => {
    const [med, sig] = ASTRO.periodRatio[kind];
    return Math.max(ASTRO.periodRatioMin, med * Math.exp(sig * gauss(r)));
  };
  const step = (a: number, kind: 'rocky' | 'giant') => a * Math.pow(ratio(kind), 2 / 3);

  const giantAs: { a: number; sub: 'gas' | 'icegiant' }[] = [];
  let ga0 = frost * between(r, ASTRO.firstGiantFrost);
  for (let i = 0; i < nGas; i++) { giantAs.push({ a: ga0, sub: 'gas' }); ga0 = step(ga0, 'giant'); }
  if (nIce) { if (!nGas) ga0 = frost * between(r, ASTRO.iceGiantFrost); for (let i = 0; i < nIce; i++) { giantAs.push({ a: ga0, sub: 'icegiant' }); ga0 = step(ga0, 'giant'); } }
  const firstGas = giantAs.find(g => g.sub === 'gas');
  const mainBelt = !!firstGas && r.chance(ASTRO.mainBeltChance);
  // Rocky worlds stop at the frost line, and short of the first giant (at its 4:1 resonance when a main belt fills the gap).
  let rockyLimit = Math.min(frost, maxA);
  if (giantAs.length) rockyLimit = Math.min(rockyLimit, mainBelt ? resonanceInner(giantAs[0].a, ASTRO.mainBeltEdges[0]) : giantAs[0].a / Math.pow(ASTRO.periodRatioMin, 2 / 3));
  const nRocky = Math.max(0, count - giantAs.length);
  const planetAs: { a: number; sub: string }[] = [];
  for (let a = minA, i = 0; i < nRocky && a < rockyLimit; i++, a = step(a, 'rocky')) planetAs.push({ a, sub: '' });
  for (const g of giantAs) if (g.a > minA && g.a < maxA) planetAs.push(g);

  let pi = 0;
  for (const pa of planetAs) {
    const giant = pa.sub === 'gas' || pa.sub === 'icegiant';
    const e = rayleigh(r, giant ? ASTRO.eccSigma.giant : ASTRO.eccSigma.rocky, ASTRO.eccMax);
    if (pa.a * (1 + e) > maxA) continue;
    const massE = pa.sub === 'gas' ? logUniform(r, ASTRO.gasGiantMass) : pa.sub === 'icegiant' ? between(r, ASTRO.iceGiantMass) : logUniform(r, ASTRO.rockyMass);
    const radE = planetRadius(massE), teq = equilibriumTemp(hostLum, pa.a);
    const sub = giant ? pa.sub : rockySub(r, teq, pa.a, frost, hz, massE);
    const pid = `${id}:p${pi}`;
    const p: RBody = { id: pid, kind: 'planet', sub, name: `${name} ${ROMAN[pi] ?? pi + 1}`, parent: null, orbit: orbitAt(r, pa.a, e, hostMass),
      massE, radiusKm: radE * PHYS.EARTH_RADIUS_KM, grav: surfaceGravity(massE, radE), teq };
    bodies.push(p);
    addMoons(r, p, hostMass, frost, bodies, belts);
    addLagrange(p, hostMass, lpts);
    pi++;
  }
  const planets = bodies.filter(b => b.kind === 'planet');
  const giants = planets.filter(isGiant);
  const rockies = planets.filter(isRocky);

  // ---- belts
  const lastRockyApo = rockies.reduce((m, b) => Math.max(m, b.orbit.aAU * (1 + b.orbit.e)), 0);
  const firstGasP = giants.find(g => g.sub === 'gas');
  if (mainBelt && firstGasP) {
    const aG = firstGasP.orbit.aAU;
    const inner = Math.max(resonanceInner(aG, ASTRO.mainBeltEdges[0]), lastRockyApo * ASTRO.beltClearance), outer = resonanceInner(aG, ASTRO.mainBeltEdges[1]);
    if (outer > inner * ASTRO.beltClearance) {
      const gaps = ASTRO.kirkwoodGaps.map(k => resonanceInner(aG, k)).filter(a => a >= inner && a <= outer).map(a => [a, a * ASTRO.kirkwoodHalfWidth] as [number, number]);
      belts.push(beltOf(r, `${id}:bmain`, 'main', `${name} Belt`, null, inner, outer, gaps));
      addDwarfs(r, belts[belts.length - 1], ASTRO.dwarfPlanets.main, hostMass, hostLum, frost, bodies, id);
    }
  }
  for (const g of giants) {
    const half = ASTRO.trojanHalfAngleDeg * Math.PI / 180, dr = g.orbit.aAU * ASTRO.trojanRadialFrac;
    for (const [n, off] of [[4, Math.PI / 3], [5, -Math.PI / 3]] as const) {
      const b = beltOf(r, `${g.id}T${n}`, 'trojan', `${g.name} L${n} Trojans`, g.id, g.orbit.aAU - dr, g.orbit.aAU + dr, []);
      b.arc = { offset: off, halfAngle: half };
      for (const pt of b.patches) pt.angle = off + r.range(-half, half) * ASTRO.trojanCoreFrac;
      belts.push(b);
    }
  }
  const outerP = planets.reduce<RBody | null>((m, b) => (!m || b.orbit.aAU > m.orbit.aAU ? b : m), null);
  const outerGiant = giants.length ? giants[giants.length - 1] : null;
  if (outerGiant && r.chance(ASTRO.kuiperChance)) {
    const aN = outerGiant.orbit.aAU;
    const inner = Math.max(resonanceOuter(aN, ASTRO.kuiperEdges[0]), aN * (1 + outerGiant.orbit.e) * ASTRO.beltClearance), outer = resonanceOuter(aN, ASTRO.kuiperEdges[1]);
    if (outer > inner && outer < maxA) {
      const kb = beltOf(r, `${id}:bkuiper`, 'kuiper', `${name} Kuiper Belt`, null, inner, outer, []);
      belts.push(kb);
      addDwarfs(r, kb, ASTRO.dwarfPlanets.kuiper, hostMass, hostLum, frost, bodies, id);
      const sdOuter = ASTRO.scatteredOuterAU * Math.cbrt(totalMass);
      if (sdOuter > outer && sdOuter < maxA) {
        const peri = between(r, ASTRO.scatteredPeri) * aN;
        belts.push(beltOf(r, `${id}:bscatter`, 'scattered', `${name} Scattered Disc`, null, peri, sdOuter, []));
      }
    }
  } else if (!outerGiant) {
    const base = Math.max(frost, outerP ? outerP.orbit.aAU * (1 + outerP.orbit.e) : 0);
    const inner = base * ASTRO.debrisDiscFrac[0], outer = base * ASTRO.debrisDiscFrac[1];
    if (outer < maxA) { belts.push(beltOf(r, `${id}:bdebris`, 'debris', `${name} Debris Disc`, null, inner, outer, [])); }
  }

  // ---- comets: long ellipses dropping in from the outer system
  const nCom = intIn(r, ASTRO.comets);
  for (let c = 0; c < nCom; c++) {
    const q = frost * between(r, ASTRO.cometPeriFrost), e = between(r, ASTRO.cometEcc), a = q / (1 - e);
    if (a * (1 + e) > maxA) continue;
    bodies.push({ id: `${id}:c${c}`, kind: 'comet', sub: 'ice', name: `Comet ${name} ${String.fromCharCode(65 + c)}`, parent: null,
      orbit: orbitAt(r, a, e, hostMass), massE: 0, radiusKm: between(r, ASTRO.cometRadiusKm), grav: 0, teq: equilibriumTemp(hostLum, q) });
  }

  // ---- ISL-147: every orbit gets its line of nodes, and large moons far from their planet may keep a sub-moon. Both draw from
  // their own streams, after everything else, so no body generated above moves or changes.
  for (const b of bodies) b.orbit.node = new RNG(hashStr(`isl147-node:${b.id}`)).range(0, TAU);
  addSubMoons(new RNG(hashStr(`isl147-sub:${seed}`)), bodies, frost);

  // ---- boundaries
  // The planetary zone ends past the outermost planet's aphelion (a companion star further out sits beyond it). With no
  // planets it falls back to the frost line, where they would have formed.
  const outermost = planets.length ? Math.max(...planets.map(b => b.orbit.aAU * (1 + b.orbit.e))) : Math.min(frost, maxA);
  const gravEdgeAU = gravitationalEdge(totalMass);
  const bounds: Boundaries = {
    planetaryAU: outermost * ASTRO.planetZoneMargin,
    heliopauseAU: heliopause(primary.lum + (stars[1]?.lum ?? 0), Math.max(primary.radiusSun, stars[1]?.radiusSun ?? 0), totalMass),
    gravEdgeAU,
  };
  return { sysId: id, seed, name, stars, binary, totalMass, bodies, belts, lagrange: lpts, frostAU: frost, hzAU: hz, bounds, ...(pop ? { pop } : {}) };
}

function orbitAt(r: RNG, aAU: number, e: number, mass: number): Orbit {
  return { aAU, e, inclDeg: rayleigh(r, ASTRO.inclSigmaDeg, ASTRO.inclMaxDeg), w: r.range(0, TAU), M0: r.range(0, TAU), periodS: periodS(aAU, mass) };
}

/** Rocky world type from its equilibrium temperature and where it sits against the habitable zone and frost line. */
function rockySub(r: RNG, teq: number, aAU: number, frost: number, hz: [number, number], massE: number): string {
  if (teq > ASTRO.rockyTeq.lava) return 'lava';
  if (aAU < hz[0]) return teq > ASTRO.rockyTeq.toxic && massE > ASTRO.atmosphereMinMassE ? r.pick(['toxic', 'toxic', 'barren', 'desert']) : r.pick(['barren', 'desert']);
  if (aAU <= hz[1]) return massE < ASTRO.atmosphereMinMassE ? r.pick(['barren', 'desert']) : r.pick(['terran', 'ocean', 'jungle', 'desert', 'terran', 'ocean']);
  if (aAU < frost) return r.pick(['desert', 'barren', 'ice', 'barren']);
  return 'ice';
}

function addMoons(r: RNG, p: RBody, hostMass: number, frost: number, bodies: RBody[], belts: Belt[]): void {
  const giant = isGiant(p), pr = p.radiusKm;
  const n = giant ? intIn(r, p.sub === 'gas' ? ASTRO.moonCount.gas : ASTRO.moonCount.ice) : r.chance(ASTRO.rockyMoonChance) ? intIn(r, [1, ASTRO.moonCount.rocky[1]]) : 0;
  // Stable prograde orbits end at a fraction of the Hill radius (km).
  const hillKm = hillRadius(p.orbit.aAU * PHYS.AU_KM, p.orbit.e, p.massE * PHYS.EARTH_MASS_SUN, hostMass) * ASTRO.hillStableFrac;
  if (giant && r.chance(ASTRO.giantRingChance)) {
    const rid = `${p.id}R`;
    belts.push({ id: rid, kind: 'ring', name: `${p.name} Rings`, parent: p.id, inner: pr * ASTRO.ringRadii[0], outer: pr * ASTRO.ringRadii[1], gaps: [],
      comp: 'ice', patches: [], ecc: ASTRO.beltEcc.ring });
    p.ring = rid;
  }
  let a = pr * between(r, ASTRO.moonFirstRadii);
  const satMass = giant ? p.massE * ASTRO.satelliteMassFrac : 0;
  const pMassSun = p.massE * PHYS.EARTH_MASS_SUN;
  for (let m = 0; m < n && a < hillKm; m++) {
    const massE = giant ? satMass * between(r, ASTRO.giantMoonShare) : p.massE * between(r, ASTRO.rockyMoonMassFrac);
    const radE = planetRadius(massE);
    const cold = p.orbit.aAU > frost;
    const sub = cold ? r.pick(['ice', 'ice', 'barren']) : r.pick(['barren', 'barren', 'desert', 'lava']);
    const aAU = a / PHYS.AU_KM;
    bodies.push({ id: `${p.id}m${m}`, kind: 'moon', sub, name: `${p.name}-${String.fromCharCode(97 + m)}`, parent: p.id,
      orbit: { aAU, e: rayleigh(r, ASTRO.moonEccSigma, ASTRO.eccMax), inclDeg: rayleigh(r, ASTRO.moonInclSigmaDeg, ASTRO.inclMaxDeg), w: r.range(0, TAU), M0: r.range(0, TAU), periodS: periodS(aAU, pMassSun) },
      massE, radiusKm: radE * PHYS.EARTH_RADIUS_KM, grav: surfaceGravity(massE, radE), teq: p.teq });
    a *= Math.pow(between(r, ASTRO.moonPeriodRatio), 2 / 3);
  }
}

/**
 * Sub-moons (ISL-147): only a large moon (subMoonMinRadiusKm) keeps one, on an orbit inside the stable part of the moon's own
 * Hill sphere around its planet, starting a few moon radii out. Kollmeier & Raymond (2019): small sub-moons survive around
 * large moons far from their planet; most moons are too small or too close in. Appended after every other body.
 */
function addSubMoons(r: RNG, bodies: RBody[], frost: number): void {
  const byId = new Map(bodies.map(b => [b.id, b]));
  for (const m of bodies.filter(b => b.kind === 'moon')) {
    const p = m.parent ? byId.get(m.parent) : undefined;
    if (!p || m.radiusKm < ASTRO.subMoonMinRadiusKm || !r.chance(ASTRO.subMoonChance)) continue;
    const mMass = m.massE * PHYS.EARTH_MASS_SUN;
    const hillKm = hillRadius(m.orbit.aAU * PHYS.AU_KM, m.orbit.e, mMass, p.massE * PHYS.EARTH_MASS_SUN) * ASTRO.hillStableFrac;
    const aKm = m.radiusKm * between(r, ASTRO.subMoonFirstRadii), radiusKm = between(r, ASTRO.subMoonRadiusKm);
    if (aKm + radiusKm >= hillKm) continue;
    const massE = m.massE * Math.pow(radiusKm / m.radiusKm, 3);              // the host moon's density
    const aAU = aKm / PHYS.AU_KM;
    bodies.push({ id: `${m.id}s0`, kind: 'moon', sub: p.orbit.aAU > frost ? 'ice' : 'barren', name: `${m.name} I`, parent: m.id,
      orbit: { aAU, e: rayleigh(r, ASTRO.moonEccSigma, ASTRO.eccMax), inclDeg: rayleigh(r, ASTRO.moonInclSigmaDeg, ASTRO.inclMaxDeg), w: r.range(0, TAU), M0: r.range(0, TAU),
        periodS: periodS(aAU, mMass), node: r.range(0, TAU) },
      massE, radiusKm, grav: surfaceGravity(massE, radiusKm / PHYS.EARTH_RADIUS_KM), teq: m.teq });
  }
}

function addLagrange(p: RBody, hostMass: number, out: LPoint[]): void {
  const mu = p.massE * PHYS.EARTH_MASS_SUN / (hostMass + p.massE * PHYS.EARTH_MASS_SUN);
  const L = lagrange(p.orbit.aAU, mu);
  const pts: [1 | 2 | 3 | 4 | 5, number, number][] = [[1, L.L1, 0], [2, L.L2, 0], [3, L.L3, Math.PI], [4, L.L45, Math.PI / 3], [5, L.L45, -Math.PI / 3]];
  for (const [n, d, ang] of pts) out.push({ id: `${p.id}L${n}`, body: p.id, n, name: `${p.name} L${n}`, distAU: d, angle: ang });
}

function beltOf(r: RNG, id: string, kind: BeltKind, name: string, parent: string | null, inner: number, outer: number, gaps: [number, number][]): Belt {
  const comp = kind === 'kuiper' || kind === 'scattered' ? 'ice' : r.pick(['rock', 'metal', 'rock', 'metal', 'ice', 'crystal']);
  const b: Belt = { id, kind, name, parent, inner, outer, gaps, comp, patches: [], ecc: ASTRO.beltEcc[kind] };
  if (kind === 'scattered') return b;
  const n = intIn(r, ASTRO.miningPatches), half = ASTRO.miningPatchHalfAngleDeg * Math.PI / 180;
  for (let i = 0; i < n; i++) {
    let a = r.range(inner, outer);
    for (const [c, w] of gaps) if (Math.abs(a - c) < w * ASTRO.beltClearance) a = c + Math.sign(a - c || 1) * w * ASTRO.beltClearance;   // nothing collects in a gap
    b.patches.push({ id: `${id}f${i}`, aAU: a, angle: r.range(0, TAU), halfAngle: half, comp: r.chance(ASTRO.patchMainCompShare) ? comp : r.pick(['rock', 'metal', 'ice', 'crystal']) });
  }
  return b;
}

function addDwarfs(r: RNG, belt: Belt, range: readonly number[], hostMass: number, hostLum: number, frost: number, bodies: RBody[], id: number): void {
  const n = intIn(r, range);
  for (let i = 0; i < n; i++) {
    const massE = logUniform(r, ASTRO.dwarfMass), radE = planetRadius(massE);
    const aAU = r.range(belt.inner, belt.outer), e = rayleigh(r, belt.kind === 'kuiper' ? ASTRO.dwarfEccSigma.kuiper : ASTRO.dwarfEccSigma.main, ASTRO.eccMax);
    bodies.push({ id: `${id}:d${belt.kind[0]}${i}`, kind: 'dwarf', sub: aAU > frost ? 'ice' : 'barren', name: `${belt.name} ${ROMAN[i] ?? i + 1}`,
      parent: null, orbit: orbitAt(r, aAU, e, hostMass), massE, radiusKm: radE * PHYS.EARTH_RADIUS_KM, grav: surfaceGravity(massE, radE),
      teq: equilibriumTemp(hostLum, aAU) });
  }
}

// ---------------------------------------------------------------- queries

/** A body's position relative to its parent (AU; [x, z, height]) at galaxy time t (s), on its tilted Kepler ellipse. */
export function relPosAU(o: Orbit, t: number): [number, number, number] {
  return orbitPos3(o.aAU, o.e, o.w, o.M0, o.periodS, t, o.inclDeg * Math.PI / 180, o.node ?? 0);
}

/**
 * Binary stars orbit their barycentre (ISL-147), which is the origin of every system position. The companion's orbit is the
 * relative orbit; the primary sits at -mu times it and the companion at (1 - mu) times it. Single stars sit at the origin.
 */
export function primaryPosAU(sys: RealSystem, t: number): [number, number, number] {
  if (!sys.binary) return [0, 0, 0];
  const c = sys.bodies.find(b => b.kind === 'companion');
  if (!c) return [0, 0, 0];
  const [x, z, h] = relPosAU(c.orbit, t), k = -sys.binary.mu;
  return [x * k, z * k, h * k];
}

/** The point the planets of a system orbit: the primary for single stars and S-type binaries, the barycentre for P-type ones. */
export function hostPosAU(sys: RealSystem, t: number): [number, number, number] {
  return sys.binary?.type === 'P' ? [0, 0, 0] : primaryPosAU(sys, t);
}

/** Position of a body in AU ([x, z, height], barycentre at the origin) at galaxy time t (s). Moons add their orbit to the parent's. */
export function bodyPosAU(sys: RealSystem, b: RBody, t: number): [number, number, number] {
  const [x, z, h] = relPosAU(b.orbit, t);
  // The companion's orbit is relative to the primary: it sits on the far side of the barycentre.
  const [px, pz, ph] = b.kind === 'companion' ? primaryPosAU(sys, t)
    : b.parent ? (() => { const p = sys.bodies.find(o => o.id === b.parent); return p ? bodyPosAU(sys, p, t) : hostPosAU(sys, t); })()
      : hostPosAU(sys, t);
  return [px + x, pz + z, ph + h];
}

/** Position of a Lagrange point (AU) at time t: the planet's radius vector around its host rotated and rescaled. */
export function lagrangePosAU(sys: RealSystem, l: LPoint, t: number): [number, number] {
  const p = sys.bodies.find(o => o.id === l.body)!;
  const [x, y] = relPosAU(p.orbit, t), [hx, hz] = hostPosAU(sys, t);
  const k = l.distAU / p.orbit.aAU;
  const c = Math.cos(l.angle), s = Math.sin(l.angle);
  return [hx + (x * c - y * s) * k, hz + (x * s + y * c) * k];
}

/** Which zone a point at distance rAU from the star is in. */
export function zoneAt(b: Boundaries, rAU: number): Zone {
  if (rAU <= b.planetaryAU) return 'planetary';
  if (rAU <= b.heliopauseAU) return 'heliosphere';
  if (rAU <= b.gravEdgeAU) return 'oort';
  return 'interstellar';
}

/** True when a radius lies inside a belt's ring and outside its gaps: AU around the star, or km around the planet for
 *  planetary rings (the belt's own unit). */
export function inBelt(belt: Belt, a: number): boolean {
  if (a < belt.inner || a > belt.outer) return false;
  return !belt.gaps.some(([c, w]) => Math.abs(a - c) < w);
}

/** Every placeable site of a system: bodies, Lagrange points and mining patches, by stable id. */
export function siteIds(sys: RealSystem): string[] {
  return [...sys.bodies.map(b => b.id), ...sys.lagrange.map(l => l.id), ...sys.belts.flatMap(b => b.patches.map(p => p.id))];
}
