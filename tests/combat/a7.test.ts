// Addendum A7 acceptance tests on the live arena (ISL-21c): the point-defence saturation curve, the ammo balance
// matrix across every ammo type, and the Medium-tier step budget (<= 4 ms at 40 ships, ~1,500 projectiles, 60 missiles).
import { describe, expect, it } from 'vitest';
import { AMMO, WEAPONS } from '../../src/content';
import { ENGAGEMENT_CLASSES } from '../../src/content/schema';
import { SHIP } from '../../src/content/tables';
import type { SimShip } from '../../src/sim/game/arena';
import { MAX_PROJECTILES, MAX_SHIPS, SIM_DT } from '../../src/sim/units';
import { balanceMatrix, bestPerClass, reachable, weaponMatrix } from './balance';
import { ESCORT_FIT, FIELD, LINE_FIT, M, quietArena, run } from './scenarios';

describe('A7: point-defence intercept rate falls as salvo size rises (live arena)', () => {
  const SIZES = [1, 2, 4, 8, 16, 32, 48];
  /** A passive frigate with two 20 mm PDCs against `n` IR missiles launched together from 1,400 gu (8 per launching ship). */
  const salvo = (n: number, seed: number) => {
    const a = quietArena(seed);
    const def = a.makeShip(SHIP.warden, [], 'hegemony', 'Defender', null, [M('pdc20'), M('pdc20')]);
    def.x = FIELD.x; def.z = FIELD.z; def.hull = 1e6; // survive the leakers so every missile is counted
    const atks = Array.from({ length: Math.ceil(n / 8) }, (_, k) => {
      const s = a.makeShip(SHIP.warden, [], 'freehold', 'Launcher', null, [M('msl127')]);
      s.x = FIELD.x + 1400; s.z = FIELD.z + (k - 3) * 60; s.combat.mounts[0].rounds = 8;
      return s;
    });
    a.step(SIM_DT);
    for (let i = 0; i < n; i++) { const m = atks[i >> 3].combat.mounts[0]; m.cooldown = 0; a.fireLauncher(atks[i >> 3], m, def); }
    run(a, 60 * 15);
    return a.combatStats;
  };
  const rate = (n: number) => {
    let launched = 0, intercepted = 0;
    for (let seed = 1; seed <= 3; seed++) { const st = salvo(n, seed); launched += st.launches; intercepted += st.intercepts; }
    expect(launched).toBe(n * 3);
    return intercepted / launched;
  };
  it('the curve falls monotonically and a big salvo saturates a single screen', () => {
    const curve = SIZES.map(rate);
    console.log('PD intercept rate by salvo size:', SIZES.map((n, i) => `${n}: ${curve[i].toFixed(2)}`).join(', '));
    for (let i = 1; i < curve.length; i++) expect(curve[i]).toBeLessThanOrEqual(curve[i - 1] + 0.02);
    expect(curve[0]).toBeGreaterThan(0.9);
    expect(curve[curve.length - 1]).toBeLessThan(0.3);
  });
  it('leakers hit the defender', () => {
    expect(salvo(16, 2).missileHits).toBeGreaterThan(0);
  });
});

describe('A7: ammo balance matrix (every ammo type x every engagement class)', () => {
  const rows = balanceMatrix();
  it('covers every ammo type (>= 25) and every class, computed by the combat model', () => {
    expect(rows.length).toBe(AMMO.length);
    expect(rows.length).toBeGreaterThanOrEqual(25);
    console.log('ammo balance matrix (fraction of target destroyed per second of fire):');
    console.table(Object.fromEntries(rows.map(r => [r.ammo, { weapon: r.weapon, ...Object.fromEntries(ENGAGEMENT_CLASSES.map(c => [c, Number(r.score[c].toPrecision(3))])) }])));
    for (const r of rows) for (const c of ENGAGEMENT_CLASSES) expect(Number.isFinite(r.score[c]) && r.score[c] >= 0, `${r.ammo}/${c}`).toBe(true);
    // Every class has something that works against it.
    for (const c of ENGAGEMENT_CLASSES) expect(rows.some(r => r.score[c] > 0), c).toBe(true);
  });
  it('the best ammo is not the same type in every class, and none is best in more than two', () => {
    const best = bestPerClass(rows);
    console.log('best ammo per class:', best);
    expect(new Set(Object.values(best)).size).toBeGreaterThan(1);
    const wins = new Map<string, number>();
    for (const a of Object.values(best)) wins.set(a, (wins.get(a) ?? 0) + 1);
    expect(Math.max(...wins.values())).toBeLessThanOrEqual(2);
  });
  it('loading decisions: for (nearly) every weapon with several ammo types, the right round depends on the target', () => {
    let varied = 0, total = 0;
    const same: string[] = [];
    for (const w of WEAPONS) {
      const wr = weaponMatrix(w);
      if (wr.length < 3) continue;
      const cls = reachable(wr);
      if (cls.length < 2) continue;
      const b = bestPerClass(wr);
      total++;
      if (new Set(cls.map(c => b[c])).size > 1) varied++; else same.push(`${w.id}: ${b[cls[0]]}`);
    }
    console.log(`weapons whose best ammo varies by class: ${varied}/${total}; always the same: ${same.join(', ') || 'none'}`);
    expect(total).toBeGreaterThan(30);
    expect(varied / total).toBeGreaterThanOrEqual(0.9);
  });
});

/** True when this run collects coverage (Vitest worker config). */
const instrumented = (): boolean => !!(globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } }).__vitest_worker__?.config?.coverage?.enabled;

describe('A7: Medium-tier step budget on the live arena (A2: <= 4 ms)', () => {
  it('40 ships fighting, ~1,500 projectiles and 60 missiles in flight step inside the budget', () => {
    const a = quietArena(9);
    const ships: SimShip[] = [];
    for (let i = 0; ships.length < MAX_SHIPS; i++) for (const [f, dx] of [['hegemony', -500], ['freehold', 500]] as const) {
      const s = a.spawnCombatant({ def: SHIP[i % 2 ? 'sentinel' : 'warden'], faction: f, x: FIELD.x + dx, z: FIELD.z + (i - 10) * 50, rot: dx < 0 ? 0 : Math.PI,
        mounts: i % 2 ? ESCORT_FIT() : LINE_FIT(), mods: ['armor2', 'shield2'] });
      s.hull = 1e6; // keep the full load for the whole measurement
      ships.push(s);
    }
    const p = a.sim.projectiles;
    // Keep the pool full of live rounds crossing the fight, on top of what fire control spawns.
    const topUp = () => {
      for (let k = 0; p.count < MAX_PROJECTILES - 20 && k < 400; k++) {
        const s = ships[(p.count + k) % ships.length], ang = a.crng.next() * Math.PI * 2;
        p.spawn(s.x + Math.cos(ang) * 30, s.z + Math.sin(ang) * 30, Math.cos(ang) * 900, Math.sin(ang) * 900, 0.001, 1, 1.2, 1, s.id);
      }
    };
    // Keep 60 missiles in flight through the real launch path.
    const live = () => a.missiles.filter(x => x.m.alive).length;
    const keepMissiles = () => {
      let n = live();
      for (const s of ships) {
        if (n >= 60) break;
        const m = s.combat.mounts.find(x => x.def.weapon.id === 'msl70')!;
        const t = ships.find(o => o.faction !== s.faction)!;
        m.cooldown = 0; m.rounds = 99; m.heat.heat = 0;
        if (a.fireLauncher(s, m, t)) n++;
      }
    };
    for (let i = 0; i < 120; i++) { topUp(); keepMissiles(); a.step(SIM_DT); } // warm up (JIT)
    let ms = 0, peakP = 0, peakM = 0;
    const N = 300;
    for (let i = 0; i < N; i++) {
      topUp(); keepMissiles();
      peakP = Math.max(peakP, p.count); peakM = Math.max(peakM, live());
      const t0 = performance.now(); a.step(SIM_DT); ms += performance.now() - t0;
    }
    const avg = ms / N;
    console.log(`arena step: ${avg.toFixed(3)} ms avg over ${N} steps; ${a.ships.length - 1} ships + player, peak ${peakP} projectiles, peak ${peakM} missiles, ${a.debris.count} debris, ${a.combatStats.pdShots} PD rounds`);
    expect(a.ships.length - 1).toBe(MAX_SHIPS);
    expect(peakP).toBeGreaterThanOrEqual(MAX_PROJECTILES - 60);
    expect(peakM).toBe(60);
    expect(a.combatStats.pdShots).toBeGreaterThan(0);
    // V8 coverage instrumentation slows src/ several-fold, so the budget is asserted on uninstrumented runs
    // (npx vitest run); under coverage only a sanity bound applies.
    expect(avg).toBeLessThan(instrumented() ? 25 : 4);
  });
});
