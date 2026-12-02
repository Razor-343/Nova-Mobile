// ISL-139: no single action pays more than 3x the starter ship's value or less than 1 credit, at every galaxy size, and the
// body panel names the right size quantity per kind.
import { describe, it, expect, afterEach } from 'vitest';
import { newPlayer, P, shipValue } from '../../src/sim/game/state';
import { allSites, galaxy, systemDetail, hubStart } from '../../src/sim/game/galaxy';
import { offers } from '../../src/sim/game/missions';
import { surveyValue, surveyBase, SURVEY } from '../../src/sim/game/economy';
import { surveyFirsts, resetExploration } from '../../src/sim/game/exploration';
import { bodySizeRows } from '../../src/sim/game/bodySize';
import { FIRSTS } from '../../src/content/data/exploration';
import { GALAXY_SIZES, LEGACY_SIZE, SECTOR_SYSTEMS, cellAt, homeSystemId, idLimit, isRealShape, isScaled, sectorGrid, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { setLayout } from '../../src/sim/game/layout';
import { setGameDay } from '../../src/sim/clock';
import type { RealDetail } from '../../src/sim/game/realDetail';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
afterEach(() => { setLayout('legacy'); setGalaxySize(LEGACY_SIZE); });

function start(size: number): number {
  setGalaxySize(size);
  const home = isScaled(size) ? galaxy()[homeSystemId()] : galaxy().find(s => s.capital && s.faction === 'concord')!;
  newPlayer('Tester', home.id, 'real'); if (isScaled(size)) P.galaxySize = size;
  const s = hubStart(home.id); P.pos = s.pos; P.frame = s.frame; resetExploration();
  return home.id;
}
function sampleSystems(n: number, home: number, count: number): number[] {
  const out = [home];
  if (!isRealShape(n)) { for (let i = 0; i < count; i++) out.push(Math.floor((i + 0.5) * n / count)); return [...new Set(out)]; }
  const { gw, gh } = sectorGrid();
  for (let i = 0; i < count; i++) for (let k = Math.min(gw * gh - 1, Math.floor((i + 0.5) / count * gw * gh)); k >= 0; k--) { const si = cellAt(k % gw, Math.floor(k / gw)); if (si >= 0) { out.push(si * SECTOR_SYSTEMS + ((i * 7) % SECTOR_SYSTEMS)); break; } }
  return [...new Set(out)];
}

describe('payouts at every galaxy size', () => {
  for (const size of GALAXY_SIZES) {
    it(`${size} systems: surveys, firsts and contracts stay between 1 cr and 3x the starter ship`, () => {
      const home = start(size); const limit = 3 * shipValue();
      let bodies = 0, contracts = 0, maxSurvey = 0, maxReward = 0;
      // A scientist-grade fit: the largest multiplier a pilot can reach on the survey path (three Mk III scanners and three Mk II probe launchers).
      P.mods = [...P.mods, 'scanner3', 'scanner3', 'scanner3', 'probes2', 'probes2', 'probes2'];
      for (const id of sampleSystems(size, home, 400)) {
        const det = systemDetail(id) as RealDetail;
        for (const b of det.bodies) {
          if (b.kind === 'station' || b.kind === 'derelict') continue;
          const v = surveyValue(b); bodies++; maxSurvey = Math.max(maxSurvey, v);
          expect(v, b.id).toBeGreaterThan(0);
          const f = surveyFirsts(b, v);
          expect(v + f.bonus, b.id).toBeLessThanOrEqual(limit); expect(v + f.bonus).toBeGreaterThan(0);
          if (b.kind === 'field' && b.realKind === 'patch') expect(surveyBase(b), 'a field pays per segment, not by orbit').toBe(SURVEY.field);
        }
      }
      for (const id of sampleSystems(size, home, 300)) for (const s of allSites(id)) {
        if (!s.services.includes('market')) continue;
        for (const day of [0, 4, 8, 12]) {
          setGameDay(day);
          for (const m of offers(s)) { contracts++; maxReward = Math.max(maxReward, m.reward); expect(m.reward, m.id).toBeGreaterThan(0); expect(m.reward, m.id + ' ' + m.type + ' ' + m.title).toBeLessThanOrEqual(limit); }
        }
      }
      console.log(`[ISL-139 audit] ${size} systems: ${bodies} bodies (max survey ${maxSurvey} cr), ${contracts} contract offers, max reward ${maxReward} cr`);
      expect(bodies).toBeGreaterThanOrEqual(2000); expect(contracts).toBeGreaterThanOrEqual(2000);
    });
  }
  it('the worst case (ceiling plus both firsts) is inside the limit', () => {
    start(LEGACY_SIZE);
    expect(SURVEY.ceiling * (1 + FIRSTS.body) + FIRSTS.systemFirst + FIRSTS.systemComplete).toBeLessThanOrEqual(3 * shipValue());
  });
});

describe('body panel size rows', () => {
  it('names the right quantity per kind, in sensible units', () => {
    start(LEGACY_SIZE);
    const det = systemDetail(P.sys) as RealDetail;
    const by = (k: string) => det.bodies.filter(b => b.kind === k);
    expect(bodySizeRows(by('star')[0])[0].label).toBe('Radius');
    expect(bodySizeRows(by('star')[0])[0].value).toMatch(/km$/);
    const planet = by('planet')[0]; expect(bodySizeRows(planet)[0].label).toBe('Radius');
    const field = det.bodies.find(b => b.kind === 'field' && b.realKind === 'patch');
    if (field) { const r = bodySizeRows(field); expect(r[0].label).toBe('Extent'); expect(r[0].value).not.toMatch(/^1\d{9,}/); }
  });
});
