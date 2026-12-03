// Interstellar planner formatting (ISL-64): pure string helpers, no DOM, no state. The rules are in sim/game/interstellar.ts.
import { COMMODITY } from '../content/tables';
import { CONTACT, type ContactKind } from '../content/data/interstellar';
import { formatReal } from '../sim/clock';
import type { Zone } from '../sim/game/interstellar';
import type { OutcomeReport } from '../sim/game/chains';
import { cr } from '../core/util';

/** A span of galaxy or ship time: years, or days under a year, or hours under a day. */
export function fmtSpan(years: number): string {
  if (!(years > 0)) return '0 d';
  if (years >= 1) return `${years < 10 ? years.toFixed(1) : Math.round(years).toLocaleString()} y`;
  const d = years * 365.25; if (d >= 1) return `${d < 10 ? d.toFixed(1) : Math.round(d)} d`;
  const h = d * 24; return h >= 1 ? `${h < 10 ? h.toFixed(1) : Math.round(h)} h` : `${Math.max(1, Math.round(h * 60))} min`;
}
/** Real time a trip takes, as "3h 20m", "2d 4h" or "104d 6h" (clock.formatReal). */
export const fmtReal = (ms: number): string => formatReal(ms);
export const fmtLy = (ly: number): string => `${ly < 10 ? ly.toFixed(1) : Math.round(ly)} ly`;
export const fmtBeta = (b: number): string => `${(b * 100).toFixed(b < 0.1 ? 1 : 0)}% c`;

export const ZONE_LABEL: Record<Zone, string> = { planetary: 'planetary zone', heliosphere: 'heliosphere', oort: 'past the heliopause', interstellar: 'interstellar space' };
export const KIND_LABEL: Record<ContactKind, string> = {
  comet: 'Comet', rogue: 'Rogue planet', browndwarf: 'Brown dwarf', beacon: 'Relay beacon', derelict: 'Derelict ark', antecedent: 'Antecedent relic', hideout: 'Pirate hideout', signal: 'Signal',
  storm: 'Ion storm', interdict: 'Interdiction', cluster: 'Globular cluster', core: 'Central black hole',
};
export const kindBlurb = (k: ContactKind): string => CONTACT[k].blurb;

/** The effects of an outcome as a one-line summary (credits, cargo, hull, data, fuel). */
export function outcomeLine(o: OutcomeReport): string {
  const fx: string[] = [];
  if (o.credits) fx.push(`${o.credits >= 0 ? '+' : ''}${cr(o.credits)}`);
  if (o.cargo) fx.push(`+${o.cargo.got} t ${COMMODITY[o.cargo.id]?.name ?? o.cargo.id}${o.cargo.got < o.cargo.want ? ' (hold full)' : ''}`);
  if (o.hull) fx.push(`-${o.hull} hull`);
  if (o.data) fx.push(`+${cr(o.data)} of survey data`);
  if (o.fuel) fx.push(`${o.fuel > 0 ? '+' : ''}${o.fuel.toFixed(1)} fuel`);
  return fx.join(' · ');
}
