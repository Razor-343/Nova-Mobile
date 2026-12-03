// Player gateways (ISL-67, Addendum D4). A gate is a station module (ISL-27): hauled materials, Antecedent exotic parts (relics) and
// days of build time on the galaxy clock. Two linked gates, at most GATE.maxLinkLy apart, open an instant crossing under the owner's rules.
//
// Everything here is a pure function of the save (Addendum D5.3): a player action in, a result out. The UI only shows it.
//   - operation: power (He-3 from the entry gate's store) = ship mass x distance; mass per jump and per day; a cooldown per ship;
//     both ends online (built, powered, staffed, upkeep paid, not damaged or besieged, standby fuel on hand).
//   - access (the owner's rules): toll, standing threshold, allow-list, contraband scan, time window.
//   - factions: an unlicensed gate in faction space costs standing once and draws raiders (bases.raidChance); a licence fee ends it.
//   - upkeep and vulnerability: the module's upkeep is part of the holding's; raids and sieges take the ring offline (holdingDay);
//     a gate that cannot burn its standby fuel goes dark.
//   - traffic: other ships use open gates each day under the same rules (gatesDay), so tolls and fuel burn are real in single-player.
import { COMMODITY, FACTION, FACTIONS, SHIP } from '../../content/tables';
import { GATE, GATE_SIZE } from '../../content/data/gateways';
import { LY } from '../../content/data/interstellar';
import { XP } from '../../content/data/progression';
import { RNG, clamp, esc } from '../../core/util';
import { galaxy } from './galaxy';
import { gameDay, wallNow } from '../clock';
import { P, adjustRep, addCredits, cargoUsed, logLine, stats } from './state';
import { addXp } from '../progression';
import { pushNews } from './news';
import { syncWorld } from './worldTick';
import { storeAt } from './assets';
import { FLAGSHIP } from './holdings';
import { GatesState, Gate, GateAccess, gatesDefaults, newGate, openAccess } from './gateTypes';
import { Holding } from './baseTypes';
import { holdingById, holdingSiteId, runStates } from './bases';
import { gateModule, gateRecord, gateSizeOf, licensor, siteCheck } from './gateSite';
import { GALAXY_SEED } from '../../content/expand';

export type Result = { ok: boolean; msg: string };
const fail = (msg: string): Result => ({ ok: false, msg });
const ok = (msg: string): Result => ({ ok: true, msg });

export const gatesState = (): GatesState => (P.gates ??= gatesDefaults(gameDay()));
export function ensureGate(h: Holding): Gate {
  const st = gatesState(); let g = st.list.find(x => x.holding === h.id);
  if (!g) { g = newGate(h.id); st.list.push(g); }
  return g;
}
export const gateById = (id: string): Gate | undefined => P.gates?.list.find(g => g.id === id);
/** The holding at the far end of `h`'s link, if there is one. */
export function otherEnd(h: Holding): Holding | undefined {
  const g = gateRecord(h), far = g?.link ? gateById(g.link) : undefined;
  return far ? holdingById(far.holding) : undefined;
}
/** Helium-3 in the gate's own store (the holding's station store). */
export const fuelOf = (h: Holding): number => P.assets.storage[holdingSiteId(h)]?.cargo.helium ?? 0;
export const lyBetweenSystems = (a: number, b: number): number => { const g = galaxy(); return Math.hypot(g[a].x - g[b].x, g[a].y - g[b].y) * LY.perUnit; };
/** He-3 one crossing burns: proportional to ship mass x distance (D4). */
export const jumpPower = (mass: number, ly: number): number => Math.round(mass * ly * GATE.powerPerTonLy * 100) / 100;

// ------------------------------------------------------------------ online

/** A gate end is online when its ring is built and running (power, crew, undamaged), the holding is not besieged or idle, and the standby fuel is on hand. */
export function online(h: Holding, day: number = gameDay()): { ok: boolean; why: string } {
  const m = gateModule(h); if (!m) return { ok: false, why: 'no gate here' };
  if (m.state !== 'built') return { ok: false, why: 'the ring is still under construction' };
  const run = runStates(h, day).find(r => r.mod === m);
  if (!run?.running) return { ok: false, why: run?.why || 'the ring is offline' };
  if (h.idle) return { ok: false, why: 'upkeep is unpaid' };
  if (day < h.besiegedUntil) return { ok: false, why: `besieged until day ${h.besiegedUntil}` };
  // Current fuel decides, not the cached flag: the day's standby must be paid or the store must cover it.
  if (gateRecord(h)?.paid !== day && fuelOf(h) < GATE.standbyT) return { ok: false, why: 'out of standby fuel (He-3)' };
  return { ok: true, why: '' };
}

// ------------------------------------------------------------------ linking

/** Why `a` and `b` cannot be linked ('' when they can). The far end has to be built first, which means reached first. */
export function linkBlock(a: Holding, b: Holding): string {
  if (a.id === b.id) return 'A gate needs a second gate at another star.';
  if (a.sys === b.sys) return 'Both ends must stand at different stars.';
  for (const h of [a, b]) {
    const m = gateModule(h); if (!m || m.state !== 'built') return `${h.name}: the gate ring is not built yet.`;
    if (gateRecord(h)?.link) return `${h.name} is already linked.`;
    const s = siteCheck(h); if (!s.ok) return `${h.name}: ${s.why}`;
  }
  const ly = lyBetweenSystems(a.sys, b.sys);
  if (ly > GATE.maxLinkLy) return `${ly.toFixed(1)} ly is too far: a link spans at most ${GATE.maxLinkLy} ly.`;
  return '';
}
export function linkGates(a: Holding, b: Holding): Result {
  const why = linkBlock(a, b); if (why) return fail(why);
  const ga = ensureGate(a), gb = ensureGate(b); ga.link = gb.id; gb.link = ga.id;
  for (const h of [a, b]) reactToGate(h);
  const day = gameDay(), g = galaxy();
  pushNews({ day, kind: 'player', text: `${P.name} opened a gate between ${g[a.sys].name} and ${g[b.sys].name}.`, sys: a.sys });
  return ok(`Linked ${a.name} to ${b.name}, ${lyBetweenSystems(a.sys, b.sys).toFixed(1)} ly apart.`);
}
export function unlinkGates(h: Holding): Result {
  const g = gateRecord(h); if (!g?.link) return fail('This gate is not linked.');
  const far = gateById(g.link); if (far) far.link = null;
  g.link = null; return ok('The link is closed.');
}

/** The faction that owns the system takes note of an unlicensed gate: standing falls once, and the news says why. */
function reactToGate(h: Holding): void {
  const g = ensureGate(h), f = licensor(h); if (!f || g.licensed || g.warned) return;
  g.warned = true; adjustRep(f, -GATE.unlicensedRep);
  pushNews({ day: gameDay(), kind: 'player', text: `${FACTION[f].short} declares ${P.name}'s unlicensed gate at ${h.name} hostile.`, sys: h.sys });
  logLine(`${FACTION[f].short} treats ${h.name}'s gate as hostile`);
}
export const licenseCost = (): number => GATE.licenseFee;
export function licenseBlock(h: Holding): string {
  const m = gateModule(h); if (!m) return 'No gate here.';
  const g = ensureGate(h);
  if (!licensor(h)) return 'Nobody here licenses gates.';
  if (g.licensed) return 'Already licensed.';
  return P.credits < GATE.licenseFee ? `Costs ${GATE.licenseFee.toLocaleString()} cr.` : '';
}
export function licenseGate(h: Holding): Result {
  const why = licenseBlock(h); if (why) return fail(why);
  const f = licensor(h)!, g = ensureGate(h); addCredits(-GATE.licenseFee); g.licensed = true; adjustRep(f, GATE.licensedRep);
  return ok(`${FACTION[f].short} licenses ${esc(h.name)}'s gate.`);
}

// ------------------------------------------------------------------ the owner's rules

/** Replaces the access rules after clamping them to what the rules allow. Unknown factions and out-of-range numbers are refused or clamped. */
export function setAccess(h: Holding, a: Partial<GateAccess>): Result {
  if (!gateModule(h)) return fail('No gate here.');
  const cur = ensureGate(h).access, next: GateAccess = { ...cur, ...a };
  next.toll = clamp(Math.floor(Number.isFinite(next.toll) ? next.toll : 0), 0, GATE.maxToll);
  if (next.standing) {
    if (!FACTION[next.standing.faction]) return fail('Unknown faction.');
    next.standing = { faction: next.standing.faction, min: clamp(Math.round(Number(next.standing.min) || 0), -100, 100) };
  }
  if (next.allow) {
    const ids = [...new Set(next.allow.filter(f => f === 'player' || FACTION[f]))]; next.allow = ids.length ? ids : null;
  }
  next.scan = next.scan === true;
  if (next.days) {
    const w = next.days, from = Math.floor(Number(w.from)), to = Math.floor(Number(w.to));
    if (!(from >= 0 && from < GATE.weekDays && to >= 0 && to < GATE.weekDays)) return fail(`Time windows use days 0 to ${GATE.weekDays - 1} of the galaxy week.`);
    next.days = { from, to };
  }
  ensureGate(h).access = next;
  return ok('Access rules saved.');
}
const inWindow = (w: { from: number; to: number }, day: number): boolean => { const d = day % GATE.weekDays; return w.from <= w.to ? d >= w.from && d <= w.to : d >= w.from || d <= w.to; };
export function accessText(a: GateAccess): string {
  const parts: string[] = [];
  parts.push(a.toll > 0 ? `toll ${a.toll.toLocaleString()} cr` : 'no toll');
  if (a.standing) parts.push(`standing ${a.standing.min}+ with ${FACTION[a.standing.faction]?.short ?? a.standing.faction}`);
  if (a.allow) parts.push(`allow-list: ${a.allow.map(f => (f === 'player' ? 'you' : FACTION[f]?.short ?? f)).join(', ')}`);
  if (a.scan) parts.push('contraband scan');
  if (a.days) parts.push(`open days ${a.days.from}-${a.days.to} of the week`);
  return parts.join(' · ');
}
export function collectTill(h: Holding): Result {
  const g = gateRecord(h); if (!g || g.till <= 0) return fail('The till is empty.');
  const n = g.till; g.till = 0; addCredits(n); return ok(`Collected ${n.toLocaleString()} cr in tolls.`);
}

// ------------------------------------------------------------------ crossing

export interface Traveller { id: string; flag: string; mass: number; sizeClass: number; rep: Record<string, number>; cargo: Record<string, number>; credits: number }
export interface Passage { ok: boolean; why: string; toll: number; power: number; ly: number }

/** The player's flagship as a traveller. The owner's own flag is `player`. */
export function playerTraveller(): Traveller {
  return { id: FLAGSHIP, flag: 'player', mass: Math.round(stats().mass + cargoUsed()), sizeClass: SHIP[P.ship].sizeClass, rep: P.rep, cargo: P.cargo, credits: P.credits };
}

/**
 * May `t` cross through gate `h` now? Checks every operating and access rule in a fixed order and gives the first reason it may not.
 * Pure: it reads the save and changes nothing.
 */
export function passBlock(h: Holding, t: Traveller, now: number = wallNow(), day: number = gameDay()): Passage {
  const no = (why: string, ly = 0): Passage => ({ ok: false, why, toll: 0, power: 0, ly });
  const g = gateRecord(h), far = otherEnd(h), fg = far ? gateRecord(far) : undefined;
  if (!g || !far || !fg) return no('This gate is not linked to another.');
  const ly = lyBetweenSystems(h.sys, far.sys);
  for (const e of [h, far]) { const o = online(e, day); if (!o.ok) return no(`${e.name} is offline: ${o.why}.`, ly); }
  const sz = [gateSizeOf(h)!, gateSizeOf(far)!];
  const maxClass = Math.min(...sz.map(s => s.maxSizeClass)), perJump = Math.min(...sz.map(s => s.perJump)), perDay = Math.min(...sz.map(s => s.perDay));
  if (t.sizeClass > maxClass) return no(`Too large: this link passes hulls up to size class ${maxClass}.`, ly);
  if (t.mass > perJump) return no(`Too heavy: ${t.mass} t is over the ${perJump} t limit for one jump.`, ly);
  for (const e of [g, fg]) if (e.load.day === day && e.load.mass + t.mass > perDay) return no(`The gate has reached its mass limit for the day (${perDay} t).`, ly);
  const cool = Math.max(g.cool[t.id] ?? 0, fg.cool[t.id] ?? 0); // the cooldown is per ship across the pair, so the return trip waits too
  if (cool > now) return no(`Cooling down: this ship may use the gate again in ${Math.ceil((cool - now) / 60000)} min.`, ly);
  const a = g.access;
  if (a.days && !inWindow(a.days, day)) return no(`The gate is open only on days ${a.days.from}-${a.days.to} of the week.`, ly);
  if (a.allow && t.flag !== 'player' && !a.allow.includes(t.flag)) return no('Not on the gate\'s allow-list.', ly);
  if (a.standing && (t.rep[a.standing.faction] ?? 0) < a.standing.min) return no(`Needs standing ${a.standing.min} with ${FACTION[a.standing.faction]?.short ?? a.standing.faction}.`, ly);
  if (a.scan) for (const k in t.cargo) if (t.cargo[k] > 0 && COMMODITY[k]?.illegal) return no('Contraband scan: illegal cargo aboard.', ly);
  const power = jumpPower(t.mass, ly);
  if (fuelOf(h) < power) return no(`The gate lacks power: ${power} t of He-3 needed, ${fuelOf(h)} t in store.`, ly);
  if (t.credits < a.toll) return no(`The toll is ${a.toll.toLocaleString()} cr.`, ly);
  return { ok: true, why: '', toll: a.toll, power, ly };
}

/** Books a crossing of `t` through `h`: fuel, toll, mass counted at both ends, the cooldown. Call only after passBlock said ok. */
function book(h: Holding, far: Holding, t: Traveller, p: Passage, now: number, day: number): void {
  const g = gateRecord(h)!, fg = gateRecord(far)!, store = storeAt(holdingSiteId(h));
  store.cargo.helium = Math.max(0, (store.cargo.helium || 0) - p.power); if (!store.cargo.helium) delete store.cargo.helium;
  g.till += p.toll; gatesState().ledger.tolls += p.toll; gatesState().ledger.fuel += p.power;
  for (const e of [g, fg]) { if (e.load.day !== day) e.load = { day, mass: 0 }; e.load.mass += t.mass; }
  g.cool[t.id] = fg.cool[t.id] = now + GATE.cooldownMs; g.jumps++;
  for (const e of [g, fg]) for (const k of Object.keys(e.cool)) if (e.cool[k] <= now) delete e.cool[k];
}

/** The player jumps through the gate at `h`. They must be in its system. The ship's own fuel is not used. */
export function useGate(h: Holding): Result {
  if (P.trip || P.deep) return fail('Not while under way.');
  if (P.sys !== h.sys) return fail('You are not at this gate\'s system.');
  const far = otherEnd(h), now = wallNow(), day = gameDay(), t = playerTraveller();
  const p = passBlock(h, t, now, day); if (!p.ok || !far) return fail(p.why);
  if (p.toll) addCredits(-p.toll);
  book(h, far, t, p, now, day);
  const from = P.sys; P.sys = far.sys;
  if (!P.visited.includes(P.sys)) { P.visited.push(P.sys); addXp(P, 'exploration', XP.firstVisit); }
  if (P.routeTo === P.sys) P.routeTo = null;
  P.pos = null; delete P.frame;
  syncWorld();
  const g = galaxy();
  logLine(`Gate jump ${g[from].name} to ${g[P.sys].name}${p.toll ? `, toll ${p.toll.toLocaleString()} cr` : ''}`);
  return ok(`Through the gate to ${g[P.sys].name}: ${p.ly.toFixed(1)} ly, ${p.power} t of He-3 burnt${p.toll ? `, ${p.toll.toLocaleString()} cr toll` : ''}.`);
}

// ------------------------------------------------------------------ the day tick

/** Pirate flags never carry a standing worth asking about; everyone else stands well with their own flag. */
const npcRep = (flag: string, f: string): number => (flag === f ? 75 : FACTION[flag]?.pirate ? -50 : 0);

function traffic(h: Holding, far: Holding, day: number): string {
  const g = gateRecord(h)!, r = new RNG(`${GALAXY_SEED}|gate|${g.id}|${day}`);
  const sys = galaxy()[h.sys], n = r.int(0, Math.round(GATE.trafficMax * (1 - 0.5 * sys.danger)));
  let jumped = 0, refused = 0, tolls = 0;
  const flags = FACTIONS.map(f => f.id);
  for (let i = 0; i < n; i++) {
    const flag = r.pick(flags), pirate = !!FACTION[flag]?.pirate, mass = Math.round(r.range(GATE.trafficMass[0], GATE.trafficMass[1]));
    const rep: Record<string, number> = {}; for (const f of flags) rep[f] = npcRep(flag, f);
    const t: Traveller = { id: `npc:${day}:${i}`, flag, mass, sizeClass: r.int(1, 5), rep, cargo: r.chance(pirate ? 0.5 : GATE.smuggleChance) ? { glint: 5 } : {}, credits: 1e9 };
    const p = passBlock(h, t, 0, day);
    if (!p.ok) { refused++; continue; }
    book(h, far, t, p, 0, day); jumped++; tolls += p.toll;
  }
  return n ? `${jumped} crossed${tolls ? `, ${tolls.toLocaleString()} cr in tolls` : ''}${refused ? `, ${refused} turned away` : ''}` : '';
}

/** One day for every gate: standby fuel (a gate that cannot burn it goes dark), then traffic through each online, linked pair. */
export function gatesDay(day: number): void {
  if (!P?.bases || !P.gates?.list.length) return;
  const st = gatesState(); st.day = day;
  for (const g of st.list.slice()) {
    const h = holdingById(g.holding);
    if (!h || !gateModule(h)) { st.list.splice(st.list.indexOf(g), 1); const far = g.link ? gateById(g.link) : undefined; if (far) far.link = null; continue; }
    const m = gateModule(h)!; if (m.state !== 'built') continue;
    const far = otherEnd(h);
    if (!far) { g.last = ''; continue; }
    const store = storeAt(holdingSiteId(h)), have = store.cargo.helium || 0, was = g.dark;
    if (have >= GATE.standbyT) { store.cargo.helium = have - GATE.standbyT; if (!store.cargo.helium) delete store.cargo.helium; st.ledger.fuel += GATE.standbyT; g.dark = false; g.paid = day; }
    else g.dark = true;
    if (g.dark && !was) { pushNews({ day, kind: 'player', text: `${P.name}'s gate at ${h.name} went dark: its helium-3 ran out.`, sys: h.sys }); logLine(`${h.name}'s gate went dark: no helium-3`); }
    reactToGate(h);
  }
  for (const g of st.list) {
    const far = g.link ? gateById(g.link) : undefined; if (!far || g.id > far.id) continue; // each pair once
    const a = holdingById(g.holding), b = holdingById(far.holding); if (!a || !b) continue;
    const ent = new RNG(`${GALAXY_SEED}|gate-dir|${g.id}|${day}`).chance(0.5) ? [a, b] : [b, a];
    for (const [x, y] of [ent, [ent[1], ent[0]]]) { const note = traffic(x, y, day); if (note) gateRecord(x)!.last = `Day ${day}: ${note}.`; }
  }
}

export { openAccess };
