// The job engine (ISL-66, Addendum D3): the timing of industry jobs on the real clock. Pure data in, pure data out: no player state,
// no content tables, no DOM. One engine serves ships and stations; src/sim/game/jobs.ts supplies each host's limits and applies inputs
// and outputs. Jobs finish by wall time, not by ticks, so a job that ends while the app is closed is simply done the next time anyone
// looks (`settle`), and the next job in the queue is found to have started at the moment its predecessor ended.
//
// Multiplayer-readiness (D5): time is a number the caller passes in (the galaxy clock's wall source), settling is a pure function of
// (queue, limits, now), and all state is plain JSON.

export type JobState = 'queued' | 'running' | 'done';

/** One job on one host. `start` and `end` are wall-clock milliseconds, 0 while queued. */
export interface JobEntry {
  id: string; recipe: string;
  /** The recipe's kind (refine, fabricate, ...): a host can limit how many of each kind run at once. */
  kind: string;
  /** Host key: `ship:flag`, `ship:<owned ship id>` or `base:<holding id>`. */
  host: string;
  state: JobState;
  start: number; end: number;
  /** Real duration after the crew bonus, fixed when the job is queued. */
  ms: number;
  /** Power drawn while running. */
  power: number;
  /** The crew member (training) or the commodity (brokerage) the player picked. */
  target?: string;
  /** What the job took when it was queued, handed back if it is cancelled. */
  paid: { cargo: Record<string, number>; items: Record<string, number>; data: number; credits: number };
}

/** The persistent job state: every host's queue lives in one list, in queue order. */
export interface JobsState {
  list: JobEntry[];
  /** Fabricated items held by the player (content/jobs.ts JOB_ITEMS). */
  stock: Record<string, number>;
  /** Recipe ids unlocked by research. */
  known: string[];
  nextId: number;
  /** Jobs collected since the game began (for the log and tests). */
  collected: number;
}
export const jobsDefaults = (): JobsState => ({ list: [], stock: {}, known: [], nextId: 1, collected: 0 });

/** What a host can run at once: `run` jobs (bays and crew, whichever is fewer) drawing at most `power` between them. */
export interface JobLimits { run: number; power: number; /** Bays per kind of job: at most this many of a kind run at once (a kind not listed is limited by `run` alone). */ kinds?: Record<string, number> }

export const emptyPaid = (): JobEntry['paid'] => ({ cargo: {}, items: {}, data: 0, credits: 0 });

/**
 * Brings one host's entries up to `now`. Entries are in queue order. A running job whose end has passed becomes done; each time one
 * ends, queued jobs start at that moment (in order, while a bay and power are free), so a chain of jobs that all finished
 * while the app was closed is settled exactly as if it had been watched. Returns the number of jobs that finished.
 */
export function settle(entries: JobEntry[], limits: JobLimits, now: number): number {
  let finished = 0;
  const running = () => entries.filter(e => e.state === 'running');
  /** Starts queued jobs at time `t` while limits allow. Jobs are strictly in order: a job that does not fit holds back those behind it. */
  const fill = (t: number): void => {
    for (const e of entries) {
      if (e.state !== 'queued') continue;
      const r = running();
      if (r.length >= limits.run || r.reduce((n, x) => n + x.power, 0) + e.power > limits.power) return;
      if (limits.kinds && r.filter(x => x.kind === e.kind).length >= (limits.kinds[e.kind] ?? limits.run)) continue; // its own bays are busy: a different kind may still start
      e.state = 'running'; e.start = t; e.end = t + e.ms;
    }
  };
  for (;;) {
    let next: JobEntry | null = null;
    for (const e of running()) if (e.end <= now && (!next || e.end < next.end)) next = e;
    if (!next) break;
    next.state = 'done'; finished++;
    fill(next.end);
  }
  fill(now);
  return finished;
}

/** Milliseconds left on a running job (0 once its end has passed), or its whole length while queued. */
export const msLeft = (e: JobEntry, now: number): number => e.state === 'done' ? 0 : e.state === 'queued' ? e.ms : Math.max(0, e.end - now);
/** Progress 0..1 of a job (queued 0, done 1). */
export const progressOf = (e: JobEntry, now: number): number => e.state === 'done' ? 1 : e.state === 'queued' ? 0 : Math.min(1, Math.max(0, (now - e.start) / e.ms));

/** Duration of a job after the crew bonus: `bonus` is the fraction of extra speed (0.5 = a third shorter). Never below a real minute. */
export const jobMs = (base: number, bonus: number): number => Math.max(60_000, Math.round(base / (1 + Math.max(0, bonus))));
