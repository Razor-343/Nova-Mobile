// Visual effects for every event in design 4.6. The simulation queues impacts (arena.fx) and publishes bus events;
// this class turns them into particles in the instanced buffers, and mirrors continuous state (engines, beams, missiles,
// docking, star proximity, gas skimming) every frame. It owns no simulation state and never writes back.
import * as THREE from 'three';
import type { Arena, FxEvent, SimShip } from '../../sim/game/arena';
import { WEAPON_FAMILIES } from '../../sim/game/arena';
import type { WeaponDef } from '../../content/schema';
import { RNG } from '../../core/util';
import { EffectBuffer, EffectName, effectClock } from './buffers';
import { DebrisPool, ParticlePool, rgb } from './particles';

export interface VfxBudget { maxParticles: number; maxDebris: number; maxShips: number; }
/** Particles are small and short-lived, so the pool is a multiple of the tier's `maxParticles` (low 450, medium 900, high 1800). */
export const particleCap = (b: Pick<VfxBudget, 'maxParticles'>) => b.maxParticles * 3;

export interface VfxContext {
  arena: Arena; camera: THREE.Camera; camH: number;
  interp(s: SimShip): [number, number, number];
  /** Engine nozzles in hull-local units, the hull length, and `k`, the draw magnification of a hull too small to see (1 at true size). */
  engines(s: SimShip): { list: number[][]; len: number; k?: number } | null;
}

export type ImpactClass = 'shipHit' | 'missileHit' | 'roidHit' | 'roidBreak' | 'kill' | 'pd' | 'beamHit' | 'generic';
const KILL_COLORS = new Set([0xffc070, 0xffffff, 0xff8040]);
/** Pure: what an arena.fx burst means. The simulation flags impacts only by colour, size and life, so this is the single place that decodes them. */
export function classifyImpact(e: Pick<FxEvent, 'color' | 'size' | 'life'>): ImpactClass {
  if (e.color === 0xc0b0a0 && e.size === 14) return 'roidHit';
  if (e.color === 0xb0a090) return 'roidBreak';
  if (KILL_COLORS.has(e.color)) return 'kill';
  if (e.color === 0xffe0a0 && e.size === 26) return 'pd';
  if (e.size === 14 && e.life <= 0.16) return 'beamHit';
  if (e.size === 60) return 'missileHit';
  if (e.size === 16) return 'shipHit';
  return 'generic';
}

interface PendingHit { ship: SimShip; shield: boolean; dmg: number }
interface Bubble { ship: SimShip; age: number; life: number; dx: number; dy: number; dz: number; r: number; g: number; b: number }
interface Timer { t: number; fn: () => void }

export class Vfx {
  readonly group = new THREE.Group();
  readonly buf: Record<EffectName, EffectBuffer>;
  readonly pool: ParticlePool;
  readonly debris: DebrisPool;
  /** Recoil kick per ship, 0..1, decaying; the scene shifts the hull mesh back by it. */
  readonly kick = new Map<SimShip, number>();
  /** Called for big explosions so the camera can shake: (x, z, magnitude 0..1). */
  onBoom: (x: number, z: number, mag: number) => void = () => { };
  private pending: PendingHit[] = [];
  private bubbles: Bubble[] = [];
  private bubbleAt = new Map<SimShip, number>();
  private timers: Timer[] = [];
  private missiles = new Map<number, { x: number; z: number; t: number; color: number }>();
  private seenMissiles = new Set<number>();
  private lastTrail = new Map<SimShip, [number, number]>();
  private time = 0;
  private frame = 0;
  skim = 0;
  /** World angle (from the ship) of the latest impact on the player this frame, for the HUD's damage-direction arcs. */
  lastPlayerImpact: number | null = null;

  constructor(readonly budget: VfxBudget) {
    const cap = particleCap(budget);
    this.pool = new ParticlePool(cap);
    this.debris = new DebrisPool(budget.maxDebris);
    const mk = (n: EffectName, c: number) => new EffectBuffer(n, Math.max(8, c));
    this.buf = {
      glow: mk('glow', cap + 160), smoke: mk('smoke', cap), streak: mk('streak', cap), ring: mk('ring', 96), plume: mk('plume', budget.maxShips * 3 + 8),
      beam: mk('beam', 48), scorch: mk('scorch', 96), shield: mk('shield', 24),
    };
    for (const b of Object.values(this.buf)) this.group.add(b.mesh);
    this.group.add(this.debris.mesh);
  }

  /** New system: forget everything in flight. */
  reset() {
    this.pool.clear(); this.debris.clear(); this.pending.length = 0; this.bubbles.length = 0; this.bubbleAt.clear(); this.timers.length = 0; this.missiles.clear(); this.kick.clear(); this.lastTrail.clear();
    for (const b of Object.values(this.buf)) { b.begin(); b.end(); }
  }
  dispose() { for (const b of Object.values(this.buf)) b.dispose(); this.debris.dispose(); this.group.removeFromParent(); }

  /** Pool fill, used to thin out low-value effects as the budget fills up. */
  private get busy() { return this.pool.n / this.pool.cap; }

  // ------------------------------------------------------------ events

  fired(s: SimShip, w: WeaponDef) {
    this.kick.set(s, Math.min(1, 0.3 + w.dmg / 90));
    if (w.kind === 'beam') return;
    if (!s.isPlayer && this.busy > 0.8) return;
    const c = Math.cos(s.rot), n = Math.sin(s.rot), L = s.radius, mx = s.x + c * L * 0.95, mz = s.z + n * L * 0.95;
    const big = w.kind === 'missile' ? 1.6 : 1 + Math.min(1.2, w.dmg / 40);
    this.pool.spawn({ kind: 'glow', x: mx, z: mz, y: 3, life: 0.09, s0: 10 * big, s1: 20 * big, color: w.color, k: 3 });
    if (w.kind === 'missile') { for (let i = 0; i < 3; i++) this.pool.spawn({ kind: 'smoke', x: mx, z: mz, vx: s.vx * 0.4 - c * 30 + (Math.random() - 0.5) * 30, vz: s.vz * 0.4 - n * 30 + (Math.random() - 0.5) * 30, life: 0.9, s0: 8, s1: 22, color: 0x9aa0a8, a: 0.7, drag: 1 }); return; }
    for (let i = 0; i < 2; i++) { const a = s.rot + (Math.random() - 0.5) * 0.5, sp = 380 + Math.random() * 300; this.pool.spawn({ kind: 'streak', x: mx, z: mz, vx: s.vx + Math.cos(a) * sp, vz: s.vz + Math.sin(a) * sp, life: 0.13, s0: 6, width: 1.4, stretch: 0.03, color: w.color, k: 2 }); }
  }

  /** A `hit` bus event: remembered until the matching impact position arrives with this frame's arena.fx. */
  hit(ship: SimShip | undefined, shield: boolean, dmg: number) { if (ship) this.pending.push({ ship, shield, dmg }); }

  /** A ship was destroyed: staged flash, fireball, shockwave, tumbling debris, embers and (capitals) a chain of secondary blasts. */
  destroyed(s: SimShip, size: number) {
    const R = s.radius, x = s.x, z = s.z, vx = s.vx * 0.5, vz = s.vz * 0.5;
    this.boom(x, z, R, size, vx, vz, true);
    this.onBoom(x, z, Math.min(1, 0.25 + size * 0.25));
    const chain = size >= 3 ? 7 : size === 2 ? 2 : 0, rng = new RNG((x * 31 + z * 17) | 0);
    for (let i = 0; i < chain; i++) {
      const t = 0.2 + (size >= 3 ? i * 0.27 : i * 0.35) + rng.range(0, 0.12), ox = rng.range(-R, R) * 0.8, oz = rng.range(-R, R) * 0.8;
      this.timers.push({ t, fn: () => { this.boom(x + ox + vx * t, z + oz + vz * t, R * 0.5, size - 1, vx, vz, false); this.onBoom(x + ox, z + oz, 0.18); } });
    }
  }

  private boom(x: number, z: number, R: number, size: number, vx: number, vz: number, primary: boolean) {
    const P = this.pool, rnd = Math.random;
    P.spawn({ kind: 'glow', x, z, y: 4, life: 0.2, s0: R * 3, s1: R * 6, color: 0xffffff, k: 3.2 });
    P.spawn({ kind: 'fire', x, z, y: 3, life: 0.65 + size * 0.22, s0: R * 1.6, s1: R * (3.6 + size * 0.5), color: 0xff8a30, k: 1.6, vx: vx * 0.3, vz: vz * 0.3 });
    P.spawn({ kind: 'ring', x, z, y: 1, life: 0.55 + size * 0.2, s0: R * 2, s1: R * (7 + size * 2), color: 0xffa860, k: 1.8 });
    if (primary && size >= 2) P.spawn({ kind: 'ring', x, z, y: 1, life: 0.9, s0: R * 1, s1: R * 11, color: 0xffffff, k: 1.1 });
    const nd = Math.round((primary ? 4 : 2) + size * (primary ? 4 : 2));
    for (let i = 0; i < nd; i++) { const a = rnd() * 6.283, sp = 70 + rnd() * 190; this.debris.spawn(x, z, vx + Math.cos(a) * sp, vz + Math.sin(a) * sp, R * (0.1 + rnd() * 0.22), 1.6 + rnd() * 1.4, [0x6c7078, 0x4a4e56, 0x8a6a4a][i % 3]); }
    const ne = Math.round((primary ? 8 : 4) + size * 5);
    for (let i = 0; i < ne; i++) { const a = rnd() * 6.283, sp = 25 + rnd() * 120; P.spawn({ kind: 'glow', x, z, y: 2 + rnd() * 3, vx: vx + Math.cos(a) * sp, vz: vz + Math.sin(a) * sp, life: 0.9 + rnd() * 1.1, s0: 3 + rnd() * 3, s1: 0.5, color: rnd() < 0.5 ? 0xff9a40 : 0xffd080, k: 2, drag: 1.1 }); }
    const ns = Math.round(2 + size * 1.5);
    for (let i = 0; i < ns; i++) { const a = rnd() * 6.283, sp = 15 + rnd() * 40; P.spawn({ kind: 'smoke', x, z, y: 1, vx: vx + Math.cos(a) * sp, vz: vz + Math.sin(a) * sp, life: 1.4 + rnd() * 1.4, s0: R * 0.8, s1: R * (2.2 + rnd()), color: 0x30343a, a: 0.8, drag: 0.8 }); }
  }

  /** Decode and play one burst the simulation queued in arena.fx. */
  impact(e: FxEvent, ctx: VfxContext) {
    const cls = classifyImpact(e), P = this.pool, rnd = Math.random;
    if (cls === 'kill') return; // destroyed() has the richer version
    const spark = (n: number, color: number, speed: number, nx = 0, nz = 0, spread = 6.283) => {
      for (let i = 0; i < n; i++) { const a = (nx || nz ? Math.atan2(nz, nx) : 0) + (rnd() - 0.5) * spread, sp = speed * (0.4 + rnd() * 0.9); P.spawn({ kind: 'streak', x: e.x, z: e.z, y: 3, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, life: 0.18 + rnd() * 0.3, s0: 5, width: 1.1, stretch: 0.04, color, k: 2, drag: 2.2 }); }
    };
    if (cls === 'roidHit') { spark(5, 0xffd8a0, 130); this.debris.spawn(e.x, e.z, (rnd() - 0.5) * 90, (rnd() - 0.5) * 90, 1.4 + rnd() * 1.4, 1.1, 0x8a7f72); P.spawn({ kind: 'glow', x: e.x, z: e.z, y: 3, life: 0.1, s0: 8, s1: 14, color: 0xffd8a0, k: 1.6 }); return; }
    if (cls === 'roidBreak') {
      for (let i = 0; i < 7; i++) { const a = rnd() * 6.283, sp = 40 + rnd() * 90; this.debris.spawn(e.x, e.z, Math.cos(a) * sp, Math.sin(a) * sp, 2 + rnd() * 3.5, 1.5 + rnd(), 0x7b7167); }
      for (let i = 0; i < 4; i++) P.spawn({ kind: 'smoke', x: e.x, z: e.z, vx: (rnd() - 0.5) * 50, vz: (rnd() - 0.5) * 50, life: 1.2, s0: e.size * 0.5, s1: e.size * 1.3, color: 0x6a625a, a: 0.7, drag: 1 });
      P.spawn({ kind: 'glow', x: e.x, z: e.z, y: 3, life: 0.2, s0: e.size, s1: e.size * 1.6, color: 0xd8c8b0, k: 1 });
      return;
    }
    if (cls === 'beamHit') { spark(2, e.color, 110); return; }
    if (cls === 'pd') { P.spawn({ kind: 'glow', x: e.x, z: e.z, y: 3, life: 0.14, s0: 14, s1: 30, color: 0xffffff, k: 2.6 }); P.spawn({ kind: 'ring', x: e.x, z: e.z, y: 1, life: 0.3, s0: 8, s1: 36, color: 0xffe0a0, k: 1.4 }); return; }
    if (cls === 'generic') { P.spawn({ kind: 'glow', x: e.x, z: e.z, y: 3, life: e.life, s0: e.size * 0.3, s1: e.size, color: e.color, k: 1.5 }); return; }
    // A shot hit a ship: find which one, and whether its shield soaked it.
    let tgt: SimShip | null = null, bd = Infinity;
    for (const s of ctx.arena.ships) { const d = Math.hypot(s.x - e.x, s.z - e.z) - s.radius * 1.5; if (d < bd) { bd = d; tgt = s; } }
    if (!tgt || bd > 40) { P.spawn({ kind: 'glow', x: e.x, z: e.z, y: 3, life: 0.2, s0: 10, s1: 24, color: e.color, k: 2 }); return; }
    const pend = this.pending.find(p => p.ship === tgt);
    const nx = e.x - tgt.x, nz = e.z - tgt.z, nl = Math.hypot(nx, nz) || 1;
    const missile = cls === 'missileHit';
    if (tgt.isPlayer) this.lastPlayerImpact = Math.atan2(nz, nx);
    if (pend?.shield) {
      this.bubble(tgt, nx / nl, 0, nz / nl, e.color);
      P.spawn({ kind: 'glow', x: e.x, z: e.z, y: 3, life: 0.14, s0: 10, s1: 28, color: 0x7fd8ff, k: 2.2 });
    } else {
      spark(missile ? 12 : 7, 0xffc070, missile ? 260 : 190, nx / nl, nz / nl, 2.4);
      P.spawn({ kind: 'glow', x: e.x, z: e.z, y: 3, life: 0.12, s0: 9, s1: 24, color: 0xffd8a0, k: 2.4 });
      if (this.debris.n < this.debris.cap * 0.8) for (let i = 0; i < (missile ? 3 : 1); i++) this.debris.spawn(e.x, e.z, nx / nl * 80 + (rnd() - 0.5) * 100, nz / nl * 80 + (rnd() - 0.5) * 100, 0.9 + rnd() * 1.1, 1.2, 0x5a5e66);
      // scorch decal that stays on the hull: stored in the ship's frame so it rides along
      const c = Math.cos(tgt.rot), sn = Math.sin(tgt.rot);
      P.spawn({ kind: 'scorch', owner: tgt, x: nx * c + nz * sn, z: -nx * sn + nz * c, y: 1.2, life: 6, s0: Math.max(4, tgt.radius * 0.22), color: 0x000000, a: 0.9 });
    }
    if (missile) { P.spawn({ kind: 'ring', x: e.x, z: e.z, y: 1, life: 0.5, s0: 14, s1: 110, color: 0xffa860, k: 1.8 }); P.spawn({ kind: 'fire', x: e.x, z: e.z, y: 3, life: 0.5, s0: 18, s1: 56, color: 0xff8a30, k: 1.5 }); }
  }

  private bubble(ship: SimShip, dx: number, dy: number, dz: number, color: number) {
    const now = this.time, last = this.bubbleAt.get(ship) ?? -1; if (now - last < 0.1 || this.bubbles.length >= 24) return;
    this.bubbleAt.set(ship, now);
    const [r, g, b] = rgb(ship.isPlayer ? 0x6fd0ff : color === 0 ? 0x6fd0ff : 0x8fb8ff, 1);
    this.bubbles.push({ ship, age: 0, life: 0.65, dx, dy, dz, r, g, b });
  }

  // ------------------------------------------------------------ per frame

  update(dt: number, ctx: VfxContext) {
    this.time += dt; this.frame++; effectClock.value += dt;
    const arena = ctx.arena, B = this.buf;
    for (const k of Object.keys(B) as EffectName[]) B[k].begin();
    // queued impacts
    for (const e of arena.fx) this.impact(e, ctx);
    arena.fx.length = 0; this.pending.length = 0;
    // delayed secondary explosions
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); } }
    for (const [s, k] of this.kick) { const n = k - dt * 7; if (n <= 0 || s.dead) this.kick.delete(s); else this.kick.set(s, n); }

    this.ships(dt, ctx); this.missileTrails(ctx); this.docking(ctx); this.gasSkim(dt, ctx);
    this.pool.step(dt, B, ctx.interp); this.debris.step(dt);
    // shield bubbles
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i]; b.age += dt;
      if (b.age >= b.life || b.ship.dead) { this.bubbles.splice(i, 1); continue; }
      const [x, z] = ctx.interp(b.ship);
      B.shield.add(x, 0, z, b.dx, b.dy, b.dz, 0, b.ship.radius * 1.35, 0, b.r, b.g, b.b, 1, b.age / b.life, 0);
    }
    for (const k of Object.keys(B) as EffectName[]) B[k].end();
  }

  /** Engine plumes, trails and beams: continuous state of every live ship. */
  private ships(dt: number, ctx: VfxContext) {
    const B = this.buf, arena = ctx.arena;
    for (const s of arena.ships) {
      if (s.dead) continue;
      const [x, z, rot] = ctx.interp(s), c = Math.cos(rot), sn = Math.sin(rot);
      const eng = ctx.engines(s);
      if (eng) {
        const g = eng.k ?? 1, L = eng.len * g, thr = s.thrust, cr = s.cruiseF;
        const len = L * (0.1 + thr * 0.5 + cr * 2.8) * (0.93 + 0.14 * Math.sin(this.time * 41 + s.id));
        const wid = L * 0.11 * (0.55 + thr * 0.55);
        const col = s.isPlayer ? rgb(0x7fd8ff) : rgb(0xff9a60);
        const k = 0.8 + thr * 0.9;
        const kick = this.kick.get(s) ?? 0;
        for (let i = 0; i < eng.list.length; i++) {
          const e = eng.list[i], ex = x + (e[0] * c - e[2] * sn) * g - c * kick * L * 0.04, ez = z + (e[0] * sn + e[2] * c) * g - sn * kick * L * 0.04;
          B.plume.add(ex, 0.4, ez, -c, -sn, 0, 0, len, wid, col[0] * k, col[1] * k, col[2] * k, 1, 0, s.id * 0.37 + i, cr, 0);
        }
        // trail: a glow dropped every so often behind a thrusting ship; longer-lived when fast
        // (only near the camera, and spaced by speed so a ship at cruise speed cannot flood the pool)
        const pl = arena.player;
        if (thr > 0.12 && this.busy < 0.7 && Math.hypot(x - pl.x, z - pl.z) < ctx.camH * 2.4) {
          const last = this.lastTrail.get(s), sp = Math.hypot(s.vx, s.vz);
          if (!last || Math.hypot(last[0] - x, last[1] - z) > Math.max(L * 0.45, sp * 0.045)) {
            this.lastTrail.set(s, [x, z]);
            const e = eng.list[0], tx = x + (e[0] * c - e[2] * sn) * g, tz = z + (e[0] * sn + e[2] * c) * g;
            this.pool.spawn({ kind: 'glow', x: tx, z: tz, y: 0.6, life: Math.min(1.5, 0.4 + sp / 320 + cr), s0: L * 0.16, s1: L * 0.04, color: cr > 0.2 ? 0x6aa8ff : 0x7fc8ff, k: 0.9 + cr });
          }
        }
      }
      for (let wi = 0; wi < s.weapons.length; wi++) {
        const wp = s.weapons[wi]; if (!wp.beamOn) continue;
        const bc = Math.cos(wp.beamDir), bs = Math.sin(wp.beamDir), sx = x + bc * s.radius * 0.9, sz = z + bs * s.radius * 0.9, len = Math.max(1, wp.beamLen - s.radius * 0.9);
        const w = wp.w, width = 2.2 + w.dmg * 0.06, col = rgb(w.color, 1.2);
        B.beam.add(sx, 1.2, sz, bc, bs, 0, 0, len, width, col[0], col[1], col[2], 1, 0, (s.id * 7 + wi) % 31, len * 0.06, 0);
        if (wp.beamLen < w.range - 1) { // the beam is stopped by something: impact glow and a spark spray
          const ex = s.x + bc * wp.beamLen, ez = s.z + bs * wp.beamLen;
          B.glow.add(ex, 2.5, ez, 0, 0, 0, 0, width * 6, width * 6, col[0] * 1.4, col[1] * 1.4, col[2] * 1.4, 1, 0.2, (this.frame % 7) / 7, 0);
          if (this.frame % 2 === 0 && this.busy < 0.9) for (let i = 0; i < 2; i++) { const a = wp.beamDir + Math.PI + (Math.random() - 0.5) * 2.2, sp = 90 + Math.random() * 200; this.pool.spawn({ kind: 'streak', x: ex, z: ez, y: 2.5, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, life: 0.2 + Math.random() * 0.2, s0: 5, width: 1, stretch: 0.04, color: w.color, k: 2, drag: 2 }); }
          if (this.frame % 9 === 0 && w.mining) for (const o of arena.roids) if (!o.dead && Math.hypot(o.x - ex, o.z - ez) < o.r + 6) { this.debris.spawn(ex, ez, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, 1.2 + Math.random() * 1.5, 1.1, 0x8a7f72); break; }
        }
      }
    }
    if (this.frame % 120 === 0) for (const s of this.lastTrail.keys()) if (s.dead) this.lastTrail.delete(s);
  }

  /** Missile smoke trails and engine glow while flying; a detonation (shockwave ring and fireball) where one disappears. */
  private missileTrails(ctx: VfxContext) {
    const pool = ctx.arena.sim.projectiles, seen = this.seenMissiles; seen.clear();
    const a = ctx.arena.fixed.alpha;
    for (let i = 0; i < pool.count; i++) {
      const w = WEAPON_FAMILIES[pool.family[i]]; if (!w || w.kind !== 'missile') continue;
      const id = pool.serial[i]; seen.add(id);
      const x = pool.px[i] + (pool.x[i] - pool.px[i]) * a, z = pool.py[i] + (pool.y[i] - pool.py[i]) * a;
      const rec = this.missiles.get(id);
      if (!rec) this.missiles.set(id, { x, z, t: this.time, color: w.color }); else { rec.x = x; rec.z = z; }
      const m = this.missiles.get(id)!;
      this.buf.glow.add(x, 2.5, z, 0, 0, 0, 0, 22, 22, ...rgb(w.color, 2.2), 1, 0.1, id % 13, 0);
      if (this.time - m.t > 0.04 && this.busy < 0.85) { m.t = this.time; this.pool.spawn({ kind: 'smoke', x, z, y: 1.5, vx: (Math.random() - 0.5) * 8, vz: (Math.random() - 0.5) * 8, life: 1.1, s0: 6, s1: 20, color: 0xb8bec8, a: 0.6, drag: 0.5 }); }
    }
    for (const [id, m] of this.missiles) if (!seen.has(id)) {
      this.missiles.delete(id);
      this.pool.spawn({ kind: 'ring', x: m.x, z: m.z, y: 1, life: 0.55, s0: 20, s1: 140, color: 0xffa860, k: 1.8 });
      this.pool.spawn({ kind: 'fire', x: m.x, z: m.z, y: 3, life: 0.6, s0: 26, s1: 70, color: 0xff8a30, k: 1.5 });
      this.pool.spawn({ kind: 'glow', x: m.x, z: m.z, y: 4, life: 0.15, s0: 40, s1: 90, color: 0xffffff, k: 2.8 });
      this.onBoom(m.x, m.z, 0.12);
    }
  }

  /** Station tractor beam, docking-bay lights and approach chase lights while a DOCK prompt is up. */
  private docking(ctx: VfxContext) {
    const c = ctx.arena.context, p = ctx.arena.player;
    if (c.kind !== 'body' || !c.body || c.body.kind !== 'station') return;
    const b = c.body, dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1;
    if (d < b.radius + 30) return;
    const ux = dx / d, uz = dz / d, sx = b.x + ux * b.radius * 0.9, sz = b.z + uz * b.radius * 0.9, len = d - b.radius * 0.9 - p.radius;
    const pulse = 0.55 + 0.45 * Math.sin(this.time * 6), col = rgb(0x6fe8ff, 0.7 * pulse);
    if (len > 8) this.buf.beam.add(sx, 1, sz, ux, uz, 0, 0, len, 5 + 3 * pulse, col[0], col[1], col[2], 0.55, 0, 3, len * 0.04, 0);
    for (let i = 0; i < 4; i++) { // bay lights chase toward the station
      const f = ((this.time * 0.9 + i / 4) % 1), px = sx + ux * len * (1 - f), pz = sz + uz * len * (1 - f);
      this.buf.glow.add(px, 2, pz, 0, 0, 0, 0, 10, 10, ...rgb(0xffe08a, 2), 1, 0.2, i, 0);
    }
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + this.time * 0.2; this.buf.glow.add(b.x + Math.cos(a) * b.radius * 1.05, 3, b.z + Math.sin(a) * b.radius * 1.05, 0, 0, 0, 0, 14, 14, ...rgb(i % 2 ? 0xff4a3a : 0x6fff9a, 1.8 * (0.4 + 0.6 * (Math.sin(this.time * 4 + i) > 0 ? 1 : 0.2))), 1, 0.2, i, 0);
    }
  }

  /** Atmospheric streaks while the player skims a giant planet's cloud tops. */
  private gasSkim(dt: number, ctx: VfxContext) {
    const p = ctx.arena.player, sp = Math.hypot(p.vx, p.vz); this.skim = 0;
    if (sp < 30) return;
    for (const b of ctx.arena.det.bodies) {
      if (b.kind !== 'planet' || (b.sub !== 'gas' && b.sub !== 'icegiant')) continue;
      const alt = Math.hypot(p.x - b.x, p.z - b.z) - b.radius;
      if (alt > 180) continue;
      const k = Math.min(1, (1 - Math.max(0, alt) / 180) * Math.min(1, sp / 160)); this.skim = Math.max(this.skim, k);
      const n = Math.round(k * 90 * dt + Math.random()); const col = b.sub === 'gas' ? 0xf0d0a0 : 0xa0e8f0;
      for (let i = 0; i < n && this.busy < 0.9; i++) {
        const ox = (Math.random() - 0.5) * ctx.camH * 1.2, oz = (Math.random() - 0.5) * ctx.camH * 0.9;
        this.pool.spawn({ kind: 'streak', x: p.x + ox, z: p.z + oz, y: 2, vx: -p.vx * 1.3, vz: -p.vz * 1.3, life: 0.35, s0: 20, width: 1.5, stretch: 0.09, color: col, k: 1.1, a: 0.5 * k });
      }
    }
  }
}
