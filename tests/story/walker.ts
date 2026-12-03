// ISL-50 win-ability proof: walks the campaign data through the real runner, from a new game to an ending flag.
// Decisions (which offered mission, which dialogue choice) are searched depth-first with save snapshots, so a branch
// that strands the player (a flag never set, a rep ceiling that locks a requirement) is backtracked and, if no branch
// works, reported with the deepest dead end. Objectives are met through the engine hooks the game uses (arrival,
// expedition runs, chain choices, arena story events); rep, rank and credit gates are met by "grinding" the sandbox.
import type { CampaignMission, CampaignObjective, Ending, Requires } from '../../src/content/schema';
import { P, newPlayer, setPlayer, adjustRep, addCredits, Player } from '../../src/sim/game/state';
import type { Layout } from '../../src/sim/game/layout';
import * as C from '../../src/sim/game/campaign';
import { expeditionPlaces } from '../../src/sim/game/campaign';
import { missionDef, story } from '../../src/sim/game/storyContent';
import { allSites, findSite } from '../../src/sim/game/galaxy';
import { chooseChain, chainView, chainWhere } from '../../src/sim/game/chains';
import { exploreWhere, startExpedition } from '../../src/sim/game/expedition';
import { noteRivalEvent } from '../../src/sim/game/rivals';
import { meets } from '../../src/sim/game/story';
import { addXp, rankOf, totalXp, xpForRank } from '../../src/sim/progression';

export interface WalkResult { ok: boolean; ending: Ending | null; path: string[]; reason: string; decisions: number; player: Player; }

/** Every system the walk travelled to, in order (ISL-145: the campaign route is walked over the gate network from this). */
export const travelLog: number[] = [];

const GRIND = (r: Requires): Requires => { const { rep: _r, rank: _k, credits: _c, ...rest } = r; return rest; };

/** Meets rep / rank / credit clauses the way a player would by playing the sandbox. */
function grind(r: Requires): void {
  for (const [f, v] of Object.entries(r.rep ?? {})) if ((P.rep[f] ?? 0) < v) adjustRep(f, v - (P.rep[f] ?? 0) + 0.5);
  if (r.rank !== undefined && rankOf(P) < r.rank) addXp(P, 'combat', xpForRank(r.rank) - totalXp(P) + 1);
  if (r.credits !== undefined && P.credits < r.credits) addCredits(r.credits - P.credits);
}

/** Meets the objective of active mission `m` through the engine hooks. */
function satisfy(m: CampaignMission): void {
  const pr = P.story.obj[m.id]; const o = m.objective; if (!pr) return;
  const arrive = (siteId: string | null) => {
    P.sys = pr.sys; travelLog.push(pr.sys);
    const site = (siteId && findSite(siteId)?.site) || allSites(pr.sys)[0];
    if (site) C.campaignArrive(site);
  };
  if (o.kind === 'deliver') { P.cargo[o.cargo] = Math.max(P.cargo[o.cargo] ?? 0, o.qty); arrive(pr.site); }
  else if (o.kind === 'go' || o.kind === 'blockade') arrive(pr.site);
  else if (o.kind === 'bounty') { if (story().rivals.some(r => r.id === o.target)) noteRivalEvent(o.target, 'killed', pr.sys); C.storyEvent(m.id, 'targetDown'); }
  else if (o.kind === 'escort') C.storyEvent(m.id, 'escortDone');
  else if (o.kind === 'board') C.storyEvent(m.id, 'boarded');
  else if (o.kind === 'battle') for (let i = pr.n; i < o.waves; i++) C.storyEvent(m.id, 'waveCleared');
  else if (o.kind === 'expedition') runExpedition(m, pr);
}

/**
 * Mounts the expedition the way a player does: travel to the objective's system, pick a place there that fits the chain
 * (a derelict hull or a ruin, from the same list the map uses), start it through `startExpedition` (the function the
 * explore button calls) and take the chain's choices one at a time. Nothing here reaches into the chain or the counter.
 */
function runExpedition(m: CampaignMission, pr: { sys: number; site: string | null }): void {
  const o = m.objective as Extract<CampaignObjective, { kind: 'expedition' }>;
  P.sys = pr.sys; travelLog.push(pr.sys);
  const place = expeditionPlaces(pr.sys, o.chain ? chainWhere(o.chain) : 'any')[0]; if (!place) return;
  const cv0 = startExpedition(exploreWhere(place.kind === 'derelict' ? 'derelict' : 'planet', place.kind));
  if (!cv0) return;
  for (let g = 0; g < 50 && chainView(cv0.chain); g++) {
    const c = chainView(cv0.chain)!.choices.find(x => x.available); if (!c) break;
    if (!chooseChain(cv0.chain, c.index)) break;
  }
}

const sets = (m: CampaignMission): Ending | undefined => m.onComplete?.ending;
const conflicts = (m: CampaignMission, target: Ending) => (sets(m) && sets(m) !== target) || (m.requires.ending && m.requires.ending !== target);

/** Missions worth trying next, the target ending's own missions first. */
function candidates(target: Ending): CampaignMission[] {
  const out = story().campaign.filter(m => {
    const st = C.missionStatus(m.id); if (st === 'done' || st === 'active' || conflicts(m, target)) return false;
    if (!C.offerBlock(m)) return true;
    // Blocked only by rep / rank / credits: playing the sandbox fixes that.
    return !C.offerBlock({ ...m, requires: GRIND(m.requires) }) && meets(GRIND(m.requires), P);
  });
  return out.sort((a, b) => Number(sets(b) === target) - Number(sets(a) === target) || a.act - b.act || a.order - b.order);
}

/** `layout` 'real' walks a game started on the real star-system layout (ISL-63), as the game's New Game does. */
export function walkCampaign(target: Ending, startSys = 0, maxDecisions = 5000, layout: Layout = 'legacy'): WalkResult {
  newPlayer('Walker', startSys, layout); travelLog.length = 0; travelLog.push(startSys);
  const path: string[] = []; let reason = ''; let decisions = 0; let deepest = -1;
  const snap = () => ({ p: JSON.stringify(P), n: path.length });
  const restore = (s: { p: string; n: number }) => { setPlayer(JSON.parse(s.p)); path.length = s.n; };
  const fail = (why: string) => { if (path.length > deepest) { deepest = path.length; reason = `${why} (after ${path.join(' > ') || 'start'})`; } return false; };

  const take = (m: CampaignMission): boolean => {
    if (C.offerBlock(m)) grind(m.requires);
    if (C.offerBlock(m)) return fail(`${m.id} still blocked after grinding: ${C.offerBlock(m)}`);
    path.push(m.id);
    return !!C.startDialogue(m.id) || fail(`${m.id}: startDialogue returned null`);
  };

  const rec = (): boolean => {
    for (let guard = 0; guard < 2000; guard++) {
      if (++decisions > maxDecisions) return fail('decision budget exhausted');
      if (P.story.ending) return P.story.ending === target || fail(`reached ending '${P.story.ending}'`);
      const talk = C.currentDialogue();
      if (talk) {
        const node = missionDef(talk.mission)![talk.phase].nodes.find(n => n.id === talk.node)!;
        const opts = talk.choices.filter(c => c.available && !(node.choices[c.index].effects?.ending && node.choices[c.index].effects!.ending !== target))
          .sort((a, b) => Number(node.choices[b.index].effects?.ending === target) - Number(node.choices[a.index].effects?.ending === target));
        if (!opts.length) return fail(`dialogue ${talk.mission}/${talk.node} has no usable choice`);
        if (opts.length === 1) { path.push(`${talk.node}:${opts[0].index}`); C.choose(opts[0].index); continue; }
        const s = snap();
        for (const c of opts) { restore(s); path.push(`${talk.node}:${c.index}`); C.choose(c.index); if (rec()) return true; }
        return false;
      }
      const ready = C.activeMissions().find(m => P.story.obj[m.id]?.met);
      if (ready) { if (!C.startDialogue(ready.id)) return fail(`debrief of ${ready.id} would not open`); continue; }
      const active = C.activeMissions()[0];
      if (active) {
        satisfy(active);
        if (C.missionStatus(active.id) === 'active' && !P.story.obj[active.id]?.met) return fail(`objective of ${active.id} (${active.objective.kind}) could not be met`);
        continue;
      }
      const cands = candidates(target);
      if (!cands.length) return fail(`dead end: nothing offerable in act ${P.story.act}`);
      if (cands.length === 1) { if (!take(cands[0])) return false; continue; }
      const s = snap();
      for (const m of cands) { restore(s); if (take(m) && rec()) return true; }
      return false;
    }
    return fail('loop guard');
  };

  const ok = rec();
  return { ok, ending: P.story.ending, path: path.slice(), reason: ok ? '' : reason, decisions, player: P };
}
