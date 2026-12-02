// ISL-139 audit, criterion 3: the formulas that read radius, distance, orbit size or travel time, measured at every galaxy size.
// Each is asserted to stay between 1 cr and 3x the starter ship's value (costs: not above the limit, never negative).
import { describe, it, expect, afterEach } from 'vitest';
import { newPlayer, P, shipValue, stats, jumpCostOf } from '../../src/sim/game/state';
import { allSites, galaxy, systemDetail, hubStart } from '../../src/sim/game/galaxy';
import { surveyValue, sellData, payLandingFee } from '../../src/sim/game/economy';
import { insurancePremium, deathPayout, settleInsurance } from '../../src/sim/game/insurance';
import { supercruisePlan, sublightPlan, quote, lyBetween, placeOf } from '../../src/sim/game/interstellar';
import { SUPERCRUISE } from '../../src/content/data/interstellar';
import { allChains } from '../../src/sim/game/storyContent';
import { JOB_RECIPES } from '../../src/content/jobs';
import { GALAXY_SIZES, LEGACY_SIZE, SECTOR_SYSTEMS, cellAt, homeSystemId, isRealShape, isScaled, sectorGrid, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { setLayout } from '../../src/sim/game/layout';
import type { RealDetail } from '../../src/sim/game/realDetail';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setLayout('legacy'); setGalaxySize(LEGACY_SIZE); });

function start(size: number): number {
  setGalaxySize(size);
  const home = isScaled(size) ? galaxy()[homeSystemId()] : galaxy().find(s => s.capital && s.faction === 'concord')!;
  newPlayer('Tester', home.id, 'real'); if (isScaled(size)) P.galaxySize = size;
  const s = hubStart(home.id); P.pos = s.pos; P.frame = s.frame;
  return home.id;
}
function sampleSystems(n: number, home: number, count: number): number[] {
  const out = [home];
  if (!isRealShape(n)) { for (let i = 0; i < count; i++) out.push(Math.floor((i + 0.5) * n / count)); return [...new Set(out)]; }
  const { gw, gh } = sectorGrid();
  for (let i = 0; i < count; i++) for (let k = Math.min(gw * gh - 1, Math.floor((i + 0.5) / count * gw * gh)); k >= 0; k--) { const si = cellAt(k % gw, Math.floor(k / gw)); if (si >= 0) { out.push(si * SECTOR_SYSTEMS + ((i * 7) % SECTOR_SYSTEMS)); break; } }
  return [...new Set(out)];
}

describe('audit of every radius/distance-driven formula', () => {
  for (const size of GALAXY_SIZES) {
    it(`${size} systems: sellData, landing fees, fuel and insurance`, () => {
      const home = start(size); const limit = 3 * shipValue();
      P.mods = [...P.mods, 'scanner3', 'scanner3', 'scanner3', 'probes2', 'probes2', 'probes2'];
      let sold = 0, maxSale = 0, sites = 0, maxFee = 0;
      for (const id of sampleSystems(size, home, 400)) {
        const det = systemDetail(id) as RealDetail;
        for (const b of det.bodies) {
          if (b.kind === 'station' || b.kind === 'derelict') continue;
          // sellData pays the body's data once, so one sale of one survey is the single action
          P.data = surveyValue(b); P.credits = 0; sellData(allSites(id)[0] ?? ({ faction: 'none' } as any)); sold++;
          maxSale = Math.max(maxSale, P.credits); expect(P.credits, b.id).toBeGreaterThan(0); expect(P.credits, b.id).toBeLessThanOrEqual(limit);
        }
        for (const s of allSites(id)) {
          sites++; maxFee = Math.max(maxFee, s.fee);
          P.credits = 1e9; const paid = payLandingFee(s.fee); expect(paid).toBeGreaterThanOrEqual(0); expect(paid).toBeLessThanOrEqual(limit);
        }
      }
      // fuel: a jump costs a flat fraction of a tank and a tank fill is flat per unit, whatever the distance between systems
      const st = stats(); const fill = Math.round(st.fuelMax * 85); const jump = jumpCostOf(st);
      expect(jump).toBeGreaterThan(0); expect(jump).toBeLessThan(st.fuelMax); expect(fill).toBeLessThanOrEqual(limit);
      expect(insurancePremium()).toBeGreaterThan(0); expect(insurancePremium()).toBeLessThan(limit);
      // insurance: an insured policy pays a positive amount, within the limit, and settling credits exactly that amount once
      expect(deathPayout()).toBe(0); P.insured = true; const pay = deathPayout();
      expect(pay).toBeGreaterThan(0); expect(pay).toBeLessThanOrEqual(shipValue()); // never above the (modded) ship it insures; nothing here reads galaxy size
      P.credits = 100; expect(settleInsurance()).toBe(pay); expect(P.credits).toBe(100 + pay); expect(P.insured).toBe(false); expect(settleInsurance()).toBe(0);
      // travel fuel scales with distance by design (no payout ceiling): sample real system-to-system distances at this galaxy size
      const ids = sampleSystems(size, home, 120), here0 = placeOf({ k: 'sys', id: home })!;
      const drive = { lhAccel: 1, lhBeta: 0.99, lhFlow: 0.6, lhBrake: 0.5 };
      let nSc = 0, nSl = 0, minLy = Infinity, maxLy = 0, maxScFuel = 0, maxSlFuel = 0;
      for (const id of ids) {
        const there = placeOf({ k: 'sys', id }); if (!there || id === home) continue;
        const ly = lyBetween(here0, there); if (!(ly > 0.01)) continue;
        minLy = Math.min(minLy, ly); maxLy = Math.max(maxLy, ly);
        const sc = supercruisePlan(ly)!; expect(Number.isFinite(sc.fuel) && sc.fuel > 0, `supercruise ${ly}`).toBe(true);
        expect(sc.fuel).toBeCloseTo(SUPERCRUISE.fuelPerLy * ly, 6); expect(sc.legs).toBeGreaterThanOrEqual(Math.ceil(ly / SUPERCRUISE.maxLegLy - 1e-9));
        expect(Number.isFinite(sc.travelMs) && sc.travelMs > 0).toBe(true); nSc++; maxScFuel = Math.max(maxScFuel, sc.fuel);
        const sl = sublightPlan(ly, drive)!; expect(Number.isFinite(sl.fuel) && sl.fuel > 0, `sublight ${ly}`).toBe(true);
        expect(Number.isFinite(sl.travelMs) && sl.travelMs > 0).toBe(true); nSl++; maxSlFuel = Math.max(maxSlFuel, sl.fuel);
      }
      expect(nSc).toBeGreaterThan(20); expect(nSl).toBe(nSc);
      // affordability (quoted as the flown drive, ISL-145): a quote the tank cannot cover is refused with a reason, one it can cover is accepted on fuel grounds
      const far = ids.map(id => ({ id, ly: lyBetween(here0, placeOf({ k: 'sys', id })!) })).filter(x => x.id !== home && x.ly > 0.01).sort((a, b) => b.ly - a.ly)[0];
      P.deep = null; P.trip = null; P.fuel = 0; const dry = quote('supercruise', { k: 'sys', id: far.id }, 'interstellar', undefined, true);
      expect(dry.fuel).toBeGreaterThan(0); expect(dry.ok).toBe(false); expect(dry.why).toMatch(/fuel/i);
      P.fuel = dry.fuel + 1; const wet = quote('supercruise', { k: 'sys', id: far.id }, 'interstellar', undefined, true); expect(wet.why).not.toMatch(/needs .* fuel/i);
      console.log(`[ISL-139 audit] ${size} systems: ${nSc} trips ${minLy.toFixed(2)}-${maxLy.toFixed(1)} ly, supercruise fuel max ${maxScFuel.toFixed(1)}, sub-light fuel max ${maxSlFuel.toFixed(1)}, insured payout ${pay} cr`);
      console.log(`[ISL-139 audit] ${size} systems: ${sold} sellData sales (max ${maxSale} cr), ${sites} landing fees (max ${maxFee} cr), tank fill ${fill} cr, premium ${insurancePremium()} cr`);
      expect(sold).toBeGreaterThanOrEqual(2000);
    });
  }
  it('expedition chains and industry jobs are authored tables, independent of galaxy size, and inside the limit', () => {
    start(LEGACY_SIZE); const limit = 3 * shipValue();
    let maxChain = 0, chainOutcomes = 0;
    for (const c of allChains()) for (const st of Object.values(c.steps ?? {}) as any[]) for (const ch of st.choices ?? []) for (const o of ch.outcomes ?? []) {
      chainOutcomes++;
      if (o.credits) { maxChain = Math.max(maxChain, o.credits[1]); expect(o.credits[1], c.id).toBeLessThanOrEqual(limit); }
      if (o.data) expect(o.data[1], c.id).toBeLessThanOrEqual(limit);
    }
    let maxJob = 0;
    for (const r of JOB_RECIPES) { for (const v of [r.in.credits ?? 0, r.in.data ?? 0, r.out.credits ?? 0, r.out.data ?? 0]) { maxJob = Math.max(maxJob, v); expect(v, r.id).toBeLessThanOrEqual(limit); expect(v).toBeGreaterThanOrEqual(0); } }
    console.log(`[ISL-139 audit] ${chainOutcomes} chain outcomes (max ${maxChain} cr), ${JOB_RECIPES.length} job recipes (max ${maxJob} cr)`);
    expect(chainOutcomes).toBeGreaterThan(50);
  });
});
