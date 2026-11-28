// Provisional sim scale constants (ISL-20 workstream B). To be reconciled with src/content/scale.ts when it exists.
// Length unit: 1 game unit (gu). Time: seconds. Mass: kg-equivalent (mass units, mu). Force: mu*gu/s^2.
// Relative speeds follow addendum A2: railgun ~2-3x cannon, ~10x missile.

/** Fixed sim step, 60 Hz. */
export const SIM_DT = 1 / 60;
export const MISSILE_SPEED = 150;
export const CANNON_SPEED = 600;
export const RAILGUN_SPEED = 1500;
/** Fastest projectile the sim must handle without tunnelling (gu/s). Max travel per step = 25 gu. */
export const MAX_PROJECTILE_SPEED = RAILGUN_SPEED;
/** Upper bound on a projectile radius; used to pad the broad phase. */
export const MAX_PROJECTILE_RADIUS = 2;
/** Medium-tier budgets (addendum A2). */
export const MAX_PROJECTILES = 1500;
export const MAX_SHIPS = 40;
/** Spatial hash cell edge (gu); about the diameter of a mid-size ship. */
export const HASH_CELL = 32;
