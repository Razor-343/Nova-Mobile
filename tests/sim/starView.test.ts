// ISL-63 review: the star a system shows (galaxy map, system panel, codex) and lights the scene with must be the star you
// fly to. On the real layout that is systemGen.ts's physical primary; the legacy layout keeps galaxy.ts's star exactly.
import { describe, it, expect, afterAll } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { setLayout } from '../../src/sim/game/layout';
import { heatOf, starOf } from '../../src/sim/game/starView';
import { realSystemOf as realSystem } from '../../src/sim/game/realDetail';   // ISL-145: a Sys's real system carries its stellar population
import { CODEX } from '../../src/content/campaign/codex';

afterAll(() => setLayout('legacy'));

describe('starOf', () => {
  it("legacy layout: exactly galaxy.ts's star, so old saves look as they did", () => {
    setLayout('legacy');
    for (const s of galaxy()) expect(starOf(s)).toEqual({ cls: s.star.cls, color: s.star.color, heat: s.star.heat, codex: s.star.cls });
  });
  it('real layout: the map class and the light colour are the primary the arena builds (systems 2 and 4 among them)', () => {
    setLayout('real');
    const g = galaxy();
    for (const s of [g[2], g[4], ...g.slice(0, 40)]) {
      const primary = systemDetail(s.id).bodies[0], real = realSystem(s).stars[0];
      expect(primary.kind).toBe('star');
      expect(starOf(s).cls).toBe(primary.sub); expect(starOf(s).cls).toBe(real.label);
      expect(starOf(s).color).toBe(primary.color);
    }
    // The review's reproductions: legacy said Blue giant / Red giant, the real primaries are M dwarfs.
    expect(starOf(g[2]).cls).toBe(realSystem(g[2]).stars[0].label);
    expect(starOf(g[4]).cls).toBe(realSystem(g[4]).stars[0].label);
  });
  it('real layout: every star unlocks a codex entry, and heat follows luminosity on the legacy scale', () => {
    setLayout('real');
    const keys = new Set(CODEX.filter(c => c.category === 'star').map(c => c.unlock.key));
    for (const s of galaxy()) expect(keys.has(starOf(s).codex), starOf(s).cls).toBe(true);
    expect(heatOf(1)).toBeCloseTo(1, 9); expect(heatOf(0.005)).toBe(0.6); expect(heatOf(1e6)).toBe(1.9);
    const dwarfs = galaxy().filter(s => realSystem(s).stars[0].spec === 'M');
    for (const s of dwarfs) expect(starOf(s).heat).toBeLessThan(1);
  });
  it('map, panels, codex, scene and arena read the star only through starOf', () => {
    const root = resolve(__dirname, '../..'), src = join(root, 'src');
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.ts')) files.push(p); } };
    walk(src);
    const allowed = new Set(['sim/game/galaxy.ts', 'sim/game/starView.ts'].map(f => join(src, f)));
    const offenders = files.filter(f => !allowed.has(f) && existsSync(f) && /\.star\.(cls|color|heat)\b/.test(readFileSync(f, 'utf8')));
    expect(offenders.map(f => f.slice(root.length + 1))).toEqual([]);
  });
});
