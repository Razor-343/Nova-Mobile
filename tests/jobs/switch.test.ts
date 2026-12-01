// Job identity across ship switching and the trade chooser's view of a host's hold (ISL-66 review fix).
import { describe, it, expect, beforeEach } from 'vitest';
import { docked } from '../assets/helpers';
import { P } from '../../src/sim/game/state';
import { SHIP } from '../../src/content/tables';
import { setWallClock } from '../../src/sim/clock';
import { FLAG_HOST, cargoOf, collectJob, hosts, jobsReady, queueJob, settleJobs } from '../../src/sim/game/jobs';
import { buyShipParked, parkedShipQuote, sellOwnedShip, switchShip } from '../../src/sim/game/assets';
import { migrateSave } from '../../src/save/migrate';

const HOUR = 3_600_000, T0 = 1_800_000_000_000;
let now = T0; const setNow = (t: number) => { now = t; setWallClock(() => now); };
beforeEach(() => setNow(T0));

function twoShips() {
  const site = docked(); P.cargo = {}; P.paid = {};
  const quote = parkedShipQuote(SHIP[P.ship], 99);
  const r = buyShipParked(site, P.ship, quote); if (!r.ok) throw new Error(r.msg);
  const parked = P.assets.ships[P.assets.ships.length - 1];
  P.assets.crew.push({ id: 'cp', name: 'Parked Hand', portrait: 0, role: 'engineer', skill: 5, xp: 0, wage: 0, morale: 70, traits: [], ship: parked.id, at: '', hiredDay: 1, unpaid: 0 });
  return { site, parked };
}
const hostsKeys = () => hosts().map(h => h.key);

describe('jobs follow the physical hull when the player switches ships', () => {
  it('a finished job on the parked ship is collectable after stepping into it, and the old flagship keeps its own', () => {
    const { site, parked } = twoShips();
    const oldId = parked.id;
    parked.cargo.alloys = 10; P.cargo.alloys = 10;
    const pr = queueJob(`ship:${oldId}`, 'fab-ammo'), fr = queueJob(FLAG_HOST, 'fab-ammo');
    expect(pr.ok, pr.msg).toBe(true); expect(fr.ok, fr.msg).toBe(true);
    const pj = P.jobs.list.find(e => e.host === `ship:${oldId}` && e.recipe === 'fab-ammo')!, fj = P.jobs.list.find(e => e.host === FLAG_HOST && e.recipe === 'fab-ammo')!;
    setNow(T0 + 30 * 60_000); // pending (unfinished) when we switch
    settleJobs();
    expect(switchShip(site, oldId).ok).toBe(true);
    const newParked = P.assets.ships.find(s => s.site === site.id)!;
    expect(P.jobs.list).toHaveLength(2); // nothing cancelled or refunded
    expect(pj.host).toBe(FLAG_HOST); expect(fj.host).toBe(`ship:${newParked.id}`);
    expect(hostsKeys()).toContain(`ship:${newParked.id}`);
    setNow(T0 + 20 * HOUR); settleJobs();
    expect(jobsReady()).toBeGreaterThanOrEqual(2);
    expect(collectJob(pj.id).ok).toBe(true);
    // switch back: the other ship's finished job is still collectable at its own hull
    expect(switchShip(site, newParked.id).ok).toBe(true);
    expect(collectJob(fj.id).ok).toBe(true);
  });
  it('a finished job survives switching and a save/reload', () => {
    const { site, parked } = twoShips();
    parked.cargo.alloys = 10; const id = parked.id;
    expect(queueJob(`ship:${id}`, 'fab-ammo').ok).toBe(true);
    setNow(T0 + 20 * HOUR); settleJobs();
    expect(switchShip(site, id).ok).toBe(true);
    const copy = migrateSave(JSON.parse(JSON.stringify(P)))!;
    const e = copy.jobs.list[0]; expect(e.state).toBe('done'); expect(e.host).toBe(FLAG_HOST);
  });
});

describe('the commodity chooser reads the selected host’s own hold', () => {
  it('a parked ship reports its cargo, and brokerage can be queued from it', () => {
    const { parked } = twoShips(); parked.cargo.food = 3;
    expect(cargoOf(`ship:${parked.id}`)).toEqual({ food: 3 }); expect(cargoOf(FLAG_HOST)).toEqual({});
    parked.cargo.food = 10;
    const r = queueJob(`ship:${parked.id}`, 'trade-broker', 'food'); expect(r.ok, r.msg).toBe(true); expect(cargoOf(`ship:${parked.id}`)).toEqual({});
  });
});

describe('selling a ship with industry jobs', () => {
  it('is refused while a finished job is uncollected, then succeeds once collected', () => {
    const { site, parked } = twoShips();
    parked.cargo.alloys = 10; const id = parked.id;
    expect(queueJob(`ship:${id}`, 'fab-ammo').ok).toBe(true);
    setNow(T0 + 20 * HOUR); // finished on the clock but not yet settled
    expect(sellOwnedShip(site, id).ok).toBe(false);
    expect(P.assets.ships.some(s => s.id === id)).toBe(true);
    const e = P.jobs.list.find(x => x.host === `ship:${id}`)!;
    expect(e.state).toBe('done');
    expect(collectJob(e.id).ok).toBe(true);
    expect(sellOwnedShip(site, id).ok).toBe(true);
  });
  it('an unfinished job on a sold ship is refunded, not stranded', () => {
    const { site, parked } = twoShips();
    parked.cargo.alloys = 10; const id = parked.id;
    expect(queueJob(`ship:${id}`, 'fab-ammo').ok).toBe(true);
    expect(sellOwnedShip(site, id).ok).toBe(true);
    settleJobs();
    expect(P.jobs.list.filter(x => x.host === `ship:${id}`)).toHaveLength(0);
  });
});
