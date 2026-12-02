// Galaxy size in saves (Addendum A1). `Player.galaxySize` is an optional field: a save without it is a 180-system galaxy,
// so no save-version bump and no migration step are needed. The formation switch (ISL-145) is set the same way. migrate.ts rebuilds the Player from known fields and checks the
// system id against galaxy().length, so the size has to be set before it runs and put back on the result afterwards.
import type { Player } from '../sim/game/state';
import { galaxy } from '../sim/game/galaxy';
import { LEGACY_SIZE, galaxySize, isGalaxySize, setGalaxySize } from '../sim/game/galaxyScale';
import { isFormed, setFormed } from '../sim/game/formation';

const MINOR_ID = /^m(\d+)-\d+-[a-z]+$/;

/** The size a raw save asks for; anything missing or unknown is the original 180 systems. */
export function sizeOfRaw(raw: unknown): number {
  const v = raw && typeof raw === 'object' ? (raw as { galaxySize?: unknown }).galaxySize : undefined;
  return isGalaxySize(v) ? v : LEGACY_SIZE;
}

/** Whether a raw save's galaxy is formed (ISL-145): saves from v12 on unless they say otherwise; older ones never are (the 11 -> 12 migration). */
export function formedOfRaw(raw: unknown): boolean {
  const o = raw && typeof raw === 'object' ? raw as { v?: unknown; formed?: unknown } : null;
  return !!o && typeof o.v === 'number' && o.v >= 12 && o.formed !== false;
}

/** Ensures the sectors holding any minor-group ids named in the save exist, so those ids resolve as factions while the save is validated. */
function warmMinors(raw: unknown, depth = 0): void {
  if (depth > 4 || !raw || typeof raw !== 'object') return;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    for (const s of [k, v]) { if (typeof s === 'string') { const m = MINOR_ID.exec(s); if (m) void galaxy()[+m[1]]; } }
    if (v && typeof v === 'object') warmMinors(v, depth + 1);
  }
}

/**
 * Runs `migrate` with the galaxy size the save was made at, and stamps the size on the result (omitted at 180, so old
 * saves round-trip unchanged). With `restore` the previously active size is put back afterwards (listing or importing
 * a slot must not change the galaxy of the game in progress).
 */
export function migrateSized(raw: unknown, migrate: (raw: unknown) => Player | null, restore = false): Player | null {
  const before = galaxySize(), wasFormed = isFormed(); const want = sizeOfRaw(raw);
  setGalaxySize(want); setFormed(formedOfRaw(raw));   // the stars, and so the gate network, the save was made with
  let p: Player | null = null;
  try {
    if (want !== LEGACY_SIZE) warmMinors((raw as { rep?: unknown })?.rep);
    p = migrate(raw);
  } finally { if (restore || !p) { setGalaxySize(before); setFormed(wasFormed); } }
  if (p && want !== LEGACY_SIZE) p.galaxySize = want;
  return p;
}
