// Security-status tuning (ISL-70). Every number the security accessor, the encounter curve and the fair-fight scaling use
// lives here, so balance passes change data, not code. See docs/security.md.

/** Piecewise-linear curve over security status: `[security, value]` anchors, sorted by descending security. */
export type SecCurve = readonly (readonly [number, number])[];

export const SECURITY = {
  /** Band edges on the displayed (one-decimal) value: high-sec >= highMin, low-sec >= lowMin, null-sec below. */
  highMin: 0.5, lowMin: 0.1,
  /** How the generator's `danger` (0..1) maps to security. Core and bordering faction space: 1 - danger * lawfulSlope. */
  derive: {
    lawfulSlope: 1.7,
    /** Unclaimed space ('none') is always null-sec: security = nullBase - (danger - 0.4) * nullSlope, never above nullBase. */
    nullBase: -0.1, nullSlope: 1.0,
    /** Pirate-held space: security = pirateBase - danger * pirateSlope (clamped to -1). */
    pirateBase: 0.1, pirateSlope: 1.0,
  },
  /** Chance that one ambush roll (every 35-80 s of flight) drops pirates on the player. High-sec is exactly zero. */
  ambushChance: [[1, 0], [0.5, 0], [0.4, 0.08], [0.1, 0.25], [0, 0.3], [-1, 0.6]] as SecCurve,
  /** Mean number of roaming pirates pre-placed on arrival (the integer part is certain, the fraction is a chance of one more). */
  preplaced: [[1, 0], [0.5, 0], [0.4, 0.15], [0.1, 0.8], [0, 1.4], [-1, 3]] as SecCurve,
  /** Largest ambush group by band: [highsec, lowsec, nullsec]. Scaled down further by the player's combat strength. */
  groupMax: [1, 2, 3] as readonly number[],
  /** Smallest ambush group by band, whatever the player's strength: null-sec never sends a lone pirate at a weak ship (ISL-81). */
  groupMin: [1, 1, 3] as readonly number[],
  /** Seconds after a jump with no ambush roll, and the radius around the arrival point kept free of pre-placed pirates (gu). */
  graceS: 60, arrivalClearance: 5200,
  /** Pirates dropped by an ambush appear this far from the player (gu). */
  ambushRange: 2600,
  /** Pirate module tier and hull size ceilings by band: [highsec, lowsec, nullsec]. */
  tierCap: [1, 2, 3] as readonly number[],
  sizeCap: [1, 2, 3] as readonly number[],
  /** Player combat strength (see ai.combatStrength): each `tierStep` points of strength allows one more pirate module tier... */
  tierStep: 9, sizeSteps: [14, 40] as readonly number[],
  /** ...and one more pirate per `groupStep` points, up to the band's groupMax. */
  groupStep: 12,
  /** Hull cost ceiling for a pirate: floor, and a multiple of the player's strength-based worth. */
  hullCostFloor: 40000, hullCostPerStrength: 3200,
  /** Pirate armour plate thickness by module tier (1..3), as a fraction of the hull's normal plating; tier 1 also drops to steel. */
  armourScale: [0.3, 0.7, 1] as readonly number[],
  /** Pirate structure by module tier (1..3), as a fraction of the hull's normal: a starter's guns are tiny, so a weak ship meets a thin-skinned pirate. */
  hullScale: [0.5, 0.8, 1] as readonly number[],
  /** Lawful systems below this security get one extra patrol (border systems, where the old `danger > 0.3` test fired). */
  extraPatrolBelow: 0.5,
  /** The route planner warns for security at or below this (the top of the low-sec band). */
  warnBelow: 0.4,
} as const;
