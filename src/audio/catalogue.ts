// The sound catalogue (ISL-31, design 5.2) as data: id, category, synth recipe, priority, concurrency cap, variations.
// Every entry is synthesised procedurally by synth.ts; there are no audio files. Edit the data, not the engine.
import type { Layer, Recipe } from './synth';

export type Category = 'ship' | 'weapons' | 'impacts' | 'explosions' | 'mining' | 'world' | 'ui' | 'expedition';
export const CATEGORIES: readonly Category[] = ['ship', 'weapons', 'impacts', 'explosions', 'mining', 'world', 'ui', 'expedition'];
export type BusName = 'sfx' | 'ui' | 'ambience';

export interface SoundDef {
  id: string; cat: Category; recipe: Recipe;
  /** 0..10; higher survives voice stealing. */
  pri: number;
  /** Max simultaneous voices of this sound. */
  max: number;
  /** Pitch/noise variations pre-rendered on demand. */
  vars: number;
  /** Loudness 0..1 applied on the bus (the buffer itself is peak-normalised). */
  vol: number;
  bus: BusName;
  /** Panned/attenuated by world position when a position is given. */
  spatial: boolean;
}

const SOUNDS: SoundDef[] = [];
type Opt = Partial<Pick<SoundDef, 'pri' | 'max' | 'vars' | 'vol' | 'bus' | 'spatial'>>;
function add(id: string, cat: Category, dur: number, layers: Layer[], o: Opt = {}, loop = false): void {
  SOUNDS.push({ id, cat, recipe: { dur, layers, loop }, pri: o.pri ?? 5, max: o.max ?? 4, vars: o.vars ?? 2, vol: o.vol ?? 0.7, bus: o.bus ?? (cat === 'ui' || cat === 'expedition' ? 'ui' : cat === 'world' ? 'ambience' : 'sfx'), spatial: o.spatial ?? false });
}
/** Three tonal variants (a, b, c) of one sound family. k scales pitch, length and brightness. */
function fam3(prefix: string, cat: Category, make: (k: { p: number; d: number; b: number }) => [number, Layer[]], o: Opt = {}): void {
  const ks = [{ p: 1, d: 1, b: 1 }, { p: 0.8, d: 1.2, b: 0.75 }, { p: 1.3, d: 0.85, b: 1.3 }];
  ks.forEach((k, i) => { const [dur, layers] = make(k); add(`${prefix}_${'abc'[i]}`, cat, dur, layers, o); });
}
const noise = (g: number, dec: number, f: Layer['flt'], more: Partial<Layer> = {}): Layer => ({ w: 'noise', g, dec, flt: f, ...more });
const tone = (w: Layer['w'], f: Layer['f'], g: number, dec: number, more: Partial<Layer> = {}): Layer => ({ w, f, g, dec, ...more });
const note = (f: number, at: number, dec = 0.25, g = 0.6, w: Layer['w'] = 'sine'): Layer => ({ w, f, g, dec, delay: at, len: dec * 5 });

// ------------------------------------------------------------------ ship (22)
for (const [id, f, g, lp] of [['engine_s', 95, 1, 700], ['engine_m', 62, 1, 520], ['engine_l', 38, 1, 360]] as const)
  add(`ship_${id}_loop`, 'ship', 1.6, [tone('saw', f, 0.5, 0, { flt: { t: 'lp', f: lp, q: 1.2 }, am: [7, 0.25] }), noise(0.5 * g, 0, { t: 'lp', f: lp * 0.8 }), tone('sine', f / 2, 0.7, 0)], { pri: 6, max: 1, vars: 1, vol: 0.5, spatial: true }, true);
add('ship_thrust_burst', 'ship', 0.45, [noise(1, 0.14, { t: 'bp', f: [900, 300], q: 0.8 }), tone('sine', [90, 55], 0.6, 0.15)], { max: 2, vars: 3, vol: 0.5, spatial: true });
add('ship_cruise_spool_up', 'ship', 2.2, [tone('saw', [60, 520], 0.5, 0, { att: 1.8, flt: { t: 'lp', f: [200, 3000], q: 2 } }), noise(0.5, 0, { t: 'bp', f: [200, 2500], q: 1.5 }, { att: 1.8 })], { pri: 6, max: 1, vol: 0.55 });
add('ship_cruise_loop', 'ship', 1.4, [tone('saw', 150, 0.4, 0, { flt: { t: 'lp', f: 1100, q: 3 }, vib: [5, 0.3] }), noise(0.6, 0, { t: 'bp', f: 1800, q: 1.4 }), tone('sine', 75, 0.6, 0)], { pri: 6, max: 1, vars: 1, vol: 0.5 }, true);
add('ship_cruise_spool_down', 'ship', 1.4, [tone('saw', [520, 55], 0.5, 0.5, { flt: { t: 'lp', f: [3000, 200], q: 2 } }), noise(0.5, 0.35, { t: 'bp', f: [2500, 200], q: 1.2 })], { pri: 6, max: 1, vol: 0.55 });
add('ship_afterburner', 'ship', 1.2, [noise(1, 0, { t: 'lp', f: 2200 }, { att: 0.06, am: [11, 0.3] }), tone('saw', 70, 0.4, 0, { drive: 0.5 })], { pri: 5, max: 1, vars: 1, vol: 0.55, spatial: true }, true);
add('ship_jump_charge', 'ship', 3.0, [tone('sine', [80, 1400], 0.6, 0, { att: 2.6 }), tone('saw', [40, 700], 0.3, 0, { att: 2.6, flt: { t: 'lp', f: [200, 4000] } }), tone('sine', [160, 2800], 0.25, 0, { att: 2.6, am: [14, 0.6] })], { pri: 8, max: 1, vars: 1, vol: 0.6 });
add('ship_jump', 'ship', 1.4, [noise(1, 0.3, { t: 'hp', f: [300, 5000] }), tone('sine', [2400, 60], 0.8, 0.25), tone('saw', [1200, 30], 0.4, 0.3, { drive: 0.4 })], { pri: 9, max: 1, vars: 1, vol: 0.7 });
add('ship_jump_arrive', 'ship', 1.8, [noise(0.8, 0.5, { t: 'bp', f: [4000, 200], q: 0.7 }), tone('sine', [60, 180], 0.5, 0.7), tone('sine', [900, 450], 0.35, 0.5, { vib: [6, 0.2] })], { pri: 9, max: 1, vars: 1, vol: 0.6 });
add('ship_dock_clamp', 'ship', 0.7, [tone('sine', 70, 0.9, 0.08), noise(0.8, 0.03, { t: 'bp', f: 1800, q: 2 }), tone('square', 420, 0.3, 0.02, { delay: 0.28, len: 0.1 }), tone('sine', 55, 0.8, 0.1, { delay: 0.3 })], { pri: 7, max: 1, vol: 0.7 });
add('ship_undock', 'ship', 0.8, [tone('sine', 60, 0.7, 0.1, { delay: 0.05 }), noise(0.7, 0.05, { t: 'bp', f: 1300, q: 2 }), noise(0.6, 0.2, { t: 'bp', f: [400, 1400], q: 1 }, { delay: 0.3 })], { pri: 6, max: 1, vol: 0.65 });
add('ship_landing_gear', 'ship', 1.1, [tone('saw', [180, 120], 0.35, 0, { len: 0.7, flt: { t: 'lp', f: 600, q: 2 }, am: [22, 0.8] }), tone('sine', 80, 0.9, 0.06, { delay: 0.75 }), noise(0.5, 0.04, { t: 'bp', f: 1500, q: 3 }, { delay: 0.75 })], { pri: 5, max: 1, vol: 0.6 });
add('ship_hull_creak', 'ship', 1.1, [tone('saw', [140, 90], 0.5, 0, { vib: [9, 1.2], flt: { t: 'bp', f: [400, 250], q: 6 }, att: 0.15, len: 1.0 }), noise(0.25, 0, { t: 'bp', f: 700, q: 8 }, { att: 0.2, am: [30, 0.9], len: 0.8 })], { pri: 3, max: 1, vars: 3, vol: 0.5 });
add('ship_alarm_hull', 'ship', 1.0, [tone('square', 880, 0.6, 0.12, { delay: 0, len: 0.4, flt: { t: 'lp', f: 2500 } }), tone('square', 660, 0.6, 0.12, { delay: 0.5, len: 0.4, flt: { t: 'lp', f: 2500 } })], { pri: 9, max: 1, vars: 1, vol: 0.55 });
add('ship_alarm_fuel', 'ship', 1.2, [tone('tri', 520, 0.7, 0.15, { len: 0.3 }), tone('tri', 520, 0.7, 0.15, { delay: 0.2, len: 0.3 }), tone('tri', 390, 0.7, 0.2, { delay: 0.6, len: 0.5 })], { pri: 8, max: 1, vars: 1, vol: 0.5 });
add('ship_alarm_energy', 'ship', 0.8, [tone('sine', [700, 350], 0.7, 0.2, { len: 0.7 }), tone('sine', [1400, 700], 0.3, 0.2, { len: 0.7 })], { pri: 6, max: 1, vars: 1, vol: 0.45 });
add('ship_rcs_puff', 'ship', 0.25, [noise(1, 0.05, { t: 'hp', f: 1800 })], { pri: 2, max: 3, vars: 4, vol: 0.3, spatial: true });
add('ship_fuel_scoop', 'ship', 1.6, [noise(0.8, 0, { t: 'bp', f: [600, 1200], q: 1 }, { att: 0.3 }), tone('sine', [110, 140], 0.5, 0, { vib: [3, 0.4] })], { pri: 4, max: 1, vars: 1, vol: 0.45 }, true);
add('ship_refuel', 'ship', 1.2, [tone('sine', [200, 500], 0.4, 0.5, { att: 0.2 }), noise(0.5, 0.4, { t: 'bp', f: 900, q: 1.5 }), tone('sine', 880, 0.4, 0.1, { delay: 0.9, len: 0.3 })], { pri: 4, max: 1, vars: 1, vol: 0.5 });
add('ship_cargo_hatch', 'ship', 0.6, [tone('saw', [90, 140], 0.4, 0, { len: 0.35, flt: { t: 'lp', f: 500 } }), tone('sine', 60, 0.8, 0.07, { delay: 0.38 })], { pri: 3, max: 1, vol: 0.5 });
add('ship_systems_online', 'ship', 1.0, [note(330, 0, 0.12), note(495, 0.12, 0.12), note(660, 0.24, 0.3)], { pri: 4, max: 1, vars: 1, vol: 0.45 });
add('ship_systems_offline', 'ship', 0.9, [note(660, 0, 0.12), note(495, 0.12, 0.12), note(330, 0.24, 0.3)], { pri: 4, max: 1, vars: 1, vol: 0.45 });

// ------------------------------------------------------------------ weapons (10 families x 3 variants = 30, plus 12)
fam3('wpn_pulse', 'weapons', k => [0.22 * k.d, [tone('sine', [1500 * k.p, 260 * k.p], 0.9, 0.06), tone('square', [900 * k.p, 200 * k.p], 0.25, 0.05, { flt: { t: 'lp', f: 2800 * k.b } }), noise(0.35, 0.01, { t: 'hp', f: 3000 })]], { pri: 3, max: 4, spatial: true, vol: 0.5 });
fam3('wpn_auto', 'weapons', k => [0.12 * k.d, [noise(1, 0.025, { t: 'bp', f: 2200 * k.b, q: 1.3 }), tone('square', [190 * k.p, 80 * k.p], 0.6, 0.03), tone('sine', 70, 0.5, 0.04)]], { pri: 3, max: 5, spatial: true, vol: 0.45 });
fam3('wpn_pdc', 'weapons', k => [0.1 * k.d, [noise(1, 0.02, { t: 'bp', f: 3200 * k.b, q: 1 }, { am: [180, 0.6] }), tone('saw', 120 * k.p, 0.4, 0.025, { drive: 0.5 })]], { pri: 2, max: 5, spatial: true, vol: 0.4 });
fam3('wpn_ion', 'weapons', k => [0.4 * k.d, [tone('sine', [2600 * k.p, 300 * k.p], 0.8, 0.12, { fm: [2.01, 3] }), tone('tri', [1300 * k.p, 150 * k.p], 0.4, 0.15), noise(0.25, 0.04, { t: 'hp', f: 4000 })]], { pri: 3, max: 4, spatial: true, vol: 0.5 });
fam3('wpn_plasma', 'weapons', k => [0.5 * k.d, [tone('saw', [420 * k.p, 70 * k.p], 0.7, 0.18, { flt: { t: 'lp', f: [3000 * k.b, 300], q: 2 }, drive: 0.5 }), noise(0.5, 0.1, { t: 'lp', f: 1500 }), tone('sine', [140, 50], 0.8, 0.2)]], { pri: 4, max: 3, spatial: true, vol: 0.55 });
fam3('wpn_rail', 'weapons', k => [0.8 * k.d, [noise(1, 0.012, { t: 'hp', f: 1500 }), tone('sine', [3200 * k.p, 120 * k.p], 0.6, 0.05), tone('sine', 55 * k.p, 1, 0.22), noise(0.4, 0.3, { t: 'lp', f: 600 }, { delay: 0.02 })]], { pri: 6, max: 2, spatial: true, vol: 0.75 });
fam3('wpn_coil', 'weapons', k => [0.5 * k.d, [tone('sine', 62 * k.p, 1, 0.12), tone('sine', [1800 * k.p, 700 * k.p], 0.5, 0.08, { fm: [3.5, 2] }), noise(0.5, 0.03, { t: 'bp', f: 2500, q: 2 })]], { pri: 5, max: 2, spatial: true, vol: 0.65 });
fam3('wpn_rocket', 'weapons', k => [0.7 * k.d, [noise(1, 0.25, { t: 'bp', f: [500 * k.b, 2600 * k.b], q: 0.7 }, { att: 0.04 }), tone('sine', [200, 60], 0.7, 0.15)]], { pri: 5, max: 3, spatial: true, vol: 0.6 });
fam3('wpn_missile', 'weapons', k => [1.0 * k.d, [noise(0.9, 0.35, { t: 'bp', f: [350, 3200 * k.b], q: 0.6 }, { att: 0.1 }), tone('saw', [90 * k.p, 160 * k.p], 0.4, 0.4, { flt: { t: 'lp', f: 900 } }), tone('square', 1100 * k.p, 0.2, 0.01, { len: 0.03 })]], { pri: 6, max: 3, spatial: true, vol: 0.65 });
fam3('wpn_torpedo', 'weapons', k => [1.5 * k.d, [tone('sine', [70 * k.p, 38 * k.p], 1, 0.5), noise(0.8, 0.5, { t: 'lp', f: [900, 200 * k.b], q: 0.8 }, { att: 0.15 }), tone('saw', [60, 45], 0.4, 0.6, { flt: { t: 'lp', f: 400 } })]], { pri: 7, max: 2, spatial: true, vol: 0.75 });
add('wpn_rail_charge', 'weapons', 1.1, [tone('sine', [200, 3400], 0.6, 0, { att: 1.0, am: [18, 0.4] }), tone('saw', [100, 1700], 0.3, 0, { att: 1.0, flt: { t: 'lp', f: [300, 5000] } })], { pri: 6, max: 1, vars: 1, spatial: true, vol: 0.55 });
add('wpn_beam_start', 'weapons', 0.35, [tone('sine', [300, 1800], 0.7, 0.08), noise(0.3, 0.05, { t: 'hp', f: 3500 })], { pri: 5, max: 2, vars: 2, spatial: true, vol: 0.5 });
add('wpn_beam_loop', 'weapons', 1.0, [tone('saw', 180, 0.5, 0, { flt: { t: 'lp', f: 1600, q: 3 }, am: [53, 0.4] }), tone('sine', 900, 0.4, 0, { fm: [2, 1.5] }), noise(0.15, 0, { t: 'hp', f: 3000 })], { pri: 4, max: 2, vars: 1, spatial: true, vol: 0.45 }, true);
add('wpn_beam_stop', 'weapons', 0.35, [tone('sine', [1500, 200], 0.7, 0.09), noise(0.3, 0.06, { t: 'hp', f: 2500 })], { pri: 4, max: 2, vars: 2, spatial: true, vol: 0.45 });
add('wpn_mining_beam_loop', 'weapons', 1.0, [tone('saw', 260, 0.5, 0, { flt: { t: 'lp', f: 2000, q: 2 }, am: [37, 0.5] }), tone('square', 130, 0.3, 0, { am: [9, 0.6], flt: { t: 'lp', f: 900 } }), noise(0.25, 0, { t: 'bp', f: 2600, q: 2 })], { pri: 4, max: 1, vars: 1, vol: 0.45 }, true);
add('wpn_turret_servo', 'weapons', 0.4, [tone('saw', [220, 330], 0.3, 0, { len: 0.3, flt: { t: 'lp', f: 900 }, am: [40, 0.7] })], { pri: 1, max: 2, vars: 3, spatial: true, vol: 0.25 });
add('wpn_empty_click', 'weapons', 0.12, [tone('square', 1300, 0.6, 0.008), noise(0.5, 0.006, { t: 'bp', f: 3000, q: 3 })], { pri: 5, max: 1, vars: 2, vol: 0.5 });
add('wpn_reload', 'weapons', 0.5, [tone('square', 520, 0.4, 0.015), tone('square', 780, 0.4, 0.015, { delay: 0.14 }), noise(0.6, 0.03, { t: 'bp', f: 1700, q: 3 }, { delay: 0.3 })], { pri: 2, max: 1, vars: 1, vol: 0.4 });
add('wpn_missile_arm', 'weapons', 0.3, [tone('sine', 1500, 0.6, 0.04), tone('sine', 2000, 0.6, 0.05, { delay: 0.1 })], { pri: 3, max: 2, vars: 1, vol: 0.3 });
add('wpn_pd_burst', 'weapons', 0.5, [noise(1, 0.05, { t: 'bp', f: 3000, q: 1 }, { am: [60, 0.9], len: 0.4 }), tone('saw', 140, 0.4, 0.1)], { pri: 3, max: 3, spatial: true, vars: 3, vol: 0.4 });
add('wpn_missile_intercepted', 'weapons', 0.5, [noise(1, 0.08, { t: 'bp', f: 2000, q: 0.6 }), tone('sine', [900, 100], 0.7, 0.1)], { pri: 4, max: 2, spatial: true, vars: 2, vol: 0.55 });

// ------------------------------------------------------------------ impacts (14)
fam3('imp_shield_hit', 'impacts', k => [0.4 * k.d, [tone('sine', [1900 * k.p, 600 * k.p], 0.7, 0.1, { fm: [1.5, 2] }), noise(0.3, 0.05, { t: 'hp', f: 4000 }), tone('sine', [700, 350], 0.3, 0.18, { delay: 0.02 })]], { pri: 3, max: 4, spatial: true, vol: 0.5 });
fam3('imp_armour_hit', 'impacts', k => [0.35 * k.d, [tone('sine', 150 * k.p, 0.9, 0.06), noise(0.8, 0.04, { t: 'bp', f: 1400 * k.b, q: 1.5 }), tone('tri', [900 * k.p, 400], 0.3, 0.05)]], { pri: 4, max: 4, spatial: true, vol: 0.55 });
fam3('imp_hull_hit', 'impacts', k => [0.5 * k.d, [tone('sine', [120 * k.p, 50], 1, 0.12), noise(0.7, 0.1, { t: 'lp', f: 1200 * k.b }), noise(0.4, 0.03, { t: 'hp', f: 2500 }), tone('saw', [200, 80], 0.3, 0.08, { drive: 0.8 })]], { pri: 5, max: 3, spatial: true, vol: 0.65 });
add('imp_critical', 'impacts', 0.8, [tone('sine', [90, 35], 1, 0.25), noise(0.9, 0.15, { t: 'lp', f: 1800, q: 1 }), tone('square', [1200, 300], 0.35, 0.05, { drive: 0.6 }), noise(0.4, 0.2, { t: 'bp', f: 3000, q: 4 }, { delay: 0.06 })], { pri: 7, max: 2, spatial: true, vol: 0.75 });
add('imp_shield_down', 'impacts', 1.0, [tone('sine', [1400, 90], 0.8, 0.3, { fm: [1.4, 3] }), noise(0.5, 0.25, { t: 'bp', f: [3500, 300], q: 0.8 }), tone('sine', 55, 0.8, 0.3, { delay: 0.08 })], { pri: 8, max: 1, spatial: true, vol: 0.75 });
add('imp_shield_restored', 'impacts', 1.0, [tone('sine', [200, 1100], 0.5, 0.35, { att: 0.2, fm: [2, 1.5] }), note(880, 0.4, 0.25, 0.4), note(1320, 0.5, 0.35, 0.4)], { pri: 6, max: 1, spatial: true, vol: 0.55 });
add('imp_ricochet', 'impacts', 0.45, [tone('sine', [3200, 1800], 0.5, 0.15, { vib: [30, 2] }), noise(0.4, 0.03, { t: 'hp', f: 5000 })], { pri: 2, max: 3, spatial: true, vars: 4, vol: 0.4 });
add('imp_debris_ping', 'impacts', 0.3, [tone('sine', 2400, 0.5, 0.03), tone('sine', 3700, 0.3, 0.02, { delay: 0.01 })], { pri: 1, max: 4, spatial: true, vars: 4, vol: 0.3 });
add('imp_collision', 'impacts', 0.7, [tone('sine', [100, 40], 1, 0.15), noise(0.8, 0.12, { t: 'lp', f: 1500 }), noise(0.4, 0.05, { t: 'bp', f: 700, q: 3 })], { pri: 6, max: 2, spatial: true, vars: 3, vol: 0.7 });
add('imp_missile_hit', 'impacts', 0.7, [noise(1, 0.1, { t: 'lp', f: [3500, 400] }), tone('sine', [140, 45], 1, 0.15), noise(0.5, 0.04, { t: 'hp', f: 3000 })], { pri: 6, max: 3, spatial: true, vars: 3, vol: 0.7 });

// ------------------------------------------------------------------ explosions (4 sizes x main / distant / debris tail)
const boom = (id: string, dur: number, f0: number, lp: number, decN: number, g: number, o: Opt = {}) =>
  add(id, 'explosions', dur, [noise(1, decN, { t: 'lp', f: [lp, lp * 0.12], q: 0.8 }, { att: 0.004 }), tone('sine', [f0, f0 * 0.3], 1, decN * 0.9), noise(0.4, decN * 0.4, { t: 'hp', f: 2500 }), tone('saw', [f0 * 2, f0 * 0.5], 0.3, decN * 0.5, { drive: 1 })], { pri: 6, max: 3, spatial: true, vars: 3, vol: g, ...o });
const distant = (id: string, dur: number, f0: number, g: number) =>
  add(id, 'explosions', dur, [noise(1, dur * 0.3, { t: 'lp', f: 260 }, { att: 0.08 }), tone('sine', [f0 * 0.7, f0 * 0.25], 1, dur * 0.3, { att: 0.05 })], { pri: 3, max: 2, spatial: true, vars: 2, vol: g });
const debris = (id: string, dur: number, n: number, g: number) =>
  add(id, 'explosions', dur, [noise(0.5, dur * 0.5, { t: 'lp', f: 700 }, { att: 0.05 }), ...Array.from({ length: n }, (_, i): Layer => tone('sine', 1500 + ((i * 937) % 2500), 0.5, 0.03, { delay: 0.08 + i * (dur / (n + 1)) * 0.9, len: 0.12 }))], { pri: 2, max: 2, spatial: true, vars: 3, vol: g });
boom('exp_small', 0.9, 110, 3500, 0.2, 0.7); distant('exp_small_distant', 1.0, 110, 0.5); debris('exp_small_debris', 1.2, 7, 0.3);
boom('exp_medium', 1.4, 80, 3000, 0.35, 0.8); distant('exp_medium_distant', 1.6, 80, 0.55); debris('exp_medium_debris', 1.8, 10, 0.35);
boom('exp_large', 2.0, 55, 2600, 0.5, 0.9, { pri: 8, max: 2 }); distant('exp_large_distant', 2.2, 55, 0.6); debris('exp_large_debris', 2.5, 14, 0.4);
boom('exp_capital', 3.2, 38, 2200, 0.8, 1.0, { pri: 10, max: 1 }); distant('exp_capital_distant', 3.4, 38, 0.7); debris('exp_capital_debris', 3.6, 20, 0.45);

// ------------------------------------------------------------------ mining (13)
add('mine_laser_hit', 'mining', 0.25, [noise(0.8, 0.04, { t: 'bp', f: 3500, q: 2 }), tone('sine', [1800, 900], 0.4, 0.05)], { pri: 2, max: 3, spatial: true, vars: 4, vol: 0.35 });
add('mine_laser_rock_loop', 'mining', 1.0, [tone('saw', 320, 0.4, 0, { flt: { t: 'lp', f: 1800, q: 2.5 }, am: [41, 0.6] }), noise(0.5, 0, { t: 'bp', f: 2800, q: 1.2 }, { am: [17, 0.7] })], { pri: 4, max: 1, vars: 1, spatial: true, vol: 0.45 }, true);
fam3('mine_rock_crack', 'mining', k => [0.35 * k.d, [noise(1, 0.04, { t: 'bp', f: 1200 * k.b, q: 1.5 }), tone('sine', [220 * k.p, 80], 0.7, 0.05), noise(0.4, 0.015, { t: 'hp', f: 4000 })]], { pri: 3, max: 3, spatial: true, vol: 0.55 });
fam3('mine_rock_break', 'mining', k => [0.9 * k.d, [noise(1, 0.18, { t: 'lp', f: 2200 * k.b }), tone('sine', [130 * k.p, 45], 1, 0.2), noise(0.5, 0.05, { t: 'bp', f: 1000, q: 2 }, { delay: 0.05 }), ...[0.1, 0.19, 0.3, 0.42].map((d, i) => tone('sine', 900 + i * 410, 0.35, 0.04, { delay: d, len: 0.15 }))]], { pri: 5, max: 2, spatial: true, vol: 0.7 });
fam3('mine_ore_pickup', 'mining', k => [0.35 * k.d, [note(880 * k.p, 0, 0.08, 0.6), note(1320 * k.p, 0.07, 0.12, 0.6), noise(0.15, 0.02, { t: 'hp', f: 5000 })]], { pri: 4, max: 3, vars: 2, vol: 0.45 });
add('mine_tractor_loop', 'mining', 1.2, [tone('sine', [220, 300], 0.5, 0, { am: [6, 0.5], vib: [4, 1] }), tone('tri', 440, 0.25, 0, { am: [12, 0.7] }), noise(0.1, 0, { t: 'bp', f: 1800, q: 3 })], { pri: 3, max: 1, vars: 1, vol: 0.4 }, true);
add('mine_tractor_lock', 'mining', 0.4, [tone('sine', [300, 900], 0.6, 0.1), tone('sine', [450, 1350], 0.3, 0.1)], { pri: 3, max: 1, vars: 1, vol: 0.4 });
add('mine_drill_start', 'mining', 0.8, [tone('saw', [60, 200], 0.6, 0, { att: 0.6, flt: { t: 'lp', f: 1200 } }), noise(0.4, 0.3, { t: 'bp', f: 1500, q: 2 })], { pri: 3, max: 1, vars: 1, vol: 0.5 });
add('mine_drill_loop', 'mining', 0.8, [tone('saw', 140, 0.5, 0, { flt: { t: 'lp', f: 1100, q: 2 }, am: [26, 0.8], drive: 0.4 }), noise(0.5, 0, { t: 'bp', f: 2200, q: 1.5 }, { am: [26, 0.7] })], { pri: 3, max: 1, vars: 1, vol: 0.5 }, true);
add('mine_drill_stop', 'mining', 0.7, [tone('saw', [140, 30], 0.6, 0.25, { flt: { t: 'lp', f: 900 }, am: [20, 0.8] }), noise(0.3, 0.15, { t: 'bp', f: 1500, q: 2 })], { pri: 3, max: 1, vars: 1, vol: 0.45 });
add('mine_scoop_gulp', 'mining', 0.45, [tone('sine', [200, 90], 0.8, 0.12), noise(0.4, 0.1, { t: 'lp', f: 800 })], { pri: 2, max: 2, vars: 3, vol: 0.4 });
add('mine_cargo_full', 'mining', 0.6, [tone('square', 330, 0.5, 0.08, { len: 0.2, flt: { t: 'lp', f: 1500 } }), tone('square', 247, 0.5, 0.12, { delay: 0.22, len: 0.3, flt: { t: 'lp', f: 1500 } })], { pri: 5, max: 1, vars: 1, vol: 0.45 });

// ------------------------------------------------------------------ world (16, ambience bus)
const hum = (id: string, f: number, lp: number, am: [number, number], extra: Layer[] = []) =>
  add(id, 'world', 2.4, [tone('sine', f, 0.6, 0), tone('saw', f * 1.003, 0.25, 0, { flt: { t: 'lp', f: lp, q: 1.5 }, am }), noise(0.12, 0, { t: 'lp', f: lp * 0.7 }), ...extra], { pri: 2, max: 1, vars: 1, vol: 0.3 }, true);
hum('world_station_trade', 110, 700, [0.4, 0.3], [tone('sine', 330, 0.12, 0, { am: [0.7, 0.8] })]);
hum('world_station_industrial', 62, 500, [3, 0.35], [noise(0.15, 0, { t: 'bp', f: 900, q: 4 }, { am: [2, 0.7] })]);
hum('world_station_military', 82, 420, [0.2, 0.2], [tone('sine', 41, 0.5, 0)]);
hum('world_station_research', 147, 1400, [0.3, 0.3], [tone('sine', 880, 0.08, 0, { vib: [0.4, 0.5] }), tone('sine', 1320, 0.05, 0, { am: [0.25, 1] })]);
hum('world_station_frontier', 73, 600, [0.9, 0.4], [noise(0.1, 0, { t: 'bp', f: 300, q: 2 }, { am: [0.35, 0.8] })]);
add('world_gas_skim_rumble', 'world', 2.0, [noise(1, 0, { t: 'lp', f: 380, q: 1 }, { am: [0.8, 0.4] }), tone('sine', 48, 0.9, 0, { am: [3, 0.3] }), noise(0.35, 0, { t: 'bp', f: [800, 1400], q: 1.5 }, { am: [1.3, 0.6] })], { pri: 3, max: 1, vars: 1, vol: 0.45 }, true);
add('world_star_sizzle', 'world', 1.6, [noise(1, 0, { t: 'hp', f: 3500, q: 0.8 }, { am: [13, 0.8] }), noise(0.6, 0, { t: 'bp', f: 6000, q: 3 }, { am: [27, 0.9] }), tone('sine', 55, 0.5, 0, { am: [0.9, 0.5] })], { pri: 3, max: 1, vars: 1, vol: 0.35 }, true);
fam3('world_derelict_creak', 'world', k => [1.6 * k.d, [tone('saw', [120 * k.p, 70 * k.p], 0.5, 0, { att: 0.3, len: 1.4 * k.d, vib: [7, 1.5], flt: { t: 'bp', f: [350, 180], q: 7 } }), noise(0.15, 0, { t: 'bp', f: 500, q: 10 }, { am: [24, 0.9], att: 0.4, len: 1.2 }), tone('sine', 38, 0.5, 0.5, { delay: 0.4 })]], { pri: 1, max: 1, vol: 0.4, spatial: true });
add('world_scanner_ping', 'world', 1.8, [tone('sine', 1250, 0.8, 0.35), tone('sine', 2500, 0.3, 0.2), tone('sine', 1250, 0.25, 0.4, { delay: 0.28 }), noise(0.08, 0.1, { t: 'hp', f: 6000 })], { pri: 5, max: 1, vars: 1, vol: 0.55, bus: 'sfx' });
add('world_probe_launch', 'world', 1.0, [noise(1, 0.15, { t: 'bp', f: [400, 2500], q: 0.8 }), tone('sine', [300, 80], 0.6, 0.15), tone('sine', [600, 2400], 0.3, 0.2, { delay: 0.2 })], { pri: 4, max: 1, vars: 1, vol: 0.5, bus: 'sfx' });
add('world_space_wind', 'world', 3.0, [noise(1, 0, { t: 'bp', f: 260, q: 2 }, { am: [0.22, 0.7] }), noise(0.4, 0, { t: 'bp', f: 700, q: 3 }, { am: [0.14, 0.9] })], { pri: 1, max: 1, vars: 1, vol: 0.2 }, true);
add('world_precursor_drone', 'world', 3.0, [tone('sine', 98, 0.6, 0, { vib: [0.3, 0.4] }), tone('sine', 98 * 1.4983, 0.3, 0, { am: [0.17, 1] }), tone('sine', 98 * 2.9, 0.15, 0, { vib: [0.5, 0.8] })], { pri: 2, max: 1, vars: 1, vol: 0.3 }, true);
add('world_beacon_pulse', 'world', 1.6, [tone('sine', 520, 0.6, 0.15), tone('sine', 520, 0.3, 0.3, { delay: 0.8 })], { pri: 1, max: 1, vars: 1, vol: 0.3, spatial: true });
add('world_comms_chirp', 'world', 0.4, [tone('square', 1800, 0.4, 0.015, { len: 0.06 }), tone('square', 2300, 0.4, 0.015, { delay: 0.09, len: 0.06 }), tone('square', 1500, 0.4, 0.02, { delay: 0.18, len: 0.08 })], { pri: 3, max: 1, vars: 3, vol: 0.3, bus: 'sfx' });
add('world_planet_orbit_hum', 'world', 2.4, [tone('sine', 55, 0.8, 0, { am: [0.3, 0.3] }), noise(0.2, 0, { t: 'lp', f: 300 })], { pri: 1, max: 1, vars: 1, vol: 0.25 }, true);

// ------------------------------------------------------------------ UI (22, ui bus)
const ui = (id: string, dur: number, layers: Layer[], o: Opt = {}) => add(id, 'ui', dur, layers, { pri: 5, max: 2, vars: 2, vol: 0.5, ...o });
ui('ui_tap', 0.08, [tone('sine', 1700, 0.8, 0.012), tone('tri', 3400, 0.2, 0.008)], { vars: 3, vol: 0.4 });
ui('ui_back', 0.12, [tone('sine', [1300, 800], 0.8, 0.025)], { vars: 2, vol: 0.4 });
ui('ui_buy', 0.4, [note(660, 0, 0.1), note(990, 0.07, 0.14), noise(0.1, 0.02, { t: 'hp', f: 6000 })]);
ui('ui_sell', 0.4, [note(990, 0, 0.1), note(740, 0.07, 0.14), noise(0.1, 0.02, { t: 'hp', f: 6000 })]);
ui('ui_cha_ching', 1.0, [note(1568, 0, 0.12, 0.6, 'tri'), note(2093, 0.09, 0.45, 0.6, 'tri'), note(3136, 0.09, 0.4, 0.2), noise(0.25, 0.03, { t: 'hp', f: 6500 }, { delay: 0.09 })], { max: 1, vars: 1 });
ui('ui_error', 0.35, [tone('square', 150, 0.6, 0.12, { len: 0.2, flt: { t: 'lp', f: 900 } }), tone('square', 120, 0.6, 0.12, { delay: 0.14, len: 0.2, flt: { t: 'lp', f: 900 } })], { vars: 1, pri: 6 });
ui('ui_mission_accept', 0.9, [note(440, 0, 0.15, 0.6, 'tri'), note(554, 0.1, 0.15, 0.6, 'tri'), note(659, 0.2, 0.4, 0.6, 'tri')], { vars: 1, max: 1 });
ui('ui_mission_complete', 1.4, [note(523, 0, 0.18, 0.6, 'tri'), note(659, 0.12, 0.18, 0.6, 'tri'), note(784, 0.24, 0.18, 0.6, 'tri'), note(1047, 0.36, 0.7, 0.6, 'tri'), note(2093, 0.36, 0.5, 0.15)], { vars: 1, max: 1, pri: 7 });
ui('ui_rank_up', 1.8, [note(392, 0, 0.2, 0.6, 'saw'), note(523, 0.15, 0.2, 0.6, 'saw'), note(659, 0.3, 0.2, 0.6, 'saw'), note(784, 0.45, 0.2, 0.6, 'saw'), note(1047, 0.6, 0.8, 0.6, 'saw'), noise(0.12, 0.5, { t: 'hp', f: 5000 }, { delay: 0.6 })], { vars: 1, max: 1, pri: 8 });
ui('ui_notify', 0.5, [note(880, 0, 0.1), note(1175, 0.1, 0.2)], { vars: 2, pri: 4 });
ui('ui_map_open', 0.5, [tone('sine', [250, 900], 0.6, 0.15), noise(0.25, 0.1, { t: 'bp', f: [500, 3000], q: 1 })], { vars: 1, max: 1 });
ui('ui_map_close', 0.45, [tone('sine', [900, 250], 0.6, 0.12), noise(0.25, 0.08, { t: 'bp', f: [3000, 500], q: 1 })], { vars: 1, max: 1 });
ui('ui_target_lock', 0.5, [tone('square', 1400, 0.5, 0.025, { len: 0.07, flt: { t: 'lp', f: 3500 } }), tone('square', 1400, 0.5, 0.025, { delay: 0.11, len: 0.07, flt: { t: 'lp', f: 3500 } })], { vars: 1, max: 1, pri: 6, vol: 0.5 });
ui('ui_missile_lock_warning', 0.8, [tone('square', 1000, 0.6, 0.06, { len: 0.12, flt: { t: 'lp', f: 2800 } }), tone('square', 1000, 0.6, 0.06, { delay: 0.2, len: 0.12, flt: { t: 'lp', f: 2800 } }), tone('square', 1000, 0.6, 0.06, { delay: 0.4, len: 0.12, flt: { t: 'lp', f: 2800 } })], { vars: 1, max: 1, pri: 10, vol: 0.6 });
ui('ui_toggle_on', 0.2, [tone('sine', [700, 1100], 0.7, 0.04)], { vars: 1 });
ui('ui_toggle_off', 0.2, [tone('sine', [1100, 700], 0.7, 0.04)], { vars: 1 });
ui('ui_slider_tick', 0.05, [tone('sine', 2200, 0.6, 0.006)], { vars: 3, max: 3, vol: 0.3, pri: 1 });
ui('ui_tab_switch', 0.12, [tone('tri', 1250, 0.6, 0.02), noise(0.2, 0.01, { t: 'hp', f: 5000 })], { vars: 3, vol: 0.4 });
ui('ui_confirm', 0.3, [note(880, 0, 0.08), note(1320, 0.08, 0.15)], { vars: 1 });
ui('ui_cancel', 0.3, [note(660, 0, 0.08), note(440, 0.08, 0.15)], { vars: 1 });
ui('ui_open_panel', 0.25, [tone('sine', [500, 1000], 0.6, 0.05), noise(0.2, 0.05, { t: 'hp', f: 4000 })], { vars: 2, vol: 0.4 });
ui('ui_countdown_beep', 0.15, [tone('sine', 1000, 0.8, 0.03)], { vars: 1, vol: 0.4 });

// ------------------------------------------------------------------ expedition stingers (5)
add('exp_stinger_success', 'expedition', 1.6, [note(392, 0, 0.3, 0.6, 'tri'), note(494, 0.15, 0.3, 0.6, 'tri'), note(587, 0.3, 0.3, 0.6, 'tri'), note(784, 0.45, 0.9, 0.6, 'tri'), note(1568, 0.45, 0.6, 0.12)], { pri: 7, max: 1, vars: 1, vol: 0.6 });
add('exp_stinger_injury', 'expedition', 1.4, [note(330, 0, 0.35, 0.6, 'saw'), note(311, 0.3, 0.35, 0.6, 'saw'), note(220, 0.6, 0.7, 0.6, 'saw'), tone('sine', 45, 0.6, 0.4, { delay: 0.6 })], { pri: 7, max: 1, vars: 1, vol: 0.55 });
add('exp_stinger_discovery', 'expedition', 2.2, [note(659, 0, 0.5, 0.5), note(988, 0.2, 0.6, 0.5), note(1319, 0.4, 0.9, 0.5), note(1976, 0.6, 1.0, 0.25), tone('sine', [200, 1200], 0.3, 0.5, { att: 0.8 })], { pri: 7, max: 1, vars: 1, vol: 0.6 });
add('exp_stinger_loss', 'expedition', 2.2, [note(247, 0, 0.6, 0.6, 'saw'), note(233, 0.5, 0.6, 0.6, 'saw'), note(165, 1.0, 1.0, 0.7, 'saw'), tone('sine', [60, 35], 0.7, 0.6, { delay: 1.0 })], { pri: 7, max: 1, vars: 1, vol: 0.6 });
add('exp_stinger_depart', 'expedition', 1.2, [tone('sine', [200, 800], 0.5, 0.3, { att: 0.2 }), noise(0.4, 0.3, { t: 'bp', f: [500, 3000], q: 1 }), note(587, 0.5, 0.5, 0.4)], { pri: 5, max: 1, vars: 1, vol: 0.5 });

export const CATALOGUE: readonly SoundDef[] = SOUNDS;
export const BY_ID: ReadonlyMap<string, SoundDef> = new Map(SOUNDS.map(s => [s.id, s]));
export const soundDef = (id: string): SoundDef | undefined => BY_ID.get(id);
