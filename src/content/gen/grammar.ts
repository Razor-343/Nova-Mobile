// Text templating and grammar expansion. A template mixes literal text with `{slot}` references.
//   {slot}        replaced by vars[slot] if given, else expanded from the grammar rule of that name (one alternative, seeded)
//   {slot.cap}    first letter capitalised     {slot.a}  prefixed with a/an      {slot.lc} lower-cased
// Rules may reference other rules; depth is capped so a cyclic grammar cannot hang. An unknown slot is an error (thrown), so
// a typo in authored text is caught by the generator validator rather than shipped as "{typo}".

import type { RNG } from '../../core/util';

export type Grammar = Record<string, readonly string[]>;
export type Vars = Record<string, string | number>;

const MAX_DEPTH = 8;
const SLOT = /\{([a-zA-Z0-9_]+)(?:\.(cap|a|lc))?\}/g;

const mod = (s: string, m: string | undefined): string => {
  if (m === 'cap') return s.charAt(0).toUpperCase() + s.slice(1);
  if (m === 'lc') return s.toLowerCase();
  if (m === 'a') return (/^[aeiou]/i.test(s) ? 'an ' : 'a ') + s;
  return s;
};

export function expand(r: RNG, template: string, grammar: Grammar, vars: Vars = {}, depth = 0): string {
  if (depth > MAX_DEPTH) throw new Error(`grammar depth exceeded in "${template}"`);
  return template.replace(SLOT, (_m, name: string, m: string | undefined) => {
    if (name in vars) return mod(String(vars[name]), m);
    const rule = grammar[name];
    if (!rule || !rule.length) throw new Error(`unknown slot {${name}} in "${template}"`);
    return mod(expand(r, rule[Math.floor(r.next() * rule.length)], grammar, vars, depth + 1), m);
  });
}

/** Slots a template references (for the validator): every `{name}` it contains. */
export function slotsOf(template: string): string[] { return [...template.matchAll(SLOT)].map(m => m[1]); }
