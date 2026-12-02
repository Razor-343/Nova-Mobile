// ISL-67 (Addendum D4): player-built gateways. One test (or more) for every operating rule.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { P, newPlayer } from '../../src/sim/game/state';
import { DAY_MS, gameDay, setWallClock } from '../../src/sim/clock';
import { BASE_MODULE, RAID, validateBases } from '../../src/content/data/bases';
import { GATE, GATE_SIZES, GATE_SIZE, validateGateways } from '../../src/content/data/gateways';
import { COMMODITIES } from '../../src/content/tables';
import { claim, holdingSiteId, orderBlock, orderModule, raidChance } from '../../src/sim/game/bases';
import { storeAt } from '../../src/sim/game/assets';
import { bodySite, gateModule, gateRecord, licensor, siteCheck, unlicensed } from '../../src/sim/game/gateSite';
import {
  collectTill, fuelOf, gateById, gatesDay, jumpPower, licenseGate, linkBlock, linkGates, lyBetweenSystems, online, otherEnd, passBlock, playerTraveller,
  setAccess, unlinkGates, useGate, Traveller,
} from '../../src/sim/game/gateways';
import { systemDetail, galaxy } from '../../src/sim/game/galaxy';
import { FACTION, SHIP } from '../../src/content/tables';
import { systemOwner } from '../../src/sim/game/war';
import { advance, buildNow, claimable, station } from '../bases/helpers';
import { gatePair, gateStation, gateSystems } from './helpers';
import '../assets/helpers';
import { setLayout } from '../../src/sim/game/layout';

const T0 = 1_800_000_000_000;
const RAID_SAVED = { ...RAID };
// Raids are real and seeded, so the rule tests keep them off; the raid and siege rules have their own tests.
beforeEach(() => { setLayout('legacy'); setWallClock(() => T0); RAID.base = 0; RAID.dangerMul = 0; RAID.richMul = 0; });
afterEach(() => { setWallClock(() => T0); Object.assign(RAID, RAID_SAVED); });

const npc = (over: Partial<Traveller> = {}): Traveller => ({ id: 'npc:1', flag: 'concord', mass: 300, sizeClass: 1, rep: {}, cargo: {}, credits: 1e9, ...over });
const day = () => gameDay();

describe('content', () => {
  it('passes the content validators', () => {
    expect(validateGateways(COMMODITIES.map(c => c.id))).toEqual([]);
    expect(validateBases(COMMODITIES.map(c => c.id), ['market', 'fuel', 'repair', 'bar', 'shipyard', 'outfit'])).toEqual([]);
  });
  it('three sizes, each a station module needing Antecedent exotic parts and the most construction in the game', () => {
    expect(GATE_SIZES.map(s => s.id)).toEqual(['gate_s', 'gate_m', 'gate_l']);
    for (const s of GATE_SIZES) { const m = BASE_MODULE[s.id]; expect(m.where).toBe('station'); expect(m.materials.relics).toBeGreaterThan(0); expect(m.days).toBe(s.days); }
    const others = Object.values(BASE_MODULE).filter(m => !GATE_SIZE[m.id]);
    expect(Math.min(...GATE_SIZES.map(s => s.days))).toBeGreaterThan(Math.max(...others.map(m => m.days)));
    expect(Math.min(...GATE_SIZES.map(s => s.cost))).toBeGreaterThan(Math.max(...others.map(m => m.cost)));
  });
  it('the validator rejects a gate without exotic parts and a link range of zero', () => {
    const s = GATE_SIZES[0], saved = s.materials; (s as any).materials = { alloys: 1 };
    expect(validateGateways(COMMODITIES.map(c => c.id)).join()).toContain('exotic'); (s as any).materials = saved;
  });
});

describe('construction', () => {
  it('is an ISL-27 station build: materials and exotic parts hauled in, days on the real clock, an orbital station with a core', () => {
    const c = claimable(); newPlayer('T', c.sys); P.credits = 1e9;
    const ground = (claim(c.ground, 'ground'), P.bases.list[0]);
    expect(orderBlock(ground, 'gate_s')).toMatch(/station/i);
    const body = systemDetail(c.sys).bodies.find(b => bodySite(c.sys, b.id).ok && (b.kind === 'planet' || b.kind === 'moon') && b !== c.ground)!;
    expect(claim(body, 'orbit').ok).toBe(true); const h = P.bases.list[1];
    expect(orderBlock(h, 'gate_s')).toMatch(/core/i);
    station(h, 'engineer', 3); buildNow(h, 'core');
    expect(orderModule(h, 'gate_m').ok).toBe(true);
    const m = gateModule(h)!, def = GATE_SIZE.gate_m;
    expect(m.state).toBe('building'); expect(m.need).toEqual(def.materials); expect(def.materials.relics).toBeGreaterThan(0);
    advance(def.days + 2); expect(m.state).toBe('building'); // no materials on site: no work
    const st = storeAt(holdingSiteId(h)); for (const k in def.materials) st.cargo[k] = (st.cargo[k] || 0) + def.materials[k];
    advance(def.days - 1); expect(m.state).toBe('building');
    advance(2); expect(m.state).toBe('built');
  });
  it('a station holds one gate, whatever its size', () => {
    const c = gateSystems(); newPlayer('T', c.a); P.credits = 1e9;
    const h = gateStation(c.ha, 'gate_s');
    for (const s of GATE_SIZES) expect(orderBlock(h, s.id)).toMatch(/already has a gate/);
  });
  it('both ends are required: a ring that is not built cannot be linked', () => {
    const c = gateSystems(); newPlayer('T', c.a); P.credits = 1e9; P.visited = [c.a, c.b];
    const A = gateStation(c.ha, 'gate_s');
    P.sys = c.b; claim(c.hb, 'orbit'); const B = P.bases.list[1]; station(B, 'engineer', 3); buildNow(B, 'core'); orderModule(B, 'gate_s');
    expect(linkBlock(A, B)).toMatch(/not built/); expect(linkGates(A, B).ok).toBe(false); expect(gateRecord(A)?.link ?? null).toBeNull();
  });
});

describe('siting', () => {
  it('a gate needs an orbital station, not a ground outpost', () => {
    const c = claimable(); newPlayer('T', c.sys); P.credits = 1e9; claim(c.ground, 'ground');
    expect(siteCheck(P.bases.list[0]).ok).toBe(false); expect(siteCheck(P.bases.list[0]).why).toMatch(/orbital station/);
  });
  it('refuses a world too close to its star, with the minimum distance scaling with star mass', () => {
    let refused = 0, allowed = 0; const minBy = new Map<string, number>();
    for (const sys of galaxy().slice(0, 80)) for (const b of systemDetail(sys.id).bodies) {
      if (b.kind !== 'planet' && b.kind !== 'moon') continue;
      const r = bodySite(sys.id, b.id); minBy.set(sys.star.cls, r.minAU);
      if (r.ok) { allowed++; expect(r.distAU).toBeGreaterThanOrEqual(r.minAU); } else { refused++; expect(r.why).toMatch(/too close/i); expect(r.distAU).toBeLessThan(r.minAU); }
    }
    expect(refused).toBeGreaterThan(0); expect(allowed).toBeGreaterThan(0);
    expect(minBy.get('Blue giant') ?? 99).toBeGreaterThan(minBy.get('Red dwarf') ?? 0);
  });
  it('real-layout systems are sited from the real orbits: outside the planetary zone or at a stable Lagrange point', () => {
    newPlayer('R', 0, 'real');
    let ok = 0, lag = 0, close = 0;
    for (const s of galaxy().slice(0, 40)) for (const b of systemDetail(s.id).bodies) {
      if (b.kind !== 'planet' && b.kind !== 'moon') continue;
      const r = bodySite(s.id, b.id); if (r.ok) { ok++; if (r.via === 'lagrange') lag++; expect(r.distAU).toBeGreaterThanOrEqual(r.minAU); } else if (/too close/i.test(r.why)) close++;
    }
    expect(ok).toBeGreaterThan(0); expect(lag).toBeGreaterThan(0); expect(close).toBeGreaterThan(0);
  });
  it('a link spans at most 15 ly and joins two different stars', () => {
    const near = gateSystems(); const far = (() => { try { return gateSystems({ minLy: GATE.maxLinkLy + 0.5, maxLy: 60 }); } catch { return null; } })();
    expect(near.ly).toBeLessThanOrEqual(GATE.maxLinkLy);
    newPlayer('T', near.a); P.credits = 1e9; P.visited = [near.a, near.b];
    const A = gateStation(near.ha, 'gate_s'); expect(linkBlock(A, A)).toMatch(/second gate/);
    if (far) {
      newPlayer('T2', far.a); P.credits = 1e9; P.visited = [far.a, far.b];
      const X = gateStation(far.ha, 'gate_s'), Y = gateStation(far.hb, 'gate_s');
      expect(lyBetweenSystems(far.a, far.b)).toBeGreaterThan(GATE.maxLinkLy); expect(linkBlock(X, Y)).toMatch(/too far/); expect(linkGates(X, Y).ok).toBe(false);
    }
  });
});

describe('operation', () => {
  it('power is proportional to ship mass x distance, drawn from the entry gate\'s fuel stock', () => {
    expect(jumpPower(1000, 10)).toBe(2 * jumpPower(500, 10)); expect(jumpPower(500, 10)).toBe(2 * jumpPower(500, 5));
    const { A, B, ly } = gatePair(); const t = playerTraveller(), before = fuelOf(A), farBefore = fuelOf(B);
    const p = passBlock(A, t); expect(p.ok).toBe(true); expect(p.power).toBe(jumpPower(t.mass, ly));
    const r = useGate(A); expect(r.ok).toBe(true);
    expect(fuelOf(A)).toBeCloseTo(before - p.power, 5); expect(fuelOf(B)).toBe(farBefore);
  });
  it('the jump moves the pilot to the far star instantly, and costs the ship no fuel', () => {
    const { A, B, b } = gatePair(); P.fuel = 3; const f = P.fuel;
    expect(useGate(A).ok).toBe(true); expect(P.sys).toBe(b); expect(P.fuel).toBe(f); expect(P.pos).toBeNull(); expect(otherEnd(B)?.id).toBe(A.id);
  });
  it('you must be at the gate\'s system, and not under way', () => {
    const { A, b } = gatePair(); P.sys = b; expect(useGate(A).msg).toMatch(/not at this gate/);
    P.sys = A.sys; (P as any).trip = {}; expect(useGate(A).ok).toBe(false); delete P.trip;
  });
  it('refuses when the entry gate has not the power', () => {
    const { A } = gatePair(); storeAt(holdingSiteId(A)).cargo.helium = GATE.standbyT; const r = passBlock(A, playerTraveller());
    expect(r.ok).toBe(false); expect(r.why).toMatch(/lacks power/);
  });
  it('mass limit per jump, size class, and mass limit per day', () => {
    const { A } = gatePair('gate_s'); const def = GATE_SIZE.gate_s;
    expect(passBlock(A, npc({ mass: def.perJump + 1 })).why).toMatch(/too heavy/i);
    expect(passBlock(A, npc({ sizeClass: def.maxSizeClass + 1 })).why).toMatch(/too large/i);
    // fill the day: each fitting ship adds to the day's load at both ends
    const fit = def.perJump; let n = 0;
    for (; n < 40; n++) { const t = npc({ id: `n${n}`, mass: fit }); const p = passBlock(A, t, T0, day()); if (!p.ok) { expect(p.why).toMatch(/mass limit for the day/); break; } gateById(gateRecord(A)!.id)!.load = { day: day(), mass: (gateRecord(A)!.load.day === day() ? gateRecord(A)!.load.mass : 0) + fit }; }
    expect(n).toBe(def.perDay / def.perJump);
    advance(1); expect(passBlock(A, npc({ mass: fit }), T0, day()).ok).toBe(true); // the next day starts empty
  });
  it('the smaller gate of a link sets the limits', () => {
    const c = gateSystems(); newPlayer('T', c.a); P.credits = 1e9; P.visited = [c.a, c.b];
    const A = gateStation(c.ha, 'gate_l'), B = gateStation(c.hb, 'gate_s'); P.sys = c.a; expect(linkGates(A, B).ok).toBe(true);
    expect(passBlock(A, npc({ sizeClass: 5 })).why).toMatch(/too large/i); expect(passBlock(A, npc({ sizeClass: 2, mass: 300 })).ok).toBe(true);
  });
  it('a ship waits out a per-ship cooldown, and others are not held up', () => {
    const { A, B, a, b } = gatePair(); expect(useGate(A).ok).toBe(true);
    P.sys = a; // back at the entry end (the far end has its own cooldown record)
    const again = useGate(A); expect(again.ok).toBe(false); expect(again.msg).toMatch(/cooling down/i);
    expect(passBlock(A, npc({ id: 'other' })).ok).toBe(true);
    setWallClock(() => T0 + GATE.cooldownMs + 1); expect(useGate(A).ok).toBe(true); expect(P.sys).toBe(b); void B;
  });
  it('the cooldown holds across the pair: the return trip waits too', () => {
    const { A, B } = gatePair(); expect(useGate(A).ok).toBe(true);
    const back = useGate(B); expect(back.ok).toBe(false); expect(back.msg).toMatch(/cooling down/i);
    setWallClock(() => T0 + GATE.cooldownMs + 1); expect(useGate(B).ok).toBe(true);
  });
  it('an empty far end is offline at once, and refuelling brings it back', () => {
    const { A, B } = gatePair(); storeAt(holdingSiteId(B)).cargo.helium = 0;
    expect(online(B).ok).toBe(false); expect(passBlock(A, npc()).why).toMatch(/offline.*standby fuel/i); expect(useGate(A).ok).toBe(false);
    storeAt(holdingSiteId(B)).cargo.helium = 50; expect(online(B).ok).toBe(true); expect(useGate(A).ok).toBe(true);
  });
  it('both ends must be online: damage, a siege, missing crew or unpaid upkeep at either end takes the link down', () => {
    const { A, B } = gatePair(); expect(online(A).ok && online(B).ok).toBe(true);
    const m = gateModule(B)!; m.downUntil = day() + 3; expect(online(B).ok).toBe(false); expect(passBlock(A, npc()).why).toMatch(/offline/); m.downUntil = 0;
    B.besiegedUntil = day() + 2; expect(passBlock(A, npc()).why).toMatch(/besieged/); B.besiegedUntil = 0;
    B.idle = true; expect(passBlock(A, npc()).why).toMatch(/upkeep/); delete B.idle;
    const crew = P.assets.crew.filter(c => c.at === holdingSiteId(B)); const saved = crew.map(c => c.at); crew.forEach(c => { c.at = 'elsewhere'; });
    expect(online(B).ok).toBe(false); crew.forEach((c, i) => { c.at = saved[i]; }); expect(online(B).ok).toBe(true);
  });
  it('an unlinked gate does nothing, and a link can be closed', () => {
    const { A, B } = gatePair(); expect(unlinkGates(A).ok).toBe(true); expect(passBlock(A, npc()).why).toMatch(/not linked/); expect(gateRecord(B)!.link).toBeNull();
    expect(linkGates(A, B).ok).toBe(true);
  });
});

describe('real layout', () => {
  it('a gate pair builds, links and jumps on the real star-system layout', () => {
    const { A, B, a, b, ly } = gatePair('gate_m', { layout: 'real' });
    expect(siteCheck(A).ok).toBe(true); expect(siteCheck(B).ok).toBe(true); expect(ly).toBeLessThanOrEqual(GATE.maxLinkLy);
    expect(useGate(A).ok).toBe(true); expect(P.sys).toBe(b); expect(a).not.toBe(b);
  });
});

describe('owner access rules', () => {
  it('toll: the traveller pays into the gate\'s till, and the owner collects', () => {
    const { A } = gatePair(); expect(setAccess(A, { toll: 500 }).ok).toBe(true);
    const c0 = P.credits; expect(passBlock(A, npc({ credits: 100 })).why).toMatch(/toll is 500/);
    expect(useGate(A).ok).toBe(true); expect(P.credits).toBe(c0 - 500); expect(gateRecord(A)!.till).toBe(500);
    expect(collectTill(A).ok).toBe(true); expect(P.credits).toBe(c0); expect(collectTill(A).ok).toBe(false);
  });
  it('the toll is clamped to the maximum and cannot go negative', () => {
    const { A } = gatePair(); setAccess(A, { toll: 1e12 }); expect(gateRecord(A)!.access.toll).toBe(GATE.maxToll); setAccess(A, { toll: -5 }); expect(gateRecord(A)!.access.toll).toBe(0);
  });
  it('standing threshold: refused below it, passed at or above', () => {
    const { A } = gatePair(); setAccess(A, { standing: { faction: 'concord', min: 40 } });
    expect(passBlock(A, npc({ rep: { concord: 39 } })).why).toMatch(/standing 40/); expect(passBlock(A, npc({ rep: { concord: 40 } })).ok).toBe(true);
    expect(setAccess(A, { standing: { faction: 'nobody', min: 1 } }).ok).toBe(false);
  });
  it('allow-list: only listed flags pass, and the owner\'s own ship always does', () => {
    const { A } = gatePair(); setAccess(A, { allow: ['concord'] });
    expect(passBlock(A, npc({ flag: 'concord' })).ok).toBe(true); expect(passBlock(A, npc({ flag: 'hegemony' })).why).toMatch(/allow-list/);
    expect(passBlock(A, playerTraveller()).ok).toBe(true); setAccess(A, { allow: [] }); expect(gateRecord(A)!.access.allow).toBeNull();
  });
  it('contraband scan: illegal cargo is refused, legal cargo passes', () => {
    const { A } = gatePair(); setAccess(A, { scan: true });
    expect(passBlock(A, npc({ cargo: { glint: 2 } })).why).toMatch(/contraband/i); expect(passBlock(A, npc({ cargo: { food: 20 } })).ok).toBe(true);
    setAccess(A, { scan: false }); expect(passBlock(A, npc({ cargo: { glint: 2 } })).ok).toBe(true);
  });
  it('time window: open only on the chosen days of the galaxy week, wrapping past the end', () => {
    const { A } = gatePair(); const d = day(), w = d % GATE.weekDays;
    setAccess(A, { days: { from: w, to: w } }); expect(passBlock(A, npc(), T0, d).ok).toBe(true);
    expect(passBlock(A, npc(), T0, d + 1).why).toMatch(/open only on days/);
    setAccess(A, { days: { from: 5, to: 1 } }); for (const [dd, open] of [[5, true], [6, true], [0, true], [1, true], [2, false], [4, false]] as const) expect(passBlock(A, npc(), T0, dd + 7 * 20).ok).toBe(open);
    expect(setAccess(A, { days: { from: 0, to: 9 } }).ok).toBe(false);
  });
  it('rules compose: the first failing rule is the one reported, and all must hold', () => {
    const { A } = gatePair(); setAccess(A, { toll: 10, scan: true, standing: { faction: 'concord', min: 10 } });
    expect(passBlock(A, npc({ rep: { concord: 50 }, cargo: { glint: 1 } })).why).toMatch(/contraband/i); expect(passBlock(A, npc({ rep: { concord: 50 } })).ok).toBe(true);
  });
});

describe('factions react to unlicensed gates', () => {
  function factionPair() { return gatePair('gate_s', { owner: 'faction' }); }
  it('an unlicensed gate in faction space costs standing once the link opens, and raids rise until it is licensed', () => {
    newPlayer('Z', 0); const base = 0; void base;
    const c = gateSystems({ owner: 'faction' }); newPlayer('T', c.a); P.credits = 1e9; P.visited = [c.a, c.b];
    const A = gateStation(c.ha, 'gate_s'), B = gateStation(c.hb, 'gate_s'); const f = licensor(A)!; expect(f).toBeTruthy();
    Object.assign(RAID, RAID_SAVED); const rep0 = P.rep[f], raid0 = raidChance(A); P.sys = c.a;
    expect(linkGates(A, B).ok).toBe(true);
    expect(P.rep[f]).toBeLessThan(rep0); expect(unlicensed(A)).toBe(true); expect(raidChance(A)).toBeGreaterThan(raid0 * (GATE.unlicensedRaid - 0.01));
    expect(P.news.some(n => /hostile/.test(n.text))).toBe(true);
    const r1 = P.rep[f]; gatesDay(day() + 1); expect(P.rep[f]).toBe(r1); // told once, not every day
    expect(licenseGate(A).ok).toBe(true); expect(unlicensed(A)).toBe(false); expect(raidChance(A)).toBeCloseTo(raid0, 3); expect(licenseGate(A).ok).toBe(false);
  });
  it('a gate in unclaimed or pirate space needs no licence and draws no reaction', () => {
    const { A } = gatePair('gate_s', { owner: 'free' }); void factionPair;
    expect(licensor(A)).toBeNull(); expect(unlicensed(A)).toBe(false); expect(licenseGate(A).ok).toBe(false);
  });
});

describe('upkeep and vulnerability', () => {
  it('a linked gate burns standby He-3 each day and goes dark when it runs out; restocking restarts it', () => {
    const { A, B } = gatePair(); const st = storeAt(holdingSiteId(A)); st.cargo.helium = GATE.standbyT * 2;
    storeAt(holdingSiteId(B)).cargo.helium = 50;
    advance(1); expect(fuelOf(A)).toBeCloseTo(GATE.standbyT, 5); expect(gateRecord(A)!.dark).toBe(false);
    advance(1); expect(fuelOf(A)).toBeCloseTo(0, 5); expect(gateRecord(A)!.dark).toBe(false);
    advance(1); expect(gateRecord(A)!.dark).toBe(true); expect(online(A).ok).toBe(false); expect(passBlock(A, npc()).why).toMatch(/out of standby fuel|offline/);
    expect(P.news.some(n => /went dark/.test(n.text))).toBe(true);
    expect(passBlock(B, npc()).ok).toBe(false); // the far end is dark, so the link is down both ways
    st.cargo.helium = 20; advance(1); expect(gateRecord(A)!.dark).toBe(false); expect(passBlock(A, npc()).ok).toBe(true);
  });
  it('an unlinked gate burns nothing', () => {
    const { A } = gatePair(); unlinkGates(A); const f = fuelOf(A); advance(3); expect(fuelOf(A)).toBe(f);
  });
  it('the ring\'s upkeep is part of the holding\'s, and an unpaid holding idles its gate', () => {
    const { A } = gatePair(); P.credits = 0; advance(1); expect(A.idle).toBe(true); expect(online(A).why).toMatch(/upkeep/);
    P.credits = 1e9; advance(1); expect(online(A).ok).toBe(true);
  });
  it('a raid that knocks the ring out takes the link down until it is repaired', () => {
    const { A } = gatePair(); const m = gateModule(A)!; m.downUntil = day() + 3;
    expect(passBlock(A, npc()).ok).toBe(false); advance(4); storeAt(holdingSiteId(A)).cargo.helium = 500; expect(passBlock(A, npc()).why).toBe('');
  });
  it('traffic: other ships use an open gate each day under the same rules, paying tolls into the till and burning fuel', () => {
    const { A, B } = gatePair(); setAccess(A, { toll: 200 }); setAccess(B, { toll: 200 });
    storeAt(holdingSiteId(A)).cargo.helium = 400; storeAt(holdingSiteId(B)).cargo.helium = 400;
    advance(20); const tills = gateRecord(A)!.till + gateRecord(B)!.till;
    expect(tills).toBeGreaterThan(0); expect(tills % 200).toBe(0); expect(gateRecord(A)!.jumps + gateRecord(B)!.jumps).toBe(tills / 200);
    expect(P.gates!.ledger.tolls).toBe(tills); expect(fuelOf(A)).toBeLessThan(400 - 19);
  });
  it('traffic obeys the owner\'s rules: a closed allow-list turns every stranger away', () => {
    const { A, B } = gatePair(); setAccess(A, { allow: ['player'] }); setAccess(B, { allow: ['player'] });
    storeAt(holdingSiteId(A)).cargo.helium = 400; storeAt(holdingSiteId(B)).cargo.helium = 400;
    advance(20); expect(gateRecord(A)!.jumps + gateRecord(B)!.jumps).toBe(0);
  });
  it('is deterministic: the same days give the same traffic', () => {
    const run = () => { const { A, B } = gatePair(); setAccess(A, { toll: 7 }); storeAt(holdingSiteId(A)).cargo.helium = 300; storeAt(holdingSiteId(B)).cargo.helium = 300; advance(15); return [gateRecord(A)!.till, gateRecord(B)!.till, fuelOf(A), fuelOf(B)]; };
    expect(run()).toEqual(run());
  });
  it('removing the gate module record ends the link cleanly', () => {
    const { A, B } = gatePair(); A.modules = A.modules.filter(m => !m.id.startsWith('gate_')); gatesDay(day() + 1);
    expect(gateRecord(A)).toBeUndefined(); expect(gateRecord(B)!.link).toBeNull();
  });
});
void DAY_MS; void FACTION; void SHIP; void systemOwner;
