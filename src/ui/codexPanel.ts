// The Codex tab of the in-flight menu (ISL-56): entries by category, locked ones shown as locked with their text withheld,
// and a "new" mark on entries unlocked since the tab was last opened. Grouping and the seen-set rules are in storyModel.ts.
import { t } from '../core/i18n';
import { esc } from '../core/util';
import { codexView } from '../sim/game/codex';
import { P } from '../sim/game/state';
import { groupCodex, reconcileSeen, unseenCodex } from './storyModel';

const KEY = 'driftline.codexSeen';
let seen: Set<string> | null = null;
/** Entries that were new when the tab was opened; they keep their mark while it stays open. */
let fresh = new Set<string>();

function store(): Storage | null { try { return localStorage; } catch { return null; } }
function load(): Set<string> {
  if (seen) return seen;
  let ids: unknown = []; try { ids = JSON.parse(store()?.getItem(KEY) ?? '[]'); } catch { /* fall through to empty */ }
  return (seen = new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []));
}
function save(): void { try { store()?.setItem(KEY, JSON.stringify([...load()])); } catch { /* storage unavailable: the marks reset next session */ } }

/** How many unlocked entries the player has not looked at yet (the badge on the menu tab). */
export function newCodexCount(): number {
  if (!P?.story) return 0;
  const views = codexView(); seen = reconcileSeen(views, load());
  return unseenCodex(views, seen).length;
}

/** The tab was opened: remember which entries are new for this visit, then count them all as seen. */
export function openCodex(): void {
  const views = codexView(); seen = reconcileSeen(views, load());
  fresh = new Set(unseenCodex(views, seen));
  for (const id of fresh) seen.add(id);
  save();
}

export function codexTab(): string {
  if (!P?.story) return '';
  const views = codexView(); const groups = groupCodex(views, new Set([...load()].filter(id => !fresh.has(id))));
  const open = views.filter(v => v.unlocked).length;
  const head = `<div class="row"><span>${t('codex.title')}</span><b>${t('codex.count', { n: open, total: views.length })}</b></div>`;
  return head + groups.map(g => `<h3>${t('codex.cat.' + g.category)} <span class="dim">${g.unlocked} / ${g.total}</span></h3>`
    + g.entries.map(e => e.unlocked
      ? `<div class="card codex-entry"><b>${esc(e.title)}</b>${fresh.has(e.id) ? ` <span class="tag new">${t('codex.new')}</span>` : ''}<p class="story">${esc(e.text)}</p></div>`
      : `<div class="card codex-entry locked" aria-label="${t('codex.locked')}"><b>${t('codex.locked')}</b> <span class="dim">${t('codex.lockedHint')}</span></div>`).join('')).join('');
}
