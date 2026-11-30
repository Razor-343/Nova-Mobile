// M5 story UI, as pure functions (ISL-56): codex grouping and the new-entry indicator, completion summaries, objective
// progress and the rival hail model. The panels (dialoguePanel, codexPanel, rivalHail) only format what this returns.
import type { CodexCategory, RivalDef, RivalMemory } from '../content/schema';
import type { CodexView } from '../sim/game/codex';
import type { CompletionReport, ObjectiveView } from '../sim/game/campaign';
import type { EffectReport } from '../sim/game/story';

/** Display order of the codex categories. */
export const CODEX_ORDER: readonly CodexCategory[] = ['faction', 'place', 'star', 'commodity', 'maker', 'precursor', 'character'];

export interface CodexGroup { category: CodexCategory; entries: CodexView[]; unlocked: number; total: number; fresh: number }

/** Entries grouped by category in CODEX_ORDER (empty categories dropped); `fresh` counts unlocked entries not in `seen`. */
export function groupCodex(views: readonly CodexView[], seen: ReadonlySet<string>): CodexGroup[] {
  const cats = [...CODEX_ORDER, ...[...new Set(views.map(v => v.category))].filter(c => !CODEX_ORDER.includes(c))];
  return cats.map(category => {
    const entries = views.filter(v => v.category === category);
    return { category, entries, unlocked: entries.filter(e => e.unlocked).length, total: entries.length, fresh: entries.filter(e => e.unlocked && !seen.has(e.id)).length };
  }).filter(g => g.total > 0);
}

/** Unlocked entry ids not yet seen. */
export const unseenCodex = (views: readonly CodexView[], seen: ReadonlySet<string>): string[] => views.filter(v => v.unlocked && !seen.has(v.id)).map(v => v.id);

/**
 * The seen set belongs to one save. When it names an entry this save has not unlocked, it came from another game
 * (new game after an old one), so it starts again from empty.
 */
export function reconcileSeen(views: readonly CodexView[], seen: ReadonlySet<string>): Set<string> {
  const open = new Set(views.filter(v => v.unlocked).map(v => v.id));
  for (const id of seen) if (!open.has(id)) return new Set();
  return new Set(seen);
}

export interface Summary {
  credits: number; xp: number; rep: { faction: string; delta: number }[]; codex: string[];
  /** The act reached, only when it moved on. */
  act: number | null; ending: string | null; patron: string | null;
}
/** What a finished mission (or a dialogue choice's effects) gave the player, in the order the panel lists it. */
export function summarize(r: CompletionReport | null, fx: EffectReport | null, actBefore: number): Summary {
  const rep: Record<string, number> = {};
  for (const src of [r?.rep, fx?.rep, r?.effects.rep]) for (const [f, d] of Object.entries(src ?? {})) if (d) rep[f] = (rep[f] ?? 0) + d;
  const fxs = [fx, r?.effects].filter((x, i, a): x is EffectReport => !!x && a.indexOf(x) === i);
  return {
    credits: (r?.credits ?? 0) + fxs.reduce((n, e) => n + e.credits, 0), xp: r?.xp ?? 0,
    rep: Object.entries(rep).map(([faction, delta]) => ({ faction, delta })),
    codex: [...new Set(fxs.flatMap(e => e.codex))],
    act: r && r.act > actBefore ? r.act : null,
    ending: r?.ending ?? fxs.find(e => e.ending)?.ending ?? null, patron: fxs.find(e => e.patron)?.patron ?? null,
  };
}
export const isEmptySummary = (s: Summary): boolean => !s.credits && !s.xp && !s.rep.length && !s.codex.length && s.act === null && !s.ending && !s.patron;

/** "2 / 3" while an objective counts something, '' when it is a single step. */
export function progressLabel(o: ObjectiveView | null): string {
  if (!o) return '';
  if (o.met) return '';
  return o.need > 1 ? `${o.progress} / ${o.need}` : '';
}

// ------------------------------------------------------------------ rival hails

export interface Hail {
  rival: string; kind: 'meet' | 'beaten'; name: string; callsign: string; faction: string; portrait: number;
  line: string; hostile: boolean; grudge: number;
}
/** Opens fire on sight unless helped enough: the same threshold rivals.ts uses (grudge > -40). */
export const hostileAt = (grudge: number): boolean => grudge > -40;

export function hailModel(def: RivalDef, m: RivalMemory, kind: Hail['kind'], line: string): Hail {
  return { rival: def.id, kind, name: def.name, callsign: def.callsign ?? '', faction: def.faction, portrait: def.portrait, line, hostile: hostileAt(m.grudge), grudge: m.grudge };
}
