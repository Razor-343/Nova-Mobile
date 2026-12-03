// Interior camera setting (ISL-198): first person by default, third person as a choice in settings. Kept in this browser like the quality tier,
// not in the save, so the save version does not change. Pure apart from the storage handle passed in.
import type { SettingsStore } from '../core/quality';

export type ViewMode = 'first' | 'third';
export const VIEW_MODE_KEY = 'driftline.settings.interiorView';
const isMode = (v: unknown): v is ViewMode => v === 'first' || v === 'third';

let current: ViewMode = 'first';
export const getViewMode = (): ViewMode => current;
/** Stored choice if valid, else first person. Never throws on broken storage. */
export function initViewMode(store: SettingsStore | null): ViewMode {
  try { const v = store?.getItem(VIEW_MODE_KEY); current = isMode(v) ? v : 'first'; } catch { current = 'first'; }
  return current;
}
export function setViewMode(m: ViewMode, store: SettingsStore | null = null): void {
  if (!isMode(m)) return; current = m;
  try { store?.setItem(VIEW_MODE_KEY, m); } catch { /* storage unavailable: the choice lasts for the session */ }
}
