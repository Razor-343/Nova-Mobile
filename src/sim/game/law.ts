// Law, crime and bounties (design 8.5). Each lawful faction keeps a bounty on the player (P.bounty) and a legal status
// derived from it and from standing. Crimes raise bounties; fines, bribes and a fake transponder bring them down or
// hide them. The customs scan is a small choice (comply, bribe, run, dump) instead of a silent fine, and lawSpawns()
// turns status into police and bounty-hunter groups the arena spawns. All tuning lives in content/data/world.ts.
import { COMMODITY, FACTION } from '../../content/tables';
import { CORRUPTION, LAW } from '../../content/data/world';
import { RNG, clamp, cr } from '../../core/util';
import { bus } from '../../core/events';
import { LegalStatus } from './living';
import { Site, galaxy } from './galaxy';
import { P, Mission, addCredits, adjustRep, logLine, stats, hasIllegal } from './state';
import { pushNews } from './news';
import { systemOwner } from './war';
import { gameDay } from '../clock';
import { coverageOf } from './patrol';

export type CrimeKind = 'smuggling' | 'assault' | 'murder' | 'boarding' | 'trespass' | 'evasion' | 'fraud';
export type ScanOption = 'comply' | 'bribe' | 'run' | 'dump';
/** A customs scan in progress. `options` is empty when nothing was found (or no scan happened); `text` is what to show. */
export interface CustomsScan {
  scanned: boolean; faction: string; text: string; options: ScanOption[];
  illegal: number;      // tonnes of contraband found by the scan
  hidden: number;       // tonnes the hidden compartment kept out of the scan
  fine: number; bribeCost: number; bribeChance: number;
}
export interface ScanResult { text: string; ok: boolean; hostile: boolean }
/** One group the arena should spawn in response to the player's legal status. `hunting`: it goes straight for the player. */
export interface LawSpawn { role: 'police' | 'hunter'; faction: string; count: number; maxSize: number; hunting: boolean }

const RANK: Record<LegalStatus, number> = { clean: 0, suspect: 1, wanted: 2, kos: 3 };
const BY_RANK: LegalStatus[] = ['clean', 'suspect', 'wanted', 'kos'];
const lawful = (f: string) => !!FACTION[f] && !FACTION[f].pirate;
const short = (f: string) => FACTION[f]?.short ?? f;
export const corruption = (f: string) => CORRUPTION[f] ?? (FACTION[f]?.pirate ? CORRUPTION.pirate : CORRUPTION.default);
export const fakeActive = () => P.fakeUntil > gameDay();

function repStatus(rep: number): LegalStatus { return rep <= LAW.kosRep ? 'kos' : rep <= LAW.wantedRep ? 'wanted' : rep < LAW.suspectRep ? 'suspect' : 'clean'; }
function bountyStatus(b: number): LegalStatus { return b >= LAW.kosBounty ? 'kos' : b >= LAW.wantedBounty ? 'wanted' : b >= LAW.suspectBounty ? 'suspect' : 'clean'; }

/**
 * The player's legal status with `faction`. Lawful factions combine bounty and standing (the worse wins); a working
 * fake transponder shows them a clean record. Pirates keep no law: their status is their standing.
 */
export function legalStatus(faction: string): LegalStatus {
  const f = FACTION[faction]; if (!f || !P) return 'clean';
  const rs = repStatus(P.rep[faction] ?? f.startRep);
  if (f.pirate) return rs;
  if (fakeActive()) return 'clean';
  const bs = bountyStatus(P.bounty[faction] ?? 0);
  return BY_RANK[Math.max(RANK[rs], RANK[bs])];
}
/** The true status, ignoring a fake transponder (police scanners that see through it, and the UI's own record). */
export function trueStatus(faction: string): LegalStatus {
  const saved = P.fakeUntil; P.fakeUntil = 0; try { return legalStatus(faction); } finally { P.fakeUntil = saved; }
}

/** Victim value for a ship of mount size `size` when the caller has nothing better. */
export const valueOfSize = (size: number) => LAW.valuePerSize[clamp(Math.round(size), 0, LAW.valuePerSize.length - 1)];

/**
 * Records a crime against `faction` in `sysId`. The bounty grows by the crime's base plus a share of the victim's
 * value (assault, murder, boarding); standing drops; a crime committed under a fake transponder burns it.
 */
export function commitCrime(kind: CrimeKind, faction: string, sysId: number, victimValue = 0): void {
  if (!P || !lawful(faction)) return;
  const c = LAW.crimes[kind]; if (!c) return;
  const before = trueStatus(faction);
  const add = Math.round(c.bounty + c.perValue * Math.max(0, Number.isFinite(victimValue) ? victimValue : 0));
  P.bounty[faction] = (P.bounty[faction] ?? 0) + add;
  if (c.rep) adjustRep(faction, c.rep);
  if (fakeActive()) { P.fakeUntil = 0; logLine('Your fake transponder was burned'); }
  const after = trueStatus(faction);
  logLine(`${short(faction)} bounty +${cr(add)} (${kind})`);
  if (RANK[after] > RANK[before] && RANK[after] >= RANK.wanted) {
    const where = galaxy()[sysId]?.name;
    pushNews({ day: gameDay(), kind: 'law', sys: Number.isInteger(sysId) ? sysId : undefined,
      text: `${short(faction)} authorities post a ${cr(P.bounty[faction])} bounty on ${P.name}${where ? `, last seen in ${where}` : ''}${after === 'kos' ? '. Patrols are cleared to fire on sight.' : '.'}` });
  }
}

/** Daily: bounties with lawful factions shrink slowly while the player keeps out of trouble. */
export function decayBounties(): void {
  for (const f in P.bounty) {
    const b = P.bounty[f] - Math.max(LAW.decayFlat, P.bounty[f] * LAW.decayRate);
    if (b <= 0) delete P.bounty[f]; else P.bounty[f] = Math.round(b);
  }
}

/** Cost of clearing the bounty with `faction` at the fine desk. */
export const fineFor = (faction: string) => Math.ceil((P.bounty[faction] ?? 0) * LAW.fineMult);

/** Pays off the bounty with `faction` in full. Returns the message to show. */
export function payFine(faction: string): string {
  const b = P.bounty[faction] ?? 0;
  if (!b) return `You have no outstanding fines with the ${short(faction)}.`;
  const cost = fineFor(faction);
  if (P.credits < cost) return `The fine is ${cr(cost)}. You cannot cover it.`;
  addCredits(-cost); delete P.bounty[faction]; adjustRep(faction, 3);
  logLine(`Paid ${cr(cost)} in fines to the ${short(faction)}`);
  return `Fine of ${cr(cost)} paid. The ${short(faction)} record shows you clean.`;
}

/** Chance and price of bribing an official of `faction` to lose a record worth `amount`. */
export function bribeTerms(faction: string, amount: number): { chance: number; cost: number } {
  const c = corruption(faction);
  return { chance: clamp(LAW.bribeBase + c * LAW.bribePerCorruption, 0.05, 0.95), cost: Math.max(LAW.bribeMin, Math.round(amount * (LAW.bribeCost + c * LAW.bribeCostPerCorruption))) };
}

/**
 * Bribes an official at `site` to make the bounty with `faction` disappear. Chance and cost follow the faction's
 * corruption; one attempt per site per day (the roll is seeded, so retrying gives the same answer). A failed bribe is
 * itself a crime: the bounty grows and standing drops.
 */
export function bribe(faction: string, site: Site): string {
  const b = P.bounty[faction] ?? 0;
  if (!b) return 'There is nothing on your record to make disappear.';
  if (!lawful(faction)) return 'Nobody here keeps records worth bribing.';
  const t = bribeTerms(faction, b);
  if (P.credits < t.cost) return `The clerk wants ${cr(t.cost)}. You cannot cover it.`;
  const roll = new RNG(`bribe|${site.id}|${faction}|${gameDay()}|${b}`).next();
  if (roll < t.chance) {
    addCredits(-t.cost); delete P.bounty[faction];
    logLine(`Bribed a ${short(faction)} official (${cr(t.cost)})`);
    return `${cr(t.cost)} changes hands. Your ${short(faction)} record is quietly wiped.`;
  }
  P.bounty[faction] = Math.round(b * (1 + LAW.bribeFailPenalty) + LAW.bribeFailFlat); adjustRep(faction, -4);
  logLine(`A ${short(faction)} official reported a bribe attempt`);
  return `The official reports the attempt. Your ${short(faction)} bounty rises to ${cr(P.bounty[faction])}.`;
}

/** Buys a fake transponder at a free port (`black` service): lawful scanners read a clean record for LAW.fakeDays. */
export function buyFakeTransponder(site: Site): string {
  if (!site.services.includes('black')) return 'Nobody here sells that kind of hardware.';
  if (P.credits < LAW.fakeCost) return `A fake transponder costs ${cr(LAW.fakeCost)}. You cannot cover it.`;
  addCredits(-LAW.fakeCost); P.fakeUntil = Math.max(P.fakeUntil, gameDay()) + LAW.fakeDays;
  logLine('Bought a fake transponder');
  return `New transponder codes installed. Lawful scanners will read a clean record until day ${P.fakeUntil}, unless someone looks closely.`;
}

// ------------------------------------------------------------------ customs scan

/** Tonnes of cargo the fitted hidden compartments keep out of a scan. */
export function hiddenCapacity(mods: readonly string[] = P.mods): number {
  return mods.reduce((n, m) => n + (LAW.compartments[m] ?? 0), 0);
}

let pending: { scan: CustomsScan; site: Site } | null = null;
/** The scan waiting for the player's choice, if any. */
export const pendingScan = () => pending?.scan ?? null;

/**
 * Starts the scan minigame on landing at `site`. `roll` is a uniform [0,1) number (the UI draws it); it decides whether
 * the port scans at all and, from the same draw, whether the scanners find a hidden compartment or see through a fake
 * transponder. Returns the scan; when `options` is non-empty the UI asks the player and calls resolveCustomsScan().
 */
export function startCustomsScan(site: Site, roll: number): CustomsScan {
  const scan: CustomsScan = { scanned: false, faction: site.faction, text: '', options: [], illegal: 0, hidden: 0, fine: 0, bribeCost: 0, bribeChance: 0 };
  pending = null;
  const ill = hasIllegal();
  if (!(lawful(site.faction) && !site.services.includes('black') && site.services.includes('market'))) return scan;
  const st = trueStatus(site.faction);
  const chance = clamp(LAW.scanChance * (1 + 0.3 * RANK[st]) * (1 - stats().stealth), 0, 0.95);
  if (!(roll < chance)) { scan.text = ill ? 'Customs waved you through without a second look.' : ''; return scan; }
  scan.scanned = true;
  const r = new RNG(Math.floor(clamp(roll, 0, 1) * 4294967295) + 1);
  if (fakeActive() && r.chance(LAW.fakeDetect)) {
    P.fakeUntil = 0; commitCrime('fraud', site.faction, site.sysId);
    scan.text = 'The scanner flags your transponder codes as forged. ';
  }
  let hidden = Math.min(ill, hiddenCapacity());
  if (hidden > 0 && r.chance(LAW.hiddenDetect)) { hidden = 0; scan.text += 'A scanner sweep finds the false bulkhead. '; }
  scan.hidden = hidden; scan.illegal = ill - hidden;
  if (scan.illegal <= 0) {
    scan.text += hidden ? 'Customs scan complete. The hidden compartment holds; nothing to declare.' : 'Customs scan complete. Nothing to declare.';
    return scan;
  }
  scan.fine = LAW.finePerTon * scan.illegal;
  const t = bribeTerms(site.faction, scan.fine); scan.bribeChance = t.chance; scan.bribeCost = t.cost;
  scan.options = ['comply', 'bribe', 'run', 'dump'];
  scan.text += `Customs scanners flag ${scan.illegal} t of contraband. Comply and pay ${cr(scan.fine)}, offer the inspector ${cr(t.cost)}, dump it, or run.`;
  pending = { scan, site };
  return scan;
}

/** Removes the contraband the scan saw; the compartment keeps up to `hidden` t (smuggling contracts first). Returns forfeited contracts. */
function seize(hidden: number): number {
  let keep = hidden; const failed: Mission[] = [];
  for (const m of P.missions) if (m.type === 'smuggle' && m.cargo) { if (keep >= m.cargo.qty) keep -= m.cargo.qty; else failed.push(m); }
  P.missions = P.missions.filter(m => !failed.includes(m));
  for (const m of failed) bus.emit('missionUpdated', { id: m.id, state: 'failed' });
  for (const k of Object.keys(P.cargo)) if (COMMODITY[k]?.illegal) { const n = Math.min(P.cargo[k], keep); keep -= n; if (n > 0) P.cargo[k] = n; else { delete P.cargo[k]; delete P.paid[k]; } }
  bus.emit('cargoChanged', {});
  return failed.length;
}

/** Resolves the pending scan with the player's choice. `roll` is a uniform [0,1) number. */
export function resolveCustomsScan(choice: ScanOption, roll: number): ScanResult {
  const p = pending; if (!p || !p.scan.options.includes(choice)) return { text: '', ok: true, hostile: false };
  const { scan, site } = p; const f = site.faction;
  const forfeit = (n: number) => (n ? ' Your smuggling contract is forfeit.' : '');
  pending = null;
  if (choice === 'bribe') {
    if (P.credits < scan.bribeCost) { pending = p; return { text: `The inspector wants ${cr(scan.bribeCost)}. You cannot cover it.`, ok: false, hostile: false }; }
    if (roll < scan.bribeChance) { addCredits(-scan.bribeCost); logLine(`Bribed a customs inspector (${cr(scan.bribeCost)})`); return { text: `${cr(scan.bribeCost)} disappears into the inspector's pocket. Welcome to port.`, ok: true, hostile: false }; }
    const fine = Math.min(P.credits, Math.round(scan.fine * 1.5)); addCredits(-fine);
    const n = seize(scan.hidden); commitCrime('smuggling', f, site.sysId); adjustRep(f, LAW.scanRep);
    return { text: `The inspector calls security. Contraband seized, a fine of ${cr(fine)} levied and a bounty posted.${forfeit(n)}`, ok: false, hostile: false };
  }
  if (choice === 'run') {
    commitCrime('evasion', f, site.sysId); commitCrime('smuggling', f, site.sysId);
    return { text: `You blast off the pad with the cargo aboard. ${short(f)} police are scrambling.`, ok: false, hostile: true };
  }
  if (choice === 'dump') {
    const n = seize(0);
    if (roll < LAW.dumpSpotted) {
      const fine = Math.min(P.credits, LAW.dumpFine); addCredits(-fine); adjustRep(f, -3);
      return { text: `You vent the contraband, but traffic control saw the canisters go. Fined ${cr(fine)} for dumping.${forfeit(n)}`, ok: true, hostile: false };
    }
    return { text: `You vent the contraband before the scanners lock on. Clean.${forfeit(n)}`, ok: true, hostile: false };
  }
  // comply: pay what you can; the rest becomes a bounty.
  const paid = Math.min(P.credits, scan.fine); addCredits(-paid);
  if (scan.fine > paid) P.bounty[f] = (P.bounty[f] ?? 0) + (scan.fine - paid);
  const n = seize(scan.hidden); adjustRep(f, LAW.scanRep);
  return { text: `Customs inspection: contraband seized and a fine of ${cr(paid)} levied.${scan.fine > paid ? ` The unpaid ${cr(scan.fine - paid)} goes on your record.` : ''}${forfeit(n)}`, ok: true, hostile: false };
}

// ------------------------------------------------------------------ police and bounty hunters

/**
 * Police and bounty-hunter groups for `sysId`, as data for the arena: police of the system's owner scale with its
 * security (1 - danger) and the player's status there; bounty hunters (mercenaries, 'independent') scale with the total
 * lawful bounty and hunt the player anywhere. `rng` is the arena's seeded RNG.
 */
export function lawSpawns(sysId: number, rng: RNG): LawSpawn[] {
  const out: LawSpawn[] = []; const sys = galaxy()[sysId]; if (!sys || !P) return out;
  const owner = systemOwner(sysId); const security = clamp(coverageOf(sysId), 0, 1); // patrol coverage
  if (lawful(owner)) {
    const st = legalStatus(owner);
    if (st === 'suspect') out.push({ role: 'police', faction: owner, count: 1, maxSize: 1 + Math.round(security), hunting: false });
    else if (st === 'wanted' || st === 'kos') {
      const count = LAW.police.base + Math.round(security * LAW.police.perCoverage) + (st === 'kos' ? LAW.police.kosExtra : 0);
      out.push({ role: 'police', faction: owner, count, maxSize: st === 'kos' ? 3 : 1 + Math.round(security * 2), hunting: true });
    }
  }
  if (!fakeActive()) {
    let total = 0; for (const f in P.bounty) if (lawful(f)) total += P.bounty[f];
    if (total >= LAW.hunters.minBounty && rng.chance(clamp(0.35 + total / 40000, 0, 0.95))) {
      const count = clamp(1 + Math.floor(Math.log10(total / LAW.hunters.minBounty) * LAW.hunters.perLog) + rng.int(0, 1), 1, LAW.hunters.max);
      out.push({ role: 'hunter', faction: 'independent', count, maxSize: total >= 60000 ? 3 : total >= 12000 ? 2 : 1, hunting: true });
    }
  }
  return out;
}
