// ISL-49: untargeting, the always-visible ammo summary, and touch aim assist.
import { describe, it, expect } from 'vitest';
import { newPlayer, P } from '../../src/sim/game/state';
import { Arena, SimShip, DEFAULT_BUDGETS, GIMBAL, TOUCH_GIMBAL } from '../../src/sim/game/arena';
import { SHIP } from '../../src/content/tables';
import { SIM_DT } from '../../src/sim/units';
import { ammoSummary } from '../../src/ui/combatModel';
import { t } from '../../src/core/i18n';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

function fresh(): Arena {
  newPlayer('Tester', 0); P.clock = 100; P.pos = null; P.hull = 1e9;
  const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1);
  for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true;
  a.step(SIM_DT); return a;
}
function addRaider(a: Arena, x: number, z: number): SimShip {
  const s = a.makeShip(SHIP['skiff'], [], 'redwake', 'Raider', null); s.x = x; s.z = z; s.vx = s.vz = 0; return s;
}

describe('untargeting', () => {
  it('clearTarget drops a ship or asteroid target and leaves the sim running', () => {
    const a = fresh(); const r = addRaider(a, a.player.x + 500, a.player.z); a.target = r;
    a.clearTarget(); expect(a.target).toBeNull(); a.step(SIM_DT); expect(a.target).toBeNull();
  });
  it('the clear-target strings exist', () => {
    expect(t('hud.untarget')).not.toBe('hud.untarget'); expect(t('hud.untargeted')).not.toBe('hud.untargeted');
  });
});

describe('ammo summary', () => {
  const m = (rounds: number, maxRounds: number, role = 'gun') => ({ rounds, maxRounds, role });
  it('sums finite magazines, ignores unlimited mounts and point defence, and warns when low or empty', () => {
    expect(ammoSummary([m(50, 100), m(20, 100), m(-1, -1, 'beam'), m(5, 5, 'pd')])).toEqual({ rounds: 70, max: 200, level: 'ok' });
    expect(ammoSummary([m(10, 100)])!.level).toBe('warn');
    expect(ammoSummary([m(0, 100)])!.level).toBe('crit');
    expect(ammoSummary([m(-1, -1, 'beam')])).toBeNull();
    expect(ammoSummary([])).toBeNull();
  });
  it('is computed from live mounts with no target selected', () => {
    const a = fresh(); expect(a.target).toBeNull();
    const view = a.combatView(); expect(view.target).toBeNull();
    expect(view.self.mounts.length).toBeGreaterThan(0);
    expect(() => ammoSummary(view.self.mounts)).not.toThrow();
  });
});

describe('touch aim assist', () => {
  it('pulling the trigger with no target locks the nearest hostile only on touch', () => {
    for (const touch of [false, true]) {
      const a = fresh(); const far = addRaider(a, a.player.x + 2500, a.player.z), near = addRaider(a, a.player.x + 900, a.player.z + 200);
      void far; a.senseNow(); a.input.touchAim = touch; a.input.fire = true; a.step(SIM_DT);
      expect(a.target === near, `touch=${touch}`).toBe(touch);
    }
  });
  it('auto-lock skips contacts fire control cannot track: unseen-near loses to visible-far', () => {
    const a = fresh(); const unseen = addRaider(a, a.player.x + 1500, a.player.z), seen = addRaider(a, a.player.x + 2500, a.player.z);
    a.player.combat.seen.set(seen.id, 1e9); expect(a.tracked(a.player, unseen)).toBe(false); a.senseNow();
    a.input.touchAim = true; a.input.fire = true; a.step(SIM_DT);
    expect(a.target === seen).toBe(true);
  });
  it('the touch gimbal is wider than the keyboard one, and the lead point leads a crossing target', () => {
    expect(TOUCH_GIMBAL).toBeGreaterThan(GIMBAL);
    const a = fresh(); a.player.vx = a.player.vz = 0; const r = addRaider(a, a.player.x + 600, a.player.z); r.vz = 40; a.target = r;
    const lp = a.leadPoint(); expect(lp).not.toBeNull(); expect(lp!.z).toBeGreaterThan(r.z);
    a.target = null; expect(a.leadPoint()).toBeNull();
  });
  it('keyboard play keeps the original gimbal: touchAim is off by default', () => {
    expect(fresh().input.touchAim).toBe(false);
  });
});

describe('tutorial hull floor', () => {
  it('a single heavy hit cannot kill the player while the floor is on, and can once it is off', () => {
    const a = fresh(); const p = a.player; const max = p.st.hullMax;
    a.hullFloor = 0.4; a.damage(p, max * 10, null, null);
    expect(p.dead).toBe(false); expect(p.hull).toBeGreaterThanOrEqual(max * 0.4);
    a.hullFloor = 0; a.damage(p, max * 10, null, null); expect(p.dead).toBe(true);
  });
});
