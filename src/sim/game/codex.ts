// ISL-50 (design 7.3): codex unlocks. Entries name a trigger in CodexEntry.unlock; the hooks below match it against
// what the player just did. Every unlock is idempotent and lives in P.story.codex.
//   start     known from a new game (state.newPlayer, and re-granted on load when a content update adds one)
//   scan      key = a body kind ('planet', 'moon', 'field', 'derelict'), a planet type id ('gas', 'terran', ...) or a star
//             class ('Neutron star'); fired by economy.recordSurvey
//   relic     key = the buying faction id, or no key for any buyer; fired when relics are sold (economy.sellCommodity)
//   faction   key = faction id; first dealing = docking at one of its sites (bus `docked`)
//   visit     key = the faction holding the system, `sys:<id>`, `gate` or `frontier`; fired on bus `jumpArrived`
//             or a commodity id (first buy/sell) or a maker id (first part or hull bought from them)
//   find      key = an anomaly contact id (content/data/exploration.ts) or `void-storm`; fired by exploration.investigate and the
//             void-storm step (ISL-27)
//   campaign  only through Effects.codex (story.applyEffects)
import type { CodexEntry } from '../../content/schema';
import { bus } from '../../core/events';
import { galaxy, findBody, findSite } from './galaxy';
import { starOf } from './starView';
import { P } from './state';
import { story } from './storyContent';
import { gateRegion } from './storyPlaces';
import { systemOwner } from './war';

/** Unlocks one entry. Returns true only the first time; unknown ids are ignored. */
export function unlockCodex(id: string): boolean {
  if (P.story.codex.includes(id) || !story().codex.some(e => e.id === id)) return false;
  P.story.codex.push(id);
  return true;
}

/** Unlocks every entry whose trigger is `by` with one of `keys` (an entry with no key matches any). Returns the new ids. */
export function noteCodex(by: CodexEntry['unlock']['by'], keys: readonly string[]): string[] {
  const out: string[] = [];
  for (const e of story().codex) if (e.unlock.by === by && (e.unlock.key === undefined || keys.includes(e.unlock.key)) && unlockCodex(e.id)) out.push(e.id);
  return out;
}

/** A survey scan of `bodyId` completed. */
export function noteScan(bodyId: string): string[] {
  if (!galaxy()[Number(bodyId.split(':')[0])]) return []; // not a seeded body id
  const b = findBody(bodyId); if (!b) return [];
  const keys = [b.kind, b.sub];
  if (b.kind === 'star') keys.push(starOf(galaxy()[b.sysId]).codex);
  return noteCodex('scan', keys.filter(Boolean));
}
/** Relics sold to `buyerFaction`. */
export const noteRelicSale = (buyerFaction: string): string[] => noteCodex('relic', [buyerFaction]);
/** Docked at `siteId`: first dealing with its faction. */
export function noteDocked(siteId: string): string[] {
  const s = findSite(siteId)?.site; return s ? noteCodex('faction', [s.faction]) : [];
}
/** Arrived in `sysId`. */
export function noteVisit(sysId: number): string[] {
  const g = galaxy(); if (!g[sysId]) return [];
  const keys = [systemOwner(sysId), `sys:${sysId}`];
  if (gateRegion().includes(sysId)) keys.push('gate');
  else if (g[sysId].faction === 'none') keys.push('frontier');
  return noteCodex('visit', keys);
}
/** A find: an anomaly was investigated (key = its contact id) or a void storm entered (key = 'void-storm'). */
export const noteFind = (key: string): string[] => noteCodex('find', [key]);
/** Grants any `start` entries the save lacks (content updates). */
export const grantStartCodex = (): string[] => noteCodex('start', []);

export interface CodexView { id: string; category: CodexEntry['category']; title: string; text: string; unlocked: boolean; }
/** Every entry, locked ones with their text withheld, in content order. */
export function codexView(): CodexView[] {
  return story().codex.map(e => {
    const unlocked = P.story.codex.includes(e.id);
    return { id: e.id, category: e.category, title: unlocked ? e.title : '???', text: unlocked ? e.text : '', unlocked };
  });
}

/** Bus hooks for docking and arrival. Returns the unsubscribe function (registered by worldTick.registerWorldHandlers). */
export function registerCodexHandlers(): () => void {
  const offs = [
    bus.on('docked', e => { if (P) noteDocked(e.stationId); }),
    bus.on('jumpArrived', e => { if (P) noteVisit(e.systemId); }),
  ];
  return () => { for (const o of offs) o(); };
}
