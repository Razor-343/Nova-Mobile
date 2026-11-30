// What a ship carries, as the renderer needs it (ISL-53). Pure data derived from the fitted module ids; the sim is not touched.
import { MODULE, SHIP } from '../content/tables';
import { WEAPONS } from '../content/data/weapons';
import type { HardpointSize, ShipDef, WeaponFamily } from '../content/schema';

export type MountKind = 'fixed' | 'turret';
export interface FitWeapon { mount: MountKind; size: HardpointSize; family: WeaponFamily }
export interface Fit {
  weapons: FitWeapon[];
  /** Armour modules fitted (plates on the flanks). */
  armour: number;
  /** Drive modules fitted beyond the hull's own engines (extra nozzle pods). */
  drives: number;
  /** Reactors fitted: more of them means more radiator area. */
  reactors: number;
  /** Cargo and cabin pods slung on the hull. */
  pods: number;
  scoop: boolean; scanner: boolean; tractor: boolean; drones: boolean; refinery: boolean;
}

const WEAPON_BY_ID = new Map(WEAPONS.map(w => [w.id, w]));
const TIER_SIZE: HardpointSize[] = ['S', 'M', 'L'];
export const NO_FIT: Fit = Object.freeze({ weapons: [], armour: 0, drives: 0, reactors: 0, pods: 0, scoop: false, scanner: false, tractor: false, drones: false, refinery: false }) as Fit;

/** Collapse a module list into the visible fit. Unknown ids are ignored. */
export function fitOf(mods: readonly string[] | undefined): Fit {
  if (!mods || !mods.length) return NO_FIT;
  const f: Fit = { weapons: [], armour: 0, drives: 0, reactors: 0, pods: 0, scoop: false, scanner: false, tractor: false, drones: false, refinery: false };
  for (const id of mods) {
    const m = MODULE[id]; if (!m) continue;
    if (m.slot === 'W' || m.slot === 'T') {
      const rec = m.weaponId ? WEAPON_BY_ID.get(m.weaponId) : undefined;
      f.weapons.push({ mount: m.slot === 'T' ? 'turret' : 'fixed', size: rec?.hardpoint ?? TIER_SIZE[Math.min(2, Math.max(0, m.size - 1))], family: rec?.family ?? (m.w?.kind === 'beam' ? 'laser' : 'autocannon') });
    } else if (m.kind === 'armour') f.armour++;
    else if (m.kind === 'drive') f.drives++;
    else if (m.fam === 'reactor') f.reactors++;
    else if (m.fam === 'cargo' || m.fam === 'cabins') f.pods++;
    else if (m.fam === 'scoop') f.scoop = true;
    else if (m.fam === 'scanner') f.scanner = true;
    else if (m.fam === 'tractor') f.tractor = true;
    else if (m.fam === 'drones') f.drones = true;
    else if (m.fam === 'refinery') f.refinery = true;
  }
  return f;
}

/** Stable string for the fit: the geometry cache key. Counts are clamped to what the renderer can show. */
export function fitKey(f: Fit): string {
  if (f === NO_FIT) return '-';
  const tail = `${Math.min(6, f.armour)}${Math.min(3, f.drives)}${Math.min(4, f.reactors)}${Math.min(6, f.pods)}${+f.scoop}${+f.scanner}${+f.tractor}${+f.drones}${+f.refinery}`;
  if (!f.weapons.length && /^0+$/.test(tail)) return '-';
  const w = f.weapons.slice(0, 16).map(x => `${x.mount[0]}${x.size}${x.family[0]}${x.family[1]}`).join('.');
  return `${w}|${tail}`;
}


/**
 * A procedural variant (generators.ts hullVariant) trades one slot for another. The swap shows on the hull even when no modules are
 * fitted: armour plates for a defence bay, an extra drive pod for a core bay, cargo pods for a utility bay, an extra gun for a weapon mount.
 */
export function withVariant(def: ShipDef, fit: Fit): Fit {
  const base = def.variantOf ? SHIP[def.variantOf] : undefined; if (!base) return fit;
  const d = (k: 'W' | 'D' | 'C' | 'U') => Math.max(0, def.slots[k] - base.slots[k]);
  if (!d('W') && !d('D') && !d('C') && !d('U')) return fit;
  return { ...fit, armour: fit.armour + d('D'), drives: fit.drives + d('C'), pods: fit.pods + d('U'),
    weapons: [...fit.weapons, ...Array.from({ length: d('W') }, (): FitWeapon => ({ mount: 'fixed', size: 'S', family: 'autocannon' }))] };
}
