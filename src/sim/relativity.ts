// Relativistic flip-and-burn (ISL-64, Addendum C3). Closed forms for a ship that accelerates at a constant proper
// acceleration `a` to the midpoint, flips and brakes at `a`, optionally coasting between at a speed cap. Pure, no state,
// no game types: units are light-years, years and g, with c = 1 (so a = 1 g is 1.0323 ly/yr^2). Notes: docs/research/interstellar.md.
//
// Hyperbolic motion (Rindler): for a burn of proper time tau, rapidity phi = a*tau (c = 1), coordinate time t = sinh(phi)/a and
// distance x = (cosh(phi) - 1)/a. A flip-and-burn over distance d has each half cover d/2, so
//   cosh(phi) = 1 + a*d/2   ->   tau_ship = (2/a) acosh(1 + a*d/2),   t_galaxy = (2/a) sinh(a*tau_ship/2).
// Check (Addendum C3): d = 5 ly, a = 1 g -> 3.78 y ship time and 6.66 y galaxy time.

/** One g in ly / yr^2 (9.80665 m/s^2 over a Julian year, in units of c per year). */
export const G_LY_YR2 = 9.80665 * Math.pow(365.25 * 86400, 2) / 9.4607304725808e15;

export interface HaulPlan {
  /** Proper time aboard (years). */ shipYears: number;
  /** Time in the galaxy's frame (years). */ galaxyYears: number;
  /** Peak speed as a fraction of c. */ peakBeta: number;
  /** Peak Lorentz factor. */ gamma: number;
  /** Proper time under thrust (years), both burns together. */ burnShipYears: number;
  /** Proper time coasting (years). */ coastShipYears: number;
  /** True when the speed cap forced a coast phase. */ coasts: boolean;
}

/**
 * Trip plan for distance `d` (ly) at acceleration `aG` (g). `betaCap` (0..1, default 0.999) is the speed the drive can
 * reach: when the unconstrained flip-and-burn peak would exceed it, the ship accelerates to the cap, coasts and brakes.
 */
export function planHaul(d: number, aG: number, betaCap = 0.999): HaulPlan {
  if (!(d > 0) || !(aG > 0)) return { shipYears: 0, galaxyYears: 0, peakBeta: 0, gamma: 1, burnShipYears: 0, coastShipYears: 0, coasts: false };
  const a = aG * G_LY_YR2, cap = Math.min(0.999999, Math.max(1e-9, betaCap));
  const phiCap = Math.atanh(cap);
  const phiMid = Math.acosh(1 + a * d / 2);          // rapidity at the midpoint of an unconstrained flip-and-burn
  if (phiMid <= phiCap) {
    const half = phiMid / a;                         // proper time of one burn
    return { shipYears: 2 * half, galaxyYears: 2 * Math.sinh(phiMid) / a, peakBeta: Math.tanh(phiMid), gamma: Math.cosh(phiMid), burnShipYears: 2 * half, coastShipYears: 0, coasts: false };
  }
  // Burn to the cap, coast the remaining distance at the cap, brake.
  const xBurn = (Math.cosh(phiCap) - 1) / a, tBurn = Math.sinh(phiCap) / a, tauBurn = phiCap / a;
  const coastT = (d - 2 * xBurn) / cap, g = Math.cosh(phiCap);
  return { shipYears: 2 * tauBurn + coastT / g, galaxyYears: 2 * tBurn + coastT, peakBeta: cap, gamma: g, burnShipYears: 2 * tauBurn, coastShipYears: coastT / g, coasts: true };
}

/** Ship time and galaxy time for a flip-and-burn at constant `aG`, no speed cap. */
export const flipAndBurn = (dLy: number, aG: number): { ship: number; galaxy: number } => { const p = planHaul(dLy, aG, 0.999999); return { ship: p.shipYears, galaxy: p.galaxyYears }; };

/** Total rapidity change of the trip (both burns): the quantity the relativistic rocket equation prices. */
export function rapidityBudget(plan: HaulPlan): number { return 2 * Math.atanh(Math.min(0.999999, plan.peakBeta)); }

/**
 * Relativistic rocket equation: the initial/final mass ratio for a total rapidity change `dPhi` at exhaust speed `ve` (fraction of c):
 * m0/m1 = exp(dPhi / ve). Used to show how far from real drives the game's drives sit (docs), not to price fuel.
 */
export const rocketMassRatio = (dPhi: number, ve: number): number => Math.exp(dPhi / Math.max(1e-9, ve));

/**
 * Galaxy time (years) at which a ship flying `planHaul(d, aG, betaCap)` has covered distance `s` (ly). Symmetric about the
 * midpoint: the first burn follows x = (sqrt(1 + (a t)^2) - 1) / a, a coast adds s/beta, the braking half mirrors the first.
 */
export function galaxyTimeAt(d: number, aG: number, betaCap: number, s: number): number {
  const p = planHaul(d, aG, betaCap); if (!(d > 0) || !(aG > 0)) return 0;
  const a = aG * G_LY_YR2, x = Math.min(d, Math.max(0, s));
  const burn = (u: number) => Math.sqrt((a * u + 1) ** 2 - 1) / a;              // galaxy time to cover u from rest at constant proper acceleration
  if (!p.coasts) return x <= d / 2 ? burn(x) : p.galaxyYears - burn(d - x);
  const cap = Math.min(0.999999, betaCap), phi = Math.atanh(cap), xB = (Math.cosh(phi) - 1) / a, tB = Math.sinh(phi) / a;
  if (x <= xB) return burn(x);
  if (x >= d - xB) return p.galaxyYears - burn(d - x);
  return tB + (x - xB) / cap;
}
