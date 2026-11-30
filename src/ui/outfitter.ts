// The Outfitter tab (design 6.3): a ship diagram with tappable slots, green and red stat deltas before buying, and the power
// budget as a bar. The maths lives in stationModel.ts; the transactions in the sim.
import { WEAPONS, AMMO, MANUFACTURERS } from '../content';
import { WEAPON_MODULE_PREFIX } from '../content/data/weaponModules';
import { MODULES, MAKER_MODULES, MODULE, SHIP, SLOT_NAME, Slot, ModuleDef } from '../content/tables';
import { Site } from '../sim/game/galaxy';
import { P, stats, computeStats, slotsUsed } from '../sim/game/state';
import { buyModuleBlock, moduleCost } from '../sim/game/economy';
import { moduleAccess } from '../sim/progression';
import { t } from '../core/i18n';
import { cr, fmt, hashStr } from '../core/util';
import { btn, accentOf, shipDiagram, statChips, powerBar, powerBudget } from './widgets';
import { statRows, afterFit } from './stationModel';

const WEAPON = Object.fromEntries(WEAPONS.map(w => [w.id, w]));
const AMMO_BY_ID = Object.fromEntries(AMMO.map(a => [a.id, a]));
export function modInfo(m: ModuleDef): string {
  const parts: string[] = [];
  const rec = m.weaponId ? WEAPON[m.weaponId] : undefined;
  if (rec) {
    const ammo = AMMO_BY_ID[m.ammoId ?? rec.defaultAmmo ?? ''];
    parts.push(`${rec.hardpoint} ${rec.family} · ${fmt(rec.calibreMm)} mm`, `range ${fmt(rec.rangeM / 1000)} km`, `${fmt(rec.rpm)} rpm`);
    if (ammo) parts.push(`loaded ${ammo.name}`);
  }
  if (m.w) {
    const w = m.w; const dps = w.kind === 'beam' ? w.dmg : w.dmg * w.rate;
    parts.push(`${dps.toFixed(0)} dmg/s`, `range ${fmt(w.range)}`, `shield ×${w.shield} hull ×${w.hull}`);
    if (w.mining) parts.push(`mining ×${w.mining}`);
  }
  const L: Record<string, (v: number) => string> = {
    shield: v => `+${fmt(v)} shield`, regen: v => `+${v.toFixed(1)} shield/s`, hull: v => `+${fmt(v)} hull`, resist: v => `-${Math.round(v * 100)}% hull damage`, pd: v => `point defence ${v}`,
    eregen: v => `+${v.toFixed(0)} energy/s`, ecap: v => `+${fmt(v)} energy`, thrust: v => `+${Math.round(v * 100)}% thrust`, turn: v => `+${Math.round(v * 100)}% turn`, speed: v => `+${Math.round(v * 100)}% speed`,
    jump: v => `-${Math.round(v * 100)}% jump fuel`, fuel: v => `+${v} fuel`, cruise: v => `+${Math.round(v * 100)}% cruise`, cargo: v => `+${v} t hold`, scan: v => `scanner level ${v}`, scoop: v => `scoop level ${v}`,
    tractor: v => `tractor range ${v}`, refine: () => 'refine ore aboard', cabins: v => `${v} berths`, heat: v => `heat rating ${v}`, repair: v => `+${v.toFixed(1)} hull/s`, stealth: v => `${Math.round(v * 100)}% scan evasion`,
    probes: v => `probes level ${v}`, salvage: v => `salvage level ${v}`, drill: v => `drill level ${v}`, grav: () => 'high-gravity landings',
  };
  for (const k in m.s) if (L[k]) parts.push(L[k](m.s[k]));
  parts.push(m.power > 0 ? `+${m.power} power` : m.power < 0 ? `${m.power} power` : 'no power draw', `${m.mass} t`);
  return parts.join(' · ');
}

/** Manufacturer variants are stocked by about a third of the outfitters (fixed per site); a maker tied to a faction sells only at that faction's sites. */
const MAKER_FACTION: Record<string, string | undefined> = Object.fromEntries(MANUFACTURERS.map(mk => [mk.id, mk.faction]));
const makerStocks = (m: ModuleDef, s: { id: string; faction: string }): boolean =>
  (!MAKER_FACTION[m.maker ?? ''] || MAKER_FACTION[m.maker!] === s.faction) && hashStr(s.id + m.id) % 100 < 35;

const SLOTS: Slot[] = ['W', 'T', 'D', 'C', 'U'];

/** The ship card: the diagram (tap a slot to list what fits it), the slot counts and the power budget bar. */
export function fitSummary(sel: Slot, site: Site | null): string {
  const def = SHIP[P.ship], st = stats(), u = slotsUsed(P.mods), b = powerBudget(def, P.mods);
  const label = t('out.power', { used: b.drawn, total: b.produced, free: b.free });
  return `<div class="card"><div class="site"><div><b>${def.name}</b> <span class="dim">${def.cls} · size ${def.size}</span></div></div>
    ${shipDiagram(def, P.mods, sel, accentOf(site ? site.faction : 'none'))}
    <div class="slots">${SLOTS.map(s => `<span>${SLOT_NAME[s]} ${u[s]}/${def.slots[s]}</span>`).join('')}</div>
    ${powerBar(b, label)}
    <p class="dim">${t('out.slotsHelp')}</p>
    <div class="dim">Hull ${fmt(st.hullMax)} · Shield ${Math.round(st.shieldMax)} · Speed ${Math.round(st.speed)} · Thrust ${Math.round(st.accel)} · Turn ${st.turn.toFixed(1)} · Hold ${st.cargo} t</div></div>`;
}

export function outfitView(site: Site, slotTab: Slot): string {
  const def = SHIP[P.ship]; const black = site.services.includes('black'); const now = computeStats(def, P.mods);
  const chips = SLOTS.map(x => `<button class="${x === slotTab ? 'on' : ''}" data-a="slot" data-v="${x}">${SLOT_NAME[x]}</button>`).join('');
  let h = fitSummary(slotTab, site) + `<p class="dim">${t('out.hint')}</p><nav class="chips">${chips}</nav><p class="dim" id="slot-help"><b>${SLOT_NAME[slotTab]}:</b> ${t('out.slotHelp.' + slotTab)}</p><h3>${t('out.installed')}</h3>`;
  const inst = P.mods.map((id, i) => ({ m: MODULE[id], i })).filter(x => x.m.slot === slotTab);
  h += inst.length ? inst.map(({ m, i }) => `<div class="card site"><div><b>${m.name}</b><div class="dim">${modInfo(m)}</div>${statChips(statRows(now, afterFit(def, P.mods, { removeAt: i })))}</div><div class="col r">${btn(t('out.store'), 'unfit', i, 'sm pri')}${btn(`${t('out.sell')} · ${cr(m.cost * 0.6)}`, 'sellfit', i, 'sm')}</div></div>`).join('') : `<p class="dim">${t('out.empty')}</p>`;
  h += `<h3>${t('out.forSale')}</h3>`;
  const list = [...MODULES, ...MAKER_MODULES.filter(m => makerStocks(m, site))].filter(m => m.slot === slotTab && m.tech <= site.tech + (site.kind === 'station' ? 1 : 0) && (!m.pirateOnly || black))
    .sort((a, b) => (a.weaponId && b.weaponId ? a.fam.localeCompare(b.fam) || a.size - b.size || a.cost - b.cost : 0));
  let lastFam = '';
  for (const m of list) {
    if (m.weaponId && m.fam !== lastFam) h += `<h3>${m.fam.slice(WEAPON_MODULE_PREFIX.length)}</h3>`;
    lastFam = m.fam;
    const blk = buyModuleBlock(m.id);
    h += `<div class="card site"><div><b>${m.name}</b> <span class="dim">size ${m.size}</span><div class="dim">${m.desc}</div><div class="dim">${modInfo(m)}</div>${blk ? '' : statChips(statRows(now, afterFit(def, P.mods, { add: m })))}</div><div class="col r">${btn(cr(moduleCost(m)), 'fit', m.id, 'sm pri', blk)}${btn(t('out.buyStore'), 'fitstore', m.id, 'sm', moduleAccess(P, m) || (P.credits < moduleCost(m) ? t('trade.cannotAfford') : ''))}</div></div>`;
  }
  return h + (list.length ? '' : `<p class="dim">${t('out.none')}</p>`);
}
