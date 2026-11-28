// Shared combat test fixtures built from the authored content records.
import { AMMO } from '../../src/content/data/ammo';
import { WEAPONS } from '../../src/content/data/weapons';
import type { AmmoRecord, WeaponRecord } from '../../src/content/schema';
import {
  CombatSandbox, DEFAULT_MISSILE, PdMountSpec, SandboxShipSpec, weaponHeatSpec,
} from '../../src/sim/combat';

export const ammo = (id: string): AmmoRecord => { const a = AMMO.find(x => x.id === id); if (!a) throw new Error(id); return a; };
export const weapon = (id: string): WeaponRecord => { const w = WEAPONS.find(x => x.id === id); if (!w) throw new Error(id); return w; };

export const PD_MOUNT: PdMountSpec = {
  rate: 50, muzzleSpeed: 800, range: 450, retarget: 0.35,
  tracker: { sigma: 0.03, jitter: 0.006, walkGain: 0.25 },
};

export function ship(team: number, x: number, y: number, o: Partial<SandboxShipSpec> = {}): SandboxShipSpec {
  return {
    team, x, y, angle: team ? Math.PI : 0, radius: 6, hullMass: 200, ammoMass: 40, reactionMass: 120,
    thrusters: { main: 180000, maneuver: 40000, rcs: 12000, exhaustVelocity: 30000 },
    armour: { material: 'composite', thicknessMm: [120, 60, 40, 60] }, structure: 60,
    thermal: { sinkCapacity: 400, radiatorRetracted: 8, radiatorExtended: 24, baseLoad: 2, driveHeat: 6 },
    gun: { weapon: weapon('ac40'), ammo: ammo('ap-core'), heat: weaponHeatSpec(weapon('ac40')) },
    pd: { mounts: [PD_MOUNT, PD_MOUNT], ammo: ammo('pdc20-heif'), calibreMm: 20 },
    missiles: { count: 6, warhead: ammo('pay-blastfrag'), calibreMm: 178, interval: 4 },
    countermeasures: { chaff: 4, flare: 4, decoy: 2 },
    ...o,
  };
}

/** Two fleets of n ships a side, closing. */
export function battle(seed: number, n = 6, opts: { projectileCapacity?: number; missileCapacity?: number } = {}): CombatSandbox {
  const sb = new CombatSandbox({ seed, ...opts });
  for (let i = 0; i < n; i++) {
    sb.addShip(ship(0, -700, (i - n / 2) * 60));
    sb.addShip(ship(1, 700, (i - n / 2) * 60));
  }
  return sb;
}

/** One passive defender with `mounts` PD mounts against a salvo of `n` missiles launched together from `range`. */
export function salvo(seed: number, n: number, mounts = 1, range = 1400) {
  const sb = new CombatSandbox({ seed, missileCapacity: Math.max(n, 1) });
  const def = sb.addShip(ship(0, 0, 0, {
    passive: true, gun: undefined, missiles: undefined, countermeasures: undefined,
    pd: { mounts: Array.from({ length: mounts }, () => PD_MOUNT), ammo: ammo('pdc20-heif'), calibreMm: 20 },
  }));
  const atk = sb.addShip(ship(1, range, 0, {
    passive: true, gun: undefined, pd: undefined, countermeasures: undefined,
    missiles: { count: n, warhead: ammo('pay-blastfrag'), calibreMm: 178, interval: 1e9 },
  }));
  for (let i = 0; i < n; i++) sb.launch(atk, def, { ...DEFAULT_MISSILE, seeker: 'command', cruiseSpeed: 300 });
  return { sb, def, atk };
}
