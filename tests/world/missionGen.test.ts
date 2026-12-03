// ISL-144: the procedural mission generator on the real galaxy. Boards at 10,000 sampled stations across the 1,000,000-star galaxy,
// uniqueness statistics, every archetype completed through the real sim, arcs, and the v11 -> v12 save migration.
import { describe, it, expect, afterEach } from 'vitest';
import { RNG, hashStr } from '../../src/core/util';
import { galaxy, allSites, findSite } from '../../src/sim/game/galaxy';
import { setGalaxySize, LEGACY_SIZE, SECTOR_SYSTEMS, sectorGrid, cellAt, sectorOf } from '../../src/sim/game/galaxyScale';
import { newPlayer, P, setPlayer, SAVE_VERSION, stats } from '../../src/sim/game/state';
import { accept, acceptBlock, arriveAt, offers, finish, REWARD_CEILING as CLASSIC_CEILING } from '../../src/sim/game/missions';
import { perkFx } from '../../src/sim/progression';
import { SKILL_TRACKS } from '../../src/content/data/progression';
import { genBoard, genFollowUps, genKilled, genScan, toMission, worldFor, currentStep } from '../../src/sim/game/missionGen';
import { ARCHETYPES, COMPLICATIONS, ARC_LIMITS, ARC_THEMES, REWARD, REWARD_CEILING } from '../../src/content/data/missionGen';
import { generateBoard, generateMission, boardEpoch, type GenMission } from '../../src/content/gen/missions';
import { migrateRaw, migrateSave } from '../../src/save/migrate';
import { advanceGameDays, gameDay } from '../../src/sim/clock';
import { FACTION } from '../../src/content/tables';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setGalaxySize(LEGACY_SIZE); });

const asSite = (s: any) => ({ id: s.id, name: s.name, kind: s.kind, econ: s.econ, services: s.services, tech: s.tech, faction: s.faction, sysId: s.sysId });
function randomId(r: RNG): number { const { gw, gh } = sectorGrid(); for (;;) { const si = cellAt(r.int(0, gw - 1), r.int(0, gh - 1)); if (si >= 0) return si * SECTOR_SYSTEMS + r.int(0, SECTOR_SYSTEMS - 1); } }

describe('boards across a 1,000,000-star galaxy', () => {
  it('10,000 sampled stations: distinct boards, reported variety, rewards inside the cap', () => {
    setGalaxySize(1000000); newPlayer('Gen', galaxy().length ? 0 : 0, 'real');
    const r = new RNG(1441); const day = 40;
    const sectors = new Set<number>(); const seenSys = new Set<number>(); const seenSite = new Set<string>();
    let stations = 0, missions = 0; const combos = new Set<string>(), arch = new Set<string>(), comps = new Set<string>(), locs = new Set<string>(), texts = new Set<string>();
    let maxReward = 0, withArc = 0; const rewards: number[] = []; const boardSigs = new Set<string>();
    // 10,000 distinct board-hosting stations drawn from 64 sectors spread over the whole galaxy (a station's neighbours are generated
    // once per sector, so the sample costs seconds rather than minutes). Each station's board for `day` is generated and checked.
    const pickSector = () => { const { gw, gh } = sectorGrid(); for (;;) { const si = cellAt(r.int(0, gw - 1), r.int(0, gh - 1)); if (si >= 0) return si; } };
    const chosen: number[] = []; while (chosen.length < 64) { const si = pickSector(); if (!chosen.includes(si)) chosen.push(si); }
    for (let pass = 0; stations < 10000 && pass < 100; pass++) for (const si of chosen) {
      if (stations >= 10000) break;
      const id = si * SECTOR_SYSTEMS + r.int(0, SECTOR_SYSTEMS - 1); if (seenSys.has(id)) continue; seenSys.add(id);
      const g = galaxy()[id]; if (!g || g.faction === 'none') continue;
      for (const s of allSites(id)) {
        if (!s.services.includes('missions') || !FACTION[s.faction] || seenSite.has(s.id) || stations >= 10000) continue; seenSite.add(s.id);
        const w = worldFor(asSite(s)); const board = generateBoard(w, boardEpoch(day)); stations++; sectors.add(si);
        const sigs = new Set<string>();
        for (const m of board) {
          missions++; rewards.push(m.reward); maxReward = Math.max(maxReward, m.reward); if (m.arc) withArc++;
          const sig = `${m.arch}|${m.title}|${m.desc}`; expect(sigs.has(sig), `duplicate at ${s.id}`).toBe(false); sigs.add(sig);
          arch.add(m.arch); m.comps.forEach(c => comps.add(c)); locs.add(m.loc); texts.add(m.title); texts.add(m.desc);
          combos.add(`${m.arch}|${m.comps.join('+')}|${m.loc}|${hashStr(m.title + m.desc)}`);
          expect(m.reward).toBeGreaterThanOrEqual(REWARD.min); expect(m.reward).toBeLessThanOrEqual(REWARD.cap);
          expect(m.steps.length).toBeGreaterThan(0);
        }
        boardSigs.add(hashStr(board.map(m => m.id + m.title).join('|')).toString());
      }
    }
    const report = { stations, sectors: sectors.size, missions, distinctCombos: combos.size, archetypes: arch.size, complications: comps.size, locationTypes: locs.size, distinctTexts: texts.size, rewardP50: rewards.sort((a, b) => a - b)[Math.floor(rewards.length / 2)], rewardP95: rewards[Math.floor(rewards.length * 0.95)], maxReward, arcOpeners: withArc, distinctBoards: boardSigs.size };
    console.log('mission variety over 10,000 stations:', JSON.stringify(report));
    expect(stations).toBeGreaterThanOrEqual(10000);
    expect(arch.size).toBeGreaterThanOrEqual(40);
    expect(comps.size).toBe(COMPLICATIONS.length);
    expect(combos.size).toBeGreaterThan(missions * 0.95);
    expect(boardSigs.size).toBe(stations); // no two stations (or days) post the same board
    expect(withArc).toBeGreaterThan(0);
  }, 300_000);

  it('is deterministic and a different day reads differently', () => {
    setGalaxySize(1000000); newPlayer('Gen', 0, 'real');
    const r = new RNG(7); let id = randomId(r), site: any;
    for (;;) { site = allSites(id).find(s => s.services.includes('missions') && FACTION[s.faction]); if (site) break; id = randomId(r); }
    const w = worldFor(asSite(site));
    const a = generateBoard(w, 5), b = generateBoard(worldFor(asSite(site)), 5), c = generateBoard(w, 6);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(JSON.stringify(c)).not.toBe(JSON.stringify(a));
  });
});

// ---------------------------------------------------------------- every archetype completes through the real sim

/** First (site, mission) in the legacy galaxy where `archId` can be generated. */
function findHost(archId: string): { site: any; g: GenMission } | null {
  const gx = galaxy();
  for (let sys = 0; sys < gx.length; sys++) for (const s of allSites(sys)) {
    if (!s.services.includes('missions') || !FACTION[s.faction]) continue;
    const g = generateMission(worldFor(asSite(s)), archId, 'test'); if (g) return { site: s, g };
  }
  return null;
}

describe('every archetype can be completed', () => {
  for (const a of ARCHETYPES) {
    it(a.id, () => {
      newPlayer('Gen', 0);
      const host = findHost(a.id); expect(host, `no host for ${a.id}`).not.toBeNull();
      const { g } = host!; const m = toMission(g, gameDay());
      P.mods.push('cabins3'); // rescue and passenger steps need berths; acceptance now reserves them
      accept(m); const before = P.credits;
      for (let i = 0; i < g.steps.length; i++) {
        expect(P.missions.some(x => x.id === m.id), `${a.id} active at step ${i}`).toBe(true);
        const st = currentStep(P.missions.find(x => x.id === m.id)!)!;
        if (st.k === 'scan') {
          expect(st.body, `${a.id} scan step has a body`).toBeTruthy();
          expect(worldFor(asSite(host!.site)).bodiesOf(st.sys).some(b => b.id === st.body), `${a.id} body exists in system ${st.sys}`).toBe(true);
          genScan(st.body!);
        } else if (st.k === 'kill') genKilled(P.missions.find(x => x.id === m.id)!);
        else {
          if (st.k === 'bring') P.cargo[st.cargo!.id] = st.cargo!.qty;
          const f = findSite(st.site!)!; P.sys = f.site.sysId; arriveAt(f.site);
        }
      }
      expect(P.missions.some(x => x.id === m.id), `${a.id} finished`).toBe(false);
      expect(P.credits).toBeGreaterThan(before);
    });
  }
});

// ---------------------------------------------------------------- arcs

describe('arcs', () => {
  it('a 3-10 step arc chains across stations, keeps small state, and finishes', () => {
    newPlayer('Gen', 0);
    let opener: GenMission | undefined, host: any;
    outer: for (let sys = 0; sys < galaxy().length; sys++) for (const s of allSites(sys)) {
      if (!s.services.includes('missions') || !FACTION[s.faction]) continue;
      for (let e = 0; e < 30; e++) { const found = generateBoard(worldFor(asSite(s)), e).find(x => x.arc); if (found) { opener = found; host = s; break outer; } }
    }
    expect(opener, 'an arc opener exists in the legacy galaxy').toBeDefined();
    const total = opener!.arc!.of; expect(total).toBeGreaterThanOrEqual(ARC_LIMITS.minSteps); expect(total).toBeLessThanOrEqual(ARC_LIMITS.maxSteps);
    let m = toMission(opener!, gameDay()); let steps = 0; const sizes: number[] = [];
    for (;;) {
      accept(m); steps++;
      while (P.missions.some(x => x.id === m.id)) {
        const cur = P.missions.find(x => x.id === m.id)!; const st = currentStep(cur)!;
        if (st.k === 'scan') genScan(st.body!); else if (st.k === 'kill') genKilled(cur);
        else { if (st.k === 'bring') P.cargo[st.cargo!.id] = st.cargo!.qty; const f = findSite(st.site!)!; P.sys = f.site.sysId; arriveAt(f.site); }
      }
      sizes.push(JSON.stringify(P.arcs).length);
      if (!P.arcs.length) break;
      const here = findSite(P.arcs[0].site)!.site; P.sys = here.sysId;
      const next = genFollowUps(here); expect(next.length, `follow-up at step ${steps}`).toBe(1);
      expect(next[0].gen!.arc!.n).toBe(steps + 1);
      m = next[0];
    }
    expect(steps).toBe(total);
    expect(Math.max(...sizes)).toBeLessThan(400); // one small record while the arc is open
    expect(host).toBeTruthy();
  });
});

// ---------------------------------------------------------------- save

describe('save v12', () => {
  it('a v11 save loads with an empty arc list; generated missions and arcs round-trip', () => {
    newPlayer('Gen', 0);
    const found = findHost('survey-body') ?? findHost('courier-parcel'); expect(found).toBeTruthy();
    const m = toMission(found!.g, gameDay()); accept(m);
    P.arcs.push({ id: 'abc', th: 'lost-convoy', n: 1, of: 4, sys: 0, site: found!.site.id, f: 'concord', d: gameDay() });
    const json = JSON.parse(JSON.stringify(P));
    expect(json.v).toBe(SAVE_VERSION);
    const back = migrateSave(json)!; expect(back).toBeTruthy();
    expect(back.missions.find(x => x.id === m.id)?.gen?.steps.length).toBe(found!.g.steps.length);
    expect(back.arcs).toHaveLength(1);
    // an older save: no arcs field, version 12 (the ISL-142 dev mark is v12; arcs arrive in v14)
    const old = JSON.parse(JSON.stringify(P)); old.v = 12; delete old.arcs; old.missions = [];
    const loaded = migrateSave(old)!; expect(loaded.v).toBe(SAVE_VERSION); expect(loaded.arcs).toEqual([]);
    expect(migrateRaw({ ...old, v: 12 })!.v).toBe(SAVE_VERSION);
    const older = migrateRaw({ ...old, v: 11 })!; expect(older.v).toBe(SAVE_VERSION); expect(older.dev).toBe(false); expect(older.arcs).toEqual([]);
  });
  it('drops a generated mission whose objective record is broken', () => {
    newPlayer('Gen', 0);
    const found = findHost('courier-parcel')!; const m = toMission(found.g, gameDay()); accept(m);
    const json = JSON.parse(JSON.stringify(P)); json.missions[0].gen.steps[0].site = 42; // not a string
    expect(migrateSave(json)!.missions).toHaveLength(0);
    const json2 = JSON.parse(JSON.stringify(P)); json2.missions[0].title = '<img src=x onerror=alert(1)>';
    expect(migrateSave(json2)!.missions[0].title).not.toContain('<');
  });
});

describe('review fixes', () => {
  it('survey-pair: every scan step names a real body, and the contract survives a save round trip', () => {
    newPlayer('Gen', 0);
    const host = findHost('survey-pair')!; expect(host).toBeTruthy();
    for (const st of host.g.steps) expect(st.body).toBeTruthy();
    const m = toMission(host.g, gameDay()); accept(m);
    const back = migrateSave(JSON.parse(JSON.stringify(P)))!;
    const kept = back.missions.find(x => x.id === m.id); expect(kept?.gen?.steps.map(x => x.body)).toEqual(host.g.steps.map(x => x.body));
  });
  it('no generated mission anywhere has a scan step without a body', () => {
    newPlayer('Gen', 0);
    for (let sys = 0; sys < 60; sys++) for (const s of allSites(sys)) {
      if (!s.services.includes('missions') || !FACTION[s.faction]) continue;
      for (const g of generateBoard(worldFor(asSite(s)), 3)) for (const st of g.steps) if (st.k === 'scan') expect(st.body, g.id).toBeTruthy();
    }
  });
  it('final bring step consumes exactly the delivered cargo and pays', () => {
    let n = 0;
    for (const a of ARCHETYPES) {
      newPlayer('Gen', 0);
      const host = findHost(a.id)!; const last = host.g.steps[host.g.steps.length - 1];
      if (last.k !== 'bring') continue; n++;
      P.mods.push('cabins3'); const m = toMission(host.g, gameDay()); accept(m);
      const id = last.cargo!.id, q = last.cargo!.qty;
      for (let i = 0; i < host.g.steps.length; i++) {
        const cur = P.missions.find(x => x.id === m.id)!; const st = currentStep(cur)!;
        if (st.k === 'scan') genScan(st.body!); else if (st.k === 'kill') genKilled(cur);
        else {
          if (st.k === 'bring') { P.cargo[id] = q + 3; var credits = P.credits; }
          const f = findSite(st.site!)!; P.sys = f.site.sysId; arriveAt(f.site);
        }
      }
      expect(P.cargo[id], a.id).toBe(3); expect(P.credits, a.id).toBeGreaterThan(credits!);
    }
    expect(n).toBeGreaterThan(0);
  });
  it('a blocked transition consumes nothing, and retries once there is room', () => {
    newPlayer('Gen', 0);
    const host = findHost('rescue-stranded')!;
    P.mods.push('cabins3'); const m = toMission({ ...host.g, minRank: 1 }, gameDay()); accept(m);
    const mm = P.missions.find(x => x.id === m.id)!;
    P.mods.pop(); P.cargo.ore = 5; // no cabins now: the pax step cannot load
    const f = findSite(currentStep(mm)!.site!)!; P.sys = f.site.sysId; arriveAt(f.site);
    expect(mm.gen!.at).toBe(0); expect(P.cargo.ore).toBe(5);
    P.mods.push('cabins3'); arriveAt(f.site);
    expect(mm.gen!.at).toBe(1); expect(P.cargo.ore).toBe(5);
  });
  it('capacity: acceptance reserves the tightest step, and a transition waits for room', () => {
    newPlayer('Gen', 0);
    const host = findHost('rescue-stranded')!; expect(host).toBeTruthy();
    const m = toMission({ ...host.g, minRank: 1 }, gameDay()); // clear the rank gate so the capacity check is what blocks
    const pax = host.g.steps.find(x => x.k === 'pax')!.pax!;
    expect(stats().cabins).toBeLessThan(pax);
    expect(acceptBlock(m)).toMatch(/cabins/);
    // acceptance is refused up front; if it is forced anyway, the transition must not load passengers
    accept(m); const mm = P.missions.find(x => x.id === m.id)!;
    const f = findSite(currentStep(mm)!.site!)!; P.sys = f.site.sysId; arriveAt(f.site);
    expect(mm.gen!.at).toBe(0); expect(mm.pax ?? 0).toBe(0);
    // with berths fitted, acceptance passes and the transition proceeds
    P.mods.push('cabins3'); expect(acceptBlock(toMission({ ...host.g, minRank: 1 }, gameDay()))).toBe('');
  });
});

describe('the board', () => {
  it('the existing six contract types are still posted alongside generated ones', () => {
    newPlayer('Gen', 0);
    let types = new Set<string>(), gen = 0;
    for (let sys = 0; sys < 40; sys++) for (const s of allSites(sys)) { if (!s.services.includes('missions')) continue; for (const m of offers(s)) { types.add(m.type); if (m.type === 'gen') gen++; } }
    expect(gen).toBeGreaterThan(0);
    for (const t of ['delivery', 'passenger', 'bounty', 'mining', 'survey', 'smuggle']) expect(types.has(t), t).toBe(true);
    advanceGameDays(0); void setPlayer; void genBoard;
  });
});

// ---------------------------------------------------------------- payout ceiling (ISL-199)

describe('payout is clamped to REWARD_CEILING after perks and twists', () => {
  const maxPerks = () => { for (const t of SKILL_TRACKS) P.xp[t] = 1e9; };
  /** Accepts a generated contract with the given reward/twist and completes it; returns the actual change in P.credits. */
  function payFor(reward: number, tw: string, opts: { perks?: boolean; finale?: boolean } = {}): number {
    newPlayer('Gen', 0);
    const host = findHost('courier-parcel')!; expect(host).toBeTruthy();
    const m = toMission(host.g, gameDay()); m.reward = reward; m.gen!.tw = tw;
    if (opts.finale) m.gen!.arc = { id: 'x', th: ARC_THEMES[0].id, n: 3, of: 3 } as any;
    if (opts.perks) maxPerks();
    accept(m); const before = P.credits;
    for (let i = 0; i < m.gen!.steps.length; i++) {
      const st = currentStep(P.missions.find(x => x.id === m.id)!)!;
      if (st.k === 'bring') P.cargo[st.cargo!.id] = st.cargo!.qty;
      const f = findSite(st.site!)!; P.sys = f.site.sysId; arriveAt(f.site);
    }
    expect(P.missions.some(x => x.id === m.id)).toBe(false);
    return P.credits - before;
  }
  it('REWARD.cap is REWARD_CEILING', () => { expect(REWARD.cap).toBe(REWARD_CEILING); expect(CLASSIC_CEILING).toBe(REWARD_CEILING); });
  it('cap reward with rival-paid pays exactly the ceiling', () => { expect(payFor(REWARD.cap, 'rival-paid')).toBe(REWARD_CEILING); });
  it('cap reward with rival-paid and maximum perks pays exactly the ceiling', () => {
    expect(payFor(REWARD.cap, 'rival-paid', { perks: true })).toBe(REWARD_CEILING);
  });
  it('an arc finale at cap with a positive twist pays exactly the ceiling', () => {
    expect(payFor(REWARD.cap, 'rival-paid', { finale: true })).toBe(REWARD_CEILING);
  });
  it('an uncapped contract is unchanged', () => {
    expect(payFor(1000, 'none')).toBe(1000);
    expect(payFor(1000, 'rival-paid')).toBe(1250);
  });
  it('a classic contract at the ceiling with maximum perks pays exactly the ceiling', () => {
    newPlayer('Classic', 0); maxPerks();
    expect(perkFx(P).deliveryPay).toBeGreaterThan(1);
    const m: any = { id: 'c1', type: 'delivery', title: 'T', desc: '', faction: 'terran', reward: REWARD_CEILING, deadline: gameDay() + 5, destSys: P.sys, destName: '' };
    P.missions.push(m); const before = P.credits;
    const msg = finish(m);
    expect(P.credits - before).toBe(REWARD_CEILING); expect(msg).toContain('40,000');
    newPlayer('Classic', 0);
    const u: any = { ...m, id: 'c2', reward: 1000 }; P.missions.push(u); const b2 = P.credits; finish(u);
    expect(P.credits - b2).toBe(1000);
  });
});
