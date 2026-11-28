// Maps typed bus events to sounds, loops and music. This is the ONLY place audio meets gameplay, and it listens one way:
// gameplay emits events, the director reacts. Gameplay code never imports src/audio.
import type { EventBus, GameEvents, FlightState, UiSound } from '../core/events';
import type { WeaponDef } from '../content/schema';
import type { AudioEngine } from './engine';
import type { MusicPlayer } from './music';

export type WeaponSound = 'pulse' | 'auto' | 'pdc' | 'ion' | 'plasma' | 'rail' | 'missile' | 'torpedo' | 'beam' | 'mining';
/** Pick a sound family from a weapon's stats (the content has no explicit sound field). */
export function classifyWeapon(w: WeaponDef): WeaponSound {
  if (w.kind === 'beam') return w.mining !== undefined && w.mining > 1 ? 'mining' : 'beam';
  if (w.kind === 'missile') return w.dmg >= 150 ? 'torpedo' : 'missile';
  if (w.speed >= 1500) return 'rail';
  if (w.rate >= 7 && w.range < 450) return 'pdc';
  if (w.rate >= 7) return 'auto';
  if (w.shield >= 2) return 'ion';
  if (w.dmg >= 30) return 'plasma';
  return 'pulse';
}

export function explosionId(size: number, capital: boolean | undefined, distant: boolean): string {
  const base = capital ? 'exp_capital' : size >= 3 ? 'exp_large' : size === 2 ? 'exp_medium' : 'exp_small';
  return distant ? `${base}_distant` : base;
}
export function stationHumId(sub: string): string {
  if (/mil|fort|navy/.test(sub)) return 'world_station_military';
  if (/mine|mining|refin|industr|yard|ship/.test(sub)) return 'world_station_industrial';
  if (/res|lab|science|relic|arch/.test(sub)) return 'world_station_research';
  if (/out|front|post|free|pirate|hab/.test(sub)) return 'world_station_frontier';
  return 'world_station_trade';
}
export const UI_SOUND_ID: Record<UiSound, string> = {
  tap: 'ui_tap', back: 'ui_back', buy: 'ui_buy', sell: 'ui_sell', bigProfit: 'ui_cha_ching', error: 'ui_error', accept: 'ui_mission_accept',
  complete: 'ui_mission_complete', rankUp: 'ui_rank_up', notify: 'ui_notify', mapOpen: 'ui_map_open', mapClose: 'ui_map_close',
};
export const BIG_PROFIT = 3000;

/** Where a docking happened, so the station's own theme plays rather than the system's. */
export type StationInfo = { faction: string; precursor: boolean } | null;
export interface DirectorDeps { engine: AudioEngine; music?: MusicPlayer | null; clock?: () => number; /** station id to its faction (and whether it is a precursor ruin) */ station?: (stationId: string) => StationInfo }

export function attachDirector(bus: Pick<EventBus<GameEvents>, 'on'>, deps: DirectorDeps): () => void {
  const { engine, music } = deps, clock = deps.clock ?? (() => Date.now() / 1000);
  let playerId = '', last: FlightState | null = null;
  const due: Record<string, number> = {};
  const every = (k: string, s: number) => { const t = clock(); if (t < (due[k] ?? 0)) return false; due[k] = t + s; return true; };
  const weaponTick: Record<string, number> = {};
  const sizeLetter = ['s', 'm', 'l'];
  const player = (id: string) => id === playerId;

  const onFlight = (f: FlightState) => {
    last = f; playerId = f.playerId; engine.setListener(f.x, f.z);
    const drive = Math.max(f.throttle, f.cruiseF * 0.7);
    engine.setLoop('engine', `ship_engine_${sizeLetter[Math.min(2, Math.max(0, f.shipSize - 1))]}_loop`, 0.18 + 0.82 * drive, 0.8 + 0.5 * f.throttle + 0.5 * Math.min(1, f.speed / Math.max(1, f.speedMax)));
    engine.setLoop('cruise', 'ship_cruise_loop', f.cruiseF, 0.8 + 0.4 * f.cruiseF);
    engine.setLoop('afterburn', 'ship_afterburner', f.afterburn ? 1 : 0);
    engine.setLoop('tractor', 'mine_tractor_loop', f.tractoring ? 1 : 0);
    engine.setLoop('wind', 'world_space_wind', f.nearKind ? 0.3 : 0.8);
    engine.setLoop('sizzle', 'world_star_sizzle', f.starHeat);
    const giant = f.nearKind === 'planet' && /gas|giant/.test(f.nearSub);
    engine.setLoop('skim', 'world_gas_skim_rumble', giant && f.nearProx > 0.55 ? f.nearProx : 0);
    engine.setLoop('orbit', 'world_planet_orbit_hum', (f.nearKind === 'planet' || f.nearKind === 'moon') && !giant ? f.nearProx : 0);
    engine.setLoop('station', stationHumId(f.nearSub), f.nearKind === 'station' ? f.nearProx : 0);
    engine.setLoop('precursor', 'world_precursor_drone', f.nearKind === 'derelict' ? f.nearProx : 0);
    if (f.nearKind === 'derelict' && every('creak', 7 + (f.nearProx > 0.5 ? 0 : 5))) engine.play('world_derelict_creak_' + 'abc'[Math.floor(clock()) % 3], { gain: f.nearProx });
    if (f.hullFrac < 0.25 && every('alarmHull', 1.4)) engine.play('ship_alarm_hull');
    else if (f.hullFrac < 0.5 && f.hullFrac >= 0.25 && every('creak2', 9)) engine.play('ship_hull_creak');
    if (f.fuelFrac < 0.12 && every('alarmFuel', 5)) engine.play('ship_alarm_fuel');
    if (f.energyFrac < 0.05 && f.combat && every('alarmEnergy', 4)) engine.play('ship_alarm_energy');
    music?.onFlight(f);
  };

  const spatialOpts = (id: string, x: number, z: number) => player(id) ? {} : { x, z };
  const offs = [
    bus.on('flightState', onFlight),
    bus.on('weaponFired', e => {
      const fam = classifyWeapon(e.weapon); if (fam === 'beam' || fam === 'mining') return;
      const n = weaponTick[fam] = (weaponTick[fam] ?? -1) + 1;
      engine.play(`wpn_${fam}_${'abc'[n % 3]}`, spatialOpts(e.shipId, e.x, e.z));
    }),
    bus.on('hit', e => {
      const p = spatialOpts(e.targetId, e.x, e.z);
      if (e.shield) engine.play(`imp_shield_hit_${'abc'[Math.floor(clock() * 10) % 3]}`, p);
      else if (e.dmg > 40) engine.play('imp_critical', p);
      else engine.play(`${e.dmg >= 8 ? 'imp_hull_hit' : 'imp_armour_hit'}_${'abc'[Math.floor(clock() * 10) % 3]}`, p);
    }),
    bus.on('shieldDown', e => engine.play('imp_shield_down', e.isPlayer ? {} : { x: e.x, z: e.z, gain: 0.7 })),
    bus.on('shieldRestored', e => { if (e.isPlayer) engine.play('imp_shield_restored'); }),
    bus.on('shipDestroyed', e => {
      const x = e.x ?? last?.x ?? 0, z = e.z ?? last?.z ?? 0;
      const dist = last ? Math.hypot(x - last.x, z - last.z) : 0, far = dist > 2500;
      engine.play(explosionId(e.size, e.capital, far), { x, z });
      if (!far) engine.play(explosionId(e.size, e.capital, false).replace(/$/, '_debris'), { x, z, delay: 0.35 });
    }),
    bus.on('weaponDenied', () => engine.play('wpn_empty_click')),
    bus.on('beamStart', e => {
      const id = player(e.shipId) ? {} : { x: e.x, z: e.z };
      engine.play('wpn_beam_start', id);
      engine.setLoop(`beam:${e.shipId}`, e.mining ? 'wpn_mining_beam_loop' : 'wpn_beam_loop', 1, 1, id.x, id.z);
    }),
    bus.on('beamStop', e => { engine.stopLoop(`beam:${e.shipId}`, 0.08); engine.play('wpn_beam_stop'); }),
    bus.on('roidHit', e => engine.play('mine_laser_hit', { x: e.x, z: e.z })),
    bus.on('roidCracked', e => engine.play(`mine_rock_crack_${'abc'[Math.floor(clock() * 7) % 3]}`, { x: e.x, z: e.z })),
    bus.on('roidBroken', e => engine.play(`mine_rock_break_${e.r > 28 ? 'b' : 'a'}`, { x: e.x, z: e.z, rate: e.r > 28 ? 0.85 : 1 })),
    bus.on('pickupCollected', () => engine.play(`mine_ore_pickup_${'abc'[Math.floor(clock() * 5) % 3]}`)),
    bus.on('lockOn', () => engine.play('ui_target_lock')),
    bus.on('missileLaunched', e => { if (e.atPlayer) engine.play('ui_missile_lock_warning'); }),
    bus.on('cruiseChanged', e => engine.play(e.on ? 'ship_cruise_spool_up' : 'ship_cruise_spool_down')),
    bus.on('docked', e => {
      engine.stopAllLoops(); engine.play('ship_dock_clamp'); engine.play('ship_landing_gear', { delay: 0.7 });
      engine.setLoop('station', stationHumId(last?.nearSub ?? ''), 1);
      let info: StationInfo = null; try { info = deps.station?.(e.stationId) ?? null; } catch { /* a lookup failure must not silence the dock */ }
      music?.onDocked(info?.faction, !!info?.precursor);
    }),
    bus.on('jumpStart', () => { engine.play('ship_jump_charge'); music?.onJumpStart(); }),
    bus.on('jumpEngaged', () => { engine.stopLoop('cruise', 0.2); engine.play('ship_jump'); }),
    bus.on('jumpArrived', () => { engine.stopAllLoops(); engine.play('ship_jump_arrive'); music?.onJumpArrived(); }),
    bus.on('missionUpdated', e => engine.play(e.state === 'accepted' ? 'ui_mission_accept' : e.state === 'complete' ? 'ui_mission_complete' : e.state === 'failed' ? 'ui_error' : 'ui_notify')),
    bus.on('creditsChanged', e => { if (e.delta >= BIG_PROFIT) engine.play('ui_cha_ching'); else if (e.delta > 0) engine.play('ui_sell'); else if (e.delta < 0) engine.play('ui_buy'); }),
    bus.on('rankUp', () => engine.play('ui_rank_up')),
    bus.on('expeditionOutcome', e => engine.play(`exp_stinger_${e.outcome}`)),
    bus.on('scannerPing', e => engine.play('world_scanner_ping', { x: e.x, z: e.z })),
    bus.on('probeLaunched', () => engine.play('world_probe_launch')),
    bus.on('skimStarted', () => { engine.setLoop('skimOnce', 'world_gas_skim_rumble', 1); setTimeout(() => engine.stopLoop('skimOnce', 0.6), 2500); }),
    bus.on('mapToggled', e => { engine.play(e.open ? 'ui_map_open' : 'ui_map_close'); music?.onMap(e.open); }),
    bus.on('uiSound', e => { const id = UI_SOUND_ID[e.sound]; if (id) engine.play(id); }),
  ];
  return () => offs.forEach(f => f());
}
