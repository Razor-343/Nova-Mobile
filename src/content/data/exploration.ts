// ISL-60 (design 8.7 exploration depth, 9.3 endgame): content tables. Data only, no sim, no DOM.
// Validated by validateExploration() below (tests/content/exploration.test.ts). Original IP, no external assets.

/** What investigating a contact pays. Every field is optional; ranges are [min, max] and rolled from the contact's own seed. */
export interface Payout {
  data?: [number, number];     // survey data, cr, sold to any cartographer (carto service)
  credits?: [number, number];
  relics?: [number, number];   // tonnes of precursor relics, cut to what the hold can carry
  hull?: number;               // fraction of max hull lost (0..0.5)
  fuel?: [number, number];
  days?: number;               // days spent
  reveal?: number;             // jumps around this system whose contacts the find reveals (a ghost signal's trail)
}

export type ContactKind = 'anomaly' | 'derelict' | 'scansite';

export interface ContactDef {
  id: string; kind: ContactKind; name: string;
  /** What the scanner shows before the player commits. */
  blurb: string;
  /** The short unique event, shown after investigating. */
  text: string;
  /** Scan strength needed to pick it up (1 = a basic Survey Scanner). */
  scan: number;
  /** Relative frequency among contacts of its kind. */
  weight: number;
  pay: Payout;
  /** Discovery-log entry the find unlocks (the exploration codex). Anomalies only. */
  log?: { title: string; text: string };
}

export const CONTACTS: ContactDef[] = [
  // ---- anomalies: rare, unique events with a log payoff
  { id: 'a_probe', kind: 'anomaly', name: 'Drifting precursor probe', scan: 2, weight: 3,
    blurb: 'A slow, cold object on a dead-straight course, far older than the system it is crossing.',
    text: 'You match velocity and the probe wakes: a ring of pale light, a single tone, then a stream of coordinates your scanner files without being asked. It has been flying one line for longer than there have been people. You leave it flying.',
    pay: { data: [1400, 2200], relics: [1, 2], days: 1 },
    log: { title: 'Precursor probe', text: 'An Antecedent survey probe, still on station-keeping heading. Every one found carries the same coordinate set, and every set ends at the gate.' } },
  { id: 'a_lens', kind: 'anomaly', name: 'Gravity lens', scan: 1, weight: 4,
    blurb: 'Starlight bends around nothing at all. Something heavy and invisible is sitting in the lane.',
    text: 'The lens throws the whole sky into a ring. Your scanner reads far beyond its rating through it, and you spend a quiet day recording what no instrument of yours could reach without it.',
    pay: { data: [900, 1500], days: 1 },
    log: { title: 'Gravity lens', text: 'A compact dark mass that magnifies what lies behind it. Cartographers prize the plates; navigators plot around it.' } },
  { id: 'a_ghost', kind: 'anomaly', name: 'Ghost signal', scan: 2, weight: 3,
    blurb: 'A repeating transmission with no transmitter. It was sent from here, and it was sent again, and again.',
    text: 'The signal is a lighthouse call in a protocol nobody uses. Decoded, it is a map of the neighbouring systems, a beacon trail left for a ship that never came. You file the trail.',
    pay: { data: [700, 1200], reveal: 2 },
    log: { title: 'Ghost signal', text: 'A looping beacon with no source. The trail it carries has led more than one survey to places nobody had charted.' } },
  { id: 'a_rift', kind: 'anomaly', name: 'Spatial rift', scan: 3, weight: 2,
    blurb: 'A seam in the dark. Instruments disagree about how large it is, and about whether it is closing.',
    text: 'You skim the lip of the rift and the hull sings. Readings pour in that cannot be right and are. Then the seam shivers and you are thrown clear, burned and richer.',
    pay: { data: [2200, 3400], hull: 0.18, fuel: [2, 5], days: 1 },
    log: { title: 'Spatial rift', text: 'A tear in local space. Dangerous to close on, impossible to forget. Nobody has yet found one in the same place twice.' } },
  // ---- drifting derelicts: salvage with a risk
  { id: 'd_hauler', kind: 'derelict', name: 'Dead hauler', scan: 1, weight: 5,
    blurb: 'A cold freighter, running lights dark, hold doors ajar.',
    text: 'The crew left in a hurry. The manifest is still in the cabinet, and so is most of the cargo.',
    pay: { credits: [300, 800], data: [120, 260], days: 1 } },
  { id: 'd_warship', kind: 'derelict', name: 'Gutted warship', scan: 2, weight: 3,
    blurb: 'A cruiser hull with its guns torn out, drifting with a slow roll.',
    text: 'Somebody stripped her for parts and left the vault. Her magazine cooks off as you cut your way out.',
    pay: { credits: [900, 1800], hull: 0.1, days: 1 } },
  { id: 'd_cache', kind: 'derelict', name: 'Smuggler cache', scan: 2, weight: 3,
    blurb: 'A hidden beacon on a rock that is not on any chart.',
    text: 'A cargo pod chained to an asteroid, the chain still bright. Whoever left it did not come back for it.',
    pay: { credits: [500, 1200], relics: [1, 1], days: 1 } },
  // ---- scan sites: survey data lying about for the first scanner to read it
  { id: 's_beacon', kind: 'scansite', name: 'Survey beacon', scan: 1, weight: 5,
    blurb: 'An old cartographer buoy, still broadcasting its last log.',
    text: 'The buoy dumps its memory to you without a word. Years of someone else\'s readings.',
    pay: { data: [260, 520] } },
  { id: 's_array', kind: 'scansite', name: 'Derelict sensor array', scan: 2, weight: 3,
    blurb: 'A mast of dead dishes, aimed at somewhere else.',
    text: 'Half the dishes still turn. You read off their archive before the power gives out.',
    pay: { data: [600, 1000], days: 1 } },
  { id: 's_vault', kind: 'scansite', name: 'Buried data vault', scan: 3, weight: 2,
    blurb: 'A sealed container under regolith, ringing with a signal your scanner can barely resolve.',
    text: 'Eight metres down, a data vault older than the nearest colony. Its keys are long gone, but a strong scanner does not need them.',
    pay: { data: [1500, 2400], days: 1 } },
];

/** Cartographers pay by firsts (design 8.7): multipliers and bonuses on the survey value of a first scan. */
export const FIRSTS = {
  body: 0.5,          // extra fraction of the scan's data value on the first scan of a body
  systemFirst: 250,   // flat cr for the first body ever surveyed in a system
  systemComplete: 800,// flat cr when the last scannable body in a system is surveyed
};

export const PROBE = {
  cost: 60,           // cr per probe launched
  jumps: 2,           // reach, in jumps from the current system
  boost: 1,           // a probe reads this much further than the ship's scanner
};

/** Chance a system holds a given number of contacts, before the frontier bonus. Index = count. */
export const CONTACT_COUNT_WEIGHTS = [4, 4, 2, 1];
/** Anomaly kinds only turn up in this share of the contact rolls (rare). */
export const ANOMALY_SHARE = 0.18;

/** Void storms in the precursor gate region (Act III hazard): drain shields while the player is in the system. */
export const VOID_STORM = {
  chance: 0.4,         // of days, per system, seeded
  drainPerSecond: 0.06,// fraction of max shields per second at full intensity
  minShield: 0,        // the storm never touches hull
};

// ---------------------------------------------------------------- endgame (9.3)

export interface StrongholdDef {
  id: string; name: string; boss: string; bossName: string; escorts: string; escortCount: number;
  /** Rank needed to see it on the board. */
  rank: number;
  reward: { credits: number; relics: number; xp: number; trophy: string };
  text: string;
}
/** Ashen Court strongholds. Three come up each week (a seeded rotation, no server). */
export const STRONGHOLDS: StrongholdDef[] = [
  { id: 'sh_ossuary', name: 'The Ossuary', boss: 'mourner', bossName: 'Last Rite', escorts: 'revenant', escortCount: 3, rank: 8,
    reward: { credits: 60000, relics: 3, xp: 400, trophy: 'Ossuary Standard' },
    text: 'A dead yard where the Court lays its cruisers down to wait. One of them is not waiting.' },
  { id: 'sh_vigil', name: 'The Long Vigil', boss: 'pallbearer', bossName: 'Chief Mourner', escorts: 'mourner', escortCount: 1, rank: 12,
    reward: { credits: 150000, relics: 5, xp: 900, trophy: 'Vigil Lantern' },
    text: 'A dreadnought that has not moved in forty years, and a cruiser to keep the candle lit.' },
  { id: 'sh_silence', name: 'The Quiet Throne', boss: 'pallbearer', bossName: 'Voice of Silence', escorts: 'revenant', escortCount: 5, rank: 15,
    reward: { credits: 280000, relics: 8, xp: 1800, trophy: 'Silence Crown' },
    text: 'The Court\'s oldest seat. Nothing is broadcast from it. Everything near it dies without a word.' },
];
export const STRONGHOLDS_PER_WEEK = 3;
export const STRONGHOLD_REPEAT_PAY = 0.4; // fraction of the credit reward on a repeat clear of the same stronghold

export interface GoalDef {
  id: string; title: string; text: string;
  /** What is counted: codex entries unlocked, hulls flown, systems visited. */
  kind: 'codex' | 'hulls' | 'systems';
  /** Share (0..1) of the total for 'codex' and 'systems', or a count for 'hulls'. */
  need: number;
  credits: number; title_: string;
}
/**
 * Campaign codex entries only one branch can grant: the patron route missions (Concord, Hegemony, Combine, Freehold) and
 * the endings that reveal the Lee (open and faction, not seal). Collection goals skip them so every route can finish.
 */
export const CODEX_ROUTE_ONLY: string[] = [
  'p_hale', 'pl_halden_hall', 'p_tamsin', 'pl_vantar_muster', 'pl_ostrava_exchange', 'p_wick',
  'p_sorrel', 'pl_dark_lane', 'p_brannock', 'p_odo', 'pre_lee', 'pl_lee',
];
export const GOALS: GoalDef[] = [
  { id: 'g_codex_half', kind: 'codex', need: 0.5, title: 'Reader', text: 'Unlock half of the codex.', credits: 15000, title_: 'Reader' },
  { id: 'g_codex_all', kind: 'codex', need: 1, title: 'Archivist', text: 'Unlock every codex entry a single route can reach.', credits: 120000, title_: 'Archivist' },
  { id: 'g_hulls_10', kind: 'hulls', need: 10, title: 'Test Pilot', text: 'Fly ten different hulls.', credits: 20000, title_: 'Test Pilot' },
  { id: 'g_hulls_30', kind: 'hulls', need: 30, title: 'Fleet Veteran', text: 'Fly thirty different hulls.', credits: 70000, title_: 'Fleet Veteran' },
  { id: 'g_hulls_all', kind: 'hulls', need: 9999, title: 'Master of Hulls', text: 'Fly every hull in the sector.', credits: 400000, title_: 'Master of Hulls' },
  { id: 'g_sys_half', kind: 'systems', need: 0.5, title: 'Wayfarer', text: 'Visit half of the systems.', credits: 20000, title_: 'Wayfarer' },
  { id: 'g_sys_all', kind: 'systems', need: 1, title: 'Cartographer Royal', text: 'Visit every system.', credits: 150000, title_: 'Cartographer Royal' },
];

/** Problems with the tables above, as strings; empty when valid. `hulls` and `factions` are the ids the pack defines. */
export function validateExploration(hulls: readonly string[], factions: readonly string[]): string[] {
  const errs: string[] = []; const ids = new Set<string>();
  const range = (r: [number, number] | undefined, where: string) => { if (r && !(r.length === 2 && r[0] >= 0 && r[1] >= r[0])) errs.push(`${where}: bad range`); };
  for (const c of CONTACTS) {
    if (ids.has(c.id)) errs.push(`duplicate id ${c.id}`); ids.add(c.id);
    if (c.scan < 1 || c.scan > 3) errs.push(`${c.id}: scan must be 1..3`);
    if (!(c.weight > 0)) errs.push(`${c.id}: weight must be positive`);
    if (!c.name || !c.blurb || !c.text) errs.push(`${c.id}: empty text`);
    if (c.kind === 'anomaly' && !c.log) errs.push(`${c.id}: anomaly needs a log entry`);
    if (c.pay.hull !== undefined && (c.pay.hull < 0 || c.pay.hull > 0.5)) errs.push(`${c.id}: hull loss out of 0..0.5`);
    if (c.pay.reveal !== undefined && (c.pay.reveal < 1 || c.pay.reveal > 3)) errs.push(`${c.id}: reveal out of 1..3`);
    for (const k of ['data', 'credits', 'relics', 'fuel'] as const) range(c.pay[k], `${c.id}.${k}`);
    if (!c.pay.data && !c.pay.credits && !c.pay.relics && !c.pay.reveal) errs.push(`${c.id}: pays nothing`);
  }
  for (const k of ['anomaly', 'derelict', 'scansite'] as const) if (!CONTACTS.some(c => c.kind === k)) errs.push(`no ${k} contacts`);
  const sh = new Set<string>();
  for (const s of STRONGHOLDS) {
    if (sh.has(s.id)) errs.push(`duplicate stronghold ${s.id}`); sh.add(s.id);
    if (!hulls.includes(s.boss)) errs.push(`${s.id}: unknown boss hull ${s.boss}`);
    if (!hulls.includes(s.escorts)) errs.push(`${s.id}: unknown escort hull ${s.escorts}`);
    if (s.escortCount < 0 || s.escortCount > 8) errs.push(`${s.id}: escort count out of 0..8`);
    if (s.rank < 1 || s.rank > 20) errs.push(`${s.id}: rank out of 1..20`);
  }
  if (!factions.includes('ashen')) errs.push('Ashen Court faction missing');
  if (STRONGHOLDS.length < STRONGHOLDS_PER_WEEK) errs.push('fewer strongholds than the weekly rotation shows');
  const gids = new Set<string>();
  for (const g of GOALS) {
    if (gids.has(g.id)) errs.push(`duplicate goal ${g.id}`); gids.add(g.id);
    if (g.kind !== 'hulls' && (g.need <= 0 || g.need > 1)) errs.push(`${g.id}: share out of 0..1`);
  }
  return errs;
}
