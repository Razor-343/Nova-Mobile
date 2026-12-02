// Developer-menu flags (ISL-142, Addendum E1.4). Kept apart from cheats.ts so the arena and the map can read them without pulling in
// every system the cheat actions touch. The toggles live in the save's `looted` record under a `dev:` prefix, so a save that used
// them keeps them and the save format gains only the `dev` flag itself.
import { P } from './state';

export const DEV_GOD = 'dev:god', DEV_FUEL = 'dev:fuel', DEV_REVEAL = 'dev:reveal';
const on = (k: string): boolean => !!P?.looted?.[k];
/** Invulnerable: the flown ship takes no lasting damage. */
export const godMode = (): boolean => on(DEV_GOD);
/** Infinite fuel: the tank is topped up every step. */
export const infiniteFuel = (): boolean => on(DEV_FUEL);
/** The whole galaxy map shows as explored. */
export const mapRevealed = (): boolean => on(DEV_REVEAL);
