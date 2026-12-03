// Tutorial runtime (design 7.1): stages the cold open in the arena, watches the player's inputs and the event bus,
// drives the persisted state machine, shows the coach line, and hands the station screens their mentor banner.
// All text comes from the i18n tables. Gameplay code never imports this; panels and main wire it in.
import { app } from '../app';
import { bus } from '../../core/events';
import { t } from '../../core/i18n';
import { angDiff, esc } from '../../core/util';
import { FACTION, SHIP, autoFit } from '../../content/tables';
import { mountDef } from '../../sim/game/arenaCombat';
import { P, Mission, computeStats, cargoUsed, newTut, cargoFree, stats, paxUsed } from '../../sim/game/state';
import { findSite, galaxy, Site } from '../../sim/game/galaxy';
import { accept } from '../../sim/game/missions';
import { applyEvent, inColdOpen, isDone, normalise, stepKey, tipFor, tipKey, markSeen, TutEvent, TipId } from './machine';
import { firstContract, introContracts, isTutMission, planMentor } from './mentor';
import { portraitSvg } from './portrait';
import { gameDay } from '../../sim/clock';

const player = () => app.world.player;
const arena = () => app.world.arena;
const tut = () => P.tut;
const RAIDERS = 2, RAIDER_GUN = 'coil20';
/** The loaner point-defence grid fitted for the pd lesson, and how long the lesson waits for an interception before moving on. */
const PD_LOAN = 'pd1', PD_WAIT = 14, PD_VOLLEY = 3.5, DRIFT_HOLD = 1.5;

let coach: HTMLElement | null = null;
let shownStep = '';
let rot0 = 0, escapeT = 0, forced = 0, raiders: unknown[] = [];
let pdT = 0, pdBase = 0, launcher: ReturnType<typeof arena>['ships'][number] | null = null, coastT = 0, coastV = 0;

/** Called by the host to persist after a step change (main wires save()). */
let persist: () => void = () => { };
export function setPersist(fn: () => void): void { persist = fn; }

/** Starts the tutorial for a brand-new pilot at `home`. Does nothing for a skipped tutorial. */
export function beginTutorial(home: number, skip: boolean): void {
  P.tut = newTut(skip);
  if (skip) return;
  P.tut.mentor = planMentor(P.name, home);
  P.routeTo = P.tut.mentor.sys;
}

/** Wires the runtime to a freshly created world. Safe to call once per world. */
export function initTutorial(): void {
  normalise(tut());
  coach = document.createElement('div'); coach.id = 'coach'; coach.setAttribute('role', 'status'); coach.setAttribute('aria-live', 'polite');
  coach.innerHTML = `<span id="coach-t"></span><button id="coach-skip" type="button">${esc(t('tut.skip'))}</button>`;
  document.getElementById('hud')!.appendChild(coach);
  coach.querySelector('#coach-skip')!.addEventListener('click', skipTutorial);
  bus.on('weaponFired', e => { if (e.shipId === String(player().id)) event('fired'); });
  bus.on('docked', () => event('docked'));
  bus.on('mapToggled', e => { if (e.open) event('mapOpened'); });
  bus.on('jumpArrived', () => onJumped());
  bus.on('missionUpdated', e => {
    const tt = tut();
    if (e.state === 'accepted' && e.id === tt.first) event('accepted');
    if ((e.state === 'complete' || e.state === 'failed') && e.id === tt.first) event('delivered');
    if ((e.state === 'complete' || e.state === 'failed') && tt.loan && e.id === tt.loan.missionId) returnLoan();
  });
  // A save made mid-cold-open restarts the cold open; the later steps resume where they were.
  if (inColdOpen(tut())) { tut().step = 'steer'; dropPdLoan(); stageColdOpen(); }
  else enterStep();
}

/** Applies an event to the persisted state machine and reacts to the new step. */
export function event(ev: TutEvent): void {
  const tt = tut(); const before = tt.step;
  if (!applyEvent(tt, ev)) return;
  if (ev === 'skip') { arena().ambient = true; arena().assist = true; dropPdLoan(); }
  persist(); enterStep(before);
}

export function skipTutorial(): void {
  if (isDone(tut())) return;
  event('skip'); app.toast(t('tut.skipped'));
}

function enterStep(from = ''): void {
  const tt = tut(); const step = tt.step; shownStep = '';
  if (arena()) arena().hullFloor = inColdOpen(tt) ? 0.4 : 0;
  if (step === 'thrust') arena().assist = false; // the Newtonian lesson: no braking until the player lets go and sees the drift
  if (step === 'drift') { coastT = 0; coastV = 0; }
  if (step === 'fire') { arena().assist = true; app.toast(t('tut.assistOn')); spawnRaiders(); }
  if (step === 'pd') startPdLesson();
  if (step === 'escape') { escapeT = 0; forced = 0; dropPdLoan(); }
  if (step === 'dock') { arena().ambient = true; pointAtStation(); }
  if (step === 'contract' && !tt.first && tt.mentor) { tt.first = firstContract(tt.mentor, gameDay())?.id ?? null; }
  if (step === 'branch' && tt.mentor && !tt.intro.length && !tt.picked) tt.intro = introContracts(tt.mentor, gameDay());
  if (step === 'done' && from && from !== 'done') { app.toast(t('tut.done')); }
  renderCoach();
}

// ------------------------------------------------------------------ cold open

function stageColdOpen(): void {
  const a = arena(); a.ambient = false; rot0 = player().rot; escapeT = 0; forced = 0; raiders = [];
  for (const s of a.ships) if (s !== player() && s.ai?.role === 'pirate') s.dead = true;
  renderCoach();
}

/** Fits a point-defence grid the pilot does not own yet, so the lesson can show it working; it is taken off again before the jump. */
function startPdLesson(): void {
  if (!P.mods.includes(PD_LOAN)) { P.mods.push(PD_LOAN); app.world.refit(); }
  const a = arena(), p = player();
  const ang = p.rot + Math.PI * 0.5;
  launcher = a.makeShip(SHIP.cutthroat, [], 'redwake', 'Raider', null, [mountDef('msl127')]);
  launcher.x = p.x + Math.cos(ang) * 700; launcher.z = p.z + Math.sin(ang) * 700; launcher.vx = launcher.vz = 0; launcher.rot = ang + Math.PI;
  raiders.push(launcher);
  pdT = 0; pdBase = a.combatStats.intercepts;
}

function dropPdLoan(): void {
  const i = P.mods.indexOf(PD_LOAN);
  if (i >= 0) { P.mods.splice(i, 1); app.world.refit(); }
  launcher = null;
}

/** One practice missile every few seconds from a raider that never shoots anything else; the lesson ends on the first interception (or after PD_WAIT so no one is stuck). */
function pdTick(dt: number): void {
  const a = arena(); pdT += dt;
  if (a.combatStats.intercepts > pdBase || pdT > PD_WAIT) { event('defended'); return; }
  const m = launcher?.combat.mounts[0];
  if (launcher && m && !launcher.dead && a.missiles.every(x => !x.m.alive) && pdT > 1 && (pdT - 1) % PD_VOLLEY < dt) { m.cooldown = 0; m.rounds = Math.max(m.rounds, 1); a.fireLauncher(launcher, m, player()); }
}

function spawnRaiders(): void {
  const a = arena(), p = player(); raiders = [];
  for (let i = 0; i < RAIDERS; i++) {
    const ang = p.rot + (i - 0.5) * 0.7, d = 650 + i * 120;
    // A fixed kit, the starter's own coilgun: a random fit (arena RNG) can roll a railgun that kites outside the pilot's
    // gun range, and the lesson would never see a shot. They come for the pilot, so the locked one closes into range.
    const r = a.makeShip(SHIP.cutthroat, [], 'redwake', 'Raider', { role: 'pirate', state: 'attack', tgt: p, dest: null, think: 0, leaveA: ang }, [mountDef(RAIDER_GUN)]);
    r.x = p.x + Math.cos(ang) * d; r.z = p.z + Math.sin(ang) * d; r.vx = r.vz = 0; r.rot = ang + Math.PI; r.angry = true;
    raiders.push(r);
  }
  const first = raiders[0] as typeof p; a.target = first;
}

/** Advances the scripted flight each frame (only while the sim is running). */
export function tickTutorial(dt: number): void {
  const tt = tut();
  if (!coach) return;
  const overlayOpen = document.getElementById('overlay')!.classList.contains('open');
  coach.classList.toggle('hide', overlayOpen || isDone(tt));
  if (inColdOpen(tt)) coldOpenTick(dt);
  else if (isDone(tt)) tipTick();
}

function coldOpenTick(dt: number): void {
  const p = player(), tt = tut();
  p.hull = Math.max(p.hull, p.st.hullMax * 0.4); // the opener is a lesson, not a test
  if (tt.step === 'steer' && Math.abs(angDiff(rot0, p.rot)) > 0.5) event('steered');
  else if (tt.step === 'thrust' && Math.hypot(p.vx, p.vz) > 18) event('thrusted');
  else if (tt.step === 'drift') driftTick(dt);
  else if (tt.step === 'pd') pdTick(dt);
  else if (tt.step === 'escape') {
    escapeT += dt;
    const alive = (raiders as { dead: boolean }[]).some(r => !r.dead);
    if (forced === 0 && (escapeT > 7 || !alive)) { driveOff(); forced = 1; }
    else if (forced === 1) forced = 2; // spool on the next frame, once the dead are pruned
    else if (forced === 2 && !arena().jumping) arena().startJump(); // retried each frame until the drive spools
  }
}

/** The drift lesson ends once thrust has been released for a moment and the ship is still moving as fast as it was: the player has seen it coast. */
function driftTick(dt: number): void {
  const p = player(), v = Math.hypot(p.vx, p.vz);
  if (p.thrust > 0 || v <= 18) { coastT = 0; coastV = 0; return; }
  if (coastT === 0) coastV = v;
  coastT += dt;
  if (coastT >= DRIFT_HOLD && v >= coastV * 0.9) event('drifted');
}

/** The forced escape: the station's guns clear the raiders and the ship is carried out to the gate for the next system (ISL-145), so the jump can start. */
function driveOff(): void {
  for (const r of raiders as { dead: boolean }[]) if (!r.dead) arena().damage(r as never, 1e9, null, null);
  const hop = arena().nextHop(), g = galaxy(), p = player();
  if (hop >= 0) { // the jump runs the ship at the next system, so it must start outside the star and facing away from it
    const a = Math.atan2(g[hop].y - g[P.sys].y, g[hop].x - g[P.sys].x), gate = arena().gateTo(hop);
    if (gate) { const at = arena().gatePos(gate); p.x = at.x; p.z = at.z; } // jumps leave from gates: into the gate's mouth
    else { const d = arena().jumpLimit() + 400; p.x = Math.cos(a) * d; p.z = Math.sin(a) * d; }
    p.vx = p.vz = 0; p.rot = a;
  }
  app.toast(t('tut.driven')); app.toast(t('tut.jumpNow'));
}

function onJumped(): void {
  const tt = tut();
  if (tt.step === 'escape') event('escaped'); else event('jumped');
  if (isDone(tt) || tt.step === 'dock') pointAtStation();
}

function pointAtStation(): void {
  const m = tut().mentor; if (!m || P.sys !== m.sys) return;
  const f = findSite(m.site); if (!f) return;
  app.world.nav = app.world.det.bodies[f.body.idx] ?? null;
}

// ------------------------------------------------------------------ coach line

function renderCoach(): void {
  if (!coach) return;
  const key = stepKey(tut()); const el = coach.querySelector('#coach-t') as HTMLElement;
  if (shownStep !== key) { shownStep = key; el.textContent = key ? t(key) : ''; }
  coach.classList.toggle('hide', !key);
}

// ------------------------------------------------------------------ mentor banner and contracts (used by the station screens)

/** Tab the current step wants opened, for a highlight. */
export function hintTab(): string {
  switch (tut().step) { case 'buy': case 'sell': return 'market'; case 'contract': return 'missions'; default: return ''; }
}

/** The mentor strip shown on top of station screens during the mentor steps ('' otherwise). */
export function mentorBanner(site: Site): string {
  const tt = tut(); const m = tt.mentor; const key = stepKey(tt);
  if (!m || !key) return '';
  const accent = FACTION[site.faction]?.color ?? 0x40e0ff;
  const hello = tt.step === 'dock' || (tt.step === 'buy' && site.id === m.site) ? t('tut.hello', { system: galaxy()[site.sysId].name, pilot: P.name, name: m.name }) : t(key);
  return `<div class="mentor" data-tut="${tt.step}"><div class="face">${portraitSvg(m.seed, accent)}</div><div><b>${esc(m.name)}</b><small>${t('tut.mentor')}</small><p>${esc(hello)}</p></div></div>`;
}

/** Contracts the tutorial adds to a station's board: the first delivery at the mentor's station, the intro jobs once offered. */
export function tutorialOffers(site: Site): Mission[] {
  const tt = tut(); const m = tt.mentor; if (!m) return [];
  const out: Mission[] = [];
  if (site.id === m.site && tt.first && tt.step === 'contract' && !P.taken[tt.first]) { const f = firstContract(m, gameDay()); if (f) out.push(f); }
  if (site.id === m.site || tt.step === 'branch') out.push(...tt.intro.filter(x => !P.taken[x.id]));
  return out;
}

/** Why a tutorial contract cannot be taken yet, or ''. The introductory jobs are never held back by pilot rank. */
export function tutorialBlock(m: Mission): string {
  if (P.missions.length >= 8) return 'Mission log full';
  if (m.cargo && m.type !== 'mining' && m.cargo.qty > cargoFree()) return 'Not enough cargo space';
  if (m.pax && m.pax > stats().cabins - paxUsed()) return 'Not enough cabins';
  if (m.type === 'survey' && !stats().scan) return 'Needs a survey scanner';
  return '';
}

/** Accepting an intro contract: marks the pick (finishing the branch step) and lends the Pickaxe for the mining job. Returns an error text or ''. */
export function acceptTutorial(m: Mission): string {
  const blk = tutorialBlock(m); if (blk) return blk;
  if (m.id.startsWith('tut|mine')) { const why = lendPickaxe(m); if (why) return why; }
  accept(m);
  const tt = tut();
  if (tt.intro.some(x => x.id === m.id)) { tt.intro = tt.intro.filter(x => x.id !== m.id); if (!tt.picked) { tt.picked = m.id; event('picked'); } }
  persist();
  return '';
}
export const isTutorialContract = (m: Mission): boolean => isTutMission(m.id);

// ------------------------------------------------------------------ the Pickaxe loaner (design 7.1: "mining job, Pickaxe loaner")

export function lendPickaxe(m: Mission): string {
  const tt = tut(); if (tt.loan) return '';
  const def = SHIP.pickaxe; if (!def) return '';
  const mods = autoFit(def, 3, 11); const st = computeStats(def, mods);
  if (st.cargo < cargoUsed()) return t('tut.loanBlock');
  const old = computeStats(SHIP[P.ship], P.mods), hullF = Math.min(1, P.hull / old.hullMax), fuelF = Math.min(1, P.fuel / old.fuelMax);
  tt.loan = { ship: P.ship, mods: P.mods.slice(), missionId: m.id };
  P.ship = def.id; P.mods = mods; P.hull = Math.max(1, st.hullMax * hullF); P.fuel = st.fuelMax * fuelF;
  app.world.refit(); app.toast(t('tut.loanNote'));
  return '';
}

export function returnLoan(): void {
  const tt = tut(); const l = tt.loan; if (!l) return;
  const cur = computeStats(SHIP[P.ship], P.mods), back = computeStats(SHIP[l.ship], l.mods);
  const hullF = Math.min(1, P.hull / cur.hullMax), fuelF = Math.min(1, P.fuel / cur.fuelMax);
  P.ship = l.ship; P.mods = l.mods.slice(); P.hull = Math.max(1, back.hullMax * hullF); P.fuel = back.fuelMax * fuelF; tt.loan = null;
  for (const id of Object.keys(P.cargo)) { while (P.cargo[id] > 0 && cargoFree() < 0) P.cargo[id]--; if (P.cargo[id] <= 0) delete P.cargo[id]; } // anything the skiff cannot hold is left with the loaner
  app.world.refit(); app.toast(t('tut.loanReturned')); persist();
}

// ------------------------------------------------------------------ contextual tips (design 7.1 step 5)

let lastTipKey = '';
function tipTick(): void {
  const c = app.world.context; const b = c.kind === 'body' ? c.body : undefined;
  const k = b ? `${b.kind}|${b.sub}` : ''; if (k === lastTipKey) return; lastTipKey = k;
  if (b) showTip({ bodyKind: b.kind, sub: b.sub });
}

/** Shows the first-time tip a situation unlocks, once, if tips are on. */
export function showTip(ctx: { bodyKind?: string; sub?: string; customs?: boolean; ruins?: boolean }): void {
  const id: TipId | null = tipFor(tut(), ctx); if (!id) return;
  markSeen(tut(), id); app.toast(t(tipKey(id))); persist();
}

export function setTips(on: boolean): void { tut().tips = on; persist(); }
