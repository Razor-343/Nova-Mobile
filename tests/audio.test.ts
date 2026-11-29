// ISL-31: procedural audio catalogue, synth, voice limiting, spatialisation, music plan, director mapping. Runs in node: no AudioContext.
import { describe, it, expect } from 'vitest';
import { CATALOGUE, CATEGORIES, BY_ID } from '../src/audio/catalogue';
import { renderRecipe, SYNTH_RATE } from '../src/audio/synth';
import { VoiceManager, MAX_VOICES } from '../src/audio/voices';
import { spatialize, MAX_DIST, REF_DIST } from '../src/audio/spatial';
import { chooseState, stemGains, FACTION_MOTIFS, motifFor, scheduleBar, STEMS } from '../src/audio/musicPlan';
import { classifyWeapon, attachDirector, explosionId, stationHumId, UI_SOUND_ID } from '../src/audio/director';
import { AudioEngine } from '../src/audio/engine';
import { loadSettings, saveSettings, defaultSettings, AUDIO_SETTINGS_KEY } from '../src/audio/settings';
import { soundForElement } from '../src/audio/uiSounds';
import { EventBus, type GameEvents, type FlightState } from '../src/core/events';
import { MODULE } from '../src/content/tables';
import { FACTIONS } from '../src/content/data/factions';

// Every item named in design 5.2, as catalogue ids.
const REQUIRED: Record<string, string[]> = {
  ship: ['ship_engine_s_loop', 'ship_engine_m_loop', 'ship_engine_l_loop', 'ship_thrust_burst', 'ship_cruise_spool_up', 'ship_cruise_loop', 'ship_cruise_spool_down', 'ship_afterburner', 'ship_jump_charge', 'ship_jump', 'ship_jump_arrive', 'ship_dock_clamp', 'ship_landing_gear', 'ship_hull_creak', 'ship_alarm_hull', 'ship_alarm_fuel'],
  weapons: ['pulse', 'auto', 'pdc', 'ion', 'plasma', 'rail', 'coil', 'rocket', 'missile', 'torpedo'].flatMap(f => ['a', 'b', 'c'].map(v => `wpn_${f}_${v}`))
    .concat(['wpn_beam_start', 'wpn_beam_loop', 'wpn_beam_stop', 'wpn_rail_charge', 'wpn_turret_servo', 'wpn_pd_burst', 'wpn_empty_click']),
  impacts: ['imp_shield_hit_a', 'imp_armour_hit_a', 'imp_hull_hit_a', 'imp_critical', 'imp_shield_down', 'imp_shield_restored'],
  explosions: ['small', 'medium', 'large', 'capital'].flatMap(s => [`exp_${s}`, `exp_${s}_distant`, `exp_${s}_debris`]),
  mining: ['mine_laser_rock_loop', 'mine_rock_crack_a', 'mine_rock_break_a', 'mine_ore_pickup_a', 'mine_tractor_loop', 'mine_drill_loop'],
  world: ['world_station_trade', 'world_station_industrial', 'world_station_military', 'world_station_research', 'world_station_frontier', 'world_gas_skim_rumble', 'world_star_sizzle', 'world_derelict_creak_a', 'world_scanner_ping', 'world_probe_launch'],
  ui: ['ui_tap', 'ui_back', 'ui_buy', 'ui_sell', 'ui_cha_ching', 'ui_error', 'ui_mission_accept', 'ui_mission_complete', 'ui_rank_up', 'ui_notify', 'ui_map_open', 'ui_map_close', 'ui_target_lock', 'ui_missile_lock_warning'],
  expedition: ['exp_stinger_success', 'exp_stinger_injury', 'exp_stinger_discovery', 'exp_stinger_loss'],
};

describe('sound catalogue', () => {
  it('has at least 120 distinct sounds with unique ids', () => {
    expect(CATALOGUE.length).toBeGreaterThanOrEqual(120);
    expect(new Set(CATALOGUE.map(s => s.id)).size).toBe(CATALOGUE.length);
  });
  it('covers every design 5.2 category and item', () => {
    for (const c of CATEGORIES) expect(CATALOGUE.some(s => s.cat === c), c).toBe(true);
    expect(Object.keys(REQUIRED).sort()).toEqual([...CATEGORIES].sort());
    for (const [cat, ids] of Object.entries(REQUIRED)) for (const id of ids) expect(BY_ID.get(id)?.cat, id).toBe(cat === 'explosions' || id.startsWith('exp_stinger') ? (id.startsWith('exp_stinger') ? 'expedition' : 'explosions') : cat);
  });
  it('has sane metadata', () => {
    for (const s of CATALOGUE) {
      expect(s.pri, s.id).toBeGreaterThanOrEqual(0); expect(s.pri, s.id).toBeLessThanOrEqual(10);
      expect(s.max, s.id).toBeGreaterThanOrEqual(1); expect(s.vars, s.id).toBeGreaterThanOrEqual(1);
      expect(s.vol, s.id).toBeGreaterThan(0); expect(s.vol, s.id).toBeLessThanOrEqual(1);
      expect(s.recipe.layers.length, s.id).toBeGreaterThan(0);
    }
  });
  it('every sound (every variation) renders without NaN, silence or clipping', () => {
    for (const s of CATALOGUE) for (let v = 0; v < s.vars; v++) {
      const b = renderRecipe(s.id, s.recipe, v, s.vars);
      expect(b.length, s.id).toBeGreaterThan(SYNTH_RATE * 0.04);
      let peak = 0, bad = 0;
      for (const x of b) { if (!Number.isFinite(x)) bad++; else peak = Math.max(peak, Math.abs(x)); }
      expect(bad, `${s.id}#${v} NaN`).toBe(0);
      expect(peak, `${s.id}#${v} silent`).toBeGreaterThan(0.1);
      expect(peak, `${s.id}#${v} clips`).toBeLessThanOrEqual(0.95);
    }
  }, 30000);
  it('rendering is deterministic and variations differ', () => {
    const d = BY_ID.get('wpn_auto_a')!;
    const a = renderRecipe(d.id, d.recipe, 0, d.vars), b = renderRecipe(d.id, d.recipe, 0, d.vars), c = renderRecipe(d.id, d.recipe, 1, d.vars);
    expect(Array.from(a.slice(0, 200))).toEqual(Array.from(b.slice(0, 200)));
    expect(Array.from(a.slice(0, 200))).not.toEqual(Array.from(c.slice(0, 200)));
  });
  it('loops are seamless: the last sample is close to the first', () => {
    for (const s of CATALOGUE.filter(x => x.recipe.loop)) {
      const b = renderRecipe(s.id, s.recipe, 0, s.vars);
      let rms = 0; for (const x of b) rms += x * x; rms = Math.sqrt(rms / b.length);
      expect(Math.abs(b[b.length - 1] - b[0]), s.id).toBeLessThan(Math.max(0.35, rms * 2.5));
    }
  });
});

describe('voice limiting', () => {
  it('never exceeds 24 voices and steals the quietest lowest-priority voice', () => {
    const vm = new VoiceManager(); expect(vm.limit).toBe(MAX_VOICES); expect(MAX_VOICES).toBe(24);
    for (let i = 0; i < 24; i++) { const a = vm.admit(`s${i}`, 3, 0.1 + i * 0.03, 4); expect(a.ok).toBe(true); vm.register(`s${i}`, 3, 0.1 + i * 0.03, i); }
    expect(vm.size).toBe(24);
    expect(vm.admit('new', 3, 0.05, 4)).toEqual({ ok: false });           // quieter than everything: dropped
    const a = vm.admit('new', 3, 0.9, 4); expect(a.ok && a.steal).toBe(1); // steals the quietest (first registered id)
    const hi = vm.admit('boom', 9, 0.1, 4); expect(hi.ok).toBe(true);      // priority beats loudness
  });
  it('caps concurrency per sound', () => {
    const vm = new VoiceManager();
    for (let i = 0; i < 4; i++) vm.register('bolt', 3, 0.5, i);
    expect(vm.admit('bolt', 3, 0.4, 4)).toEqual({ ok: false });
    const r = vm.admit('bolt', 3, 0.9, 4); expect(r.ok).toBe(true);
    vm.release(1); expect(vm.count('bolt')).toBe(3);
  });
});

describe('spatial audio', () => {
  it('pans by relative x and attenuates with distance, silent beyond range', () => {
    expect(spatialize(0, 0, 0, 0)).toEqual({ pan: 0, gain: 1 });
    expect(spatialize(0, 0, 700, 0).pan).toBeGreaterThan(0); expect(spatialize(0, 0, -700, 0).pan).toBeLessThan(0);
    expect(Math.abs(spatialize(0, 0, 1e6, 0).pan)).toBeLessThanOrEqual(0.85);
    expect(spatialize(0, 0, REF_DIST, 0).gain).toBe(1);
    expect(spatialize(0, 0, 3000, 0).gain).toBeLessThan(spatialize(0, 0, 1000, 0).gain);
    expect(spatialize(0, 0, 0, MAX_DIST + 1).gain).toBe(0);
    expect(spatialize(0, 0, NaN, 0).gain).toBe(0);
  });
});

const flight = (o: Partial<FlightState> = {}): FlightState => ({ throttle: 0, speed: 0, speedMax: 100, cruiseF: 0, afterburn: false, hullFrac: 1, shieldFrac: 1, fuelFrac: 1, energyFrac: 1, shipSize: 1, x: 0, z: 0, hostilesNear: false, combat: false, nearKind: '', nearSub: '', nearProx: 0, starHeat: 0, tractoring: false, jumping: false, sysFaction: 'concord', nearShipFaction: '', playerId: '1', ...o });

describe('adaptive music plan', () => {
  it('chooses a state for every situation and layers stems accordingly', () => {
    const base = { flight: flight(), docked: false, mapOpen: false, jumping: false };
    expect(chooseState(base)).toBe('calm');
    expect(chooseState({ ...base, flight: flight({ nearKind: 'station', nearProx: 0.5 }) })).toBe('near');
    expect(chooseState({ ...base, flight: flight({ hostilesNear: true }) })).toBe('hostiles');
    expect(chooseState({ ...base, flight: flight({ hostilesNear: true, combat: true }) })).toBe('combat');
    expect(chooseState({ ...base, docked: true })).toBe('docked');
    expect(chooseState({ ...base, mapOpen: true })).toBe('map');
    expect(chooseState({ ...base, jumping: true })).toBe('jump');
    expect(stemGains('calm').melody).toBe(0); expect(stemGains('near').melody).toBeGreaterThan(0);
    expect(stemGains('hostiles').pulse).toBeGreaterThan(0); expect(stemGains('hostiles').combat).toBe(0);
    expect(stemGains('combat').combat).toBe(1); expect(stemGains('docked').docked).toBe(1); expect(stemGains('map').map).toBe(1);
    expect(stemGains('calm', true).eerie).toBe(1);
  });
  it('every faction has a distinct 4-8 note motif', () => {
    for (const f of FACTIONS) { const m = motifFor(f.id); expect(FACTION_MOTIFS[f.id], f.id).toBeDefined(); expect(m.length).toBeGreaterThanOrEqual(4); expect(m.length).toBeLessThanOrEqual(8); }
    const keys = Object.values(FACTION_MOTIFS).map(m => m.join(','));
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('bar schedules are deterministic and every stem produces notes somewhere', () => {
    for (const s of STEMS) {
      let n = 0; for (let b = 0; b < 8; b++) { const a = scheduleBar(s, b, 'hegemony'); expect(scheduleBar(s, b, 'hegemony')).toEqual(a); n += a.length; for (const e of a) { expect(e.step).toBeGreaterThanOrEqual(0); expect(e.step).toBeLessThan(8); } }
      expect(n, s).toBeGreaterThan(0);
    }
  });
});

describe('director: events map to real catalogue sounds', () => {
  it('classifies the shipped weapons', () => {
    const fam = (id: string) => classifyWeapon(MODULE[id].w!);
    const seen = new Set(Object.values(MODULE).filter(m => m.w).map(m => classifyWeapon(m.w!)));
    expect(fam('pulse1')).toBe('pulse'); expect(seen.has('rail')).toBe(true); expect(seen.has('torpedo')).toBe(true); expect(seen.has('mining')).toBe(true); expect(seen.has('beam')).toBe(true);
    for (const s of seen) if (s !== 'beam' && s !== 'mining') expect(BY_ID.has(`wpn_${s}_a`), s).toBe(true);
  });
  it('plays only sounds that exist, for every event, and never throws without a context', () => {
    const bus = new EventBus<GameEvents>();
    const played: string[] = []; const loops: string[] = [];
    const engine = { setListener() { }, play: (id: string) => { played.push(id); return 1; }, setLoop: (_k: string, id: string) => { loops.push(id); }, stopLoop() { }, stopAllLoops() { } } as unknown as AudioEngine;
    let t = 0; attachDirector(bus, { engine, clock: () => (t += 3) });
    const w = MODULE.pulse1.w!;
    bus.emit('flightState', flight({ hullFrac: 0.1, fuelFrac: 0.05, energyFrac: 0.01, combat: true, nearKind: 'derelict', nearProx: 1, starHeat: 1, tractoring: true, afterburn: true, cruiseF: 1, throttle: 1 }));
    bus.emit('flightState', flight({ hullFrac: 0.4, nearKind: 'station', nearSub: 'military', nearProx: 0.8, shipSize: 3 }));
    bus.emit('flightState', flight({ nearKind: 'planet', nearSub: 'gas', nearProx: 0.9, shipSize: 2 }));
    for (const m of Object.values(MODULE)) if (m.w && m.w.kind !== 'beam') bus.emit('weaponFired', { shipId: '9', weapon: m.w, x: 100, z: 0 });
    bus.emit('weaponFired', { shipId: '1', weapon: w, x: 0, z: 0 });
    bus.emit('hit', { targetId: '1', dmg: 2, shield: true, x: 0, z: 0 }); bus.emit('hit', { targetId: '2', dmg: 3, shield: false, x: 0, z: 0 });
    bus.emit('hit', { targetId: '2', dmg: 12, shield: false, x: 0, z: 0 }); bus.emit('hit', { targetId: '2', dmg: 80, shield: false, x: 0, z: 0 });
    for (const size of [1, 2, 3]) bus.emit('shipDestroyed', { shipId: '3', size, faction: 'redwake', byPlayer: true, x: size * 100, z: 0 });
    bus.emit('shipDestroyed', { shipId: '3', size: 3, faction: 'redwake', byPlayer: true, capital: true, x: 9000, z: 0 });
    bus.emit('shieldDown', { shipId: '1', isPlayer: true, x: 0, z: 0 }); bus.emit('shieldDown', { shipId: '2', isPlayer: false, x: 0, z: 0 }); bus.emit('shieldRestored', { shipId: '1', isPlayer: true, x: 0, z: 0 });
    bus.emit('lockOn', { targetId: '2', kind: 'ship', hostile: true }); bus.emit('missileLaunched', { shipId: '2', targetId: '1', atPlayer: true, x: 0, z: 0 });
    bus.emit('cruiseChanged', { on: true }); bus.emit('cruiseChanged', { on: false });
    bus.emit('beamStart', { shipId: '1', x: 0, z: 0, mining: true }); bus.emit('beamStart', { shipId: '2', x: 5, z: 0, mining: false }); bus.emit('beamStop', { shipId: '1' });
    bus.emit('roidHit', { x: 0, z: 0, r: 20, byPlayer: true }); bus.emit('roidCracked', { x: 0, z: 0, r: 20 }); bus.emit('roidBroken', { x: 0, z: 0, r: 40, byPlayer: true }); bus.emit('roidBroken', { x: 0, z: 0, r: 10, byPlayer: true });
    bus.emit('pickupCollected', { commodity: 'ferrous', qty: 1, x: 0, z: 0 });
    bus.emit('docked', { stationId: 's' }); bus.emit('jumpStart', {}); bus.emit('jumpEngaged', {}); bus.emit('jumpArrived', { systemId: 1 });
    for (const state of ['offered', 'accepted', 'complete', 'failed'] as const) bus.emit('missionUpdated', { id: 'm', state });
    for (const d of [-10, 10, 5000]) bus.emit('creditsChanged', { delta: d });
    bus.emit('rankUp', { rank: 2 }); for (const o of ['success', 'injury', 'discovery', 'loss'] as const) bus.emit('expeditionOutcome', { outcome: o });
    bus.emit('scannerPing', { x: 0, z: 0 }); bus.emit('probeLaunched', { x: 0, z: 0 }); bus.emit('mapToggled', { open: true }); bus.emit('mapToggled', { open: false });
    for (const s of Object.keys(UI_SOUND_ID)) bus.emit('uiSound', { sound: s as keyof typeof UI_SOUND_ID });
    expect(played.length).toBeGreaterThan(40);
    for (const id of [...played, ...loops]) expect(BY_ID.has(id), id).toBe(true);
    for (const must of ['ship_alarm_hull', 'ship_alarm_fuel', 'ship_cruise_spool_up', 'ship_jump_charge', 'ship_dock_clamp', 'exp_stinger_loss', 'ui_cha_ching', 'ui_missile_lock_warning', 'imp_critical', 'exp_capital_distant', 'exp_large'])
      expect(played.includes(must) || played.includes(must.replace('ship_jump_charge', 'ship_jump')), must).toBe(true);
    expect(loops).toEqual(expect.arrayContaining(['ship_engine_s_loop', 'ship_engine_l_loop', 'ship_cruise_loop', 'world_star_sizzle', 'mine_tractor_loop', 'world_station_military', 'world_gas_skim_rumble', 'wpn_mining_beam_loop']));
  });
  it('picks explosion and station sounds', () => {
    expect(explosionId(1, false, false)).toBe('exp_small'); expect(explosionId(3, true, true)).toBe('exp_capital_distant'); expect(explosionId(2, false, true)).toBe('exp_medium_distant');
    expect(stationHumId('military')).toBe('world_station_military'); expect(stationHumId('tradehub')).toBe('world_station_trade');
  });
  it('maps UI elements to sounds', () => {
    const el = (a: Record<string, string>, text = '') => ({ getAttribute: (n: string) => a[n] ?? null, textContent: text });
    expect(soundForElement(el({}, 'Launch'))).toBe('tap'); expect(soundForElement(el({ 'data-act': 'back' }))).toBe('back');
    expect(soundForElement(el({ 'data-sfx': 'none' }))).toBeNull(); expect(soundForElement(el({ 'data-sfx': 'buy' }))).toBe('buy'); expect(soundForElement(el({ disabled: '' }))).toBe('error');
  });
});

describe('engine without Web Audio', () => {
  it('never throws and reports not ready', () => {
    const e = new AudioEngine({ storage: null, doc: null });
    expect(e.unlock()).toBe(false); expect(e.ready).toBe(false);
    expect(e.play('ui_tap')).toBe(0); e.setLoop('x', 'ship_engine_s_loop', 1); e.stopLoop('x'); e.stopAllLoops(); e.setVolume('master', 0.5); e.setHidden(true); e.warm(['ui_tap']); e.dispose();
    expect(e.buffer('ui_tap', 0)).toBeNull();
  });
  it('survives a context factory that throws or returns null', () => {
    expect(new AudioEngine({ createContext: () => { throw new Error('blocked'); }, doc: null }).unlock()).toBe(false);
    expect(new AudioEngine({ createContext: () => null, doc: null }).unlock()).toBe(false);
  });
  it('persists and clamps volume settings, tolerating corrupt storage', () => {
    const mem = new Map<string, string>(); const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
    const e = new AudioEngine({ storage: st as unknown as Storage, doc: null });
    e.setVolume('music', 2); e.setVolume('sfx', -1); e.setHaptics(false);
    const s = loadSettings(st); expect(s.volume.music).toBe(1); expect(s.volume.sfx).toBe(0); expect(s.haptics).toBe(false);
    mem.set(AUDIO_SETTINGS_KEY, '{nope'); expect(loadSettings(st)).toEqual(defaultSettings());
    mem.set(AUDIO_SETTINGS_KEY, JSON.stringify({ volume: { master: 'x', music: 0.3 } })); expect(loadSettings(st).volume.music).toBe(0.3);
    expect(() => saveSettings({ setItem() { throw new Error('quota'); } }, defaultSettings())).not.toThrow();
  });
});
