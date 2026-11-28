import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function walk(d: string): string[] {
  return readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
}

describe('sim purity', () => {
  it('nothing under src/sim imports three, render, ui, audio or touches the DOM', () => {
    const files = walk('src/sim').filter((f) => /\.(ts|tsx|js)$/.test(f));
    expect(files.length).toBeGreaterThan(5);
    const bad: string[] = [];
    const imp = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(imp)) {
        const spec = m[1] ?? m[2] ?? m[3] ?? m[4];
        if (spec === 'three' || spec.startsWith('three/') || /(^|\/)(render|ui|audio)(\/|$)/.test(spec)) bad.push(`${f}: ${spec}`);
      }
      if (/\b(document|window)\./.test(src.replace(/\/\/.*$/gm, ''))) bad.push(`${f}: DOM access`);
    }
    expect(bad).toEqual([]);
  });
});
