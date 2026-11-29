// Save format v2: the on-disk envelope around the versioned Player payload, slot names and the export string.
import { SAVE_VERSION } from '../sim/game/state';
import { hashStr } from '../core/util';

export { SAVE_VERSION };
export type { Player, GalaxyDiff } from '../sim/game/state';

export const FORMAT = 'driftline-save';
/** Version of the envelope itself (not of the Player payload, which carries its own `v`). */
export const ENVELOPE_VERSION = 2;

export const AUTO_SLOTS = ['auto1', 'auto2', 'auto3'] as const;
export const MANUAL_SLOT = 'manual';
export const SLOTS = [...AUTO_SLOTS, MANUAL_SLOT] as const;
export type SlotName = typeof SLOTS[number];

export const KEY_PREFIX = 'driftline.save.';
export const LEGACY_KEY = 'driftline.save.v1'; // the pre-v2 single slot: the bare Player JSON
export const slotKey = (s: SlotName) => KEY_PREFIX + s;
export const CORRUPT_PREFIX = KEY_PREFIX + 'corrupt.';

export interface Envelope { format: typeof FORMAT; v: number; savedAt: number; slot: string; player: unknown; }

export function makeEnvelope(player: unknown, slot: string, savedAt: number): Envelope {
  return { format: FORMAT, v: ENVELOPE_VERSION, savedAt, slot, player };
}

/** Reads stored text: a v2 envelope, or a legacy bare Player object (savedAt 0). Returns null when it is not JSON of either shape. */
export function parseRecord(text: string): { savedAt: number; slot: string; player: unknown } | null {
  let o: any; try { o = JSON.parse(text); } catch { return null; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  if (o.format === FORMAT) {
    if (!Number.isInteger(o.v) || o.v < 1 || o.v > ENVELOPE_VERSION) return null;
    return { savedAt: Number.isFinite(o.savedAt) ? o.savedAt : 0, slot: String(o.slot ?? ''), player: o.player };
  }
  return { savedAt: 0, slot: 'legacy', player: o };
}

// ---- export / import as a copyable string

const PREFIX = 'DLSAVE1.';
const b64 = (s: string) => { const b = new TextEncoder().encode(s); let t = ''; for (const c of b) t += String.fromCharCode(c); return btoa(t); };
const unb64 = (s: string) => { const t = atob(s); const b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return new TextDecoder().decode(b); };

/** `DLSAVE1.<checksum>.<base64 json>`: survives copy and paste; the checksum catches truncation. */
export function encodeExport(env: Envelope): string {
  const body = b64(JSON.stringify(env));
  return `${PREFIX}${hashStr(body).toString(36)}.${body}`;
}
/** Returns the envelope text, or null when the string is damaged. */
export function decodeExport(str: string): string | null {
  const s = str.trim().replace(/\s+/g, '');
  if (!s.startsWith(PREFIX)) return null;
  const rest = s.slice(PREFIX.length); const dot = rest.indexOf('.'); if (dot < 1) return null;
  const sum = rest.slice(0, dot), body = rest.slice(dot + 1);
  if (hashStr(body).toString(36) !== sum) return null;
  try { return unb64(body); } catch { return null; }
}
