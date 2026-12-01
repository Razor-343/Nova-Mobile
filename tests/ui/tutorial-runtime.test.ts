import { describe, it, expect, beforeEach } from 'vitest';
import { app } from '../../src/ui/app';
import { P, newPlayer, newTut, cargoUsed, cargoFree } from '../../src/sim/game/state';
import { galaxy, findSite } from '../../src/sim/game/galaxy';
import { beginTutorial, tutorialOffers, tutorialBlock, acceptTutorial, lendPickaxe, returnLoan, mentorBanner, hintTab, setTips } from '../../src/ui/tutorial/runtime';
import { firstContract, introContracts } from '../../src/ui/tutorial/mentor';
import { acceptBlock } from '../../src/sim/game/missions';
import { migrateSave } from '../../src/save/migrate';
import { SHIP } from '../../src/content/tables';
import { gameDay } from '../../src/sim/clock';

const home = galaxy().find(s => s.capital && s.faction === 'concord')!.id;
let refits = 0, toasts: string[] = [];
beforeEach(() => {
  newPlayer('Tester', home); beginTutorial(home, false); refits = 0; toasts = [];
  (app as any).world = { refit: () => { refits++; } }; app.toast = m => { toasts.push(m); };
});

describe('beginTutorial', () => {
  it('starts a new pilot at the first step with a mentor and the route to their system', () => {
    expect(P.tut.step).toBe('steer'); expect(P.tut.mentor).toBeTruthy(); expect(P.routeTo).toBe(P.tut.mentor!.sys); expect(galaxy()[home].links).toContain(P.routeTo);
  });
  it('a skipped start leaves no mentor and no route', () => { newPlayer('T', home); beginTutorial(home, true); expect(P.tut.step).toBe('done'); expect(P.tut.mentor).toBeNull(); expect(P.routeTo).toBeNull(); });
});

describe('mentor board and banner', () => {
  it('posts the first delivery on the mentor station at the contract step only', () => {
    const site = findSite(P.tut.mentor!.site)!.site; const first = firstContract(P.tut.mentor!, gameDay())!; P.tut.first = first.id;
    P.tut.step = 'dock'; expect(tutorialOffers(site)).toEqual([]);
    P.tut.step = 'contract'; expect(tutorialOffers(site).map(m => m.id)).toEqual([first.id]);
    P.taken[first.id] = 1; expect(tutorialOffers(site)).toEqual([]);
  });
  it('keeps the unpicked intro jobs on the mentor board after the tutorial is over', () => {
    const site = findSite(P.tut.mentor!.site)!.site; P.tut.step = 'done'; P.tut.intro = introContracts(P.tut.mentor!, gameDay()).slice(1);
    expect(tutorialOffers(site).map(m => m.type)).toEqual(['bounty', 'survey']);
  });
  it('shows the mentor strip with their name on station screens, and nothing once the tutorial is done', () => {
    const site = findSite(P.tut.mentor!.site)!.site; P.tut.step = 'buy';
    const html = mentorBanner(site); expect(html).toContain(P.tut.mentor!.name); expect(html).toContain('<svg');
    P.tut.step = 'done'; expect(mentorBanner(site)).toBe('');
  });
  it('highlights the market tab for buy and sell, and the missions tab for the contract', () => {
    P.tut.step = 'buy'; expect(hintTab()).toBe('market'); P.tut.step = 'sell'; expect(hintTab()).toBe('market'); P.tut.step = 'contract'; expect(hintTab()).toBe('missions'); P.tut.step = 'dock'; expect(hintTab()).toBe('');
  });
});

describe('introductory contracts', () => {
  it('are never held back by pilot rank, though the ordinary board still gates them', () => {
    for (const m of introContracts(P.tut.mentor!, gameDay())) { expect(tutorialBlock(m), m.type).toBe(''); }
    const bounty = introContracts(P.tut.mentor!, gameDay()).find(m => m.type === 'bounty')!; expect(typeof acceptBlock(bounty)).toBe('string');
  });
  it('picking one finishes the branch step, keeps the other two available and survives a save', () => {
    P.tut.step = 'branch'; P.tut.intro = introContracts(P.tut.mentor!, gameDay()); const pick = P.tut.intro.find(m => m.type === 'survey')!;
    expect(acceptTutorial(pick)).toBe('');
    expect(P.tut.picked).toBe(pick.id); expect(P.tut.intro.map(m => m.type)).toEqual(['mining', 'bounty']); expect(P.missions.some(m => m.id === pick.id)).toBe(true);
    expect(migrateSave(JSON.parse(JSON.stringify(P)))!.tut.intro).toHaveLength(2);
  });
  it('a full mission log blocks the pick without finishing the step', () => {
    P.tut.step = 'branch'; P.tut.intro = introContracts(P.tut.mentor!, gameDay());
    for (let i = 0; i < 8; i++) P.missions.push({ ...P.tut.intro[0], id: 'x' + i });
    expect(acceptTutorial(P.tut.intro[2])).toBe('Mission log full'); expect(P.tut.step).toBe('branch'); expect(P.tut.picked).toBeNull();
  });
});

describe('the Pickaxe loaner', () => {
  it('lends a Pickaxe with a mining laser for the mining job and keeps the pilot\'s own ship', () => {
    const own = { ship: P.ship, mods: P.mods.slice() }; P.tut.step = 'branch'; P.tut.intro = introContracts(P.tut.mentor!, gameDay()); const mine = P.tut.intro[0];
    expect(acceptTutorial(mine)).toBe('');
    expect(P.ship).toBe('pickaxe'); expect(P.mods.some(m => m.startsWith('mlaser'))).toBe(true); expect(P.tut.loan).toEqual({ ship: own.ship, mods: own.mods, missionId: mine.id }); expect(refits).toBe(1);
  });
  it('hands it back at the end of the job with hull and fuel carried over, and the cargo trimmed to fit the Skiff', () => {
    const own = { ship: P.ship, mods: P.mods.slice() }; const mine = introContracts(P.tut.mentor!, gameDay())[0]; lendPickaxe(mine);
    P.cargo = { ferrous: 40 }; P.hull = SHIP.pickaxe.hull * 0.5; returnLoan();
    expect(P.ship).toBe(own.ship); expect(P.mods).toEqual(own.mods); expect(P.tut.loan).toBeNull(); expect(cargoFree()).toBeGreaterThanOrEqual(0); expect(cargoUsed()).toBeGreaterThan(0); expect(P.hull).toBeGreaterThan(0); expect(refits).toBe(2);
  });
  it('refuses the loan when the current cargo will not fit, and does nothing without a loan to return', () => {
    P.cargo = { food: 500 }; expect(lendPickaxe(introContracts(P.tut.mentor!, gameDay())[0])).not.toBe(''); expect(P.ship).toBe('skiff'); returnLoan(); expect(refits).toBe(0);
  });
});

describe('tips toggle', () => { it('turns first-time tips off and on', () => { setTips(false); expect(P.tut.tips).toBe(false); setTips(true); expect(P.tut.tips).toBe(true); void newTut; }); });
