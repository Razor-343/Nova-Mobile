// The live game path: Arena is what the running game steps. These tests drive it exactly as main.ts does (frame time in,
// fixed 60 Hz steps out) and check frame-rate independence, swept hits at tunnelling speeds, flight assist, recoil and delta-v.
import { describe, it, expect, beforeEach } from 'vitest';
import { newPlayer, P } from '../src/sim/game/state';
import { Arena, SimShip, WEAPON_FAMILIES, DEFAULT_BUDGETS } from '../src/sim/game/arena';
import { SHIP } from '../src/content/tables';
import { SIM_DT } from '../src/sim/units';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

function fresh(seedClock = 100): Arena {
  newPlayer('Tester', 0); P.clock = seedClock; P.pos = null; P.hull = 1e9;
  const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); return a;
}
/** Remove every NPC so a scenario is not disturbed by traffic. */
function clear(a: Arena) { for (const s of [...a.ships]) if (!s.isPlayer) { s.dead = true; } a.step(SIM_DT); }
function addTarget(a: Arena, x: number, z: number): SimShip {
  const def = SHIP['skiff']; const s = a.makeShip(def, [], 'independent', 'Dummy', null); s.x = x; s.z = z; s.vx = s.vz = 0; return s;
}

describe('fixed-step runtime', () => {
  const run = (frames: number[]) => {
    const a = fresh(); a.input.up = true; a.input.fire = true; a.input.left = true;
    const near = a.ships.find(s => !s.isPlayer); if (near) a.target = near;
    let i = 0; while (a.sim.tick < 600) a.advance(frames[i++ % frames.length]);
    return a;
  };
  it('the simulation state after 600 steps is identical at 30, 60, 144 fps and with uneven frames', () => {
    const ref = run([1 / 60]).stateHash();
    for (const f of [[1 / 30], [1 / 144], [1 / 20], [0.004, 0.031, 0.011, 0.022, 0.007]]) expect(run(f).stateHash(), String(f)).toBe(ref);
  });
  it('repeating a run gives the same hash, and the run does real work', () => {
    const a = run([1 / 90]), b = run([1 / 90]);
    expect(a.stateHash()).toBe(b.stateHash()); expect(a.sim.tick).toBe(600);
    expect(Math.hypot(a.player.vx, a.player.vz)).toBeGreaterThan(1);
  });
  it('a long stall is clamped instead of running unbounded steps', () => {
    const a = fresh(); expect(a.advance(5)).toBe(5);
  });
});

describe('swept hits on the live path', () => {
  beforeEach(() => { });
  it('a projectile 100 gu per step still hits a small ship (endpoint tests would tunnel)', () => {
    for (const fam of [0, Math.min(2, WEAPON_FAMILIES.length - 1)]) {
      const a = fresh(); clear(a); const p = a.player;
      const t = addTarget(a, p.x + 400, p.z); a.target = t; a.step(SIM_DT);
      const hull0 = t.hull + t.shield;
      // On the target's line: the player drifts a few gu in the settling step, more than a real-size skiff's radius.
      a.sim.projectiles.spawn(p.x + 20, t.z, 6000, 0, 1, 2, 2, fam, p.id);
      for (let i = 0; i < 10; i++) a.step(SIM_DT);
      expect(t.hull + t.shield, `family ${fam}`).toBeLessThan(hull0);
      expect(a.sim.projectiles.count).toBe(0);
    }
  });
  it('a ship that is not hostile and not targeted is not hit (the shot passes through)', () => {
    const a = fresh(); clear(a); const p = a.player; const t = addTarget(a, p.x + 400, p.z); a.target = null; a.step(SIM_DT);
    const hull0 = t.hull + t.shield;
    a.sim.projectiles.spawn(p.x + 20, p.z, 3000, 0, 1, 2, 1, 0, p.id);
    for (let i = 0; i < 20; i++) a.step(SIM_DT);
    expect(t.hull + t.shield).toBe(hull0);
  });
  it('shots stop at asteroids', () => {
    const a = fresh(); const r = a.roids[0]; if (!r) return;
    const hp0 = r.hp; const p = a.player; p.x = r.x - 300; p.z = r.z; a.step(SIM_DT);
    a.sim.projectiles.spawn(r.x - 250, r.z, 5000, 0, 1, 2, 1, 0, p.id);
    for (let i = 0; i < 8; i++) a.step(SIM_DT);
    expect(r.hp).toBeLessThan(hp0);
  });
});

describe('Newtonian flight on the player ship', () => {
  it('assist off: velocity persists when the stick is released; assist on: it settles', () => {
    const drift = (assist: boolean) => {
      const a = fresh(); clear(a); a.assist = assist; const p = a.player; p.vx = 100; p.vz = 0; p.body.input.throttle = 0;
      for (let i = 0; i < 300; i++) a.step(SIM_DT);
      return Math.hypot(p.vx, p.vz);
    };
    expect(drift(false)).toBeGreaterThan(99);
    expect(drift(true)).toBeLessThan(drift(false) * 0.9);
  });
  it('thrusting burns reaction mass: delta-v falls, mass falls, and momentum changes by the impulse', () => {
    const a = fresh(); clear(a); const p = a.player; p.rot = 0; p.vx = p.vz = 0; a.input.up = true;
    const dv0 = a.deltaV(), m0 = p.body.mass;
    for (let i = 0; i < 120; i++) a.step(SIM_DT);
    expect(a.deltaV()).toBeLessThan(dv0); expect(p.body.mass).toBeLessThan(m0); expect(p.vx).toBeGreaterThan(10);
  });
  it('firing recoils the ship against the shot', () => {
    const a = fresh(); clear(a); const p = a.player; p.rot = 0; p.vx = p.vz = 0; a.assist = false;
    const w = p.weapons.find(x => x.w.kind === 'bolt'); if (!w) return;
    a.input.fire = true; for (let i = 0; i < 180; i++) a.step(SIM_DT);
    expect(a.sim.projectiles.count + a.sim.hitCount).toBeGreaterThan(0); expect(p.vx).toBeLessThan(0);
  });
  it('refuel restores the tank', () => {
    const a = fresh(); const p = a.player; p.body.reactionMass = 0; expect(a.deltaV()).toBe(0); a.refuel(); expect(a.deltaV()).toBeCloseTo(a.deltaVFull(), 3);
  });
});

describe('quality budgets reach the simulation', () => {
  it('pool capacity, ship and missile caps come from the tier', () => {
    newPlayer('Tester', 0); P.clock = 5; P.pos = null;
    const a = new Arena({ maxProjectiles: 200, maxMissiles: 3, maxShips: 4, maxParticles: 5 }); a.load(P.sys, -1);
    expect(a.sim.projectiles.capacity).toBe(200); expect(a.ships.length).toBeLessThanOrEqual(4);
    for (let i = 0; i < 50; i++) a.flash(0, 0, 0xffffff, 10); expect(a.fx.length).toBe(5);
  });
});

describe('face-target assist (ISL-71)', () => {
  it('turns the nose onto the target without ever exceeding the hull turn rate, and leaves thrust alone', () => {
    const a = fresh(); clear(a); const t = addTarget(a, -600, 500); a.target = t;
    a.player.rot = 0; a.input.face = true; const rate = a.player.st.turn;
    let peak = 0, thrust = 0;
    for (let i = 0; i < 600; i++) { a.step(SIM_DT); peak = Math.max(peak, Math.abs(a.player.body.angVel)); thrust = Math.max(thrust, a.player.thrust); }
    expect(peak).toBeGreaterThan(0.2); expect(peak).toBeLessThanOrEqual(rate * 1.001); expect(thrust).toBe(0);
    const lp = a.leadPoint() ?? t, want = Math.atan2(lp.z - a.player.z, lp.x - a.player.x), d = Math.atan2(Math.sin(want - a.player.rot), Math.cos(want - a.player.rot));
    expect(Math.abs(d)).toBeLessThan(0.1);
  });
  it('does nothing when off, and manual steering overrides it', () => {
    const a = fresh(); clear(a); a.target = addTarget(a, -600, 500); a.player.rot = 0;
    for (let i = 0; i < 120; i++) a.step(SIM_DT);
    expect(a.player.rot).toBeCloseTo(0, 3);
    a.input.face = true; a.input.left = true; for (let i = 0; i < 30; i++) a.step(SIM_DT);
    expect(a.player.body.angVel).toBeLessThan(0); // left key wins over the assist
  });
});
