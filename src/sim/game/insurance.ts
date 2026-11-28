// Ship insurance (design 10.2). ISL-39 interface stub.
import type { Site } from './galaxy';

/** Buys a policy on the current ship at `site`. Returns the message to show. */
export function insureShip(site: Site): string { void site; return ''; }
/** Credits an insured death pays back (0 when uninsured). Pure: no state changes. */
export function deathPayout(): number { return 0; }
/** Death flow: pays deathPayout(), ends the policy, returns the amount paid. */
export function settleInsurance(): number { return 0; }
