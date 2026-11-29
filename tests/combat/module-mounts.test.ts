// Module -> mount bridging through the ordinary game paths (ISL-36): a module with `weaponId` mounts exactly that
// weapon record (any family, any hardpoint size) with `ammoId` or the record default; modules without it keep the
// legacy BRIDGE. Player load, refit, saved loadouts and NPC spawn all build mounts through mountsForModule.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ModuleDef } from '../../src/content/schema';
import { MODULE } from '../../src/content/tables';
import { P, newPlayer } from '../../src/sim/game/state';
import { save, load } from '../../src/save/store';
import { Arena } from '../../src/sim/game/arena';
import { BRIDGE, RecordModule, mountsForModule, mountsForModules } from '../../src/sim/game/arenaCombat';
import { SIM_DT } from '../../src/sim/units';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k),
};

// Test-local record modules (content sells its own; these keep the test independent of the content tables).
const fixture = (id: string, weaponId: string, slot: ModuleDef['slot'], size: number, ammoId?: string): RecordModule => ({
  id, name: id, slot, size, cost: 1000, mass: 1, power: -1, tech: 1, desc: 'test fixture', fam: `tfx-${weaponId}`, s: {}, weaponId, ammoId,
});
const FIXTURES = [
  fixture('tfx-rkt70', 'rkt70', 'W', 1, 'rkt-flechette'), // rocket pod, non-default ammo
  fixture('tfx-coil12', 'coil12', 'T', 1), // XS hardpoint on a turret slot
  fixture('tfx-rail400', 'rail400', 'W', 3), // Spinal
  fixture('tfx-las50', 'las50', 'W', 1),
];
const MODS = MODULE as Record<string, ModuleDef>;

beforeAll(() => { for (const f of FIXTURES) MODS[f.id] = f; });
afterAll(() => { for (const f of FIXTURES) delete MODS[f.id]; });
beforeEach(() => { store.clear(); newPlayer('Tester', 0); P.hull = 1e9; });

const loaded = (): Arena => { const a = new Arena(); a.load(P.sys, -1); a.ambient = false; a.step(SIM_DT); return a; };
const ids = (a: Arena) => a.player.combat.mounts.map(m => `${m.def.weapon.id}/${m.ammo.id}`);

describe('mountsForModule', () => {
  it('a module with weaponId mounts exactly that record, with ammoId or the record default', () => {
    const [rkt, coil, rail, las] = FIXTURES.map(f => mountsForModule(f));
    expect(rkt.map(m => [m.weapon.id, m.ammo.id, m.trigger])).toEqual([['rkt70', 'rkt-flechette', 'secondary']]);
    expect(coil.map(m => [m.weapon.id, m.weapon.hardpoint, m.turret, m.trigger])).toEqual([['coil12', 'XS', true, 'auto']]);
    expect(rail.map(m => [m.weapon.id, m.weapon.hardpoint, m.ammo.id])).toEqual([['rail400', 'Spinal', rail[0].weapon.defaultAmmo]]);
    expect(las.map(m => [m.weapon.id, m.role])).toEqual([['las50', 'beam']]);
  });
  it('modules without weaponId keep the legacy bridge (old saves fight with the same weapons)', () => {
    expect(mountsForModules(['pulse1']).map(m => m.weapon.id)).toEqual([BRIDGE.pulse.ids[0]]);
    expect(mountsForModules(['ion2']).map(m => [m.weapon.id, m.ammo.id])).toEqual([[BRIDGE.ion.ids[1], 'emp-round']]);
    expect(mountsForModules(['reactor1', 'cargo1'])).toEqual([]);
  });
  it('every content module that names a weapon record mounts it', () => {
    for (const m of Object.values(MODULE) as RecordModule[]) {
      if (!m.weaponId) continue;
      expect(mountsForModule(m).map(d => d.weapon.id), m.id).toEqual([m.weaponId]);
    }
  });
});

describe('ordinary load, refit, save and reload', () => {
  it('a rocket, an XS and a Spinal module survive save + reload and mount on load and refit', () => {
    P.mods = [...P.mods.filter(id => !mountsForModules([id]).length), 'tfx-rkt70', 'tfx-coil12', 'tfx-rail400', 'pulse1'];
    save();
    newPlayer('Someone else', 0); // wipe the live player so only the save can bring the fit back
    const p = load();
    expect(p).not.toBeNull();
    expect(P.mods).toEqual(expect.arrayContaining(['tfx-rkt70', 'tfx-coil12', 'tfx-rail400', 'pulse1']));
    P.hull = 1e9;

    const a = loaded();
    const dflt = (f: RecordModule) => mountsForModule(f)[0].ammo.id;
    expect(ids(a)).toEqual(['rkt70/rkt-flechette', `coil12/${dflt(FIXTURES[1])}`, `rail400/${dflt(FIXTURES[2])}`,
      `${BRIDGE.pulse.ids[0]}/${mountsForModules(['pulse1'])[0].ammo.id}`]);
    const rocket = a.player.combat.mounts[0];
    expect([rocket.family, rocket.isLauncher, rocket.def.trigger]).toEqual(['rocket', true, 'secondary']);
    expect(a.player.combat.mounts[1].def.turret).toBe(true);
    expect(a.player.combat.mounts[2].def.weapon.hardpoint).toBe('Spinal');

    // Refit (outfitter): add a laser, drop the legacy gun.
    P.mods = P.mods.filter(id => id !== 'pulse1').concat('tfx-las50');
    a.refit();
    expect(a.player.combat.mounts.map(m => m.def.weapon.id)).toEqual(['rkt70', 'coil12', 'rail400', 'las50']);
    expect(a.player.combat.pdLasers.map(m => m.def.weapon.id)).toEqual(['las50']);
  });

  it('NPC spawns build their mounts from their fitted modules', () => {
    const a = loaded();
    for (let k = 0; k < 12; k++) {
      const s = a.spawn('patrol', 'hegemony', -9000 + k * 200, 9000);
      expect(s.combat.mounts.map(m => m.def.weapon.id), s.mods.join(',')).toEqual(mountsForModules(s.mods).map(d => d.weapon.id));
      for (const id of s.mods) {
        const w = (MODULE[id] as RecordModule).weaponId;
        if (w) expect(s.combat.mounts.some(m => m.def.weapon.id === w), `${id} on ${s.def.id}`).toBe(true);
      }
    }
  });
});
