// Avatar movement for interiors: pure and DOM-free so the rules are unit-testable. The player is a circle on the layout grid (metres, x/z plane).
// Gravity mode walks on the deck; zero-g mode (drive off, away from a dock) floats: input adds thrust, velocity decays slowly, and a bump kills the speed
// along the wall rather than bouncing, so a drifting avatar never leaves the walkable space.
import { CELL_M } from './rooms';
import type { InteriorLayout } from './generate';

export interface Avatar { x: number; z: number; vx: number; vz: number; /** Height above the deck (zero-g only), metres. */ y: number; vy: number; /** Facing, radians (0 = +x). */ yaw: number; }
export interface MoveInput { /** Joystick or WASD, each -1..1: forward/back (move) and strafe. */ move: number; strafe: number; /** Zero-g only: -1 down, +1 up. */ rise: number; }

export const RADIUS = 0.35, WALK_SPEED = 3, FLOAT_ACCEL = 4, FLOAT_MAX = 3.2, FLOAT_DRAG = 0.35, CEILING = 2.2;

export function spawnAvatar(l: InteriorLayout): Avatar { return { x: (l.spawn.x + 0.5) * CELL_M, z: (l.spawn.y + 0.5) * CELL_M, vx: 0, vz: 0, y: 0, vy: 0, yaw: 0 }; }
const walkable = (l: InteriorLayout, x: number, z: number) => { const cx = Math.floor(x / CELL_M), cz = Math.floor(z / CELL_M); return cx >= 0 && cz >= 0 && cx < l.w && cz < l.h && l.walk[cz * l.w + cx] === 1; };
/** True when a circle of RADIUS at (x, z) overlaps no wall cell. */
export function clear(l: InteriorLayout, x: number, z: number): boolean {
  for (const [dx, dz] of [[0, 0], [RADIUS, 0], [-RADIUS, 0], [0, RADIUS], [0, -RADIUS], [RADIUS * 0.7, RADIUS * 0.7], [-RADIUS * 0.7, RADIUS * 0.7], [RADIUS * 0.7, -RADIUS * 0.7], [-RADIUS * 0.7, -RADIUS * 0.7]]) if (!walkable(l, x + dx, z + dz)) return false;
  return true;
}

/** Advance the avatar by `dt` seconds. `yaw` is where the camera looks; input is relative to it. */
export function stepAvatar(l: InteriorLayout, a: Avatar, inp: MoveInput, dt: number, zeroG: boolean): void {
  const len = Math.hypot(inp.move, inp.strafe), k = len > 1 ? 1 / len : 1;
  const fx = Math.cos(a.yaw), fz = Math.sin(a.yaw); // forward; right is (-fz, fx)
  const dx = (fx * inp.move - fz * inp.strafe) * k, dz = (fz * inp.move + fx * inp.strafe) * k;
  if (zeroG) {
    a.vx += dx * FLOAT_ACCEL * dt; a.vz += dz * FLOAT_ACCEL * dt; a.vy += inp.rise * FLOAT_ACCEL * dt;
    const drag = Math.exp(-FLOAT_DRAG * dt); a.vx *= drag; a.vz *= drag; a.vy *= drag;
    const s = Math.hypot(a.vx, a.vz); if (s > FLOAT_MAX) { a.vx *= FLOAT_MAX / s; a.vz *= FLOAT_MAX / s; }
    a.vy = Math.max(-FLOAT_MAX, Math.min(FLOAT_MAX, a.vy));
  } else { a.vx = dx * WALK_SPEED; a.vz = dz * WALK_SPEED; a.vy = 0; a.y = 0; }
  // Move each axis on its own so the avatar slides along walls.
  const nx = a.x + a.vx * dt; if (clear(l, nx, a.z)) a.x = nx; else a.vx = 0;
  const nz = a.z + a.vz * dt; if (clear(l, a.x, nz)) a.z = nz; else a.vz = 0;
  if (zeroG) { a.y += a.vy * dt; if (a.y < 0) { a.y = 0; a.vy = Math.max(0, a.vy); } else if (a.y > CEILING) { a.y = CEILING; a.vy = Math.min(0, a.vy); } }
}
