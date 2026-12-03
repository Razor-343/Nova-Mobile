// ISL-67: saves. Gates are an optional section (no version bump); old saves load unchanged, and a gate save round-trips and is sanitised.
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { setWallClock } from '../../src/sim/clock';
import { P, SAVE_VERSION } from '../../src/sim/game/state';
import { migrateSave } from '../../src/save/migrate';
import { setLayout } from '../../src/sim/game/layout';
import { gatePair } from './helpers';
import { gateRecord } from '../../src/sim/game/gateSite';
import { otherEnd, setAccess, useGate } from '../../src/sim/game/gateways';
import '../assets/helpers';

beforeEach(() => { setLayout('legacy'); setWallClock(() => 1_800_000_000_000); });
const fixture = (n: string) => JSON.parse(readFileSync(`tests/fixtures/${n}.json`, 'utf8'));
const trip = () => JSON.parse(JSON.stringify(P));

describe('old saves load with no gates', () => {
  for (const n of ['save-v1', 'save-v6', 'save-v7-m5', 'save-v8-m55']) {
    it(`${n} loads, keeps its data and has no gates`, () => {
      const raw = fixture(n), p = migrateSave(raw)!;
      expect(p).not.toBeNull(); expect(p.v).toBe(SAVE_VERSION); expect(p.name).toBe(raw.name); expect(p.gates).toBeUndefined(); expect(p.bases.list).toEqual(raw.bases?.list ?? []);
    });
  }
  it('the version did not change for gates (v12 is the ISL-142 dev mark, v13 ISL-148 storage, v14 the ISL-144 arcs, v15 the ISL-145 formed galaxy, v16 the ISL-147 placed orbits)', () => { expect(SAVE_VERSION).toBe(16); });
});

describe('gates in a save', () => {
  it('round-trip: links, rules, till and counters survive', () => {
    const { A, B } = gatePair(); setAccess(A, { toll: 250, scan: true, standing: { faction: 'concord', min: 20 }, allow: ['concord', 'player'], days: { from: 1, to: 5 } });
    gateRecord(A)!.till = 900;
    const p = migrateSave(trip())!;
    expect(p.gates).toEqual(P.gates); expect(p.gates!.list).toHaveLength(2); expect(p.gates!.list[0].link).toBe(P.gates!.list[1].id);
    void B;
  });
  it('a used gate (cooldowns, load, ledger) round-trips', () => {
    const { A } = gatePair(); expect(useGate(A).ok).toBe(true);
    const p = migrateSave(trip())!; expect(p.gates).toEqual(P.gates); expect(Object.keys(p.gates!.list[0].cool)).toHaveLength(1); expect(p.gates!.ledger.fuel).toBeGreaterThan(0);
  });
  it('is sanitised: unknown holdings, one-way links, same-star links, bad rules and over-large numbers are dropped or clamped', () => {
    gatePair(); const raw = trip(); const [g1, g2] = raw.gates.list;
    raw.gates.list.push({ ...g1, id: 'gate:ghost', holding: 'nope' });
    g1.access = { toll: 9e12, scan: 'yes', standing: { faction: 'nobody', min: 5 }, allow: ['xx', 'concord', 5], days: { from: 9, to: 1 } };
    g1.till = -4; g1.last = '<b>x</b>'; g1.cool = { 'ok:1': 5, 'bad key!': 1 };
    let p = migrateSave(raw)!, a = p.gates!.list.find(g => g.id === g1.id)!;
    expect(p.gates!.list.map(g => g.holding)).not.toContain('nope');
    expect(a.access).toEqual({ toll: 100000, scan: false, standing: null, allow: ['concord'], days: null }); expect(a.till).toBe(0); expect(a.last).not.toMatch(/[<>]/); expect(Object.keys(a.cool)).toEqual(['ok:1']);
    const raw2 = trip(); raw2.gates.list[1].link = null; p = migrateSave(raw2)!; expect(p.gates!.list.every(g => g.link === null)).toBe(true); // a link must be mutual
    const raw3 = trip(); raw3.gates.list[0].link = raw3.gates.list[0].id; p = migrateSave(raw3)!; expect(p.gates!.list.every(g => g.link === null)).toBe(true);
    void g2;
  });
  it('a gate record with no gate module on its holding is dropped, and garbage in the section loads as no gates', () => {
    const { A } = gatePair(); const raw = trip(); raw.bases.list.find((h: any) => h.id === A.id).modules = raw.bases.list.find((h: any) => h.id === A.id).modules.filter((m: any) => !m.id.startsWith('gate_'));
    const p = migrateSave(raw)!; expect(p.gates!.list.map(g => g.holding)).not.toContain(A.id); expect(p.gates!.list.every(g => g.link === null)).toBe(true);
    const bad = trip(); bad.gates = 'junk'; expect(migrateSave(bad)!.gates).toBeUndefined(); bad.gates = { list: 5 }; expect(migrateSave(bad)!.gates!.list).toEqual([]);
  });
  it('a loaded save still jumps', () => {
    const { a, b } = gatePair(); const p = migrateSave(trip())!; Object.assign(P, p); P.sys = a;
    const A = P.bases.list.find(h => h.sys === a)!; expect(otherEnd(A)?.sys).toBe(b); expect(useGate(A).ok).toBe(true); expect(P.sys).toBe(b);
  });
});
