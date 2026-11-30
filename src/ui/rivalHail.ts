// Rival hails (ISL-56). The engine spawns a named rival (arenaStory.spawnRival) and toasts their line; here the same
// moment becomes a pause-and-read hail card. Two moments: the rival turns up (their memory-aware line, then fight on or
// stand down) and the rival breaks off beaten (their beaten line: let them go, which the engine records as `spared`, or
// press the attack). Detection watches the arena's story ships, so nothing in src/sim changes.
import type { Arena } from '../sim/game/arena';
import { storyShips } from '../sim/game/arenaStory';
import { beatenLine, rivalBehaviour, rivalMemory, spareRival } from '../sim/game/rivals';
import { rivalDef } from '../sim/game/storyContent';
import { P } from '../sim/game/state';
import { FACTION } from '../content/tables';
import { t } from '../core/i18n';
import { esc } from '../core/util';
import { accentOf, btn, facTag } from './widgets';
import { portraitSvg } from './portraits';
import { hailModel, type Hail } from './storyModel';

const handled = new WeakMap<object, { met: boolean; beaten: boolean }>();

/**
 * The line rival `id` opened with. spawnRival picks it from their memory and only then records the meeting, so the
 * memory is read back one meeting earlier to get the same line (and the same bucket) the toast used.
 */
function openingLine(id: string): string {
  const m = P.story.rivals[id]; if (!m || m.met < 1) return rivalBehaviour(id)?.line ?? '';
  P.story.rivals[id] = { ...m, met: m.met - 1 };
  try { return rivalBehaviour(id)?.line ?? ''; } finally { P.story.rivals[id] = m; }
}

/** The next hail to show for this arena, or null. Call once per frame while the game runs. */
export function pollRivalHail(a: Arena): Hail | null {
  if (!P?.story) return null;
  for (const s of storyShips(a)) {
    const tag = s.story; if (!tag?.rival || s.dead) continue;
    const def = rivalDef(tag.rival); if (!def) continue;
    let h = handled.get(s); if (!h) handled.set(s, h = { met: false, beaten: false });
    if (!h.met) { h.met = true; const line = openingLine(def.id); if (line) return hailModel(def, rivalMemory(def.id), 'meet', line); }
    if (tag.fled && !h.beaten) { h.beaten = true; const line = beatenLine(def.id); if (line) return hailModel(def, rivalMemory(def.id), 'beaten', line); }
  }
  return null;
}

/** The hail card. Actions: hailfight (close), hailspare (let them go, then close). */
export function hailScreen(h: Hail): string {
  const who = esc(h.callsign ? `${h.name} "${h.callsign}"` : h.name);
  const key = h.kind === 'beaten' ? 'beaten' : h.hostile ? 'hostile' : 'friendly';
  const choices = h.kind === 'beaten'
    ? btn(t('hail.spare'), 'hailspare', h.rival, 'wide pri') + btn(t('hail.press'), 'hailfight', '', 'wide')
    : h.hostile ? btn(t('hail.fight'), 'hailfight', '', 'wide pri') : btn(t('hail.wave'), 'hailfight', '', 'wide pri');
  return `<div class="panel hail" role="dialog" aria-label="${t('hail.title')}" style="--fac:${accentOf(h.faction)}"><header><div class="spk">${portraitSvg(h.portrait, 72)}</div>
    <div><h1>${who}</h1><div class="sub">${FACTION[h.faction] ? facTag(h.faction) : ''} ${t('hail.title')}</div></div></header>
    <div class="body"><div class="card line" aria-live="polite"><p class="story">“${esc(h.line)}”</p></div><p class="dim">${t('hail.' + key)}</p></div>
    <footer class="col">${choices}</footer></div>`;
}

/** Lets a beaten rival go. */
export const spare = (id: string): void => { spareRival(id); };
