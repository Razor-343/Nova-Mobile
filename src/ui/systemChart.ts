// System chart for the real layout (ISL-63 AC3, AC4, AC5): orbits, belts as bands with their resonance gaps, Trojan
// swarms, the planetary-zone and heliopause boundaries, the ship and the destination. Distances are drawn on a log scale
// from the star, so a Mercury-like orbit and a Kuiper belt both fit, and every body is drawn far larger than true scale;
// the chart says both. Pure canvas drawing from the arena's state: it reads, never writes.
import type { Arena } from '../sim/game/arena';
import type { RealDetail } from '../sim/game/realDetail';
import { distanceReadout, guToAu, guToKm } from '../sim/game/scale';
import { hex } from '../core/util';

/** Header rows for the system screen: the three boundaries, in AU and light-time. */
export function boundaryRows(det: RealDetail): string {
  const row = (label: string, au: number) => { const r = distanceReadout(au * 149597870.7); return `<div class="row"><span>${label}</span><b>${r.main}${r.au && r.au !== r.main ? ` · ${r.au}` : ''} · ${r.light}</b></div>`; };
  const b = det.real.bounds;
  return row('Planetary zone', b.planetaryAU) + row('Heliopause', b.heliopauseAU) + row('Gravitational edge', b.gravEdgeAU)
    + `<div class="dim">Chart: distance from the star on a log scale; bodies drawn far larger than true scale.</div>`;
}

const BELT_FILL: Record<string, string> = { main: 'rgba(170,150,120,0.30)', trojan: 'rgba(170,150,120,0.35)', kuiper: 'rgba(140,180,210,0.22)', scattered: 'rgba(140,180,210,0.10)', debris: 'rgba(170,150,120,0.18)', ring: '' };

/** Draws the chart into canvas #schart. */
export function drawSystemChart(arena: Arena): void {
  const c = document.getElementById('schart') as HTMLCanvasElement | null; const rs = arena.real; if (!c || !rs) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight; c.width = W * dpr; c.height = H * dpr;
  const x = c.getContext('2d')!; x.scale(dpr, dpr);
  const det = rs.det, star = det.bodies[0], cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 14;
  const planets = det.bodies.filter(b => b.kind === 'planet' && b.orbit);
  const a0 = Math.max(1e-3, (planets.length ? Math.min(...planets.map(b => b.orbit!.aAU)) : det.real.hzAU[0]) / 3);
  const aMax = Math.max(det.real.bounds.heliopauseAU, det.real.bounds.planetaryAU) * 1.05;
  const map = (au: number) => R * Math.log10(1 + Math.max(0, au) / a0) / Math.log10(1 + aMax / a0);
  // A point (gu, arena) to the chart: its angle around the star kept, its distance on the log scale.
  const pt = (gx: number, gz: number): [number, number] => {
    const dx = gx - star.x, dz = gz - star.z, d = Math.hypot(dx, dz) || 1, r = map(guToAu(d));
    return [cx + dx / d * r, cy + dz / d * r];
  };
  x.fillStyle = '#04060c'; x.fillRect(0, 0, W, H);
  const ring = (au: number, style: string, dash: number[] = []) => { x.setLineDash(dash); x.strokeStyle = style; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, map(au), 0, 7); x.stroke(); x.setLineDash([]); };
  const band = (inner: number, outer: number, fill: string, a = 0, b = 7) => {
    x.fillStyle = fill; x.beginPath(); x.arc(cx, cy, map(outer), a, b); x.arc(cx, cy, map(inner), b, a, true); x.closePath(); x.fill();
  };
  // belts: continuous bands, resonance gaps cut out, Trojan swarms as arcs ahead of and behind their giant
  for (const gb of det.belts) {
    const b = gb.belt; if (b.kind === 'ring' || !BELT_FILL[b.kind]) continue;
    if (b.kind === 'trojan' && b.arc) {
      const g = det.bodies[gb.parentIdx], ga = Math.atan2(g.z - star.z, g.x - star.x) + b.arc.offset;
      band(b.inner, b.outer, BELT_FILL.trojan, ga - b.arc.halfAngle, ga + b.arc.halfAngle); continue;
    }
    band(b.inner, b.outer, BELT_FILL[b.kind]);
    for (const [gc, gw] of b.gaps) band(gc - gw, gc + gw, 'rgba(4,6,12,0.85)');
  }
  // boundaries
  ring(det.real.bounds.planetaryAU, 'rgba(120,200,255,0.55)', [5, 4]);
  if (map(det.real.bounds.heliopauseAU) <= R + 1) ring(det.real.bounds.heliopauseAU, 'rgba(255,190,120,0.55)', [2, 4]);
  x.font = '11px system-ui, sans-serif'; x.textAlign = 'center';
  x.fillStyle = 'rgba(120,200,255,0.8)'; x.fillText('planetary zone', cx, cy - map(det.real.bounds.planetaryAU) - 4);
  if (map(det.real.bounds.heliopauseAU) <= R + 1) { x.fillStyle = 'rgba(255,190,120,0.8)'; x.fillText('heliopause', cx, cy - map(det.real.bounds.heliopauseAU) + 12); }
  // orbits of planets and dwarf planets
  x.strokeStyle = 'rgba(120,150,200,0.22)';
  for (const b of planets) { x.beginPath(); x.arc(cx, cy, map(b.orbit!.aAU), 0, 7); x.stroke(); }
  // ISL-145: the habitable zone (no interstellar drive inside its outer edge) and the Antecedent gates, each on the bearing of the
  // system it leads to, so a gate's direction here is that system's direction on the galaxy map.
  band(det.real.hzAU[0], det.real.hzAU[1], 'rgba(90,210,130,0.13)');
  x.fillStyle = 'rgba(120,230,160,0.75)'; x.fillText('habitable zone', cx, cy + map(det.real.hzAU[1]) + 12);
  const taken: [number, number, number, number][] = [];   // gate label boxes (l, t, r, b): the drive label keeps off them
  for (const g of arena.gates) {
    const at = arena.gatePos(g), [gx, gy] = pt(at.x, at.z), nav = arena.nav?.id === g.id || arena.nav?.id === `route-gate:${g.to}`;
    x.strokeStyle = g.trunk ? 'rgba(255,196,106,0.35)' : 'rgba(127,216,255,0.3)'; x.lineWidth = 1; x.setLineDash([3, 4]); x.beginPath(); x.moveTo(cx, cy); x.lineTo(gx, gy); x.stroke(); x.setLineDash([]);
    x.strokeStyle = g.trunk ? '#ffc46a' : '#7fd8ff'; x.lineWidth = nav ? 3 : 2; x.beginPath(); x.arc(gx, gy, g.trunk ? 6 : 5, 0, 7); x.stroke();
    const ly = gy + (Math.sin(g.bearing) > 0 ? 16 : -9), lw = x.measureText(g.name).width;
    x.fillStyle = 'rgba(200,230,255,0.85)'; x.fillText(g.name, gx, ly); taken.push([gx - lw / 2, ly - 10, gx + lw / 2, ly + 2]);
  }
  const db = arena.drive.bearing();
  if (db !== null) { x.strokeStyle = 'rgba(255,120,220,0.8)'; x.lineWidth = 2; x.beginPath(); x.moveTo(cx + Math.cos(db) * map(det.real.hzAU[1]), cy + Math.sin(db) * map(det.real.hzAU[1])); x.lineTo(cx + Math.cos(db) * R, cy + Math.sin(db) * R); x.stroke();
    // the label sits by the line's outer end, on the first offset clear of the gate labels (a target behind a gate shares its bearing)
    const t = `drive: ${arena.drive.targetName()}`, w = x.measureText(t).width, lx = cx + Math.cos(db) * (R - 30), ly0 = cy + Math.sin(db) * (R - 30);
    const free = (dy: number) => taken.every(([l, tp, r, b]) => lx + w / 2 < l || lx - w / 2 > r || ly0 + dy + 2 < tp || ly0 + dy - 10 > b);
    const dy = [0, -14, 16, -28, 30].find(free) ?? 0;
    x.fillStyle = 'rgba(255,150,230,0.9)'; x.fillText(t, lx, ly0 + dy);
  }
  // bodies: stars, planets, dwarfs; moons and stations as satellites a few pixels out from their world
  for (const b of det.bodies) {
    if (b.kind === 'field' || b.kind === 'derelict') continue;
    const parent = b.parent > 0 ? det.bodies[b.parent] : null;
    let [px, py] = pt(b.x, b.z);
    if (parent && parent.kind !== 'star') { const [qx, qy] = pt(parent.x, parent.z), a = Math.atan2(b.z - parent.z, b.x - parent.x), off = b.kind === 'station' ? 7 : 10; px = qx + Math.cos(a) * off; py = qy + Math.sin(a) * off; }
    const nav = arena.nav === b;
    x.fillStyle = hex(b.color);
    if (b.kind === 'station') x.fillRect(px - 2, py - 2, 4, 4);
    else { x.beginPath(); x.arc(px, py, b.kind === 'star' ? (b.idx === 0 ? 7 : 5) : b.kind === 'moon' ? 1.8 : guToKm(b.radius) > 20000 ? 4.5 : 3, 0, 7); x.fill(); }
    if (nav) { x.strokeStyle = '#40e0ff'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 9, 0, 7); x.stroke(); }
    if (b.kind === 'planet' && !parent) { x.fillStyle = 'rgba(200,215,240,0.75)'; x.fillText(b.name.split(' ').pop()!, px, py - 7); }
  }
  // the ship
  const p = arena.player, [sx, sy] = pt(p.x, p.z);
  x.save(); x.translate(sx, sy); x.rotate(p.rot); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(7, 0); x.lineTo(-4, -4); x.lineTo(-4, 4); x.fill(); x.restore();
  x.textAlign = 'left'; x.fillStyle = 'rgba(200,220,255,0.7)'; x.fillText('log scale · not to scale', 8, H - 8);
}
