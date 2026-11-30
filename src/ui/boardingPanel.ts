// Boarding card (design 8.2, ISL-59). The clamp locks in the arena (sim/game/arenaBoarding.ts); this pauses the game on
// a text-choice card like the rival hail: the narrative, the odds of each choice, then the result. All rules and text
// come from the sim and the content pack; this file only formats them.
import { app } from './app';
import { FACTION, COMMODITY } from '../content/tables';
import { t } from '../core/i18n';
import { cr, esc } from '../core/util';
import { accentOf, btn, facTag } from './widgets';
import { boardCtx, chooseBoarding, currentEncounter } from '../sim/game/arenaBoarding';
import { boardingOptions, type BoardChoice, type BoardingEncounter } from '../sim/game/boarding';

let last: BoardingEncounter | null = null;
let error = '';

/** Called when the clamp locks: remembers the encounter the card shows. */
export function beginBoardingCard(e: BoardingEncounter): void { last = e; error = ''; }

/** Takes a choice. The card re-renders from the encounter after it. */
export function boardPick(choice: string): void {
  const r = chooseBoarding(app.world.arena, choice as BoardChoice);
  if (!r) return;
  error = r.error; last = r.encounter;
  if (r.delta.hull > 0) app.toast(t('board.hullHit', { p: Math.round(r.delta.hull * 100) }));
}

function summary(e: BoardingEncounter): string {
  const d = e.total, rows: string[] = [];
  if (d.credits) rows.push(t('board.credits', { cr: cr(d.credits) }));
  for (const c of d.cargo) rows.push(t('board.cargo', { n: c.qty, name: COMMODITY[c.id]?.name ?? c.id }));
  if (d.prize) rows.push(t('board.prize', { pilot: d.prize.name, ship: e.target.name }));
  if (d.prisoners) rows.push(t('board.prisoners', { n: d.prisoners }));
  if (d.freed) rows.push(t('board.freed', { n: d.freed }));
  for (const [f, v] of Object.entries(d.rep)) if (v) rows.push(t('board.rep', { faction: FACTION[f]?.short ?? f, v: (v > 0 ? '+' : '') + Math.round(v) }));
  if (d.marinesLost) rows.push(t('board.lost', { n: d.marinesLost }));
  if (d.hull > 0) rows.push(t('board.hull', { p: Math.round(d.hull * 100) }));
  if (!rows.length) rows.push(t('board.nothing'));
  return `<ul class="board-sum">${rows.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`;
}

/** The card. Actions: boardpick (a choice), boardend (back to flight). */
export function boardingScreen(): string {
  const e = currentEncounter(app.world.arena) ?? last;
  if (!e) return `<div class="panel hail board" role="dialog"><div class="body"><p>${t('board.nothing')}</p></div><footer class="col">${btn(t('board.done'), 'boardend', '', 'wide pri')}</footer></div>`;
  const done = e.step === 'done';
  const opts = done ? [] : boardingOptions(e, boardCtx());
  const choices = done ? btn(t('board.done'), 'boardend', '', 'wide pri')
    : opts.map(o => btn(esc(o.label) + (o.chance !== null && o.available ? ` <span class="odds">${t('board.odds', { p: Math.round(o.chance * 100) })}</span>` : ''), 'boardpick', o.choice, 'wide' + (o.choice === 'leave' ? '' : ' pri'), o.available ? '' : esc(o.reason))).join('');
  const force = done ? '' : `<p class="dim board-force">${t('board.force', { s: e.strength.toFixed(1), d: e.defenders.toFixed(1) })}</p>`;
  return `<div class="panel hail board" role="dialog" aria-label="${esc(t('board.title', { ship: e.target.name }))}" data-step="${e.step}" style="--fac:${accentOf(e.target.faction)}">
    <header><div><h1>${esc(t('board.title', { ship: e.target.name }))}</h1><div class="sub">${facTag(e.target.faction)}${e.lawful ? ` <span class="tag warn">${t('board.piracy')}</span>` : ''}</div></div></header>
    <div class="body"><div class="card line" aria-live="polite"><p class="story">${esc(e.text)}</p></div>${force}${done ? summary(e) : ''}${error ? `<p class="msg">${esc(error)}</p>` : ''}</div>
    <footer class="col">${choices}</footer></div>`;
}
