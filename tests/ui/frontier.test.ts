// ISL-60: the Frontier tab's markup and actions (the same loop the Playwright spec drives in a browser, without a browser).
import { describe, it, expect, beforeEach } from 'vitest';
import { P, newPlayer } from '../../src/sim/game/state';
import { galaxy } from '../../src/sim/game/galaxy';
import { contactsIn, scanStrength, isInvestigated, resetExploration } from '../../src/sim/game/exploration';
import { frontierTab, frontierAct } from '../../src/ui/frontierPanel';

(globalThis as any).localStorage = { getItem: () => null, setItem() { }, removeItem() { } };
beforeEach(() => { newPlayer('Tester', 0); resetExploration(); });

const resolvable = () => galaxy().flatMap(s => contactsIn(s.id)).find(k => k.def.scan <= scanStrength() && k.def.kind !== 'anomaly' && k.def.pay.data)!;

describe('Frontier tab', () => {
  it('lists a contact once the sensors have found it (not on arrival), investigating pays data and marks it done', () => {
    const c = resolvable(); P.sys = c.sys;
    expect(frontierTab()).not.toContain(`data-contact="${c.id}"`); expect(frontierTab()).toContain('Nothing found here yet');
    P.looted['xp:seen:' + c.id] = 1; // what a ping or a close pass writes (sensors.ts)
    let h = frontierTab();
    expect(h).toContain(`data-contact="${c.id}"`); expect(h).toContain(c.def.name); expect(h).toContain(`data-a="finvest" data-v="${c.id}"`);
    const d0 = P.data; const r = frontierAct('finvest', c.id);
    expect(r.msgs[0]).toContain(c.def.name); expect(P.data).toBeGreaterThan(d0); expect(isInvestigated(c.id)).toBe(true);
    h = frontierTab(); expect(h).toContain('Done'); expect(h).not.toContain(`data-a="finvest" data-v="${c.id}"`);
    expect(frontierAct('finvest', c.id).msgs[0]).toBe('Already investigated');
  });
  it('shows the endgame as locked before the campaign ends and the board after', () => {
    expect(frontierTab()).toContain('Finish the campaign'); expect(frontierTab()).not.toContain('class="card site stronghold"');
    P.story.ending = 'seal'; P.xp.combat = 1e7;
    const h = frontierTab(); expect(h).not.toContain('Finish the campaign'); expect(h.match(/class="card site stronghold"/g)).toHaveLength(3);
    expect(h).toContain('data-a="fgoal"');
  });
  it('probes and goal claims report through messages', () => {
    expect(frontierAct('fprobe', 1).msgs[0]).toBe('Needs a probe launcher');
    expect(frontierAct('fgoal', 'g_sys_half').msgs[0]).toBe('Not claimable yet.');
    expect(frontierAct('nope', 1)).toEqual({ msgs: [], days: 0 });
  });
});
