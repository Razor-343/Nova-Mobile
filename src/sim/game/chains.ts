// ISL-50: event-chain runtime. Offers authored chains first and generated template variants after, never one the
// player has finished (P.story.seen); honours `requires` on chains and choices and `effects` on outcomes; keeps the
// chain in progress in P.story.chains so it survives save/load. Outcome rolls come from the seed stored when the chain
// started, so a reload cannot re-roll a choice. Returns plain data for the UI (same outcome fields as the one-step events).
import { COMMODITY, FACTION, GALAXY_SEED } from '../../content/tables';
import type { ChainChoice, ChainOutcome, EventChain } from '../../content/schema';
import { choiceBlock } from '../../content/events/choice';
import { RNG, hashStr } from '../../core/util';
import { P, addCargo, cargoFree, addCredits, adjustRep, localFaction, stats } from './state';
import { syncWorld } from './worldTick';
import { allChains } from './storyContent';
import { applyEffects, meets, playerReason, storyGated, EffectReport } from './story';
import { gameDay } from '../clock';

export type ChainWhere = EventChain['where'];

const byId = (id: string) => allChains().find(c => c.id === id);
const fits = (c: EventChain, where: ChainWhere) => c.where === 'any' || where === 'any' || c.where === where;
/** The site type chain `id` runs at ('any' for an unknown id). */
export const chainWhere = (id: string): ChainWhere => byId(id)?.where ?? 'any';
/** Whether chain `where` can run at a site of type `at`. */
export const chainFits = (id: string, at: ChainWhere): boolean => { const c = byId(id); return !!c && fits(c, at); };

// ISL-61: a campaign chain belongs to its mission. The campaign registers a gate that holds such a chain back until its
// objective is live and the player is in the objective's system, so a stray expedition cannot spend (finish) it early.
type Gate = (chainId: string) => boolean;
const gates: Gate[] = [];
export function onChainGate(fn: Gate): void { gates.push(fn); }
const allowed = (id: string) => gates.every(g => g(id));

/** Why choice `c` cannot be taken now ('' when it can): equipment, credits, then its `requires`. */
export function chainChoiceBlock(c: ChainChoice): string {
  const b = choiceBlock(c, P.credits, stats() as unknown as Record<string, number>); if (b) return b;
  // ISL-61: a choice whose every outcome hands over cargo (the campaign crate) waits for room, so the chain cannot end empty-handed.
  if (c.outcomes.length && c.outcomes.every(o => o.cargo && COMMODITY[o.cargo[0]] && o.cargo[1] >= 1) && cargoFree() < 1) return 'Needs cargo space';
  return playerReason(c.requires, P);
}

/** Chain ids that may be offered at a `where` site now, in offer order (authored before generated). */
export function chainOffers(where: ChainWhere): string[] {
  const s = P.story;
  return allChains().filter(c => fits(c, where) && !s.seen.includes(c.id) && !s.chains[c.id] && allowed(c.id) && meets(c.requires, P)).map(c => c.id);
}
/**
 * The chain to run at a `where` site. `prefer` (the chain a campaign objective wants) wins when it fits the site, whether
 * it is already running or offerable, so an unrelated live chain cannot block the campaign. Else a chain in progress
 * there, else the first offer.
 */
export function nextChain(where: ChainWhere, prefer?: string): string | null {
  const offers = chainOffers(where);
  if (prefer && chainFits(prefer, where) && allowed(prefer) && (P.story.chains[prefer] || offers.includes(prefer))) return prefer;
  const live = Object.keys(P.story.chains).find(id => { const c = byId(id); return c && fits(c, where) && allowed(id); });
  return live ?? offers[0] ?? null;
}

export interface ChainChoiceView { index: number; label: string; available: boolean; reason: string; }
export interface ChainView { chain: string; title: string; step: string; stepTitle: string; text: string; choices: ChainChoiceView[]; }

export function chainView(id: string): ChainView | null {
  const c = byId(id); const pr = P.story.chains[id]; if (!c || !pr) return null;
  const st = c.steps.find(x => x.id === pr.step); if (!st) return null;
  return {
    chain: id, title: c.title, step: st.id, stepTitle: st.title, text: st.text,
    choices: st.choices.flatMap((ch, index) => { if (storyGated(ch.requires, P)) return []; const reason = chainChoiceBlock(ch); return [{ index, label: ch.label, available: !reason, reason }]; }),
  };
}

/** Begins chain `id` (if it exists, is unfinished and its requires hold) and returns its first step. Resumes one in progress. */
export function startChain(id: string): ChainView | null {
  if (P.story.chains[id]) return chainView(id);
  const c = byId(id); if (!c || P.story.seen.includes(id) || !meets(c.requires, P)) return null;
  P.story.chains[id] = { step: c.start, seed: hashStr(`chain|${GALAXY_SEED}|${id}|${gameDay()}|${P.story.seen.length}`) };
  return chainView(id);
}

/** Developer menu (ISL-142): begins chain `id` at its first step, ignoring its requirements and whether it was finished before. Returns null for an unknown id. */
export function forceChain(id: string): ChainView | null {
  const c = byId(id); if (!c) return null;
  const i = P.story.seen.indexOf(id); if (i >= 0) P.story.seen.splice(i, 1);
  P.story.chains[id] = { step: c.start, seed: hashStr(`chain|${GALAXY_SEED}|${id}|${gameDay()}|${P.story.seen.length}`) };
  return chainView(id);
}

export interface OutcomeReport {
  text: string; credits: number; cargo: { id: string; got: number; want: number } | null; hull: number; data: number;
  rep: { faction: string; delta: number } | null; days: number; fuel: number; effects: EffectReport | null;
}

/** Applies one outcome to the player (the fields of content/schema Outcome, plus chain `effects`). */
export function applyOutcome(o: ChainOutcome, r: RNG): OutcomeReport {
  const st = stats();
  const rep: OutcomeReport = { text: o.text, credits: 0, cargo: null, hull: 0, data: 0, rep: null, days: 0, fuel: 0, effects: null };
  if (o.credits) { const v = Math.max(-P.credits, r.int(o.credits[0], o.credits[1])); addCredits(v); rep.credits = v; }
  if (o.cargo && COMMODITY[o.cargo[0]]) { const want = r.int(o.cargo[1], o.cargo[2]); rep.cargo = { id: o.cargo[0], got: addCargo(o.cargo[0], want), want }; }
  if (o.hull) { const d = Math.round(st.hullMax * o.hull * (st.probes ? 0.7 : 1)); P.hull = Math.max(1, P.hull - d); rep.hull = d; }
  if (o.data) { const v = Math.round(r.int(o.data[0], o.data[1]) * (1 + st.probes * 0.25)); P.data += v; rep.data = v; }
  if (o.rep) { const f = o.rep[0] === 'local' ? localFaction() : o.rep[0]; if (FACTION[f]) { adjustRep(f, o.rep[1]); rep.rep = { faction: f, delta: o.rep[1] }; } }
  if (o.fuel) { const v = o.fuel > 0 ? Math.min(st.fuelMax - P.fuel, o.fuel) : Math.max(-P.fuel, o.fuel); P.fuel += v; rep.fuel = v; }   // a cost never takes the tank below empty
  // `o.days` is flavour text now: the galaxy clock runs on the wall clock and no outcome can skip it (ISL-65, Addendum D1).
  if (o.effects) rep.effects = applyEffects(o.effects);
  return rep;
}

type Finished = (chainId: string) => void;
const finishedHooks: Finished[] = [];
/** Called with the chain id whenever a chain ends (campaign expeditions listen). Returns the unsubscribe function. */
export function onChainFinished(fn: Finished): () => void {
  finishedHooks.push(fn); return () => { const i = finishedHooks.indexOf(fn); if (i >= 0) finishedHooks.splice(i, 1); };
}

type Stepped = (chainId: string, finished: boolean) => void;
const stepHooks: Stepped[] = [];
/** Called after every resolved chain choice, with `finished` true on the last. Campaign expedition stages count here. */
export function onChainStep(fn: Stepped): void { stepHooks.push(fn); }

export interface ChainResult { outcome: OutcomeReport; /** the next step, or null when the chain ended */ view: ChainView | null; finished: boolean; }

/**
 * Takes choice `index` on the current step of chain `id`. The outcome is rolled from the chain seed and the step, so
 * it is the same however often the game is reloaded. Returns null when the choice is unavailable.
 */
export function chooseChain(id: string, index: number): ChainResult | null {
  const c = byId(id); const pr = P.story.chains[id]; if (!c || !pr) return null;
  const st = c.steps.find(x => x.id === pr.step); const ch = st?.choices[index]; if (!st || !ch || chainChoiceBlock(ch)) return null;
  const r = new RNG(`${pr.seed}|${st.id}|${index}`);
  let x = r.next(), o: ChainOutcome = ch.outcomes[0];
  for (const oc of ch.outcomes) { x -= oc.p; if (x <= 0) { o = oc; break; } }
  const outcome = applyOutcome(o, r);
  if (o.next && c.steps.some(s => s.id === o.next)) { pr.step = o.next; for (const fn of [...stepHooks]) fn(id, false); return { outcome, view: chainView(id), finished: false }; }
  delete P.story.chains[id];
  if (!P.story.seen.includes(id)) P.story.seen.push(id);
  for (const fn of [...stepHooks]) fn(id, true);
  for (const fn of [...finishedHooks]) fn(id);
  return { outcome, view: null, finished: true };
}
