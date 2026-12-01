// ISL-62 (addendum C1): the one sensor model. Pure rules, no DOM, no three.js, no arena import.
//
// Every object in a system has a signature (SpaceObject.sig). The player's ship has a sensor profile worked out from its
// fitted modules (sensorProfile). Two ways to learn about an object:
//   passive  every SENSE_INTERVAL: IR and emission (and anything a module opens) inside passive range. Transponder
//            objects and mission sites need no sensing at all. Cold objects are invisible to it.
//   active   ping(): the sweep ring reaches every object whose ping range covers it, cold or not.
// Each sighting gives a `ratio` = range / distance. At or above the object's easy ratio it resolves outright (name, kind,
// exact position). Below that the track keeps only a bearing, a distance band and a signal %, and the band narrows when
// the ship closes in or senses again from a different position (triangulation) until the contact resolves.
// Rules live here, not in the UI (addendum D5): the ping's signature rise, detection and track state are simulation state.
import { MODULE } from '../../content/tables';
import {
  CHANNELS, CHANNEL_IDS, SENSOR_MODULES, PING, NARROW, FILTERS,
  type Channel, type FilterId, type SigDef,
} from '../../content/data/sensors';
import { hashStr } from '../../core/util';
import { P } from './state';
import { isReal } from './layout';
import { KM_PER_GU, hudDistance } from './scale';
import { gameDay } from '../clock';

// ---------------------------------------------------------------- objects and signatures

export type ObjKind = 'station' | 'ship' | 'derelict' | 'wreck' | 'anomaly' | 'scansite' | 'field' | 'mission';
export type Signature = SigDef;

export interface SpaceObject {
  /** Stable id: `b:<body>`, `s:<ship>`, `x:<contact>`, `w:<sys>:<n>`, `m:<site>`. */
  id: string; kind: ObjKind; name: string; x: number; z: number;
  /** Icon and bracket size in gu (never drawn smaller than MARKER_MIN_PX). */
  radius: number;
  sig: Signature;
  /** 1 = easy, 3 = hard: the ISL-60 scan level. Hard objects return less and need a closer look. */
  hard?: number;
  /** A site the player's mission needs: marked from accept, shown whatever the sensors say. */
  mission?: boolean;
  /** Moves between sensing passes (ships); tracks of moving objects lapse, static ones stay. */
  moving?: boolean;
  hostile?: boolean; faction?: string;
  /** Body index (autopilot / nav target) for objects that are system bodies. */
  bodyIdx?: number; contactId?: string; shipId?: number;
}

export const FILTER_OF: Record<ObjKind, FilterId> = { station: 'stations', ship: 'ships', derelict: 'derelicts', wreck: 'derelicts', anomaly: 'anomalies', scansite: 'anomalies', field: 'resources', mission: 'mission' };
/** Live position lookup for moving objects (ships by shipId). Returns anything with x/z, or undefined to keep the snapshot. */
export type LivePos = (o: SpaceObject) => { x: number; z: number } | undefined;
export const filterOf = (o: SpaceObject): FilterId => (o.mission ? 'mission' : FILTER_OF[o.kind]);

const SIG_KEY: Record<Channel, 'heat' | 'emission' | 'radar' | 'metal' | 'rad'> = { ir: 'heat', emission: 'emission', radar: 'radar', mag: 'metal', gamma: 'rad' };
/** Hard objects return less: 1 at hard 1, 0.45 at hard 3. */
const stealth = (o: SpaceObject) => 1 / (1 + 0.6 * ((o.hard ?? 1) - 1));
export const sigOf = (o: SpaceObject, ch: Channel): number => Math.max(0, o.sig[SIG_KEY[ch]]) * stealth(o);
/** Ratio at which an object resolves outright. Hard objects need a clearer return. */
export const easyRatio = (o: SpaceObject): number => NARROW.easyRatio * (1 + 0.25 * ((o.hard ?? 1) - 1));

// ---------------------------------------------------------------- sensor profile

export interface SensorProfile { scan: number; ch: Record<Channel, { passive: number; active: number }>; }

/** What a ship's fitted modules give it: per channel passive range (gu) and ping multiplier. Pure function of the fit. */
export function sensorProfile(mods: readonly string[], scan: number): SensorProfile {
  const ch = {} as SensorProfile['ch'];
  const gain = {} as Record<Channel, number>;
  for (const c of CHANNEL_IDS) { ch[c] = { passive: CHANNELS[c].passive, active: CHANNELS[c].active }; gain[c] = 0; }
  for (const id of mods) {
    const def = MODULE[id]; if (!def) continue;
    const sm = SENSOR_MODULES.find(m => m.fam === def.fam); if (!sm) continue;
    const mark = Math.max(1, Number(id.slice(def.fam.length)) || def.size || 1);
    for (const f of sm.effects) {
      const i = Math.min(mark, (f.gain ?? f.passive ?? f.active ?? [1]).length) - 1;
      if (f.passive) ch[f.channel].passive += f.passive[i] ?? 0;
      if (f.active) ch[f.channel].active += f.active[i] ?? 0;
      if (f.gain) gain[f.channel] += f.gain[i] ?? 0;
    }
  }
  for (const c of CHANNEL_IDS) { ch[c].passive *= 1 + gain[c]; ch[c].active *= 1 + gain[c]; }
  return { scan: Math.max(0, scan), ch };
}

/** Range (gu) at which the passive sensors hold a signature of `sig` on `c`. */
export const passiveRange = (p: SensorProfile, c: Channel, sig: number): number => p.ch[c].passive * Math.pow(Math.max(0, sig), CHANNELS[c].exp);
/** Range (gu) the ping reaches a signature of `sig` on `c`. Scales with the scan strength. */
export const pingRange = (p: SensorProfile, c: Channel, sig: number): number => PING.rangePerScan * p.scan * p.ch[c].active * Math.pow(Math.max(0, sig), CHANNELS[c].exp);

export interface Hit { channel: Channel; range: number; ratio: number; }
/** Best channel for `o` at distance `d`, or null when nothing reaches it. */
export function bestHit(p: SensorProfile, o: SpaceObject, d: number, mode: 'passive' | 'ping'): Hit | null {
  let best: Hit | null = null;
  for (const c of CHANNEL_IDS) {
    const r = mode === 'passive' ? passiveRange(p, c, sigOf(o, c)) : pingRange(p, c, sigOf(o, c));
    if (r <= 0) continue;
    const ratio = r / Math.max(1, d);
    if (ratio >= 1 && (!best || ratio > best.ratio)) best = { channel: c, range: r, ratio };
  }
  return best;
}
/** The longest range at which a ping from this ship could reach anything of signature `sig` (the sweep ring's full size). */
export function pingReach(p: SensorProfile, sig = 1): number { let m = 0; for (const c of CHANNEL_IDS) m = Math.max(m, pingRange(p, c, sig)); return m; }

// ---------------------------------------------------------------- tracks

export type Via = 'transponder' | 'passive' | 'ping' | 'mission' | 'logged';
export interface Track {
  id: string; obj: SpaceObject; via: Via; resolved: boolean;
  /** Distance error (gu) of the estimate; 0 when resolved. */
  err: number;
  /** Best signal seen, 0..1 of what resolves it. */
  signal: number;
  /** Where the best observation was made (the triangulation baseline), and the estimate's offset from the truth. */
  ox: number; oz: number; offX: number; offZ: number;
  seenAt: number; pings: number;
}

export interface ContactView {
  id: string; label: string; kind: ObjKind | 'unknown'; filter: FilterId | 'unknown';
  resolved: boolean; via: Via; mission: boolean; hostile: boolean;
  /** Where the marker sits: the true position when resolved, the estimate otherwise. */
  x: number; z: number;
  bearing: number; dist: number; lo: number; hi: number; /** half-width of the distance band, gu (0 when resolved) */ err: number; signalPct: number; radius: number;
  bodyIdx?: number; contactId?: string; shipId?: number; faction?: string;
}

export interface PingResult { ok: boolean; msg: string; reach: number; found: string[]; }

const store = {
  found: (id: string) => !!P.looted['sn:found:' + id],
  mark: (id: string) => { if (!P.looted['sn:found:' + id]) P.looted['sn:found:' + id] = gameDay() || 1; },
};
/** Objects whose find is kept in the save (the Frontier log): the physical, fixed ones. Ships, wrecks and markers are per visit. */
const persists = (o: SpaceObject) => !o.moving && o.kind !== 'wreck' && o.kind !== 'mission' && o.kind !== 'station';
const isFound = (o: SpaceObject) => store.found(o.id) || (!!o.contactId && !!P.looted['xp:seen:' + o.contactId]);

const SHIP_LAPSE = 8;
/** Seconds between passive sensing passes (the arena runs the passes; this is the cadence the tests use). */
export const SENSE_INTERVAL = 0.25;

export class SensorSuite {
  tracks = new Map<string, Track>();
  time = 0;
  /** Seconds until the next ping. */
  cooldown = 0;
  /** Current sweep ring radius (gu) and where it started; -1 = no ring. */
  sweepR = -1; sweepMax = 0; sweepX = 0; sweepZ = 0;
  /** Seconds the raised signature has left after a ping. */
  sigLeft = 0;
  filters: Record<FilterId, boolean> = { stations: true, ships: true, derelicts: true, anomalies: true, resources: true, mission: true };

  /** New system or save load: forget everything seen here. Finds already kept in the save come back as logged tracks. */
  reset(): void { this.tracks.clear(); this.cooldown = 0; this.sweepR = -1; this.sigLeft = 0; this.time = 0; }
  /** The arena's floating origin moved every position by (dx, dz) (ISL-63 real layout): move what the tracks remember.
   *  Snapshots are copied, not moved in place, as a track can hold the arena's own object (a wreck), which it shifts itself. */
  shift(dx: number, dz: number): void {
    for (const t of this.tracks.values()) { t.ox += dx; t.oz += dz; t.obj = { ...t.obj, x: t.obj.x + dx, z: t.obj.z + dz }; }
    this.sweepX += dx; this.sweepZ += dz;
  }

  // ---- own signature: the ping makes the ship easier to see (A3 sensor rules)
  /** Multiplier on the ship's IR and radar signature while the ping rings. 1 at rest. */
  sigBoost(): number { return 1 + (PING.sigBoost - 1) * Math.max(0, Math.min(1, this.sigLeft / PING.sigSeconds)); }
  /** Emission signature the ship gives off (channel `emission`), 0 at rest. */
  emission(): number { return PING.emission * Math.max(0, Math.min(1, this.sigLeft / PING.sigSeconds)); }

  pingBlock(energy: number, energyMax: number): string {
    if (this.cooldown > 0) return `Scanner recharging (${Math.ceil(this.cooldown)} s)`;
    if (energy < pingCost(energyMax)) return 'Not enough power';
    return '';
  }

  /** Clock, ring and cooldown. `dt` seconds of sim time. */
  step(dt: number): void {
    this.time += dt;
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.sigLeft > 0) this.sigLeft = Math.max(0, this.sigLeft - dt);
    if (this.sweepR >= 0) { this.sweepR += this.sweepMax / PING.sweepSeconds * dt; if (this.sweepR > this.sweepMax) this.sweepR = -1; }
  }

  // ---- sensing

  /**
   * Fires the ping from (px, pz). Reveals every object in `objects` the ping reaches, at the position of the ship now
   * (the ring is a visual; the result is immediate so a reload or a slow frame cannot change it). Starts the cooldown
   * and raises the ship's signature. The caller pays the energy.
   */
  ping(profile: SensorProfile, px: number, pz: number, objects: readonly SpaceObject[]): PingResult {
    if (this.cooldown > 0) return { ok: false, msg: this.pingBlock(1e9, 1e9), reach: 0, found: [] };
    const reach = pingReach(profile, 1);
    this.cooldown = PING.cooldown; this.sigLeft = PING.sigSeconds;
    this.sweepR = 0; this.sweepMax = Math.max(2000, reach); this.sweepX = px; this.sweepZ = pz;
    const found: string[] = [];
    for (const o of objects) {
      if (o.kind === 'ship' && !o.sig.heat && !o.sig.radar) continue;
      const d = Math.hypot(o.x - px, o.z - pz);
      const hit = bestHit(profile, o, d, 'ping'); if (!hit) continue;
      const before = this.tracks.get(o.id)?.resolved ?? false;
      const t = this.observe(o, px, pz, hit.ratio, 'ping', true);
      if (t.resolved && !before) found.push(o.id);
    }
    const unresolved = [...this.tracks.values()].filter(t => !t.resolved && t.via === 'ping' && t.seenAt === this.time).length;
    return { ok: true, msg: found.length || unresolved ? `Ping: ${found.length} resolved, ${unresolved} faint return${unresolved === 1 ? '' : 's'}.` : 'Ping: nothing in range.', reach, found };
  }

  /** One passive pass: transponders, mission sites, logged finds, then hot and emitting objects inside passive range. */
  sense(profile: SensorProfile, px: number, pz: number, objects: readonly SpaceObject[]): void {
    const present = new Set<string>();
    for (const o of objects) {
      present.add(o.id);
      if (o.mission) { this.resolveWith(o, 'mission'); continue; }
      if (o.sig.transponder) { this.resolveWith(o, 'transponder'); continue; }
      if (persists(o) && isFound(o)) { if (!this.tracks.get(o.id)?.resolved) this.resolveWith(o, 'logged'); else this.tracks.get(o.id)!.obj = o; continue; }
      const d = Math.hypot(o.x - px, o.z - pz);
      if (d <= NARROW.visual) { this.observe(o, px, pz, 99, 'passive', false); continue; } // close enough to see
      const hit = bestHit(profile, o, d, 'passive');
      if (hit) { this.observe(o, px, pz, hit.ratio, 'passive', false); continue; }
      // A contact already held is easier to keep than to find: closing in on a faint return sharpens it without another ping.
      const held = this.tracks.get(o.id);
      if (held && !held.resolved) { const k = bestHit(profile, o, d, 'ping'); if (k && k.ratio * NARROW.hold >= 1) this.observe(o, px, pz, k.ratio * NARROW.hold, 'passive', false); }
    }
    for (const [id, t] of this.tracks) {
      if (!present.has(id) && (t.obj.moving || t.obj.kind === 'ship')) { this.tracks.delete(id); continue; } // gone (destroyed or left)
      if (t.obj.moving && t.via !== 'transponder' && t.via !== 'mission' && this.time - t.seenAt > SHIP_LAPSE) this.tracks.delete(id);
      else if (t.obj.moving && (t.via === 'transponder' || t.via === 'mission')) t.seenAt = this.time;
    }
    // Transponder and mission objects that are no longer present drop out the same way (stations never leave).
    for (const [id, t] of this.tracks) if (!present.has(id) && (t.via === 'transponder' || t.via === 'mission')) this.tracks.delete(id);
  }

  private resolveWith(o: SpaceObject, via: Via): Track {
    let t = this.tracks.get(o.id);
    if (!t) { t = this.fresh(o, via, 0, 0); this.tracks.set(o.id, t); }
    t.obj = o; t.resolved = true; t.err = 0; t.offX = t.offZ = 0; t.signal = 1; t.seenAt = this.time;
    if (t.via !== 'ping' && t.via !== 'passive') t.via = via; else if (via === 'mission') t.via = via;
    return t;
  }
  private fresh(o: SpaceObject, via: Via, ox: number, oz: number): Track {
    return { id: o.id, obj: o, via, resolved: false, err: Infinity, signal: 0, ox, oz, offX: 0, offZ: 0, seenAt: this.time, pings: 0 };
  }

  /** Folds one sighting into the track: error from the ratio, narrowed by closing in and by a second baseline. */
  private observe(o: SpaceObject, px: number, pz: number, ratio: number, via: Via, isPing: boolean): Track {
    let t = this.tracks.get(o.id);
    const d = Math.max(1, Math.hypot(o.x - px, o.z - pz));
    const first = !t;
    if (!t) { t = this.fresh(o, via, px, pz); this.tracks.set(o.id, t); }
    t.obj = o; t.seenAt = this.time; if (isPing) { t.pings++; if (t.via !== 'transponder' && t.via !== 'mission') t.via = 'ping'; }
    if (t.resolved) return t;
    const easy = easyRatio(o);
    t.signal = Math.max(t.signal, Math.min(1, ratio / easy));
    const frac = ratio >= easy ? 0 : NARROW.errMax * (easy - ratio) / (easy - 1);
    const obsErr = frac * d;
    const old = t.err;
    let err = Math.min(old, obsErr);
    if (!first) {
      // A second baseline narrows the band: the angle between the two lines of sight.
      const ux = o.x - t.ox, uz = o.z - t.oz, vx = o.x - px, vz = o.z - pz;
      const sin = Math.abs(ux * vz - uz * vx) / Math.max(1, Math.hypot(ux, uz) * Math.hypot(vx, vz));
      if (sin >= 0.08) { err *= 1 - (1 - NARROW.triangulate) * Math.min(1, sin * 3); t.ox = px; t.oz = pz; }
    } else { t.ox = px; t.oz = pz; }
    if (err < old) {
      // Keep the estimate inside the band: scale the old offset, or seed one along the line of sight.
      if (Number.isFinite(old) && old > 0) { const k = err / old; t.offX *= k; t.offZ *= k; }
      else {
        const sgn = hashStr(`${o.id}|${t.pings}`) % 2 ? 1 : -1, mag = err * 0.8 * sgn;
        t.offX = (o.x - px) / d * mag; t.offZ = (o.z - pz) / d * mag;
      }
    }
    t.err = err;
    if (err <= Math.max(NARROW.resolveMin, NARROW.resolveFrac * d) || frac === 0) {
      t.resolved = true; t.err = 0; t.offX = t.offZ = 0; t.signal = 1;
      if (persists(o)) store.mark(o.id);
      if (o.contactId) P.looted['xp:seen:' + o.contactId] = 1; // the ISL-60 contact is now found: Investigate works on it
    }
    return t;
  }

  /** Combat wreck or similar: found only through the sensors, like everything else. Nothing to do here; kept for symmetry in tests. */
  forget(id: string): void { this.tracks.delete(id); }

  // ---- what the UI shows

  /** All tracks as views, nearest first, with the filters applied (unidentified contacts are always listed). */
  view(px: number, pz: number, applyFilters = true, live?: LivePos): ContactView[] {
    const out: ContactView[] = [];
    for (const t of this.tracks.values()) {
      const o = t.obj;
      // Positions come from live state when the caller has it (per-frame HUD); detection state stays on the sense cadence.
      // An unresolved track keeps its estimate offset on top of the live position, so nothing extra is revealed.
      const l = o.moving && live ? live(o) : undefined;
      const bx = l ? l.x : o.x, bz = l ? l.z : o.z;
      const x = t.resolved ? bx : bx + t.offX, z = t.resolved ? bz : bz + t.offZ;
      const dist = Math.hypot(x - px, z - pz);
      const f = filterOf(o);
      if (applyFilters && t.resolved && !this.filters[f]) continue;
      out.push({
        id: t.id, label: t.resolved ? o.name : 'Unidentified contact', kind: t.resolved ? o.kind : 'unknown', filter: t.resolved ? f : 'unknown',
        resolved: t.resolved, via: t.via, mission: !!o.mission, hostile: t.resolved && !!o.hostile,
        x, z, bearing: Math.atan2(z - pz, x - px), dist, lo: Math.max(0, dist - t.err), hi: dist + t.err, err: t.resolved ? 0 : t.err,
        signalPct: Math.round(t.signal * 100), radius: o.radius,
        bodyIdx: t.resolved ? o.bodyIdx : undefined, contactId: t.resolved ? o.contactId : undefined, shipId: t.resolved ? o.shipId : undefined, faction: t.resolved ? o.faction : undefined,
      });
    }
    return out.sort((a, b) => a.dist - b.dist);
  }
  /** Whether an object is currently known to the player (resolved). Used to hide un-found derelicts from lists and maps. */
  isKnown(id: string): boolean { return !!this.tracks.get(id)?.resolved; }
  setFilter(f: FilterId, on: boolean): void { if ((FILTERS as readonly string[]).includes(f)) this.filters[f] = on; }
}

/** Energy a ping costs a ship with this capacitor. */
export const pingCost = (energyMax: number): number => Math.min(PING.energy, Math.max(0, energyMax) * PING.energyShare);

/** The player's profile from the fitted modules, with the crew bonus on scan strength. */
export function playerProfile(mods: readonly string[], scan: number): SensorProfile { return sensorProfile(mods, scan); }

/** Human line for a contact's distance: exact when resolved, a band when not. `unit` follows legacy game units; the real
 *  layout (ISL-63) reads in km and AU, which carry their own unit. */
export function rangeText(v: ContactView, unit = ''): string {
  const real = isReal();
  const f = real ? (n: number) => hudDistance(n * KM_PER_GU) : (n: number) => n >= 10000 ? `${(n / 1000).toFixed(0)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n));
  return (v.resolved ? f(v.dist) : `${f(v.lo)} to ${f(v.hi)}`) + (real ? '' : unit);
}
