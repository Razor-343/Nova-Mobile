// Ambient figures of station interiors (ISL-186): every NPC is one instance of a shared body and head mesh, so the whole crowd is two draw calls and four buffers.
// Living stations (ISL-195): the station profile sets how many there are (population band) and how many walk between rooms (routes.ts); the galaxy clock's
// hour sets the shift, so fewer are on their feet at night. Walkers run on wall time since the galaxy epoch, so a station keeps its rhythm whether or not
// you are inside. They block nothing; there is no dialogue. Disposed with the scene by disposeObject (InstancedMesh included).
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { CELL_M } from './rooms';
import { hash32, type InteriorLayout, type Npc } from './generate';
import { routeBetween, walkerAt, WALK_SPEED } from './routes';
import { clockState, galaxyDays, wallNow } from '../sim/clock';
import { POP_BANDS } from '../content/data/stationProfiles';
import { bandOfPopulation, shiftShare, type StationProfile } from '../sim/game/stationProfile';

/** Interior budget: every figure is an instance of one body and one head mesh, so this bounds the per-frame matrix work, not draw calls. */
export const MAX_FIGURES = 40;
/** The band a layout without a profile is drawn at: the density stations.ts places figures at. */
const BASE_BAND = 2;

/** A figure of the crowd: a placed NPC, or an extra walker a busy station adds. `route` set = a walker; `shift` 0..1 = how late in the
 *  night it still walks (it walks while shift < shiftShare(hour)). */
export interface Figure extends Npc {
  shift: number;
  /** A walker: back and forth along these points (cell units, x0, y0, x1, y1, ...) at `speed` cells/s; (x, y) is its home spot, the first point. */
  route?: { pts: readonly number[]; speed: number };
}

/** `tick(seconds, galaxyHours?)` poses the crowd `seconds` after the interior opened, at galaxy-clock hour `galaxyHours` (read from the clock when
 *  omitted); `positions` holds every figure's (x, y) in cells after the last pose and `walking` how many were walking (tests). */
export interface NpcCrowd extends THREE.Group { userData: { tick(seconds: number, galaxyHours?: number): void; positions: Float32Array; figures: readonly Figure[]; walking: number } }

/** Whether a straight leg stays on walkable cells of deck 0 (the routes run along the main spine). */
function clear(l: InteriorLayout, pts: readonly number[]): boolean {
  for (let k = 2; k < pts.length; k += 2) {
    const ax = pts[k - 2], ay = pts[k - 1], n = Math.ceil(Math.hypot(pts[k] - ax, pts[k + 1] - ay) * 4) || 1;
    for (let j = 0; j <= n; j++) {
      const x = Math.floor(ax + (pts[k] - ax) * j / n), y = Math.floor(ay + (pts[k + 1] - ay) * j / n);
      if (x < 0 || y < 0 || x >= l.w || y >= l.h || l.walk[y * l.w + x] !== 1) return false;
    }
  }
  return true;
}

/** Who is in a station and who walks where: pure, deterministic per layout and population band. The layout's own figures are the settled band;
 *  a sparser station keeps a subset, a busier one adds walkers up to MAX_FIGURES. */
export function planCrowd(l: InteriorLayout, profile?: Pick<StationProfile, 'population'>): Figure[] {
  const bandIndex = profile ? bandOfPopulation(profile.population) : BASE_BAND, band = POP_BANDS[bandIndex];
  const rng = new Rng(hash32(`crowd|${l.seed}|${bandIndex}`)), base = l.npcs;
  const open = l.rooms.filter(r => r.status !== 'building' && !l.locks.some(k => k.roomId === r.id));
  const want = Math.min(MAX_FIGURES, Math.round(base.length * band.crowd / POP_BANDS[BASE_BAND].crowd));
  const out: Figure[] = base.slice(0, Math.min(want, base.length)).map(p => ({ ...p, shift: rng.next() }));
  const route = (f: Figure, fromId: string): boolean => {
    const from = open.find(r => r.id === fromId), others = open.filter(r => r !== from); if (!from || !others.length) return false;
    const pts = routeBetween(l, from, others[Math.floor(rng.next() * others.length)], rng); if (!clear(l, pts)) return false;
    f.route = { pts, speed: WALK_SPEED.min + rng.next() * (WALK_SPEED.max - WALK_SPEED.min) }; f.x = pts[0]; f.y = pts[1]; return true;
  };
  for (const f of out) if (rng.next() < band.walkers) route(f, f.roomId);
  // A busy station: more people than the rooms hold standing, so the extras are all on the move.
  for (let k = 0; out.length < want && open.length > 1 && k < want * 3; k++) {
    const home = open[Math.floor(rng.next() * open.length)], f: Figure = { id: `walker#${k}`, roomId: home.id, x: 0, y: 0, tint: base[k % Math.max(1, base.length)]?.tint ?? 0xd8b080, phase: rng.next() * 6.28, shift: rng.next() };
    if (route(f, home.id)) out.push(f);
  }
  return out;
}

export function buildNpcs(l: InteriorLayout, profile?: Pick<StationProfile, 'population'>): NpcCrowd {
  // A layout may carry its station's profile (StationInput.profile, ISL-194 copies it through); an explicit one wins.
  const figures = planCrowd(l, profile ?? (l as { profile?: StationProfile }).profile), n = figures.length, g = new THREE.Group() as NpcCrowd;
  const body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 0.6, 2, 6), new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshLambertMaterial({ color: 0xf0d0b0 }), n);
  const c = new THREE.Color(); figures.forEach((p, k) => { body.setColorAt(k, c.setHex(p.tint)); });
  const o = new THREE.Object3D(), at = { x: 0, y: 0, heading: 0 }, positions = new Float32Array(n * 2);
  const t0 = (wallNow() - clockState().epoch) / 1000; // wall seconds since the galaxy epoch: where every walker is right now
  const pose = (t: number, galaxyHours = galaxyDays() * 24) => {
    const share = shiftShare(galaxyHours); let walking = 0;
    figures.forEach((p, k) => {
      let x = p.x, y = p.y, yaw: number, bob = 0, sway = 0;
      if (p.route && p.shift < share) {
        walkerAt(p.route.pts, p.route.speed, t0 + t + p.phase * 10, at); x = at.x; y = at.y; yaw = -at.heading; bob = Math.abs(Math.sin((t + p.phase) * 7)) * 0.04; walking++;
      } else { sway = Math.sin(t * 0.9 + p.phase); yaw = p.phase + Math.sin(t * 0.25 + p.phase) * 0.9; } // off shift, a walker waits at its home spot
      positions[k * 2] = x; positions[k * 2 + 1] = y;
      o.position.set(x * CELL_M + sway * 0.03, 0.6 + bob, y * CELL_M); o.rotation.set(0, yaw, sway * 0.04); o.updateMatrix(); body.setMatrixAt(k, o.matrix);
      o.position.set(x * CELL_M + sway * 0.03, 1.4 + bob + Math.sin(t * 1.3 + p.phase) * 0.01, y * CELL_M); o.updateMatrix(); head.setMatrixAt(k, o.matrix);
    });
    body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true; g.userData.walking = walking;
  };
  body.frustumCulled = head.frustumCulled = false; // instances sit anywhere in the station; the geometry's own sphere is at the origin
  g.add(body, head); g.userData = { tick: pose, positions, figures, walking: 0 }; pose(0);
  return g;
}
