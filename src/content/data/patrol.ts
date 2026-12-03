// Patrol-coverage tuning (ISL-70, reworked ISL-197). Every number the coverage accessor, the encounter curve and the fair-fight scaling use
// lives here, so balance passes change data, not code. See docs/patrol-coverage.md.

/** Piecewise-linear curve over patrol coverage: `[coverage, value]` anchors (coverage 0..1), sorted by descending coverage. */
export type CoverageCurve = readonly (readonly [number, number])[];

export const PATROL = {
  /** Band edges on the displayed whole percentage: Patrolled >= patrolledMin, Frontier >= frontierMin, Lawless below. */
  patrolledMin: 60, frontierMin: 25,
  /** The generated base coverage (points 0..100). Distance to the owner's core worlds and the faction front arrive through the generator's
   *  `danger`; the owner's real stations (trade hub, research station, naval base: infrastructure.ts) add to it, and so does a naval base in the system (navalBonus) or one or two jumps away (navalNear). Lawful owners: 100 - danger * dangerSlope + stationBonus * (stations - 1) + naval. */
  base: {
    dangerSlope: 135, stationBonus: 2, navalBonus: 8, navalNear: [4, 2] as readonly number[], capitalMin: 92,
    /** Unclaimed space: lawlessBase - danger * lawlessSlope (never above lawlessBase). Pirate-held space: pirateBase - danger * pirateSlope. */
    lawlessBase: 20, lawlessSlope: 12, pirateBase: 14, pirateSlope: 12,
  },
  /** Drift (world state, in points) around the base: clamped to +-driftMax, relaxing toward the faction-control target by driftRelax a day. */
  drift: {
    driftMax: 15,
    /** One-off pushes: a destroyed patrol (lawful ship, any killer) lowers coverage, a pirate kill and a finished bounty raise it. */
    patrolLoss: -2, pirateKill: 1, bountyDone: 3, piracyLoss: -2,
    /** Daily: coverage relaxes toward the control target (owner control 100 -> +controlMax, 0 -> -controlMax) by this fraction of the gap. */
    controlMax: 8, relax: 0.08,
  },
  /** Chance that one ambush roll (every 35-80 s of flight) drops pirates on the player. Patrolled space is exactly zero. */
  ambushChance: [[1, 0], [0.6, 0], [0.51, 0.08], [0.25, 0.25], [0.23, 0.3], [0, 0.6]] as CoverageCurve,
  /** Mean number of roaming pirates pre-placed on arrival (the integer part is certain, the fraction is a chance of one more). */
  preplaced: [[1, 0], [0.6, 0], [0.51, 0.15], [0.25, 0.8], [0.23, 1.4], [0, 3]] as CoverageCurve,
  /** Largest ambush group by band: [Patrolled, Frontier, Lawless]. Scaled down further by the player's combat strength. */
  groupMax: [1, 2, 3] as readonly number[],
  /** Smallest ambush group by band, whatever the player's strength: Lawless space never sends a lone pirate at a weak ship (ISL-81). */
  groupMin: [1, 1, 3] as readonly number[],
  /** Seconds after a jump with no ambush roll, and the radius around the arrival point kept free of pre-placed pirates (gu). */
  graceS: 60, arrivalClearance: 5200,
  /** Pirates dropped by an ambush appear this far from the player (gu). */
  ambushRange: 2600,
  /** Pirate module tier and hull size ceilings by band: [Patrolled, Frontier, Lawless]. */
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
  /** Lawful systems below this coverage get one extra patrol (border systems, where the old `danger > 0.3` test fired). */
  extraPatrolBelow: 0.6,
  /** Below this coverage a pirate hull is drawn from the Ashen (the hardest raiders) a fifth of the time. */
  ashenBelow: 0.11,
  /** ...and pre-placed raiders are Ashen a third of the time below this one. */
  ashenPreplacedBelow: 0.14,
} as const;
