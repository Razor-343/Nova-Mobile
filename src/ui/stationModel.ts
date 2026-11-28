// Outfitter and shipyard maths (design 6.3), pure: stat deltas for a prospective change, the power budget bar, and the
// shipyard comparison. The panels only format these rows.
import type { ShipDef, ModuleDef } from '../content/schema';
import { MODULE } from '../content/tables';
import { computeStats, Stats } from '../sim/game/state';
import type { Tone } from './marketModel';

interface StatDef { key: keyof Stats; label: string; /** false when a lower number is better */ higher: boolean; digits: number }
export const STAT_DEFS: readonly StatDef[] = [
  { key: 'hullMax', label: 'Hull', higher: true, digits: 0 }, { key: 'shieldMax', label: 'Shield', higher: true, digits: 0 },
  { key: 'speed', label: 'Speed', higher: true, digits: 0 }, { key: 'accel', label: 'Thrust', higher: true, digits: 0 },
  { key: 'turn', label: 'Turn', higher: true, digits: 1 }, { key: 'cargo', label: 'Hold', higher: true, digits: 0 },
  { key: 'fuelMax', label: 'Fuel', higher: true, digits: 1 }, { key: 'ecap', label: 'Energy', higher: true, digits: 0 },
  { key: 'powerFree', label: 'Spare power', higher: true, digits: 0 }, { key: 'mass', label: 'Mass', higher: false, digits: 0 },
];

export interface StatRow { key: keyof Stats; label: string; now: number; next: number; diff: number; tone: Tone; digits: number }

/** One row per stat that changes or matters: the current value, the value after, and whether the change is good for the player. */
export function statRows(now: Stats, next: Stats): StatRow[] {
  return STAT_DEFS.map(d => {
    const a = now[d.key], b = next[d.key], eps = Math.pow(10, -d.digits) / 2, diff = Math.abs(b - a) < eps ? 0 : b - a;
    return { key: d.key, label: d.label, now: a, next: b, diff, tone: diff === 0 ? 'flat' : (diff > 0) === d.higher ? 'good' : 'bad', digits: d.digits };
  });
}

/** Stats with module `add` fitted and/or the module at index `removeAt` taken out. */
export function afterFit(def: ShipDef, mods: string[], change: { add?: ModuleDef; removeAt?: number }): Stats {
  const next = mods.slice();
  if (change.removeAt !== undefined && change.removeAt >= 0 && change.removeAt < next.length) next.splice(change.removeAt, 1);
  if (change.add) next.push(change.add.id);
  return computeStats(def, next);
}

export interface PowerBudget { produced: number; drawn: number; free: number; /** drawn / produced, 0..1+ (over 1 = overloaded) */ ratio: number }
/** Reactor output against module draw. Modules with negative power draw; the hull and reactors supply. */
export function powerBudget(def: ShipDef, mods: string[]): PowerBudget {
  let produced = def.power, drawn = 0;
  for (const id of mods) { const m = MODULE[id]; if (!m) continue; if (m.power >= 0) produced += m.power; else drawn -= m.power; }
  return { produced, drawn, free: produced - drawn, ratio: produced > 0 ? drawn / produced : drawn > 0 ? 2 : 0 };
}

export type SlotKind = 'W' | 'T' | 'D' | 'C' | 'U';
export interface SlotNode { type: SlotKind; index: number; module: string | null }
/** The slots of a hull in display order, each filled with the installed module of that slot type (in install order) or empty. */
export function slotNodes(def: ShipDef, mods: string[]): SlotNode[] {
  const by: Record<SlotKind, string[]> = { W: [], T: [], D: [], C: [], U: [] };
  for (const id of mods) { const m = MODULE[id]; if (m && by[m.slot as SlotKind]) by[m.slot as SlotKind].push(id); }
  const out: SlotNode[] = [];
  for (const type of ['W', 'T', 'D', 'C', 'U'] as SlotKind[]) for (let i = 0; i < def.slots[type]; i++) out.push({ type, index: i, module: by[type][i] ?? null });
  return out;
}

export interface TradeIn { price: number; fit: number; tradeIn: number; net: number }
/** The shipyard sum: hull and standard fit, less the current ship's trade-in value. A negative `net` is money back. */
export function tradeInBreakdown(hullCost: number, fitCost: number, tradeIn: number): TradeIn { return { price: hullCost, fit: fitCost, tradeIn, net: hullCost + fitCost - tradeIn }; }
