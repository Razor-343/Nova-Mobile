// The synchronous emergency copy must win over an older async slot when the async write was interrupted or failed.
import { describe, it, expect, beforeEach } from 'vitest';
import { P, newPlayer } from '../src/sim/game/state';
import { save, initSaves, loadBest, saveManager, SaveManager, MemoryKV, KV } from '../src/save/store';
import { LEGACY_KEY, makeEnvelope, slotKey } from '../src/save/schema';

const store = new Map<string, string>();
const ls = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k),
};
(globalThis as any).localStorage = ls;

describe('emergency copy vs async slots', () => {
  beforeEach(() => { store.clear(); newPlayer('Tester', 0); });

  it('a newer emergency copy beats an older autosave slot', async () => {
    const kv = new MemoryKV(); let t = 1_000;
    const sm = new SaveManager(kv, () => t);
    P.credits = 8450; await sm.autosave(P);
    P.credits = 8573; t = 5_000;
    await kv.set(LEGACY_KEY, JSON.stringify(makeEnvelope(P, 'legacy', t)));
    const r = (await sm.loadBest())!;
    expect(r.slot).toBe('legacy'); expect(r.player.credits).toBe(8573);
  });

  it('an older emergency copy does not shadow a newer slot, and unversioned v1 copies still import', async () => {
    const kv = new MemoryKV(); let t = 5_000;
    const sm = new SaveManager(kv, () => t);
    P.credits = 100; await kv.set(LEGACY_KEY, JSON.stringify(makeEnvelope(P, 'legacy', 1_000)));
    P.credits = 200; await sm.autosave(P);
    expect((await sm.loadBest())!.player.credits).toBe(200);
    await kv.remove(slotKey('auto1')); await kv.set(LEGACY_KEY, JSON.stringify(P)); // bare, unversioned
    expect((await sm.loadBest())!.slot).toBe('legacy');
  });

  it('save() with a failing async backend: Continue restores the latest state from the emergency copy', async () => {
    const mem = new MemoryKV();
    let fail = false;
    const kv: KV = { get: k => mem.get(k), keys: () => mem.keys(), remove: k => mem.remove(k), set: async (k, v) => { if (fail) throw new Error('quota'); await mem.set(k, v); } };
    await initSaves({ localStorage: ls as any, indexedDB: undefined });
    // swap in the failing backend
    (saveManager() as any).kv = kv;
    P.credits = 8450; save(); await new Promise(r => setTimeout(r, 5));
    fail = true; P.credits = 8573; save(); await new Promise(r => setTimeout(r, 5));
    // a fresh session: nothing cached
    const p = (await (saveManager() as SaveManager).loadBest())!;
    expect(p.player.credits).toBe(8573); expect(p.slot).toBe('legacy');
    expect((await loadBest())!.credits).toBe(8573);
  });
});
