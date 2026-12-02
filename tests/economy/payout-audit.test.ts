// ISL-139 audit, criterion 3: the formulas that read radius, distance, orbit size or travel time, measured at every galaxy size.
// Each is asserted to stay between 1 cr and 3x the starter ship's value (costs: not above the limit, never negative).
import { describe, it, expect, afterEach } from 'vitest';
import { newPlayer, P, shipValue, stats, jumpCostOf } from '../../src/sim/game/state';
import { allSites, galaxy, systemDetail, hubStart } from '../../src/sim/game/galaxy';
import { surveyValue, sellData, payLandingFee } from '../../src/sim/game/economy';
import { insurancePremium, deathPayout } from '../../src/sim/game/insurance';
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
      expect(insurancePremium()).toBeGreaterThan(0); expect(insurancePremium()).toBeLessThan(limit); expect(deathPayout()).toBeLessThanOrEqual(limit);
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
