// Thin Web Audio wrapper (design 5.1). Buses master/music/sfx/ui/ambience, compressor+limiter on master, unlock on first
// touch, 2D pan + distance attenuation, 24-voice limit with stealing, pause+duck on visibilitychange.
// Every public method is a safe no-op without an AudioContext (node tests, old browsers, autoplay refusal): audio never throws.
import { soundDef, type BusName } from './catalogue';
import { renderRecipe, SYNTH_RATE } from './synth';
import { spatialize } from './spatial';
import { VoiceManager } from './voices';
import { BUS_KEYS, defaultSettings, loadSettings, saveSettings, type AudioSettings, type BusKey } from './settings';

type Ctx = AudioContext;
export interface PlayOpts { x?: number; z?: number; gain?: number; rate?: number; variation?: number; delay?: number }
export interface EngineDeps {
  storage?: Storage | null;
  /** Override for tests. Defaults to window.AudioContext / webkitAudioContext. */
  createContext?: () => Ctx | null;
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener' | 'hidden'> | null;
}
interface Playing { vid: number; src: AudioBufferSourceNode; gain: GainNode; loopKey?: string }
interface LoopState extends Playing { id: string; rate: number }

const RAMP = 0.04;

export class AudioEngine {
  ctx: Ctx | null = null;
  settings: AudioSettings;
  readonly voices = new VoiceManager();
  private buses = {} as Record<BusKey, GainNode>;
  private duck: GainNode | null = null;
  private cache = new Map<string, AudioBuffer>();
  private playing = new Map<number, Playing>();
  private loops = new Map<string, LoopState>();
  private rr = new Map<string, number>();
  private listener = { x: 0, z: 0 };
  private hidden = false;
  private unlocked = false;
  private offs: (() => void)[] = [];
  private readonly storage: Storage | null;
  private readonly make: () => Ctx | null;
  private readonly doc: EngineDeps['doc'];

  constructor(deps: EngineDeps = {}) {
    this.storage = deps.storage ?? null;
    this.settings = loadSettings(this.storage);
    this.doc = deps.doc !== undefined ? deps.doc : (typeof document !== 'undefined' ? document : null);
    this.make = deps.createContext ?? (() => {
      const C = (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
      return C ? new C({ latencyHint: 'interactive' }) : null;
    });
  }

  /** True once a context exists and is running. */
  get ready(): boolean { return !!this.ctx && this.ctx.state !== 'closed'; }
  get musicBus(): GainNode | null { return this.buses.music ?? null; }
  get now(): number { return this.ctx?.currentTime ?? 0; }

  /** Create the context. Must run inside a user gesture on iOS. Safe to call repeatedly. */
  unlock(): boolean {
    if (this.unlocked) { this.resumeIfNeeded(); return this.ready; }
    try {
      const ctx = this.make(); if (!ctx) return false;
      this.ctx = ctx; this.unlocked = true;
      const master = ctx.createGain(), duck = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.15;
      const limiter = ctx.createDynamicsCompressor(); // brick-wall style safety stage
      limiter.threshold.value = -2; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.05;
      master.connect(duck); duck.connect(comp); comp.connect(limiter); limiter.connect(ctx.destination);
      this.buses.master = master; this.duck = duck;
      for (const k of BUS_KEYS) if (k !== 'master') { const g = ctx.createGain(); g.connect(master); this.buses[k] = g; }
      this.applyVolumes();
      this.resumeIfNeeded();
      if (this.doc && this.doc.hidden) this.setHidden(true);
      return true;
    } catch { this.ctx = null; return false; }
  }

  /** Unlock on the first touch/click/key. Returns a detach function. */
  attachUnlock(target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null): () => void {
    if (!target) return () => { };
    const evs = ['pointerdown', 'touchend', 'mousedown', 'keydown'];
    const h = () => { if (this.unlock()) off(); };
    const off = () => { for (const e of evs) target.removeEventListener(e, h, true); };
    for (const e of evs) target.addEventListener(e, h, true);
    this.offs.push(off); return off;
  }

  /** Follow tab visibility: duck to silence and suspend when hidden, resume and un-duck when visible. */
  attachVisibility(): void {
    const d = this.doc; if (!d) return;
    const h = () => this.setHidden(!!d.hidden);
    d.addEventListener('visibilitychange', h); this.offs.push(() => d.removeEventListener('visibilitychange', h));
  }
  setHidden(hidden: boolean): void {
    this.hidden = hidden; const ctx = this.ctx; if (!ctx || !this.duck) return;
    try {
      const t = ctx.currentTime;
      this.duck.gain.cancelScheduledValues(t); this.duck.gain.setTargetAtTime(hidden ? 0 : 1, t, 0.06);
      if (hidden) setTimeout(() => { if (this.hidden) ctx.suspend?.().catch(() => { }); }, 300);
      else ctx.resume?.().catch(() => { });
    } catch { /* ignore */ }
  }
  private resumeIfNeeded(): void { try { if (this.ctx && this.ctx.state === 'suspended' && !this.hidden) this.ctx.resume().catch(() => { }); } catch { /* ignore */ } }

  // ---------------------------------------------------------------- volumes
  setVolume(k: BusKey, v: number): void {
    this.settings.volume[k] = Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
    this.applyVolumes(); saveSettings(this.storage, this.settings);
  }
  setHaptics(on: boolean): void { this.settings.haptics = on; saveSettings(this.storage, this.settings); }
  resetSettings(): void { this.settings = defaultSettings(); this.applyVolumes(); saveSettings(this.storage, this.settings); }
  private applyVolumes(): void {
    const ctx = this.ctx; if (!ctx) return;
    for (const k of BUS_KEYS) { const g = this.buses[k]; if (g) g.gain.setTargetAtTime(this.settings.volume[k] ** 2, ctx.currentTime, 0.02); }
  }

  setListener(x: number, z: number): void { this.listener.x = x; this.listener.z = z; }

  // ---------------------------------------------------------------- buffers
  buffer(id: string, variation: number): AudioBuffer | null {
    const ctx = this.ctx, def = soundDef(id); if (!ctx || !def) return null;
    const v = ((variation % def.vars) + def.vars) % def.vars, key = `${id}#${v}`;
    let b = this.cache.get(key);
    if (!b) {
      const data = renderRecipe(id, def.recipe, v, def.vars, SYNTH_RATE);
      b = ctx.createBuffer(1, data.length, SYNTH_RATE); b.copyToChannel(data as Float32Array<ArrayBuffer>, 0); this.cache.set(key, b);
    }
    return b;
  }
  /** Pre-render a list of sounds in idle slices so the first shot does not hitch. */
  warm(ids: string[]): void {
    const queue = ids.flatMap(id => { const d = soundDef(id); return d ? Array.from({ length: d.vars }, (_, v) => [id, v] as const) : []; });
    const step = () => { const t = performance.now(); while (queue.length && performance.now() - t < 6) { const [id, v] = queue.shift()!; try { this.buffer(id, v); } catch { /* ignore */ } } if (queue.length) setTimeout(step, 30); };
    if (this.ctx) setTimeout(step, 0);
  }

  // ---------------------------------------------------------------- one-shots
  play(id: string, o: PlayOpts = {}): number {
    try { return this.playInner(id, o); } catch { return 0; }
  }
  private busNode(b: BusName): GainNode { return this.buses[b]; }
  private playInner(id: string, o: PlayOpts): number {
    const ctx = this.ctx, def = soundDef(id); if (!ctx || !def || this.hidden || !this.buses.master) return 0;
    let gain = def.vol * (o.gain ?? 1), pan = 0;
    if (def.spatial && o.x !== undefined && o.z !== undefined) {
      const s = spatialize(this.listener.x, this.listener.z, o.x, o.z); gain *= s.gain; pan = s.pan;
    }
    if (gain < 0.01) return 0;
    const adm = this.voices.admit(id, def.pri, gain, def.max);
    if (!adm.ok) return 0;
    if (adm.steal !== undefined) this.stopVoice(adm.steal, 0.015);
    const variation = o.variation ?? (this.rr.set(id, (this.rr.get(id) ?? -1) + 1), this.rr.get(id)!);
    const buf = this.buffer(id, variation); if (!buf) return 0;
    const vid = this.voices.register(id, def.pri, gain, ctx.currentTime);
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(g); this.route(g, pan, def.bus);
    this.playing.set(vid, { vid, src, gain: g });
    src.onended = () => { this.playing.delete(vid); this.voices.release(vid); try { g.disconnect(); } catch { /* ignore */ } };
    src.start(ctx.currentTime + (o.delay ?? 0));
    return vid;
  }
  private route(g: GainNode, pan: number, bus: BusName): void {
    const ctx = this.ctx!;
    if (pan !== 0 && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.busNode(bus)); }
    else g.connect(this.busNode(bus));
  }
  stopVoice(vid: number, fade = 0.05): void {
    const p = this.playing.get(vid); if (!p || !this.ctx) return;
    try { const t = this.ctx.currentTime; p.gain.gain.cancelScheduledValues(t); p.gain.gain.setTargetAtTime(0, t, fade / 3); p.src.stop(t + fade + 0.02); } catch { /* ignore */ }
    this.playing.delete(vid); this.voices.release(vid);
    if (p.loopKey) this.loops.delete(p.loopKey);
  }

  // ---------------------------------------------------------------- loops (engine hum, alarms, beams, ambience)
  /** Start or update a keyed loop. gain 0 fades it out and frees the voice. */
  setLoop(key: string, id: string, gain: number, rate = 1, x?: number, z?: number): void {
    try { this.loopInner(key, id, gain, rate, x, z); } catch { /* never throw into gameplay */ }
  }
  private loopInner(key: string, id: string, gain: number, rate: number, x?: number, z?: number): void {
    const ctx = this.ctx, def = soundDef(id); if (!ctx || !def || !this.buses.master) return;
    let g = def.vol * gain;
    if (def.spatial && x !== undefined && z !== undefined) g *= spatialize(this.listener.x, this.listener.z, x, z).gain;
    let l = this.loops.get(key);
    if (l && l.id !== id) { this.stopLoop(key, 0.15); l = undefined; }
    if (g < 0.005 || this.hidden) { if (l) this.stopLoop(key, 0.25); return; }
    const t = ctx.currentTime;
    if (!l) {
      const adm = this.voices.admit(`loop:${key}`, def.pri, g, 1);
      if (!adm.ok) return; if (adm.steal !== undefined) this.stopVoice(adm.steal, 0.02);
      const buf = this.buffer(id, 0); if (!buf) return;
      const vid = this.voices.register(`loop:${key}`, def.pri, g, t);
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const gn = ctx.createGain(); gn.gain.value = 0; src.connect(gn); this.route(gn, 0, def.bus);
      src.start(t, Math.random() * buf.duration);
      l = { vid, src, gain: gn, id, rate, loopKey: key }; this.loops.set(key, l); this.playing.set(vid, l);
      src.onended = () => { this.playing.delete(vid); this.voices.release(vid); };
    }
    l.gain.gain.setTargetAtTime(g, t, RAMP * 2); l.src.playbackRate.setTargetAtTime(rate, t, 0.08); l.rate = rate;
  }
  stopLoop(key: string, fade = 0.2): void {
    const l = this.loops.get(key); if (!l) return;
    this.loops.delete(key); this.stopVoice(l.vid, fade);
  }
  stopAllLoops(): void { for (const k of [...this.loops.keys()]) this.stopLoop(k, 0.1); }
  loopCount(): number { return this.loops.size; }

  dispose(): void {
    for (const f of this.offs) f(); this.offs = [];
    this.stopAllLoops();
    try { this.ctx?.close?.().catch(() => { }); } catch { /* ignore */ }
    this.ctx = null; this.cache.clear(); this.playing.clear(); this.unlocked = false;
  }
}
