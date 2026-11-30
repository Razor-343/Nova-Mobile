// Acceptance tests (addendum A7, ISL-29): determinism over 10,000 steps, PD intercept rate falls with salvo size,
// sim step budget, plus behaviour checks for the composed engagement.
import { describe, expect, it } from 'vitest';
import { CombatSandbox, DEFAULT_MISSILE, SandboxShip } from '../../src/sim/combat';
import { MAX_PROJECTILES, MAX_SHIPS } from '../../src/sim/units';
import { ammo, battle, salvo, ship } from './fixtures';

describe('determinism', () => {
  it('same seed -> identical combat state after 10,000 steps', () => {
    const a = battle(1234, 6), b = battle(1234, 6);
    for (let i = 0; i < 10000; i++) { a.step(); b.step(); }
    expect(a.world.tick).toBe(10000);
    expect(a.hash()).toBe(b.hash());
    expect(a.stats).toEqual(b.stats);
    // The run exercised the modules, so the hash covers real combat.
    expect(a.stats.gunShots).toBeGreaterThan(50);
    expect(a.stats.pdShots).toBeGreaterThan(50);
    expect(a.stats.missilesLaunched).toBeGreaterThan(10);
    expect(a.stats.penetrations + a.stats.ricochets).toBeGreaterThan(10);
  });
  it('different seed -> different outcome', () => {
    const a = battle(1, 4), b = battle(2, 4);
    for (let i = 0; i < 2000; i++) { a.step(); b.step(); }
    expect(a.hash()).not.toBe(b.hash());
  });
});

describe('point-defence saturation (A7 curve)', () => {
  const SIZES = [1, 2, 4, 8, 16, 32, 60];
  const rate = (n: number) => {
    let launched = 0, intercepted = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { sb } = salvo(seed, n);
      for (let s = 0; s < 60 * 15; s++) sb.step();
      launched += sb.stats.missilesLaunched; intercepted += sb.stats.intercepts;
    }
    return intercepted / launched;
  };
  it('intercept rate falls as salvo size rises, and a big salvo gets through a single screen', () => {
    const curve = SIZES.map(rate);
    for (let i = 1; i < curve.length; i++) expect(curve[i]).toBeLessThanOrEqual(curve[i - 1] + 0.02);
    expect(curve[0]).toBeGreaterThan(0.9);
    expect(curve[curve.length - 1]).toBeLessThan(0.5);
    expect(curve[curve.length - 1]).toBeLessThan(curve[0] - 0.4);
  });
  it('leakers hit the defender', () => {
    const { sb, def } = salvo(3, 32);
    for (let s = 0; s < 60 * 15; s++) sb.step();
    expect(sb.stats.missileHits).toBeGreaterThan(0);
    expect(def.combat.structure).toBeLessThan(def.combat.maxStructure);
  });
  it('more mounts stop more of the same salvo', () => {
    const one = salvo(5, 16, 1), three = salvo(5, 16, 3);
    for (let s = 0; s < 60 * 15; s++) { one.sb.step(); three.sb.step(); }
    expect(three.sb.stats.intercepts).toBeGreaterThan(one.sb.stats.intercepts);
  });
});

const instrumented = (): boolean => !!(globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } }).__vitest_worker__?.config?.coverage?.enabled;

describe('step budget (A2: <= 4 ms at Medium-tier load)', () => {
  it('40 ships, 60 missiles and ~1,500 projectiles step inside the budget', () => {
    const sb = battle(9, MAX_SHIPS / 2, { projectileCapacity: MAX_PROJECTILES, missileCapacity: 60 });
    const p = sb.world.projectiles;
    // Keep the pool full of live rounds crossing the fight (on top of what fire control spawns).
    const topUp = () => {
      for (let k = 0; p.count < MAX_PROJECTILES && k < 400; k++) {
        const s = sb.ships[(p.count + k) % sb.ships.length];
        if (!s.alive) continue;
        const a = sb.rng.next() * Math.PI * 2;
        p.spawn(s.body.x + Math.cos(a) * 10, s.body.y + Math.sin(a) * 10, Math.cos(a) * 900, Math.sin(a) * 900, 0.001, 0.5, 1.2, 1, s.body.id);
      }
    };
    for (let i = 0; i < 120; i++) { topUp(); sb.step(); } // warm up (JIT)
    let ms = 0, peakProjectiles = 0, peakMissiles = 0;
    const N = 300;
    for (let i = 0; i < N; i++) {
      topUp();
      peakProjectiles = Math.max(peakProjectiles, p.count);
      peakMissiles = Math.max(peakMissiles, sb.missiles.filter(m => m.alive).length);
      const t0 = performance.now(); sb.step(); ms += performance.now() - t0;
    }
    const avg = ms / N;
    console.log(`combat step: ${avg.toFixed(3)} ms avg over ${N} steps; ${sb.ships.length} ships, peak ${peakProjectiles} projectiles, peak ${peakMissiles} missiles, ${sb.debris.count} debris`);
    expect(sb.ships.length).toBe(MAX_SHIPS);
    expect(peakProjectiles).toBeGreaterThanOrEqual(MAX_PROJECTILES - 50);
    expect(peakMissiles).toBeGreaterThan(20);
    // As in a7.test.ts: the budget is asserted on uninstrumented runs (npx vitest run); V8 coverage slows src/ several-fold.
    expect(avg).toBeLessThan(instrumented() ? 25 : 4);
  });
});

describe('engagement behaviour', () => {
  const run = (sb: CombatSandbox, steps: number) => { for (let i = 0; i < steps; i++) sb.step(); return sb; };
  it('a long battle destroys and cripples ships, cooks off magazines, makes debris that hits things', () => {
    let destroyed = 0, cooked = 0, debrisHits = 0, crippled = 0, decoyed = 0, hot = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const sb = run(battle(seed, 6), 6000);
      destroyed += sb.stats.shipsDestroyed; cooked += sb.stats.cookOffs; debrisHits += sb.stats.debrisHits; decoyed += sb.stats.decoyed;
      crippled += sb.ships.filter(s => s.combat.crippled).length;
      hot += sb.ships.filter(s => s.thermal.heat > 0).length;
    }
    expect(destroyed).toBeGreaterThan(0);
    expect(cooked).toBeGreaterThan(0);
    expect(debrisHits).toBeGreaterThan(0);
    expect(decoyed).toBeGreaterThan(0);
    expect(hot).toBeGreaterThan(0);
    expect(crippled + destroyed).toBeGreaterThan(0);
  });
  it('hard burns fatigue the crew', () => {
    const sb = new CombatSandbox({ seed: 3 });
    const s = sb.addShip(ship(0, 0, 0, { gun: undefined, pd: undefined, missiles: undefined }));
    sb.addShip(ship(1, 2000, 0, { passive: true, gun: undefined, pd: undefined, missiles: undefined }));
    let peak = 0;
    for (let i = 0; i < 300; i++) { sb.step(); peak = Math.max(peak, s.crew.fatigue); }
    expect(s.lastG).toBeGreaterThan(3);
    expect(peak).toBeGreaterThan(0);
  });
  it('a mobility-killed ship drifts; a powerless ship stops its point defence', () => {
    const sb = new CombatSandbox({ seed: 4 });
    const s = sb.addShip(ship(0, 0, 0, { vx: 10 }));
    sb.addShip(ship(1, 1500, 0, { passive: true, gun: undefined, missiles: undefined }));
    for (const [i, c] of s.combat.components.entries()) if (c.zone === 'drive' || c.zone === 'reactor') s.combat.damageComponent(i, 1e9, sb.rng);
    sb.step();
    expect(s.combat.crippled).toBe(true);
    expect(s.body.input.throttle).toBe(0);
    expect(s.pd!.mounts.every(m => m.rateFactor === 0)).toBe(true);
  });
  it('launch refuses with no missiles, no free slot, or a dead launcher', () => {
    const sb = new CombatSandbox({ seed: 5, missileCapacity: 1 });
    const a = sb.addShip(ship(0, 0, 0, { missiles: { count: 3, warhead: ammo('pay-blastfrag'), calibreMm: 178, interval: 1e9 } }));
    const b = sb.addShip(ship(1, 1000, 0, { missiles: undefined }));
    const none = sb.addShip(ship(0, 0, 100, { missiles: undefined }));
    expect(sb.launch(none, b)).toBeNull();
    expect(sb.launch(a, b, DEFAULT_MISSILE)).not.toBeNull();
    expect(sb.launch(a, b)).toBeNull(); // pool of one is busy
    a.body.alive = false;
    expect(sb.launch(a, b)).toBeNull();
    expect(a.team).toBe(0); expect(b.alive).toBe(true);
    expect((none as SandboxShip).missilesLeft).toBe(0);
  });
  it('IR missiles are drawn off by flares', () => {
    let decoyed = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const sb = new CombatSandbox({ seed });
      const def = sb.addShip(ship(0, 0, 0, { passive: true, pd: undefined, gun: undefined, missiles: undefined, countermeasures: { flare: 6 } }));
      const atk = sb.addShip(ship(1, 1200, 0, { passive: true, pd: undefined, gun: undefined, missiles: { count: 4, warhead: ammo('pay-blastfrag'), calibreMm: 178, interval: 1e9 } }));
      for (let i = 0; i < 4; i++) sb.launch(atk, def, { ...DEFAULT_MISSILE, seeker: 'ir', eccm: 0 });
      run(sb, 60 * 12);
      decoyed += sb.stats.decoyed;
      expect(def.cm.flare).toBeLessThan(6);
    }
    expect(decoyed).toBeGreaterThan(0);
  });
});
