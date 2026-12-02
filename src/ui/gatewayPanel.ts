// The gate card of a station's Holding tab (ISL-67, Addendum D4). Markup only: the rules are in sim/game/gateways.ts and the buttons in gatewayActs.ts.
import { GATE, GATE_SIZE } from '../content/data/gateways';
import { FACTION } from '../content/tables';
import { gameDay } from '../sim/clock';
import { P } from '../sim/game/state';
import { galaxy } from '../sim/game/galaxy';
import { Holding } from '../sim/game/baseTypes';
import { gateModule, gateRecord, licensor, siteCheck, unlicensed } from '../sim/game/gateSite';
import { accessText, fuelOf, jumpPower, licenseBlock, licenseCost, linkBlock, lyBetweenSystems, online, otherEnd, passBlock, playerTraveller } from '../sim/game/gateways';
import { cr, esc } from '../core/util';
import { btn } from './widgets';

const TOLLS = [0, 100, 500, 2000];

/** Own gate rings that could be the far end of `h`'s link, nearest first. */
function partners(h: Holding): { h: Holding; ly: number; why: string }[] {
  return P.bases.list.filter(o => o.id !== h.id && gateModule(o)).map(o => ({ h: o, ly: lyBetweenSystems(h.sys, o.sys), why: linkBlock(h, o) })).sort((a, b) => a.ly - b.ly);
}

export function gateView(h: Holding): string {
  const m = gateModule(h); if (!m) return '';
  const def = GATE_SIZE[m.id], g = gateRecord(h), sys = galaxy();
  if (m.state !== 'built') return `<h3>Gate</h3><div class="card"><b>${esc(def.name)}</b> <span class="tag">under construction</span><div class="dim">Needs Antecedent exotic parts (relics) hauled here with the rest. Once built, link it to a second gate at another star.</div></div>`;
  const on = online(h), far = otherEnd(h), site = siteCheck(h);
  let out = `<h3>Gate</h3><div class="card"><div class="row"><span>${esc(def.name)}</span><b class="${on.ok ? '' : 'warn'}">${on.ok ? 'Online' : esc(on.why)}</b></div>
    <div class="row"><span>Passes</span><b>hulls to size ${def.maxSizeClass}, ${def.perJump} t a jump, ${def.perDay} t a day</b></div>
    <div class="row"><span>Helium-3</span><b class="${fuelOf(h) < GATE.standbyT ? 'warn' : ''}">${fuelOf(h).toFixed(1)} t · standby ${GATE.standbyT} t a day</b></div>
    <div class="row"><span>Site</span><b>${site.ok ? (site.via === 'lagrange' ? 'Lagrange point' : 'outside the planetary zone') : esc(site.why)} · ${site.distAU.toFixed(1)} AU</b></div>
    <div class="row"><span>Linked to</span><b>${far ? `${esc(far.name)} in ${esc(sys[far.sys].name)} · ${lyBetweenSystems(h.sys, far.sys).toFixed(1)} ly` : 'nothing'}</b></div>
    ${g ? `<div class="row"><span>Rules</span><b>${esc(accessText(g.access))}</b></div><div class="row"><span>Till</span><b>${cr(g.till)} · ${g.jumps} crossings</b></div><div class="dim">${esc(g.last)}</div>` : ''}
    ${unlicensed(h) ? `<div class="warn">Unlicensed in ${esc(FACTION[licensor(h)!].short)} space: raiders are drawn to it.</div>` : ''}</div>`;
  // jump and link
  if (far) {
    const p = passBlock(h, playerTraveller()), here = P.sys === h.sys;
    out += `<div class="card site"><div><b>Cross to ${esc(sys[far.sys].name)}</b><div class="dim">${p.ok ? `${p.power} t of He-3${p.toll ? `, toll ${cr(p.toll)}` : ''}; no ship fuel.` : esc(p.why)}</div></div>${btn('Jump', 'gjump', h.id, 'sm pri', here ? (p.ok ? '' : p.why) : 'You are not here')}</div>
      <div class="card site"><div><b>Close the link</b><div class="dim">Both gates go idle and stop burning standby fuel.</div></div>${btn('Unlink', 'gunlink', h.id, 'sm')}</div>`;
  } else {
    const list = partners(h);
    out += list.length ? '<h3>Link to</h3>' + list.map(o => `<div class="card site"><div><b>${esc(o.h.name)}</b> <span class="tag">${esc(sys[o.h.sys].name)} · ${o.ly.toFixed(1)} ly</span></div>${btn('Link', 'glink', `${h.id}|${o.h.id}`, 'sm pri', o.why)}</div>`).join('')
      : `<p class="dim">Build a second gate at another star within ${GATE.maxLinkLy} ly. The far end has to be reached and built first.</p>`;
  }
  // licence
  const lic = licensor(h);
  if (lic && g && !g.licensed) out += `<div class="card site"><div><b>License the gate</b><div class="dim">${esc(FACTION[lic].short)} owns this system: pay ${cr(licenseCost())} to end the hostility.</div></div>${btn('License', 'glicense', h.id, 'sm pri', licenseBlock(h))}</div>`;
  // owner rules
  if (g) {
    const a = g.access, local = lic ?? 'concord';
    out += `<h3>Access rules</h3><div class="card"><div class="dim">Toll</div><div class="row">${TOLLS.map(t => btn(t ? cr(t) : 'Free', 'gtoll', `${h.id}|${t}`, `sm ${a.toll === t ? 'pri' : ''}`)).join('')}</div>
      <div class="dim">Standing</div><div class="row">${btn('Anyone', 'gstand', `${h.id}|`, `sm ${a.standing ? '' : 'pri'}`)}${btn(`${esc(FACTION[local].short)} 25+`, 'gstand', `${h.id}|${local}`, `sm ${a.standing ? 'pri' : ''}`)}</div>
      <div class="dim">Who may pass</div><div class="row">${btn('Everyone', 'gallow', `${h.id}|any`, `sm ${a.allow ? '' : 'pri'}`)}${btn('Only me', 'gallow', `${h.id}|owner`, `sm ${a.allow ? 'pri' : ''}`)}</div>
      <div class="dim">Contraband scan</div><div class="row">${btn(a.scan ? 'On' : 'Off', 'gscan', h.id, `sm ${a.scan ? 'pri' : ''}`)}</div>
      <div class="dim">Open days (galaxy week, today is day ${gameDay() % GATE.weekDays})</div><div class="row">${btn('Always', 'gdays', `${h.id}|all`, `sm ${a.days ? '' : 'pri'}`)}${btn('Days 0-4', 'gdays', `${h.id}|0-4`, `sm ${a.days?.from === 0 && a.days.to === 4 ? 'pri' : ''}`)}${btn('Days 5-6', 'gdays', `${h.id}|5-6`, `sm ${a.days?.from === 5 ? 'pri' : ''}`)}</div></div>`;
    if (g.till > 0) out += `<div class="card site"><div><b>Collect tolls</b><div class="dim">${cr(g.till)} in the till.</div></div>${btn('Collect', 'gtill', h.id, 'sm pri')}</div>`;
  }
  void jumpPower;
  return out;
}
