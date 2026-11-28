import type { Choice } from '../schema';

/** Returns '' if the choice is available, otherwise the reason. `cost` is the credits the player must be able to pay. */
export function choiceBlock(c: Choice, credits: number, stats: Record<string, number>): string {
  if (c.need && !stats[c.need]) return `Needs ${c.needLabel}`;
  if (c.cost && credits < c.cost) return `Needs ${c.cost.toLocaleString()} cr`;
  return '';
}
