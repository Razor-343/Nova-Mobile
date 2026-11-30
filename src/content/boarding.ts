// Boarding live ships (design 8.2, ISL-59): tuning and encounter text. The rules live in src/sim/game/boarding.ts and
// read only this table, so a mod pack can retune or rewrite boarding without touching code. validateBoarding() in
// content/validateBoarding.ts checks it as part of validatePack (ranges, roles, faction ids, every text key present).
//
// Text placeholders: {ship} the boarded ship's name, {faction} its faction's short name, {n} a count, {cr} credits,
// {pilot} the prize pilot's name. Several variants per key: the encounter seed picks one.

/** The four AI roles a boarded ship can have (sim/game/types.ts AIRole). */
export const BOARD_ROLES = ['trader', 'miner', 'patrol', 'pirate'] as const;
export type BoardRole = typeof BOARD_ROLES[number];

export const BOARD_TEXT_KEYS = [
  'intro', 'introLawful', 'introDefended',
  'storm', 'demand', 'cut', 'leave', 'prisoners', 'release', 'capture', 'salvage', 'adrift',
  'stormWin', 'stormLose', 'surrender', 'defiant', 'neverSurrender', 'cutClean', 'cutHot', 'left',
  'crewTaken', 'crewTakenLawful', 'crewReleased', 'captivesFreed',
  'captured', 'salvaged', 'fenced', 'castAdrift', 'prizeLine',
] as const;
export type BoardTextKey = typeof BOARD_TEXT_KEYS[number];

export interface BoardingTuning {
  /** Boarding strength with no marines aboard (the pilot and the ship's own hands), in marine-equivalents. */
  baseStrength: number;
  /** Below this strength there is nobody left to send through the hatch: storming is refused. */
  minStrength: number;
  /** Clamp range: gu between the two hulls' edges within which the docking clamp can reach. */
  clampRange: number;
  /** Highest relative speed (gu/s) at which the clamp can catch the other hull. */
  clampSpeed: number;
  /** Seconds of sim time from clamp contact to the hatch being cut (the AI responds in this window). */
  clampSeconds: number;
  /** How far (gu, edge to edge) the BOARD prompt starts appearing with a hint, before the clamp can reach. */
  approachRange: number;
  /** Other able hostiles within this range (gu) stop the clamp: you cannot board under fire. */
  underFireRange: number;
  /** Same-side ships within this range (gu) come to the boarded ship's aid. */
  aidRange: number;
  /** Police ships summoned when the victim is lawful and the system's owner keeps the law. */
  policeResponse: number;
  /** Defenders by hull size (index 0..3), before role and crew-zone damage. */
  crewBySize: number[];
  /** Defender multiplier by the ship's role. */
  roleMult: Record<BoardRole, number>;
  /** Contest steepness: P(win) = s^k / (s^k + d^k). */
  exponent: number;
  /** Share of the defenders still fighting when the crew zone is wrecked. */
  crewFloor: number;
  /** Storm won: attackers lost, as a share of the defenders' weight in the fight. */
  winLoss: number;
  /** Storm lost: share of the boarding party lost, and of the defenders lost too. */
  repelLoss: number; repelDefenderLoss: number;
  /** Storm lost: share of the player's max hull lost to the fight in the airlock. */
  repelHull: number;
  /** Surrender: base chance, extra per point of strength ratio above 1, and the defenders' hardening on refusal. */
  surrenderBase: number; surrenderPerRatio: number; defiantMult: number;
  /** Faction id (or 'default') -> resistance subtracted from the surrender chance; 1 or more never surrenders. */
  resolve: Record<string, number>;
  /** Cutting into the hold: share of the cargo taken and the chance (scaled by the defenders' odds) of a hot exit. */
  cutShare: number; cutRisk: number; cutHull: number;
  /** Hold fill, as a share of cargo capacity: [min, max]. */
  holdFill: [number, number];
  /** Chance a pirate ship holds captives, and how many at most. */
  captiveChance: number; captiveMax: number;
  /** Credits per pirate prisoner handed in; per lawful prisoner ransomed. */
  prisonerBounty: number; ransom: number;
  /** Reputation: freeing captives (local lawful faction), releasing a lawful crew (their faction), taking a lawful crew
   * (their faction), capturing or fencing a lawful ship (their faction), capturing a pirate (local lawful faction). */
  freedRep: number; releaseRep: number; kidnapRep: number; seizeRep: number; pirateTakenRep: number;
  /** Salvage value as a share of the ship's value (scaled 0.5..1 by its hull), and the fence's share for a lawful hull. */
  salvageShare: number; fenceShare: number;
  /** Largest hull size a prize crew can bring home into the fleet. */
  captureMaxSize: number;
}

export interface BoardingContent {
  tuning: BoardingTuning;
  text: Record<BoardTextKey, string[]>;
  /** Names a prize pilot may go by (one of the boarded crew who signs on). */
  pilots: string[];
}

export const BOARDING: BoardingContent = {
  tuning: {
    baseStrength: 4, minStrength: 0.5,
    clampRange: 120, clampSpeed: 30, clampSeconds: 2, approachRange: 450, underFireRange: 1500, aidRange: 4000, policeResponse: 2,
    crewBySize: [2, 3, 6, 12],
    roleMult: { trader: 0.6, miner: 0.7, patrol: 1.25, pirate: 1 },
    exponent: 1.5, crewFloor: 0.25,
    winLoss: 0.35, repelLoss: 0.4, repelDefenderLoss: 0.3, repelHull: 0.12,
    surrenderBase: 0.25, surrenderPerRatio: 0.35, defiantMult: 1.15,
    resolve: { default: 0, ashen: 1, redwake: 0.15, hegemony: 0.2 },
    cutShare: 0.4, cutRisk: 0.5, cutHull: 0.06,
    holdFill: [0.25, 0.8],
    captiveChance: 0.35, captiveMax: 4,
    prisonerBounty: 450, ransom: 300,
    freedRep: 4, releaseRep: 2, kidnapRep: -6, seizeRep: -8, pirateTakenRep: 2,
    salvageShare: 0.3, fenceShare: 0.15,
    captureMaxSize: 2,
  },
  text: {
    intro: [
      'The clamp bites and the {ship} shudders against your hull. Her drive is cold. Through the hatch camera you can see the inner door, and somebody moving behind it.',
      'Hull to hull with the {ship}. Her running lights flicker on emergency power and her crew have stopped answering hails.',
    ],
    introLawful: [
      'The {ship} flies {faction} colours. Boarding her is piracy: the {faction} will post a bounty and they will not forget it.',
    ],
    introDefended: [
      'Her crew are armed and waiting. Your sensors count about {n} of them behind the inner door.',
    ],
    storm: ['Cut the hatch and storm her'],
    demand: ['Demand their surrender'],
    cut: ['Cut into the cargo bay and grab what you can'],
    leave: ['Release the clamp and pull away'],
    prisoners: ['Take the crew prisoner'],
    release: ['Put the crew off in the lifeboats'],
    capture: ['Put a prize crew aboard and add her to your fleet'],
    salvage: ['Claim her as salvage'],
    adrift: ['Strip the hold and cast her adrift'],
    stormWin: [
      'The hatch blows inward and your party goes through the smoke. It is short and ugly. The {ship} is yours.',
      'They hold the corridor for a minute, then the bridge. Then they put their hands up. The {ship} is yours.',
    ],
    stormLose: [
      'The defenders were ready. Your party falls back through the hatch under fire and the inner door slams shut again.',
      'A grenade in the airlock ends the attempt. You seal your side and count what it cost.',
    ],
    surrender: [
      'A long silence, then the inner door unlocks. The {ship}\'s crew file out with their hands on their heads.',
      'Their captain asks for terms and takes the ones you give. The {ship} is yours without a shot.',
    ],
    defiant: [
      'The answer is a burst of fire against the hatch. They will not give up, and now they are dug in.',
      'They laugh at you over the open channel and weld the inner door shut.',
    ],
    neverSurrender: [
      'The {faction} do not surrender. The only reply is a prayer, broadcast on every band.',
    ],
    cutClean: [
      'You cut a hole in the cargo bay and haul out what you can reach before anyone comes looking.',
    ],
    cutHot: [
      'You get some cargo out, but the crew find the breach and open fire. You pull away with scorched plating.',
    ],
    left: ['You release the clamp. The {ship} drifts away, still crippled.'],
    crewTaken: [
      'You lock {n} pirates in your hold. The local authorities will pay {cr} for them, no questions asked.',
    ],
    crewTakenLawful: [
      'You take {n} {faction} spacers prisoner. Their families will pay {cr} to have them back, and the {faction} will hear about it.',
    ],
    crewReleased: [
      'You put the crew off in the lifeboats with air for a week and a working beacon.',
    ],
    captivesFreed: [
      'Below decks you find {n} captives chained in the hold. They will be free in the next port, and they will tell everyone who freed them.',
    ],
    captured: [
      '{pilot}, one of her crew, offers to fly her for you rather than walk home. The {ship} joins your fleet.',
    ],
    salvaged: ['You file the salvage claim on the {ship}. A broker pays {cr} and sends a tug.'],
    fenced: ['No honest broker will touch a {faction} hull. A fence takes the {ship} for {cr}.'],
    castAdrift: ['You empty her hold and leave the {ship} turning slowly in the dark.'],
    prizeLine: ['"Better your fleet than a cell. I know how she handles."'],
  },
  pilots: ['Mara Quill', 'Desh Ibarra', 'Tove Ruskin', 'Calla Marr', 'Brannoc Hale', 'Ysolde Fenn', 'Arko Strand', 'Pell Okafor'],
};
