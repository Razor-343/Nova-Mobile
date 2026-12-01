// ISL-120: player station models grow from their modules. The part list is pure data; the geometry is the ISL-53 station kit
// merged per station; the scene rebuilds a station when its modules change and frees the old geometry.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { BASE_MODULES, BASE_LIMITS, BaseModuleId } from '../../src/content/data/bases';
import { MODULE_PART, PART_PLACEMENT, RADIAL_SLOTS, ModuleLike, partsKey, playerStationParts } from '../../src/render/parts/playerParts';
import { playerStationGeometry } from '../../src/render/playerStation';

const mod = (id: BaseModuleId, state: 'building' | 'built' = 'built', level = 1, downUntil = 0): ModuleLike => ({ id, level, state, downUntil });
const tris = (g: THREE.BufferGeometry | null) => g ? g.attributes.position.count / 3 : 0;
function hashGeo(...gs: (THREE.BufferGeometry | null)[]): string {
  let h = 2166136261;
  for (const g of gs) if (g) { const a = g.attributes.position.array; for (let i = 0; i < a.length; i++) { h ^= Math.round(a[i] * 1000) & 0xffffffff; h = Math.imul(h, 16777619) >>> 0; } }
  return h.toString(16);
}
const geo = (mods: ModuleLike[], seed = 42, day = 10) => playerStationGeometry(playerStationParts(mods, day), seed, 110);
/** A full station: core plus eleven modules, every station module id at least once. */
const FULL: ModuleLike[] = [mod('core'), mod('reactor'), mod('dock'), mod('habitat'), mod('storage'), mod('factory', 'built', 3), mod('shipyard'), mod('turret'), mod('sensor'), mod('market'), mod('rig', 'built', 2), mod('refinery')];

describe('module list -> part list', () => {
  it('every BASE_MODULE id has a part, and every part a placement', () => {
    expect(Object.keys(MODULE_PART).sort()).toEqual(BASE_MODULES.map(m => m.id).sort());
    for (const k of Object.values(MODULE_PART)) expect(PART_PLACEMENT[k], k).toBeTruthy();
    for (const m of BASE_MODULES) expect(playerStationParts([mod('core'), mod(m.id)], 1).some(p => p.module === m.id), m.id).toBe(true);
  });
  it('a claim with no core is just the marked slot; an ordered core is in scaffolding; a built core is the hub', () => {
    expect(playerStationParts([], 1)).toEqual([{ kind: 'beacon', module: null, level: 1, building: false, damaged: false, slot: 0 }]);
    const ordered = playerStationParts([mod('core', 'building')], 1);
    expect(ordered.map(p => [p.kind, p.building])).toEqual([['hub', true]]);
    expect(playerStationParts([mod('core')], 1).map(p => [p.kind, p.building])).toEqual([['hub', false]]);
  });
  it('modules under construction, knocked out by a raid and upgraded are marked; repeats take the next slot', () => {
    const p = playerStationParts([mod('core'), mod('storage'), mod('storage', 'building'), mod('turret', 'built', 1, 20), mod('factory', 'built', 3), mod('habitat'), mod('habitat')], 10);
    expect(p.find(x => x.module === 'storage' && x.building)?.slot).toBe(1);
    expect(p.find(x => x.module === 'turret')!.damaged).toBe(true);
    expect(playerStationParts([mod('core'), mod('turret', 'built', 1, 20)], 20).find(x => x.module === 'turret')!.damaged).toBe(false); // repaired on its day
    expect(p.find(x => x.module === 'factory')!.level).toBe(3);
    expect(p.filter(x => x.kind === 'habRing').map(x => x.slot)).toEqual([0, 1]);
  });
  it('is deterministic and the core is always the hub everything hangs from', () => {
    const a = playerStationParts(FULL, 5), b = playerStationParts(FULL.map(m => ({ ...m })), 5);
    expect(partsKey(a)).toBe(partsKey(b));
    expect(playerStationParts([mod('storage'), mod('core')], 1)[0].kind).toBe('hub');
  });
  it('the key changes with every change the model shows', () => {
    const base = partsKey(playerStationParts([mod('core'), mod('rig')], 1));
    for (const v of [[mod('core'), mod('rig', 'building')], [mod('core'), mod('rig', 'built', 2)], [mod('core'), mod('rig', 'built', 1, 5)], [mod('core')], [mod('core'), mod('rig'), mod('dock')]])
      expect(partsKey(playerStationParts(v, 1))).not.toBe(base);
  });
  it('a full station fits the radial slots', () => {
    const radial = BASE_LIMITS.stationModules - 1; // everything but the core could be radial
    expect(RADIAL_SLOTS).toBeGreaterThanOrEqual(radial);
    const p = playerStationParts(Array.from({ length: BASE_LIMITS.stationModules }, (_, i) => i ? mod('storage') : mod('core')), 1);
    expect(p).toHaveLength(BASE_LIMITS.stationModules);
  });
});

describe('player station geometry', () => {
  it('same seed and modules give the same model; another seed or module list does not', () => {
    const a = geo(FULL), b = geo(FULL.map(m => ({ ...m })));
    expect(hashGeo(a.body, a.lights)).toBe(hashGeo(b.body, b.lights));
    expect(hashGeo(geo(FULL, 43).body)).not.toBe(hashGeo(a.body));
    expect(hashGeo(geo(FULL.slice(0, 11)).body)).not.toBe(hashGeo(a.body));
  });
  it('grows: slot < core in scaffolding < hub < four modules < twelve', () => {
    const slot = geo([]), scaff = geo([mod('core', 'building')]), core = geo([mod('core')]), four = geo(FULL.slice(0, 4)), full = geo(FULL);
    expect(slot.tags).toContain('beacon'); expect(scaff.tags).toContain('scaffold'); expect(core.tags).not.toContain('scaffold');
    expect(core.tags).not.toContain('beacon');
    const t = [slot, core, four, full].map(g => tris(g.body));
    expect(t[0]).toBeLessThan(t[1]); expect(t[1]).toBeLessThan(t[2]); expect(t[2]).toBeLessThan(t[3]);
    // under construction the core is dark and unlit, with scaffolding strobes only
    expect(tris(scaff.body)).toBeGreaterThan(tris(core.body));
  });
  it('every module adds its own recognisable part (a distinct tag)', () => {
    const seen = new Map<string, string>();
    for (const m of BASE_MODULES) {
      if (m.id === 'core') continue;
      const tags = geo([mod('core'), mod(m.id)]).tags.filter(t => !geo([mod('core')]).tags.includes(t));
      expect(tags.length, m.id).toBeGreaterThan(0);
      const sig = tags.join(','); expect(seen.get(sig), `${m.id} looks like ${seen.get(sig)}`).toBeUndefined(); seen.set(sig, m.id);
    }
  });
  it('upgrade levels are visibly larger, raid damage puts the lights out', () => {
    const l1 = geo([mod('core'), mod('factory', 'built', 1)]), l3 = geo([mod('core'), mod('factory', 'built', 3)]);
    l1.body.computeBoundingBox(); l3.body.computeBoundingBox();
    expect(tris(l3.body)).toBeGreaterThan(tris(l1.body));
    const size = (g: THREE.BufferGeometry) => g.boundingBox!.getSize(new THREE.Vector3()).length();
    expect(size(l3.body)).toBeGreaterThanOrEqual(size(l1.body));
    const ok = geo([mod('core'), mod('market')]), hit = geo([mod('core'), mod('market', 'built', 1, 99)]);
    expect(tris(hit.lights)).toBeLessThan(tris(ok.lights));
  });
  it('one merged hull and one light geometry per station, inside a triangle budget at twelve modules', () => {
    const g = geo(FULL);
    expect(g.body).toBeInstanceOf(THREE.BufferGeometry); expect(g.lights).toBeInstanceOf(THREE.BufferGeometry);
    expect(tris(g.body) + tris(g.lights)).toBeLessThan(12000);
    for (const a of Object.values(g.body.attributes)) for (const v of a.array as Float32Array) expect(Number.isFinite(v)).toBe(true);
  });
});
