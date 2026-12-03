// ISL-209: player-chosen holding names, generated suggestions that never repeat, rename.
import { describe, it, expect } from 'vitest';
import { claimGround, claimOrbit, newGame } from './helpers';
import { P } from '../../src/sim/game/state';
import { HOLDING_NAME_MAX, checkHoldingName, claim, renameHolding, suggestHoldingName } from '../../src/sim/game/bases';
import { claimCard } from '../../src/ui/basesPanel';

describe('holding names', () => {
  it('validates: trims, collapses spaces, refuses empty, over-long and duplicate names; refuses angle brackets', () => {
    const c = newGame(5e6);
    expect(checkHoldingName('  Rusty   Nail \n')).toEqual({ ok: true, name: 'Rusty Nail' });
    expect(checkHoldingName('   ').ok).toBe(false);
    expect(checkHoldingName(undefined).ok).toBe(false);
    expect(checkHoldingName('x'.repeat(HOLDING_NAME_MAX)).ok).toBe(true);
    expect(checkHoldingName('x'.repeat(HOLDING_NAME_MAX + 1)).ok).toBe(false);
    expect(checkHoldingName('<b>Hi</b>').ok).toBe(false);
    expect(checkHoldingName(`Dock "7" & Sons`)).toEqual({ ok: true, name: 'Dock "7" & Sons' });
    const h = claimOrbit(c.orbit);
    expect(checkHoldingName(h.name.toUpperCase()).ok).toBe(false);
    expect(checkHoldingName(h.name, h).ok).toBe(true); // renaming to its own name is fine
  });

  it('claim takes the typed name; an invalid name aborts the claim with no charge', () => {
    const c = newGame(5e6); const before = P.credits;
    expect(claim(c.orbit, 'orbit', '  ').ok).toBe(false);
    expect(P.credits).toBe(before); expect(P.bases.list).toHaveLength(0);
    expect(claim(c.orbit, 'orbit', 'Home Plate').ok).toBe(true);
    expect(P.bases.list[0].name).toBe('Home Plate'); expect(P.credits).toBeLessThan(before);
  });

  it('suggestions come from the name generator and never repeat a name the player holds', () => {
    const c = newGame(5e6); const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const s = suggestHoldingName(c.ground, i % 2 ? 'station' : 'outpost'); expect(seen.has(s.toLowerCase())).toBe(false); seen.add(s.toLowerCase());
      expect(s).toMatch(/ (Outpost|Station)$/);
      P.bases.list.push({ name: s } as never);
    }
    expect(new Set([...seen].map(n => n.split(' ')[0])).size).toBeGreaterThan(40); // a wide pool, not 12 words
  });

  it('the suggestion skips a name already in use, even when the generator would pick it again', () => {
    const c = newGame(5e6); const first = suggestHoldingName(c.orbit, 'station');
    P.bases.list.push({ name: first.toUpperCase() } as never);
    expect(suggestHoldingName(c.orbit, 'station').toLowerCase()).not.toBe(first.toLowerCase());
  });

  it('two default claims do not share a name', () => {
    const c = newGame(5e6); const a = claimOrbit(c.orbit), b = claimGround(c);
    expect(a.name).not.toBe(b.name);
  });

  it('renames, updates the station body, and rejects bad names', () => {
    const c = newGame(5e6); const h = claimOrbit(c.orbit), other = claimGround(c);
    expect(renameHolding(h, 'Lantern Rest').ok).toBe(true); expect(h.name).toBe('Lantern Rest');
    expect(renameHolding(h, '').ok).toBe(false); expect(h.name).toBe('Lantern Rest');
    expect(renameHolding(h, other.name).ok).toBe(false);
    expect(renameHolding(h, 'y'.repeat(40)).ok).toBe(false);
  });

  it('the claim card escapes a name it shows', () => {
    const c = newGame(5e6); claimOrbit(c.orbit); renameHolding(P.bases.list[0], 'img src=x onerror=1 &"');
    const html = claimCard(c.orbit, 'orbit'); expect(html).not.toContain('&"'); expect(html).toContain('&amp;&quot;');
  });

  it('action messages escape the name (they are rendered as HTML)', () => {
    const c = newGame(5e6); const r = claim(c.orbit, 'orbit', 'Dock &copy;');
    expect(r.ok).toBe(true); expect(r.msg).toContain('Dock &amp;copy;'); expect(r.msg).not.toContain('Dock &copy;');
    const h = P.bases.list[0]; const r2 = renameHolding(h, 'Pier &amp; Co');
    expect(r2.msg).toContain('Pier &amp;amp; Co');
    expect(claim(c.ground, 'ground', 'pier &amp; co').msg).toContain('pier &amp;amp; co');
  });
});
