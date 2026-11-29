// Combat rules: who is hostile to whom, and damage resolution. Pure functions over plain data.
import { FACTION, WeaponDef } from '../../content/tables';
import { P, rep } from './state';
import { perkFx } from '../progression';
import type { Combatant } from './types';

export function isHostile(a: Combatant, b: Combatant): boolean {
  if (a === b) return false;
  if (a.ally || b.ally) {
    // Wingmen (8.1) share the player's friends and enemies, whatever flag they hire under.
    const o = a.ally ? b : a;
    if (o.isPlayer || o.ally) return false;
    if (o.angry) return true;
    return FACTION[o.faction].pirate ? rep(o.faction) < 25 : rep(o.faction) <= -30;
  }
  if (a.isPlayer || b.isPlayer) {
    const o = a.isPlayer ? b : a;
    if (o.angry) return true;
    const f = FACTION[o.faction];
    return f.pirate ? rep(o.faction) < 25 : rep(o.faction) <= -30;
  }
  const fa = FACTION[a.faction], fb = FACTION[b.faction];
  return fa.enemies.includes(b.faction) || fb.enemies.includes(a.faction);
}

/** Whether a shot or beam from `owner` may damage `s`. `playerTarget` is the player's current lock. */
export function canHit(owner: Combatant, s: Combatant, playerTarget: unknown): boolean {
  if (s === owner || s.dead) return false;
  if (owner.isPlayer) return isHostile(owner, s) || s === playerTarget;
  return isHostile(owner, s) || s === owner.ai?.tgt;
}

/** Combat-perk damage multiplier: dmgOut on what the player deals, dmgIn on what ships deal the player. */
export function damageMul(s: { isPlayer: boolean }, by: { isPlayer: boolean } | null): number {
  if (!by || !P) return 1;
  return s.isPlayer && !by.isPlayer ? perkFx(P).dmgIn : by.isPlayer && !s.isPlayer ? perkFx(P).dmgOut : 1;
}

export interface DamageResult { hullLost: number; shieldHit: boolean; applied: boolean; }

/**
 * Applies `amt` raw damage to shield then hull, mutating `s`. Weapons scale shield and hull damage separately;
 * armour resistance applies to hull only. Hits the player takes from other ships are reduced by 30%.
 * Combat perks scale what the player deals (dmgOut) and takes from ships (dmgIn).
 */
export function resolveDamage(s: Combatant, amt: number, w: WeaponDef | null, by: Combatant | null): DamageResult {
  amt *= damageMul(s, by);
  if (s.isPlayer && by) amt *= 0.7;
  let shieldHit = false;
  if (w && s.shield > 0) {
    shieldHit = true;
    const sd = amt * w.shield;
    if (s.shield >= sd) { s.shield -= sd; amt = 0; } else { amt *= 1 - s.shield / sd; s.shield = 0; }
  }
  let hullLost = 0;
  if (amt > 0) { hullLost = amt * (w ? w.hull : 1) * (1 - s.st.resist); s.hull -= hullLost; }
  return { hullLost, shieldHit, applied: true };
}

/** Reaction of an AI ship that was just hit by `by`. */
export function reactToHit(s: Combatant, by: Combatant, rand: number): void {
  const ai = s.ai; if (!ai) return;
  const fighter = ai.role === 'patrol' || ai.role === 'pirate';
  if (fighter) { if (!ai.tgt || rand < 0.02) { ai.tgt = by; ai.state = 'attack'; } }
  else if (ai.state !== 'flee') { ai.tgt = by; ai.state = 'flee'; }
}
