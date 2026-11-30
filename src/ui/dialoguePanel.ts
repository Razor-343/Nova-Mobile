// The story dialogue screen and the campaign mission board (ISL-56). Talks run through the engine's campaign.ts
// (startDialogue / choose); this module keeps only what the screen needs between taps: the outcome of the last choice and,
// once a conversation ends, the acceptance or completion report. Markup only; panels.ts owns the overlay and wires the
// actions (dlgpick, dlgend, cmtalk, cmabandon).
import { FACTION } from '../content/tables';
import { t } from '../core/i18n';
import { cr, esc } from '../core/util';
import {
  abandon, activeMissions, campaignView, choose, currentDialogue, missionView, offerable, startDialogue,
  type CampaignMissionView, type CompletionReport, type DialogueView, type SpeakerView,
} from '../sim/game/campaign';
import { codexView } from '../sim/game/codex';
import { P } from '../sim/game/state';
import { accentOf, btn } from './widgets';
import { portraitSvg } from './portraits';
import { isEmptySummary, progressLabel, summarize, type Summary } from './storyModel';

interface Talk {
  mission: string; view: DialogueView | null; actBefore: number;
  /** What the choices so far changed, shown under the line they led to. */
  notes: Summary | null;
  ended: { accepted: boolean; completed: CompletionReport | null } | null;
  error: string;
}
let talk: Talk | null = null;

/** Opens mission `id`'s conversation (brief, or debrief when its objective is met). False when it cannot be opened. */
export function beginTalk(id: string): boolean {
  const view = startDialogue(id); if (!view) return false;
  talk = { mission: id, view, actBefore: P.story.act, notes: null, ended: null, error: '' };
  return true;
}
/** True while there is a conversation or a result to show. */
export const talking = (): boolean => !!talk;
/** True once the conversation ended and only the result remains. */
export const talkEnded = (): boolean => !!talk?.ended;
/** Leaves the screen. An unfinished conversation stays open in the save and resumes from the board. */
export function endTalk(): void { talk = null; }

/** Takes choice `index`. */
export function pick(index: number): void {
  if (!talk || talk.ended) return;
  const step = choose(index);
  talk.error = step.error;
  if (step.error) return;
  talk.notes = summarize(null, step.effects, talk.actBefore);
  if (step.view) { talk.view = step.view; return; }
  talk.view = null;
  talk.ended = { accepted: step.accepted, completed: step.completed };
  if (step.completed) talk.notes = summarize(step.completed, step.effects, talk.actBefore);
}

// ------------------------------------------------------------------ markup

const facName = (f: string) => FACTION[f]?.name ?? f;
const signed = (n: number) => (n > 0 ? '+' : '') + n;

/** The lines of a Summary, as list items. */
export function summaryItems(s: Summary): string[] {
  const titles = new Map(codexView().map(c => [c.id, c.title]));
  const out: string[] = [];
  if (s.credits) out.push(t('story.credits', { n: signed(s.credits) }));
  for (const r of s.rep) out.push(t('story.rep', { faction: facName(r.faction), n: signed(r.delta) }));
  if (s.xp) out.push(t('story.xp', { n: s.xp }));
  for (const id of s.codex) out.push(t('story.codexNew', { title: titles.get(id) ?? id }));
  if (s.patron) out.push(t('story.patron', { faction: facName(s.patron) }));
  if (s.act !== null) out.push(t('story.actAdvance', { act: s.act }));
  if (s.ending) out.push(t('story.ending', { ending: s.ending }));
  return out;
}
const list = (items: string[]) => (items.length ? `<ul class="rpt">${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '');

const portrait = (s: SpeakerView, size = 64) => (s.portrait >= 0 ? portraitSvg(s.portrait, size) : `<span class="portrait nospk" style="width:${size}px;height:${size}px" aria-hidden="true">?</span>`);

const shell = (title: string, sub: string, body: string, foot: string, accent = '', head = '') =>
  `<div class="panel dlg"${accent ? ` style="--fac:${accent}"` : ''}><header>${head}<div><h1>${esc(title)}</h1><div class="sub">${esc(sub)}</div></div><div class="cred">${cr(P.credits)}</div></header><div class="body">${body}</div><footer>${foot}</footer></div>`;

/** The dialogue screen: the speaker, their line, the choices; or the result once the talk has ended. */
export function talkScreen(): string {
  if (!talk) return '';
  const mv = missionView(talk.mission);
  const title = mv?.title ?? '';
  if (talk.ended) return resultScreen(talk, mv);
  const v = talk.view ?? currentDialogue();
  if (!v) return shell(title, '', `<p class="dim">${t('story.noTalk')}</p>`, btn(t('story.leave'), 'dlgend', '', 'big'));
  const sp = v.speaker; const phase = t(v.phase === 'brief' ? 'story.brief' : 'story.debrief');
  const notes = talk.notes && !isEmptySummary(talk.notes) ? `<div class="msg" role="status">${list(summaryItems(talk.notes))}</div>` : '';
  const err = talk.error ? `<p class="msg warn" role="alert">${esc(talk.error)}</p>` : '';
  const choices = v.choices.map(c => btn(esc(c.label), 'dlgpick', c.index, 'wide choice', c.available ? '' : esc(c.reason || t('story.unavailable')))).join('');
  const head = `<div class="spk">${portrait(sp)}</div>`;
  const who = sp.name ? `<div class="who"><b>${esc(sp.name)}</b>${sp.title ? ` <span class="dim">${esc(sp.title)}</span>` : ''}</div>` : `<div class="who dim">${t('story.narrator')}</div>`;
  const body = `${who}<div class="card line" aria-live="polite"><p class="story">${esc(v.text)}</p></div>${notes}${err}<div class="col choices">${choices}</div>`;
  return shell(title, `${phase} · ${t('story.act', { act: mv?.act ?? P.story.act })}`, body, btn(t('story.leave'), 'dlgend', '', 'sm'), accentOf(sp.faction), head);
}

function resultScreen(tk: Talk, mv: CampaignMissionView | null): string {
  const title = mv?.title ?? '';
  const done = tk.ended!.completed;
  const sum = tk.notes ? summaryItems(tk.notes) : [];
  let body: string;
  if (done) {
    body = `<h3>${t('story.complete')}</h3><div class="card">${sum.length ? list(sum) : `<p class="dim">${t('story.noReward')}</p>`}</div>`;
  } else {
    const o = mv?.objective;
    body = `<h3>${t('story.accepted')}</h3><div class="card"><p>${esc(mv?.summary ?? '')}</p>${o ? `<p><b>${t('story.objective')}:</b> ${esc(o.text)}</p>` : ''}${sum.length ? list(sum) : ''}</div>`;
  }
  return shell(title, t(done ? 'story.complete' : 'story.accepted'), body, btn(t('story.continue'), 'dlgend', '', 'big pri'), accentOf(mv?.giver.faction ?? ''));
}

// ------------------------------------------------------------------ the mission board

function objectiveCard(m: CampaignMissionView): string {
  const o = m.objective; const prog = progressLabel(o);
  if (!o) return '';
  return `<div class="dim">${esc(o.text)}${prog && !o.met ? ` · ${prog}` : ''}</div>${o.met ? `<div class="pay">${esc(o.report) || t('story.objMet')}</div>` : o.missing ? `<div class="dim">${t('story.missing')}: ${esc(o.missing)}</div>` : ''}`;
}
const rewardLine = (m: CampaignMissionView) => `<b class="pay">${cr(m.reward.credits)}</b>`;
const giverLine = (m: CampaignMissionView) => `<div class="dim">${esc(m.giver.name)}${m.giver.title ? `, ${esc(m.giver.title)}` : ''}</div>`;

/** Campaign missions for a station's Missions tab: those on offer, and those running (with Report in and Abandon). */
export function campaignBoard(): string {
  if (!P.story) return '';
  const offers = offerable().map(m => missionView(m.id)!).filter(Boolean);
  const active = activeMissions().map(m => missionView(m.id)!).filter(Boolean);
  if (!offers.length && !active.length) return '';
  const offerCard = (m: CampaignMissionView) => `<div class="card site story-offer"><div><div class="spk-s">${portrait(m.giver, 40)}</div><b>${esc(m.title)}</b> <span class="tag">${t('story.act', { act: m.act })}</span>${giverLine(m)}<div class="dim">${esc(m.summary)}</div></div><div class="col r">${rewardLine(m)}${btn(t('story.talk'), 'cmtalk', m.id, 'sm pri')}</div></div>`;
  return `<h3>${t('story.board')}</h3>`
    + offers.map(offerCard).join('')
    + active.map(m => activeCard(m)).join('');
}

/** A running campaign mission: objective, and Report in when it is met. Also used by the in-flight Contracts tab. */
export function activeCard(m: CampaignMissionView, withAbandon = true): string {
  const ready = !!m.objective?.met;
  return `<div class="card site story-active"><div><b>${esc(m.title)}</b> <span class="tag">${t(ready ? 'story.ready' : 'story.active')}</span>${giverLine(m)}${objectiveCard(m)}</div><div class="col r">${rewardLine(m)}${ready ? btn(t('story.reportIn'), 'cmtalk', m.id, 'sm pri') : ''}${withAbandon ? btn(t('story.abandon'), 'cmabandon', m.id, 'sm') : ''}</div></div>`;
}

/** The campaign section of the in-flight Contracts tab. */
export function campaignLog(): string {
  if (!P.story) return '';
  const cv = campaignView(); const active = cv.missions.filter(m => m.status === 'active');
  const head = `<div class="row"><span>${t('story.actNow', { act: Math.max(1, cv.act) })}</span><b>${cv.patron ? esc(facName(cv.patron)) : ''}</b></div>`;
  return `<h3>${t('story.campaign')}</h3>` + head + (active.length ? active.map(m => activeCard(m)).join('') : `<p class="dim">${t('story.noActive')}</p>`);
}

/** Gives up a campaign mission. The caller confirms first. */
export const giveUp = (id: string): boolean => abandon(id);
