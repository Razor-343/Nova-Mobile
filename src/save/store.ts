// Persistence (localStorage).
import { P, setPlayer, Player } from '../sim/game/state';
import { migrateSave } from './migrate';

const KEY = 'driftline.save.v1'; // key is kept across versions; the payload carries its own version

/** Saving is refused while the ship is destroyed so a death can never be written to disk. */
export function save() {
  if (!P || !(P.hull > 0)) return;
  try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* storage may be unavailable */ }
}

export function load(): Player | null {
  try {
    const raw = localStorage.getItem(KEY); if (!raw) return null;
    const p = migrateSave(JSON.parse(raw));
    if (p) setPlayer(p);
    return p;
  } catch { return null; }
}
export function hasSave() { try { return !!localStorage.getItem(KEY); } catch { return false; } }
export function wipeSave() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

