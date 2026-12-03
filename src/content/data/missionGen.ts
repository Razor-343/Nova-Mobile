// Procedural mission grammar data (ISL-144, Addendum E5). Consumed by src/content/gen/missions.ts, which turns a place and a day
// into contracts: patron + goal archetype + location + complications + twist + reward. Every archetype, complication, twist and
// arc theme carries a `ref` into docs/research/mission-gen.md (checked by validateMissionData in tests/content/missionGen.test.ts).
// Effects are numbers the sim applies (pay, time, extra hostile ships, rank gates); the story is the text.

import type { SkillTrack } from './progression';
import type { Grammar } from '../gen/grammar';

export interface Ref { analogue: string; researchDoc: string; }
const DOC = 'docs/research/mission-gen.md';
const ref = (analogue: string): Ref => ({ analogue, researchDoc: DOC });

/** What the player does at a step. dock = land or dock there; carry = haul reserved cargo there; bring = hand over cargo from the hold;
 *  pax = carry passengers there; scan = run a survey scan of a body; kill = destroy a named ship in the system. */
export type StepKind = 'dock' | 'carry' | 'bring' | 'pax' | 'scan' | 'kill';
/** Where a step happens. here = the posting station (its system for kill); port = a market site 1+ jumps away; far = a port further out;
 *  rival = a site held by a faction hostile to the patron; remote = an outpost, mine or colony; body = a planet or moon to scan;
 *  dark = a body in an unclaimed or dark system; near = a hostile ship in a nearby system; home = the posting system itself. */
export type Place = 'here' | 'port' | 'far' | 'rival' | 'remote' | 'body' | 'dark' | 'near' | 'home';
export type GoodsPool = 'general' | 'tech' | 'relief' | 'contraband' | 'ore' | 'ice' | 'luxury' | 'arms';
export type TargetKind = 'raider' | 'warlord' | 'rival' | 'pursuer';
/** The kind of place a mission is about, for variety statistics and the board's grouping. */
export type LocType = 'port' | 'orbit' | 'remote' | 'frontier' | 'rival' | 'home';
export type Need = 'any' | 'lawful' | 'black' | 'industry' | 'war';

export interface StepT {
  k: StepKind; at: Place; pool?: GoodsPool; qty?: [number, number]; pax?: [number, number]; target?: TargetKind;
  /** Optional text for this step; slots {place} {sys} {cargo} {qty} {pax} {target} {hull}. */
  txt?: string;
}
export interface Archetype {
  id: string; goal: string; steps: StepT[]; loc: LocType; need: Need;
  /** Base reward in credits before distance, complications and tech (see REWARD). */
  base: number; track: SkillTrack; fx: 'deliveryPay' | 'paxPay' | 'bounty' | 'miningPay' | 'surveyPay';
  /** Pilot rank needed, on top of the target's size class. */
  rank?: number; maxJ: number; days: number; w: number; titles: string[]; briefs: string[];
  /** Cargo is illegal in lawful space (customs can find it). */
  illegal?: boolean; ref: Ref;
}

/** Reward curve (docs/generators.md "Reward curve"). reward = clamp(base * dist * tier * comps, min, cap).
 *  `dist` grows with the square root of total jumps, so a 40-jump haul does not pay 40 times a 1-jump one, and it
 *  never reads body radius, orbital distance or light-years: the ISL-139 survey bug (radius * 1.2) cannot recur here. */
/** Ceiling on the credits any one contract awards, after perks, twists and arc multipliers (ISL-139, ISL-199). The one source of truth. */
export const REWARD_CEILING = 40000;
export const REWARD = { min: 300, cap: REWARD_CEILING, hullShare: 0.04, hullBonusCap: 6000, distPerRootJump: 0.45, techPerLevel: 0.06, arcFinaleMul: 1.6, arcStepMul: 1.1 };
/** Mission length: days = archetype days + per-jump days, times the complication time factors. */
export const TIME = { perJump: 4, min: 6, max: 90 };

const G: Record<GoodsPool, string[]> = {
  general: ['food', 'water', 'textiles', 'biologics', 'polymers', 'alloys', 'machinery'],
  tech: ['electronics', 'machinery', 'alloys', 'helium'],
  relief: ['medicine', 'food', 'water', 'biologics'],
  contraband: ['glint', 'blackice'],
  ore: ['ferrous', 'rareearth', 'crystal'],
  ice: ['ice', 'water'],
  luxury: ['luxuries', 'electronics', 'textiles'],
  arms: ['arms', 'machinery'],
};
export const GOODS = G;

const A = (a: Archetype): Archetype => a;
const dk = (id: string, goal: string, steps: StepT[], o: Partial<Archetype> & Pick<Archetype, 'loc' | 'base' | 'titles' | 'briefs'>, analogue: string): Archetype =>
  A({ id, goal, steps, need: 'any', track: 'trade', fx: 'deliveryPay', maxJ: 4, days: 10, w: 1, ref: ref(analogue), ...o });

export const ARCHETYPES: Archetype[] = [
  // ---- haul: cargo and people
  dk('courier-parcel', 'Deliver a sealed parcel', [{ k: 'carry', at: 'port', pool: 'tech', qty: [1, 3] }], { loc: 'port', base: 900, maxJ: 5, days: 8, w: 1.6,
    titles: ['Sealed parcel for {place}', 'Courier: {sys}', 'Hand-carry to {sys}'], briefs: ['{opener} A sealed case of {cargo} must reach {place} unopened. {urgent}', '{role} {patron} needs {qty} t of {cargo} delivered to {place}, {sys}, by hand. {closer}'] }, 'Elite Dangerous courier missions; EV Nova mail runs'),
  dk('bulk-freight', 'Haul bulk freight', [{ k: 'carry', at: 'port', pool: 'general', qty: [20, 120] }], { loc: 'port', base: 700, maxJ: 5, days: 14, w: 2,
    titles: ['{qty} t of {cargo} to {sys}', 'Freight: {cargo}', 'Bulk run to {place}'], briefs: ['{opener} Move {qty} t of {cargo} to {place} in {sys}. {closer}', '{fac} warehouses are overfull. Ship {qty} t of {cargo} to {place}. {urgent}'] }, 'Elite Dangerous cargo delivery; X4 freight orders'),
  dk('rush-freight', 'Rush a shipment against the clock', [{ k: 'carry', at: 'port', pool: 'general', qty: [6, 30] }], { loc: 'port', base: 1100, maxJ: 3, days: 5, w: 1.1,
    titles: ['Rush: {cargo} to {sys}', 'Overnight to {place}'], briefs: ['{role} {patron}: the line stops without {qty} t of {cargo} at {place}. {urgent}', '{opener} A production line at {place} is idle. {qty} t of {cargo}, as fast as you can fly.'] }, 'Just-in-time logistics; EVE Online courier contracts'),
  dk('cold-chain', 'Carry perishables before they spoil', [{ k: 'carry', at: 'port', pool: 'relief', qty: [8, 40] }], { loc: 'port', base: 1000, maxJ: 3, days: 6, w: 1.2,
    titles: ['Perishables to {sys}', 'Cold chain: {cargo}'], briefs: ['{opener} {qty} t of {cargo} will not keep. It has to be in {place} by the deadline or it is waste.', '{role} {patron}: the cooling on {place} failed. Replace {qty} t of {cargo} quickly. {closer}'] }, 'Cold-chain logistics; Star Citizen hauling'),
  dk('spares-run', 'Fetch spares for a stranded outpost', [{ k: 'carry', at: 'remote', pool: 'tech', qty: [4, 24] }], { loc: 'remote', base: 1300, maxJ: 5, days: 12, w: 1.3,
    titles: ['Spares for {place}', 'Parts to the edge: {sys}'], briefs: ['{place} in {sys} is limping on one reactor. They need {qty} t of {cargo}. {closer}', '{opener} The outpost at {place} cannot get {cargo} from anyone else. {urgent}'] }, 'Frontier supply runs; No Man\'s Sky settlement requests'),
  dk('supply-chain', 'Run a two-hop supply chain', [{ k: 'carry', at: 'port', pool: 'general', qty: [10, 40] }, { k: 'carry', at: 'far', pool: 'tech', qty: [6, 24] }], { loc: 'port', base: 1200, maxJ: 3, days: 18, w: 1.1,
    titles: ['Chain run via {sys}', 'Two stops, one cheque'], briefs: ['{opener} First leg: {place}. Then the second stop closes the order. {closer}', '{role} {patron} wants a standing run: pick up at one end, drop at {place}, and carry on.'] }, 'X4 trade routes; EVE Online freight chains'),
  dk('deliver-and-return', 'Deliver, then bring something back', [{ k: 'carry', at: 'port', pool: 'general', qty: [8, 40] }, { k: 'bring', at: 'here', pool: 'ore', qty: [4, 16] }], { loc: 'port', base: 1500, maxJ: 3, days: 16, w: 1,
    titles: ['There and back: {sys}', 'Exchange at {place}'], briefs: ['{opener} Drop {cargo} at {place}; the buyer will sell you what we need in return. {closer}', '{role} {patron} wants a swap: deliver to {place}, then bring ore back to {home}.'] }, 'Elite Dangerous trade-and-return; barter contracts'),
  dk('medevac', 'Fly a patient to a hospital', [{ k: 'pax', at: 'port', pax: [1, 2] }], { loc: 'port', base: 1600, maxJ: 3, days: 5, w: 1, track: 'command', fx: 'paxPay',
    titles: ['Medevac to {place}', 'Patient transfer: {sys}'], briefs: ['{opener} {pax} patient{s} must reach the clinic at {place}. Smooth flying. {urgent}', '{role} {patron}: the local ward cannot treat this. Carry {pax} to {place}.'] }, 'Medical evacuation flights; Elite Dangerous passenger missions'),
  dk('evacuation', 'Evacuate people from a failing site', [{ k: 'pax', at: 'remote', pax: [6, 24] }], { loc: 'remote', base: 1500, maxJ: 4, days: 8, w: 0.9, track: 'command', fx: 'paxPay',
    titles: ['Evacuate to {place}', 'Get them out: {sys}'], briefs: ['{opener} {pax} people need to leave now. {place} is the nearest safe berth. {urgent}', '{role} {patron}: life support is failing. Take {pax} to {place}.'] }, 'Elite Dangerous evacuation missions; disaster response'),
  dk('pilgrim-transport', 'Carry pilgrims to a holy site', [{ k: 'pax', at: 'port', pax: [4, 16] }], { loc: 'port', base: 800, maxJ: 5, days: 14, w: 1, track: 'command', fx: 'paxPay',
    titles: ['Pilgrims to {sys}', 'Pilgrimage: {place}'], briefs: ['{opener} {pax} pilgrims are bound for {place}. They pay little but they pay on time.', '{role} {patron} arranges passage for {pax} to {place}. {closer}'] }, 'Charter pilgrimage flights; The Expanse colonist transports'),
  dk('vip-escort', 'Carry and guard a VIP', [{ k: 'pax', at: 'port', pax: [1, 3] }], { loc: 'port', base: 2400, maxJ: 4, days: 8, w: 0.9, track: 'command', fx: 'paxPay', need: 'lawful', rank: 2,
    titles: ['VIP to {place}', 'Quiet passage: {sys}'], briefs: ['{opener} A client of {fac} travels to {place}. Someone would prefer they did not arrive.', '{role} {patron}: take {pax} important passenger{s} to {place}, no stops, no questions.'] }, 'Elite Dangerous VIP transport; Star Citizen escort'),
  dk('refugee-relocation', 'Relocate a refugee family', [{ k: 'pax', at: 'far', pax: [5, 18] }], { loc: 'port', base: 1100, maxJ: 5, days: 20, w: 0.9, track: 'command', fx: 'paxPay',
    titles: ['Relocation to {sys}', 'A new start at {place}'], briefs: ['{opener} {pax} displaced people have a berth waiting at {place}. Getting there is the hard part.', '{role} {patron}: ferry {pax} to {place}. {closer}'] }, 'Humanitarian relocation; The Expanse Belter migration'),
  dk('rescue-stranded', 'Rescue stranded spacers and bring them home', [{ k: 'dock', at: 'remote' }, { k: 'pax', at: 'here', pax: [2, 8] }], { loc: 'remote', base: 1900, maxJ: 3, days: 10, w: 1, track: 'command', fx: 'paxPay', rank: 2,
    titles: ['Rescue at {sys}', 'Stranded near {place}'], briefs: ['{opener} A crew went dark at {place} in {sys}. Find them, take {pax} aboard and bring them back to {home}.', '{role} {patron}: a distress call from {place}. Go, then bring the survivors here.'] }, 'Elite Dangerous rescue missions; Star Citizen search and rescue'),

  // ---- trade and industry
  dk('mine-to-order', 'Mine and deliver ore to a refinery', [{ k: 'bring', at: 'here', pool: 'ore', qty: [8, 40] }], { loc: 'home', base: 800, maxJ: 1, days: 24, w: 2, need: 'industry', track: 'mining', fx: 'miningPay',
    titles: ['Wanted: {cargo}', 'Ore order: {qty} t {cargo}'], briefs: ['{opener} {home} needs {qty} t of {cargo}. Mine it or buy it. {closer}', '{fac} smelters at {home} are short of {cargo}. Bring {qty} t and name your price.'] }, 'EVE Online mining agent missions; X4 production orders'),
  dk('harvest-ice', 'Bring in volatiles or water', [{ k: 'bring', at: 'here', pool: 'ice', qty: [10, 60] }], { loc: 'home', base: 500, maxJ: 1, days: 20, w: 1.2, need: 'industry', track: 'mining', fx: 'miningPay',
    titles: ['Ice for {home}', 'Volatiles wanted'], briefs: ['{opener} Cracking and life support both want {cargo}: {qty} t will do. {closer}', '{role} {patron}: we are burning through {cargo}. Deliver {qty} t.'] }, 'Colony water logistics; The Expanse ice haulers'),
  dk('buy-and-bring', 'Source a trade good elsewhere and bring it here', [{ k: 'dock', at: 'port' }, { k: 'bring', at: 'here', pool: 'luxury', qty: [4, 20] }], { loc: 'port', base: 1400, maxJ: 3, days: 18, w: 1, track: 'trade',
    titles: ['Source {cargo} from {sys}', 'Buy and bring: {cargo}'], briefs: ['{opener} {place} sells {cargo} cheaply. Buy {qty} t there and bring it to {home}; we reimburse at a premium.', '{role} {patron} wants {qty} t of {cargo} from {place}. You buy, we pay a bonus on delivery.'] }, 'Elite Dangerous trade orders; Eve Online import contracts'),
  dk('prospect-claim', 'Scout a claim, then bring a sample', [{ k: 'scan', at: 'dark' }, { k: 'bring', at: 'here', pool: 'ore', qty: [4, 14] }], { loc: 'frontier', base: 2000, maxJ: 4, days: 24, w: 0.8, track: 'mining', fx: 'miningPay', need: 'industry', rank: 2,
    titles: ['Prospect {body}', 'Claim survey: {sys}'], briefs: ['{opener} We want to stake {body} in {sys}. Survey it, then bring {qty} t of {cargo} so assay can price it.', '{role} {patron}: scan {body} and carry a sample home to {home}.'] }, 'No Man\'s Sky prospecting; EVE Online sovereignty scouting'),
  dk('relic-recovery', 'Recover an artefact from old ruins', [{ k: 'dock', at: 'remote' }, { k: 'carry', at: 'here', pool: 'tech', qty: [1, 4] }], { loc: 'remote', base: 2600, maxJ: 5, days: 20, w: 0.8, track: 'exploration', fx: 'surveyPay', rank: 2,
    titles: ['Recover the {item}', 'Artefact run: {sys}'], briefs: ['{opener} Something old lies near {place} in {sys}. Fetch it and bring it to {home} before the collectors do.', '{role} {patron} pays well for the {item}. Retrieve it from {place}.'] }, 'Elite Dangerous Guardian sites; Star Citizen salvage and recovery'),

  // ---- exploration and science
  dk('survey-body', 'Survey a world', [{ k: 'scan', at: 'body' }], { loc: 'orbit', base: 1000, maxJ: 5, days: 30, w: 2, track: 'exploration', fx: 'surveyPay',
    titles: ['Survey {body}', 'Scan {body}, {sys}'], briefs: ['{opener} Enter orbit around {body} and run a full scan. Requires a survey scanner. {closer}', '{role} {patron} commissions a survey of {body} in {sys}.'] }, 'Elite Dangerous exploration; No Man\'s Sky planetary survey'),
  dk('map-dark-system', 'Map an unclaimed system', [{ k: 'scan', at: 'dark' }], { loc: 'frontier', base: 1800, maxJ: 5, days: 30, w: 1.2, track: 'exploration', fx: 'surveyPay',
    titles: ['Map {sys}', 'Dark chart: {body}'], briefs: ['{opener} No chart of {sys} exists. Scan {body} and bring back the data.', '{role} {patron} wants the first survey of {sys}, starting with {body}.'] }, 'Elite Dangerous first-discovery bonuses; Star Trek style stellar cartography'),
  dk('survey-pair', 'Survey two worlds for comparison', [{ k: 'scan', at: 'body' }, { k: 'scan', at: 'far' }], { loc: 'orbit', base: 1700, maxJ: 3, days: 40, w: 0.9, track: 'exploration', fx: 'surveyPay',
    titles: ['Paired survey: {sys}', 'Two worlds, one report'], briefs: ['{opener} We need matched scans of two worlds, {body} first. {closer}', '{role} {patron} compares atmospheres across {sys} and beyond. Scan both.'] }, 'Comparative planetology survey; Mass Effect planet scanning'),
  dk('investigate-signal', 'Investigate an odd signal and report back', [{ k: 'scan', at: 'body' }, { k: 'dock', at: 'here' }], { loc: 'orbit', base: 1600, maxJ: 4, days: 24, w: 1.1, track: 'exploration', fx: 'surveyPay',
    titles: ['Signal at {body}', 'Investigate {sys}'], briefs: ['{opener} Something is transmitting from {body} in {sys}. Scan it and report to {home}.', '{role} {patron}: a repeating signal, no source. Scan {body}, then come back.'] }, 'The Expanse protomolecule hunt; Elite Dangerous unknown signals'),
  dk('survey-and-report', 'Scan a world and file the data', [{ k: 'scan', at: 'body' }, { k: 'dock', at: 'port' }], { loc: 'orbit', base: 1500, maxJ: 3, days: 26, w: 1, track: 'exploration', fx: 'surveyPay',
    titles: ['Survey then file at {place}', 'Data run: {body}'], briefs: ['{opener} Scan {body}, then hand the data to the archive at {place}.', '{role} {patron}: our analysts at {place} are waiting on {body}.'] }, 'Cartographic data hand-in; Elite Dangerous Universal Cartographics'),
  dk('black-box-retrieval', 'Retrieve a black box', [{ k: 'scan', at: 'body' }, { k: 'carry', at: 'here', pool: 'tech', qty: [1, 2] }], { loc: 'orbit', base: 2200, maxJ: 4, days: 18, w: 0.9, track: 'exploration', fx: 'surveyPay', rank: 2,
    titles: ['Black box near {body}', 'Flight recorder: {sys}'], briefs: ['{opener} A ship was lost near {body} in {sys}. Locate the wreck with a scan and bring its recorder home.', '{role} {patron} needs the flight recorder; the insurers will not pay without it.'] }, 'Air crash investigation; Elite Dangerous Thargoid wreck data'),
  dk('plant-beacon', 'Plant a navigation beacon', [{ k: 'scan', at: 'body' }, { k: 'dock', at: 'port' }], { loc: 'orbit', base: 1900, maxJ: 4, days: 24, w: 0.9, track: 'exploration', fx: 'surveyPay',
    titles: ['Beacon at {body}', 'Mark the lane to {sys}'], briefs: ['{opener} Seed a beacon in orbit of {body} (the scan fixes its position), then check in at {place}.', '{role} {patron}: the lane to {sys} is unmarked. Place a beacon at {body}.'] }, 'Navigation aid deployment; Star Citizen beacon contracts'),
  dk('census-tour', 'Complete a three-stop census tour', [{ k: 'dock', at: 'port' }, { k: 'dock', at: 'far' }, { k: 'dock', at: 'here' }], { loc: 'port', base: 1300, maxJ: 3, days: 24, w: 0.8, track: 'exploration', fx: 'surveyPay',
    titles: ['Census tour: {sys}', 'Visit three ports'], briefs: ['{opener} Our census needs a ship at each of three ports. {place} first.', '{role} {patron} wants proof of presence at {place}, then onward, then back to {home}.'] }, 'Survey tour contracts; courier relay circuits'),

  // ---- combat and security
  dk('bounty-hunt', 'Hunt a wanted pirate', [{ k: 'kill', at: 'near', target: 'raider' }], { loc: 'frontier', base: 2600, maxJ: 3, days: 30, w: 2, track: 'combat', fx: 'bounty', need: 'lawful',
    titles: ['Bounty: {target}', 'Wanted: {target}'], briefs: ['{opener} {target}, flying a {hull}, was last seen in {sys}. Destroy the ship.', '{fac} has a price on {target}. {hull}, last reported in {sys}.'] }, 'Elite Dangerous bounty hunting; EV Nova bounty missions'),
  dk('patrol-sweep', 'Clear raiders from a lane', [{ k: 'kill', at: 'near', target: 'raider' }], { loc: 'frontier', base: 2000, maxJ: 2, days: 20, w: 1.5, track: 'combat', fx: 'bounty', need: 'lawful',
    titles: ['Patrol: {sys}', 'Clear the lane at {sys}'], briefs: ['{opener} Raiders in {sys} have been taking freighters. Destroy {target}.', '{role} {patron}: patrol {sys} and remove {target}, a {hull}.'] }, 'Naval patrol contracts; Elite Dangerous conflict zones'),
  dk('assassinate-fixer', 'Eliminate a named rival', [{ k: 'kill', at: 'near', target: 'rival' }], { loc: 'frontier', base: 3400, maxJ: 3, days: 24, w: 0.7, track: 'combat', fx: 'bounty', rank: 3,
    titles: ['A quiet end for {target}', 'Remove {target}'], briefs: ['{opener} {target} has made enemies of the wrong people. {hull}, in {sys}. Do not take it personally.', '{role} {patron} wants {target} gone. They fly a {hull} near {sys}.'] }, 'Elite Dangerous assassination missions; EV Nova mercenary work'),
  dk('pirate-suppression', 'Break a pirate warlord', [{ k: 'kill', at: 'near', target: 'warlord' }], { loc: 'frontier', base: 4600, maxJ: 3, days: 30, w: 0.5, track: 'combat', fx: 'bounty', need: 'lawful', rank: 4,
    titles: ['Warlord {target}', 'Break the raiders of {sys}'], briefs: ['{opener} {target} holds {sys} with a {hull} and a pack of followers. End it.', '{fac} offers a premium for {target}\'s flagship, a {hull}, in {sys}.'] }, 'Pirate warlord hunts; Star Citizen high-value targets'),
  dk('defend-station', 'Defend this system from a raid', [{ k: 'kill', at: 'home', target: 'raider' }], { loc: 'home', base: 1800, maxJ: 1, days: 12, w: 1.2, track: 'combat', fx: 'bounty', need: 'lawful',
    titles: ['Defend {home}', 'Raid warning: {home}'], briefs: ['{opener} A raider in a {hull} is probing {home}. Destroy {target} before it hits traffic.', '{role} {patron}: {target} is circling {home}. Our guns are not enough.'] }, 'Station defence missions; Elite Dangerous conflict zone defence'),
  dk('hunt-the-hunter', 'Turn on a pursuer', [{ k: 'kill', at: 'home', target: 'pursuer' }], { loc: 'home', base: 2200, maxJ: 1, days: 14, w: 0.8, track: 'combat', fx: 'bounty', rank: 2,
    titles: ['Someone is following {home}', 'Hunt the hunter'], briefs: ['{opener} A {hull} has followed our traffic for a week. Find {target} and stop it.', '{role} {patron}: a ship keeps shadowing our freighters in {home}. Make it stop.'] }, 'Counter-surveillance; Elite Dangerous interdictor hunts'),
  dk('recover-stolen-cargo', 'Chase down a thief and return the cargo', [{ k: 'kill', at: 'near', target: 'raider' }, { k: 'carry', at: 'here', pool: 'tech', qty: [4, 20] }], { loc: 'frontier', base: 2800, maxJ: 3, days: 20, w: 0.8, track: 'combat', fx: 'bounty', rank: 2,
    titles: ['Stolen {cargo}', 'Chase {target}'], briefs: ['{opener} {target} stole a load of {cargo} and fled to {sys}. Destroy the ship, collect {qty} t from the wreck and bring it back.', '{role} {patron}: the thief {target} (a {hull}) is in {sys}.'] }, 'Cargo theft recovery; Elite Dangerous stolen goods missions'),
  dk('blockade-run', 'Run a blockade with urgent cargo', [{ k: 'carry', at: 'rival', pool: 'arms', qty: [6, 30] }], { loc: 'rival', base: 2800, maxJ: 3, days: 8, w: 0.9, need: 'war', rank: 2,
    titles: ['Blockade run to {place}', 'Through the cordon: {sys}'], briefs: ['{opener} {place} is under blockade. {qty} t of {cargo} must get through. {urgent}', '{role} {patron}: the cordon at {sys} will fire on transponders. Run {cargo} to {place}.'] }, 'Siege supply runs; The Expanse blockade scenes'),

  // ---- covert and illicit
  dk('smuggle-run', 'Move contraband past customs', [{ k: 'carry', at: 'port', pool: 'contraband', qty: [3, 14] }], { loc: 'port', base: 3000, maxJ: 5, days: 14, w: 2, need: 'black', rank: 3, illegal: true,
    titles: ['Quiet delivery to {sys}', 'Do not open: {place}'], briefs: ['{opener} {qty} t of {cargo} for {place}. Customs must not find it.', '{role} {patron} will not say what is in the crates. {place}, {sys}. Do not be searched.'] }, 'Elite Dangerous smuggling; EV Nova contraband runs'),
  dk('sabotage-depot', 'Sabotage a rival depot', [{ k: 'dock', at: 'rival' }, { k: 'dock', at: 'here' }], { loc: 'rival', base: 3200, maxJ: 3, days: 16, w: 0.7, need: 'black', rank: 3, illegal: true,
    titles: ['Accident at {place}', 'Sabotage: {sys}'], briefs: ['{opener} Visit {place} in {sys}, make a few small mistakes, and come home. No one hurt, we hope.', '{role} {patron} wants the {fac} rival at {place} to have a bad week.'] }, 'Corporate sabotage; Elite Dangerous power play undermining'),
  dk('infiltrate-station', 'Infiltrate a rival station', [{ k: 'dock', at: 'rival' }], { loc: 'rival', base: 2500, maxJ: 3, days: 18, w: 0.8, need: 'any', rank: 2,
    titles: ['Infiltrate {place}', 'Eyes inside {sys}'], briefs: ['{opener} Dock at {place}, keep your head down, and leave. We need proof you were there.', '{role} {patron}: a contact is waiting at {place}. Be seen, be forgettable.'] }, 'Espionage drops; Star Citizen covert ops'),
  dk('courier-intel', 'Carry intelligence between contacts', [{ k: 'carry', at: 'port', pool: 'tech', qty: [1, 2] }, { k: 'carry', at: 'far', pool: 'tech', qty: [1, 2] }], { loc: 'port', base: 1900, maxJ: 3, days: 14, w: 0.8, rank: 2,
    titles: ['Dead drop: {sys}', 'Two handoffs'], briefs: ['{opener} Hand the case to a contact at {place}; they will hand you another for the next stop.', '{role} {patron}: do not read it, do not lose it, do not be late.'] }, 'Spycraft dead drops; Elite Dangerous data courier'),
  dk('fuel-relief', 'Deliver fuel to a stranded colony', [{ k: 'carry', at: 'remote', pool: 'ice', qty: [12, 50] }], { loc: 'remote', base: 1500, maxJ: 5, days: 12, w: 1, need: 'any',
    titles: ['Relief to {place}', 'Fuel for {sys}'], briefs: ['{opener} {place} has weeks of reserves left. {qty} t of {cargo} will carry them.', '{role} {patron}: the tanker never arrived. Bring {qty} t of {cargo} to {place}.'] }, 'Colony relief convoys; The Expanse Ceres supply'),
  dk('salvage-run', 'Salvage a wreck and bring back the haul', [{ k: 'dock', at: 'remote' }, { k: 'carry', at: 'here', pool: 'tech', qty: [6, 30] }], { loc: 'remote', base: 1800, maxJ: 4, days: 16, w: 1.2, track: 'trade',
    titles: ['Salvage at {place}', 'Wreck run: {sys}'], briefs: ['{opener} A hulk near {place} in {sys} holds {cargo} nobody has claimed. Pick it over and bring it to {home}.', '{role} {patron} will buy anything you recover from the wreck at {place}.'] }, 'Star Citizen salvage; Elite Dangerous wreck recovery'),
  dk('relay-tour', 'Service a chain of comms relays', [{ k: 'dock', at: 'port' }, { k: 'dock', at: 'far' }], { loc: 'port', base: 1400, maxJ: 3, days: 20, w: 0.9, track: 'exploration', fx: 'surveyPay',
    titles: ['Relay tour: {sys}', 'Service the relays'], briefs: ['{opener} Each relay needs an in-person log check. Start at {place}.', '{role} {patron}: the relay at {place} and the next in line have dropped off the net.'] }, 'Comms relay maintenance; Star Citizen contract delivery chains'),
  dk('escort-convoy', 'Meet and shepherd a convoy', [{ k: 'dock', at: 'far' }], { loc: 'port', base: 2300, maxJ: 4, days: 12, w: 1, need: 'lawful', rank: 2,
    titles: ['Convoy to {place}', 'Escort: {sys}'], briefs: ['{opener} A convoy is forming for {place}. Fly with it; pirates know the schedule.', '{role} {patron}: three haulers, one escort. You. Reach {place}.'] }, 'Elite Dangerous convoy escort; X4 escort orders'),
  dk('diplomatic-courier', 'Carry a diplomatic envoy', [{ k: 'pax', at: 'rival', pax: [1, 3] }], { loc: 'rival', base: 2800, maxJ: 3, days: 12, w: 0.7, track: 'command', fx: 'paxPay', need: 'lawful', rank: 3,
    titles: ['Envoy to {place}', 'Talks at {sys}'], briefs: ['{opener} An envoy of {fac} must reach {place}, where {pax} aide{s} will join them for talks.', '{role} {patron}: carry {pax} to {place}. A treaty is on the table.'] }, 'Diplomatic transport; The Expanse UN envoys'),
  dk('lost-colony-lead', 'Follow a lead about a lost colony ship', [{ k: 'scan', at: 'dark' }, { k: 'dock', at: 'here' }], { loc: 'frontier', base: 2700, maxJ: 5, days: 36, w: 0.7, track: 'exploration', fx: 'surveyPay', rank: 2,
    titles: ['Lost colony lead: {sys}', 'Wreck of the {item}'], briefs: ['{opener} The old colony fleet logs mention {sys}. Scan {body} for any trace, then report to {home}.', '{role} {patron} follows a lead on a lost colony ship near {body}.'] }, 'The Expanse generation ships; Elite Dangerous Colonia expeditions'),
];

// ---------------------------------------------------------------- complications

export interface Complication {
  id: string; pay: number; time: number; escorts: number; rank: number;
  /** Text added to the brief; slots as in the archetype brief. */
  text: string; ref: Ref;
  /** Archetype need or kinds it cannot attach to (e.g. no ambush on a pure scan). */
  not?: StepKind[];
}
export const COMPLICATIONS: Complication[] = [
  { id: 'ambush', pay: 1.25, time: 1, escorts: 2, rank: 0, text: 'Word is out; expect raiders on the way.', not: ['scan'], ref: ref('Elite Dangerous interdiction; EV Nova ambush encounters') },
  { id: 'flare', pay: 1.1, time: 1.15, escorts: 0, rank: 0, text: 'A stellar flare season has begun: shields and sensors will be unreliable.', ref: ref('Stellar flare activity on young and M-dwarf stars (E4 space weather)') },
  { id: 'betrayal', pay: 1.3, time: 1, escorts: 1, rank: 1, text: 'One of the people on the posting is not what they seem.', ref: ref('Double-cross contracts; Star Citizen mission betrayals') },
  { id: 'rival', pay: 1.2, time: 0.9, escorts: 1, rank: 0, text: 'A rival crew is chasing the same prize.', ref: ref('Competing contractors; EVE Online contract competition') },
  { id: 'tight', pay: 1.2, time: 0.7, escorts: 0, rank: 0, text: 'The deadline is tight, with no slack for repairs.', ref: ref('Time-limited contracts') },
  { id: 'law', pay: 1.2, time: 1, escorts: 0, rank: 1, text: 'Customs patrols are searching ships on this route.', ref: ref('Customs scans; Elite Dangerous security patrols') },
  { id: 'damaged', pay: 1.1, time: 1.1, escorts: 0, rank: 0, text: 'The client\'s own equipment is damaged and unreliable.', ref: ref('Degraded equipment hazards') },
  { id: 'decoy', pay: 1.15, time: 1, escorts: 1, rank: 0, text: 'Decoy transponders have been seen in the area.', not: ['scan'], ref: ref('Decoy and spoofed transponders; Star Citizen piracy') },
  { id: 'storm', pay: 1.15, time: 1.2, escorts: 0, rank: 0, text: 'An ion storm is passing through the nearby lanes.', ref: ref('Nebula ion storms (E4 space weather)') },
  { id: 'cheap', pay: 0.85, time: 1.3, escorts: 0, rank: 0, text: 'The client is short of money and the pay is lower, but there is no hurry.', ref: ref('Low-budget clients; EV Nova cheap contracts') },
  { id: 'gunboat', pay: 1.3, time: 1, escorts: 3, rank: 2, text: 'Armed escorts are known to prowl the destination.', not: ['scan'], ref: ref('Defended objectives; Elite Dangerous hostile NPC wings') },
  { id: 'crowd', pay: 1.0, time: 1, escorts: 0, rank: 0, text: 'The posting is crowded with freelancers; you will have to be quick.', ref: ref('Contested mission boards') },
  { id: 'quiet', pay: 1.05, time: 1, escorts: 0, rank: 0, text: 'Keep a low profile: the client wants no fuss.', ref: ref('Discreet contracts') },
  { id: 'mystery', pay: 1.2, time: 1, escorts: 0, rank: 1, text: 'The client\'s story does not quite add up.', ref: ref('Mystery layer hooks (E5)') },
  { id: 'fee', pay: 0.9, time: 1, escorts: 0, rank: 0, text: 'Dock fees are deducted from your pay.', ref: ref('Port charges') },
];

// ---------------------------------------------------------------- twists (revealed on completion)

export interface Twist { id: string; pay: number; rep: number; text: string; ref: Ref; }
export const TWISTS: Twist[] = [
  { id: 'none', pay: 1, rep: 0, text: '', ref: ref('No twist: most jobs are what they say') },
  { id: 'bonus', pay: 1.15, rep: 1, text: '{patron} is pleased: a bonus is added to your pay.', ref: ref('Tips and bonuses') },
  { id: 'skimmed', pay: 0.85, rep: 0, text: '{patron}\'s broker skimmed part of your fee.', ref: ref('Broker fees') },
  { id: 'grateful', pay: 1, rep: 3, text: '{patron} speaks well of you around {fac}.', ref: ref('Reputation word of mouth') },
  { id: 'lied', pay: 1.1, rep: -1, text: 'The cargo was not what {patron} said, but they paid extra for your silence.', ref: ref('Mislabelled cargo') },
  { id: 'rival-paid', pay: 1.25, rep: -2, text: 'A rival of {fac} heard of the job and sweetens the pay, quietly.', ref: ref('Double payments') },
  { id: 'secret', pay: 1, rep: 1, text: '{patron} lets slip a rumour about an old wreck, but you hear nothing useful.', ref: ref('Mystery hooks') },
  { id: 'fake', pay: 0.9, rep: 0, text: 'The ledger {patron} gave you was a decoy; the real one went another way.', ref: ref('Decoy contracts') },
  { id: 'friend', pay: 1.05, rep: 2, text: '{patron} turns out to be an old friend of {fac}.', ref: ref('Familiar faces') },
  { id: 'audit', pay: 0.95, rep: 1, text: 'An audit trims a fee from your pay; the receipt is meticulous.', ref: ref('Auditing') },
  { id: 'tip', pay: 1.1, rep: 0, text: '{patron} slips you a tip for the clean job.', ref: ref('Tips') },
  { id: 'warning', pay: 1, rep: 2, text: '{patron} warns you about trouble on your route home.', ref: ref('Warnings from clients') },
];

// ---------------------------------------------------------------- patrons and text

export const ROLES: Record<string, string[]> = {
  lawful: ['Dockmaster', 'Quartermaster', 'Harbour Clerk', 'Trade Factor', 'Fleet Liaison', 'Customs Agent', 'Station Steward'],
  industry: ['Foreman', 'Smelter Chief', 'Yard Boss', 'Supply Officer'],
  black: ['Fixer', 'Broker', 'Shadow Clerk', 'Quiet Man'],
  neutral: ['Merchant', 'Freight Agent', 'Local Contact', 'Harbour Agent'],
};

export const GRAMMAR: Grammar = {
  opener: ['Listen: ', 'Straight to it: ', 'I will keep this short. ', 'Good timing. ', 'We have a problem. ', 'No small talk: ', 'I need someone reliable. '],
  urgent: ['Time matters.', 'There is no slack in this one.', 'Do not dawdle.', 'Every day counts.', 'It is needed soon.'],
  closer: ['The pay is fair.', 'We remember who helps us.', 'Ask nobody about it.', 'Details are on the manifest.', 'Come back and we will settle up.', 'The contract is honest.'],
  item: ['reliquary', 'lattice core', 'star chart', 'signal key', 'data vault', 'founder\'s log', 'ark seed', 'hull plate', 'beacon core'],
};

// ---------------------------------------------------------------- arcs: 3-10 step chains

export interface ArcTheme {
  id: string; name: string; blurb: string;
  /** Archetypes that may open, continue and close the arc (the last step of a chosen archetype must end at a port). */
  open: string[]; mid: string[]; finale: string[]; ref: Ref;
}
export const ARC_THEMES: ArcTheme[] = [
  { id: 'lost-convoy', name: 'The Lost Convoy', blurb: 'A convoy vanished years ago; its trail runs through half the lanes.', open: ['investigate-signal', 'courier-parcel'], mid: ['survey-and-report', 'spares-run', 'courier-intel', 'bulk-freight'], finale: ['salvage-run', 'recover-stolen-cargo'], ref: ref('The Expanse lost ship plots; mystery trails') },
  { id: 'antecedent-signal', name: 'Antecedent Signal', blurb: 'An old signal points between stars, and each lead names the next.', open: ['investigate-signal', 'survey-and-report'], mid: ['plant-beacon', 'survey-and-report', 'courier-intel', 'relay-tour'], finale: ['relic-recovery', 'black-box-retrieval'], ref: ref('Antecedent network mystery layer (E5); Elite Dangerous Guardian trail') },
  { id: 'dead-archive', name: 'The Dead Archive', blurb: 'A dead civilisation\'s archive was split among a dozen couriers.', open: ['courier-parcel', 'relic-recovery'], mid: ['courier-intel', 'courier-parcel', 'cold-chain', 'courier-intel'], finale: ['relic-recovery'], ref: ref('Dead civilisation archive (E5)') },
  { id: 'rival-house', name: 'A Rival House', blurb: 'One contract leads to another as two houses move against each other.', open: ['courier-intel', 'infiltrate-station'], mid: ['infiltrate-station', 'sabotage-depot', 'courier-intel', 'diplomatic-courier'], finale: ['assassinate-fixer', 'diplomatic-courier'], ref: ref('Faction storyline arcs') },
  { id: 'plague-ship', name: 'Plague Ship', blurb: 'A fever moves between stations; medicine and people must move faster.', open: ['medevac', 'cold-chain'], mid: ['cold-chain', 'medevac', 'fuel-relief', 'evacuation'], finale: ['evacuation', 'rescue-stranded'], ref: ref('Outbreak response arcs') },
  { id: 'border-war', name: 'Border Incident', blurb: 'A skirmish on the border pulls the player in step by step.', open: ['escort-convoy', 'blockade-run'], mid: ['blockade-run', 'escort-convoy', 'diplomatic-courier', 'spares-run'], finale: ['pirate-suppression', 'patrol-sweep', 'assassinate-fixer'], ref: ref('Elite Dangerous BGS conflict arcs') },
  { id: 'prospector-rush', name: 'Prospector Rush', blurb: 'A rich claim brings crews, claim jumpers and a lot of rock.', open: ['prospect-claim', 'survey-body'], mid: ['mine-to-order', 'spares-run', 'survey-and-report', 'bulk-freight'], finale: ['pirate-suppression', 'hunt-the-hunter'], ref: ref('Gold rush arcs; EVE Online mining booms') },
  { id: 'cold-signal', name: 'Signals from the Core', blurb: 'A faint broadcast comes from the galactic core; each relay closer is a job.', open: ['relay-tour', 'investigate-signal'], mid: ['plant-beacon', 'relay-tour', 'survey-and-report', 'map-dark-system'], finale: ['lost-colony-lead', 'map-dark-system'], ref: ref('Signals from the core (E5 mystery layer)') },
];

export const MISSION_DATA_VERSION = 1;
export const ARC_LIMITS = { minSteps: 3, maxSteps: 10, maxActive: 12, lapseDays: 60, chance: 0.14 };
