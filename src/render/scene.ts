// Rendering of the in-system simulation. The Arena (src/sim/game/arena.ts) owns every ship, asteroid, pickup and shot and
// steps them at a fixed 60 Hz; this file only mirrors that state into three.js objects (interpolated between steps),
// owns the camera and the system backdrop, and never writes game state back.
// Play happens on the y=0 plane. Planets and stars sit below it so ships pass over them.
import * as THREE from 'three';
import { gateMesh } from './gateMesh';
import { GATE_RING_GU } from '../sim/game/jumpGates';
import { SHIP, SHIPS } from '../content/tables';
import { Body, SysDetail } from '../sim/game/galaxy';
import { starOf } from '../sim/game/starView';
import { effectivePixelRatio, getQuality, onQualityChange, profileOf } from '../core/quality';
import { P } from '../sim/game/state';
import { RNG, TAU, clamp, angDiff } from '../core/util';
import { makeSweepRing, updateSweepRing } from './sweepRing';
import { Arena, SimShip, SimRoid, SimPickup, WeaponMount, WEAPON_FAMILIES, ROID_ID_BASE, shipLength, isShip, CRUISE_MULT } from '../sim/game/arena';
import { CombatOverlay } from './combatOverlay';
import type { CombatView } from '../sim/combat/view';
import { bus } from '../core/events';
import { disposeObject, removeAndDispose, keep, resourceCounts, estimateGpuBytes } from './dispose';
import { fitOf, fitKey } from './shipFit';
import { shipMesh, stationMesh, planetMesh, starMesh, starfield, asteroidGeometry, ShipKit, ROID_COLORS } from './meshes';
import { ProjectileRenderer } from './projectileRenderer';
import { SkyBuilder, SkyHandle, skyParams } from './skybox';
import { PostStack } from './post';
import { hullMaterials, hullTextures, lightClock, uploadHullSets } from './materials';
import { RoidField } from './roids';
import { BeltRocks, BELT_ROCKS } from './beltRocks';
import type { RealGameBody } from '../sim/game/realDetail';
import { Vfx } from './vfx/effects';
import { playerStationMesh, rebuildPlayerStation } from './playerStation';
import { partsKey, playerStationParts } from './parts/playerParts';
import { basesVersion, holdingById } from '../sim/game/bases';
import { gameDay } from '../sim/clock';
import { JumpTunnel } from './vfx/jump';
import { Rect } from './hudmath';
import { RIG, BIAS_MAX, BIAS_MIN, CAM_H_MAX, CAM_H_MIN, frameCombat, groundCam, pickFramingTarget, shipDrawScale } from './combatCamera';
import { HitStop, PushIn, Popups, Shake, FeelSettings, hitStopMs, loadFeel, saveFeel, speedZoom } from './gamefeel';

export type Ship = SimShip;
export type Roid = SimRoid;
export { isShip, CRUISE_MULT };
/** Direction of a recent hit on the player, as a world angle from the ship (the HUD turns it into a screen-edge arc). */
export interface DamageDir { angle: number; age: number; }

const BODY_SINK = (b: Body) => b.kind === 'station' ? -(b.radius * 0.45 + 14) : b.kind === 'field' ? -(b.radius * 0.8 + 10) : b.kind === 'derelict' ? -36 : -(b.radius * 1.08 + 24);
/**
 * Drawn height of a body. The real layout gives every body a layer and a height (sim/game/layers.ts, ISL-147): natural bodies are
 * drawn at it (fully above or below the flight plane); structures and belt patches keep their sink below their layer, so ships
 * still read as flying over the top deck. The legacy layout has no heights and sinks everything.
 */
const bodyY = (b: Body) => b.y === undefined ? BODY_SINK(b) : b.kind === 'station' || b.kind === 'derelict' || b.kind === 'field' ? b.y + BODY_SINK(b) : b.y;

export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(48, 1, 2, 1500000);
  renderer: THREE.WebGLRenderer;
  readonly arena = new Arena(profileOf(getQuality()));
  bodyMesh: THREE.Object3D[] = [];
  /** ISL-145: one ring per Antecedent gate, positioned from the star every frame. */
  gateMesh: THREE.Object3D[] = [];
  camH = 260; camHNow = 260;
  /** Combat framing camera (ISL-71): the player's zoom as a multiplier on the framed height, and the HUD-free screen rect the HUD measures. */
  combatBias = 1; safeRect: Rect | null = null;
  /** A phone sheet is open: the view slides so the ship sits in the free part of the screen (safeRect), also outside combat framing. */
  panelOpen = false; private panelOff: [number, number] = [0, 0];
  private frameF = 0; private frameH = 260; private frameOff: [number, number] = [0, 0]; private frameShip: SimShip | null = null;
  private hostileBuf: SimShip[] = [];
  paused = false;
  /** Game feel (design 6.1). */
  readonly shake = new Shake(); readonly hitStop = new HitStop(); readonly pushIn = new PushIn(); readonly popups = new Popups();
  feel: FeelSettings;
  /** Recent hits on the player for the HUD's damage-direction arcs. */
  readonly damageDirs: DamageDir[] = [];
  /** Frame cost as last measured from the renderer (draw calls over the whole frame, including post passes). */
  stats = { calls: 0, triangles: 0, frameMs: 0 };
  /** Star proximity 0..1: drives the heat shimmer and the player hull glow. */
  heat = 0;
  readonly jump = new JumpTunnel();
  private shipMesh = new Map<SimShip, THREE.Group>();
  private pickupMesh = new Map<SimPickup, THREE.Mesh>();
  private projectiles: ProjectileRenderer | null = null;
  private combatOverlay: CombatOverlay | null = null;
  private sweep: THREE.Mesh | null = null;
  private ringPos: [number, number] = [0, 0];
  private vfx: Vfx | null = null;
  private roidField: RoidField | null = null;
  /** Real layout: scenery rocks of the belt the ship is flying through (ISL-63). */
  private beltRocks: BeltRocks | null = null;
  private kit = new ShipKit();
  private sky: SkyHandle | null = null;
  private skyBuilder: SkyBuilder | null = null;
  private post: PostStack | null = null;
  private unsub: (() => void)[] = [];
  private frame = 0; private clock = 0;
  private sun!: THREE.DirectionalLight;
  private stars!: THREE.Points;
  private dust!: THREE.Points; private dustSeed = new Float32Array(0);
  private pickupGeo = keep(new THREE.OctahedronGeometry(4));
  private pickupMats = new Map<number, THREE.MeshStandardMaterial>();
  private camInit = false;
  private playerImpact = false; private fov = 48;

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
  /** Distance to the nearest hostile ship (Infinity when none), for combat declutter. */
  nearestHostile(): number { const p = this.arena.player; let best = Infinity; for (const s of this.arena.ships) if (s !== p && !s.dead && this.arena.hostile(p, s)) best = Math.min(best, Math.hypot(s.x - p.x, s.z - p.z)); return best; }
  nextHop() { return this.arena.nextHop(); }
  jumpCost() { return this.arena.jumpCost(); }
  startJump() { this.arena.startJump(); }
  /** ISL-145: the flown interstellar drive (target, spool, bubble) and the system's gates. */
  get drive() { return this.arena.drive; }
  get bubble() { return this.arena.bubble; }
  get gates() { return this.arena.gates; }
  inTransit() { return this.arena.inTransit(); }
  engageDrive() { return this.arena.engageDrive(); }
  cycleTarget(hostileOnly = false) { this.arena.cycleTarget(hostileOnly); }
  clearTarget() { this.arena.clearTarget(); }
  leadPoint() { return this.arena.leadPoint(); }
  /** Player position and heading as drawn this frame (interpolated), for HUD overlays that must sit on the hull. */
  playerPose() { return this.interp(this.arena.player); }
  /** Face-target assist (ISL-71): turns the nose to the lead point at the hull's own turn rate. */
  get face() { return this.arena.input.face; } set face(v: boolean) { this.arena.input.face = v; }
  /** True while the combat camera is framing a target (zoom then biases the frame instead of the base height). */
  get framing() { return this.frameShip !== null; }
  /** Zoom by factor k: a bias on the framing while it is active, the base camera height otherwise. */
  zoomBy(k: number) { if (this.framing) this.combatBias = clamp(this.combatBias * k, BIAS_MIN, BIAS_MAX); else this.camH = clamp(this.camH * k, CAM_H_MIN, CAM_H_MAX); }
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
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const real = typeof this.renderer.getContext === 'function'; // false for the unit tests' stand-in renderer
    if (real) {
      this.renderer.info.autoReset = false; // post passes render several times per frame; count the whole frame
      this.post = new PostStack(this.renderer, this.scene, this.camera); this.post.setQuality(getQuality());
      this.skyBuilder = new SkyBuilder(this.renderer);
    }
    uploadHullSets(typeof this.renderer.initTexture === 'function' ? this.renderer : null); // upload every faction's textures now so GPU texture counts are stable from the first frame
    let store: Storage | null = null; try { store = localStorage; } catch { /* unavailable */ }
    this.feel = loadFeel(store); this.shake.enabled = this.feel.shake;
    // A jump into a new system rebuilds the arena, so pool capacity follows the tier from the next load; the rest applies now.
    onQualityChange(q => { this.renderer.setPixelRatio(effectivePixelRatio(q, window.devicePixelRatio)); this.post?.setQuality(q); this.arena.budgets = { ...profileOf(q), maxProjectiles: this.arena.budgets.maxProjectiles }; this.resize(); });
    this.arena.on.loaded = (sys, from) => this.load(sys, from);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.subscribe();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.post?.resize();
  }

  /** Persisted player toggles for the feel features (design 6.1: screen shake can be turned off; damage numbers are optional). */
  setFeel(patch: Partial<FeelSettings>) {
    this.feel = { ...this.feel, ...patch }; this.shake.enabled = this.feel.shake;
    let store: Storage | null = null; try { store = localStorage; } catch { /* unavailable */ }
    saveFeel(store, this.feel);
  }

  private shipById(id: string): SimShip | undefined { for (const s of this.arena.ships) if (String(s.id) === id) return s; return undefined; }

  /** Presentation reacts to the simulation's events; nothing here feeds back into it. */
  private subscribe() {
    const player = () => this.arena.player;
    this.unsub.push(
      bus.on('weaponFired', e => { const s = this.shipById(e.shipId); if (!s) return; this.vfx?.fired(s, e.weapon); if (s.isPlayer) this.shake.add(e.weapon.kind === 'missile' ? 0.05 : 0.018 + e.weapon.dmg / 2500); }),
      bus.on('hit', e => {
        const s = this.shipById(e.targetId); if (!s) return;
        this.vfx?.hit(s, e.shield, e.dmg);
        if (s.isPlayer) { this.shake.add(e.shield ? 0.07 : 0.14 + Math.min(0.3, e.dmg / 120)); if (!e.shield) this.post?.hit(Math.min(1, 0.4 + e.dmg / 60)); this.playerImpact = true; }
        else if (this.feel.damageNumbers && e.dmg >= 1) this.popups.add(String(Math.round(e.dmg)), s.x, s.z, 'damage', 0.8);
      }),
      bus.on('shipDestroyed', e => {
        const s = this.shipById(e.shipId); if (!s) return;
        this.vfx?.destroyed(s, e.size);
        const p = player(), d = Math.hypot(s.x - p.x, s.z - p.z);
        this.shake.add(s.isPlayer ? 0.8 : Math.min(0.7, e.size * 0.22) * Math.max(0, 1 - d / 3500));
        this.hitStop.trigger(hitStopMs(e.size, e.byPlayer)); if (e.byPlayer && e.size >= 2) this.pushIn.trigger(e.size);
      }),
      bus.on('jumpArrived', () => this.jump.arrived()),
      bus.on('creditsChanged', e => { if (e.delta > 0) { const p = player(); if (p) this.popups.add(`+${Math.round(e.delta).toLocaleString('en-US')} cr`, p.x, p.z, 'credit', 1.6); } }),
    );
  }
  dispose() { for (const u of this.unsub) u(); this.unsub = []; this.vfx?.dispose(); this.roidField?.dispose(); this.beltRocks?.dispose(); this.sky?.dispose(); this.skyBuilder?.dispose(); this.post?.dispose(); this.combatOverlay?.dispose(); this.kit.dispose(); }

  // ------------------------------------------------------------ system loading

  load(sysId: number, from = -1, via?: 'gate' | 'drive') {
    this.vfx?.dispose(); this.vfx = null; this.roidField?.dispose(); this.roidField = null; this.beltRocks?.dispose(); this.beltRocks = null;
    this.sky?.dispose(); this.sky = null; this.scene.background = null; this.scene.environment = null;
    disposeObject(this.scene); // geometry, materials and textures; shared resources are kept
    this.scene.clear();
    this.kit.dispose(); this.kit = new ShipKit();
    this.projectiles?.dispose(); this.projectiles = null;
    this.combatOverlay?.dispose(); this.combatOverlay = null;
    this.shipMesh.clear(); this.pickupMesh.clear(); this.bodyMesh = []; this.gateMesh = []; this.popups.clear(); this.damageDirs.length = 0;
    this.arena.budgets = profileOf(getQuality());
    this.arena.load(sysId, from, via);
    const det = this.det, sys = det.sys, q = getQuality(), real = !!this.arena.real;
    // Real layout: planets are thousands of km across and sit below the play plane, so the view reaches much further
    // (the logarithmic depth buffer keeps precision); the legacy layout keeps its near range.
    const far = real ? 1e10 : 1500000; if (this.camera.far !== far) { this.camera.far = far; this.camera.updateProjectionMatrix(); }
    // Per-system procedural nebula cubemap, rendered once, plus the PMREM environment lit from it (design 4.3.6, 4.4).
    if (this.skyBuilder) {
      this.sky = this.skyBuilder.build(skyParams(sys.seed, starOf(sys).color), q);
      this.scene.background = this.sky.background; this.scene.environment = this.sky.environment; this.scene.environmentIntensity = 0.55;
    } else this.scene.background = new THREE.Color(0x03050a);
    this.stars = starfield(sys.seed); this.scene.add(this.stars);
    this.dustSeed = new Float32Array(160 * 3).map(() => Math.random()); // cosmetic only
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(160 * 3), 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0x9fb4d8, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false }));
    this.dust.frustumCulled = false; this.scene.add(this.dust);
    // Key light from the star, coloured by its class; a cool dim fill from the other side (design 4.4).
    this.scene.add(new THREE.HemisphereLight(0x6f8fd0, 0x161a28, 0.55));
    this.sun = new THREE.DirectionalLight(new THREE.Color(starOf(sys).color).lerp(new THREE.Color(0xffffff), 0.3), 2.2 + starOf(sys).heat * 0.5);
    this.scene.add(this.sun); this.scene.add(this.sun.target);

    for (const b of det.bodies) { const m = this.makeBodyMesh(b); this.scene.add(m); this.bodyMesh.push(m); }
    for (const g of this.arena.gates) { const m = gateMesh(GATE_RING_GU, g.bearing, g.trunk); m.userData.gateId = g.id; this.scene.add(m); this.gateMesh.push(m); }
    this.basesV = basesVersion();
    this.roidField = new RoidField(this.arena.roids, real ? 24 : 0); this.scene.add(this.roidField.group);
    if (real && det.bodies.some(b => b.kind === 'field')) { this.beltRocks = new BeltRocks(BELT_ROCKS[q]); this.scene.add(this.beltRocks.mesh); }
    const budget = this.arena.budgets;
    this.vfx = new Vfx({ maxParticles: budget.maxParticles, maxDebris: profileOf(q).maxDebris, maxShips: budget.maxShips });
    this.vfx.onBoom = (x, z, mag) => { const p = this.arena.player, d = Math.hypot(x - p.x, z - p.z); this.shake.add(mag * Math.max(0, 1 - d / 3500)); };
    this.scene.add(this.vfx.group);
    // Shots: one instanced mesh per weapon, written straight from the simulation's pool. HDR colours feed the bloom.
    const cap = this.arena.sim.projectiles.capacity;
    this.projectiles = new ProjectileRenderer(this.arena.sim.projectiles, WEAPON_FAMILIES.map(w => ({
      maxInstances: w.kind === 'missile' ? Math.min(cap, this.arena.budgets.maxMissiles) : cap,
      material: new THREE.MeshBasicMaterial({ color: new THREE.Color(w.color).multiplyScalar(w.kind === 'missile' ? 1.0 : 1.9), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
      length: (w.kind === 'missile' ? 10 : 9 + w.dmg * 0.3) / 8, thickness: (w.kind === 'missile' ? 3 : 1.8) / 4,
    })));
    this.scene.add(this.projectiles.group);
    this.combatOverlay = new CombatOverlay(this.arena.debris.pool, id => { const s = this.arena.ships.find(x => x.id === id); if (!s) return null; const r = this.interp(s); this.ringPos[0] = r[0]; this.ringPos[1] = r[1]; return this.ringPos; });
    this.scene.add(this.combatOverlay.group);
    this.scene.add(this.jump.mesh);
    this.sweep = makeSweepRing(); this.scene.add(this.sweep);
    if (!this.camInit) { this.camInit = true; this.camH = clamp(shipLength(SHIP[P.ship]) * (window.innerWidth < window.innerHeight ? 18 : 10), CAM_H_MIN, CAM_H_MAX); }
    this.camHNow = this.camH; this.frameF = 0; this.frameShip = null; this.combatBias = 1;
    this.syncScene(0);
    this.precompile();
  }

  private makeBodyMesh(b: Body): THREE.Object3D {
    let m: THREE.Object3D;
    if (b.kind === 'star') m = starMesh(b.radius, b.color);
    else if (b.kind === 'planet' || b.kind === 'moon') m = planetMesh(b);
    else if (b.kind === 'station' && b.holding !== undefined) { const parts = this.playerParts(b); m = playerStationMesh(parts, partsKey(parts), b.seed, b.radius, b.color); }
    else if (b.kind === 'station') m = stationMesh(b.sub, b.color, b.radius, b.faction || 'independent', b.seed);
    else if (b.kind === 'field' && (b as RealGameBody).realKind === 'patch') m = new THREE.Group(); // a stretch of belt, not a rock: its rocks are the belt layer and the mineable cluster
    else if (b.kind === 'field') m = new THREE.Mesh(asteroidGeometry(b.radius, b.seed), new THREE.MeshStandardMaterial({ color: ROID_COLORS[b.sub], roughness: 0.95, flatShading: true }));
    else { const d = SHIPS[b.seed % 12]; m = shipMesh(d, 'ashen', this.kit, false); m.scale.setScalar(2); m.rotation.set(0.5, b.seed % 6, 0.9); }
    m.userData.bodyId = b.id;
    return m;
  }
  private playerParts(b: Body) { const h = holdingById(b.holding!); return playerStationParts(h?.modules ?? [], gameDay()); }
  /**
   * Player stations (ISL-120) come and go with claims and change with their modules while you are in the system: on any
   * holdings change, give new station bodies a mesh, drop meshes of bodies that left, and rebuild a station whose part list
   * changed (old geometry freed). Seeded bodies never change after load, so this only ever touches the tail of the list.
   */
  private basesV = -1;
  private syncBodies() {
    const bs = this.det.bodies, v = basesVersion();
    if (v === this.basesV && bs.length === this.bodyMesh.length) return;
    this.basesV = v;
    while (this.bodyMesh.length > bs.length) removeAndDispose(this.bodyMesh.pop()!);
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i]; let m: THREE.Object3D | undefined = this.bodyMesh[i];
      if (m && m.userData.bodyId !== b.id) { removeAndDispose(m); m = undefined; }
      if (!m) { m = this.makeBodyMesh(b); this.scene.add(m); this.bodyMesh[i] = m; continue; }
      if (b.holding !== undefined && m.userData.player) { const parts = this.playerParts(b); rebuildPlayerStation(m as THREE.Group, parts, partsKey(parts), b.seed, b.radius); }
    }
  }

  /** Compile every shader the system can use now (hidden behind the jump tunnel) rather than on first sight in combat. Real renderers only. */
  private precompile() {
    if (!this.post && !this.skyBuilder) return;
    const hidden = this.jump.mesh.visible; this.jump.mesh.visible = true;
    this.renderer.compile(this.scene, this.camera);
    this.uploadOffscreen();
    this.jump.mesh.visible = hidden;
    this.post?.warm();
  }

  /** Upload the geometry and textures of bodies that are off screen right now (one unculled draw), so they are not created the first time orbits or a turn bring them into view.
   *  Without this the GPU resource counts creep up by a geometry and a texture mid-session and leak checks that take a baseline see it as a leak. */
  private uploadOffscreen() {
    const culled: THREE.Object3D[] = [];
    this.scene.traverse(o => { if (o.frustumCulled && (o as THREE.Mesh).isMesh) { o.frustumCulled = false; culled.push(o); } });
    try { this.renderer.render(this.scene, this.camera); } finally { for (const o of culled) o.frustumCulled = true; }
  }

  // ------------------------------------------------------------ simulation clock

  /** Feed elapsed wall time to the fixed-step simulation (60 Hz regardless of frame rate). Hit stop only slows this feed. */
  update(dt: number) {
    if (this.paused) return;
    this.arena.advance(dt * this.hitStop.step(dt));
  }

  // ------------------------------------------------------------ mirroring the simulation

  private pickupMat(color: number) {
    let m = this.pickupMats.get(color);
    if (!m) { m = keep(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, flatShading: true })); this.pickupMats.set(color, m); }
    return m;
  }

  /** Position and heading between the previous and current fixed step. */
  private interp(s: SimShip): [number, number, number] {
    const a = this.arena.fixed.alpha, b = s.body;
    return [b.px + (b.x - b.px) * a, b.py + (b.y - b.py) * a, b.pAngle + angDiff(b.pAngle, b.angle) * a];
  }

  private syncScene(dt: number) {
    const arena = this.arena, f = ++this.frame;
    const kick = this.vfx?.kick;
    // ships: two merged meshes each (hull, lights)
    for (const s of arena.ships) {
      let m = this.shipMesh.get(s);
      // A refit changes what the hull shows (weapons, armour, pods): rebuild the player's and wingmen's meshes when the visible fit changes (NPC fits are fixed).
      if (m && (s.isPlayer || s.ally) && m.userData.fit !== fitKey(fitOf(s.mods))) { removeAndDispose(m); this.shipMesh.delete(s); m = undefined; }
      if (!m) { m = shipMesh(s.def, s.isPlayer ? 'player' : s.ally ? 'ally' : s.faction, this.kit, true, s.mods); this.scene.add(m); this.shipMesh.set(s, m); }
      m.userData.f = f;
      const [x, z, rot] = this.interp(s), k = (kick?.get(s) ?? 0) * (m.userData.len as number) * 0.04; // recoil kick: the hull jerks back along its heading
      m.position.set(x - Math.cos(rot) * k, 0, z - Math.sin(rot) * k); m.rotation.y = -rot; m.rotation.x = s.bank;
      m.scale.setScalar(shipDrawScale(m.userData.len as number, this.camera.position.distanceTo(m.position), this.fov, window.innerHeight));
    }
    for (const [s, m] of this.shipMesh) if (m.userData.f !== f) { removeAndDispose(m); this.shipMesh.delete(s); }
    this.roidField?.update(dt, arena.roids);
    // pickups
    for (const k of arena.pickups) {
      let m = this.pickupMesh.get(k);
      if (!m) { m = new THREE.Mesh(this.pickupGeo, this.pickupMat(k.color)); this.scene.add(m); this.pickupMesh.set(k, m); }
      m.userData.f = f; m.position.set(k.x, 0, k.z); m.rotation.y += dt * 2;
    }
    for (const [k, m] of this.pickupMesh) if (m.userData.f !== f) { removeAndDispose(m); this.pickupMesh.delete(k); }
    this.projectiles?.update(arena.fixed.alpha);
    this.combatOverlay?.update(arena.fixed.alpha, performance.now());
  }

  private engines = (s: SimShip) => { const g = this.shipMesh.get(s); return g ? { list: g.userData.engines as number[][], len: g.userData.len as number, k: g.scale.x } : null; };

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
    for (const s of this.ships) if (!s.isPlayer && this.arena.shipKnown(s)) test(s, s.x, 0, s.z, false);
    for (const o of this.roids) test(o, o.x, 0, o.z, false);
    if (!best) for (const b of this.det.bodies) {
      if (!this.arena.bodyKnown(b)) continue; // an undiscovered derelict cannot be tapped into a destination
      // A tap anywhere on a body's disc counts, so measure from its on-screen edge.
      const c = this.project(b.x, bodyY(b), b.z); if (!c) continue;
      const e = this.project(b.x + b.radius, bodyY(b), b.z); const rpx = e ? Math.abs(e.x - c.x) : 0;
      const d = Math.max(0, Math.hypot(c.x - px, c.y - py) - rpx) ** 2;
      if (d < bd) { bd = d; best = b; isBody = true; }
    }
    if (!best) return false;
    if (isBody) { this.nav = best; this.on.toast(`Destination: ${best.name}`); } else this.target = best;
    return true;
  }

  // ------------------------------------------------------------ render

  /** Direction (world angle) a hit on the player came from, when the sim reported no impact point (beams). */
  private fallbackHitAngle(): number | null {
    const p = this.arena.player; let best: SimShip | null = null, bd = Infinity;
    for (const s of this.arena.ships) { if (s === p || s.dead || !this.arena.hostile(p, s)) continue; const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; best = s; } }
    return best ? Math.atan2(best.z - p.z, best.x - p.x) : null;
  }

  render(dt: number) {
    const t0 = performance.now();
    this.clock += dt;
    lightClock.value = this.clock;
    this.shake.step(dt); this.popups.step(dt);
    for (let i = this.damageDirs.length - 1; i >= 0; i--) { this.damageDirs[i].age += dt; if (this.damageDirs[i].age > 1.2) this.damageDirs.splice(i, 1); }
    this.syncScene(dt);
    const p = this.player, [ix, iz] = this.interp(p);
    this.jump.update(dt, this.arena.jumping, this.camera.aspect);
    if (this.sweep) updateSweepRing(this.sweep, this.arena.sensors, this.camHNow);
    this.vfx?.update(dt, { arena: this.arena, camera: this.camera, camH: this.camHNow, interp: s => this.interp(s), engines: this.engines });
    // A hit on the player with no impact position in this frame's effects (beams) still points at its likely source.
    if (this.playerImpact) { this.playerImpact = false; const a = this.vfx?.lastPlayerImpact ?? this.fallbackHitAngle(); if (a !== null && a !== undefined) this.damageDirs.push({ angle: a, age: 0 }); if (this.vfx) this.vfx.lastPlayerImpact = null; }
    // Camera: velocity lead, speed zoom, push-in on a kill, and shake.
    const sp = Math.hypot(p.vx, p.vz);
    let want = this.camH * (1 + p.cruiseF * 2.2) * speedZoom(sp * (1 - p.cruiseF), 520, 0.18) * this.pushIn.step(dt);
    // Near a large body, pull back so the world fills the frame under the ship.
    let lean = 0, star: Body | null = null;
    for (const b of this.det.bodies) {
      if (b.kind === 'star' && !star) star = b;
      if (b.radius < 150) continue;
      const d = Math.hypot(b.x - ix, b.z - iz) - b.radius;
      let f = clamp(1 - d / (b.radius * 1.2 + 500), 0, 1); f = f * f * (3 - 2 * f);
      // Real-layout worlds are thousands of km across: pull back only a few times the flight view, not to fit the world.
      const fit = b.radius * (b.kind === 'star' ? 1.5 : 2.0), top = this.arena.real ? Math.min(fit, this.camH * 4) : fit;
      if (f > lean) { lean = f; want = Math.max(want, this.camH + (top - this.camH) * f); }
    }
    const f = this.updateFraming(dt, ix, iz);
    // ISL-140: outside combat framing the camera is centred exactly on the ship, so it sits at the screen centre at every zoom. The velocity lead
    // and the lean toward a world used to shift the centre by a fixed world distance, which moved the ship across the screen as zoom changed.
    const f0 = this.frameF;
    // Portrait sheet open (it covers the middle of the screen) and no combat framing: slide the view so the ship's screen point lands at the middle of the free rect.
    let pox = 0, poz = 0;
    if (this.panelOpen && this.safeRect && f0 < 0.99 && window.innerHeight > window.innerWidth) {
      const s = this.safeRect, q = groundCam(ix, iz, this.camHNow, this.fov, window.innerWidth, window.innerHeight).unproject((s.l + s.r) / 2, (s.t + s.b) / 2);
      if (q) { pox = ix - q.x; poz = iz - q.z; }
    }
    const pk = Math.min(1, dt * 3.5); this.panelOff[0] += (pox - this.panelOff[0]) * pk; this.panelOff[1] += (poz - this.panelOff[1]) * pk;
    const cx = ix + this.frameOff[0] * f0 + this.panelOff[0] * (1 - f0), cy = 0, cz = iz + this.frameOff[1] * f0 + this.panelOff[1] * (1 - f0);
    if (f > 0) want = Math.exp(Math.log(want) + (Math.log(this.frameH) - Math.log(want)) * f);
    this.camHNow += (want - this.camHNow) * Math.min(1, dt * 3);
    const h = this.camHNow, sh = this.shake.offset(h);
    this.camera.position.set(cx + sh.x, cy + h, cz + h * RIG.back + sh.z);
    this.camera.lookAt(cx, cy, cz + h * RIG.look);
    if (sh.roll) this.camera.rotateZ(sh.roll);
    const fov = 48 + this.jump.phase.tunnel * 26 + this.jump.phase.charge * 6;
    if (Math.abs(fov - this.fov) > 0.05) { this.fov = fov; this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.stars.position.copy(this.camera.position);
    // Dust wraps around the ship in a box that scales with zoom, so motion always reads.
    const S = h * 3.2, dp = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.dustSeed.length; i += 3) {
      const wrap = (v: number, c: number) => ((((v * S - c) % S) + S) % S) - S / 2;
      dp.setXYZ(i / 3, ix + wrap(this.dustSeed[i], ix), (this.dustSeed[i + 1] - 0.5) * h * 0.5 - h * 0.1, iz + wrap(this.dustSeed[i + 2], iz));
    }
    dp.needsUpdate = true;
    // Sunlight always comes from the star's side, raised so ship tops are lit.
    const st0 = this.det.bodies[0], sx = st0.x - ix, sz = st0.z - iz, sl = Math.hypot(sx, sz) || 1;
    this.sun.position.set(ix + sx / sl * 1000, 700, iz + sz / sl * 1000); this.sun.target.position.set(ix, 0, iz);
    const sun = new THREE.Vector3();
    this.syncBodies();
    for (let i = 0; i < this.gateMesh.length; i++) {
      const g = this.arena.gates[i], m = this.gateMesh[i]; if (!g) continue;
      const at = this.arena.gatePos(g); m.position.set(at.x, 0, at.z); (m.userData.ring as THREE.Object3D).rotation.z += dt * 0.15;
    }
    for (let i = 0; i < this.det.bodies.length; i++) {
      const b = this.det.bodies[i], m = this.bodyMesh[i];
      m.position.set(b.x, bodyY(b), b.z);
      if (b.kind === 'derelict') m.rotation.y += dt * 0.05;
      const spin = m.userData.spin as THREE.Object3D | undefined; if (spin) spin.rotation.y += dt * (b.kind === 'station' ? 0.12 : 0.02);
      const planet = m.userData.planet as { tick(t: number, sun: THREE.Vector3): void } | undefined;
      if (planet) { const ex = st0.x - b.x, ez = st0.z - b.z, d = Math.hypot(ex, ez) || 1; sun.set(ex / d, 0.16, ez / d).normalize(); planet.tick(this.clock, sun); }
    }
    const rs = this.arena.real;
    if (this.beltRocks && rs) { const v = rs.beltAt(ix, iz); this.beltRocks.update(ix, iz, h * 4, v?.density ?? 0, rs.shiftX, rs.shiftZ, this.clock); }
    // Star proximity: heat shimmer in post and the player hull cooking orange.
    let heat = 0;
    if (star) { const d = Math.hypot(star.x - ix, star.z - iz) - star.radius; heat = clamp(1 - d / (star.radius * 0.9 + 600), 0, 1) * clamp(starOf(this.det.sys).heat / 1.2, 0.5, 1.4); heat = clamp(heat, 0, 1); }
    this.heat += (heat - this.heat) * Math.min(1, dt * 2);
    this.post && (this.post.heat = this.heat); hullMaterials('player').heat.value = this.heat;
    if (this.heat > 0.4) this.shake.add(0.004 * this.heat);
    if (this.vfx && this.vfx.skim > 0.2) this.shake.add(0.004 * this.vfx.skim);
    // draw
    this.renderer.info.reset();
    if (this.post) this.post.render(dt); else this.renderer.render(this.scene, this.camera);
    const info = this.renderer.info.render;
    this.stats.calls = info.calls; this.stats.triangles = info.triangles; this.stats.frameMs += (performance.now() - t0 - this.stats.frameMs) * 0.1;
  }
  /** Combat framing (ISL-71): eases a camera offset and height that keep the player and a hostile on screen; returns the blend 0..1. */
  private updateFraming(dt: number, ix: number, iz: number): number {
    const a = this.arena, p = a.player, buf = this.hostileBuf; buf.length = 0;
    let tgt: SimShip | null = null;
    if (this.feel.combatFraming && !a.jumping && p.cruiseF < 0.3) {
      for (const s of a.ships) if (s !== p && !s.dead && a.hostile(p, s) && a.shipKnown(s)) buf.push(s);
      const sel = a.target && isShip(a.target) ? a.target : null;
      tgt = pickFramingTarget(p, sel, !!sel && a.hostile(p, sel) && a.shipKnown(sel), buf, a.weaponRange(), this.frameShip !== null);
    }
    const W = window.innerWidth, H = window.innerHeight;
    if (tgt) {
      const [tx, tz] = this.interp(tgt);
      const r = frameCombat({ player: { x: ix, z: iz }, target: { x: tx, z: tz }, W, H, safe: this.safeRect ?? { l: 0, t: 0, r: W, b: H }, fov: this.fov, shipLen: p.radius * 2, heading: p.rot, bias: this.combatBias });
      if (this.frameF < 0.01) { this.frameOff[0] = this.frameOff[1] = 0; this.frameH = this.camHNow; }
      const k = Math.min(1, dt * 3.5);
      this.frameOff[0] += (r.cx - ix - this.frameOff[0]) * k; this.frameOff[1] += (r.cz - iz - this.frameOff[1]) * k;
      this.frameH = Math.exp(Math.log(this.frameH) + (Math.log(r.h) - Math.log(this.frameH)) * k);
    } else if (this.frameF < 0.01) this.combatBias = 1;
    this.frameShip = tgt;
    this.frameF += ((tgt ? 1 : 0) - this.frameF) * Math.min(1, dt * 2.5);
    if (!tgt && this.frameF < 0.002) this.frameF = 0;
    return this.frameF;
  }
  /** Hand the HUD's latest combat view to the overlay (rings, trajectories). */
  setCombatView(v: CombatView, nowMs: number) { this.combatOverlay?.setView(v, nowMs); }
  /** Seconds since the last combat view, for extrapolating tracks between 10 Hz updates. */
  combatElapsed(nowMs: number) { return this.combatOverlay?.elapsed(nowMs) ?? 0; }
  /** Debug counter of live GPU resources (see resources.ts). */
  gpuCounts() { return resourceCounts(this.renderer); }
  /** Estimated GPU bytes in the scene and frame buffers (dispose.ts), for the 150 MB budget check. */
  // every faction's hull textures are uploaded at start-up (uploadHullSets), so they count whichever factions the scene holds
  gpuBytes() { return estimateGpuBytes(this.renderer, this.scene, hullTextures()); }
  bodyY(b: Body) { return bodyY(b); }
  /** Hostile missiles in flight within `range` of the player, for the HUD's incoming warnings (reused array, valid until the next call). */
  incoming(range = 4500): { x: number; z: number }[] {
    const out = this.incomingBuf; out.length = 0;
    const pool = this.arena.sim.projectiles, pid = this.arena.player.id, a = this.arena.fixed.alpha, p = this.arena.player;
    for (let i = 0; i < pool.count && out.length < 6; i++) {
      if (pool.owner[i] === pid || WEAPON_FAMILIES[pool.family[i]]?.kind !== 'missile') continue;
      const x = pool.px[i] + (pool.x[i] - pool.px[i]) * a, z = pool.py[i] + (pool.y[i] - pool.py[i]) * a;
      if (Math.hypot(x - p.x, z - p.z) < range) out.push({ x, z });
    }
    return out;
  }
  private incomingBuf: { x: number; z: number }[] = [];
  /** Live particles, for tests and the debug overlay. */
  vfxCounts() { return this.vfx ? { particles: this.vfx.pool.n, debris: this.vfx.debris.n, cap: this.vfx.pool.cap } : { particles: 0, debris: 0, cap: 0 }; }
}
