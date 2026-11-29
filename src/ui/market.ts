// The Market tab (design 6.3): price arrows against the last station visited and the galaxy average, "you bought at X",
// and press-and-hold buttons for the maximum. The maths lives in marketModel.ts; the transactions in the sim.
import { COMMODITIES, ECON } from '../content/tables';
import { Site, stock } from '../sim/game/galaxy';
import { P, cargoFree } from '../sim/game/state';
import { buyPrice, sellPrice, knownAveragePrice } from '../sim/game/economy';
import { t } from '../core/i18n';
import { esc, fmt } from '../core/util';
import { btn, arrowTag } from './widgets';
import { buildRow, sortRows, maxBuy, RowInput, Row } from './marketModel';

let current: Site | null = null, last: Site | null = null;

/** Records a visit to a market so the next one can compare prices against it. */
export function noteMarketVisit(s: Site): void {
  if (!s.services.includes('market')) return;
  if (current && current.id !== s.id) last = current;
  current = s;
}
export const lastMarket = (): Site | null => last;

/** The rows for `site` on the current day, sorted for display. */
export function marketRows(site: Site, ref: Site | null = last): Row[] {
  const inStock = new Set(stock(site)), black = site.services.includes('black'), e = ECON[site.econ];
  return sortRows(COMMODITIES.map(c => {
    const i: RowInput = {
      id: c.id, name: c.name, illegal: !!c.illegal, inStock: inStock.has(c.id), have: P.cargo[c.id] || 0,
      buy: buyPrice(site, c.id), sell: sellPrice(site, c.id), paid: P.paid?.[c.id] ?? null,
      last: ref && ref.id !== site.id ? buyPrice(ref, c.id) : null, avg: knownAveragePrice(c.id),
      canSell: !c.illegal || black, econ: e.out.includes(c.id) ? 'low' : e.in.includes(c.id) ? 'high' : '',
    };
    return buildRow(i);
  }));
}

/** Market depth (10.2): what the player has pushed into (+) or out of (-) this market lately moves its price the other way. */
function depthTag(siteId: string, cid: string): string {
  const d = P.depth[`${siteId}|${cid}`]; if (!d || Math.abs(d.v) < 0.5) return '';
  return d.v > 0 ? ` <i class="lo" title="You have been selling here: the price is pushed down">▼ ${Math.round(d.v)} t sold</i>` : ` <i class="hi" title="You have been buying here: the price is pushed up">▲ ${Math.round(-d.v)} t bought</i>`;
}
/** Attribute that makes a button act on press-and-hold: `lpv` is the value the long press sends instead of `data-v`. */
const hold = (v: string) => `data-lpv="${v}"`;

function rowHtml(r: Row, site: Site): string {
  const free = cargoFree(), can = maxBuy(r.buy, P.credits, free);
  const buyOff = r.inStock ? (free <= 0 ? t('trade.holdFull') : P.credits < r.buy ? t('trade.cannotAfford') : '') : '';
  const buy = r.inStock ? btn(t('mkt.buy'), 'buy', `${r.id}|1`, 'sm pri', buyOff, hold(`${r.id}|${Math.max(1, can)}`)) + btn('×10', 'buy', `${r.id}|10`, 'sm', buyOff) : '';
  const sell = r.have > 0 ? (r.canSell ? btn(t('mkt.sell'), 'sell', `${r.id}|1`, 'sm', '', hold(`${r.id}|9999`)) + btn(`${t('mkt.sellAll')} · ${fmt(r.sell * r.have)}`, 'sell', `${r.id}|9999`, 'sm') : `<span class="dim">${t('mkt.noBuyer')}</span>`) : '';
  const lastName = last?.name ?? '';
  const arrows = r.inStock ? arrowTag(r.vsLast, 'buy', t('mkt.vsLast', { site: lastName }), 'pct', t('mkt.vsLast', { site: lastName })) + arrowTag(r.vsAvg, 'buy', t('mkt.vsAvg'), 'pct', t('mkt.vsAvg')) : '';
  const paid = r.have > 0 && r.paid !== null
    ? `<div class="dim">${t('mkt.paid', { price: Math.round(r.paid) })} · ${t('mkt.sellsFor', { price: r.sell })} ${arrowTag(r.profit, 'sell', t('mkt.perTonne'), 'diff', t('mkt.profit'))}</div>` : '';
  return `<div class="card mrow"><div class="mmain"><div class="mname"><b>${esc(r.name)}</b>${r.econ ? `<i class="${r.econ === 'low' ? 'lo' : 'hi'}">${t('mkt.' + r.econ)}</i>` : ''}${r.illegal ? ` <i class="warn">${t('mkt.illegal')}</i>` : ''}${r.have ? ` <span class="dim">${t('mkt.hold', { n: r.have })}</span>` : ''}${depthTag(site.id, r.id)}</div>
    ${r.inStock ? `<div class="mprice"><span class="pv">${fmt(r.buy)}</span> cr ${arrows}</div>` : ''}${paid}</div><div class="mact">${buy}${sell}</div></div>`;
}

export function marketView(site: Site): string {
  const rows = marketRows(site);
  const avgNote = knownAveragePrice(COMMODITIES[0].id) === null ? `<p class="dim">${t('mkt.avgLocked')}</p>` : '';
  return `<p class="dim">${t('mkt.hint')}</p>${last && last.id !== site.id ? `<p class="dim">${t('mkt.lastStop', { site: esc(last.name) })}</p>` : ''}${avgNote}`
    + (rows.length ? rows.map(r => rowHtml(r, site)).join('') : `<p class="dim">${t('mkt.empty')}</p>`) + `<p class="dim">${t('mkt.econNote')}</p>`;
}
