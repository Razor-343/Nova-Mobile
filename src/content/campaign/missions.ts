import type { CampaignMission } from '../schema';
import { ACT1 } from './act1';
import { ACT2 } from './act2';
import { ACT3 } from './act3';

/** The campaign, "The Quiet Signal": three acts, 28 missions (docs/story/REGISTRY.md). */
export const CAMPAIGN: CampaignMission[] = [...ACT1, ...ACT2, ...ACT3];
