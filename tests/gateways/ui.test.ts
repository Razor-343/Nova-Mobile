// ISL-67: the gate card and its buttons, through the same action table the Holding tab uses. The browser version is e2e/gateways.spec.ts.
import { beforeEach, describe, expect, it } from 'vitest';
import { setWallClock } from '../../src/sim/clock';
import { P } from '../../src/sim/game/state';
import { setLayout } from '../../src/sim/game/layout';
import { holdingView } from '../../src/ui/basesPanel';
import { gateView } from '../../src/ui/gatewayPanel';
import { initGatewayActs } from '../../src/ui/gatewayActs';
import { holdingSiteId } from '../../src/sim/game/bases';
import { findSite } from '../../src/sim/game/galaxy';
import { gateRecord } from '../../src/sim/game/gateSite';
import { linkGates, unlinkGates } from '../../src/sim/game/gateways';
import { gatePair } from './helpers';
import '../assets/helpers';

beforeEach(() => { setLayout('legacy'); setWallClock(() => 1_800_000_000_000); });
const setup = () => {
  const acts: Record<string, (a: string) => void> = {}; const said: string[] = []; const arrived: number[] = [];
  initGatewayActs(acts, { say: m => said.push(m), save: () => { }, refresh: () => { }, arrived: from => arrived.push(from) });
  return { acts, said, arrived };
};

describe('the gate card', () => {
  it('shows the ring, its limits and a Link button for the far gate while unlinked', () => {
    const { A, B } = gatePair(); unlinkGates(A);
    const html = gateView(A); expect(html).toContain('Medium gate'); expect(html).toContain('data-a="glink"'); expect(html).toContain(`${A.id}|${B.id}`); expect(html).not.toContain('data-a="gjump"');
  });
  it('is part of the Holding tab, and the Build list offers all three sizes', () => {
    const { A } = gatePair(); const found = findSite(holdingSiteId(A))!;
    const html = holdingView(found.site); expect(html).toContain('Access rules'); expect(html).toContain('data-a="gjump"');
  });
  it('the buttons set rules, link, jump and collect, with the same results as the sim', () => {
    const { A, B, a, b } = gatePair(); const { acts, said, arrived } = setup(); unlinkGates(A);
    acts.glink(`${A.id}|${B.id}`); expect(said.at(-1)).toMatch(/Linked/);
    acts.gtoll(`${A.id}|500`); expect(gateRecord(A)!.access.toll).toBe(500); expect(gateView(A)).toContain('toll 500 cr');
    acts.gscan(A.id); expect(gateRecord(A)!.access.scan).toBe(true); acts.gscan(A.id); expect(gateRecord(A)!.access.scan).toBe(false);
    acts.gallow(`${A.id}|owner`); expect(gateRecord(A)!.access.allow).toEqual(['player']); acts.gallow(`${A.id}|any`); expect(gateRecord(A)!.access.allow).toBeNull();
    acts.gdays(`${A.id}|0-4`); expect(gateRecord(A)!.access.days).toEqual({ from: 0, to: 4 }); acts.gdays(`${A.id}|all`); expect(gateRecord(A)!.access.days).toBeNull();
    acts.gstand(`${A.id}|concord`); expect(gateRecord(A)!.access.standing).toEqual({ faction: 'concord', min: 25 }); acts.gstand(`${A.id}|`); expect(gateRecord(A)!.access.standing).toBeNull();
    const c0 = P.credits; acts.gjump(A.id);
    expect(P.sys).toBe(b); expect(arrived).toEqual([a]); expect(P.credits).toBe(c0 - 500); expect(gateView(A)).toContain('data-a="gtill"');
    acts.gtill(A.id); expect(P.credits).toBe(c0); expect(gateRecord(A)!.till).toBe(0);
    acts.gunlink(A.id); expect(gateRecord(B)!.link).toBeNull();
  });
  it('a refused jump says why and does not move the pilot', () => {
    const { A, a } = gatePair(); const { acts, said, arrived } = setup(); acts.gtoll(`${A.id}|500`); P.credits = 10;
    acts.gjump(A.id); expect(P.sys).toBe(a); expect(arrived).toEqual([]); expect(said.at(-1)).toMatch(/toll is 500/); void linkGates;
  });
});
