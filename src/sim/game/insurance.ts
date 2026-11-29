// Ship insurance (design 10.2): a premium on the current ship's resale value buys back a fraction of it on death,
// which turns a harsh death into a choice. One policy per ship: buying a ship ends it (state.buyShip).
import { INSURANCE } from '../../content/data/world';
import { cr } from '../../core/util';
import type { Site } from './galaxy';
import { P, addCredits, logLine, shipValue } from './state';

/** Premium for insuring the current ship. */
export const insurancePremium = () => Math.max(INSURANCE.minPremium, Math.round(shipValue() * INSURANCE.premium));

/** Buys a policy on the current ship at `site` (any shipyard or repair dock). Returns the message to show. */
export function insureShip(site: Site): string {
  if (!site.services.includes('shipyard') && !site.services.includes('repair')) return 'No underwriter keeps an office here.';
  if (P.insured) return 'Your ship is already insured.';
  const cost = insurancePremium();
  if (P.credits < cost) return `The premium is ${cr(cost)}. You cannot cover it.`;
  addCredits(-cost); P.insured = true; logLine(`Insured the ship for ${cr(cost)}`);
  return `Policy signed for ${cr(cost)}. If the ship is lost, the underwriters pay ${cr(deathPayout())}.`;
}
/** Credits an insured death pays back (0 when uninsured). Pure: no state changes. */
export function deathPayout(): number { return P?.insured ? Math.round(shipValue() * INSURANCE.payout) : 0; }
/** Death flow: pays deathPayout(), ends the policy, returns the amount paid. */
export function settleInsurance(): number {
  const amt = deathPayout(); P.insured = false;
  if (amt) { addCredits(amt); logLine(`Insurance paid ${cr(amt)} for the lost ship`); }
  return amt;
}
