// Crew g-fatigue (addendum A2): burns above a g threshold build fatigue, which lowers accuracy and repair speed.
// A combat-stimulant module ("Tenacine", original name) raises the threshold and slows fatigue for a while, then
// leaves a crash. Fatigue is 0..1; at 1 the crew greys out and cannot fly or aim.
import { DIST_SCALE, TIME_COMPRESSION } from '../../content/scale';

/**
 * One real g expressed in game acceleration units (gu/s^2). Game distance is real * DIST_SCALE and game time is
 * real / TIME_COMPRESSION, so a real acceleration a becomes a * DIST_SCALE * TIME_COMPRESSION^2.
 */
export const G_GAME = 9.81 * DIST_SCALE * TIME_COMPRESSION * TIME_COMPRESSION;

/** g load from a change of velocity over dt (game units). Use the thrust-only change to exclude impacts if desired. */
export function accelG(vx0: number, vy0: number, vx1: number, vy1: number, dt: number): number {
  return dt > 0 ? Math.hypot(vx1 - vx0, vy1 - vy0) / dt / G_GAME : 0;
}

export interface CrewSpec {
  /** Sustainable g before fatigue builds (default 3). */
  thresholdG?: number;
  /** Fatigue gained per second per g above the threshold (default 0.04). */
  gainRate?: number;
  /** Fatigue recovered per second below the threshold (default 0.02). */
  recoverRate?: number;
}

export const STIM_THRESHOLD_BONUS = 2;
export const STIM_GAIN_FACTOR = 0.5;
export const STIM_CRASH = 0.3;

export class CrewState {
  fatigue = 0;
  /** Seconds of stimulant left. */
  stim = 0;
  readonly thresholdG: number; readonly gainRate: number; readonly recoverRate: number;
  constructor(s: CrewSpec = {}) {
    this.thresholdG = s.thresholdG ?? 3; this.gainRate = s.gainRate ?? 0.04; this.recoverRate = s.recoverRate ?? 0.02;
  }
  /** Take a stimulant dose lasting `seconds`. Doses do not stack beyond the longer duration. */
  dose(seconds: number): void { this.stim = Math.max(this.stim, seconds); }
  /** Advance dt seconds at a sustained g load. */
  step(dt: number, g: number): void {
    const on = this.stim > 0;
    const thr = this.thresholdG + (on ? STIM_THRESHOLD_BONUS : 0);
    if (g > thr) this.fatigue += (g - thr) * this.gainRate * (on ? STIM_GAIN_FACTOR : 1) * dt;
    else this.fatigue -= this.recoverRate * dt;
    if (on) { this.stim -= dt; if (this.stim <= 0) { this.stim = 0; this.fatigue += STIM_CRASH; } }
    this.fatigue = this.fatigue < 0 ? 0 : this.fatigue > 1 ? 1 : this.fatigue;
  }
  /** Multiplier on hit probability / inverse multiplier on aim noise: 1 fresh, 0.4 at full fatigue, 0 greyed out. */
  get accuracyFactor(): number { return this.blackout ? 0 : 1 - 0.6 * this.fatigue; }
  /** Multiplier on damage-control speed. */
  get repairFactor(): number { return this.blackout ? 0 : 1 - 0.8 * this.fatigue; }
  /** Greyed out: no manual flight, aim or repair. Automatic point defence keeps running. */
  get blackout(): boolean { return this.fatigue >= 1; }
}
