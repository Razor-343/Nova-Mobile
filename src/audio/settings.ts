// Persisted audio/haptics settings. Storage is injected so tests (and private-mode browsers) never throw.
export type BusKey = 'master' | 'music' | 'sfx' | 'ui' | 'ambience';
export const BUS_KEYS: readonly BusKey[] = ['master', 'music', 'sfx', 'ui', 'ambience'];
export interface AudioSettings { volume: Record<BusKey, number>; haptics: boolean }
export const AUDIO_SETTINGS_KEY = 'driftline.settings.audio';

export const defaultSettings = (): AudioSettings => ({ volume: { master: 0.8, music: 0.6, sfx: 0.9, ui: 0.8, ambience: 0.7 }, haptics: true });

export function loadSettings(storage: Pick<Storage, 'getItem'> | null): AudioSettings {
  const s = defaultSettings();
  try {
    const raw = storage?.getItem(AUDIO_SETTINGS_KEY); if (!raw) return s;
    const j = JSON.parse(raw) as Partial<AudioSettings>;
    for (const k of BUS_KEYS) { const v = j.volume?.[k]; if (typeof v === 'number' && Number.isFinite(v)) s.volume[k] = Math.min(1, Math.max(0, v)); }
    if (typeof j.haptics === 'boolean') s.haptics = j.haptics;
  } catch { /* corrupt or unavailable storage: keep defaults */ }
  return s;
}
export function saveSettings(storage: Pick<Storage, 'setItem'> | null, s: AudioSettings): void {
  try { storage?.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(s)); } catch { /* quota or private mode */ }
}
