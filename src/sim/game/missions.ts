// Mission generation and completion. Offers are seeded per site and change every few days.
import { RNG, makeName } from '../../core/util';
import { COMMODITY, FACTION, SHIPS } from '../../content/tables';
import { Site, galaxy, allSites, systemDetail, route } from './galaxy';
import { P, Mission, adjustRep, addCredits, removeCargo, cargoFree, stats, paxUsed, logLine } from './state';
import { bus } from '../../core/events';
import { perkFx, addXp, missionAccess, factionTier, tierIndex } from '../progression';
import { XP, MISSION_TRACK, PerkFx } from '../../content/data/progression';

function nearbySystems(from: number, maxJumps: number): { id: number; jumps: number }[] {
  const g = galaxy(); const seen = new Map<number, number>([[from, 0]]); const q = [from];
  while (q.length) { const c = q.shift()!; const d = seen.get(c)!; if (d >= maxJumps) continue; for (const l of g[c].links) if (!seen.has(l)) { seen.set(l, d + 1); q.push(l); } }
  return [...seen].filter(([id]) => id !== from).map(([id, jumps]) => ({ id, jumps }));
}

export function offers(site: Site): Mission[] {
  const epoch = Math.floor(P.day / 4);
  const r = new RNG(`${site.id}|${epoch}`);
  const out: Mission[] = [];
  const g = galaxy();
  const near = nearbySystems(site.sysId, 5);
  const pirate = site.services.includes('black');
  const lawful = !pirate && FACTION[site.faction];
  const ports = near.map(n => ({ ...n, sites: allSites(n.id).filter(s => s.services.includes('market') && !s.services.includes('black')) })).filter(n => n.sites.length);
  const n = site.kind === 'city' || site.econ === 'trade' ? r.int(5, 8) : r.int(2, 5);
  const mk = (i: number, m: Partial<Mission>): Mission => ({ id: `${site.id}|${epoch}|${i}`, type: 'delivery', title: '', desc: '', faction: site.faction, reward: 0, deadline: P.day + 30, destSys: site.sysId, destName: '', ...m });
  for (let i = 0; i < n; i++) {
    const roll = r.next();
    if (pirate && roll < 0.45 && ports.length) {
      const d = r.pick(ports), s = r.pick(d.sites), id = r.pick(['glint', 'blackice']), qty = r.int(3, 14);
      out.push(mk(i, { type: 'smuggle', title: `Quiet delivery to ${g[d.id].name}`, desc: `Carry ${qty} t of ${COMMODITY[id].name} to ${s.name}. Customs must not find it.`, destSys: d.id, destSite: s.id, destName: `${s.name}, ${g[d.id].name}`,
        cargo: { id, qty }, reward: Math.round((1800 + d.jumps * 1400) * (1 + qty / 10)), deadline: P.day + 12 + d.jumps * 5, faction: site.faction }));
    } else if (roll < 0.38 && ports.length) {
      const d = r.pick(ports), s = r.pick(d.sites), id = r.pick(['food', 'medicine', 'machinery', 'electronics', 'alloys', 'polymers', 'textiles', 'water']), qty = r.pick([4, 8, 12, 20, 35, 60, 120]);
      const rush = r.chance(0.25);
      out.push(mk(i, { type: 'delivery', title: `${rush ? 'Rush: ' : ''}${COMMODITY[id].name} to ${g[d.id].name}`, desc: `Deliver ${qty} t of ${COMMODITY[id].name} to ${s.name}.`, destSys: d.id, destSite: s.id, destName: `${s.name}, ${g[d.id].name}`,
        cargo: { id, qty }, reward: Math.round((350 + d.jumps * 420) * (1 + qty / 14) * (rush ? 1.8 : 1)), deadline: P.day + (rush ? 4 : 10) + d.jumps * (rush ? 3 : 6) }));
    } else if (roll < 0.55 && ports.length) {
      const d = r.pick(ports), s = r.pick(d.sites), pax = r.pick([1, 2, 3, 4, 6, 10, 18]);
      out.push(mk(i, { type: 'passenger', title: `${pax} passenger${pax > 1 ? 's' : ''} to ${g[d.id].name}`, desc: `Carry ${pax} passenger${pax > 1 ? 's' : ''} to ${s.name}. Requires cabins.`, destSys: d.id, destSite: s.id, destName: `${s.name}, ${g[d.id].name}`,
        pax, reward: Math.round((500 + d.jumps * 520) * Math.pow(pax, 0.75)), deadline: P.day + 10 + d.jumps * 6 }));
    } else if (roll < 0.72 && lawful && near.length) {
      const d = r.pick(near.filter(x => x.jumps <= 3));
      const hull = r.pick(SHIPS.filter(s => (s.faction === 'redwake' || (!s.faction && s.role === 'war')) && s.size <= (site.tech >= 4 ? 3 : site.tech >= 2 ? 2 : 1)));
      const name = `${r.pick(['Captain', 'Red', 'Mad', 'Old', 'Black', 'Lucky', 'Silent'])} ${makeName(r)}`;
      out.push(mk(i, { type: 'bounty', title: `Bounty: ${name}`, desc: `Wanted pirate ${name}, flying a ${hull.name} (${hull.cls}), last seen in ${g[d.id].name}. Destroy the ship.`, destSys: d.id, destName: g[d.id].name,
        targetName: name, targetShip: hull.id, reward: Math.round(hull.cost * 0.06 + 2500 + d.jumps * 600), deadline: P.day + 40 }));
    } else if (roll < 0.86 && (site.econ === 'refinery' || site.econ === 'industrial' || site.econ === 'mining' || site.econ === 'hightech')) {
      const id = r.pick(['ferrous', 'rareearth', 'ice', 'crystal']), qty = r.pick([6, 10, 16, 25, 40]);
      out.push(mk(i, { type: 'mining', title: `Wanted: ${qty} t ${COMMODITY[id].name}`, desc: `Bring ${qty} t of ${COMMODITY[id].name} to ${site.name}. Mine it or buy it; we pay well above market.`, destSite: site.id, destName: `${site.name}, ${g[site.sysId].name}`,
        cargo: { id, qty }, reward: Math.round(COMMODITY[id].base * qty * 2.4 + 400), deadline: P.day + 30 }));
    } else if (near.length) {
      const d = r.pick(near), det = systemDetail(d.id), b = r.pick(det.bodies.filter(x => x.kind === 'planet' || x.kind === 'moon'));
      out.push(mk(i, { type: 'survey', title: `Survey ${b.name}`, desc: `Enter orbit around ${b.name} in ${g[d.id].name} and run a full scan. Requires a survey scanner.`, destSys: d.id, destName: `${b.name}, ${g[d.id].name}`, bodyId: b.id,
        reward: Math.round(900 + d.jumps * 800 + (det.sys.faction === 'none' ? 1500 : 0)), deadline: P.day + 45 }));
    }
  }
  if (lawful) out.push(...factionContracts(site, epoch, ports, near));
  return out.filter(m => !P.taken[m.id]);
}

/**
 * Unique contracts a faction posts only to pilots it trusts (design 9.2): a Trusted bounty on a heavier target and an
 * Honoured high-value consignment. Seeded separately, so they never reshuffle the ordinary board.
 */
function factionContracts(site: Site, epoch: number, ports: { id: number; jumps: number; sites: Site[] }[], near: { id: number; jumps: number }[]): Mission[] {
  const tier = tierIndex(factionTier(P, site.faction)); if (tier < tierIndex('trusted')) return [];
  const r = new RNG(`${site.id}|${epoch}|faction`); const g = galaxy(); const f = FACTION[site.faction]; const out: Mission[] = [];
  const base = { faction: site.faction, desc: '', destSys: site.sysId, destName: '' };
  const targets = SHIPS.filter(s => (s.faction === 'redwake' || (!s.faction && s.role === 'war')) && s.size >= 2 && s.size <= 3);
  const close = near.filter(x => x.jumps <= 3);
  if (targets.length && close.length) {
    const d = r.pick(close), hull = r.pick(targets), name = `${r.pick(['Warlord', 'Iron', 'Grim', 'Hollow'])} ${makeName(r)}`;
    out.push({ ...base, id: `${site.id}|${epoch}|ft`, type: 'bounty', exclusive: 'trusted', minRank: 4, title: `${f.short} contract: ${name}`,
      desc: `${f.name} asks you, by name, to end the raider ${name} (${hull.name}, ${hull.cls}), last seen in ${g[d.id].name}.`, destSys: d.id, destName: g[d.id].name,
      targetName: name, targetShip: hull.id, reward: Math.round((hull.cost * 0.06 + 2500 + d.jumps * 600) * 1.6), deadline: P.day + 40 });
  }
  if (tier >= tierIndex('honoured') && ports.length) {
    const d = r.pick(ports), s = r.pick(d.sites), id = r.pick(['medicine', 'electronics', 'machinery']), qty = r.pick([6, 10, 16]);
    out.push({ ...base, id: `${site.id}|${epoch}|fh`, type: 'delivery', exclusive: 'honoured', minRank: 6, title: `${f.short} consignment to ${g[d.id].name}`,
      desc: `Sealed ${COMMODITY[id].name} for ${s.name}: ${f.short} trusts this cargo only to you.`, destSys: d.id, destSite: s.id, destName: `${s.name}, ${g[d.id].name}`,
      cargo: { id, qty }, reward: Math.round((350 + d.jumps * 420) * (1 + qty / 14) * 2.5), deadline: P.day + 12 + d.jumps * 6 });
  }
  return out;
}

/** The perk multiplier each mission type's pay uses. */
const PAY_FX: Record<Mission['type'], keyof PerkFx> = { delivery: 'deliveryPay', smuggle: 'deliveryPay', passenger: 'paxPay', bounty: 'bounty', mining: 'miningPay', survey: 'surveyPay' };
/** What mission `m` pays on completion after the player's perks (UI: show this rather than `m.reward`). */
export function missionPay(m: Mission): number { return Math.round(m.reward * (perkFx(P)[PAY_FX[m.type]] as number)); }

/** Returns '' if the mission can be accepted, otherwise the reason. */
export function acceptBlock(m: Mission): string {
  if (P.missions.length >= 8) return 'Mission log full';
  const locked = missionAccess(P, m); if (locked) return locked;
  if (m.cargo && m.type !== 'mining' && m.cargo.qty > cargoFree()) return 'Not enough cargo space';
  if (m.pax && m.pax > stats().cabins - paxUsed()) return 'Not enough cabins';
  if (m.type === 'survey' && !stats().scan) return 'Needs a survey scanner';
  return '';
}
export function accept(m: Mission) { P.missions.push({ ...m }); P.taken[m.id] = 1; bus.emit('missionUpdated', { id: m.id, state: 'accepted' }); }

/** Drops a contract the player gave up on. */
export function abandon(m: Mission) { P.missions = P.missions.filter(x => x !== m); adjustRep(m.faction, -3); bus.emit('missionUpdated', { id: m.id, state: 'failed' }); }

export function finish(m: Mission): string {
  if (m.deadline < P.day) { // late completion pays nothing
    P.missions = P.missions.filter(x => x.id !== m.id); adjustRep(m.faction, -4);
    bus.emit('missionUpdated', { id: m.id, state: 'failed' });
    logLine(`Missed the deadline for "${m.title}"`);
    return `Mission failed (deadline passed): ${m.title}`;
  }
  const pay = missionPay(m);
  addCredits(pay); adjustRep(m.faction, (m.type === 'bounty' ? 4 : 2) * perkFx(P).repGain);
  P.missions = P.missions.filter(x => x.id !== m.id);
  bus.emit('missionUpdated', { id: m.id, state: 'complete' });
  addXp(P, MISSION_TRACK[m.type], XP.mission + m.reward * XP.missionPerCredit);
  logLine(`Completed "${m.title}" for ${pay.toLocaleString()} cr`);
  return `Mission complete: ${m.title} (+${pay.toLocaleString()} cr)`;
}

/** Called on arrival at a site. Completes and expires missions; returns messages for the player. */
export function arriveAt(site: Site): string[] {
  const msgs: string[] = [];
  for (const m of P.missions.slice()) {
    if (m.deadline < P.day) {
      P.missions = P.missions.filter(x => x.id !== m.id); adjustRep(m.faction, -4);
      bus.emit('missionUpdated', { id: m.id, state: 'failed' });
      msgs.push(`Mission failed (deadline passed): ${m.title}`); continue;
    }
    if (m.done) { msgs.push(finish(m)); continue; }
    if (m.destSite !== site.id) continue;
    if (m.type === 'mining') { if ((P.cargo[m.cargo!.id] || 0) >= m.cargo!.qty) { removeCargo(m.cargo!.id, m.cargo!.qty); msgs.push(finish(m)); } }
    else if (m.type === 'delivery' || m.type === 'passenger' || m.type === 'smuggle') msgs.push(finish(m));
  }
  return msgs;
}
export function jumpsTo(sysId: number): number { return sysId === P.sys ? 0 : route(P.sys, sysId).length; }
