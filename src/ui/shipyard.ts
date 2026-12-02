// The Shipyard tab (design 6.3): a 3D turntable of the hull in its faction livery, its stats against the ship you fly, and a
// plain trade-in sum. The maths lives in stationModel.ts; the purchase itself in the sim (buyShip).
import { FACTION, SHIP, SLOT_NAME, Slot, ShipDef } from '../content/tables';
import { DESIGN_LANGUAGE, hullCrew, hullLengthM, shipClassOf } from '../content';
import { Site } from '../sim/game/galaxy';
import { parkedShipQuote } from '../sim/game/assets';
import { hullMaker, yardStock } from '../sim/game/shipyards';
import { P, computeStats, shipQuote, shipValue } from '../sim/game/state';
import { hullAccess } from '../sim/progression';
import { t } from '../core/i18n';
import { cr, esc } from '../core/util';
import { Turntable } from '../render/turntable';
import { btn, facTag, statChip } from './widgets';
import { statRows, tradeInBreakdown } from './stationModel';

const SLOTS: Slot[] = ['W', 'T', 'D', 'C', 'U'];

/** Hulls this yard will sell the player (not the one they fly). The rule lives in the sim (shipyards.ts, ISL-146): tech, faction, pirate yards, and the manufacturers stocked by region. */
export const yardList = (site: Site): ShipDef[] => yardStock(site, P.ship);

/** The class line under a hull: its real class, the length and crew it stands for, and the manufacturer when it is a maker build. */
function classLine(d: ShipDef): string {
  const cls = shipClassOf(d), m = hullMaker(d);
  const facts = t('yard.classFacts', { cls: cls.name, len: hullLengthM(d), crew: hullCrew(d) });
  return m ? `${facts} · ${t('yard.builtBy', { maker: m.name, language: DESIGN_LANGUAGE[m.language]?.name ?? m.language })}` : facts;
}
/** The livery a hull is shown in: its own faction's, else the yard's. */
export const liveryOf = (d: ShipDef, site: Site): string => d.faction || (FACTION[site.faction] ? site.faction : 'independent');

function blockFor(d: ShipDef, net: number): string {
  const locked = hullAccess(P, d); if (locked) return locked;
  return P.credits < net ? t('trade.cannotAfford') : '';
}

function card(d: ShipDef, net: number, sel: boolean, blk: string, site: Site): string {
  return `<div class="card yrow${sel ? ' sel' : ''}"><div class="site"><div><b>${esc(d.name)}</b> <span class="dim">${esc(d.cls)} · size ${d.size}</span> ${d.faction ? facTag(d.faction) : ''}
    <div class="dim">${esc(classLine(d))}</div><div class="dim">${esc(d.desc)}</div></div><div class="col r">${btn(net >= 0 ? cr(net) : `+${cr(-net)}`, 'buyship', d.id, 'sm pri', blk)}${btn(`${t('yard.buyPark')} · ${cr(parkedShipQuote(d, site.tech).price)}`, 'buypark', d.id, 'sm', blockFor(d, parkedShipQuote(d, site.tech).price))}${btn(sel ? t('yard.previewing') : t('yard.preview'), 'yprev', d.id, 'sm', sel ? ' ' : '')}</div></div></div>`;
}

/** The preview panel for `d`: turntable host, stat comparison and the trade-in sum. */
function previewPanel(d: ShipDef, site: Site): string {
  const q = shipQuote(d, site.tech), now = computeStats(SHIP[P.ship], P.mods), next = computeStats(d, q.mods);
  const tin = shipValue(), sum = tradeInBreakdown(q.net + tin, 0, tin); // hull and standard fit, as the yard prices them
  const rows = statRows(now, next).map(r => `<tr><td>${esc(r.label)}</td><td>${r.now.toFixed(r.digits)}</td><td>${r.next.toFixed(r.digits)}</td><td>${r.tone === 'flat' ? '' : statChip(r)}</td></tr>`).join('');
  return `<div class="card yprev"><div class="ytop"><div id="tt-host" class="tt" role="img" aria-label="${esc(t('yard.turntableLabel', { name: d.name }))}"></div>
    <div class="ysum"><b>${esc(d.name)}</b> ${d.faction ? facTag(d.faction) : ''}<div class="dim">${esc(d.cls)} · ${SLOTS.map(s => `${SLOT_NAME[s]} ×${d.slots[s]}`).join(' · ')}</div>
      <div class="tin"><div class="row"><span>${t('yard.price')}</span><b>${cr(sum.price)}</b></div><div class="row"><span>${t('yard.tradeIn', { ship: esc(SHIP[P.ship].name) })}</span><b>− ${cr(tin)}</b></div><div class="row total"><span>${t(sum.net >= 0 ? 'yard.youPay' : 'yard.youReceive')}</span><b class="pay">${cr(Math.abs(sum.net))}</b></div></div></div></div>
    <table class="cmp"><tr><th></th><th>${t('yard.yours')}</th><th>${esc(d.name)}</th><th></th></tr>${rows}</table><p class="dim">${t('yard.note')}</p></div>`;
}

/** The shipyard tab markup. `previewId` is the hull on the turntable (the cheapest on offer when null or no longer for sale). */
export function shipyardView(site: Site, previewId: string | null): { html: string; preview: ShipDef | null } {
  const list = yardList(site);
  const preview = list.find(d => d.id === previewId) ?? list[0] ?? null;
  let h = `<p class="dim">${t('yard.intro', { ship: esc(SHIP[P.ship].name), value: cr(shipValue()) })}</p>`;
  if (preview) h += previewPanel(preview, site);
  for (const d of list) { const net = shipQuote(d, site.tech).net; h += card(d, net, d === preview, blockFor(d, net), site); }
  return { html: h + (list.length ? '' : `<p class="dim">${t('yard.none')}</p>`), preview };
}

// ---- the turntable's life: created when the shipyard tab shows a hull, freed when it goes away

let tt: Turntable | null = null, ttKey = '';
export function disposeTurntable(): void { if (tt) { tt.dispose(); tt = null; ttKey = ''; } }

/** Call after the screen has rendered. Puts the turntable in #tt-host (reusing its renderer) or frees it when the host is gone. */
export function syncTurntable(preview: ShipDef | null, site: Site): void {
  const host = document.getElementById('tt-host');
  if (!host || !preview) { disposeTurntable(); return; }
  if (!tt) tt = new Turntable();
  if (!tt.usable) { host.textContent = t('yard.no3d'); return; }
  const key = `${preview.id}|${liveryOf(preview, site)}`;
  if (key !== ttKey) { tt.setShip(preview, liveryOf(preview, site)); ttKey = key; }
  tt.attach(host);
}
