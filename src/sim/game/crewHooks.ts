// ISL-27 integration: the crew roles that earlier milestones left as default-valued hooks.
//   Marines aboard the flown ship add to the boarding party (boarding.setBoardingStrengthSource) and die with it
//   (boarding.setMarineLossSink). Scientists aboard add to scan strength (exploration.setScanStrengthBonus).
// Registered with the world's other bus handlers (worldTick.registerWorldHandlers) and unregistered with them, so a test
// that never registers sees the no-crew defaults.
import { RNG, clamp } from '../../core/util';
import { CREW_ROLE_DEFS } from '../../content/data/crew';
import { boardingContent, setBoardingStrengthSource, setMarineLossSink } from './boarding';
import { setScanStrengthBonus } from './exploration';
import { FLAGSHIP, crewFx, crewPower } from './holdings';
import { pushNews } from './news';
import { gameDay } from '../clock';
import { P, logLine } from './state';

/** A marine of skill 5 is worth one marine-equivalent in the boarding party. */
export const MARINE_SKILL_UNIT = 5;
/** Scientist power that adds one point of scan strength, and the most it can add. */
export const SCIENTIST_UNIT = 8, SCIENTIST_MAX = 2;

const aboard = (role: string) => (P?.assets?.crew ?? []).filter(c => c.ship === FLAGSHIP && c.role === role);

/** Boarding strength in marine-equivalents: the no-crew base plus each marine aboard (skill, traits and morale count). */
export function marineStrength(): number {
  return boardingContent().tuning.baseStrength + aboard('marine').reduce((n, c) => n + crewPower(c) / MARINE_SKILL_UNIT, 0);
}
/** Extra scan strength from the scientists aboard. */
export function scientistBonus(): number {
  return clamp(aboard('scientist').reduce((n, c) => n + crewPower(c), 0) / SCIENTIST_UNIT, 0, SCIENTIST_MAX);
}
/**
 * `lost` marine-equivalents died in a boarding. Each takes the weakest marine aboard; a medic aboard gives the casualty a
 * chance to be wounded instead (morale hit, alive). Seeded by the day, the kill count and who is aboard.
 */
export function marineCasualties(lost: number): string[] {
  const dead: string[] = [];
  const marines = aboard('marine').sort((a, b) => a.skill - b.skill || (a.id < b.id ? -1 : 1));
  const fx = crewFx(P.assets.crew.filter(c => c.ship === FLAGSHIP));
  const r = new RNG(`marines|${gameDay()}|${P.kills}|${marines.map(m => m.id).join(',')}|${lost}`);
  for (let i = 0; i < Math.min(Math.round(lost), marines.length); i++) {
    const m = marines[i];
    if (r.next() < fx.casualty) {
      P.assets.crew.splice(P.assets.crew.indexOf(m), 1); dead.push(m.name);
      for (const s of P.assets.ships) if (s.captain === m.id) { s.captain = null; s.role = null; s.job = null; }
      pushNews({ day: gameDay(), kind: 'player', text: `${m.name}, ${CREW_ROLE_DEFS.find(d => d.id === m.role)!.name.toLowerCase()} aboard ${P.name}'s ship, was killed in a boarding.` });
      logLine(`${m.name} was killed in a boarding`);
    } else m.morale = clamp(m.morale - 15, 0, 100);
  }
  return dead;
}

/** Wires both hooks. Returns the unregister function. */
export function registerCrewHooks(): () => void {
  setBoardingStrengthSource(marineStrength); setMarineLossSink(l => { if (P) marineCasualties(l); }); setScanStrengthBonus(scientistBonus);
  return () => { setBoardingStrengthSource(null); setMarineLossSink(null); setScanStrengthBonus(null); };
}
