import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import {
  AFT, Armour, CombatShip, FACING_NAMES, facingOf, facingOfLocal, FORE, MATERIALS, Munition, obliquity, PORT, STARBOARD, standardLayout, toLocal, ZONES,
} from '../../src/sim/combat';

const deg = (d: number) => d * Math.PI / 180;
const slug: Munition = { effect: 'kinetic', massKg: 10, speedMps: 2500, calibreMm: 60, penetration: 3, fillKg: 0 };

describe('armour facings and geometry', () => {
  it('facing follows the hit bearing relative to the heading', () => {
    expect(facingOfLocal(1, 0)).toBe(FORE);
    expect(facingOfLocal(0, 1)).toBe(PORT);
    expect(facingOfLocal(-1, 0)).toBe(AFT);
    expect(facingOfLocal(0, -1)).toBe(STARBOARD);
    // Ship heading +y (90 deg): a hit at +y is the bow, at +x is starboard.
    expect(facingOf(0, 0, Math.PI / 2, 0, 5)).toBe(FORE);
    expect(facingOf(0, 0, Math.PI / 2, 5, 0)).toBe(STARBOARD);
    expect(facingOf(10, 10, Math.PI, 0, 10)).toBe(FORE);
    expect(FACING_NAMES[AFT]).toBe('aft');
  });
  it('toLocal rotates into the ship frame', () => {
    const o = toLocal(Math.PI / 2, 0, 1, new Float64Array(2));
    expect(o[0]).toBeCloseTo(1, 12); expect(o[1]).toBeCloseTo(0, 12);
  });
  it('obliquity: square-on 0, grazing pi/2, 45 degrees in between', () => {
    expect(obliquity(5, 0, -100, 0)).toBeCloseTo(0, 12);
    expect(obliquity(5, 0, 0, -100)).toBeCloseTo(Math.PI / 2, 12);
    expect(obliquity(5, 0, -1, -1)).toBeCloseTo(deg(45), 12);
    expect(obliquity(5, 0, 100, 0)).toBeCloseTo(Math.PI / 2, 12); // receding
    expect(obliquity(0, 0, 1, 0)).toBe(0);
  });
  it('per-facing thickness, ablation, restore and tiles', () => {
    const a = new Armour({ material: 'reactive', thicknessMm: [100, 50, 20, 50], slopeDeg: [30, 0, 0, 0] });
    expect(Array.from(a.mm)).toEqual([100, 50, 20, 50]);
    expect(a.tiles[FORE]).toBe(4);
    expect(a.ablate(AFT, 30)).toBe(20);
    expect(a.integrity(AFT)).toBe(0);
    a.restore(AFT, 5); expect(a.mm[AFT]).toBe(5);
    a.restore(AFT, 500); expect(a.mm[AFT]).toBe(20);
    expect(a.slope[FORE]).toBeCloseTo(deg(30), 12);
    expect(new Armour({ material: 'steel', thicknessMm: 0 }).integrity(FORE)).toBe(1);
    expect(new Armour({ material: 'steel', thicknessMm: 10 }).useTile(FORE)).toBe(false);
    expect(MATERIALS.whipple.fragment).toBeGreaterThan(MATERIALS.steel.fragment);
  });
});

function ship(o: Partial<Parameters<typeof standardLayout>[0]> = {}, mm = 0) {
  return new CombatShip({ armour: { material: 'steel', thicknessMm: mm }, structure: 200, layout: standardLayout(o) });
}
const idx = (s: CombatShip, zone: string) => s.components.map((c, i) => (c.zone === zone ? i : -1)).filter(i => i >= 0);

describe('hit locations', () => {
  it('standard layout has every zone', () => {
    const zones = new Set(standardLayout().map(c => c.zone));
    for (const z of ZONES) expect(zones.has(z)).toBe(true);
  });
  it('a stern shot along the keel hits the drive first; a bow shot hits the bridge first', () => {
    const s = ship(), rng = new Rng(1);
    const aft = s.hit(slug, -6, 0, 1000, 0, 0, rng);
    expect(aft.impact.penetrated).toBe(true);
    expect(s.components[aft.struck[0]].zone).toBe('drive');
    const bow = ship().hit(slug, 6, 0, -1000, 0, 0, rng);
    expect(ship().components[bow.struck[0]].zone).toBe('bridge');
    expect(bow.facing).toBe(FORE);
  });
  it('armour that stops the round protects the components', () => {
    const s = ship({}, 5000), rng = new Rng(2);
    const r = s.hit(slug, -6, 0, 1000, 0, 0, rng);
    expect(r.impact.penetrated).toBe(false);
    expect(s.components.every(c => c.hp === c.maxHp)).toBe(true);
    expect(s.structure).toBeLessThan(200);
  });
  it('disabled drive => mobility kill => crippled; disabled hardpoints => firepower kill', () => {
    const s = ship({ magazines: 0 }), rng = new Rng(3);
    expect(s.crippled).toBe(false);
    for (const i of idx(s, 'drive')) s.damageComponent(i, 1e9, rng);
    expect(s.mobilityKill).toBe(true); expect(s.crippled).toBe(true); expect(s.firepowerKill).toBe(false);
    const t = ship({ magazines: 0 });
    for (const i of idx(t, 'hardpoint')) t.damageComponent(i, 1e9, rng);
    expect(t.firepowerKill).toBe(true); expect(t.crippled).toBe(true);
    const u = ship({ magazines: 0 });
    for (const i of idx(u, 'reactor')) u.damageComponent(i, 1e9, rng);
    expect(u.powerless && u.mobilityKill && u.firepowerKill).toBe(true);
    u.structure = -1; expect(u.destroyed).toBe(true); expect(u.crippled).toBe(false);
  });
  it('destroying a magazine cooks it off and the blast chains into the neighbouring magazine', () => {
    const s = ship({ magazines: 2, magazineMJ: 60 }), rng = new Rng(4);
    const mags = idx(s, 'magazine');
    const before = s.structure;
    const r = s.damageComponent(mags[0], 1e9, rng);
    expect(r.cookOffs).toBe(2);
    expect(r.cookOffMJ).toBe(120);
    expect(mags.every(i => s.components[i].cookedOff && s.components[i].ammoMJ === 0)).toBe(true);
    expect(s.structure).toBeLessThan(before - 50);
    expect(s.components.find(c => c.zone === 'reactor')!.hp).toBeLessThan(s.components.find(c => c.zone === 'reactor')!.maxHp);
    // Cooked magazines cannot cook off again.
    expect(s.damageComponent(mags[0], 1, rng).cookOffs).toBe(0);
  });
  it('penetrating hits through a magazine can cook it off (deterministic per seed)', () => {
    const run = (seed: number) => {
      const s = ship({ magazines: 2 }), rng = new Rng(seed); let n = 0;
      for (let k = 0; k < 20; k++) n += s.hit(slug, -2, 6, 0, -1000, 0, rng).cookOffs;
      return n;
    };
    expect(run(5)).toBe(run(5));
    let any = 0; for (let s = 1; s < 10; s++) any += run(s);
    expect(any).toBeGreaterThan(0);
  });
  it('EMP disables the components on the shot line, which recover over time', () => {
    const s = ship(), rng = new Rng(6);
    const emp: Munition = { effect: 'emp', massKg: 1.1, speedMps: 500, calibreMm: 40, penetration: 0.1, fillKg: 0.05 };
    const r = s.hit(emp, -6, 0, 300, 0, 0, rng);
    expect(r.struck.length).toBeGreaterThan(0);
    const d = s.components[r.struck[0]];
    expect(d.functional).toBe(false); expect(d.efficiency).toBe(0);
    s.repair(r.impact.empSeconds + 0.01, 0);
    expect(d.functional).toBe(true);
  });
  it('damage control repairs the worst surviving component, scaled by crew factor; wrecks stay down', () => {
    const s = ship({ magazines: 0 }), rng = new Rng(7);
    const [d] = idx(s, 'drive'), [b] = idx(s, 'bridge');
    s.damageComponent(d, 4, rng); s.damageComponent(b, 1e9, rng);
    expect(s.repair(1, 1, 0.5)).toBeCloseTo(0.5, 9);
    expect(s.components[d].hp).toBeCloseTo(4.5, 9);
    expect(s.components[b].hp).toBe(0);
    s.repair(100, 1, 1);
    expect(s.components[d].hp).toBe(s.components[d].maxHp);
    expect(s.zoneEfficiency('bridge')).toBe(0);
    expect(s.zoneEfficiency('drive')).toBe(1);
    expect(new CombatShip({ armour: { material: 'steel', thicknessMm: 0 }, structure: 1, layout: [] }).zoneEfficiency('drive')).toBe(0);
  });
  it('a zero-velocity contact heads for the centre; damageComponent ignores bad indices', () => {
    const s = ship(), rng = new Rng(8);
    const r = s.hit({ ...slug, speedMps: 2500 }, 6, 0, 0, 0, 0, rng);
    expect(r.struck.length).toBeGreaterThan(0);
    expect(s.damageComponent(999, 5, rng).struck.length).toBe(0);
  });
});
