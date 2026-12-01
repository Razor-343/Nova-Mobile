// Security status (ISL-70): one number per system on a 1.0 to -1.0 scale, shown with one decimal. Every encounter,
// law and AI decision reads it through securityOf(); the generators only need to feed this one value. It is derived
// from the generator output (owner, capital, danger), so it is deterministic from the galaxy seed and never saved.
import { FACTION } from '../../content/tables';
import { SECURITY, SecCurve } from '../../content/data/security';
import { clamp } from '../../core/util';
import { galaxy } from './galaxy';

export type SecBand = 'high' | 'low' | 'null';

const round1 = (v: number): number => Math.round(v * 10) / 10 + 0; // + 0 turns -0 into 0

/** Security status of a system, -1.0..1.0 in steps of 0.1. Unknown systems read as null-sec. */
export function securityOf(sysId: number): number {
  const s = galaxy()[sysId]; if (!s) return -1;
  const D = SECURITY.derive, f = FACTION[s.faction];
  let v: number;
  if (f?.pirate) v = D.pirateBase - s.danger * D.pirateSlope;
  else if (s.faction === 'none') v = Math.min(D.nullBase, D.nullBase - (s.danger - 0.4) * D.nullSlope);
  else v = 1 - s.danger * D.lawfulSlope;
  if (s.capital && !f?.pirate) v = Math.max(v, 0.9);
  return round1(clamp(v, -1, 1));
}

/** Band of a displayed security value. */
export function bandOf(sec: number): SecBand { return sec >= SECURITY.highMin ? 'high' : sec >= SECURITY.lowMin ? 'low' : 'null'; }
export const bandOfSystem = (sysId: number): SecBand => bandOf(securityOf(sysId));
export const BAND_INDEX: Record<SecBand, number> = { high: 0, low: 1, null: 2 };
export const BAND_LABEL: Record<SecBand, string> = { high: 'High-security', low: 'Low-security', null: 'Null-security' };
export const BAND_COLOUR: Record<SecBand, string> = { high: '#50c070', low: '#e0a040', null: '#e04040' };
export const secText = (sec: number): string => sec.toFixed(1);

/** Evaluates a tuning curve at a security value (linear between anchors, flat beyond the ends). */
export function curveAt(c: SecCurve, sec: number): number {
  if (sec >= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    const [x1, y1] = c[i - 1], [x0, y0] = c[i];
    if (sec >= x0) return y0 + (y1 - y0) * (sec - x0) / (x1 - x0);
  }
  return c[c.length - 1][1];
}

/** Chance of pirates on one ambush roll in this system. */
export const ambushChanceOf = (sysId: number): number => curveAt(SECURITY.ambushChance, securityOf(sysId));
/** Mean number of pre-placed roaming pirates on arrival. */
export const preplacedMeanOf = (sysId: number): number => curveAt(SECURITY.preplaced, securityOf(sysId));
