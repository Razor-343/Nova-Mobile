// Button actions of the gate card (ISL-67). Registered into panels.ts's action table like basesActs.
import { P } from '../sim/game/state';
import { holdingById } from '../sim/game/bases';
import { Result, collectTill, licenseGate, linkGates, setAccess, unlinkGates, useGate } from '../sim/game/gateways';
import { gateRecord } from '../sim/game/gateSite';
import type { Holding } from '../sim/game/baseTypes';

export interface GateActsCtx { say: (msg: string) => void; save: () => void; refresh: () => void; /** The pilot is in a new system: load it and leave the station screen. */ arrived: (from: number) => void }

export function initGatewayActs(acts: Record<string, (arg: string) => void>, c: GateActsCtx): void {
  const run = (r: Result) => { c.say(r.msg); if (r.ok) { c.refresh(); c.save(); } };
  const on = (id: string, f: (h: Holding) => Result) => { const h = holdingById(id); if (h) run(f(h)); };
  acts.gtoll = v => { const [id, t] = v.split('|'); on(id, h => setAccess(h, { toll: +t })); };
  acts.gstand = v => { const [id, f] = v.split('|'); on(id, h => setAccess(h, { standing: f ? { faction: f, min: 25 } : null })); };
  acts.gallow = v => { const [id, w] = v.split('|'); on(id, h => setAccess(h, { allow: w === 'owner' ? ['player'] : null })); };
  acts.gscan = id => on(id, h => setAccess(h, { scan: !gateRecord(h)?.access.scan }));
  acts.gdays = v => { const [id, w] = v.split('|'); on(id, h => setAccess(h, { days: w === 'all' ? null : { from: +w.split('-')[0], to: +w.split('-')[1] } })); };
  acts.glink = v => { const [a, b] = v.split('|'), x = holdingById(a), y = holdingById(b); if (x && y) run(linkGates(x, y)); };
  acts.gunlink = id => on(id, unlinkGates);
  acts.glicense = id => on(id, licenseGate);
  acts.gtill = id => on(id, collectTill);
  acts.gjump = id => { const h = holdingById(id); if (!h) return; const from = P.sys, r = useGate(h); c.say(r.msg); if (r.ok) { c.save(); c.arrived(from); } };
}
