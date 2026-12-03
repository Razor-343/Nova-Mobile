// Button actions for the storage, crew and assets panels (ISL-55). Registered into panels.ts's action table by initHoldingsActs,
// so those files only format markup and the transactions stay in sim/game/assets.ts.
import { PROPERTY, type PropertyKind } from '../content/data/volumes';
import { Site } from '../sim/game/galaxy';
import { P } from '../sim/game/state';
import { FleetRole } from '../sim/game/holdings';
import { moduleCost, sellModule } from '../sim/game/economy';
import {
  Result, assignCaptain, boardCrew, buyCommodityToStorage, buyModuleToStorage, buyShipParked, crewCandidates, dismissCrew, fetchCargo, fitFromStorage, hireCrew,
  leaveShip, parkedShipQuote, releaseEscort, buyLot, sellLot, removeCaptain, repairOwnedShip, sellOwnedShip, sellStoredModule, setFleetRole, stashCargo, stopJob, switchShip, unfitToStorage,
} from '../sim/game/assets';
import { SHIP, MODULE } from '../content/tables';
import { sellItem } from '../sim/game/jobs';
import { clearAssetFilter, setAssetFilter } from './assetsPanel';
import type { AssetKind } from './assetsModel';
import { openInv } from './invWindows';

export interface ActsCtx {
  site: () => Site;
  say: (msg: string) => void;
  /** The flown ship's fitting or identity changed: rebuild it in the world and save. */
  refit: () => void;
  /** Wingmen were added or removed. */
  wingsChanged: () => void;
  save: () => void;
}

export function initHoldingsActs(acts: Record<string, (arg: string) => void>, c: ActsCtx): void {
  const run = (r: Result, after?: () => void) => { c.say(r.msg); if (r.ok) { after?.(); c.save(); } };
  // outfitter (installed modules: store or sell; buy straight to storage)
  acts.unfit = i => run(unfitToStorage(c.site(), +i), c.refit);
  acts.sellfit = i => { const why = sellModule(+i); if (why) { c.say(why); return; } c.say('Module sold.'); c.refit(); c.save(); };
  acts.fitstore = id => { const m = MODULE[id]; if (m) run(buyModuleToStorage(c.site(), id, moduleCost(m))); };
  // shipyard
  acts.buypark = id => {
    const d = SHIP[id]; if (!d) return;
    run(buyShipParked(c.site(), id, parkedShipQuote(d, c.site().tech)));
  };
  // storage tab
  acts.sfit = i => run(fitFromStorage(c.site(), +i), c.refit);
  acts.ssellmod = i => run(sellStoredModule(c.site(), +i));
  acts.sstash = v => { const [id, q] = v.split('|'); run(stashCargo(c.site(), id, +q)); };
  acts.sfetch = v => { const [id, q] = v.split('|'); run(fetchCargo(c.site(), id, +q)); };
  acts.sbuy = v => { const [id, q] = v.split('|'); run(buyCommodityToStorage(c.site(), id, +q)); };
  acts.sellitem = v => { const [id, q] = v.split('|'); run(sellItem(id, +q, c.site().id)); };
  acts.slotbuy = k => { if (k in PROPERTY) run(buyLot(c.site(), k as PropertyKind)); };
  acts.slotsell = id => run(sellLot(c.site(), id));
  acts.sswitch = id => run(switchShip(c.site(), id), c.refit);
  acts.srepair = id => run(repairOwnedShip(c.site(), id));
  acts.ssellship = id => {
    const s = P.assets.ships.find(x => x.id === id); if (!s) return;
    if (typeof confirm === 'function' && !confirm(`Sell the ${SHIP[s.ship].name}?`)) return;
    run(sellOwnedShip(c.site(), id));
  };
  // crew tab
  acts.chire = id => { const cand = crewCandidates(c.site()).find(x => x.id === id); if (cand) run(hireCrew(c.site(), cand)); };
  acts.cdismiss = id => run(dismissCrew(id));
  acts.cboard = v => { const [id, who] = v.split('|'); run(boardCrew(c.site(), id, who), () => c.refit()); };
  acts.cashore = id => run(leaveShip(c.site(), id), () => c.refit());
  acts.ccaptain = v => { const [ship, id] = v.split('|'); run(assignCaptain(c.site(), ship, id), () => c.refit()); };
  acts.cuncaptain = id => run(removeCaptain(c.site(), id));
  acts.cstop = id => run(stopJob(id));
  acts.crole = v => {
    const [ship, role, to] = v.split('|');
    run(setFleetRole(c.site(), ship, role as FleetRole, role === 'hauler' ? { from: c.site().id, to } : {}), role === 'escort' ? () => c.wingsChanged() : undefined);
  };
  acts.crelease = id => run(releaseEscort(c.site(), id), () => c.wingsChanged());
  // inventory windows (ISL-149): open one container as its own window
  acts.invopen = id => openInv(id);
  // assets window (filters; "set route" uses the existing `plot` action)
  acts.asearch = () => { const el = document.getElementById('assetq') as HTMLInputElement | null; setAssetFilter({ q: el?.value ?? '' }); };
  acts.akind = k => setAssetFilter({ kind: k as AssetKind | 'all' });
  acts.afaction = f => setAssetFilter({ faction: f });
  acts.asys = s => setAssetFilter({ sys: s === '' ? null : +s });
  acts.aclear = () => clearAssetFilter();
}
