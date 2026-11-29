// Market price deltas (design 6.3), as pure functions: how a price compares with the last station visited, with the galaxy
// average (when the player knows it) and with what the player paid. The panel only formats what this returns.

export type Dir = 'up' | 'down' | 'flat';
export interface Delta { diff: number; pct: number; dir: Dir }
export type Tone = 'good' | 'bad' | 'flat';
/** Moves smaller than this fraction count as "flat" so the screen is not full of noise. */
export const FLAT_BAND = 0.02;

/** `now` against `ref`. Null when there is nothing to compare with. */
export function delta(now: number, ref: number | null | undefined): Delta | null {
  if (ref === null || ref === undefined || !(ref > 0) || !Number.isFinite(now)) return null;
  const diff = now - ref, pct = diff / ref;
  return { diff, pct, dir: Math.abs(pct) < FLAT_BAND ? 'flat' : diff > 0 ? 'up' : 'down' };
}

/** Whether a move is good for the player: a lower price is good when buying, a higher one when selling. */
export function tone(d: Delta | null, side: 'buy' | 'sell'): Tone {
  if (!d || d.dir === 'flat') return 'flat';
  return (d.dir === 'down') === (side === 'buy') ? 'good' : 'bad';
}

export const ARROW: Record<Dir, string> = { up: '▲', down: '▼', flat: '▬' };
/** "▲ 12%" style label (whole percent; flat shows no number). */
export function pctLabel(d: Delta): string { return d.dir === 'flat' ? ARROW.flat : `${ARROW[d.dir]} ${Math.round(Math.abs(d.pct) * 100)}%`; }
/** "▲ +9" style label in credits per tonne. */
export function diffLabel(d: Delta): string { return d.dir === 'flat' ? ARROW.flat : `${ARROW[d.dir]} ${d.diff > 0 ? '+' : '-'}${Math.round(Math.abs(d.diff)).toLocaleString('en-US')}`; }

export interface RowInput {
  id: string; name: string; illegal: boolean; inStock: boolean; have: number;
  /** price to buy a tonne here */ buy: number; /** price received per tonne here */ sell: number;
  /** average price paid per tonne for the cargo held, null when none */ paid: number | null;
  /** the same commodity's price at the last station visited, null when unknown */ last: number | null;
  /** galaxy average, null when the player does not know it (Trade III) */ avg: number | null;
  canSell: boolean; econ: 'low' | 'high' | '';
}
export interface Row extends RowInput {
  /** buy price here vs the last station */ vsLast: Delta | null;
  /** buy price here vs the galaxy average */ vsAvg: Delta | null;
  /** sale price vs what the player paid ("you bought at X") */ profit: Delta | null;
  /** best margin on offer for one tonne bought here, used to sort */ rank: number;
}

export function buildRow(i: RowInput): Row {
  const vsLast = i.inStock ? delta(i.buy, i.last) : null;
  const vsAvg = i.inStock ? delta(i.buy, i.avg) : null;
  const profit = i.have > 0 && i.canSell ? delta(i.sell, i.paid) : null;
  return { ...i, vsLast, vsAvg, profit, rank: (i.have > 0 && profit ? profit.diff * i.have : 0) + (vsAvg && vsAvg.dir === 'down' ? -vsAvg.pct : 0) };
}

/** Rows shown: held goods first (biggest profit first), then goods for sale, cheapest relative to average first; cargo with no buyer stays listed. */
export function sortRows(rows: Row[]): Row[] {
  return rows.filter(r => r.inStock || r.have > 0).sort((a, b) => Number(b.have > 0) - Number(a.have > 0) || b.rank - a.rank || a.name.localeCompare(b.name));
}

/** Tonnes a long-press buys or sells: as many as the hold, credits or cargo allow. */
export function maxBuy(price: number, credits: number, free: number): number { return price > 0 ? Math.max(0, Math.min(free, Math.floor(credits / price))) : 0; }
