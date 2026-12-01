// Galaxy-map route planning (design 6.3), pure: the jump chain to a destination with its fuel cost, the region the
// player's fuel can reach, and the best trade margin on offer from the current system.
import { galaxy, route, allSites, price, stock, Site } from '../sim/game/galaxy';
import { galaxySize, isScaled, planFor, routeEstimate } from '../sim/game/galaxyScale';
import { COMMODITY } from '../content/tables';

export interface Leg { from: number; to: number; fuel: number; /** fuel left after this jump (may go negative: out of range) */ left: number }
export interface Plan {
  chain: number[]; legs: Leg[]; jumps: number; fuel: number; /** fuel short of the whole route, 0 when it is affordable */ short: number; reachable: boolean;
  /** The route of a far crossing in a huge galaxy is still being plotted: `jumps` and `fuel` are estimates and there are no legs yet. */
  plotting: boolean;
}

/** The jump chain from `from` to `to`, with fuel per jump (`cost`) against the `have` in the tanks. Empty chain when there is no route or nothing to do. */
export function planRoute(from: number, to: number, cost: number, have: number): Plan {
  const sliced = from !== to && isScaled(galaxySize()) ? planFor(from, to) : null;
  const chain = from === to ? [] : sliced ? sliced.path : route(from, to), plotting = !!sliced?.plotting;
  const legs: Leg[] = []; let at = from, left = have;
  for (const id of chain) { left -= cost; legs.push({ from: at, to: id, fuel: cost, left }); at = id; }
  const jumps = plotting ? routeEstimate(sliced!) : chain.length, fuel = jumps * cost, short = Math.max(0, fuel - have);
  return { chain, legs, jumps, fuel, short, reachable: !plotting && chain.length > 0 && short <= 1e-9, plotting };
}

/** Systems reachable with `have` fuel at `cost` per jump, with the jump count to each (the player's own system is 0). */
export function reachable(from: number, cost: number, have: number): Map<number, number> {
  const maxJumps = cost > 0 ? Math.floor(have / cost + 1e-9) : 0; const g = galaxy();
  const seen = new Map<number, number>([[from, 0]]); const q = [from];
  while (q.length) { const c = q.shift()!; const d = seen.get(c)!; if (d >= maxJumps) continue; for (const l of g[c].links) if (!seen.has(l)) { seen.set(l, d + 1); q.push(l); } }
  return seen;
}

export interface Margin { commodity: string; from: Site; to: Site; toSys: number; gain: number; jumps: number }
const lawful = (s: Site) => s.services.includes('market') && !s.services.includes('black');

/**
 * The best margin per tonne for a lawful good bought in `fromSys` and sold in a system up to `maxJumps` away, by the
 * markets' own list prices on `day`. Null when nothing profitable is within reach.
 */
export function bestMargin(fromSys: number, day: number, maxJumps = 3, within?: Set<number>): Margin | null {
  const origin = allSites(fromSys).filter(lawful); if (!origin.length) return null;
  const g = galaxy(); const seen = new Map<number, number>([[fromSys, 0]]); const q = [fromSys];
  while (q.length) { const c = q.shift()!; const d = seen.get(c)!; if (d >= maxJumps) continue; for (const l of g[c].links) if (!seen.has(l)) { seen.set(l, d + 1); q.push(l); } }
  let best: Margin | null = null;
  for (const [sys, jumps] of seen) {
    if (sys === fromSys || (within && !within.has(sys))) continue;
    for (const to of allSites(sys)) {
      if (!lawful(to)) continue;
      for (const from of origin) for (const c of stock(from)) {
        if (COMMODITY[c]?.illegal) continue;
        const gain = price(to, c, day) - price(from, c, day);
        if (gain > (best?.gain ?? 0)) best = { commodity: c, from, to, toSys: sys, gain, jumps };
      }
    }
  }
  return best;
}

/**
 * A waypoint that keeps a straight flight from (px,pz) to (tx,tz) outside `safe` units of the star at the origin, or null when
 * the direct line already clears it. The waypoint sits just outside the safe radius on the side the line would have passed.
 */
export function starDetour(px: number, pz: number, tx: number, tz: number, safe: number): [number, number] | null {
  const dx = tx - px, dz = tz - pz, len2 = dx * dx + dz * dz; if (len2 < 1) return null;
  const u = Math.max(0, Math.min(1, -(px * dx + pz * dz) / len2)), cx = px + dx * u, cz = pz + dz * u, d = Math.hypot(cx, cz);
  if (d >= safe) return null;
  const nx = d < 1 ? -dz : cx, nz = d < 1 ? dx : cz, m = Math.hypot(nx, nz) || 1;
  return [nx / m * safe * 1.15, nz / m * safe * 1.15];
}
