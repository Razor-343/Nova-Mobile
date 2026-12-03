import { gameDay, advanceGameDays } from '../../src/sim/clock';
// ISL-27: the build-to-trade loop through the same action table the Holding tab's buttons use (initBasesActs), with the panel markup
// checked at each step. The browser version of this loop is e2e/bases.spec.ts.
import { describe, it, expect } from 'vitest';
import { advance, newGame } from './helpers';
import { P } from '../../src/sim/game/state';
import { findSite, systemDetail } from '../../src/sim/game/galaxy';
import { initBasesActs } from '../../src/ui/basesActs';
import { claimCard, holdingView } from '../../src/ui/basesPanel';
import { BASE_MODULE } from '../../src/content/data/bases';
import { holdingSiteId, materialsNeeded, runStates } from '../../src/sim/game/bases';
import { FLAGSHIP } from '../../src/sim/game/holdings';
import { storeAt } from '../../src/sim/game/assets';
import { buildAssets } from '../../src/ui/assetsModel';
import { SHIP } from '../../src/content/tables';

const setup = (c: ReturnType<typeof newGame>) => {
  const acts: Record<string, (a: string) => void> = {}; const said: string[] = []; let saves = 0;
  let siteRef: ReturnType<typeof findSite> | null = null;
  initBasesActs(acts, { site: () => siteRef!.site, body: () => c.orbit, say: m => said.push(m), save: () => { saves++; }, refresh: () => { systemDetail(c.orbit.sysId); } });
  return { acts, said, saves: () => saves, land: (id: string) => { siteRef = findSite(id); return siteRef!.site; } };
};

describe('claim -> build -> haul -> staff -> produce -> trade, by the UI actions', () => {
  it('the whole loop works and every panel shows the right buttons', () => {
    const c = newGame(5e6); const u = setup(c);
    // 1. the orbit screen offers a claim; pressing it creates a station and the claim card goes quiet
    expect(claimCard(c.orbit, 'orbit')).toMatch(/data-a="bclaim" data-v="orbit"/);
    u.acts.bclaim('orbit'); u.acts.bclaimgo('orbit'); expect(P.bases.list).toHaveLength(1); expect(u.said.at(-1)).toMatch(/claimed/); expect(claimCard(c.orbit, 'orbit')).toMatch(/Your station/); expect(claimCard(c.orbit, 'orbit')).toMatch(/data-a="bclaim"/);   // ISL-147: room for a second
    const h = P.bases.list[0]; const site = u.land(holdingSiteId(h)); expect(site.holding).toBe(h.id);
    // 2. the Holding tab offers the core first; the dock needs it
    let html = holdingView(site); expect(html).toMatch(/data-a="border" data-v="core"/);
    expect(html).toMatch(/data-a="border" data-v="dock"[^>]*disabled/);
    for (const m of ['core', 'rig', 'market'] as const) u.acts.border(m);
    expect(h.modules.map(m => m.id)).toEqual(['core', 'rig', 'market']);
    // 3. haul the materials: load the hold, press Deliver until nothing is needed
    html = holdingView(site); expect(html).toMatch(/Materials needed/); expect(html).toMatch(/data-a="bdeliver"[^>]*disabled/); // nothing in the hold yet
    const cap = SHIP[P.ship].cargo; let trips = 0;
    while (Object.keys(materialsNeeded(h)).length && trips++ < 30) {
      const need = materialsNeeded(h), id = Object.keys(need).sort()[0];
      const store = storeAt(site.id).cargo[id] || 0; if (store >= need[id]) { advance(1); continue; }  // already on site: the day tick draws it
      P.cargo = { [id]: Math.min(cap, need[id] - store) }; u.acts.bdeliver(`${id}|${P.cargo[id]}`); advance(1);
    }
    expect(Object.keys(materialsNeeded(h))).toEqual([]);
    advance(Math.max(...['core', 'rig', 'market'].map(k => BASE_MODULE[k].days)) + 1);
    expect(h.modules.every(m => m.state === 'built')).toBe(true);
    // 4. nobody runs it yet; station crew from the ship
    html = holdingView(site); expect(html).toMatch(/needs 1 engineer/);
    for (const role of ['engineer', 'engineer', 'quartermaster'] as const) P.assets.crew.push({ id: `c${P.assets.nextId++}`, name: role, portrait: 0, role, skill: 5, xp: 0, wage: 30, morale: 70, traits: [], ship: FLAGSHIP, at: site.id, hiredDay: gameDay(), unpaid: 0 });
    expect(holdingView(site)).toMatch(/data-a="bstaff"/);
    for (const cm of P.assets.crew.slice()) u.acts.bstaff(cm.id);
    expect(P.assets.crew.every(x => x.ship === null && x.at === site.id)).toBe(true);
    expect(runStates(h).every(r => r.running)).toBe(true); expect(holdingView(site)).toMatch(/Running/);
    // 5. produce and trade: ore piles up, the market sells it and pays
    const credits = P.credits, earned = P.bases.ledger.earned;
    for (let i = 0; i < 20; i++) advance(1);
    expect(P.bases.ledger.earned).toBeGreaterThan(earned); expect(h.last).toMatch(/sold goods for/);
    expect(P.credits - credits).not.toBe(0);
    // 6. the assets overview lists the station, and the Storage-tab goods are under its own location
    const lines = buildAssets().locations.flatMap(l => l.lines).filter(l => l.kind === 'outpost'); expect(lines[0].label).toMatch(/Station/);
    // 7. toggling sales and upgrading structures work from the tab
    u.acts.bsell(''); expect(h.sell).toBe(false); u.acts.bsell(''); expect(h.sell).toBe(true);
    u.acts.bupgrade('1'); expect(h.modules[1].level).toBe(2);
    expect(u.saves()).toBeGreaterThan(5);
  });
  it('an outpost shows the upgrade-to-station card and hides station modules; converting reveals them', () => {
    const c = newGame(5e6); const acts: Record<string, (a: string) => void> = {}; let siteRef: ReturnType<typeof findSite> | null = null;
    initBasesActs(acts, { site: () => siteRef!.site, body: () => c.ground, say: () => { }, save: () => { }, refresh: () => { } });
    expect(claimCard(c.ground, 'ground')).toMatch(/data-a="bclaim" data-v="ground"/);
    acts.bclaim('ground'); acts.bclaimgo('ground'); const h = P.bases.list[0]; expect(h.kind).toBe('outpost'); siteRef = findSite(holdingSiteId(h));
    let html = holdingView(siteRef!.site); expect(html).toMatch(/Upgrade to a station/); expect(html).not.toMatch(/data-v="market"/); expect(html).toMatch(/data-a="border" data-v="rig"/);
    expect(html).toMatch(/data-a="bconvert"[^>]*disabled/);
    for (const m of ['rig', 'depot']) { acts.border(m); }
    for (let i = 0; i < 4; i++) { for (const k of ['machinery', 'alloys']) storeAt(holdingSiteId(h)).cargo[k] = 50; advance(2); }
    expect(h.modules.every(m => m.state === 'built')).toBe(true);
    acts.bconvert(''); expect(h.kind).toBe('station'); html = holdingView(siteRef!.site);
    expect(html).toMatch(/data-a="border" data-v="core"/); expect(html).not.toMatch(/Upgrade to a station/);
  });
});

describe('claim screen refresh (ISL-27 review)', () => {
  it('claiming an orbit puts the new station in space, not in the current body\'s landing list (ISL-120)', () => {
    const c = newGame(5e6); const u = setup(c);
    expect(c.orbit.sites.some(s => s.holding)).toBe(false);
    u.acts.bclaim('orbit'); u.acts.bclaimgo('orbit');
    expect(c.orbit.sites.some(s => s.holding)).toBe(false);
    const st = systemDetail(c.sys).bodies.find(b => b.holding === P.bases.list[0].id)!;
    expect(st.kind).toBe('station'); expect(st.parent).toBe(c.orbit.idx);
    expect(st.sites.map(s => s.holding)).toEqual([P.bases.list[0].id]);
    expect(u.said.at(-1)).toMatch(/dock there/);
  });
});

describe('landing on holdings (host heat and gravity)', () => {
  it('an orbital station is exempt from surface hazards; a ground outpost is not', async () => {
    const { isOrbitalSite, claim } = await import('../../src/sim/game/bases');
    const c = newGame(5e6);
    const r = claim(c.orbit, 'orbit'); expect(r.ok).toBe(true);
    systemDetail(c.orbit.sysId);
    const st = P.bases.list.find(h => h.mode === 'orbit')!;
    expect(isOrbitalSite({ id: holdingSiteId(st) })).toBe(true);
    // a hot, high-gravity host changes nothing for the orbital holding, and a ground holding there is still a surface site
    expect(isOrbitalSite({ id: `${c.orbit.id}/none` })).toBe(false);
    P.bases.list[0].mode = 'ground';
    expect(isOrbitalSite({ id: holdingSiteId(st) })).toBe(false);
  });
});
