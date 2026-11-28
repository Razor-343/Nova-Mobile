// Typed event bus. The simulation emits; presentation (audio, VFX, haptics, achievements) subscribes.
// No DOM or three.js here, so src/sim may import it.
import type { WeaponDef } from '../content/schema';

export type GameEvents = {
  weaponFired: { shipId: string; weapon: WeaponDef; x: number; z: number };
  hit: { targetId: string; dmg: number; shield: boolean; x: number; z: number };
  shipDestroyed: { shipId: string; size: number; faction: string; byPlayer: boolean };
  docked: { stationId: string };
  jumpStart: Record<string, never>;
  jumpArrived: { systemId: number };
  cargoChanged: Record<string, never>;
  creditsChanged: { delta: number };
  repChanged: { faction: string; delta: number };
  missionUpdated: { id: string; state: 'offered' | 'accepted' | 'complete' | 'failed' };
};

export type Handler<T> = (payload: T) => void;

export class EventBus<E extends { [K in keyof E]: unknown }> {
  private map = new Map<keyof E, Set<Handler<any>>>();

  /** Subscribe. Returns an unsubscribe function. */
  on<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    let set = this.map.get(type);
    if (!set) { set = new Set(); this.map.set(type, set); }
    set.add(fn);
    return () => this.off(type, fn);
  }
  off<K extends keyof E>(type: K, fn: Handler<E[K]>): void {
    const set = this.map.get(type);
    if (!set) return;
    set.delete(fn);
    if (!set.size) this.map.delete(type);
  }
  /** Fires once, then unsubscribes. Returns an unsubscribe function usable before it fires. */
  once<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    const off = this.on(type, p => { off(); fn(p); });
    return off;
  }
  /** Handlers run in subscription order. A throwing handler is reported and never breaks the simulation or other handlers. */
  emit<K extends keyof E>(type: K, payload: E[K]): void {
    const set = this.map.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch (e) { console.error(`event handler for "${String(type)}" threw`, e); }
    }
  }
  listenerCount(type?: keyof E): number {
    if (type !== undefined) return this.map.get(type)?.size ?? 0;
    let n = 0; for (const s of this.map.values()) n += s.size; return n;
  }
  clear(): void { this.map.clear(); }
}

/** The game-wide bus. */
export const bus = new EventBus<GameEvents>();
