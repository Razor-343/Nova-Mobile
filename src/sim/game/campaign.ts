// ISL-50: the campaign runner ("The Quiet Signal", design 7.2). Data-driven from CampaignMission records; no DOM.
// Life of a mission: offerable -> startDialogue (brief) -> choose ... -> brief ends = accepted (objective resolved to a
// seeded place) -> the objective is met through the hooks below -> startDialogue (debrief) -> debrief ends = done
// (reward, onComplete effects, act advance). `dialogue` missions run brief and debrief as one conversation.
// Every function returns plain data for the UI; the state lives in P.story (storyState.ts) and so in the save.
import { COMMODITY, FACTION, GALAXY_SEED, SHIP } from '../../content/tables';
import type { CampaignMission, CampaignObjective, DialogueNode, Effects } from '../../content/schema';
import type { SkillTrack } from '../../content/data/progression';
import { hashStr } from '../../core/util';
import { bus } from '../../core/events';
import { addXp } from '../progression';
import { P, addCargo, addCredits, adjustRep, cargoFree, logLine, removeCargo } from './state';
import { allSites, findSite, galaxy, Site } from './galaxy';
import { character, missionDef, rivalDef, story } from './storyContent';
import type { MissionStatus, ObjectiveProgress } from './storyState';
import { applyEffects, unmet, EffectReport } from './story';
import { byJumps, resolveSite, resolveSys } from './storyPlaces';
import { onChainFinished } from './chains';
import { rivalMemory } from './rivals';
import { systemOwner } from './war';

const campaign = (): CampaignMission[] => story().campaign;
export const missionStatus = (id: string): MissionStatus | undefined => P.story.missions[id];
const isDone = (id: string) => missionStatus(id) === 'done';
const orderDone = (act: number, order: number) => campaign().some(m => m.act === act && m.order === order && isDone(m.id));
const busId = (id: string) => `story:${id}`;

// ------------------------------------------------------------------ offers

/**
 * Why mission `m` cannot be offered now ('' when it can). In order: already done / running / failed for good; its act
 * not reached; an earlier order in its act not done; another mission at the same act and order (an alternative route)
 * taken; its `requires`; hold space for a consignment.
 */
export function offerBlock(m: CampaignMission): string {
  const st = missionStatus(m.id);
  if (st === 'done') return 'Completed';
  if (st === 'active') return 'In progress';
  if (st === 'failed' && m.noRetry) return 'Failed';
  if (m.act > Math.max(1, P.story.act)) return `Act ${m.act}`;
  for (const o of new Set(campaign().filter(x => x.act === m.act && x.order < m.order).map(x => x.order))) if (!orderDone(m.act, o)) return 'An earlier mission comes first';
  if (campaign().some(x => x !== m && x.act === m.act && x.order === m.order && (isDone(x.id) || missionStatus(x.id) === 'active'))) return 'Another route was taken';
  const u = unmet(m.requires, P); if (u.length) return `Needs ${u.join(', ')}`;
  if (m.objective.kind === 'deliver' && cargoFree() < m.objective.qty) return 'Not enough cargo space';
  return '';
}
/** Missions the player can start now, in campaign order. */
export const offerable = (): CampaignMission[] => sorted(campaign().filter(m => !offerBlock(m)));
const sorted = (ms: CampaignMission[]) => ms.slice().sort((a, b) => a.act - b.act || a.order - b.order);
export const activeMissions = (): CampaignMission[] => sorted(campaign().filter(m => missionStatus(m.id) === 'active'));

// ------------------------------------------------------------------ views

export interface SpeakerView { id: string; name: string; title: string; faction: string; portrait: number; oneLine: string; }
export function speakerView(id: string): SpeakerView {
  const c = character(id);
  return c ? { id, name: c.name, title: c.title, faction: c.faction, portrait: c.portrait, oneLine: c.oneLine } : { id, name: '', title: '', faction: '', portrait: -1, oneLine: '' };
}

export interface ObjectiveView {
  kind: CampaignObjective['kind']; text: string; sys: number; sysName: string; site: string | null; siteName: string;
  progress: number; need: number; met: boolean;
}
const need = (o: CampaignObjective): number => (o.kind === 'expedition' ? o.stages : o.kind === 'battle' ? o.waves : 1);
export function objectiveView(id: string): ObjectiveView | null {
  const m = missionDef(id); const pr = P.story.obj[id]; if (!m || !pr) return null;
  const o = m.objective; const g = galaxy(); const sysName = g[pr.sys]?.name ?? '';
  const site = pr.site ? findSite(pr.site)?.site : undefined; const where = site ? `${site.name}, ${sysName}` : sysName;
  const text = o.kind === 'dialogue' ? 'Hear them out.'
    : o.kind === 'deliver' ? `Deliver ${o.qty} t of ${COMMODITY[o.cargo]?.name ?? o.cargo} to ${where}.`
      : o.kind === 'go' ? `Go to ${where}.`
        : o.kind === 'bounty' ? `Find and destroy ${rivalDef(o.target)?.name ?? o.target} in ${sysName}.`
          : o.kind === 'escort' ? `Escort ${o.ships} ship${o.ships > 1 ? 's' : ''} through ${sysName}: drive off the raiders.`
            : o.kind === 'expedition' ? `Mount ${o.stages} expedition${o.stages > 1 ? 's' : ''} in ${sysName}.`
              : o.kind === 'blockade' ? `Run the blockade at ${sysName} and dock there.`
                : o.kind === 'board' ? `Disable the ${SHIP[o.ship]?.name ?? o.ship} in ${sysName} and board it.`
                  : `Hold ${sysName} through ${o.waves} wave${o.waves > 1 ? 's' : ''}.`;
  return { kind: o.kind, text, sys: pr.sys, sysName, site: pr.site, siteName: site?.name ?? '', progress: o.kind === 'escort' ? 0 : pr.n, need: need(o), met: pr.met };
}

export interface CampaignMissionView {
  id: string; act: number; order: number; title: string; summary: string; giver: SpeakerView;
  /** 'available' = offerable now; 'locked' = not yet (see `block`). */
  status: MissionStatus | 'available' | 'locked'; block: string;
  objective: ObjectiveView | null; reward: CampaignMission['reward'];
}
export function missionView(id: string): CampaignMissionView | null {
  const m = missionDef(id); if (!m) return null;
  const block = offerBlock(m); const st = missionStatus(m.id);
  const status = st === 'active' || st === 'done' || (st === 'failed' && m.noRetry) ? st : block ? 'locked' : 'available';
  return { id: m.id, act: m.act, order: m.order, title: m.title, summary: m.summary, giver: speakerView(m.giver), status, block, objective: objectiveView(m.id), reward: m.reward };
}
/** The campaign log: act, patron, ending, and every mission in the acts reached (later acts stay hidden). */
export function campaignView(): { act: number; patron: string | null; ending: string | null; missions: CampaignMissionView[] } {
  const s = P.story;
  return { act: s.act, patron: s.patron, ending: s.ending, missions: sorted(campaign().filter(m => m.act <= Math.max(1, s.act))).map(m => missionView(m.id)!) };
}

// ------------------------------------------------------------------ dialogue

export interface DialogueChoiceView { index: number; label: string; available: boolean; reason: string; }
export interface DialogueView {
  mission: string; phase: 'brief' | 'debrief'; node: string;
  speaker: SpeakerView; text: string; choices: DialogueChoiceView[];
}
const dialogueOf = (m: CampaignMission, phase: 'brief' | 'debrief') => (phase === 'brief' ? m.brief : m.debrief);
function nodeOf(): { m: CampaignMission; node: DialogueNode } | null {
  const t = P.story.talk; if (!t) return null;
  const m = missionDef(t.mission); const node = m && dialogueOf(m, t.phase).nodes.find(n => n.id === t.node);
  if (!m || !node) { P.story.talk = null; return null; }
  return { m, node };
}

/** The conversation on screen, or null. */
export function currentDialogue(): DialogueView | null {
  const x = nodeOf(); if (!x) return null; const t = P.story.talk!;
  return {
    mission: t.mission, phase: t.phase, node: x.node.id, speaker: speakerView(x.node.speaker), text: x.node.text,
    choices: x.node.choices.map((c, index) => { const u = unmet(c.requires, P); return { index, label: c.label, available: !u.length, reason: u.length ? `Needs ${u.join(', ')}` : '' }; }),
  };
}

/**
 * Opens mission `id`'s conversation: the brief when it is offerable, the debrief when it is active and its objective
 * is met. Resumes a conversation already open on the same mission. Returns null when neither applies.
 */
export function startDialogue(id: string): DialogueView | null {
  const m = missionDef(id); if (!m) return null;
  if (P.story.talk?.mission === id) return currentDialogue();
  const st = missionStatus(id);
  let phase: 'brief' | 'debrief';
  if (st === 'active') { if (!P.story.obj[id]?.met) return null; phase = 'debrief'; }
  else { if (offerBlock(m)) return null; phase = 'brief'; P.story.missions[id] = 'offered'; bus.emit('missionUpdated', { id: busId(id), state: 'offered' }); }
  P.story.talk = { mission: id, phase, node: dialogueOf(m, phase).start };
  return currentDialogue();
}

/** Applies a dialogue choice's effects (exported for the UI contract: the same rules as every other Effects). */
export const applyNodeEffects = (fx: Effects | undefined): EffectReport => applyEffects(fx);

export interface DialogueStep {
  /** The next node, or null when the conversation ended. */
  view: DialogueView | null;
  effects: EffectReport | null;
  accepted: boolean; completed: CompletionReport | null;
  /** Set when the choice could not be taken (and nothing changed). */
  error: string;
}

/** Takes choice `index` on the open conversation. Ending a brief accepts the mission; ending a debrief completes it. */
export function choose(index: number): DialogueStep {
  const none: DialogueStep = { view: currentDialogue(), effects: null, accepted: false, completed: null, error: '' };
  const x = nodeOf(); if (!x) return { ...none, error: 'No conversation is open.' };
  const c = x.node.choices[index]; if (!c) return { ...none, error: 'No such choice.' };
  const u = unmet(c.requires, P); if (u.length) return { ...none, error: `Needs ${u.join(', ')}` };
  const t = P.story.talk!; const m = x.m;
  const effects = applyNodeEffects(c.effects);
  if (c.next) { t.node = c.next; return { view: currentDialogue(), effects, accepted: false, completed: null, error: '' }; }
  P.story.talk = null;
  if (t.phase === 'debrief') return { view: null, effects, accepted: false, completed: complete(m), error: '' };
  accept(m);
  if (P.story.obj[m.id]?.met && m.objective.kind === 'dialogue') {
    P.story.talk = { mission: m.id, phase: 'debrief', node: m.debrief.start };
    const view = currentDialogue();
    if (view) return { view, effects, accepted: true, completed: null, error: '' };
    return { view: null, effects, accepted: true, completed: complete(m), error: '' };
  }
  return { view: null, effects, accepted: true, completed: null, error: '' };
}

// ------------------------------------------------------------------ accept, complete, abandon

/** Where the objective of `m` happens, resolved from the player's current system and the galaxy seed. */
function resolveObjective(m: CampaignMission): ObjectiveProgress {
  const o = m.objective; const seed = hashStr(`${GALAXY_SEED}|${m.id}`); const giver = character(m.giver)?.faction;
  if (o.kind === 'dialogue') return { sys: P.sys, site: null, n: 0, met: true };
  if (o.kind === 'deliver' || o.kind === 'go') { const r = resolveSite(o.to, P.sys, giver); return { sys: r.sys, site: r.site || null, n: 0, met: false }; }
  let sys = resolveSys(o.sys, P.sys, seed);
  // A blockade is run by docking inside it, so it needs a system with somewhere to dock.
  if (o.kind === 'blockade' && !allSites(sys).length) sys = byJumps(sys).find(x => allSites(x.id).length)?.id ?? sys;
  // A bounty on a rival who is already dead (killed in an earlier encounter) is met on the spot: no dead end.
  const met = o.kind === 'bounty' && !!rivalDef(o.target) && rivalMemory(o.target).killed;
  return { sys, site: null, n: 0, met };
}

function accept(m: CampaignMission): void {
  const s = P.story;
  s.missions[m.id] = 'active';
  if (s.act < m.act) s.act = m.act;
  s.obj[m.id] = resolveObjective(m);
  if (m.objective.kind === 'deliver') addCargo(m.objective.cargo, m.objective.qty);
  bus.emit('missionUpdated', { id: busId(m.id), state: 'accepted' });
  logLine(`Took on "${m.title}"`);
}

const TRACK: Record<CampaignObjective['kind'], SkillTrack> = {
  dialogue: 'exploration', go: 'exploration', expedition: 'exploration', deliver: 'trade',
  bounty: 'combat', escort: 'combat', blockade: 'combat', board: 'combat', battle: 'combat',
};
export interface CompletionReport { mission: string; credits: number; rep: Record<string, number>; xp: number; effects: EffectReport; act: number; ending: string | null; }

function complete(m: CampaignMission): CompletionReport {
  const s = P.story;
  addCredits(m.reward.credits);
  for (const [f, d] of Object.entries(m.reward.rep ?? {})) if (FACTION[f]) adjustRep(f, d);
  if (m.reward.xp) addXp(P, TRACK[m.objective.kind], m.reward.xp);
  s.missions[m.id] = 'done'; delete s.obj[m.id];
  const effects = applyEffects(m.onComplete);
  advanceAct();
  bus.emit('missionUpdated', { id: busId(m.id), state: 'complete' });
  logLine(`Completed "${m.title}"`);
  return { mission: m.id, credits: m.reward.credits, rep: { ...(m.reward.rep ?? {}) }, xp: m.reward.xp ?? 0, effects, act: s.act, ending: s.ending };
}

/** Moves to the next act once every order of the current act has a completed mission (and a next act exists). */
export function advanceAct(): number {
  const s = P.story;
  while (s.act >= 1 && s.act < 3) {
    const a = s.act; const orders = new Set(campaign().filter(m => m.act === a).map(m => m.order));
    if (!orders.size || ![...orders].every(o => orderDone(a, o)) || !campaign().some(m => m.act === a + 1)) break;
    s.act = (a + 1) as 2 | 3;
  }
  return s.act;
}

/** Gives up on an active mission (or one dying aborted). It can be offered again unless the mission is `noRetry`. */
export function abandon(id: string): boolean {
  const m = missionDef(id); if (!m || missionStatus(id) !== 'active') return false;
  P.story.missions[id] = 'failed'; delete P.story.obj[id];
  if (P.story.talk?.mission === id) P.story.talk = null;
  bus.emit('missionUpdated', { id: busId(id), state: 'failed' });
  logLine(`Gave up "${m.title}"`);
  return true;
}
/** The player died: every running campaign mission fails (design: failing by dying is allowed). */
export function failActive(): string[] { const ids = activeMissions().map(m => m.id); for (const id of ids) abandon(id); return ids; }

// ------------------------------------------------------------------ objective hooks

function met(m: CampaignMission, msgs: string[]): void {
  const pr = P.story.obj[m.id]; if (!pr || pr.met) return;
  pr.met = true;
  msgs.push(`Objective complete: ${m.title}. Report to ${speakerView(m.giver).name || 'your contact'}.`);
}

/** Arrival at a site (missions.arriveAt calls this): deliveries, `go` and blockade runs. Returns messages. */
export function campaignArrive(site: Site): string[] {
  const msgs: string[] = [];
  for (const m of activeMissions()) {
    const pr = P.story.obj[m.id]; const o = m.objective; if (!pr || pr.met) continue;
    if (o.kind === 'deliver' && site.id === pr.site && (P.cargo[o.cargo] || 0) >= o.qty) { removeCargo(o.cargo, o.qty); met(m, msgs); }
    else if (o.kind === 'go' && (site.id === pr.site || (!pr.site && site.sysId === pr.sys))) met(m, msgs);
    else if (o.kind === 'blockade' && site.sysId === pr.sys) met(m, msgs);
  }
  return msgs;
}

const expeditionDone = (o: Extract<CampaignObjective, { kind: 'expedition' }>, pr: ObjectiveProgress) => pr.n >= o.stages && (!o.chain || P.story.seen.includes(o.chain));
/** The chain an active expedition objective wants run in `sysId`, if any (pass it to chains.nextChain as `prefer`). */
export function expeditionChain(sysId: number): string | null {
  for (const m of activeMissions()) { const o = m.objective; const pr = P.story.obj[m.id]; if (o.kind === 'expedition' && o.chain && pr && !pr.met && pr.sys === sysId && !P.story.seen.includes(o.chain)) return o.chain; }
  return null;
}
/** One expedition run in `sysId` (the explore action). Returns messages. */
export function campaignExpedition(sysId: number): string[] {
  const msgs: string[] = [];
  for (const m of activeMissions()) {
    const o = m.objective; const pr = P.story.obj[m.id];
    if (o.kind !== 'expedition' || !pr || pr.met || pr.sys !== sysId) continue;
    pr.n++; if (expeditionDone(o, pr)) met(m, msgs);
  }
  return msgs;
}
function chainDone(chainId: string): void {
  const msgs: string[] = [];
  for (const m of activeMissions()) { const o = m.objective; const pr = P.story.obj[m.id]; if (o.kind === 'expedition' && o.chain === chainId && pr && !pr.met && expeditionDone(o, pr)) met(m, msgs); }
}
onChainFinished(chainDone);

export type StoryShipEvent = 'targetDown' | 'boarded' | 'waveCleared' | 'convoyLost' | 'escortDone';
/** In-space progress reported by the arena (arenaStory.ts). Returns messages. */
export function storyEvent(id: string, ev: StoryShipEvent): string[] {
  const m = missionDef(id); const pr = P.story.obj[id]; const msgs: string[] = [];
  if (!m || !pr || pr.met || missionStatus(id) !== 'active') return msgs;
  const o = m.objective;
  if (o.kind === 'bounty' && ev === 'targetDown') met(m, msgs);
  else if (o.kind === 'board' && ev === 'boarded') met(m, msgs);
  else if (o.kind === 'escort' && ev === 'escortDone') met(m, msgs);
  else if (o.kind === 'battle' && ev === 'waveCleared') { pr.n++; if (pr.n >= o.waves) met(m, msgs); }
  else if (o.kind === 'escort' && ev === 'convoyLost') { pr.n++; if (pr.n >= o.ships) { abandon(id); msgs.push(`Mission failed: the convoy for "${m.title}" was destroyed.`); } }
  return msgs;
}

export type StoryRole = 'target' | 'board' | 'escort' | 'raider' | 'blockade' | 'wave';
/** A group of ships the arena should put in the system for a campaign objective. */
export interface StorySpawn { mission: string; role: StoryRole; faction: string; count: number; ship?: string; name?: string; rival?: string; wave?: number; }

const pirateFaction = () => (FACTION.ashen ? 'ashen' : 'redwake');
/** Ships the active campaign missions need in `sysId` (arena load and each new battle wave). */
export function storySpawns(sysId: number): StorySpawn[] {
  const out: StorySpawn[] = [];
  for (const m of activeMissions()) {
    const o = m.objective; const pr = P.story.obj[m.id];
    if (!pr || pr.met || pr.sys !== sysId) continue;
    const giver = character(m.giver)?.faction; const owner = systemOwner(sysId);
    if (o.kind === 'bounty') {
      const r = rivalDef(o.target);
      if (r) { if (!rivalMemory(r.id).killed) out.push({ mission: m.id, role: 'target', faction: r.faction, count: 1, ship: r.ship, name: r.name, rival: r.id }); }
      else out.push({ mission: m.id, role: 'target', faction: 'redwake', count: 1, ship: o.ship, name: o.target });
    } else if (o.kind === 'escort') {
      out.push({ mission: m.id, role: 'escort', faction: giver && FACTION[giver] ? giver : 'independent', count: Math.max(1, o.ships - pr.n), name: 'Convoy' });
      out.push({ mission: m.id, role: 'raider', faction: 'redwake', count: o.ships + 1, name: 'Raider' });
    } else if (o.kind === 'blockade') {
      out.push({ mission: m.id, role: 'blockade', faction: FACTION[owner] && !FACTION[owner].pirate ? owner : 'hegemony', count: 3, name: 'Blockade' });
    } else if (o.kind === 'board') {
      out.push({ mission: m.id, role: 'board', faction: 'redwake', count: 1, ship: o.ship, name: 'Prize' });
    } else if (o.kind === 'battle') {
      out.push({ mission: m.id, role: 'wave', faction: pirateFaction(), count: 2 + pr.n, wave: pr.n, name: `Wave ${pr.n + 1}` });
    }
  }
  return out;
}
