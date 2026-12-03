// Reads the game for the interiors (ISL-186): which station body you are docked at and what its interior is made of.
// The generator (stations.ts) stays pure; this is the only place that knows about bodies, holdings and the player.
import type { World } from '../render/scene';
import type { Body } from '../sim/game/galaxy';
import { holdingById } from '../sim/game/bases';
import { rep } from '../sim/game/state';
import { applyLocks, generateStation, type StationInput } from './stations';
import type { InteriorLayout } from './generate';

/** The station body in dock range (the HUD's DOCK context), or null. */
export function dockedStation(w: World): Body | null {
  const c = w.context; return c.kind === 'body' && c.label === 'DOCK' && c.body?.kind === 'station' ? (c.body as unknown as Body) : null;
}

/** What a station body's interior is built from: a player station's modules, or an NPC station's type, faction and services. */
export function stationInputOf(b: Body): StationInput | null {
  const s = b.sites[0]; if (b.kind !== 'station' || !s) return null;
  if (b.holding !== undefined) {
    const h = holdingById(b.holding); if (!h) return null;
    return { kind: 'player', id: h.id, modules: h.modules.map(m => ({ id: m.id, state: m.state })), services: s.services };
  }
  return { kind: 'npc', id: s.id, type: b.sub, faction: s.faction, services: s.services };
}

/** The layout the player walks in: generated, then the doors their standing closes. */
export const stationLayoutFor = (i: StationInput): InteriorLayout => applyLocks(generateStation(i), rep);
