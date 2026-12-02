// The far galaxy-map image (ISL-141, Addendum E1.3): the light of the same density model that places the stars, split by population.
import { describe, expect, it } from 'vitest';
import { densityAt, galaxyLight, shapeFor } from '../../src/sim/game/galaxyShape';

const s = shapeFor(100_000);
const polar = (r: number, a: number) => [Math.cos(a) * r * s.rDisc, Math.sin(a) * r * s.rDisc] as const;

describe('galaxyLight', () => {
  it('is the density model, with the bulge old, the arms young and dust on their inner edges', () => {
    const c = galaxyLight(s, 0, 0); expect(c.density).toBe(densityAt(s, 0, 0)); expect(c.old).toBeGreaterThan(0.9); expect(c.young).toBe(0); expect(c.dust).toBe(0);
    // round the disc at half its radius: the brightest point is on an arm, young-lit, and dust peaks just inside it, never on the crest
    let best = { a: 0, d: 0 };
    for (let i = 0; i < 720; i++) { const a = i / 720 * 2 * Math.PI, d = densityAt(s, ...polar(0.5, a)); if (d > best.d) best = { a, d }; }
    const crest = galaxyLight(s, ...polar(0.5, best.a)); expect(crest.young).toBeGreaterThan(0.6); expect(crest.dust).toBeLessThan(0.5); expect(crest.old).toBeLessThan(0.3);
    let dustMax = 0; for (let i = 0; i < 720; i++) dustMax = Math.max(dustMax, galaxyLight(s, ...polar(0.5, i / 720 * 2 * Math.PI)).dust);
    expect(dustMax).toBeGreaterThan(0.6);
  });
  it('has no arm light or dust inside the bar (no radial spokes) and fades past the disc', () => {
    for (let i = 0; i < 360; i++) { const L = galaxyLight(s, ...polar(0.2, i / 360 * 2 * Math.PI)); expect(L.young).toBe(0); expect(L.dust).toBe(0); }
    for (let i = 0; i < 360; i++) { const L = galaxyLight(s, ...polar(1.2, i / 360 * 2 * Math.PI)); expect(L.young).toBe(0); }
    for (const [x, y] of [polar(0.4, 1), polar(0.7, 2), polar(0.9, 4)]) { const L = galaxyLight(s, x, y); for (const v of [L.old, L.young, L.dust]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); } }
  });
});
