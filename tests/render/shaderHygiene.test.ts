// ISL-76: GLSL hygiene for every shader in src/render. The renderer runs a bloom pass on Medium and High, and a single NaN texel
// spreads through the bloom's mip chain and blacks out most of the frame. The owner saw exactly that as a black flicker whenever a
// planet filled the screen: the planet shaders took pow() of (1 - dot(N, V)), and the dot of two normalized vectors rounds above
// 1.0 where they are parallel (the middle of the disc), so the base went negative, which GLSL leaves undefined and GPUs return as
// NaN. This test keeps every pow() base provably non-negative at the source, and keeps the known-undefined atan(0, 0) out.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** GLSL and TS line comments stripped, so prose about pow() or atan() is not linted. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const walk = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const sources = walk('src/render').filter(f => f.endsWith('.ts')).filter(f => /\bpow\(|\batan\(/.test(readFileSync(f, 'utf8')));

/** The text of the first argument of each GLSL `pow(` call (not JS `Math.pow`). */
function powBases(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/(^|[^.\w])pow\(/g)) {
    let i = m.index! + m[0].length, depth = 0, start = i;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === '(') depth++;
      else if (c === ')') { if (depth === 0) break; depth--; }
      else if (c === ',' && depth === 0) break;
    }
    out.push(src.slice(start, i).trim());
  }
  return out;
}

/** A base is safe when it is wrapped in something that cannot return a negative number. */
const SAFE = /^(max|clamp|abs|smoothstep|saturate|length)\(/;

describe('GLSL hygiene (ISL-76: no NaN sources that the bloom would spread over the frame)', () => {
  it('finds the shader sources', () => { expect(sources.length).toBeGreaterThan(3); });
  for (const f of sources) {
    it(`${f}: every pow() base is clamped non-negative`, () => {
      const bad = powBases(code(readFileSync(f, 'utf8'))).filter(b => !SAFE.test(b));
      expect(bad, `unguarded pow() base(s): ${bad.join(' | ')}`).toEqual([]);
    });
  }
  it('no shader calls atan(y, x) on a pair that can both be zero without an offset', () => {
    for (const f of sources) {
      const src = code(readFileSync(f, 'utf8'));
      for (const m of src.matchAll(/\batan\(([^()]*(?:\([^()]*\))?[^()]*)\)/g)) {
        const args = m[1].split(',').map(s => s.trim());
        if (args.length < 2) continue; // single-argument atan has no undefined point
        expect(args[1], `${f}: ${m[0]} needs a small offset on x so the poles never hit atan(0, 0)`).toMatch(/\+\s*1e-\d|\+\s*0\.0+1/);
      }
    }
  });
  it('the planet Fresnel terms are clamped at both ends', () => {
    const src = readFileSync('src/render/planet.ts', 'utf8');
    expect(src).toContain('pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 3.0)');
    expect(src).toContain('pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 2.6)');
    expect(src).not.toMatch(/pow\(1\.0 - max\(dot\(N, V\), 0\.0\)/);
  });
});
