import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  PROFILES, QUALITIES, detectQuality, effectivePixelRatio, resolveQuality, persistQuality, QUALITY_KEY,
  initQuality, getQuality, setQuality, onQualityChange, SettingsStore,
} from '../src/core/quality';
import { t, hasKey, addLocale, setLocale, getLocale } from '../src/core/i18n';

const mem = (): SettingsStore & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }; };

describe('quality tiers', () => {
  it('Medium matches addendum A2 and Low halves it', () => {
    const m = PROFILES.medium, l = PROFILES.low;
    expect([m.maxProjectiles, m.maxMissiles, m.maxShips]).toEqual([1500, 60, 40]);
    expect([l.maxProjectiles, l.maxMissiles, l.maxShips]).toEqual([750, 30, 20]);
    expect(l.maxParticles).toBe(m.maxParticles / 2); expect(l.maxDebris).toBe(m.maxDebris / 2);
    expect(l.mergeBursts).toBe(true); expect(m.mergeBursts).toBe(false);
  });
  it('tiers are monotonic', () => {
    for (const k of ['pixelRatioCap', 'maxProjectiles', 'maxMissiles', 'maxShips', 'maxParticles', 'maxDebris'] as const)
      expect(PROFILES.low[k] < PROFILES.medium[k] && PROFILES.medium[k] < PROFILES.high[k], k).toBe(true);
  });
  it('pixel ratio is capped by tier and never below 1', () => {
    expect(effectivePixelRatio('low', 3)).toBe(1); expect(effectivePixelRatio('medium', 3)).toBe(1.5); expect(effectivePixelRatio('high', 3)).toBe(2);
    expect(effectivePixelRatio('high', 1)).toBe(1); expect(effectivePixelRatio('high', 0)).toBe(1);
  });
  it('detection hints', () => {
    expect(detectQuality({ cores: 2 })).toBe('low'); expect(detectQuality({ memoryGB: 1 })).toBe('low');
    expect(detectQuality({ cores: 4, mobile: true })).toBe('low'); expect(detectQuality({ cores: 6, memoryGB: 4, mobile: true })).toBe('medium');
    expect(detectQuality({ cores: 8, memoryGB: 8 })).toBe('high'); expect(detectQuality({})).toBe('medium');
  });
  it('a stored choice beats detection; garbage and broken storage fall back', () => {
    const s = mem(); expect(resolveQuality(s, { cores: 2 })).toEqual({ quality: 'low', stored: false });
    persistQuality(s, 'high'); expect(resolveQuality(s, { cores: 2 })).toEqual({ quality: 'high', stored: true });
    s.m.set(QUALITY_KEY, 'ultra'); expect(resolveQuality(s, { cores: 8, memoryGB: 8 }).stored).toBe(false);
    const broken: SettingsStore = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
    expect(resolveQuality(broken, {}).quality).toBe('medium'); expect(persistQuality(broken, 'low')).toBe(false); expect(resolveQuality(null, {}).quality).toBe('medium');
  });
  it('setQuality persists, notifies once per change and ignores invalid values', () => {
    const s = mem(); initQuality(s, {}); expect(getQuality()).toBe('medium');
    const f = vi.fn(); const off = onQualityChange(f);
    setQuality('low', s); setQuality('low', s); setQuality('bogus' as any, s);
    expect(f).toHaveBeenCalledTimes(1); expect(f).toHaveBeenCalledWith('low'); expect(s.m.get(QUALITY_KEY)).toBe('low'); off();
    setQuality('high'); expect(f).toHaveBeenCalledTimes(1); expect(QUALITIES).toContain(getQuality());
  });
});

describe('i18n', () => {
  it('interpolates params and formats numbers', () => { expect(t('start.welcome', { name: 'Ana' })).toContain('Ana'); expect(t('title.tagline', { n: 1200 })).toContain('1,200'); });
  it('missing keys render as the key; unknown params stay visible', () => { expect(t('no.such.key')).toBe('no.such.key'); expect(t('start.arrived')).toContain('{system}'); });
  it('other locales override and fall back to English', () => {
    addLocale('xx', { 'hud.fire': 'FEU' }); setLocale('xx');
    expect(t('hud.fire')).toBe('FEU'); expect(t('hud.map')).toBe('MAP'); setLocale('en'); expect(getLocale()).toBe('en'); expect(t('hud.fire')).toBe('FIRE');
  });
  it('every t("...") key used in src exists in the English table', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
    const missing: string[] = [];
    for (const f of walk('src').filter(f => f.endsWith('.ts'))) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\b(?:t|i18n)\('([a-zA-Z0-9_.]+)'/g)) if (!m[1].endsWith('.') && !hasKey(m[1])) missing.push(`${f}: ${m[1]}`);
    }
    expect(missing).toEqual([]);
    for (const k of ['city', 'colony', 'outpost', 'dig', 'ruins', 'wild', 'station']) expect(hasKey('site.kind.' + k)).toBe(true);
    for (const k of ['market', 'outfit', 'shipyard', 'missions', 'repair', 'fuel', 'bar', 'carto', 'refine', 'black', 'explore', 'drill']) expect(hasKey('svc.' + k)).toBe(true);
    for (const k of QUALITIES) expect(hasKey('quality.' + k)).toBe(true);
    for (const k of ['ship', 'cargo', 'missions', 'factions', 'log', 'game']) expect(hasKey('menu.tab.' + k)).toBe(true);
    for (const k of ['overview', 'services', 'market', 'outfit', 'shipyard', 'missions', 'bar', 'explore']) expect(hasKey('site.tab.' + k)).toBe(true);
  });
});
