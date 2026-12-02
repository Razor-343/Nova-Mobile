// The pilot's own places the galaxy map marks at every zoom (ISL-141, Addendum E1.3: "your systems ... gates"), alongside the
// route and mission targets it already marks. Read from the pilot's state only; the map draws them.
import { P } from './state';

export interface PilotMarks {
  /** Systems where the pilot holds an outpost or a station. */
  holdings: number[];
  /** Systems with one of the pilot's gateways (ISL-67), built or building. */
  gates: number[];
}
export function pilotMarks(): PilotMarks {
  const bySite = new Map((P.bases?.list ?? []).map(h => [h.id, h.sys]));
  const holdings = [...new Set(bySite.values())];
  const gates = [...new Set((P.gates?.list ?? []).map(g => bySite.get(g.holding)).filter((s): s is number => s !== undefined))];
  return { holdings, gates };
}
