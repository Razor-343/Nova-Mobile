// The shape of the two largest galaxies (ISL-84): a barred spiral modelled on the Milky Way. Pure functions of a position, a
// size and nothing else, so a sector's place in the galaxy never needs a scan of the others. Parameters and their sources are in
// docs/research/galaxy-shape.md.
//
// Coordinates are map units with the galactic centre at (0, 0). `rDisc` is the nominal disc radius in map units; every component
// scales with it, so the 100,000-system "Expanse" is the same kind of galaxy as the 1,000,000-system "Milky Way", only smaller
// (like a spiral dwarf next to a giant), and a step up to 10M systems is a bigger `rDisc` and nothing else.

/** One map unit in light-years. A fixed physical scale at every size: the Milky Way's stellar disc (~50,000 ly radius) is ~100,000 map units. */
export const LY_PER_UNIT = 0.5;
export const unitsToLy = (u: number): number => u * LY_PER_UNIT;

/** Milky Way reference dimensions, in kpc (see docs/research/galaxy-shape.md). Ratios to the disc radius set the model's proportions. */
const MW = { disc: 15, scaleLength: 2.6, bulge: 1.0, barHalf: 5.0, barWidth: 1.4, sun: 8.2 };
/** Log-spiral pitch angle (Reid et al. 2019: 10-13 deg for the four major arms), and where each arm starts at the bar's end (radians). */
const PITCH = 12 * Math.PI / 180;
const BAR_ANGLE = 27 * Math.PI / 180;         // Wegg et al. 2015, from the Sun-centre line; here simply a fixed orientation on the map
export const ARM_NAMES = ['Core and Bar', 'Perseus Arm', 'Scutum-Centaurus Arm', 'Sagittarius Arm', 'Norma-Outer Arm'] as const;
/** Arm k (1..4): starting angle at the bar end and strength. Two strong arms (Churchwell 2009) and two weaker ones. */
const ARMS: { a0: number; w: number }[] = [
  { a0: BAR_ANGLE + 0.0, w: 1.0 }, { a0: BAR_ANGLE + Math.PI, w: 1.0 },
  { a0: BAR_ANGLE + Math.PI / 2, w: 0.55 }, { a0: BAR_ANGLE + 3 * Math.PI / 2, w: 0.55 },
];
const R_ARM0 = 0.3;                             // arms begin at 0.3 of the disc radius (the bar's end, 5 of 15 kpc is 0.33)
const COTAN = 1 / Math.tan(PITCH);

const wrapPi = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

/** Distance (in disc radii) of a point from the centre line of arm k, and the arm's strength there. */
function armOffset(k: number, r: number, theta: number, rDisc: number): number {
  const u = Math.max(r / rDisc, R_ARM0);
  const th = ARMS[k].a0 + COTAN * Math.log(u / R_ARM0);
  return Math.abs(wrapPi(theta - th)) * r / rDisc;
}

export interface GalaxyShape { rDisc: number }
export const shapeFor = (rDisc: number): GalaxyShape => ({ rDisc });

/**
 * Relative stellar density at a map position: exponential disc modulated by four spiral arms, a long thin bar and a round
 * bulge. Not normalised (the sector growth and the in-sector placement only compare values).
 */
export function densityAt(s: GalaxyShape, x: number, y: number): number {
  const R = s.rDisc, r = Math.hypot(x, y), theta = Math.atan2(y, x);
  const disc = Math.exp(-r / (R * MW.scaleLength / MW.disc));
  let arms = 0;
  const reach = Math.max(0, Math.min(1, (r / R - 0.12) / 0.2));             // arms fade in out of the bar
  const width = 0.045 + 0.03 * (r / R);                                      // arms widen outward
  for (let k = 0; k < ARMS.length; k++) { const d = armOffset(k, r, theta, R); arms += ARMS[k].w * Math.exp(-0.5 * (d / width) ** 2); }
  const c = Math.cos(BAR_ANGLE), sn = Math.sin(BAR_ANGLE);
  const bu = (x * c + y * sn) / (R * MW.barHalf / MW.disc), bv = (-x * sn + y * c) / (R * MW.barWidth / MW.disc);
  const bar = 1.1 * Math.exp(-((Math.abs(bu) ** 2.6) + bv * bv));
  const bulge = 2.2 * Math.exp(-((r / (R * MW.bulge / MW.disc)) ** 1.6));
  return disc * (0.32 + (0.7 + 4.5 * (r / R) ** 2) * reach * arms) + bar + bulge;
}

/**
 * The parts of `densityAt` at a position (ISL-145, the formation model reads them): how strongly the spiral arms stand there (0 between
 * the arms, 1 on a strong arm's crest) and what share of the density belongs to the bar and bulge (0 in the outer disc, near 1 at the centre).
 * With `bar` false the bar term is left out (the original disc galaxies have a bulge but no bar).
 */
export function shapeParts(s: GalaxyShape, x: number, y: number, bar = true): { arm: number; core: number } {
  const R = s.rDisc, r = Math.hypot(x, y), theta = Math.atan2(y, x);
  const disc = Math.exp(-r / (R * MW.scaleLength / MW.disc));
  let arms = 0;
  const reach = Math.max(0, Math.min(1, (r / R - 0.12) / 0.2));
  const width = 0.045 + 0.03 * (r / R);
  for (let k = 0; k < ARMS.length; k++) { const d = armOffset(k, r, theta, R); arms += ARMS[k].w * Math.exp(-0.5 * (d / width) ** 2); }
  const c = Math.cos(BAR_ANGLE), sn = Math.sin(BAR_ANGLE);
  const bu = (x * c + y * sn) / (R * MW.barHalf / MW.disc), bv = (-x * sn + y * c) / (R * MW.barWidth / MW.disc);
  const barD = bar ? 1.1 * Math.exp(-((Math.abs(bu) ** 2.6) + bv * bv)) : 0;
  const bulge = 2.2 * Math.exp(-((r / (R * MW.bulge / MW.disc)) ** 1.6));
  const discD = disc * (0.32 + (0.7 + 4.5 * (r / R) ** 2) * reach * arms);
  return { arm: Math.min(1, arms * reach), core: (barD + bulge) / Math.max(1e-12, discD + barD + bulge) };
}

/** The 180-system galaxy's own figures (galaxy.ts): disc radius, arm winding (radians per unit is 1 / wind), the y squash and three arms. */
export const LEGACY180 = { radius: 1150, wind: 420, squash: 0.82, arms: 3, armWidth: 0.45 } as const;
/** Arm strength 0..1 at a position of the 180-system galaxy: how close it lies to one of its three arms' centre lines. */
export function legacy180Arm(x: number, y: number): number {
  const L = LEGACY180, yy = y / L.squash, rad = Math.hypot(x, yy), a = Math.atan2(yy, x);
  let best = 0;
  for (let k = 0; k < L.arms; k++) { const d = wrapPi(a - (k * 2 * Math.PI / L.arms + rad / L.wind)); best = Math.max(best, Math.exp(-0.5 * (d / (L.armWidth / 2)) ** 2)); }
  return best;
}

/** Signed angular offset (in disc radii) of a point from arm k's centre line: positive on the arm's inner (concave) side. */
function armSigned(k: number, r: number, theta: number, rDisc: number): number {
  const u = Math.max(r / rDisc, R_ARM0);
  return wrapPi(theta - (ARMS[k].a0 + COTAN * Math.log(u / R_ARM0))) * r / rDisc;
}

/** What the far galaxy map shows at a point (ISL-141): the same density, split into the light of its populations. All 0..1 except `density`. */
export interface GalaxyLight {
  /** densityAt at the point (the far map tone-maps its log against the centre's). */
  density: number;
  /** Share of the light from the old, warm bulge and bar population. */
  old: number;
  /** Young, blue arm population: strongest on the arm crest. */
  young: number;
  /** Dust lane absorption: a narrow band along each arm's inner edge, as in barred spirals seen face-on. */
  dust: number;
}
/** The galaxy's own light at a map position, from the components of `densityAt` (docs/research/galaxy-shape.md, "Map image"). */
export function galaxyLight(s: GalaxyShape, x: number, y: number): GalaxyLight {
  const R = s.rDisc, r = Math.hypot(x, y), theta = Math.atan2(y, x);
  const c = Math.cos(BAR_ANGLE), sn = Math.sin(BAR_ANGLE);
  const bu = (x * c + y * sn) / (R * MW.barHalf / MW.disc), bv = (-x * sn + y * c) / (R * MW.barWidth / MW.disc);
  const bar = 1.1 * Math.exp(-((Math.abs(bu) ** 2.6) + bv * bv));
  const bulge = 2.2 * Math.exp(-((r / (R * MW.bulge / MW.disc)) ** 1.6));
  const density = densityAt(s, x, y), old = Math.min(1, (bar + bulge) / Math.max(density, 1e-12));
  const width = 0.045 + 0.03 * (r / R);
  let young = 0, dust = 0;
  for (let k = 0; k < ARMS.length; k++) {
    const d = armSigned(k, r, theta, R);
    young = Math.max(young, ARMS[k].w * Math.exp(-0.5 * (d / (0.6 * width)) ** 2));
    dust = Math.max(dust, ARMS[k].w * Math.exp(-0.5 * ((d - 0.75 * width) / (0.28 * width)) ** 2));
  }
  // the arms' light starts where the arms leave the bar (inside it their centre lines would be radial spokes) and thins past the disc's edge
  const fade = Math.max(0, Math.min(1, (r / R - R_ARM0) / 0.1)) * Math.min(1, Math.max(0, 1.15 - r / R));
  return { density, old, young: young * fade, dust: dust * fade };
}

/** Which of ARM_NAMES a map position belongs to: 0 the core and bar, 1..4 the arm whose centre line is nearest. */
export function armIndexAt(s: GalaxyShape, x: number, y: number): number {
  const R = s.rDisc, r = Math.hypot(x, y); if (r < R * 0.36) return 0;
  const theta = Math.atan2(y, x); let best = 1, bd = Infinity;
  for (let k = 0; k < ARMS.length; k++) { const d = armOffset(k, r, theta, R); if (d < bd) { bd = d; best = k + 1; } }
  return best;
}

/** Where to start the player: the Sun's galactocentric radius (8.2 of 15 kpc) at the angle of the strongest arm there. */
export function homePoint(s: GalaxyShape): { x: number; y: number } {
  const r = s.rDisc * MW.sun / MW.disc; let bestA = 0, bd = -1;
  for (let i = 0; i < 360; i++) { const a = i * Math.PI / 180, d = densityAt(s, Math.cos(a) * r, Math.sin(a) * r); if (d > bd + 1e-12) { bd = d; bestA = a; } }
  return { x: Math.cos(bestA) * r, y: Math.sin(bestA) * r };
}
