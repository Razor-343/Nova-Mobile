// ISL-50: the condition/effect engine behind every M5 table (content/schema.ts Requires and Effects). `meets` is pure;
// `applyEffects` changes the active player and routes reputation and credits through state.adjustRep / addCredits so
// the bus sees every change. Campaign missions, dialogue choices, chain choices and outcomes all go through here.
import { FACTION } from '../../content/tables';
import { PATRON_FACTIONS } from '../../content/schema';
import type { Effects, Requires } from '../../content/schema';
import { rankOf } from '../progression';
import { P, Player, adjustRep, addCredits, applyRepCeilings } from './state';
import { unlockCodex } from './codex';
import { noteRivalEvent } from './rivals';
import { applyEnding } from './endings';

/** Each unmet clause of `req` as a short reason (empty = met). Every present key must hold. */
export function unmet(req: Requires | undefined, p: Player): string[] {
  if (!req) return [];
  const out: string[] = []; const s = p.story;
  for (const [f, v] of Object.entries(req.rep ?? {})) if ((p.rep[f] ?? 0) < v) out.push(`${FACTION[f]?.short ?? f} standing ${v}`);
  for (const [f, v] of Object.entries(req.repBelow ?? {})) if (!((p.rep[f] ?? 0) < v)) out.push(`${FACTION[f]?.short ?? f} standing below ${v}`);
  for (const fl of req.flags ?? []) if (!s.flags.includes(fl)) out.push(`flag ${fl}`);
  for (const fl of req.notFlags ?? []) if (s.flags.includes(fl)) out.push(`not flag ${fl}`);
  if (req.rank !== undefined && rankOf(p) < req.rank) out.push(`rank ${req.rank}`);
  if (req.act !== undefined && s.act < req.act) out.push(`act ${req.act}`);
  if (req.patron !== undefined && s.patron !== req.patron) out.push(`patron ${req.patron}`);
  if (req.ending !== undefined && s.ending !== req.ending) out.push(`ending ${req.ending}`);
  if (req.credits !== undefined && p.credits < req.credits) out.push(`${req.credits} cr`);
  return out;
}
export const meets = (req: Requires | undefined, p: Player): boolean => unmet(req, p).length === 0;

/** What applyEffects changed, for the UI to show. */
export interface EffectReport {
  flagsSet: string[]; flagsCleared: string[]; rep: Record<string, number>; credits: number; codex: string[];
  rival: { id: string; event: string } | null; patron: string | null; ending: string | null;
}

/** Sets the Act II patron (once) and applies the rep ceiling on the patrons passed over. Returns false if one is already set. */
export function lockPatron(f: string): boolean {
  if (P.story.patron || !PATRON_FACTIONS.includes(f) || !FACTION[f]) return false;
  P.story.patron = f; applyRepCeilings();
  return true;
}

/**
 * Applies `fx` once, in the documented order: flags, rep, credits, codex, rivals, then (campaign only) patron and
 * ending. `p` must be the active player (state.P): rep and credits go through adjustRep and addCredits, which act on it.
 */
export function applyEffects(fx: Effects | undefined, p: Player = P): EffectReport {
  if (p !== P) throw new Error('applyEffects: player is not the active player');
  const r: EffectReport = { flagsSet: [], flagsCleared: [], rep: {}, credits: 0, codex: [], rival: null, patron: null, ending: null };
  if (!fx) return r;
  const s = p.story;
  for (const f of fx.setFlags ?? []) if (!s.flags.includes(f)) { s.flags.push(f); r.flagsSet.push(f); }
  for (const f of fx.clearFlags ?? []) { const i = s.flags.indexOf(f); if (i >= 0) { s.flags.splice(i, 1); r.flagsCleared.push(f); } }
  for (const [f, d] of Object.entries(fx.rep ?? {})) if (FACTION[f] && d) { adjustRep(f, d); r.rep[f] = d; }
  if (fx.credits) { const d = Math.max(-p.credits, fx.credits); addCredits(d); r.credits = d; }
  for (const id of fx.codex ?? []) if (unlockCodex(id)) r.codex.push(id);
  if (fx.rival && noteRivalEvent(fx.rival.id, fx.rival.event)) r.rival = { id: fx.rival.id, event: fx.rival.event };
  if (fx.patron && lockPatron(fx.patron)) r.patron = fx.patron;
  if (fx.ending && applyEnding(fx.ending)) r.ending = fx.ending;
  return r;
}
