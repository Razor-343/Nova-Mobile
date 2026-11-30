// Research-note check for the real-star-system generator (Addendum C2 / A5, ISL-63). Every ASTRO parameter must name a
// docs/research/astro-*.md note, the note must exist, and it must name the parameter in backticks next to its figure.
// The generator modules must not hide tuning figures inline: bare numeric literals other than small structural ones fail.
import { ASTRO, ASTRO_DOCS } from './data/astro';

export interface AstroCheckOpts {
  /** Returns the text of a repository file, or undefined if it does not exist. */
  readDoc: (path: string) => string | undefined;
}

export function validateAstro(opts: AstroCheckOpts, params: Record<string, unknown> = ASTRO, docs: Record<string, string> = ASTRO_DOCS): string[] {
  const e: string[] = [];
  for (const k of Object.keys(params)) {
    const d = docs[k];
    if (!d) { e.push(`ASTRO.${k}: no research note`); continue; }
    if (!/^docs\/research\/astro-[a-z0-9-]+\.md$/.test(d)) { e.push(`ASTRO.${k}: '${d}' must be docs/research/astro-<name>.md`); continue; }
    const text = opts.readDoc(d);
    if (text === undefined) e.push(`ASTRO.${k}: note '${d}' does not exist`);
    else if (!text.includes('`' + k + '`')) e.push(`ASTRO.${k}: note '${d}' does not name \`${k}\``);
  }
  for (const k of Object.keys(docs)) if (!(k in params)) e.push(`ASTRO_DOCS.${k}: no such parameter`);
  return e;
}

/** Numeric literals a generator module may use without a note: structural constants (indexes, halves, unit conversions). */
const STRUCTURAL = new Set(['0', '1', '2', '3', '4', '5', '10', '0.5', '1e-6', '1e-9', '1e-12', '60', '64', '65', '97', '180', '255', '3600']);

/** Bare numeric literals in a module's code (comments and strings removed) that are not structural. A line marked
 *  `// numerics: <why>` holds numerical-method constants (iteration counts, tolerances, exponents of a formula), not tuning. */
export function inlineFigures(src: string): string[] {
  const code = src.split('\n').filter(l => !l.includes('// numerics:')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g, "''");
  const out: string[] = [];
  for (const m of code.matchAll(/(?<![\w.$])(\d+(?:\.\d+)?(?:e-?\d+)?)(?![\w.])/gi)) if (!STRUCTURAL.has(m[1].toLowerCase())) out.push(m[1]);
  return out;
}
