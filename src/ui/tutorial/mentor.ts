// The mentor and the tutorial contracts (design 7.1 steps 2-4), as pure functions of the galaxy and the save: who the
// mentor is, where they are, and what the first delivery and the three introductory contracts are.
import { RNG, hashStr } from '../../core/util';
import { FACTION, SHIPS } from '../../content/tables';
import { galaxy, allSites, findSite, systemDetail, Site } from '../../sim/game/galaxy';
import { coverageOf } from '../../sim/game/patrol';
import type { Mission, TutProgress } from '../../sim/game/state';
import { t } from '../../core/i18n';

const FIRST = ['Ines', 'Tomas', 'Odalys', 'Kwame', 'Mirela', 'Dov', 'Saoirse', 'Hale', 'Anwen', 'Rurik', 'Leocadia', 'Idris'];
const LAST = ['Okafor-Vale', 'Brandt', 'Quill', 'Marenko', 'Ashgrove', 'Teixeira', 'Nakamura-Reyes', 'Holloway', 'Dray', 'Ostrander', 'Vance', 'Mbeki'];
export const mentorName = (seed: number): string => { const r = new RNG(seed); return `${r.pick(FIRST)} ${r.pick(LAST)}`; };

/** Systems within `max` jumps of `from`, with their jump counts, nearest first. */
export function nearby(from: number, max: number): { id: number; jumps: number }[] {
  const g = galaxy(); const seen = new Map<number, number>([[from, 0]]); const q = [from];
  while (q.length) { const c = q.shift()!; const d = seen.get(c)!; if (d >= max) continue; for (const l of g[c].links) if (!seen.has(l)) { seen.set(l, d + 1); q.push(l); } }
  return [...seen].filter(([id]) => id !== from).map(([id, jumps]) => ({ id, jumps })).sort((a, b) => a.jumps - b.jumps || a.id - b.id);
}

const safeMarket = (s: Site) => s.services.includes('market') && !s.services.includes('black') && !!FACTION[s.faction] && !FACTION[s.faction].pirate;
const SAFE_FACTIONS = ['concord', 'independent'];
/** Free-flying stations are docked with the DOCK button, which is the lesson; planetside outposts are reached by orbit and landing. */
const onStation = (s: Site) => findSite(s.id)?.body.kind === 'station';
const good = (s: Site) => safeMarket(s) && s.services.includes('missions') && s.services.includes('fuel') && s.services.includes('repair');

/** The neighbouring Concord or Independent system with the highest patrol coverage and a proper station (market, missions, repairs). */
export function mentorSystem(home: number): number {
  const g = galaxy();
  const ok = (id: number) => SAFE_FACTIONS.includes(g[id].faction) && allSites(id).some(s => good(s) && onStation(s));
  const loose = (id: number) => SAFE_FACTIONS.includes(g[id].faction) && allSites(id).some(s => safeMarket(s) && s.services.includes('missions') && s.services.includes('fuel'));
  const pool = [g[home].links.filter(ok), nearby(home, 3).map(n => n.id).filter(ok), g[home].links.filter(loose)].find(p => p.length) ?? [];
  return (pool.length ? pool : g[home].links).slice().sort((a, b) => coverageOf(b) - coverageOf(a) || a - b)[0];
}

/** The mentor's station: a market that also posts contracts and sells fuel. */
export function mentorSite(sys: number): Site {
  const sites = allSites(sys);
  return sites.find(s => good(s) && onStation(s)) ?? sites.find(good)
    ?? sites.find(s => safeMarket(s) && s.services.includes('missions')) ?? sites.find(safeMarket) ?? sites[0];
}

/** Chooses the mentor deterministically from the player's name and home system. */
export function planMentor(playerName: string, home: number): NonNullable<TutProgress['mentor']> {
  const sys = mentorSystem(home); const seed = hashStr(`${playerName}|mentor`);
  return { name: mentorName(seed), sys, site: mentorSite(sys).id, seed };
}

const mk = (m: Partial<Mission> & Pick<Mission, 'id' | 'type' | 'faction'>, day: number): Mission =>
  ({ title: '', desc: '', reward: 0, deadline: day + 40, destSys: 0, destName: '', ...m });

/** A market in a system `min`..`max` jumps from the mentor's, away from the mentor's own. */
function destination(from: number, min: number, max: number, skip: Set<number>): { sys: number; site: Site } | null {
  for (const n of nearby(from, max)) {
    if (n.jumps < min || skip.has(n.id) || !SAFE_FACTIONS.includes(galaxy()[n.id].faction)) continue;
    const sites = allSites(n.id).filter(x => safeMarket(x) && x.services.includes('fuel')); const s = sites.find(onStation) ?? sites[0]; if (s) return { sys: n.id, site: s };
  }
  return null;
}

/** First contract: a short delivery one jump away, to teach the map, the jump and fuel. */
export function firstContract(mentor: NonNullable<TutProgress['mentor']>, day: number): Mission | null {
  const d = destination(mentor.sys, 1, 3, new Set([mentor.sys])); if (!d) return null;
  const from = findSite(mentor.site)!.site; const g = galaxy();
  return mk({ id: `tut|first|${mentor.site}`, type: 'delivery', faction: from.faction, title: t('tut.first.title', { dest: g[d.sys].name }), desc: t('tut.first.desc', { dest: d.site.name }),
    destSys: d.sys, destSite: d.site.id, destName: `${d.site.name}, ${g[d.sys].name}`, cargo: { id: 'medicine', qty: 2 }, reward: 650, deadline: day + 30 }, day);
}

/** The three introductory contracts (design 7.1 step 4): a mining job, a small bounty and a survey. */
export function introContracts(mentor: NonNullable<TutProgress['mentor']>, day: number): Mission[] {
  const g = galaxy(); const from = findSite(mentor.site)!.site; const r = new RNG(mentor.seed);
  const near = nearby(mentor.sys, 2).filter(n => g[n.id].faction !== 'none');
  const bountySys = near.find(n => n.jumps === 1) ?? near[0]; const surveySys = near.find(n => n.id !== bountySys?.id && n.jumps <= 2) ?? near[0];
  const hull = SHIPS.filter(s => s.faction === 'redwake' && s.size === 1).sort((a, b) => a.cost - b.cost)[0];
  const out: Mission[] = [
    mk({ id: `tut|mine|${mentor.site}`, type: 'mining', faction: from.faction, title: t('tut.mine.title'), desc: t('tut.mine.desc', { site: from.name }), destSys: mentor.sys, destSite: from.id,
      destName: `${from.name}, ${g[mentor.sys].name}`, cargo: { id: 'ferrous', qty: 6 }, reward: 1400 }, day),
  ];
  if (bountySys && hull) {
    const name = `${r.pick(['Red', 'Mad', 'Old', 'Lucky'])} ${r.pick(['Corin', 'Vess', 'Dray', 'Mako'])}`;
    out.push(mk({ id: `tut|bounty|${mentor.site}`, type: 'bounty', faction: from.faction, title: t('tut.bounty.title', { name }), desc: t('tut.bounty.desc', { name, system: g[bountySys.id].name }),
      destSys: bountySys.id, destName: g[bountySys.id].name, targetName: name, targetShip: hull.id, reward: 1800 }, day));
  }
  if (surveySys) {
    const bodies = systemDetail(surveySys.id).bodies.filter(b => b.kind === 'planet' || b.kind === 'moon'); const b = bodies[Math.floor(r.next() * bodies.length)];
    if (b) out.push(mk({ id: `tut|survey|${mentor.site}`, type: 'survey', faction: from.faction, title: t('tut.survey.title', { body: b.name }), desc: t('tut.survey.desc', { body: b.name, system: g[surveySys.id].name }),
      destSys: surveySys.id, destName: `${b.name}, ${g[surveySys.id].name}`, bodyId: b.id, reward: 1600 }, day));
  }
  return out;
}

export const isTutMission = (id: string): boolean => id.startsWith('tut|');
