// Markup helpers shared by the full-screen interfaces: buttons, meters, faction tags, tab icons, stat-delta chips,
// the power bar and the ship slot diagram. Pure string builders; the panels decide what to show.
import { FACTION, MODULE } from '../content/tables';
import type { ShipDef } from '../content/schema';
import { clamp, esc, hex } from '../core/util';
import { slotNodes, powerBudget, PowerBudget, SlotKind, StatRow } from './stationModel';
import { Delta, pctLabel, diffLabel, tone as toneOf } from './marketModel';

export const btn = (label: string, a: string, v: string | number = '', cls = '', off = '', extra = '') =>
  `<button class="b ${cls}" data-a="${a}" data-v="${v}" ${extra} ${off ? 'disabled title="' + off + '"' : ''}>${label}${off ? `<small>${off}</small>` : ''}</button>`;
export const bar = (v: number, color: string) => `<span class="meter"><i style="width:${clamp(v * 100, 0, 100)}%;background:${color}"></i></span>`;
export const facTag = (f: string) => FACTION[f] ? `<span class="tag" style="border-color:${hex(FACTION[f].color)};color:${hex(FACTION[f].color)}">${FACTION[f].short}</span>` : '<span class="tag">Unclaimed</span>';
/** Faction accent as a CSS colour for theming a station screen. */
export const accentOf = (faction: string): string => (FACTION[faction] ? hex(FACTION[faction].color) : '#566070');

// ---- tab icons: original 24x24 line icons, inline so the station screen needs nothing from index.html
const ICON: Record<string, string> = {
  overview: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v6M12 7.5v.5"/>',
  services: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.6 2.6-2.5-.6-.6-2.5z"/>',
  market: '<path d="M3 5h3l2 10h10l2-7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  outfit: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  shipyard: '<path d="M12 3l4 9-1.5 2.5L18 19H6l3.5-4.5L8 12z"/><path d="M12 15v4"/>',
  missions: '<path d="M6 3v18M6 4h11l-2.5 4L17 12H6"/>',
  bar: '<path d="M6 4h12l-1.5 8a4.5 4.5 0 0 1-9 0z"/><path d="M12 16.5V21M8.5 21h7"/>',
  base: '<path d="M4 20V10l8-6 8 6v10z"/><path d="M9 20v-6h6v6"/>',
  storage: '<path d="M4 8l8-4 8 4v10l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v10"/>',
  explore: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
};
export const tabIcon = (name: string): string => `<svg class="tic" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[name] ?? ''}</svg>`;

// ---- arrows and chips

/** "▼ 12%" with a class that says whether it is good news for the player; never colour alone (the arrow and number say it too). */
export function arrowTag(d: Delta | null, side: 'buy' | 'sell', text: string, kind: 'pct' | 'diff' = 'pct', title = ''): string {
  if (!d) return '';
  return `<span class="dl ${toneOf(d, side)}" title="${esc(title)}" aria-label="${esc(title || text)}">${kind === 'pct' ? pctLabel(d) : diffLabel(d)} <i>${esc(text)}</i></span>`;
}

/** A stat-delta chip such as "+120 Hull" (green) or "-8 Thrust" (red). */
export function statChip(r: StatRow): string {
  const n = Math.abs(r.diff).toFixed(r.digits), sign = r.diff > 0 ? '+' : '-';
  return `<span class="chip ${r.tone}" title="${esc(r.label)}: ${r.now.toFixed(r.digits)} to ${r.next.toFixed(r.digits)}">${sign}${n} ${esc(r.label)}</span>`;
}
export const statChips = (rows: StatRow[], max = 6): string => {
  const ch = rows.filter(r => r.tone !== 'flat').slice(0, max).map(statChip).join('');
  return ch ? `<div class="chipsrow">${ch}</div>` : '';
};

// ---- power budget

export function powerBar(b: PowerBudget, label: string): string {
  const pct = clamp(b.ratio, 0, 1) * 100, cls = b.ratio > 1 ? 'over' : b.ratio > 0.85 ? 'high' : '';
  return `<div class="pbar ${cls}" role="img" aria-label="${esc(label)}"><div class="track"><i style="width:${pct}%"></i></div><span>${esc(label)}</span></div>`;
}
export { powerBudget };

// ---- ship slot diagram

const TYPE_NAME: Record<SlotKind, string> = { W: 'Weapon', T: 'Turret', D: 'Drive', C: 'Core', U: 'Utility' };
const ROW_Y: Record<SlotKind, number> = { W: 34, T: 72, C: 110, U: 140, D: 170 };
/** SVG of the hull with one tappable node per slot. Empty slots are dashed with a plus; `sel` highlights a slot type. */
export function shipDiagram(def: ShipDef, mods: string[], sel: SlotKind, accent: string): string {
  const nodes = slotNodes(def, mods); let out = '';
  const byType = new Map<SlotKind, typeof nodes>();
  for (const n of nodes) { if (!byType.has(n.type)) byType.set(n.type, []); byType.get(n.type)!.push(n); }
  for (const [type, list] of byType) {
    const perRow = Math.min(8, list.length), rows = Math.ceil(list.length / perRow), step = Math.min(36, 230 / perRow);
    list.forEach((n, i) => {
      const r = Math.floor(i / perRow), c = i % perRow, inRow = r === rows - 1 ? list.length - r * perRow : perRow;
      const cx = 170 + (c - (inRow - 1) / 2) * step, cy = ROW_Y[type] + r * 20 - (rows - 1) * 8;
      const m = n.module ? MODULE[n.module] : null, label = m ? `${TYPE_NAME[type]} slot ${n.index + 1}: ${m.name}` : `${TYPE_NAME[type]} slot ${n.index + 1}: empty`;
      const on = type === sel;
      out += `<g class="node ${m ? 'full' : 'empty'}${on ? ' sel' : ''}" role="button" tabindex="0" data-a="slot" data-v="${type}" aria-label="${esc(label)}"><title>${esc(label)}</title>
        <circle class="hit" cx="${cx}" cy="${cy}" r="18"/><circle class="dot" cx="${cx}" cy="${cy}" r="12"/>
        <text x="${cx}" y="${cy + 4}" text-anchor="middle">${m ? esc(m.name.charAt(0)) : '+'}</text></g>`;
    });
    out += `<text class="rowlbl" x="${Math.max(6, 170 - (perRow - 1) / 2 * step - 32)}" y="${ROW_Y[type] + 4 - (rows - 1) * 8}">${type}</text>`;
  }
  return `<svg class="diagram" viewBox="0 0 340 196" style="--acc:${accent}" role="group" aria-label="${esc(def.name)} slots">
    <path class="hull" d="M170 8 L214 66 L232 150 L196 184 L170 174 L144 184 L108 150 L126 66 Z"/><path class="keel" d="M170 8 V174"/>${out}</svg>`;
}
