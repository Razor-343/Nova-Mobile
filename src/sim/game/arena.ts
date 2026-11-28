// The live in-system simulation, with no rendering. Ships, asteroids, pickups, AI, flight control and combat run here
// at a fixed 60 Hz from a seeded RNG. Flight is Newtonian (mass, thrust, recoil, reaction mass, flight assist) through
// SimWorld; shots live in its pooled projectile system and collide by swept test through the spatial hash.
// The renderer only mirrors this state (src/render/scene.ts); it never writes back.
import { FACTION, MODULE, SHIP, SHIPS, ShipDef, ModuleDef, WeaponDef, autoFit, COMMODITIES, RANKS } from '../../content/tables';
import { Body as SysBody, SysDetail, systemDetail, updateOrbits, galaxy } from './galaxy';
import { bus, type FlightState, type NearKind } from '../../core/events';
import { FixedStep } from '../../core/fixedstep';
import { Rng } from '../../core/rng';
import { P, addCredits, Stats, computeStats, stats, rep, adjustRep, addCargo, cargoFree, shipValue, Mission, jumpCostOf } from './state';
import { RNG, TAU, clamp, angDiff } from '../../core/util';
import type { AI, AIRole, Combatant } from './types';
import { isHostile, canHit, resolveDamage, reactToHit } from './combat';
import { pickHull, pirateMaxSize, pickDestination, acquireTarget } from './ai';
import { nextHop as routeNextHop, jumpLimitFor } from './navigation';
import { Body, FlightInput, ThrusterSpec } from '../body';
import { bodyDeltaV, deltaV } from '../flight';
import { SimWorld, WeaponSpec } from '../world';
import type { HitRecord } from '../projectiles';
import { SIM_DT } from '../units';

export const CRUISE_MULT = 24;
/** Ammunition mass carried by every hull. Energy weapons recycle it, so it is topped up before each shot. */
export const AMMO_RESERVE = 20;
/** Reaction mass as a fraction of dry mass, and the exhaust velocity that sets delta-v (gu/s) and burn rate. */
export const TANK_FRACTION = 0.6;
export const EXHAUST_VELOCITY = 60000;
/** Scooped reaction mass regained per second as a fraction of the tank, so a drained ship is never stranded. */
export const SCOOP_REGEN = 0.0005;
/** Collision body ids for asteroids start here, well above any ship id. */
export const ROID_ID_BASE = 1 << 20;

export function shipLength(def: ShipDef): number {
  return [16, 40, 92][def.size - 1] * clamp(Math.pow(def.mass / [40, 190, 600][def.size - 1], 0.3), 0.75, 1.5);
}

export interface ArenaBudgets { maxProjectiles: number; maxMissiles: number; maxShips: number; maxParticles: number }
export const DEFAULT_BUDGETS: ArenaBudgets = { maxProjectiles: 1500, maxMissiles: 60, maxShips: 40, maxParticles: 300 };

export interface WeaponMount { m: ModuleDef; w: WeaponDef; cd: number; beamOn: boolean; beamLen: number; beamDir: number; beamEmit?: boolean }

/** A ship in the simulation. Position, velocity and heading live on the physics `body`; x/z/rot are views of it. */
export class SimShip implements Combatant {
  weapons: WeaponMount[] = [];
  bank = 0; thrust = 0; hull: number; shield: number; energy: number;
  isPlayer = false; dead = false; shieldDown = false; angry = false; bounty = 0; cruiseF = 0; missionId?: string;
  constructor(readonly id: number, readonly def: ShipDef, public mods: string[], public st: Stats, readonly faction: string, public name: string,
    public ai: AI | null, readonly radius: number, readonly body: Body) {
    this.hull = st.hullMax; this.shield = st.shieldMax; this.energy = st.ecap;
  }
  get x() { return this.body.x; } set x(v: number) { this.body.x = this.body.px = v; }
  get z() { return this.body.y; } set z(v: number) { this.body.y = this.body.py = v; }
  get vx() { return this.body.vx; } set vx(v: number) { this.body.vx = v; }
  get vz() { return this.body.vy; } set vz(v: number) { this.body.vy = v; }
  get rot() { return this.body.angle; } set rot(v: number) { this.body.angle = this.body.pAngle = v; }
}

export interface SimRoid { id: number; x: number; z: number; ox: number; oz: number; field: SysBody; r: number; hp: number; type: string; acc: number; spin: number; dead: boolean; body: Body }
export interface SimPickup { x: number; z: number; vx: number; vz: number; id: string; qty: number; color: number; life: number }
export interface FxEvent { x: number; z: number; color: number; size: number; life: number }
interface MissileState { tgt: SimShip | null; w: WeaponDef; owner: SimShip }

export const isShip = (t: unknown): t is SimShip => t instanceof SimShip;

/** Every projectile weapon in the content, indexed: the projectile pool's `family` is this index. */
export const WEAPON_FAMILIES: WeaponDef[] = (() => {
  const out: WeaponDef[] = [];
  for (const id of Object.keys(MODULE)) { const w = MODULE[id].w; if (w && w.kind !== 'beam' && !out.includes(w)) out.push(w); }
  return out;
})();

export const shipMass = (st: Stats) => st.mass + AMMO_RESERVE;
const tankOf = (st: Stats) => shipMass(st) * TANK_FRACTION;
export function thrusterFor(st: Stats): ThrusterSpec {
  const M = shipMass(st) + tankOf(st);
  return { main: st.accel * M, maneuver: st.accel * M * 0.7, rcs: st.accel * M, exhaustVelocity: EXHAUST_VELOCITY };
}

export class Arena {
  sim!: SimWorld;
  readonly fixed = new FixedStep();
  det!: SysDetail;
  ships: SimShip[] = []; roids: SimRoid[] = []; pickups: SimPickup[] = [];
  /** Visual effects requested by the simulation; the renderer drains this. */
  fx: FxEvent[] = [];
  player!: SimShip;
  input = { jx: 0, jy: 0, jmag: 0, left: false, right: false, up: false, fire: false, fire2: false };
  /** Flight assist (player). Off = pure Newtonian drift. */
  assist = true;
  target: SimShip | SimRoid | null = null;
  nav: SysBody | null = null;
  autopilot = false; cruise = false;
  context: { label: string; kind: 'body' | 'jump' | ''; body?: SysBody; hint?: string } = { label: '', kind: '' };
  jumping = 0; jumpTo = -1;
  on = { toast: (_: string) => { }, dead: () => { }, jumped: (_from: number) => { }, missionDone: (_: Mission) => { }, loaded: (_sys: number, _from: number) => { } };
  rng = new RNG(1);
  private nextId = 1; private spawnT = 4; private ambushT = 30;
  private fullToast = 0; private heatToast = 0; private roidHitT = 0; private stepNo = 0; private beamMining = false; private lastCruise = false; private jumpWasEngaged = false; private tractoring = false;
  private readonly missiles = new Map<number, MissileState>();
  private readonly seen = new Set<number>();
  private readonly entities = new Map<number, SimShip | SimRoid>();
  private readonly specs = new Map<WeaponDef, [WeaponSpec, WeaponSpec]>();
  private readonly onHit = (h: HitRecord): void => this.handleHit(h);
  private bodiesDirty = false;

  constructor(public budgets: ArenaBudgets = DEFAULT_BUDGETS) { }

  // ------------------------------------------------------------ loading

  load(sysId: number, from = -1): void {
    this.det = systemDetail(sysId);
    const det = this.det, sys = det.sys;
    updateOrbits(det, P.clock);
    this.rng = new RNG(((sys.seed * 2654435761) ^ Math.floor(P.clock * 60)) >>> 0 || 1);
    this.sim = new SimWorld({ seed: (sys.seed ^ 0x9e3779b9) >>> 0, projectileCapacity: this.budgets.maxProjectiles });
    this.sim.projectiles.canCollide = (owner, target) => this.mayCollide(owner, target);
    this.sim.onHit = this.onHit;
    this.fixed.reset();
    this.ships = []; this.roids = []; this.pickups = []; this.fx = []; this.missiles.clear(); this.entities.clear();
    this.target = null; this.nav = null; this.autopilot = false; this.cruise = false; this.jumping = 0;
    for (const b of det.bodies) if (b.kind === 'field') this.makeField(b);
    const st = stats();
    this.player = this.makeShip(SHIP[P.ship], P.mods, 'player', P.name, null);
    const p = this.player; p.isPlayer = true; p.st = st; p.hull = Math.min(P.hull, st.hullMax); p.shield = st.shieldMax; p.energy = st.ecap;
    this.fit(p, st);
    if (P.pos && from < 0) { p.x = P.pos.x; p.z = P.pos.z; }
    else {
      // Arrive on the side of the system facing where we came from.
      const g = galaxy(); const a = from >= 0 ? Math.atan2(g[from].y - sys.y, g[from].x - sys.x) : this.rng.range(0, TAU);
      const d = this.jumpLimit() + 600;
      p.x = Math.cos(a) * d; p.z = Math.sin(a) * d; p.rot = a + Math.PI; p.vx = Math.cos(p.rot) * st.speed; p.vz = Math.sin(p.rot) * st.speed;
    }
    this.populate();
    this.spawnMissionTargets();
    this.spawnT = 4; this.ambushT = 30;
  }

  /** Mass, thrusters and propellant for a ship, from its stats. */
  private fit(s: SimShip, st: Stats): void {
    const b = s.body;
    b.hullMass = st.mass; b.ammoMass = AMMO_RESERVE; b.reactionMass = tankOf(st); b.thrusters = thrusterFor(st);
  }

  private makeField(b: SysBody): void {
    const r = new RNG(b.seed);
    const gone = P.depleted[b.id] || 0;
    const n = Math.max(4, 24 - gone);
    for (let i = 0; i < n; i++) {
      const a = r.range(0, TAU), d = r.range(170, 900), rad = r.range(10, 34);
      const id = ROID_ID_BASE + this.roids.length;
      const body = new Body({ id, radius: rad, hullMass: 1e7 });
      const o: SimRoid = { id, x: 0, z: 0, ox: Math.cos(a) * d, oz: Math.sin(a) * d, field: b, r: rad, hp: rad * 9, type: b.sub, acc: 0, spin: r.range(-0.4, 0.4), dead: false, body };
      o.x = body.x = body.px = b.x + o.ox; o.z = body.y = body.py = b.z + o.oz;
      this.roids.push(o); this.entities.set(id, o); this.sim.addBody(body);
    }
  }

  makeShip(def: ShipDef, mods: string[], faction: string, name: string, ai: AI | null): SimShip {
    const st = computeStats(def, mods);
    const radius = shipLength(def) * 0.5;
    // +1 so a 2 gu projectile meets the hull 3 gu out, as the old point test did.
    const body = new Body({ id: this.nextId, radius: radius + 1 });
    const s = new SimShip(this.nextId++, def, mods, st, faction, name, ai, radius, body);
    this.fit(s, st);
    for (const id of mods) { const m = MODULE[id]; if (m?.w) s.weapons.push({ m, w: m.w, cd: this.rng.next(), beamOn: false, beamLen: 0, beamDir: 0 }); }
    this.ships.push(s); this.entities.set(s.id, s); this.sim.addBody(body);
    return s;
  }

  /** Rebuild the player's ship after buying a hull or changing modules. Position and heading are kept. */
  refit(): void {
    const p = this.player, keep = { x: p.x, z: p.z, rot: p.rot };
    this.removeShip(p);
    const n = this.makeShip(SHIP[P.ship], P.mods, 'player', P.name, null);
    this.player = n; n.isPlayer = true; n.st = stats(); Object.assign(n, keep);
    this.fit(n, n.st);
    n.hull = Math.min(P.hull, n.st.hullMax); n.shield = n.st.shieldMax; n.energy = n.st.ecap;
  }

  /** Refill the player's reaction mass (docking, jumping). */
  refuel(): void { this.player.body.reactionMass = tankOf(this.player.st); }
  /** Delta-v left in the tank (gu/s). */
  deltaV(s: SimShip = this.player): number { return bodyDeltaV(s.body); }
  deltaVFull(s: SimShip = this.player): number { const b = s.body; return deltaV(b.dryMass, tankOf(s.st), b.thrusters?.exhaustVelocity ?? 0) || 1; }

  private removeShip(s: SimShip): void { s.dead = true; s.body.alive = false; this.entities.delete(s.id); this.ships = this.ships.filter(x => x !== s); this.bodiesDirty = true; }

  jumpLimit(): number { return jumpLimitFor(this.det.sys.star.radius); }

  // ------------------------------------------------------------ NPC population

  spawn(role: AIRole, faction: string, x: number, z: number, hull?: ShipDef): SimShip {
    const sys = this.det.sys;
    const maxSize = role === 'pirate' ? pirateMaxSize(shipValue()) : 3;
    const def = hull || pickHull(faction, role, maxSize, shipValue(), this.rng);
    const mods = autoFit(def, Math.max(1, role === 'pirate' ? Math.ceil(sys.danger * 3) : sys.tech), this.rng.int(1, 1e9));
    const f = FACTION[faction];
    const s = this.makeShip(def, mods, faction, `${f.short} ${def.name}`, { role, state: 'travel', tgt: null, dest: null, think: this.rng.next(), leaveA: this.rng.range(0, TAU) });
    s.x = x; s.z = z; s.rot = this.rng.range(0, TAU);
    if (f.pirate) s.bounty = Math.round(def.cost * 0.04 + 300);
    this.pickDest(s);
    return s;
  }

  private pickDest(s: SimShip): void {
    const ai = s.ai!;
    ai.dest = pickDestination(ai.role, this.det.bodies, this.rng);
    ai.state = ai.dest ? 'travel' : 'leave';
  }

  private populate(): void {
    const sys = this.det.sys; const r = this.rng; const f = sys.faction;
    const bodies = this.det.bodies.filter(b => b.kind !== 'star');
    const near = (b: SysBody) => [b.x + r.range(-1500, 1500), b.z + r.range(-1500, 1500)];
    const room = () => this.ships.length < this.budgets.maxShips;
    const spawn = (role: AIRole, fac: string, x: number, z: number) => { if (room()) this.spawn(role, fac, x, z); };
    const pirateSys = !!FACTION[f]?.pirate;
    if (f !== 'none' && !pirateSys) {
      const nT = 3 + sys.tech + (sys.capital ? 4 : 0);
      for (let i = 0; i < nT; i++) { const [x, z] = near(r.pick(bodies)); spawn('trader', r.chance(0.7) ? f : r.pick(['independent', 'combine', 'drift']), x, z); }
      const nP = Math.round(sys.tech * 0.6 + (sys.capital ? 3 : 0) + (sys.danger > 0.3 ? 1 : 0));
      for (let i = 0; i < nP; i++) { const [x, z] = near(r.pick(bodies)); spawn('patrol', f, x, z); }
      const fields = bodies.filter(b => b.kind === 'field');
      for (let i = 0; i < Math.min(3, fields.length); i++) { const [x, z] = near(r.pick(fields)); spawn('miner', r.chance(0.5) ? f : 'drift', x, z); }
    }
    const nPir = pirateSys ? r.int(5, 8) : Math.round(sys.danger * r.range(0, 4));
    const pf = pirateSys ? f : sys.danger > 0.6 && r.chance(0.3) ? 'ashen' : 'redwake';
    for (let i = 0; i < nPir; i++) { const [x, z] = near(r.pick(bodies)); spawn('pirate', pf, x, z); }
    // Border wars: enemy raiders show up next to hostile territory.
    const g = galaxy(); const fe = FACTION[f];
    if (fe && !fe.pirate) for (const l of sys.links) { const of = g[l].faction; if (fe.enemies.includes(of) && !FACTION[of].pirate && r.chance(0.6)) { for (let i = 0; i < r.int(1, 3); i++) { const [x, z] = near(r.pick(bodies)); spawn('patrol', of, x, z); } } }
  }

  private spawnMissionTargets(): void {
    for (const m of P.missions) {
      if (m.type !== 'bounty' || m.done || m.destSys !== P.sys || m.deadline < P.day) continue;
      const b = this.rng.pick(this.det.bodies.filter(x => x.kind !== 'star'));
      const s = this.spawn('pirate', 'redwake', b.x + 900, b.z + 900, SHIP[m.targetShip!]);
      s.missionId = m.id; s.bounty = 0; s.hull *= 1.3;
      s.name = m.targetName!;
    }
  }

  // ------------------------------------------------------------ relations

  hostile(a: SimShip, b: SimShip): boolean { return isHostile(a, b); }
  hostileNear(range: number): SimShip | null {
    const p = this.player; let best: SimShip | null = null, bd = range * range;
    for (const s of this.ships) { if (s === p || s.dead || !this.hostile(p, s)) continue; const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2; if (d < bd) { bd = d; best = s; } }
    return best;
  }

  /** Projectile filter: asteroids stop everything; ships only stop shots from owners allowed to hurt them. */
  private mayCollide(owner: number, target: Body): boolean {
    const e = this.entities.get(target.id); if (!e) return false;
    if (!(e instanceof SimShip)) return true;
    const o = this.entities.get(owner);
    return o instanceof SimShip ? canHit(o, e, this.target) : true;
  }

  // ------------------------------------------------------------ stepping

  /** Advance by `frameSeconds` of wall time: runs whole 1/60 s steps. Returns how many ran. */
  advance(frameSeconds: number): number { return this.fixed.advance(frameSeconds, dt => this.step(dt)); }

  /** One fixed step. */
  step(dt: number = SIM_DT): void {
    P.clock += dt;
    updateOrbits(this.det, P.clock);
    this.updatePlayer(dt);
    for (const s of this.ships) if (!s.isPlayer && !s.dead && s.ai) this.updateAI(s, dt);
    for (const s of this.ships) if (!s.dead) this.govern(s, dt);
    this.updateRoids(dt);
    this.steerMissiles(dt);
    this.sim.step(dt);
    this.updatePickups(dt);
    for (const s of this.ships) if (s.dead) { s.body.alive = false; this.entities.delete(s.id); }
    this.ships = this.ships.filter(s => !s.dead);
    if (this.bodiesDirty || this.ships.length + this.roids.length < this.sim.bodies.length) this.pruneBodies();
    if (this.target && (this.target as { dead: boolean }).dead) this.target = null;
    this.spawnTick(dt);
    this.updateContext();
    if (P.pos) { P.pos.x = this.player.x; P.pos.z = this.player.z; } else P.pos = { x: this.player.x, z: this.player.z };
    P.hull = this.player.hull;
    if (++this.stepNo % 6 === 0) this.emitFlightState();
    if (this.cruise !== this.lastCruise) { this.lastCruise = this.cruise; bus.emit('cruiseChanged', { on: this.cruise }); }
  }

  /** Telemetry for presentation (audio engine loops, adaptive music, haptics). Read-only: no RNG, no sim state touched. */
  private emitFlightState(): void {
    const p = this.player, st = p.st;
    let nearKind: NearKind = '', nearSub = '', nearProx = 0, bestD = Infinity;
    for (const b of this.det.bodies) {
      const d = Math.hypot(b.x - p.x, b.z - p.z) - b.radius, reach = b.kind === 'star' ? b.radius * 1.5 : Math.max(900, b.radius * 2.2);
      if (d < reach && d < bestD) { bestD = d; nearKind = b.kind; nearSub = b.sub; nearProx = clamp(1 - Math.max(0, d) / reach, 0, 1); }
    }
    let nearShipFaction = '', nd = 2500 * 2500;
    for (const s of this.ships) {
      if (s === p || s.dead || this.hostile(p, s)) continue;
      const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2; if (d < nd) { nd = d; nearShipFaction = s.faction; }
    }
    const star = this.det.bodies[0], sd = Math.hypot(p.x, p.z);
    const state: FlightState = {
      throttle: p.thrust, speed: Math.hypot(p.vx, p.vz), speedMax: this.maxSpeed(p), cruiseF: p.cruiseF, afterburn: this.input.up && p.thrust >= 1,
      hullFrac: clamp(p.hull / st.hullMax, 0, 1), shieldFrac: st.shieldMax > 0 ? clamp(p.shield / st.shieldMax, 0, 1) : 0,
      fuelFrac: st.fuelMax > 0 ? clamp(P.fuel / st.fuelMax, 0, 1) : 0, energyFrac: st.ecap > 0 ? clamp(p.energy / st.ecap, 0, 1) : 0,
      shipSize: p.def.size, x: p.x, z: p.z,
      hostilesNear: !!this.hostileNear(3500), combat: !!this.hostileNear(1500),
      nearKind, nearSub, nearProx,
      starHeat: sd < star.radius * 1.5 ? clamp(1 - sd / (star.radius * 1.5), 0, 1) : 0,
      tractoring: this.tractoring, jumping: this.jumping > 0,
      sysFaction: this.det.sys.faction, nearShipFaction, playerId: String(p.id),
    };
    bus.emit('flightState', state);
  }

  private pruneBodies(): void {
    const b = this.sim.bodies; let j = 0;
    for (let i = 0; i < b.length; i++) if (b[i].alive) b[j++] = b[i];
    b.length = j; this.bodiesDirty = false;
  }

  /** FNV hash of the sim state, the arena's own state included, for determinism checks. */
  stateHash(): string {
    let h = 0x811c9dc5 >>> 0;
    const mix = (v: number) => { const x = Math.round(v * 1e4); h = Math.imul(h ^ (x | 0), 0x01000193) >>> 0; h = Math.imul(h ^ ((x / 4294967296) | 0), 0x01000193) >>> 0; };
    for (const s of this.ships) { mix(s.id); mix(s.hull); mix(s.shield); mix(s.energy); }
    mix(this.roids.length); mix(this.pickups.length); mix(P.clock);
    return this.sim.snapshotHash() + h.toString(16).padStart(8, '0');
  }

  private spawnTick(dt: number): void {
    const sys = this.det.sys, r = this.rng, p = this.player;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = r.range(10, 22);
      const cap = Math.min(this.budgets.maxShips, sys.faction === 'none' ? 3 : 10 + sys.tech * 2);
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
        for (let i = 0; i < n; i++) { if (this.ships.length >= this.budgets.maxShips) break; const s = this.spawn('pirate', f, p.x + Math.cos(a + i * 0.3) * 2600, p.z + Math.sin(a + i * 0.3) * 2600); this.flash(s.x, s.z, 0xff8080, 120); }
        this.on.toast('Contacts dropping out of cruise nearby');
      }
    }
  }

  // ------------------------------------------------------------ flight control

  private maxSpeed(s: SimShip): number { return s.st.speed * (1 + s.cruiseF * CRUISE_MULT * (1 + s.st.cruise)); }

  /** Rotate toward an angular rate using RCS torque (the sim's `turn` axis), within the available torque. */
  private spin(s: SimShip, wantW: number, dt: number): void {
    const b = s.body, t = b.thrusters!; const torqueMax = t.rcs * b.radius;
    b.input.turn = clamp((wantW - b.angVel) * b.inertia / (dt * torqueMax), -1, 1);
  }
  private turnTo(s: SimShip, face: number, rate: number, dt: number): number {
    const d = angDiff(s.rot, face);
    this.spin(s, clamp(d * 8, -rate, rate), dt);
    s.bank += (clamp(d * 1.2, -0.6, 0.6) - s.bank) * 0.1;
    return d;
  }

  /** Drive the velocity toward (wvx, wvz) while turning the nose to `face`: flight assist for autopilot and NPCs. */
  private steer(s: SimShip, wvx: number, wvz: number, face: number, dt: number): void {
    const inp = s.body.input;
    this.turnTo(s, face, s.st.turn, dt);
    if (s.cruiseF > 0.05) { this.cruiseBlend(s, wvx, wvz, dt); return; }
    inp.assist = true; inp.throttle = 0; inp.strafe = 0; inp.targetVx = wvx; inp.targetVy = wvz;
    const dv = Math.hypot(wvx - s.vx, wvz - s.vz), a = s.st.accel * dt;
    s.thrust = dv > a * 0.5 ? 1 : 0.3;
  }
  /** The cruise drive: a field that pulls the hull toward the wanted velocity without burning reaction mass. */
  private cruiseBlend(s: SimShip, wvx: number, wvz: number, dt: number): void {
    const k = 1 - Math.exp(-2.5 * dt), inp = s.body.input;
    s.vx += (wvx - s.vx) * k; s.vz += (wvz - s.vz) * k; s.thrust = 1;
    inp.assist = false; inp.throttle = 0; inp.strafe = 0;
  }

  /** Hull velocity governor (top speed, with cruise multiplier). */
  private govern(s: SimShip, dt: number): void {
    const max = this.maxSpeed(s), sp = Math.hypot(s.vx, s.vz);
    if (sp > max) { const k = Math.max(max / sp, Math.exp(-3 * dt)); s.vx *= k; s.vz *= k; }
    if (s.body.thrusters) s.body.thrusters.assistSpeedLimit = max;
    // Scooped reaction mass: a slow trickle so an emptied tank never strands a ship.
    const tank = tankOf(s.st); if (s.body.reactionMass < tank) s.body.reactionMass = Math.min(tank, s.body.reactionMass + tank * SCOOP_REGEN * dt);
    s.body.ammoMass = AMMO_RESERVE;
  }

  /** Turn toward joystick/keys. Returns true when roughly facing the requested heading. */
  private turnToInput(p: SimShip, dt: number, k: number): boolean {
    const inp = this.input; const rate = p.st.turn * k;
    if (inp.left || inp.right) {
      const d = (inp.right ? 1 : 0) - (inp.left ? 1 : 0); this.spin(p, d * rate, dt);
      p.bank += (d * 0.5 - p.bank) * 0.1; return true;
    }
    if (inp.jmag > 0.15) return Math.abs(this.turnTo(p, Math.atan2(inp.jy, inp.jx), rate, dt)) < 0.9;
    this.spin(p, 0, dt); p.bank *= 0.9; return true;
  }

  private updatePlayer(dt: number): void {
    const p = this.player, st = p.st, inp = this.input, b = p.body, fin: FlightInput = b.input;
    p.thrust = 0; fin.throttle = 0; fin.strafe = 0; fin.turn = 0; fin.assist = this.assist; fin.targetVx = 0; fin.targetVy = 0;
    // passive systems
    p.shield = Math.min(st.shieldMax, p.shield + st.regen * dt); this.checkShieldRestored(p);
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
      else if (!this.autopilot) for (const bd of this.det.bodies) if ((bd.x - p.x) ** 2 + (bd.z - p.z) ** 2 < (bd.radius + 500) ** 2 && p.cruiseF > 0.3) { this.cruise = false; this.on.toast(`Cruise disengaged near ${bd.name}`); break; }
    }
    p.cruiseF = clamp(p.cruiseF + (this.cruise ? 0.45 : -2.2) * dt, 0, 1);
    const maxNow = this.maxSpeed(p);

    if (this.autopilot && this.nav) {
      const n = this.nav; const stopR = n.kind === 'star' ? n.radius * 1.9 : n.kind === 'planet' || n.kind === 'moon' ? n.radius * 0.55 : n.radius + 90;
      const dx = n.x - p.x, dz = n.z - p.z, dist = Math.hypot(dx, dz) || 1;
      if (dist > 4500 && !this.cruise && !this.hostileNear(2200)) this.cruise = true;
      if (dist < stopR + 1600 + maxNow * 0.2 && this.cruise) this.cruise = false;
      if (dist < stopR + 40) { this.autopilot = false; p.vx *= 0.2; p.vz *= 0.2; this.on.toast(`Arrived: ${n.name}`); }
      else {
        const sp = Math.min(maxNow, (dist - stopR) * 0.75 + 25);
        fin.assist = true; this.steer(p, dx / dist * sp, dz / dist * sp, Math.atan2(dz, dx), dt);
      }
    } else if (p.cruiseF > 0.05) {
      // In cruise the ship flies along its nose; steering is slower.
      this.turnToInput(p, dt, 0.5);
      this.cruiseBlend(p, Math.cos(p.rot) * maxNow, Math.sin(p.rot) * maxNow, dt);
    } else {
      const aligned = this.turnToInput(p, dt, 1);
      const th = inp.up ? 1 : inp.jmag > 0.15 && aligned ? Math.min(1, inp.jmag * 1.15) : 0;
      if (th > 0) { fin.throttle = th; p.thrust = th; }
      else if (this.assist) { // gentle coast drag so the ship settles when the stick is released
        const k = Math.exp(-0.22 * dt); fin.targetVx = p.vx * k; fin.targetVy = p.vz * k;
      }
    }
    this.fireWeapons(p, inp.fire, inp.fire2, this.target && isShip(this.target) ? this.target : null, dt);
  }

  // ------------------------------------------------------------ AI

  private updateAI(s: SimShip, dt: number): void {
    const ai = s.ai!, st = s.st, fin = s.body.input;
    s.shield = Math.min(st.shieldMax, s.shield + st.regen * dt); this.checkShieldRestored(s);
    s.energy = Math.min(st.ecap, s.energy + st.eregen * dt);
    s.thrust = 0; fin.throttle = 0; fin.strafe = 0; fin.turn = 0; fin.assist = true; fin.targetVx = fin.targetVy = 0;
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = 0.5;
      const fighter = ai.role === 'patrol' || ai.role === 'pirate';
      if (ai.tgt && (ai.tgt.dead || (ai.tgt.x - s.x) ** 2 + (ai.tgt.z - s.z) ** 2 > 4500 ** 2)) { ai.tgt = null; if (ai.state !== 'leave') ai.state = 'travel'; }
      if (fighter && !ai.tgt) {
        const best = acquireTarget(s, this.ships);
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
      this.steer(s, t.vx * 0.5 + dx / dist * want - dz / dist * side, t.vz * 0.5 + dz / dist * want + dx / dist * side, face, dt);
      const aimed = Math.abs(angDiff(s.rot, face)) < 0.28;
      this.fireWeapons(s, aimed && dist < range * 1.05, aimed && dist < 2000, t as SimShip, dt);
    } else if (ai.state === 'flee' || ai.state === 'leave') {
      const a = ai.state === 'flee' && ai.tgt ? Math.atan2(s.z - ai.tgt.z, s.x - ai.tgt.x) : ai.leaveA;
      s.cruiseF = clamp(s.cruiseF + (ai.state === 'leave' ? 0.4 : 0.15) * dt, 0, 0.5);
      const sp = this.maxSpeed(s);
      this.steer(s, Math.cos(a) * sp, Math.sin(a) * sp, a, dt);
      this.fireWeapons(s, false, false, ai.tgt as SimShip | null, dt);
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
        this.steer(s, dx / dist * sp, dz / dist * sp, Math.atan2(dz, dx), dt);
      }
    } else ai.state = 'leave';
  }

  // ------------------------------------------------------------ weapons

  /** Sim-side description of a projectile weapon; index 0 is for the player (accurate), 1 for NPCs (imperfect gunnery). */
  private specFor(w: WeaponDef, npc: boolean): WeaponSpec {
    let e = this.specs.get(w);
    if (!e) {
      const missile = w.kind === 'missile', family = Math.max(0, WEAPON_FAMILIES.indexOf(w));
      const base = { family, projectileMass: missile ? w.dmg * 0.08 : 0.15 + w.dmg * 0.03, muzzleSpeed: missile ? w.speed * 0.5 : w.speed, radius: 2, life: w.range / w.speed };
      e = [{ ...base, spread: 0 }, { ...base, spread: 0.07 }]; this.specs.set(w, e);
    }
    return e[npc ? 1 : 0];
  }

  private fireWeapons(s: SimShip, primary: boolean, secondary: boolean, tgt: SimShip | null, dt: number): void {
    const roidTgt = s.isPlayer && this.target && !isShip(this.target) ? this.target : null;
    const aimAt = (tgt || roidTgt) as { x: number; z: number; vx?: number; vz?: number } | null;
    for (const wp of s.weapons) {
      const w = wp.w; const turret = wp.m.slot === 'T';
      wp.cd -= dt; wp.beamOn = false;
      const want = w.kind === 'missile' ? secondary && !!tgt : turret ? !!tgt && (s.isPlayer ? this.hostile(s, tgt) || primary : true) : primary;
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
        const cost = w.energy * dt; if (s.energy < cost) { this.denied(s, wp); continue; } s.energy -= cost;
        this.fireBeam(s, wp, dir, dt);
      } else if (wp.cd <= 0) {
        if (s.energy < w.energy) { this.denied(s, wp); continue; }
        const missile = w.kind === 'missile';
        if (missile && this.missiles.size >= this.budgets.maxMissiles) continue;
        s.energy -= w.energy; wp.cd = (s.isPlayer ? 1 : 1.9) / w.rate;
        s.body.ammoMass = AMMO_RESERVE;
        const idx = this.sim.bodies.indexOf(s.body), pool = this.sim.projectiles, before = pool.count;
        if (idx < 0 || !this.sim.fire(idx, this.specFor(w, !s.isPlayer), dir)) continue;
        bus.emit('weaponFired', { shipId: String(s.id), weapon: w, x: s.x, z: s.z });
        if (missile && pool.count > before) {
          this.missiles.set(pool.serial[pool.count - 1], { tgt, w, owner: s });
          bus.emit('missileLaunched', { shipId: String(s.id), targetId: tgt ? String(tgt.id) : '', atPlayer: !!tgt?.isPlayer, x: s.x, z: s.z });
        }
      }
    }
    for (const wp of s.weapons) {
      if (wp.w.kind !== 'beam' || wp.beamOn === !!wp.beamEmit) continue;
      wp.beamEmit = wp.beamOn;
      if (wp.beamOn) bus.emit('beamStart', { shipId: String(s.id), x: s.x, z: s.z, mining: this.beamMining });
      else if (!s.weapons.some(o => o !== wp && o.w.kind === 'beam' && o.beamEmit)) bus.emit('beamStop', { shipId: String(s.id) });
    }
  }

  /** Player pulled the trigger without the energy to fire; the mount's cooldown rate-limits the click. */
  private denied(s: SimShip, wp: WeaponMount): void {
    if (!s.isPlayer || wp.cd > 0) return;
    wp.cd = 0.35; bus.emit('weaponDenied', { shipId: String(s.id) });
  }

  private fireBeam(s: SimShip, wp: WeaponMount, dir: number, dt: number): void {
    const w = wp.w; const cx = Math.cos(dir), cz = Math.sin(dir);
    let hitD = w.range, hitShip: SimShip | null = null, hitRoid: SimRoid | null = null;
    for (const o of this.ships) {
      if (!canHit(s, o, this.target)) continue;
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
    this.beamMining = !!hitRoid && !hitShip;
    wp.beamOn = true; wp.beamLen = hitD; wp.beamDir = dir;
    if ((hitShip || hitRoid) && this.rng.next() < 0.3) this.flash(s.x + cx * hitD, s.z + cz * hitD, w.color, 14, 0.15);
  }

  /** Homing missiles steer their pooled projectile's velocity before the physics step. */
  private steerMissiles(dt: number): void {
    if (!this.missiles.size) return;
    const pool = this.sim.projectiles, seen = this.seen; seen.clear();
    for (let i = 0; i < pool.count; i++) {
      const m = this.missiles.get(pool.serial[i]); if (!m) continue;
      seen.add(pool.serial[i]);
      if (m.tgt?.dead) m.tgt = null;
      const t = m.tgt; if (!t) continue;
      const w = m.w;
      const want = Math.atan2(t.z - pool.y[i], t.x - pool.x[i]); let a = Math.atan2(pool.vy[i], pool.vx[i]);
      a += clamp(angDiff(a, want), -w.homing! * dt, w.homing! * dt);
      const sp = Math.min(w.speed * 1.6, Math.hypot(pool.vx[i], pool.vy[i]) + w.speed * 1.2 * dt);
      pool.vx[i] = Math.cos(a) * sp; pool.vy[i] = Math.sin(a) * sp;
      const pd = t.st.pd; const d2 = (t.x - pool.x[i]) ** 2 + (t.z - pool.y[i]) ** 2;
      if (pd > 0 && d2 < 380 * 380 && this.rng.next() < pd * 0.55 * dt) { pool.life[i] = 0; this.flash(pool.x[i], pool.y[i], 0xffe0a0, 26, 0.25); }
    }
    for (const k of this.missiles.keys()) if (!seen.has(k)) this.missiles.delete(k);
  }

  private handleHit(h: HitRecord): void {
    const w = WEAPON_FAMILIES[h.family]; if (!w) return;
    const owner = this.entities.get(h.owner), target = this.entities.get(h.targetId);
    if (!(owner instanceof SimShip) || !target) return;
    if (target instanceof SimShip) {
      this.damage(target, w.dmg, w, owner);
      this.flash(h.x, h.y, w.color, w.kind === 'missile' ? 60 : 16, 0.25);
    } else if (!target.dead) {
      this.hitRoid(target, w.dmg * (w.mining ?? 0.15), owner);
      this.flash(h.x, h.y, 0xc0b0a0, 14, 0.2);
    }
  }

  private checkShieldRestored(s: SimShip): void {
    if (s.shieldDown && s.shield > s.st.shieldMax * 0.25) { s.shieldDown = false; bus.emit('shieldRestored', { shipId: String(s.id), isPlayer: s.isPlayer, x: s.x, z: s.z }); }
  }

  damage(s: SimShip, amt: number, w: WeaponDef | null, by: SimShip | null): void {
    if (s.dead) return;
    const wasHostile = by?.isPlayer ? this.hostile(by, s) : true;
    const hadShield = s.shield > 0;
    const res = resolveDamage(s, amt, w, by);
    if (hadShield && s.shield <= 0 && !s.shieldDown) { s.shieldDown = true; bus.emit('shieldDown', { shipId: String(s.id), isPlayer: s.isPlayer, x: s.x, z: s.z }); }
    bus.emit('hit', { targetId: String(s.id), dmg: res.hullLost, shield: res.shieldHit, x: s.x, z: s.z });
    if (by && s.ai) {
      if (by.isPlayer && !s.angry) {
        s.angry = true;
        if (!wasHostile) { adjustRep(s.faction, -6); this.on.toast(`${FACTION[s.faction].short} will remember that`); for (const o of this.ships) if (o.faction === s.faction && (o.x - s.x) ** 2 + (o.z - s.z) ** 2 < 3500 ** 2) o.angry = true; }
      }
      reactToHit(s, by, this.rng.next());
    }
    if (s.hull <= 0) this.kill(s, by);
  }

  private kill(s: SimShip, by: SimShip | null): void {
    s.dead = true;
    if (s.weapons.some(o => o.beamEmit)) { for (const o of s.weapons) o.beamEmit = false; bus.emit('beamStop', { shipId: String(s.id) }); }
    bus.emit('shipDestroyed', { shipId: String(s.id), size: s.def.size, faction: s.faction, byPlayer: !!by?.isPlayer, capital: s.def.size >= 3 && s.def.role === 'war', x: s.x, z: s.z });
    const L = s.radius * 2;
    this.flash(s.x, s.z, 0xffc070, L * 5, 0.9); this.flash(s.x, s.z, 0xffffff, L * 2.5, 0.4);
    for (let i = 0; i < 4; i++) this.flash(s.x + this.rng.range(-L, L), s.z + this.rng.range(-L, L), 0xff8040, L * this.rng.range(1, 2.5), this.rng.range(0.4, 1));
    if (s.isPlayer) { P.hull = 0; this.on.dead(); return; }
    if (by?.isPlayer) {
      const rankBefore = Math.floor(Math.log2(P.kills + 1)); P.kills++;
      if (Math.floor(Math.log2(P.kills + 1)) > rankBefore && rankBefore < RANKS.length - 1) bus.emit('rankUp', { rank: Math.floor(Math.log2(P.kills + 1)) });
      const f = FACTION[s.faction];
      if (f.pirate) {
        if (s.bounty) { addCredits(s.bounty); this.on.toast(`${s.name} destroyed. Bounty ${s.bounty.toLocaleString()} cr`); }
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

  private hitRoid(o: SimRoid, dmg: number, by: SimShip): void {
    o.hp -= dmg; o.acc += dmg;
    if (P.clock - this.roidHitT >= 0.12) { this.roidHitT = P.clock; bus.emit('roidHit', { x: o.x, z: o.z, r: o.r, byPlayer: by.isPlayer }); }
    const drop = () => {
      const res = o.field.res; let tot = 0; for (const k in res) tot += res[k];
      let x = this.rng.next() * tot, id = 'ferrous'; for (const k in res) { x -= res[k]; if (x <= 0) { id = k; break; } }
      this.dropPickup(o.x + this.rng.range(-o.r, o.r), o.z + this.rng.range(-o.r, o.r), id, this.rng.int(1, 2), id === 'crystal' ? 0xa090ff : id === 'ice' ? 0xc8ecff : id === 'rareearth' ? 0xd0b060 : 0x9a8878);
    };
    while (o.acc >= 55) { o.acc -= 55; bus.emit('roidCracked', { x: o.x, z: o.z, r: o.r }); if (by.isPlayer || this.rng.chance(0.3)) drop(); }
    if (o.hp <= 0) {
      o.dead = true; o.body.alive = false; this.entities.delete(o.id); this.bodiesDirty = true;
      this.flash(o.x, o.z, 0xb0a090, o.r * 4, 0.6);
      bus.emit('roidBroken', { x: o.x, z: o.z, r: o.r, byPlayer: by.isPlayer });
      for (let i = 0; i < 1 + Math.floor(o.r / 12); i++) drop();
      if (by.isPlayer) P.depleted[o.field.id] = (P.depleted[o.field.id] || 0) + 1;
    }
  }
  /** Asteroids ride their field's orbit: give each body the velocity that carries it there this step. */
  private updateRoids(dt: number): void {
    for (const o of this.roids) {
      if (o.dead) continue;
      o.x = o.field.x + o.ox; o.z = o.field.z + o.oz;
      o.body.vx = (o.x - o.body.x) / dt; o.body.vy = (o.z - o.body.y) / dt;
    }
    if (this.roids.some(o => o.dead)) this.roids = this.roids.filter(o => !o.dead);
  }
  dropPickup(x: number, z: number, id: string, qty: number, color: number): void {
    this.pickups.push({ x, z, vx: this.rng.range(-25, 25), vz: this.rng.range(-25, 25), id, qty, color, life: 120 });
  }
  private updatePickups(dt: number): void {
    const p = this.player; const tr = p.st.tractor; let pulled = false;
    for (const k of this.pickups) {
      k.life -= dt;
      const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz) || 1;
      if (d < tr && cargoFree() > 0) { pulled = true; const pull = 260 + (tr - d); k.vx += dx / d * pull * dt * 3; k.vz += dz / d * pull * dt * 3; k.vx *= 0.96; k.vz *= 0.96; }
      else { k.vx *= 0.99; k.vz *= 0.99; }
      k.x += k.vx * dt; k.z += k.vz * dt;
      if (d < p.radius + 14) {
        const got = addCargo(k.id, k.qty);
        if (got > 0) { k.life = 0; bus.emit('pickupCollected', { commodity: k.id, qty: got, x: k.x, z: k.z }); this.on.toast(`+${got} ${COMMODITIES.find(c => c.id === k.id)!.name}`); }
        else if (P.clock - this.fullToast > 5) { this.fullToast = P.clock; this.on.toast('Cargo hold full'); }
      }
    }
    this.tractoring = pulled;
    if (this.pickups.some(k => k.life <= 0)) this.pickups = this.pickups.filter(k => k.life > 0);
  }

  /** Request a visual burst. Dropped when over the tier's particle budget. */
  flash(x: number, z: number, color: number, size: number, life = 0.5): void {
    if (this.fx.length < this.budgets.maxParticles) this.fx.push({ x, z, color, size, life });
  }

  // ------------------------------------------------------------ context actions and jumps

  nextHop(): number { return routeNextHop(P.sys, P.routeTo); }
  jumpCost(): number { return jumpCostOf(this.player.st); }

  private updateContext(): void {
    const p = this.player; let best: SysBody | null = null, bd = Infinity;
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

  startJump(): void {
    const hop = this.nextHop(); if (hop < 0 || this.jumping > 0) return;
    if (this.hostileNear(1200)) { this.on.toast('Cannot spool the jump drive under fire'); return; }
    bus.emit('jumpStart', {}); this.jumpWasEngaged = false;
    this.jumpTo = hop; this.jumping = 3.2 * (1 - this.player.st.jump * 0.6); this.autopilot = false; this.cruise = false;
    this.on.toast(`Jump drive spooling: ${galaxy()[hop].name}`);
  }
  private updateJump(dt: number): void {
    const p = this.player, g = galaxy(); const sys = this.det.sys, to = g[this.jumpTo];
    const face = Math.atan2(to.y - sys.y, to.x - sys.x);
    this.jumping -= dt;
    if (!this.jumpWasEngaged && this.jumping <= 0.7) { this.jumpWasEngaged = true; bus.emit('jumpEngaged', {}); }
    if (this.jumping > 0.7) { p.body.input.assist = true; this.steer(p, 0, 0, face, dt); }
    else { p.rot = face; const sp = p.st.speed * 40; p.vx = Math.cos(face) * sp; p.vz = Math.sin(face) * sp; p.cruiseF = 1; p.thrust = 1; this.spin(p, 0, dt); }
    if (this.jumping <= 0) {
      const from = P.sys; P.fuel -= this.jumpCost(); P.sys = this.jumpTo;
      if (!P.visited.includes(P.sys)) P.visited.push(P.sys);
      P.day += 1 + Math.round(Math.hypot(to.x - sys.x, to.y - sys.y) / 90);
      if (P.routeTo === P.sys) P.routeTo = null;
      P.pos = null; this.on.loaded(P.sys, from); bus.emit('jumpArrived', { systemId: P.sys }); this.on.jumped(from);
    }
  }

  // ------------------------------------------------------------ targeting

  cycleTarget(hostileOnly = false): void {
    const p = this.player;
    const d2 = (o: { x: number; z: number }) => (o.x - p.x) ** 2 + (o.z - p.z) ** 2;
    const list = this.ships.filter(s => s !== p && !s.dead && d2(s) < 6000 ** 2 && (!hostileOnly || this.hostile(p, s)))
      .sort((a, b) => (Number(this.hostile(p, b)) - Number(this.hostile(p, a))) || d2(a) - d2(b));
    if (!list.length) { // fall back to the nearest asteroid so miners can lock rocks
      const ro = this.roids.filter(o => d2(o) < 1500 ** 2).sort((a, b) => d2(a) - d2(b));
      const i = ro.indexOf(this.target as SimRoid); this.target = ro.length ? ro[(i + 1) % ro.length] : null;
      if (this.target) bus.emit('lockOn', { targetId: String(this.target.id), kind: 'asteroid', hostile: false });
      return;
    }
    const i = list.indexOf(this.target as SimShip); const t = this.target = list[(i + 1) % list.length];
    bus.emit('lockOn', { targetId: String(t.id), kind: 'ship', hostile: this.hostile(p, t) });
  }
}
