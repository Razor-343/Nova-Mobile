import type { HardpointSize, ModuleDef, WeaponRecord } from '../schema';
import { WEAPONS } from './weapons';

// One purchasable module per weapon record (addendum A3/A4), so every family and hardpoint size XS..Spinal can be
// fitted in normal play. A module with `weaponId` mounts exactly that record with the record's default ammo; ammo is
// swapped in the arena, not at the outfitter. All modules share `fam: 'wpn-<family>'`.
//
// Hull gating. Hulls only come in sizes 1-3 and `installBlock` refuses a module larger than the hull, so the size
// field is the smallest hull class that can mount the hardpoint: XS/S = 1, M = 2, L/XL/Spinal = 3. XL and Spinal are
// kept to capital hulls by their power draw and tech (4-6; stations sell one tech level above their system).
export const HARDPOINT_MODULE_SIZE: Record<HardpointSize, number> = { XS: 1, S: 1, M: 2, L: 3, XL: 3, Spinal: 3 };

/** Module power (game units, negative = draw). The record's raw draw is in watts-like units far beyond the hull power scale, so compress it. */
const modulePower = (w: WeaponRecord) => -Math.max(2, Math.round(2 * Math.sqrt(w.powerDraw)));
/** Mounted mass is capped so a spinal mount cannot outweigh the ship that carries it. */
const moduleMass = (w: WeaponRecord) => Math.min(250, Math.max(1, Math.round(w.mass)));

export const WEAPON_MODULE_PREFIX = 'wpn-';
export const weaponModuleId = (weaponId: string, turret = false) => `${turret ? 'tm' : 'wm'}-${weaponId}`;

export function weaponModules(): ModuleDef[] {
  const out: ModuleDef[] = [];
  for (const w of WEAPONS) {
    const base = {
      cost: w.cost, mass: moduleMass(w), power: modulePower(w), tech: w.tech, desc: w.desc,
      fam: `${WEAPON_MODULE_PREFIX}${w.family}`, size: HARDPOINT_MODULE_SIZE[w.hardpoint], s: {}, core: true, weaponId: w.id,
    };
    out.push({ ...base, id: weaponModuleId(w.id), name: w.name, slot: 'W' });
    // Point-defence guns also come on tracking turret mounts (small and medium only).
    if (w.family === 'pdc' && w.hardpoint !== 'Spinal' && w.hardpoint !== 'XL' && w.hardpoint !== 'L') {
      out.push({ ...base, id: weaponModuleId(w.id, true), name: `${w.name} (turret)`, slot: 'T', cost: Math.round(w.cost * 1.4 / 50) * 50 });
    }
  }
  return out;
}
