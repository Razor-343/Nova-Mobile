// Career bot simulation: tuning knobs of the harness itself (ISL-153, Addendum E12). None of these are game numbers: the game's own
// numbers stay in src/content. They say how long the bots play, how the report slices a run, and which target bands the report prints
// beside the measured income. The bands are REPORT-ONLY today; E12 sets them and turns `enforce` on.
import type { GalaxySize } from '../../src/sim/game/galaxyScale';

export type Career = 'trader' | 'miner' | 'explorer' | 'hunter' | 'hauler' | 'industrialist';
export const CAREERS: readonly Career[] = ['trader', 'miner', 'explorer', 'hunter', 'hauler', 'industrialist'];
export type Stage = 'early' | 'mid' | 'late';
export const STAGES: readonly Stage[] = ['early', 'mid', 'late'];

export const CAREER_SIM = {
  /** Play time of one run, in hours (the 10.1 curve runs to 30 h; 12 h reaches the late stage and keeps a full report cheap). */
  hours: 12,
  /** Stages are hour ranges of a run. Income per game hour is the wealth gained in the range divided by its length. */
  stages: { early: [0, 2], mid: [2, 6], late: [6, 12] } as Record<Stage, [number, number]>,
  /** Systems a run may start from per galaxy size: the home system, plus sampled ones (a seeded walk away from home). */
  starts: 2,
  /** Sampled starts walk between this many and this many jumps from home. */
  startWalk: [6, 24] as [number, number],
  /** An action paying more than this multiple of its career's gross hourly income (credits paid out per hour in the stage it falls in) is an outlier. */
  outlierShare: 2,
  /** Action labels that bank survey data rather than pay credits; the sale that turns them into credits is its own action, so they are left out of gross income. */
  bankedLabels: ['survey', 'investigate'],
  /** Actions below this many credits never count as outliers (a 3 cr payout in a 1 cr/h stage is noise, not a bug). */
  outlierFloor: 2000,
  /** Largest payouts listed per career in the report. */
  topActions: 3,

  /** Abstractions the new careers need (the three old ones use BALANCE in src/content/data/world.ts). */
  explorer: {
    surveyDays: 0.5,       // flight to a body and the scan, per body
    investigateDays: 1,    // flying to a contact and working it
    range: 3,              // jumps it will travel for the next unsurveyed system
    cartoRange: 4,         // jumps it will travel to a cartographers' guild to sell
    sellAt: 1500,          // data it carries before it looks for a guild
  },
  hauler: { holdShare: 0.9, maxContracts: 6, range: 3 },
  industrialist: {
    wallMsPerHour: 3_600_000,  // a job's real milliseconds per game hour played (the live game runs jobs on the wall clock)
    maxBatch: 8,               // jobs queued per round (JOB_RULES.queueMax)
  },
  /** Hulls the careers without a BALANCE ladder climb. */
  ladders: {
    explorer: ['skiff', 'wayfinder', 'solace', 'horizon', 'grandtour'],
    hauler: ['skiff', 'mule', 'drover', 'colossus', 'brimstone'],
    industrialist: ['skiff', 'mule', 'drover', 'colossus'],
  } as Record<string, string[]>,
};

/** A target band for a career's income per game hour (credits) at a stage. */
export interface Band { lo: number; hi: number }
/**
 * Target bands per career and stage. EMPTY on purpose: E12 sets them. With a band present the report prints "in/below/above";
 * with `enforce` true the CLI exits non-zero and the test fails on a miss. Both stay off until E12.
 */
export const TARGET_BANDS: Partial<Record<Career, Partial<Record<Stage, Band>>>> = {};
export const ENFORCE_BANDS = false;

export const REPORT_SIZES: readonly GalaxySize[] = [180, 600, 2000, 10000, 100000, 1000000];
