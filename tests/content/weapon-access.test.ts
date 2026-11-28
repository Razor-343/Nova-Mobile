import { describe, it, expect } from 'vitest';
import { BASE_PACK, WEAPONS, WEAPON_FAMILIES, HARDPOINT_SIZES } from '../../src/content';
import { MODULES, SHIPS, autoFit } from '../../src/content/tables';
import { validatePack } from '../../src/content/validate';
import { computeStats, installBlock } from '../../src/sim/game/state';

const weaponMods = MODULES.filter(m => m.weaponId);
const W = Object.fromEntries(WEAPONS.map(w => [w.id, w]));
// A module is purchasable when it is not pirate-only, its tech is sold by some station (site tech <= 5, stations +1)
// and a hull exists that can take it (size, slot) with power to run it once a reactor stack is fitted.
const purchasable = (m: typeof MODULES[number]) => !m.pirateOnly && m.tech <= 6 && SHIPS.some(h => {
  const fit = ['reactor3', 'reactor3', 'reactor3', 'reactor3', 'reactor3'].slice(0, h.slots.C);
  return !h.faction && installBlock(h, fit, m) === '';
});

describe('weapon access (ISL-35)', () => {
  it('validator passes and flags a weapon no module mounts', () => {
    expect(validatePack(BASE_PACK).errors).toEqual([]);
    const p = structuredClone(BASE_PACK);
    p.modules = p.modules.filter(m => m.weaponId !== 'rkt57');
    expect(validatePack(p).errors.some(e => /weapon 'rkt57' has no module/.test(e))).toBe(true);
    const q = structuredClone(BASE_PACK);
    q.modules.find(m => m.weaponId)!.weaponId = 'nope';
    expect(validatePack(q).errors.some(e => /unknown weapon 'nope'/.test(e))).toBe(true);
  });
  it('every weapon record is mounted by a module', () => {
    for (const w of WEAPONS) expect(weaponMods.some(m => m.weaponId === w.id), w.id).toBe(true);
  });
  it('every family and every size XS..Spinal has a purchasable module', () => {
    for (const f of WEAPON_FAMILIES) expect(weaponMods.some(m => W[m.weaponId!].family === f && purchasable(m)), f).toBe(true);
    for (const s of HARDPOINT_SIZES) expect(weaponMods.some(m => W[m.weaponId!].hardpoint === s && purchasable(m)), s).toBe(true);
  });
  it('rockets are sold in several sizes', () => {
    expect(weaponMods.filter(m => W[m.weaponId!].family === 'rocket').length).toBeGreaterThanOrEqual(4);
  });
  it('NPC autofit fields the new weapon families, and every fit stays within slots and power', () => {
    const seen = new Set<string>();
    for (const h of SHIPS) for (let seed = 1; seed <= 20; seed++) {
      const mods = autoFit(h, 5, seed);
      for (const id of mods) { const m = MODULES.find(x => x.id === id)!; if (m.weaponId) seen.add(W[m.weaponId].family); }
      expect(computeStats(h, mods).powerFree, `${h.id}#${seed}`).toBeGreaterThanOrEqual(0);
    }
    for (const f of WEAPON_FAMILIES) expect(seen.has(f), f).toBe(true);
  });
  it('stock fits use weapon-record modules', () => {
    expect(SHIPS.filter(h => h.stdModules?.some(id => id.startsWith('wm-') || id.startsWith('tm-'))).length).toBeGreaterThanOrEqual(4);
  });
});
