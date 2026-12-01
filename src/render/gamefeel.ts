// Game feel (design 6.1): trauma-based shake, hit stop, kill push-in, velocity-lead camera, speed zoom and floating popups.
// Pure presentation logic with no three.js or DOM, so it is unit tested. Hit stop only scales the time fed to the fixed-step
// accumulator (see World.update); the simulation still runs whole 1/60 s steps from the same seed, so determinism is untouched.
import { clamp } from '../core/util';

/** Hit stop duration for a kill. 30-60 ms on medium and larger ships destroyed by the player; none otherwise. */
export function hitStopMs(hullSize: number, byPlayer: boolean): number {
  if (!byPlayer || hullSize < 2) return 0;
  return clamp(30 * hullSize - 20, 30, 60); // size 2 -> 40 ms, size 3 -> 60 ms
}

/** Time dilation for presentation moments. `step(realDt)` returns the factor to apply to this frame's simulation time. */
export class HitStop {
  private left = 0; readonly scale: number;
  constructor(scale = 0.12) { this.scale = scale; }
  trigger(ms: number) { if (ms > 0) this.left = Math.max(this.left, ms / 1000); }
  get active() { return this.left > 0; }
  step(realDt: number): number {
    if (this.left <= 0) return 1;
    // A frame partly inside the stop gets the matching blend, so the stop lasts `ms` of wall time, not "N frames".
    const inside = Math.min(this.left, realDt); this.left -= inside;
    return realDt > 0 ? (inside * this.scale + (realDt - inside)) / realDt : 1;
  }
}

/** Trauma shake (Squirrel Eiserloh): offset grows with trauma squared and decays linearly. */
export class Shake {
  trauma = 0; enabled = true;
  private t = 0;
  add(v: number) { this.trauma = clamp(this.trauma + v, 0, 1); }
  step(dt: number) { this.t += dt; this.trauma = Math.max(0, this.trauma - dt * 1.3); }
  /** Offset in world units for a camera `h` above the plane; roll in radians. */
  offset(h: number): { x: number; z: number; roll: number } {
    if (!this.enabled || this.trauma <= 0) return { x: 0, z: 0, roll: 0 };
    const k = this.trauma * this.trauma, t = this.t * 38;
    const n = (s: number) => Math.sin(t * 1.13 + s) * 0.5 + Math.sin(t * 2.31 + s * 3.7) * 0.3 + Math.sin(t * 4.7 + s * 1.9) * 0.2;
    return { x: n(1) * k * h * 0.035, z: n(7) * k * h * 0.035, roll: n(13) * k * 0.025 };
  }
}

/** Camera looks ahead of the ship along its velocity, capped so a cruise burst cannot throw the ship off screen. */
export function leadOffset(vx: number, vz: number, h: number, gain = 0.45, maxFrac = 0.38): [number, number] {
  const sp = Math.hypot(vx, vz); if (sp < 1e-3) return [0, 0];
  const d = Math.min(sp * gain, h * maxFrac);
  return [vx / sp * d, vz / sp * d];
}
/** Zoom out a little with speed: 1 at rest up to 1 + `max` at `ref` speed. */
export const speedZoom = (speed: number, ref = 600, max = 0.22): number => 1 + clamp(speed / ref, 0, 1) * max;

/** Brief push-in on the kill of a large ship: returns a camera-height multiplier that eases 1 -> `depth` -> 1. */
export class PushIn {
  private t = 99; private dur = 0.9; private depth = 0.9;
  trigger(size: number) { this.t = 0; this.depth = size >= 3 ? 0.8 : 0.9; this.dur = size >= 3 ? 1.2 : 0.8; }
  step(dt: number): number {
    this.t += dt; if (this.t >= this.dur) return 1;
    const x = this.t / this.dur, w = Math.sin(x * Math.PI); // rises and falls smoothly
    return 1 - (1 - this.depth) * w * w;
  }
}

export type PopupKind = 'credit' | 'damage' | 'info';
export interface Popup { text: string; x: number; z: number; age: number; life: number; kind: PopupKind; }
/** World-anchored floating numbers; the HUD turns them into DOM. Bounded so a burst cannot flood the screen. */
export class Popups {
  readonly list: Popup[] = [];
  constructor(private cap = 12) { }
  add(text: string, x: number, z: number, kind: PopupKind = 'info', life = 1.3) {
    if (this.list.length >= this.cap) this.list.shift();
    this.list.push({ text, x, z, age: 0, life, kind });
  }
  step(dt: number) { for (const p of this.list) p.age += dt; for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].age >= this.list[i].life) this.list.splice(i, 1); }
  clear() { this.list.length = 0; }
}

// ---- player toggles (persisted by the caller's storage; defaults: shake on, damage numbers off)

export interface FeelSettings { shake: boolean; damageNumbers: boolean; /** Combat framing camera (ISL-71). */ combatFraming: boolean; }
export const FEEL_KEY = 'driftline.settings.feel';
export function loadFeel(store: { getItem(k: string): string | null } | null): FeelSettings {
  const d: FeelSettings = { shake: true, damageNumbers: false, combatFraming: true };
  try { const v = JSON.parse(store?.getItem(FEEL_KEY) ?? 'null'); if (v && typeof v === 'object') return { shake: typeof v.shake === 'boolean' ? v.shake : d.shake, damageNumbers: typeof v.damageNumbers === 'boolean' ? v.damageNumbers : d.damageNumbers, combatFraming: typeof v.combatFraming === 'boolean' ? v.combatFraming : d.combatFraming }; } catch { /* corrupt or unavailable */ }
  return d;
}
export function saveFeel(store: { setItem(k: string, v: string): void } | null, f: FeelSettings): void { try { store?.setItem(FEEL_KEY, JSON.stringify(f)); } catch { /* ignore */ } }
