// Button actions of the Holding tab and the claim cards (ISL-27). Registered into panels.ts's action table like holdingsActs.
import { Body, Site } from '../sim/game/galaxy';
import { P } from '../sim/game/state';
import { BaseModuleId } from '../content/data/bases';
import { boardCrew, leaveShip, stashCargo } from '../sim/game/assets';
import { closeClaimPrompt, keepClaimName, openClaimPrompt } from './basesPanel';
import { FLAGSHIP } from '../sim/game/holdings';
import { Result, claim, renameHolding, convertToStation, holdingOfSite, orderModule, upgradeModule } from '../sim/game/bases';

export interface BaseActsCtx { site: () => Site; body: () => Body; say: (msg: string) => void; save: () => void; refresh: () => void }

export function initBasesActs(acts: Record<string, (arg: string) => void>, c: BaseActsCtx): void {
  const run = (r: Result) => { c.say(r.msg); if (r.ok) { c.refresh(); c.save(); } };
  const here = () => holdingOfSite(c.site().id);
  const typed = (id: string): string | undefined => typeof document === 'undefined' ? undefined : (document.getElementById(id) as HTMLInputElement | null)?.value;
  acts.bclaim = mode => openClaimPrompt(c.body(), mode === 'orbit' ? 'orbit' : 'ground'); // the name prompt; nothing is charged until it is confirmed
  acts.bclaimgo = mode => { const r = claim(c.body(), mode === 'orbit' ? 'orbit' : 'ground', typed('hname')); if (r.ok) closeClaimPrompt(); else keepClaimName(typed('hname') ?? ''); run(r); };
  acts.bclaimcancel = () => closeClaimPrompt();
  acts.brename = () => { const h = here(); if (h) run(renameHolding(h, typed('hrename'))); };
  acts.border = id => { const h = here(); if (h) run(orderModule(h, id as BaseModuleId)); };
  acts.bupgrade = i => { const h = here(); if (h) run(upgradeModule(h, +i)); };
  acts.bconvert = () => { const h = here(); if (h) run(convertToStation(h)); };
  acts.bsell = () => { const h = here(); if (h) { h.sell = !h.sell; c.say(h.sell ? 'The market sells surplus goods.' : 'The market keeps its goods.'); c.refresh(); c.save(); } };
  acts.bdeliver = v => { const [id, q] = v.split('|'); run(stashCargo(c.site(), id, +q)); };
  acts.bstaff = id => run(leaveShip(c.site(), id));
  acts.bunstaff = id => run(boardCrew(c.site(), id, FLAGSHIP));
  void P;
}
