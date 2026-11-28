// A deterministic reference engagement that composes every combat module on top of SimWorld: ships with armour,
// components, heat and crew; guns with lead + stream walking; automatic point defence; guided missiles with
// countermeasures; debris. Used by the determinism, PD-saturation and step-budget tests, and as the worked example
// for the phase-2 arena integration. Not wired into the game.
import { Rng } from '../../core/rng';
import type { WeaponRecord } from '../../content/schema';
import { kgToMass, mpsToUnits, MASS_SCALE } from '../../content/scale';
import { Body, ThrusterSpec } from '../body';
import type { HitRecord } from '../projectiles';
import { SimWorld, WeaponSpec } from '../world';
import { SIM_DT } from '../units';
import type { ArmourSpec } from './armour';
import { CombatShip, ComponentSpec, HitReport } from './components';
import { DebrisField, DEBRIS_BUDGET } from './debris';
import { CM_ID_BASE, Countermeasures, CountermeasureKind } from './ecm';
import { leadSolution, PdMountSpec, PointDefence, Solution, TrackerSpec, TrackingComputer } from './firecontrol';
import { accelG, CrewState } from './gforce';
import { ThermalSpec, ThermalSystem, WeaponHeat, WeaponHeatSpec } from './heat';
import { Contact, DEFAULT_MISSILE, Missile, MissileSpec } from './missile';
import { CombatAmmo, Munition, munitionFromAmmo, PENETRATED, realSpeed, RICOCHET, roundMassKg } from './penetration';

export interface SandboxGun {
  weapon: WeaponRecord; ammo: CombatAmmo;
  heat: WeaponHeatSpec;
  tracker?: TrackerSpec;
}

export interface SandboxShipSpec {
  team: number;
  x: number; y: number; vx?: number; vy?: number; angle?: number;
  radius: number; hullMass: number; ammoMass?: number; reactionMass?: number;
  thrusters: ThrusterSpec;
  armour: ArmourSpec; structure: number; layout?: ComponentSpec[];
  thermal: ThermalSpec;
  gun?: SandboxGun;
  /** Point-defence mounts and the round they fire. */
  pd?: { mounts: PdMountSpec[]; ammo: CombatAmmo; calibreMm: number };
  /** Missiles carried and their warhead. */
  missiles?: { count: number; spec?: MissileSpec; warhead: CombatAmmo; calibreMm: number; interval: number };
  /** Countermeasure charges per kind. */
  countermeasures?: Partial<Record<CountermeasureKind, number>>;
  /** Radar jammer strength (0 = none). */
  jam?: number;
  /** AI: hold position (no manoeuvre) - used by PD tests. */
  passive?: boolean;
}

export class SandboxShip {
  readonly index: number; // into SimWorld.bodies
  readonly body: Body;
  readonly combat: CombatShip;
  readonly thermal: ThermalSystem;
  readonly crew = new CrewState();
  readonly tracker: TrackingComputer | null;
  readonly gunHeat: WeaponHeat | null;
  readonly pd: PointDefence | null;
  gunCooldown = 0;
  missileCooldown = 0;
  missilesLeft: number;
  cm: Record<CountermeasureKind, number>;
  cmCooldown = 0;
  lastG = 0;
  constructor(readonly spec: SandboxShipSpec, index: number, body: Body, readonly gunFamily: number, readonly pdFamily: number, readonly gunWeapon: WeaponSpec | null, readonly pdWeapon: WeaponSpec | null) {
    this.index = index; this.body = body;
    this.combat = new CombatShip({ armour: spec.armour, structure: spec.structure, layout: spec.layout });
    this.thermal = new ThermalSystem(spec.thermal);
    this.tracker = spec.gun ? new TrackingComputer(spec.gun.tracker ?? { sigma: 0.02, jitter: 0.004, walkGain: 0.3 }) : null;
    const hp = this.combat.components.findIndex(c => c.zone === 'hardpoint');
    this.gunHeat = spec.gun ? new WeaponHeat(spec.gun.heat, hp) : null;
    if (this.gunHeat) this.thermal.addWeapon(this.gunHeat);
    this.pd = spec.pd ? new PointDefence(spec.pd.mounts) : null;
    this.missilesLeft = spec.missiles?.count ?? 0;
    this.cm = { chaff: spec.countermeasures?.chaff ?? 0, flare: spec.countermeasures?.flare ?? 0, decoy: spec.countermeasures?.decoy ?? 0 };
  }
  get team(): number { return this.spec.team; }
  get alive(): boolean { return this.body.alive; }
}

export interface SandboxStats {
  gunShots: number; pdShots: number; missilesLaunched: number; intercepts: number; missileHits: number; missilesExpired: number; debrisKills: number;
  penetrations: number; ricochets: number; cookOffs: number; shipsDestroyed: number; debrisHits: number; decoyed: number;
}

export interface SandboxOptions { seed?: number; projectileCapacity?: number; missileCapacity?: number; debrisBudget?: number; arenaRadius?: number }

const SHIP_ID0 = 1, MISSILE_ID0 = 100000;

/** Deterministic multi-module combat sandbox. All randomness from seeded Rngs; fixed SIM_DT steps. */
export class CombatSandbox {
  readonly world: SimWorld;
  /** Combat-resolution RNG (penetration rolls, cook-offs, seekers, PD aim), separate from the world's. */
  readonly rng: Rng;
  readonly ships: SandboxShip[] = [];
  readonly missiles: Missile[] = [];
  readonly debris: DebrisField;
  readonly cms = new Countermeasures(96);
  readonly stats: SandboxStats = { gunShots: 0, pdShots: 0, missilesLaunched: 0, intercepts: 0, missileHits: 0, missilesExpired: 0, debrisKills: 0, penetrations: 0, ricochets: 0, cookOffs: 0, shipsDestroyed: 0, debrisHits: 0, decoyed: 0 };
  readonly arenaRadius: number;
  /** Munition per projectile family (index = family). */
  private readonly rounds: { ammo: CombatAmmo; calibreMm: number }[] = [];
  private readonly missileWarhead: { ammo: CombatAmmo; calibreMm: number }[] = [];
  private readonly missileShooter: number[] = [];
  private readonly teamById = new Map<number, number>();
  private readonly shipById = new Map<number, SandboxShip>();
  private readonly missileById = new Map<number, Missile>();
  private readonly contacts: Contact[] = [];
  private readonly report = new HitReport();
  private readonly sol = new Solution();
  private readonly mun: Munition = { effect: 'kinetic', massKg: 0, speedMps: 0, calibreMm: 0, penetration: 1, fillKg: 0 };
  private readonly threats: Body[] = [];
  private vx0 = new Float64Array(0);
  private vy0 = new Float64Array(0);

  constructor(o: SandboxOptions = {}) {
    this.world = new SimWorld({ seed: o.seed ?? 1, projectileCapacity: o.projectileCapacity });
    this.rng = new Rng(((o.seed ?? 1) ^ 0x9e3779b9) >>> 0);
    this.debris = new DebrisField(o.debrisBudget ?? DEBRIS_BUDGET);
    this.arenaRadius = o.arenaRadius ?? 3000;
    this.rounds.push({ ammo: null as unknown as CombatAmmo, calibreMm: 0 }); // family 0 unused
    for (let i = 0; i < (o.missileCapacity ?? 60); i++) {
      const m = new Missile(DEFAULT_MISSILE, MISSILE_ID0 + i, -1, -1, 0, 0, 0, 0);
      m.kill();
      this.world.addBody(m.body);
      this.missiles.push(m); this.missileWarhead.push({ ammo: null as unknown as CombatAmmo, calibreMm: 0 }); this.missileShooter.push(-1);
      this.missileById.set(m.body.id, m);
    }
    this.world.projectiles.canCollide = (owner, target) => {
      const a = this.teamById.get(owner), b = this.teamById.get(target.id);
      return a === undefined || b === undefined || a !== b;
    };
    this.world.onHit = h => this.onHit(h);
  }

  private family(ammo: CombatAmmo, calibreMm: number): number {
    for (let i = 1; i < this.rounds.length; i++) if (this.rounds[i].ammo === ammo && this.rounds[i].calibreMm === calibreMm) return i;
    this.rounds.push({ ammo, calibreMm });
    return this.rounds.length - 1;
  }

  addShip(spec: SandboxShipSpec): SandboxShip {
    const id = SHIP_ID0 + this.ships.length;
    const body = new Body({
      id, x: spec.x, y: spec.y, vx: spec.vx ?? 0, vy: spec.vy ?? 0, angle: spec.angle ?? 0, radius: spec.radius,
      hullMass: spec.hullMass, ammoMass: spec.ammoMass ?? 50, reactionMass: spec.reactionMass ?? 100, thrusters: spec.thrusters,
    });
    const index = this.world.addBody(body);
    let gunFamily = 0, pdFamily = 0, gw: WeaponSpec | null = null, pw: WeaponSpec | null = null;
    if (spec.gun) {
      gunFamily = this.family(spec.gun.ammo, spec.gun.weapon.calibreMm);
      const speed = mpsToUnits(spec.gun.weapon.muzzleVelocity * spec.gun.ammo.velocityFactor);
      gw = { family: gunFamily, projectileMass: kgToMass(roundMassKg(spec.gun.ammo, spec.gun.weapon.calibreMm)), muzzleSpeed: speed, radius: 0.5, life: Math.min(4, 1500 / speed), spread: 0 };
    }
    if (spec.pd) {
      pdFamily = this.family(spec.pd.ammo, spec.pd.calibreMm);
      const s = spec.pd.mounts[0];
      pw = { family: pdFamily, projectileMass: kgToMass(roundMassKg(spec.pd.ammo, spec.pd.calibreMm)), muzzleSpeed: s?.muzzleSpeed ?? 800, radius: 0.6, life: (s?.range ?? 400) / (s?.muzzleSpeed ?? 800), spread: 0 };
    }
    const s = new SandboxShip(spec, index, body, gunFamily, pdFamily, gw, pw);
    this.ships.push(s);
    this.teamById.set(id, spec.team);
    this.shipById.set(id, s);
    this.contacts.push({ id, x: 0, y: 0, vx: 0, vy: 0, radar: 1, ir: 1, jam: 0, decoy: false, team: spec.team, radius: spec.radius });
    return s;
  }

  /** Launch one missile from ship `from` at ship `to`. Returns the missile or null (no missiles / no free slot). */
  launch(from: SandboxShip, to: SandboxShip, spec?: MissileSpec): Missile | null {
    const ms = from.spec.missiles;
    if (!ms || from.missilesLeft <= 0 || !from.alive) return null;
    const slot = this.missiles.findIndex(m => !m.alive);
    if (slot < 0) return null;
    const m = this.missiles[slot], b = from.body;
    const a = Math.atan2(to.body.y - b.y, to.body.x - b.x) + (this.rng.next() - 0.5) * 0.6;
    const d = b.radius + 2;
    m.reset(m.body.id, from.team, to.body.id, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, b.vx + Math.cos(a) * 40, b.vy + Math.sin(a) * 40, spec ?? ms.spec ?? DEFAULT_MISSILE);
    this.teamById.set(m.body.id, from.team);
    this.missileWarhead[slot] = { ammo: ms.warhead, calibreMm: ms.calibreMm }; this.missileShooter[slot] = from.body.id;
    from.missilesLeft--;
    this.stats.missilesLaunched++;
    return m;
  }

  private nearestEnemy(s: SandboxShip): SandboxShip | null {
    let best: SandboxShip | null = null, bd = Infinity;
    for (const o of this.ships) {
      if (!o.alive || o.team === s.team) continue;
      const d = Math.hypot(o.body.x - s.body.x, o.body.y - s.body.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  private refreshContacts(): void {
    const c = this.contacts;
    c.length = this.ships.length;
    for (let i = 0; i < this.ships.length; i++) {
      const s = this.ships[i], k = c[i], b = s.body;
      k.x = b.x; k.y = b.y; k.vx = b.vx; k.vy = b.vy;
      k.radar = b.alive ? (b.radius / 4) * s.thermal.crossSection : 0;
      k.ir = b.alive ? s.thermal.irSignature(Math.max(0, b.input.throttle)) : 0;
      k.jam = s.spec.jam ?? 0;
    }
    for (let i = 0; i < this.cms.count; i++) {
      c.push({
        id: this.cms.id[i], x: this.cms.x[i], y: this.cms.y[i], vx: this.cms.vx[i], vy: this.cms.vy[i],
        radar: this.cms.signature(i, 'radar'), ir: this.cms.signature(i, 'ir'), jam: 0, decoy: true, team: -1, radius: 0, // seen by every seeker
      });
    }
  }

  /** Advance one fixed step. */
  step(): void {
    const dt = SIM_DT, rng = this.rng;
    this.refreshContacts();
    // AI, fire control, heat, crew (before physics).
    for (const s of this.ships) {
      if (!s.alive) continue;
      const b = s.body, tgt = this.nearestEnemy(s);
      const c = s.combat;
      const inp = b.input;
      // Manoeuvre: face the enemy, keep inside the arena, jink; cripples drift.
      if (c.mobilityKill || s.crew.blackout || s.spec.passive) { inp.throttle = 0; inp.turn = 0; inp.strafe = 0; }
      else if (tgt) {
        const toC = Math.hypot(b.x, b.y) > this.arenaRadius;
        const want = toC ? Math.atan2(-b.y, -b.x) : Math.atan2(tgt.body.y - b.y, tgt.body.x - b.x);
        let e = want - b.angle; e = Math.atan2(Math.sin(e), Math.cos(e));
        inp.turn = Math.max(-1, Math.min(1, e * 3));
        const phase = (this.world.tick + s.index * 37) % 600;
        inp.throttle = phase < 200 ? 1 : phase < 300 ? -0.5 : 0.3;
        inp.strafe = phase < 400 ? 0 : (s.index % 2 ? 1 : -1);
      }
      // Radiators out when hot, in when cool.
      if (s.thermal.load > 0.5) s.thermal.extended = true; else if (s.thermal.load < 0.2) s.thermal.extended = false;
      s.thermal.radiatorEfficiency = c.components.some(k => k.zone === 'radiator') ? Math.max(0.2, c.zoneEfficiency('radiator')) : 1;
      const rep = s.thermal.step(dt, Math.max(0, inp.throttle), rng, r => r.int(c.components.length));
      if (rep.shipMJ > 0 && rep.shipComponent >= 0) c.damageComponent(rep.shipComponent, rep.shipMJ, rng, this.report);
      if (s.gunHeat && rep.weaponMJ[0] > 0 && s.gunHeat.component >= 0) c.damageComponent(s.gunHeat.component, rep.weaponMJ[0], rng, this.report);
      // Damage control.
      c.repair(dt, 0.15, s.crew.repairFactor * Math.max(0.2, c.zoneEfficiency('crew')));
      // Gun: lead + walked stream; rate cut by heat and hardpoint damage.
      if (s.gunWeapon && s.tracker && s.gunHeat && tgt && !c.firepowerKill && !s.crew.blackout) {
        s.gunCooldown -= dt;
        if (s.tracker.target !== tgt.body.id) s.tracker.acquire(tgt.body.id, rng);
        s.tracker.noise = 1 / Math.max(0.2, s.crew.accuracyFactor);
        const hpEff = s.gunHeat.component >= 0 ? c.components[s.gunHeat.component].efficiency : 1;
        const rate = (s.spec.gun!.weapon.rpm / 60) * s.gunHeat.rateFactor * hpEff;
        if (rate > 0 && s.gunCooldown <= 0 && Math.hypot(tgt.body.x - b.x, tgt.body.y - b.y) < s.gunWeapon.muzzleSpeed * s.gunWeapon.life) {
          const sol = leadSolution(b.x, b.y, b.vx, b.vy, tgt.body.x, tgt.body.y, tgt.body.vx, tgt.body.vy, 0, 0, s.gunWeapon.muzzleSpeed, this.sol);
          if (sol.t >= 0 && this.world.fire(s.index, s.gunWeapon, s.tracker.aim(sol.angle, rng))) {
            s.gunHeat.fired(); this.stats.gunShots++; s.tracker.walk();
          }
          s.gunCooldown += 1 / rate;
          if (s.gunCooldown < 0) s.gunCooldown = 0;
        }
      }
      // Missiles.
      const ms = s.spec.missiles;
      if (ms && tgt && s.missilesLeft > 0 && !c.firepowerKill) {
        s.missileCooldown -= dt;
        if (s.missileCooldown <= 0) { this.launch(s, tgt); s.missileCooldown = ms.interval; }
      }
      // Point defence against enemy missiles.
      if (s.pd && s.pdWeapon) {
        const th = this.threats; th.length = 0;
        for (const m of this.missiles) if (m.alive && m.team !== s.team) th.push(m.body);
        const rf = c.powerless ? 0 : 1;
        for (const mt of s.pd.mounts) mt.rateFactor = rf;
        if (th.length) s.pd.step(dt, b.x, b.y, b.vx, b.vy, b.radius * 2, th, rng, (_mi, angle) => {
          const ok = this.world.fire(s.index, s.pdWeapon!, angle);
          if (ok) this.stats.pdShots++;
          return ok;
        });
      }
      // Countermeasures: when an enemy missile is locked on us and close.
      s.cmCooldown -= dt;
      if (s.cmCooldown <= 0) {
        for (const m of this.missiles) {
          if (!m.alive || m.team === s.team || m.locked !== b.id) continue;
          if (Math.hypot(m.body.x - b.x, m.body.y - b.y) > 600) continue;
          const kind: CountermeasureKind | null = m.spec.seeker === 'ir' ? (s.cm.flare > 0 ? 'flare' : s.cm.decoy > 0 ? 'decoy' : null)
            : m.spec.seeker === 'radar' ? (s.cm.chaff > 0 ? 'chaff' : s.cm.decoy > 0 ? 'decoy' : null) : null;
          if (kind && this.cms.deploy(kind, b.x, b.y, b.vx, b.vy, b.id, rng) !== -1) { s.cm[kind]--; s.cmCooldown = 1; }
          break;
        }
      }
    }
    // Missile guidance (velocity only; the world integrates positions).
    for (const m of this.missiles) {
      if (!m.alive) continue;
      const was = m.locked;
      m.guide(dt, this.contacts, rng);
      if (!m.alive) { this.stats.missilesExpired++; continue; }
      if (m.locked !== was && m.locked >= CM_ID_BASE) this.stats.decoyed++;
    }
    // Physics: flight, projectiles, swept hits (dispatched to onHit).
    const n = this.ships.length;
    if (this.vx0.length !== n) { this.vx0 = new Float64Array(n); this.vy0 = new Float64Array(n); }
    const vx0 = this.vx0, vy0 = this.vy0;
    for (let i = 0; i < n; i++) { vx0[i] = this.ships[i].body.vx; vy0[i] = this.ships[i].body.vy; }
    this.world.step(dt);
    this.cms.step(dt);
    // Fuzes after positions moved.
    this.refreshContacts();
    for (let i = 0; i < this.missiles.length; i++) {
      const m = this.missiles[i];
      if (!m.alive) continue;
      const hit = m.fuze(dt, this.contacts);
      if (hit === -1) continue;
      const tgt = this.shipById.get(hit);
      if (!tgt || !tgt.alive) continue;
      const b = m.body, rvx = b.vx - tgt.body.vx, rvy = b.vy - tgt.body.vy;
      const wh = this.missileWarhead[i], am = munitionFromAmmo(wh.ammo, realSpeed(Math.hypot(rvx, rvy)), wh.calibreMm);
      this.applyHit(tgt, am, b.x - tgt.body.x, b.y - tgt.body.y, rvx, rvy);
      this.stats.missileHits++;
    }
    // Debris.
    this.debris.step(dt, this.world.bodies, this.world.hash, h => this.onDebrisHit(h));
    // Crew g-load from this step's velocity change.
    for (let i = 0; i < this.ships.length; i++) {
      const s = this.ships[i];
      if (!s.alive) continue;
      s.lastG = accelG(vx0[i], vy0[i], s.body.vx, s.body.vy, dt);
      s.crew.step(dt, s.lastG);
    }
  }

  private applyHit(s: SandboxShip, m: Munition, ox: number, oy: number, rvx: number, rvy: number): void {
    const r = s.combat.hit(m, ox, oy, rvx, rvy, s.body.angle, this.rng, this.report);
    if (r.impact.outcome === PENETRATED) this.stats.penetrations++;
    else if (r.impact.outcome === RICOCHET) this.stats.ricochets++;
    this.stats.cookOffs += r.cookOffs;
    if (s.combat.destroyed && s.body.alive) this.destroyShip(s);
  }

  private destroyShip(s: SandboxShip): void {
    const b = s.body;
    b.alive = false;
    this.stats.shipsDestroyed++;
    this.debris.burst(b.x, b.y, b.vx, b.vy, b.hullMass * 0.05, 40, 60, 2.5, this.rng, -1);
  }

  private onHit(h: HitRecord): void {
    const ship = this.shipById.get(h.targetId);
    const round = this.rounds[h.family];
    if (ship) {
      if (!ship.alive || !round) return;
      const rvx = h.vx - ship.body.vx, rvy = h.vy - ship.body.vy;
      const m = munitionFromAmmo(round.ammo, realSpeed(Math.hypot(rvx, rvy)), round.calibreMm);
      this.applyHit(ship, m, h.x - ship.body.x, h.y - ship.body.y, rvx, rvy);
      return;
    }
    const mis = this.missileById.get(h.targetId);
    if (mis && mis.alive) {
      mis.kill();
      this.stats.intercepts++;
      this.debris.burst(mis.body.x, mis.body.y, mis.body.vx, mis.body.vy, mis.body.mass * 0.5, 4, 30, 1, this.rng, -1);
    }
  }

  private onDebrisHit(h: HitRecord): void {
    this.stats.debrisHits++;
    const ship = this.shipById.get(h.targetId);
    if (ship && ship.alive) {
      const rvx = h.vx - ship.body.vx, rvy = h.vy - ship.body.vy;
      const m = this.mun;
      m.effect = 'fragment'; m.massKg = h.mass / MASS_SCALE; m.speedMps = realSpeed(Math.hypot(rvx, rvy)); m.calibreMm = 30; m.penetration = 0.5; m.fillKg = 0;
      this.applyHit(ship, m, h.x - ship.body.x, h.y - ship.body.y, rvx, rvy);
      return;
    }
    const mis = this.missileById.get(h.targetId);
    if (mis && mis.alive) { mis.kill(); this.stats.debrisKills++; }
  }

  /** FNV-1a hash over the world snapshot plus every combat module's state. */
  hash(): string {
    let h = parseInt(this.world.snapshotHash(), 16) >>> 0;
    const f64 = new Float64Array(1), u32 = new Uint32Array(f64.buffer);
    const mixU = (u: number): void => { h = Math.imul(h ^ (u >>> 0), 0x01000193) >>> 0; };
    const mix = (v: number): void => { f64[0] = v; mixU(u32[0]); mixU(u32[1]); };
    mixU(this.rng.getState());
    for (const s of this.ships) {
      mix(s.combat.structure); mix(s.thermal.heat); mix(s.crew.fatigue); mixU(s.missilesLeft);
      for (let f = 0; f < 4; f++) { mix(s.combat.armour.mm[f]); mixU(s.combat.armour.tiles[f]); }
      for (const c of s.combat.components) { mix(c.hp); mix(c.disabledFor); mix(c.ammoMJ); }
      if (s.gunHeat) mix(s.gunHeat.heat);
    }
    for (const m of this.missiles) { mixU(m.alive ? 1 : 0); mixU(m.locked); mix(m.body.reactionMass); }
    const d = this.debris.pool;
    mixU(d.count);
    for (let i = 0; i < d.count; i++) { mix(d.x[i]); mix(d.y[i]); mix(d.mass[i]); }
    mixU(this.cms.count);
    for (let i = 0; i < this.cms.count; i++) { mix(this.cms.x[i]); mix(this.cms.life[i]); }
    for (const k of Object.values(this.stats)) mixU(k);
    return h.toString(16).padStart(8, '0');
  }
}
