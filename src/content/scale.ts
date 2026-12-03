// Scale factors between real-world figures (research notes, weapon/ammo records) and game units.
// The physics engine reads these; docs/research/scaling.md explains and justifies them. Provisional until
// the combat sim (addendum A2) is tuned; change them here only, never inline in the sim.

/** Game units per real metre. 1 game unit = 20 m. Ships fly at their real E9 lengths (a 20 m fighter is 1 gu); the renderer only magnifies a hull too small to see. */
export const DIST_SCALE = 0.05;

/** Game units per second per real m/s. 2.5 km/s (EMRG) becomes ~1900 u/s, matching the prototype railgun. */
export const SPEED_SCALE = 0.75;

/** Game mass units per real kilogram. 1 game mass unit = 1 tonne, as in the hull tables. */
export const MASS_SCALE = 0.001;

/** Implied time compression: SPEED_SCALE / DIST_SCALE = 15. A real flight of d metres at v m/s takes d/v seconds;
 *  in game units it takes (d*DIST_SCALE)/(v*SPEED_SCALE) = (d/v)/15 game seconds, so engagements play 15x faster
 *  than real time and stay readable. Derived, do not edit directly. */
export const TIME_COMPRESSION = SPEED_SCALE / DIST_SCALE;

export const metresToUnits = (m: number): number => m * DIST_SCALE;
export const mpsToUnits = (v: number): number => v * SPEED_SCALE;
export const kgToMass = (kg: number): number => kg * MASS_SCALE;
