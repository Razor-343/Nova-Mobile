// Adaptive procedural music v1 (design 5.3), generated live in Web Audio: no music files. Layered stems (pad, texture,
// melody, pulse, combat, docked, map, eerie) crossfade by game state; each faction has a 4-8 note motif. All note
// choices come from musicPlan.ts (pure); this file only turns them into oscillators.
import type { AudioEngine } from './engine';
import type { FlightState } from '../core/events';
import { BEAT, STEPS_PER_BAR, STEMS, chooseState, midiHz, motifFor, rootFor, scheduleBar, stemGains, type MusicInputs, type MusicState, type NoteEvent, type Stem } from './musicPlan';
import { renderRecipe } from './synth';

const STEP = BEAT / 2, BAR = STEP * STEPS_PER_BAR, LOOKAHEAD = 1.1;

export class MusicPlayer {
  private stemGain = {} as Record<Stem, GainNode>;
  private target = {} as Record<Stem, number>;
  private noiseBuf: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBar = 0; private bar = 0;
  private inputs: MusicInputs = { flight: null, docked: false, mapOpen: false, jumping: false };
  private state: MusicState = 'calm';
  private keyShift = 0;
  private faction = 'independent';
  private lastNearFaction = ''; private lastMotifAt = -99;
  private dockedPrecursor = false;
  private started = false;
  constructor(private readonly engine: AudioEngine) { }

  get currentState(): MusicState { return this.state; }
  get targets(): Readonly<Record<Stem, number>> { return this.target; }

  // ---- inputs (fed by the director from bus events)
  onFlight(f: FlightState): void {
    this.inputs.flight = f; this.inputs.docked = false; this.inputs.jumping = f.jumping;
    if (f.sysFaction) this.faction = f.sysFaction;
    if (f.nearShipFaction && f.nearShipFaction !== this.lastNearFaction) {
      this.lastNearFaction = f.nearShipFaction;
      if (this.engine.now - this.lastMotifAt > 25 && (this.state === 'calm' || this.state === 'near')) { this.lastMotifAt = this.engine.now; this.playMotif(f.nearShipFaction); }
    } else if (!f.nearShipFaction) this.lastNearFaction = '';
    this.refresh();
  }
  /** Docked: the station's own faction theme (not the system's), and the eerie ruins theme at a precursor site. */
  onDocked(faction?: string, precursor = false): void {
    this.inputs.docked = true; this.dockedPrecursor = precursor;
    if (faction) this.faction = faction;
    this.refresh();
  }
  onMap(open: boolean): void { this.inputs.mapOpen = open; this.refresh(); }
  onJumpStart(): void { this.inputs.jumping = true; this.refresh(); this.riser(); }
  onJumpArrived(): void { this.inputs.jumping = false; this.inputs.docked = false; this.keyShift = (this.keyShift + 7) % 12; this.refresh(); this.arrivalChord(); }

  private refresh(): void {
    this.state = chooseState(this.inputs);
    const g = stemGains(this.state, this.state === 'docked' ? this.dockedPrecursor : this.inputs.flight?.nearKind === 'derelict');
    Object.assign(this.target, g);
    const ctx = this.engine.ctx; if (!ctx) return;
    this.ensureStarted();
    const tc = this.state === 'combat' ? 0.35 : 1.2;
    for (const s of STEMS) this.stemGain[s]?.gain.setTargetAtTime(g[s], ctx.currentTime, tc);
  }

  private ensureStarted(): void {
    const ctx = this.engine.ctx, bus = this.engine.musicBus; if (this.started || !ctx || !bus) return;
    this.started = true;
    for (const s of STEMS) { const g = ctx.createGain(); g.gain.value = 0; g.connect(bus); this.stemGain[s] = g; }
    const n = renderRecipe('music_noise', { dur: 1, layers: [{ w: 'noise' }] }, 0, 1);
    this.noiseBuf = ctx.createBuffer(1, n.length, 24000); this.noiseBuf.copyToChannel(n as Float32Array<ArrayBuffer>, 0);
    this.nextBar = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.tick(), 250);
  }

  private tick(): void {
    const ctx = this.engine.ctx; if (!ctx || ctx.state !== 'running') { if (ctx) this.nextBar = Math.max(this.nextBar, ctx.currentTime); return; }
    try {
      while (this.nextBar < ctx.currentTime + LOOKAHEAD) {
        for (const s of STEMS) if ((this.target[s] ?? 0) > 0.02) this.playStem(s, this.nextBar);
        this.nextBar += BAR; this.bar++;
      }
    } catch { /* never throw out of a timer */ }
  }

  private playStem(stem: Stem, t0: number): void {
    const root = rootFor(this.faction, this.keyShift);
    for (const n of scheduleBar(stem, this.bar, this.faction)) this.voice(stem, n, root, t0 + n.step * STEP);
  }

  private voice(stem: Stem, n: NoteEvent, root: number, t: number): void {
    const ctx = this.engine.ctx!, out = this.stemGain[stem], dur = n.steps * STEP;
    const env = (g: GainNode, peak: number, a: number, rel: number) => {
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(0, t + Math.max(a, dur - rel), rel / 3);
    };
    const osc = (type: OscillatorType, hz: number, peak: number, a: number, rel: number, filterHz = 0, detune = 0): void => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz; o.detune.value = detune;
      let node: AudioNode = o;
      if (filterHz) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterHz; o.connect(f); node = f; }
      node.connect(g); g.connect(out); env(g, peak, a, rel); o.start(t); o.stop(t + dur + rel + 0.1);
    };
    const noiseHit = (type: BiquadFilterType, hz: number, peak: number, len: number): void => {
      if (!this.noiseBuf) return;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = this.noiseBuf; f.type = type; f.frequency.value = hz;
      s.connect(f); f.connect(g); g.connect(out); g.gain.setValueAtTime(peak, t); g.gain.setTargetAtTime(0, t, len / 3); s.start(t, Math.random() * 0.8); s.stop(t + len * 2);
    };
    if (n.kind === 'kick') { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); o.connect(g); g.connect(out); g.gain.setValueAtTime(n.vel, t); g.gain.setTargetAtTime(0, t + 0.02, 0.06); o.start(t); o.stop(t + 0.4); return; }
    if (n.kind === 'hat') return noiseHit('highpass', 7000, n.vel * 0.35, 0.05);
    if (n.kind === 'snare') return noiseHit('bandpass', 1800, n.vel * 0.5, 0.14);
    const hz = midiHz(root + n.semis);
    switch (stem) {
      case 'pad': osc('sawtooth', hz, n.vel * 0.07, 1.2, 2.0, 700, -6); osc('sawtooth', hz, n.vel * 0.07, 1.2, 2.0, 700, 6); break;
      case 'texture': if (this.noiseBuf) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = this.noiseBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = 6; f.frequency.setValueAtTime(hz, t); f.frequency.linearRampToValueAtTime(hz * 1.5, t + dur); s.connect(f); f.connect(g); g.connect(out); env(g, n.vel * 0.18, 1.5, 2.0); s.start(t); s.stop(t + dur + 2.2); } break;
      case 'melody': osc('triangle', hz, n.vel * 0.22, 0.01, 0.5); osc('sine', hz * 2, n.vel * 0.06, 0.01, 0.3); break;
      case 'combat': osc('sawtooth', hz, n.vel * 0.16, 0.005, 0.12, 380); break;
      case 'docked': osc('sine', hz, n.vel * 0.2, 0.02, 0.9); osc('triangle', hz * 2.005, n.vel * 0.05, 0.02, 0.5); break;
      case 'map': osc('sine', hz, n.vel * 0.2, 0.01, 1.4); osc('sine', hz * 2.76, n.vel * 0.05, 0.01, 0.6); break;
      case 'eerie': osc('sine', hz, n.vel * 0.18, 1.5, 2.5, 0, n.semis % 2 ? 23 : -17); break;
      default: break;
    }
  }

  /** A stinger of the faction's motif on the melody stem (ships of that faction arrive). */
  private playMotif(faction: string): void {
    const ctx = this.engine.ctx; if (!ctx || !this.started) return;
    const root = rootFor(faction, this.keyShift), m = motifFor(faction), t = ctx.currentTime + 0.05;
    m.forEach((semi, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = midiHz(root + 12 + semi);
      o.connect(g); g.connect(this.stemGain.melody); const a = t + i * STEP * 1.5;
      g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(0.28, a + 0.01); g.gain.setTargetAtTime(0, a + STEP, 0.15); o.start(a); o.stop(a + STEP * 1.5 + 0.8);
    });
    this.stemGain.melody.gain.setTargetAtTime(Math.max(this.target.melody, 0.8), ctx.currentTime, 0.1);
  }

  /** Jump stinger: a riser, then the key change on arrival. */
  private riser(): void {
    const ctx = this.engine.ctx, bus = this.engine.musicBus; if (!ctx || !bus) return;
    const t = ctx.currentTime, len = 3.0, root = rootFor(this.faction, this.keyShift);
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(midiHz(root - 12), t); o.frequency.exponentialRampToValueAtTime(midiHz(root + 24), t + len);
    f.type = 'lowpass'; f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(5000, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + len * 0.9); g.gain.setTargetAtTime(0, t + len, 0.08);
    o.connect(f); f.connect(g); g.connect(bus); o.start(t); o.stop(t + len + 0.5);
  }
  private arrivalChord(): void {
    const ctx = this.engine.ctx, bus = this.engine.musicBus; if (!ctx || !bus) return;
    const t = ctx.currentTime + 0.05, root = rootFor(this.faction, this.keyShift);
    for (const s of [0, 7, 12, 16]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = midiHz(root + s);
      o.connect(g); g.connect(bus); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.05); g.gain.setTargetAtTime(0, t + 0.5, 0.9); o.start(t); o.stop(t + 4);
    }
  }

  dispose(): void { if (this.timer) clearInterval(this.timer); this.timer = null; this.started = false; }
}
