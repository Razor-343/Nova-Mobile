// Adaptive-music logic as pure functions (design 5.3): which state we are in, how loud each stem is, the faction
// motifs, and the note schedule for each stem. The Web Audio side (music.ts) only plays what this returns.
import type { FlightState } from '../core/events';

export type MusicState = 'calm' | 'near' | 'hostiles' | 'combat' | 'docked' | 'map' | 'jump';
export type Stem = 'pad' | 'texture' | 'melody' | 'pulse' | 'combat' | 'docked' | 'map' | 'eerie';
export const STEMS: readonly Stem[] = ['pad', 'texture', 'melody', 'pulse', 'combat', 'docked', 'map', 'eerie'];

export interface MusicInputs { flight: FlightState | null; docked: boolean; mapOpen: boolean; jumping: boolean }

export function chooseState(i: MusicInputs): MusicState {
  if (i.jumping || i.flight?.jumping) return 'jump';
  if (i.docked) return 'docked';
  if (i.mapOpen) return 'map';
  const f = i.flight; if (!f) return 'calm';
  if (f.combat) return 'combat';
  if (f.hostilesNear) return 'hostiles';
  if (f.nearKind && f.nearKind !== 'star' && f.nearProx > 0.05) return 'near';
  return 'calm';
}

/** Target gain (0..1) per stem for a state. Layers accumulate: pad+texture, + melody, + pulse, + full combat. */
export function stemGains(state: MusicState, precursor = false): Record<Stem, number> {
  const g: Record<Stem, number> = { pad: 0, texture: 0, melody: 0, pulse: 0, combat: 0, docked: 0, map: 0, eerie: 0 };
  switch (state) {
    case 'calm': g.pad = 1; g.texture = 0.8; break;
    case 'near': g.pad = 1; g.texture = 0.6; g.melody = 0.9; break;
    case 'hostiles': g.pad = 0.8; g.texture = 0.4; g.melody = 0.6; g.pulse = 0.9; break;
    case 'combat': g.pad = 0.6; g.melody = 0.35; g.pulse = 1; g.combat = 1; break;
    case 'docked': g.docked = 1; g.pad = 0.35; break;
    case 'map': g.map = 1; g.pad = 0.3; break;
    case 'jump': g.pad = 0.5; g.texture = 1; break;
  }
  if (precursor && (state === 'calm' || state === 'near')) { g.eerie = 1; g.melody *= 0.3; g.pad *= 0.6; }
  if (precursor && state === 'docked') { g.eerie = 1; g.docked = 0.4; g.pad = 0.5; } // precursor ruins: the eerie theme under a faint station loop
  return g;
}

/** Faction motifs: 4-8 notes as semitone offsets from the key root (design 5.3). Each is distinct and recognisable by ear. */
export const FACTION_MOTIFS: Readonly<Record<string, readonly number[]>> = {
  concord:     [0, 4, 7, 12, 11, 7],             // open, bright major arpeggio
  hegemony:    [0, 0, 7, 6, 7, 0, -5],           // martial, tritone bite
  combine:     [0, 3, 5, 7, 5, 3, 0, 3],         // rolling, mercantile
  freehold:    [0, 2, 4, 7, 9, 7, 4],            // pentatonic folk
  covenant:    [0, 5, 7, 12, 14, 12, 7, 5],      // chant-like fourths
  drift:       [0, 7, 3, 10, 5],                 // drifting, unresolved
  redwake:     [0, 1, 6, 1, 0, -6],              // menacing semitone/tritone
  ashen:       [0, 3, 6, 9, 6, 3, 0, -3],        // diminished descent
  independent: [0, 2, 5, 9, 7, 2],
  // ISL-22 factions (ISL-38 integration)
  korvane:     [0, 2, 4, 6, 8, 6, 4],            // whole-tone, procedural
  helix:       [0, 4, 9, 7, 4, 2],               // soft major sixth, bright
  ironvein:    [0, 0, 5, 0, 7, 5, 0],            // heavy work-song fourths
  aurelian:    [0, 4, 7, 11, 14, 11],            // grand major seventh climb
  thalassa:    [0, 2, 7, 9, 7, 2, -3],           // swelling tide
  orison:      [0, 5, 7, 5, 0, -5, 0],           // plainsong pilgrim
  vesper:      [0, 7, 14, 12, 9, 5],             // wide, starry leaps
  kestrel:     [0, 3, 7, 10, 7, 3, 0, -2],       // minor seventh, clipped
  brandt:      [0, 4, 5, 9, 7, 4],               // hammering shipyard rhythm
  quorum:      [0, 2, 3, 7, 3, 2, 0],            // consensus, stepwise
  stellan:     [0, 3, 7, 8, 7, 3, -2],           // marching minor
  tessera:     [0, 1, 5, 8, 12, 8, 5, 1],        // pixelated arpeggio
  longhaul:    [0, 5, 9, 5, 2, 5],               // wide-open road
  rimward:     [0, 2, 7, 4, 9, 11],              // frontier optimism
  sable:       [0, 1, 4, 6, 4, 1, -1],           // creeping chromatic
  cinder:      [0, 6, 7, 0, 6, 7, -1],           // burning tritone stabs
  gravewind:   [0, -1, 3, -2, 6, 0, -5],         // howling, atonal
};
export const DEFAULT_MOTIF: readonly number[] = [0, 4, 7, 4];
export const motifFor = (faction: string): readonly number[] => FACTION_MOTIFS[faction] ?? DEFAULT_MOTIF;

/** Root note (MIDI) per faction so each station theme has its own key; a jump key change shifts it by a fifth. */
export const FACTION_ROOT: Readonly<Record<string, number>> = {
  concord: 57, hegemony: 50, combine: 55, freehold: 52, covenant: 59, drift: 54, redwake: 48, ashen: 46, independent: 53,
  korvane: 49, helix: 58, ironvein: 45, aurelian: 60, thalassa: 56, orison: 51, vesper: 61, kestrel: 47, brandt: 44,
  quorum: 62, stellan: 43, tessera: 63, longhaul: 42, rimward: 64, sable: 41, cinder: 40, gravewind: 39,
};
/** Factions whose station themes are major; every other faction (pirates, militaries, the odd and the grim) plays minor. */
export const MAJOR_FACTIONS: ReadonlySet<string> = new Set(['concord', 'freehold', 'independent', 'helix', 'aurelian', 'rimward', 'vesper', 'longhaul', 'thalassa']);
export const isMinor = (faction: string): boolean => !MAJOR_FACTIONS.has(faction);
export const rootFor = (faction: string, keyShift = 0): number => (FACTION_ROOT[faction] ?? 53) + keyShift;

/** What makes a faction's station theme recognisable: its key, its mode and its motif (design 5.3: a separate docked theme per faction). */
export function stationTheme(faction: string): { root: number; minor: boolean; motif: readonly number[] } { return { root: rootFor(faction), minor: isMinor(faction), motif: motifFor(faction) }; }

export const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export const BPM = 78;
export const BEAT = 60 / BPM;
export const STEPS_PER_BAR = 8; // eighth notes, 4/4

export interface NoteEvent { step: number; semis: number; steps: number; vel: number; kind?: 'kick' | 'hat' | 'snare' }

const MINOR = [0, 2, 3, 5, 7, 8, 10], MAJOR = [0, 2, 4, 5, 7, 9, 11];
const scaleNote = (scale: number[], deg: number) => scale[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);
/** Cheap deterministic hash for note choices so the same bar number always plays the same notes. */
const h32 = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };

/**
 * Notes for one bar (8 eighth-note steps) of a stem. Pure: the same (stem, bar, faction) always gives the same notes.
 * `semis` are offsets from the key root.
 */
export function scheduleBar(stem: Stem, bar: number, faction: string): NoteEvent[] {
  const motif = motifFor(faction), minor = isMinor(faction);
  const scale = minor ? MINOR : MAJOR;
  const out: NoteEvent[] = [];
  switch (stem) {
    case 'pad': { // slow chords: root-fifth-tenth, changing every 2 bars
      const prog = [0, 5, 3, 4], d = prog[Math.floor(bar / 2) % 4];
      if (bar % 2 === 0) for (const off of [0, 2, 4]) out.push({ step: 0, semis: scaleNote(scale, d + off) - 12, steps: 16, vel: 0.5 });
      break;
    }
    case 'texture': if (bar % 2 === 1) out.push({ step: 0, semis: 12 + scaleNote(scale, Math.floor(h32(bar, 1) * 5)), steps: 12, vel: 0.35 }); break;
    case 'melody': { // the faction motif, one note per half-beat start of every other bar, rests between phrases
      if (bar % 4 === 3) break;
      const base = (bar % 4) * 2;
      for (let i = 0; i < 4; i++) { const n = motif[(base + i) % motif.length]; if (h32(bar, i + 7) < 0.8) out.push({ step: i * 2, semis: 12 + n, steps: 2, vel: 0.55 }); }
      break;
    }
    case 'pulse': for (let s = 0; s < 8; s += 2) out.push({ step: s, semis: 0, steps: 1, vel: s === 0 ? 0.6 : 0.3, kind: s % 4 === 0 ? 'kick' : 'hat' }); break;
    case 'combat': {
      for (let s = 0; s < 8; s++) out.push({ step: s, semis: scaleNote(scale, s % 4 === 3 ? 4 : 0) - 24, steps: 1, vel: 0.55 });
      out.push({ step: 2, semis: 0, steps: 1, vel: 0.6, kind: 'snare' }, { step: 6, semis: 0, steps: 1, vel: 0.65, kind: 'snare' });
      for (let s = 1; s < 8; s += 2) out.push({ step: s, semis: 0, steps: 1, vel: 0.25, kind: 'hat' });
      break;
    }
    case 'docked': { // station theme: motif as a slow arpeggio over a drone
      for (let i = 0; i < 8; i += 2) out.push({ step: i, semis: 12 + motif[(bar * 4 + i / 2) % motif.length], steps: 3, vel: 0.5 });
      if (bar % 2 === 0) out.push({ step: 0, semis: -12, steps: 16, vel: 0.5 });
      break;
    }
    case 'map': if (h32(bar, 3) < 0.6) out.push({ step: Math.floor(h32(bar, 4) * 6), semis: 12 + scaleNote(MINOR, Math.floor(h32(bar, 5) * 7)), steps: 6, vel: 0.4 }); break;
    case 'eerie': if (bar % 2 === 0) out.push({ step: 0, semis: -12, steps: 16, vel: 0.5 }, { step: 0, semis: -12 + 6, steps: 16, vel: 0.3 }, { step: 4, semis: 13 + (bar % 3), steps: 8, vel: 0.25 }); break;
  }
  return out;
}
