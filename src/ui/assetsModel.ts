// The global assets window's model (Addendum B1), pure: every asset the player owns, grouped by location, with an estimated
// value per location and in total, plus the search and filters. The panel (assetsPanel.ts) only formats these.
import { COMMODITY, FACTION, MODULE, SHIP } from '../content/tables';
import { FLEET_ROLE_DEFS, STORAGE } from '../content/data/crew';
import { findSite, galaxy } from '../sim/game/galaxy';
import { gameDay } from '../sim/clock';
import { P, computeStats, shipValue } from '../sim/game/state';
import { FLAGSHIP } from '../sim/game/holdings';
import { crewRoleName, ownedShipValue, siteLabel, storageCapOf, storageUsed, rentPerDay, sysOfSite } from '../sim/game/assets';
import { systemOwner } from '../sim/game/war';
import { holdingSiteId, holdingValue, runStates, staffOf } from '../sim/game/bases';

export type AssetKind = 'funds' | 'ship' | 'storage' | 'crew' | 'fleet' | 'outpost';
export interface AssetLine { kind: AssetKind; label: string; detail: string; value: number }
export interface AssetLocation {
  key: string; title: string; sys: number | null; faction: string;
  value: number; lines: AssetLine[];
}
export interface AssetsSummary { locations: AssetLocation[]; total: number; credits: number; fines: number }

const sellMods = (mods: string[]): number => mods.reduce((n, m) => n + MODULE[m].cost * STORAGE.sellFraction, 0);
const cargoValue = (c: Record<string, number>): number => Object.keys(c).reduce((n, k) => n + COMMODITY[k].base * c[k], 0);
const cargoText = (c: Record<string, number>): string => { const k = Object.keys(c).sort(); return k.length ? k.map(x => `${c[x]} t ${COMMODITY[x].name}`).join(', ') : 'empty hold'; };
const modsText = (mods: string[]): string => {
  const n: Record<string, number> = {}; for (const m of mods) n[m] = (n[m] || 0) + 1;
  return Object.keys(n).sort().map(m => `${MODULE[m].name}${n[m] > 1 ? ` ×${n[m]}` : ''}`).join(', ');
};
const factionOf = (sys: number | null): string => sys === null ? 'none' : systemOwner(sys) || 'none';
const hullText = (ship: string, mods: string[], hull: number): string => `hull ${Math.round(hull)}/${Math.round(computeStats(SHIP[ship], mods).hullMax)}`;

/** Collects everything the player owns. Locations are stations (storage, parked ships), systems (the flown ship, outposts), and funds. */
export function buildAssets(): AssetsSummary {
  const locs = new Map<string, AssetLocation>();
  const at = (key: string, title: string, sys: number | null): AssetLocation => {
    let l = locs.get(key); if (!l) locs.set(key, l = { key, title, sys, faction: factionOf(sys), value: 0, lines: [] });
    return l;
  };
  const add = (l: AssetLocation, kind: AssetKind, label: string, detail: string, value = 0) => { l.lines.push({ kind, label, detail, value: Math.round(value) }); l.value += Math.round(value); };
  const siteLoc = (siteId: string) => at(`site:${siteId}`, siteLabel(siteId), sysOfSite(siteId));

  const fines = Object.keys(P.bounty).reduce((n, f) => n + P.bounty[f], 0);
  const funds = at('funds', 'Credits and debts', null);
  add(funds, 'funds', 'Credits', 'on hand', P.credits);
  for (const f of Object.keys(P.bounty).sort()) add(funds, 'funds', `Fine owed to ${FACTION[f]?.name ?? f}`, `${P.bounty[f].toLocaleString()} cr outstanding`, -P.bounty[f]);

  const here = at(`sys:${P.sys}`, `${galaxy()[P.sys].name} (your position)`, P.sys);
  const ship = SHIP[P.ship];
  add(here, 'ship', `${ship.name} (flying)`, `${hullText(P.ship, P.mods, P.hull)} · ${modsText(P.mods)} · ${cargoText(P.cargo)}`, shipValue() + cargoValue(P.cargo));
  for (const w of P.fleet) add(here, 'fleet', `${w.name}, escort`, `${SHIP[w.ship].name} · ${hullText(w.ship, w.mods, w.hull)} · ${modsText(w.mods)} · skill ${w.skill}`, ownedShipValue(w));
  for (const c of P.assets.crew.filter(x => x.ship === FLAGSHIP)) add(here, 'crew', c.name, `${crewRoleName(c.role)} · skill ${c.skill} · aboard`, 0);

  for (const s of P.assets.ships) {
    const l = siteLoc(s.site); const def = SHIP[s.ship];
    const job = s.job ? ` · ${FLEET_ROLE_DEFS.find(d => d.id === s.job!.role)!.name} job: ${s.job.last}` : s.impounded ? ' · impounded' : ' · parked';
    add(l, s.job ? 'fleet' : 'ship', def.name, `${hullText(s.ship, s.mods, s.hull)} · ${modsText(s.mods)} · ${cargoText(s.cargo)}${job}`, ownedShipValue(s) + cargoValue(s.cargo));
  }
  for (const siteId of Object.keys(P.assets.storage).sort()) {
    const st = P.assets.storage[siteId], l = siteLoc(siteId);
    if (st.mods.length) add(l, 'storage', 'Stored modules', modsText(st.mods), sellMods(st.mods));
    for (const k of Object.keys(st.cargo).sort()) add(l, 'storage', COMMODITY[k].name, `${st.cargo[k]} t stored`, COMMODITY[k].base * st.cargo[k]);
    if (st.impound) add(l, 'storage', 'Impounded goods', `${modsText(st.impound.mods) || 'no modules'}; ${cargoText(st.impound.cargo)}; release costs rent owed plus a fee`, sellMods(st.impound.mods) + cargoValue(st.impound.cargo));
    const used = storageUsed(siteId), cap = storageCapOf(siteId), rent = rentPerDay(siteId);
    if (used || st.owed) add(l, 'storage', 'Storage use', `${used}/${cap} units${rent ? ` · rent ${rent} cr/day` : ''}${st.owed ? ` · ${st.owed} cr owed` : ''}`, 0);
  }
  for (const c of P.assets.crew) {
    if (c.ship === FLAGSHIP) continue;
    const owned = c.ship ? P.assets.ships.find(s => s.id === c.ship) : null;
    const l = owned ? siteLoc(owned.site) : c.at && findSite(c.at) ? siteLoc(c.at) : here;
    add(l, 'crew', c.name, `${crewRoleName(c.role)} · skill ${c.skill} · ${owned ? `aboard the ${SHIP[owned.ship].name}${owned.captain === c.id ? ' (captain)' : ''}` : 'ashore'}`, 0);
  }
  for (const h of P.bases.list) {  // ISL-27: outposts and stations; their stores are listed under the holding's own site
    const built = h.modules.filter(m => m.state === 'built').length, rs = runStates(h).filter(r => r.running).length;
    add(siteLoc(holdingSiteId(h)), 'outpost', h.kind === 'station' ? `Station: ${h.name}` : `Outpost: ${h.name}`,
      `${built}/${h.modules.length} modules built, ${rs} running · ${staffOf(h).crew.length} staff${gameDay() < h.besiegedUntil ? ' · besieged' : ''}${h.last ? ' · ' + h.last : ''}`, holdingValue(h));
  }

  const locations = [...locs.values()].filter(l => l.lines.length);
  locations.sort((a, b) => (a.key === 'funds' ? -1 : b.key === 'funds' ? 1 : 0) || (a.key === `sys:${P.sys}` ? -1 : b.key === `sys:${P.sys}` ? 1 : 0) || a.title.localeCompare(b.title));
  return { locations, total: locations.reduce((n, l) => n + l.value, 0), credits: P.credits, fines };
}

export interface AssetFilter { q: string; kind: AssetKind | 'all'; faction: string; sys: number | null }
export const NO_FILTER: AssetFilter = { q: '', kind: 'all', faction: '', sys: null };

/** Applies the search text, type, faction and system filters. A location keeps only the lines that match; its value is recomputed. */
export function filterAssets(locs: AssetLocation[], f: AssetFilter): AssetLocation[] {
  const q = f.q.trim().toLowerCase(), out: AssetLocation[] = [];
  for (const l of locs) {
    if (f.faction && l.faction !== f.faction) continue;
    if (f.sys !== null && l.sys !== f.sys) continue;
    const lines = l.lines.filter(x => (f.kind === 'all' || x.kind === f.kind) && (!q || `${l.title} ${x.label} ${x.detail}`.toLowerCase().includes(q)));
    if (lines.length) out.push({ ...l, lines, value: lines.reduce((n, x) => n + x.value, 0) });
  }
  return out;
}
