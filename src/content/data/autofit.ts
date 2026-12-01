import type { ShipDef } from '../schema';
import { MODULES } from './modules';
import { WEAPON_MODULE_PREFIX } from './weaponModules';
import { HARDPOINT_SIZES } from '../schema';
import { WEAPONS } from './weapons';

const WEAPON_MAP = new Map(WEAPONS.map(w => [w.id, w]));
const MODULE_MAP = new Map(MODULES.map(m => [m.id, m]));
const WEAPONS_BY_ID = (id: string) => WEAPON_MAP.get(id)!;
const MODULE_BY_ID = (id: string) => MODULE_MAP.get(id);

/** Largest hardpoint an NPC hull of a given size mounts. Spinal mounts only go on capital hulls with a full battery. */
const MAX_HARDPOINT = ['S', 'M', 'XL'] as const;

/** Fit a hull automatically. Used for stock loadouts and for every NPC. `gunsOnly` keeps ordnance (missiles, torpedoes, rockets) off the hull: the fit of a pirate that must be fair to a starter ship. */
export function autoFit(def: ShipDef, tech: number, seed = 1, o: { gunsOnly?: boolean } = {}): string[] {
  const out: string[] = [];
  let n = seed >>> 0;
  const rnd = () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
  let power = def.power;
  const tryAdd = (fams: string[], count: number, opts: { cheap?: boolean } = {}) => {
    for (let i = 0; i < count; i++) {
      const f = fams[Math.floor(rnd() * fams.length)];
      const maxSize = opts.cheap ? Math.max(1, def.size - 1) : def.size;
      const cands = MODULES.filter(m => m.fam === f && m.size <= maxSize && m.tech <= tech + 1).sort((a, b) => b.size - a.size);
      const pick = cands.find(m => power + m.power >= 0);
      if (pick) { out.push(pick.id); power += pick.power; }
    }
  };
  // Reactors first so everything else has power to draw on.
  const coreReactors = Math.max(1, Math.ceil(def.slots.C * 0.45));
  tryAdd(['reactor'], coreReactors);
  const war = def.role === 'war';
  // Weapon-record families (rockets to spinal mounts). Picks the biggest mount the hull, tech and power budget allow.
  const tryAddWeapon = (families: string[], count: number, turret: boolean) => {
    for (let i = 0; i < count; i++) {
      const f = families[Math.floor(rnd() * families.length)];
      const cap = HARDPOINT_SIZES.indexOf(MAX_HARDPOINT[Math.min(2, def.size - 1)]);
      const cands = MODULES.filter(m => m.fam === WEAPON_MODULE_PREFIX + f && m.slot === (turret ? 'T' : 'W') && m.size <= def.size && m.tech <= tech + 1)
        .map(m => ({ m, hp: HARDPOINT_SIZES.indexOf(WEAPONS_BY_ID(m.weaponId!).hardpoint) }))
        .filter(x => x.hp <= cap || (x.hp === 5 && def.size >= 3 && def.slots.W >= 6 && !out.some(id => WEAPONS_BY_ID(MODULE_BY_ID(id)?.weaponId ?? '')?.hardpoint === 'Spinal')))
        .sort((a, b) => b.hp - a.hp || b.m.cost - a.m.cost);
      const pick = cands.find(x => power + x.m.power >= 0);
      if (pick) { out.push(pick.m.id); power += pick.m.power; }
    }
  };
  const wf = def.role === 'mine' ? ['mlaser'] : o.gunsOnly ? ['pulse', 'auto'] : war ? ['pulse', 'auto', 'ion', 'plasma', 'beam', 'seeker', 'rail'] : ['pulse', 'auto'];
  // Warships field the weapon-record families on about half their W hardpoints; the rest stay on the legacy mix.
  const wNew = war ? Math.ceil(def.slots.W / 2) : 0;
  if (wNew) tryAddWeapon(o.gunsOnly ? ['autocannon', 'coilgun', 'laser'] : ['autocannon', 'railgun', 'coilgun', 'rocket', 'missile', 'torpedo', 'laser', 'pdc'], wNew, false);
  tryAdd(wf, def.slots.W - out.filter(id => MODULE_BY_ID(id)?.weaponId).length);
  if (war && def.slots.T) tryAddWeapon(['pdc'], Math.ceil(def.slots.T / 2), true);
  tryAdd(war ? ['pturret', 'flak', 'iturret', 'bturret'] : ['pturret', 'flak'], def.slots.T - out.filter(id => MODULE_BY_ID(id)?.slot === 'T').length, { cheap: !war });
  tryAdd(['shield', 'shield', 'armor', 'recharger'], def.slots.D);
  tryAdd(['thruster', 'gyro', 'capacitor', 'tank'], def.slots.C - coreReactors);
  const uf = def.role === 'mine' ? ['cargo', 'tractor', 'scanner', 'drill'] : def.role === 'explore' ? ['scanner', 'scoop', 'probes', 'cargo'] :
    def.cls === 'Liner' || def.cls === 'Yacht' ? ['cabins'] : war && !o.gunsOnly ? ['drones', 'cargo'] : ['cargo'];
  tryAdd(uf, def.slots.U);
  return out;
}
