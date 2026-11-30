// ISL-62 (addendum C1): sensor content. Data only, no sim, no DOM. Validated by validateSensors() below
// (tests/sensors.test.ts, and through the content pack validator).
//
// Model: every in-system object has a signature on five channels. A ship's sensors turn each channel into a passive range and
// an active (ping) range. Range grows with the square root of the signature (radar with the fourth root, two-way 1/r^4).
//   ir        heat: drives, reactors, stars.               passive on every hull. Telescopes lengthen it.
//   emission  radio, transponders, beacons, a ping.         passive on every hull. Signals arrays lengthen it.
//   radar     cross-section: size and shape.                active only (the ping). Radar and the survey scanner lengthen it.
//   mag       ferrous mass: hulls, wrecks, ore.             active, needs a magnetometer.
//   gamma     radiation: reactors, relics, anomalies.        active, needs a gamma-ray spectrometer.

export type Channel = 'ir' | 'emission' | 'radar' | 'mag' | 'gamma';
export const CHANNEL_IDS: readonly Channel[] = ['ir', 'emission', 'radar', 'mag', 'gamma'];

export interface ChannelDef {
  label: string;
  /** Range (gu) a bare hull holds a signature-1 object passively. 0 = no passive sensor without a module. */
  passive: number;
  /** Ping range multiplier of a bare hull. 0 = the ping does not reach this channel without a module. */
  active: number;
  /** Range exponent on the signature (0.5 inverse-square, 0.25 two-way radar). */
  exp: number;
}
export const CHANNELS: Record<Channel, ChannelDef> = {
  ir: { label: 'Infra-red', passive: 4000, active: 0, exp: 0.5 },
  emission: { label: 'Signals', passive: 5000, active: 0, exp: 0.5 },
  radar: { label: 'Radar', passive: 0, active: 1, exp: 0.25 },
  mag: { label: 'Magnetic', passive: 0, active: 0, exp: 0.5 },
  gamma: { label: 'Gamma', passive: 0, active: 0, exp: 0.5 },
};

/** One effect of a fitted sensor module. Arrays are indexed by mark - 1. `gain` multiplies what the channel already has;
 *  `passive` (gu) and `active` (multiplier) are added, which is how a module opens a channel the bare hull lacks. */
export interface SensorEffect { channel: Channel; gain?: number[]; passive?: number[]; active?: number[]; }
export interface SensorModule { fam: string; note: string; effects: SensorEffect[]; }

export const SENSOR_MODULES: SensorModule[] = [
  { fam: 'scanner', note: 'Survey scanner: a sharper return on every ping.', effects: [{ channel: 'radar', gain: [0.1, 0.2, 0.3] }] },
  { fam: 'telescope', note: 'Telescope: reads heat at long range and lets the ping pick out thermal residue.', effects: [{ channel: 'ir', gain: [0.3, 0.5, 0.8], active: [0.3, 0.45, 0.6] }] },
  { fam: 'sar', note: 'Synthetic-aperture radar: long-range ping on anything with a cross-section.', effects: [{ channel: 'radar', gain: [0.25, 0.45, 0.7] }] },
  { fam: 'gamma', note: 'Gamma-ray spectrometer: the ping reads radiation, so reactors, relics and anomalies stand out.', effects: [{ channel: 'gamma', active: [0.6, 0.9, 1.3] }] },
  { fam: 'sigint', note: 'Signals listening array: hears faint emitters at long range.', effects: [{ channel: 'emission', gain: [0.4, 0.8, 1.3] }] },
  { fam: 'magnet', note: 'Magnetometer: the ping finds ferrous hulls and wrecks that radar misses.', effects: [{ channel: 'mag', active: [0.5, 0.8, 1.1] }] },
];

/** Active ping tuning. Ranges are gu; a system is 100,000+ gu across, so one ping from a basic scanner covers a fair part of it. */
export const PING = {
  /** Ping range (gu) per point of scan strength, on a signature-1 radar target. */
  rangePerScan: 30000,
  /** Energy the ping draws (capped at this share of the capacitor). */
  energy: 24, energyShare: 0.6,
  cooldown: 8,
  /** The sweep ring crosses the whole range in this many seconds. */
  sweepSeconds: 2.5,
  /** Own-signature multiplier on IR and radar while the ping rings, fading to 1 over `sigSeconds`. */
  sigBoost: 3, sigSeconds: 14,
  /** Own emission signature (channel `emission`) the ping adds at its peak. */
  emission: 0.35,
};

/** Narrowing. `ratio` is range/distance. At EASY_RATIO and above a contact resolves from one observation. Below it the
 *  distance error is ERR_MAX of the distance at ratio 1, falling linearly to 0 at EASY_RATIO. */
export const NARROW = {
  easyRatio: 1.6, errMax: 0.5,
  /** A contact is resolved once its distance error is under this share of the distance (or `resolveMin` gu). */
  resolveFrac: 0.06, resolveMin: 150,
  /** Largest share of the old error a second observation can leave (at a right angle to the first). */
  triangulate: 0.2,
  /** Passive tracks of moving objects are dropped when they leave range by this share. */
  hysteresis: 1.15,
  /** Anything this close is simply seen: it resolves with no sensor. */
  visual: 700,
  /** A contact already tracked is held passively at this share of its ping reach (closing in sharpens it). */
  hold: 0.4,
};

/** Signature templates, so content and generators agree on scales. Heat, radar, emission, metal, radiation; transponder flag. */
export interface SigDef { heat: number; radar: number; emission: number; metal: number; rad: number; transponder: boolean; }
export const SIGS: Record<string, SigDef> = {
  station: { heat: 4, radar: 9, emission: 6, metal: 6, rad: 0.6, transponder: true },
  field: { heat: 0.04, radar: 2.2, emission: 0, metal: 3, rad: 0, transponder: false },
  derelict_freighter: { heat: 0.04, radar: 1.4, emission: 0, metal: 2.4, rad: 0.15, transponder: false },
  derelict_warship: { heat: 0.05, radar: 1.8, emission: 0, metal: 3, rad: 0.3, transponder: false },
  derelict_probe: { heat: 0.02, radar: 0.5, emission: 0.05, metal: 0.8, rad: 0.5, transponder: false },
  derelict_liner: { heat: 0.04, radar: 2.2, emission: 0, metal: 2.8, rad: 0.15, transponder: false },
  wreck: { heat: 0.08, radar: 0.7, emission: 0, metal: 1.4, rad: 0.1, transponder: false },
  anomaly: { heat: 0.02, radar: 0.3, emission: 0.4, metal: 0, rad: 1.8, transponder: false },
  scansite: { heat: 0.03, radar: 0.6, emission: 0.5, metal: 0.8, rad: 0.2, transponder: false },
  contact_derelict: { heat: 0.04, radar: 1.2, emission: 0, metal: 2, rad: 0.2, transponder: false },
  mission: { heat: 0.04, radar: 1, emission: 0, metal: 1.5, rad: 0.2, transponder: false },
};

/** Marker filters (addendum C1: stations, ships, derelicts, anomalies, resources, mission). */
export const FILTERS = ['stations', 'ships', 'derelicts', 'anomalies', 'resources', 'mission'] as const;
export type FilterId = typeof FILTERS[number];
export const FILTER_LABEL: Record<FilterId, string> = { stations: 'Stations', ships: 'Ships', derelicts: 'Derelicts', anomalies: 'Anomalies', resources: 'Resources', mission: 'Mission' };

/** Smallest a marker may draw (CSS px). Markers never shrink to a pixel, at any zoom. */
export const MARKER_MIN_PX = 22;

/** Content checks. `moduleFams` maps module family id to its marks (each module id is `${fam}${mark}`). */
export function validateSensors(moduleFams: Record<string, number>): string[] {
  const e: string[] = [];
  const seen = new Set<string>();
  for (const m of SENSOR_MODULES) {
    if (seen.has(m.fam)) e.push(`sensors: duplicate module family '${m.fam}'`); seen.add(m.fam);
    const marks = moduleFams[m.fam];
    if (!marks) { e.push(`sensors: '${m.fam}' is not a module family`); continue; }
    if (!m.note) e.push(`sensors: '${m.fam}' has no note`);
    if (!m.effects.length) e.push(`sensors: '${m.fam}' has no effects`);
    for (const f of m.effects) {
      if (!CHANNELS[f.channel]) e.push(`sensors: '${m.fam}' targets unknown channel '${f.channel}'`);
      if (!f.gain && !f.passive && !f.active) e.push(`sensors: '${m.fam}' ${f.channel} effect changes nothing`);
      for (const k of ['gain', 'passive', 'active'] as const) {
        const a = f[k]; if (!a) continue;
        if (a.length !== marks) e.push(`sensors: '${m.fam}' ${f.channel}.${k} has ${a.length} entries for ${marks} marks`);
        a.forEach((v, i) => { if (!(v > 0) || !isFinite(v)) e.push(`sensors: '${m.fam}' ${f.channel}.${k}[${i}] must be positive`); if (i && v < a[i - 1]) e.push(`sensors: '${m.fam}' ${f.channel}.${k} must not fall with the mark`); });
      }
    }
  }
  for (const c of CHANNEL_IDS) {
    const d = CHANNELS[c];
    if (d.exp <= 0 || d.exp > 1 || d.passive < 0 || d.active < 0) e.push(`sensors: channel '${c}' has bad numbers`);
  }
  for (const [k, s] of Object.entries(SIGS)) for (const f of ['heat', 'radar', 'emission', 'metal', 'rad'] as const) if (!(s[f] >= 0)) e.push(`sensors: signature '${k}'.${f} must be >= 0`);
  if (!(NARROW.easyRatio > 1) || !(NARROW.errMax > 0 && NARROW.errMax < 1) || !(NARROW.triangulate > 0 && NARROW.triangulate < 1)) e.push('sensors: bad narrowing numbers');
  if (!(PING.cooldown > 0 && PING.sweepSeconds > 0 && PING.rangePerScan > 0 && PING.sigBoost >= 1)) e.push('sensors: bad ping numbers');
  // Every channel that has a bare passive or active range, or is opened by a module, must be reachable; otherwise its signatures do nothing.
  for (const c of CHANNEL_IDS) {
    const opened = CHANNELS[c].passive > 0 || CHANNELS[c].active > 0 || SENSOR_MODULES.some(m => m.effects.some(f => f.channel === c && (f.passive || f.active)));
    if (!opened) e.push(`sensors: channel '${c}' can never be sensed`);
  }
  return e;
}
