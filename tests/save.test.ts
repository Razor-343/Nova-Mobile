import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { P, newPlayer, SAVE_VERSION } from '../src/sim/game/state';
import { migrateSave, migrateRaw, MIGRATIONS } from '../src/save/migrate';
import { SaveManager, MemoryKV, LocalKV, openStorage, ROTATE_AFTER_MS, WebStorageLike } from '../src/save/store';
import { CORRUPT_PREFIX, LEGACY_KEY, slotKey, decodeExport, encodeExport } from '../src/save/schema';

const v1 = () => JSON.parse(readFileSync('tests/fixtures/save-v1.json', 'utf8'));
let t = 1_000_000; const clock = () => t;
let kv: MemoryKV, sm: SaveManager;
beforeEach(() => { t = 1_000_000; kv = new MemoryKV(); sm = new SaveManager(kv, clock); newPlayer('Tester', 0); });

describe('migrations', () => {
  it('one migration per version step', () => { expect(MIGRATIONS.length).toBe(SAVE_VERSION - 1); });
  it('a real v1 fixture migrates through every step and keeps its data', () => {
    const p = migrateSave(v1())!;
    expect(p.v).toBe(SAVE_VERSION); expect(p.rescues).toBe(0); expect(p.diff).toEqual({ owner: {}, strength: {}, destroyed: [], outposts: [] });
    expect(p.name).toBe('Old Pilot'); expect(p.credits).toBe(8450); expect(p.cargo).toEqual({ food: 6, ferrous: 3 });
    expect(p.missions).toHaveLength(1); expect(p.missions[0].destSite).toBe('13:2/0'); expect(p.visited).toEqual([160, 13]); expect(p.sys).toBe(160);
    expect(p.pos).toEqual({ x: 1200, z: -340 }); expect(p.routeTo).toBe(13);
  });
  it('a v2 save gains the galaxy diff, (as an old save) a finished tutorial, and the M4 living-galaxy fields', () => {
    const o = migrateRaw({ ...v1(), v: 2, rescues: 3 })!; expect(o.v).toBe(SAVE_VERSION); expect(o.tut.step).toBe('done'); expect(o.rescues).toBe(3); expect(o.diff).toBeTruthy();
    expect(o.fleet).toEqual([]); expect(o.lastTick).toBe(o.day);
  });
  it('rejects unknown or future versions and survives a throwing migration input', () => {
    expect(migrateRaw({ v: SAVE_VERSION + 1 })).toBeNull(); expect(migrateRaw({ v: 0 })).toBeNull(); expect(migrateRaw(null)).toBeNull();
  });
  it('sanitises a hostile galaxy diff', () => {
    const p = migrateSave({ ...JSON.parse(JSON.stringify(P)), diff: { owner: { '3': 'concord', '4': 'bogus', '5': 7 }, strength: { a: 1, b: 'x' }, destroyed: ['s', 4], outposts: [{ sys: 1, body: 'b', kind: 'k' }, { sys: 'x' }] } })!;
    expect(p.diff).toEqual({ owner: { '3': 'concord' }, strength: { a: 1 }, destroyed: ['s'], outposts: [{ sys: 1, body: 'b', kind: 'k' }] });
  });
});

describe('tutorial progress field', () => {
  it('a new player has a finished tutorial unless the game starts it', () => { expect(P.tut).toMatchObject({ step: 'done', skipped: true, tips: true }); });
  it('patrol drift (ISL-197, optional field, no version bump): a current save without it loads, drift is kept and clamped', () => {
    const cur = JSON.parse(JSON.stringify(P)); delete cur.diff.patrol;
    const p0 = migrateSave(cur)!; expect(p0.v).toBe(SAVE_VERSION); expect(p0.diff.patrol).toBeUndefined();
    const p = migrateSave({ ...cur, diff: { ...cur.diff, patrol: { '3': -7.5, '4': 99, '5': 'x', '6': 0 } } })!;
    expect(p.diff.patrol).toEqual({ '3': -7.5, '4': 15 });
  });
  it('v3 saves get a finished tutorial', () => { const p = migrateSave({ ...JSON.parse(JSON.stringify(P)), v: 3, tut: undefined })!; expect(p.tut.step).toBe('done'); expect(p.tut.skipped).toBe(true); });
  it('sanitises a hostile tutorial block', () => {
    const p = migrateSave({ ...JSON.parse(JSON.stringify(P)), tut: { step: 7, skipped: 'x', tips: false, seen: ['a', 4], mentor: { name: '<b>Ann</b>', sys: 9999, site: 's' }, intro: [{ id: 'x' }], loan: { ship: 'nope', mods: [], missionId: 'm' } } })!;
    expect(p.tut).toEqual({ step: 'done', skipped: false, tips: false, seen: ['a'], mentor: null, first: null, intro: [], picked: null, loan: null });
  });
  it('keeps a mid-tutorial block', () => {
    const t = { step: 'market', skipped: false, tips: true, seen: ['gas'], mentor: { name: 'Ann', sys: 3, site: '3:1/0', seed: 5 }, first: null, intro: [], picked: null, loan: null };
    expect(migrateSave({ ...JSON.parse(JSON.stringify(P)), tut: t })!.tut).toEqual(t);
  });
});

describe('SaveManager', () => {
  it('autosave round-trips through the envelope', async () => {
    P.credits = 777; await sm.autosave(P);
    const r = (await sm.loadBest())!; expect(r.slot).toBe('auto1'); expect(r.player.credits).toBe(777); expect(r.player.v).toBe(SAVE_VERSION);
  });
  it('never saves a dead ship', async () => { P.hull = 0; await sm.autosave(P); await sm.saveManual(P); expect(await sm.loadBest()).toBeNull(); });
  it('keeps three rolling autosaves and a separate manual slot', async () => {
    for (let i = 1; i <= 5; i++) { P.credits = i * 100; t += ROTATE_AFTER_MS + 1; await sm.autosave(P); }
    P.credits = 1; await sm.saveManual(P);
    const cr = async (s: any) => (await sm.loadSlot(s))!.credits;
    expect([await cr('auto1'), await cr('auto2'), await cr('auto3'), await cr('manual')]).toEqual([500, 400, 300, 1]);
  });
  it('a burst of autosaves overwrites auto1 and does not flush older slots', async () => {
    P.credits = 100; await sm.autosave(P); t += ROTATE_AFTER_MS + 1; P.credits = 200; await sm.autosave(P);
    for (let i = 0; i < 10; i++) { t += 100; P.credits = 300 + i; await sm.autosave(P); }
    expect((await sm.loadSlot('auto1'))!.credits).toBe(309); expect((await sm.loadSlot('auto2'))!.credits).toBe(100);
  });
  it('loadBest picks the newest valid slot, including the manual slot', async () => {
    P.credits = 1; await sm.autosave(P); t += 10; P.credits = 2; await sm.saveManual(P);
    expect((await sm.loadBest())!.player.credits).toBe(2);
  });
  it('quarantines a corrupt newest save and falls back to the last good one', async () => {
    P.credits = 111; await sm.autosave(P); t += ROTATE_AFTER_MS + 1; P.credits = 222; await sm.autosave(P);
    await kv.set(slotKey('auto1'), '{"format":"driftline-save","v":2,"savedAt":9,"slot":"auto1","player":{"v":3,"ship":"nope"}}');
    const r = (await sm.loadBest())!;
    expect(r.player.credits).toBe(111); expect(r.slot).toBe('auto2'); expect(r.quarantined).toHaveLength(1);
    expect(r.quarantined[0].startsWith(CORRUPT_PREFIX)).toBe(true);
    expect(await kv.get(r.quarantined[0])).toContain('"ship":"nope"'); expect(await kv.get(slotKey('auto1'))).toBeNull();
    expect(await sm.corruptKeys()).toEqual(r.quarantined);
  });
  it('garbage text is quarantined too, and nothing usable gives null', async () => {
    await kv.set(slotKey('auto1'), 'not json at all');
    expect(await sm.loadBest()).toBeNull(); expect((await sm.corruptKeys()).length).toBe(1);
  });
  it('reads and upgrades a pre-v2 single-slot save', async () => {
    await kv.set(LEGACY_KEY, JSON.stringify(v1()));
    const r = (await sm.loadBest())!; expect(r.slot).toBe('legacy'); expect(r.player.name).toBe('Old Pilot'); expect(r.player.v).toBe(SAVE_VERSION);
  });
  it('a corrupt legacy save is quarantined', async () => {
    await kv.set(LEGACY_KEY, '{"v":1,"ship":"bad"}'); expect(await sm.loadBest()).toBeNull();
    expect(await kv.get(LEGACY_KEY)).toBeNull(); expect((await sm.corruptKeys()).length).toBe(1);
  });
  it('wipe removes slots but keeps quarantined saves', async () => {
    await sm.autosave(P); await kv.set(CORRUPT_PREFIX + '1', 'x'); await sm.wipe();
    expect(await sm.loadBest()).toBeNull(); expect(await sm.corruptKeys()).toEqual([CORRUPT_PREFIX + '1']);
  });
  it('lists slots with metadata', async () => {
    P.credits = 55; await sm.autosave(P); await sm.saveManual(P);
    const l = await sm.list(); expect(l.map(x => x.slot)).toEqual(['auto1', 'manual']); expect(l[0]).toMatchObject({ name: 'Tester', credits: 55, valid: true });
  });
});

describe('export and import', () => {
  it('round-trips through a copyable string', () => {
    P.name = 'Zoë Ünï'; P.credits = 4242; const s = sm.exportString(P);
    expect(s).toMatch(/^DLSAVE1\.[0-9a-z]+\.[A-Za-z0-9+/=]+$/);
    const r = sm.importString(s); expect('player' in r && r.player.credits).toBe(4242);
    const pasted = s.replace(/(.{40})/g, '$1\n  '); expect('player' in sm.importString(pasted)).toBe(true); // wrapped by an editor or chat app
  });
  it('rejects truncated, tampered and non-save strings with a message', () => {
    const s = sm.exportString(P);
    for (const bad of [s.slice(0, -6), s.slice(0, 20) + 'A' + s.slice(21), 'hello', '']) expect('error' in sm.importString(bad)).toBe(true);
    expect(decodeExport(s)).toContain('driftline-save');
  });
  it('a well-formed code containing an invalid game is rejected', () => {
    const env = JSON.parse(decodeExport(sm.exportString(P))!); env.player.ship = 'nope';
    const r = sm.importString(encodeExport(env)); expect('error' in r && r.error).toMatch(/not valid/);
  });
});

describe('storage selection', () => {
  const fakeLS = (fail = false): WebStorageLike & { m: Map<string, string> } => {
    const m = new Map<string, string>();
    return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => { if (fail) throw new Error('quota'); m.set(k, v); }, removeItem: k => void m.delete(k), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } };
  };
  it('uses localStorage when IndexedDB is unavailable, and lists only game keys', async () => {
    const ls = fakeLS(); const { kv: k, kind } = await openStorage({ localStorage: ls });
    expect(kind).toBe('localstorage'); await k.set('driftline.save.auto1', 'x'); ls.setItem('other', '1');
    expect(await k.keys()).toEqual(['driftline.save.auto1']);
  });
  it('uses localStorage when IndexedDB throws, memory when nothing works', async () => {
    const idb = { open: () => { throw new Error('denied'); } } as any;
    expect((await openStorage({ indexedDB: idb, localStorage: fakeLS() })).kind).toBe('localstorage');
    expect((await openStorage({ indexedDB: idb, localStorage: fakeLS(true) })).kind).toBe('memory');
    expect((await openStorage({})).kind).toBe('memory');
  });
  it('an IndexedDB that never answers times out into the fallback', async () => {
    const idb = { open: () => ({}) } as any; // request that never fires
    const t0 = Date.now(); const r = await openStorage({ indexedDB: idb, localStorage: fakeLS() });
    expect(r.kind).toBe('localstorage'); expect(Date.now() - t0).toBeLessThan(4000);
  }, 6000);
  it('a manager on LocalKV works end to end', async () => {
    const m = new SaveManager(new LocalKV(fakeLS()), clock); await m.autosave(P); expect((await m.loadBest())!.player.name).toBe('Tester');
  });
});

describe('ordering', () => {
  it('a wipe followed immediately by an autosave leaves the new save in place', async () => {
    await sm.autosave(P);
    const w = sm.wipe(); P.credits = 4; const a = sm.autosave(P); await Promise.all([w, a]);
    expect((await sm.loadBest())!.player.credits).toBe(4);
  });
});
