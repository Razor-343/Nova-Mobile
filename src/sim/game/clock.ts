// The one galaxy clock (Addendum D1, rule D5.1). Every rule that needs "what time is it in the galaxy" asks here, so the
// clock task (ISL-65) can move it onto the wall clock by changing this file alone. Nothing may speed up or pause world time:
// there is no time-scale input anywhere. Today the clock is the day counter (moved by jumps and docked actions) plus the
// seconds flown in space (P.clock, advanced at 1x by the arena), which is what orbits already used.
import { PHYS } from '../../content/data/astro';
import { P } from './state';

/** Galaxy time in seconds for a pilot record: day 1, second 0 is t = 0. */
export function galaxySeconds(s: { day: number; clock: number }): number { return (s.day - 1) * PHYS.DAY_S + s.clock; }

/** Galaxy time now, in seconds. */
export function galaxyNow(): number { return P ? galaxySeconds(P) : 0; }
