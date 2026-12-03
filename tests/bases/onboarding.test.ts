// ISL-119: what a player sees right after claiming: the "Your station" card, the Next steps checklist, the shortfall wording.
import { describe, it, expect } from 'vitest';
import { advance, newGame } from './helpers';
import { P } from '../../src/sim/game/state';
import { claim, holdingSiteId, orderModule, orderBlock, shortfallText, claimBlock, materialsNeeded } from '../../src/sim/game/bases';
import { storeAt } from '../../src/sim/game/assets';
import { claimCard, holdingView } from '../../src/ui/basesPanel';
import { facilitiesText, nextSteps } from '../../src/ui/holdingSteps';
import { findSite } from '../../src/sim/game/galaxy';

const states = (h: Parameters<typeof nextSteps>[0]) => nextSteps(h)!.map(s => s.state);

describe('shortfallText', () => {
  it('says how much is missing and the price, and is empty when affordable', () => {
    expect(shortfallText(60000, 39265)).toBe('Need 20,735 more cr (costs 60,000)');
    expect(shortfallText(60000, 60000)).toBe('');
  });
  it('is used by orders and claims', () => {
    const c = newGame(5e6); claim(c.orbit, 'orbit'); const h = P.bases.list[0];
    P.credits = 39265; expect(orderBlock(h, 'core')).toBe('Need 20,735 more cr (costs 60,000)');
    expect(orderBlock(h, 'reactor')).toBe('Build the station core first.');
    P.credits = 10; expect(claimBlock(c.ground, 'ground')).toMatch(/^Need [\d,]+ more cr \(costs [\d,]+\)$/);
  });
});

describe('claim card', () => {
  it('turns into a Set course card for the new station', () => {
    const c = newGame(5e6); expect(claimCard(c.orbit, 'orbit')).toMatch(/bclaim/);
    claim(c.orbit, 'orbit'); const h = P.bases.list[0];
    const html = claimCard(c.orbit, 'orbit');
    expect(html).toContain(`Your station: ${h.name}`); expect(html).toMatch(new RegExp(`data-a="land" data-v="${holdingSiteId(h).replace('/', '\\/')}"`)); expect(html).toMatch(/data-a="bclaim" data-v="orbit"/);   // ISL-147: a body holds two stations, so the offer stays for the second
    expect(html).toContain('Set course');
    // The station is in space (ISL-120): the host's surface hazards do not block it.
    expect(claimCard(c.orbit, 'orbit', 'Needs Thermal Plating')).not.toMatch(/data-a="land"[^>]*disabled/);
  });
  it('a ground claim says outpost', () => {
    const c = newGame(5e6); claim(c.ground, 'ground');
    expect(claimCard(c.ground, 'ground')).toContain('Your outpost:');
  });
});

describe('next steps', () => {
  it('walks order -> deliver -> construct -> staff, then disappears when the core runs', () => {
    const c = newGame(5e6); claim(c.orbit, 'orbit'); const h = P.bases.list[0], site = findSite(holdingSiteId(h))!.site;
    expect(states(h)).toEqual(['current', 'todo', 'todo', 'todo']);
    expect(holdingView(site)).toMatch(/Next steps/);
    expect(facilitiesText(h)).toMatch(/None yet: build the station core on the Holding tab/);
    orderModule(h, 'core');
    expect(states(h)).toEqual(['done', 'current', 'todo', 'todo']);
    expect(nextSteps(h)![1].detail).toContain('Alloys 0/40 t');
    storeAt(holdingSiteId(h)).cargo.alloys = 15;
    expect(nextSteps(h)![1].detail).toContain('Alloys 15/40 t');
    const need = materialsNeeded(h); for (const k in need) storeAt(holdingSiteId(h)).cargo[k] = need[k];
    expect(states(h)).toEqual(['done', 'done', 'current', 'todo']);
    expect(nextSteps(h)![2].detail).toBe('8 days left');
    advance(8); expect(h.modules[0].state).toBe('built');
    expect(states(h)).toEqual(['done', 'done', 'done', 'current']);
    expect(nextSteps(h)![3].label).toBe('Staff 1 engineer');
    expect(facilitiesText(h)).toBe('Station core');
    P.assets.crew.push({ id: 'x1', name: 'E', portrait: 0, role: 'engineer', skill: 5, xp: 0, wage: 30, morale: 70, traits: [], ship: null, at: holdingSiteId(h), hiredDay: P.lastTick, unpaid: 0 } as any);
    expect(nextSteps(h)).toBeNull(); expect(holdingView(site)).not.toMatch(/Next steps/);
  });
  it('lists the core first and marks it, only until it is ordered', () => {
    const c = newGame(5e6); claim(c.orbit, 'orbit'); const h = P.bases.list[0], site = findSite(holdingSiteId(h))!.site;
    let html = holdingView(site);
    expect(html.indexOf('data-v="core"')).toBeLessThan(html.indexOf('data-v="reactor"')); expect(html.indexOf('data-v="core"')).toBeLessThan(html.indexOf('data-v="rig"'));
    expect(html).toMatch(/Step 1: order this first/);
    P.credits = 39265; html = holdingView(site); expect(html).toContain('Need 20,735 more cr (costs 60,000)');
    P.credits = 5e6; orderModule(h, 'core'); expect(holdingView(site)).not.toMatch(/Step 1: order this first/);
  });
  it('an outpost starts with the mining rig', () => {
    const c = newGame(5e6); claim(c.ground, 'ground'); const h = P.bases.list[0];
    expect(nextSteps(h)![0].label).toBe('Order the mining rig'); expect(facilitiesText(h)).toMatch(/mining rig/);
  });
});
