// Orbit time for the real layout. The galaxy day lives on the wall clock (sim/clock.ts, ISL-65); orbits run on the seconds flown
// in space (P.clock, advanced at 1x by the arena), the same clock the legacy layout's updateOrbits uses. That keeps the arena
// deterministic per tick (no Date in the sim step) and stops bodies jumping a day's orbit when the wall-clock day rolls over in flight.
import { P } from './state';

/** Orbit time for a pilot record, in seconds: the seconds flown in space. There is no rate input. */
export function galaxySeconds(s: { clock: number }): number { return s.clock; }

/** Orbit time now, in seconds. */
export function galaxyNow(): number { return P ? galaxySeconds(P) : 0; }
