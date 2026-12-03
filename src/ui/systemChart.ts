// System screen header for the real layout (ISL-63 AC3): the three boundaries in AU and light-time. The chart itself is the 3D
// system map (systemMap3d.ts, ISL-147), which replaced the flat log-scale chart.
import type { RealDetail } from '../sim/game/realDetail';
import { distanceReadout } from '../sim/game/scale';

/** Header rows for the system screen: the three boundaries, in AU and light-time. */
export function boundaryRows(det: RealDetail): string {
  const row = (label: string, au: number) => { const r = distanceReadout(au * 149597870.7); return `<div class="row"><span>${label}</span><b>${r.main}${r.au && r.au !== r.main ? ` · ${r.au}` : ''} · ${r.light}</b></div>`; };
  const b = det.real.bounds;
  return row('Planetary zone', b.planetaryAU) + row('Heliopause', b.heliopauseAU) + row('Gravitational edge', b.gravEdgeAU)
    + `<div class="dim">Map: distance from the focus on a log scale; bodies drawn far larger than true scale until you zoom in.</div>`;
}
