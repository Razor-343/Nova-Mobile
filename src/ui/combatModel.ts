// Combat HUD logic that needs no DOM or three.js: turns the sim's read-only CombatView into the numbers and states the
// HUD shows. Kept pure so it is unit-tested directly (tests/ui/combatModel.test.ts).
import type { MountView, OrdnanceView, ShipStatusView } from '../sim/combat/view';

export type Level = 'ok' | 'warn' | 'crit';

/** Colour band for a "bigger is better" fraction (armour, structure, component efficiency). */
export function goodLevel(f: number): Level { return f > 0.6 ? 'ok' : f > 0.3 ? 'warn' : 'crit'; }
/** Colour band for a "bigger is worse" fraction (heat load, g-fatigue). */
export function loadLevel(f: number): Level { return f < 0.6 ? 'ok' : f < 0.9 ? 'warn' : 'crit'; }

export const pct = (f: number): number => Math.round(Math.min(1, Math.max(0, Number.isFinite(f) ? f : 0)) * 100);

/** Facing order in ShipStatusView.armour is fore, port, aft, starboard; the HUD draws them as a cross. */
export const FACING_KEYS = ['fore', 'port', 'aft', 'starboard'] as const;

export interface ArmourCell { key: typeof FACING_KEYS[number]; pct: number; level: Level; facing: boolean }
export function armourCells(s: ShipStatusView): ArmourCell[] {
  return FACING_KEYS.map((key, i) => ({ key, pct: pct(s.armour[i]), level: goodLevel(s.armour[i]), facing: s.facingTo === i }));
}

/** Time-to-impact as shown beside a track: "3.2s", "12s", or "--" when it will miss. */
export function formatTti(tti: number): string {
  if (!Number.isFinite(tti) || tti < 0) return '--';
  return tti < 10 ? `${tti.toFixed(1)}s` : `${Math.round(tti)}s`;
}

export interface ThreatSummary { locked: number; incoming: number; soonest: number; soonestId: number }
/** Lock warning state: how many hostile missiles/torpedoes hold the player, and the closest hostile impact. */
export function threatSummary(ord: readonly OrdnanceView[]): ThreatSummary {
  const r: ThreatSummary = { locked: 0, incoming: 0, soonest: Infinity, soonestId: -1 };
  for (const o of ord) {
    if (!o.hostile) continue;
    r.incoming++;
    if (o.lockedOnPlayer) r.locked++;
    if (o.timeToImpact < r.soonest) { r.soonest = o.timeToImpact; r.soonestId = o.id; }
  }
  return r;
}

/** The hostile tracks worth labelling: finite time to impact, soonest first, at most `max`. */
export function labelledTracks(ord: readonly OrdnanceView[], max: number): OrdnanceView[] {
  return ord.filter(o => o.hostile && Number.isFinite(o.timeToImpact)).sort((a, b) => a.timeToImpact - b.timeToImpact).slice(0, max);
}

export type MountState = 'ready' | 'busy' | 'empty' | 'hot';
export interface MountRow { rounds: string; heat: number; heatLevel: Level; state: MountState }
export function mountRow(m: MountView): MountRow {
  const empty = m.maxRounds >= 0 && m.rounds <= 0;
  return {
    rounds: m.rounds < 0 ? '∞' : m.maxRounds > 0 ? `${m.rounds}/${m.maxRounds}` : String(m.rounds),
    heat: pct(m.heat), heatLevel: loadLevel(m.heat),
    state: empty ? 'empty' : m.heat >= 1 ? 'hot' : m.ready ? 'ready' : 'busy',
  };
}

/** Total rounds across the mounts that carry a finite magazine; null when every mount is unlimited (beams, mass drivers on power). */
export function ammoSummary(mounts: readonly { rounds: number; maxRounds: number; role: string }[]): { rounds: number; max: number; level: Level } | null {
  let rounds = 0, max = 0;
  for (const m of mounts) if (m.role !== 'pd' && m.maxRounds > 0) { rounds += Math.max(0, m.rounds); max += m.maxRounds; }
  if (max <= 0) return null;
  const f = rounds / max;
  return { rounds, max, level: rounds <= 0 ? 'crit' : f < 0.25 ? 'warn' : 'ok' };
}

/** Next ammo in the list after `currentId`, wrapping; null when there is nothing else to load. */
export function nextAmmo<T extends { id: string }>(available: readonly T[], currentId: string): T | null {
  if (available.length < 2) return null;
  const i = available.findIndex(a => a.id === currentId);
  return available[(i + 1) % available.length];
}

export interface ComponentRow { zone: string; pct: number; level: Level }
/** Damaged components (efficiency < 1), worst first, at most `max`. */
export function damagedComponents(s: ShipStatusView, max: number): ComponentRow[] {
  return s.components.filter(c => c.efficiency < 0.995).sort((a, b) => a.efficiency - b.efficiency).slice(0, max)
    .map(c => ({ zone: c.zone, pct: pct(c.efficiency), level: goodLevel(c.efficiency) }));
}

/** Status flags in priority order, as i18n key suffixes. */
export function statusFlags(s: ShipStatusView): string[] {
  const f: string[] = [];
  if (s.blackout) f.push('blackout');
  if (s.crippled) f.push('crippled');
  if (s.mobilityKill) f.push('mobilityKill');
  if (s.firepowerKill) f.push('firepowerKill');
  return f;
}

/** The combat panels show when something is shooting or being shot at; the player can also pin them open. */
export function combatActive(v: { ordnance: readonly OrdnanceView[]; rings: readonly { kind: string }[]; target: unknown }): boolean {
  return v.target !== null || v.ordnance.some(o => o.hostile) || v.rings.some(r => r.kind === 'threat');
}
