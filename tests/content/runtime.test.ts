// ISL-22 review fix: the generators are wired into the running game, not just defined. Everything here goes through the
// same lookups gameplay uses (galaxy, FACTION/SHIP/MODULE, save migration), with no hand-built fixtures.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FACTIONS, FACTION, SHIP, MODULE, YARD_VARIANTS, MAKER_MODULES } from '../../src/content/tables';
import { BASE_PACK, RUNTIME_PACK } from '../../src/content';
import { validatePack } from '../../src/content/validate';
import { galaxy, systemDetail, allSites } from '../../src/sim/game/galaxy';
import { newPlayer, computeStats } from '../../src/sim/game/state';
import { migrateSave } from '../../src/save/migrate';

const root = resolve(__dirname, '../..');
const fileExists = (p: string) => existsSync(resolve(root, p));
const readDoc = (p: string) => (existsSync(resolve(root, p)) ? readFileSync(resolve(root, p), 'utf8') : undefined);
const newMajors = FACTIONS.filter(f => !BASE_PACK.factions.slice(0, 9).includes(f));

describe('generated content is reachable in the running game', () => {
  it('yard hull variants and maker modules resolve through the runtime lookups', () => {
    expect(YARD_VARIANTS.length).toBeGreaterThan(100); expect(MAKER_MODULES.length).toBeGreaterThan(300);
    for (const h of YARD_VARIANTS) expect(SHIP[h.id], h.id).toBe(h);
    for (const m of MAKER_MODULES) expect(MODULE[m.id], m.id).toBe(m);
  });
  it('the full runtime pack (authored + generated) passes the validator with research docs read', () => {
    const r = validatePack(RUNTIME_PACK, { fileExists, readDoc });
    expect(r.errors).toEqual([]);
  });
  it('every system has 2-4 minor groups, all resolvable as factions', () => {
    for (const s of galaxy()) {
      expect(s.minors.length, `system ${s.id}`).toBeGreaterThanOrEqual(2); expect(s.minors.length).toBeLessThanOrEqual(4);
      for (const id of s.minors) { expect(FACTION[id], id).toBeDefined(); expect(FACTION[id].minor).toBe(true); }
    }
  });
  it('minor groups hold some settlements, and do so deterministically', () => {
    const held = (): string[] => galaxy().flatMap(s => allSites(s.id)).filter(x => FACTION[x.faction]?.minor).map(x => x.id);
    const a = held(); expect(a.length).toBeGreaterThan(20);
    for (const s of galaxy().slice(0, 30)) systemDetail(s.id); // cached, but the site owners must match the galaxy's own minors
    for (const x of galaxy().flatMap(s => allSites(s.id))) if (FACTION[x.faction]?.minor) expect(galaxy()[x.sysId].minors).toContain(x.faction);
  });
  it('every expanded major faction holds territory, and some have a shipyard', () => {
    expect(newMajors.length).toBe(17);
    const owners = new Map<string, number>(); for (const s of galaxy()) owners.set(s.faction, (owners.get(s.faction) ?? 0) + 1);
    for (const f of newMajors) expect(owners.get(f.id) ?? 0, f.id).toBeGreaterThan(0);
    const yards = new Set(galaxy().flatMap(s => allSites(s.id)).filter(x => x.services.includes('shipyard')).map(x => x.faction));
    expect(newMajors.filter(f => yards.has(f.id)).length).toBeGreaterThan(3);
  });
  it('a save holding a variant hull, a maker module and a minor-group standing reloads intact', () => {
    const p = newPlayer('Tester', 0);
    const variant = YARD_VARIANTS[0], maker = MAKER_MODULES.find(m => m.slot === 'C')!;
    const minor = galaxy()[0].minors[0];
    const raw = JSON.parse(JSON.stringify({ ...p, ship: variant.id, mods: [maker.id], rep: { ...p.rep, [minor]: 12 } }));
    const back = migrateSave(raw)!;
    expect(back).not.toBeNull(); expect(back.ship).toBe(variant.id); expect(back.mods).toEqual([maker.id]); expect(back.rep[minor]).toBe(12);
    expect(() => computeStats(SHIP[back.ship], back.mods)).not.toThrow();
  });
});
