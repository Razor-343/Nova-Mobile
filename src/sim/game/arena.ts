// The live in-system simulation, with no rendering. Ships, asteroids, pickups, AI, flight control and combat run here
// at a fixed 60 Hz from a seeded RNG. Flight is Newtonian (mass, thrust, recoil, reaction mass, flight assist) through
// SimWorld; shots live in its pooled projectile system and collide by swept test through the spatial hash.
// The renderer only mirrors this state (src/render/scene.ts); it never writes back.
//
// Combat (ISL-21c) runs through src/sim/combat for every ship alike: weapons fire from hardpoint mounts with real ammo
// and magazines (arenaCombat.ts), aimed by tracking computers; rounds resolve through shields, armour facings,
// penetration, hit locations and cook-off; missiles and torpedoes are bodies with seekers that point defence shoots
// down and decoys, chaff and flares seduce; weapons and drives heat the ship; hard burns tire the crew; wrecks leave
// debris. AI ships decide through src/sim/ai/tactics.ts and act through the same fire control as the player.
import { FACTION, MODULE, SHIP, SHIPS, ShipDef, WeaponDef, autoFit, COMMODITIES, COMMODITY } from '../../content/tables';
import type { AmmoRecord } from '../../content/schema';
import { hullLengthM } from '../../content/data/shipClasses';
import { Body as SysBody, SysDetail, systemDetail, updateOrbits, galaxy } from './galaxy';
import { overlayHoldings } from './bases';
import { bus, type FlightState, type NearKind } from '../../core/events';
import { FixedStep } from '../../core/fixedstep';
import { Rng } from '../../core/rng';
import { sectorTraffic, galaxySize, isScaled } from './galaxyScale';
import { moodSector } from './darkSystems';
import { P, addCredits, Stats, computeStats, stats, flagCrewFx, rep, adjustRep, addCargo, cargoFree, shipValue, Mission, jumpCostOf } from './state';
import { RNG, TAU, clamp, angDiff } from '../../core/util';
import type { AI, AIRole, Combatant } from './types';
import { isHostile, canHit, resolveDamage, reactToHit, damageMul } from './combat';
import { addXp, perkFx } from '../progression';
import { XP, REP_HOSTILE_MAX } from '../../content/data/progression';
import { pickHull, pickDestination, acquireTarget, combatStrength, pirateGrade, PirateGrade } from './ai';
import { coverageOf, bandOf, BAND_INDEX, BAND_LABEL, coverageText, nudgeCoverage, ambushChanceOf, preplacedMeanOf } from './patrol';
import { PATROL } from '../../content/data/patrol';
import { nextHop as routeNextHop, jumpLimitFor } from './navigation';
import { GATE_CAPTURE_GU, GATE_FRAME_GU, arrivalPoint, gatesOf, type SysGate } from './jumpGates';
import { JUMPGATE } from '../../content/data/jumpgates';
import { DriveBubble, DriveSpool, type DriveCtx } from './arenaDrive';
import type { Zone } from './interstellar';
import { Body, FlightInput, ThrusterSpec } from '../body';
import { bodyDeltaV, deltaV } from '../flight';
import { SimWorld } from '../world';
import type { HitRecord } from '../projectiles';
import { SIM_DT } from '../units';
import type { ArmourSpec } from '../combat/armour';
import { facingOf } from '../combat/armour';
import { HitReport } from '../combat/components';
import { DebrisField } from '../combat/debris';
import { CM_ID_BASE, Countermeasures, CountermeasureKind, lockQuality, noiseFromQuality } from '../combat/ecm';
import { leadSolution, Solution, timeToImpact } from '../combat/firecontrol';
import { accelG } from '../combat/gforce';
import { Contact, DEFAULT_MISSILE, Missile } from '../combat/missile';
import { HE_MJ_PER_KG, Munition, munitionFromAmmo, realSpeed } from '../combat/penetration';
import { MASS_SCALE, metresToUnits } from '../../content/scale';
import { FIRE_PRESETS, FirePreset, PRESET_INFO, predictPath, CombatView, MountView, OrdnanceView, RingView, ShipStatusView, TRAJECTORY_SECONDS } from '../combat/view';
import {
  CombatMount, HULL_MJ, MAX_SHOT_RATE, MAX_SHOT_RATE_LOW, MountDef, ShipCombat, ShipCombatOptions, Shot, WEAPON_FAMILIES as FAMILIES,
  AMMO_SWAP_S, LASER_PD_RETARGET, MIN_BURN_MJ, ammoFor, applyMunition, beamEnergyPerS, beamMJps, armourFor, buildShipCombat, burnThroughMJ, mountsForModules,
} from './arenaCombat';
import { decide, chooseAmmo, engagementOf, fits, worthEngaging, IncomingThreat, TacticalSelf, TacticalTarget } from '../ai/tactics';
import { detect, IR, RADAR, EM, SensorEvent } from '../ai/sensors';
import { SensorSuite, sensorProfile, pingCost, type SensorProfile, type SpaceObject } from './sensors';
import { gatherObjects, wreckObject } from './sensorObjects';
import { scanStrength, setContactDistance, CONTACT_REACH } from './exploration';
import { trafficFaction } from './war';
import { commitCrime, lawSpawns, valueOfSize } from './law';
import { rearm } from './economy';
import { syncWorld } from './worldTick';
import { spawnStory, storyStep, storyShipDestroyed, STORY_TICKS, type StoryTag } from './arenaStory';
import { crewCasualties } from './assets';
import { FLAGSHIP } from './holdings';
import { boardContext, boardingStep } from './arenaBoarding';
import { aimFactor, awardSurvival, creditKill, evadeHorizon, findWing, loseWingman, reactionTime, setOrder, WingOrder, Wingman } from './fleet';
import { isReal } from './layout';
import { starOf } from './starView';
import type { RealDetail, RealGameBody } from './realDetail';
import { AUTO_CRUISE_GU, DESPAWN_GU, LOCAL_GU, REBASE_GU, RealSpace, surfaceGu } from './arenaReal';
import { collideStructures } from './layers';
import { NavPoint, navPointGu } from './navPoints';
import { ASTRO } from '../../content/data/astro';
import { galaxyNow } from './clock';
import { KM_PER_GU } from './scale';
import type { CruiseEvent } from './inSystemCruise';
import { gameDay } from '../clock';
import { godMode, infiniteFuel } from './devFlags';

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

/** A hull's physical length in gu: the real length of its E9 class (hullLengthM), at the one real distance scale. The sim
 *  collides and hits at this size; the renderer draws it at this size and only magnifies it when it would fall under a few pixels. */
export function shipLength(def: ShipDef): number {
  return metresToUnits(hullLengthM(def));
}

export interface ArenaBudgets {
  maxProjectiles: number; maxMissiles: number; maxShips: number; maxParticles: number;
  /** Debris fragment budget (Medium 80) and Low-tier burst merging; optional so older callers keep working. */
  maxDebris?: number; mergeBursts?: boolean;
}
export const DEFAULT_BUDGETS: ArenaBudgets = { maxProjectiles: 1500, maxMissiles: 60, maxShips: 40, maxParticles: 300, maxDebris: 80, mergeBursts: false };

/** Legacy view of a mount for the renderer (beams) and the outfitter: `w` is the look and the stat card. */
export interface WeaponMount { m: { id: string; name: string }; w: WeaponDef; cd: number; beamOn: boolean; beamLen: number; beamDir: number; beamEmit?: boolean }

/** A ship in the simulation. Position, velocity and heading live on the physics `body`; x/z/rot are views of it. */
export class SimShip implements Combatant {
  weapons: WeaponMount[] = [];
  bank = 0; thrust = 0; hull: number; shield: number; energy: number;
  isPlayer = false; dead = false; shieldDown = false; angry = false; bounty = 0; cruiseF = 0; missionId?: string;
  /** Scripted warships seek out the nearest hostile at any range instead of travelling between ports. */
  hunt = false;
  /** Wingman state when this ship is one of the player's hired escorts (8.1); null for everyone else. */
  wing: WingRt | null = null;
  /** Police or bounty hunter spawned in answer to the player's legal status (8.5). */
  law = false;
  /** Campaign objective ship or named rival (arenaStory.ts, ISL-50). */
  story?: StoryTag;
  get ally(): boolean { return this.wing !== null; }
  /** Has been crippled at some point (counted once). */
  wasCrippled = false;
  /** Index in Arena.ships for this step's hostility cache. */
  slot = -1;
  /** Real layout: the body this ship rides with (its nearest), -1 until assigned (arenaReal.ts). */
  ref = -1;
  /** Armour, components, mounts, heat, crew and fire control (arenaCombat.ts). */
  combat!: ShipCombat;
  /** What seekers see of this ship; refreshed every step. */
  readonly contact: Contact;
  constructor(readonly id: number, readonly def: ShipDef, public mods: string[], public st: Stats, readonly faction: string, public name: string,
    public ai: AI | null, readonly radius: number, readonly body: Body) {
    this.hull = st.hullMax; this.shield = st.shieldMax; this.energy = st.ecap;
    this.contact = { id, x: 0, y: 0, vx: 0, vy: 0, radar: 1, ir: 1, jam: 0, decoy: false, team: SHIP_TEAM, radius };
  }
  /** Alive but unable to manoeuvre or fight: drifting, boardable (design 8.2). */
  get crippled(): boolean { return !this.dead && this.combat.hull.crippled; }
  get x() { return this.body.x; } set x(v: number) { this.body.x = this.body.px = v; }
  get z() { return this.body.y; } set z(v: number) { this.body.y = this.body.py = v; }
  get vx() { return this.body.vx; } set vx(v: number) { this.body.vx = v; }
  get vz() { return this.body.vy; } set vz(v: number) { this.body.vy = v; }
  get rot() { return this.body.angle; } set rot(v: number) { this.body.angle = this.body.pAngle = v; }
}

/** Runtime state of a wingman's ship: which pilot, what it is shooting at, where it was told to hold. */
export interface WingRt { id: string; tgt: SimShip | null; think: number; hx: number; hz: number; slot: number }

export interface SimRoid { id: number; x: number; z: number; ox: number; oz: number; field: SysBody; r: number; hp: number; type: string; acc: number; spin: number; dead: boolean; body: Body }
export interface SimPickup { x: number; z: number; vx: number; vz: number; id: string; qty: number; color: number; life: number }
export interface FxEvent { x: number; z: number; color: number; size: number; life: number }

/** A guided missile or torpedo in flight: a body with a seeker, plus the pooled "ghost" projectile the renderer draws. */
export interface ArenaMissile {
  m: Missile; owner: SimShip | null; shot: Shot | null; ghost: number; torpedo: boolean;
  /** Contacts its seeker may home on this step (built in guidance, reused by the fuze). */
  contacts: Contact[]; shipContacts: number;
  /** Beam energy (MJ) point-defence lasers have put into it, and what burns it through (burnThroughMJ). */
  burn: number; burnMJ: number;
}

export const isShip = (t: unknown): t is SimShip => t instanceof SimShip;

/** Every projectile weapon in the content, indexed: the projectile pool's `family` is this index. */
export const WEAPON_FAMILIES: WeaponDef[] = FAMILIES;

/** Seekers never lock their own team: all ships are one team, all missiles another (hostility is filtered per missile). */
const SHIP_TEAM = 1, MISSILE_TEAM = 0;
/** Body ids for missiles start here (above asteroids). */
export const MISSILE_ID_BASE = 1 << 24;
/** Owner id of the renderer-only ghost projectiles that mirror missiles: they never collide. */
const GHOST_OWNER = -7;
/** Fixed mounts can gimbal this far off the nose to follow a lead solution. */
export const GIMBAL = 0.25;
/** Fraction of the tracker's walk gain each gun round fired at a target applies (point defence walks at 1). */
export const GUN_WALK = 0.5;
/** Touch aim assist (ISL-49): the player's fixed mounts follow the lead solution from this far off the nose. */
export const TOUCH_GIMBAL = 0.6;
/** Hull radius (gu) with radar cross-section 1: a 32 m hull. Warships were drawn about 10x real length before ships took
 *  their E9 sizes, so this keeps their radar returns where they were tuned (was 8 at drawn sizes). */
export const RCS_RADIUS = 0.8;
/** Steps between sensor sweeps. */
const SENSOR_INTERVAL = 10;
/** Steps between passive sensing passes of the long-range picture (ISL-62): 4 Hz. */
const SENSE_TICKS = 15;
/** Wrecks kept per system visit. */
const MAX_WRECKS = 40;
const MAX_SENSOR_EVENTS = 512;

/** Arena-wide combat counters (tests and debugging). */
export interface ArenaCombatStats {
  launches: number; torpedoLaunches: number; missileHits: number; intercepts: number; missilesExpired: number; decoyed: number;
  pdShots: number; pdAntiShipShots: number; pdAntiShipHits: number; debrisHits: number; shipsDestroyed: number;
  /** Seconds of laser time spent on missiles, and missiles those lasers burned through (also counted in intercepts). */
  laserPdSeconds: number; laserIntercepts: number;
  shotsByFamily: Record<string, number>;
  /** Ships left crippled (no drive or no weapons) while still alive, and when it first happened. */
  crippled: number; firstCrippled: number;
  /** Simulation time of the first shot of each weapon family. */
  firstShot: Record<string, number>;
}
const newCombatStats = (): ArenaCombatStats => ({
  launches: 0, torpedoLaunches: 0, missileHits: 0, intercepts: 0, missilesExpired: 0, decoyed: 0,
  pdShots: 0, pdAntiShipShots: 0, pdAntiShipHits: 0, debrisHits: 0, shipsDestroyed: 0, laserPdSeconds: 0, laserIntercepts: 0, shotsByFamily: {}, crippled: 0, firstCrippled: -1, firstShot: {},
});

/** The bridged mount of each projectile family, for rounds spawned without a recorded mount. */
const FAMILY_MOUNTS: (MountDef | null)[] = FAMILIES.map(w => {
  const mod = Object.values(MODULE).find(m => m.w === w);
  return mod ? mountsForModules([mod.id])[0] ?? null : null;
});
const familyMount = (f: number): MountDef | null => FAMILY_MOUNTS[f] ?? null;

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
  input = { jx: 0, jy: 0, jmag: 0, left: false, right: false, up: false, fire: false, fire2: false, touchAim: false, face: false };
  /** Flight assist (player). Off = pure Newtonian drift. */
  assist = true;
  /** Fraction of max hull the player cannot be pushed below (the tutorial opener is a lesson, not a test); 0 = off. Enforced per hit, so a slow frame cannot let a volley through. */
  hullFloor = 0;
  /** Ambient traffic and ambushes; scripted engagements switch it off. */
  ambient = true;
  target: SimShip | SimRoid | null = null;
  nav: SysBody | null = null;
  autopilot = false; cruise = false;
  /** Real star-system layout (ISL-63): co-moving frame, floating origin and the D2 cruise drive; null on the legacy layout. */
  real: RealSpace | null = null;
  /** This step's cruise displacement of the player (gu), applied after physics. */
  private cruiseMove: [number, number] | null = null;
  context: { label: string; kind: 'body' | 'jump' | 'board' | 'contact' | 'drive' | ''; body?: SysBody; ship?: SimShip; contact?: string; hint?: string } = { label: '', kind: '' };
  /** ISL-145: the system's Antecedent gates (jumpGates.ts), placed relative to the star. Jumps to other systems only happen by flying into one. */
  gates: SysGate[] = [];
  /** ISL-145: the flown interstellar drive (arenaDrive.ts): its target and spool, and the bubble the ship flies in during transit. */
  readonly drive = new DriveSpool();
  readonly bubble = new DriveBubble();
  private gateToast = -99; private gateNav: SysBody | null = null; private inBubble = false;
  /** ISL-62: the long-range sensor picture (addendum C1). Rules in sensors.ts; the arena only feeds it objects and steps it. */
  readonly sensors = new SensorSuite();
  /** Wrecks left by ships destroyed in this system visit: cold objects, found with a ping. */
  wrecks: SpaceObject[] = [];
  private wreckN = 0;
  jumping = 0; jumpTo = -1;
  on = { toast: (_: string) => { }, dead: () => { }, jumped: (_from: number) => { }, missionDone: (_: Mission) => { }, loaded: (_sys: number, _from: number) => { }, wingLost: (_w: Wingman) => { } };
  rng = new RNG(1);
  /** Combat-resolution RNG (aim noise, penetration rolls, cook-offs, seekers, countermeasures), seeded per system. */
  crng = new Rng(1);
  /** Missile and torpedo pool (capacity = budgets.maxMissiles). */
  missiles: ArenaMissile[] = [];
  cms = new Countermeasures(96);
  debris = new DebrisField(80);
  /** First detections per observer and sensor (A5 beat 1), oldest dropped past MAX_SENSOR_EVENTS. */
  sensorEvents: SensorEvent[] = [];
  combatStats: ArenaCombatStats = newCombatStats();
  private nextId = 1; private roidSeq = 0; private spawnT = 4; private ambushT: number = PATROL.graceS; private sinceArrival = 0;
  private fullToast = 0; private heatToast = 0; private roidHitT = 0; private stepNo = 0; private beamMining = false; private lastCruise = false; private jumpWasEngaged = false; private tractoring = false;
  private readonly entities = new Map<number, SimShip | SimRoid>();
  private readonly missileById = new Map<number, ArenaMissile>();
  private readonly ghostOf = new Map<number, ArenaMissile>();
  /** Projectile serial -> the shot as fired (its ammo and packet size decide the hit, whatever the mount loads since). */
  private readonly roundOf = new Map<number, Shot>();
  private readonly onHit = (h: HitRecord): void => this.handleHit(h);
  private readonly onDebris = (h: HitRecord): void => this.handleDebrisHit(h);
  private bodiesDirty = false;
  private liveMissiles = 0;
  private readonly report = new HitReport();
  private readonly sol = new Solution();
  private readonly mun: Munition = { effect: 'kinetic', massKg: 0, speedMps: 0, calibreMm: 0, penetration: 1, fillKg: 0 };
  private readonly cmContacts: Contact[] = [];
  private readonly threatBodies: Body[] = [];
  private readonly threats: IncomingThreat[] = [];
  private readonly tSelf: TacticalSelf = { x: 0, z: 0, vx: 0, vz: 0, rot: 0, speed: 0, armour: [0, 0, 0, 0], fixedRange: 0, turretRange: 0, standoffRange: 0, launcherRange: 0, hasLaunchers: false, fixedReady: false, mobilityKill: false, firepowerKill: false, phase: 0 };
  private readonly tTgt: TacticalTarget = { x: 0, z: 0, vx: 0, vz: 0, size: 1, crippled: false };
  private vx0 = new Float64Array(0); private vy0 = new Float64Array(0);
  /** Per-step hostility cache over this.ships (0 unknown, 1 no, 2 yes). */
  private hostMat = new Uint8Array(0); private hostN = 0;

  constructor(public budgets: ArenaBudgets = DEFAULT_BUDGETS) { }

  // ------------------------------------------------------------ loading

  /** `via` says how the ship arrives from `from`: through the gate that links back (the default when one does) or by the interstellar drive. */
  load(sysId: number, from = -1, via?: 'gate' | 'drive'): void {
    this.det = systemDetail(sysId); this.gates = gatesOf(this.det); this.gateNav = null; this.drive.stop();
    const det = this.det, sys = det.sys;
    this.real = isReal() ? new RealSpace(det as RealDetail) : null;
    if (this.real) this.real.place(galaxyNow()); else updateOrbits(det, P.clock);
    this.rng = new RNG(((sys.seed * 2654435761) ^ Math.floor(P.clock * 60)) >>> 0 || 1);
    this.sim = new SimWorld({ seed: (sys.seed ^ 0x9e3779b9) >>> 0, projectileCapacity: this.budgets.maxProjectiles });
    this.sim.projectiles.canCollide = (owner, target) => this.mayCollide(owner, target);
    this.sim.onHit = this.onHit;
    this.fixed.reset();
    this.ships = []; this.roids = []; this.pickups = []; this.fx = []; this.entities.clear(); this.roidSeq = 0; this.rockPatch = null;
    this.resetCombat(((sys.seed * 2246822519) ^ Math.floor(P.clock * 60) ^ 0x5bd1e995) >>> 0 || 1);
    this.target = null; this.nav = null; this.autopilot = false; this.cruise = false; this.jumping = 0;
    if (!this.real) for (const b of det.bodies) if (b.kind === 'field') this.makeField(b); // real layout: rocks appear around you inside a patch (realRocks)
    const st = stats();
    this.player = this.makeShip(SHIP[P.ship], P.mods, 'player', P.name, null);
    const p = this.player; p.isPlayer = true; p.st = st; p.hull = Math.min(P.hull, st.hullMax); p.shield = st.shieldMax; p.energy = st.ecap;
    this.fit(p, st);
    if (P.pos && from < 0 && this.real) {
      // The save holds an offset from a body (real orbits move bodies while docked): ride with it from here.
      const f = det.bodies.findIndex(b => b.id === P.frame);
      this.real.setFrame(f > 0 ? f : 0); this.real.place(galaxyNow());
      const fb = det.bodies[this.real.frame]; p.x = fb.x + P.pos.x; p.z = fb.z + P.pos.z;
    } else if (P.pos && from < 0) { p.x = P.pos.x; p.z = P.pos.z; }
    else {
      // Arrive on the side of the system facing where we came from: inside the ring of the gate that links back (ISL-145), or at the
      // system's edge past the habitable zone after the interstellar drive. A new game with no origin starts at the edge too.
      const g = galaxy(), star = det.bodies[0];
      const ap = from >= 0 && g[from] ? arrivalPoint(det, g[from], (via ?? (sys.links.includes(from) ? 'gate' : 'drive')) === 'gate')
        : arrivalPoint(det, { x: sys.x + Math.cos(this.rng.range(0, TAU)), y: sys.y + Math.sin(this.rng.range(0, TAU)) }, false);
      p.x = star.x + ap.x; p.z = star.z + ap.z; p.rot = ap.rot; p.vx = Math.cos(p.rot) * st.speed; p.vz = Math.sin(p.rot) * st.speed;
    }
    if (this.real) { this.real.updateFrame(p.x, p.z, this.gateFrame(p.x, p.z)); this.real.place(galaxyNow()); this.shiftAll(-p.x, -p.z); }
    this.spawnWingmen();
    spawnStory(this); // first: required campaign ships must not lose their slots to ambient traffic
    this.populate();
    this.spawnLaw();
    this.spawnMissionTargets();
    this.spawnT = 4; this.ambushT = PATROL.graceS; this.sinceArrival = 0;
    if (from >= 0) { const sec = coverageOf(sys.id), b = bandOf(sec); this.on.toast(`${BAND_LABEL[b]} space: ${coverageText(sec)} patrol coverage`); }
    this.sensors.reset(); this.wrecks = []; this.wreckN = 0; this.navContact = null; this.wp = null; this.senseNow();
    setContactDistance(id => { const o = gatherObjects(this).find(x => x.contactId === id); return o ? Math.hypot(o.x - this.player.x, o.z - this.player.z) : null; });
  }

  /** Mass, thrusters and propellant for a ship, from its stats. */
  private fit(s: SimShip, st: Stats): void {
    const b = s.body;
    b.hullMass = st.mass; b.ammoMass = AMMO_RESERVE + (s.combat?.ammoMass ?? 0); b.reactionMass = tankOf(st); b.thrusters = thrusterFor(st);
    if (s.combat) s.combat.base = { ...b.thrusters };
  }

  /** Fresh combat state for a newly loaded system. */
  private resetCombat(seed: number): void {
    this.crng = new Rng(seed);
    this.cms = new Countermeasures(96);
    this.debris = new DebrisField(this.budgets.maxDebris ?? 80);
    this.missiles = []; this.missileById.clear(); this.ghostOf.clear(); this.roundOf.clear(); this.liveMissiles = 0;
    this.sensorEvents = []; this.combatStats = newCombatStats();
    for (let i = 0; i < this.budgets.maxMissiles; i++) {
      const m = new Missile(DEFAULT_MISSILE, MISSILE_ID_BASE + i, MISSILE_TEAM, -1, 0, 0, 0, 0);
      m.kill();
      const am: ArenaMissile = { m, owner: null, shot: null, ghost: -1, torpedo: false, contacts: [], shipContacts: 0, burn: 0, burnMJ: MIN_BURN_MJ };
      this.missiles.push(am); this.missileById.set(m.body.id, am);
    }
  }

  private get shotRate(): number { return this.budgets.mergeBursts ? MAX_SHOT_RATE_LOW : MAX_SHOT_RATE; }

  /** Combat state from a ship's hull and mounts. */
  private equip(s: SimShip, mounts: MountDef[], o: ShipCombatOptions = {}): void {
    s.combat = buildShipCombat(s.def, s.mods, s.st, mounts, { maxShotRate: this.shotRate, ...o });
    s.weapons = s.combat.mounts.map((cm, i) => {
      cm.legacyIndex = i;
      const look = cm.def.legacy ?? (cm.role === 'beam' ? MODULE.beam1.w! : FAMILIES[cm.def.visual] ?? FAMILIES[0]);
      return { m: { id: cm.def.weapon.id, name: cm.def.weapon.name }, w: look, cd: this.rng.next(), beamOn: false, beamLen: 0, beamDir: 0 };
    });
    s.body.ammoMass = AMMO_RESERVE + s.combat.ammoMass;
    s.combat.base = s.body.thrusters ? { ...s.body.thrusters } : null;
  }

  private makeField(b: SysBody, cx = 0, cz = 0): void {
    const r = new RNG(b.seed);
    const gone = P.depleted[b.id] || 0;
    const n = Math.max(4, 24 - gone);
    for (let i = 0; i < n; i++) {
      const a = r.range(0, TAU), d = r.range(170, 900), rad = r.range(10, 34);
      const id = ROID_ID_BASE + this.roidSeq++;
      const body = new Body({ id, radius: rad, hullMass: 1e7 });
      const o: SimRoid = { id, x: 0, z: 0, ox: cx + Math.cos(a) * d, oz: cz + Math.sin(a) * d, field: b, r: rad, hp: rad * 9, type: b.sub, acc: 0, spin: r.range(-0.4, 0.4), dead: false, body };
      o.x = body.x = body.px = b.x + o.ox; o.z = body.y = body.py = b.z + o.oz;
      this.roids.push(o); this.entities.set(id, o); this.sim.addBody(body);
    }
  }

  /** Create a ship. Weapons come from its modules (bridged to weapon records) unless `mounts` lists them explicitly. */
  makeShip(def: ShipDef, mods: string[], faction: string, name: string, ai: AI | null, mounts?: MountDef[], o: ShipCombatOptions = {}): SimShip {
    const st = computeStats(def, mods);
    const radius = shipLength(def) * 0.5;
    // +1 so a 2 gu projectile meets the hull 3 gu out, as the old point test did.
    const body = new Body({ id: this.nextId, radius: radius + 1 });
    const s = new SimShip(this.nextId++, def, mods, st, faction, name, ai, radius, body);
    this.fit(s, st);
    this.equip(s, mounts ?? mountsForModules(mods), o);
    this.ships.push(s); this.entities.set(s.id, s); this.sim.addBody(body);
    return s;
  }

  /** Rebuild the player's ship after buying a hull or changing modules. Position and heading are kept. */
  refit(): void {
    const p = this.player, keep = { x: p.x, z: p.z, rot: p.rot }, preset = p.combat.preset;
    this.removeShip(p);
    const n = this.makeShip(SHIP[P.ship], P.mods, 'player', P.name, null);
    this.player = n; n.isPlayer = true; n.st = stats(); Object.assign(n, keep); this.crewEff = 1;
    this.fit(n, n.st); n.combat.preset = preset;
    n.hull = Math.min(P.hull, n.st.hullMax); n.shield = n.st.shieldMax; n.energy = n.st.ecap;
  }

  /** Refill the player's reaction mass, magazines and countermeasures (docking, jumping). */
  refuel(): void {
    const p = this.player;
    p.body.reactionMass = tankOf(p.st);
    const r = rearm(p.combat.mounts); if (r.paid || r.msg.includes('afford')) this.on.toast(r.msg);
  }

  // ------------------------------------------------------------ fire control (player and AI alike)

  /** Fire-control preset of the player's ship (A5: one-tap Defensive / Balanced / Alpha strike). */
  get preset(): FirePreset { return this.player.combat.preset; }
  set preset(p: FirePreset) { if (FIRE_PRESETS.includes(p)) this.player.combat.preset = p; }

  /**
   * Load another ammo type on mount `i` of ship `s`. Refused (false) when it does not fit; costs AMMO_SWAP_S of
   * fire. Players and AI use this same call.
   */
  setAmmo(s: SimShip, i: number, ammo: AmmoRecord): boolean {
    const m = s.combat.mounts[i];
    if (!m || m.ammo === ammo || !fits(m.def.weapon, ammo)) return false;
    m.load(ammo, s.combat.maxShotRate);
    m.cooldown = Math.max(m.cooldown, AMMO_SWAP_S);
    if (s.combat.pd && m.role === 'pd') {
      const k = s.combat.pdMounts.indexOf(m), pm = s.combat.pd.mounts[k];
      if (pm) Object.assign(pm.spec, { rate: m.shotRate, muzzleSpeed: m.spec.muzzleSpeed, range: m.range, tracker: m.tracker.spec });
    }
    return true;
  }

  /**
   * Spawn a warship with an explicit weapon fit (scripted engagements, story fleets): same hull rules and combat
   * systems as any other ship. It joins as a patrol of `faction`.
   */
  spawnCombatant(o: { def: ShipDef; faction: string; x: number; z: number; rot?: number; vx?: number; vz?: number; mounts: MountDef[]; name?: string; mods?: string[];
    armour?: ArmourSpec; countermeasures?: Partial<Record<CountermeasureKind, number>>; jam?: number; role?: AIRole }): SimShip {
    const ai: AI = { role: o.role ?? 'patrol', state: 'travel', tgt: null, dest: null, think: 0, leaveA: 0 };
    const s = this.makeShip(o.def, o.mods ?? [], o.faction, o.name ?? `${FACTION[o.faction]?.short ?? o.faction} ${o.def.name}`, ai, o.mounts,
      { armour: o.armour, countermeasures: o.countermeasures, jam: o.jam });
    s.x = o.x; s.z = o.z; s.rot = o.rot ?? 0; s.vx = o.vx ?? 0; s.vz = o.vz ?? 0;
    s.hunt = true;
    return s;
  }
  /** Delta-v left in the tank (gu/s). */
  deltaV(s: SimShip = this.player): number { return bodyDeltaV(s.body); }
  deltaVFull(s: SimShip = this.player): number { const b = s.body; return deltaV(b.dryMass, tankOf(s.st), b.thrusters?.exhaustVelocity ?? 0) || 1; }

  private removeShip(s: SimShip): void { s.dead = true; s.body.alive = false; this.entities.delete(s.id); this.ships = this.ships.filter(x => x !== s); this.bodiesDirty = true; }

  jumpLimit(): number { return this.real ? this.real.jumpLimit() : jumpLimitFor(this.det.sys.star.radius); }
  /** Distance from the primary star (gu). The legacy layout keeps the star at the origin; the real one moves it with the frame. */
  starDist(x: number, z: number): number { const s = this.det.bodies[0]; return Math.hypot(x - s.x, z - s.z); }

  // ------------------------------------------------------------ gates and the interstellar drive (ISL-145)

  /** Where a gate stands in the arena now (it keeps its place relative to the star, which the real layout's frame moves). */
  gatePos(g: SysGate): { x: number; z: number } { const s = this.det.bodies[0]; return { x: s.x + g.ox, z: s.z + g.oz }; }
  /** The gate that leads to system `to`, if this system links to it. */
  gateTo(to: number): SysGate | null { return this.gates.find(g => g.to === to) ?? null; }
  /** A body the autopilot can fly to: the gate's centre (radius 0, so it flies on into the capture range rather than stopping short). */
  gateBody(g: SysGate): SysBody {
    const b = this.gateNav?.id === g.id ? this.gateNav : (this.gateNav = { id: g.id, idx: -1, sysId: this.det.sys.id, kind: 'planet', sub: 'gate', name: g.name, parent: -1, orbitR: 0, a0: g.bearing, w: 0, radius: 0,
      x: 0, z: 0, sites: [], faction: 'none', seed: 0, color: 0x9fd8ff, res: {}, grav: 0, hot: false, ring: false, desc: '' });
    const at = this.gatePos(g); b.x = at.x; b.z = at.z; return b;
  }
  /** True while the ship is in the drive bubble (a flown supercruise under way, ISL-145). */
  inTransit(): boolean { return !!P.trip && P.trip.mode === 'supercruise'; }
  /** The zone of space the ship is in (interstellar.ts), for the drive's quote. */
  zoneAt(x: number, z: number): Zone { return this.real ? this.real.zoneAt(x, z) : this.starDist(x, z) > this.jumpLimit() ? 'oort' : 'planetary'; }
  driveCtx(): DriveCtx {
    const p = this.player, s = this.det.bodies[0];
    return { det: P.deep ? null : this.det, bodies: this.det.bodies, x: p.x, z: p.z, rot: p.rot, star: { x: s.x, z: s.z }, thermal: p.combat.thermal, zone: P.deep ? 'interstellar' : this.zoneAt(p.x, p.z) };
  }
  /** The pilot's DRIVE command: start (or cancel) the spool toward the drive target. Returns the message to show. */
  engageDrive(): string {
    const r = this.drive.engage(this.driveCtx());
    if (r.ok) { this.autopilot = false; this.cruise = false; this.real?.stop(); bus.emit('jumpStart', {}); }
    return r.msg;
  }
  /** Passes into a gate the ship has flown into: the gate opens and the jump runs as before (fuel at the far side). */
  private enterGate(g: SysGate): void {
    if (P.fuel < this.jumpCost()) { if (P.clock - this.gateToast > 4) { this.gateToast = P.clock; this.on.toast(`Not enough fuel to pass the ${g.name}`); } return; }
    bus.emit('jumpStart', {}); this.jumpWasEngaged = false;
    this.jumpTo = g.to; this.jumping = JUMPGATE.openS; this.autopilot = false; this.cruise = false; this.real?.stop(); this.drive.stop();
    this.on.toast(`Entering the ${g.name}`);
  }
  /** The frame to hold at (x, z): the star (body 0, which the gates stand on) within GATE_FRAME_GU of a gate, else -1 (the nearest body). */
  private gateFrame(x: number, z: number): number {
    for (const g of this.gates) { const at = this.gatePos(g); if ((at.x - x) ** 2 + (at.z - z) ** 2 < GATE_FRAME_GU * GATE_FRAME_GU) return 0; }
    return -1;
  }
  /** The gate whose capture range holds (x, z), if any. */
  private gateAt(x: number, z: number): SysGate | null {
    for (const g of this.gates) { const at = this.gatePos(g); if ((at.x - x) ** 2 + (at.z - z) ** 2 < GATE_CAPTURE_GU * GATE_CAPTURE_GU) return g; }
    return null;
  }

  // ------------------------------------------------------------ NPC population

  spawn(role: AIRole, faction: string, x: number, z: number, hull?: ShipDef): SimShip {
    const sys = this.det.sys;
    const grade = role === 'pirate' ? this.pirateGrade() : null;
    const def = hull || pickHull(faction, role, grade ? grade.maxSize : 3, shipValue(), this.rng, grade?.maxCost);
    // Ambient and ambush pirates are graded against the player's fit; scripted hulls keep the band's old tier.
    const tier = !grade ? sys.tech : hull ? Math.max(1, Math.ceil((1 - coverageOf(sys.id)) * 3)) : grade.tier;
    const mods = autoFit(def, Math.max(1, Math.min(3, tier)), this.rng.int(1, 1e9), { gunsOnly: !!grade && !hull && grade.tier <= 1 });
    const armour = grade && !hull ? this.gradedArmour(def, mods, grade.tier) : undefined;
    const f = FACTION[faction];
    const shown = grade && !hull ? { ...def, hull: Math.round(def.hull * (PATROL.hullScale[tier - 1] ?? 1)) } : def; // graded pirates: structure scales with the tier
    const s = this.makeShip(shown, mods, faction, `${f.short} ${def.name}`, { role, state: 'travel', tgt: null, dest: null, think: this.rng.next(), leaveA: this.rng.range(0, TAU) }, undefined, { armour });
    s.x = x; s.z = z; s.rot = this.rng.range(0, TAU);
    if (f.pirate) s.bounty = Math.round(def.cost * 0.04 + 300);
    this.pickDest(s);
    return s;
  }

  /** Hull size, module tier, cost ceiling and group size pirates here may have: the band's cap, scaled to what the player flies. */
  private pirateGrade(): PirateGrade {
    return pirateGrade(combatStrength(SHIP[P.ship], P.mods), BAND_INDEX[bandOf(coverageOf(this.det.sys.id))]);
  }
  /** Plating of a graded pirate: thinner (and plain steel at tier 1) the weaker the player's ship, so a starter's guns can hurt it. */
  private gradedArmour(def: ShipDef, mods: string[], tier: number): ArmourSpec {
    const a = armourFor(def, mods, computeStats(def, mods)), k = PATROL.armourScale[tier - 1] ?? 1;
    const t = a.thicknessMm as readonly number[];
    return { ...a, slopeDeg: tier <= 1 ? 0 : a.slopeDeg, material: tier <= 1 ? 'steel' : a.material, thicknessMm: [t[0] * k, t[1] * k, t[2] * k, t[3] * k] };
  }
  /** Pushes a spawn point out of weapons range of the player's arrival point (nothing hostile is pre-placed on top of you). */
  private clearOfArrival(x: number, z: number): [number, number] {
    const p = this.player, R = PATROL.arrivalClearance; let dx = x - p.x, dz = z - p.z; const d = Math.hypot(dx, dz);
    if (d >= R) return [x, z];
    if (d < 1) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
    return [p.x + dx * R, p.z + dz * R];
  }

  private pickDest(s: SimShip): void {
    const ai = s.ai!;
    ai.dest = pickDestination(ai.role, this.real ? this.localBodies(s.x, s.z) : this.det.bodies, this.rng);
    ai.state = ai.dest ? 'travel' : 'leave';
  }

  /** Real layout: the bodies within LOCAL_GU of (x, z), where traffic spawns and travels (the rest is a cruise away). */
  private localBodies(x: number, z: number): SysBody[] {
    return this.det.bodies.filter(b => b.kind !== 'star' && Math.hypot(b.x - x, b.z - z) - b.radius < LOCAL_GU);
  }
  /** Real layout: a point around the player, as if dropping out of cruise nearby (gu). */
  private aroundPlayer(lo: number, hi: number): [number, number] {
    const p = this.player, a = this.rng.range(0, TAU), d = this.rng.range(lo, hi);
    return [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d];
  }

  private populate(): void {
    const sys = this.det.sys; const r = this.rng; const f = trafficFaction(sys.id);
    const local = this.real ? this.localBodies(this.player.x, this.player.z) : null;
    const bodies = local ?? this.det.bodies.filter(b => b.kind !== 'star');
    // Real layout: just off a body's surface, or around the player in open space.
    const near = (b: SysBody | undefined): [number, number] => {
      if (!this.real) return [b!.x + r.range(-1500, 1500), b!.z + r.range(-1500, 1500)];
      if (!b) return this.aroundPlayer(2500, 8000);
      const a = r.range(0, TAU), d = b.radius + r.range(200, 1500); return [b.x + Math.cos(a) * d, b.z + Math.sin(a) * d];
    };
    const room = () => this.ships.length < this.budgets.maxShips;
    const spawn = (role: AIRole, fac: string, x: number, z: number) => { if (room()) this.spawn(role, fac, x, z); };
    const pirateSys = !!FACTION[f]?.pirate;
    if (f !== 'none' && !pirateSys) {
      const nT = Math.max(1, Math.round((3 + sys.tech + (sys.capital ? 4 : 0)) * (isScaled(galaxySize()) ? 0.4 + 1.2 * sectorTraffic(moodSector(sys.id), gameDay()) : 1)));
      for (let i = 0; i < nT; i++) { const [x, z] = near(r.pick(bodies)); spawn('trader', r.chance(0.7) ? f : r.pick(['independent', 'combine', 'drift']), x, z); }
      const nP = Math.round(sys.tech * 0.6 + (sys.capital ? 3 : 0) + (coverageOf(sys.id) < PATROL.extraPatrolBelow ? 1 : 0));
      for (let i = 0; i < nP; i++) { const [x, z] = near(r.pick(bodies)); spawn('patrol', f, x, z); }
      const fields = bodies.filter(b => b.kind === 'field' && !this.real);
      for (let i = 0; i < Math.min(3, fields.length); i++) { const [x, z] = near(r.pick(fields)); spawn('miner', r.chance(0.5) ? f : 'drift', x, z); }
    }
    const mean = preplacedMeanOf(sys.id), sec = coverageOf(sys.id);
    const nPir = pirateSys ? r.int(5, 8) : Math.floor(mean) + (r.chance(mean - Math.floor(mean)) ? 1 : 0);
    const pf = pirateSys ? f : sec < PATROL.ashenPreplacedBelow && r.chance(0.3) ? 'ashen' : 'redwake';
    for (let i = 0; i < nPir; i++) { const [nx, nz] = near(r.pick(bodies)); const [x, z] = this.clearOfArrival(nx, nz); spawn('pirate', pf, x, z); }
    // Border wars: enemy raiders show up next to hostile territory.
    const g = galaxy(); const fe = FACTION[f];
    if (fe && !fe.pirate) for (const l of sys.links) { const of = trafficFaction(l); if (fe.enemies.includes(of) && !FACTION[of].pirate && r.chance(0.6)) { for (let i = 0; i < r.int(1, 3); i++) { const [x, z] = near(r.pick(bodies)); spawn('patrol', of, x, z); } } }
  }

  /** Police and bounty hunters the law module asks for in this system (8.5); hunters go straight for the player. */
  private spawnLaw(): void {
    const p = this.player;
    for (const g of lawSpawns(this.det.sys.id, this.rng)) for (let i = 0; i < g.count; i++) {
      if (this.ships.length >= this.budgets.maxShips) return;
      const a = this.rng.range(0, TAU), d = g.hunting ? 2600 : 3200;
      const hull = pickHull(g.faction, 'patrol', g.maxSize, shipValue(), this.rng);
      const s = this.spawn('patrol', g.faction, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, hull);
      s.law = true; s.name = `${g.role === 'hunter' ? 'Bounty hunter' : 'Police'} ${hull.name}`;
      if (g.hunting) { s.angry = true; s.hunt = true; s.ai!.tgt = p; s.ai!.state = 'attack'; }
    }
  }
  /** The player ran a checkpoint: police from `faction` drop in and hunt them. */
  summonPolice(faction: string, count = 2): void {
    const p = this.player;
    for (let i = 0; i < count && this.ships.length < this.budgets.maxShips; i++) {
      const a = this.rng.range(0, TAU);
      const s = this.spawn('patrol', faction, p.x + Math.cos(a) * 1800, p.z + Math.sin(a) * 1800, pickHull(faction, 'patrol', 2, shipValue(), this.rng));
      s.law = true; s.angry = true; s.hunt = true; s.ai!.tgt = p; s.ai!.state = 'attack'; s.name = `Police ${s.def.name}`;
    }
  }

  private spawnMissionTargets(): void {
    for (const m of P.missions) {
      // ISL-144: a generated contract's current step. Kill steps spawn the target; any step may bring escorts (ambush, rival, gunboat).
      const gs = m.type === 'gen' && !m.done && m.deadline >= gameDay() ? m.gen?.steps[m.gen.at] : undefined;
      if (gs && gs.sys === P.sys) {
        const spots = this.det.bodies.filter(x => x.kind !== 'star' && (!this.real || x.kind !== 'field'));
        for (let i = 0; i < (gs.escorts ?? 0) && spots.length; i++) {
          const b = this.rng.pick(spots), off = (this.real ? b.radius + 900 : 900) + i * 120;
          const e = this.spawn('pirate', 'redwake', b.x + off, b.z - off, pickHull('redwake', 'pirate', 2, shipValue(), this.rng)); e.name = `${m.gen!.patron}'s ambush`;
        }
        if (gs.k === 'kill' && spots.length) {
          const b = this.rng.pick(spots), off = this.real ? b.radius + 900 : 900;
          const s = this.spawn('pirate', 'redwake', b.x + off, b.z + off, SHIP[gs.ship!]);
          s.missionId = m.id; s.bounty = 0; s.hull *= 1.3; s.name = gs.target!;
        }
        continue;
      }
      if (m.type !== 'bounty' || m.done || m.destSys !== P.sys || m.deadline < gameDay()) continue;
      const b = this.rng.pick(this.det.bodies.filter(x => x.kind !== 'star' && (!this.real || x.kind !== 'field')));
      const off = this.real ? b.radius + 900 : 900;
      const s = this.spawn('pirate', 'redwake', b.x + off, b.z + off, SHIP[m.targetShip!]);
      s.missionId = m.id; s.bounty = 0; s.hull *= 1.3;
      s.name = m.targetName!;
    }
  }

  // ------------------------------------------------------------ relations

  hostile(a: SimShip, b: SimShip): boolean { return isHostile(a, b); }

  private beginHostility(): void {
    const n = this.ships.length;
    for (let i = 0; i < n; i++) this.ships[i].slot = i;
    if (this.hostMat.length < n * n) this.hostMat = new Uint8Array(n * n * 2); else this.hostMat.fill(0, 0, n * n);
    this.hostN = n;
  }
  /** isHostile, cached for the step (hot paths: point defence, seekers, sensors). */
  private hostileFast(a: SimShip, b: SimShip): boolean {
    const n = this.hostN, i = a.slot, j = b.slot;
    if (i < 0 || j < 0 || i >= n || j >= n || this.ships[i] !== a || this.ships[j] !== b) return isHostile(a, b);
    const k = i * n + j;
    let v = this.hostMat[k];
    if (!v) { v = isHostile(a, b) ? 2 : 1; this.hostMat[k] = v; }
    return v === 2;
  }
  hostileNear(range: number): SimShip | null {
    const p = this.player; let best: SimShip | null = null, bd = range * range;
    for (const s of this.ships) { if (s === p || s.dead || !this.hostile(p, s)) continue; const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2; if (d < bd) { bd = d; best = s; } }
    return best;
  }

  /** Projectile filter: asteroids stop everything; ships only stop shots from owners allowed to hurt them. */
  private mayCollide(owner: number, target: Body): boolean {
    if (owner === GHOST_OWNER) return false;
    const mis = this.missileById.get(target.id);
    if (mis) {
      // Point defence (and any gun) may shoot ordnance aimed at it or fired by an enemy, never its own side's.
      const o = this.entities.get(owner);
      if (!(o instanceof SimShip) || !mis.m.alive || mis.owner === o) return false;
      return mis.m.designated === o.id || mis.m.locked === o.id || (!!mis.owner && this.hostileFast(o, mis.owner));
    }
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
    if (this.inTransit()) {
      // In the drive bubble (ISL-145): the system left behind stands still; the ship flies the bubble while the trip runs on the galaxy clock.
      P.clock += dt; if (!this.inBubble) { this.inBubble = true; this.bubble.reset(this.player.rot); }
      this.bubble.step(this.input, dt); this.context = { label: '', kind: '' };
      if (++this.stepNo % 6 === 0) this.emitFlightState();
      return;
    }
    this.inBubble = false;
    P.clock += dt;
    overlayHoldings(this.det); // a claim or a module change while in the system (ISL-120 station bodies); a no-op otherwise
    if (this.real) this.placeReal(); else updateOrbits(this.det, P.clock);
    this.sensors.step(dt);
    if (this.sim.tick % SENSE_TICKS === 0) this.senseNow();
    this.beginHostility();
    if (this.sim.tick % SENSOR_INTERVAL === 0) this.sensorSweep();
    this.refreshContacts();
    this.updatePlayer(dt);
    for (const s of this.ships) if (!s.isPlayer && !s.dead) { if (s.wing) this.updateWing(s, dt); else if (s.ai) this.updateAI(s, dt); }
    for (const s of this.ships) if (!s.dead) { this.govern(s, dt); this.shipSystems(s, dt); }
    this.updateRoids(dt);
    this.guideMissiles(dt);
    const n = this.ships.length;
    if (this.vx0.length < n) { this.vx0 = new Float64Array(n * 2); this.vy0 = new Float64Array(n * 2); }
    for (let i = 0; i < n; i++) { this.vx0[i] = this.ships[i].vx; this.vy0[i] = this.ships[i].vz; }
    this.sim.step(dt);
    if (this.real) this.afterPhysicsReal();
    this.afterPhysics(dt);
    this.updatePickups(dt);
    for (const s of this.ships) if (s.dead) { s.body.alive = false; this.entities.delete(s.id); }
    this.ships = this.ships.filter(s => !s.dead);
    if (this.bodiesDirty || this.ships.length + this.roids.length + this.liveMissiles < this.sim.bodies.length) this.pruneBodies();
    if (this.target && (this.target as { dead: boolean }).dead) this.target = null;
    if (this.ambient) this.spawnTick(dt);
    if (this.sim.tick % STORY_TICKS === 0) storyStep(this);
    boardingStep(this, dt); // docking clamp (design 8.2, arenaBoarding.ts)
    this.updateContext();
    if (this.real) { const sp = this.real.savePos(this.player.x, this.player.z); P.pos = sp.pos; P.frame = sp.frame; }
    else if (P.pos) { P.pos.x = this.player.x; P.pos.z = this.player.z; } else P.pos = { x: this.player.x, z: this.player.z };
    if (godMode()) { this.player.hull = this.player.st.hullMax; this.player.shield = this.player.st.shieldMax; }
    if (infiniteFuel()) P.fuel = this.player.st.fuelMax;
    P.hull = this.player.hull;
    for (const s of this.ships) if (s.wing) { const w = findWing(s.wing.id); if (w && !s.dead) w.hull = Math.max(1, s.hull); }
    if (++this.stepNo % 6 === 0) this.emitFlightState();
    if (this.cruise !== this.lastCruise) { this.lastCruise = this.cruise; bus.emit('cruiseChanged', { on: this.cruise }); }
  }

  // ------------------------------------------------------------ real layout (ISL-63, arenaReal.ts)

  /** Bodies to galaxy time, then NPCs ride with the body they are nearest (a station's traffic keeps up with its orbit). */
  private placeReal(): void {
    const rs = this.real!; rs.place(galaxyNow());
    if (this.nav && this.nav === this.navPt) this.placeNavPoint();
    const reassign = this.sim.tick % 60 === 0;
    for (const s of this.ships) {
      if (s.isPlayer || s.wing || s.dead) continue;
      if (s.ref < 0 || reassign) s.ref = rs.nearest(s.x, s.z);
      const [dx, dz] = rs.moved(s.ref); if (!dx && !dz) continue;
      const b = s.body; b.x += dx; b.px += dx; b.y += dz; b.py += dz;
    }
  }

  /** After physics: the cruise move, the frame, the floating origin, traffic that cruised off, and belt rocks. */
  private afterPhysicsReal(): void {
    const rs = this.real!, p = this.player;
    if (this.cruiseMove) {
      const [dx, dz] = this.cruiseMove; this.cruiseMove = null;
      const b = p.body; b.x = b.px + dx; b.y = b.py + dz;
      // Formation wingmen cruise with you.
      for (const s of this.ships) if (s.wing && s !== p && !s.dead) { const w = s.body; w.x += dx; w.px += dx; w.y += dz; w.py += dz; s.wing.hx += dx; s.wing.hz += dz; }
    }
    // ISL-147: stations and wrecks in the flight plane are solid; everything else is passed over or under (layers.ts).
    collideStructures(this.det.bodies, this.ships);
    rs.updateFrame(p.x, p.z, this.gateFrame(p.x, p.z));
    if (p.x * p.x + p.z * p.z > REBASE_GU * REBASE_GU) this.shiftAll(-p.x, -p.z);
    for (const s of this.ships) {
      if (s.isPlayer || s.wing || s.dead || s.story || s.missionId || (s.law && s.hunt)) continue;
      const d2 = (s.x - p.x) ** 2 + (s.z - p.z) ** 2;
      if (d2 > DESPAWN_GU * DESPAWN_GU) { s.dead = true; this.bodiesDirty = true; }
      else if (s.ai?.state === 'leave' && d2 > 6000 * 6000) { this.flash(s.x, s.z, 0x9fd0ff, 160); s.dead = true; this.bodiesDirty = true; }
    }
    this.realRocks();
  }

  /**
   * Floating origin: moves every arena position by (dx, dz) (bodies, ships, rocks, shots, debris, countermeasures,
   * pickups, effects, wingman holds), so nothing the renderer or the spatial hash touches strays far from (0, 0).
   */
  shiftAll(dx: number, dz: number): void {
    this.real?.shift(dx, dz);
    for (const b of this.sim.bodies) { b.x += dx; b.px += dx; b.y += dz; b.py += dz; }
    for (const a of this.missiles) if (!a.m.alive) { const b = a.m.body; b.x += dx; b.px += dx; b.y += dz; b.py += dz; }
    for (const pool of [this.sim.projectiles, this.debris.pool]) for (let i = 0; i < pool.count; i++) { pool.x[i] += dx; pool.px[i] += dx; pool.y[i] += dz; pool.py[i] += dz; }
    for (let i = 0; i < this.cms.count; i++) { this.cms.x[i] += dx; this.cms.y[i] += dz; }
    for (const o of this.roids) { o.x += dx; o.z += dz; }
    for (const k of this.pickups) { k.x += dx; k.z += dz; }
    for (const f of this.fx) { f.x += dx; f.z += dz; }
    for (const s of this.ships) if (s.wing) { s.wing.hx += dx; s.wing.hz += dz; }
    this.sensors.shift(dx, dz); // first: a track may hold a wreck object itself, and copies it before the wrecks move
    for (const w of this.wrecks) { w.x += dx; w.z += dz; }
    if (this.wp) { this.wp.x += dx; this.wp.z += dz; }
    if (this.navPt) { this.navPt.x += dx; this.navPt.z += dz; }
  }

  /** Mineable rocks of a belt's dense patch spawn around you while you are inside it, and go when you leave. */
  private rockPatch: SysBody | null = null; private rockX = 0; private rockZ = 0;
  private realRocks(): void {
    const p = this.player;
    let inside: SysBody | null = null;
    for (const b of this.det.bodies) if (b.kind === 'field' && surfaceGu(b as RealGameBody, p.x, p.z) < 0) { inside = b; break; }
    const far = (p.x - this.rockX) ** 2 + (p.z - this.rockZ) ** 2 > 8000 * 8000;
    if (inside === this.rockPatch && !(inside && far)) return;
    for (const o of this.roids) { o.dead = true; o.body.alive = false; this.entities.delete(o.id); }
    this.roids = []; this.bodiesDirty = true; this.rockPatch = inside;
    if (!inside) return;
    // Centre the cluster a little ahead of the ship, offsets relative to the patch so the rocks ride with it.
    const ax = p.x + Math.cos(p.rot) * 400, az = p.z + Math.sin(p.rot) * 400;
    this.rockX = ax; this.rockZ = az;
    this.makeField(inside, ax - inside.x, az - inside.z);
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
    const star = this.det.bodies[0], sd = this.starDist(p.x, p.z);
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
    for (const s of this.ships) {
      mix(s.id); mix(s.hull); mix(s.shield); mix(s.energy);
      const c = s.combat;
      mix(c.thermal.heat); mix(c.crew.fatigue); mix(c.cm.chaff + c.cm.flare * 7 + c.cm.decoy * 49);
      for (let f = 0; f < 4; f++) mix(c.hull.armour.mm[f]);
      for (const k of c.hull.components) mix(k.hp);
      for (const m of c.mounts) { mix(Number.isFinite(m.rounds) ? m.rounds : -1); mix(m.heat.heat); }
    }
    for (const a of this.missiles) if (a.m.alive) { mix(a.m.body.x); mix(a.m.body.y); mix(a.m.locked); mix(a.m.body.reactionMass); }
    mix(this.debris.count); mix(this.cms.count); mix(this.crng.getState());
    mix(this.roids.length); mix(this.pickups.length); mix(P.clock);
    return this.sim.snapshotHash() + h.toString(16).padStart(8, '0');
  }

  private spawnTick(dt: number): void {
    const sys = this.det.sys, r = this.rng, p = this.player, tf = trafficFaction(sys.id);
    this.spawnT -= dt; this.sinceArrival += dt;
    if (this.spawnT <= 0) {
      this.spawnT = r.range(10, 22);
      const cap = Math.min(this.budgets.maxShips, tf === 'none' ? 3 : 10 + sys.tech * 2);
      if (this.ships.length < cap && tf !== 'none') {
        const a = r.range(0, TAU), d = this.jumpLimit() + r.range(0, 3000);
        const pir = !!FACTION[tf].pirate;
        const role = pir ? 'pirate' : r.chance(0.65) ? 'trader' : r.chance(0.6) ? 'patrol' : 'miner';
        const [bx, bz] = this.real ? this.aroundPlayer(5000, 9000) : [Math.cos(a) * d, Math.sin(a) * d];
        const [sx, sz] = role === 'pirate' && this.sinceArrival < PATROL.graceS ? this.clearOfArrival(bx, bz) : [bx, bz];
        const s = this.spawn(role, pir || r.chance(0.75) ? tf : 'independent', sx, sz);
        this.flash(s.x, s.z, 0x9fd0ff, 120);
      }
    }
    this.ambushT -= dt;
    if (this.ambushT <= 0) {
      this.ambushT = r.range(35, 80);
      const lawNear = this.det.bodies.some(b => b.kind === 'station' && b.sub !== 'pirate' && (b.x - p.x) ** 2 + (b.z - p.z) ** 2 < 3000 ** 2);
      if (!lawNear && !this.hostileNear(4000) && r.chance(ambushChanceOf(sys.id)) && rep('redwake') < 25) {
        const g = this.pirateGrade(), n = r.int(g.groupMin, g.group); const a = r.range(0, TAU);
        const f = tf === 'ashen' || (coverageOf(sys.id) < PATROL.ashenBelow && r.chance(0.2)) ? 'ashen' : 'redwake';
        for (let i = 0; i < n; i++) { if (this.ships.length >= this.budgets.maxShips) break; const s = this.spawn('pirate', f, p.x + Math.cos(a + i * 0.3) * PATROL.ambushRange, p.z + Math.sin(a + i * 0.3) * PATROL.ambushRange); this.flash(s.x, s.z, 0xff8080, 120); }
        nudgeCoverage(sys.id, PATROL.drift.piracyLoss);
        this.on.toast('Contacts dropping out of cruise nearby');
      }
    }
  }

  // ------------------------------------------------------------ flight control

  private maxSpeed(s: SimShip): number { return s.st.speed * (1 + s.cruiseF * CRUISE_MULT * (1 + s.st.cruise)); }

  /** Rotate toward an angular rate using RCS torque (the sim's `turn` axis), within the available torque. */
  private spin(s: SimShip, wantW: number, dt: number): void {
    const b = s.body, t = b.thrusters!; const torqueMax = t.rcs * b.radius;
    // RCS shot away: no torque to command (and 0/0 would feed NaN into the body, breaking determinism hashes).
    if (!(torqueMax > 0)) { b.input.turn = 0; return; }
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
    // A full magazine makes the ship heavier (A2); the reserve covers energy weapons' recycled mass.
    s.body.ammoMass = AMMO_RESERVE + s.combat.ammoMass;
  }

  /** Turn toward joystick/keys. Returns true when roughly facing the requested heading. */
  private turnToInput(p: SimShip, dt: number, k: number): boolean {
    const inp = this.input; const rate = p.st.turn * k;
    if (inp.left || inp.right) {
      const d = (inp.right ? 1 : 0) - (inp.left ? 1 : 0); this.spin(p, d * rate, dt);
      p.bank += (d * 0.5 - p.bank) * 0.1; return true;
    }
    if (inp.jmag > 0.15) return Math.abs(this.turnTo(p, Math.atan2(inp.jy, inp.jx), rate, dt)) < 0.9;
    // Face-target assist (ISL-71): with no stick or key turn input, bring the nose to the lead point at the ship's own turn rate.
    const t = inp.face && this.target && isShip(this.target) && !this.target.dead ? this.target : null;
    if (t) { const lp = this.leadPoint() ?? t; return Math.abs(this.turnTo(p, Math.atan2(lp.z - p.z, lp.x - p.x), rate, dt)) < 0.9; }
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
    const star = this.det.bodies[0]; const sd = this.starDist(p.x, p.z);
    if (sd < star.radius * 1.5) {
      const dmg = (1 - sd / (star.radius * 1.5)) * 60 * starOf(this.det.sys).heat * (st.heat ? 0.25 / st.heat : 1) * dt;
      this.damage(p, dmg, null, null);
      if (P.clock - this.heatToast > 4) { this.heatToast = P.clock; this.on.toast('Hull temperature critical: too close to the star'); }
    }
    if (this.jumping > 0) { this.updateJump(dt); return; }
    if (this.drive.spooling) { const ev = this.drive.step(this.driveCtx(), dt); if (ev) this.on.toast(ev.msg); if (ev?.event === 'engaged') return; }
    else { const g = this.gateAt(p.x, p.z); if (g) { this.enterGate(g); if (this.jumping > 0) return; } }
    if (this.nav && this.nav === this.gateNav) { const g = this.gates.find(q => q.id === this.nav!.id); if (g) this.gateBody(g); }

    const manual = inp.jmag > 0.15 || inp.left || inp.right || inp.up;
    if (manual && this.autopilot) { this.autopilot = false; }
    if (this.real) {
      // Real layout: the D2 cruise drive (arenaReal.ts) carries the ship between bodies; no guns while it does.
      if (this.realCruise(p, dt)) { this.fireWeapons(p, false, false, null, dt); return; }
    } else {
      // cruise drive
      if (this.cruise) {
        const h = this.hostileNear(2200);
        if (h) { this.cruise = false; this.on.toast('Cruise disrupted: hostile contact'); }
        else if (!this.autopilot) for (const bd of this.det.bodies) if ((bd.x - p.x) ** 2 + (bd.z - p.z) ** 2 < (bd.radius + 500) ** 2 && p.cruiseF > 0.3) { this.cruise = false; this.on.toast(`Cruise disengaged near ${bd.name}`); break; }
      }
      p.cruiseF = clamp(p.cruiseF + (this.cruise ? 0.45 : -2.2) * dt, 0, 1);
    }
    const maxNow = this.maxSpeed(p);

    if (this.autopilot && this.nav) {
      const n = this.nav;
      const stopR = n.kind === 'star' ? n.radius * 1.9 : this.real ? (n.kind === 'field' ? n.radius * 0.9 : n.radius + 90) : n.kind === 'planet' || n.kind === 'moon' ? n.radius * 0.55 : n.radius + 90;
      const dx = n.x - p.x, dz = n.z - p.z, dist = Math.hypot(dx, dz) || 1;
      if (!this.real) {
        if (dist > 4500 && !this.cruise && !this.hostileNear(2200)) this.cruise = true;
        if (dist < stopR + 1600 + maxNow * 0.2 && this.cruise) this.cruise = false;
      }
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
    if (inp.touchAim && (inp.fire || inp.fire2) && !this.target) this.acquireHostile();
    this.fireWeapons(p, inp.fire, inp.fire2, this.target && isShip(this.target) ? this.target : null, dt);
  }

  /** Distance (gu) from `s` to the nearest ship hostile to it, Infinity when there is none. */
  private hostileDist(s: SimShip): number {
    let bd = Infinity;
    for (const o of this.ships) if (o !== s && !o.dead && this.hostile(s, o)) bd = Math.min(bd, (o.x - s.x) ** 2 + (o.z - s.z) ** 2);
    return Math.sqrt(bd);
  }

  /**
   * Real layout: the D2 cruise drive for the player. The autopilot takes it when the destination is further than
   * AUTO_CRUISE_GU; the drive charges, carries the ship (moved after physics, see afterPhysicsReal) and drops out at the
   * destination, near another body, or on a hostile contact. Returns true while the drive is moving the ship.
   */
  private realCruise(p: SimShip, dt: number): boolean {
    const rs = this.real!, fin = p.body.input;
    const hostileKm = this.hostileDist(p) * KM_PER_GU;
    if (this.autopilot && this.nav && !this.cruise && !rs.cruising && surfaceGu(this.nav as RealGameBody, p.x, p.z) > AUTO_CRUISE_GU && hostileKm > ASTRO.cruiseInterdictKm) this.cruise = true;
    if (this.cruise && !rs.cruising) { const ev = rs.engage(p.x, p.z, hostileKm); if (ev) { this.cruise = false; this.cruiseToast(ev); } }
    else if (!this.cruise && rs.cruising) rs.stop();
    if (!rs.cruising) { p.cruiseF = 0; return false; }
    const dest = this.autopilot && this.nav ? this.nav as RealGameBody : null;
    const r = rs.step(p.x, p.z, p.rot, dest, hostileKm, dt);
    if (r.event && r.event !== 'engaged') { this.cruise = false; this.cruiseToast(r.event, dest); }
    if (!r.dx && !r.dz) { p.cruiseF = 0; return false; }   // still charging
    this.cruiseMove = [r.dx, r.dz];
    p.cruiseF = rs.cruising ? 1 : 0;
    if (dest) this.turnTo(p, Math.atan2(r.dz, r.dx), p.st.turn, dt); else this.turnToInput(p, dt, 0.5);
    p.vx = Math.cos(p.rot) * p.st.speed; p.vz = Math.sin(p.rot) * p.st.speed; p.thrust = 1;
    fin.assist = false; fin.throttle = 0; fin.strafe = 0;
    return true;
  }
  private cruiseToast(ev: CruiseEvent, dest: RealGameBody | null = null): void {
    const p = this.player, near = this.det.bodies[this.real!.nearest(p.x, p.z)];
    const msg = ev === 'arrived' ? `Dropped out of cruise: ${dest?.name ?? near.name}` : ev === 'nearBody' ? `Cruise disengaged near ${near.name}`
      : ev === 'massLock' ? 'Mass locked: fly clear of the station to charge the cruise drive' : ev === 'interdicted' ? 'Cruise disrupted: hostile contact' : '';
    if (msg) this.on.toast(msg);
  }

  // ------------------------------------------------------------ AI

  private updateAI(s: SimShip, dt: number): void {
    const ai = s.ai!, st = s.st, fin = s.body.input;
    s.shield = Math.min(st.shieldMax, s.shield + st.regen * dt); this.checkShieldRestored(s);
    s.energy = Math.min(st.ecap, s.energy + st.eregen * dt);
    s.thrust = 0; fin.throttle = 0; fin.strafe = 0; fin.turn = 0; fin.assist = true; fin.targetVx = fin.targetVy = 0;
    const c = s.combat;
    // Crippled (no drive or no power) or greyed-out crews drift: boardable rather than destroyed (A5 beat 5).
    if (c.hull.mobilityKill || c.crew.blackout) {
      fin.assist = false; s.cruiseF = 0; this.spin(s, s.body.angVel, dt);
      const t = ai.tgt as SimShip | null;
      this.fireWeapons(s, false, false, t && !t.dead ? t : null, dt);
      return;
    }
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = 0.5;
      const fighter = ai.role === 'patrol' || ai.role === 'pirate';
      const leash = s.hunt ? Infinity : 4500 ** 2;
      if (ai.tgt && (!worthEngaging(ai.tgt as SimShip) || (ai.tgt.x - s.x) ** 2 + (ai.tgt.z - s.z) ** 2 > leash)) { ai.tgt = null; if (ai.state !== 'leave') ai.state = 'travel'; }
      if (fighter && !ai.tgt) {
        const best = s.hunt ? this.nearestHostile(s) : acquireTarget(s, this.ships);
        // Fire control needs a sensor track (IR plume or radar return) before it can engage.
        if (best && worthEngaging(best as SimShip) && (s.hunt || c.seen.has(best.id) || (best.x - s.x) ** 2 + (best.z - s.z) ** 2 < 1200 ** 2)) { ai.tgt = best; ai.state = 'attack'; }
      }
      if (ai.state === 'attack' && s.hull < st.hullMax * 0.22 && ai.role === 'pirate' && s.faction !== 'ashen' && !s.story?.rival) ai.state = 'flee'; // a rival's grudge sets their own break-off point
      if (ai.state === 'attack' && ai.tgt) this.chooseLoads(s, ai.tgt as SimShip);
    }
    const cruiseOK = !ai.tgt;
    if (ai.state === 'attack' && ai.tgt) {
      const t = ai.tgt as SimShip;
      s.cruiseF = Math.max(0, s.cruiseF - 2 * dt);
      const was = c.intent.evading;
      const it = decide(this.tactical(s), this.tacticalTarget(t), this.incoming(s), c.intent);
      c.preset = it.preset;
      if (it.evading && !was) c.stats.evasions++;
      if (c.seen.has(t.id) || s.hunt) {
        this.steer(s, it.vx, it.vz, it.face, dt);
      } else this.steer(s, (t.x - s.x) * 0.2, (t.z - s.z) * 0.2, Math.atan2(t.z - s.z, t.x - s.x), dt);
      this.fireWeapons(s, it.fireGuns, it.fireLaunchers, t, dt);
    } else if (s.hunt && !ai.tgt) {
      const t = this.nearestHostile(s);
      if (t) { const a = Math.atan2(t.z - s.z, t.x - s.x); this.steer(s, Math.cos(a) * st.speed * 0.6, Math.sin(a) * st.speed * 0.6, a, dt); }
      this.fireWeapons(s, false, false, null, dt);
    } else if (ai.state === 'flee' || ai.state === 'leave') {
      const a = ai.state === 'flee' && ai.tgt ? Math.atan2(s.z - ai.tgt.z, s.x - ai.tgt.x) : ai.leaveA;
      s.cruiseF = clamp(s.cruiseF + (ai.state === 'leave' ? 0.4 : 0.15) * dt, 0, 0.5);
      const sp = this.maxSpeed(s);
      this.steer(s, Math.cos(a) * sp, Math.sin(a) * sp, a, dt);
      this.fireWeapons(s, false, false, ai.tgt as SimShip | null, dt);
      if (!this.real && (Math.hypot(s.x, s.z) > this.det.extent + 6000 || (ai.state === 'leave' && Math.hypot(s.x, s.z) > this.jumpLimit() + 2500 && s.cruiseF >= 0.45))) { this.flash(s.x, s.z, 0x9fd0ff, 160); s.dead = true; }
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

  // ------------------------------------------------------------ wingmen (design 8.1)

  /** What a ship is shooting at: the player's lock, a wingman's picked target, or an NPC's. */
  private tgtOf(s: SimShip): SimShip | null { return (s.wing ? s.wing.tgt : s.ai?.tgt ?? null) as SimShip | null; }

  /** Slot offsets in the player's frame (forward, left), gu: two on the quarters, two further back. */
  private static readonly SLOTS: readonly (readonly [number, number])[] = [[-140, 150], [-140, -150], [-300, 330], [-300, -330]];

  /** The player's hired escorts join the system with the player, flying the hulls and fits they were hired with. */
  private spawnWingmen(): void {
    const p = this.player;
    P.fleet.forEach((w, i) => {
      if (this.ships.length >= this.budgets.maxShips - 1) return;
      if (w.order === 'dock') w.order = 'formation'; // they jumped in with you
      this.spawnWing(w, i, p.x, p.z, p.rot, p.vx, p.vz);
    });
  }
  private spawnWing(w: Wingman, slot: number, x: number, z: number, rot: number, vx: number, vz: number): SimShip | null {
    const def = SHIP[w.ship]; if (!def) return null;
    const s = this.makeShip(def, w.mods, w.faction, w.name, null);
    s.wing = { id: w.id, tgt: null, think: 0, hx: 0, hz: 0, slot };
    const [f, l] = Arena.SLOTS[slot % Arena.SLOTS.length], c = Math.cos(rot), sn = Math.sin(rot);
    s.x = x + c * f - sn * l; s.z = z + sn * f + c * l; s.rot = rot; s.vx = vx; s.vz = vz;
    s.hull = Math.max(1, Math.min(w.hull, s.st.hullMax)); s.wing.hx = s.x; s.wing.hz = s.z;
    return s;
  }
  /** Reconcile the arena with P.fleet after hiring, dismissing or repairing at a dock. */
  syncWingmen(): void {
    for (const s of this.ships.slice()) if (s.wing && !findWing(s.wing.id)) this.removeShip(s);
    P.fleet.forEach((w, i) => {
      const s = this.wingShip(w.id);
      if (s) { if (w.hull > s.hull) s.hull = Math.min(w.hull, s.st.hullMax); s.wing!.slot = i; }
      else if (w.order !== 'dock' && this.ships.length < this.budgets.maxShips) { const p = this.player; this.spawnWing(w, i, p.x, p.z, p.rot, p.vx, p.vz); }
    });
  }
  wingShip(id: string): SimShip | null { return this.ships.find(s => s.wing?.id === id && !s.dead) ?? null; }
  /** Issue an order. A docked wingman launches again when given any other order. */
  orderWing(id: string, order: WingOrder): boolean {
    if (!setOrder(id, order)) return false;
    const s = this.wingShip(id), w = findWing(id)!;
    if (s?.wing) { s.wing.hx = s.x; s.wing.hz = s.z; s.wing.tgt = null; s.wing.think = 0; }
    else if (order !== 'dock' && this.ships.length < this.budgets.maxShips) {
      const p = this.player; this.spawnWing(w, Math.max(0, P.fleet.indexOf(w)), p.x, p.z, p.rot, p.vx, p.vz);
    }
    return true;
  }
  orderAllWings(order: WingOrder): void { for (const w of P.fleet) this.orderWing(w.id, order); }

  /** Hostile worth shooting for this wingman, by order. Never a neutral: a wingman cannot make the player's standing worse. */
  private wingTarget(s: SimShip, w: Wingman): SimShip | null {
    const rt = s.wing!, p = this.player;
    const ok = (t: SimShip | null): t is SimShip => !!t && t !== s && worthEngaging(t) && this.hostileFast(s, t) && (!t.law || t.ai?.tgt === s); // wingmen return fire on the law but never start it
    const nearest = (cx: number, cz: number, range: number): SimShip | null => {
      let best: SimShip | null = null, bd = range * range;
      for (const o of this.ships) { if (!ok(o)) continue; const d = (o.x - cx) ** 2 + (o.z - cz) ** 2; if (d < bd) { bd = d; best = o; } }
      return best;
    };
    switch (w.order) {
      case 'attack': return this.target && isShip(this.target) && ok(this.target) ? this.target : nearest(s.x, s.z, 3500);
      case 'defend': return nearest(p.x, p.z, 2200);
      case 'hold': return nearest(rt.hx, rt.hz, Math.max(400, s.combat.reach(m => m.role !== 'pd'))) ;
      case 'formation': return nearest(s.x, s.z, Math.max(400, s.combat.reach(m => m.role !== 'pd')) * 0.8);
      case 'mine': return nearest(s.x, s.z, 900);
      default: return null;
    }
  }

  /** One step of a wingman: the same tactics, steering and fire control as any NPC, plus the player's orders. */
  private updateWing(s: SimShip, dt: number): void {
    const rt = s.wing!, w = findWing(rt.id), p = this.player;
    if (!w) { s.dead = true; return; }
    const st = s.st, fin = s.body.input, c = s.combat;
    s.shield = Math.min(st.shieldMax, s.shield + st.regen * dt);
    s.energy = Math.min(st.ecap, s.energy + st.eregen * dt);
    s.thrust = 0; fin.throttle = 0; fin.strafe = 0; fin.turn = 0; fin.assist = true; fin.targetVx = fin.targetVy = 0;
    if (c.hull.mobilityKill || c.crew.blackout) {
      fin.assist = false; s.cruiseF = 0; this.spin(s, s.body.angVel, dt);
      this.fireWeapons(s, false, false, rt.tgt && !rt.tgt.dead ? rt.tgt : null, dt);
      return;
    }
    rt.think -= dt;
    if (rt.think <= 0) {
      rt.think = reactionTime(w.skill);
      const leash = w.order === 'attack' ? 6000 ** 2 : 3800 ** 2, from = w.order === 'hold' ? { x: rt.hx, z: rt.hz } : p;
      if (rt.tgt && (!worthEngaging(rt.tgt) || !this.hostileFast(s, rt.tgt) || (rt.tgt.x - from.x) ** 2 + (rt.tgt.z - from.z) ** 2 > leash)) rt.tgt = null;
      if (!rt.tgt) rt.tgt = this.wingTarget(s, w);
      else if (w.order === 'attack' && this.target && isShip(this.target) && this.target !== rt.tgt && this.hostileFast(s, this.target) && worthEngaging(this.target)) rt.tgt = this.target;
      if (rt.tgt) this.chooseLoads(s, rt.tgt);
    }
    const t = rt.tgt;
    const engage = !!t && (w.order === 'attack' || w.order === 'defend' || w.order === 'mine');
    if (t && engage) {
      s.cruiseF = Math.max(0, s.cruiseF - 2 * dt);
      const was = c.intent.evading, th = this.incoming(s), horizon = evadeHorizon(w.skill);
      let n = 0; for (let i = 0; i < th.length; i++) if (th[i].tti < horizon) th[n++] = th[i];
      th.length = n;
      const it = decide(this.tactical(s), this.tacticalTarget(t), th, c.intent);
      c.preset = it.preset;
      if (it.evading && !was) c.stats.evasions++;
      this.steer(s, it.vx, it.vz, it.face, dt);
      this.fireWeapons(s, it.fireGuns, it.fireLaunchers, t, dt);
      return;
    }
    if (t) { // hold / formation: stand and shoot what comes into reach
      const a = Math.atan2(t.z - s.z, t.x - s.x);
      const home = w.order === 'hold' ? { x: rt.hx, z: rt.hz, vx: 0, vz: 0 } : this.slotPoint(rt.slot);
      this.steer(s, (home.x - s.x) * 0.5 + home.vx, (home.z - s.z) * 0.5 + home.vz, a, dt);
      this.fireWeapons(s, true, true, t, dt);
      return;
    }
    this.fireWeapons(s, false, false, null, dt);
    switch (w.order) {
      case 'hold': {
        const dx = rt.hx - s.x, dz = rt.hz - s.z, d = Math.hypot(dx, dz) || 1, sp = Math.min(this.maxSpeed(s), d * 0.6);
        s.cruiseF = Math.max(0, s.cruiseF - 2 * dt);
        this.steer(s, dx / d * sp, dz / d * sp, d > 60 ? Math.atan2(dz, dx) : s.rot, dt);
        return;
      }
      case 'mine': { if (this.wingMine(s, w, dt)) return; break; }
      case 'dock': { if (this.wingDock(s, dt)) return; break; }
    }
    this.wingFormation(s, dt);
  }

  /** Where a wingman's formation slot is right now, with the velocity of the slot (the player's). */
  private slotPoint(slot: number): { x: number; z: number; vx: number; vz: number } {
    const p = this.player, [f, l] = Arena.SLOTS[slot % Arena.SLOTS.length], c = Math.cos(p.rot), sn = Math.sin(p.rot);
    return { x: p.x + c * f - sn * l, z: p.z + sn * f + c * l, vx: p.vx, vz: p.vz };
  }
  private wingFormation(s: SimShip, dt: number): void {
    const p = this.player, q = this.slotPoint(s.wing!.slot);
    const dx = q.x - s.x, dz = q.z - s.z, d = Math.hypot(dx, dz) || 1;
    // Keep up with a cruising or jumping leader.
    s.cruiseF = clamp(s.cruiseF + (p.cruiseF > 0.3 && d > 200 ? 0.45 : -2.2) * dt, 0, Math.max(0.0001, p.cruiseF));
    const sp = Math.min(this.maxSpeed(s), d * 1.2 + Math.hypot(q.vx, q.vz));
    const toX = d > 40 ? dx / d * Math.min(sp, d * 1.2) : 0, toZ = d > 40 ? dz / d * Math.min(sp, d * 1.2) : 0;
    this.steer(s, q.vx + toX, q.vz + toZ, d > 300 ? Math.atan2(dz, dx) : p.rot, dt);
  }
  /** Nearest live rock: work it. False when there is none (then the wingman keeps formation). */
  private wingMine(s: SimShip, w: Wingman, dt: number): boolean {
    let best: SimRoid | null = null, bd = Infinity;
    for (const o of this.roids) { if (o.dead) continue; const d = (o.x - s.x) ** 2 + (o.z - s.z) ** 2; if (d < bd) { bd = d; best = o; } }
    if (!best) return false;
    const dx = best.x - s.x, dz = best.z - s.z, d = Math.hypot(dx, dz) || 1, stop = best.r + 70;
    s.cruiseF = Math.max(0, s.cruiseF - 2 * dt);
    if (d > stop + 20) { const sp = Math.min(this.maxSpeed(s), (d - stop) * 0.7 + 15); this.steer(s, dx / d * sp, dz / d * sp, Math.atan2(dz, dx), dt); return true; }
    this.steer(s, best.body.vx, best.body.vy, Math.atan2(dz, dx), dt);
    this.hitRoid(best, (6 + w.skill) * dt, s);
    return true;
  }
  /** Fly to the nearest port and leave the arena there; the pilot stays on the payroll. */
  private wingDock(s: SimShip, dt: number): boolean {
    let best: SysBody | null = null, bd = Infinity;
    for (const b of this.det.bodies) { if (b.kind === 'star' || !b.sites.some(x => x.services.includes('fuel') || x.services.includes('market'))) continue; const d = (b.x - s.x) ** 2 + (b.z - s.z) ** 2; if (d < bd) { bd = d; best = b; } }
    if (!best) return false;
    const dx = best.x - s.x, dz = best.z - s.z, d = Math.hypot(dx, dz) || 1, stop = best.radius + 120;
    // On the real layout a port beyond the local bubble is reached on the cruise drive: the wingman is gone at once.
    if (d < stop + 60 || (this.real && d > LOCAL_GU)) { this.on.toast(`${s.name} docked at ${best.name}`); this.removeShip(s); return true; }
    s.cruiseF = clamp(s.cruiseF + (d > 5000 ? 0.4 : -2) * dt, 0, 0.6);
    const sp = Math.min(this.maxSpeed(s), (d - stop) * 0.7 + 20);
    this.steer(s, dx / d * sp, dz / d * sp, Math.atan2(dz, dx), dt);
    return true;
  }

  // ------------------------------------------------------------ weapons

  /** A sensor track on `t`: detected on IR or radar this sweep, or close enough to see. */
  tracked(s: SimShip, t: SimShip): boolean {
    return s.combat.seen.has(t.id) || (t.x - s.x) ** 2 + (t.z - s.z) ** 2 < 1200 ** 2;
  }

  /**
   * Fire control for one ship, the same for the player and AI. `primary` fires the fixed guns (and turrets for the
   * player, as before), `secondary` the launchers. Turrets engage the target on their own; point defence runs in
   * shipSystems. Rounds come out of the mount's magazine; rate falls with heat and hardpoint damage.
   */
  private fireWeapons(s: SimShip, primary: boolean, secondary: boolean, tgt: SimShip | null, dt: number): void {
    const c = s.combat;
    for (const wp of s.weapons) wp.beamOn = false;
    if (c.crew.blackout || c.hull.firepowerKill) return;
    if (tgt && (tgt.dead || !this.tracked(s, tgt))) tgt = null;
    const roidTgt = s.isPlayer && this.target && !isShip(this.target) ? this.target : null;
    const preset = c.preset;
    for (const m of c.mounts) {
      if (m.role === 'pd' || m.pdBusy) continue; // point defence (and lasers on missile duty) run in shipSystems
      let want: boolean;
      if (m.def.trigger === 'secondary') want = secondary && !!tgt && preset !== 'defensive';
      else if (m.def.trigger === 'auto') want = !!tgt && (s.isPlayer ? this.hostile(s, tgt) || primary : true);
      else want = primary && (s.isPlayer || !!tgt); // AI fire control needs a tracked target
      if (!want) continue;
      if (m.role === 'missile') { if (tgt && (tgt.x - s.x) ** 2 + (tgt.z - s.z) ** 2 < (m.range * 0.9) ** 2) this.fireLauncher(s, m, tgt); continue; }
      // Direction: turrets track; fixed mounts fire along the nose, gimballing onto a lead solution when close to it.
      let dir = s.rot;
      const aimAt = (tgt ?? roidTgt) as { x: number; z: number; vx?: number; vz?: number; id: number } | null;
      if (aimAt) {
        const dist = Math.hypot(aimAt.x - s.x, aimAt.z - s.z);
        if (tgt && dist > m.range * 1.05) continue;
        const speed = m.role === 'beam' ? Infinity : m.spec.muzzleSpeed;
        const a = speed === Infinity ? Math.atan2(aimAt.z - s.z, aimAt.x - s.x)
          : leadSolution(s.x, s.z, s.vx, s.vz, aimAt.x, aimAt.z, aimAt.vx ?? 0, aimAt.vz ?? 0, 0, 0, speed, this.sol).angle;
        if (m.def.turret) dir = a;
        else if (Math.abs(angDiff(s.rot, a)) < (s.isPlayer && this.input.touchAim ? TOUCH_GIMBAL : GIMBAL)) dir = a;
        else if (!s.isPlayer) continue; // AI trigger discipline: fixed guns hold until the nose is on
        if (m.tracker.target !== aimAt.id) m.tracker.acquire(aimAt.id, this.crng);
        m.tracker.noise = this.aimNoise(s, tgt, dist);
      } else if (m.def.turret) continue;
      if (m.role === 'beam') this.fireBeam(s, m, dir, dt);
      // Each round fired at a target walks the stream onto it at half point defence's gain: with real hull sizes a fixed
      // acquisition bias would otherwise miss a 20 m fighter forever. At full gain a fighter lands every round on a starter
      // hull 2.5x its length and the single-pirate starter duel (duel.sim.test.ts) tips to the pirate; 0.4-0.6 keeps it at 16/24.
      else if (this.fireGun(s, m, aimAt ? m.tracker.aim(dir, this.crng) : dir) && aimAt) m.tracker.walk(GUN_WALK);
    }
    for (const wp of s.weapons) {
      if (wp.w.kind !== 'beam' || wp.beamOn === !!wp.beamEmit) continue;
      wp.beamEmit = wp.beamOn;
      if (wp.beamOn) bus.emit('beamStart', { shipId: String(s.id), x: s.x, z: s.z, mining: this.beamMining });
      else if (!s.weapons.some(o => o !== wp && o.w.kind === 'beam' && o.beamEmit)) bus.emit('beamStop', { shipId: String(s.id) });
    }
  }

  /** Player pulled the trigger without the energy to fire; the mount's cooldown rate-limits the click. */
  private denied(s: SimShip, m: CombatMount): void {
    if (!s.isPlayer || m.cooldown > 0) return;
    m.cooldown = 0.35; bus.emit('weaponDenied', { shipId: String(s.id) });
  }

  /** Aim noise multiplier: crew fatigue, bridge damage and the target's jamming (ECM vs this ship's ECCM). */
  private aimNoise(s: SimShip, tgt: SimShip | null, dist: number): number {
    const c = s.combat;
    let k = 1 / Math.max(0.2, c.crew.accuracyFactor);
    if (s.wing) { const w = findWing(s.wing.id); if (w) k /= aimFactor(w.skill); }
    if (s.isPlayer) k /= flagCrewFx().aim; // gunners aboard the flown ship tighten the fire control
    const bridge = c.hull.zoneEfficiency('bridge');
    k *= 1 + (1 - bridge);
    if (tgt && tgt.combat.jam > 0) k *= Math.min(4, noiseFromQuality(lockQuality(1e6, tgt.contact.radar, dist, tgt.combat.jam, c.eccm)));
    return k;
  }

  /** Effective fire rate multiplier of a mount: heat, hardpoint condition, power. */
  private mountRate(s: SimShip, m: CombatMount): number {
    const c = s.combat.hull;
    if (c.powerless || !m.heat.canFire) return 0;
    const hp = m.hardpoint >= 0 ? c.components[m.hardpoint].efficiency : 1;
    return m.heat.rateFactor * hp * (s.isPlayer ? flagCrewFx().reload : 1); // gunners speed the flown ship's reload
  }

  /** Fire one projectile (a packet of rounds) from a gun or rocket mount if it is ready. */
  private fireGun(s: SimShip, m: CombatMount, dir: number): boolean {
    if (m.cooldown > 0 || m.rounds < 1 || m.shotRate <= 0) return false;
    const rate = this.mountRate(s, m); if (rate <= 0) return false;
    const w = m.def.legacy, cost = w ? w.energy : 0;
    if (s.energy < cost) { this.denied(s, m); return false; }
    const idx = this.sim.bodies.indexOf(s.body), pool = this.sim.projectiles, before = pool.count;
    s.body.ammoMass = AMMO_RESERVE + s.combat.ammoMass;
    if (idx < 0 || !this.sim.fire(idx, m.spec, dir) || pool.count === before) return false;
    s.energy -= cost;
    m.cooldown += 1 / (m.shotRate * rate);
    const n = Math.min(m.packet, m.rounds); m.rounds -= n;
    m.heat.fired(n); m.fired++;
    this.roundOf.set(pool.serial[pool.count - 1], m.shot(n, (m.def.legacy ?? FAMILIES[m.spec.family])?.shield ?? 1));
    this.countShot(s, m);
    bus.emit('weaponFired', { shipId: String(s.id), weapon: s.weapons[m.legacyIndex]?.w ?? FAMILIES[0], x: s.x, z: s.z });
    return true;
  }

  private countShot(s: SimShip, m: CombatMount): void {
    const f = m.family, st = this.combatStats;
    s.combat.stats.shots++; s.combat.stats.shotsByFamily[f] = (s.combat.stats.shotsByFamily[f] ?? 0) + 1;
    st.shotsByFamily[f] = (st.shotsByFamily[f] ?? 0) + 1;
    if (st.firstShot[f] === undefined) st.firstShot[f] = this.sim.time;
  }

  /** Launch a missile or torpedo from mount `m` at `tgt`. */
  fireLauncher(s: SimShip, m: CombatMount, tgt: SimShip): boolean {
    if (m.cooldown > 0 || m.rounds < 1 || !m.missile) return false;
    const rate = this.mountRate(s, m); if (rate <= 0) return false;
    const w = m.def.legacy, cost = w ? w.energy : 0;
    if (s.energy < cost) { this.denied(s, m); return false; }
    const am = this.missiles.find(x => !x.m.alive);
    if (!am) return false;
    const a = Math.atan2(tgt.z - s.z, tgt.x - s.x) + (this.crng.next() - 0.5) * 0.3, d = s.body.radius + 3;
    const v0 = Math.min(60, Math.max(15, m.def.weapon.muzzleVelocity * 0.75 * 0.1));
    const id = am.m.body.id;
    am.m.reset(id, MISSILE_TEAM, tgt.id, s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, s.vx + Math.cos(a) * v0, s.vz + Math.sin(a) * v0, m.missile);
    am.owner = s; am.shot = m.shot(1); am.torpedo = m.family === 'torpedo';
    am.burn = 0; am.burnMJ = burnThroughMJ(m.def.weapon, m.ammo);
    this.sim.addBody(am.m.body); this.liveMissiles++;
    // Renderer ghost: a non-colliding pooled projectile that mirrors the missile body each step.
    const pool = this.sim.projectiles;
    const gi = pool.spawn(am.m.body.x, am.m.body.y, am.m.body.vx, am.m.body.vy, 0, 0.01, 1, Math.max(0, m.def.visual), GHOST_OWNER);
    am.ghost = gi >= 0 ? pool.serial[gi] : -1;
    if (am.ghost >= 0) this.ghostOf.set(am.ghost, am);
    s.energy -= cost;
    m.cooldown += 1 / (m.shotRate * rate);
    m.rounds -= 1; m.heat.fired(1); m.fired++;
    s.combat.stats.launches++;
    const st = this.combatStats; st.launches++; if (am.torpedo) st.torpedoLaunches++;
    this.countShot(s, m);
    bus.emit('weaponFired', { shipId: String(s.id), weapon: s.weapons[m.legacyIndex]?.w ?? FAMILIES[0], x: s.x, z: s.z });
    bus.emit('missileLaunched', { shipId: String(s.id), targetId: String(tgt.id), atPlayer: !!tgt.isPlayer, x: s.x, z: s.z });
    return true;
  }

  /** Continuous beam: hit-scan, energy and heat per second; ablates armour (weak against it) and shoots down missiles. */
  private fireBeam(s: SimShip, m: CombatMount, dir: number, dt: number): void {
    if (!this.beamReady(s, m, dt)) { if (m.cooldown <= 0 && m.beamTick !== this.sim.tick && this.mountRate(s, m) > 0) this.denied(s, m); return; }
    const rate = this.mountRate(s, m), w = m.def.legacy;
    s.energy -= beamEnergyPerS(m.def) * dt; m.beamTick = this.sim.tick;
    const wp = s.weapons[m.legacyIndex];
    const cx = Math.cos(dir), cz = Math.sin(dir);
    let hitD = m.range, hitShip: SimShip | null = null, hitRoid: SimRoid | null = null;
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
    const mj = beamMJps(m.def) * rate * dt;
    m.heat.fired(rate * dt);
    if (hitShip) {
      const u = this.mun; u.effect = 'he'; u.massKg = 0; u.speedMps = 0; u.calibreMm = m.def.weapon.calibreMm; u.penetration = 1; u.fillKg = mj / HE_MJ_PER_KG; u.armourMult = undefined;
      const ox = -cx * hitShip.radius, oz = -cz * hitShip.radius;
      this.hitShip(hitShip, u, 1, w ? w.shield : 1, ox, oz, cx, cz, s);
    }
    if (hitRoid) this.hitRoid(hitRoid, (w ? w.dmg : mj / HULL_MJ / dt) * dt * (w?.mining ?? 0.15), s);
    this.beamMining = !!hitRoid && !hitShip;
    if (wp) { wp.beamOn = true; wp.beamLen = hitD; wp.beamDir = dir; }
    if ((hitShip || hitRoid) && this.rng.next() < 0.3) this.flash(s.x + cx * hitD, s.z + cz * hitD, wp?.w.color ?? 0xff5a5a, 14, 0.15);
    m.fired++; this.countShot(s, m);
  }

  /**
   * Whether a beam may emit this step: not still swapping ammo (cooldown, including AMMO_SWAP_S), not already on
   * this step, heat, power and hardpoint allow it, and the ship has the energy. Fire control and point defence both ask.
   */
  private beamReady(s: SimShip, m: CombatMount, dt: number): boolean {
    if (m.cooldown > 0 || m.beamTick === this.sim.tick) return false;
    return this.mountRate(s, m) > 0 && s.energy >= beamEnergyPerS(m.def) * dt;
  }

  /** Choose ammo for every mount against the target class (and point defence against missiles): the same rule for all. */
  private chooseLoads(s: SimShip, t: SimShip): void {
    const cls = engagementOf(t.def.size);
    for (let i = 0; i < s.combat.mounts.length; i++) {
      const m = s.combat.mounts[i];
      if (m.role === 'beam' || m.cooldown > 0) continue;
      const pick = chooseAmmo(m.def.weapon, this.availableAmmo(s, m), m.role === 'pd' ? 'swarm' : cls);
      if (pick && pick !== m.ammo) this.setAmmo(s, i, pick);
    }
  }

  /** Ammo a ship can load into a mount: legal rounds sold to its faction, plus whatever it already carries. */
  availableAmmo(s: SimShip, m: CombatMount): AmmoRecord[] {
    const pirate = !!FACTION[s.faction]?.pirate;
    return ammoFor(m.def.weapon).filter(a => a === m.def.ammo || ((pirate || !a.illegal) && (!a.availability || a.availability.includes(s.faction))));
  }

  // ------------------------------------------------------------ combat systems

  /** Last seen efficiency of the player's `crew` zone. A drop is a casualty roll for the crew aboard (B3), on its own RNG so the arena's state hash is unaffected. */
  private crewEff = 1; private crewRolls = 0;
  private watchCrewZone(eff: number): void {
    if (eff < this.crewEff - 1e-6) crewCasualties(FLAGSHIP, this.crewEff - eff, new RNG(`${gameDay()}|${this.crewRolls++}|crewhit`));
    this.crewEff = eff;
  }

  /** Per-ship systems before physics: cooldowns, heat and radiators, damage control, drive damage, point defence, countermeasures. */
  private shipSystems(s: SimShip, dt: number): void {
    const c = s.combat, h = c.hull, b = s.body, rng = this.crng;
    if (s.isPlayer) this.watchCrewZone(h.zoneEfficiency('crew'));
    for (const m of c.mounts) if (m.cooldown > 0) m.cooldown = Math.max(-1 / Math.max(1, m.shotRate), m.cooldown - dt); else m.cooldown = 0;
    // Radiators by preset: defensive keeps them in (smaller, cooler target), alpha runs them out, balanced as needed.
    const load = c.thermal.load;
    c.thermal.extended = c.preset === 'alpha' ? true : c.preset === 'defensive' ? load > 0.85 : load > 0.5 ? true : load < 0.2 ? false : c.thermal.extended;
    c.thermal.radiatorEfficiency = Math.max(0.2, h.zoneEfficiency('radiator')) * (s.isPlayer ? 1 + flagCrewFx().heat : 1); // engineers cool the flown ship
    const rep = c.thermal.step(dt, Math.max(0, s.thrust), rng, r => r.int(h.components.length));
    if (rep.shipMJ > 0 && rep.shipComponent >= 0) h.damageComponent(rep.shipComponent, rep.shipMJ, rng, this.report);
    for (let i = 0; i < c.mounts.length; i++) {
      const mj = rep.weaponMJ[i], m = c.mounts[i];
      if (mj > 0 && m.hardpoint >= 0) h.damageComponent(m.hardpoint, mj, rng, this.report);
    }
    if (this.report.cookOffs) { c.stats.cookOffs += this.report.cookOffs; this.report.reset(); }
    // Damage control (components; hull points are repaired by drones and docks as before).
    h.repair(dt, h.maxStructure * 0.0025, c.crew.repairFactor * Math.max(0.2, h.zoneEfficiency('crew')));
    // Drive damage scales thrust; no drive (or no power) leaves the hull drifting.
    const base = c.base, t = b.thrusters;
    if (base && t) {
      const eff = h.mobilityKill ? 0 : Math.max(0.15, h.zoneEfficiency('drive'));
      t.main = base.main * eff; t.maneuver = base.maneuver * eff; t.rcs = base.rcs * (h.mobilityKill ? 0 : Math.max(0.3, eff));
      if (h.mobilityKill) { b.input.throttle = 0; b.input.strafe = 0; b.input.assist = false; s.thrust = 0; }
    }
    this.pointDefence(s, dt);
    this.countermeasures(s, dt);
  }

  /** Automatic point defence (A5 beat 3), and PDC anti-ship fire when nothing is inbound (beat 5) or on alpha strike. */
  private pointDefence(s: SimShip, dt: number): void {
    const c = s.combat;
    if (!c.pd && !c.pdLasers.length) return;
    const th = this.threatBodies; th.length = 0;
    if (this.liveMissiles) for (const a of this.missiles) if (a.m.alive && this.threatens(a, s)) th.push(a.m.body);
    if (c.pdLasers.length) this.laserDefence(s, th, dt);
    if (!c.pd) return;
    for (let i = 0; i < c.pdMounts.length; i++) {
      const m = c.pdMounts[i];
      c.pd.mounts[i].rateFactor = m.rounds >= 1 ? this.mountRate(s, m) : 0;
    }
    const idx = this.sim.bodies.indexOf(s.body);
    if (th.length && (c.preset !== 'alpha' || !this.pdShipTarget(s))) {
      c.pd.step(dt, s.x, s.z, s.vx, s.vz, s.body.radius * 2, th, this.crng, (mi, angle) => this.firePd(s, idx, c.pdMounts[mi], angle, false));
      return;
    }
    if (c.preset === 'defensive') return;
    const t = this.pdShipTarget(s);
    if (!t || c.crew.blackout) return;
    for (const m of c.pdMounts) {
      if (m.cooldown > 0) continue;
      const dist = Math.hypot(t.x - s.x, t.z - s.z);
      if (dist > m.range) continue;
      const sol = leadSolution(s.x, s.z, s.vx, s.vz, t.x, t.z, t.vx, t.vz, 0, 0, m.spec.muzzleSpeed, this.sol);
      if (sol.t < 0) continue;
      if (m.tracker.target !== t.id) m.tracker.acquire(t.id, this.crng);
      m.tracker.noise = this.aimNoise(s, t, dist);
      const rate = this.mountRate(s, m);
      if (rate > 0 && this.firePd(s, idx, m, m.tracker.aim(sol.angle, this.crng), true)) { m.cooldown += 1 / (m.shotRate * rate); m.tracker.walk(); }
    }
  }

  /**
   * Point-defence lasers (laserPdCapable: XS to M) burn down missiles and torpedoes threatening the ship: nearest
   * first, spreading over targets, LASER_PD_RETARGET to settle on each. Same power, heat, hardpoint and swap gating as
   * any beam; beam energy accumulates on the missile until it reaches its burn-through energy. Off on alpha strike
   * while the ship has a target. A laser busy on missiles is left alone by fire control the next step.
   */
  private laserDefence(s: SimShip, th: Body[], dt: number): void {
    const c = s.combat, lasers = c.pdLasers;
    const off = !th.length || c.hull.firepowerKill || (c.preset === 'alpha' && !!(s.isPlayer ? this.target && isShip(this.target) : this.tgtOf(s)));
    for (let i = 0; i < lasers.length; i++) {
      const m = lasers[i], wp = s.weapons[m.legacyIndex];
      m.pdBusy = false;
      if (wp && m.beamTick !== this.sim.tick) wp.beamOn = false; // ships without fire control (no AI) clear here
      if (off) { m.pdTarget = -1; continue; }
      // Keep the current missile while it is in reach; otherwise the nearest one no other laser here is burning.
      let best: Body | null = null, bd = m.range * m.range, shared: Body | null = null, sd = bd;
      for (const b of th) {
        const d = (b.x - s.x) ** 2 + (b.y - s.z) ** 2;
        if (d > m.range * m.range) continue;
        if (b.id === m.pdTarget) { best = b; bd = -1; break; }
        let claimed = false;
        for (let k = 0; k < i; k++) if (lasers[k].pdTarget === b.id) { claimed = true; break; }
        if (claimed) { if (d < sd) { sd = d; shared = b; } } else if (d < bd) { bd = d; best = b; }
      }
      best ??= shared;
      if (!best) { m.pdTarget = -1; continue; }
      m.pdBusy = true;
      if (best.id !== m.pdTarget) { m.pdTarget = best.id; m.pdSettle = LASER_PD_RETARGET; }
      if (m.pdSettle > 0) { m.pdSettle -= dt; continue; }
      if (!this.beamReady(s, m, dt)) continue;
      const am = this.missileById.get(best.id);
      if (!am || !am.m.alive) continue;
      const rate = this.mountRate(s, m);
      s.energy -= beamEnergyPerS(m.def) * dt; m.beamTick = this.sim.tick;
      m.heat.fired(rate * dt); m.fired++;
      am.burn += beamMJps(m.def) * rate * (m.ammo.vsClass?.swarm ?? 1) * dt;
      const dx = best.x - s.x, dz = best.y - s.z;
      if (wp) { wp.beamOn = true; wp.beamLen = Math.hypot(dx, dz); wp.beamDir = Math.atan2(dz, dx); }
      this.combatStats.laserPdSeconds += dt;
      if (am.burn >= am.burnMJ) { this.intercept(am, s); this.combatStats.laserIntercepts++; m.pdTarget = -1; }
    }
  }

  /** The ship PDCs may fire on: the current target when hostile and inside PD reach (balanced: inside 70% of it). */
  private pdShipTarget(s: SimShip): SimShip | null {
    const t = (s.isPlayer ? (this.target && isShip(this.target) ? this.target : null) : this.tgtOf(s)) as SimShip | null;
    if (!t || t.dead || !this.hostile(s, t)) return null;
    const reach = s.combat.reach(m => m.role === 'pd') * (s.combat.preset === 'alpha' ? 1 : 0.7);
    return (t.x - s.x) ** 2 + (t.z - s.z) ** 2 < reach * reach ? t : null;
  }

  private firePd(s: SimShip, idx: number, m: CombatMount, angle: number, antiShip: boolean): boolean {
    if (m.rounds < 1 || idx < 0) return false;
    const pool = this.sim.projectiles, before = pool.count;
    s.body.ammoMass = AMMO_RESERVE + s.combat.ammoMass;
    if (!this.sim.fire(idx, m.spec, angle) || pool.count === before) return false;
    const n = Math.min(m.packet, m.rounds); m.rounds -= n; m.heat.fired(n); m.fired++;
    this.roundOf.set(pool.serial[pool.count - 1], m.shot(n, (m.def.legacy ?? FAMILIES[m.spec.family])?.shield ?? 1));
    s.combat.stats.pdShots++; this.combatStats.pdShots++;
    if (antiShip) this.combatStats.pdAntiShipShots++;
    this.countShot(s, m);
    return true;
  }

  /** Whether missile `a` is a threat to ship `s` (aimed at it, locked on it, or fired by an enemy). */
  private threatens(a: ArenaMissile, s: SimShip): boolean {
    if (a.owner === s) return false;
    return a.m.designated === s.id || a.m.locked === s.id || (!!a.owner && this.hostileFast(s, a.owner));
  }

  /** Chaff against radar seekers, flares against IR, decoys against either, when a seeker locked on us gets close. */
  private countermeasures(s: SimShip, dt: number): void {
    const c = s.combat;
    c.cmCooldown -= dt;
    if (c.cmCooldown > 0) return;
    const reach = c.preset === 'defensive' ? 900 : 600;
    for (const a of this.missiles) {
      const m = a.m;
      if (!m.alive || m.locked !== s.id) continue;
      if ((m.body.x - s.x) ** 2 + (m.body.y - s.z) ** 2 > reach * reach) continue;
      const sk = m.spec.seeker;
      const kind: CountermeasureKind | null = sk === 'ir' ? (c.cm.flare > 0 ? 'flare' : c.cm.decoy > 0 ? 'decoy' : null)
        : sk === 'radar' ? (c.cm.chaff > 0 ? 'chaff' : c.cm.decoy > 0 ? 'decoy' : null) : null;
      if (kind && this.cms.deploy(kind, s.x, s.z, s.vx, s.vz, s.id, this.crng) !== -1) { c.cm[kind]--; c.cmCooldown = 0.8; c.stats.decoysDeployed++; }
      break;
    }
  }

  /** Update what seekers see of every ship and countermeasure. */
  private refreshContacts(): void {
    for (const s of this.ships) {
      const k = s.contact, b = s.body, th = s.combat.thermal;
      k.x = b.x; k.y = b.y; k.vx = b.vx; k.vy = b.vy;
      // Radar cross-section relative to a light fighter (countermeasure signatures are on the same scale).
      k.radar = s.dead ? 0 : Math.sqrt(s.radius / RCS_RADIUS) * th.crossSection;
      k.ir = s.dead ? 0 : th.irSignature(Math.max(0, s.thrust));
      if (s.isPlayer) { const b = this.sensors.sigBoost(); k.radar *= b; k.ir *= b; } // a ringing ping lights the ship up (ISL-62)
      k.jam = s.combat.jam;
    }
    const cm = this.cmContacts; cm.length = this.cms.count;
    for (let i = 0; i < this.cms.count; i++) {
      const k = cm[i] ?? (cm[i] = { id: 0, x: 0, y: 0, vx: 0, vy: 0, radar: 0, ir: 0, jam: 0, decoy: true, team: -1, radius: 0 });
      k.id = this.cms.id[i]; k.x = this.cms.x[i]; k.y = this.cms.y[i]; k.vx = this.cms.vx[i]; k.vy = this.cms.vy[i];
      k.radar = this.cms.signature(i, 'radar'); k.ir = this.cms.signature(i, 'ir'); k.decoy = true; k.team = -1;
    }
  }

  /** Contacts a missile may home on: ships hostile to its launcher (or its designated target), then every countermeasure. */
  private contactsFor(a: ArenaMissile): Contact[] {
    const out = a.contacts; out.length = 0;
    const o = a.owner;
    for (const s of this.ships) if (!s.dead && s !== o && (s.id === a.m.designated || (o && this.hostileFast(o, s)))) out.push(s.contact);
    a.shipContacts = out.length;
    for (const k of this.cmContacts) out.push(k);
    return out;
  }

  /** Seeker and guidance for every missile in flight (velocity only; the world integrates positions). */
  private guideMissiles(dt: number): void {
    if (!this.liveMissiles) return;
    for (const a of this.missiles) {
      const m = a.m;
      if (!m.alive) continue;
      const was = m.locked;
      m.guide(dt, this.contactsFor(a), this.crng);
      if (!m.alive) { this.combatStats.missilesExpired++; this.missileGone(a); continue; }
      if (m.locked !== was && m.locked >= CM_ID_BASE) this.combatStats.decoyed++;
    }
  }

  private missileGone(a: ArenaMissile): void {
    this.liveMissiles = Math.max(0, this.liveMissiles - 1); this.bodiesDirty = true;
  }

  /** After physics: renderer ghosts, countermeasures, proximity fuzes, debris, crew g-load. */
  private afterPhysics(dt: number): void {
    this.cms.step(dt);
    this.refreshContacts();
    if (this.liveMissiles) for (const a of this.missiles) {
      const m = a.m;
      if (!m.alive) continue;
      // Same contacts as guidance this step (ship contacts were refreshed in place; the fuze ignores countermeasures).
      a.contacts.length = a.shipContacts;
      const hit = m.fuze(dt, a.contacts);
      if (hit === -1) continue;
      this.missileGone(a);
      const t = this.entities.get(hit);
      if (!(t instanceof SimShip) || t.dead) continue;
      const b = m.body, rvx = b.vx - t.vx, rvz = b.vy - t.vz;
      const sh = a.shot;
      if (sh) {
        const u = munitionFromAmmo(sh.ammo, realSpeed(Math.hypot(rvx, rvz)), sh.calibreMm);
        this.hitShip(t, u, sh.packet, sh.shield, b.x - t.x, b.y - t.z, rvx, rvz, a.owner);
      }
      this.combatStats.missileHits++;
      this.flash(b.x, b.y, 0xffb060, a.torpedo ? 120 : 60, 0.4);
    }
    this.syncGhosts();
    this.debris.step(dt, this.sim.bodies, this.sim.hash, this.onDebris);
    // Crew g-load from this step's velocity change under thrust and impacts (cruise and jump moves happen outside the physics step).
    for (let i = 0; i < this.ships.length && i < this.vx0.length; i++) {
      const s = this.ships[i];
      if (s.dead) continue;
      const g = s.cruiseF > 0.05 || (s.isPlayer && this.jumping > 0) ? 0 : accelG(this.vx0[i], this.vy0[i], s.vx, s.vz, dt);
      s.combat.lastG = g; s.combat.crew.step(dt, g);
    }
    // Missiles killed this step (intercepted, expired) leave the pool.
    for (const a of this.missiles) if (!a.m.alive && a.ghost >= 0) { this.ghostOf.delete(a.ghost); a.ghost = -1; }
    // Forget mounts of rounds no longer in flight.
    if (this.sim.tick % 60 === 0 && this.roundOf.size > this.sim.projectiles.count) {
      const live = new Set<number>(); const p = this.sim.projectiles;
      for (let i = 0; i < p.count; i++) live.add(p.serial[i]);
      for (const k of this.roundOf.keys()) if (!live.has(k)) this.roundOf.delete(k);
    }
  }

  /** Keep each ghost projectile on its missile body; retire ghosts of dead missiles. */
  private syncGhosts(): void {
    if (!this.ghostOf.size) return;
    const p = this.sim.projectiles;
    for (let i = 0; i < p.count; i++) {
      if (p.owner[i] !== GHOST_OWNER) continue;
      const a = this.ghostOf.get(p.serial[i]);
      if (!a || !a.m.alive) { p.life[i] = 0; continue; }
      const b = a.m.body;
      p.px[i] = b.px; p.py[i] = b.py; p.x[i] = b.x; p.y[i] = b.y; p.vx[i] = b.vx; p.vy[i] = b.vy; p.life[i] = 1;
    }
  }

  /** Sensor sweep: who holds whom on IR and radar (A5 beat 1). */
  private sensorSweep(): void {
    const tick = this.sim.tick;
    for (const o of this.ships) {
      if (o.dead) continue;
      const seen = o.combat.seen;
      for (const t of this.ships) {
        if (t === o || t.dead) continue;
        const r = Math.hypot(t.x - o.x, t.z - o.z);
        const mask = r > 6000 ? 0 : detect(r, t.contact.ir, t.contact.radar, t.combat.jam, o.combat.eccm, t.isPlayer ? this.sensors.emission() : 0);
        const had = seen.get(t.id) ?? 0;
        if (mask) seen.set(t.id, mask); else if (had) seen.delete(t.id);
        const fresh = mask & ~had;
        if (fresh && this.hostileFast(o, t)) {
          if (fresh & IR) this.sensorEvent({ observer: o.id, contact: t.id, sensor: IR, range: r, tick });
          if (fresh & RADAR) this.sensorEvent({ observer: o.id, contact: t.id, sensor: RADAR, range: r, tick });
          if (fresh & EM) this.sensorEvent({ observer: o.id, contact: t.id, sensor: EM, range: r, tick });
        }
      }
    }
  }
  private sensorEvent(e: SensorEvent): void {
    if (this.sensorEvents.length >= MAX_SENSOR_EVENTS) this.sensorEvents.shift();
    this.sensorEvents.push(e);
  }

  private nearestHostile(s: SimShip): SimShip | null {
    let best: SimShip | null = null, bd = Infinity;
    for (const o of this.ships) {
      if (o === s || !worthEngaging(o) || !this.hostileFast(s, o)) continue;
      const d = (o.x - s.x) ** 2 + (o.z - s.z) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  private tactical(s: SimShip): TacticalSelf {
    const c = s.combat, t = this.tSelf;
    t.x = s.x; t.z = s.z; t.vx = s.vx; t.vz = s.vz; t.rot = s.rot; t.speed = s.st.speed;
    t.armour = c.hull.armour.mm;
    t.fixedRange = c.reach(m => m.role === 'gun' && !m.def.turret && m.family !== 'railgun');
    t.turretRange = c.reach(m => (m.role === 'gun' || m.role === 'beam') && m.def.turret && !m.isLauncher);
    t.standoffRange = c.reach(m => m.family === 'railgun');
    t.launcherRange = c.reach(m => m.isLauncher);
    t.hasLaunchers = t.launcherRange > 0;
    t.fixedReady = false;
    for (const m of c.mounts) if (!m.def.turret && (m.role === 'gun' || m.role === 'beam') && m.rounds >= 1 && m.cooldown < 1.2) { t.fixedReady = true; break; }
    t.mobilityKill = c.hull.mobilityKill; t.firepowerKill = c.hull.firepowerKill;
    t.phase = s.id;
    return t;
  }
  private tacticalTarget(o: SimShip): TacticalTarget {
    const t = this.tTgt;
    t.x = o.x; t.z = o.z; t.vx = o.vx; t.vz = o.vz; t.size = o.def.size; t.crippled = o.crippled;
    return t;
  }
  /** Incoming missiles aimed at `s`, with time to impact. */
  private incoming(s: SimShip): IncomingThreat[] {
    const out = this.threats; let n = 0;
    for (const a of this.missiles) {
      if (!a.m.alive || !this.threatens(a, s)) continue;
      const b = a.m.body;
      const tti = timeToImpact(s.x, s.z, s.vx, s.vz, s.radius * 2, b);
      const k = out[n] ?? (out[n] = { x: 0, z: 0, vx: 0, vz: 0, tti: 0 });
      k.x = b.x; k.z = b.y; k.vx = b.vx; k.vz = b.vy; k.tti = tti; n++;
    }
    out.length = n;
    return out;
  }

  // ------------------------------------------------------------ hits

  private handleHit(h: HitRecord): void {
    const owner = this.entities.get(h.owner);
    const mis = this.missileById.get(h.targetId);
    if (mis) { if (mis.m.alive) this.intercept(mis, owner instanceof SimShip ? owner : null); return; }
    const target = this.entities.get(h.targetId);
    if (!target) return;
    const shot = this.roundOf.get(h.serial);
    if (shot) this.roundOf.delete(h.serial);
    const w = shot?.mount.def.legacy ?? FAMILIES[h.family];
    if (target instanceof SimShip) {
      const by = owner instanceof SimShip ? owner : null;
      const ammo = shot?.ammo ?? this.familyAmmo(h.family), cal = shot?.calibreMm ?? this.familyCalibre(h.family);
      if (!ammo) return;
      const rvx = h.vx - target.vx, rvz = h.vy - target.vz;
      const u = munitionFromAmmo(ammo, realSpeed(Math.hypot(rvx, rvz)), cal);
      if (shot && shot.mount.def.effect !== 1) { u.massKg *= shot.mount.def.effect; u.fillKg *= shot.mount.def.effect; }
      this.hitShip(target, u, shot?.packet ?? 1, shot?.shield ?? w?.shield ?? 1, h.x - target.x, h.y - target.z, rvx, rvz, by);
      if (shot?.mount.role === 'pd' && by) this.combatStats.pdAntiShipHits++;
      this.flash(h.x, h.y, w?.color ?? 0xffffff, w?.kind === 'missile' ? 60 : 16, 0.25);
    } else if (!target.dead && owner instanceof SimShip && w) {
      this.hitRoid(target, w.dmg * (w.mining ?? 0.15), owner);
      this.flash(h.x, h.y, 0xc0b0a0, 14, 0.2);
    }
  }

  /** A missile shot down (PD round or laser): it dies and breaks up. */
  private intercept(mis: ArenaMissile, by: SimShip | null): void {
    mis.m.kill(); this.missileGone(mis);
    this.combatStats.intercepts++;
    if (by) by.combat.stats.intercepts++;
    const b = mis.m.body;
    this.debris.burst(b.x, b.y, b.vx, b.vy, b.mass * 0.5, 4, 30, 1, this.crng, -1);
    this.flash(b.x, b.y, 0xffe0a0, mis.torpedo ? 40 : 26, 0.25);
  }

  /** Ammo and calibre for a projectile with no recorded mount (spawned directly): the family's bridged default. */
  private familyAmmo(f: number): AmmoRecord | null { return familyMount(f)?.ammo ?? null; }
  private familyCalibre(f: number): number { return familyMount(f)?.weapon.calibreMm ?? 20; }

  private handleDebrisHit(h: HitRecord): void {
    this.combatStats.debrisHits++;
    const t = this.entities.get(h.targetId);
    if (t instanceof SimShip && !t.dead) {
      const rvx = h.vx - t.vx, rvz = h.vy - t.vz, u = this.mun;
      u.effect = 'fragment'; u.massKg = h.mass / MASS_SCALE; u.speedMps = realSpeed(Math.hypot(rvx, rvz)); u.calibreMm = 30; u.penetration = 0.5; u.fillKg = 0; u.armourMult = undefined;
      this.hitShip(t, u, 1, 1, h.x - t.x, h.y - t.z, rvx, rvz, null);
      return;
    }
    const mis = this.missileById.get(h.targetId);
    if (mis && mis.m.alive) { mis.m.kill(); this.missileGone(mis); }
  }

  /** Resolve rounds against a ship through the combat model, then hull points, events, anger and death. */
  private hitShip(s: SimShip, u: Munition, packet: number, shieldMult: number, ox: number, oz: number, rvx: number, rvz: number, by: SimShip | null): void {
    if (s.dead) return;
    const wasHostile = by?.isPlayer ? this.hostile(by, s) : true;
    const h = s.combat.hull, hull0 = s.hull, sh0 = s.shield;
    h.structure = s.hull * HULL_MJ;
    // Combat perks scale the round's energy (mass and HE fill) before it meets the shield, so overflow, penetration
    // and component damage all see the scaled hit.
    const mul = damageMul(s, by), m0 = u.massKg, f0 = u.fillKg;
    if (mul !== 1) { u.massKg = m0 * mul; u.fillKg = f0 * mul; }
    applyMunition(s, u, packet, shieldMult, ox, oz, rvx, rvz, this.crng, this.report);
    u.massKg = m0; u.fillKg = f0;
    s.hull = h.structure / HULL_MJ;
    if (!s.wasCrippled && h.crippled && s.hull > 0) {
      s.wasCrippled = true; this.combatStats.crippled++;
      if (this.combatStats.firstCrippled < 0) this.combatStats.firstCrippled = this.sim.time;
    }
    this.afterHit(s, by, hull0 - s.hull, s.shield < sh0, wasHostile, sh0 > 0);
  }

  /** A shield that was up and is now gone raises shieldDown; it is restored above a quarter of its maximum (checkShieldRestored). */
  private checkShieldRestored(s: SimShip): void {
    if (s.shieldDown && s.shield > s.st.shieldMax * 0.25) { s.shieldDown = false; bus.emit('shieldRestored', { shipId: String(s.id), isPlayer: s.isPlayer, x: s.x, z: s.z }); }
  }

  /** Non-combat damage in hull points (star heat): shields, then hull. */
  damage(s: SimShip, amt: number, w: WeaponDef | null, by: SimShip | null): void {
    if (s.dead) return;
    const wasHostile = by?.isPlayer ? this.hostile(by, s) : true;
    const hadShield = s.shield > 0;
    const res = resolveDamage(s, amt, w, by);
    this.afterHit(s, by, res.hullLost, res.shieldHit, wasHostile, hadShield);
  }

  private afterHit(s: SimShip, by: SimShip | null, hullLost: number, shieldHit: boolean, wasHostile: boolean, hadShield: boolean): void {
    if (hadShield && s.shield <= 0 && !s.shieldDown) { s.shieldDown = true; bus.emit('shieldDown', { shipId: String(s.id), isPlayer: s.isPlayer, x: s.x, z: s.z }); }
    bus.emit('hit', { targetId: String(s.id), dmg: hullLost, shield: shieldHit, x: s.x, z: s.z });
    if (by && s.ai) {
      if (by.isPlayer && !s.angry) {
        s.angry = true;
        if (!wasHostile) { commitCrime('assault', s.faction, P.sys, valueOfSize(s.def.size)); adjustRep(s.faction, -6); this.on.toast(`${FACTION[s.faction].short} will remember that`); for (const o of this.ships) if (!o.ally && o.faction === s.faction && (o.x - s.x) ** 2 + (o.z - s.z) ** 2 < 3500 ** 2) o.angry = true; }
      }
      reactToHit(s, by, this.rng.next());
    }
    if (s.isPlayer && this.hullFloor > 0) s.hull = Math.max(s.hull, s.st.hullMax * this.hullFloor);
    if (s.isPlayer && godMode()) { s.hull = s.st.hullMax; s.shield = s.st.shieldMax; } // developer menu: invulnerable
    if (s.hull <= 0) this.kill(s, by);
  }

  // ------------------------------------------------------------ combat view (HUD contract, src/sim/combat/view.ts)

  /** Read-only snapshot for the combat HUD: threat rings, ordnance trajectories, presets, own and target status. */
  combatView(): CombatView {
    const p = this.player, c = p.combat;
    const tgt = this.target && isShip(this.target) && !this.target.dead ? this.target : null;
    const ordnance: OrdnanceView[] = [];
    for (const a of this.missiles) {
      if (!a.m.alive) continue;
      const b = a.m.body, hostile = !!a.owner && a.owner !== p && (this.hostile(p, a.owner) || a.m.designated === p.id);
      const tti = timeToImpact(p.x, p.z, p.vx, p.vz, p.radius * 2, b);
      ordnance.push({ id: b.id, kind: a.torpedo ? 'torpedo' : 'missile', x: b.x, z: b.y, vx: b.vx, vz: b.vy, hostile, lockedOnPlayer: a.m.locked === p.id,
        timeToImpact: tti, path: predictPath(b.x, b.y, b.vx, b.vy, Math.min(TRAJECTORY_SECONDS, Number.isFinite(tti) ? tti : TRAJECTORY_SECONDS)) });
    }
    const pool = this.sim.projectiles;
    for (let i = 0; i < pool.count; i++) {
      const m = this.roundOf.get(pool.serial[i])?.mount;
      if (!m || (m.family !== 'railgun' && m.family !== 'rocket')) continue;
      const owner = this.entities.get(pool.owner[i]);
      if (!(owner instanceof SimShip) || owner === p) continue;
      const tti = timeToImpact(p.x, p.z, p.vx, p.vz, p.radius * 2, { id: pool.serial[i], x: pool.x[i], y: pool.y[i], vx: pool.vx[i], vy: pool.vy[i], alive: true });
      if (!Number.isFinite(tti)) continue;
      ordnance.push({ id: pool.serial[i], kind: m.family === 'railgun' ? 'slug' : 'rocket', x: pool.x[i], z: pool.y[i], vx: pool.vx[i], vz: pool.vy[i], hostile: this.hostile(p, owner),
        lockedOnPlayer: false, timeToImpact: tti, path: predictPath(pool.x[i], pool.y[i], pool.vx[i], pool.vy[i], Math.min(TRAJECTORY_SECONDS, tti)) });
    }
    const rings: RingView[] = [];
    const pd = c.reach(m => m.role === 'pd'), gun = c.reach(m => m.role === 'gun' || m.role === 'beam'), msl = c.reach(m => m.role === 'missile');
    if (pd) rings.push({ x: p.x, z: p.z, r: pd, kind: 'pd', shipId: p.id });
    if (gun) rings.push({ x: p.x, z: p.z, r: gun, kind: 'gun', shipId: p.id });
    if (msl) rings.push({ x: p.x, z: p.z, r: msl, kind: 'missile', shipId: p.id });
    for (const s of this.ships) {
      if (s === p || s.dead || !this.hostile(p, s) || !c.seen.has(s.id)) continue;
      const r = s.combat.reach(() => true);
      if (r > 0) rings.push({ x: s.x, z: s.z, r, kind: 'threat', shipId: s.id });
    }
    const contacts = [...c.seen].map(([id, mask]) => { const s = this.entities.get(id) as SimShip; return { id, x: s?.x ?? 0, z: s?.z ?? 0, ir: !!(mask & IR), radar: !!(mask & RADAR), hostile: !!s && this.hostile(p, s) }; });
    const mounts: MountView[] = c.mounts.map(m => ({
      name: m.def.weapon.name, family: m.family, ammoId: m.ammo.id, ammoName: m.ammo.name,
      rounds: Number.isFinite(m.rounds) ? Math.floor(m.rounds) : -1, maxRounds: Number.isFinite(m.maxRounds) ? m.maxRounds : -1,
      heat: m.heat.load, ready: m.cooldown <= 0 && this.mountRate(p, m) > 0 && m.rounds >= 1, role: m.role,
    }));
    return {
      tick: this.sim.tick, preset: c.preset, presets: FIRE_PRESETS.map(k => PRESET_INFO[k]),
      self: { ...this.statusOf(p, tgt), mounts, countermeasures: { ...c.cm } },
      target: tgt ? this.statusOf(tgt, p) : null,
      ordnance, rings, contacts, debris: this.debris.count,
    };
  }

  private statusOf(s: SimShip, other: SimShip | null): ShipStatusView {
    const c = s.combat, h = c.hull, a = h.armour;
    const facingTo = other ? facingOf(s.x, s.z, s.rot, other.x, other.z) : 0;
    return {
      id: s.id, armour: [a.integrity(0), a.integrity(1), a.integrity(2), a.integrity(3)], facingTo,
      structure: h.maxStructure > 0 ? s.hull / s.st.hullMax : 0,
      heatLoad: c.thermal.load, radiatorsExtended: c.thermal.extended, fatigue: c.crew.fatigue, blackout: c.crew.blackout,
      crippled: h.crippled, mobilityKill: h.mobilityKill, firepowerKill: h.firepowerKill,
      components: h.components.map(k => ({ zone: k.zone, efficiency: k.efficiency })),
    };
  }

  private kill(s: SimShip, by: SimShip | null): void {
    if (s.isPlayer && godMode()) { s.hull = s.st.hullMax; return; }
    s.dead = true; s.body.alive = false; // out of collisions now, so its own wreckage does not hit it
    this.combatStats.shipsDestroyed++;
    if (s.weapons.some(o => o.beamEmit)) { for (const o of s.weapons) o.beamEmit = false; bus.emit('beamStop', { shipId: String(s.id) }); }
    bus.emit('shipDestroyed', { shipId: String(s.id), size: s.def.size, faction: s.faction, byPlayer: !!by?.isPlayer, capital: s.def.size >= 3 && s.def.role === 'war', x: s.x, z: s.z });
    // Wreckage: simulated fragments for a few seconds, budgeted (A2).
    this.debris.burst(s.x, s.z, s.vx, s.vz, s.def.mass * 0.05, 10 + s.def.size * 10, 60, 2.5, this.crng, -1);
    const L = s.radius * 2;
    this.flash(s.x, s.z, 0xffc070, L * 5, 0.9); this.flash(s.x, s.z, 0xffffff, L * 2.5, 0.4);
    for (let i = 0; i < 4; i++) this.flash(s.x + this.rng.range(-L, L), s.z + this.rng.range(-L, L), 0xff8040, L * this.rng.range(1, 2.5), this.rng.range(0.4, 1));
    if (s.isPlayer) { P.hull = 0; this.on.dead(); return; }
    this.addWreck(s);
    if (s.story) storyShipDestroyed(this, s, by);
    if (by?.wing && !s.ally) { if (creditKill(by.wing.id, s.def.size)) this.on.toast(`${by.name} gained a level`); }
    if (s.wing) {
      const w = loseWingman(s.wing.id, this.det.sys.name);
      if (w) { this.on.toast(`Wingman lost: ${w.name}`); this.on.wingLost(w); }
      return;
    }
    if (by?.isPlayer) {
      P.kills++;
      const f = FACTION[s.faction];
      // Combat XP for pirates and factions already at war with the player, not for gunning down the lawful.
      if (f.pirate || rep(s.faction) <= REP_HOSTILE_MAX) addXp(P, 'combat', XP.kill + XP.killPerSize * s.def.size + (s.def.size >= 3 && s.def.role === 'war' ? XP.killCapital : 0));
      if (f.pirate) {
        const bounty = Math.round(s.bounty * perkFx(P).bounty);
        if (bounty) { addCredits(bounty); this.on.toast(`${s.name} destroyed. Bounty ${bounty.toLocaleString()} cr`); }
        const lf = trafficFaction(this.det.sys.id); if (FACTION[lf] && !FACTION[lf].pirate) adjustRep(lf, 1.5);
        adjustRep(s.faction, -2);
      } else { adjustRep(s.faction, -14); this.on.toast(`${s.name} destroyed. ${f.short} standing falls`); }
      if (s.missionId) { const m = P.missions.find(x => x.id === s.missionId); if (m) { if (m.type !== 'gen') m.done = true; this.on.missionDone(m); } }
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
      const qty = this.rng.int(1, 2), mul = by.isPlayer ? perkFx(P).oreYield : 1; // Mining perks: more ore per pickup
      this.dropPickup(o.x + this.rng.range(-o.r, o.r), o.z + this.rng.range(-o.r, o.r), id, mul === 1 ? qty : Math.round(qty * mul), id === 'crystal' ? 0xa090ff : id === 'ice' ? 0xc8ecff : id === 'rareearth' ? 0xd0b060 : 0x9a8878);
    };
    while (o.acc >= 55) { o.acc -= 55; bus.emit('roidCracked', { x: o.x, z: o.z, r: o.r }); if (by.isPlayer || this.rng.chance(0.3)) drop(); }
    if (o.hp <= 0) {
      o.dead = true; o.body.alive = false; this.entities.delete(o.id); this.bodiesDirty = true;
      this.flash(o.x, o.z, 0xb0a090, o.r * 4, 0.6);
      bus.emit('roidBroken', { x: o.x, z: o.z, r: o.r, byPlayer: by.isPlayer });
      for (let i = 0; i < 1 + Math.floor(o.r / 12); i++) drop();
      if (by.isPlayer) { P.depleted[o.field.id] = (P.depleted[o.field.id] || 0) + 1; addXp(P, 'mining', XP.roidBroken); }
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
        if (got > 0) { k.life = 0; if (COMMODITY[k.id]?.ore) addXp(P, 'mining', got * XP.miningPerTonne); bus.emit('pickupCollected', { commodity: k.id, qty: got, x: k.x, z: k.z }); this.on.toast(`+${got} ${COMMODITIES.find(c => c.id === k.id)!.name}`); }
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
    const bc = boardContext(this); if (bc) { this.context = bc; return; } // a crippled ship alongside: BOARD (8.2)
    const near = this.nearContact(); if (near) { this.context = { label: 'INVESTIGATE', kind: 'contact', contact: near.contactId, hint: near.label }; return; }
    const p = this.player; let best: SysBody | null = null, bd = Infinity;
    for (const b of this.det.bodies) {
      if (b.kind === 'star') continue;
      const d = Math.hypot(b.x - p.x, b.z - p.z) - b.radius; if (d < 340 && d < bd) { bd = d; best = b; }
    }
    if (best && p.cruiseF < 0.2) {
      const label = best.kind === 'station' ? 'DOCK' : best.kind === 'field' ? 'ANCHOR' : best.kind === 'derelict' ? 'BOARD' : 'ORBIT';
      this.context = { label, kind: 'body', body: best }; return;
    }
    if (this.drive.target && this.jumping <= 0) {
      // The flown interstellar drive (ISL-145): what stops it is shown on the button, and pressing it starts or cancels the spool.
      const block = this.drive.spooling ? '' : this.drive.block(this.driveCtx());
      const hint = this.drive.spooling ? `${Math.round(this.drive.charge * 100)}%${this.drive.aligned(p.rot) ? '' : ': turn to the target'}` : block || this.drive.targetName();
      this.context = { label: this.drive.spooling ? 'SPOOLING' : 'DRIVE', kind: block ? '' : 'drive', hint }; return;
    }
    const hop = this.nextHop();
    if (hop >= 0 && this.jumping <= 0) {
      // Jumps leave from gates (ISL-145): the button sets a course for the gate to the next system; flying into it makes the jump.
      const g = this.gateTo(hop), fuel = P.fuel >= this.jumpCost();
      this.context = { label: 'GATE', kind: g && fuel ? 'jump' : '', hint: !fuel ? 'No fuel: menu > Ship > Distress call' : g ? g.name : `No gate to ${galaxy()[hop].name}` };
      return;
    }
    this.context = { label: '', kind: '' };
  }

  // ------------------------------------------------------------ sensors (ISL-62)

  /** The player's sensor profile: fitted modules plus the scan strength (crew bonus included). */
  sensorProfile(): SensorProfile { return sensorProfile(P.mods, scanStrength()); }
  /** One passive pass over everything in the system. */
  senseNow(): void {
    this.sensors.sense(this.sensorProfile(), this.player.x, this.player.z, gatherObjects(this));
    if (this.target && isShip(this.target) && !this.shipKnown(this.target)) this.target = null; // a lock does not outlive the track
    // A course set on a contact follows the best estimate of where it is (it sharpens as the ship closes in).
    if (this.navContact && this.nav === this.wp && this.wp) {
      const v = this.sensors.view(this.player.x, this.player.z, false).find(c => c.id === this.navContact);
      if (v) { this.wp.x = v.x; this.wp.z = v.z; this.wp.name = v.label; } else { this.nav = null; this.autopilot = false; this.cruise = false; this.navContact = null; }
    }
  }
  private navContact: string | null = null; private wp: SysBody | null = null;
  /** ISL-147: the map coordinate or belt entry the nav pseudo-body `navPt` stands for; it rides its rails each step. */
  private navPoint: NavPoint | null = null; private navPt: SysBody | null = null;
  /**
   * Sets course for a point on rails (navPoints.ts): a coordinate tapped on the 3D system map, or a belt's entry point. Real
   * layout only. `go` engages the autopilot. Returns the message to show.
   */
  navToPoint(pt: NavPoint, go = false): string {
    const rs = this.real; if (!rs) return 'No coordinates on this chart.';
    const b: SysBody = this.navPt ?? (this.navPt = { id: pt.id, idx: -1, sysId: this.det.sys.id, kind: 'derelict', sub: 'point', name: pt.name, parent: -1, orbitR: 0, a0: 0, w: 0, radius: 0, x: 0, z: 0, sites: [], faction: 'none', seed: 0, color: 0x9fe8ff, res: {}, grav: 0, hot: false, ring: false, desc: '' });
    b.id = pt.id; b.name = pt.name; b.sysId = this.det.sys.id;
    this.navPoint = pt; this.placeNavPoint(); this.nav = b; this.navContact = null; this.target = null;
    if (go) { const p = this.player; this.autopilot = true; this.cruise = Math.hypot(b.x - p.x, b.z - p.z) > 4500 && !this.hostileNear(2200); }
    return `${go ? 'Autopilot' : 'Destination'}: ${pt.name}`;
  }
  /** The active nav point, while the nav target is one. */
  get activeNavPoint(): NavPoint | null { return this.navPt && this.nav === this.navPt ? this.navPoint : null; }
  private placeNavPoint(): void {
    const rs = this.real, pt = this.navPoint, b = this.navPt; if (!rs || !pt || !b) return;
    const [x, z] = navPointGu(rs.det, pt, galaxyNow()); b.x = x; b.z = z;
  }
  /** Id of the contact the current course was set on (null for a plain body destination). */
  navContactId(): string | null { return this.nav && this.nav === this.wp ? this.navContact : this.nav ? this.contactOfBody(this.nav) : null; }
  private contactOfBody(b: SysBody): string | null { return b.kind === 'star' || b.kind === 'planet' || b.kind === 'moon' ? null : `b:${b.id}`; }
  /**
   * A tap on a contact (the list or its marker). A resolved ship is targeted. Anything else becomes the destination: a system
   * body keeps its own nav entry, a site or an unidentified return gets a waypoint at its best position. With `go`, the
   * autopilot flies there (cruise on long legs, as the system map's Set course does).
   */
  selectContact(id: string, go: boolean): string {
    const p = this.player, v = this.sensors.view(p.x, p.z, false).find(c => c.id === id); if (!v) return 'Contact lost';
    if (v.resolved && v.shipId !== undefined && !go) {
      const s = this.ships.find(x => x.id === v.shipId && !x.dead); if (!s) return 'Contact lost';
      this.target = s; return `Targeted ${s.name}`;
    }
    if (v.resolved && v.bodyIdx !== undefined) { this.nav = this.det.bodies[v.bodyIdx]; this.navContact = null; }
    else {
      const w: SysBody = this.wp ?? (this.wp = { id: 'wp', idx: -1, sysId: this.det.sys.id, kind: 'derelict', sub: 'contact', name: v.label, parent: -1, orbitR: 0, a0: 0, w: 0, radius: 60, x: v.x, z: v.z, sites: [], faction: 'none', seed: 0, color: 0x40e0ff, res: {}, grav: 0, hot: false, ring: false, desc: '' });
      w.name = v.label; w.x = v.x; w.z = v.z; w.sysId = this.det.sys.id; this.nav = w; this.navContact = id;
    }
    this.target = null;
    if (go) { this.autopilot = true; this.cruise = v.dist > 4500 && !this.hostileNear(2200); }
    return `${go ? 'Autopilot' : 'Destination'}: ${v.label}`;
  }
  /** The ping: power, cooldown, a ring, a louder ship. Returns the message to show. */
  ping(): { ok: boolean; msg: string } {
    const p = this.player, blk = this.sensors.pingBlock(p.energy, p.st.ecap); if (blk) return { ok: false, msg: blk };
    p.energy -= pingCost(p.st.ecap);
    const r = this.sensors.ping(this.sensorProfile(), p.x, p.z, gatherObjects(this));
    bus.emit('scannerPing', { x: p.x, z: p.z });
    return r;
  }
  /** Whether a system body should be listed and drawn: derelicts stay hidden until found (a ping, or close enough to see). */
  /** Whether the sensors hold `s` as an identified ship (the player and its own ship always). Radar, tap picking and lock-on go through this. */
  shipKnown(s: SimShip): boolean { return s === this.player || this.sensors.isKnown(`s:${s.id}`); }
  bodyKnown(b: SysBody): boolean { return b.kind !== 'derelict' || this.sensors.isKnown(`b:${b.id}`) || !!P.looted['sn:found:b:' + b.id]; }
  private addWreck(s: SimShip): void {
    if (this.wrecks.length >= MAX_WRECKS) this.wrecks.shift();
    this.wrecks.push(wreckObject(this.det.sys.id, this.wreckN++, { name: s.name, x: s.x, z: s.z, size: s.def.size }));
  }
  /** A resolved, uninvestigated contact site within reach of the ship (anomaly, drifting derelict, scan site). */
  private nearContact(): { contactId: string; label: string } | null {
    const p = this.player; if (p.cruiseF >= 0.2) return null;
    for (const v of this.sensors.view(p.x, p.z, false)) {
      if (!v.resolved || !v.contactId || v.dist > CONTACT_REACH || P.looted['xp:done:' + v.contactId]) continue;
      return { contactId: v.contactId, label: v.label };
    }
    return null;
  }

  /**
   * The JUMP command (ISL-145: jumps only happen at gates). Inside the gate's capture range it passes the gate; anywhere else it sets the
   * autopilot on the gate that leads to the next system of the route, and flying into the gate makes the jump.
   */
  startJump(): void {
    const hop = this.nextHop(); if (hop < 0 || this.jumping > 0) return;
    const g = this.gateTo(hop); if (!g) { this.on.toast(`No gate here leads to ${galaxy()[hop].name}`); return; }
    const p = this.player, at = this.gatePos(g);
    if (Math.hypot(at.x - p.x, at.z - p.z) < GATE_CAPTURE_GU) { this.enterGate(g); return; }
    this.nav = this.gateBody(g); this.autopilot = true; this.target = null;
    this.on.toast(`Course set for the ${g.name}`);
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
      if (!P.visited.includes(P.sys)) { P.visited.push(P.sys); addXp(P, 'exploration', XP.firstVisit); }
      syncWorld();
      awardSurvival();
      if (P.routeTo === P.sys) P.routeTo = null;
      P.pos = null; delete P.frame; this.on.loaded(P.sys, from); bus.emit('jumpArrived', { systemId: P.sys }); this.on.jumped(from);
    }
  }

  // ------------------------------------------------------------ targeting

  /** Drop the current target (ISL-49). */
  clearTarget(): void { this.target = null; }

  /** Touch aim assist: pulling the trigger with nothing targeted locks the nearest tracked hostile in gun range. */
  private acquireHostile(): void {
    const p = this.player; let best: SimShip | null = null, bd = 6000 ** 2;
    for (const s of this.ships) {
      if (s === p || s.dead || s.ally || !this.hostile(p, s) || !this.tracked(p, s) || !this.shipKnown(s)) continue;
      const d = (s.x - p.x) ** 2 + (s.z - p.z) ** 2; if (d < bd) { bd = d; best = s; }
    }
    if (best) { this.target = best; bus.emit('lockOn', { targetId: String(best.id), kind: 'ship', hostile: true }); }
  }

  /** Where the player's first gun must aim to hit the target (world x, z), or null with no ship target or no gun. Drives the touch lead marker. */
  leadPoint(): { x: number; z: number } | null {
    const p = this.player, t = this.target; if (!t || !isShip(t) || t.dead) return null;
    const m = p.combat.mounts.find(q => q.role === 'gun' || q.role === 'beam'); if (!m) return null;
    if (m.role === 'beam') return { x: t.x, z: t.z };
    const sol = leadSolution(p.x, p.z, p.vx, p.vz, t.x, t.z, t.vx, t.vz, 0, 0, m.spec.muzzleSpeed, this.sol);
    return sol.t < 0 ? null : { x: sol.x, z: sol.y };
  }

  /** Longest reach among the player's mounts (units); 0 when unarmed. Frames the combat camera. */
  weaponRange(): number { let r = 0; for (const m of this.player.combat.mounts) if (m.def.role !== 'pd') r = Math.max(r, m.range); return r; }

  cycleTarget(hostileOnly = false): void {
    const p = this.player;
    const d2 = (o: { x: number; z: number }) => (o.x - p.x) ** 2 + (o.z - p.z) ** 2;
    const list = this.ships.filter(s => s !== p && !s.dead && !s.ally && d2(s) < 6000 ** 2 && this.shipKnown(s) && (!hostileOnly || this.hostile(p, s)))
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
