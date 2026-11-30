// ISL-57: the ISL-52 review fixes. Lossless storage load, crew effects that change what happens in the arena and the survey,
// the 8-escort ceiling that rises with Command rank, rent on hangars without a store record, and the assets window's escort rows.
import { describe, it, expect } from 'vitest';
import './helpers';
import { docked, hireRole } from './helpers';
import { newPlayer, P, stats, SAVE_VERSION, setPlayer } from '../../src/sim/game/state';
import { migrateSave } from '../../src/save/migrate';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { SIM_DT } from '../../src/sim/units';
import { SHIP, MODULE } from '../../src/content/tables';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { surveyBody, surveyValue, bankSurvey } from '../../src/sim/game/economy';
import { surveyFirsts } from '../../src/sim/game/exploration';
import { boardCrew, buyShipParked, parkedShipQuote, rentPerDay, storageCapOf, storageDay, storeAt, escortCap, setFleetRole, assignCaptain, crewById, releaseImpound, ownedShipValue } from '../../src/sim/game/assets';
import { FLAGSHIP } from '../../src/sim/game/holdings';
import { STORAGE } from '../../src/content/data/crew';
import { candidates, hire, maxFleetNow, fleetCap } from '../../src/sim/game/fleet';
import { MAX_FLEET } from '../../src/sim/game/living';
import { PERK_XP } from '../../src/content/data/progression';
import { escortCeiling } from '../../src/sim/progression';
import { buildAssets } from '../../src/ui/assetsModel';

const reload = () => migrateSave(JSON.parse(JSON.stringify(P)))!;

describe('1. storage loads without losing paid goods', () => {
  it('401+ modules in one store, in an impound, and 450 storage locations all survive a save round trip', () => {
    const site = docked(); const st = storeAt(site.id);
    for (let i = 0; i < 523; i++) st.mods.push(i % 2 ? 'pulse1' : 'shield1');
    st.impound = { mods: Array(417).fill('thruster1'), cargo: { food: 9 }, ships: [] }; st.cargo = { ferrous: 7 };
    const sys = galaxy().length; let extra = 0;
    for (let s = 0; s < sys && extra < 450; s++) for (const k of ['0', '1', '2']) { if (extra < 450) { const id = `${s}:${k}`; if (id !== site.id) { storeAt(id).cargo.food = 1; extra++; } } }
    const keys = Object.keys(P.assets.storage).length; expect(keys).toBeGreaterThan(400);
    const p = reload();
    expect(p.assets.storage[site.id].mods).toHaveLength(523); expect(p.assets.storage[site.id].impound!.mods).toHaveLength(417);
    expect(Object.keys(p.assets.storage)).toHaveLength(keys); expect(p.assets).toEqual(P.assets);
  });
});

describe('2. crew effects change outcomes', () => {
  /** A docked player in a hull with room for a crew; `n` crew of `role` go aboard (0 for the control run). */
  const crewed = (role: 'gunner' | 'engineer' | 'scientist', n = 3) => {
    const site = docked(); P.ship = Object.values(SHIP).find(d => d.size === 3)!.id; P.hull = 1e9; for (let i = 0; i < n; i++) { const id = hireRole(site, role); expect(boardCrew(site, id, FLAGSHIP).ok).toBe(true); }
    return site;
  };
  // Holds the trigger for 20 s at a stationary target and reports what the flown ship did.
  const burst = (withCrew: boolean, role: 'gunner' | 'engineer' = 'gunner') => {
    crewed(role, withCrew ? 3 : 0);
    P.clock = 100; P.pos = null; P.hull = 1e9;
    const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1);
    for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true; a.step(SIM_DT);
    const tgt = a.makeShip(SHIP.skiff, [], 'independent', 'Dummy', null); a.player.rot = 0; a.assist = false; tgt.x = a.player.x + 600; tgt.z = a.player.z; tgt.vx = tgt.vz = 0; a.target = tgt;
    return a;
  };
  it('gunners aboard shorten the flown ship\'s reload: more shots in the same time', () => {
    const shots = (w: boolean) => { const a = burst(w); a.input.fire = true; for (let i = 0; i < 1200; i++) { a.step(SIM_DT); } return a.player.combat.mounts.reduce((n, m) => n + m.fired, 0); };
    const plain = shots(false), crew = shots(true);
    expect(plain).toBeGreaterThan(0); expect(crew).toBeGreaterThan(plain);
  });
  it('gunners aboard tighten the flown ship\'s aim noise, and a non-player ship gets nothing', () => {
    const a0 = burst(false); const n0 = (a0 as any).aimNoise(a0.player, null, 500);
    const a1 = burst(true); const n1 = (a1 as any).aimNoise(a1.player, null, 500);
    expect(n1).toBeLessThan(n0);
    const npc = a1.ships.find(s => !s.isPlayer) ?? a1.makeShip(SHIP.skiff, [], 'independent', 'N', null);
    const a2 = burst(false); const npc2 = a2.makeShip(SHIP.skiff, [], 'independent', 'N', null);
    expect((a1 as any).aimNoise(npc, null, 500)).toBeCloseTo((a2 as any).aimNoise(npc2, null, 500), 6);
  });
  it('engineers aboard cool the flown ship faster and lift its energy regeneration', () => {
    crewed('engineer', 0); const plain = stats().eregen; crewed('engineer', 3); expect(stats().eregen).toBeGreaterThan(plain);
    const heatAfter = (w: boolean) => {
      const a = burst(w, 'engineer'); a.input.fire = true; for (let i = 0; i < 900; i++) a.step(SIM_DT); a.input.fire = false;
      const hot = a.player.combat.thermal.load; for (let i = 0; i < 600; i++) a.step(SIM_DT);
      return { hot, cooled: a.player.combat.thermal.load };
    };
    const p = heatAfter(false), c = heatAfter(true);
    expect(p.hot).toBeGreaterThan(0.05); expect(c.cooled).toBeLessThan(p.cooled);
  });
  it('a scientist aboard raises what a survey pays', () => {
    const val = (w: boolean) => {
      crewed('scientist', w ? 3 : 0);
      const sys = systemDetail(P.sys); const b = sys.bodies[0]; P.data = 0; const v = surveyBody(b);
      expect(P.data).toBe(v); expect(P.scanned[b.id]).toBeGreaterThan(0); return v;
    };
    expect(val(true)).toBeGreaterThan(val(false));
  });
  it('the first-survey bonus is still paid and the scientist multiplier still applies (merge with ISL-60)', () => {
    const run = (w: boolean) => {
      crewed('scientist', w ? 3 : 0);
      const b = systemDetail(P.sys).bodies.find(x => !(x.id in P.scanned) && surveyFirsts(x, 1000).bonus > 0)!;
      for (const k of Object.keys(P.looted)) if (k.startsWith('xp:')) delete P.looted[k];
      delete P.scanned[b.id]; P.data = 0;
      const val = surveyValue(b); const firsts = surveyFirsts(b, val); bankSurvey(b, val + firsts.bonus);
      expect(firsts.bonus).toBeGreaterThan(0); expect(P.data).toBe(val + firsts.bonus); expect(P.scanned[b.id]).toBeGreaterThan(0);
      return { val, bonus: firsts.bonus };
    };
    const a = run(true), c = run(false);
    expect(a.val).toBeGreaterThan(c.val); expect(a.bonus).toBeGreaterThan(c.bonus);
  });
});

describe('3. escorts rise from 4 to 8 with Command rank', () => {
  const commandTier = (t: number) => { P.xp.command = t ? PERK_XP[t - 1] : 0; };
  it('the ceiling is 4 up to tier I and 8 at tier V, one more per tier', () => {
    expect(MAX_FLEET).toBe(8);
    const ceil: number[] = []; for (let t = 0; t <= 5; t++) { newPlayer('X', 0); commandTier(t); P.kills = 500; ceil.push(escortCeiling(P)); expect(maxFleetNow()).toBe(escortCeiling(P)); }
    expect(ceil).toEqual([4, 4, 5, 6, 7, 8]);
  });
  it('a top-rank player hires 8 escorts, a 9th is refused, and the fleet round-trips a save', () => {
    const site = docked(); commandTier(5); P.kills = 500; expect(fleetCap()).toBe(8); expect(escortCap()).toBe(8);
    let n = 0; for (let d = 1; P.fleet.length < 8 && d < 400; d += 3) for (const c of candidates(site, d)) if (P.fleet.length < 8 && hire(c).ok) n++;
    expect(n).toBe(8); expect(P.fleet).toHaveLength(8);
    const extra = candidates(site, 700)[0]; expect(hire(extra).ok).toBe(false);
    const p = reload(); expect(p.fleet).toHaveLength(8); expect(p.fleet.map(w => w.id)).toEqual(P.fleet.map(w => w.id));
  });
  it('wing-command orders reach all 8 escorts', async () => {
    const site = docked(); commandTier(5); P.kills = 500;
    for (let d = 1; P.fleet.length < 8 && d < 400; d += 3) for (const c of candidates(site, d)) if (P.fleet.length < 8) hire(c);
    const { setOrder } = await import('../../src/sim/game/fleet');
    for (const w of P.fleet) expect(setOrder(w.id, 'attack' as any) ?? true).toBeTruthy();
    const a = new Arena(DEFAULT_BUDGETS); P.pos = null; P.clock = 100; a.load(P.sys, -1);
    expect(a.ships.filter(s => s.wing).length).toBe(8);
  });
  it('a save with escorts beyond the Command rank is cut to the ceiling, never past 8', () => {
    const site = docked(); commandTier(5); P.kills = 500;
    for (let d = 1; P.fleet.length < 8 && d < 400; d += 3) for (const c of candidates(site, d)) if (P.fleet.length < 8) hire(c);
    const o = JSON.parse(JSON.stringify(P)); o.xp.command = 0; expect(migrateSave(o)!.fleet).toHaveLength(4);
    o.fleet.push(...o.fleet.map((w: any) => ({ ...w, id: w.id + 'x' }))); o.xp.command = 1e9; expect(migrateSave(o)!.fleet).toHaveLength(8);
  });
});

describe('4. rent is charged for every location that holds something', () => {
  it('30 skiffs parked at a fresh station owe rent of 360 on the first day', () => {
    const site = docked(); const d = SHIP.skiff; const q = parkedShipQuote(d, site.tech);
    for (let i = 0; i < 30; i++) { P.assets.ships.push({ id: 's' + (100 + i), ship: d.id, mods: q.mods.slice(), hull: 1, fuel: 0, cargo: {}, sys: site.sysId, site: site.id, insured: false, captain: null, role: null, job: null, impounded: false }); }
    expect(P.assets.storage[site.id]).toBeUndefined();
    const over = 30 * d.size * STORAGE.shipUnits - storageCapOf(site.id); expect(rentPerDay(site.id)).toBe(over * STORAGE.rentPerUnit);
    const c0 = P.credits; storageDay(2); expect(c0 - P.credits).toBe(rentPerDay(site.id)); expect(c0 - P.credits).toBeGreaterThan(0);
  });
  it('unpaid rent on ships alone eventually impounds the ships, and the impound can be released', () => {
    const site = docked(); const d = SHIP.skiff; const q = parkedShipQuote(d, site.tech);
    for (let i = 0; i < 30; i++) P.assets.ships.push({ id: 's' + (100 + i), ship: d.id, mods: q.mods.slice(), hull: 1, fuel: 0, cargo: {}, sys: site.sysId, site: site.id, insured: false, captain: null, role: null, job: null, impounded: false });
    P.credits = 0; for (let day = 2; day < 2 + STORAGE.impoundAfter; day++) storageDay(day);
    expect(P.assets.ships.every(s => s.impounded)).toBe(true); expect(P.assets.storage[site.id].impound!.ships).toHaveLength(30);
    P.credits = 1e7; expect(releaseImpound(site.id).ok).toBe(true); expect(P.assets.ships.some(s => s.impounded)).toBe(false);
  });
  it('a single hangared ship inside the free capacity creates no store record and no rent', () => {
    const site = docked(); buyShipParked(site, 'skiff', parkedShipQuote(SHIP.skiff, site.tech)); const c0 = P.credits; storageDay(2);
    expect(P.credits).toBe(c0); expect(P.assets.storage[site.id]).toBeUndefined();
  });
});

describe('5. the assets window values escorts', () => {
  it('escort rows list the fitted modules and carry hull and fitting resale value', () => {
    const site = docked(); const c = candidates(site, 1)[0]; expect(hire(c).ok).toBe(true);
    const w = P.fleet[0]; const row = buildAssets().locations.flatMap(l => l.lines).find(l => l.kind === 'fleet' && l.label.startsWith(w.name))!;
    expect(row.value).toBe(ownedShipValue(w)); expect(row.value).toBeGreaterThan(0);
    for (const m of w.mods) expect(row.detail).toContain(MODULE[m].name);
  });
});
void SAVE_VERSION; void setPlayer; void setFleetRole; void assignCaptain; void crewById;
