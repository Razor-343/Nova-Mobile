// A generator is a pure function of (galaxy seed, path, game day, world inputs) with a key that says what it depends on.
// `defineGenerator` wraps it with a bounded cache and registers it, so docs, validators and the 10,000-sample tests can
// enumerate every generator in one place.

import { GenCache } from './cache';
import { genStream, pathKey, type GenPath } from './rng';
import type { RNG } from '../../core/util';

export interface GenInput { seed: number; path: GenPath; day?: number; }

export interface GeneratorDef<I extends GenInput, O> {
  id: string;
  /** Bump when the output for the same input changes on purpose (so the docs and caches know). */
  version: number;
  /** Extra text that, with seed + path + day, fully determines the output (e.g. a faction id the output depends on). */
  extraKey?: (input: I) => string;
  make: (input: I, rng: RNG) => O;
  /** Returns problems with an output (empty = fine). Run by the validator tests over sampled inputs. */
  validate?: (out: O, input: I) => string[];
  cacheSize?: number;
}

export interface Generator<I extends GenInput, O> {
  readonly def: GeneratorDef<I, O>;
  /** Cached output for the input. */
  at(input: I): O;
  /** Uncached output (same value as `at`). */
  fresh(input: I): O;
  keyOf(input: I): string;
  clear(): void;
}

const registry = new Map<string, Generator<any, any>>();
export const registeredGenerators = (): readonly Generator<any, any>[] => [...registry.values()];

export function defineGenerator<I extends GenInput, O>(def: GeneratorDef<I, O>): Generator<I, O> {
  const cache = new GenCache<O>(def.cacheSize ?? 256);
  const keyOf = (i: I) => `${def.id}@${def.version}|${i.seed >>> 0}|${pathKey(i.path)}|${i.day ?? ''}|${def.extraKey?.(i) ?? ''}`;
  const fresh = (i: I) => def.make(i, genStream(i.seed, keyOf(i)));
  const g: Generator<I, O> = { def, at: i => cache.get(keyOf(i), () => fresh(i)), fresh, keyOf, clear: () => cache.clear() };
  registry.set(def.id, g);
  return g;
}
