// Import-boundary rules from design doc 3.1. Layers: core, content and sim are engine-free; render may use sim; ui may use both.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d: string): string[] => existsSync(d) ? readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; }) : [];
const files = (d: string) => walk(d).filter(f => /\.ts$/.test(f));
const IMPORT = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
const specs = (src: string) => [...src.matchAll(IMPORT)].map(m => m[1] ?? m[2] ?? m[3]);
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const isThree = (s: string) => s === 'three' || s.startsWith('three/');
const layer = (s: string, from: string) => { // which top-level src/ dir a relative specifier points into
  if (!s.startsWith('.')) return '';
  const parts = join(from, '..', s).split(/[\\/]/); return parts[0] === 'src' ? parts[1] : '';
};
const DOM = /\b(document|window|localStorage|indexedDB|navigator|requestAnimationFrame)\b/;

function violations(dir: string, banned: string[], noThree: boolean, noDom: boolean): string[] {
  const bad: string[] = [];
  for (const f of files(dir)) {
    const src = readFileSync(f, 'utf8');
    for (const s of specs(src)) {
      if (noThree && isThree(s)) bad.push(`${f}: imports ${s}`);
      if (banned.includes(layer(s, f))) bad.push(`${f}: imports ${s}`);
    }
    if (noDom && DOM.test(code(src))) bad.push(`${f}: touches a browser global`);
  }
  return bad;
}

describe('architecture boundaries', () => {
  it('src/sim (including sim/game) has no three, render, ui, save, audio or browser globals', () => {
    expect(files('src/sim/game').length).toBeGreaterThan(3);
    expect(violations('src/sim', ['render', 'ui', 'audio', 'save'], true, true)).toEqual([]);
  });
  it('src/core and src/content have no three, render, ui, sim or browser globals', () => {
    expect(violations('src/core', ['render', 'ui', 'audio', 'save'], true, true)).toEqual([]);
    expect(violations('src/content', ['render', 'ui', 'audio', 'sim', 'save'], true, true)).toEqual([]);
  });
  it('src/save does not import render or ui', () => {
    expect(violations('src/save', ['render', 'ui', 'audio'], true, false)).toEqual([]);
  });
  it('src/render does not import ui', () => {
    expect(violations('src/render', ['ui'], false, false)).toEqual([]);
  });
  it('legacy top-level modules are gone (only shims and entry points remain)', () => {
    const top = readdirSync('src').filter(n => n.endsWith('.ts')).sort();
    expect(top).toEqual(['data.ts', 'events.ts', 'main.ts', 'vite-env.d.ts']);
  });
});
