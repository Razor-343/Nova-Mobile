// Save storage: IndexedDB (localStorage fallback), three rolling autosave slots plus one manual slot,
// corrupt-save quarantine, and export/import. The synchronous save()/load() facade at the bottom is what the game calls.
import { P, setPlayer, Player } from '../sim/game/state';
import { dayAt, pulse } from '../sim/clock';
import { migrateSave } from './migrate';
import { migrateSized } from './galaxySize';
import { setGalaxySize, LEGACY_SIZE } from '../sim/game/galaxyScale';
import { setFormed } from '../sim/game/formation';
import {
  AUTO_SLOTS, MANUAL_SLOT, SLOTS, SlotName, KEY_PREFIX, LEGACY_KEY, CORRUPT_PREFIX, slotKey,
  makeEnvelope, parseRecord, encodeExport, decodeExport,
} from './schema';

// ------------------------------------------------------------------ key/value backends

export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export class MemoryKV implements KV {
  readonly data = new Map<string, string>();
  async get(k: string) { return this.data.get(k) ?? null; }
  async set(k: string, v: string) { this.data.set(k, v); }
  async remove(k: string) { this.data.delete(k); }
  async keys() { return [...this.data.keys()]; }
}

/** Anything with the Web Storage surface (window.localStorage or a test double). */
export interface WebStorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; key?(i: number): string | null; readonly length?: number; }

export class LocalKV implements KV {
  constructor(private ls: WebStorageLike) { }
  async get(k: string) { return this.ls.getItem(k); }
  async set(k: string, v: string) { this.ls.setItem(k, v); }
  async remove(k: string) { this.ls.removeItem(k); }
  async keys() {
    const out: string[] = []; const n = this.ls.length ?? 0;
    for (let i = 0; i < n; i++) { const k = this.ls.key?.(i); if (k && k.startsWith(KEY_PREFIX)) out.push(k); }
    return out;
  }
}

const IDB_NAME = 'driftline', IDB_STORE = 'saves';
export class IdbKV implements KV {
  private constructor(private db: IDBDatabase) { }
  /** Rejects when IndexedDB is missing, blocked (private mode) or does not answer within `timeoutMs`. */
  static open(factory: IDBFactory, timeoutMs = 2500): Promise<IdbKV> {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('indexedDB open timed out')), timeoutMs);
      let req: IDBOpenDBRequest;
      try { req = factory.open(IDB_NAME, 1); } catch (e) { clearTimeout(t); reject(e); return; }
      req.onupgradeneeded = () => { req.result.createObjectStore(IDB_STORE); };
      req.onsuccess = () => { clearTimeout(t); resolve(new IdbKV(req.result)); };
      req.onerror = () => { clearTimeout(t); reject(req.error); };
      req.onblocked = () => { clearTimeout(t); reject(new Error('indexedDB blocked')); };
    });
  }
  private tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const r = f(this.db.transaction(IDB_STORE, mode).objectStore(IDB_STORE));
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
    });
  }
  async get(k: string) { const v = await this.tx('readonly', s => s.get(k)); return typeof v === 'string' ? v : null; }
  async set(k: string, v: string) { await this.tx('readwrite', s => s.put(v, k)); }
  async remove(k: string) { await this.tx('readwrite', s => s.delete(k)); }
  async keys() { return (await this.tx('readonly', s => s.getAllKeys())).map(String); }
}

/** Picks IndexedDB when it works, otherwise localStorage, otherwise memory (saves then last for the session only). */
export async function openStorage(g: { indexedDB?: IDBFactory; localStorage?: WebStorageLike } = globalThis as any): Promise<{ kv: KV; kind: 'indexeddb' | 'localstorage' | 'memory' }> {
  if (g.indexedDB) {
    try { const kv = await IdbKV.open(g.indexedDB); await kv.set('driftline.probe', '1'); await kv.remove('driftline.probe'); return { kv, kind: 'indexeddb' }; } catch { /* fall through */ }
  }
  try {
    const ls = g.localStorage; if (ls) { ls.setItem('driftline.probe', '1'); ls.removeItem('driftline.probe'); return { kv: new LocalKV(ls), kind: 'localstorage' }; }
  } catch { /* fall through */ }
  return { kv: new MemoryKV(), kind: 'memory' };
}

// ------------------------------------------------------------------ manager

export interface SlotInfo { slot: SlotName; savedAt: number; name: string; day: number; credits: number; ship: string; valid: boolean; }
export interface LoadResult { player: Player; slot: SlotName | 'legacy'; savedAt: number; /** keys of saves that failed validation and were quarantined */ quarantined: string[]; }

/** Autosaves closer together than this overwrite the newest slot instead of rotating, so a burst of saves cannot flush the older good ones. */
export const ROTATE_AFTER_MS = 30_000;

export class SaveManager {
  constructor(private kv: KV, private now: () => number = Date.now, private legacy: KV | null = null) { }

  /** Mutating operations run one at a time, in call order, so a wipe followed by a save can never interleave. */
  private chain: Promise<unknown> = Promise.resolve();
  private serial<T>(f: () => Promise<T>): Promise<T> { const r = this.chain.then(f, f); this.chain = r.catch(() => { }); return r; }

  private async put(slot: SlotName, p: Player, savedAt = this.now()) {
    await this.kv.set(slotKey(slot), JSON.stringify(makeEnvelope(p, slot, savedAt)));
  }

  /** Writes the newest autosave, rotating auto1 -> auto2 -> auto3 when auto1 is older than ROTATE_AFTER_MS. */
  autosave(p: Player): Promise<void> { return this.serial(() => this.doAutosave(p)); }
  private async doAutosave(p: Player): Promise<void> {
    if (!(p.hull > 0)) return; // never persist a death
    const first = await this.kv.get(slotKey('auto1')); const rec = first ? parseRecord(first) : null;
    if (first && rec && this.now() - rec.savedAt >= ROTATE_AFTER_MS) {
      const second = await this.kv.get(slotKey('auto2'));
      if (second) await this.kv.set(slotKey('auto3'), second);
      await this.kv.set(slotKey('auto2'), first);
    }
    await this.put('auto1', p);
  }
  saveManual(p: Player): Promise<void> { return this.serial(async () => { if (p.hull > 0) await this.put(MANUAL_SLOT, p); }); }

  /** Moves a failed save aside as driftline.save.corrupt.<timestamp>, so nothing is ever silently deleted. */
  private async quarantine(slot: string, raw: string): Promise<string> {
    let key = CORRUPT_PREFIX + this.now(); for (let i = 1; await this.kv.get(key) !== null; i++) key = `${CORRUPT_PREFIX}${this.now()}-${i}`;
    await this.kv.set(key, raw);
    if ((SLOTS as readonly string[]).includes(slot)) await this.kv.remove(slotKey(slot as SlotName));
    return key;
  }

  private async readSlot(slot: SlotName, quarantined: string[]): Promise<{ player: Player; savedAt: number } | null> {
    const raw = await this.kv.get(slotKey(slot)); if (raw === null) return null;
    const rec = parseRecord(raw); const p = rec ? migrateSized(rec.player, migrateSave) : null;
    if (!rec || !p) { quarantined.push(await this.quarantine(slot, raw)); return null; }
    return { player: p, savedAt: rec.savedAt };
  }

  /** Newest valid save among all slots (and the pre-v2 single slot). Invalid ones are quarantined. Null when nothing usable exists. */
  loadBest(): Promise<LoadResult | null> { return this.serial(() => this.doLoadBest()); }
  private async doLoadBest(): Promise<LoadResult | null> {
    const quarantined: string[] = []; let best: LoadResult | null = null;
    for (const slot of SLOTS) {
      const r = await this.readSlot(slot, quarantined);
      if (r && (!best || r.savedAt > best.savedAt)) best = { player: r.player, slot, savedAt: r.savedAt, quarantined };
    }
    const lk = this.legacy ?? this.kv; const raw = await lk.get(LEGACY_KEY);
    if (raw !== null) {
      const rec = parseRecord(raw); const p = rec ? migrateSized(rec.player, migrateSave) : null;
      if (!p) { const key = CORRUPT_PREFIX + this.now() + '-legacy'; await this.kv.set(key, raw); await lk.remove(LEGACY_KEY); quarantined.push(key); }
      else if (!best || rec!.savedAt > best.savedAt) best = { player: p, slot: 'legacy', savedAt: rec!.savedAt, quarantined };
    }
    if (best) best.quarantined = quarantined;
    setGalaxySize(best?.player.galaxySize ?? LEGACY_SIZE); setFormed(best ? best.player.formed !== false : true); // each slot was validated at its own size; the winner's galaxy is the live one
    return best;
  }

  async loadSlot(slot: SlotName): Promise<Player | null> { return (await this.readSlot(slot, [])) ?.player ?? null; }

  async list(): Promise<SlotInfo[]> {
    const out: SlotInfo[] = [];
    for (const slot of SLOTS) {
      const raw = await this.kv.get(slotKey(slot)); if (raw === null) continue;
      const rec = parseRecord(raw); const p = rec ? migrateSized(rec.player, migrateSave, true) : null;
      out.push({ slot, savedAt: rec?.savedAt ?? 0, name: p?.name ?? '?', day: p ? dayAt(p.gclock.epoch, p.gclock.seen) : 0, credits: p?.credits ?? 0, ship: p?.ship ?? '', valid: !!p });
    }
    return out;
  }

  async corruptKeys(): Promise<string[]> { return (await this.kv.keys()).filter(k => k.startsWith(CORRUPT_PREFIX)); }

  /** Deletes every slot and the legacy copy. Quarantined corrupt saves are kept. */
  wipe(): Promise<void> { return this.serial(() => this.doWipe()); }
  private async doWipe(): Promise<void> {
    for (const s of SLOTS) await this.kv.remove(slotKey(s));
    await (this.legacy ?? this.kv).remove(LEGACY_KEY);
  }

  exportString(p: Player): string { return encodeExport(makeEnvelope(p, MANUAL_SLOT, this.now())); }
  /** Validates a pasted export and returns the player, or an error message. Does not write anything. */
  importString(str: string): { player: Player } | { error: string } {
    const text = decodeExport(str); if (text === null) return { error: 'That is not a valid Driftline save code (it may be cut off).' };
    const rec = parseRecord(text); const p = rec ? migrateSized(rec.player, migrateSave, true) : null;
    return p ? { player: p } : { error: 'The save code is readable but the saved game inside it is not valid.' };
  }
}

// ------------------------------------------------------------------ game-facing facade

let manager: SaveManager | null = null;
let cachedHas = false;
let last: LoadResult | null = null;
const web = (): WebStorageLike | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

/** Call once at boot, before the title screen. Opens storage, finds the best save and reports quarantined ones. */
export async function initSaves(g?: Parameters<typeof openStorage>[0]): Promise<{ kind: string; quarantined: string[] }> {
  const { kv, kind } = await openStorage(g);
  const ls = (g as any)?.localStorage ?? web();
  manager = new SaveManager(kv, Date.now, ls ? new LocalKV(ls) : null);
  last = await manager.loadBest(); cachedHas = !!last;
  return { kind, quarantined: last?.quarantined ?? [] };
}
export function saveManager(): SaveManager | null { return manager; }

/**
 * Saving is refused while the ship is destroyed so a death can never be written to disk.
 * Writes the emergency single-slot copy synchronously (an envelope stamped with savedAt, so it competes with the async slots by recency and survives the page closing mid-write), then rotates the async slots.
 */
export function save() {
  if (!P || !(P.hull > 0)) return;
  pulse();
  try { localStorage.setItem(LEGACY_KEY, JSON.stringify(makeEnvelope(P, 'legacy', Date.now()))); cachedHas = true; } catch { /* storage may be unavailable */ }
  last = null;
  manager?.autosave(P).then(() => { cachedHas = true; }, () => { /* keep the legacy copy */ });
}
export async function saveManual(): Promise<boolean> {
  if (!P || !(P.hull > 0) || !manager) return false;
  pulse();
  try { await manager.saveManual(P); cachedHas = true; return true; } catch { return false; }
}

/** Async load used when continuing: best of all slots. Sets the active player. */
export async function loadBest(): Promise<Player | null> {
  const r = manager ? (last ?? await manager.loadBest()) : null; last = null;
  const p = r?.player ?? load(); if (p) setPlayer(p);
  return p;
}
export async function loadManual(): Promise<Player | null> { const p = await manager?.loadSlot(MANUAL_SLOT) ?? null; if (p) setPlayer(p); return p; }

/** Synchronous read of the legacy copy only (used by tests and as a last resort). */
export function load(): Player | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY); if (!raw) return null;
    const rec = parseRecord(raw); const p = rec ? migrateSized(rec.player, migrateSave) : null;
    if (p) setPlayer(p);
    return p;
  } catch { return null; }
}
export function hasSave() { if (cachedHas) return true; try { return !!localStorage.getItem(LEGACY_KEY); } catch { return false; } }
export function wipeSave() {
  cachedHas = false; last = null;
  try { localStorage.removeItem(LEGACY_KEY); } catch { /* ignore */ }
  manager?.wipe().catch(() => { });
}
