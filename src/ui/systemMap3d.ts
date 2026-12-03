// The 3D system map (ISL-147, Addendum E3). Zoom from the whole system down to a single station, rotate the view in 3D, tap a
// body to focus on it, tap empty space to pick a coordinate: set a course there, or (for a station) place a claim there. Belts and
// rings show their named entry points. Bodies sit at their true heights above or below the flight plane, on their real tilted
// orbits; structures sit in their layers. Canvas drawing over the arena's state; every rule (where a point goes, whether a
// station may stand there) is asked of src/sim (navPoints.ts, placement.ts via bases.ts).
import type { Arena } from '../sim/game/arena';
import type { RealDetail, RealGameBody } from '../sim/game/realDetail';
import { KM_PER_GU, auToGu, distanceReadout, kmToGu } from '../sim/game/scale';
import { PHYS } from '../content/data/astro';
import { primaryPosAU, relPosAU } from '../sim/game/systemGen';
import { LAYER_GU, isStructure } from '../sim/game/layers';
import { NavPoint, beltEntries, navPointGu, pointAt } from '../sim/game/navPoints';
import { claim, placeBlock } from '../sim/game/bases';
import { galaxyNow } from '../sim/game/clock';
import { MAP, MapFrame, MapView, project, spanFor, unprojectPlane, zoomSpan } from './systemMapModel';
import { esc, hex } from '../core/util';
import { btn } from './widgets';

type Sel = { kind: 'body'; idx: number } | { kind: 'point'; pt: NavPoint } | { kind: 'entry'; pt: NavPoint };
const mv: MapView & { focus: number; sys: number; sel: Sel | null } = { yaw: 0.35, pitch: 1.0, spanKm: 0, focus: 0, sys: -1, sel: null };

const systemSpanKm = (det: RealDetail) => Math.max(det.real.bounds.planetaryAU, det.real.hzAU[1]) * PHYS.AU_KM * 1.15;
const maxSpanKm = (det: RealDetail) => Math.max(det.real.bounds.gravEdgeAU, det.real.bounds.heliopauseAU) * PHYS.AU_KM;

/** Resets the view when the map opens in a new system. */
function sync(arena: Arena): RealDetail | null {
  const rs = arena.real; if (!rs) return null;
  if (mv.sys !== rs.det.sys.id || mv.focus >= rs.det.bodies.length) { mv.sys = rs.det.sys.id; mv.focus = 0; mv.spanKm = systemSpanKm(rs.det); mv.sel = null; }
  return rs.det;
}

/** True 3D position (gu: x, z in the arena, h the true height) of the point body `idx`'s orbits are centred on. */
function centre3(det: RealDetail, idx: number, t: number): [number, number, number] {
  const b = det.bodies[idx];
  if (idx !== 0 || det.real.binary?.type !== 'P') return [b.x, b.z, b.h ?? 0];
  const [px, pz, ph] = primaryPosAU(det.real, t);
  return [b.x - auToGu(px), b.z - auToGu(pz), (b.h ?? 0) - auToGu(ph)];
}
/** Drawn height of a body (gu): its true height, plus its layer for a structure. */
const height = (b: RealGameBody) => (b.h ?? 0) + (isStructure(b) ? (b.layer ?? 0) * LAYER_GU : 0);

/** Widest orbit (km) of anything circling body idx, for the zoom that shows it with its moons and stations. */
function widestOrbitKm(det: RealDetail, idx: number): number {
  let w = 0;
  for (const c of det.bodies) if (c.parent === idx && c.idx !== idx && c.idx !== 0) w = Math.max(w, c.orbit && !isStructure(c) ? c.orbit.aAU * (1 + c.orbit.e) * PHYS.AU_KM : c.orbitR * KM_PER_GU);
  return w;
}

interface Drawn { x: number; y: number; r: number; sel: Sel }
let drawn: Drawn[] = [];
let frame: MapFrame = { cx: 0, cy: 0, R: 1 };

/** The map card for the system screen: the canvas, its controls and what is selected. */
export function systemMapCard(arena: Arena): string {
  const det = sync(arena); if (!det) return '';
  const focus = det.bodies[mv.focus];
  const ctl = `<div class="row smap-ctl">${btn('−', 'smzoom', -1, 'sm', '', 'aria-label="Zoom out"')}${btn('+', 'smzoom', 1, 'sm', '', 'aria-label="Zoom in"')}${btn('System', 'smfocus', 0, 'sm')}${btn('Tilt', 'smtilt', '', 'sm')}<span class="dim">Focus: ${esc(focus.name)} · ${distanceReadout(mv.spanKm).main} across</span></div>`;
  return `<div class="card"><canvas id="smap" class="schart smap" aria-label="3D system map"></canvas>${ctl}${selCard(arena, det)}</div>`;
}

function selCard(arena: Arena, det: RealDetail): string {
  const s = mv.sel; if (!s) return '<div class="dim">Drag to rotate, pinch or scroll to zoom. Tap a body to focus on it; tap empty space to pick a coordinate.</div>';
  if (s.kind === 'body') {
    const b = det.bodies[s.idx]; if (!b) return '';
    return `<div class="row"><span><b>${esc(b.name)}</b></span>${s.idx === 0 ? '' : btn('Set course', 'smbody', s.idx, 'sm pri')}</div>`;
  }
  const pt = s.pt, t = galaxyNow(), [x, z] = navPointGu(det, pt, t);
  let place = '';
  if (s.kind === 'point') {
    const why = placeBlock(det, x, z, t, arena.gates.map(g => g.r * KM_PER_GU)).why;
    place = why ? `<div class="dim">Station here: ${esc(why)}</div>` : `<div class="row"><span class="dim">Free for a station</span>${btn('Claim station here', 'smplace', '', 'sm')}</div>`;
  }
  return `<div class="row"><span><b>${esc(pt.name)}</b></span>${btn('Set course', 'smgo', '', 'sm pri')}</div>${place}`;
}

/** Draws the map into canvas #smap and wires its pointer handlers. `refresh` re-renders the card (selection changed). */
export function drawSystemMap3d(arena: Arena, refresh: () => void): void {
  const c = document.getElementById('smap') as HTMLCanvasElement | null; const det = sync(arena); if (!c || !det) return;
  const draw = () => paint(c, arena, det);
  draw();
  const ptrs = new Map<number, { x: number; y: number }>();
  let down: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null, pinch = 0, pinchSpan = 0;
  const gap = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  c.onpointerdown = e => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); c.setPointerCapture?.(e.pointerId);
    if (ptrs.size === 2) { pinch = gap(); pinchSpan = mv.spanKm; down = null; } else down = { x: e.clientX, y: e.clientY, yaw: mv.yaw, pitch: mv.pitch, moved: false };
  };
  c.onpointermove = e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2 && pinch > 0) { mv.spanKm = Math.min(maxSpanKm(det), Math.max(MAP.minSpanKm, pinchSpan * pinch / Math.max(1, gap()))); draw(); return; }
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.abs(dx) + Math.abs(dy) > 8) down.moved = true;
    if (!down.moved) return;
    mv.yaw = down.yaw + dx * 0.008; mv.pitch = Math.min(MAP.pitchMax, Math.max(MAP.pitchMin, down.pitch - dy * 0.006)); draw();
  };
  const end = (e: PointerEvent) => {
    const was = ptrs.size; ptrs.delete(e.pointerId); if (was === 2) { pinch = 0; down = null; return; }
    if (down && !down.moved && e.type === 'pointerup') {
      const r = c.getBoundingClientRect(); tap(arena, det, e.clientX - r.left, e.clientY - r.top); down = null; refresh(); return;
    }
    down = null;
  };
  c.onpointerup = end; c.onpointercancel = end;
  c.onwheel = e => { e.preventDefault(); mv.spanKm = zoomSpan(mv.spanKm, e.deltaY < 0 ? 1 : -1, maxSpanKm(det)); draw(); };
}

/** A tap at canvas point (px, py): a drawn object focuses / selects it; empty space picks the flight-plane coordinate under it. */
export function tap(arena: Arena, det: RealDetail, px: number, py: number): void {
  let best: Drawn | null = null, bd = MAP.pickPx * MAP.pickPx;
  for (const d of drawn) { const q = (d.x - px) ** 2 + (d.y - py) ** 2 - d.r * d.r; if (q < bd) { bd = q; best = d; } }
  if (best) {
    mv.sel = best.sel;
    if (best.sel.kind === 'body') focusOn(det, best.sel.idx);
    return;
  }
  const t = galaxyNow(), [fx, fz] = centre3(det, mv.focus, t), [kx, kz] = unprojectPlane(px, py, mv, frame);
  mv.sel = { kind: 'point', pt: pointAt(det, fx + kmToGu(kx), fz + kmToGu(kz), t) };
}

/** Focus the map on body idx, zoomed to show what circles it (the star: the whole planetary zone). */
export function focusOn(det: RealDetail, idx: number): void {
  mv.focus = idx;
  mv.spanKm = idx === 0 ? systemSpanKm(det) : spanFor(det.bodies[idx].radiusKm, widestOrbitKm(det, idx));
}

function paint(c: HTMLCanvasElement, arena: Arena, det: RealDetail): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight; c.width = W * dpr; c.height = H * dpr;
  const x = c.getContext('2d'); if (!x) return;
  x.scale(dpr, dpr);
  frame = { cx: W / 2, cy: H / 2, R: Math.min(W, H) / 2 - 12 };
  const t = galaxyNow(), [Fx, Fz, Fh] = centre3(det, mv.focus, t);
  const rel = (gx: number, gz: number, gh: number): [number, number, number] => [(gx - Fx) * KM_PER_GU, (gz - Fz) * KM_PER_GU, (gh - Fh) * KM_PER_GU];
  const P = (gx: number, gz: number, gh: number) => project(rel(gx, gz, gh), mv, frame);
  drawn = [];
  x.fillStyle = '#04060c'; x.fillRect(0, 0, W, H);
  // The flight plane: rings at whole powers of ten of km around the focus, labelled.
  x.font = '10px system-ui, sans-serif'; x.textAlign = 'left';
  for (let k = Math.ceil(Math.log10(mv.spanKm / 1e3)); k <= Math.log10(mv.spanKm); k++) {
    const r = 10 ** k; ring(x, i => { const a = i / 48 * Math.PI * 2; return project([Math.cos(a) * r, Math.sin(a) * r, 0], mv, frame); }, 48, 'rgba(90,120,170,0.18)');
    const [lx, ly] = project([r, 0, 0], mv, frame); x.fillStyle = 'rgba(120,150,200,0.55)'; x.fillText(distanceReadout(r).main, lx + 3, ly);
  }
  // Belts and rings: inner and outer edges around their centre; entry points on them.
  for (const gb of det.belts) {
    const ci = gb.belt.kind === 'ring' ? gb.parentIdx : 0, [cx, cz, ch] = centre3(det, ci, t);
    for (const r of [gb.inner, gb.outer]) ring(x, i => { const a = i / 64 * Math.PI * 2; return P(cx + Math.cos(a) * r, cz + Math.sin(a) * r, ch); }, 64, gb.belt.kind === 'ring' ? 'rgba(220,210,170,0.35)' : 'rgba(170,150,120,0.35)');
  }
  for (const pt of beltEntries(det)) {
    const [gx, gz] = navPointGu(det, pt, t), ch = centre3(det, pt.host, t)[2], [sx, sy] = P(gx, gz, ch);
    x.fillStyle = '#d8c38a'; x.fillRect(sx - 3, sy - 3, 6, 6); label(x, pt.name, sx + 5, sy - 4, 'rgba(216,195,138,0.85)');
    drawn.push({ x: sx, y: sy, r: 3, sel: { kind: 'entry', pt } });
  }
  // Orbits: natural bodies on their tilted ellipses around their parent; structures on circles in their layer.
  for (const b of det.bodies) {
    if (b.idx === 0 || b.realKind === 'patch') continue;
    const pc = b.realKind === 'companion' ? centre3(det, 0, t) : b.parent === 0 ? centre3(det, 0, t) : [det.bodies[b.parent].x, det.bodies[b.parent].z, det.bodies[b.parent].h ?? 0] as [number, number, number];
    if (b.orbit && !isStructure(b)) {
      const o = b.orbit;
      // The companion's path is around the primary, which itself swings about the barycentre: drawn around the primary.
      const base = b.realKind === 'companion' ? [det.bodies[0].x, det.bodies[0].z, det.bodies[0].h ?? 0] : pc;
      ring(x, i => { const [ox, oz, oh] = relPosAU(o, t + o.periodS * i / 96); return P(base[0] + auToGu(ox), base[1] + auToGu(oz), base[2] + auToGu(oh)); }, 96, b.kind === 'moon' ? 'rgba(120,150,200,0.18)' : 'rgba(120,150,200,0.3)');
    } else if (isStructure(b) && !b.orbit) {
      const hh = pc[2] + (b.layer ?? 0) * LAYER_GU;
      ring(x, i => { const a = i / 48 * Math.PI * 2; return P(pc[0] + Math.cos(a) * b.orbitR, pc[1] + Math.sin(a) * b.orbitR, hh); }, 48, b.holding !== undefined ? 'rgba(111,224,138,0.35)' : 'rgba(170,170,170,0.22)');
    }
  }
  // Bodies, far to near, at their true heights (a stem down to the plane shows how far above or below it they are).
  const items = det.bodies.filter(b => b.realKind !== 'patch').map(b => { const p = P(b.x, b.z, height(b)); return { b, p }; }).sort((a, b) => a.p[2] - b.p[2]);
  const taken: [number, number, number, number][] = [];
  for (const { b, p } of items) {
    const [sx, sy] = p, [px, py] = P(b.x, b.z, Fh);
    if (Math.abs(sy - py) > 2) { x.strokeStyle = 'rgba(160,180,220,0.25)'; x.setLineDash([2, 3]); x.beginPath(); x.moveTo(sx, sy); x.lineTo(px, py); x.stroke(); x.setLineDash([]); }
    const edge = P(b.x + b.radius, b.z, height(b)), rpx = Math.max(b.kind === 'star' ? 5 : isStructure(b) ? 2.5 : 3, Math.hypot(edge[0] - sx, edge[1] - sy));
    x.fillStyle = isStructure(b) ? (b.holding !== undefined ? '#6fe08a' : '#c9ced8') : hex(b.color);
    x.beginPath(); x.arc(sx, sy, Math.min(rpx, frame.R), 0, Math.PI * 2); x.fill();
    if (arena.nav === b) { x.strokeStyle = '#7fd8ff'; x.lineWidth = 2; x.beginPath(); x.arc(sx, sy, rpx + 5, 0, Math.PI * 2); x.stroke(); x.lineWidth = 1; }
    drawn.push({ x: sx, y: sy, r: Math.min(rpx, 40), sel: { kind: 'body', idx: b.idx } });
    const w = x.measureText(b.name).width, lx = sx + rpx + 3, ly = sy + 3;
    const important = b.kind === 'star' || b.kind === 'planet' || b.idx === mv.focus || b.parent === mv.focus || arena.nav === b;
    if (important && taken.every(([l, tp, r, bt]) => lx + w < l || lx > r || ly < tp || ly - 10 > bt)) { label(x, b.name, lx, ly, 'rgba(220,230,250,0.9)'); taken.push([lx, ly - 10, lx + w, ly]); }
  }
  // Gates beside the star, the ship, the nav target and the picked point.
  const [sx0, sz0, sh0] = [det.bodies[0].x, det.bodies[0].z, det.bodies[0].h ?? 0];
  for (const g of arena.gates) { const [gx, gy] = P(sx0 + g.ox, sz0 + g.oz, sh0); x.strokeStyle = g.trunk ? '#ffc46a' : '#7fd8ff'; x.strokeRect(gx - 4, gy - 4, 8, 8); }
  const pl = arena.player, fh = arena.real?.frameBody.h ?? 0, [shx, shy] = P(pl.x, pl.z, fh);
  x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(shx + Math.cos(pl.rot) * 7, shy + Math.sin(pl.rot) * 7 * Math.sin(mv.pitch)); x.lineTo(shx - 4, shy - 4); x.lineTo(shx - 4, shy + 4); x.closePath(); x.fill();
  const np = arena.activeNavPoint ?? (mv.sel && mv.sel.kind !== 'body' ? mv.sel.pt : null);
  if (np) { const [gx, gz] = navPointGu(det, np, t), [px, py] = P(gx, gz, centre3(det, np.host, t)[2]); cross(x, px, py, arena.activeNavPoint === np ? '#7fd8ff' : '#ffffff'); }
}

function ring(x: CanvasRenderingContext2D, at: (i: number) => [number, number, number], n: number, style: string): void {
  x.strokeStyle = style; x.beginPath();
  for (let i = 0; i <= n; i++) { const [px, py] = at(i % n); if (i === 0) x.moveTo(px, py); else x.lineTo(px, py); }
  x.stroke();
}
function label(x: CanvasRenderingContext2D, s: string, px: number, py: number, style: string): void { x.fillStyle = style; x.fillText(s, px, py); }
function cross(x: CanvasRenderingContext2D, px: number, py: number, style: string): void {
  x.strokeStyle = style; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px - 7, py); x.lineTo(px + 7, py); x.moveTo(px, py - 7); x.lineTo(px, py + 7); x.stroke(); x.lineWidth = 1;
}

/** Actions of the map card. `say` shows a toast, `refresh` re-renders the card, `close` closes the screen. */
export function initSystemMapActs(acts: Record<string, (v: string) => void>, d: { arena: () => Arena; refresh: () => void; close: () => void; say: (m: string) => void }): void {
  const det = () => sync(d.arena());
  acts.smzoom = v => { const dt = det(); if (!dt) return; mv.spanKm = zoomSpan(mv.spanKm, +v, maxSpanKm(dt)); d.refresh(); };
  acts.smfocus = v => { const dt = det(); if (!dt) return; focusOn(dt, +v); mv.sel = null; d.refresh(); };
  acts.smtilt = () => { mv.pitch = mv.pitch > 1.3 ? 0.6 : MAP.pitchMax; d.refresh(); };
  acts.smbody = v => { const a = d.arena(), dt = det(); if (!dt) return; const b = dt.bodies[+v]; if (!b) return; a.nav = b; a.autopilot = true; d.close(); d.say(`Autopilot: ${b.name}`); };
  acts.smgo = () => { const s = mv.sel; if (!s || s.kind === 'body') return; const m = d.arena().navToPoint(s.pt, true); d.close(); d.say(m); };
  acts.smplace = () => {
    const a = d.arena(), dt = det(), s = mv.sel; if (!dt || !s || s.kind !== 'point') return;
    const t = galaxyNow(), [gx, gz] = navPointGu(dt, s.pt, t), { check, why } = placeBlock(dt, gx, gz, t, a.gates.map(g => g.r * KM_PER_GU));
    if (why || !check.ok) { d.say(why || check.why); d.refresh(); return; }
    const r = claim(check.host, 'orbit', undefined, check.at); d.say(r.msg.replace(/<[^>]+>/g, '')); d.refresh();
  };
}

/** The map's selection (tests and the belt rows): select a belt entry by index and return it. */
export function selectEntry(det: RealDetail, i: number): NavPoint | null { const e = beltEntries(det)[i] ?? null; if (e) mv.sel = { kind: 'entry', pt: e }; return e; }
