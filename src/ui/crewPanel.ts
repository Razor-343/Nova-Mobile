// The Crew tab (Addendum B3): hire crew at the cantina, send them aboard ships, make a pilot captain of a parked ship and give
// that ship a fleet role. New panel. Rules live in sim/game/assets.ts; actions in holdingsActs.ts.
import { SHIP } from '../content/tables';
import { CREW_ROLE_DEFS, CREW_TRAITS, FLEET_ROLE_DEFS } from '../content/data/crew';
import { Site } from '../sim/game/galaxy';
import { P } from '../sim/game/state';
import { FLAGSHIP, CrewMember } from '../sim/game/holdings';
import { crewCandidates, crewCap, crewOn, crewRoleName, hireCrewBlock, escortCap, jobCap, jobCount, roleBlock, siteLabel } from '../sim/game/assets';
import { cr, esc } from '../core/util';
import { bar, btn } from './widgets';
import { portraitSvg } from './portraits';
import { ORDER_LABEL } from './fleetHud';

const TRAIT_NAME = Object.fromEntries(CREW_TRAITS.map(t => [t.id, t.name]));
const ROLE_EFFECT = Object.fromEntries(CREW_ROLE_DEFS.map(r => [r.id, r.effect]));
const moraleColor = (m: number) => m > 60 ? '#6fe08a' : m > 30 ? '#ffc04a' : '#ff5a4a';

function crewCard(c: CrewMember, site: Site): string {
  const where = c.ship === FLAGSHIP ? `aboard your ${SHIP[P.ship].name}` : c.ship ? `aboard the ${esc(SHIP[P.assets.ships.find(s => s.id === c.ship)?.ship ?? P.ship].name)}${P.assets.ships.find(s => s.id === c.ship)?.captain === c.id ? ' (captain)' : ''}` : `ashore, ${esc(siteLabel(c.at))}`;
  const here = c.ship === null ? c.at === site.id : c.ship === FLAGSHIP || P.assets.ships.find(s => s.id === c.ship)?.site === site.id;
  const targets = [{ id: FLAGSHIP, name: `${SHIP[P.ship].name} (yours)`, def: { ship: P.ship, mods: P.mods } }, ...P.assets.ships.filter(s => s.site === site.id).map(s => ({ id: s.id, name: SHIP[s.ship].name, def: s }))];
  const boards = here ? targets.filter(t => t.id !== c.ship).map(t => btn(`→ ${esc(t.name)}`, 'cboard', `${c.id}|${t.id}`, 'sm', crewOn(t.id).length >= crewCap(t.def.ship, t.def.mods) ? 'No berth' : '')).join('') + (c.ship !== null ? btn('Ashore', 'cashore', c.id, 'sm') : '') : '';
  return `<div class="card"><div class="crew">${portraitSvg(c.portrait)}<div class="who"><b>${esc(c.name)}</b> <span class="tag">${esc(crewRoleName(c.role))} ${c.skill}</span> ${c.traits.map(t => `<span class="tag">${esc(TRAIT_NAME[t] ?? t)}</span>`).join(' ')}
    <div class="dim">${where} · ${cr(c.wage)}/day${c.unpaid ? ` · unpaid ${c.unpaid} d` : ''}</div><div class="dim">${esc(ROLE_EFFECT[c.role])}</div>
    <div class="row"><span>Morale</span>${bar(c.morale / 100, moraleColor(c.morale))}</div></div></div>
    <div class="btns">${boards}${btn('Dismiss', 'cdismiss', c.id, 'sm')}</div></div>`;
}

function fleetCard(site: Site, s: typeof P.assets.ships[number]): string {
  const def = SHIP[s.ship], cap = s.captain ? P.assets.crew.find(c => c.id === s.captain) : null;
  const pilots = P.assets.crew.filter(c => c.role === 'pilot' && c.id !== s.captain && (c.ship === null ? c.at === site.id : c.ship === FLAGSHIP || P.assets.ships.find(x => x.id === c.ship)?.site === site.id));
  let h = `<div class="card"><div class="site"><div><b>${esc(def.name)}</b> <span class="dim">${def.cls}</span> ${s.job ? `<span class="tag">${esc(FLEET_ROLE_DEFS.find(d => d.id === s.job!.role)!.name)}</span>` : ''}
    <div class="dim">Captain: ${cap ? `${esc(cap.name)} (skill ${cap.skill})` : 'none'}${s.job ? ` · ${esc(s.job.last)} · next cycle day ${s.job.next}` : ''}</div></div></div><div class="btns">`;
  h += pilots.map(p => btn(`Captain: ${esc(p.name)}`, 'ccaptain', `${s.id}|${p.id}`, 'sm', s.job ? 'Stop the job first' : '')).join('');
  if (cap && !s.job) h += btn('Stand captain down', 'cuncaptain', s.id, 'sm');
  if (s.job) h += btn('Recall', 'cstop', s.id, 'sm');
  h += '</div>';
  if (cap && !s.job) {
    const others = Object.keys(P.assets.storage).filter(k => k !== site.id).slice(0, 6);
    h += '<div class="btns">';
    for (const r of FLEET_ROLE_DEFS) {
      if (r.id === 'hauler') {
        if (!others.length) { h += btn('Hauler', 'crole', `${s.id}|hauler|`, 'sm', 'Needs another station with storage'); continue; }
        for (const o of others) { const blk = roleBlock(s, 'hauler', { from: site.id, to: o }); h += btn(`Haul to ${esc(siteLabel(o))}`, 'crole', `${s.id}|hauler|${o}`, 'sm', blk); }
        continue;
      }
      h += btn(r.name, 'crole', `${s.id}|${r.id}|`, 'sm', roleBlock(s, r.id as any, {}));
    }
    h += '</div>';
  }
  return h + '</div>';
}

export function crewView(site: Site): string {
  const hereShips = P.assets.ships.filter(s => s.site === site.id), away = P.assets.ships.filter(s => s.site !== site.id && s.job);
  let h = `<div class="card"><div class="row"><span>Escorts flying with you</span><b>${P.fleet.length}/${escortCap()}</b></div><div class="row"><span>Ships on off-screen jobs</span><b>${jobCount()}/${jobCap()}</b></div>
    <div class="dim">Escorts fly with you and take wingman commands. Hauler, miner, patrol and scout jobs run in summary on day ticks; results appear in the news and the assets window. The job limit grows with your rank.</div></div>`;
  if (P.fleet.length) h += `<h3>Escorts</h3>` + P.fleet.filter(w => w.id.startsWith('ow:')).map(w => `<div class="card site"><div><b>${esc(w.name)}</b> <span class="tag">${ORDER_LABEL[w.order]}</span><div class="dim">${esc(SHIP[w.ship].name)} · skill ${w.skill}</div></div>${btn('Park here', 'crelease', w.id, 'sm')}</div>`).join('');
  h += '<h3>Fleet ships here</h3>';
  h += hereShips.length ? hereShips.map(s => fleetCard(site, s)).join('') : '<p class="dim">No ships parked here. Buy one with “Buy &amp; park” at a shipyard, or fly one here.</p>';
  if (away.length) h += '<h3>Ships out on jobs</h3>' + away.map(s => `<div class="card site"><div><b>${esc(SHIP[s.ship].name)}</b> <span class="tag">${esc(s.job!.role)}</span><div class="dim">${esc(s.job!.last)}</div></div>${btn('Recall', 'cstop', s.id, 'sm')}</div>`).join('');
  h += `<h3>Your crew · ${P.assets.crew.length}</h3>`;
  h += P.assets.crew.length ? P.assets.crew.map(c => crewCard(c, site)).join('') : '<p class="dim">Nobody yet. Hire crew below; each role helps the ship they serve on.</p>';
  h += '<h3>Crew for hire</h3>';
  const pool = crewCandidates(site);
  h += pool.length ? pool.map(c => {
    const blk = hireCrewBlock(c);
    return `<div class="card"><div class="crew">${portraitSvg(c.portrait)}<div class="who"><b>${esc(c.name)}</b> <span class="tag">${esc(crewRoleName(c.role))} ${c.skill}</span> ${c.traits.map(t => `<span class="tag">${esc(TRAIT_NAME[t] ?? t)}</span>`).join(' ')}
      <div class="dim">${esc(ROLE_EFFECT[c.role])} · ${cr(c.wage)}/day</div></div></div><div class="btns">${btn(`Hire · ${cr(c.fee)}`, 'chire', c.id, 'pri sm', blk)}</div></div>`;
  }).join('') : '<p class="dim">Nobody here is looking for crew work today.</p>';
  return h;
}
