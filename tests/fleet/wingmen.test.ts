// Wingmen in the headless arena (design 8.1): spawning, allegiance, each order observably changing behaviour, permadeath,
// hull persistence across systems, and the step budget and determinism with a full fleet.
import { describe, it, expect } from 'vitest';
import { P, rep } from '../../src/sim/game/state';
import { Arena, SimShip, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { PROFILES } from '../../src/core/quality';
import { SHIP } from '../../src/content/tables';
import { MAX_SHIPS, SIM_DT } from '../../src/sim/units';
import { ESCORT_FIT, FIELD, LINE_FIT, M, PARKED } from '../combat/scenarios';
import { dist, fleetArena, run, wings } from './helpers';
import { hullMaxOf, findWing } from '../../src/sim/game/fleet';
import { galaxy } from '../../src/sim/game/galaxy';

/** A stationary, armed but passive pirate (hostile to the player) `d` gu in front of `from`. */
function dummy(a: Arena, x: number, z: number): SimShip {
  const s = a.makeShip(SHIP.skiff, [], 'redwake', 'Raider', null, [M('ac30')]); s.x = x; s.z = z; s.vx = s.vz = 0; s.hull = 1e6; return s;
}

describe('spawning and allegiance', () => {
  it('hired wingmen load with the player, in their own hired ships and persisted hull', () => {
    const a = fleetArena(3); const ws = wings(a);
    expect(ws).toHaveLength(3);
    P.fleet.forEach(w => { const s = a.wingShip(w.id)!; expect(s.def.id).toBe(w.ship); expect(s.name).toBe(w.name); expect(s.mods).toEqual(w.mods); expect(s.hull).toBeCloseTo(w.hull); expect(dist(s, a.player)).toBeLessThan(600); });
  });
  it('are never hostile to the player or each other, and hostile to the player\'s enemies', () => {
    const a = fleetArena(2); const [w1, w2] = wings(a), d = dummy(a, PARKED.x + 5000, PARKED.z);
    expect(a.hostile(a.player, w1)).toBe(false); expect(a.hostile(w1, a.player)).toBe(false); expect(a.hostile(w1, w2)).toBe(false);
    expect(a.hostile(w1, d)).toBe(true); expect(a.hostile(d, w1)).toBe(true);
    const friend = a.makeShip(SHIP.skiff, [], 'concord', 'Friend', null);
    expect(a.hostile(w1, friend)).toBe(false);
    expect(a.hostileNear(1e6)).toBe(d); // allies never count as threats to the player
  });
  it('fighting never changes the player\'s standing, even when a wingman is hit by a bystander', () => {
    const a = fleetArena(2); const before = JSON.stringify(P.rep);
    const d = dummy(a, PARKED.x + 800, PARKED.z); a.target = d;
    run(a, 60 * 20);
    expect(JSON.stringify(P.rep)).toBe(before); expect(rep('concord')).toBe(JSON.parse(before).concord);
    const bystander = a.makeShip(SHIP.skiff, [], 'hegemony', 'Bystander', null); bystander.x = PARKED.x + 300; bystander.z = PARKED.z; bystander.hull = 1e6;
    run(a, 60 * 10); expect(bystander.hull).toBe(1e6); expect(JSON.stringify(P.rep)).toBe(before);
  });
  it('a wingman kill is credited to them (xp, kills) and not to the player', () => {
    const a = fleetArena(1); const k0 = P.kills;
    const d = a.makeShip(SHIP.skiff, [], 'redwake', 'Raider', null); d.x = PARKED.x + 700; d.z = PARKED.z; d.hull = 5;
    a.orderWing(P.fleet[0].id, 'attack'); a.target = d;
    run(a, 60 * 30);
    expect(d.dead).toBe(true); expect(P.fleet[0].kills).toBe(1); expect(P.fleet[0].xp).toBeGreaterThan(0); expect(P.kills).toBe(k0);
  });
});

describe('orders each change behaviour', () => {
  const setup = (order: 'attack' | 'defend' | 'hold' | 'formation', dx: number) => {
    const a = fleetArena(2); a.orderAllWings(order);
    const d = dummy(a, PARKED.x + dx, PARKED.z); a.target = d; return { a, d };
  };
  const mean = (a: Arena, d: { x: number; z: number }) => wings(a).reduce((n, s) => n + dist(s, d), 0) / wings(a).length;

  it('attack: goes after the player\'s target far away', () => {
    const { a, d } = setup('attack', 3200); const d0 = mean(a, d);
    run(a, 60 * 8);
    expect(mean(a, d)).toBeLessThan(d0 - 1200); expect(wings(a).some(s => s.wing!.tgt === d)).toBe(true);
  });
  it('formation: keeps station on the player and does not chase', () => {
    const { a, d } = setup('formation', 3200);
    run(a, 60 * 25);
    for (const s of wings(a)) expect(dist(s, a.player)).toBeLessThan(450);
    expect(mean(a, d)).toBeGreaterThan(2400);
  });
  it('hold: stays where it was told when the player moves away', () => {
    const a = fleetArena(2); const spots = wings(a).map(s => ({ x: s.x, z: s.z }));
    a.orderAllWings('hold'); a.player.x += 4000; a.player.z += 2500;
    run(a, 60 * 25);
    wings(a).forEach((s, i) => expect(dist(s, spots[i])).toBeLessThan(200));
    // ...whereas formation follows.
    a.orderAllWings('formation'); run(a, 60 * 45);
    for (const s of wings(a)) expect(dist(s, a.player)).toBeLessThan(500);
  });
  it('defend: engages what threatens the player, where formation does not close in', () => {
    const gap = (order: 'defend' | 'formation') => { const { a, d } = setup(order, 1900), d0 = mean(a, d); run(a, 60 * 4); return { moved: d0 - mean(a, d), shots: Object.keys(a.combatStats.shotsByFamily).length }; };
    const def = gap('defend'), frm = gap('formation');
    expect(def.moved).toBeGreaterThan(400); expect(frm.moved).toBeLessThan(300);
  });
  it('a wingman never fires at a neutral target the player has locked', () => {
    const a = fleetArena(2); a.orderAllWings('attack');
    const n = a.makeShip(SHIP.skiff, [], 'concord', 'Neutral', null); n.x = PARKED.x + 900; n.z = PARKED.z; n.hull = 1e6; a.target = n;
    run(a, 60 * 20); expect(n.hull).toBe(1e6); expect(wings(a).every(s => s.wing!.tgt !== n)).toBe(true);
  });
  it('mine: works asteroids; dock: leaves the arena for a port, stays on the roster, relaunches on a new order', () => {
    // find a system with a rock field to mine
    const g = galaxy(); let id = -1; let a: Arena | null = null;
    for (const s of g) { const t = fleetArena(1); t.load(s.id, -1); t.ambient = false; if (t.roids.length && t.det.bodies.some(b => b.sites.some(x => x.services.includes('fuel') || x.services.includes('market')))) { id = s.id; a = t; break; } }
    expect(id).toBeGreaterThanOrEqual(0);
    const ar = a!; for (const s of ar.ships) if (!s.isPlayer && !s.wing) s.dead = true; ar.step(SIM_DT);
    const w = wings(ar)[0], wid = w.wing!.id; const hp0 = ar.roids.reduce((n, r) => n + r.hp, 0);
    ar.orderWing(wid, 'mine'); run(ar, 60 * 120);
    expect(ar.roids.reduce((n, r) => n + r.hp, 0)).toBeLessThan(hp0);
    ar.orderWing(wid, 'dock'); run(ar, 60 * 240);
    expect(ar.wingShip(wid)).toBeNull(); expect(findWing(wid)).toBeTruthy();
    ar.orderWing(wid, 'formation'); expect(ar.wingShip(wid)).not.toBeNull();
  });
});

describe('permadeath and persistence', () => {
  it('a destroyed wingman is removed from the fleet for good, with a toast, news line and event', () => {
    const a = fleetArena(2); const toasts: string[] = []; let lost = '';
    a.on.toast = m => toasts.push(m); a.on.wingLost = w => { lost = w.name; };
    const w = wings(a)[0], name = w.name; a.damage(w, 1e9, null, null);
    a.step(SIM_DT);
    expect(P.fleet).toHaveLength(1); expect(P.fleet.some(f => f.name === name)).toBe(false); expect(lost).toBe(name);
    expect(toasts.some(t => t.includes('Wingman lost'))).toBe(true); expect(P.news[0].text).toContain(name);
    expect(wings(a)).toHaveLength(1);
  });
  it('damage persists on the roster and into the next system', () => {
    const a = fleetArena(1); const w = wings(a)[0]; const max = hullMaxOf(P.fleet[0]);
    w.hull = max * 0.5; w.shield = 0; run(a, 5);
    expect(P.fleet[0].hull).toBeCloseTo(max * 0.5, 0);
    const b = new Arena(DEFAULT_BUDGETS); b.load(1, 0);
    const wb = wings(b)[0]; expect(wb.hull).toBeCloseTo(P.fleet[0].hull, 0); expect(wb.hull).toBeLessThan(max * 0.6);
  });
  it('repairing at a dock heals the ship in the arena (syncWingmen) and a hire adds one', () => {
    const a = fleetArena(1); const w = wings(a)[0], max = hullMaxOf(P.fleet[0]);
    w.hull = max * 0.3; run(a, 3); P.fleet[0].hull = max; a.syncWingmen(); expect(w.hull).toBeCloseTo(max, 0);
    P.fleet.length = 0; a.syncWingmen(); expect(wings(a)).toHaveLength(0);
  });
});

describe('budget and determinism with a full fleet', () => {
  const full = (seed: number) => {
    const a = fleetArena(4, seed);
    expect(wings(a)).toHaveLength(4);
    for (let i = 0; a.ships.length < DEFAULT_BUDGETS.maxShips; i++) for (const [f, dx] of [['hegemony', -500], ['freehold', 500]] as const)
      if (a.ships.length < DEFAULT_BUDGETS.maxShips) { const s = a.spawnCombatant({ def: SHIP[i % 2 ? 'sentinel' : 'warden'], faction: f, x: FIELD.x + dx, z: FIELD.z + (i - 10) * 50, rot: dx < 0 ? 0 : Math.PI, mounts: i % 2 ? ESCORT_FIT() : LINE_FIT(), mods: ['armor2', 'shield2'] }); s.hull = 1e6; }
    return a;
  };
  it('4 wingmen fit inside maxShips on every tier and the fleet is never dropped for traffic', () => {
    for (const q of ['low', 'medium', 'high'] as const) {
      const a = fleetArena(4, 3, { ...PROFILES[q] }); expect(wings(a)).toHaveLength(4);
      expect(a.ships.length).toBeLessThanOrEqual(PROFILES[q].maxShips);
    }
    const a = full(5); expect(a.ships.length).toBe(MAX_SHIPS);
  });
  it('no body goes non-finite in the full fleet battle, even once a ship\'s RCS is shot away', () => {
    // A NaN body hashes by its raw bits, whose sign V8 doesn't keep stable between tiers: the same seed then hashed differently in CI.
    const a = full(8); a.orderAllWings('attack'); // seed 7 until ISL-147: at real hull sizes no RCS was shot away in its 10 s
    const bad = () => a.ships.filter(s => s.body.alive && ![s.body.x, s.body.y, s.body.vx, s.body.vy, s.body.angle, s.body.angVel, s.body.reactionMass, s.body.input.turn].every(Number.isFinite));
    let rcsLost = false;
    for (let t = 0; t < 600; t++) { run(a, 1); expect(bad()).toEqual([]); rcsLost ||= a.ships.some(s => s.body.alive && s.body.thrusters?.rcs === 0); }
    expect(rcsLost).toBe(true);
  });
  it('same seed and inputs give the same hash with a 4-wingman fleet', () => {
    const h = (seed: number) => { const a = full(seed); a.orderAllWings('attack'); run(a, 600); return a.stateHash(); };
    expect(h(7)).toBe(h(7)); expect(h(7)).not.toBe(h(8));
  });
  it('the Medium-tier step stays inside the 4 ms budget with 4 wingmen among the 40 ships', () => {
    const a = full(13); a.orderAllWings('defend');
    run(a, 120); const N = 300, t0 = performance.now(); run(a, N); const avg = (performance.now() - t0) / N;
    console.log(`4-wingman arena step: ${avg.toFixed(3)} ms avg, ${a.ships.length} ships`);
    const instrumented = !!(globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } }).__vitest_worker__?.config?.coverage?.enabled;
    expect(avg).toBeLessThan(instrumented ? 25 : 4);
  });
});
