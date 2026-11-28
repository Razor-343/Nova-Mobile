// In-system simulation and 3D rendering: flight, AI, combat, mining, cruise, hyperjumps.
// Play happens on the y=0 plane. Planets and stars sit below it so ships pass over them.
import * as THREE from 'three';
import { FACTION, MODULE, SHIP, SHIPS, ShipDef, ModuleDef, WeaponDef, autoFit, COMMODITIES } from '../content/tables';
import { Body, SysDetail, systemDetail, updateOrbits, galaxy } from '../sim/game/galaxy';
import { P, Stats, computeStats, stats, rep, adjustRep, addCargo, cargoFree, shipValue, Mission, jumpCostOf } from '../sim/game/state';
import { RNG, TAU, clamp, angDiff, hashStr } from '../core/util';
import { disposeObject, removeAndDispose, keep, resourceCounts } from './dispose';
import { shipMesh, stationMesh, planetMesh, starMesh, starfield, asteroidGeometry, glowSprite, shipLength, ROID_COLORS } from './meshes';

export interface Ship {
  id: number; def: ShipDef; mods: string[]; st: Stats; weapons: { m: ModuleDef; w: WeaponDef; cd: number; beam?: THREE.Mesh }[];
  x: number; z: number; vx: number; vz: number; rot: number; bank: number; thrust: number;
  hull: number; shield: number; energy: number; faction: string; name: string; isPlayer: boolean;
  ai: AI | null; mesh: THREE.Group; radius: number; dead: boolean; angry: boolean; bounty: number; missionId?: string; cruiseF: number;
}
interface AI { role: 'trader' | 'patrol' | 'pirate' | 'miner'; state: 'travel' | 'attack' | 'flee' | 'leave'; tgt: Ship | null; dest: Body | null; think: number; leaveA: number; }
export interface Roid { x: number; z: number; ox: number; oz: number; field: Body; r: number; hp: number; type: string; mesh: THREE.Mesh; acc: number; spin: number; dead: boolean; }
interface Shot { x: number; z: number; vx: number; vz: number; life: number; w: WeaponDef; owner: Ship; mesh: THREE.Object3D; tgt: Ship | null; }
interface Pickup { x: number; z: number; vx: number; vz: number; id: string; qty: number; mesh: THREE.Mesh; life: number; }
interface Fx { s: THREE.Sprite; life: number; max: number; grow: number; }

export const CRUISE_MULT = 24;
const BODY_SINK = (b: Body) => b.kind === 'station' ? -(b.radius * 0.45 + 14) : b.kind === 'field' ? -(b.radius * 0.8 + 10) : b.kind === 'derelict' ? -36 : -(b.radius * 1.08 + 24);

export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(48, 1, 2, 1500000);
  renderer: THREE.WebGLRenderer;
  det!: SysDetail;
  bodyMesh: THREE.Object3D[] = [];
  ships: Ship[] = []; shots: Shot[] = []; roids: Roid[] = []; pickups: Pickup[] = []; fx: Fx[] = [];
  player!: Ship;
  input = { jx: 0, jy: 0, jmag: 0, left: false, right: false, up: false, fire: false, fire2: false };
  target: Ship | Roid | null = null;
  nav: Body | null = null;
  autopilot = false; cruise = false;
  camH = 260; camHNow = 260;
  context: { label: string; kind: 'body' | 'jump' | ''; body?: Body; hint?: string } = { label: '', kind: '' };
  jumping = 0; jumpTo = -1;
  paused = false;
  on = { toast: (_: string) => { }, dead: () => { }, jumped: (_from: number) => { }, missionDone: (_: Mission) => { } };
  private sun!: THREE.DirectionalLight;
  private stars!: THREE.Points;
  private dust!: THREE.Points; private dustSeed = new Float32Array(0);
  private nextId = 1; private spawnT = 4; private ambushT = 30; private rng = new RNG(Date.now() & 0xffffff);
  private boltGeo = keep(new THREE.BoxGeometry(1, 1, 1));
  private mats = new Map<number, THREE.MeshBasicMaterial>();
  private fullToast = 0; private heatToast = 0;
  private lean = [0, 0, 0, 0]; private camInit = false;

  /** `renderer` is injectable so tests can run without WebGL. */
  constructor(canvas: HTMLCanvasElement, renderer?: THREE.WebGLRenderer) {
    this.renderer = renderer ?? new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
    this.ships = []; this.shots = []; this.roids = []; this.pickups = []; this.fx = []; this.bodyMesh = [];
    this.target = null; this.nav = null; this.autopilot = false; this.cruise = false; this.jumping = 0;
    this.det = systemDetail(sysId);
    const det = this.det, sys = det.sys;
    updateOrbits(det, P.clock);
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
    this.dustSeed = new Float32Array(160 * 3).map(() => Math.random());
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
      if (b.kind === 'field') this.makeField(b);
    }
    // Player
    const st = stats();
    this.player = this.makeShip(SHIP[P.ship], P.mods, 'player', P.name, 0x40e0ff, null);
    const p = this.player; p.isPlayer = true; p.st = st; p.hull = Math.min(P.hull, st.hullMax); p.shield = st.shieldMax; p.energy = st.ecap;
    if (P.pos && from < 0) { p.x = P.pos.x; p.z = P.pos.z; }
    else {
      // Arrive on the side of the system facing where we came from.
      const g = galaxy(); const a = from >= 0 ? Math.atan2(g[from].y - sys.y, g[from].x - sys.x) : this.rng.range(0, TAU);
      const d = this.jumpLimit() + 600;
      p.x = Math.cos(a) * d; p.z = Math.sin(a) * d; p.rot = a + Math.PI; p.vx = Math.cos(p.rot) * st.speed; p.vz = Math.sin(p.rot) * st.speed;
    }
    this.populate();
    this.spawnMissionTargets();
    if (!this.camInit) { this.camInit = true; this.camH = shipLength(SHIP[P.ship]) * (window.innerWidth < window.innerHeight ? 18 : 10); }
    this.camHNow = this.camH;
  }

  private makeField(b: Body) {
    const r = new RNG(b.seed);
    const gone = P.depleted[b.id] || 0;
    const n = Math.max(4, 24 - gone);
    for (let i = 0; i < n; i++) {
      const a = r.range(0, TAU), d = r.range(170, 900), rad = r.range(10, 34);
      const mesh = new THREE.Mesh(asteroidGeometry(rad, b.seed + i * 7), new THREE.MeshStandardMaterial({ color: ROID_COLORS[b.sub], roughness: 0.95, flatShading: true }));
      this.scene.add(mesh);
      this.roids.push({ x: 0, z: 0, ox: Math.cos(a) * d, oz: Math.sin(a) * d, field: b, r: rad, hp: rad * 9, type: b.sub, mesh, acc: 0, spin: r.range(-0.4, 0.4), dead: false });
    }
  }

  makeShip(def: ShipDef, mods: string[], faction: string, name: string, color: number, ai: AI | null): Ship {
    const st = computeStats(def, mods);
    const mesh = shipMesh(def, color); this.scene.add(mesh);
    const s: Ship = { id: this.nextId++, def, mods, st, weapons: [], x: 0, z: 0, vx: 0, vz: 0, rot: 0, bank: 0, thrust: 0, hull: st.hullMax, shield: st.shieldMax, energy: st.ecap,
      faction, name, isPlayer: false, ai, mesh, radius: shipLength(def) * 0.5, dead: false, angry: false, bounty: 0, cruiseF: 0 };
    for (const id of mods) { const m = MODULE[id]; if (m?.w) s.weapons.push({ m, w: m.w, cd: Math.random() }); }
    this.ships.push(s); return s;
  }

  /** Rebuild the player's ship after buying a hull or changing modules. */
  refit() {
    const p = this.player; removeAndDispose(p.mesh);
    for (const w of p.weapons) if (w.beam) removeAndDispose(w.beam);
    const keep = { x: p.x, z: p.z, rot: p.rot };
    this.ships = this.ships.filter(s => s !== p);
    this.player = this.makeShip(SHIP[P.ship], P.mods, 'player', P.name, 0x40e0ff, null);
    Object.assign(this.player, keep, { isPlayer: true, st: stats() });
    this.player.hull = Math.min(P.hull, this.player.st.hullMax); this.player.shield = this.player.st.shieldMax; this.player.energy = this.player.st.ecap;
  }

  jumpLimit() { return this.det.sys.star.radius * 2 + 3200; }

  // ------------------------------------------------------------ NPC population

  private pickHull(faction: string, role: 'trader' | 'patrol' | 'pirate' | 'miner', maxSize: number): ShipDef {
    const want = role === 'trader' ? ['trade', 'civ'] : role === 'miner' ? ['mine'] : ['war'];
    const cap = role === 'pirate' ? Math.max(40000, shipValue() * 2.2) : Infinity;
    let pool = SHIPS.filter(s => want.includes(s.role) && s.size <= maxSize && s.cost <= cap && (s.faction === faction || (!s.faction && !FACTION[faction]?.pirate) || (FACTION[faction]?.pirate && !s.faction && s.size === 1 && role === 'pirate')));
    if (role !== 'trader' && role !== 'miner') { const own = pool.filter(s => s.faction === faction); if (own.length && this.rng.chance(0.6)) pool = own; }
    if (!pool.length) pool = SHIPS.filter(s => !s.faction && s.size === 1);
    // Small ships are far more common than capital ships.
    const w = pool.map(s => [1, 0.35, 0.08][s.size - 1]); let tot = w.reduce((a, b) => a + b, 0); let x = this.rng.next() * tot;
    for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x <= 0) return pool[i]; }
    return pool[0];
  }

  spawn(role: 'trader' | 'patrol' | 'pirate' | 'miner', faction: string, x: number, z: number, hull?: ShipDef): Ship {
    const sys = this.det.sys;
    const maxSize = role === 'pirate' ? (shipValue() < 90000 ? 1 : shipValue() < 600000 ? 2 : 3) : 3;
    const def = hull || this.pickHull(faction, role, maxSize);
    const mods = autoFit(def, Math.max(1, role === 'pirate' ? Math.ceil(sys.danger * 3) : sys.tech), this.rng.int(1, 1e9));
    const f = FACTION[faction];
    const s = this.makeShip(def, mods, faction, `${f.short} ${def.name}`, f.color, { role, state: 'travel', tgt: null, dest: null, think: this.rng.next(), leaveA: this.rng.range(0, TAU) });
    s.x = x; s.z = z; s.rot = this.rng.range(0, TAU);
    if (f.pirate) s.bounty = Math.round(def.cost * 0.04 + 300);
    this.pickDest(s);
    return s;
  }

  private sitesBodies() { return this.det.bodies.filter(b => b.sites.some(s => s.services.includes('market') || s.services.includes('fuel'))); }
  private pickDest(s: Ship) {
    const ai = s.ai!; const b = this.det.bodies;
    const ports = this.sitesBodies();
    if (ai.role === 'miner') { const f = b.filter(x => x.kind === 'field'); ai.dest = this.rng.chance(0.5) && f.length ? this.rng.pick(f) : ports.length ? this.rng.pick(ports) : null; }
    else if (ai.role === 'trader') ai.dest = ports.length && this.rng.chance(0.75) ? this.rng.pick(ports) : null;
    else ai.dest = this.rng.pick(b.filter(x => x.kind !== 'star'));
    ai.state = ai.dest ? 'travel' : 'leave';
  }

  private populate() {
    const sys = this.det.sys; const r = this.rng; const f = sys.faction;
    const bodies = this.det.bodies.filter(b => b.kind !== 'star');
    const near = (b: Body) => [b.x + r.range(-1500, 1500), b.z + r.range(-1500, 1500)];
    const pirateSys = !!FACTION[f]?.pirate;
    if (f !== 'none' && !pirateSys) {
      const nT = 3 + sys.tech + (sys.capital ? 4 : 0);
      for (let i = 0; i < nT; i++) { const [x, z] = near(r.pick(bodies)); this.spawn('trader', r.chance(0.7) ? f : r.pick(['independent', 'combine', 'drift']), x, z); }
      const nP = Math.round(sys.tech * 0.6 + (sys.capital ? 3 : 0) + (sys.danger > 0.3 ? 1 : 0));
      for (let i = 0; i < nP; i++) { const [x, z] = near(r.pick(bodies)); this.spawn('patrol', f, x, z); }
      const fields = bodies.filter(b => b.kind === 'field');
      for (let i = 0; i < Math.min(3, fields.length); i++) { const [x, z] = near(r.pick(fields)); this.spawn('miner', r.chance(0.5) ? f : 'drift', x, z); }
    }
    const nPir = pirateSys ? r.int(5, 8) : Math.round(sys.danger * r.range(0, 4));
    const pf = pirateSys ? f : sys.danger > 0.6 && r.chance(0.3) ? 'ashen' : 'redwake';
    for (let i = 0; i < nPir; i++) { const [x, z] = near(r.pick(bodies)); this.spawn('pirate', pf, x, z); }
    // Border wars: enemy raiders show up next to hostile territory.
    const g = galaxy(); const fe = FACTION[f];
    if (fe && !fe.pirate) for (const l of sys.links) { const of = g[l].faction; if (fe.enemies.includes(of) && !FACTION[of].pirate && r.chance(0.6)) { for (let i = 0; i < r.int(1, 3); i++) { const [x, z] = near(r.pick(bodies)); this.spawn('patrol', of, x, z); } } }
  }

  private spawnMissionTargets() {
    for (const m of P.missions) {
      if (m.type !== 'bounty' || m.done || m.destSys !== P.sys || m.deadline < P.day) continue;
      const b = this.rng.pick(this.det.bodies.filter(x => x.kind !== 'star'));
      const s = this.spawn('pirate', 'redwake', b.x + 900, b.z + 900, SHIP[m.targetShip!]);
      s.name = m.targetName!; s.missionId = m.id; s.bounty = 0; s.hull *= 1.3;
    }
  }

  // ------------------------------------------------------------ relations

  hostile(a: Ship, b: Ship): boolean {
    if (a === b) return false;
    if (a.isPlayer || b.isPlayer) {
      const o = a.isPlayer ? b : a;
      if (o.angry) return true;
      const f = FACTION[o.faction];
      return f.pirate ? rep(o.faction) < 25 : rep(o.faction) <= -30;
    }
    const fa = FACTION[a.faction], fb = FACTION[b.faction];
    return fa.enemies.includes(b.faction) || fb.enemies.includes(a.faction);
  }
  hostileNear(range: number): Ship | null {
    const p = this.player; let best: Ship | null = null, bd = range * range;
    for (const s of this.ships) { if (s === p || s.dead || !this.hostile(p, s)) continue; const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2; if (d < bd) { bd = d; best = s; } }
    return best;
  }

  // ------------------------------------------------------------ main update

  update(dt: number) {
    if (this.paused) return;
    P.clock += dt;
    updateOrbits(this.det, P.clock);
    this.updatePlayer(dt);
    for (const s of this.ships) if (!s.isPlayer && !s.dead) this.updateAI(s, dt);
    for (const s of this.ships) if (!s.dead) this.integrate(s, dt);
    this.updateShots(dt);
    this.updateRoids(dt);
    this.updatePickups(dt);
    this.updateFx(dt);
    this.ships = this.ships.filter(s => { if (s.dead) { removeAndDispose(s.mesh); for (const w of s.weapons) if (w.beam) removeAndDispose(w.beam); } return !s.dead; });
    if (this.target && (this.target as any).dead) this.target = null;
    this.spawnTick(dt);
    this.updateContext();
    P.pos = { x: this.player.x, z: this.player.z }; P.hull = this.player.hull;
  }

  private spawnTick(dt: number) {
    const sys = this.det.sys, r = this.rng, p = this.player;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = r.range(10, 22);
      const cap = sys.faction === 'none' ? 3 : 10 + sys.tech * 2;
      if (this.ships.length < cap && sys.faction !== 'none') {
        const a = r.range(0, TAU), d = this.jumpLimit() + r.range(0, 3000);
        const pir = !!FACTION[sys.faction].pirate;
        const role = pir ? 'pirate' : r.chance(0.65) ? 'trader' : r.chance(0.6) ? 'patrol' : 'miner';
        const s = this.spawn(role, pir || r.chance(0.75) ? sys.faction : 'independent', Math.cos(a) * d, Math.sin(a) * d);
        this.flash(s.x, s.z, 0x9fd0ff, 120);
      }
    }
    this.ambushT -= dt;
    if (this.ambushT <= 0) {
      this.ambushT = r.range(35, 80);
      const lawNear = this.det.bodies.some(b => b.kind === 'station' && b.sub !== 'pirate' && (b.x - p.x) ** 2 + (b.z - p.z) ** 2 < 3000 ** 2);
      if (!lawNear && !this.hostileNear(4000) && r.chance(sys.danger * 0.55) && rep('redwake') < 25) {
        const n = r.int(1, sys.danger > 0.6 ? 3 : 2); const a = r.range(0, TAU);
        const f = sys.faction === 'ashen' || (sys.danger > 0.7 && r.chance(0.2)) ? 'ashen' : 'redwake';
        for (let i = 0; i < n; i++) { const s = this.spawn('pirate', f, p.x + Math.cos(a + i * 0.3) * 2600, p.z + Math.sin(a + i * 0.3) * 2600); this.flash(s.x, s.z, 0xff8080, 120); }
        this.on.toast('Contacts dropping out of cruise nearby');
      }
    }
  }

  private maxSpeed(s: Ship) { return s.st.speed * (1 + s.cruiseF * CRUISE_MULT * (1 + s.st.cruise)); }

  private updatePlayer(dt: number) {
    const p = this.player, st = p.st, inp = this.input;
    p.thrust = 0;
    // passive systems
    p.shield = Math.min(st.shieldMax, p.shield + st.regen * dt);
    p.energy = Math.min(st.ecap, p.energy + st.eregen * dt);
    if (st.repair > 0 && p.hull < st.hullMax) p.hull = Math.min(st.hullMax, p.hull + st.repair * dt);
    // star heat
    const star = this.det.bodies[0]; const sd = Math.hypot(p.x, p.z);
    if (sd < star.radius * 1.5) {
      const dmg = (1 - sd / (star.radius * 1.5)) * 60 * this.det.sys.star.heat * (st.heat ? 0.25 / st.heat : 1) * dt;
      this.damage(p, dmg, null, null);
      if (P.clock - this.heatToast > 4) { this.heatToast = P.clock; this.on.toast('Hull temperature critical: too close to the star'); }
    }
    if (this.jumping > 0) { this.updateJump(dt); return; }

    const manual = inp.jmag > 0.15 || inp.left || inp.right || inp.up;
    if (manual && this.autopilot) { this.autopilot = false; }
    // cruise drive
    if (this.cruise) {
      const h = this.hostileNear(2200);
      if (h) { this.cruise = false; this.on.toast('Cruise disrupted: hostile contact'); }
      else if (!this.autopilot) for (const b of this.det.bodies) if ((b.x - p.x) ** 2 + (b.z - p.z) ** 2 < (b.radius + 500) ** 2 && p.cruiseF > 0.3) { this.cruise = false; this.on.toast(`Cruise disengaged near ${b.name}`); break; }
    }
    p.cruiseF = clamp(p.cruiseF + (this.cruise ? 0.45 : -2.2) * dt, 0, 1);
    const maxNow = this.maxSpeed(p);

    if (this.autopilot && this.nav) {
      const b = this.nav; const stopR = b.kind === 'star' ? b.radius * 1.9 : b.kind === 'planet' || b.kind === 'moon' ? b.radius * 0.55 : b.radius + 90;
      const dx = b.x - p.x, dz = b.z - p.z, dist = Math.hypot(dx, dz) || 1;
      if (dist > 4500 && !this.cruise && !this.hostileNear(2200)) this.cruise = true;
      if (dist < stopR + 1600 + maxNow * 0.2 && this.cruise) this.cruise = false;
      if (dist < stopR + 40) { this.autopilot = false; p.vx *= 0.2; p.vz *= 0.2; this.on.toast(`Arrived: ${b.name}`); }
      else {
        const sp = Math.min(maxNow, (dist - stopR) * 0.75 + 25);
        this.assist(p, dx / dist * sp, dz / dist * sp, Math.atan2(dz, dx), dt);
      }
    } else if (p.cruiseF > 0.05) {
      // In cruise the ship flies along its nose; steering is slower.
      this.turnToInput(p, dt, 0.5);
      const k = 1 - Math.exp(-2.5 * dt);
      p.vx += (Math.cos(p.rot) * maxNow - p.vx) * k; p.vz += (Math.sin(p.rot) * maxNow - p.vz) * k; p.thrust = 1;
    } else {
      const aligned = this.turnToInput(p, dt, 1);
      const th = inp.up ? 1 : inp.jmag > 0.15 && aligned ? Math.min(1, inp.jmag * 1.15) : 0;
      if (th > 0) {
        const fx = Math.cos(p.rot), fz = Math.sin(p.rot);
        p.vx += fx * st.accel * th * dt; p.vz += fz * st.accel * th * dt; p.thrust = th;
        // bleed sideways drift so the ship goes where it points
        const side = -p.vx * fz + p.vz * fx; const k = Math.min(1, 1.6 * dt);
        p.vx += fz * side * k; p.vz -= fx * side * k;
      } else { const k = Math.exp(-0.22 * dt); p.vx *= k; p.vz *= k; }
    }
    this.fireWeapons(p, inp.fire, inp.fire2, this.target && 'def' in this.target ? this.target : null, dt);
  }

  /** Turn toward joystick/keys. Returns true when roughly facing the requested heading. */
  private turnToInput(p: Ship, dt: number, k: number): boolean {
    const inp = this.input; const turn = p.st.turn * k;
    if (inp.left || inp.right) { const d = (inp.right ? 1 : 0) - (inp.left ? 1 : 0); p.rot += d * turn * dt; p.bank = THREE.MathUtils.lerp(p.bank, d * 0.5, 0.1); return true; }
    if (inp.jmag > 0.15) {
      const want = Math.atan2(inp.jy, inp.jx); const d = angDiff(p.rot, want); const step = clamp(d, -turn * dt, turn * dt);
      p.rot += step; p.bank = THREE.MathUtils.lerp(p.bank, clamp(d * 1.2, -0.6, 0.6), 0.1);
      return Math.abs(d) < 0.9;
    }
    p.bank *= 0.9; return true;
  }

  /** Flight assist: steer the velocity toward a wanted velocity while turning the nose to `face`. */
  private assist(s: Ship, wvx: number, wvz: number, face: number, dt: number) {
    const d = angDiff(s.rot, face); const step = clamp(d, -s.st.turn * dt, s.st.turn * dt);
    s.rot += step; s.bank = THREE.MathUtils.lerp(s.bank, clamp(d * 1.2, -0.6, 0.6), 0.1);
    if (s.cruiseF > 0.05) { const k = 1 - Math.exp(-2.5 * dt); s.vx += (wvx - s.vx) * k; s.vz += (wvz - s.vz) * k; s.thrust = 1; return; }
    let dvx = wvx - s.vx, dvz = wvz - s.vz; const dv = Math.hypot(dvx, dvz); const a = s.st.accel * dt;
    if (dv > a) { dvx *= a / dv; dvz *= a / dv; }
    s.vx += dvx; s.vz += dvz; s.thrust = dv > a * 0.5 ? 1 : 0.3;
  }

  private integrate(s: Ship, dt: number) {
    const max = this.maxSpeed(s); const sp = Math.hypot(s.vx, s.vz);
    if (sp > max) { const k = Math.max(max / sp, Math.exp(-3 * dt)); s.vx *= k; s.vz *= k; }
    s.x += s.vx * dt; s.z += s.vz * dt;
    s.mesh.position.set(s.x, 0, s.z); s.mesh.rotation.y = -s.rot; s.mesh.rotation.x = s.bank;
    const gl = s.mesh.userData.glows as THREE.Sprite[]; const L = s.mesh.userData.len;
    const sc = L * (0.12 + s.thrust * 0.3 + s.cruiseF * 0.5);
    for (const g of gl) g.scale.set(sc, sc, 1);
  }

  // ------------------------------------------------------------ AI

  private updateAI(s: Ship, dt: number) {
    const ai = s.ai!, st = s.st;
    s.shield = Math.min(st.shieldMax, s.shield + st.regen * dt);
    s.energy = Math.min(st.ecap, s.energy + st.eregen * dt);
    s.thrust = 0;
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = 0.5;
      const fighter = ai.role === 'patrol' || ai.role === 'pirate';
      if (ai.tgt && (ai.tgt.dead || (ai.tgt.x - s.x) ** 2 + (ai.tgt.z - s.z) ** 2 > 4500 ** 2)) { ai.tgt = null; if (ai.state !== 'leave') ai.state = 'travel'; }
      if (fighter && !ai.tgt) {
        let best: Ship | null = null, bd = 2600 ** 2;
        for (const o of this.ships) {
          if (o.dead || !this.hostile(s, o)) continue;
          if (ai.role === 'pirate' && o.ai && (o.ai.role === 'pirate')) continue;
          const d = (o.x - s.x) ** 2 + (o.z - s.z) ** 2; if (d < bd) { bd = d; best = o; }
        }
        if (best) { ai.tgt = best; ai.state = 'attack'; }
      }
      if (ai.state === 'attack' && s.hull < st.hullMax * 0.22 && ai.role === 'pirate' && s.faction !== 'ashen') ai.state = 'flee';
    }
    const cruiseOK = !ai.tgt;
    if (ai.state === 'attack' && ai.tgt) {
      const t = ai.tgt; const dx = t.x - s.x, dz = t.z - s.z, dist = Math.hypot(dx, dz) || 1;
      const range = s.weapons.length ? Math.min(...s.weapons.map(w => w.w.range)) : 400;
      s.cruiseF = Math.max(0, s.cruiseF - 2 * dt);
      const lead = dist / 900;
      const ax = t.x + (t.vx - s.vx) * lead, az = t.z + (t.vz - s.vz) * lead;
      const face = Math.atan2(az - s.z, ax - s.x);
      const want = dist > range * 0.6 ? st.speed : dist < range * 0.3 ? -st.speed * 0.4 : st.speed * 0.3;
      // circle a little rather than sitting still
      const side = Math.sin(s.id * 1.7 + P.clock * 0.3) * st.speed * 0.4;
      this.assist(s, t.vx * 0.5 + dx / dist * want - dz / dist * side, t.vz * 0.5 + dz / dist * want + dx / dist * side, face, dt);
      const aimed = Math.abs(angDiff(s.rot, face)) < 0.28;
      this.fireWeapons(s, aimed && dist < range * 1.05, aimed && dist < 2000, t, dt);
    } else if (ai.state === 'flee' || ai.state === 'leave') {
      const a = ai.state === 'flee' && ai.tgt ? Math.atan2(s.z - ai.tgt.z, s.x - ai.tgt.x) : ai.leaveA;
      s.cruiseF = clamp(s.cruiseF + (ai.state === 'leave' ? 0.4 : 0.15) * dt, 0, 0.5);
      const sp = this.maxSpeed(s);
      this.assist(s, Math.cos(a) * sp, Math.sin(a) * sp, a, dt);
      this.fireWeapons(s, false, false, ai.tgt, dt);
      if (Math.hypot(s.x, s.z) > this.det.extent + 6000 || (ai.state === 'leave' && Math.hypot(s.x, s.z) > this.jumpLimit() + 2500 && s.cruiseF >= 0.45)) { this.flash(s.x, s.z, 0x9fd0ff, 160); s.dead = true; }
    } else if (ai.dest) {
      const b = ai.dest; const dx = b.x - s.x, dz = b.z - s.z, dist = Math.hypot(dx, dz) || 1; const stopR = b.radius + 120;
      s.cruiseF = clamp(s.cruiseF + (dist > 5000 && cruiseOK ? 0.4 : -2) * dt, 0, 0.6);
      if (dist < stopR + 60) {
        // Docked or finished the patrol leg: pick somewhere new, or leave the system.
        if (ai.role === 'trader' || ai.role === 'miner') { if (this.rng.chance(0.5)) { s.dead = true; return; } }
        this.pickDest(s);
      } else {
        const sp = Math.min(this.maxSpeed(s), (dist - stopR) * 0.7 + 20);
        this.assist(s, dx / dist * sp, dz / dist * sp, Math.atan2(dz, dx), dt);
      }
    } else ai.state = 'leave';
  }

  // ------------------------------------------------------------ weapons

  private mat(color: number) {
    let m = this.mats.get(color);
    if (!m) { m = keep(new THREE.MeshBasicMaterial({ color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); this.mats.set(color, m); }
    return m;
  }

  private fireWeapons(s: Ship, primary: boolean, secondary: boolean, tgt: Ship | null, dt: number) {
    const roidTgt = s.isPlayer && this.target && !('def' in this.target) ? this.target as Roid : null;
    const aimAt = (tgt || roidTgt) as { x: number; z: number; vx?: number; vz?: number } | null;
    for (const wp of s.weapons) {
      const w = wp.w; const turret = wp.m.slot === 'T';
      wp.cd -= dt;
      if (wp.beam) wp.beam.visible = false;
      let want = w.kind === 'missile' ? secondary && !!tgt : turret ? !!tgt && (s.isPlayer ? this.hostile(s, tgt) || primary : true) : primary;
      if (!want) continue;
      // Direction: turrets track; fixed guns fire along the nose with a little aim assist.
      let dir = s.rot, dist = Infinity;
      if (aimAt) {
        const dx = aimAt.x - s.x, dz = aimAt.z - s.z; dist = Math.hypot(dx, dz);
        const tl = w.kind === 'bolt' ? dist / w.speed : 0;
        const a = Math.atan2(dz + ((aimAt.vz || 0) - s.vz) * tl, dx + ((aimAt.vx || 0) - s.vx) * tl);
        if (turret) { if (dist > w.range * 1.05) continue; dir = a; }
        else if (Math.abs(angDiff(s.rot, a)) < (s.isPlayer ? 0.22 : 0.3)) dir = a;
      } else if (turret) continue;
      if (w.kind === 'beam') {
        const cost = w.energy * dt; if (s.energy < cost) continue; s.energy -= cost;
        this.fireBeam(s, wp, dir, dt);
      } else if (wp.cd <= 0) {
        if (s.energy < w.energy) continue;
        s.energy -= w.energy; wp.cd = (s.isPlayer ? 1 : 1.9) / w.rate;
        if (!s.isPlayer) dir += (Math.random() - 0.5) * 0.14; // NPC gunnery is imperfect
        const missile = w.kind === 'missile';
        const mesh = new THREE.Mesh(this.boltGeo, this.mat(w.color));
        const len = missile ? 10 : 7 + w.dmg * 0.25; mesh.scale.set(len, missile ? 3 : 1.8, missile ? 3 : 1.8);
        this.scene.add(mesh);
        const sp = missile ? w.speed * 0.5 : w.speed;
        this.shots.push({ x: s.x + Math.cos(dir) * s.radius, z: s.z + Math.sin(dir) * s.radius, vx: s.vx + Math.cos(dir) * sp, vz: s.vz + Math.sin(dir) * sp,
          life: w.range / w.speed, w, owner: s, mesh, tgt: missile ? tgt : null });
      }
    }
  }

  private canHit(owner: Ship, s: Ship): boolean {
    if (s === owner || s.dead) return false;
    if (owner.isPlayer) return this.hostile(owner, s) || s === this.target;
    return this.hostile(owner, s) || s === owner.ai?.tgt;
  }

  private fireBeam(s: Ship, wp: Ship['weapons'][0], dir: number, dt: number) {
    const w = wp.w; const cx = Math.cos(dir), cz = Math.sin(dir);
    let hitD = w.range, hitShip: Ship | null = null, hitRoid: Roid | null = null;
    for (const o of this.ships) {
      if (!this.canHit(s, o)) continue;
      const along = (o.x - s.x) * cx + (o.z - s.z) * cz; if (along < 0 || along > hitD) continue;
      const perp = Math.abs(-(o.x - s.x) * cz + (o.z - s.z) * cx); if (perp < o.radius) { hitD = along; hitShip = o; hitRoid = null; }
    }
    for (const o of this.roids) {
      if (o.dead) continue;
      const along = (o.x - s.x) * cx + (o.z - s.z) * cz; if (along < 0 || along > hitD) continue;
      const perp = Math.abs(-(o.x - s.x) * cz + (o.z - s.z) * cx); if (perp < o.r) { hitD = along; hitRoid = o; hitShip = null; }
    }
    if (hitShip) this.damage(hitShip, w.dmg * dt, w, s);
    if (hitRoid) this.hitRoid(hitRoid, w.dmg * dt * (w.mining ?? 0.15), s);
    if (!wp.beam) { wp.beam = new THREE.Mesh(this.boltGeo, this.mat(w.color)); this.scene.add(wp.beam); }
    const b = wp.beam; b.visible = true; const th = 1.2 + w.dmg * 0.02;
    b.scale.set(hitD, th, th); b.position.set(s.x + cx * hitD / 2, 0, s.z + cz * hitD / 2); b.rotation.y = -dir;
    if ((hitShip || hitRoid) && Math.random() < 0.3) this.flash(s.x + cx * hitD, s.z + cz * hitD, w.color, 14, 0.15);
  }

  private updateShots(dt: number) {
    for (const sh of this.shots) {
      sh.life -= dt;
      if (sh.tgt) { // homing missile
        if (sh.tgt.dead) sh.tgt = null;
        else {
          const want = Math.atan2(sh.tgt.z - sh.z, sh.tgt.x - sh.x); let a = Math.atan2(sh.vz, sh.vx);
          a += clamp(angDiff(a, want), -sh.w.homing! * dt, sh.w.homing! * dt);
          const sp = Math.min(sh.w.speed * 1.6, Math.hypot(sh.vx, sh.vz) + sh.w.speed * 1.2 * dt);
          sh.vx = Math.cos(a) * sp; sh.vz = Math.sin(a) * sp;
          const pd = sh.tgt.st.pd; const d2 = (sh.tgt.x - sh.x) ** 2 + (sh.tgt.z - sh.z) ** 2;
          if (pd > 0 && d2 < 380 * 380 && Math.random() < pd * 0.55 * dt) { sh.life = 0; this.flash(sh.x, sh.z, 0xffe0a0, 26, 0.25); }
        }
      }
      sh.x += sh.vx * dt; sh.z += sh.vz * dt;
      sh.mesh.position.set(sh.x, 0, sh.z); sh.mesh.rotation.y = -Math.atan2(sh.vz, sh.vx);
      if (sh.life <= 0) continue;
      for (const o of this.ships) {
        if (!this.canHit(sh.owner, o)) continue;
        if ((o.x - sh.x) ** 2 + (o.z - sh.z) ** 2 < (o.radius + 3) ** 2) { this.damage(o, sh.w.dmg, sh.w, sh.owner); sh.life = 0; this.flash(sh.x, sh.z, sh.w.color, sh.w.kind === 'missile' ? 60 : 16, 0.25); break; }
      }
      if (sh.life > 0) for (const o of this.roids) {
        if (o.dead) continue;
        if ((o.x - sh.x) ** 2 + (o.z - sh.z) ** 2 < o.r * o.r) { this.hitRoid(o, sh.w.dmg * (sh.w.mining ?? 0.15), sh.owner); sh.life = 0; this.flash(sh.x, sh.z, 0xc0b0a0, 14, 0.2); break; }
      }
    }
    this.shots = this.shots.filter(s => { if (s.life <= 0) removeAndDispose(s.mesh); return s.life > 0; });
  }

  damage(s: Ship, amt: number, w: WeaponDef | null, by: Ship | null) {
    if (s.dead) return;
    if (s.isPlayer && by) amt *= 0.7;
    const wasHostile = by?.isPlayer ? this.hostile(by, s) : true;
    if (w && s.shield > 0) {
      const sd = amt * w.shield;
      if (s.shield >= sd) { s.shield -= sd; amt = 0; } else { amt *= 1 - s.shield / sd; s.shield = 0; }
    }
    if (amt > 0) s.hull -= amt * (w ? w.hull : 1) * (1 - s.st.resist);
    if (by && s.ai) {
      if (by.isPlayer && !s.angry) {
        s.angry = true;
        if (!wasHostile) { adjustRep(s.faction, -6); this.on.toast(`${FACTION[s.faction].short} will remember that`); for (const o of this.ships) if (o.faction === s.faction && (o.x - s.x) ** 2 + (o.z - s.z) ** 2 < 3500 ** 2) o.angry = true; }
      }
      const fighter = s.ai.role === 'patrol' || s.ai.role === 'pirate';
      if (fighter) { if (!s.ai.tgt || Math.random() < 0.02) { s.ai.tgt = by; s.ai.state = 'attack'; } }
      else if (s.ai.state !== 'flee') { s.ai.tgt = by; s.ai.state = 'flee'; }
    }
    if (s.hull <= 0) this.kill(s, by);
  }

  private kill(s: Ship, by: Ship | null) {
    s.dead = true;
    const L = s.radius * 2;
    this.flash(s.x, s.z, 0xffc070, L * 5, 0.9); this.flash(s.x, s.z, 0xffffff, L * 2.5, 0.4);
    for (let i = 0; i < 4; i++) this.flash(s.x + this.rng.range(-L, L), s.z + this.rng.range(-L, L), 0xff8040, L * this.rng.range(1, 2.5), this.rng.range(0.4, 1));
    if (s.isPlayer) { P.hull = 0; this.on.dead(); return; }
    if (by?.isPlayer) {
      P.kills++;
      const f = FACTION[s.faction];
      if (f.pirate) {
        if (s.bounty) { P.credits += s.bounty; this.on.toast(`${s.name} destroyed. Bounty ${s.bounty.toLocaleString()} cr`); }
        const lf = this.det.sys.faction; if (FACTION[lf] && !FACTION[lf].pirate) adjustRep(lf, 1.5);
        adjustRep(s.faction, -2);
      } else { adjustRep(s.faction, -14); this.on.toast(`${s.name} destroyed. ${f.short} standing falls`); }
      if (s.missionId) { const m = P.missions.find(x => x.id === s.missionId); if (m) { m.done = true; this.on.missionDone(m); } }
    }
    // wreckage: cargo pods
    const n = this.rng.int(0, 1 + s.def.size + (P.mods.some(m => m.startsWith('salvage')) ? 2 : 0));
    const legal = COMMODITIES.filter(c => !c.illegal && c.id !== 'relics');
    for (let i = 0; i < n; i++) {
      const id = FACTION[s.faction].pirate && this.rng.chance(0.2) ? 'glint' : s.ai?.role === 'miner' ? 'ferrous' : this.rng.pick(legal).id;
      this.dropPickup(s.x, s.z, id, this.rng.int(1, 3 * s.def.size), 0xc8a050);
    }
  }

  // ------------------------------------------------------------ asteroids and pickups

  private hitRoid(o: Roid, dmg: number, by: Ship) {
    o.hp -= dmg; o.acc += dmg;
    const drop = () => {
      const res = o.field.res; let tot = 0; for (const k in res) tot += res[k];
      let x = this.rng.next() * tot, id = 'ferrous'; for (const k in res) { x -= res[k]; if (x <= 0) { id = k; break; } }
      this.dropPickup(o.x + this.rng.range(-o.r, o.r), o.z + this.rng.range(-o.r, o.r), id, this.rng.int(1, 2), id === 'crystal' ? 0xa090ff : id === 'ice' ? 0xc8ecff : id === 'rareearth' ? 0xd0b060 : 0x9a8878);
    };
    while (o.acc >= 55) { o.acc -= 55; if (by.isPlayer || this.rng.chance(0.3)) drop(); }
    if (o.hp <= 0) {
      o.dead = true; removeAndDispose(o.mesh); this.flash(o.x, o.z, 0xb0a090, o.r * 4, 0.6);
      for (let i = 0; i < 1 + Math.floor(o.r / 12); i++) drop();
      if (by.isPlayer) P.depleted[o.field.id] = (P.depleted[o.field.id] || 0) + 1;
    }
  }
  private updateRoids(dt: number) {
    for (const o of this.roids) { o.x = o.field.x + o.ox; o.z = o.field.z + o.oz; o.mesh.position.set(o.x, -4, o.z); o.mesh.rotation.y += o.spin * dt; o.mesh.rotation.x += o.spin * 0.6 * dt; }
    this.roids = this.roids.filter(o => !o.dead);
  }
  dropPickup(x: number, z: number, id: string, qty: number, color: number) {
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(4), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5, flatShading: true }));
    this.scene.add(mesh);
    this.pickups.push({ x, z, vx: this.rng.range(-25, 25), vz: this.rng.range(-25, 25), id, qty, mesh, life: 120 });
  }
  private updatePickups(dt: number) {
    const p = this.player; const tr = p.st.tractor;
    for (const k of this.pickups) {
      k.life -= dt;
      const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz) || 1;
      if (d < tr && cargoFree() > 0) { const pull = 260 + (tr - d); k.vx += dx / d * pull * dt * 3; k.vz += dz / d * pull * dt * 3; k.vx *= 0.96; k.vz *= 0.96; }
      else { k.vx *= 0.99; k.vz *= 0.99; }
      k.x += k.vx * dt; k.z += k.vz * dt; k.mesh.position.set(k.x, 0, k.z); k.mesh.rotation.y += dt * 2;
      if (d < p.radius + 14) {
        const got = addCargo(k.id, k.qty);
        if (got > 0) { k.life = 0; this.on.toast(`+${got} ${COMMODITIES.find(c => c.id === k.id)!.name}`); }
        else if (P.clock - this.fullToast > 5) { this.fullToast = P.clock; this.on.toast('Cargo hold full'); }
      }
    }
    this.pickups = this.pickups.filter(k => { if (k.life <= 0) removeAndDispose(k.mesh); return k.life > 0; });
  }

  flash(x: number, z: number, color: number, size: number, life = 0.5) {
    const s = glowSprite(color, size * 0.3); s.position.set(x, 2, z); this.scene.add(s);
    this.fx.push({ s, life, max: life, grow: size });
  }
  private updateFx(dt: number) {
    for (const f of this.fx) { f.life -= dt; const t = 1 - f.life / f.max; const sc = f.grow * (0.3 + t * 0.7); f.s.scale.set(sc, sc, 1); (f.s.material as THREE.SpriteMaterial).opacity = 1 - t; }
    this.fx = this.fx.filter(f => { if (f.life <= 0) removeAndDispose(f.s); return f.life > 0; });
  }

  // ------------------------------------------------------------ context actions and jumps

  nextHop(): number {
    if (P.routeTo === null || P.routeTo === P.sys) return -1;
    const g = galaxy();
    if (g[P.sys].links.includes(P.routeTo)) return P.routeTo;
    // breadth-first search for the first step toward the destination
    const prev = new Map<number, number>([[P.sys, -1]]); const q = [P.sys];
    while (q.length) { const c = q.shift()!; if (c === P.routeTo) break; for (const l of g[c].links) if (!prev.has(l)) { prev.set(l, c); q.push(l); } }
    let c = P.routeTo; if (!prev.has(c)) return -1;
    while (prev.get(c) !== P.sys) c = prev.get(c)!;
    return c;
  }
  jumpCost() { return jumpCostOf(this.player.st); }

  private updateContext() {
    const p = this.player; let best: Body | null = null, bd = Infinity;
    for (const b of this.det.bodies) {
      if (b.kind === 'star') continue;
      const d = Math.hypot(b.x - p.x, b.z - p.z) - b.radius; if (d < 340 && d < bd) { bd = d; best = b; }
    }
    if (best && p.cruiseF < 0.2) {
      const label = best.kind === 'station' ? 'DOCK' : best.kind === 'field' ? 'ANCHOR' : best.kind === 'derelict' ? 'BOARD' : 'ORBIT';
      this.context = { label, kind: 'body', body: best }; return;
    }
    const hop = this.nextHop();
    if (hop >= 0 && this.jumping <= 0) {
      const far = Math.hypot(p.x, p.z) > this.jumpLimit();
      const fuel = P.fuel >= this.jumpCost();
      this.context = { label: 'JUMP', kind: far && fuel ? 'jump' : '', hint: !fuel ? 'No fuel: menu > Ship > Distress call' : !far ? 'Too close to star' : galaxy()[hop].name };
      return;
    }
    this.context = { label: '', kind: '' };
  }

  startJump() {
    const hop = this.nextHop(); if (hop < 0 || this.jumping > 0) return;
    if (this.hostileNear(1200)) { this.on.toast('Cannot spool the jump drive under fire'); return; }
    this.jumpTo = hop; this.jumping = 3.2 * (1 - this.player.st.jump * 0.6); this.autopilot = false; this.cruise = false;
    this.on.toast(`Jump drive spooling: ${galaxy()[hop].name}`);
  }
  private updateJump(dt: number) {
    const p = this.player, g = galaxy(); const sys = this.det.sys, to = g[this.jumpTo];
    const face = Math.atan2(to.y - sys.y, to.x - sys.x);
    this.jumping -= dt;
    if (this.jumping > 0.7) { this.assist(p, 0, 0, face, dt); }
    else { p.rot = face; const sp = p.st.speed * 40; p.vx = Math.cos(face) * sp; p.vz = Math.sin(face) * sp; p.cruiseF = 1; p.thrust = 1; }
    if (this.jumping <= 0) {
      const from = P.sys; P.fuel -= this.jumpCost(); P.sys = this.jumpTo;
      if (!P.visited.includes(P.sys)) P.visited.push(P.sys);
      P.day += 1 + Math.round(Math.hypot(to.x - sys.x, to.y - sys.y) / 90);
      if (P.routeTo === P.sys) P.routeTo = null;
      P.pos = null; this.load(P.sys, from); this.on.jumped(from);
    }
  }

  // ------------------------------------------------------------ targeting

  cycleTarget(hostileOnly = false) {
    const p = this.player;
    const list = this.ships.filter(s => s !== p && !s.dead && (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < 6000 ** 2 && (!hostileOnly || this.hostile(p, s)))
      .sort((a, b) => (Number(this.hostile(p, b)) - Number(this.hostile(p, a))) || ((a.x - p.x) ** 2 + (a.z - p.z) ** 2) - ((b.x - p.x) ** 2 + (b.z - p.z) ** 2));
    if (!list.length) { // fall back to the nearest asteroid so miners can lock rocks
      const ro = this.roids.filter(o => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 1500 ** 2).sort((a, b) => ((a.x - p.x) ** 2 + (a.z - p.z) ** 2) - ((b.x - p.x) ** 2 + (b.z - p.z) ** 2));
      const i = ro.indexOf(this.target as Roid); this.target = ro.length ? ro[(i + 1) % ro.length] : null; return;
    }
    const i = list.indexOf(this.target as Ship); this.target = list[(i + 1) % list.length];
  }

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
    const p = this.player;
    let want = this.camH * (1 + p.cruiseF * 2.2);
    // Near a large body, pull back and lean the view toward it so the world fills the frame under the ship.
    let lean = 0, lx = p.x, ly = 0, lz = p.z;
    for (const b of this.det.bodies) {
      if (b.radius < 150) continue;
      const d = Math.hypot(b.x - p.x, b.z - p.z) - b.radius;
      let f = clamp(1 - d / (b.radius * 1.2 + 500), 0, 1); f = f * f * (3 - 2 * f);
      if (f > lean) { lean = f; lx = b.x; ly = BODY_SINK(b) * 0.6; lz = b.z; want = Math.max(want, this.camH + (b.radius * (b.kind === 'star' ? 1.5 : 2.0) - this.camH) * f); }
    }
    const lk = Math.min(1, dt * 2.5); this.lean[0] += (lean * 0.6 - this.lean[0]) * lk;
    if (lean > 0) { this.lean[1] = lx - p.x; this.lean[2] = ly; this.lean[3] = lz - p.z; }
    const cx = p.x + this.lean[1] * this.lean[0], cy = this.lean[2] * this.lean[0], cz = p.z + this.lean[3] * this.lean[0];
    this.camHNow += (want - this.camHNow) * Math.min(1, dt * 3);
    const h = this.camHNow;
    this.camera.position.set(cx, cy + h, cz + h * 0.62);
    this.camera.lookAt(cx, cy, cz - h * 0.06);
    this.stars.position.copy(this.camera.position);
    // Dust wraps around the ship in a box that scales with zoom, so motion always reads.
    const S = h * 3.2, dp = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.dustSeed.length; i += 3) {
      const wrap = (v: number, c: number) => ((((v * S - c) % S) + S) % S) - S / 2;
      dp.setXYZ(i / 3, p.x + wrap(this.dustSeed[i], p.x), (this.dustSeed[i + 1] - 0.5) * h * 0.5 - h * 0.1, p.z + wrap(this.dustSeed[i + 2], p.z));
    }
    dp.needsUpdate = true;
    // Sunlight always comes from the star's side, raised so ship tops are lit.
    const sx = -p.x, sz = -p.z, sl = Math.hypot(sx, sz) || 1;
    this.sun.position.set(p.x + sx / sl * 1000, 700, p.z + sz / sl * 1000); this.sun.target.position.set(p.x, 0, p.z);
    for (let i = 0; i < this.det.bodies.length; i++) {
      const b = this.det.bodies[i], m = this.bodyMesh[i];
      m.position.set(b.x, BODY_SINK(b), b.z);
      if (b.kind === 'derelict') m.rotation.y += dt * 0.05;
      const spin = m.userData.spin as THREE.Object3D | undefined; if (spin) spin.rotation.y += dt * (b.kind === 'station' ? 0.12 : 0.02);
    }
    this.renderer.render(this.scene, this.camera);
  }
  /** Debug counter of live GPU resources (see resources.ts). */
  gpuCounts() { return resourceCounts(this.renderer); }
  bodyY(b: Body) { return BODY_SINK(b); }
}

export function isShip(t: any): t is Ship { return t && 'def' in t; }
void hashStr;
