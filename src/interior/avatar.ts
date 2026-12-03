// Avatar movement for interiors: pure and DOM-free so the rules are unit-testable. The player is a circle on the layout grid (metres, x/z plane).
// Gravity mode walks on the deck; zero-g mode (drive off, away from a dock) floats: input adds thrust, velocity decays slowly, and a bump kills the speed
// along the wall rather than bouncing, so a drifting avatar never leaves the walkable space.
// First person (ISL-198): the avatar also carries look pitch and roll. In zero-g, `stepAvatar(..., sixDof = true)` thrusts along the view (forward, right
// and up of the camera, roll included), so W goes where you look. Large hulls have decks: `deck` picks the walk grid layer, ladders and lifts change it.
import { CELL_M } from './rooms';
import type { InteriorLayout } from './generate';

export interface Avatar {
  x: number; z: number; vx: number; vz: number; /** Height above the deck (zero-g only), metres. */ y: number; vy: number; /** Facing, radians (0 = +x). */ yaw: number;
  /** First-person look: pitch (+ up) and roll, radians. Third person ignores both. */ pitch: number; roll: number;
  /** Deck the avatar stands on (0 = the lowest; one-deck layouts stay on 0). */ deck: number;
}
export interface MoveInput { /** Joystick or WASD, each -1..1: forward/back (move) and strafe. */ move: number; strafe: number; /** Zero-g only: -1 down, +1 up. */ rise: number; }
/** A ladder or lift cell joining two decks (generate.ts fills `layout.lifts`; absent on one-deck layouts). */
export interface Lift { x: number; y: number; from: number; to: number; kind: 'ladder' | 'lift' }

export const RADIUS = 0.35, WALK_SPEED = 3, FLOAT_ACCEL = 4, FLOAT_MAX = 3.2, FLOAT_DRAG = 0.35, CEILING = 2.2;
/** Deck spacing in metres: deck `d` floors at y = d * DECK_H (the scene draws decks at the same height). */
export const DECK_H = 3;
/** Eye height walking, and the look pitch limit (just short of straight up or down). */
export const EYE_H = 1.6, PITCH_MAX = 1.45;

export const decksOf = (l: InteriorLayout): number => (l as { decks?: number }).decks ?? 1;
export const liftsOf = (l: InteriorLayout): readonly Lift[] => (l as { lifts?: Lift[] }).lifts ?? [];

export function spawnAvatar(l: InteriorLayout): Avatar {
  const deck = (l.spawn as { deck?: number }).deck ?? 0;
  return { x: (l.spawn.x + 0.5) * CELL_M, z: (l.spawn.y + 0.5) * CELL_M, vx: 0, vz: 0, y: 0, vy: 0, yaw: 0, pitch: 0, roll: 0, deck };
}
/** True when cell (cx, cz) of `deck` is walkable. */
export const walkCell = (l: InteriorLayout, cx: number, cz: number, deck = 0): boolean =>
  cx >= 0 && cz >= 0 && cx < l.w && cz < l.h && deck >= 0 && deck < decksOf(l) && l.walk[deck * l.w * l.h + cz * l.w + cx] === 1;
const walkable = (l: InteriorLayout, x: number, z: number, deck: number) => walkCell(l, Math.floor(x / CELL_M), Math.floor(z / CELL_M), deck);
/** True when a circle of RADIUS at (x, z) overlaps no wall cell. */
export function clear(l: InteriorLayout, x: number, z: number, deck = 0): boolean {
  for (const [dx, dz] of [[0, 0], [RADIUS, 0], [-RADIUS, 0], [0, RADIUS], [0, -RADIUS], [RADIUS * 0.7, RADIUS * 0.7], [-RADIUS * 0.7, RADIUS * 0.7], [RADIUS * 0.7, -RADIUS * 0.7], [-RADIUS * 0.7, -RADIUS * 0.7]]) if (!walkable(l, x + dx, z + dz, deck)) return false;
  return true;
}

/** The camera basis of a look (yaw, pitch, roll): forward, right and up unit vectors, y up. */
export function lookBasis(yaw: number, pitch: number, roll: number): { f: [number, number, number]; r: [number, number, number]; u: [number, number, number] } {
  const cp = Math.cos(pitch), f: [number, number, number] = [cp * Math.cos(yaw), Math.sin(pitch), cp * Math.sin(yaw)];
  const r0: [number, number, number] = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const u0: [number, number, number] = [r0[1] * f[2] - r0[2] * f[1], r0[2] * f[0] - r0[0] * f[2], r0[0] * f[1] - r0[1] * f[0]]; // r0 x f
  const c = Math.cos(roll), s = Math.sin(roll);
  return { f, r: [r0[0] * c + u0[0] * s, r0[1] * c + u0[1] * s, r0[2] * c + u0[2] * s], u: [u0[0] * c - r0[0] * s, u0[1] * c - r0[1] * s, u0[2] * c - r0[2] * s] };
}

/** Turn the first-person look by a screen drag (dx right, dy down, in radians). With roll the drag follows the tilted screen, as a helmet camera would. */
export function turnLook(a: Avatar, dx: number, dy: number, zeroG: boolean): void {
  const c = zeroG ? Math.cos(a.roll) : 1, s = zeroG ? Math.sin(a.roll) : 0;
  a.yaw += dx * c - dy * s; a.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, a.pitch - (dy * c + dx * s)));
}

/** Eye position of the first-person camera, metres (deck height included). */
export function eyeOf(a: Avatar, zeroG: boolean): { x: number; y: number; z: number } {
  return { x: a.x, y: a.deck * DECK_H + (zeroG ? 0.45 + a.y * 0.8 : EYE_H), z: a.z };
}

/** Advance the avatar by `dt` seconds. `yaw` is where the camera looks; input is relative to it.
 *  `sixDof` (first person, zero-g): thrust along the camera's forward, right and up, so pitch and roll steer the float. */
export function stepAvatar(l: InteriorLayout, a: Avatar, inp: MoveInput, dt: number, zeroG: boolean, sixDof = false): void {
  const len = Math.hypot(inp.move, inp.strafe), k = len > 1 ? 1 / len : 1;
  const fx = Math.cos(a.yaw), fz = Math.sin(a.yaw); // forward; right is (-fz, fx)
  let dx = (fx * inp.move - fz * inp.strafe) * k, dz = (fz * inp.move + fx * inp.strafe) * k, dy = inp.rise;
  if (zeroG && sixDof) {
    const b = lookBasis(a.yaw, a.pitch, a.roll), m = inp.move * k, s = inp.strafe * k;
    dx = b.f[0] * m + b.r[0] * s + b.u[0] * inp.rise; dy = b.f[1] * m + b.r[1] * s + b.u[1] * inp.rise; dz = b.f[2] * m + b.r[2] * s + b.u[2] * inp.rise;
  }
  if (zeroG) {
    a.vx += dx * FLOAT_ACCEL * dt; a.vz += dz * FLOAT_ACCEL * dt; a.vy += dy * FLOAT_ACCEL * dt;
    const drag = Math.exp(-FLOAT_DRAG * dt); a.vx *= drag; a.vz *= drag; a.vy *= drag;
    const s = Math.hypot(a.vx, a.vz); if (s > FLOAT_MAX) { a.vx *= FLOAT_MAX / s; a.vz *= FLOAT_MAX / s; }
    a.vy = Math.max(-FLOAT_MAX, Math.min(FLOAT_MAX, a.vy));
  } else { a.vx = dx * WALK_SPEED; a.vz = dz * WALK_SPEED; a.vy = 0; a.y = 0; a.roll = 0; }
  // Move each axis on its own so the avatar slides along walls.
  const nx = a.x + a.vx * dt; if (clear(l, nx, a.z, a.deck)) a.x = nx; else a.vx = 0;
  const nz = a.z + a.vz * dt; if (clear(l, a.x, nz, a.deck)) a.z = nz; else a.vz = 0;
  if (zeroG) { a.y += a.vy * dt; if (a.y < 0) { a.y = 0; a.vy = Math.max(0, a.vy); } else if (a.y > CEILING) { a.y = CEILING; a.vy = Math.min(0, a.vy); } }
}

/** The ladder or lift under the avatar on its current deck, or null. */
export function liftAt(l: InteriorLayout, a: Avatar): Lift | null {
  const cx = Math.floor(a.x / CELL_M), cz = Math.floor(a.z / CELL_M);
  return liftsOf(l).find(q => q.x === cx && q.y === cz && (q.from === a.deck || q.to === a.deck)) ?? null;
}
/** How close (metres, floor plan) the avatar must be to a ladder or lift it aims at to ride it. */
export const LIFT_REACH = 1.5;
/** Ride a ladder or lift (default: the one underfoot) to its other deck, arriving on its cell. False when there is none in reach, it does not serve
 *  this deck, or the far end is blocked. */
export function takeLift(l: InteriorLayout, a: Avatar, q: Lift | null = liftAt(l, a)): boolean {
  if (!q || (q.from !== a.deck && q.to !== a.deck)) return false;
  const x = (q.x + 0.5) * CELL_M, z = (q.y + 0.5) * CELL_M, to = q.from === a.deck ? q.to : q.from;
  if (Math.hypot(x - a.x, z - a.z) > LIFT_REACH || !clear(l, x, z, to)) return false;
  a.x = x; a.z = z; a.deck = to; a.vx = a.vz = a.vy = 0; a.y = 0; return true;
}
