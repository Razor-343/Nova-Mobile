import { it } from 'vitest';
import { galaxy } from '../../src/sim/game/galaxy';
(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
import { setFormed } from '../../src/sim/game/formation';
for (const f of [false, true]) it('deg'+f, () => { setFormed(f);
  const g = galaxy().slice(0, 180); const deg: Record<number, number> = {}; let tot = 0, len = 0, n = 0;
  for (const s of g) { deg[s.links.length] = (deg[s.links.length] ?? 0) + 1; tot += s.links.length; for (const l of s.links) { len += Math.hypot(s.x - g[l].x, s.y - g[l].y); n++; } }
  // mean hops (BFS) over all pairs
  let hs = 0, hp = 0; for (const a of g) { const d = new Map([[a.id, 0]]); const q = [a.id]; while (q.length) { const c = q.shift()!; for (const l of g[c].links) if (!d.has(l)) { d.set(l, d.get(c)! + 1); q.push(l); } } for (const v of d.values()) { hs += v; hp++; } }
  console.log('DEG', JSON.stringify(deg), 'mean', (tot / 180).toFixed(2), 'meanLen', (len / n).toFixed(0), 'meanHops', (hs / hp).toFixed(2));
});
