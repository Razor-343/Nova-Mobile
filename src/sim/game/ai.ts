// AI decisions: hull choice, destinations and target selection. Pure over plain data and an injected RNG.
import { FACTION, MODULE, SHIPS, ShipDef } from '../../content/tables';
import { PATROL } from '../../content/data/patrol';
import { RNG, clamp } from '../../core/util';
import type { Body } from './galaxy';
import type { AIRole, Combatant } from './types';
import { isHostile } from './combat';

export function pickHull(faction: string, role: AIRole, maxSize: number, playerShipValue: number, rng: RNG, pirateCost?: number): ShipDef {
  const want = role === 'trader' ? ['trade', 'civ'] : role === 'miner' ? ['mine'] : ['war'];
  const cap = role === 'pirate' ? pirateCost ?? Math.max(40000, playerShipValue * 2.2) : Infinity;
  let pool = SHIPS.filter(s => want.includes(s.role) && s.size <= maxSize && s.cost <= cap && (s.faction === faction || (!s.faction && !FACTION[faction]?.pirate) || (FACTION[faction]?.pirate && !s.faction && s.size === 1 && role === 'pirate')));
  if (role !== 'trader' && role !== 'miner') { const own = pool.filter(s => s.faction === faction); if (own.length && rng.chance(0.6)) pool = own; }
  if (!pool.length) pool = SHIPS.filter(s => !s.faction && s.size === 1 && (role === 'trader' || role === 'miner' ? want.includes(s.role) : s.role === 'war'));
  if (!pool.length) pool = SHIPS.filter(s => !s.faction && s.size === 1);
  // Small ships are far more common than capital ships.
  const w = pool.map(s => [1, 0.35, 0.08][s.size - 1]); const tot = w.reduce((a, b) => a + b, 0); let x = rng.next() * tot;
  for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x <= 0) return pool[i]; }
  return pool[0];
}

/** Largest hull a pirate may fly given how much the player's ship is worth. */
export function pirateMaxSize(playerShipValue: number): number { return playerShipValue < 90000 ? 1 : playerShipValue < 600000 ? 2 : 3; }

/**
 * How hard a ship hits and how much it takes, in comparable points: hull and shield for defence, fitted weapons (and
 * the defensive modules) for offence, scaled by module cost so a better fit counts for more than a better price tag on
 * the hull. A stock Skiff scores about 4; a fitted frigate several times that.
 */
export function combatStrength(def: ShipDef, mods: readonly string[]): number {
  let off = 0, dfn = def.hull * 0.02;
  for (const id of mods) {
    const m = MODULE[id]; if (!m) continue;
    if (m.weaponId || m.w) off += m.cost / 1000;
    else if (m.s.shield || m.s.hull || m.s.resist || m.s.regen) dfn += m.cost / 1500;
  }
  return off + dfn;
}

/** What a pirate may be, given the system's patrol-coverage band (0 Patrolled, 1 Frontier, 2 Lawless) and the player's combat strength. */
export interface PirateGrade { tier: number; maxSize: number; maxCost: number; group: number; groupMin: number }
export function pirateGrade(strength: number, band: number): PirateGrade {
  const S = PATROL;
  const tier = clamp(1 + Math.floor(strength / S.tierStep), 1, S.tierCap[band]);
  const sizeByStrength = 1 + S.sizeSteps.filter(x => strength >= x).length;
  return {
    tier, maxSize: Math.min(S.sizeCap[band], sizeByStrength),
    maxCost: Math.max(S.hullCostFloor, strength * S.hullCostPerStrength),
    group: clamp(1 + Math.floor(strength / S.groupStep), S.groupMin[band], S.groupMax[band]), groupMin: S.groupMin[band],
  };
}

/** Bodies with a market or fuel, where traders and miners head. */
export function portBodies(bodies: Body[]): Body[] { return bodies.filter(b => b.sites.some(s => s.services.includes('market') || s.services.includes('fuel'))); }

/** Chooses where an AI ship goes next; returns null when it should leave the system. */
export function pickDestination(role: AIRole, bodies: Body[], rng: RNG): Body | null {
  const ports = portBodies(bodies);
  if (role === 'miner') { const f = bodies.filter(x => x.kind === 'field'); return rng.chance(0.5) && f.length ? rng.pick(f) : ports.length ? rng.pick(ports) : null; }
  if (role === 'trader') return ports.length && rng.chance(0.75) ? rng.pick(ports) : null;
  return rng.pick(bodies.filter(x => x.kind !== 'star'));
}

/** Nearest hostile within 2600 units that this ship wants to fight, or null. Pirates do not fight each other. */
export function acquireTarget(s: Combatant, ships: Combatant[]): Combatant | null {
  let best: Combatant | null = null, bd = 2600 ** 2;
  for (const o of ships) {
    if (o.dead || !isHostile(s, o)) continue;
    if (s.ai!.role === 'pirate' && o.ai && o.ai.role === 'pirate') continue;
    const d = (o.x - s.x) ** 2 + (o.z - s.z) ** 2; if (d < bd) { bd = d; best = o; }
  }
  return best;
}
