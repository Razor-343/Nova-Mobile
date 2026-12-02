// Shared setup for the ISL-67 gateway suites: two stations at stars within a link's range, each with a built gate ring.
import { advance } from '../bases/helpers';
import '../assets/helpers';
import { newPlayer, P } from '../../src/sim/game/state';
import { galaxy, systemDetail, Body } from '../../src/sim/game/galaxy';
import { claim, holdingSiteId } from '../../src/sim/game/bases';
import { buildNow, station } from '../bases/helpers';
import { Holding } from '../../src/sim/game/baseTypes';
import { bodySite } from '../../src/sim/game/gateSite';
import { lyBetweenSystems, linkGates } from '../../src/sim/game/gateways';
import { storeAt } from '../../src/sim/game/assets';
import { GATE } from '../../src/content/data/gateways';
import type { GateSizeId } from '../../src/content/data/gateways';
import { setLayout } from '../../src/sim/game/layout';
import { FACTION } from '../../src/content/tables';
import { systemOwner } from '../../src/sim/game/war';

/** A body in `sys` where a gate may stand, if any. */
const host = (sys: number): Body | undefined => systemDetail(sys).bodies.find(b => (b.kind === 'planet' || b.kind === 'moon') && b.sub !== 'gas' && bodySite(sys, b.id).ok);

/** The first pair of systems (in id order) that are at least `minLy` and at most `maxLy` apart, each with a legal host body. */
export function gateSystems(opts: { minLy?: number; maxLy?: number; skip?: number; owner?: 'faction' | 'free'; layout?: 'legacy' | 'real' } = {}): { a: number; b: number; ha: Body; hb: Body; ly: number } {
  const { minLy = 3, maxLy = GATE.maxLinkLy, owner } = opts; let skip = opts.skip ?? 0;
  setLayout(opts.layout ?? 'legacy');
  const g = galaxy();
  const ok = (id: number) => { const pirate = FACTION[systemOwner(id)]?.pirate; return !pirate && (owner !== 'faction' || (FACTION[systemOwner(id)] && !pirate)) && (owner !== 'free' || !FACTION[systemOwner(id)]) && g[id].danger <= 0.5; };
  for (const s of g) {
    if (!ok(s.id) || s.dark) continue;
    const ha = host(s.id); if (!ha) continue;
    for (const t of g) {
      if (t.id <= s.id || !ok(t.id) || t.dark) continue;
      const ly = lyBetweenSystems(s.id, t.id); if (ly < minLy || ly > maxLy) continue;
      const hb = host(t.id); if (hb && skip-- <= 0) return { a: s.id, b: t.id, ha, hb, ly };
    }
  }
  throw new Error('no gate-capable pair of systems');
}

/** A station with a core, its crew, and a gate of `size` built on `body`. The player is pulled to `body`'s system to claim it. */
export function gateStation(body: Body, size: GateSizeId, stockHe = 100): Holding {
  P.sys = body.sysId;
  const r = claim(body, 'orbit'); if (!r.ok) throw new Error(r.msg);
  const h = P.bases.list[P.bases.list.length - 1];
  station(h, 'engineer', 3);
  buildNow(h, 'core'); buildNow(h, size);
  storeAt(holdingSiteId(h)).cargo.helium = stockHe;
  return h;
}

/** Two linked gates. The player starts at the first one's system. */
export function gatePair(size: GateSizeId = 'gate_m', opts: Parameters<typeof gateSystems>[0] = {}) {
  const c = gateSystems(opts);
  newPlayer('Tester', c.a, opts.layout ?? 'legacy'); P.credits = 1e9; P.visited = [c.a, c.b];
  const A = gateStation(c.ha, size), B = gateStation(c.hb, size);
  P.sys = c.a;
  const r = linkGates(A, B); if (!r.ok) throw new Error(r.msg);
  return { ...c, A, B };
}
export { advance };
