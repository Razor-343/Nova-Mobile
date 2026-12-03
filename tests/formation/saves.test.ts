// ISL-145 AC4 saves: v15 marks a formed galaxy. A v11 to v14 save (v12 is ISL-142's dev mark, v13 ISL-148's storage by volume, v14 ISL-144's arcs) migrates with its
// stars (and so its body ids) as they were and its lanes moved onto the gate network; a v15 save round-trips formed; a save made mid-transit on the flown drive resumes in the bubble and
// arrives; a v11 save made mid-supercruise (the old menu trip) resumes too.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import '../world/helpers';
import { newPlayer, P, setPlayer, stats, SAVE_VERSION } from '../../src/sim/game/state';
import { setWallClock } from '../../src/sim/clock';
import { galaxy, systemDetail } from '../../src/sim/game/galaxy';
import { LEGACY_SIZE, setGalaxySize } from '../../src/sim/game/galaxyScale';
import { setLayout } from '../../src/sim/game/layout';
import { isFormed, setFormed } from '../../src/sim/game/formation';
import { migrateSave, MIGRATIONS } from '../../src/save/migrate';
import { formedOfRaw, migrateSized } from '../../src/save/galaxySize';
import { primaryStar } from '../../src/sim/game/systemGen';
import { realSystemOf } from '../../src/sim/game/realDetail';
import { depart, quote, settleTrip, tripEnd, tripProgress } from '../../src/sim/game/interstellar';
import { Arena, DEFAULT_BUDGETS } from '../../src/sim/game/arena';
import { SIM_DT } from '../../src/sim/units';

const T0 = 1_800_000_000_000;
let t = T0;
beforeEach(() => { t = T0; setWallClock(() => t); setGalaxySize(LEGACY_SIZE); setFormed(true); });
afterEach(() => { setWallClock(() => T0); setLayout('legacy'); setGalaxySize(LEGACY_SIZE); setFormed(true); });

/** A real-layout pilot in system `sys`, saved as JSON with the version (11 by default) and no formed flag, as a game from before ISL-145. */
function v11(sys = 4, v = 11): Record<string, any> {
  newPlayer('Old', sys, 'real'); const raw = JSON.parse(JSON.stringify(P)); raw.v = v; delete raw.formed; if (v < 12) delete raw.dev; return raw;
}
const bodyIds = (sys: number) => systemDetail(sys).bodies.map(b => b.id);

describe('save v15 (formed galaxy)', () => {
  it('is version 16 with one migration per step (ISL-147 added v16)', () => { expect(SAVE_VERSION).toBe(16); expect(MIGRATIONS.length).toBe(15); });
  for (const v of [11, 12, 13, 14]) it(`a v${v} save loads unformed: the same stars and body ids it was made with, lanes on the gate network`, () => {
    const raw = v11(4, v); expect(formedOfRaw(raw)).toBe(false);
    setFormed(false); setLayout('real'); const before = bodyIds(4), star = primaryStar(galaxy()[4].seed); setFormed(true);
    expect(bodyIds(4), 'the formed galaxy gives system 4 other bodies, so the check below means something').not.toEqual(before);
    const p = migrateSized(raw, migrateSave)!; expect(p).toBeTruthy(); expect(p.v).toBe(SAVE_VERSION); expect(p.formed).toBe(false);
    setPlayer(p); expect(isFormed()).toBe(false);
    expect(bodyIds(4)).toEqual(before); expect(realSystemOf(galaxy()[4]).stars[0].label).toBe(star.label);
    expect(galaxy()[4].links.length).toBeGreaterThan(0);
  });
  it('a new game is formed and round-trips formed', () => {
    newPlayer('New', 4, 'real'); expect(P.formed).toBe(true); expect(isFormed()).toBe(true);
    const raw = JSON.parse(JSON.stringify(P)); expect(formedOfRaw(raw)).toBe(true);
    setFormed(false); const p = migrateSized(raw, migrateSave)!; expect(p.formed).toBe(true); setPlayer(p); expect(isFormed()).toBe(true);
  });
  it('validating another slot leaves the running galaxy as it was', () => {
    newPlayer('New', 4, 'real'); const raw = v11(9); setFormed(true);
    expect(migrateSized(raw, migrateSave, true)?.formed).toBe(false); expect(isFormed()).toBe(true);
  });
});

describe('saves mid-transit resume (AC4)', () => {
  it('a flown-drive trip saved in the bubble resumes in the bubble and arrives', () => {
    newPlayer('Mid', 0, 'legacy'); P.mods.push('rmtank3', 'rmtank3'); P.fuel = stats().fuelMax;
    const to = galaxy()[0].links[0]; const q = quote('supercruise', { k: 'sys', id: to }, 'oort', undefined, true); expect(depart(q, true).ok).toBe(true);
    t += 5 * 60_000; const prog = tripProgress(P.trip!);
    const raw = JSON.parse(JSON.stringify(P)); const p = migrateSized(raw, migrateSave)!; expect(p.trip?.mode).toBe('supercruise');
    expect(p.trip!.contacts).toEqual(P.trip!.contacts); setPlayer(p);
    expect(tripProgress(P.trip!)).toBeCloseTo(prog, 9);
    const a = new Arena(DEFAULT_BUDGETS); a.load(P.sys, -1); a.step(SIM_DT); expect(a.inTransit()).toBe(true);
    for (let g = 0; g < 30 && P.trip; g++) { t = Math.max(t, tripEnd(P.trip) + 1); settleTrip(); if (P.trip?.hold) { P.trip.contacts.find(c => c.id === P.trip!.hold!.id)!.done = true; P.trip.hold = null; } }
    expect(P.sys).toBe(to); expect(P.trip).toBeUndefined();
  });
  it('a v11 save made mid-supercruise (the old planner trip) loads and arrives', () => {
    newPlayer('Old', 0, 'legacy'); P.mods.push('rmtank3', 'rmtank3'); P.fuel = stats().fuelMax;
    const to = galaxy()[0].links[0]; depart(quote('supercruise', { k: 'sys', id: to }, 'oort', undefined, true), true);
    for (const c of P.trip!.contacts) delete c.opt;   // a v11 trip has no passing contacts
    P.trip!.contacts = P.trip!.contacts.filter(c => c.kind !== 'storm' && c.kind !== 'interdict');
    const raw = JSON.parse(JSON.stringify(P)); raw.v = 11; delete raw.formed;
    const p = migrateSized(raw, migrateSave)!; expect(p.trip).toBeTruthy(); setPlayer(p);
    for (let g = 0; g < 30 && P.trip; g++) { t = Math.max(t, tripEnd(P.trip) + 1); settleTrip(); if (P.trip?.hold) { P.trip.contacts.find(c => c.id === P.trip!.hold!.id)!.done = true; P.trip.hold = null; } }
    expect(P.sys).toBe(to);
  });
});
