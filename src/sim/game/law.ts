// Law, crime and bounties (design 8.5). ISL-39 interface stub.
import type { RNG } from '../../core/util';
import type { LegalStatus } from './living';
import type { Site } from './galaxy';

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

export function legalStatus(faction: string): LegalStatus { void faction; return 'clean'; }
export function commitCrime(kind: CrimeKind, faction: string, sysId: number, victimValue = 0): void { void kind; void faction; void sysId; void victimValue; }
export function payFine(faction: string): string { void faction; return ''; }
export function bribe(faction: string, site: Site): string { void faction; void site; return ''; }
export function buyFakeTransponder(site: Site): string { void site; return ''; }
/** Starts the scan minigame on landing at `site`. `roll` is a uniform [0,1) number (the UI draws it). */
export function startCustomsScan(site: Site, roll: number): CustomsScan {
  void roll; return { scanned: false, faction: site.faction, text: '', options: [], illegal: 0, hidden: 0, fine: 0, bribeCost: 0, bribeChance: 0 };
}
/** Resolves the pending scan with the player's choice. `roll` is a uniform [0,1) number. */
export function resolveCustomsScan(choice: ScanOption, roll: number): ScanResult { void choice; void roll; return { text: '', ok: true, hostile: false }; }
export function lawSpawns(sysId: number, rng: RNG): LawSpawn[] { void sysId; void rng; return []; }
