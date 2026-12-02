// ISL-32: game feel (design 6.1) and HUD maths are pure logic; these tests pin their behaviour.
import { describe, it, expect } from 'vitest';
import { hitStopMs, HitStop, Shake, PushIn, Popups, leadOffset, speedZoom, loadFeel, saveFeel, FEEL_KEY } from '../src/render/gamefeel';
import { edgePoint, offscreen, arcAlpha, popupMotion, combatState, avoidRects, spreadOnEdge, EdgeSmoother } from '../src/render/hudmath';
import { newPlayer, P } from '../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS } from '../src/sim/game/arena';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

describe('hit stop', () => {
  it('is 30-60 ms, only for medium or larger ships the player destroyed', () => {
    expect(hitStopMs(1, true)).toBe(0); expect(hitStopMs(2, false)).toBe(0); expect(hitStopMs(3, false)).toBe(0);
    for (const size of [2, 3]) { const ms = hitStopMs(size, true); expect(ms).toBeGreaterThanOrEqual(30); expect(ms).toBeLessThanOrEqual(60); }
    expect(hitStopMs(3, true)).toBeGreaterThan(hitStopMs(2, true));
  });
  it('lasts the requested wall time regardless of frame rate, then returns to 1', () => {
    for (const frame of [1 / 144, 1 / 60, 1 / 30]) {
      const h = new HitStop(0.1); h.trigger(50);
      let wall = 0, slowed = 0;
      while (h.active || wall === 0) { const k = h.step(frame); wall += frame; slowed += frame * (1 - k) / 0.9; if (wall > 1) break; }
      expect(slowed).toBeCloseTo(0.05, 3); // exactly 50 ms of slow motion
      expect(h.step(frame)).toBe(1);
    }
  });
  it('presentation time scaling never changes the simulation: same tick, same state hash', () => {
    const run = (stop: boolean) => {
      newPlayer('Tester', 0); P.clock = 100; P.pos = null; P.hull = 1e9;
      const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); a.input.up = true; a.input.fire = true;
      const h = new HitStop(); let i = 0;
      while (a.sim.tick < 400) { if (stop && i === 20) h.trigger(60); a.advance(1 / 60 * h.step(1 / 60) + (stop ? 0 : 0)); i++; if (i > 5000) break; }
      return { hash: a.stateHash(), tick: a.sim.tick };
    };
    const plain = run(false), stopped = run(true);
    expect(stopped.tick).toBe(plain.tick); expect(stopped.hash).toBe(plain.hash);
  });
});

describe('trauma shake', () => {
  it('is zero at rest, grows with trauma squared, decays, and is fully disabled by the toggle', () => {
    const s = new Shake(); expect(s.offset(200)).toEqual({ x: 0, z: 0, roll: 0 });
    s.add(0.5); s.step(0.016); const a = Math.hypot(s.offset(200).x, s.offset(200).z);
    const s2 = new Shake(); s2.add(1); s2.step(0.016); const b = Math.hypot(s2.offset(200).x, s2.offset(200).z);
    expect(b).toBeGreaterThan(a);
    for (let i = 0; i < 200; i++) s.step(0.016); expect(s.trauma).toBe(0);
    const off = new Shake(); off.enabled = false; off.add(1); expect(off.offset(200)).toEqual({ x: 0, z: 0, roll: 0 });
    expect(new Shake().trauma).toBe(0); const c = new Shake(); c.add(5); expect(c.trauma).toBe(1);
  });
});

describe('camera', () => {
  it('leads along velocity and is capped by the camera height', () => {
    expect(leadOffset(0, 0, 200)).toEqual([0, 0]);
    const [x, z] = leadOffset(100, 0, 200); expect(x).toBeGreaterThan(0); expect(z).toBe(0);
    const [fx] = leadOffset(1e6, 0, 200); expect(fx).toBeLessThanOrEqual(200 * 0.38 + 1e-9);
  });
  it('zooms out with speed, never beyond the cap', () => { expect(speedZoom(0)).toBe(1); expect(speedZoom(1e9)).toBeCloseTo(1.22); expect(speedZoom(300)).toBeGreaterThan(1); });
  it('push-in eases to a closer view and back to exactly 1', () => {
    const p = new PushIn(); p.trigger(3); let min = 1; for (let i = 0; i < 400; i++) min = Math.min(min, p.step(0.01));
    expect(min).toBeLessThan(0.9); expect(p.step(0.01)).toBe(1);
  });
});

describe('popups and settings', () => {
  it('popups expire and are bounded', () => {
    const p = new Popups(3); for (let i = 0; i < 10; i++) p.add('+1 cr', 0, 0); expect(p.list.length).toBe(3);
    p.step(5); expect(p.list.length).toBe(0);
  });
  it('feel settings default to shake on, damage numbers off, combat framing on, survive corrupt storage and round-trip', () => {
    expect(loadFeel(null)).toEqual({ shake: true, damageNumbers: false, combatFraming: true });
    expect(loadFeel({ getItem: () => '{not json' })).toEqual({ shake: true, damageNumbers: false, combatFraming: true });
    expect(loadFeel({ getItem: () => JSON.stringify({ shake: 'x', damageNumbers: true }) })).toEqual({ shake: true, damageNumbers: true, combatFraming: true });
    const m = new Map<string, string>(); saveFeel({ setItem: (k, v) => void m.set(k, v) }, { shake: false, damageNumbers: true, combatFraming: false });
    expect(loadFeel({ getItem: k => m.get(k) ?? null })).toEqual({ shake: false, damageNumbers: true, combatFraming: false }); expect(m.has(FEEL_KEY)).toBe(true);
  });
});

describe('HUD geometry', () => {
  const inset = { l: 20, t: 70, r: 20, b: 90 };
  it('edge indicators land on the inset rectangle in the target direction', () => {
    const e = edgePoint(1, 0, 800, 400, inset); expect(e.x).toBeCloseTo(780); expect(e.y).toBeCloseTo(200);
    const t = edgePoint(0, -1, 800, 400, inset); expect(t.y).toBeCloseTo(70); expect(t.x).toBeCloseTo(400);
    const d = edgePoint(5, 5, 800, 400, inset); expect(d.x).toBeLessThanOrEqual(780); expect(d.y).toBeLessThanOrEqual(310);
    expect(edgePoint(0, 0, 800, 400, inset).y).toBe(70);
  });
  it('offscreen is true for a missing projection and for points outside the inset', () => {
    expect(offscreen(null, 800, 400, inset)).toBe(true); expect(offscreen({ x: 400, y: 200 }, 800, 400, inset)).toBe(false); expect(offscreen({ x: 5, y: 200 }, 800, 400, inset)).toBe(true);
  });
  it('indicators slide out of HUD blocks along the screen edge', () => {
    const area = { l: 20, t: 70, r: 780, b: 310 }, blocks = [{ l: 0, t: 0, r: 170, b: 150 }];
    const q = avoidRects({ x: 60, y: 70 }, blocks, area);
    expect(q.x > 170 || q.y > 150).toBe(true); expect(q.x).toBeGreaterThanOrEqual(area.l); expect(q.y).toBeGreaterThanOrEqual(area.t);
    expect(avoidRects({ x: 500, y: 200 }, blocks, area)).toEqual({ x: 500, y: 200 });
  });
  it('damage arcs and popups fade out; combat declutter has hysteresis', () => {
    expect(arcAlpha(0)).toBe(1); expect(arcAlpha(1.2)).toBe(0); expect(arcAlpha(0.3)).toBeGreaterThan(arcAlpha(0.9));
    expect(popupMotion(0, 1).alpha).toBe(0); expect(popupMotion(0.4, 1).alpha).toBe(1); expect(popupMotion(1, 1).alpha).toBe(0); expect(popupMotion(1, 1).dy).toBeLessThan(popupMotion(0.1, 1).dy);
    expect(combatState(false, 1000)).toBe(true); expect(combatState(false, 2200)).toBe(false); expect(combatState(true, 2200)).toBe(true); expect(combatState(true, 3000)).toBe(false);
  });
});

describe('edge marker spreading (ISL-72)', () => {
  const area = { l: 0, t: 0, r: 400, b: 300 };
  it('keeps the preferred point when it is free', () => {
    expect(spreadOnEdge({ x: 100, y: 10 }, { x: 1, y: 0 }, [], [], area)).toEqual({ x: 100, y: 10 });
  });
  it('fans markers on the same bearing out along the edge, never closer than the spacing', () => {
    const taken: { x: number; y: number }[] = [];
    for (let i = 0; i < 5; i++) taken.push(spreadOnEdge({ x: 200, y: 10 }, { x: 1, y: 0 }, taken, [], area)!);
    const xs = taken.map(t => t.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(32);
    expect(new Set(xs).size).toBe(5);
  });
  it('slides past HUD blocks that cover the edge and stays inside the area', () => {
    const q = spreadOnEdge({ x: 50, y: 100 }, { x: 0, y: 1 }, [], [{ l: -10, t: 0, r: 200, b: 160 }, { l: -10, t: 160, r: 200, b: 240 }], { l: 0, t: 0, r: 400, b: 300 })!;
    expect(q).toEqual({ x: 50, y: 244 }); // first probe step past the block
  });
  it('returns null when the whole edge is taken', () => {
    expect(spreadOnEdge({ x: 50, y: 100 }, { x: 0, y: 1 }, [], [{ l: -10, t: -10, r: 100, b: 400 }], area)).toBeNull();
  });
});

describe('EdgeSmoother', () => {
  it('keeps easing a contact by id when two contacts swap display order', () => {
    const s = new EdgeSmoother(14);
    s.begin(); s.apply('a', 0, 0, true, 0.3); s.apply('b', 500, 0, true, 0.3); s.end();
    // frame 2: order swapped, 'a' jumps 100px (discontinuity)
    s.begin(); const b = s.apply('b', 500, 0, true, 0.3); const a = s.apply('a', 100, 0, true, 0.3); s.end();
    expect(b.x).toBe(500); expect(a.x).toBeCloseTo(30); // eased, not snapped
  });
  it('forgets contacts that disappear', () => {
    const s = new EdgeSmoother(14);
    s.begin(); s.apply('a', 0, 0, true, 0.3); s.end();
    s.begin(); s.end();
    s.begin(); expect(s.apply('a', 100, 0, true, 0.3).x).toBe(100); s.end();
  });
});
