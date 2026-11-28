// Pilot rank, skill perks and reputation tiers as menu cards (design 9.1, 9.2). The rules live in src/sim/progression.ts;
// this only formats them.
import { FACTIONS } from '../content/tables';
import { REP_TIER_MIN } from '../content/data/progression';
import { REP_TIERS, REP_TIER_NAME, SKILL_TRACKS, TRACK_NAME, PERKS, MAX_RANK } from '../sim/progression';
import { rankProgress, trackTier, repTier, repUnlocks, factionTitle, playerTitles, tierIndex } from '../sim/progression';
import type { RepTier } from '../sim/progression';
import { P } from '../sim/game/state';
import { t } from '../core/i18n';
import { esc } from '../core/util';
import { bar, facTag } from './widgets';

/** The pilot rank card: rank, XP towards the next rank, and any faction titles held. */
export function rankCard(): string {
  const r = rankProgress(P), span = Number.isFinite(r.next) ? r.next - r.floor : 1, into = Number.isFinite(r.next) ? r.xp - r.floor : 1;
  const titles = playerTitles(P);
  return `<div class="card"><div class="row"><span><b>${t('rank.title', { n: r.rank, max: MAX_RANK })}</b></span><b>${Number.isFinite(r.next) ? t('rank.xp', { xp: Math.round(r.xp), next: Math.round(r.next) }) : t('rank.max')}</b></div>
    ${bar(into / span, '#7aa8ff')}${titles.length ? `<div class="dim">${t('rank.titles')}: ${titles.map(esc).join(', ')}</div>` : ''}</div>`;
}

/** The five skill tracks, each with its five perks (earned by doing the activity, not by spending points). */
export function skillsView(): string {
  return SKILL_TRACKS.map(track => {
    const tier = trackTier(P, track), perks = PERKS.filter(k => k.track === track);
    return `<div class="card"><div class="row"><span><b>${esc(TRACK_NAME[track])}</b> <span class="dim">${Math.round(P.xp[track] || 0)} XP</span></span><b>${tier}/5</b></div>
      <ul class="perks">${perks.map(k => `<li class="${k.tier <= tier ? 'got' : ''}"><b>${esc(k.name)}</b> <span class="dim">${esc(k.desc)}</span></li>`).join('')}</ul></div>`;
  }).join('');
}

const pctOff = (mul: number) => (mul < 1 ? t('rep.discount', { pct: Math.round((1 - mul) * 100) }) : mul > 1 ? t('rep.markup', { pct: Math.round((mul - 1) * 100) }) : t('rep.listPrice'));
/** What a tier grants, as short phrases. */
export function unlockList(faction: string, tier: RepTier): string[] {
  const u = repUnlocks(tier), out = [pctOff(u.priceMul)];
  if (u.factionModules) out.push(t('rep.modules'));
  if (u.factionHullClass) out.push(t('rep.hulls', { n: u.factionHullClass }));
  if (u.factionMissions) out.push(t('rep.missions'));
  if (u.eliteMissions) out.push(t('rep.elite'));
  if (u.title) out.push(t('rep.title', { title: factionTitle(faction) }));
  return out;
}
/** Reputation at which the tier after `tier` begins, or null at Honoured. */
export function nextTierAt(tier: RepTier): { tier: RepTier; at: number } | null {
  const next = REP_TIERS[tierIndex(tier) + 1]; if (!next) return null;
  return { tier: next, at: next === 'neutral' ? REP_TIER_MIN.neutral : next === 'trusted' ? REP_TIER_MIN.trusted : REP_TIER_MIN.honoured };
}

/** Every faction with the player's tier, what it unlocks now and what the next tier would add. */
export function standingView(): string {
  return FACTIONS.map(f => {
    const v = P.rep[f.id] ?? 0, tier = repTier(v), nx = nextTierAt(tier);
    const have = new Set(unlockList(f.id, tier)), more = nx ? unlockList(f.id, nx.tier).filter(x => !have.has(x)) : [];
    return `<div class="card"><div class="row"><span>${facTag(f.id)} <b>${esc(f.name)}</b></span><b class="tier ${tier}">${esc(REP_TIER_NAME[tier])} (${Math.round(v)})</b></div>
      <div class="dim">${esc(f.desc)}</div><div class="chipsrow">${unlockList(f.id, tier).map(x => `<span class="chip good">${esc(x)}</span>`).join('')}</div>
      ${nx && more.length ? `<div class="dim">${t('rep.next', { tier: esc(REP_TIER_NAME[nx.tier]), at: nx.at })}: ${more.map(esc).join(', ')}</div>` : ''}</div>`;
  }).join('');
}
