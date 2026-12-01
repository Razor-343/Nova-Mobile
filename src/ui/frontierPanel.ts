// The Frontier tab of the in-flight menu (ISL-60): exploration contacts, probes and the discovery log (design 8.7), then
// the endgame board and collection goals (design 9.3). Rendering and action dispatch only; the rules are in
// sim/game/exploration.ts and sim/game/endgame.ts.
import { esc, cr } from '../core/util';
import { PROBE } from '../content/data/exploration';
import { P } from '../sim/game/state';
import { galaxy } from '../sim/game/galaxy';
import { contactView, scanStrength, isInvestigated, CONTACT_REACH, withinJumps, probeBlock, launchProbe, investigate, investigateBlock, contactById, discoveryLog, voidStorm } from '../sim/game/exploration';
import { endgameUnlocked, strongholdBoard, daysToRotation, weekOf, goalViews, claimGoal, trophies, pilotTitle } from '../sim/game/endgame';
import { btn } from './widgets';
import { app } from './app';
import { gameDay } from '../sim/clock';

const KIND: Record<string, string> = { anomaly: 'Anomaly', derelict: 'Derelict', scansite: 'Scan site' };

/** The tab body: the found-contact log (ISL-62), probes, the discovery log, the endgame board. */
export function frontierTab(): string {
  const sys = galaxy()[P.sys]; const strength = scanStrength(); const w = app.world as typeof app.world | null;
  let h = `<div class="card"><div class="row"><span>Scan strength</span><b>${strength}</b></div>`;
  const storm = voidStorm(P.sys, gameDay());
  if (storm > 0) h += `<div class="row"><span>Hazard</span><b class="warn">Void storm: shields draining</b></div>`;
  h += '</div>';

  // Contacts are found in flight: passive sensors, the ping (P), or flying close. This tab is the log of what was found.
  h += `<h3>Found contacts in ${esc(sys.name)}</h3>`;
  const found = contactView().listed;
  const tracks = w ? w.arena.sensors.view(w.player.x, w.player.z, false) : [];
  if (!found.length) h += '<p class="dim">Nothing found here yet. Use the PING button in the flight view, or fly closer to a faint contact.</p>';
  for (const { contact: c, status } of found) {
    const blk = investigateBlock(c); const t = tracks.find(v => v.contactId === c.id);
    h += `<div class="card site contact" data-contact="${c.id}"><div><b>${esc(c.def.name)}</b> <span class="tag">${KIND[c.def.kind]}</span><div class="dim">${esc(status === 'done' ? c.def.text : c.def.blurb)}</div></div><div class="col r">${status === 'done' ? '<span class="dim">Done</span>' : btn('Investigate', 'finvest', c.id, 'pri', blk)}${status === 'done' || !t ? '' : btn('Set course', 'ccourse', t.id, 'sm', t.dist <= CONTACT_REACH ? ' ' : '')}</div></div>`;
  }
  const faint = tracks.filter(v => !v.resolved).length;
  if (faint) h += `<p class="dim">${faint} faint return${faint > 1 ? 's' : ''} not yet identified. Close in or ping from a different position to narrow ${faint > 1 ? 'them' : 'it'} down.</p>`;
  const elsewhere = Object.keys(P.looted).filter(k => k.startsWith('xp:seen:') && !k.startsWith(`xp:seen:${P.sys}:`)).length;
  if (elsewhere) h += `<p class="dim">${elsewhere} contact${elsewhere > 1 ? 's' : ''} logged in other systems.</p>`;

  h += `<h3>Probes</h3><p class="dim">A probe reads a nearby system from a distance and reaches a little further than your scanner. ${cr(PROBE.cost)} each.</p>`;
  const near = [P.sys, ...withinJumps(P.sys, PROBE.jumps)].slice(0, 8);
  h += near.map(id => `<div class="card site"><div><b>${esc(galaxy()[id].name)}</b></div>${btn('Launch probe', 'fprobe', id, 'sm', probeBlock(id))}</div>`).join('');

  const log = discoveryLog();
  h += `<h3>Discovery log (${log.filter(l => l.found).length}/${log.length})</h3>` + log.map(l => `<div class="card codex-entry${l.found ? '' : ' locked'}"><b>${esc(l.title)}</b>${l.found ? `<div class="dim">${esc(l.text)}</div>` : ''}</div>`).join('');

  h += '<h3>Endgame</h3>';
  if (!endgameUnlocked()) h += '<p class="dim">Finish the campaign to open the Ashen Court strongholds and collection rewards.</p>';
  else {
    h += `<p class="dim">The Court's strongholds change in ${daysToRotation(gameDay())} day${daysToRotation(gameDay()) > 1 ? 's' : ''} (week ${weekOf(gameDay()) + 1}).</p>`;
    h += strongholdBoard().map(r => `<div class="card site stronghold"><div><b>${esc(r.name)}</b> <span class="tag">${esc(r.sysName)}</span><div class="dim">${esc(r.site.def.text)}</div><div class="dim">Boss: ${esc(r.site.def.bossName)} · Rank ${r.site.def.rank}${r.trophy ? ` · Trophy: ${esc(r.site.def.reward.trophy)}` : ''}</div></div>${btn(r.cleared ? 'Cleared' : r.rankOk ? 'Hunt' : `Rank ${r.site.def.rank}`, 'plot', r.site.sys, 'sm', r.cleared || !r.rankOk || r.site.sys === P.sys ? ' ' : '')}</div>`).join('');
    if (trophies().length) h += `<p class="dim">Trophies: ${trophies().map(esc).join(', ')}</p>`;
  }
  const title = pilotTitle();
  h += `<h3>Collection goals${title ? ` · ${esc(title)}` : ''}</h3>` + goalViews().map(g => `<div class="card site goal"><div><b>${esc(g.def.title)}</b><div class="dim">${esc(g.def.text)} ${g.have}/${g.need}</div></div>${g.claimed ? '<span class="dim">Claimed</span>' : btn(`Claim ${cr(g.def.credits)}`, 'fgoal', g.def.id, 'sm', g.met && endgameUnlocked() ? '' : ' ')}</div>`).join('');
  return h;
}

export interface FrontierResult { msgs: string[]; /** calendar days the action took */ days: number; }
/** Runs a Frontier action (`fprobe`, `finvest`, `fgoal`). The caller advances the calendar, syncs hull and saves. */
export function frontierAct(a: string, v: string | number): FrontierResult {
  if (a === 'fprobe') { const r = launchProbe(Number(v)); return { msgs: [r.msg], days: 0 }; }
  if (a === 'fgoal') { const m = claimGoal(String(v)); return { msgs: m ? [m] : ['Not claimable yet.'], days: 0 }; }
  if (a === 'finvest') {
    const c = contactById(String(v)); if (!c) return { msgs: ['Unknown contact.'], days: 0 };
    const f = investigate(c.id); if (!f.ok) return { msgs: [f.msg], days: 0 };
    const fx = [f.data && `+${cr(f.data)} survey data`, f.credits && `+${cr(f.credits)}`, f.relics && `+${f.relics} t relics`, f.hull && `-${f.hull} hull`, f.fuel && `+${f.fuel} fuel`].filter(Boolean) as string[];
    const out = [f.msg + (fx.length ? ` (${fx.join(', ')})` : '')];
    if (f.log) out.push(`Discovery log updated: ${f.log}.`);
    if (f.revealed.length) out.push(`The find reveals ${f.revealed.length} more contact${f.revealed.length > 1 ? 's' : ''} nearby.`);
    return { msgs: out, days: f.days };
  }
  return { msgs: [], days: 0 };
}
