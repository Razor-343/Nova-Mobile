// ISL-147 (addendum E3/E9): ships fly at the real lengths of their E9 classes. One physical length per hull drives the sim
// (collision radius, projectile sweeps) and the renderer (mesh length); the renderer only magnifies a hull too small to see.
import { describe, it, expect } from 'vitest';
import { SHIP, SHIPS } from '../../src/content/tables';
import { SHIP_CLASSES, shipClassOf, hullLengthM } from '../../src/content/data/shipClasses';
import { metresToUnits } from '../../src/content/scale';
import { newPlayer, P } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS, shipLength } from '../../src/sim/game/arena';
import { buildShip } from '../../src/render/shipGrammar';
import { shipDrawScale, SHIP_DRAW_MIN_PX } from '../../src/render/combatCamera';
import { SIM_DT } from '../../src/sim/units';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

/** The E9 bands as the addendum writes them (metres). ship-classes.md narrows the two largest warship bands to built vessels. */
const E9: Record<string, [number, number]> = {
  fighter: [15, 25], frigate: [100, 140], destroyer: [150, 180], cruiser: [170, 300], battlecruiser: [240, 500], battleship: [220, 500], carrier: [250, 400],
};

function fresh(): Arena {
  newPlayer('Tester', 0); P.clock = 100; P.pos = null; P.hull = 1e9;
  const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); a.ambient = false;
  for (const s of [...a.ships]) if (!s.isPlayer) s.dead = true;
  a.step(SIM_DT);
  return a;
}

describe('physical hull lengths are the E9 class sizes', () => {
  it('every hull, base or yard variant, is as long as its class says, in metres and in gu', () => {
    expect(SHIPS.length).toBeGreaterThan(50);
    for (const d of SHIPS) {
      const cls = shipClassOf(d), m = hullLengthM(d);
      expect(m, d.id).toBeGreaterThanOrEqual(cls.lengthM[0]);
      expect(m, d.id).toBeLessThanOrEqual(cls.lengthM[1]);
      expect(shipLength(d), d.id).toBeCloseTo(metresToUnits(m), 9);
      const e9 = E9[cls.id];
      if (e9) { expect(m, `${d.id} (${cls.id})`).toBeGreaterThanOrEqual(e9[0]); expect(m).toBeLessThanOrEqual(e9[1]); }
    }
    // Every class is flown by at least one hull, and the classes keep their order: a fighter is the smallest warship, a carrier the longest.
    const flown = new Set(SHIPS.map(d => shipClassOf(d).id));
    for (const c of SHIP_CLASSES.filter(c => c.group === 'warship' && c.id !== 'carrier')) expect(flown.has(c.id), c.id).toBe(true);
    expect(shipLength(SHIP.gnat)).toBeLessThan(1.5); // a 20 m fighter is about 1 gu
    expect(shipLength(SHIP.imperator)).toBeGreaterThan(shipLength(SHIP.warden) * 1.5);
  });

  it('the sim sizes a ship by its physical length: radius is half of it, the collision body 1 gu more', () => {
    const a = fresh();
    for (const id of ['gnat', 'warden', 'tribune', 'imperator', 'colossus']) {
      const s = a.makeShip(SHIP[id], [], 'independent', id, null);
      expect(s.radius * 2, id).toBeCloseTo(metresToUnits(hullLengthM(SHIP[id])), 9);
      expect(s.body.radius, id).toBeCloseTo(s.radius + 1, 9);
    }
  });

  it('a round hits inside the real hull and passes beside it, where the old drawn hull would have caught it', () => {
    const shoot = (offset: number) => {
      const a = fresh(), p = a.player;
      const t = a.makeShip(SHIP.gnat, [], 'independent', 'Dummy', null); t.x = p.x + 400; t.z = p.z; t.vx = t.vz = 0; a.target = t;
      a.step(SIM_DT);
      const h0 = t.hull + t.shield;
      a.sim.projectiles.spawn(t.x - 300, t.z + offset, 6000, 0, 1, 2, 2, 0, p.id);
      for (let i = 0; i < 10; i++) a.step(SIM_DT);
      return t.hull + t.shield < h0;
    };
    const reach = shipLength(SHIP.gnat) / 2 + 1 + 2; // hull radius + body margin + round radius
    expect(shoot(0)).toBe(true);
    expect(shoot(reach - 0.3)).toBe(true);
    expect(shoot(reach + 0.5)).toBe(false);
    expect(reach + 0.5).toBeLessThan(13 / 2); // inside the 13 gu gnat the game drew before ISL-147
  });

  it('a fixed gun walks its stream onto a real-size fighter at 300 gu', () => {
    const a = fresh(); P.mods = ['reactor1', 'pulse1']; a.refit(); // one fixed coilgun, no point defence (which walks its own stream)
    const p = a.player; p.vx = p.vz = 0; a.assist = false;
    expect(p.combat.mounts.map(m => m.role)).toEqual(['gun']);
    const t = a.makeShip(SHIP.gnat, [], 'redwake', 'Target', null, []); t.x = p.x + 300; t.z = p.z; t.vx = t.vz = 0; t.hull = 1e6;
    a.target = t; p.rot = 0; a.input.fire = true;
    a.step(SIM_DT);
    // A 0.03 rad acquisition error: 9 gu at 300 gu, several fighter lengths. Held, it would miss forever.
    for (const m of p.combat.mounts) { expect(m.tracker.target).toBe(t.id); m.tracker.bias = 0.03; }
    for (let i = 0; i < 240; i++) a.step(SIM_DT);
    expect(p.combat.stats.shots).toBeGreaterThan(20);
    expect(Math.abs(p.combat.mounts[0].tracker.bias)).toBeLessThan(0.003); // walked onto the target
    expect(t.combat.stats.hitsTaken).toBeGreaterThan(10); // held at 0.03 rad, the jitter alone lands about 2 in 4 s
  });
});

describe('the renderer draws the physical length', () => {
  it('the ship mesh is built at the hull length and spans it', () => {
    for (const id of ['gnat', 'warden', 'imperator']) {
      const { geom } = buildShip(SHIP[id]);
      expect(geom.len, id).toBeCloseTo(shipLength(SHIP[id]), 9);
      geom.body.computeBoundingBox();
      const bb = geom.body.boundingBox!, span = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
      expect(span, id).toBeGreaterThan(geom.len * 0.8);
      expect(span, id).toBeLessThan(geom.len * 1.6);
      geom.body.dispose(); geom.lights?.dispose();
    }
  });

  it('a hull is drawn true size when it is big enough on screen, magnified to the floor only when it is not', () => {
    const L = shipLength(SHIP.gnat), H = 800, fov = 48;
    const px = (d: number) => L / (2 * d * Math.tan(fov * Math.PI / 360)) * H;
    expect(shipDrawScale(L, 20, fov, H)).toBe(1); // close in: true size
    for (const d of [200, 1000, 5000]) {
      const k = shipDrawScale(L, d, fov, H);
      expect(k).toBeGreaterThan(1);
      expect(px(d) * k).toBeCloseTo(SHIP_DRAW_MIN_PX, 6);
    }
    expect(shipDrawScale(L, 0, fov, H)).toBe(1);
  });
});
