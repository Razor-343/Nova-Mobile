// ISL-71: framing camera, safe rect and reticle maths (pure functions).
import { describe, it, expect } from 'vitest';
import { frameCombat, fitRect, FIT_EXTENT_MIN, groundCam, pickFramingTarget, safeRect, shipPixels, MIN_SHIP_PX, BIAS_MAX, BIAS_MIN, CAM_H_MIN, CAM_H_MAX } from '../../src/render/combatCamera';
import { RETICLE_R, MIN_HULL_PX, hullMarkerPx, needsHullMarker, bracketSize, BRACKET_MIN, inFiringArc, reticleShape } from '../../src/ui/reticle';

const VIEWS = {
  portrait: { W: 390, H: 844, blocks: [{ l: 0, t: 0, r: 200, b: 110 }, { l: 270, t: 0, r: 390, b: 130 }, { l: 150, t: 600, r: 390, b: 844 }] },
  landscape: { W: 844, H: 390, blocks: [{ l: 0, t: 0, r: 230, b: 90 }, { l: 724, t: 0, r: 844, b: 120 }, { l: 560, t: 150, r: 844, b: 390 }] },
};
const FOV = 48, LEN = 40;
// Real runtime weapon reach in world units (src/sim weapon range m * world scale .05 * 3 for the longest, e.g. ac155 = 12450), x1.25 pick hysteresis.
const RANGE = 12450, PICK_MAX = RANGE * 1.25;

describe('ground camera model', () => {
  it('project and unproject are inverses and the camera centre is mid-screen', () => {
    const cam = groundCam(120, -80, 500, FOV, 390, 844);
    const s = cam.project(300, 40)!, u = cam.unproject(s.x, s.y)!;
    expect(u.x).toBeCloseTo(300, 3); expect(u.z).toBeCloseTo(40, 3);
    const c = cam.project(120, -80)!; expect(c.x).toBeCloseTo(195, 3); expect(c.y).toBeCloseTo(422, 3);
  });
});

describe('frameCombat', () => {
  for (const [name, v] of Object.entries(VIEWS)) {
    const safe = safeRect(v.W, v.H, v.blocks);
    it(`${name}: both ships stay inside the safe rect from 100 u to max weapon range, at any bearing`, () => {
      for (const sep of [100, 300, 600, 1000, 1800, 3000, 6000, 7500, RANGE, PICK_MAX]) for (const a of [0, 0.7, 1.57, 2.4, 3.14, -1.2, -2.6]) {
        const player = { x: 50, z: -30 }, target = { x: 50 + Math.cos(a) * sep, z: -30 + Math.sin(a) * sep };
        const r = frameCombat({ player, target, W: v.W, H: v.H, safe, fov: FOV, shipLen: LEN });
        const cam = groundCam(r.cx, r.cz, r.h, FOV, v.W, v.H);
        for (const p of [player, target]) {
          const s = cam.project(p.x, p.z)!;
          expect(s, `${name} sep ${sep} a ${a}`).not.toBeNull();
          expect(s.x).toBeGreaterThanOrEqual(safe.l - 0.5); expect(s.x).toBeLessThanOrEqual(safe.r + 0.5);
          expect(s.y).toBeGreaterThanOrEqual(safe.t - 0.5); expect(s.y).toBeLessThanOrEqual(safe.b + 0.5);
        }
      }
    });
    it(`${name}: the presented hull is at least ${MIN_SHIP_PX}px at every separation and bearing, real or via the fixed marker`, () => {
      let real = 0, marker = 0;
      for (const sep of [100, 200, 300, 500, 1000, 2000, 6000, RANGE]) for (const a of [0, 0.9, 1.57, 3.14, -2]) for (const heading of [0, 1, 2.2, -1.5]) {
        const player = { x: 0, z: 0 }, target = { x: Math.cos(a) * sep, z: Math.sin(a) * sep };
        const r = frameCombat({ player, target, W: v.W, H: v.H, safe, fov: FOV, shipLen: LEN, heading });
        const px = shipPixels(groundCam(r.cx, r.cz, r.h, FOV, v.W, v.H), 0, 0, LEN, heading);
        if (needsHullMarker(px)) marker++; else real++;
        expect(hullMarkerPx(px)).toBeGreaterThanOrEqual(MIN_SHIP_PX);
        if (!r.shipSmall) expect(px).toBeGreaterThanOrEqual(MIN_SHIP_PX - 0.5);
      }
      expect(real).toBeGreaterThan(0); expect(marker).toBeGreaterThan(0);
    });
    it(`${name}: the player's heading changes the projected hull length (measured along the real axis)`, () => {
      const cam = groundCam(0, 0, 300, FOV, v.W, v.H);
      expect(shipPixels(cam, 0, 0, 40, 0)).not.toBeCloseTo(shipPixels(cam, 0, 0, 40, Math.PI / 2), 1);
    });
    it(`${name}: pinch bias zooms out only up to the cap and never drops the target out of the rect when zooming out`, () => {
      const base = { player: { x: 0, z: 0 }, target: { x: 300, z: -200 }, W: v.W, H: v.H, safe, fov: FOV, shipLen: LEN };
      const a = frameCombat(base), b = frameCombat({ ...base, bias: 1.5 }), c = frameCombat({ ...base, bias: 99 });
      expect(b.h).toBeGreaterThan(a.h); expect(c.h).toBeLessThanOrEqual(a.hFit * BIAS_MAX + 1e-6);
      for (const r of [a, b, c]) { const cam = groundCam(r.cx, r.cz, r.h, FOV, v.W, v.H), s = cam.project(300, -200)!; expect(s.x).toBeGreaterThan(safe.l); expect(s.x).toBeLessThan(safe.r); expect(s.y).toBeGreaterThan(safe.t); expect(s.y).toBeLessThan(safe.b); }
    });
  }
});

describe('thin safe rect', () => {
  const W = 390, H = 844, player = { x: 0, z: 0 }, target = { x: 400, z: 300 };
  const run = (t: number, b: number, bias = 1) => frameCombat({ player, target, W, H, safe: { l: 8, t, r: W - 8, b }, fov: FOV, shipLen: LEN, bias });
  it('fitRect widens a thin rect about its middle and leaves a roomy one alone', () => {
    expect(fitRect({ l: 8, t: 400, r: 382, b: 450 })).toEqual({ l: 8, t: 370, r: 382, b: 480 });
    expect(fitRect({ l: 8, t: 100, r: 382, b: 500 })).toEqual({ l: 8, t: 100, r: 382, b: 500 });
    expect(FIT_EXTENT_MIN).toBe(110);
  });
  it('a few px of reflow on a thin gap does not swing the fitted height, so the zoom bias still shows', () => {
    const a = run(400, 450), b = run(400, 436);
    expect(Math.max(a.hFit, b.hFit) / Math.min(a.hFit, b.hFit)).toBeLessThan(1.15);
    expect(run(400, 450, 0.85).h).toBeLessThan(a.h * 0.95);
  });
});

describe('safeRect', () => {
  it('excludes every HUD block and falls back to the inset screen when nothing is left', () => {
    for (const v of Object.values(VIEWS)) {
      const s = safeRect(v.W, v.H, v.blocks);
      for (const k of v.blocks) expect(k.r <= s.l || k.l >= s.r || k.b <= s.t || k.t >= s.b, JSON.stringify(k)).toBe(true);
    }
    expect(safeRect(400, 800, [{ l: 0, t: 0, r: 400, b: 800 }])).toEqual({ l: 8, t: 8, r: 392, b: 792 });
  });
});

describe('pickFramingTarget', () => {
  const player = { x: 0, z: 0 }, near = { x: 500, z: 0 }, far = { x: 2800, z: 0 };
  it('prefers a selected hostile, otherwise the nearest hostile inside weapons range, with hysteresis', () => {
    expect(pickFramingTarget(player, far, true, [near, far], 1500)).toBe(far);
    expect(pickFramingTarget(player, far, false, [near, far], 1500)).toBe(near);
    expect(pickFramingTarget(player, null, false, [far], 1500)).toBeNull();
    expect(pickFramingTarget(player, null, false, [{ x: 1700, z: 0 }], 1500)).toBeNull();
    expect(pickFramingTarget(player, null, false, [{ x: 1700, z: 0 }], 1500, true)).not.toBeNull();
    expect(pickFramingTarget(player, { x: 9000, z: 0 }, true, [], 1500)).toBeNull();
    expect(pickFramingTarget(player, { x: 1, z: 0, dead: true }, true, [], 1500)).toBeNull();
  });
});

describe('reticle', () => {
  it('has the same pixel radius whatever the camera height', () => {
    const radii = [70, 260, 900, 3000, 9000].map(h => {
      const cam = groundCam(0, 0, h, FOV, 390, 844), c = cam.project(0, 0)!, a = cam.project(0, -1)!;
      return reticleShape({ nose: Math.atan2(a.y - c.y, a.x - c.x), vel: 0, speed: 50, assist: false, coneLo: -0.5, coneHi: 0.5 });
    });
    for (const s of radii) { expect(s.r).toBe(RETICLE_R); expect(Math.hypot(s.chevron.x, s.chevron.y)).toBeCloseTo(RETICLE_R, 6); expect(Math.hypot(s.prograde!.x, s.prograde!.y)).toBeCloseTo(RETICLE_R, 6); }
  });
  it('shows retrograde only with flight assist off, and no velocity marker when nearly stationary', () => {
    const base = { nose: 0, vel: 1, coneLo: -0.25, coneHi: 0.25 };
    expect(reticleShape({ ...base, speed: 50, assist: true }).retro).toBeNull();
    expect(reticleShape({ ...base, speed: 50, assist: false }).retro).not.toBeNull();
    const still = reticleShape({ ...base, speed: 1, assist: false }); expect(still.prograde).toBeNull(); expect(still.retro).toBeNull();
  });
  it('bracket never shrinks below its minimum, at any zoom', () => {
    for (const h of [70, 500, 9000]) expect(bracketSize(8, 844, h)).toBeGreaterThanOrEqual(BRACKET_MIN);
  });
  it('lead pip is in arc only inside the gimbal angle', () => {
    expect(inFiringArc(0, { x: 0, z: 0 }, { x: 100, z: 10 }, 0.25)).toBe(true);
    expect(inFiringArc(0, { x: 0, z: 0 }, { x: 100, z: 60 }, 0.25)).toBe(false);
    expect(inFiringArc(0, { x: 0, z: 0 }, { x: 100, z: 60 }, 0.6)).toBe(true);
    expect(inFiringArc(Math.PI - 0.1, { x: 0, z: 0 }, { x: -100, z: -10 }, 0.25)).toBe(true); // wraps across ±PI
  });
});

describe('ship stays at the screen centre (ISL-140)', () => {
  const SIZES: [number, number][] = [[390, 844], [844, 390], [1280, 800], [2552, 1351]];
  it('projects a ship at the camera centre to the exact viewport centre at every height and size', () => {
    for (const [W, H] of SIZES) for (const h of [CAM_H_MIN, 260, 1500, CAM_H_MAX]) for (const [x, z] of [[0, 0], [123456, -98765]]) {
      const s = groundCam(x, z, h, 48, W, H).project(x, z)!;
      expect(Math.abs(s.x - W / 2)).toBeLessThan(0.5); expect(Math.abs(s.y - H / 2)).toBeLessThan(0.5);
    }
  });
  it('keeps the framed midpoint on the safe-rect centre when only the zoom bias changes', () => {
    const safe = { l: 40, t: 40, r: 800, b: 350 }, base = { player: { x: 0, z: 0 }, target: { x: 300, z: -400 }, W: 844, H: 390, safe, fov: 48, shipLen: 20 };
    for (const bias of [BIAS_MIN, 1, BIAS_MAX]) {
      const r = frameCombat({ ...base, bias }), cam = groundCam(r.cx, r.cz, r.h, 48, 844, 390);
      const a = cam.project(0, 0)!, b = cam.project(300, -400)!;
      expect(Math.abs((a.x + b.x) / 2 - (safe.l + safe.r) / 2)).toBeLessThan(2); expect(Math.abs((a.y + b.y) / 2 - (safe.t + safe.b) / 2)).toBeLessThan(2);
    }
  });
});

describe('frameCombat keeps the player inside a thin safe rect (ISL-161)', () => {
  it('the player lands inside the real rect even where fitRect widens it', () => {
    const W = 360, H = 780, safe = { l: 46, t: 150, r: 314, b: 230 }; // 80 px tall: thinner than FIT_EXTENT_MIN
    for (const tgt of [{ x: 800, z: -300 }, { x: -600, z: 900 }, { x: 50, z: 2000 }]) {
      const r = frameCombat({ player: { x: 0, z: 0 }, target: tgt, W, H, safe, fov: FOV, shipLen: LEN });
      const a = groundCam(r.cx, r.cz, r.h, FOV, W, H).project(0, 0)!;
      expect(a.x).toBeGreaterThanOrEqual(safe.l - 1); expect(a.x).toBeLessThanOrEqual(safe.r + 1);
      expect(a.y).toBeGreaterThanOrEqual(safe.t - 1); expect(a.y).toBeLessThanOrEqual(safe.b + 1);
    }
  });
});
