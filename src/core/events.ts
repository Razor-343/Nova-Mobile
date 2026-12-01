// Typed event bus. The simulation emits; presentation (audio, VFX, haptics, achievements) subscribes.
// No DOM or three.js here, so src/sim may import it.
import type { WeaponDef } from '../content/schema';
import type { SkillTrack, RepTier } from '../content/data/progression';

export type GameEvents = {
  /** player trigger pulled without enough energy; rate-limited at the source */ weaponDenied: { shipId: string };
  weaponFired: { shipId: string; weapon: WeaponDef; x: number; z: number };
  hit: { targetId: string; dmg: number; shield: boolean; x: number; z: number };
  shipDestroyed: { shipId: string; size: number; faction: string; byPlayer: boolean; /** warship of the largest class */ capital?: boolean; x?: number; z?: number };
  docked: { stationId: string };
  jumpStart: Record<string, never>;
  jumpArrived: { systemId: number };
  /** ISL-64: an interstellar trip started, stopped at a contact (safe hold) or went on after one. */
  tripStarted: { mode: 'sublight' | 'supercruise' };
  tripContact: { kind: string };
  tripResumed: { kind: string };
  cargoChanged: Record<string, never>;
  creditsChanged: { delta: number };
  repChanged: { faction: string; delta: number };
  missionUpdated: { id: string; state: 'offered' | 'accepted' | 'complete' | 'failed' };

  // ---- ISL-31 (design 5, audio/haptics/VFX). All emitted from the sim or UI; presentation only subscribes.
  /** Player flight telemetry, ~10 Hz while the arena is stepping (not while a panel pauses the world). */
  flightState: FlightState;
  /** A ship's shield just hit zero / just recovered above 25% after being down. */
  shieldDown: { shipId: string; isPlayer: boolean; x: number; z: number };
  shieldRestored: { shipId: string; isPlayer: boolean; x: number; z: number };
  /** The player locked a target (cycleTarget). */
  lockOn: { targetId: string; kind: 'ship' | 'asteroid'; hostile: boolean };
  /** A guided missile launched. atPlayer = another ship fired it at the player (missile-lock warning). */
  missileLaunched: { shipId: string; targetId: string; atPlayer: boolean; x: number; z: number };
  /** Cruise drive engaged / disengaged (player). */
  cruiseChanged: { on: boolean };
  /** A beam weapon started / stopped firing. mining = it is currently hitting an asteroid. */
  beamStart: { shipId: string; x: number; z: number; mining: boolean };
  beamStop: { shipId: string };
  /** Mining beam or shot damaged an asteroid. The sim emits at most ~8/s; subscribers may throttle further. */
  roidHit: { x: number; z: number; r: number; byPlayer: boolean };
  roidCracked: { x: number; z: number; r: number };
  roidBroken: { x: number; z: number; r: number; byPlayer: boolean };
  /** Cargo pod / ore picked up by the player. */
  pickupCollected: { commodity: string; qty: number; x: number; z: number };
  /** The jump drive finished charging and the ship is leaving (between jumpStart and jumpArrived). */
  jumpEngaged: Record<string, never>;
  /** Pilot rank increased (sim/progression.ts addXp). One event per rank gained, in order. */
  rankUp: { rank: number };
  /** XP awarded in a skill track. total = XP over every track; rank = pilot rank after the award. */
  xpGained: { track: SkillTrack; amount: number; total: number; rank: number };
  /** A skill-track perk was earned (tier 1..5). */
  perkUnlocked: { perkId: string; track: SkillTrack; tier: number; name: string };
  /** The player's reputation tier with a faction changed. */
  repTierChanged: { faction: string; from: RepTier; to: RepTier };
  /** Expedition resolved. (Emitter lands with the expedition system; audio is ready for it.) */
  expeditionOutcome: { outcome: 'success' | 'injury' | 'discovery' | 'loss' };
  /** Scanner ping / probe launch / gas-giant skim started. Emitted by the action that causes them. */
  scannerPing: { x: number; z: number };
  probeLaunched: { x: number; z: number };
  skimStarted: Record<string, never>;
  /** Generic UI sound request: any UI module may emit this instead of touching audio. */
  uiSound: { sound: UiSound };
  /** Industry jobs finished (sim/game/jobs.ts settleJobs): n jobs are waiting to be collected. */
  jobsFinished: { n: number };
  /** Map screen opened/closed. */
  mapToggled: { open: boolean };
};

export type UiSound = 'tap' | 'back' | 'buy' | 'sell' | 'bigProfit' | 'error' | 'accept' | 'complete' | 'rankUp' | 'notify' | 'mapOpen' | 'mapClose';

export type NearKind = 'station' | 'planet' | 'moon' | 'field' | 'derelict' | 'star' | '';
export interface FlightState {
  /** 0..1 */ throttle: number; /** world units/s */ speed: number; speedMax: number;
  /** 0..1 how far the cruise drive has spooled */ cruiseF: number; afterburn: boolean;
  hullFrac: number; shieldFrac: number; fuelFrac: number; energyFrac: number;
  /** ship size class 1..3 */ shipSize: number;
  x: number; z: number;
  hostilesNear: boolean; /** hostile within weapons range and shooting/being shot */ combat: boolean;
  nearKind: NearKind; nearSub: string; /** 0..1 (1 = touching) */ nearProx: number;
  /** 0..1 star-heat damage intensity */ starHeat: number;
  /** a pickup is being pulled by the tractor beam */ tractoring: boolean;
  jumping: boolean;
  /** faction owning the system, and faction of the nearest non-hostile ship within 2500 ('' if none) */
  sysFaction: string; nearShipFaction: string;
  /** the player ship id as used by weaponFired/hit/beamStart shipId fields */ playerId: string;
}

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
