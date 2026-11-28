// Voice allocation (design 5.1): at most 24 simultaneous SFX; rank by priority then loudness and steal the quietest;
// per-sound concurrency caps. Pure bookkeeping so it is testable without Web Audio.
export const MAX_VOICES = 24;

export interface VoiceInfo { id: number; sound: string; pri: number; loudness: number; start: number }
export type Admission = { ok: false } | { ok: true; steal?: number };

export class VoiceManager {
  private voices = new Map<number, VoiceInfo>();
  private next = 1;
  constructor(readonly limit = MAX_VOICES) { }
  get size(): number { return this.voices.size; }
  count(sound: string): number { let n = 0; for (const v of this.voices.values()) if (v.sound === sound) n++; return n; }
  private score(v: VoiceInfo): number { return v.pri * 10 + v.loudness; }

  /** Decide whether a new voice may start, and which existing voice (id) it must steal. Does not register it. */
  admit(sound: string, pri: number, loudness: number, maxConcurrent: number): Admission {
    const incoming = pri * 10 + loudness;
    let steal: VoiceInfo | undefined;
    if (this.count(sound) >= maxConcurrent) {
      // same-sound cap: replace the quietest (oldest on ties) copy only if the newcomer is louder
      for (const v of this.voices.values()) if (v.sound === sound && (!steal || v.loudness < steal.loudness || (v.loudness === steal.loudness && v.start < steal.start))) steal = v;
      return steal && loudness > steal.loudness ? { ok: true, steal: steal.id } : { ok: false };
    }
    if (this.voices.size >= this.limit) {
      for (const v of this.voices.values()) if (!steal || this.score(v) < this.score(steal) || (this.score(v) === this.score(steal) && v.start < steal.start)) steal = v;
      return steal && this.score(steal) < incoming ? { ok: true, steal: steal.id } : { ok: false };
    }
    return { ok: true };
  }
  register(sound: string, pri: number, loudness: number, now: number): number {
    const id = this.next++; this.voices.set(id, { id, sound, pri, loudness, start: now }); return id;
  }
  release(id: number): void { this.voices.delete(id); }
  has(id: number): boolean { return this.voices.has(id); }
}
