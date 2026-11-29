// Fixed-timestep accumulator: the sim advances in exact 1/60 s steps regardless of render frame rate.
export const FIXED_DT = 1 / 60;

export class FixedStep {
  accumulator = 0;
  /** Steps run by the most recent advance(). */
  lastSteps = 0;
  /** Total simulated time dropped by the max-substep clamp (spiral-of-death guard). */
  dropped = 0;
  constructor(readonly dt = FIXED_DT, readonly maxSubsteps = 5) {}

  /** Add a frame's elapsed seconds and run tick(dt) for each whole step owed, at most maxSubsteps. Returns steps run. */
  advance(frameSeconds: number, tick: (dt: number) => void): number {
    if (!(frameSeconds > 0)) frameSeconds = 0;
    this.accumulator += frameSeconds;
    let n = 0;
    while (this.accumulator >= this.dt && n < this.maxSubsteps) { tick(this.dt); this.accumulator -= this.dt; n++; }
    if (this.accumulator >= this.dt) { // clamped: discard the backlog, keep the fractional remainder
      const keep = this.accumulator % this.dt;
      this.dropped += this.accumulator - keep;
      this.accumulator = keep;
    }
    this.lastSteps = n;
    return n;
  }

  /** Interpolation factor in [0, 1) between the previous and current sim state for rendering. */
  get alpha(): number { return this.accumulator / this.dt; }
  reset(): void { this.accumulator = 0; this.lastSteps = 0; this.dropped = 0; }
}
