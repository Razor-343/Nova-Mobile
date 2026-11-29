// Tiny 2D helpers on plain numbers (no allocation in hot paths).
export interface Vec2 { x: number; y: number }
export const vec = (x = 0, y = 0): Vec2 => ({ x, y });
export const dot = (ax: number, ay: number, bx: number, by: number): number => ax * bx + ay * by;
export const cross = (ax: number, ay: number, bx: number, by: number): number => ax * by - ay * bx;
export const len = (x: number, y: number): number => Math.sqrt(x * x + y * y);
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** Heading unit vector for an angle in radians (0 = +x, counter-clockwise). */
export const headingX = (a: number): number => Math.cos(a);
export const headingY = (a: number): number => Math.sin(a);
