// Command track through the real fleet path (ISL-43, M3 x M4): hiring and wingman kills grant Command XP, and Command II
// and V open the second and third wingman slot in hire().
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { newPlayer, P } from '../../src/sim/game/state';
import { SHIP } from '../../src/content/tables';
import { bus, GameEvents } from '../../src/core/events';
import { candidates, hire, hireBlock, dismiss, fleetCap, maxFleetNow, killSlots, MAX_FLEET } from '../../src/sim/game/fleet';
import { hasPerk, trackTier } from '../../src/sim/progression';
import { XP, PERK_XP } from '../../src/content/data/progression';
import { SITE, fleetArena, wings } from './helpers';

let log: [string, any][] = []; let offs: (() => void)[] = [];
const watch = (...types: (keyof GameEvents)[]) => { for (const t of types) offs.push(bus.on(t, p => log.push([t, p]))); };
/** Command XP to sit exactly at the start of `tier` (0 = none). */
const commandTier = (tier: number) => { P.xp.command = tier ? PERK_XP[tier - 1] : 0; };

beforeEach(() => { newPlayer('Tester', 0); P.credits = 1e6; log = []; });
afterEach(() => { for (const o of offs) o(); offs = []; });

describe('hiring', () => {
  it('signing a wingman grants Command XP and emits xpGained', () => {
    watch('xpGained');
    const [c] = candidates(SITE, 1); expect(hire(c).ok).toBe(true);
    expect(P.xp.command).toBe(XP.wingmanHired);
    expect(log).toContainEqual(['xpGained', expect.objectContaining({ track: 'command', amount: XP.wingmanHired })]);
  });
  it('a refused hire grants nothing, and re-signing a dismissed pilot does not pay again', () => {
    const [a, b] = candidates(SITE, 1);
    expect(hire(a).ok).toBe(true); expect(hire(b).ok).toBe(false); expect(P.xp.command).toBe(XP.wingmanHired); // fleet full: no XP
    expect(dismiss(a.id).ok).toBe(true); expect(hire(a).ok).toBe(true);
    expect(P.xp.command).toBe(XP.wingmanHired);
    expect(dismiss(a.id).ok).toBe(true); expect(hire(b).ok).toBe(true); // a different pilot does
    expect(P.xp.command).toBe(2 * XP.wingmanHired);
  });
});

describe('the slot cap', () => {
  it('Command II opens the second slot and Command V the third, on top of the kill record', () => {
    P.kills = 0; const cs = candidates(SITE, 1, 3);
    expect(maxFleetNow()).toBe(1);
    expect(hire(cs[0]).ok).toBe(true);
    expect(hireBlock(cs[1])).toMatch(/Fleet full \(1\/1\)/); expect(hire(cs[1]).ok).toBe(false);
    commandTier(2); expect(hasPerk(P, 'command2')).toBe(true); expect(maxFleetNow()).toBe(2);
    expect(hire(cs[1]).ok).toBe(true);
    expect(hireBlock(cs[2])).toMatch(/Fleet full \(2\/2\)/);
    commandTier(4); expect(maxFleetNow()).toBe(4); // tiers III and IV add a slot each (Command rank)
    commandTier(5); expect(hasPerk(P, 'command5')).toBe(true); expect(maxFleetNow()).toBe(5);
    expect(hire(cs[2]).ok).toBe(true); expect(P.fleet).toHaveLength(3);
  });
  it('the perks add to the kill-record slots and never pass MAX_FLEET', () => {
    commandTier(2); expect([0, 10, 35, 80].map(fleetCap)).toEqual([0, 10, 35, 80].map(k => killSlots(k) + 1));
    commandTier(5); P.kills = 35; expect(fleetCap()).toBe(7); expect(maxFleetNow()).toBe(7); P.kills = 80; expect(fleetCap()).toBe(8); expect(maxFleetNow()).toBe(MAX_FLEET);
    let n = 0; for (let d = 1; P.fleet.length < MAX_FLEET && d < 80; d += 3) for (const c of candidates(SITE, d)) if (hire(c).ok) n++;
    expect(n).toBe(MAX_FLEET);
    const extra = candidates(SITE, 61)[0]; expect(hireBlock(extra)).toMatch(new RegExp(`Fleet full \\(${MAX_FLEET}/${MAX_FLEET}\\)`)); expect(hire(extra).ok).toBe(false);
  });
});

describe('wingman kills in the arena', () => {
  it('a kill credited to a wingman grants the pilot XP and the player Command XP', () => {
    const a = fleetArena(1); const w = wings(a)[0]; const pilot = P.fleet[0];
    const before = P.xp.command; watch('xpGained');
    const pirate = a.spawn('pirate', 'redwake', w.x + 300, w.z, SHIP.skiff);
    (a as any).kill(pirate, w);
    expect(pilot.kills).toBe(1); expect(pilot.xp + pilot.level).toBeGreaterThan(1);
    expect(P.xp.command).toBe(before + XP.wingmanKill);
    expect(log).toContainEqual(['xpGained', expect.objectContaining({ track: 'command', amount: XP.wingmanKill })]);
  });
  it('the player\'s own kills and kills of allies earn no Command XP', () => {
    const a = fleetArena(2); const [w1, w2] = wings(a); const before = P.xp.command;
    (a as any).kill(a.spawn('pirate', 'redwake', 0, 0, SHIP.skiff), a.player);
    (a as any).kill(w2, w1);
    expect(P.xp.command).toBe(before);
  });
  it('wingman kills alone can unlock Command II, which opens the next slot', () => {
    const a = fleetArena(1); P.kills = 0; const w = wings(a)[0];
    expect(maxFleetNow()).toBe(1); expect(trackTier(P, 'command')).toBeLessThan(2);
    watch('perkUnlocked');
    let kills = 0;
    while (!hasPerk(P, 'command2') && kills < 200) { (a as any).kill(a.spawn('pirate', 'redwake', w.x + 300, w.z, SHIP.skiff), w); kills++; }
    expect(hasPerk(P, 'command2')).toBe(true);
    expect(kills).toBe(Math.ceil((PERK_XP[1] - P.fleet.length * XP.wingmanHired) / XP.wingmanKill));
    expect(log.some(l => l[1].perkId === 'command2')).toBe(true);
    expect(maxFleetNow()).toBe(2);
    expect(hire(candidates(SITE, 31)[0]).ok).toBe(true); expect(P.fleet).toHaveLength(2);
  });
});
