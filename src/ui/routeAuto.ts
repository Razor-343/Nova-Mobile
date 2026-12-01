// Route autopilot (design 6.3: "tap a destination, see the jump chain and fuel cost, then autopilot through it").
// The arena's autopilot flies to a body inside the system; this layer, each frame, points it at the jump point for the next
// hop (outside the star's jump limit, facing the next system), starts the jump, and repeats in the next system until the
// route is done, fuel runs out, or the player takes the controls. It only drives the public World API.
import { app } from './app';
import { t } from '../core/i18n';
import { P } from '../sim/game/state';
import { galaxy, Body } from '../sim/game/galaxy';
import type { World } from '../render/scene';
import { starDetour } from './routeModel';
import { routePlotting } from '../sim/game/navigation';

let active = false;
let jumpPoint: Body | null = null;
let target: [number, number] = [0, 0];
let blockedToast = 0;

export const routeActive = (): boolean => active;
export function cancelRoute(world?: World): void {
  const w = world ?? app.world; active = false; blockedToast = 0;
  if (jumpPoint && w && w.nav === jumpPoint) { w.nav = null; w.autopilot = false; w.cruise = false; }
  jumpPoint = null;
}

/** Starts the autopilot along the plotted route. Returns '' or the reason it cannot start. */
export function engageRoute(): string {
  const w = app.world;
  if (P.routeTo === null || P.routeTo === P.sys) return t('route.none');
  if (w.nextHop() < 0 && !routePlotting(P.sys, P.routeTo)) return t('route.none');
  if (P.fuel < w.jumpCost()) return t('route.noFuel');
  active = true; jumpPoint = null; blockedToast = 0; return '';
}

/** A marker body at the jump point for the next hop: far enough from the star for the drive, on the side facing the next system. */
function jumpPointFor(w: World, hop: number): Body {
  const g = galaxy(), sys = g[P.sys], to = g[hop];
  const a = Math.atan2(to.y - sys.y, to.x - sys.x), d = w.arena.jumpLimit() + 500;
  return { id: 'jump-point', idx: -1, sysId: P.sys, kind: 'planet', sub: 'rock', name: t('route.jumpPoint', { system: to.name }), parent: -1, orbitR: d, a0: a, w: 0, radius: 0,
    x: 0, z: 0, sites: [], faction: 'none', seed: 0, color: 0x40e0ff, res: {}, grav: 0, hot: false, ring: false, desc: '' };
}
/** The jump point in the arena now: measured from the star, which the real layout's co-moving frame moves (ISL-63). */
function jumpTarget(w: World, jp: Body): [number, number] { const st = w.det.bodies[0]; return [st.x + Math.cos(jp.a0) * jp.orbitR, st.z + Math.sin(jp.a0) * jp.orbitR]; }

/** Call every frame while the world runs. */
export function tickRoute(w: World): void {
  if (!active) return;
  if (w.jumping) return; // spooling; the next system's first frame picks the route up again
  const hop = w.nextHop();
  if (hop < 0 && routePlotting(P.sys, P.routeTo)) return; // a far route is plotted a slice a frame; wait for it
  if (hop < 0 || P.routeTo === null) { app.toast(t('route.done')); cancelRoute(w); return; }
  if (P.fuel < w.jumpCost()) { app.toast(t('route.noFuel')); cancelRoute(w); return; }
  const p = w.player;
  if (!jumpPoint || jumpPoint.sysId !== P.sys || jumpPoint.name !== t('route.jumpPoint', { system: galaxy()[hop].name })) {
    jumpPoint = jumpPointFor(w, hop); w.nav = jumpPoint; w.autopilot = true;
  }
  const jp = jumpPoint, far = w.arena.starDist(p.x, p.z) > w.arena.jumpLimit(), st = w.det.bodies[0];
  target = jumpTarget(w, jp); jp.x = target[0]; jp.z = target[1];
  if (!far) { // fly round the star rather than through its heat (starDetour works star-centred)
    const safe = (st?.radius ?? 1000) * 1.8, wp = starDetour(p.x - st.x, p.z - st.z, target[0] - st.x, target[1] - st.z, safe), aim = wp ? [wp[0] + st.x, wp[1] + st.z] : target;
    jp.x = aim[0]; jp.z = aim[1];
    if (!w.autopilot && Math.hypot(p.x - aim[0], p.z - aim[1]) < 300) w.autopilot = true; // reached a waypoint: carry on
  }
  if (far) { // clear of the star: jump, unless someone is shooting at us
    if (w.hostileNear(1200)) { if (P.clock - blockedToast > 6) { blockedToast = P.clock; app.toast(t('route.hostile')); } return; }
    w.startJump(); return;
  }
  if (!w.autopilot) { app.toast(t('route.off')); cancelRoute(w); } // the player took the controls
}
