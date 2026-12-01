// Galaxy-map levels of detail (Addendum B4). The 180 galaxy keeps the single system view it always had. Scaled galaxies
// draw three bands by zoom: GALAXY (regions and faction territory), REGION (sectors) and SECTOR (systems and lanes, only for
// the sectors on screen). The fourth level, the system itself, is the existing system screen. Everything here reads the
// cheap sector summaries, so zooming out never generates systems.
import { FACTION } from '../content/tables';
import { hex } from '../core/util';
import type { Sys } from '../sim/game/galaxy';
import { galaxy } from '../sim/game/galaxy';
import {
  CELL, galaxySize, isScaled, regionCount, regionName, regionOfSector, regionSummary, sectorBounds, sectorCount, sectorName, sectorOf, sectorSummary,
  sectorSystems, sectorsOfRegion,
} from '../sim/game/galaxyScale';

export type Lod = 'galaxy' | 'region' | 'sector';
export interface MapView { x: number; y: number; k: number }
export const LOD_REGION_K = 0.045, LOD_SECTOR_K = 0.2;

/** Zoom limits: 180 keeps its original 0.25-3; scaled galaxies zoom out far enough to see the whole thing. */
export const zoomRange = (): [number, number] => isScaled(galaxySize()) ? [0.012, 3] : [0.25, 3];
export const lodOf = (k: number): Lod => !isScaled(galaxySize()) || k >= LOD_SECTOR_K ? 'sector' : k >= LOD_REGION_K ? 'region' : 'galaxy';

/** Systems whose sector overlaps the viewport (all of them in the 180 galaxy). */
export function mapSystems(v: MapView, W: number, H: number): Sys[] {
  if (!isScaled(galaxySize())) return galaxy();
  const x0 = v.x - W / 2 / v.k - 40, x1 = v.x + W / 2 / v.k + 40, y0 = v.y - H / 2 / v.k - 40, y1 = v.y + H / 2 / v.k + 40;
  const out: Sys[] = [];
  for (let si = 0; si < sectorCount(); si++) {
    const b = sectorBounds(si); if (b.x1 < x0 || b.x0 > x1 || b.y1 < y0 || b.y0 > y1) continue;
    for (const s of sectorSystems(si)) out.push(s);
  }
  return out;
}

const col = (f: string) => FACTION[f] ? hex(FACTION[f].color) : '#566070';

/** Draws the region or galaxy band. `me` is the player's system, `diff` the galaxy diff owners, `day` the current day. */
export function drawOverview(x: CanvasRenderingContext2D, W: number, H: number, v: MapView, lod: Lod, me: number, day: number, diff: Record<string, string>): void {
  const tx = (wx: number) => (wx - v.x) * v.k + W / 2, ty = (wy: number) => (wy - v.y) * v.k + H / 2;
  const mySector = sectorOf(me);
  x.textAlign = 'center';
  for (let si = 0; si < sectorCount(); si++) {
    const b = sectorBounds(si); const px = tx(b.x0), py = ty(b.y0), w = CELL * v.k;
    if (px > W || py > H || px + w < 0 || py + w < 0) continue;
    const sum = sectorSummary(si, day, diff);
    x.globalAlpha = 0.18 + 0.22 * sum.traffic; x.fillStyle = col(sum.dominant); x.fillRect(px + 1, py + 1, w - 2, w - 2); x.globalAlpha = 1;
    x.strokeStyle = regionOfSector(si) === regionOfSector(mySector) ? 'rgba(150,180,230,0.55)' : 'rgba(120,150,200,0.28)'; x.lineWidth = 1; x.strokeRect(px + 0.5, py + 0.5, w - 1, w - 1);
    if (si === mySector) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(px + 2, py + 2, w - 4, w - 4); }
    if (lod === 'region' && w > 60) {
      x.fillStyle = 'rgba(210,225,250,0.85)'; x.font = '12px system-ui'; x.fillText(sectorName(si), px + w / 2, py + w / 2 - 6);
      x.fillStyle = 'rgba(170,190,220,0.7)'; x.font = '10px system-ui';
      x.fillText(`${FACTION[sum.dominant]?.short ?? 'Unclaimed'} · tech ${sum.tech.toFixed(1)} · ${sum.contested} fronts`, px + w / 2, py + w / 2 + 9);
    }
  }
  x.font = lod === 'galaxy' ? '13px system-ui' : '11px system-ui';
  for (let ri = 0; ri < regionCount(); ri++) {
    const secs = sectorsOfRegion(ri); let cx = 0, cy = 0;
    for (const si of secs) { const b = sectorBounds(si); cx += (b.x0 + b.x1) / 2; cy += (b.y0 + b.y1) / 2; }
    cx /= secs.length; cy /= secs.length; const px = tx(cx), py = ty(cy); if (px < -80 || py < -20 || px > W + 80 || py > H + 20) continue;
    if (lod === 'galaxy') {
      const r = regionSummary(ri, day, diff);
      x.fillStyle = '#fff'; x.fillText(r.name, px, py - 4); x.fillStyle = col(r.dominant); x.fillText(FACTION[r.dominant]?.short ?? 'Unclaimed', px, py + 12);
    } else { x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillText(regionName(ri), px, py - CELL * v.k * 0.42); }
  }
}

/** The sector under a screen point in the overview bands, or -1. */
export function sectorAtScreen(v: MapView, W: number, H: number, mx: number, my: number): number {
  const wx = (mx - W / 2) / v.k + v.x, wy = (my - H / 2) / v.k + v.y;
  for (let si = 0; si < sectorCount(); si++) { const b = sectorBounds(si); if (wx >= b.x0 && wx < b.x1 && wy >= b.y0 && wy < b.y1) return si; }
  return -1;
}
/** Zooms the view one band in, onto a sector. */
export function zoomIntoSector(v: MapView, si: number): void {
  const b = sectorBounds(si); v.x = (b.x0 + b.x1) / 2; v.y = (b.y0 + b.y1) / 2;
  v.k = lodOf(v.k) === 'galaxy' ? LOD_REGION_K * 2.2 : LOD_SECTOR_K * 1.5;
}
