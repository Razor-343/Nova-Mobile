// Seeded deterministic RNG (mulberry32). State is a single uint32 so it can be saved, restored and hashed.
export class Rng {
  private s: number;
  constructor(seed = 1) { this.s = seed >>> 0; }
  /** Uniform float in [0, 1). */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Uniform float in [lo, hi). */
  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
  /** Uniform integer in [0, n). */
  int(n: number): number { return Math.floor(this.next() * n); }
  /** Approximately normal (sum of 3 uniforms, scaled to unit variance, mean 0). */
  gauss(): number { return (this.next() + this.next() + this.next() - 1.5) * 2; }
  getState(): number { return this.s; }
  setState(s: number): void { this.s = s >>> 0; }
}
