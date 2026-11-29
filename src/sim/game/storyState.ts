// ISL-50 (M5) story state: the plain-data slice of the Player the campaign, rivals, chains and codex keep in the save.
// Types, defaults and the patron rep ceiling only, with no imports from the rest of sim/game, so state.ts can read it
// without a cycle. Behaviour lives in story.ts (conditions/effects), campaign.ts, rivals.ts, chains.ts and codex.ts.
import { PATRON_FACTIONS } from '../../content/schema';
import type { Ending, RivalMemory } from '../../content/schema';

export type MissionStatus = 'offered' | 'active' | 'done' | 'failed';
export const MISSION_STATUSES: readonly MissionStatus[] = ['offered', 'active', 'done', 'failed'];

/** An event chain in progress: the step the player is on and the seed its outcome rolls come from. */
export interface ChainProgress { step: string; seed: number; }

/** Runtime of an accepted campaign mission's objective: where it resolved to, the counter it needs and whether it is met. */
export interface ObjectiveProgress {
  sys: number; site: string | null;
  /** Kind-specific counter: expedition stages run, battle waves cleared, convoy ships lost. */
  n: number;
  met: boolean;
}

/** The conversation on screen, saved so a reload resumes it instead of replaying (and re-applying) earlier choices. */
export interface TalkState { mission: string; phase: 'brief' | 'debrief'; node: string; }

export interface StoryState {
  flags: string[];
  /** 0 = campaign not begun; otherwise the highest act reached. */
  act: 0 | 1 | 2 | 3;
  patron: string | null;
  ending: Ending | null;
  missions: Record<string, MissionStatus>;
  codex: string[];
  rivals: Record<string, RivalMemory>;
  chains: Record<string, ChainProgress>;
  /** Chain ids the player has finished; never offered again. */
  seen: string[];
  /** Per active campaign mission (not in the ISL-50 field list: an engine detail, see docs/ARCHITECTURE.md). */
  obj: Record<string, ObjectiveProgress>;
  talk: TalkState | null;
}

export const storyDefaults = (): StoryState => ({
  flags: [], act: 0, patron: null, ending: null, missions: {}, codex: [], rivals: {}, chains: {}, seen: [], obj: {}, talk: null,
});

export const emptyRivalMemory = (): RivalMemory => ({ met: 0, spared: 0, fled: 0, robbed: 0, helped: 0, insulted: 0, killed: false, lastSys: -1, lastDay: 0, grudge: 0 });

/** Highest standing the passed-over patrons can reach while Act II runs (design 7.2: the choice locks them against you). */
export const PATRON_CEILING = 10;

/** Reputation ceiling for `faction` under the story state (100 when nothing caps it). */
export function repCeiling(story: StoryState | undefined, faction: string): number {
  if (!story?.patron || story.act > 2 || faction === story.patron || !PATRON_FACTIONS.includes(faction)) return 100;
  return PATRON_CEILING;
}
