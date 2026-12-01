// ISL-66: industry jobs on ships and stations (sim/game/jobs.ts): limits, recipes, offline gaps, relay range, research gating, kits.
import { describe, it, expect, beforeEach } from 'vitest';
import '../assets/helpers';
import { newPlayer, P, stats, SAVE_VERSION } from '../../src/sim/game/state';
import { MODULE } from '../../src/content/tables';
import { JOB_RECIPE, JOB_RECIPES, JOB_ITEM, JOB_RULES } from '../../src/content/jobs';
import { galaxy } from '../../src/sim/game/galaxy';
import { setWallClock, wallNow } from '../../src/sim/clock';
import {
  FLAG_HOST, baseHost, cancelJob, collectJob, hostOf, hosts, jobsReady, patchHull, queueBlock, queueJob, relayAt, sellItem, settleJobs,
} from '../../src/sim/game/jobs';
import { FLAGSHIP } from '../../src/sim/game/holdings';
import { claim, claimBlock, claimCost, convertToStation, holdingSiteId, hasModule } from '../../src/sim/game/bases';
import { Body } from '../../src/sim/game/galaxy';
import { buildNow, claimGround, claimOrbit, claimable, newGame, station, stock } from '../bases/helpers';
import { storeAt } from '../../src/sim/game/assets';
import { migrateSave } from '../../src/save/migrate';
import { systemOwner } from '../../src/sim/game/war';

const MIN = 60_000, HOUR = 60 * MIN;
const T0 = 1_800_000_000_000;
let now = T0;
const setNow = (t: number) => { now = t; setWallClock(() => now); };
const refinerId = Object.keys(MODULE).find(k => MODULE[k].s.refine !== undefined && MODULE[k].size <= 1)!;
const fresh = () => { const c = newGame(); P.credits = 1e7; return c; };
const crewAboard = (n: number, role: any = 'engineer', skill = 5) => {
  for (let i = 0; i < n; i++) P.assets.crew.push({ id: `t${P.assets.nextId++}`, name: `Hand ${i}`, portrait: 0, role, skill, xp: 0, wage: 0, morale: 70, traits: [], ship: FLAGSHIP, at: '', hiredDay: 1, unpaid: 0 });
};
const q = (host: string, id: string, pick?: string) => { const r = queueJob(host, id, pick); if (!r.ok) throw new Error(`${id}: ${r.msg}`); return r; };

beforeEach(() => { setNow(T0); });

describe('flown ship: bays, crew and power limit the jobs', () => {
  it('a bare hull has a workshop but no refinery: refining needs an ore-refinery module', () => {
    fresh(); P.cargo.ferrous = 8;
    const h = hostOf(FLAG_HOST)!; expect(h.bays.refine).toBeUndefined();
    expect(queueBlock(h, JOB_RECIPE['refine-ferrous'])).toMatch(/refinery/);
    expect(queueJob(FLAG_HOST, 'refine-ferrous').ok).toBe(false); expect(P.cargo.ferrous).toBe(8);
  });
  it('refining takes the ore when queued and gives the alloys when collected, after the real time has passed', () => {
    fresh(); P.mods.push(refinerId); P.cargo.ferrous = 8;
    const r = q(FLAG_HOST, 'refine-ferrous'); expect(r.msg).toMatch(/started/); expect(P.cargo.ferrous).toBe(4); expect(P.cargo.alloys ?? 0).toBe(0);
    const e = P.jobs.list[0]; expect(e.state).toBe('running'); expect(e.end - e.start).toBeLessThanOrEqual(20 * MIN);
    expect(collectJob(e.id).ok).toBe(false); // not done
    setNow(T0 + 19 * MIN + 59_000 - (20 * MIN - (e.end - e.start))); settleJobs(); expect(e.state).toBe('running');
    setNow(T0 + 20 * MIN); expect(settleJobs()).toBe(1); expect(jobsReady()).toBe(1);
    expect(collectJob(e.id).ok).toBe(true); expect(P.cargo.alloys).toBe(3); expect(P.jobs.list).toHaveLength(0);
  });
  it('one hand runs one job at a time; the next starts the moment the first ends, even if the app was closed', () => {
    fresh(); P.mods.push(refinerId, refinerId); P.cargo.ferrous = 12;
    // slots 3 (bare + 2 workshop), crew = just the pilot -> 1 at a time
    expect(hostOf(FLAG_HOST)!.limits.run).toBe(1);
    q(FLAG_HOST, 'refine-ferrous'); q(FLAG_HOST, 'refine-ferrous'); q(FLAG_HOST, 'refine-ferrous');
    const [a, b, c] = P.jobs.list; expect([a.state, b.state, c.state]).toEqual(['running', 'queued', 'queued']);
    setNow(T0 + 10 * HOUR); settleJobs(); // away ten hours
    expect([a.state, b.state, c.state]).toEqual(['done', 'done', 'done']);
    expect(b.start).toBe(a.end); expect(c.start).toBe(b.end);
    for (const e of P.jobs.list.slice()) expect(collectJob(e.id).ok).toBe(true);
    expect(P.cargo.alloys).toBe(9);
  });
  it('crew lift the limit, up to the bays', () => {
    fresh(); P.mods.push(refinerId); crewAboard(3); // bays 3 (hull, scanner, refinery), hands 4 -> 3 at a time
    expect(hostOf(FLAG_HOST)!.limits.run).toBe(3); P.cargo.ferrous = 16;
    for (let i = 0; i < 4; i++) q(FLAG_HOST, 'refine-ferrous');
    expect(P.jobs.list.map(e => e.state)).toEqual(['running', 'running', 'running', 'queued']);
  });
  it('power limits it too: a ship with no spare power can only run its small base draw', () => {
    fresh(); P.mods.push(refinerId); crewAboard(3);
    P.mods = P.mods.filter(m => !m.startsWith('reactor')); // the refinery now drags the ship negative
    const h = hostOf(FLAG_HOST)!; expect(h.limits.power).toBe(JOB_RULES.shipBasePower);
    P.cargo.ferrous = 8; q(FLAG_HOST, 'refine-ferrous'); q(FLAG_HOST, 'refine-ferrous'); // 2 power each, base power 2
    expect(P.jobs.list.map(e => e.state)).toEqual(['running', 'queued']);
  });
  it('an engineer shortens a job; the bonus is capped', () => {
    fresh(); P.mods.push(refinerId); P.cargo.ferrous = 8;
    q(FLAG_HOST, 'refine-ferrous'); const plain = P.jobs.list[0].ms; cancelJob(P.jobs.list[0].id);
    crewAboard(2, 'engineer', 10); q(FLAG_HOST, 'refine-ferrous'); const quick = P.jobs.list[0].ms;
    expect(plain).toBe(20 * MIN); expect(quick).toBeLessThan(plain); expect(quick).toBeGreaterThanOrEqual(Math.round(plain / (1 + JOB_RULES.speedCap)));
  });
  it('cancelling a job hands its inputs back', () => {
    fresh(); P.mods.push(refinerId); P.cargo.ferrous = 4; P.credits = 5000;
    q(FLAG_HOST, 'refine-ferrous'); expect(P.cargo.ferrous ?? 0).toBe(0);
    expect(cancelJob(P.jobs.list[0].id).ok).toBe(true); expect(P.cargo.ferrous).toBe(4); expect(P.jobs.list).toHaveLength(0);
  });
  it('the queue is bounded, and a recipe needs its inputs', () => {
    fresh(); P.cargo.alloys = 100;
    for (let i = 0; i < JOB_RULES.queueMax; i++) q(FLAG_HOST, 'fab-ammo');
    expect(queueJob(FLAG_HOST, 'fab-ammo').msg).toMatch(/queue holds/);
    fresh(); expect(queueJob(FLAG_HOST, 'fab-ammo').msg).toMatch(/Needs 2 t Refined Alloys/);
  });
});

describe('recipes', () => {
  it('fabrication makes items; repair parts patch the hull; items sell', () => {
    fresh(); P.cargo.alloys = 4; P.cargo.polymers = 2;
    q(FLAG_HOST, 'fab-repair'); setNow(T0 + 30 * MIN); settleJobs(); expect(collectJob(P.jobs.list[0].id).ok).toBe(true);
    expect(P.jobs.stock['repair-parts']).toBe(2);
    P.hull = 10; expect(patchHull().ok).toBe(true); expect(P.hull).toBeCloseTo(10 + stats().hullMax * JOB_RULES.patch, 5); expect(P.jobs.stock['repair-parts']).toBe(1);
    const c0 = P.credits; expect(sellItem('repair-parts', 5).ok).toBe(true); expect(P.credits).toBe(c0 + JOB_ITEM['repair-parts'].value); expect(P.jobs.stock['repair-parts']).toBeUndefined();
  });
  it('maintenance spends repair parts and restores a third of the hull', () => {
    fresh(); P.jobs.stock['repair-parts'] = 1; const max = stats().hullMax;
    expect(queueJob(FLAG_HOST, 'maint-hull').msg).toMatch(/undamaged/);
    P.hull = max * 0.2; q(FLAG_HOST, 'maint-hull'); expect(P.jobs.stock['repair-parts']).toBeUndefined();
    setNow(T0 + HOUR); settleJobs(); collectJob(P.jobs.list[0].id); expect(P.hull).toBeCloseTo(max * (0.2 + 0.33), 4);
  });
  it('research needs unsold survey data, a find for the anomaly paper, and unlocks recipes and codex', () => {
    fresh(); P.mods = [...P.mods]; // the starter fit has a scanner
    expect(hostOf(FLAG_HOST)!.bays.research).toBeGreaterThan(0);
    expect(queueJob(FLAG_HOST, 'res-survey').msg).toMatch(/survey data/);
    P.data = 1500; expect(queueJob(FLAG_HOST, 'fab-missiles').msg).toMatch(/Locked/);
    q(FLAG_HOST, 'res-survey'); expect(P.data).toBe(1000);
    setNow(T0 + HOUR); settleJobs(); collectJob(P.jobs.list[0].id);
    expect(P.data).toBe(1700); expect(P.jobs.known).toContain('fab-missiles'); expect(P.story.codex).toContain('rs_survey');
    expect(queueJob(FLAG_HOST, 'res-anomaly').msg).toMatch(/find in the codex/);
    P.story.codex.push('fd_lens'); P.data = 1300; expect(queueJob(FLAG_HOST, 'res-anomaly').ok).toBe(true);
    P.cargo.alloys = 2; P.cargo.electronics = 1; expect(queueJob(FLAG_HOST, 'fab-missiles').ok).toBe(true);
  });
  it('training raises a crew member aboard; an instructor of the same role shortens it', () => {
    fresh(); crewAboard(1, 'gunner', 1); const trainee = P.assets.crew[0]; P.credits = 5000;
    expect(queueJob(FLAG_HOST, 'train-basic', 'nobody').ok).toBe(false);
    q(FLAG_HOST, 'train-basic', trainee.id); const plain = P.jobs.list[0].ms; expect(P.credits).toBe(4800);
    expect(queueJob(FLAG_HOST, 'train-basic', trainee.id).msg).toMatch(/already in training/);
    cancelJob(P.jobs.list[0].id); expect(P.credits).toBe(5000);
    crewAboard(1, 'gunner', 6); q(FLAG_HOST, 'train-basic', trainee.id); expect(P.jobs.list[0].ms).toBeLessThan(plain);
    setNow(T0 + HOUR); settleJobs(); collectJob(P.jobs.list[0].id);
    expect(trainee.skill).toBe(2); expect(trainee.xp).toBe(15); // 45 xp: skill 1 -> 2 costs 30
    expect(queueJob(FLAG_HOST, 'train-advanced', trainee.id).msg).toMatch(/skill 3/);
  });
});

describe('relay beacons', () => {
  const uncovered = (): number => {
    for (const s of galaxy()) { if (!relayAt(s.id).ok) return s.id; }
    // every seeded system is settled or next to one: take a system away from its owner for the test
    const sys = galaxy().find(s => s.id !== P.sys)!.id; P.diff.owner[String(sys)] = 'none'; for (const l of galaxy()[sys].links) P.diff.owner[String(l)] = 'none';
    return sys;
  };
  it('comms and trade work only in range of a beacon, to queue and to collect', () => {
    const c = fresh(); P.data = 3000; P.cargo.alloys = 20;
    expect(relayAt(c.sys).ok).toBe(true);
    q(FLAG_HOST, 'comm-uplink'); q(FLAG_HOST, 'trade-broker', 'alloys');
    setNow(T0 + HOUR); settleJobs(); const [up, tr] = P.jobs.list; const c0 = P.credits;
    expect(collectJob(up.id).ok).toBe(true); expect(P.credits).toBe(c0 + 1150);
    // fly out of range: the trade cannot complete
    const out = uncovered(); P.sys = out; expect(relayAt(out).ok).toBe(false);
    expect(collectJob(tr.id).msg).toMatch(/relay range/); expect(queueJob(FLAG_HOST, 'comm-uplink').msg).toMatch(/relay range/);
    P.sys = c.sys; const c1 = P.credits; expect(collectJob(tr.id).ok).toBe(true); expect(P.credits).toBe(c1 + Math.round(10 * 150 * JOB_RULES.brokerMargin));
  });
  it('contraband cannot be brokered', () => {
    fresh(); P.cargo.glint = 10; expect(queueJob(FLAG_HOST, 'trade-broker', 'glint').msg).toMatch(/legal/);
  });
  it('a player station with a running sensor array is a beacon for its neighbourhood', () => {
    const c = fresh(); const sys = (() => { P.diff.owner[String(c.sys)] = 'none'; for (const l of galaxy()[c.sys].links) P.diff.owner[String(l)] = 'none'; return c.sys; })();
    expect(relayAt(sys).ok).toBe(false);
    const h = claimOrbit(c.orbit); buildNow(h, 'core'); station(h, 'scientist', 1); buildNow(h, 'sensor');
    expect(relayAt(sys).ok).toBe(true); expect(relayAt(sys).by).toMatch(/array/);
  });
});

describe('stations', () => {
  const stationWithFactory = () => {
    const c = fresh(); const h = claimOrbit(c.orbit); buildNow(h, 'core'); station(h, 'engineer', 3); buildNow(h, 'factory');
    stock(h, 'factory', 0); return h;
  };
  it('a station runs jobs in its running modules; the store is its hold', () => {
    const h = stationWithFactory(); const st = storeAt(holdingSiteId(h)); st.cargo.alloys = 10;
    const host = hostOf(baseHost(h))!; expect(host.bays.fabricate).toBe(1); expect(host.bays.refine).toBeUndefined();
    q(baseHost(h), 'fab-ammo'); expect(st.cargo.alloys).toBe(8);
    q(baseHost(h), 'fab-ammo'); expect(P.jobs.list.map(e => e.state)).toEqual(['running', 'queued']); // one factory bay
    setNow(T0 + 5 * HOUR); settleJobs(); for (const e of P.jobs.list.slice()) collectJob(e.id);
    expect(P.jobs.stock['ammo-pack']).toBe(2);
  });
  it('a station without the module for it cannot run the kind', () => {
    const h = stationWithFactory(); storeAt(holdingSiteId(h)).cargo.ferrous = 8;
    expect(queueJob(baseHost(h), 'refine-ferrous').msg).toMatch(/refinery/);
    expect(queueJob(baseHost(h), 'train-basic', P.assets.crew[0].id).msg).toMatch(/habitat/);
  });
  it('unstaffed means down', () => {
    const c = fresh(); const h = claimOrbit(c.orbit); buildNow(h, 'core'); expect(hostOf(baseHost(h))!.down).toBeTruthy();
  });
  it('station-only fabrication (kits) is locked until the research is done', () => {
    const h = stationWithFactory(); const st = storeAt(holdingSiteId(h)); st.cargo.machinery = 6; st.cargo.alloys = 10;
    expect(queueJob(baseHost(h), 'fab-outpost-kit').msg).toMatch(/Locked/);
    P.jobs.known.push('fab-outpost-kit'); expect(queueJob(baseHost(h), 'fab-outpost-kit').ok).toBe(true);
    expect(hostOf(FLAG_HOST) && queueBlock(hostOf(FLAG_HOST)!, JOB_RECIPE['fab-outpost-kit'])).toBe('Stations only');
  });
  it('maintenance brings a damaged module back online', () => {
    const h = stationWithFactory(); const m = h.modules.find(x => x.id === 'factory')!;
    P.jobs.stock['repair-parts'] = 1; expect(queueJob(baseHost(h), 'maint-hull').msg).toMatch(/Nothing is damaged/);
    m.downUntil = 999999; q(baseHost(h), 'maint-hull'); setNow(T0 + HOUR); settleJobs(); collectJob(P.jobs.list[0].id); expect(m.downUntil).toBe(0);
  });
  it('a holding that disappears takes its queued jobs with it, refunded', () => {
    const h = stationWithFactory(); const st = storeAt(holdingSiteId(h)); st.cargo.alloys = 10; q(baseHost(h), 'fab-ammo');
    P.bases.list = P.bases.list.filter(x => x !== h); P.credits += 0; settleJobs(); expect(P.jobs.list).toHaveLength(0); expect(P.cargo.alloys).toBe(2);
  });
});

describe('kits', () => {
  it('an outpost kit waives the credit cost of a ground claim; a station kit that of an orbit claim and of an upgrade', () => {
    const c = fresh(); P.credits = 0; expect(claimBlock(c.ground, 'ground')).toMatch(/costs/);
    P.jobs.stock['outpost-kit'] = 1; expect(claimBlock(c.ground, 'ground')).toBe('');
    const r = claim(c.ground, 'ground'); expect(r.ok).toBe(true); expect(P.credits).toBe(0); expect(P.jobs.stock['outpost-kit']).toBeUndefined();
    expect(claimBlock(c.orbit, 'orbit')).toMatch(/costs/); P.jobs.stock['station-kit'] = 2; expect(claim(c.orbit, 'orbit').ok).toBe(true); expect(P.jobs.stock['station-kit']).toBe(1);
    void claimCost; void convertToStation; void hasModule; void claimGround; void claimable;
  });
});

describe('save', () => {
  it('a job in progress survives a save round trip with its clock anchors', () => {
    fresh(); P.mods.push(refinerId); P.cargo.ferrous = 8; q(FLAG_HOST, 'refine-ferrous'); P.jobs.known.push('fab-gate-kit'); P.jobs.stock['gate-kit'] = 1;
    const back = migrateSave(JSON.parse(JSON.stringify(P)))!; expect(back).toBeTruthy(); expect(back.v).toBe(SAVE_VERSION);
    expect(back.jobs).toEqual(P.jobs);
  });
  it('a damaged jobs section is repaired, not trusted', () => {
    fresh(); const o = JSON.parse(JSON.stringify(P));
    o.jobs = { list: [{ id: 'x', recipe: 'nope', host: 'ship:flag' }, { id: 'y<', recipe: 'fab-ammo', host: 'ship:flag', state: 'running', start: 'a', end: -5, ms: 3, paid: { cargo: { alloys: 'x' }, items: { 'gate-kit': 3, evil: 4 } } }, 5, null], stock: { 'gate-kit': -2, junk: 3, 'ammo-pack': 2.9 }, known: ['fab-ammo', 'fab-gate-kit', 'zzz'], nextId: 'q' };
    const back = migrateSave(o)!; expect(back.jobs.list).toHaveLength(0); expect(back.jobs.stock).toEqual({ 'ammo-pack': 2 }); expect(back.jobs.known).toEqual(['fab-gate-kit']); expect(back.jobs.nextId).toBe(1);
    o.jobs = 'garbage'; expect(migrateSave(o)!.jobs).toEqual({ list: [], stock: {}, known: [], nextId: 1, collected: 0 });
  });
});

describe('every recipe is runnable somewhere', () => {
  it('each recipe can be queued on some host with the right fit, inputs and unlocks', () => {
    // a station with every bay module, staffed, with a full store; the ship with a refinery
    const c = fresh(); const h = claimOrbit(c.orbit); buildNow(h, 'core');
    station(h, 'engineer', 7); station(h, 'scientist', 1); station(h, 'quartermaster', 1);
    for (const m of ['factory', 'dock', 'habitat', 'sensor', 'market', 'refinery'] as const) buildNow(h, m);
    const st = storeAt(holdingSiteId(h)); for (const k of ['ferrous', 'ice', 'rareearth', 'crystal', 'alloys', 'polymers', 'electronics', 'machinery', 'relics']) st.cargo[k] = 500;
    P.data = 99999; P.jobs.stock['repair-parts'] = 9; P.jobs.known = JOB_RECIPES.filter(r => r.locked).map(r => r.id); P.story.codex.push('fd_lens');
    const host = baseHost(h);
    for (const r of JOB_RECIPES) {
      if (r.where === 'ship') continue;
      expect(queueBlock(hostOf(host)!, r, r.pick === 'commodity' ? 'alloys' : undefined)).not.toMatch(/Needs a|bay|Locked|Stations only|Ships only/);
    }
    void hosts; void wallNow; void systemOwner; void (null as unknown as Body);
  });
});

describe('older saves', () => {
  it.each(['save-v1', 'save-v6', 'save-v7-m5', 'save-v8-m55'])('%s loads with no jobs and can then run one', async name => {
    const { readFileSync } = await import('node:fs');
    const p = migrateSave(JSON.parse(readFileSync(`tests/fixtures/${name}.json`, 'utf8')))!; expect(p).toBeTruthy(); expect(p.v).toBe(SAVE_VERSION);
    expect(p.jobs).toEqual({ list: [], stock: {}, known: [], nextId: 1, collected: 0 });
    const { setPlayer } = await import('../../src/sim/game/state'); setPlayer(p); p.credits = 5000; p.cargo.alloys = 2;
    expect(queueJob(FLAG_HOST, 'fab-ammo').ok).toBe(true);
  });
});
