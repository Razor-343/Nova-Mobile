// ISL-197: Driftline's patrol-coverage system must not borrow another game's vocabulary. Fails if any of these terms (or the old
// -1.0..1.0 scale) appear in src/ strings and comments, or in docs/.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const parts = (...p: string[]) => p.join('');
/** Built from fragments so this file does not trip itself (it lives in tests/, which is not scanned). */
const BANNED: [string, RegExp][] = [
  ['sec status', new RegExp(parts('\\bsec', '(urity)?[ -]?', 'status'), 'i')],
  ['high-sec', new RegExp(parts('\\b', 'high', '[- ]?', 'sec', '(urity)?\\b'), 'i')],
  ['low-sec', new RegExp(parts('\\b', 'low', '[- ]?', 'sec', '(urity)?\\b'), 'i')],
  ['null-sec', new RegExp(parts('\\b', 'nu', 'll', '[- ]?', 'sec', '(urity)?\\b'), 'i')],
  ['null space', new RegExp(parts('nu', 'll', ' space'), 'i')],
  ['old scale', new RegExp(parts('-1\\.0', '\\s*(to|\\.\\.|-)\\s*', '1\\.0'), 'i')],
  ['old scale (reversed)', new RegExp(parts('1\\.0', '\\s*(to|\\.\\.)\\s*', '-1\\.0'), 'i')],
];

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n.startsWith('.')) continue;
    const f = join(dir, n), st = statSync(f);
    if (st.isDirectory()) walk(f, out); else if (/\.(ts|tsx|js|json|md|html|css)$/.test(n)) out.push(f);
  }
  return out;
}

describe('no borrowed security-scale vocabulary in src/ or docs/', () => {
  const files = [...walk('src'), ...walk('docs')];
  it('scans a real set of files', () => { expect(files.length).toBeGreaterThan(100); });
  for (const [name, re] of BANNED) {
    it(`never uses "${name}"`, () => {
      const hits: string[] = [];
      for (const f of files) { const lines = readFileSync(f, 'utf8').split('\n'); lines.forEach((l, i) => { if (re.test(l)) hits.push(`${f}:${i + 1}: ${l.trim().slice(0, 100)}`); }); }
      expect(hits).toEqual([]);
    });
  }
});
