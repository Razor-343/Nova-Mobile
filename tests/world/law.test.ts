// Law, crime and bounties (design 8.5, ISL-39): status, crimes, fines, bribes, fake transponder, customs scan, spawns.
import { describe, it, expect, beforeEach } from 'vitest';
import { FACTION } from '../../src/content/tables';
import { LAW } from '../../src/content/data/world';
import { RNG } from '../../src/core/util';
import { P } from '../../src/sim/game/state';
import { legalStatus, commitCrime, payFine, bribe, bribeTerms, buyFakeTransponder, startCustomsScan, resolveCustomsScan, lawSpawns, hiddenCapacity, decayBounties, trueStatus, pendingScan, fineFor, corruption } from '../../src/sim/game/law';
import { customsCheck } from '../../src/sim/game/economy';
import { galaxy } from '../../src/sim/game/galaxy';
import { systemOwner } from '../../src/sim/game/war';
import { fresh, lawfulMarket, blackMarket } from './helpers';
import { gameDay, setGameDay, advanceGameDays } from '../../src/sim/clock';

let site: ReturnType<typeof lawfulMarket>;
beforeEach(() => { fresh(); site = lawfulMarket(); P.rep[site.faction] = 10; P.credits = 100000; });
const f = () => site.faction;
const smuggle = (t = 10) => { P.cargo.glint = t; };

describe('legal status', () => {
  it('follows bounty thresholds, then standing, the worse winning', () => {
    expect(legalStatus(f())).toBe('clean');
    P.bounty[f()] = 1; expect(legalStatus(f())).toBe('suspect');
    P.bounty[f()] = LAW.wantedBounty; expect(legalStatus(f())).toBe('wanted');
    P.bounty[f()] = LAW.kosBounty; expect(legalStatus(f())).toBe('kos');
    P.bounty = {}; P.rep[f()] = LAW.wantedRep; expect(legalStatus(f())).toBe('wanted');
    P.rep[f()] = LAW.kosRep; expect(legalStatus(f())).toBe('kos');
  });
  it('pirates keep no law: their status is standing alone', () => {
    expect(legalStatus('redwake')).toBe('kos'); P.rep.redwake = 20; expect(legalStatus('redwake')).toBe('clean');
    commitCrime('murder', 'redwake', 0); expect(P.bounty.redwake).toBeUndefined();
    expect(legalStatus('nobody')).toBe('clean');
  });
});

describe('crimes', () => {
  it('raise the bounty by base plus a share of the victim value, cut standing, and post news when wanted', () => {
    const rep0 = P.rep[f()];
    commitCrime('assault', f(), site.sysId, 100000);
    expect(P.bounty[f()]).toBe(LAW.crimes.assault.bounty + 100000 * LAW.crimes.assault.perValue);
    expect(P.rep[f()]).toBeLessThan(rep0);
    const n = P.news.length;
    commitCrime('murder', f(), site.sysId, 260000);
    expect(legalStatus(f())).toBe('wanted');
    expect(P.news.length).toBe(n + 1); expect(P.news[0].kind).toBe('law'); expect(P.news[0].text).toContain(FACTION[f()].short);
    commitCrime('murder', f(), site.sysId, 1500000); expect(legalStatus(f())).toBe('kos');
  });
  it('a bigger victim means a bigger bounty', () => {
    commitCrime('murder', f(), 0, 45000); const small = P.bounty[f()]; P.bounty = {};
    commitCrime('murder', f(), 0, 1500000); expect(P.bounty[f()]).toBeGreaterThan(small * 5);
  });
  it('decays slowly in lawful space and disappears', () => {
    P.bounty[f()] = 10000; decayBounties(); expect(P.bounty[f()]).toBe(Math.round(10000 * (1 - LAW.decayRate)));
    P.bounty[f()] = 10; decayBounties(); expect(P.bounty[f()]).toBeUndefined();
  });
});

describe('fines, bribes and transponders', () => {
  it('payFine clears the bounty for its cost, refuses when short', () => {
    P.bounty[f()] = 3000; const cost = fineFor(f()); P.credits = cost - 1;
    expect(payFine(f())).toContain('cannot'); expect(P.bounty[f()]).toBe(3000);
    P.credits = cost + 10; payFine(f()); expect(P.bounty[f()]).toBeUndefined(); expect(P.credits).toBe(10);
    expect(payFine(f())).toContain('no outstanding');
  });
  it('bribe chance and cost scale with corruption; a failure escalates; the roll is fixed per site and day', () => {
    const lo = bribeTerms('korvane', 10000), hi = bribeTerms('combine', 10000);
    expect(corruption('combine')).toBeGreaterThan(corruption('korvane'));
    expect(hi.chance).toBeGreaterThan(lo.chance); expect(hi.cost).toBeLessThan(lo.cost);
    let ok = 0, fail = 0;
    for (let d = 1; d <= 40; d++) {
      setGameDay(d); P.bounty[f()] = 5000; P.credits = 1e6;
      const msg = bribe(f(), site);
      if (P.bounty[f()] === undefined) { ok++; expect(msg).toContain('wiped'); }
      else { fail++; expect(P.bounty[f()]).toBe(Math.round(5000 * (1 + LAW.bribeFailPenalty) + LAW.bribeFailFlat)); }
    }
    expect(ok).toBeGreaterThan(0); expect(fail).toBeGreaterThan(0);
    setGameDay(7); P.bounty[f()] = 5000; const a = bribe(f(), site); const b1 = P.bounty[f()];
    P.bounty[f()] = 5000; expect(bribe(f(), site)).toBe(a); expect(P.bounty[f()]).toBe(b1);
  });
  it('a fake transponder is sold only at free ports, shows a clean record, and expires or burns', () => {
    expect(buyFakeTransponder(site)).toContain('Nobody');
    P.bounty[f()] = LAW.kosBounty;
    buyFakeTransponder(blackMarket()); expect(P.fakeUntil).toBe(gameDay() + LAW.fakeDays);
    expect(legalStatus(f())).toBe('clean'); expect(trueStatus(f())).toBe('kos');
    advanceGameDays(LAW.fakeDays); expect(legalStatus(f())).toBe('kos');
    advanceGameDays(-5); expect(legalStatus(f())).toBe('clean');
    commitCrime('assault', f(), 0); expect(P.fakeUntil).toBe(0);
  });
});

describe('customs scan', () => {
  const scanned = () => { const s = startCustomsScan(site, 0); expect(s.scanned).toBe(true); return s; };
  it('no scan on a high roll; a clean hold has nothing to declare; pirate ports never scan', () => {
    smuggle(); expect(startCustomsScan(site, 0.99).scanned).toBe(false);
    delete P.cargo.glint; const s = scanned(); expect(s.options).toEqual([]); expect(s.text).toContain('Nothing to declare');
    smuggle(); expect(startCustomsScan(blackMarket(), 0).scanned).toBe(false);
  });
  it('comply: fine and seizure, smuggling contract forfeit, standing drops', () => {
    smuggle(10); P.missions.push({ id: 's1', type: 'smuggle', title: 'S', desc: '', faction: 'redwake', reward: 1, deadline: 99, destSys: 0, destName: 'x', destSite: 'x', cargo: { id: 'blackice', qty: 3 } });
    const s = scanned(); expect(s.illegal).toBe(13); expect(s.options).toEqual(['comply', 'bribe', 'run', 'dump']); expect(pendingScan()).toBe(s);
    const c0 = P.credits, r0 = P.rep[f()];
    const r = resolveCustomsScan('comply', 0.5);
    expect(P.credits).toBe(c0 - LAW.finePerTon * 13); expect(P.cargo.glint).toBeUndefined(); expect(P.missions).toHaveLength(0);
    expect(P.rep[f()]).toBeLessThan(r0); expect(r.text).toContain('forfeit'); expect(pendingScan()).toBeNull();
  });
  it('comply when broke: the unpaid fine goes on the record', () => {
    smuggle(10); P.credits = 1000; scanned(); resolveCustomsScan('comply', 0);
    expect(P.credits).toBe(0); expect(P.bounty[f()]).toBe(LAW.finePerTon * 10 - 1000);
  });
  it('bribe: success keeps the cargo for the price; failure fines 1.5x, seizes and posts a bounty', () => {
    smuggle(10); let s = scanned(); const c0 = P.credits;
    resolveCustomsScan('bribe', 0); expect(P.cargo.glint).toBe(10); expect(P.credits).toBe(c0 - s.bribeCost);
    s = scanned(); const c1 = P.credits; resolveCustomsScan('bribe', 0.999);
    expect(P.cargo.glint).toBeUndefined(); expect(P.credits).toBe(c1 - Math.round(s.fine * 1.5)); expect(P.bounty[f()]).toBeGreaterThan(0);
  });
  it('run: keep the cargo, become wanted, the arena should spawn pursuit', () => {
    smuggle(10); scanned(); const r = resolveCustomsScan('run', 0);
    expect(r.hostile).toBe(true); expect(P.cargo.glint).toBe(10); expect(legalStatus(f())).not.toBe('clean');
    expect(P.bounty[f()]).toBe(LAW.crimes.evasion.bounty + LAW.crimes.smuggling.bounty);
  });
  it('dump: cargo gone, sometimes spotted and fined', () => {
    smuggle(10); scanned(); const c0 = P.credits; resolveCustomsScan('dump', 0.99); expect(P.cargo.glint).toBeUndefined(); expect(P.credits).toBe(c0);
    smuggle(10); scanned(); resolveCustomsScan('dump', 0); expect(P.credits).toBe(c0 - LAW.dumpFine);
  });
  it('a hidden compartment keeps its capacity out of the scan unless the sweep finds it', () => {
    P.mods.push('compartment2'); expect(hiddenCapacity()).toBe(LAW.compartments.compartment2);
    smuggle(10); let hidden = 0, found = 0;
    for (let i = 0; i < 200; i++) { const s = startCustomsScan(site, i / 200 * LAW.scanChance * 0.99); if (s.hidden) hidden++; else if (s.scanned) found++; }
    expect(hidden).toBeGreaterThan(found); expect(found).toBeGreaterThan(0);
    smuggle(30); const s = startCustomsScan(site, 0.3); if (s.hidden) { expect(s.illegal).toBe(30 - LAW.compartments.compartment2); resolveCustomsScan('comply', 0); expect(P.cargo.glint).toBe(LAW.compartments.compartment2); }
  });
  it('a resolve without a pending scan, or with an option not offered, does nothing', () => {
    expect(resolveCustomsScan('comply', 0)).toEqual({ text: '', ok: true, hostile: false });
  });
  it('customsCheck (the old one-call path) complies automatically', () => {
    expect(customsCheck(site, 0)).toBe(''); smuggle(5);
    expect(customsCheck(site, 0.99)).toContain('waved'); expect(customsCheck(site, 0)).toContain('contraband seized');
  });
});

describe('police and bounty hunters', () => {
  const sys = () => site.sysId;
  it('scale with status, security and bounty', () => {
    const r = () => new RNG(5);
    expect(lawSpawns(sys(), r())).toEqual([]);
    P.bounty[systemOwner(sys())] = 1; expect(lawSpawns(sys(), r())).toEqual([expect.objectContaining({ role: 'police', hunting: false, count: 1 })]);
    P.bounty[systemOwner(sys())] = LAW.wantedBounty;
    const wanted = lawSpawns(sys(), r()).find(x => x.role === 'police')!; expect(wanted.hunting).toBe(true);
    P.bounty[systemOwner(sys())] = 200000;
    const kos = lawSpawns(sys(), r()); const police = kos.find(x => x.role === 'police')!;
    expect(police.count).toBeGreaterThan(wanted.count); expect(police.maxSize).toBe(3);
    let hunters = 0; for (let i = 0; i < 20; i++) hunters += lawSpawns(sys(), new RNG(i)).filter(x => x.role === 'hunter').length;
    expect(hunters).toBeGreaterThan(10);
    for (const s of kos) { expect(s.count).toBeGreaterThan(0); expect(s.count).toBeLessThanOrEqual(10); }
  });
  it('a fake transponder hides the player from hunters and police', () => {
    P.bounty[systemOwner(sys())] = 200000; P.fakeUntil = gameDay() + 5;
    expect(lawSpawns(sys(), new RNG(1))).toEqual([]);
  });
  it('unknown systems spawn nothing', () => { expect(lawSpawns(9999, new RNG(1))).toEqual([]); expect(galaxy().length).toBeLessThan(9999); });
});
