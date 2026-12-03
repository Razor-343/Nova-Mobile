// ISL-21c: the live arena runs the combat sim. Player and AI ships fire from hardpoint mounts with magazines, rounds
// resolve through shields, armour facings, penetration and hit locations, missiles are seeker bodies that point
// defence shoots down and countermeasures seduce, and heat, g-load and debris act on every ship alike.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MODULES, SHIP } from '../../src/content/tables';
import { AMMO } from '../../src/content';
import { migrateSave } from '../../src/save/migrate';
import { setPlayer, P } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS, SimShip } from '../../src/sim/game/arena';
import {
  BRIDGE, CombatMount, HULL_MJ, MAX_SHOT_RATE, MAX_SHOT_RATE_LOW, ammoRecord, mountDef, mountsForModule, mountsForModules, weaponRecord,
} from '../../src/sim/game/arenaCombat';
import { fits } from '../../src/sim/ai/tactics';
import { FIRE_PRESETS } from '../../src/sim/combat/view';
import { FORE, AFT } from '../../src/sim/combat/armour';
import { roundMassKg } from '../../src/sim/combat/penetration';
import { SIM_DT } from '../../src/sim/units';
import { FIELD, M, a5Fleets, quietArena, run } from './scenarios';

/** A stationary target with no AI (it still runs point defence, heat and damage control). */
function dummy(a: Arena, faction: string, x: number, z: number, hull = 'warden', mounts = [M('pdc20')]): SimShip {
  const s = a.makeShip(SHIP[hull], [], faction, 'Target', null, mounts);
  s.x = x; s.z = z; s.vx = s.vz = 0; s.rot = 0;
  return s;
}

describe('legacy weapon modules bridge to weapon records (saves keep working)', () => {
  it('every weapon module and point-defence grid gets mounts whose ammo fits', () => {
    let n = 0;
    for (const m of MODULES) {
      if (!m.w && m.fam !== 'pd') continue;
      const ms = mountsForModule(m);
      expect(ms.length, m.id).toBeGreaterThan(0);
      for (const d of ms) { expect(fits(d.weapon, d.ammo), `${m.id}: ${d.weapon.id}/${d.ammo.id}`).toBe(true); n++; }
    }
    expect(n).toBeGreaterThan(30);
    for (const fam of Object.keys(BRIDGE)) expect(MODULES.some(m => m.fam === fam), fam).toBe(true);
  });
  it('the starter fit is a coilgun with slugs; flak turrets are point defence', () => {
    const ms = mountsForModules(['reactor1', 'pulse1', 'shield1', 'flak2']);
    expect(ms.map(m => [m.weapon.id, m.ammo.id, m.role])).toEqual([['coil20', 'rail-ferrous', 'gun'], ['pdc25', 'pdc-ball', 'pd']]);
  });
  it('an existing v1 save loads and its ship fights in the combat arena', () => {
    const p = migrateSave(JSON.parse(readFileSync('tests/fixtures/save-v1.json', 'utf8')));
    expect(p).not.toBeNull();
    setPlayer(p!); P.pos = { x: FIELD.x, z: FIELD.z };
    const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); a.ambient = false;
    for (const s of a.ships) if (!s.isPlayer) s.dead = true;
    a.step(SIM_DT);
    const me = a.player;
    expect(me.combat.mounts.map(m => m.def.weapon.id)).toEqual(['coil20']);
    expect(me.hull).toBe(58);
    const t = dummy(a, 'redwake', me.x + 300, me.z, 'gnat', []);
    a.target = t; me.rot = 0; a.input.fire = true;
    run(a, 240);
    expect(me.combat.mounts[0].rounds).toBeLessThan(me.combat.mounts[0].maxRounds);
    expect(t.combat.stats.hitsTaken).toBeGreaterThan(0);
    expect(P.hull).toBe(me.hull);
  });
  it('ammo without refCalibreMm keeps its stated mass at any calibre (no scaling)', () => {
    const noRef = AMMO.filter(x => x.refCalibreMm === undefined);
    expect(noRef.length).toBeGreaterThan(0);
    for (const x of noRef) expect(roundMassKg(x, 20)).toBe(x.massKg);
    const plain = { ...ammoRecord('ap-core'), refCalibreMm: undefined };
    const m = new CombatMount(mountDef('ac57'), MAX_SHOT_RATE);
    m.load(plain, MAX_SHOT_RATE); expect(m.roundKg).toBe(plain.massKg);
    m.load(ammoRecord('ap-core'), MAX_SHOT_RATE); expect(m.roundKg).toBeCloseTo(roundMassKg(ammoRecord('ap-core'), 57), 9);
    expect(m.roundKg).not.toBe(plain.massKg);
  });
});

describe('player and AI ships fight through the same systems', () => {
  it('firing spends rounds from the magazine, heats the weapon and recoils the ship; a full magazine weighs more', () => {
    const a = quietArena(1); const p = a.player;
    const ammo0 = p.body.ammoMass, m = p.combat.mounts[0];
    expect(ammo0).toBeGreaterThan(20);
    p.rot = 0; p.vx = p.vz = 0; a.assist = false; a.input.fire = true;
    run(a, 120);
    expect(m.rounds).toBeLessThan(m.maxRounds);
    expect(m.fired).toBeGreaterThan(5);
    expect(m.heat.heat + p.combat.thermal.heat).toBeGreaterThan(0);
    expect(p.body.ammoMass).toBeLessThan(ammo0);
    expect(p.vx).toBeLessThan(0);
  });
  it('the same round does the same damage to the player as to an NPC (no special-case hit rules)', () => {
    const hits = (victimIsPlayer: boolean) => {
      const a = quietArena(2);
      const shooter = dummy(a, 'freehold', FIELD.x, FIELD.z, 'warden', []);
      let victim: SimShip;
      if (victimIsPlayer) { P.ship = 'warden'; P.mods = []; a.refit(); victim = a.player; victim.shield = 0; shooter.angry = true; }
      else { victim = dummy(a, 'hegemony', 0, 0, 'warden', []); victim.shield = 0; }
      victim.x = FIELD.x + 200; victim.z = FIELD.z; victim.vx = victim.vz = 0; victim.rot = Math.PI; // bow toward the shooter
      const h0 = victim.hull;
      a.sim.projectiles.spawn(FIELD.x + 30, FIELD.z, 1800, 0, 0.003, 2, 1, 4, shooter.id); // a cannon round, square on the bow
      run(a, 20);
      return { lost: h0 - victim.hull, fore: victim.combat.stats.facingHits[FORE], armour: victim.combat.hull.armour.mm[FORE] };
    };
    const npc = hits(false), player = hits(true);
    expect(npc.lost).toBeGreaterThan(0);
    expect(npc.fore).toBe(1);
    expect(player.lost).toBeCloseTo(npc.lost, 6);
    expect(player.armour).toBeCloseTo(npc.armour, 6);
  });
  it('armour facings: the bow plate stops a cannon round that goes through the thin stern plate', () => {
    const hit = (rot: number) => {
      const a = quietArena(3);
      const sh = dummy(a, 'freehold', FIELD.x, FIELD.z, 'gnat', []);
      const v = dummy(a, 'hegemony', FIELD.x + 200, FIELD.z, 'tribune', []); v.shield = 0; v.rot = rot;
      const hp0 = v.combat.hull.components.reduce((n, k) => n + k.hp, 0);
      a.sim.projectiles.spawn(FIELD.x + 30, FIELD.z, 900, 0, 0.003, 2, 1, 3, sh.id); // 25 mm armour-piercing, square on
      for (let i = 0; i < 30 && !v.combat.stats.hitsTaken; i++) a.step(SIM_DT); // measure before damage control repairs it
      const st = v.combat.stats;
      return { facing: st.facingHits.findIndex(n => n > 0), pen: st.penetrationsTaken, stopped: st.stoppedTaken, interior: hp0 - v.combat.hull.components.reduce((n, k) => n + k.hp, 0) };
    };
    const bow = hit(Math.PI), stern = hit(0);
    expect(bow.facing).toBe(FORE); expect(stern.facing).toBe(AFT);
    expect(bow).toMatchObject({ pen: 0, stopped: 1 });
    expect(stern.pen).toBe(1);
    expect(stern.interior).toBeGreaterThan(bow.interior);
  });
  it('point defence shoots down an incoming missile on the live path', () => {
    let launched = 0, intercepted = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const a = quietArena(seed);
      const def = dummy(a, 'hegemony', FIELD.x, FIELD.z, 'warden', [M('pdc20'), M('pdc20')]);
      const atk = dummy(a, 'freehold', FIELD.x + 1300, FIELD.z, 'warden', [M('msl127')]);
      a.step(SIM_DT);
      expect(a.fireLauncher(atk, atk.combat.mounts[0], def)).toBe(true);
      launched++;
      run(a, 60 * 10);
      intercepted += a.combatStats.intercepts;
      expect(def.combat.stats.pdShots).toBeGreaterThan(0);
    }
    expect(intercepted).toBeGreaterThanOrEqual(2);
    expect(intercepted).toBeLessThanOrEqual(launched);
  });
  it('flares draw infra-red missiles off a ship without point defence', () => {
    let decoyed = 0, hits = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const a = quietArena(seed);
      const def = dummy(a, 'hegemony', FIELD.x, FIELD.z, 'gnat', []);
      const atk = dummy(a, 'freehold', FIELD.x + 1200, FIELD.z, 'warden', [M('msl127')]);
      a.step(SIM_DT);
      const m = atk.combat.mounts[0];
      for (let i = 0; i < 3; i++) { m.cooldown = 0; a.fireLauncher(atk, m, def); }
      run(a, 60 * 10);
      decoyed += a.combatStats.decoyed; hits += a.combatStats.missileHits;
      expect(def.combat.cm.flare).toBeLessThan(4);
    }
    expect(decoyed).toBeGreaterThan(0);
    expect(hits).toBeLessThan(12);
  });
  it('a hot ship runs its radiators out, and an overheating weapon fires slower', () => {
    const a = quietArena(4);
    const s = a.spawnCombatant({ def: SHIP.warden, faction: 'hegemony', x: FIELD.x, z: FIELD.z, mounts: [M('rail40'), M('rail40'), M('rail40'), M('rail40')] });
    s.combat.thermal.heat = s.combat.thermal.spec.sinkCapacity * 0.9;
    for (const m of s.combat.mounts) m.heat.heat = m.heat.spec.capacity * 0.95;
    a.step(SIM_DT);
    expect(s.combat.thermal.extended).toBe(true);
    expect(s.combat.mounts[0].heat.rateFactor).toBeLessThan(1);
  });
  it('hard burns tire the crew and fatigue degrades aim', () => {
    const a = quietArena(5);
    P.ship = 'stiletto'; P.mods = ['thruster1']; a.refit();
    const p = a.player; p.rot = 0; p.vx = p.vz = 0; a.input.up = true; a.assist = false;
    run(a, 60 * 8);
    expect(p.combat.lastG).toBeGreaterThan(3);
    expect(p.combat.crew.fatigue).toBeGreaterThan(0);
    expect(p.combat.crew.accuracyFactor).toBeLessThan(1);
  });
  it('a destroyed ship leaves debris that flies and can hit things', () => {
    const a = quietArena(6);
    const v = dummy(a, 'freehold', FIELD.x, FIELD.z, 'warden', []);
    v.hull = 0.01; v.shield = 0;
    a.sim.projectiles.spawn(FIELD.x - 100, FIELD.z, 1500, 0, 0.003, 2, 1, 4, a.player.id);
    a.target = v; run(a, 10);
    expect(v.dead).toBe(true);
    expect(a.debris.count).toBeGreaterThan(10);
    expect(a.combatStats.shipsDestroyed).toBe(1);
  });
});

describe('fire-control presets and the HUD view-model', () => {
  it('defensive holds the launchers; balanced and alpha fire them', () => {
    const launches = (preset: 'defensive' | 'balanced' | 'alpha') => {
      const a = quietArena(7);
      P.ship = 'warden'; P.mods = ['reactor3', 'seeker2']; a.refit();
      const p = a.player; p.x = FIELD.x; p.z = FIELD.z;
      const t = dummy(a, 'redwake', FIELD.x + 600, FIELD.z, 'gnat', []);
      a.target = t; a.preset = preset; a.input.fire2 = true;
      run(a, 120);
      return a.combatStats.launches;
    };
    expect(launches('defensive')).toBe(0);
    expect(launches('balanced')).toBeGreaterThan(0);
    expect(launches('alpha')).toBeGreaterThan(0);
  });
  it('combatView exposes presets, own status, ordnance with trajectories and threat rings', () => {
    const a = quietArena(8);
    P.ship = 'warden'; P.mods = ['reactor3', 'flak2', 'flak2']; a.refit();
    const p = a.player; p.x = FIELD.x; p.z = FIELD.z; p.vx = p.vz = 0;
    const atk = dummy(a, 'redwake', FIELD.x + 1000, FIELD.z, 'warden', [M('msl127'), M('ac40', undefined, true)]); // inside its jammer's burn-through
    run(a, 20);
    a.fireLauncher(atk, atk.combat.mounts[0], p);
    run(a, 20);
    a.target = atk;
    const v = a.combatView();
    expect(v.presets.map(x => x.id)).toEqual([...FIRE_PRESETS]);
    expect(v.preset).toBe('balanced');
    expect(v.self.mounts.map(m => m.role)).toEqual(['pd', 'pd']);
    expect(v.self.armour).toEqual([1, 1, 1, 1]);
    const o = v.ordnance.find(x => x.kind === 'missile');
    expect(o).toBeDefined();
    expect(o!.hostile).toBe(true);
    expect(o!.path.length).toBeGreaterThanOrEqual(4);
    expect(o!.timeToImpact).toBeGreaterThan(0);
    expect(v.rings.some(r => r.kind === 'pd' && r.shipId === p.id)).toBe(true);
    expect(v.rings.some(r => r.kind === 'threat' && r.shipId === atk.id)).toBe(true);
    expect(v.target?.id).toBe(atk.id);
    expect(JSON.parse(JSON.stringify(v)).tick).toBe(v.tick); // plain data
  });
  it('setAmmo swaps only rounds that fit, and the swap costs fire time', () => {
    const a = quietArena(9); const p = a.player; const m = p.combat.mounts[0];
    expect(a.setAmmo(p, 0, ammoRecord('pdc-ball'))).toBe(false);
    expect(a.setAmmo(p, 0, ammoRecord('rail-frag'))).toBe(true);
    expect(m.ammo.id).toBe('rail-frag'); expect(m.cooldown).toBeGreaterThan(1);
  });
  it('Low tier merges bursts into packets: half the projectiles, same rounds per second', () => {
    const hi = new CombatMount(mountDef('pdc20'), MAX_SHOT_RATE), lo = new CombatMount(mountDef('pdc20'), MAX_SHOT_RATE_LOW);
    expect(lo.shotRate).toBe(hi.shotRate / 2);
    expect(lo.shotRate * lo.packet).toBeCloseTo(hi.shotRate * hi.packet, 9);
    expect(lo.shotRate * lo.packet).toBeCloseTo(weaponRecord('pdc20').rpm / 60, 9);
  });
});

describe('rounds in flight keep the ammo they were fired with', () => {
  it('a torpedo keeps its warhead when its launcher swaps ammo after launch', () => {
    const torpedo = (swap: 'none' | 'after' | 'before') => {
      const a = quietArena(5);
      const atk = dummy(a, 'freehold', FIELD.x, FIELD.z, 'warden', [M('torp533', 'torp-blast')]);
      const t = dummy(a, 'hegemony', FIELD.x + 700, FIELD.z, 'warden', []); t.shield = 0; t.hull = 100000;
      a.step(SIM_DT);
      if (swap === 'before') { expect(a.setAmmo(atk, 0, ammoRecord('pay-fusion'))).toBe(true); atk.combat.mounts[0].cooldown = 0; }
      expect(a.fireLauncher(atk, atk.combat.mounts[0], t)).toBe(true);
      if (swap === 'after') expect(a.setAmmo(atk, 0, ammoRecord('pay-fusion'))).toBe(true);
      const h0 = t.hull;
      run(a, 1200);
      expect(a.combatStats.launches).toBe(1);
      expect(a.combatStats.missileHits).toBe(1);
      return h0 - t.hull;
    };
    const control = torpedo('none');
    expect(control).toBeGreaterThan(0);
    expect(torpedo('after')).toBeCloseTo(control, 6);
    expect(torpedo('before')).toBeGreaterThan(control * 2); // the swap itself matters: a fusion warhead launched as such
  });
  it('a gun round keeps its ammo, calibre and packet when the mount swaps ammo before it lands', () => {
    const slug = (swap: 'none' | 'after' | 'before') => {
      const a = quietArena(6);
      P.ship = 'warden'; P.mods = ['reactor1', 'pulse1']; a.refit();
      const p = a.player; p.x = FIELD.x; p.z = FIELD.z; p.vx = p.vz = 0; p.rot = 0; a.assist = false;
      const t = dummy(a, 'redwake', FIELD.x + 400, FIELD.z, 'warden', []); t.shield = 0; t.hull = 100000; t.rot = Math.PI;
      a.target = t;
      const m = p.combat.mounts[0];
      expect(m.ammo.id).toBe('rail-ferrous');
      if (swap === 'before') { expect(a.setAmmo(p, 0, ammoRecord('rail-frag'))).toBe(true); m.cooldown = 0; }
      // One round, so no stream to walk: a perfect fire-control solution, or the acquisition bias can miss a real-size frigate.
      m.tracker.spec = { sigma: 0, jitter: 0, walkGain: 0.3 };
      a.input.fire = true;
      for (let i = 0; i < 30 && !m.fired; i++) a.step(SIM_DT);
      a.input.fire = false;
      expect(m.fired).toBe(1);
      if (swap === 'after') expect(a.setAmmo(p, 0, ammoRecord('rail-frag'))).toBe(true);
      const h0 = t.hull;
      run(a, 120);
      expect(m.fired).toBe(1);
      return { lost: h0 - t.hull, hits: t.combat.stats.hitsTaken };
    };
    const control = slug('none'), after = slug('after');
    expect(control.lost).toBeGreaterThan(0);
    expect(after.hits).toBe(control.hits);
    expect(after.lost).toBeCloseTo(control.lost, 6);
    expect(slug('before').lost).not.toBeCloseTo(control.lost, 2); // the swap itself matters: a fragmenting round fired as such
  });
});

describe('determinism on the live path', () => {
  const battle = (seed: number) => { const a = quietArena(seed); a5Fleets(a); return run(a, 60 * 40); };
  it('same seed -> identical state (combat included) after a 40 s fleet battle', () => {
    const x = battle(11), y = battle(11);
    expect(x.stateHash()).toBe(y.stateHash());
    expect(x.combatStats).toEqual(y.combatStats);
    expect(x.combatStats.shotsByFamily.railgun).toBeGreaterThan(0);
  });
  it('different seed -> different battle', () => {
    expect(battle(11).stateHash()).not.toBe(battle(12).stateHash());
  });
  it('hull points stay the save unit: 1 point = HULL_MJ of structure', () => {
    const a = quietArena(13); const v = dummy(a, 'freehold', FIELD.x, FIELD.z, 'warden', []);
    expect(v.combat.hull.maxStructure).toBeCloseTo(v.st.hullMax * HULL_MJ, 9);
  });
});
