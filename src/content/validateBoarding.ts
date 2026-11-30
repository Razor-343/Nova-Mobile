// Content validation for the boarding table (design 8.2, ISL-59). Called from validatePack when a pack carries `boarding`.
import { BOARD_ROLES, BOARD_TEXT_KEYS, type BoardingContent } from './boarding';

const PLACEHOLDERS = new Set(['ship', 'faction', 'n', 'cr', 'pilot']);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Range rules per tuning key: [min, max]. Shares are 0..1; reputation deltas carry their sign. */
const RANGES: Record<string, [number, number]> = {
  baseStrength: [0.1, 100], minStrength: [0, 100], clampRange: [1, 2000], clampSpeed: [1, 1000], clampSeconds: [0, 60],
  approachRange: [1, 5000], underFireRange: [0, 20000], aidRange: [0, 20000], policeResponse: [0, 10],
  exponent: [0.25, 8], crewFloor: [0, 1], winLoss: [0, 1], repelLoss: [0, 1], repelDefenderLoss: [0, 1], repelHull: [0, 1],
  surrenderBase: [0, 1], surrenderPerRatio: [0, 5], defiantMult: [1, 5], cutShare: [0, 1], cutRisk: [0, 1], cutHull: [0, 1],
  captiveChance: [0, 1], captiveMax: [0, 50], prisonerBounty: [0, 1e6], ransom: [0, 1e6],
  freedRep: [0, 50], releaseRep: [0, 50], kidnapRep: [-50, 0], seizeRep: [-50, 0], pirateTakenRep: [0, 50],
  salvageShare: [0, 1], fenceShare: [0, 1], captureMaxSize: [0, 3],
};

/** Appends errors for `v` (the pack's `boarding` field); `factionIds` are the pack's faction ids. */
export function validateBoarding(v: unknown, factionIds: Set<string>, e: string[]): void {
  const at = 'boarding';
  if (!isObj(v)) { e.push(`${at}: expected object`); return; }
  const b = v as unknown as BoardingContent;
  if (!isObj(b.tuning)) e.push(`${at}.tuning: expected object`);
  else {
    const t = b.tuning as unknown as Record<string, unknown>;
    for (const [k, [lo, hi]] of Object.entries(RANGES)) {
      const x = t[k];
      if (!fin(x)) e.push(`${at}.tuning.${k}: expected a number`);
      else if (x < lo || x > hi) e.push(`${at}.tuning.${k}: ${x} outside ${lo}..${hi}`);
    }
    if (fin(t.minStrength) && fin(t.baseStrength) && t.minStrength >= t.baseStrength) e.push(`${at}.tuning.minStrength: must be below baseStrength`);
    if (fin(t.clampRange) && fin(t.approachRange) && t.approachRange < t.clampRange) e.push(`${at}.tuning.approachRange: must be at least clampRange`);
    const crew = t.crewBySize;
    if (!Array.isArray(crew) || crew.length !== 4 || !crew.every(n => fin(n) && n >= 0)) e.push(`${at}.tuning.crewBySize: expected 4 non-negative numbers (hull size 0..3)`);
    const fill = t.holdFill;
    if (!Array.isArray(fill) || fill.length !== 2 || !fill.every(n => fin(n) && n >= 0 && n <= 1) || fill[0] > fill[1]) e.push(`${at}.tuning.holdFill: expected [min, max] within 0..1`);
    if (!isObj(t.roleMult)) e.push(`${at}.tuning.roleMult: expected object`);
    else {
      for (const r of BOARD_ROLES) { const m = t.roleMult[r]; if (!fin(m) || m < 0) e.push(`${at}.tuning.roleMult.${r}: expected a non-negative number`); }
      for (const k of Object.keys(t.roleMult)) if (!(BOARD_ROLES as readonly string[]).includes(k)) e.push(`${at}.tuning.roleMult: unknown role '${k}'`);
    }
    if (!isObj(t.resolve)) e.push(`${at}.tuning.resolve: expected object`);
    else for (const [k, r] of Object.entries(t.resolve)) {
      if (k !== 'default' && !factionIds.has(k)) e.push(`${at}.tuning.resolve: unknown faction '${k}'`);
      if (!fin(r) || r < 0 || r > 2) e.push(`${at}.tuning.resolve.${k}: expected 0..2`);
    }
  }
  if (!isObj(b.text)) e.push(`${at}.text: expected object`);
  else {
    for (const k of BOARD_TEXT_KEYS) {
      const rows = b.text[k];
      if (!Array.isArray(rows) || !rows.length) { e.push(`${at}.text.${k}: expected a non-empty array of strings`); continue; }
      rows.forEach((s, i) => {
        if (typeof s !== 'string' || !s.trim()) { e.push(`${at}.text.${k}[${i}]: expected text`); return; }
        for (const m of s.matchAll(/\{(\w+)\}/g)) if (!PLACEHOLDERS.has(m[1])) e.push(`${at}.text.${k}[${i}]: unknown placeholder {${m[1]}}`);
      });
    }
    for (const k of Object.keys(b.text)) if (!(BOARD_TEXT_KEYS as readonly string[]).includes(k)) e.push(`${at}.text: unknown key '${k}'`);
  }
  if (!Array.isArray(b.pilots) || !b.pilots.length || !b.pilots.every(n => typeof n === 'string' && n.trim().length > 0 && n.length <= 18)) e.push(`${at}.pilots: expected names of 1..18 characters`);
}
