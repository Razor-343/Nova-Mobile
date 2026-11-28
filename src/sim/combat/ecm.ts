// Electronic warfare and countermeasures (addendum A3): ECM jamming vs ECCM, burn-through at short range, and
// decoys, chaff and flares as short-lived contacts that seekers may lock instead of the ship.
import type { Rng } from '../../core/rng';

import type { SeekerKind } from '../../content/schema';

/** How a missile seeker sees: radar return, infra-red, or a data link from the launcher (command guidance). */
export type SeekerMode = 'radar' | 'ir' | 'command';

/** Map a content seeker to a sim seeker mode: passive (home-on-emission) uses the radar picture, optical uses IR,
 *  multimode is treated as radar (callers should give it extra ECCM), none means command guidance. */
export function seekerMode(k: SeekerKind | undefined): SeekerMode {
  switch (k) {
    case 'ir': case 'optical': return 'ir';
    case 'radar': case 'passive': case 'multimode': return 'radar';
    default: return 'command';
  }
}

/** ECCM 0..1 from a content `ecmSusceptibility` (0..1); multimode seekers get +0.25. Default susceptibility 0.5. */
export const eccmFrom = (susceptibility: number | undefined, k?: SeekerKind): number =>
  Math.min(1, Math.max(0, 1 - (susceptibility ?? 0.5)) + (k === 'multimode' ? 0.25 : 0));
export type CountermeasureKind = 'chaff' | 'flare' | 'decoy';

/**
 * Lock quality 0..1 for a sensor of `power` against a target of signature `sig` at `range`, while the target
 * jams with `jam`, reduced by the sensor's `eccm` (0..1). Radar return falls as 1/r^4, the jammer as 1/r^2, so
 * jamming wins at long range and the sensor burns through up close. No jamming gives quality 1.
 */
export function lockQuality(power: number, sig: number, range: number, jam: number, eccm: number): number {
  const j = Math.max(0, jam) * (1 - Math.max(0, Math.min(1, eccm)));
  if (j === 0) return 1;
  const r = Math.max(1, range);
  const s = power * sig / (r * r * r * r), n = j / (r * r);
  return s / (s + n);
}

/** Range (same units as lockQuality) at which lock quality reaches 0.5: sqrt(power * sig / effective jam). */
export function burnThroughRange(power: number, sig: number, jam: number, eccm: number): number {
  const j = Math.max(0, jam) * (1 - Math.max(0, Math.min(1, eccm)));
  return j === 0 ? Infinity : Math.sqrt(power * sig / j);
}

/** Aim/track noise multiplier from lock quality (1 at perfect lock, capped at 20x). */
export const noiseFromQuality = (q: number): number => 1 / Math.max(0.05, q);

/** Signature a countermeasure of `kind` shows to a seeker, relative to a typical ship (1), at age 0. */
export function cmSignature(kind: CountermeasureKind, seeker: SeekerMode): number {
  if (seeker === 'command') return 0; // data-linked guidance tracks the launcher's own sensor picture
  if (kind === 'decoy') return seeker === 'radar' ? 1.6 : 1.2;
  if (kind === 'chaff') return seeker === 'radar' ? 4 : 0;
  return seeker === 'ir' ? 5 : 0; // flare
}

/** Countermeasure contact ids start here, so they never collide with ship or missile ids. */
export const CM_ID_BASE = 0x40000000;

/** Default lifetimes, s. */
export const CM_LIFE: Readonly<Record<CountermeasureKind, number>> = { chaff: 4, flare: 3, decoy: 12 };

/** Pooled countermeasures in flight (struct of arrays, swap-remove, fixed capacity). */
export class Countermeasures {
  count = 0;
  readonly x: Float64Array; readonly y: Float64Array; readonly vx: Float64Array; readonly vy: Float64Array;
  readonly life: Float64Array; readonly maxLife: Float64Array;
  readonly kind: Uint8Array; readonly owner: Int32Array; readonly id: Int32Array;
  private nextId = 1;
  constructor(readonly capacity = 64) {
    const f = () => new Float64Array(capacity);
    this.x = f(); this.y = f(); this.vx = f(); this.vy = f(); this.life = f(); this.maxLife = f();
    this.kind = new Uint8Array(capacity); this.owner = new Int32Array(capacity); this.id = new Int32Array(capacity);
  }
  /** Deploy from a ship; returns the countermeasure id (CM_ID_BASE + n, clear of ship and missile ids) or -1 if full. */
  deploy(kind: CountermeasureKind, x: number, y: number, vx: number, vy: number, owner: number, rng: Rng, spread = 20): number {
    if (this.count >= this.capacity) return -1;
    const i = this.count++, a = rng.next() * Math.PI * 2, s = spread * (0.5 + 0.5 * rng.next());
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx + Math.cos(a) * s; this.vy[i] = vy + Math.sin(a) * s;
    this.life[i] = this.maxLife[i] = CM_LIFE[kind];
    this.kind[i] = KINDS.indexOf(kind); this.owner[i] = owner; this.id[i] = CM_ID_BASE + (this.nextId++ % CM_ID_BASE);
    return this.id[i];
  }
  kindOf(i: number): CountermeasureKind { return KINDS[this.kind[i]]; }
  /** Current signature (decays linearly with age; chaff blooms then fades). */
  signature(i: number, seeker: SeekerMode): number {
    const age = 1 - this.life[i] / this.maxLife[i];
    const k = this.kindOf(i), base = cmSignature(k, seeker);
    return k === 'chaff' ? base * Math.min(1, age * 4) * (1 - age) * 1.6 : base * (1 - 0.7 * age);
  }
  step(dt: number): void {
    for (let i = this.count - 1; i >= 0; i--) {
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const l = --this.count;
        if (i !== l) {
          this.x[i] = this.x[l]; this.y[i] = this.y[l]; this.vx[i] = this.vx[l]; this.vy[i] = this.vy[l];
          this.life[i] = this.life[l]; this.maxLife[i] = this.maxLife[l]; this.kind[i] = this.kind[l]; this.owner[i] = this.owner[l]; this.id[i] = this.id[l];
        }
      }
    }
  }
}
const KINDS: CountermeasureKind[] = ['chaff', 'flare', 'decoy'];
