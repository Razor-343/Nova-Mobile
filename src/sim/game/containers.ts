// Containers and item moves (ISL-149, Addendum E7): every place the player keeps things (ship hold, fitting, station storage, a property lot,
// a parked fleet ship, a wreck) is a container with a stack list and a capacity, and `moveItems` is the single rule check behind every drag and drop.
// The UI (ui/invWindows.ts) only shows stacks and forwards drops here; capacity, location and docked state are decided in this file (Addendum D).
import { COMMODITY, MODULE, SHIP } from '../../content/tables';
import { RNG } from '../../core/util';
import { Site } from './galaxy';
import { P, addCargo, cargoUsed, computeStats, removeCargo } from './state';
import { commodityM3, moduleKey, moduleM3, shipKey, shipM3, cargoKey, type ItemKey } from './volume';
import { fitFromStorage, lotsOf, ownedShip, parkedAt, storageFree, storageCapOf, storageUsed, storeAt, unfitToStorage, type Result } from './assets';

export type ContainerId = string;
/** Where a player can look: the flown ship, its fitting, storage at a station, a lot there, a parked ship, a wreck. */
export const holdId = 'hold', fitId = 'fit';
export const storeId = (site: string): ContainerId => `store|${site}`;
export const lotId = (site: string, lot: string): ContainerId => `lot|${site}|${lot}`;
export const shipHoldId = (ship: string): ContainerId => `ship|${ship}`;
export const wreckId = (wreck: string): ContainerId => `wreck|${wreck}`;

export type ContainerKind = 'hold' | 'fit' | 'store' | 'lot' | 'ship' | 'wreck';
export interface Parsed { kind: ContainerKind; site?: string; lot?: string; ship?: string; wreck?: string }
export function parseContainer(id: ContainerId): Parsed | null {
  const p = id.split('|');
  switch (p[0]) {
    case 'hold': return p.length === 1 ? { kind: 'hold' } : null;
    case 'fit': return p.length === 1 ? { kind: 'fit' } : null;
    case 'store': return p[1] ? { kind: 'store', site: p[1] } : null;
    case 'lot': return p[1] && p[2] ? { kind: 'lot', site: p[1], lot: p[2] } : null;
    case 'ship': return p[1] ? { kind: 'ship', ship: p[1] } : null;
    case 'wreck': return p[1] ? { kind: 'wreck', wreck: p[1] } : null;
  }
  return null;
}

/** What the player is doing right now: docked at `site` (null in flight) and, in flight, which wrecks are within reach. */
export interface MoveCtx { site: Site | null; nearWreck?: (id: string) => boolean }

export interface Stack {
  key: ItemKey; kind: 'cargo' | 'module' | 'ship'; id: string; name: string; qty: number;
  /** Cubic metres of one unit (a tonne, a module, a hull) and of the whole stack. */
  unitM3: number; m3: number; unit: 't' | '×'; detail: string;
}
export interface Capacity { used: number; cap: number | null; unit: 't' | 'm³' | '×' }

// ------------------------------------------------------------------ wrecks: a little salvage, deterministic from the wreck's id, taken once

const taken = new Map<string, Record<string, number>>();
const SALVAGE = ['alloys', 'machinery', 'electronics', 'polymers', 'ferrous'];
/** What is left to take from a wreck: one or two kinds of scrap, 1 to 6 t each (a function of the wreck id, so a reload finds the same). */
export function wreckLoot(id: string): Record<string, number> {
  const r = new RNG(`wreck|${id}`), out: Record<string, number> = {}, gone = taken.get(id) ?? {};
  const n = 1 + Math.floor(r.next() * 2);
  for (let i = 0; i < n; i++) { const k = SALVAGE[Math.floor(r.next() * SALVAGE.length)]; out[k] = (out[k] ?? 0) + 1 + Math.floor(r.next() * 6); }
  for (const k in out) { out[k] -= gone[k] ?? 0; if (out[k] <= 0) delete out[k]; }
  return out;
}
export const resetWrecks = (): void => taken.clear();

// ------------------------------------------------------------------ placement helpers (lots)

const placeOf = (site: string, key: string): string | null => {
  const l = storeAt(site).place[key]?.lot ?? null;
  return l && lotsOf(site).some(x => x.id === l) ? l : null;
};

// ------------------------------------------------------------------ contents

function storeStacks(site: string): Stack[] {
  const st = storeAt(site), out: Stack[] = [];
  for (const id of Object.keys(st.cargo).sort()) if (st.cargo[id] > 0 && COMMODITY[id]) out.push(cargoStack(id, st.cargo[id]));
  const counts: Record<string, number> = {}; for (const m of st.mods) counts[m] = (counts[m] ?? 0) + 1;
  for (const id of Object.keys(counts).sort()) out.push(moduleStack(id, counts[id]));
  for (const s of parkedAt(site)) out.push(shipStack(s.id));
  return out;
}
const cargoStack = (id: string, qty: number): Stack => ({ key: cargoKey(id), kind: 'cargo', id, name: COMMODITY[id].name, qty, unitM3: commodityM3(id), m3: round2(qty * commodityM3(id)), unit: 't', detail: 'Cargo' });
const moduleStack = (id: string, qty: number): Stack => ({ key: moduleKey(id), kind: 'module', id, name: MODULE[id].name, qty, unitM3: moduleM3(id), m3: round2(qty * moduleM3(id)), unit: '×', detail: `Module · ${MODULE[id].slot}` });
function shipStack(id: string): Stack {
  const s = ownedShip(id)!, d = SHIP[s.ship];
  return { key: shipKey(id), kind: 'ship', id, name: d.name, qty: 1, unitM3: shipM3(s.ship), m3: shipM3(s.ship), unit: '×', detail: `Ship · ${d.cls}` };
}
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** The stacks in a container, in a stable order. Empty when the container does not exist. */
export function containerStacks(id: ContainerId): Stack[] {
  const c = parseContainer(id); if (!c) return [];
  switch (c.kind) {
    case 'hold': return Object.keys(P.cargo).sort().filter(k => P.cargo[k] > 0 && COMMODITY[k]).map(k => cargoStack(k, P.cargo[k]));
    case 'fit': {
      const counts: Record<string, number> = {}; for (const m of P.mods) counts[m] = (counts[m] ?? 0) + 1;
      return Object.keys(counts).sort().map(m => ({ ...moduleStack(m, counts[m]), detail: `Fitted · ${MODULE[m].slot}` }));
    }
    case 'store': return storeStacks(c.site!).filter(s => !placeOf(c.site!, s.key));
    case 'lot': return storeStacks(c.site!).filter(s => placeOf(c.site!, s.key) === c.lot);
    case 'ship': { const s = ownedShip(c.ship!); return s ? Object.keys(s.cargo).sort().filter(k => s.cargo[k] > 0 && COMMODITY[k]).map(k => cargoStack(k, s.cargo[k])) : []; }
    case 'wreck': { const l = wreckLoot(c.wreck!); return Object.keys(l).sort().map(k => cargoStack(k, l[k])); }
  }
}

const holdCap = (): number => computeStats(SHIP[P.ship], P.mods).cargo;
const shipCap = (id: string): number => { const s = ownedShip(id); return s ? computeStats(SHIP[s.ship], s.mods).cargo : 0; };
const shipUsed = (id: string): number => Object.values(ownedShip(id)?.cargo ?? {}).reduce((a, b) => a + b, 0);

export function containerCapacity(id: ContainerId): Capacity {
  const c = parseContainer(id); if (!c) return { used: 0, cap: null, unit: '×' };
  switch (c.kind) {
    case 'hold': return { used: cargoUsed(), cap: holdCap(), unit: 't' };
    case 'fit': return { used: P.mods.length, cap: null, unit: '×' };
    case 'store': return { used: storageUsed(c.site!), cap: storageCapOf(c.site!), unit: 'm³' };
    case 'lot': return { used: round2(containerStacks(id).reduce((n, s) => n + s.m3, 0)), cap: lotsOf(c.site!).find(l => l.id === c.lot)?.m3 ?? 0, unit: 'm³' };
    case 'ship': return { used: shipUsed(c.ship!), cap: shipCap(c.ship!), unit: 't' };
    case 'wreck': return { used: 0, cap: null, unit: 't' };
  }
}

/** A short title for a container (shown on its inventory pane) */
export function containerTitle(id: ContainerId): string {
  const c = parseContainer(id); if (!c) return 'Container';
  switch (c.kind) {
    case 'hold': return `${SHIP[P.ship].name} · hold`;
    case 'fit': return `${SHIP[P.ship].name} · fitting`;
    case 'store': return 'Station storage';
    case 'lot': { const l = lotsOf(c.site!).find(x => x.id === c.lot); return l ? `Lot · ${l.m3.toLocaleString()} m³` : 'Lot'; }
    case 'ship': { const s = ownedShip(c.ship!); return s ? `${SHIP[s.ship].name} · hold` : 'Ship hold'; }
    case 'wreck': return 'Wreck';
  }
}

/** Why a container cannot be used right now ('' when it can). */
export function containerBlock(id: ContainerId, ctx: MoveCtx): string {
  const c = parseContainer(id); if (!c) return 'No such container.';
  switch (c.kind) {
    case 'hold': return '';
    case 'fit': return '';
    case 'store': return ctx.site?.id === c.site ? '' : 'You are not docked at that station.';
    case 'lot': return ctx.site?.id !== c.site ? 'You are not docked at that station.' : lotsOf(c.site!).some(l => l.id === c.lot) ? '' : 'You do not own that lot.';
    case 'ship': { const s = ownedShip(c.ship!); return !s ? 'No such ship.' : s.job ? 'That ship is out on a job.' : ctx.site?.id === s.site ? '' : 'That ship is not docked here with you.'; }
    case 'wreck': return ctx.site ? 'Wrecks are out in space.' : ctx.nearWreck?.(c.wreck!) ? '' : 'Too far from the wreck: fly closer.';
  }
}

// ------------------------------------------------------------------ the move

const fail = (msg: string): Result => ({ ok: false, msg });
const ok = (msg: string): Result => ({ ok: true, msg });
const fitsTxt = (n: number, unit: string): string => `${Math.max(0, Math.floor(n)).toLocaleString()} ${unit} would fit`;

/** Moves `qty` of the stack `key` (all of it when omitted) from one container to another. All-or-nothing: a drop that does not fully fit is refused. */
export function moveItem(from: ContainerId, to: ContainerId, key: ItemKey, ctx: MoveCtx, qty?: number): Result {
  if (from === to) return fail('That is already there.');
  const a = parseContainer(from), b = parseContainer(to); if (!a || !b) return fail('No such container.');
  const why = containerBlock(from, ctx) || containerBlock(to, ctx); if (why) return fail(why);
  const src = containerStacks(from).find(s => s.key === key); if (!src) return fail('That is not there any more.');
  const n = qty === undefined ? src.qty : Math.floor(qty);
  if (!Number.isFinite(n) || n < 1) return fail('Pick an amount of 1 or more.');
  if (n > src.qty) return fail(`Only ${src.qty} there.`);
  if (a.kind === 'wreck' && b.kind !== 'hold') return fail('Loot goes to your hold.');
  if (b.kind === 'wreck') return fail('A wreck is not storage.');
  const site = ctx.site;
  // modules and ships never ride in a cargo hold
  if (src.kind !== 'cargo' && (b.kind === 'hold' || b.kind === 'ship')) return fail(src.kind === 'module' ? 'Modules do not go in a cargo hold: fit them or store them.' : 'A ship cannot ride in a hold.');
  if (src.kind === 'ship') return placeMove(a, b, src, n, to);
  if (src.kind === 'module') {
    if (a.kind === 'fit' && (b.kind === 'store' || b.kind === 'lot')) return unfit(site!, src, n, b, to);
    if ((a.kind === 'store' || a.kind === 'lot') && b.kind === 'fit') return fit(site!, src, n);
    if ((a.kind === 'store' || a.kind === 'lot') && (b.kind === 'store' || b.kind === 'lot')) return placeMove(a, b, src, n, to);
    return fail('That cannot go there.');
  }
  return moveCargo(a, b, src, n, from, to, ctx);
}

/** Several stacks at once (multi-select): each is moved by the same rules; the result says how many went. */
export function moveItems(from: ContainerId, to: ContainerId, items: { key: ItemKey; qty?: number }[], ctx: MoveCtx): Result {
  let moved = 0; let last = ''; const bad: string[] = [];
  for (const it of items) { const r = moveItem(from, to, it.key, ctx, it.qty); if (r.ok) { moved++; last = r.msg; } else bad.push(r.msg); }
  if (items.length === 1) return moved ? ok(last) : fail(bad[0]);
  if (!moved) return fail(bad[0] ?? 'Nothing moved.');
  return ok(`${moved} of ${items.length} moved${bad.length ? `. ${bad[0]}` : '.'}`);
}

function moveCargo(a: Parsed, b: Parsed, src: Stack, n: number, from: ContainerId, to: ContainerId, ctx: MoveCtx): Result {
  const id = src.id, m3 = commodityM3(id);
  // cargo can only land in a hold, a ship, storage or a lot: refuse anything else before touching state
  if (b.kind !== 'hold' && b.kind !== 'ship' && b.kind !== 'store' && b.kind !== 'lot') return fail('Cargo cannot go there.');
  // lot <-> store of the same site is placement only
  if ((a.kind === 'store' || a.kind === 'lot') && (b.kind === 'store' || b.kind === 'lot')) return placeMove(a, b, src, n, to);
  // capacity first, nothing changes until the drop is known to fit
  if (b.kind === 'hold') { const room = holdCap() - cargoUsed(); if (n > room + 1e-9) return fail(`Your hold is full: ${fitsTxt(room, 't')}.`); }
  if (b.kind === 'ship') { const room = shipCap(b.ship!) - shipUsed(b.ship!); if (n > room + 1e-9) return fail(`That hold is full: ${fitsTxt(room, 't')}.`); }
  const dest = b.kind === 'store' || b.kind === 'lot' ? b.site! : null;
  if (dest && a.kind !== 'store' && a.kind !== 'lot') {
    const room = storageFree(dest) / m3; if (n > room + 1e-9) return fail(`Storage here is full: ${fitsTxt(room, 't')}.`);
  }
  if (b.kind === 'lot') {
    const lot = lotsOf(b.site!).find(l => l.id === b.lot)!, cur = placeOf(b.site!, src.key);
    const here = containerStacks(to).filter(s => s.key !== src.key).reduce((x, s) => x + s.m3, 0), stored = storeAt(b.site!).cargo[id] ?? 0;
    if (cur && cur !== b.lot) return fail('That stack is in another lot: move it to storage first.');
    if (!cur && stored > 0) return fail('There is already some in storage: move that stack into the lot instead.');
    if (here + (stored + n) * m3 > lot.m3 + 1e-9) return fail(`That lot is full: ${fitsTxt((lot.m3 - here - stored * m3) / m3, 't')}.`);
  }
  // take
  const stName = COMMODITY[id].name;
  if (a.kind === 'hold') removeCargo(id, n);
  else if (a.kind === 'ship') { const s = ownedShip(a.ship!)!; s.cargo[id] -= n; if (s.cargo[id] <= 0) delete s.cargo[id]; }
  else if (a.kind === 'wreck') { const g = taken.get(a.wreck!) ?? {}; g[id] = (g[id] ?? 0) + n; taken.set(a.wreck!, g); }
  else { const st = storeAt(a.site!); st.cargo[id] -= n; if (st.cargo[id] <= 0) { delete st.cargo[id]; delete st.place[src.key]; } }
  // give
  if (b.kind === 'hold') addCargo(id, n);
  else if (b.kind === 'ship') { const s = ownedShip(b.ship!)!; s.cargo[id] = (s.cargo[id] ?? 0) + n; }
  else {
    const st = storeAt(b.site!); st.cargo[id] = (st.cargo[id] ?? 0) + n;
    if (b.kind === 'lot') st.place[src.key] = { lot: b.lot!, x: 0, y: 0, z: 0, rot: 0 };
  }
  return ok(`${n} t ${stName} moved.`);
}

/** Moving whole stacks between storage and lots changes where they sit, not how much is stored. */
function placeMove(a: Parsed, b: Parsed, src: Stack, n: number, to: ContainerId): Result {
  const okK = (k: Parsed) => k.kind === 'store' || k.kind === 'lot';
  if (!okK(a) || !okK(b) || a.site !== b.site) return fail('That cannot go there.');
  if (n !== src.qty) return fail('A stack goes into a lot whole: do not split it.');
  const st = storeAt(b.site!);
  if (b.kind === 'lot') {
    const lot = lotsOf(b.site!).find(l => l.id === b.lot)!;
    const here = containerStacks(to).reduce((x, s) => x + s.m3, 0);
    if (here + src.m3 > lot.m3 + 1e-9) return fail(`That lot is full: ${fitsTxt(lot.m3 - here, 'm³')} of ${src.m3.toLocaleString()} m³ needed.`);
    st.place[src.key] = { lot: b.lot!, x: 0, y: 0, z: 0, rot: 0 };
  } else delete st.place[src.key];
  return ok(`${src.name} moved.`);
}

function fit(site: Site, src: Stack, n: number): Result {
  let done = 0, why = '';
  for (let i = 0; i < n; i++) {
    const idx = storeAt(site.id).mods.indexOf(src.id); if (idx < 0) break;
    const r = fitFromStorage(site, idx); if (!r.ok) { why = r.msg; break; } done++;
  }
  clearEmptyPlace(site.id, src);
  return done === n ? ok(`${src.name} fitted.`) : fail(why || 'Cannot fit that.');
}
function unfit(site: Site, src: Stack, n: number, b: Parsed, to: ContainerId): Result {
  const need = n * src.unitM3;
  if (need > storageFree(site.id) + 1e-9) return fail(`Storage here is full: ${fitsTxt(storageFree(site.id) / src.unitM3, '×')}.`);
  if (b.kind === 'lot') {
    const lot = lotsOf(b.site!).find(l => l.id === b.lot)!, here = containerStacks(to).reduce((x, s) => x + s.m3, 0), inLot = placeOf(site.id, src.key) === b.lot;
    if (!inLot && storeAt(site.id).mods.includes(src.id)) return fail('There are already some in storage: move that stack into the lot instead.');
    if (here + need > lot.m3 + 1e-9) return fail(`That lot is full: ${fitsTxt(lot.m3 - here, 'm³')}.`);
  }
  let done = 0, why = '';
  for (let i = 0; i < n; i++) { const idx = P.mods.indexOf(src.id); const r = unfitToStorage(site, idx); if (!r.ok) { why = r.msg; break; } done++; }
  if (done && b.kind === 'lot') storeAt(site.id).place[src.key] = { lot: b.lot!, x: 0, y: 0, z: 0, rot: 0 };
  return done === n ? ok(`${src.name} stored.`) : fail(why || 'Cannot remove that.');
}
function clearEmptyPlace(siteId: string, src: Stack): void {
  const st = storeAt(siteId); if (!st.mods.includes(src.id)) delete st.place[src.key];
}
