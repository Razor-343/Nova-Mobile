// Combat HUD (addendum A5, ISL-34): fire-control presets, per-mount ammo selector, own/target status, lock warning and
// track labels. Reads `arena.combatView()` at ~10 Hz and never writes sim state except through arena.preset / setAmmo.
// Markup is created once with DOM calls; updates go through the write-if-changed helpers in dom.ts.
import type { World } from '../render/scene';
import { t } from '../core/i18n';
import { FIRE_PRESETS, FirePreset, CombatView, ShipStatusView, MountView, OrdnanceView } from '../sim/combat/view';
import { app } from './app';
import { isOpen } from './panels';
import { txt, css, attr, cls, el } from './dom';
import {
  armourCells, damagedComponents, formatTti, FACING_KEYS, labelledTracks, mountRow, nextAmmo, pct, statusFlags, threatSummary, goodLevel, ammoSummary, loadLevel, Level,
} from './combatModel';

const VIEW_PERIOD_MS = 100;
const MAX_TRACK_LABELS = 4;
const LEVEL_COLOR: Record<Level, string> = { ok: '#6fe08a', warn: '#ffc04a', crit: '#ff5a4a' };

interface Bar { root: HTMLElement; fill: HTMLElement; val: HTMLElement }
interface StatusBlock {
  root: HTMLElement; title: HTMLElement; cells: { box: HTMLElement; v: HTMLElement }[]; structure: Bar; heat: Bar; fatigue: Bar;
  radiators: HTMLElement; flags: HTMLElement; comps: HTMLElement; cm: HTMLElement | null;
}
interface MountRowEls { root: HTMLElement; name: HTMLElement; ammo: HTMLButtonElement; rounds: HTMLElement; heat: HTMLElement; heatFill: HTMLElement; state: HTMLElement }

let w: World;
let root: HTMLElement, sum: HTMLElement, warn: HTMLElement, body: HTMLElement, toggle: HTMLButtonElement, mountsBox: HTMLElement;
let selfBlock: StatusBlock, targetBlock: StatusBlock;
let presetBtns: HTMLButtonElement[] = [];
let mountEls: MountRowEls[] = [];
let mountSig = '';
let tracks: HTMLElement[] = [];
let expanded = false;
let lastViewAt = 0;
let view: CombatView | null = null;
let trackOrd: OrdnanceView[] = [];

function bar(parent: HTMLElement, label: string): Bar {
  const row = el('div', 'cb-row', '', parent);
  el('label', '', label, row);
  const track = el('span', 'cb-bar', '', row), fill = el('i', '', '', track);
  const val = el('em', '', '', row);
  return { root: row, fill, val };
}
function setBar(b: Bar, f: number, level: Level) { css(b.fill, 'width', pct(f) + '%'); css(b.fill, 'background', LEVEL_COLOR[level]); txt(b.val, pct(f) + ''); }

function statusBlock(parent: HTMLElement, titleKey: string, withCm: boolean): StatusBlock {
  const rootEl = el('section', 'cb-status', '', parent);
  const title = el('h4', '', t(titleKey), rootEl);
  const grid = el('div', 'cb-armour', '', rootEl);
  grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', t('cmb.armour'));
  // 3x3 cross: fore on top, port | hull | starboard in the middle, aft below. Cells are appended in facing order.
  const pos = ['cb-f', 'cb-p', 'cb-a', 'cb-s'];
  const cells = FACING_KEYS.map((k, i) => {
    const box = el('div', 'cb-cell ' + pos[i], '', grid); box.title = t('cmb.facingFull.' + k);
    el('b', '', t('cmb.facing.' + k), box); const v = el('i', '', '', box); return { box, v };
  });
  const hull = el('div', 'cb-hull', '', grid); void hull;
  const structure = bar(rootEl, t('cmb.structure')), heat = bar(rootEl, t('cmb.heat')), fatigue = bar(rootEl, t('cmb.fatigue'));
  const radiators = el('div', 'cb-line', '', rootEl), flags = el('div', 'cb-flags', '', rootEl), comps = el('div', 'cb-line', '', rootEl);
  const cm = withCm ? el('div', 'cb-line', '', rootEl) : null;
  return { root: rootEl, title, cells, structure, heat, fatigue, radiators, flags, comps, cm };
}

function updateStatus(b: StatusBlock, s: ShipStatusView, cm?: { chaff: number; flare: number; decoy: number }) {
  const cells = armourCells(s);
  cells.forEach((c, i) => {
    css(b.cells[i].box, 'borderColor', c.facing ? '#40e0ff' : 'rgba(120,150,200,.35)'); css(b.cells[i].box, 'background', 'linear-gradient(to top,' + LEVEL_COLOR[c.level] + '55 ' + c.pct + '%,transparent ' + c.pct + '%)');
    txt(b.cells[i].v, String(c.pct));
  });
  setBar(b.structure, s.structure, goodLevel(s.structure));
  setBar(b.heat, s.heatLoad, loadLevel(s.heatLoad));
  setBar(b.fatigue, s.fatigue, loadLevel(s.fatigue));
  txt(b.radiators, t('cmb.radiators', { state: t(s.radiatorsExtended ? 'cmb.out' : 'cmb.in') }));
  txt(b.flags, statusFlags(s).map(f => t('cmb.flag.' + f)).join(' · '));
  const dmg = damagedComponents(s, 3);
  txt(b.comps, dmg.length ? t('cmb.components', { list: dmg.map(c => `${t('cmb.zone.' + c.zone)} ${c.pct}%`).join(', ') }) : t('cmb.componentsOk'));
  if (b.cm && cm) txt(b.cm, t('cmb.cm', cm));
}

export function initCombatHud(world: World) {
  w = world;
  root = el('div', '', '', document.getElementById('hud')!); root.id = 'cmb';
  warn = el('div', 'cb-warn', '', root); warn.id = 'cmb-warn'; warn.setAttribute('role', 'alert');
  body = el('div', 'cb-body', '', root); body.id = 'cmb-body';
  selfBlock = statusBlock(body, 'cmb.self', true);
  mountsBox = el('section', 'cb-mounts', '', body); el('h4', '', t('cmb.mounts'), mountsBox);
  targetBlock = statusBlock(body, 'cmb.target', false);
  sum = el('div', 'cb-sum', '', root); sum.id = 'cmb-sum'; sum.setAttribute('aria-live', 'off');
  toggle = el('button', 'cb-toggle', t('cmb.status'), root); toggle.id = 'cmb-toggle'; toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-controls', 'cmb-body');
  const presets = el('div', 'cb-presets', '', root); presets.id = 'cmb-presets'; presets.setAttribute('role', 'group'); presets.setAttribute('aria-label', t('cmb.presets'));
  presetBtns = FIRE_PRESETS.map(id => {
    const b = el('button', '', t('cmb.preset.' + id), presets); b.dataset.preset = id; b.title = t('cmb.presetName.' + id) + ': ' + t('cmb.presetDesc.' + id);
    b.setAttribute('aria-label', t('cmb.presetName.' + id)); b.setAttribute('aria-pressed', 'false'); return b;
  });
  const tl = el('div', 'cb-tracks', '', document.getElementById('hud')!); tl.id = 'cmb-tracks';
  for (let i = 0; i < MAX_TRACK_LABELS; i++) tracks.push(el('div', 'cb-track', '', tl));

  presets.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button[data-preset]') as HTMLElement | null; if (b) setPreset(b.dataset.preset as FirePreset); });
  toggle.addEventListener('click', () => { expanded = !expanded; applyExpanded(); });
  mountsBox.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button[data-mount]') as HTMLElement | null; if (b) cycleAmmo(Number(b.dataset.mount)); });
  window.addEventListener('keydown', e => {
    if (isOpen() || e.repeat || (e.target as HTMLElement).tagName === 'INPUT') return;
    const i = e.code === 'Digit1' ? 0 : e.code === 'Digit2' ? 1 : e.code === 'Digit3' ? 2 : -1;
    if (i >= 0) setPreset(FIRE_PRESETS[i]);
  });
  applyExpanded();
}

function applyExpanded() {
  css(body, 'display', expanded ? 'block' : 'none');
  toggle.setAttribute('aria-expanded', String(expanded)); txt(toggle, t(expanded ? 'cmb.statusHide' : 'cmb.status'));
}

function setPreset(p: FirePreset) {
  w.arena.preset = p; app.toast(t('cmb.presetSet', { name: t('cmb.presetName.' + p) }));
  presetBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.preset === p)));
}

function cycleAmmo(i: number) {
  const a = w.arena, ship = a.player, m = ship.combat.mounts[i]; if (!m) return;
  const next = nextAmmo(a.availableAmmo(ship, m), m.ammo.id);
  if (!next) { app.toast(t('cmb.ammoOnly', { mount: m.def.weapon.name })); return; }
  if (a.setAmmo(ship, i, next)) app.toast(t('cmb.ammoSwap', { ammo: next.name, mount: m.def.weapon.name })); else app.toast(t('cmb.ammoRefused'));
}

/** Rebuild the mount rows only when the player's mount layout changes (refit); otherwise they are updated in place. */
function syncMountRows(mounts: MountView[]) {
  const sig = mounts.map(m => m.name).join('|');
  if (sig === mountSig) return;
  mountSig = sig;
  for (const r of mountEls) r.root.remove();
  mountEls = mounts.map((m, i) => {
    const row = el('div', 'cb-mount', '', mountsBox);
    const name = el('span', 'cb-mname', m.name, row);
    const ammo = el('button', 'cb-ammo', '', row); ammo.dataset.mount = String(i);
    const rounds = el('span', 'cb-rounds', '', row);
    const heat = el('span', 'cb-bar cb-mheat', '', row), heatFill = el('i', '', '', heat);
    const state = el('span', 'cb-state', '', row);
    return { root: row, name, ammo, rounds, heat, heatFill, state };
  });
}

function updateMounts(mounts: MountView[]) {
  syncMountRows(mounts);
  mounts.forEach((m, i) => {
    const r = mountEls[i], row = mountRow(m);
    txt(r.ammo, m.ammoName); attr(r.ammo, 'title', t('cmb.ammoTitle', { mount: m.name }));
    txt(r.rounds, row.rounds); css(r.heatFill, 'width', row.heat + '%'); css(r.heatFill, 'background', LEVEL_COLOR[row.heatLevel]);
    txt(r.state, t('cmb.mount.' + row.state)); attr(r.state, 'data-state', row.state);
  });
}

/** Call every frame. Pulls a fresh view-model at ~10 Hz, updates the panels, and positions the track labels each frame. */
export function updateCombatHud() {
  const now = performance.now();
  if (!view || now - lastViewAt >= VIEW_PERIOD_MS) {
    lastViewAt = now; view = w.arena.combatView(); w.setCombatView(view, now);
    // Always up in flight (ISL-49): ammo and power matter before a target is locked.
    cls(root, 'active', true);
    const am = ammoSummary(view.self.mounts), pl = w.player, pw = pl.st.ecap ? Math.round(Math.max(0, pl.energy) / pl.st.ecap * 100) : 0;
    txt(sum, (am ? t('cmb.sum.ammo', { rounds: am.rounds, max: am.max }) : t('cmb.sum.ammoInf')) + '\n' + t('cmb.sum.power', { pct: pw }));
    css(sum, 'color', am ? LEVEL_COLOR[am.level] : ''); attr(sum, 'title', t('cmb.sum.title'));
    presetBtns.forEach(b => attr(b, 'aria-pressed', String(b.dataset.preset === view!.preset)));
    updateStatus(selfBlock, view.self, view.self.countermeasures);
    updateMounts(view.self.mounts);
    css(targetBlock.root, 'display', view.target ? 'block' : 'none');
    if (view.target) updateStatus(targetBlock, view.target);
    const th = threatSummary(view.ordnance);
    if (th.locked > 0) { txt(warn, t('cmb.lockTti', { tti: formatTti(th.soonest) })); cls(warn, 'lock', true); css(warn, 'display', 'block'); }
    else if (th.incoming > 0) { txt(warn, t('cmb.incoming', { tti: formatTti(th.soonest) })); cls(warn, 'lock', false); css(warn, 'display', 'block'); }
    else css(warn, 'display', 'none');
    trackOrd = labelledTracks(view.ordnance, MAX_TRACK_LABELS);
  }
  const e = w.combatElapsed(now), W = window.innerWidth, H = window.innerHeight;
  tracks.forEach((d, i) => {
    const o = trackOrd[i]; const s = o && w.project(o.x + o.vx * e, 1, o.z + o.vz * e);
    if (!o || !s || s.x < 0 || s.y < 30 || s.x > W || s.y > H - 20) { css(d, 'display', 'none'); return; }
    css(d, 'display', 'block'); css(d, 'transform', `translate(${Math.round(s.x)}px,${Math.round(s.y)}px) translate(-50%,10px)`);
    cls(d, 'lock', o.lockedOnPlayer); txt(d, `${t('cmb.track.' + o.kind)} ${formatTti(Math.max(0, o.timeToImpact - e))}`);
  });
}
