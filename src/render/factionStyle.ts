// Faction design language for hulls and stations (ISL-53, addendum B2, building on design 4.3). Each major faction has a shape
// vocabulary (section profile, preferred forward sections, wings and hab parts), a decal set, and a detail density. The palette and
// the panel livery stay in materials.ts (HULL_SETS). Minor groups reuse the parent culture picked from their style, plus a twist.
import { FACTION } from '../content/tables';
import { hashStr } from '../core/util';

export type Cross = 'angular' | 'round' | 'ragged';
export type FwdKind = 'bridge' | 'prow' | 'dish' | 'cockpit';
export type WingKind = 'swept' | 'pylon' | 'fin' | 'strake' | 'none';
export type HabKind = 'ring' | 'wheel' | 'modules' | 'none';
export type DecalKind = 'stripe' | 'chevron' | 'roundel' | 'hazard' | 'glyph' | 'cross';

export interface FactionStyle {
  cross: Cross;
  fwd: FwdKind[]; wings: WingKind[]; hab: HabKind[];
  decal: DecalKind;
  /** Greeble density multiplier (1 = default). */
  detail: number;
  /** Beam (width) multiplier on the hull's proportions. */
  beam: number;
  /** Adds spikes and jutting plates (raiders, cults). */
  jagged?: boolean;
}

const S = (cross: Cross, fwd: FwdKind[], wings: WingKind[], hab: HabKind[], decal: DecalKind, detail = 1, beam = 1, jagged = false): FactionStyle =>
  ({ cross, fwd, wings, hab, decal, detail, beam, ...(jagged ? { jagged } : {}) });

/** One entry per major faction (and 'independent', 'player', 'ally'). A test asserts every major faction has one. */
export const FACTION_STYLES: Record<string, FactionStyle> = {
  concord:     S('round',   ['bridge', 'cockpit'], ['swept', 'strake'], ['ring', 'modules'], 'stripe', 0.8, 1),
  hegemony:    S('angular', ['prow', 'bridge'],    ['strake', 'fin'],   ['none'],            'chevron', 1.3, 0.9),
  combine:     S('angular', ['bridge', 'cockpit'], ['pylon', 'none'],   ['modules'],         'hazard', 1.1, 1.15),
  freehold:    S('ragged',  ['cockpit', 'dish'],   ['pylon', 'fin'],    ['modules', 'none'], 'roundel', 1.2, 1),
  covenant:    S('round',   ['dish', 'cockpit'],   ['swept', 'none'],   ['ring', 'wheel'],   'glyph', 0.6, 0.9),
  drift:       S('round',   ['cockpit', 'dish'],   ['pylon', 'none'],   ['wheel', 'modules'], 'roundel', 1.1, 1.1),
  redwake:     S('ragged',  ['prow', 'cockpit'],   ['fin', 'strake'],   ['none'],            'cross', 1.3, 0.95, true),
  ashen:       S('angular', ['prow', 'dish'],      ['fin', 'strake'],   ['none'],            'glyph', 1, 0.85, true),
  korvane:     S('angular', ['bridge', 'prow'],    ['pylon', 'none'],   ['modules', 'none'], 'stripe', 1.1, 1.1),
  helix:       S('round',   ['dish', 'bridge'],    ['swept', 'none'],   ['ring', 'modules'], 'cross', 0.6, 1),
  ironvein:    S('ragged',  ['prow', 'cockpit'],   ['pylon', 'none'],   ['modules', 'none'], 'hazard', 1.3, 1.15),
  aurelian:    S('round',   ['bridge', 'cockpit'], ['swept', 'strake'], ['ring', 'wheel'],   'chevron', 0.7, 1),
  thalassa:    S('round',   ['bridge', 'prow'],    ['fin', 'strake'],   ['modules', 'none'], 'stripe', 0.9, 1.05),
  orison:      S('round',   ['dish', 'bridge'],    ['none', 'swept'],   ['ring', 'wheel'],   'cross', 0.6, 1),
  vesper:      S('round',   ['dish', 'cockpit'],   ['swept', 'none'],   ['ring', 'none'],    'roundel', 0.7, 0.9),
  kestrel:     S('angular', ['cockpit', 'prow'],   ['swept', 'strake'], ['none'],            'chevron', 1, 0.9),
  brandt:      S('angular', ['bridge', 'prow'],    ['pylon', 'none'],   ['modules', 'none'], 'hazard', 1.2, 1.15),
  quorum:      S('round',   ['bridge', 'dish'],    ['strake', 'none'],  ['ring', 'modules'], 'stripe', 0.8, 1),
  stellan:     S('angular', ['prow', 'bridge'],    ['fin', 'strake'],   ['none'],            'chevron', 1.2, 0.95),
  tessera:     S('round',   ['dish', 'cockpit'],   ['none', 'strake'],  ['ring', 'none'],    'glyph', 0.7, 0.95),
  longhaul:    S('angular', ['bridge', 'cockpit'], ['pylon', 'none'],   ['modules', 'none'], 'stripe', 1.1, 1.2),
  rimward:     S('ragged',  ['cockpit', 'bridge'], ['swept', 'pylon'],  ['modules', 'none'], 'roundel', 1, 1),
  sable:       S('angular', ['prow', 'cockpit'],   ['fin', 'swept'],    ['none'],            'glyph', 0.9, 0.85, true),
  cinder:      S('ragged',  ['prow', 'bridge'],    ['fin', 'strake'],   ['none'],            'cross', 1.3, 1, true),
  gravewind:   S('ragged',  ['prow', 'cockpit'],   ['fin', 'pylon'],    ['none'],            'cross', 1.2, 0.95, true),
  independent: S('angular', ['cockpit', 'bridge'], ['swept', 'pylon', 'none'], ['modules', 'none'], 'stripe', 1, 1),
};
FACTION_STYLES.player = { ...FACTION_STYLES.concord, decal: 'chevron' };
FACTION_STYLES.ally = FACTION_STYLES.player;

const MAJORS = Object.keys(FACTION_STYLES).filter(k => k !== 'player' && k !== 'ally' && k !== 'independent');

/** The style a faction id resolves to, and the major culture behind it. */
export interface ResolvedStyle { style: FactionStyle; parent: string; /** 0 for majors; minor groups get a deterministic twist index 1..3. */ twist: number }

const cache = new Map<string, ResolvedStyle>();
export function resolveStyle(faction: string): ResolvedStyle {
  const hit = cache.get(faction); if (hit) return hit;
  let out: ResolvedStyle;
  const direct = FACTION_STYLES[faction];
  if (direct) out = { style: direct, parent: faction, twist: 0 };
  else {
    // A minor group (generators.ts) records only a hull shape, not its parent, so the parent culture is the major faction
    // whose authored style matches that shape (picked by the id hash); an unknown id falls back to the independents.
    const shape = FACTION[faction]?.style, h = hashStr(faction);
    const kin = MAJORS.filter(m => FACTION[m]?.style === shape);
    const parent = kin.length ? kin[h % kin.length] : 'independent';
    const base = FACTION_STYLES[parent], twist = 1 + (h >>> 8) % 3;
    const decals: DecalKind[] = ['stripe', 'chevron', 'roundel', 'hazard', 'glyph', 'cross'];
    // The twist: a different decal, a slightly different beam, and the alternate forward section first.
    out = { parent, twist, style: { ...base, decal: decals[(decals.indexOf(base.decal) + twist) % decals.length], beam: base.beam * (0.92 + 0.06 * twist), fwd: [...base.fwd].reverse() } };
  }
  cache.set(faction, out); return out;
}

export const missingStyles = (ids: readonly string[]): string[] => ids.filter(id => !FACTION_STYLES[id]);
