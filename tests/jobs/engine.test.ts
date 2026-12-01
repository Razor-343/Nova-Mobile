// ISL-66: the job engine's timing (sim/jobs.ts). Pure data: no player, no content.
import { describe, it, expect } from 'vitest';
import { JobEntry, emptyPaid, jobMs, msLeft, progressOf, settle } from '../../src/sim/jobs';

const MIN = 60_000;
const job = (id: string, ms: number, power = 1): JobEntry => ({ id, recipe: 'x', kind: 'k', host: 'ship:flag', state: 'queued', start: 0, end: 0, ms, power, paid: emptyPaid() });
const T0 = 1_000_000;

describe('settle', () => {
  it('starts a queued job at once when a bay is free and ends it by wall time', () => {
    const q = [job('a', 10 * MIN)];
    expect(settle(q, { run: 1, power: 5 }, T0)).toBe(0);
    expect(q[0]).toMatchObject({ state: 'running', start: T0, end: T0 + 10 * MIN });
    expect(progressOf(q[0], T0 + 5 * MIN)).toBeCloseTo(0.5); expect(msLeft(q[0], T0 + 4 * MIN)).toBe(6 * MIN);
    expect(settle(q, { run: 1, power: 5 }, T0 + 9 * MIN)).toBe(0); expect(q[0].state).toBe('running');
    expect(settle(q, { run: 1, power: 5 }, T0 + 10 * MIN)).toBe(1); expect(q[0].state).toBe('done');
  });
  it('a chain that finished while the app was closed is settled as if it had been watched', () => {
    const q = [job('a', 10 * MIN), job('b', 20 * MIN), job('c', 30 * MIN)];
    settle(q, { run: 1, power: 5 }, T0);
    // closed for ten hours: all three ended, each one started the moment the one before ended
    expect(settle(q, { run: 1, power: 5 }, T0 + 600 * MIN)).toBe(3);
    expect(q.map(e => e.state)).toEqual(['done', 'done', 'done']);
    expect(q[1].start).toBe(q[0].end); expect(q[2].start).toBe(q[1].end); expect(q[2].end).toBe(T0 + 60 * MIN);
  });
  it('a gap in the middle of a chain leaves the right job running with the right time left', () => {
    const q = [job('a', 10 * MIN), job('b', 20 * MIN), job('c', 30 * MIN)];
    settle(q, { run: 1, power: 5 }, T0);
    const now = T0 + 45 * MIN; expect(settle(q, { run: 1, power: 5 }, now)).toBe(2);
    expect(q[2]).toMatchObject({ state: 'running', start: T0 + 30 * MIN }); expect(msLeft(q[2], now)).toBe(15 * MIN);
  });
  it('the number of bays limits how many run at once', () => {
    const q = [job('a', 10 * MIN), job('b', 10 * MIN), job('c', 10 * MIN)];
    settle(q, { run: 2, power: 9 }, T0);
    expect(q.map(e => e.state)).toEqual(['running', 'running', 'queued']);
    settle(q, { run: 2, power: 9 }, T0 + 10 * MIN); expect(q[2]).toMatchObject({ state: 'running', start: T0 + 10 * MIN });
  });
  it('power limits how many run at once, and a job that does not fit holds back those behind it', () => {
    const q = [job('a', 10 * MIN, 3), job('b', 10 * MIN, 3), job('c', 10 * MIN, 1)];
    settle(q, { run: 3, power: 4 }, T0);
    expect(q.map(e => e.state)).toEqual(['running', 'queued', 'queued']); // b needs 3 more power and c waits for b
    settle(q, { run: 3, power: 4 }, T0 + 10 * MIN);
    expect(q.map(e => e.state)).toEqual(['done', 'running', 'running']); // b and c share the 4 power
  });
  it('no crew means nothing runs; more crew starts the waiting jobs at the time they are noticed', () => {
    const q = [job('a', 10 * MIN)];
    settle(q, { run: 0, power: 5 }, T0); expect(q[0].state).toBe('queued');
    settle(q, { run: 1, power: 5 }, T0 + 3 * MIN); expect(q[0]).toMatchObject({ state: 'running', start: T0 + 3 * MIN });
  });
  it('is idempotent and never moves a finished job', () => {
    const q = [job('a', 10 * MIN), job('b', 10 * MIN)];
    settle(q, { run: 1, power: 5 }, T0); settle(q, { run: 1, power: 5 }, T0 + 25 * MIN);
    const snap = JSON.stringify(q); expect(settle(q, { run: 1, power: 5 }, T0 + 25 * MIN)).toBe(0); expect(settle(q, { run: 1, power: 5 }, T0 + 99 * MIN)).toBe(0);
    expect(JSON.stringify(q)).toBe(snap);
  });
});

describe('per-kind bays', () => {
  it('a kind with no free bay does not hold back a different kind that has one', () => {
    const a = job('a', 10 * MIN), b = job('b', 10 * MIN), c = { ...job('c', 10 * MIN), kind: 'other' };
    const q = [a, b, c]; settle(q, { run: 3, power: 9, kinds: { k: 1, other: 1 } }, T0);
    expect(q.map(e => e.state)).toEqual(['running', 'queued', 'running']);
  });
});

describe('jobMs', () => {
  it('a crew bonus shortens a job and never below a real minute', () => {
    expect(jobMs(30 * MIN, 0)).toBe(30 * MIN); expect(jobMs(30 * MIN, 0.5)).toBe(20 * MIN); expect(jobMs(30 * MIN, -1)).toBe(30 * MIN); expect(jobMs(MIN, 5)).toBe(MIN);
  });
});
