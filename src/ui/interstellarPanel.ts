// The interstellar panel (ISL-64, Addendum C3 + D2): plan a supercruise or a sub-light long haul from the galaxy map, see ship time and
// galaxy time before committing, watch a trip run on the wall clock, meet contacts in a safe hold, and launch survey probes. A trip or a
// deep-space stop keeps this panel up: the ship is not in any system's arena. All rules are in sim/game/interstellar.ts; this formats them.
import { app } from './app';
import { P, stats } from '../sim/game/state';
import { cr, esc } from '../core/util';
import { gameDay, wallNow } from '../sim/clock';
import { save } from '../save/store';
import { DARK, SUPERCRUISE, PROBE } from '../content/data/interstellar';
import {
  FLY_THE_DRIVE, PlaceRef, Zone, shownName, chooseHold, collectProbes, depart, destinations, holdView, here, launchProbe, placeOf, probeQuote, quote, samePlace, settleTrip, signalChain,
  survey, tripEnd, tripProgress, type Quote, type TripEvent,
} from '../sim/game/interstellar';
import { chooseChain, type ChainView } from '../sim/game/chains';
import { galaxy } from '../sim/game/galaxy';
import { bar, btn } from './widgets';
import { KIND_LABEL, ZONE_LABEL, fmtBeta, fmtLy, fmtReal, fmtSpan, kindBlurb, outcomeLine } from './interstellarModel';
import { bus } from '../core/events';

type Acts = Record<string, (arg: string) => void>;
let sel: PlaceRef | null = null, mode: 'supercruise' | 'sublight' = 'supercruise', msg = '', result: { text: string; fx: string } | null = null, chain: ChainView | null = null, chainText = '';

/** True while the ship is on a trip or adrift in deep space: the panel has to stay up. */
/** Whether the planner must stay up: adrift, on a long haul, or held at a contact. A flown supercruise is flown in the drive bubble (ISL-145). */
export const interstellarActive = (): boolean => !!P?.deep || (!!P?.trip && (P.trip.mode === 'sublight' || !!P.trip.hold));
export function selectDestination(ref: PlaceRef | null): void { sel = ref; msg = ''; }

/** The zone of space the pilot is in, from the arena (null when it cannot tell). Adrift in deep space is interstellar space. */
export function zoneNow(): Zone | null {
  if (P.deep) return 'interstellar';
  const a = app.world?.arena; if (!a) return null;
  const p = a.player; if (!p) return null;
  if (a.real) return a.real.zoneAt(p.x, p.z);
  return a.starDist(p.x, p.z) > a.jumpLimit() ? 'oort' : 'planetary';   // legacy layout: past the jump limit counts as past the heliopause
}
const nameOf = shownName;

function frameOf(title: string, sub: string, body: string, foot: string): string {
  return `<div class="panel"><header><div><h1>${title}</h1><div class="sub">${sub}</div></div><div class="cred">${cr(P.credits)}<small>Fuel ${P.fuel.toFixed(1)}/${stats().fuelMax.toFixed(0)} · Day ${gameDay()}</small></div></header><div class="body">${body}</div><footer>${foot}</footer></div>`;
}
const row = (k: string, v: string) => `<div class="irow"><span>${k}</span><b>${v}</b></div>`;

function quoteCard(q: Quote): string {
  const sub = q.mode === 'sublight';
  let h = `<div class="card"><h3>${esc(q.fromName)} → ${esc(q.toName)} · ${fmtLy(q.ly)}</h3>`;
  if (sub) {
    h += row('Ship time (aboard)', fmtSpan(q.shipYears)) + row('Galaxy time (everyone else)', fmtSpan(q.galaxyYears)) + row('Real time at the galaxy clock', fmtReal(q.travelMs));
    h += row('Peak speed', `${fmtBeta(q.peakBeta)}${q.coasts ? ' (coasts)' : ''}`) + row('Reaction mass (fuel)', `${q.fuel.toFixed(1)} of ${P.fuel.toFixed(1)}`);
    h += row('Aboard', `${q.persons} · ${q.asleep} in cryosleep · ${q.awake} awake`) + row('Crew wages (paid now)', cr(q.wages)) + row('Provisions (beyond life support)', `${q.rations} t of ${q.foodHave} t`);
  } else {
    h += row('Legs', `${q.legs} · up to ${SUPERCRUISE.maxLegLy} ly each`) + row('Real time', fmtReal(q.travelMs)) + row('Galaxy time', fmtSpan(q.galaxyYears)) + row('Fuel', `${q.fuel.toFixed(1)} of ${P.fuel.toFixed(1)}`);
  }
  h += `</div>`;
  h += `<div class="card"><h3>${sub ? 'Sensors show on the track' : 'Chance of a drop-out at a contact'}</h3>` +
    (q.contacts.length ? q.contacts.map(c => `<div class="dim">${esc(KIND_LABEL[c.kind])} · ${fmtLy(c.ly)} along${sub ? ` · ${c.off.toFixed(2)} ly off` : ''}</div>`).join('') : `<div class="dim">${sub ? 'Nothing within reach of your sensors. Space is mostly empty.' : 'No drop-out is expected on this passage.'}</div>`) + `</div>`;
  if (q.warnings.length) h += `<div class="card warnbox"><h3>While you are away</h3>${q.warnings.map(w => `<div class="warn">${esc(w.text)}</div>`).join('')}</div>`;
  return h;
}

function planner(prefix = ''): string {
  const zone = zoneNow(), at = placeOf(here());
  let h = prefix;
  if (msg) h += `<div class="card"><p class="story">${esc(msg)}</p></div>`;
  h += `<div class="btns">${btn('Interstellar drive', 'istlmode', 'supercruise', 'sm' + (mode === 'supercruise' ? ' pri' : ''))}${btn('Sub-light long haul', 'istlmode', 'sublight', 'sm' + (mode === 'sublight' ? ' pri' : ''))}</div>`;
  h += `<div class="dim">${mode === 'supercruise' ? `Warp between the stars in legs of 30 to 60 minutes of real time (30 at the nearest neighbour, 60 at ${SUPERCRUISE.maxLegLy} ly). Uses fuel. Runs while the game is closed.` : 'A relativistic flip-and-burn at your drive acceleration. Ship time and galaxy time differ; the trip runs in real time for days or months, even with the game closed.'}</div>`;
  const list = destinations();
  h += `<h3>Destination</h3><div class="col">` + (list.length ? list.filter((d, i) => i < 12 || d.tag === 'unlit' || d.tag === 'dark').map(d => {
    const on = sel && samePlace(sel, d.ref);
    const tag = d.tag === 'lane' ? '' : d.tag === 'dark' ? ' · dark system' : d.tag === 'unlit' ? ' · uncharted' : ` · ${KIND_LABEL[d.kind!]}`;
    return btn(`${esc(d.name)} · ${fmtLy(d.ly)}${tag}`, 'istlsel', d.tag === 'site' ? `d:${d.ref.id}` : `s:${d.ref.id}`, 'wide' + (on ? ' pri' : ''));
  }).join('') : `<div class="dim">Nothing charted within ${DARK.sightLy} ly.</div>`) + `</div>`;
  if (sel && at) {
    if (!placeOf(sel)) sel = null;
    else {
      const q = quote(mode, sel, zone);
      h += quoteCard(q);
      const dest = placeOf(sel)!;
      if (dest.sys?.dark) {
        const pq = probeQuote(dest.sys.id);
        h += `<div class="card"><h3>Survey probe</h3><div class="dim">A Starshot-style probe charts the system: ${pq.ok ? `${fmtSpan(pq.years)} of galaxy time (about ${fmtReal(pq.ms)} real), ${cr(pq.cost)}.` : esc(pq.why) + '.'}</div>${btn(`Launch probe (${cr(PROBE.cost)})`, 'istlprobe', dest.sys.id, 'sm', pq.ok ? '' : pq.why)}</div>`;
      }
      // ISL-145: the interstellar drive is flown. The planner sets its target; the pilot flies out past the habitable zone and spools it.
      const flyIt = mode === 'supercruise' && q.why === FLY_THE_DRIVE, ok = q.ok || flyIt;
      if (flyIt) h += `<div class="dim">The drive engages only past the habitable zone's outer edge and clear of every world's mass lock. Spool it with the nose on the target; spooling heats the ship.</div>`;
      h += `<div class="btns">${btn(flyIt ? 'Set as drive target' : q.ok ? (mode === 'sublight' ? 'Begin long haul' : 'Engage interstellar drive') : 'Cannot depart', 'istlgo', '', 'big pri', ok ? '' : q.why)}</div>`;
    }
  }
  const pr = survey().probes.filter(p => !p.collected);
  if (pr.length) h += `<div class="card"><h3>Probes under way</h3>${pr.map(p => `<div class="dim">${esc(nameOf({ k: 'sys', id: p.sys }))} · reports in ${fmtReal(p.ready - wallNow())}</div>`).join('')}</div>`;
  const sub = `${esc(shownName(here()))} · ${zone ? ZONE_LABEL[zone] : 'in a system'}${P.deep ? ' · adrift' : ''}`;
  return frameOf('Interstellar', sub, h, `${P.deep ? '' : btn('Back', 'istlback', '', 'big')}${P.deep ? btn('Menu', 'istlmenu', '', 'big') : ''}`);
}

function tripView(): string {
  const t = P.trip!, now = wallNow(), hv = holdView(now);
  const pct = tripProgress(t, now), left = Math.max(0, tripEnd(t) - (t.hold ? t.hold.since : now));
  let h = '';
  if (result) h += `<div class="card"><p class="story">${esc(result.text)}</p>${result.fx ? `<b class="pay">${esc(result.fx)}</b>` : ''}${btn('Continue', 'istlok', '', 'big')}</div>`;
  const ch = chain ?? signalChain();
  if (ch && !hv) h += chainCard(ch);
  h += `<div class="card"><h3>${esc(nameOf(t.from))} → ${esc(nameOf(t.to))} · ${fmtLy(t.ly)}</h3>${bar(pct, hv ? '#ffc84a' : '#40e0ff')}` +
    row('Progress', `${Math.floor(pct * 100)}%${hv ? ' · held at a contact' : ''}`) + row(hv ? 'Time left when you go on' : 'Arrives in', fmtReal(left));
  h += t.mode === 'sublight' ? row('Ship time / galaxy time', `${fmtSpan(t.shipYears)} / ${fmtSpan(t.galaxyYears)}`) + row('Aboard', `${t.waking} awake · ${t.sleepers} asleep`) : row('Legs', String(t.legs));
  h += `</div>`;
  if (hv) {
    h += `<div class="card hold"><h3>Safe hold: ${esc(hv.contact.name)}</h3><div class="story">${esc(kindBlurb(hv.contact.kind))}</div><div class="dim">${esc(KIND_LABEL[hv.contact.kind])} · ${fmtLy(hv.contact.ly)} along the track. The trip is paused while you decide${hv.heldMs > 60_000 ? ` (held ${fmtReal(hv.heldMs)})` : ''}.</div><div class="col">` +
      hv.choices.map(c => btn(esc(c.label), 'istlhold', c.index, 'wide', c.available ? '' : c.reason || ' ')).join('') + `</div></div>`;
  } else if (t.contacts.some(c => !c.done)) {
    const nx = t.contacts.filter(c => !c.done).sort((a, b) => a.at - b.at)[0];
    h += `<div class="dim">Next contact: ${esc(KIND_LABEL[nx.kind])}, ${fmtLy(nx.ly)} along the track.</div>`;
  }
  return frameOf(t.mode === 'sublight' ? 'Long haul' : 'Interstellar drive', hv ? 'Safe hold' : 'Under way', h, (t.mode === 'supercruise' && !hv ? btn('Back to the bubble', 'istlback', '', 'big') : '') + btn('Menu', 'istlmenu', '', 'big'));
}

function chainCard(v: ChainView): string {
  return `<div class="card"><h3>${esc(v.title)}</h3>${chainText ? `<p class="story">${chainText}</p>` : ''}<p class="story">${esc(v.text)}</p><div class="col">${v.choices.map(c => btn(esc(c.label), 'istlchain', `${v.chain}|${c.index}`, 'wide', c.available ? '' : c.reason || ' ')).join('')}</div></div>`;
}

export function interstellarRender(): string {
  if (P.trip) return tripView();
  let h = '';
  const ch = signalChain(); if (ch) { chain = ch; h += chainCard(ch); }
  else if (chainText) h += `<div class="card"><p class="story">${chainText}</p>${btn('Continue', 'istlok', '', 'big')}</div>`;
  return planner(h);
}

export interface InterstellarCtx { say: (m: string) => void; open: () => void; close: () => void; menu: () => void; back: () => void; }
export function initInterstellarActs(acts: Acts, c: InterstellarCtx): void {
  acts.istlmode = v => { mode = v === 'sublight' ? 'sublight' : 'supercruise'; msg = ''; };
  acts.istlsel = v => { const [k, id] = [v.slice(0, 1), v.slice(2)]; sel = k === 's' ? { k: 'sys', id: +id } : { k: 'deep', id }; msg = ''; };
  acts.istlgo = () => {
    if (!sel) return;
    const q = quote(mode, sel, zoneNow());
    if (mode === 'supercruise' && q.why === FLY_THE_DRIVE && app.world) {   // ISL-145: hand the target to the flown drive
      app.world.drive.setTarget(sel); c.say(`Drive target: ${nameOf(sel)}. Fly clear of the habitable zone, then DRIVE.`); c.close(); return;
    }
    const r = depart(q); msg = r.msg; if (r.ok) { result = null; chain = null; chainText = ''; save(); }
  };
  acts.istlprobe = id => { const r = launchProbe(+id); msg = r.msg; if (r.ok) save(); };
  acts.istlhold = i => {
    const hv = holdView(); const r = chooseHold(+i); if (!r || !hv) return;
    result = { text: r.outcome.text, fx: outcomeLine(r.outcome) }; chain = r.chain; chainText = '';
    if (app.world) app.world.player.hull = P.hull;
    save();
  };
  acts.istlchain = v => {
    const [id, i] = v.split('|'); const r = chooseChain(id, +i); if (!r) return;
    chainText = esc(r.outcome.text) + (outcomeLine(r.outcome) ? `<br><b class="pay">${esc(outcomeLine(r.outcome))}</b>` : ''); chain = r.view;
    if (app.world) app.world.player.hull = P.hull;
    save();
  };
  acts.istlok = () => { result = null; chainText = ''; };
  acts.istlmenu = () => c.menu();
  acts.istlback = () => c.back();
}

/** Called about once a second from the game loop: settles the trip, collects probe reports, announces contacts and arrivals, and keeps the panel up while the ship is not in a system. */
export function tickInterstellar(reopen: () => void, isOpenNow: () => boolean, say: (m: string) => void): TripEvent[] {
  const events = P.trip ? settleTrip() : [];
  const charted = collectProbes(); for (const id of charted) say(`Probe report: ${galaxy()[id]?.name ?? 'a dark system'} is charted.`);
  for (const e of events) {
    if (e.type === 'contact') { say(`Safe hold: ${e.contact.name}`); }
    else {
      if (e.to.k === 'sys') { app.world?.load(P.sys, e.origin, 'drive'); say(`Arrived: ${nameOf(e.to)}`); } else say(`Adrift at ${nameOf(e.to)}`);
      sel = null; msg = ''; result = null;
    }
  }
  if (events.length) save();
  if (interstellarActive() && !isOpenNow()) reopen();
  return events;
}
