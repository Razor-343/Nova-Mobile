// ISL-63 switch-over: the live arena on the real star-system layout. A new game starts beside the capital's trade hub,
// stations hold still while they orbit at km/s (co-moving frame), the origin follows the ship (floating origin), the
// autopilot's D2 cruise drive crosses AU to another world in minutes and hands back in orbit range, saves keep the ship
// with its body through docked time, belt patches grow mineable rocks around the ship, NPCs ride their body, hostiles
// interdict, and the whole thing is deterministic.
import { describe, it, expect, afterAll } from 'vitest';
import { newPlayer, P } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS, SimShip } from '../../src/sim/game/arena';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { setLayout } from '../../src/sim/game/layout';
import { REBASE_GU } from '../../src/sim/game/arenaReal';
import type { RealGameBody } from '../../src/sim/game/realDetail';
import { KM_PER_GU } from '../../src/sim/game/scale';
import { ASTRO } from '../../src/content/data/astro';
import { SHIP } from '../../src/content/tables';
import { SIM_DT } from '../../src/sim/units';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterAll(() => setLayout('legacy'));

const home = () => galaxy().find(s => s.capital && s.faction === 'concord')!;
/** As main.ts starts a new game: real layout, beside the capital's trade hub, measured from the hub. */
function realStart(): Arena {
  newPlayer('Tester', home().id, 'real');
  const hub = systemDetail(P.sys).bodies.find(b => b.sub === 'tradehub')!;
  P.pos = { x: 250, z: 110 }; P.frame = hub.id; P.hull = 1e9;
  const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); return a;
}
/** No traffic: the scenario is the player and the system. */
function quiet(a: Arena) { a.ambient = false; for (const s of a.ships) if (!s.isPlayer) s.dead = true; a.step(SIM_DT); }
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('a new game on the real layout', () => {
  it('starts beside the trade hub, offers DOCK, and keeps the arena near the origin', () => {
    const a = realStart(); quiet(a);
    expect(a.real).not.toBeNull(); expect(P.layout).toBe('real');
    const hub = a.det.bodies.find(b => b.sub === 'tradehub')!;
    expect(dist(a.player, hub)).toBeLessThan(300);
    for (let i = 0; i < 10; i++) a.step(SIM_DT);
    expect(a.context.label).toBe('DOCK'); expect(a.context.body).toBe(hub);
    expect(Math.hypot(a.player.x, a.player.z)).toBeLessThan(REBASE_GU);
  });
  it('the hub holds still in the arena while it orbits its world at km/s (co-moving frame)', () => {
    const a = realStart(); quiet(a);
    const hub = a.det.bodies.find(b => b.sub === 'tradehub')! as RealGameBody;
    expect(hub.w * hub.orbitR * KM_PER_GU).toBeGreaterThan(1);   // true orbital speed, km/s
    const x0 = hub.x, z0 = hub.z;
    for (let i = 0; i < 600; i++) a.step(SIM_DT);
    expect(Math.hypot(hub.x - x0, hub.z - z0)).toBeLessThan(1);
    expect(a.real!.frameBody).toBe(hub);
  });
});

describe('autopilot cruise between worlds', () => {
  it('crosses to another world in 1-5 minutes on the one clock, drops into orbit range, origin following the ship', () => {
    // The capital is a one-planet red-dwarf system (most stars are), so fly a hop in the first system with two landable worlds.
    newPlayer('Tester', home().id, 'real');
    const landable = (b: { kind: string; sub: string }) => b.kind === 'planet' && b.sub !== 'gas' && b.sub !== 'icegiant';
    const sys = galaxy().find(g => systemDetail(g.id).bodies.filter(b => landable(b) && (b as RealGameBody).realKind === 'planet').length >= 2)!;
    const worlds = systemDetail(sys.id).bodies.filter(b => landable(b) && (b as RealGameBody).realKind === 'planet');
    const [from, dest] = worlds;
    P.sys = sys.id; P.frame = from.id; P.pos = { x: from.radius + 500, z: 0 }; P.hull = 1e9;
    const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); quiet(a);
    const startGap = dist(dest, a.player) * KM_PER_GU;
    a.nav = dest; a.autopilot = true;
    const t0 = P.clock; let maxR = 0, engaged = false, maxKms = 0;
    while (a.autopilot && P.clock - t0 < 420) {
      a.step(SIM_DT);
      maxR = Math.max(maxR, Math.hypot(a.player.x, a.player.z));
      if (a.real!.cruise.mode === 'cruise') { engaged = true; maxKms = Math.max(maxKms, a.real!.cruise.speedKms); }
    }
    const took = P.clock - t0;
    expect(engaged).toBe(true);
    expect(a.autopilot, `still flying after ${took.toFixed(0)} s, ${(dist(dest, a.player) * KM_PER_GU).toFixed(0)} km left of ${startGap.toFixed(0)}`).toBe(false);
    expect(took).toBeGreaterThan(20); expect(took).toBeLessThan(330);
    expect(maxKms).toBeGreaterThan(1e4);                               // AU in minutes: far beyond any torch drive
    expect(maxR).toBeLessThan(REBASE_GU * 1.001);                      // the floating origin kept up all the way
    expect(dist(a.player, dest) - dest.radius).toBeLessThan(340);     // orbit range
    a.step(SIM_DT); expect(a.context.label).toBe('ORBIT'); expect(a.context.body).toBe(dest);
    expect(a.real!.frameBody).toBe(dest);
  }, 60000);
  it('a hostile inside the interdiction range stops the drive charging', () => {
    const a = realStart(); quiet(a);
    const toasts: string[] = []; a.on.toast = m => { toasts.push(m); };
    for (let i = 0; i < 200; i++) a.step(SIM_DT);   // fly clear of the hub's mass lock first
    a.player.x += 3000; a.step(SIM_DT);
    const def = SHIP['skiff'], s = a.spawnCombatant({ def, faction: 'redwake', x: a.player.x + (ASTRO.cruiseInterdictKm / KM_PER_GU) * 0.5, z: a.player.z, mounts: [] });
    s.angry = true;
    a.cruise = true; a.step(SIM_DT);
    expect(a.cruise).toBe(false); expect(a.real!.cruising).toBe(false);
    expect(toasts.some(t => /hostile/i.test(t))).toBe(true);
  });
  it('the station mass-locks the drive until the ship is clear of it', () => {
    const a = realStart(); quiet(a);
    const toasts: string[] = []; a.on.toast = m => { toasts.push(m); };
    a.cruise = true; a.step(SIM_DT);
    expect(a.cruise).toBe(false); expect(toasts.some(t => /Mass locked/.test(t))).toBe(true);
  });
});

describe('saves on the real layout', () => {
  it('keep the ship with its body through docked days, when orbits have moved everything', () => {
    const a = realStart(); quiet(a);
    for (let i = 0; i < 120; i++) a.step(SIM_DT);
    const frame = a.real!.frameBody, off = { x: a.player.x - frame.x, z: a.player.z - frame.z };
    expect(P.frame).toBe(frame.id); expect(P.pos!.x).toBeCloseTo(off.x, 6); expect(P.pos!.z).toBeCloseTo(off.z, 6);
    P.day += 3;   // docked trading: the station has gone round its world many times
    const b = new Arena(DEFAULT_BUDGETS); b.load(P.sys, -1);
    const f2 = b.det.bodies.find(x => x.id === frame.id)!;
    expect(b.player.x - f2.x).toBeCloseTo(off.x, 3); expect(b.player.z - f2.z).toBeCloseTo(off.z, 3);
  });
});

describe('belts, traffic and determinism', () => {
  it('inside a dense belt patch mineable rocks appear around the ship, and go when it leaves', () => {
    const a = realStart(); quiet(a);
    const patch = a.det.bodies.find(b => (b as RealGameBody).realKind === 'patch')!;
    expect(patch).toBeTruthy();
    a.player.x = patch.x; a.player.z = patch.z; a.step(SIM_DT); a.step(SIM_DT);
    expect(a.roids.length).toBeGreaterThanOrEqual(4);
    for (const o of a.roids) expect(dist(o, a.player)).toBeLessThan(2000);
    expect(a.real!.beltAt(a.player.x, a.player.z)).not.toBeNull();
    a.player.x += patch.radius * 3; a.step(SIM_DT); a.step(SIM_DT);
    expect(a.roids.length).toBe(0);
  });
  it('NPCs ride the body they are near instead of drifting off at orbital speed', () => {
    const a = realStart(); quiet(a);
    // A moon or planet that is not the frame body moves through the arena; a ship parked beside it keeps its distance.
    const b = a.det.bodies.filter(x => (x.kind === 'moon' || x.kind === 'planet') && x !== a.real!.frameBody)[0];
    const s: SimShip = a.spawnCombatant({ def: SHIP['skiff'], faction: 'independent', x: b.x + b.radius + 500, z: b.z, mounts: [] });
    s.hunt = false; s.ai!.state = 'travel'; s.ai!.dest = b;
    const d0 = dist(s, b);
    for (let i = 0; i < 300; i++) a.step(SIM_DT);
    expect(Math.abs(dist(s, b) - d0)).toBeLessThan(400 * 5);   // sublight drift only, not km/s orbital motion
  });
  it('is deterministic: the same start and inputs give the same state', () => {
    const run = () => { const a = realStart(); a.input.up = true; for (let i = 0; i < 600; i++) a.step(SIM_DT); return a.stateHash(); };
    expect(run()).toBe(run());
  });
  it('a jump arrival lands beyond the jump limit, which is outside the star drop-out zone', () => {
    const a = realStart(); quiet(a);
    const from = galaxy()[P.sys].links[0], b = new Arena(DEFAULT_BUDGETS);
    P.pos = null; delete P.frame; P.sys = galaxy()[from].links.includes(P.sys) ? P.sys : P.sys;
    b.load(P.sys, from);
    const star = b.det.bodies[0];
    expect(b.starDist(b.player.x, b.player.z)).toBeGreaterThan(b.jumpLimit());
    expect(b.jumpLimit()).toBeGreaterThan(star.radius * ASTRO.cruiseArriveRadii);
  });
});
