// ISL-63 switch-over: the live arena on the real star-system layout. A new game starts beside the capital's trade hub,
// stations hold still while they orbit at km/s (co-moving frame), the origin follows the ship (floating origin), the
// autopilot's D2 cruise drive crosses AU to another world in minutes and hands back in orbit range, saves keep the ship
// with its body through docked time, belt patches grow mineable rocks around the ship, NPCs ride their body, hostiles
// interdict, and the whole thing is deterministic.
import { describe, it, expect, afterAll } from 'vitest';
import { newPlayer, P } from '../../src/sim/game/state';
import { Arena, DEFAULT_BUDGETS, SimShip } from '../../src/sim/game/arena';
import { galaxy, hubStart, systemDetail } from '../../src/sim/game/galaxy';
import { setLayout } from '../../src/sim/game/layout';
import { REBASE_GU } from '../../src/sim/game/arenaReal';
import type { RealGameBody } from '../../src/sim/game/realDetail';
import { KM_PER_GU } from '../../src/sim/game/scale';
import { ASTRO } from '../../src/content/data/astro';
import { SHIP } from '../../src/content/tables';
import { SIM_DT } from '../../src/sim/units';
import { gatherObjects, wreckObject } from '../../src/sim/game/sensorObjects';
import { rangeText, ContactView } from '../../src/sim/game/sensors';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterAll(() => setLayout('legacy'));

const home = () => galaxy().find(s => s.capital && s.faction === 'concord')!;
/** As main.ts starts a new game: real layout, beside the capital's trade hub, measured from the hub. The side of the hub
 *  follows its orbit (hubStart), so every scenario here takes the first one: the same start. */
let start0: ReturnType<typeof hubStart> | null = null;
function realStart(): Arena {
  newPlayer('Tester', home().id, 'real');
  const s = start0 ??= hubStart(P.sys); P.pos = { ...s.pos }; P.frame = s.frame; P.hull = 1e9;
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
    P.clock += 3 * 86400;   // three days of orbit time: the station has gone round its world many times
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
  it('a planetary ring is a live belt: rocks and the HUD read it at mid-ring, not inside the planet or beyond the ring', () => {
    setLayout('real');
    const sys = galaxy().find(s => systemDetail(s.id).bodies.some(b => (b as RealGameBody).realKind === 'planet' && b.ring))!;
    expect(sys).toBeTruthy();
    newPlayer('Tester', sys.id, 'real'); P.hull = 1e9;
    const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); quiet(a);
    const pl = a.det.bodies.find(b => (b as RealGameBody).realKind === 'planet' && b.ring)!;
    const gb = a.real!.det.belts.find(g => g.belt.kind === 'ring' && a.det.bodies[g.parentIdx] === pl)!;
    const at = (gu: number) => a.real!.beltAt(pl.x + gu, pl.z);
    const mid = at((gb.inner + gb.outer) / 2);
    expect(mid?.belt.id).toBe(gb.belt.id); expect(mid!.density).toBeGreaterThan(0.5);
    expect(a.real!.view(pl.x + (gb.inner + gb.outer) / 2, pl.z).belt?.kind).toBe('ring');
    expect(at(gb.inner * 0.9)?.belt.id).not.toBe(gb.belt.id);
    expect(at(gb.outer * 1.1)?.belt.id).not.toBe(gb.belt.id);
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

describe('sensors on the real layout (ISL-62 with ISL-63)', () => {
  it('a floating-origin shift moves wrecks and what the sensors hold with everything else', () => {
    const a = realStart(); quiet(a);
    const p = a.player;
    a.wrecks.push(wreckObject(P.sys, 0, { name: 'Test', x: p.x + 120, z: p.z + 40, size: 1 }));
    a.senseNow();
    const before = a.sensors.view(p.x, p.z, false).find(c => c.id === `w:${P.sys}:0`)!;
    expect(before).toBeTruthy();
    const t0 = a.sensors.tracks.get(`w:${P.sys}:0`)!, ox = t0.ox, px0 = p.x, pz0 = p.z;
    a.shiftAll(-30000, 12000);
    expect(p.x).toBeCloseTo(px0 - 30000, 6); expect(p.z).toBeCloseTo(pz0 + 12000, 6);
    const after = a.sensors.view(p.x, p.z, false).find(c => c.id === `w:${P.sys}:0`)!;
    expect(after.x - p.x).toBeCloseTo(before.x - px0, 6); expect(after.z - p.z).toBeCloseTo(before.z - pz0, 6);
    expect(after.dist).toBeCloseTo(before.dist, 6);
    expect(a.wrecks[0].x - p.x).toBeCloseTo(120, 6); expect(a.wrecks[0].z - p.z).toBeCloseTo(40, 6);
    expect(a.sensors.tracks.get(`w:${P.sys}:0`)!.ox).toBeCloseTo(ox - 30000, 6);
    a.senseNow();   // the next pass sees the wreck where it now is: no jump
    const next = a.sensors.view(p.x, p.z, false).find(c => c.id === `w:${P.sys}:0`)!;
    expect(next.x).toBeCloseTo(after.x, 6); expect(next.z).toBeCloseTo(after.z, 6);
  });
  it('exploration contacts sit at a fixed place from the star, wherever the co-moving frame puts the star', () => {
    const a = realStart(); quiet(a);
    const star = a.det.bodies[0], rel = (o: { x: number; z: number }) => [o.x - star.x, o.z - star.z];
    const c0 = gatherObjects(a).filter(o => o.id.startsWith('x:')).map(rel);
    a.shiftAll(-40000, 25000);
    const c1 = gatherObjects(a).filter(o => o.id.startsWith('x:')).map(rel);
    expect(c1).toEqual(c0);
    for (const [x, z] of c0) expect(Math.hypot(x, z)).toBeLessThanOrEqual(a.det.extent * 0.9 + 1);
  });
  it('contact distances read in km and AU on the real layout, and unchanged game units on the legacy one', () => {
    const v = { resolved: true, dist: 50000, lo: 0, hi: 0 } as ContactView, band = { resolved: false, dist: 0, lo: 2000, hi: 3500 } as ContactView;
    setLayout('real'); expect(rangeText(v)).toBe('1,000 km'); expect(rangeText(v, ' gu')).toBe('1,000 km'); expect(rangeText(band)).toBe('40 km to 70 km');
    setLayout('legacy'); expect(rangeText(v)).toBe('50k'); expect(rangeText(v, ' gu')).toBe('50k gu'); expect(rangeText(band, ' u')).toBe('2.0k to 3.5k u');
  });
});
