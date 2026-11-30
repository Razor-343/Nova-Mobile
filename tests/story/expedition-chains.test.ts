// ISL-61: the expedition model's content contract. A stage is one chain choice, so every path through an expedition
// mission's chain must be at least `stages` choices long, and the item the mission hands over must come out of every ending.
import { describe, it, expect } from 'vitest';
import { CAMPAIGN, BASE_PACK } from '../../src/content';
import type { CampaignMission, EventChain } from '../../src/content/schema';

const chains = (BASE_PACK.chains ?? []) as EventChain[];
const expeditions = CAMPAIGN.filter((m): m is CampaignMission & { objective: { kind: 'expedition'; stages: number; chain?: string } } => m.objective.kind === 'expedition');

/** Fewest choices from the chain's start to any ending, over every outcome that can happen. */
function shortest(c: EventChain): number {
  const best = new Map<string, number>(); const q: [string, number][] = [[c.start, 0]]; let min = Infinity;
  while (q.length) {
    const [id, d] = q.shift()!; if ((best.get(id) ?? Infinity) <= d) continue; best.set(id, d);
    for (const ch of c.steps.find(s => s.id === id)!.choices) for (const o of ch.outcomes) { if (o.next) q.push([o.next, d + 1]); else min = Math.min(min, d + 1); }
  }
  return min;
}

describe('expedition missions and their chains', () => {
  it('there are six, each with a chain', () => {
    expect(expeditions.map(m => m.id).sort()).toHaveLength(6);
    for (const m of expeditions) expect(m.objective.chain, m.id).toBeTruthy();
  });
  for (const m of expeditions) {
    const c = chains.find(x => x.id === m.objective.chain);
    it(`${m.id}: chain ${m.objective.chain} runs at a derelict or ruins and is at least ${m.objective.stages} choices long`, () => {
      expect(c, 'chain exists').toBeTruthy();
      expect(['derelict', 'ruins']).toContain(c!.where);
      expect(shortest(c!), 'shortest path through the chain').toBeGreaterThanOrEqual(m.objective.stages);
    });
  }
  it('q_wreck: every ending hands over the crate (relics), so the a1_relic flag is true', () => {
    const c = chains.find(x => x.id === 'q_wreck')!;
    for (const st of c.steps) for (const ch of st.choices) for (const o of ch.outcomes) if (!o.next) expect(o.cargo?.[0], `${st.id}/${ch.label}`).toBe('relics');
  });
});
