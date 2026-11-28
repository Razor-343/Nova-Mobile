// Lasers as point defence, and the ammo-swap delay on beams (ISL-36), on the live arena.
import { describe, expect, it } from 'vitest';
import { SHIP } from '../../src/content/tables';
import type { Arena, SimShip } from '../../src/sim/game/arena';
import { AMMO_SWAP_S, ammoRecord, laserPdCapable, weaponRecord } from '../../src/sim/game/arenaCombat';
import { SIM_DT } from '../../src/sim/units';
import { laserSwarmRate } from './balance';
import { FIELD, M, quietArena, run } from './scenarios';
import type { MountDef } from '../../src/sim/game/arenaCombat';

/** A passive frigate fitted with `fit` against `n` 127 mm missiles launched together from 1,400 gu. */
function salvo(fit: MountDef[], n: number, seed: number, prep?: (a: Arena, d: SimShip) => void) {
  const a = quietArena(seed);
  const def = a.makeShip(SHIP.warden, [], 'hegemony', 'Defender', null, fit);
  def.x = FIELD.x; def.z = FIELD.z; def.hull = 1e6;
  def.energy = 1e4; // no AI on the defender, so no regen: give it the charge for the whole run
  prep?.(a, def);
  const atk = a.makeShip(SHIP.warden, [], 'freehold', 'Launcher', null, [M('msl127')]);
  atk.x = FIELD.x + 1400; atk.z = FIELD.z; atk.combat.mounts[0].rounds = n;
  a.step(SIM_DT);
  const m = atk.combat.mounts[0];
  for (let i = 0; i < n; i++) { m.cooldown = 0; a.fireLauncher(atk, m, def); }
  let beamSteps = 0;
  run(a, 60 * 15, () => { if (def.weapons.some(w => w.beamOn)) beamSteps++; });
  return { st: a.combatStats, def, beamSteps };
}

describe('laser point defence (live arena)', () => {
  it('which lasers defend: XS to M, not L and above', () => {
    expect(['las50', 'las150', 'las300', 'las600', 'las1000', 'las2000'].filter(id => laserPdCapable(weaponRecord(id)))).toEqual(['las50', 'las150', 'las300']);
  });

  it('a laser-only ship shoots down incoming missiles; a ship with no laser (or PD) does not', () => {
    const N = 4;
    let laserKills = 0, laserLaunched = 0, controlKills = 0, laserHits = 0, controlHits = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const l = salvo([M('las300'), M('las150')], N, seed);
      laserLaunched += l.st.launches; laserKills += l.st.laserIntercepts; laserHits += l.st.missileHits;
      expect(l.st.intercepts).toBe(l.st.laserIntercepts); // nothing else aboard can intercept
      expect(l.beamSteps).toBeGreaterThan(0); // the beam renders while it burns
      const c = salvo([M('rail40')], N, seed);
      controlKills += c.st.intercepts; controlHits += c.st.missileHits;
      expect(c.st.laserPdSeconds).toBe(0);
    }
    console.log(`laser PD: ${laserKills}/${laserLaunched} intercepted, ${laserHits} hits; railgun control: ${controlKills} intercepted, ${controlHits} hits`);
    expect(laserLaunched).toBe(N * 3);
    expect(laserKills / laserLaunched).toBeGreaterThanOrEqual(0.5);
    expect(controlKills).toBe(0);
    expect(laserHits).toBeLessThan(controlHits);
  });

  it('respects power: a drained ship cannot burn missiles down', () => {
    const r = salvo([M('las300'), M('las150')], 4, 1, (_a, d) => { d.energy = 0; });
    expect(r.st.laserIntercepts).toBe(0);
    expect(r.st.laserPdSeconds).toBe(0);
  });

  it('respects heat: a laser at its heat limit holds fire', () => {
    const r = salvo([M('las300')], 4, 1, (a, d) => {
      const m = d.combat.mounts[0];
      // Pin the mount above its cut-out every step.
      const step = a.step.bind(a);
      a.step = (dt?: number) => { m.heat.heat = 1e9; step(dt); };
    });
    expect(r.st.laserIntercepts).toBe(0);
  });

  it('does what the balance matrix credits it with: kills per second near laserSwarmRate', () => {
    // One missile into one las300: time with the beam on target until it dies, against the matrix's rate.
    const w = weaponRecord('las300');
    const r = salvo([M('las300')], 1, 2);
    expect(r.st.laserIntercepts).toBe(1);
    const rate = laserSwarmRate(w, ammoRecord(w.defaultAmmo!));
    const killTime = r.st.laserPdSeconds + 0.3; // settle time is not beam time
    console.log(`las300 vs msl127: beam ${r.st.laserPdSeconds.toFixed(3)} s, kill ${killTime.toFixed(3)} s; matrix rate ${rate.toFixed(2)}/s (${(1 / rate).toFixed(3)} s)`);
    expect(killTime).toBeCloseTo(1 / rate, 1);
  });
});

describe('beam ammo swap delay (live arena)', () => {
  it('no damage, energy use or beam render until the swap delay expires, then it fires again', () => {
    const a = quietArena(4);
    const shooter = a.spawnCombatant({ def: SHIP.warden, faction: 'hegemony', x: FIELD.x, z: FIELD.z, mounts: [M('las150', undefined, true)] });
    const target = a.makeShip(SHIP.warden, [], 'freehold', 'Hulk', null, []); // no AI: it sits still
    target.x = FIELD.x + 150; target.z = FIELD.z; target.hull = 1e6;
    const m = shooter.combat.mounts[0];
    run(a, 120);
    expect(m.fired).toBeGreaterThan(0); // it engages before the swap
    const other = m.ammo.id === 'laser-cw' ? 'laser-pulse' : 'laser-cw';
    expect(a.setAmmo(shooter, 0, ammoRecord(other))).toBe(true);
    const fired = m.fired, hits = target.combat.stats.hitsTaken, shots = shooter.combat.stats.shots;
    let hull = target.hull, energy = shooter.energy, rendered = 0, drained = 0;
    const steps = Math.floor((AMMO_SWAP_S - 0.05) / SIM_DT);
    run(a, steps, () => {
      if (shooter.weapons[0].beamOn) rendered++;
      if (shooter.energy < energy - 1e-9) drained++;
      if (target.hull < hull - 1e-9) hull = -1;
      energy = shooter.energy; if (hull >= 0) hull = target.hull;
    });
    expect([m.fired - fired, target.combat.stats.hitsTaken - hits, shooter.combat.stats.shots - shots, rendered, drained, hull < 0]).toEqual([0, 0, 0, 0, 0, false]);
    run(a, 30);
    expect(m.fired).toBeGreaterThan(fired);
    expect(target.combat.stats.hitsTaken).toBeGreaterThan(hits);
  });
});
