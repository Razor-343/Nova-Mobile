// Rendering of the in-system simulation. The Arena (src/sim/game/arena.ts) owns every ship, asteroid, pickup and shot and
// steps them at a fixed 60 Hz; this file only mirrors that state into three.js objects (interpolated between steps),
// owns the camera and the system backdrop, and never writes game state back.
// Play happens on the y=0 plane. Planets and stars sit below it so ships pass over them.
import * as THREE from 'three';
import { FACTION, SHIP, SHIPS } from '../content/tables';
import { Body, SysDetail } from '../sim/game/galaxy';
import { effectivePixelRatio, getQuality, onQualityChange, profileOf } from '../core/quality';
import { P } from '../sim/game/state';
import { RNG, TAU, clamp, angDiff } from '../core/util';
import { Arena, SimShip, SimRoid, SimPickup, WeaponMount, WEAPON_FAMILIES, ROID_ID_BASE, shipLength, isShip, CRUISE_MULT } from '../sim/game/arena';
import { CombatOverlay } from './combatOverlay';
import type { CombatView } from '../sim/combat/view';
import { disposeObject, removeAndDispose, keep, resourceCounts } from './dispose';
import { shipMesh, stationMesh, planetMesh, starMesh, starfield, asteroidGeometry, glowSprite, ROID_COLORS } from './meshes';
import { ProjectileRenderer } from './projectileRenderer';

export type Ship = SimShip;
export type Roid = SimRoid;
export { isShip, CRUISE_MULT };
interface FxSprite { s: THREE.Sprite; life: number; max: number; grow: number; }

const BODY_SINK = (b: Body) => b.kind === 'station' ? -(b.radius * 0.45 + 14) : b.kind === 'field' ? -(b.radius * 0.8 + 10) : b.kind === 'derelict' ? -36 : -(b.radius * 1.08 + 24);

export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(48, 1, 2, 1500000);
  renderer: THREE.WebGLRenderer;
  readonly arena = new Arena(profileOf(getQuality()));
  bodyMesh: THREE.Object3D[] = [];
  camH = 260; camHNow = 260;
  paused = false;
  private shipMesh = new Map<SimShip, THREE.Group>();
  private roidMesh = new Map<SimRoid, THREE.Mesh>();
  private pickupMesh = new Map<SimPickup, THREE.Mesh>();
  private beamMesh = new Map<WeaponMount, THREE.Mesh>();
  private fxSprites: FxSprite[] = [];
  private projectiles: ProjectileRenderer | null = null;
  private combatOverlay: CombatOverlay | null = null;
  private ringPos: [number, number] = [0, 0];
  private frame = 0;
  private sun!: THREE.DirectionalLight;
  private stars!: THREE.Points;
  private dust!: THREE.Points; private dustSeed = new Float32Array(0);
  private boltGeo = keep(new THREE.BoxGeometry(1, 1, 1));
  private pickupGeo = keep(new THREE.OctahedronGeometry(4));
  private mats = new Map<number, THREE.MeshBasicMaterial>();
  private pickupMats = new Map<number, THREE.MeshStandardMaterial>();
  private lean = [0, 0, 0, 0]; private camInit = false;

  // The simulation's state, exposed to the HUD and panels.
  get det(): SysDetail { return this.arena.det; }
  get player(): SimShip { return this.arena.player; }
  get ships(): SimShip[] { return this.arena.ships; }
  get roids(): SimRoid[] { return this.arena.roids; }
  get input() { return this.arena.input; }
  get on() { return this.arena.on; }
  get context() { return this.arena.context; }
  get jumping() { return this.arena.jumping; }
  get target() { return this.arena.target; } set target(t: SimShip | SimRoid | null) { this.arena.target = t; }
  get nav() { return this.arena.nav; } set nav(b: Body | null) { this.arena.nav = b; }
  get autopilot() { return this.arena.autopilot; } set autopilot(v: boolean) { this.arena.autopilot = v; }
  get cruise() { return this.arena.cruise; } set cruise(v: boolean) { this.arena.cruise = v; }
  /** Flight assist: off = pure Newtonian drift. */
  get assist() { return this.arena.assist; } set assist(v: boolean) { this.arena.assist = v; }
  hostile(a: SimShip, b: SimShip) { return this.arena.hostile(a, b); }
  hostileNear(range: number) { return this.arena.hostileNear(range); }
  nextHop() { return this.arena.nextHop(); }
  jumpCost() { return this.arena.jumpCost(); }
  startJump() { this.arena.startJump(); }
  cycleTarget(hostileOnly = false) { this.arena.cycleTarget(hostileOnly); }
  refit() { this.arena.refit(); }
  refuel() { this.arena.refuel(); }
  /** Delta-v left in the player's tank (gu/s). */
  deltaV() { return this.arena.deltaV(); }
  /** Delta-v of a full tank, for the HUD bar. */
  deltaVFull() { return this.arena.deltaVFull(); }
  jumpLimit() { return this.arena.jumpLimit(); }

  /** `renderer` is injectable so tests can run without WebGL. */
  constructor(canvas: HTMLCanvasElement, renderer?: THREE.WebGLRenderer) {
    this.renderer = renderer ?? new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(effectivePixelRatio(getQuality(), window.devicePixelRatio));
    // A jump into a new system rebuilds the arena, so pool capacity follows the tier from the next load; the rest applies now.
    onQualityChange(q => { this.renderer.setPixelRatio(effectivePixelRatio(q, window.devicePixelRatio)); this.arena.budgets = { ...profileOf(q), maxProjectiles: this.arena.budgets.maxProjectiles }; this.resize(); });
    this.arena.on.loaded = (sys, from) => this.load(sys, from);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ system loading

  load(sysId: number, from = -1) {
    disposeObject(this.scene); // geometry, materials and textures; shared bolt resources are kept
    this.scene.clear();
    this.projectiles?.dispose(); this.projectiles = null;
    this.combatOverlay?.dispose(); this.combatOverlay = null;
    this.shipMesh.clear(); this.roidMesh.clear(); this.pickupMesh.clear(); this.beamMesh.clear(); this.fxSprites = []; this.bodyMesh = [];
    this.arena.budgets = profileOf(getQuality());
    this.arena.load(sysId, from);
    const det = this.det, sys = det.sys;
    this.scene.background = new THREE.Color(0x03050a);
    this.stars = starfield(sys.seed); this.scene.add(this.stars);
    // A faint nebula tint so each system has its own sky.
    const r = new RNG(sys.seed + 5);
    for (let i = 0; i < 5; i++) {
      const neb = glowSprite(new THREE.Color().setHSL(r.next(), 0.6, 0.5).getHex(), r.range(500, 1100), r.range(0.05, 0.12));
      const u = r.range(-0.9, 0.2), th = r.range(0, TAU), s = Math.sqrt(1 - u * u);
      neb.position.set(s * Math.cos(th) * 850, u * 850, s * Math.sin(th) * 850);
      this.stars.add(neb);
    }
    this.dustSeed = new Float32Array(160 * 3).map(() => Math.random()); // cosmetic only
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(160 * 3), 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0x9fb4d8, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false }));
    this.dust.frustumCulled = false; this.scene.add(this.dust);
    this.scene.add(new THREE.AmbientLight(0x8fa4c8, 0.75));
    this.sun = new THREE.DirectionalLight(new THREE.Color(sys.star.color).lerp(new THREE.Color(0xffffff), 0.5), 2.6);
    this.scene.add(this.sun); this.scene.add(this.sun.target);

    for (const b of det.bodies) {
      let m: THREE.Object3D;
      if (b.kind === 'star') m = starMesh(b.radius, b.color);
      else if (b.kind === 'planet' || b.kind === 'moon') m = planetMesh(b);
      else if (b.kind === 'station') m = stationMesh(b.sub, b.color, b.radius);
      else if (b.kind === 'field') m = new THREE.Mesh(asteroidGeometry(b.radius, b.seed), new THREE.MeshStandardMaterial({ color: ROID_COLORS[b.sub], roughness: 0.95, flatShading: true }));
      else { const d = SHIPS[b.seed % 12]; m = shipMesh(d, 0x444444); m.scale.setScalar(2); m.rotation.set(0.5, b.seed % 6, 0.9); for (const g of m.userData.glows) g.visible = false; }
      this.scene.add(m); this.bodyMesh.push(m);
    }
    // Shots: one instanced mesh per weapon, written straight from the simulation's pool.
    const cap = this.arena.sim.projectiles.capacity;
    this.projectiles = new ProjectileRenderer(this.arena.sim.projectiles, WEAPON_FAMILIES.map(w => ({
      maxInstances: w.kind === 'missile' ? Math.min(cap, this.arena.budgets.maxMissiles) : cap,
      material: new THREE.MeshBasicMaterial({ color: w.color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
      length: (w.kind === 'missile' ? 10 : 7 + w.dmg * 0.25) / 8, thickness: (w.kind === 'missile' ? 3 : 1.8) / 4,
    })));
    this.scene.add(this.projectiles.group);
    this.combatOverlay = new CombatOverlay(this.arena.debris.pool, id => { const s = this.arena.ships.find(x => x.id === id); if (!s) return null; const r = this.interp(s); this.ringPos[0] = r[0]; this.ringPos[1] = r[1]; return this.ringPos; });
    this.scene.add(this.combatOverlay.group);
    if (!this.camInit) { this.camInit = true; this.camH = shipLength(SHIP[P.ship]) * (window.innerWidth < window.innerHeight ? 18 : 10); }
    this.camHNow = this.camH;
    this.syncScene(0);
  }

  // ------------------------------------------------------------ simulation clock

  /** Feed elapsed wall time to the fixed-step simulation (60 Hz regardless of frame rate). */
  update(dt: number) {
    if (this.paused) return;
    this.arena.advance(dt);
  }

  // ------------------------------------------------------------ mirroring the simulation

  private mat(color: number) {
    let m = this.mats.get(color);
    if (!m) { m = keep(new THREE.MeshBasicMaterial({ color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); this.mats.set(color, m); }
    return m;
  }
  private pickupMat(color: number) {
    let m = this.pickupMats.get(color);
    if (!m) { m = keep(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5, flatShading: true })); this.pickupMats.set(color, m); }
    return m;
  }

  /** Position and heading between the previous and current fixed step. */
  private interp(s: SimShip): [number, number, number] {
    const a = this.arena.fixed.alpha, b = s.body;
    return [b.px + (b.x - b.px) * a, b.py + (b.y - b.py) * a, b.pAngle + angDiff(b.pAngle, b.angle) * a];
  }

  private syncScene(dt: number) {
    const arena = this.arena, f = ++this.frame;
    // ships
    for (const s of arena.ships) {
      let m = this.shipMesh.get(s);
      if (!m) { m = shipMesh(s.def, s.isPlayer ? 0x40e0ff : s.ally ? 0x6fe08a : FACTION[s.faction].color); this.scene.add(m); this.shipMesh.set(s, m); }
      m.userData.f = f;
      const [x, z, rot] = this.interp(s);
      m.position.set(x, 0, z); m.rotation.y = -rot; m.rotation.x = s.bank;
      const gl = m.userData.glows as THREE.Sprite[]; const L = m.userData.len;
      const sc = L * (0.12 + s.thrust * 0.3 + s.cruiseF * 0.5);
      for (const g of gl) g.scale.set(sc, sc, 1);
      for (const wp of s.weapons) {
        let b = this.beamMesh.get(wp);
        if (!wp.beamOn) { if (b) b.visible = false; continue; }
        if (!b) { b = new THREE.Mesh(this.boltGeo, this.mat(wp.w.color)); this.scene.add(b); this.beamMesh.set(wp, b); }
        const cx = Math.cos(wp.beamDir), cz = Math.sin(wp.beamDir), th = 1.2 + wp.w.dmg * 0.02;
        b.visible = true; b.userData.f = f; b.scale.set(wp.beamLen, th, th);
        b.position.set(s.x + cx * wp.beamLen / 2, 0, s.z + cz * wp.beamLen / 2); b.rotation.y = -wp.beamDir;
      }
    }
    for (const [s, m] of this.shipMesh) if (m.userData.f !== f) { removeAndDispose(m); this.shipMesh.delete(s); for (const wp of s.weapons) { const b = this.beamMesh.get(wp); if (b) { removeAndDispose(b); this.beamMesh.delete(wp); } } }
    // asteroids
    for (const o of arena.roids) {
      let m = this.roidMesh.get(o);
      if (!m) {
        m = new THREE.Mesh(asteroidGeometry(o.r, o.field.seed + (o.id - ROID_ID_BASE) * 7), new THREE.MeshStandardMaterial({ color: ROID_COLORS[o.type], roughness: 0.95, flatShading: true }));
        this.scene.add(m); this.roidMesh.set(o, m);
      }
      m.userData.f = f; m.position.set(o.x, -4, o.z); m.rotation.y += o.spin * dt; m.rotation.x += o.spin * 0.6 * dt;
    }
    for (const [o, m] of this.roidMesh) if (m.userData.f !== f) { removeAndDispose(m); this.roidMesh.delete(o); }
    // pickups
    for (const k of arena.pickups) {
      let m = this.pickupMesh.get(k);
      if (!m) { m = new THREE.Mesh(this.pickupGeo, this.pickupMat(k.color)); this.scene.add(m); this.pickupMesh.set(k, m); }
      m.userData.f = f; m.position.set(k.x, 0, k.z); m.rotation.y += dt * 2;
    }
    for (const [k, m] of this.pickupMesh) if (m.userData.f !== f) { removeAndDispose(m); this.pickupMesh.delete(k); }
    // effects: the simulation queues bursts, we animate them
    const cap = arena.budgets.maxParticles;
    for (const e of arena.fx) {
      if (this.fxSprites.length >= cap) break;
      const s = glowSprite(e.color, e.size * 0.3); s.position.set(e.x, 2, e.z); this.scene.add(s);
      this.fxSprites.push({ s, life: e.life, max: e.life, grow: e.size });
    }
    arena.fx.length = 0;
    for (const x of this.fxSprites) { x.life -= dt; const t = 1 - x.life / x.max; const sc = x.grow * (0.3 + t * 0.7); x.s.scale.set(sc, sc, 1); (x.s.material as THREE.SpriteMaterial).opacity = 1 - t; }
    if (this.fxSprites.some(x => x.life <= 0)) this.fxSprites = this.fxSprites.filter(x => { if (x.life <= 0) removeAndDispose(x.s); return x.life > 0; });
    this.projectiles?.update(arena.fixed.alpha);
    this.combatOverlay?.update(arena.fixed.alpha, performance.now());
  }


  // ------------------------------------------------------------ targeting and picking

  private v = new THREE.Vector3();
  /** World position to screen pixels. Returns null when behind the camera. */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    this.v.set(x, y, z).project(this.camera);
    if (this.v.z > 1) return null;
    return { x: (this.v.x * 0.5 + 0.5) * window.innerWidth, y: (-this.v.y * 0.5 + 0.5) * window.innerHeight };
  }
  /** Tap selection: ships and asteroids become the target, bodies become the nav destination. */
  pick(px: number, py: number): boolean {
    let best: any = null, bd = 46 * 46, isBody = false;
    const test = (o: any, x: number, y: number, z: number, body: boolean, slop = 0) => {
      const s = this.project(x, y, z); if (!s) return; const d = (s.x - px) ** 2 + (s.y - py) ** 2 - slop;
      if (d < bd) { bd = d; best = o; isBody = body; }
    };
    for (const s of this.ships) if (!s.isPlayer) test(s, s.x, 0, s.z, false);
    for (const o of this.roids) test(o, o.x, 0, o.z, false);
    if (!best) for (const b of this.det.bodies) {
      // A tap anywhere on a body's disc counts, so measure from its on-screen edge.
      const c = this.project(b.x, BODY_SINK(b), b.z); if (!c) continue;
      const e = this.project(b.x + b.radius, BODY_SINK(b), b.z); const rpx = e ? Math.abs(e.x - c.x) : 0;
      const d = Math.max(0, Math.hypot(c.x - px, c.y - py) - rpx) ** 2;
      if (d < bd) { bd = d; best = b; isBody = true; }
    }
    if (!best) return false;
    if (isBody) { this.nav = best; this.on.toast(`Destination: ${best.name}`); } else this.target = best;
    return true;
  }

  // ------------------------------------------------------------ render

  render(dt: number) {
    this.syncScene(dt);
    const p = this.player, [ix, iz] = this.interp(p);
    let want = this.camH * (1 + p.cruiseF * 2.2);
    // Near a large body, pull back and lean the view toward it so the world fills the frame under the ship.
    let lean = 0, lx = ix, ly = 0, lz = iz;
    for (const b of this.det.bodies) {
      if (b.radius < 150) continue;
      const d = Math.hypot(b.x - ix, b.z - iz) - b.radius;
      let f = clamp(1 - d / (b.radius * 1.2 + 500), 0, 1); f = f * f * (3 - 2 * f);
      if (f > lean) { lean = f; lx = b.x; ly = BODY_SINK(b) * 0.6; lz = b.z; want = Math.max(want, this.camH + (b.radius * (b.kind === 'star' ? 1.5 : 2.0) - this.camH) * f); }
    }
    const lk = Math.min(1, dt * 2.5); this.lean[0] += (lean * 0.6 - this.lean[0]) * lk;
    if (lean > 0) { this.lean[1] = lx - ix; this.lean[2] = ly; this.lean[3] = lz - iz; }
    const cx = ix + this.lean[1] * this.lean[0], cy = this.lean[2] * this.lean[0], cz = iz + this.lean[3] * this.lean[0];
    this.camHNow += (want - this.camHNow) * Math.min(1, dt * 3);
    const h = this.camHNow;
    this.camera.position.set(cx, cy + h, cz + h * 0.62);
    this.camera.lookAt(cx, cy, cz - h * 0.06);
    this.stars.position.copy(this.camera.position);
    // Dust wraps around the ship in a box that scales with zoom, so motion always reads.
    const S = h * 3.2, dp = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.dustSeed.length; i += 3) {
      const wrap = (v: number, c: number) => ((((v * S - c) % S) + S) % S) - S / 2;
      dp.setXYZ(i / 3, ix + wrap(this.dustSeed[i], ix), (this.dustSeed[i + 1] - 0.5) * h * 0.5 - h * 0.1, iz + wrap(this.dustSeed[i + 2], iz));
    }
    dp.needsUpdate = true;
    // Sunlight always comes from the star's side, raised so ship tops are lit.
    const sx = -ix, sz = -iz, sl = Math.hypot(sx, sz) || 1;
    this.sun.position.set(ix + sx / sl * 1000, 700, iz + sz / sl * 1000); this.sun.target.position.set(ix, 0, iz);
    for (let i = 0; i < this.det.bodies.length; i++) {
      const b = this.det.bodies[i], m = this.bodyMesh[i];
      m.position.set(b.x, BODY_SINK(b), b.z);
      if (b.kind === 'derelict') m.rotation.y += dt * 0.05;
      const spin = m.userData.spin as THREE.Object3D | undefined; if (spin) spin.rotation.y += dt * (b.kind === 'station' ? 0.12 : 0.02);
    }
    this.renderer.render(this.scene, this.camera);
  }
  /** Hand the HUD's latest combat view to the overlay (rings, trajectories). */
  setCombatView(v: CombatView, nowMs: number) { this.combatOverlay?.setView(v, nowMs); }
  /** Seconds since the last combat view, for extrapolating tracks between 10 Hz updates. */
  combatElapsed(nowMs: number) { return this.combatOverlay?.elapsed(nowMs) ?? 0; }
  /** Debug counter of live GPU resources (see resources.ts). */
  gpuCounts() { return resourceCounts(this.renderer); }
  bodyY(b: Body) { return BODY_SINK(b); }
}
