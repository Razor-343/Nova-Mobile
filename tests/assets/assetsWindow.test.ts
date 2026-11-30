// The global assets window's model and markup: every owned asset is listed, by location, with values and filters.
import { describe, it, expect } from 'vitest';
import './helpers';
import { docked, fullStations, hireRole } from './helpers';
import { P } from '../../src/sim/game/state';
import { SHIP } from '../../src/content/tables';
import { FLEET_ROLE_DEFS, CREW_ROLE_DEFS, CREW_TRAITS, CREW_WAGE_PER_SKILL, STORAGE, FLEET_LIMITS } from '../../src/content/data/crew';
import { assignCaptain, boardCrew, buyShipParked, parkedShipQuote, setFleetRole, storeAt, unfitToStorage, ownedShipValue } from '../../src/sim/game/assets';
import { FLAGSHIP } from '../../src/sim/game/holdings';
import { shipValue } from '../../src/sim/game/state';
import { NO_FILTER, buildAssets, filterAssets } from '../../src/ui/assetsModel';
import { assetsView, setAssetFilter, clearAssetFilter } from '../../src/ui/assetsPanel';
import { galaxy } from '../../src/sim/game/galaxy';

function richPlayer() {
  const [a, b] = [fullStations()[0], fullStations().find(s => s.sysId !== fullStations()[0].sysId)!]; const site = docked(0);
  P.bounty = { concord: 300 }; P.cargo = { food: 3 };
  unfitToStorage(site, P.mods.indexOf('scanner1')); storeAt(site.id).cargo.ferrous = 12;
  buyShipParked(site, 'skiff', parkedShipQuote(SHIP.skiff, site.tech)); const sid = P.assets.ships[0].id;
  const pil = hireRole(site, 'pilot'); assignCaptain(site, sid, pil); setFleetRole(site, sid, 'scout');
  const gun = hireRole(site, 'gunner'); boardCrew(site, gun, FLAGSHIP);
  storeAt(b.id).mods.push('shield1'); P.credits = 5000;
  return { a: site, b, sid, pil, gun };
}

describe('assets window model', () => {
  it('lists every owned asset: credits, fines, the flown ship, parked ships, stored goods, crew', () => {
    const { a, b } = richPlayer(); const s = buildAssets();
    const text = (l: string) => s.locations.find(x => x.key === l)!;
    const all = s.locations.flatMap(l => l.lines.map(x => `${l.title}|${x.label}|${x.detail}`)).join('\n');
    expect(text('funds').lines.map(x => x.label)).toContain('Credits'); expect(all).toMatch(/Fine owed/);
    expect(all).toContain(`${SHIP[P.ship].name} (flying)`);
    const here = text(`site:${a.id}`); expect(here.lines.some(x => x.label === 'Stored modules')).toBe(true); expect(here.lines.some(x => /Ferrous/.test(x.label))).toBe(true);
    expect(here.lines.some(x => x.kind === 'fleet' && /Scout/.test(x.detail))).toBe(true); // the ship out on a job, at its home
    expect(here.lines.some(x => x.kind === 'crew' && /captain/.test(x.detail))).toBe(true);
    expect(text(`site:${b.id}`).lines.some(x => x.label === 'Stored modules')).toBe(true);
    expect(s.locations.flatMap(l => l.lines).filter(x => x.kind === 'crew').length).toBe(P.assets.crew.length);
    expect(s.locations.flatMap(l => l.lines).filter(x => x.kind === 'ship' || x.kind === 'fleet').length).toBe(1 + P.assets.ships.length);
  });
  it('values each location and the total (credits, ships, fittings, goods, less fines)', () => {
    const { a } = richPlayer(); const s = buildAssets();
    const funds = s.locations.find(l => l.key === 'funds')!; expect(funds.value).toBe(P.credits - 300);
    const flown = s.locations.find(l => l.key === `sys:${P.sys}`)!; expect(flown.value).toBeGreaterThanOrEqual(shipValue());
    const here = s.locations.find(l => l.key === `site:${a.id}`)!; expect(here.value).toBeGreaterThanOrEqual(ownedShipValue(P.assets.ships[0]));
    expect(s.total).toBe(s.locations.reduce((n, l) => n + l.value, 0));
  });
  it('search and filters narrow the list and recompute location values', () => {
    const { a, b } = richPlayer(); const locs = buildAssets().locations;
    expect(filterAssets(locs, NO_FILTER)).toHaveLength(locs.length);
    const ships = filterAssets(locs, { ...NO_FILTER, kind: 'ship' }); expect(ships.flatMap(l => l.lines).every(x => x.kind === 'ship')).toBe(true);
    const bySys = filterAssets(locs, { ...NO_FILTER, sys: b.sysId }); expect(bySys.every(l => l.sys === b.sysId)).toBe(true); expect(bySys.length).toBeGreaterThan(0);
    const q = filterAssets(locs, { ...NO_FILTER, q: 'ferrous' }); expect(q).toHaveLength(1); expect(q[0].key).toBe(`site:${a.id}`); expect(q[0].lines).toHaveLength(1);
    const f = filterAssets(locs, { ...NO_FILTER, faction: locs.find(l => l.key === `site:${a.id}`)!.faction }); expect(f.length).toBeGreaterThan(0);
    expect(filterAssets(locs, { ...NO_FILTER, q: 'zzzz-nothing' })).toEqual([]);
  });
  it('is view-only from a distance and offers a route to every system location', () => {
    richPlayer(); clearAssetFilter(); const html = assetsView();
    expect(html).toContain('data-a="plot"'); expect(html).toContain('Estimated total'); expect(html).not.toMatch(/data-a="(sfit|ssellmod|sswitch|sbuy)"/);
    setAssetFilter({ q: 'ferrous' }); expect(assetsView()).not.toContain(galaxy()[P.sys].name + ' (your position)'); clearAssetFilter();
  });
  it('escapes names in the markup', () => {
    const { pil } = richPlayer(); P.assets.crew.find(c => c.id === pil)!.name = '<script>alert(1)</script>';
    clearAssetFilter(); expect(assetsView()).not.toMatch(/<script/i);
  });
});

describe('crew and storage content data', () => {
  it('roles, traits and fleet roles are well formed and unique', () => {
    expect(new Set(CREW_ROLE_DEFS.map(r => r.id)).size).toBe(8); expect(new Set(CREW_TRAITS.map(t => t.id)).size).toBe(CREW_TRAITS.length);
    for (const r of CREW_ROLE_DEFS) { expect(r.name.length).toBeGreaterThan(2); expect(r.effect.length).toBeGreaterThan(5); expect(r.wage).toBeGreaterThan(0); }
    for (const t of CREW_TRAITS) { expect(t.skillMul).toBeGreaterThan(0); expect(t.wageMul).toBeGreaterThan(0); expect(t.name.length).toBeGreaterThan(2); }
    expect(FLEET_ROLE_DEFS.map(r => r.id)).toEqual(['escort', 'hauler', 'miner', 'patrol', 'scout']);
    expect(CREW_WAGE_PER_SKILL).toBeGreaterThan(0); expect(STORAGE.rentPerUnit).toBeGreaterThan(0); expect(STORAGE.impoundAfter).toBeGreaterThan(0);
    expect(FLEET_LIMITS.jobMax).toBe(24); expect(FLEET_LIMITS.jobBase).toBeLessThan(FLEET_LIMITS.jobMax);
  });
});

describe('storage and crew tab markup', () => {
  it('render with real state and expose the actions the panel wires up', async () => {
    const { storageView } = await import('../../src/ui/storagePanel'); const { crewView } = await import('../../src/ui/crewPanel');
    const { a } = richPlayer(); P.assets.storage[a.id].cargo.ferrous = 5;
    const s = storageView(a), c = crewView(a);
    for (const html of [s, c]) { expect(html).not.toMatch(/undefined|NaN|\[object/); expect(html.length).toBeGreaterThan(500); }
    for (const act of ['sfit', 'ssellmod', 'sfetch', 'sstash', 'sswitch', 'srepair', 'ssellship', 'sbuy']) expect(s, act).toContain(`data-a="${act}"`);
    for (const act of ['chire', 'cboard', 'cdismiss', 'cstop']) expect(c, act).toContain(`data-a="${act}"`);
    expect(c).toContain('Ships on off-screen jobs'); expect(c).toContain('Escorts flying with you');
  });
  it('every action the panels emit is registered', async () => {
    const { initHoldingsActs } = await import('../../src/ui/holdingsActs'); const acts: Record<string, (a: string) => void> = {};
    initHoldingsActs(acts, { site: () => fullStations()[0], say: () => { }, refit: () => { }, wingsChanged: () => { }, save: () => { } });
    for (const a of ['unfit', 'sellfit', 'fitstore', 'buypark', 'sfit', 'ssellmod', 'sstash', 'sfetch', 'sbuy', 'simpound', 'sswitch', 'srepair', 'ssellship', 'chire', 'cdismiss', 'cboard', 'cashore', 'ccaptain', 'cuncaptain', 'cstop', 'crole', 'crelease', 'asearch', 'akind', 'afaction', 'asys', 'aclear']) expect(acts[a], a).toBeTypeOf('function');
  });
  it('the unfit action stores the module without selling it', async () => {
    const { initHoldingsActs } = await import('../../src/ui/holdingsActs'); const acts: Record<string, (a: string) => void> = {}; const site = docked();
    const said: string[] = []; initHoldingsActs(acts, { site: () => site, say: m => said.push(m), refit: () => { }, wingsChanged: () => { }, save: () => { } });
    const credits = P.credits, n = P.mods.length; acts.unfit(String(P.mods.indexOf('scanner1')));
    expect(P.credits).toBe(credits); expect(P.mods).toHaveLength(n - 1); expect(storeAt(site.id).mods).toEqual(['scanner1']); expect(said[0]).toMatch(/storage/);
  });
});
