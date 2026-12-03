// The drive bubble (ISL-145, Addendum E2): what a flown interstellar transit looks like. A forward view along the trip's bearing:
// the real stars within sight (arenaDrive.ts starsAround) are projected in perspective from the ship's galaxy position, so near ones
// sweep past faster than far ones (true parallax), and the target star at the centre brightens with the inverse square of the
// distance left. The ship flies inside the bubble at low speed (the stick moves it, the wall stops it). A small panel, refreshed
// once a second, shows the trip and the sensor contacts passing by, with a Drop out button while one is abeam.
// Presentation only: positions and rules come from the sim (arenaDrive.ts, interstellar.ts).
import { SUPERCRUISE } from '../content/data/interstellar';
import { hashStr, esc } from '../core/util';
import { wallNow } from '../sim/clock';
import { P } from '../sim/game/state';
import { starsAround, transitView, type BubbleStar } from '../sim/game/arenaDrive';
import { dropOut, passing, tripEnd } from '../sim/game/interstellar';
import { KIND_LABEL, fmtLy, fmtReal } from './interstellarModel';
import type { World } from '../render/scene';
import { app } from './app';

/** How far (ly) the bubble's starfield reaches, and the height spread (ly) given to stars out of the map's plane. */
const SIGHT_LY = 24, HEIGHT_LY = 5;

let root: HTMLDivElement | null = null, cvs: HTMLCanvasElement | null = null, info: HTMLDivElement | null = null;
let stars: BubbleStar[] = [], starsAt = -1, lastInfo = '', lastInfoT = 0;

function ensure(): void {
  if (root) return;
  root = document.createElement('div'); root.id = 'bubble';
  cvs = document.createElement('canvas'); cvs.id = 'bubble-c'; root.appendChild(cvs);
  info = document.createElement('div'); info.id = 'bubble-info'; root.appendChild(info);
  info.addEventListener('click', e => {
    const el = (e.target as HTMLElement).closest('[data-drop]') as HTMLElement | null; if (!el) return;
    app.toast(dropOut(el.dataset.drop!).msg);
  });
  const hud = document.getElementById('hud'); document.body.insertBefore(root, hud);
}

/** Shows and draws the bubble while a flown transit is under way; hides it otherwise. Returns whether it is up. */
export function drawBubble(w: World): boolean {
  const v = w.inTransit() && !P.trip?.hold ? transitView() : null;
  if (!v) { if (root) root.style.display = 'none'; document.body.classList.remove('transit'); return false; }
  ensure(); root!.style.display = 'block'; document.body.classList.add('transit');
  const dpr = Math.min(1.5, window.devicePixelRatio || 1), W = Math.round(window.innerWidth * dpr), H = Math.round(window.innerHeight * dpr);
  if (cvs!.width !== W || cvs!.height !== H) { cvs!.width = W; cvs!.height = H; }
  const c = cvs!.getContext('2d'); if (!c) return true;
  const now = wallNow();
  if (now - starsAt > 1000) { starsAt = now; stars = starsAround(v.x, v.y, SIGHT_LY, v.to); }
  const cx = W / 2, cy = H * 0.42, F = Math.min(W, H) * 0.9, cb = Math.cos(v.bearing), sb = Math.sin(v.bearing);
  c.fillStyle = '#02040a'; c.fillRect(0, 0, W, H);
  // Far background: fixed points (no parallax at infinity).
  const seed = P.trip!.seed;
  for (let i = 0; i < 260; i++) {
    const h = hashStr(`bg|${seed}|${i}`), x = (h % 10007) / 10007 * W, y = ((h >>> 14) % 10009) / 10009 * H, a = 0.15 + ((h >>> 7) % 100) / 300;
    c.fillStyle = `rgba(200,215,255,${a.toFixed(2)})`; c.fillRect(x, y, dpr, dpr);
  }
  // Near stars: perspective from the ship's position along the track. Motion streaks point away from the centre.
  for (const s of stars) {
    if (s.target) continue;
    const f = s.dx * cb + s.dy * sb, l = -s.dx * sb + s.dy * cb, h = ((hashStr(`h|${s.id}`) % 2001) / 1000 - 1) * HEIGHT_LY;
    if (f < 0.4) continue;
    const sx = cx + l / f * F, sy = cy - h / f * F; if (sx < -50 || sx > W + 50 || sy < -50 || sy > H + 50) continue;
    const d2 = f * f + l * l + h * h, bright = Math.min(1, (s.heat * s.heat) * 40 / d2), r = Math.max(0.8, Math.min(4, 6 / Math.sqrt(d2))) * dpr;
    const f2 = f + 0.6, tx = cx + l / f2 * F, ty = cy - h / f2 * F;
    c.strokeStyle = rgba(s.color, bright * 0.45); c.lineWidth = r * 0.7; c.beginPath(); c.moveTo(tx, ty); c.lineTo(sx, sy); c.stroke();
    c.fillStyle = rgba(s.color, 0.35 + bright * 0.65); c.beginPath(); c.arc(sx, sy, r, 0, Math.PI * 2); c.fill();
  }
  // The target: dead ahead, brightening as 1/d^2 (clamped so it reads from the start and does not blow out at the end).
  const tgt = stars.find(s => s.target), glow = Math.min(1, 6 / Math.max(0.3, v.leftLy) ** 2), tr = (3 + 26 * glow) * dpr;
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, tr * 4);
  g.addColorStop(0, rgba(tgt?.color ?? 0xfff4ea, 0.95)); g.addColorStop(0.25, rgba(tgt?.color ?? 0xfff4ea, 0.35 + glow * 0.4)); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, tr * 4, 0, Math.PI * 2); c.fill();
  // The bubble and the ship inside it (arena x right, z down the screen, as in flight).
  const k = Math.min(W, H) * 0.22 / SUPERCRUISE.bubbleRadius, bx = cx, by = H * 0.72, b = w.bubble;
  c.strokeStyle = 'rgba(120,200,255,0.25)'; c.lineWidth = 1.5 * dpr; c.beginPath(); c.ellipse(bx, by, SUPERCRUISE.bubbleRadius * k, SUPERCRUISE.bubbleRadius * k * 0.55, 0, 0, Math.PI * 2); c.stroke();
  const px = bx + b.x * k, py = by + b.z * k * 0.55, s = 11 * dpr;
  c.save(); c.translate(px, py); c.rotate(b.rot); c.fillStyle = '#cfe8ff'; c.beginPath(); c.moveTo(s, 0); c.lineTo(-s * 0.7, s * 0.6); c.lineTo(-s * 0.35, 0); c.lineTo(-s * 0.7, -s * 0.6); c.closePath(); c.fill(); c.restore();
  // Info panel, rebuilt at most once a second and only when it changed.
  if (now - lastInfoT > 1000) {
    lastInfoT = now;
    const t = P.trip!, left = Math.max(0, tripEnd(t) - now);
    const rows = passing(now).slice(0, 4).map(p => `<div class="bc"><span>${esc(p.contact.name)} <small>${esc(KIND_LABEL[p.contact.kind])} · ${p.contact.off.toFixed(2)} ly off</small></span>${p.inReach
      ? `<button class="b sm pri" data-drop="${esc(p.contact.id)}">Drop out</button>` : `<small>abeam in ${fmtReal(p.inMs)}</small>`}</div>`).join('');
    const html = `<div class="bt"><b>Interstellar drive</b> · ${esc(v.fromName)} → ${esc(v.toName)}</div><div class="dim">${Math.floor(v.progress * 100)}% · ${fmtLy(v.leftLy)} to go · arrives in ${fmtReal(left)}</div>`
      + (rows ? `<div class="bs">Sensors</div>${rows}` : `<div class="dim">Sensors: nothing within ${SUPERCRUISE.sensorLy} ly of the track.</div>`);
    if (html !== lastInfo) { lastInfo = html; info!.innerHTML = html; }
  }
  return true;
}
const rgba = (hex: number, a: number) => `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
