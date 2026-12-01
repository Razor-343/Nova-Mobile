// The global assets window (Addendum B1): everything the player owns by location, with search and filters. View-only from a
// distance; tapping a location plots a route there (the existing `plot` action). Opens from the main menu, in flight or docked.
import { FACTION } from '../content/tables';
import { cr, esc } from '../core/util';
import { btn } from './widgets';
import { AssetFilter, AssetKind, NO_FILTER, buildAssets, filterAssets } from './assetsModel';

let filter: AssetFilter = { ...NO_FILTER };
const KINDS: [AssetKind | 'all', string][] = [['all', 'All'], ['ship', 'Ships'], ['storage', 'Storage'], ['fleet', 'Fleet'], ['crew', 'Crew'], ['funds', 'Funds'], ['outpost', 'Outposts']];

export function setAssetFilter(patch: Partial<AssetFilter>): void { filter = { ...filter, ...patch }; }
export function clearAssetFilter(): void { filter = { ...NO_FILTER }; }

export function assetsView(): string {
  const all = buildAssets(), shown = filterAssets(all.locations, filter);
  const factions = [...new Set(all.locations.map(l => l.faction).filter(f => FACTION[f]))].sort();
  const systems = [...new Map(all.locations.filter(l => l.sys !== null).map(l => [l.sys as number, l.title.split(',').pop()!.trim().replace(' (your position)', '')])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const chip = (on: boolean, label: string, a: string, v: string) => `<button class="${on ? 'on' : ''}" data-a="${a}" data-v="${esc(v)}">${esc(label)}</button>`;
  let h = `<div class="card"><div class="row"><span>Estimated total</span><b>${cr(all.total)}</b></div>
    <div class="dim">Credits, ships, fittings, stored goods and cargo at resale value, less fines. Crew are listed but not valued; outposts and stations count half the cost of their built modules.</div></div>
    <div class="row"><input id="assetq" type="search" placeholder="Search assets, stations, systems" value="${esc(filter.q)}" aria-label="Search assets" style="flex:1">${btn('Search', 'asearch', '', 'sm')}</div>
    <nav class="chips" aria-label="Asset type">${KINDS.map(([k, n]) => chip(filter.kind === k, n, 'akind', k)).join('')}</nav>
    <nav class="chips" aria-label="Faction">${chip(!filter.faction, 'Any faction', 'afaction', '')}${factions.map(f => chip(filter.faction === f, FACTION[f].short, 'afaction', f)).join('')}</nav>
    <nav class="chips" aria-label="System">${chip(filter.sys === null, 'Any system', 'asys', '')}${systems.map(([id, n]) => chip(filter.sys === id, n, 'asys', String(id))).join('')}</nav>`;
  if (!shown.length) return h + '<p class="dim">Nothing matches.</p>';
  for (const l of shown) {
    h += `<div class="card asset" data-loc="${esc(l.key)}"><div class="site"><div><b>${esc(l.title)}</b> <span class="tag">${cr(l.value)}</span></div>${l.sys !== null ? btn('Set route', 'plot', l.sys, 'sm') : ''}</div>`
      + l.lines.map(x => `<div class="row"><span><b>${esc(x.label)}</b><div class="dim">${esc(x.detail)}</div></span>${x.value ? `<span class="dim">${cr(x.value)}</span>` : ''}</div>`).join('') + '</div>';
  }
  return h;
}
