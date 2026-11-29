import { describe, it, expect } from 'vitest';
import { planRoute, reachable, bestMargin } from '../../src/ui/routeModel';
import { galaxy, route } from '../../src/sim/game/galaxy';

const g = galaxy(); const home = g.find(s => s.capital && s.faction === 'concord')!.id;
const far = (() => { for (const n of g) { const r = route(home, n.id); if (r.length === 3) return n.id; } return -1; })();

describe('route plan', () => {
  it('lists the jump chain with fuel per leg and the fuel left after each', () => {
    const p = planRoute(home, far, 1, 4);
    expect(p.jumps).toBe(3); expect(p.chain).toEqual(route(home, far)); expect(p.legs.map(l => l.left)).toEqual([3, 2, 1]); expect(p.fuel).toBe(3);
    expect(p.legs[0].from).toBe(home); expect(p.legs[2].to).toBe(far); expect(p.reachable).toBe(true); expect(p.short).toBe(0);
  });
  it('says how much fuel is missing when the tanks cannot make the trip', () => {
    const p = planRoute(home, far, 1, 2); expect(p.short).toBe(1); expect(p.reachable).toBe(false); expect(p.legs[2].left).toBe(-1);
  });
  it('has no legs when the destination is here', () => { const p = planRoute(home, home, 1, 4); expect(p.chain).toEqual([]); expect(p.reachable).toBe(false); expect(p.jumps).toBe(0); });
  it('uses the real jump cost: cheaper jumps stretch the same fuel further', () => {
    expect(planRoute(home, far, 0.5, 1.5).reachable).toBe(true); expect(planRoute(home, far, 1, 1.5).reachable).toBe(false);
  });
});

describe('reachable range', () => {
  it('is exactly the systems within floor(fuel / cost) jumps', () => {
    const r = reachable(home, 1, 2.9);
    for (const [id, j] of r) { expect(j).toBeLessThanOrEqual(2); expect(route(home, id).length).toBe(j); }
    for (const l of g[home].links) expect(r.get(l)).toBe(1);
    expect(r.get(home)).toBe(0);
  });
  it('is just the current system with less than one jump of fuel', () => { expect([...reachable(home, 1, 0.9).keys()]).toEqual([home]); });
  it('grows with more fuel', () => { expect(reachable(home, 1, 4).size).toBeGreaterThan(reachable(home, 1, 1).size); });
});

describe('best trade margin', () => {
  it('finds a profitable lawful run near the capital and reports a positive gain', () => {
    const m = bestMargin(home, 1, 2)!; expect(m).toBeTruthy(); expect(m.gain).toBeGreaterThan(0); expect(m.jumps).toBeGreaterThanOrEqual(1); expect(m.jumps).toBeLessThanOrEqual(2);
    expect(m.from.services).toContain('market'); expect(m.to.services).not.toContain('black');
  });
  it('can be limited to the systems the player can reach', () => {
    const only = new Set([g[home].links[0]]); const m = bestMargin(home, 1, 3, only); if (m) expect(m.toSys).toBe(g[home].links[0]);
  });
  it('returns null when the range excludes every destination', () => { expect(bestMargin(home, 1, 3, new Set())).toBeNull(); });
});

import { starDetour } from '../../src/ui/routeModel';
describe('star detour', () => {
  it('lets a line that clears the star go straight', () => { expect(starDetour(5000, 0, 5000, 8000, 1500)).toBeNull(); expect(starDetour(4000, 1000, 9000, 1200, 1500)).toBeNull(); });
  it('turns a line through the star into a waypoint outside the safe radius', () => {
    const w = starDetour(-5000, 0, 5000, 0, 1500)!; expect(w).toBeTruthy(); expect(Math.hypot(w[0], w[1])).toBeGreaterThan(1500);
  });
  it('passes on the side the line would have grazed', () => {
    const w = starDetour(-5000, 600, 5000, 600, 1500)!; expect(w[1]).toBeGreaterThan(0);
    const v = starDetour(-5000, -600, 5000, -600, 1500)!; expect(v[1]).toBeLessThan(0);
  });
  it('handles a zero-length leg and a head-on line', () => { expect(starDetour(100, 100, 100, 100, 1500)).toBeNull(); expect(starDetour(-5000, 0, 5000, 0, 1500)).toBeTruthy(); });
});
