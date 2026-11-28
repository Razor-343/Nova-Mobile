// Haptics via navigator.vibrate (design 5.5). Feature-detected, own toggle, rate-limited patterns. Android Chrome only;
// iOS Safari has no web vibration API, so every call is a quiet no-op there. Subscribes to the typed event bus only.
import type { EventBus, GameEvents } from '../core/events';

export type Pattern = number | number[];
/** Patterns in milliseconds (vibrate, pause, vibrate...). `minGap` is the rate limit between plays of the same pattern. */
export const PATTERNS = {
  fire:       { p: 8 as Pattern, minGap: 130 },
  hullHit:    { p: 40 as Pattern, minGap: 120 },
  shieldDrop: { p: [90, 40, 90] as Pattern, minGap: 400 },
  explosion:  { p: [30, 20, 60, 20, 120, 30, 200] as Pattern, minGap: 500 },
  lockOn:     { p: [25, 60, 25] as Pattern, minGap: 300 },
  dock:       { p: [18, 30, 40] as Pattern, minGap: 500 },
  lowHull:    { p: [60, 80, 60] as Pattern, minGap: 2500 },
} as const;
export type PatternName = keyof typeof PATTERNS;

export interface HapticsDeps {
  vibrate?: ((p: Pattern) => boolean) | null;
  now?: () => number;
  enabled?: boolean;
}

export class Haptics {
  enabled: boolean;
  private last: Partial<Record<PatternName, number>> = {};
  private readonly vib: ((p: Pattern) => boolean) | null;
  private readonly now: () => number;
  private playerId = '';
  private lowHullWarned = false;
  private offs: (() => void)[] = [];

  constructor(deps: HapticsDeps = {}) {
    this.enabled = deps.enabled ?? true;
    this.now = deps.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.vib = deps.vibrate !== undefined ? deps.vibrate : detectVibrate();
  }
  /** Whether this device can vibrate at all (for hiding the toggle). */
  get supported(): boolean { return !!this.vib; }

  /** Play a named pattern unless disabled, unsupported or inside its rate-limit window. Returns whether it fired. */
  trigger(name: PatternName): boolean {
    if (!this.enabled || !this.vib) return false;
    const spec = PATTERNS[name], t = this.now(), prev = this.last[name];
    if (prev !== undefined && t - prev < spec.minGap) return false;
    this.last[name] = t;
    try { this.vib(spec.p); return true; } catch { return false; }
  }

  /** Subscribe to the game bus. Returns an unsubscribe function. */
  attach(bus: Pick<EventBus<GameEvents>, 'on'>): () => void {
    const off = [
      bus.on('flightState', f => {
        this.playerId = f.playerId;
        if (f.hullFrac < 0.25 && !this.lowHullWarned) { this.lowHullWarned = true; this.trigger('lowHull'); } else if (f.hullFrac > 0.4) this.lowHullWarned = false;
      }),
      bus.on('weaponFired', e => { if (e.shipId === this.playerId) this.trigger('fire'); }),
      bus.on('hit', e => { if (e.targetId === this.playerId && !e.shield && e.dmg > 0) this.trigger('hullHit'); }),
      bus.on('shieldDown', e => { if (e.isPlayer) this.trigger('shieldDrop'); }),
      bus.on('shipDestroyed', e => { if (e.shipId === this.playerId || (e.size >= 2 && e.byPlayer)) this.trigger('explosion'); }),
      bus.on('lockOn', () => this.trigger('lockOn')),
      bus.on('missileLaunched', e => { if (e.atPlayer) this.trigger('lockOn'); }),
      bus.on('docked', () => this.trigger('dock')),
    ];
    const all = () => off.forEach(f => f());
    this.offs.push(all); return all;
  }
  dispose(): void { this.offs.forEach(f => f()); this.offs = []; }
}

function detectVibrate(): ((p: Pattern) => boolean) | null {
  try {
    const nav = (globalThis as { navigator?: Navigator }).navigator;
    if (nav && typeof nav.vibrate === 'function') return (p: Pattern) => nav.vibrate(p);
  } catch { /* hardened environments */ }
  return null;
}
