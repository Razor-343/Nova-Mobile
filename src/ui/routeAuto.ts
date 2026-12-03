// Route autopilot (design 6.3: "tap a destination, see the jump chain and fuel cost, then autopilot through it").
// The arena's autopilot flies to a body inside the system; this layer, each frame, points it at the gate for the next hop
// (ISL-145: past the habitable zone, on the bearing of the next system), the arena makes the jump when the ship flies into it,
// and it repeats in the next system until the route is done, fuel runs out, or the player takes the controls. It only drives
// the public World API.
import { app } from './app';
import { t } from '../core/i18n';
import { P } from '../sim/game/state';
import type { Body } from '../sim/game/galaxy';
import type { World } from '../render/scene';
import { starDetour } from './routeModel';
import { routePlotting } from '../sim/game/navigation';

let active = false;
let jumpPoint: Body | null = null;
let target: [number, number] = [0, 0];

export const routeActive = (): boolean => active;
export function cancelRoute(world?: World): void {
  const w = world ?? app.world; active = false;
  if (jumpPoint && w && w.nav === jumpPoint) { w.nav = null; w.autopilot = false; w.cruise = false; }
  jumpPoint = null;
}

/** Starts the autopilot along the plotted route. Returns '' or the reason it cannot start. */
export function engageRoute(): string {
  const w = app.world;
  if (P.routeTo === null || P.routeTo === P.sys) return t('route.none');
  if (w.nextHop() < 0 && !routePlotting(P.sys, P.routeTo)) return t('route.none');
  if (P.fuel < w.jumpCost()) return t('route.noFuel');
  active = true; jumpPoint = null; return '';
}

/**
 * A marker body at the gate for the next hop (ISL-145: jumps leave from gates). The gate stands past the habitable zone on the bearing of
 * the next system; the autopilot flies into it and the arena makes the jump when the ship is inside the gate's capture range.
 */
function jumpPointFor(hop: number, name: string): Body {
  return { id: `route-gate:${hop}`, idx: -1, sysId: P.sys, kind: 'planet', sub: 'gate', name, parent: -1, orbitR: 0, a0: 0, w: 0, radius: 0,
    x: 0, z: 0, sites: [], faction: 'none', seed: 0, color: 0x40e0ff, res: {}, grav: 0, hot: false, ring: false, desc: '' };
}

/** Call every frame while the world runs. */
export function tickRoute(w: World): void {
  if (!active) return;
  if (w.jumping) return; // passing the gate; the next system's first frame picks the route up again
  const hop = w.nextHop();
  if (hop < 0 && routePlotting(P.sys, P.routeTo)) return; // a far route is plotted a slice a frame; wait for it
  if (hop < 0 || P.routeTo === null) { app.toast(t('route.done')); cancelRoute(w); return; }
  if (P.fuel < w.jumpCost()) { app.toast(t('route.noFuel')); cancelRoute(w); return; }
  const g = w.arena.gateTo(hop);
  if (!g) { app.toast(t('route.off')); cancelRoute(w); return; }
  const p = w.player;
  if (!jumpPoint || jumpPoint.sysId !== P.sys || jumpPoint.id !== `route-gate:${hop}`) { jumpPoint = jumpPointFor(hop, g.name); w.nav = jumpPoint; w.autopilot = true; }
  const jp = jumpPoint, gp = w.arena.gatePos(g), st = w.det.bodies[0];
  target = [gp.x, gp.z]; jp.x = target[0]; jp.z = target[1];
  if (w.arena.starDist(p.x, p.z) < w.arena.jumpLimit()) { // fly round the star rather than through its heat (starDetour works star-centred)
    const safe = (st?.radius ?? 1000) * 1.8, wp = starDetour(p.x - st.x, p.z - st.z, target[0] - st.x, target[1] - st.z, safe), aim = wp ? [wp[0] + st.x, wp[1] + st.z] : target;
    jp.x = aim[0]; jp.z = aim[1];
    if (!w.autopilot && Math.hypot(p.x - aim[0], p.z - aim[1]) < 300) w.autopilot = true; // reached a waypoint: carry on
  }
  if (!w.autopilot && Math.hypot(p.x - gp.x, p.z - gp.z) > 400) { app.toast(t('route.off')); cancelRoute(w); } // the player took the controls
  else if (!w.autopilot) w.autopilot = true; // at the gate: fly on into its capture range
}
