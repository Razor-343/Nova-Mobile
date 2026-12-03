// Physical relations behind real star systems (Addendum C2, ISL-63). Pure functions of real units: solar masses (M_sun),
// solar luminosities (L_sun), solar radii, AU, km, seconds. Every figure comes from ASTRO / PHYS, whose research notes are
// docs/research/astro-*.md. Nothing here touches game state, so a server could run it (Addendum D5).
import { ASTRO, PHYS } from '../../content/data/astro';

export type SpecClass = 'M' | 'K' | 'G' | 'F' | 'A' | 'B' | 'O';
const CLASSES: SpecClass[] = ['M', 'K', 'G', 'F', 'A', 'B', 'O'];

// ---------------------------------------------------------------- stars

/** Main-sequence spectral class from mass. */
export function specClass(mass: number): SpecClass {
  const b = ASTRO.classMassBounds; let i = 0;
  while (i < b.length && mass >= b[i]) i++;
  return CLASSES[i];
}

/** Main-sequence luminosity (L_sun) from mass (M_sun). */
export function luminosity(mass: number): number {
  for (const [hi, k, a] of ASTRO.massLuminosity) if (mass < hi) return k * Math.pow(mass, a);
  return 0;
}

/** Main-sequence radius (R_sun) from mass. */
export function stellarRadius(mass: number): number {
  const [lo, hi] = ASTRO.massRadiusExp;
  return Math.pow(mass, mass < 1 ? lo : hi);
}

/** Effective temperature (K) from luminosity and radius (Stefan-Boltzmann, scaled to the Sun). */
export function teff(lum: number, radius: number): number { return ASTRO.sunTeff * Math.pow(lum / (radius * radius), 0.25); }   // numerics: Stefan-Boltzmann fourth root

/** Main-sequence lifetime (Gyr): fuel (mass) over burn rate (luminosity), scaled to the Sun's 10 Gyr. */
export function lifetimeGyr(mass: number): number { return ASTRO.sunLifetimeGyr * mass / luminosity(mass); }

/** sRGB colour of a blackbody at temperature T (K), interpolated from ASTRO.starColors. */
export function starColor(T: number): number {
  const c = ASTRO.starColors;
  if (T <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) if (T < c[i][0]) {
    const f = (T - c[i - 1][0]) / (c[i][0] - c[i - 1][0]), a = c[i - 1][1], b = c[i][1];
    const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f) << s;
    return ch(16) | ch(8) | ch(0);   // numerics: RGB byte shifts
  }
  return c[c.length - 1][1];
}

/** Inverse-CDF draw from the Kroupa IMF between lo and hi solar masses; u in [0,1). */
export function imfMass(u: number, lo = ASTRO.starMassRange[0], hi = ASTRO.starMassRange[1]): number {
  const { segs, tot } = imfSegments(lo, hi);
  let x = u * tot;
  for (const s of segs) {
    if (x > s.w && s !== segs[segs.length - 1]) { x -= s.w; continue; }
    const f = Math.min(1, x / s.w), e = 1 - s.al;
    return Math.min(hi, Math.max(lo, Math.pow(Math.pow(s.a, e) + f * (Math.pow(s.b, e) - Math.pow(s.a, e)), 1 / e)));
  }
  return lo;
}
const powInt = (a: number, b: number, alpha: number) => { const e = 1 - alpha; return (Math.pow(b, e) - Math.pow(a, e)) / e; };
interface ImfSegment { a: number; b: number; k: number; al: number; w: number }
const imfCache = new Map<string, { segs: ImfSegment[]; tot: number }>();
/** The IMF's segments clipped to [lo,hi] and their total weight, built once per range (every star of a sector draws from it). */
function imfSegments(lo: number, hi: number): { segs: ImfSegment[]; tot: number } {
  const key = `${lo}|${hi}`; const hit = imfCache.get(key); if (hit) return hit;
  // Segments of dN/dM = k_i M^-a_i, continuous at the breaks. Integrate each clipped to [lo,hi], pick one, invert inside.
  const br = ASTRO.imfBreaks, al = ASTRO.imfAlpha;
  const segs: ImfSegment[] = [];
  let k = 1;
  for (let i = 0; i < al.length; i++) {
    if (i > 0) k *= Math.pow(br[i], al[i] - al[i - 1]);   // continuity: k_i b^-a_i = k_{i-1} b^-a_{i-1}
    const a = Math.max(lo, br[i]), b = Math.min(hi, br[i + 1]);
    if (b <= a) continue;
    segs.push({ a, b, k, al: al[i], w: k * powInt(a, b, al[i]) });
  }
  const out = { segs, tot: segs.reduce((s, x) => s + x.w, 0) };
  imfCache.set(key, out); return out;
}

/** Expected share of each main-sequence class under the IMF (for statistical tests). */
export function imfClassShares(): Record<SpecClass, number> {
  const out = { M: 0, K: 0, G: 0, F: 0, A: 0, B: 0, O: 0 }, N = 20000;   // numerics: quadrature points
  for (let i = 0; i < N; i++) out[specClass(imfMass((i + 0.5) / N))] += 1 / N;
  return out;
}

/** Fraction of stars of this primary mass with a companion. */
export function binaryFraction(mass: number): number {
  for (const [hi, f] of ASTRO.binaryFraction) if (mass < hi) return f;
  return 0;
}

/** Holman & Wiegert (1999) widest stable planet orbit around one star of a binary, AU. mu = m2/(m1+m2). */
export function sTypeLimit(aBin: number, eBin: number, mu: number): number {
  const [c0, c1, c2, c3, c4, c5] = ASTRO.holmanWiegertS;
  return aBin * Math.max(0, c0 + c1 * mu + c2 * eBin + c3 * mu * eBin + c4 * eBin * eBin + c5 * mu * eBin * eBin);
}
/** Holman & Wiegert (1999) closest stable circumbinary orbit, AU. */
export function pTypeLimit(aBin: number, eBin: number, mu: number): number {
  const [c0, c1, c2, c3, c4, c5, c6] = ASTRO.holmanWiegertP;
  return aBin * (c0 + c1 * eBin + c2 * eBin * eBin + c3 * mu + c4 * eBin * mu + c5 * mu * mu + c6 * eBin * eBin * mu * mu);
}

// ---------------------------------------------------------------- orbits

/** Kepler's third law: period in seconds of an orbit of semi-major axis aAU around central mass M (M_sun). */
export function periodS(aAU: number, mass: number): number {
  const a = aAU * PHYS.AU_KM;
  return 2 * Math.PI * Math.sqrt(a * a * a / (PHYS.GM_SUN * mass));
}
/** Period in days. A 1 AU orbit around 1 M_sun is one year. */
export const periodDays = (aAU: number, mass: number) => periodS(aAU, mass) / PHYS.DAY_S;
/** Kepler III inverted: semi-major axis (AU) for a period in days. */
export function semiMajorAU(days: number, mass: number): number {
  const T = days * PHYS.DAY_S;
  return Math.cbrt(PHYS.GM_SUN * mass * T * T / (4 * Math.PI * Math.PI)) / PHYS.AU_KM;
}

/** Water frost (snow) line, AU. */
export const frostLine = (lum: number) => ASTRO.frostLineAU * Math.sqrt(lum);
/** Conservative habitable zone [inner, outer], AU. */
export function habitableZone(lum: number): [number, number] {
  const [si, so] = ASTRO.hzSeff; return [Math.sqrt(lum / si), Math.sqrt(lum / so)];
}
/** Zero-albedo equilibrium temperature (K) at a AU. */
export const equilibriumTemp = (lum: number, aAU: number) => ASTRO.teqAt1AU * Math.pow(lum, 0.25) / Math.sqrt(aAU);   // numerics: fourth root

/** Planet radius (Earth radii) from mass (Earth masses), Chen & Kipping (2017). */
export function planetRadius(massE: number): number {
  for (const [hi, k, a] of ASTRO.massRadiusPlanet) if (massE < hi) return k * Math.pow(massE, a);
  return 1;
}
/** Surface gravity in g from mass and radius in Earth units. */
export const surfaceGravity = (massE: number, radiusE: number) => massE / (radiusE * radiusE);

/** Hill radius (same unit as a): the sphere where a body of mass m (any unit) dominates over the central mass M (same unit). */
export const hillRadius = (a: number, e: number, m: number, M: number) => a * (1 - e) * Math.cbrt(m / (3 * M));
/** Fluid Roche limit (same unit as planet radius). */
export const rocheLimit = (planetR: number, rhoPlanet: number, rhoMoon: number) => ASTRO.rocheCoeff * planetR * Math.cbrt(rhoPlanet / rhoMoon);

/** Semi-major axis of the resonance where the inner body's period is `ratio` times shorter than the giant at aG. */
export const resonanceInner = (aG: number, ratio: number) => aG * Math.pow(1 / ratio, 2 / 3);
/** Semi-major axis of the resonance where the outer body's period is `ratio` times the giant at aG. */
export const resonanceOuter = (aG: number, ratio: number) => aG * Math.pow(ratio, 2 / 3);

/** Distances of L1..L5 for a secondary of mass ratio mu = m/(M+m) at separation a. L1-L3 on the line, L4/L5 at +-60 degrees. */
export function lagrange(a: number, mu: number): { L1: number; L2: number; L3: number; L45: number } {
  const h = Math.cbrt(mu / 3);
  return { L1: a * (1 - h), L2: a * (1 + h), L3: a * (1 + 5 * mu / 12), L45: a };   // numerics: series expansion in mu (Murray & Dermott 1999, 3.8)
}

/** Solve Kepler's equation M = E - e sin E for the eccentric anomaly (Newton iteration). */
export function eccentricAnomaly(M: number, e: number): number {
  let E = e < 0.8 ? M : Math.PI;   // numerics: starting guess (Danby 1988)
  for (let i = 0; i < 30; i++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-12) break; }   // numerics: Newton iterations
  return E;
}
/** Position in the orbital plane (same unit as a) at time t (s) for an ellipse with periapsis argument w and mean anomaly M0 at t=0. */
export function orbitPos(a: number, e: number, w: number, M0: number, period: number, t: number): [number, number] {
  const M = M0 + 2 * Math.PI * ((t / period) % 1);
  const E = eccentricAnomaly(((M % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), e);
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const c = Math.cos(w), s = Math.sin(w);
  return [x * c - y * s, x * s + y * c];
}

/**
 * The same orbit in three dimensions (ISL-147): the ellipse of `orbitPos`, tilted by `incl` (radians) about its line of nodes,
 * which lies at angle `node` in the reference plane. Returns [x, z, h]: the position in the flight plane and the height above it.
 * At zero inclination it is exactly `orbitPos` with h = 0, so flat orbits keep the positions they had.
 */
export function orbitPos3(a: number, e: number, w: number, M0: number, period: number, t: number, incl: number, node: number): [number, number, number] {
  const [x, y] = orbitPos(a, e, w, M0, period, t);
  if (!incl) return [x, y, 0];
  const nx = Math.cos(node), ny = Math.sin(node);
  const along = x * nx + y * ny, across = x * -ny + y * nx;
  const flat = across * Math.cos(incl);
  return [along * nx - flat * ny, along * ny + flat * nx, across * Math.sin(incl)];
}

// ---------------------------------------------------------------- boundaries

/** Stellar wind momentum flux relative to the Sun: coronal winds scale with surface area; hot stars with L (radiative driving). */
export function windMomentum(lum: number, radius: number): number {
  const [k, l0, p] = ASTRO.hotWind;
  return Math.max(radius * radius, k * Math.pow(lum / l0, p));
}
/** Gravitational edge (AU): where the Galactic tide wins, scaling as the Hill radius with M^(1/3). */
export const gravitationalEdge = (totalMass: number) => ASTRO.gravEdgeSunAU * Math.cbrt(totalMass);
/** Heliopause (AU): wind ram pressure balances the interstellar medium, r ∝ sqrt(wind momentum). Capped inside the gravitational edge. */
export function heliopause(lum: number, radius: number, totalMass: number): number {
  return Math.min(ASTRO.heliopauseSunAU * Math.sqrt(windMomentum(lum, radius)), ASTRO.heliopauseMaxFrac * gravitationalEdge(totalMass));
}
