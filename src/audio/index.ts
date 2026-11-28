// Audio + haptics assembly. main.ts calls initAudio() once; nothing else in gameplay touches audio.
import { bus as gameBus, type EventBus, type GameEvents } from '../core/events';
import { AudioEngine } from './engine';
import { MusicPlayer } from './music';
import { attachDirector, type StationInfo } from './director';
import { findSite } from '../sim/game/galaxy';
import { attachUiSounds } from './uiSounds';
import { Haptics } from '../haptics/haptics';
import { CATALOGUE } from './catalogue';

export interface AudioSystem { engine: AudioEngine; music: MusicPlayer; haptics: Haptics; dispose(): void }
let system: AudioSystem | null = null;
export const getAudio = (): AudioSystem | null => system;

/** Which faction's theme a docked station gets, and whether it is a precursor ruin (design 5.3). Unclaimed ground plays independent. */
export function stationInfo(stationId: string): StationInfo {
  let hit: ReturnType<typeof findSite> = null; try { hit = findSite(stationId); } catch { /* a malformed id is not a station */ }
  if (!hit) return null;
  return { faction: hit.site.faction === 'none' ? 'independent' : hit.site.faction, precursor: hit.site.kind === 'ruins' };
}

function safeStorage(): Storage | null { try { return localStorage; } catch { return null; } }

/** Build the audio system and subscribe it to the bus. Safe everywhere: with no AudioContext every call is a no-op. */
export function initAudio(bus: EventBus<GameEvents> = gameBus): AudioSystem {
  if (system) return system;
  const engine = new AudioEngine({ storage: safeStorage() });
  const music = new MusicPlayer(engine);
  const haptics = new Haptics({ enabled: engine.settings.haptics });
  const doc = typeof document !== 'undefined' ? document : null;
  const offs: (() => void)[] = [attachDirector(bus, { engine, music, station: stationInfo }), haptics.attach(bus)];
  if (doc) { offs.push(engine.attachUnlock(doc)); engine.attachVisibility(); offs.push(attachUiSounds(doc, bus)); }
  // Pre-render the always-used sounds once the context exists (first touch), in small idle slices.
  const warm = () => { if (engine.ready) engine.warm(CATALOGUE.filter(s => /^(ui_tap|ui_back|wpn_(pulse|auto)_|imp_shield_hit|imp_hull_hit|ship_engine|exp_small$)/.test(s.id)).map(s => s.id)); };
  doc?.addEventListener('pointerdown', () => setTimeout(warm, 50), { once: true, capture: true });
  system = { engine, music, haptics, dispose: () => { offs.forEach(f => f()); music.dispose(); engine.dispose(); haptics.dispose(); system = null; } };
  return system;
}
