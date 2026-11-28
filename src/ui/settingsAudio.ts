// Settings hook for audio volumes and the haptics toggle. Plain DOM, no styling of its own: the HUD/settings screen
// owner mounts it with `mountAudioSettings(host)` and styles `.audio-settings` as they like.
import { getAudio } from '../audio';
import { BUS_KEYS, type BusKey } from '../audio/settings';

const LABEL: Record<BusKey, string> = { master: 'Master', music: 'Music', sfx: 'Effects', ui: 'Interface', ambience: 'Ambience' };

export function mountAudioSettings(host: HTMLElement): void {
  const sys = getAudio(); host.textContent = '';
  const root = document.createElement('div'); root.className = 'audio-settings';
  if (!sys) { root.textContent = 'Audio unavailable'; host.appendChild(root); return; }
  for (const k of BUS_KEYS) {
    const row = document.createElement('label'); row.className = 'audio-row'; row.dataset.sfx = 'none';
    const name = document.createElement('span'); name.textContent = LABEL[k];
    const r = document.createElement('input'); r.type = 'range'; r.min = '0'; r.max = '100'; r.step = '5'; r.value = String(Math.round(sys.engine.settings.volume[k] * 100));
    r.setAttribute('aria-label', `${LABEL[k]} volume`);
    r.addEventListener('input', () => sys.engine.setVolume(k, Number(r.value) / 100));
    r.addEventListener('change', () => sys.engine.play('ui_slider_tick'));
    row.append(name, r); root.appendChild(row);
  }
  if (sys.haptics.supported) {
    const row = document.createElement('label'); row.className = 'audio-row';
    const c = document.createElement('input'); c.type = 'checkbox'; c.checked = sys.haptics.enabled;
    c.addEventListener('change', () => { sys.haptics.enabled = c.checked; sys.engine.setHaptics(c.checked); if (c.checked) sys.haptics.trigger('dock'); });
    const name = document.createElement('span'); name.textContent = 'Vibration';
    row.append(c, name); root.appendChild(row);
  }
  host.appendChild(root);
}
