// Boarding live, crippled ships (design 8.2, ISL-59): who can be boarded, the seeded resolution model, the crew hook,
// and the live arena flow (approach, clamp, AI response, law, outcomes in the arena).
import { describe, it, expect, afterEach } from 'vitest';
import { FACTION, SHIP } from '../../src/content/tables';
import { BASE_PACK, BOARDING } from '../../src/content';
import { validatePack } from '../../src/content/validate';
import { validateBoarding } from '../../src/content/validateBoarding';
import { P, newPlayer } from '../../src/sim/game/state';
import { Arena, SimShip } from '../../src/sim/game/arena';
import { galaxy } from '../../src/sim/game/galaxy';
import { trafficFaction } from '../../src/sim/game/war';
import { SIM_DT } from '../../src/sim/units';
import { migrateSave } from '../../src/save/migrate';
import {
  BoardChoice, BoardContext, BoardTarget, BoardingEncounter, applyBoardingDelta, boardBlock, boardingOptions, boardingStrength, canBoard,
  clampBlock, defendersOf, resolveBoarding, setBoardingContent, setBoardingStrengthSource, startBoarding, stormChance, surrenderChance,
} from '../../src/sim/game/boarding';
import { beginBoarding, boardCandidate, chooseBoarding, clampOf, currentEncounter, takeEncounter, targetOf, boardable } from '../../src/sim/game/arenaBoarding';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };

afterEach(() => { setBoardingStrengthSource(null); setBoardingContent(null); });

const CTX: BoardContext = { cargoFree: 100, fleetRoom: true, day: 10 };
const pirateHull = Object.values(SHIP).find(s => s.size === 1 && s.cargo > 0)!.id;
function target(o: Partial<BoardTarget> = {}): BoardTarget {
  return { id: 7, name: 'Red Gull', faction: 'redwake', ship: pirateHull, mods: SHIP[pirateHull].stdModules ?? ['reactor1'], role: 'pirate',
    hullFrac: 0.4, crewEff: 1, mobilityKill: true, dead: false, own: false, ...o };
}
/** Plays `choices` from the start, taking each while it is available. */
function play(t: BoardTarget, seed: number, choices: BoardChoice[], strength?: number): BoardingEncounter {
  let e = startBoarding(t, seed, strength, 'concord');
  for (const c of choices) { if (e.step === 'done') break; const r = resolveBoarding(e, c, CTX); if (!r.error) e = r.encounter; }
  return e;
}

describe('who can be boarded', () => {
  it('a ship that is not crippled cannot be boarded', () => {
    expect(canBoard(target({ mobilityKill: false }))).toBe(false);
    expect(boardBlock(target({ mobilityKill: false }))).toMatch(/not disabled/i);
  });
  it('a crippled ship (drive or reactor down) can be boarded', () => {
    expect(canBoard(target())).toBe(true);
    expect(boardBlock(target())).toBe('');
  });
  it('wrecks and your own ships cannot be boarded', () => {
    expect(canBoard(target({ dead: true }))).toBe(false);
    expect(canBoard(target({ own: true }))).toBe(false);
  });
  it('the clamp needs the hulls close and the speeds matched', () => {
    const tu = BOARDING.tuning;
    expect(clampBlock(tu.clampRange + 1, 0)).toMatch(/close/i);
    expect(clampBlock(0, tu.clampSpeed + 1)).toMatch(/match speed/i);
    expect(clampBlock(tu.clampRange, tu.clampSpeed)).toBe('');
  });
});

describe('resolution model', () => {
  it('outcomes are deterministic under a seed', () => {
    const seq: BoardChoice[] = ['storm', 'storm', 'storm', 'prisoners', 'salvage'];
    for (const seed of [1, 42, 9001, 123456]) {
      const a = play(target(), seed, seq), b = play(target(), seed, seq);
      expect(a).toEqual(b);
      expect(a.step).not.toBe('approach'); // something happened
    }
  });
  it('different seeds give different encounters', () => {
    const texts = new Set<string>(), outcomes = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const e = play(target(), seed, ['storm']);
      texts.add(e.text); outcomes.add(`${e.step}|${e.total.marinesLost}|${e.hold.map(c => c.id + c.qty).join()}`);
    }
    expect(texts.size).toBeGreaterThan(1); expect(outcomes.size).toBeGreaterThan(5);
  });
  it('storming gets likelier with more boarding strength and fewer defenders', () => {
    expect(stormChance(8, 3)).toBeGreaterThan(stormChance(4, 3));
    expect(stormChance(4, 1.5)).toBeGreaterThan(stormChance(4, 3));
    expect(stormChance(4, 0)).toBe(1); expect(stormChance(0, 3)).toBe(0);
  });
  it('crew-zone damage thins the defenders; warships hold more than freighters', () => {
    expect(defendersOf(target({ crewEff: 0 }))).toBeLessThan(defendersOf(target({ crewEff: 1 })));
    expect(defendersOf(target({ role: 'patrol' }))).toBeGreaterThan(defendersOf(target({ role: 'trader' })));
  });
  it('the Ashen Court never surrenders', () => {
    expect(surrenderChance(100, 1, 'ashen')).toBe(0);
    expect(surrenderChance(100, 1, 'concord')).toBeGreaterThan(0.5);
    const e = resolveBoarding(startBoarding(target({ faction: 'ashen' }), 5), 'demand', CTX).encounter;
    expect(e.step).toBe('approach'); expect(e.demanded).toBe(true);
    expect(boardingOptions(e, CTX).find(o => o.choice === 'demand')!.available).toBe(false);
  });
  it('an unavailable choice changes nothing', () => {
    const e = startBoarding(target(), 3);
    const r = resolveBoarding(e, 'capture', CTX);
    expect(r.error).not.toBe(''); expect(r.encounter).toBe(e);
    const full = resolveBoarding(e, 'cut', { ...CTX, cargoFree: 0 });
    expect(full.error).toMatch(/hold is full/i);
  });
  it('a lost storm costs the boarding party and hull; a won one hands over the ship', () => {
    let lost = 0, won = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = resolveBoarding(startBoarding(target(), seed), 'storm', CTX);
      if (r.encounter.step === 'approach') { lost++; expect(r.delta.marinesLost).toBeGreaterThan(0); expect(r.delta.hull).toBeGreaterThan(0); expect(r.encounter.strength).toBeLessThan(BOARDING.tuning.baseStrength); }
      else { won++; expect(r.encounter.step).toBe('crew'); expect(r.delta.xp).toBeGreaterThan(0); }
    }
    expect(lost).toBeGreaterThan(0); expect(won).toBeGreaterThan(0);
  });
  it('pirate prisoners pay a bounty and freed captives earn local standing', () => {
    let seen = false;
    for (let seed = 1; seed <= 80 && !seen; seed++) {
      const e = play(target(), seed, ['demand', 'storm', 'storm', 'storm', 'storm']);
      if (e.step !== 'crew' || !e.captives) continue;
      const r = resolveBoarding(e, 'prisoners', CTX);
      expect(r.delta.prisoners).toBeGreaterThan(0); expect(r.delta.credits).toBe(r.delta.prisoners * BOARDING.tuning.prisonerBounty);
      expect(r.delta.freed).toBe(e.captives); expect(r.delta.rep.concord).toBe(BOARDING.tuning.freedRep);
      seen = true;
    }
    expect(seen).toBe(true);
  });
  it('capture is refused when the fleet is full or the hull too big', () => {
    const e = play(target({ faction: 'concord', role: 'trader' }), 11, ['demand', 'storm', 'storm', 'storm', 'release']);
    expect(e.step).toBe('ship');
    expect(boardingOptions(e, { ...CTX, fleetRoom: false }).find(o => o.choice === 'capture')!.reason).toMatch(/fleet full/i);
    const big = Object.values(SHIP).find(s => s.size > BOARDING.tuning.captureMaxSize)!;
    const eb = { ...e, target: { ...e.target, ship: big.id } };
    expect(boardingOptions(eb, CTX).find(o => o.choice === 'capture')!.reason).toMatch(/too big/i);
  });
});

describe('crew hook (ISL-27 wires marines here)', () => {
  it('defaults to the no-crew strength', () => { expect(boardingStrength()).toBe(BOARDING.tuning.baseStrength); });
  it('takes a source, and falls back on a bad value', () => {
    setBoardingStrengthSource(() => 12); expect(boardingStrength()).toBe(12);
    expect(startBoarding(target(), 1).strength).toBe(12);
    setBoardingStrengthSource(() => NaN); expect(boardingStrength()).toBe(BOARDING.tuning.baseStrength);
    setBoardingStrengthSource(() => -3); expect(boardingStrength()).toBe(BOARDING.tuning.baseStrength);
  });
  it('more marines win more storms over the same seeds', () => {
    const wins = (s: number) => { let n = 0; for (let seed = 1; seed <= 100; seed++) if (resolveBoarding(startBoarding(target({ role: 'patrol' }), seed, s), 'storm', CTX).encounter.step === 'crew') n++; return n; };
    expect(wins(16)).toBeGreaterThan(wins(4));
  });
});

describe('applying outcomes to the player', () => {
  it('a captured prize joins the fleet and survives a save round trip', () => {
    newPlayer('Tester', 0); P.kills = 100;
    const e = play(target({ faction: 'concord', role: 'trader' }), 11, ['demand', 'storm', 'storm', 'storm', 'release']);
    const r = resolveBoarding(e, 'capture', CTX);
    expect(r.error).toBe('');
    const got = applyBoardingDelta(r.delta, r.encounter);
    expect(got.prize).not.toBeNull(); expect(P.fleet).toHaveLength(1);
    expect(P.fleet[0].ship).toBe(pirateHull);
    const back = migrateSave(JSON.parse(JSON.stringify(P)))!;
    expect(back.fleet.map(w => w.id)).toEqual([P.fleet[0].id]);
  });
  it('a save with no boarding activity loads unchanged (boarding adds no save field)', () => {
    newPlayer('Tester', 0);
    const raw = JSON.parse(JSON.stringify(P));
    expect(Object.keys(migrateSave(raw)!).sort()).toEqual(Object.keys(raw).sort());
  });
});

describe('content', () => {
  it('the authored pack validates, with and without the boarding table', () => {
    const e: string[] = []; validateBoarding(BOARDING, new Set(Object.keys(FACTION)), e); expect(e).toEqual([]);
    const { boarding, ...old } = BASE_PACK; void boarding;
    expect(validatePack(old).errors.filter(x => x.startsWith('boarding'))).toEqual([]);
  });
  it('the validator rejects a broken boarding table', () => {
    const bad = JSON.parse(JSON.stringify(BOARDING));
    bad.tuning.roleMult.wizard = 1; bad.tuning.resolve.nobody = 0.5; bad.tuning.exponent = -1; bad.tuning.crewBySize = [1, 2];
    delete bad.text.stormWin; bad.text.intro = ['Hello {captain}']; bad.pilots = [''];
    const e: string[] = []; validateBoarding(bad, new Set(Object.keys(FACTION)), e);
    for (const m of ['roleMult: unknown role', "unknown faction 'nobody'", 'exponent', 'crewBySize', 'text.stormWin', '{captain}', 'pilots']) expect(e.join('\n')).toContain(m);
    expect(validatePack({ ...BASE_PACK, boarding: bad }).ok).toBe(false);
  });
});

// ------------------------------------------------------------------ live arena

const PARK = { x: 40000, z: 40000 };
function arenaAt(sys = 0, seed = 1): Arena {
  newPlayer('Tester', sys); P.clock = 100 + seed; P.pos = { ...PARK }; P.hull = 1e9; P.credits = 1e6; P.kills = 100;
  const a = new Arena(); a.load(P.sys, -1); a.ambient = false;
  for (const s of a.ships) if (!s.isPlayer) s.dead = true;
  a.step(SIM_DT);
  a.player.x = PARK.x; a.player.z = PARK.z; a.player.vx = a.player.vz = 0;
  return a;
}
function alongside(a: Arena, role: 'pirate' | 'trader', faction: string): SimShip {
  const p = a.player, s = a.spawn(role, faction, p.x + p.radius + 60, p.z);
  s.vx = s.vz = 0; s.angry = false; if (s.ai) { s.ai.tgt = null; s.ai.state = 'travel'; s.ai.dest = null; }
  return s;
}
const cripple = (s: SimShip) => { for (const c of s.combat.hull.components) if (c.zone === 'drive' || c.zone === 'hardpoint') c.hp = 0; };
const run = (a: Arena, n: number) => { for (let i = 0; i < n; i++) a.step(SIM_DT); };
const clampSteps = () => Math.ceil(BOARDING.tuning.clampSeconds / SIM_DT) + 2;

describe('boarding in the live arena', () => {
  it('a live, able ship offers no BOARD and refuses the clamp; crippled, it does', () => {
    const a = arenaAt(); const s = alongside(a, 'pirate', 'redwake');
    run(a, 1);
    expect(a.context.kind).not.toBe('board'); expect(boardable(s)).toBe(false);
    expect(beginBoarding(a)).not.toBe(''); expect(clampOf(a)).toBeNull();
    cripple(s); run(a, 1);
    expect(targetOf(s).mobilityKill).toBe(true);
    expect(a.context.kind).toBe('board'); expect(a.context.ship).toBe(s); expect(a.context.label).toBe('BOARD');
  });
  it('approach, clamp, encounter, capture: the prize joins the fleet and flies with you', () => {
    const a = arenaAt(); const s = alongside(a, 'pirate', 'redwake'); cripple(s); run(a, 1);
    setBoardingStrengthSource(() => 1000); // overwhelming party (read when the clamp locks): the storm cannot fail
    expect(beginBoarding(a)).toBe(''); expect(clampOf(a)?.ship).toBe(s);
    run(a, clampSteps());
    const e = takeEncounter(a)!; expect(e).not.toBeNull(); expect(takeEncounter(a)).toBeNull(); // shown once
    expect(e.target.id).toBe(s.id); expect(e.lawful).toBe(false);
    for (const c of ['storm', 'release', 'capture'] as BoardChoice[]) { const r = chooseBoarding(a, c)!; expect(r.error).toBe(''); }
    expect(currentEncounter(a)).toBeNull();
    expect(P.fleet).toHaveLength(1);
    run(a, 1);
    expect(a.ships.includes(s)).toBe(false);
    expect(a.ships.some(x => x.wing?.id === P.fleet[0].id)).toBe(true);
  });
  it('another able hostile nearby stops the clamp', () => {
    const a = arenaAt(); const s = alongside(a, 'pirate', 'redwake'); cripple(s); run(a, 1);
    const foe = a.spawn('pirate', 'redwake', a.player.x + 800, a.player.z); foe.angry = true;
    expect(beginBoarding(a)).toMatch(/under fire/i);
    foe.dead = true; run(a, 1);
    expect(beginBoarding(a)).toBe('');
    const foe2 = a.spawn('pirate', 'redwake', a.player.x + 800, a.player.z); foe2.angry = true;
    run(a, 2); expect(clampOf(a)).toBeNull(); expect(takeEncounter(a)).toBeNull();
  });
  it('the clamp holds the hulls together and the AI comes to the boarded ship\'s aid', () => {
    const a = arenaAt(); const s = alongside(a, 'pirate', 'redwake'); cripple(s); s.vx = 5; run(a, 1);
    const friend = a.spawn('pirate', 'redwake', a.player.x + 3000, a.player.z);
    expect(beginBoarding(a)).toBe('');
    expect(friend.angry).toBe(true); expect(friend.ai!.tgt).toBe(a.player); expect(friend.hunt).toBe(true);
    run(a, 3); expect(a.player.vx).toBeCloseTo(s.vx, 6);
  });
  it('boarding a lawful ship is piracy: bounty, standing and a police response', () => {
    const sys = galaxy().findIndex((g, i) => { const f = trafficFaction(i); return !!FACTION[f] && !FACTION[f].pirate && !g.capital; });
    const a = arenaAt(sys); const owner = trafficFaction(sys);
    const s = alongside(a, 'trader', owner); cripple(s); run(a, 1);
    P.rep[owner] = 20; P.bounty = {};
    const before = a.ships.length, rep0 = P.rep[owner];
    setBoardingStrengthSource(() => 1000);
    expect(beginBoarding(a)).toBe('');
    // The crime and the police come when the hatch is cut, so police summoned for it cannot break the clamp.
    expect(P.bounty[owner] ?? 0).toBe(0); expect(a.ships.some(x => x.law)).toBe(false);
    run(a, clampSteps());
    expect(clampOf(a)).toBeNull();
    const e = takeEncounter(a)!; expect(e).not.toBeNull(); expect(e.lawful).toBe(true); expect(e.target.id).toBe(s.id);
    expect(P.bounty[owner]).toBeGreaterThan(0); expect(P.rep[owner]).toBeLessThan(rep0);
    expect(a.ships.filter(x => x.law).length).toBe(BOARDING.tuning.policeResponse);
    expect(a.ships.length).toBeGreaterThan(before);
    const bounty = P.bounty[owner];
    run(a, 120); // police closing in while the encounter is open: it stays open
    expect(currentEncounter(a)).not.toBeNull();
    for (const c of ['storm', 'release', 'adrift'] as BoardChoice[]) expect(chooseBoarding(a, c)!.error).toBe('');
    expect(currentEncounter(a)).toBeNull(); expect(boardable(s)).toBe(false);
    expect(P.bounty[owner]).toBe(bounty); // one boarding, one crime
  });
  it('a lawful clamp broken off by an existing threat is no crime, and a retry summons no extra police', () => {
    const sys = galaxy().findIndex((g, i) => { const f = trafficFaction(i); return !!FACTION[f] && !FACTION[f].pirate && !g.capital; });
    const a = arenaAt(sys); const owner = trafficFaction(sys);
    const s = alongside(a, 'trader', owner); cripple(s); run(a, 1);
    P.bounty = {};
    expect(beginBoarding(a)).toBe('');
    const foe = a.spawn('pirate', 'redwake', a.player.x + 800, a.player.z); foe.angry = true;
    run(a, 2); expect(clampOf(a)).toBeNull();
    expect(P.bounty[owner] ?? 0).toBe(0); expect(a.ships.some(x => x.law)).toBe(false);
    foe.dead = true; run(a, 1);
    expect(beginBoarding(a)).toBe(''); run(a, clampSteps());
    expect(takeEncounter(a)).not.toBeNull();
    expect(a.ships.filter(x => x.law && !x.dead).length).toBe(BOARDING.tuning.policeResponse);
  });
  it('the same arena seed boards the same way', () => {
    const once = () => {
      const a = arenaAt(0, 7); const s = alongside(a, 'pirate', 'redwake'); cripple(s); run(a, 1);
      beginBoarding(a); run(a, clampSteps()); takeEncounter(a);
      const out: unknown[] = [];
      for (const c of ['storm', 'storm', 'storm', 'storm', 'prisoners', 'salvage'] as BoardChoice[]) { const r = chooseBoarding(a, c); if (r && !r.error) out.push(r.delta); }
      return { out, credits: P.credits, cargo: { ...P.cargo } };
    };
    expect(once()).toEqual(once());
  });
  it('a stripped hulk is left adrift and cannot be boarded twice; leaving without boarding keeps it boardable', () => {
    const a = arenaAt(); const s = alongside(a, 'pirate', 'redwake'); cripple(s); run(a, 1);
    beginBoarding(a); run(a, clampSteps()); takeEncounter(a);
    chooseBoarding(a, 'leave'); run(a, 1);
    expect(boardable(s)).toBe(true); expect(boardCandidate(a)?.ship).toBe(s);
    setBoardingStrengthSource(() => 1000);
    beginBoarding(a); run(a, clampSteps()); expect(takeEncounter(a)!.strength).toBe(1000);
    for (const c of ['storm', 'release', 'adrift'] as BoardChoice[]) chooseBoarding(a, c);
    run(a, 1);
    expect(a.ships.includes(s)).toBe(true); expect(s.ai).toBeNull(); expect(boardable(s)).toBe(false);
    expect(a.context.kind).not.toBe('board');
  });
});
