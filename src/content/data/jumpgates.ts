// The Antecedent jump-gate network (Addendum E2, ISL-145). The gates are fiction, applied consistently: how many gates a star
// holds follows its mass (how deep its gravity well is) and its age (how settled it is), the links between gates follow a
// relative-neighbourhood graph per sector plus long trunks between hubs, and every gate stands at the system's edge on the
// bearing of the star it leads to. The rules and every number are written up in docs/research/jump-gates.md; JUMPGATE_DOCS names
// the note for each key and tests/content/formation.test.ts fails if the note does not name it. src/sim/game/gateNet.ts and
// src/sim/game/jumpGates.ts read these and inline no figures.

export const JUMPGATE = {
  // ---- how many gates a star holds
  /** Reference well depth (solar masses): a star of this mass sits on the threshold, and capacity grows by capSlope per doubling of mass above it. */
  depthMassSun: 0.5,
  capBase: 2,
  capSlope: 8,
  /** A main-sequence star younger than this (Gyr) is still settling: capacity scales with age / stableAgeGyr. */
  stableAgeGyr: 1,
  /** Old, deep stars (older than oldAgeGyr, above the reference mass) carry oldBonus more. */
  oldAgeGyr: 5,
  oldBonus: 0.5,
  /** Stability of evolved stars and remnants, in place of the age factor (it scales the whole capacity): giants are shedding mass, a white dwarf's
   *  shallow well rarely anchors a gate, neutron stars and black holes are deep and quiet. */
  stability: { giant: 0.3, whitedwarf: 0.05, neutron: 0.5, blackhole: 1 } as const,
  /** Most gates any star holds. */
  maxGates: 6,
  /** A formed galaxy draws a lane system's primary from the IMF until it holds a gate (a dark system's until it holds none), at most this many times. */
  primaryDraws: 64,

  // ---- which stars the gates link
  /** Besides its relative-neighbourhood links, a gate star considers this many nearest neighbours in its sector as further partners. */
  extraNeighbours: 6,
  /** Nearest neighbours searched for relative-neighbourhood links (an RNG edge longer than this many neighbours away does not occur in practice). */
  rngNeighbours: 14,
  /** Preference for a partner: distance divided by (m1 m2)^massPreference, so short links between heavy stars come first. */
  massPreference: 0.25,
  /** Hubs of the 180-system galaxy (one sector): the stars with the most gates; trunks link them by their own relative-neighbourhood graph. */
  hubs180: 8,

  // ---- where the gates stand
  /** A gate sits beyond hzMargin times the outer edge of the habitable zone and beyondPlanets times the outermost major planet's aphelion. */
  hzMargin: 1.5,
  beyondPlanets: 1.2,
  /** Legacy layout (no habitable zone): this multiple of the system's extent (its last planet's orbit). */
  legacyEdge: 1.15,
  /** Two gates closer than this in bearing (degrees) stand at different distances: each further one steps out by stepOut of the radius. */
  crowdDeg: 3,
  stepOut: 0.06,
  /** Ring radius and capture range of a gate, km: a ship that flies within captureKm of the ring's centre is taken. */
  ringKm: 3,
  captureKm: 4,
  /** Within frameKm of a gate a ship rides in its star's frame (real layout), the frame the gates stand in: a gate holds still as the ship flies in
   *  instead of sweeping past at the orbital speed of whatever planet, moon or belt happens to be nearest. */
  frameKm: 100,
  /** Seconds the gate takes to open once a ship is captured. */
  openS: 1.5,
};

export type JumpGateKey = keyof typeof JUMPGATE;
const G = 'docs/research/jump-gates.md';
/** Research note for every gate-network parameter. */
export const JUMPGATE_DOCS: Record<JumpGateKey, string> = Object.fromEntries(Object.keys(JUMPGATE).map(k => [k, G])) as Record<JumpGateKey, string>;
