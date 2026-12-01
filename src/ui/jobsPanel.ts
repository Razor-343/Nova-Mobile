// The Jobs tab (ISL-66, Addendum D3): queue industry jobs on the flown ship, a parked ship or a station, watch their progress on the
// real clock, and collect what finished. It lives in the in-flight menu, so it is reachable during travel and supercruise. New panel.
// All rules are in sim/game/jobs.ts; this file formats them and registers the button actions.
import { COMMODITY } from '../content/tables';
import { JOB_ITEM, JOB_KIND_NAME, JOB_RECIPE, JOB_RECIPES, type JobRecipe } from '../content/jobs';
import { P } from '../sim/game/state';
import { wallNow } from '../sim/clock';
import { formatReal } from '../sim/clock';
import { msLeft, progressOf } from '../sim/jobs';
import { FLAG_HOST, HostView, cancelJob, collectJob, hostOf, hosts, inputsOf, isKnown, jobsReady, patchHull, queueBlock, queueJob, recipeBlock, recipesFor, relayAt, settleJobs } from '../sim/game/jobs';
import { cr, esc } from '../core/util';
import { bar, btn } from './widgets';

let selHost = FLAG_HOST;
/** A pick the player made for the next recipe that needs one: the trainee or the commodity. */
const picks: Record<string, string> = {};

const pickOf = (r: JobRecipe): string | undefined => picks[r.id];
/** Short text of what a recipe takes and gives, for the card. */
export function recipeLine(r: JobRecipe, pick?: string): string {
  const inn = inputsOf(r, pick), a: string[] = [], b: string[] = [];
  for (const k in inn.cargo) a.push(`${inn.cargo[k]} t ${k ? COMMODITY[k]?.name ?? k : 'a commodity'}`);
  for (const k in inn.items) a.push(`${inn.items[k]} ${JOB_ITEM[k].name.toLowerCase()}`);
  if (inn.data) a.push(`${cr(inn.data)} of survey data`); if (inn.credits) a.push(cr(inn.credits));
  for (const k in r.out.cargo ?? {}) b.push(`${r.out.cargo![k]} t ${COMMODITY[k].name}`);
  for (const k in r.out.items ?? {}) b.push(`${r.out.items![k]} ${JOB_ITEM[k].name.toLowerCase()}`);
  if (r.out.data) b.push(`${cr(r.out.data)} of survey data`); if (r.out.credits) b.push(cr(r.out.credits));
  if (r.out.xp) b.push(`${r.out.xp} crew xp`); if (r.out.repair) b.push(`${Math.round(r.out.repair * 100)}% hull repaired`);
  if (r.out.codex?.length) b.push('a codex entry'); if (r.out.unlocks?.length) b.push(`unlocks ${r.out.unlocks.map(u => JOB_RECIPE[u].name.toLowerCase()).join(', ')}`);
  if (r.kind === 'trade') b.push('credits at 110% of the base price');
  return `${a.join(' + ') || 'nothing'} → ${b.join(' + ') || 'nothing'}`;
}

function hostBar(): string {
  const list = hosts();
  if (!list.some(h => h.key === selHost)) selHost = FLAG_HOST;
  return `<div class="btns">${list.map(h => {
    const mine = P.jobs.list.filter(e => e.host === h.key), done = mine.filter(e => e.state === 'done').length;
    return btn(`${esc(h.name)}${mine.length ? ` · ${mine.length}${done ? ` (${done} ready)` : ''}` : ''}`, 'jhost', h.key, 'sm' + (h.key === selHost ? ' pri' : ''));
  }).join('')}</div>`;
}

function hostCard(h: HostView): string {
  const run = P.jobs.list.filter(e => e.host === h.key && e.state === 'running');
  const used = run.reduce((n, e) => n + e.power, 0), relay = relayAt(h.sys);
  const bays = Object.entries(h.bays).map(([k, n]) => `${JOB_KIND_NAME[k as keyof typeof JOB_KIND_NAME]}${typeof n === 'number' && n > 1 ? ` ×${n}` : ''}`).join(', ');
  return `<div class="card"><div class="row"><span>Running</span><b>${run.length}/${h.limits.run}</b></div>
    <div class="row"><span>Power</span>${bar(h.limits.power ? used / h.limits.power : 0, '#ffc04a')}<b>${used}/${h.limits.power}</b></div>
    <div class="dim">${h.down ? `<b>${esc(h.down)}.</b> ` : ''}Bays: ${esc(bays || 'none')}. Crew on hand: ${h.kind === 'ship' && h.key === FLAG_HOST ? h.crew.length + 1 : h.crew.length}. How many run at once is the least of the bays, the hands and the power.</div>
    <div class="dim">Relay beacon: ${relay.ok ? `in range (${esc(relay.by)})` : '<b>out of range</b>: comms and trade jobs cannot be queued or collected'}.</div></div>`;
}

function queueCard(now: number): string {
  const mine = P.jobs.list.filter(e => e.host === selHost);
  if (!mine.length) return '<p class="dim">No jobs here. Queue one below; it keeps running while you fly, and while the app is closed.</p>';
  return mine.map(e => {
    const r = JOB_RECIPE[e.recipe], p = progressOf(e, now), left = msLeft(e, now);
    const who = e.target ? (r.pick === 'crew' ? P.assets.crew.find(c => c.id === e.target)?.name : COMMODITY[e.target]?.name) : '';
    const state = e.state === 'done' ? 'Done' : e.state === 'running' ? `${formatReal(left)} left` : `Queued · ${formatReal(e.ms)}`;
    const off = e.state === 'done' ? '' : 'Not finished';
    return `<div class="card" data-job="${esc(e.id)}"><div class="site"><div><b>${esc(r.name)}</b> <span class="tag">${JOB_KIND_NAME[r.kind]}</span>${who ? ` <span class="tag">${esc(who)}</span>` : ''}
      <div class="dim">${esc(recipeLine(r, e.target))}</div></div><div class="col r"><b data-jstate="${e.state}">${state}</b></div></div>
      <div class="row">${bar(Math.round(p * 100) / 100, e.state === 'done' ? '#6fe08a' : '#60b0ff')}</div>
      <div class="btns">${btn('Collect', 'jcollect', e.id, 'sm pri', off)}${e.state === 'done' ? '' : btn('Cancel', 'jcancel', e.id, 'sm')}</div></div>`;
  }).join('');
}

function recipeCard(h: HostView, r: JobRecipe): string {
  const pick = pickOf(r);
  let chooser = '';
  if (r.pick === 'crew') chooser = `<div class="btns">${h.crew.map(c => btn(`${esc(c.name)} · ${c.role} ${c.skill}`, 'jpick', `${r.id}|${c.id}`, 'sm' + (pick === c.id ? ' pri' : ''))).join('') || '<span class="dim">No crew here.</span>'}</div>`;
  if (r.pick === 'commodity') {
    const hold = h.key === FLAG_HOST ? P.cargo : {};
    chooser = `<div class="btns">${Object.keys(hold).filter(k => !COMMODITY[k].illegal).map(k => btn(`${esc(COMMODITY[k].name)} ${hold[k]} t`, 'jpick', `${r.id}|${k}`, 'sm' + (pick === k ? ' pri' : ''))).join('') || '<span class="dim">Load a legal commodity into the hold first.</span>'}</div>`;
  }
  const why = queueBlock(h, r, pick);
  return `<div class="card" data-recipe="${r.id}"><div class="site"><div><b>${esc(r.name)}</b> <span class="tag">${JOB_KIND_NAME[r.kind]}</span> <span class="dim">${formatReal(r.ms)}${r.relay ? ' · needs a relay' : ''}</span>
    <div class="dim">${esc(r.desc)}</div><div class="dim">${esc(recipeLine(r, pick))}</div></div></div>${chooser}
    <div class="btns">${btn('Queue', 'jqueue', r.id, 'sm pri', why)}</div></div>`;
}

export const jobsBadge = (): number => jobsReady();

export function jobsTab(): string {
  settleJobs();
  const now = wallNow(), list = hosts(); let h = '';
  const host = list.find(x => x.key === selHost) ?? list[0]; selHost = host.key;
  const items = Object.keys(P.jobs.stock);
  h += `<div class="card"><div class="dim">Jobs run on the real clock: one galaxy day is one real hour. They finish while you travel and while the app is closed. Inputs are paid when you queue a job and come back if you cancel it.</div></div>`;
  h += hostBar() + hostCard(host);
  h += '<h3>Queue</h3>' + queueCard(now);
  if (items.length) h += '<h3>Fabricated goods</h3>' + items.map(k => `<div class="card site"><div><b>${esc(JOB_ITEM[k].name)}</b> × ${P.jobs.stock[k]}<div class="dim">${esc(JOB_ITEM[k].desc)} Sells for ${cr(JOB_ITEM[k].value)} each at any station market.</div></div>${k === 'repair-parts' ? `<div class="col r">${btn('Patch hull', 'jpatch', '', 'sm')}</div>` : ''}</div>`).join('');
  h += '<h3>Start a job</h3>';
  const recipes = recipesFor(host), open = recipes.filter(r => isKnown(r)), locked = recipes.filter(r => !isKnown(r));
  h += open.map(r => recipeCard(host, r)).join('');
  if (locked.length) h += `<p class="dim">Locked until researched: ${locked.map(r => esc(r.name)).join(', ')}.</p>`;
  void JOB_RECIPES; void recipeBlock;
  return h;
}

export interface JobsCtx { say: (m: string) => void; save: () => void; hullChanged: () => void }
export function initJobsActs(acts: Record<string, (arg: string) => void>, c: JobsCtx): void {
  const run = (r: { ok: boolean; msg: string }) => { c.say(r.msg); if (r.ok) { c.hullChanged(); c.save(); } };
  acts.jhost = k => { selHost = k; c.say(''); };
  acts.jpick = v => { const [r, id] = v.split('|'); picks[r] = id; };
  acts.jqueue = id => { const r = JOB_RECIPE[id]; run(queueJob(selHost, id, r?.pick ? picks[id] : undefined)); };
  acts.jcollect = id => run(collectJob(id));
  acts.jcancel = id => run(cancelJob(id));
  acts.jpatch = () => run(patchHull());
}
void hostOf;
