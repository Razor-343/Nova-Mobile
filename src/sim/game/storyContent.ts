// ISL-50: the story tables the engine reads. Defaults to the authored pack; tests and mods swap in their own with
// setStoryContent(), so the runner, rivals, chains and codex never name a content module directly.
import { CAMPAIGN, CHARACTERS, CODEX, RIVALS, CHAIN_TEMPLATES, GALAXY_SEED, expandChains } from '../../content';
import { CHAINS } from '../../content/events';
import type { CampaignMission, Character, ChainTemplate, CodexEntry, EventChain, RivalDef } from '../../content/schema';

export interface StoryContent {
  campaign: CampaignMission[]; characters: Character[]; codex: CodexEntry[]; rivals: RivalDef[];
  chains: EventChain[]; chainTemplates: ChainTemplate[];
}

const AUTHORED: StoryContent = { campaign: CAMPAIGN, characters: CHARACTERS, codex: CODEX, rivals: RIVALS, chains: CHAINS, chainTemplates: CHAIN_TEMPLATES };
let current: StoryContent = AUTHORED;
let generated: EventChain[] | null = null;
let missionById: Map<string, CampaignMission> | null = null;

export const story = (): StoryContent => current;
/** Replaces some or all of the story tables (tests, mods). Pass nothing to restore the authored pack. */
export function setStoryContent(c?: Partial<StoryContent>): void {
  current = c ? { ...AUTHORED, ...c } : AUTHORED; generated = null; missionById = null;
}

/** Variants of the chain templates from the galaxy seed (stable ids `tplId~n`), after the authored chains. */
export function generatedChains(): EventChain[] { return generated ??= expandChains(current.chainTemplates, GALAXY_SEED); }
/** Every chain the runtime may offer, authored first. */
export const allChains = (): EventChain[] => [...current.chains, ...generatedChains()];

export function missionDef(id: string): CampaignMission | undefined {
  missionById ??= new Map(current.campaign.map(m => [m.id, m]));
  return missionById.get(id);
}
export const character = (id: string): Character | undefined => current.characters.find(c => c.id === id);
export const rivalDef = (id: string): RivalDef | undefined => current.rivals.find(r => r.id === id);

/** Codex ids a new pilot knows from the start. */
export const startCodex = (): string[] => current.codex.filter(e => e.unlock.by === 'start').map(e => e.id);
