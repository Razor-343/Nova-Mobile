// Uniform-grid spatial hash for circles. Cells map into a fixed-size bucket table (collisions only add candidates),
// entries live in pooled linked-list nodes, so insert/remove/query allocate nothing once warmed up.
// Items are identified by caller-chosen non-negative integer ids.
import { distSqPointSegment } from './collision';

export type HashVisitor = (id: number) => void;

export class SpatialHash {
  private readonly inv: number;
  private readonly mask: number;
  private head: Int32Array;
  private nodeItem: Int32Array;
  private nodeNext: Int32Array;
  private nodeTop = 0; // next unused node
  private freeHead = -1;
  private ix = new Float64Array(0); private iy = new Float64Array(0); private ir = new Float64Array(0);
  private ic = new Int32Array(0); // 4 ints per item: cx0, cy0, cx1, cy1
  private present = new Uint8Array(0);
  private seen = new Int32Array(0);
  private stamp = 0;
  // current-query state (avoids closures)
  private qMode = 0; private qa = 0; private qb = 0; private qc = 0; private qd = 0; private qv: HashVisitor | null = null;

  constructor(readonly cellSize = 32, tableBits = 12) {
    this.inv = 1 / cellSize;
    this.mask = (1 << tableBits) - 1;
    this.head = new Int32Array(this.mask + 1).fill(-1);
    this.nodeItem = new Int32Array(1024); this.nodeNext = new Int32Array(1024);
  }

  private ensureItem(id: number): void {
    if (id < this.present.length) return;
    const n = Math.max(id + 1, this.present.length * 2, 64);
    const grow = <T extends Float64Array | Int32Array | Uint8Array>(a: T, size: number): T => { const r = new (a.constructor as new (n: number) => T)(size); r.set(a); return r; };
    this.ix = grow(this.ix, n); this.iy = grow(this.iy, n); this.ir = grow(this.ir, n);
    this.ic = grow(this.ic, n * 4); this.present = grow(this.present, n); this.seen = grow(this.seen, n);
  }

  private bucket(cx: number, cy: number): number {
    return (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & this.mask;
  }

  private allocNode(): number {
    if (this.freeHead >= 0) { const n = this.freeHead; this.freeHead = this.nodeNext[n]; return n; }
    if (this.nodeTop >= this.nodeItem.length) {
      const ni = new Int32Array(this.nodeItem.length * 2); ni.set(this.nodeItem); this.nodeItem = ni;
      const nn = new Int32Array(this.nodeNext.length * 2); nn.set(this.nodeNext); this.nodeNext = nn;
    }
    return this.nodeTop++;
  }

  has(id: number): boolean { return id < this.present.length && this.present[id] === 1; }

  /** Insert (or move) a circle. */
  insert(id: number, x: number, y: number, r: number): void {
    this.ensureItem(id);
    if (this.present[id]) this.remove(id);
    const cx0 = Math.floor((x - r) * this.inv), cx1 = Math.floor((x + r) * this.inv);
    const cy0 = Math.floor((y - r) * this.inv), cy1 = Math.floor((y + r) * this.inv);
    this.ix[id] = x; this.iy[id] = y; this.ir[id] = r; this.present[id] = 1;
    const c = id * 4; this.ic[c] = cx0; this.ic[c + 1] = cy0; this.ic[c + 2] = cx1; this.ic[c + 3] = cy1;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const b = this.bucket(cx, cy), n = this.allocNode();
      this.nodeItem[n] = id; this.nodeNext[n] = this.head[b]; this.head[b] = n;
    }
  }

  remove(id: number): void {
    if (!this.has(id)) return;
    const c = id * 4;
    const cx0 = this.ic[c], cy0 = this.ic[c + 1], cx1 = this.ic[c + 2], cy1 = this.ic[c + 3];
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const b = this.bucket(cx, cy);
      let prev = -1, n = this.head[b];
      while (n >= 0) {
        if (this.nodeItem[n] === id) {
          const nx = this.nodeNext[n];
          if (prev < 0) this.head[b] = nx; else this.nodeNext[prev] = nx;
          this.nodeNext[n] = this.freeHead; this.freeHead = n;
          break; // one node per (item, cell); same-bucket duplicates from distinct cells are removed by later iterations
        }
        prev = n; n = this.nodeNext[n];
      }
    }
    this.present[id] = 0;
  }

  /** Remove everything (cheap; keeps capacity). */
  clear(): void {
    this.head.fill(-1); this.nodeTop = 0; this.freeHead = -1; this.present.fill(0);
  }

  private consider(id: number): void {
    if (this.seen[id] === this.stamp) return;
    this.seen[id] = this.stamp;
    const x = this.ix[id], y = this.iy[id], r = this.ir[id];
    if (this.qMode === 0) { // AABB: qa..qd = minx,miny,maxx,maxy
      const px = x < this.qa ? this.qa : x > this.qc ? this.qc : x;
      const py = y < this.qb ? this.qb : y > this.qd ? this.qd : y;
      const dx = x - px, dy = y - py;
      if (dx * dx + dy * dy > r * r) return;
    } else { // segment: stored in sx0.. below
      if (distSqPointSegment(x, y, this.sx0, this.sy0, this.sx1, this.sy1) > r * r) return;
    }
    this.qv!(id);
  }
  private sx0 = 0; private sy0 = 0; private sx1 = 0; private sy1 = 0;

  private visitCell(cx: number, cy: number): void {
    let n = this.head[this.bucket(cx, cy)];
    while (n >= 0) { this.consider(this.nodeItem[n]); n = this.nodeNext[n]; }
  }

  /** Call visit(id) once for every circle that intersects the AABB. */
  queryAABB(minX: number, minY: number, maxX: number, maxY: number, visit: HashVisitor): void {
    this.stamp++; this.qMode = 0; this.qa = minX; this.qb = minY; this.qc = maxX; this.qd = maxY; this.qv = visit;
    const cx0 = Math.floor(minX * this.inv), cx1 = Math.floor(maxX * this.inv);
    const cy0 = Math.floor(minY * this.inv), cy1 = Math.floor(maxY * this.inv);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) this.visitCell(cx, cy);
    this.qv = null;
  }

  /** Call visit(id) once for every circle the segment touches. Walks the supercover of grid cells (DDA). */
  querySegment(x0: number, y0: number, x1: number, y1: number, visit: HashVisitor): void {
    this.stamp++; this.qMode = 1; this.qv = visit;
    this.sx0 = x0; this.sy0 = y0; this.sx1 = x1; this.sy1 = y1;
    const cell = this.cellSize, inv = this.inv;
    let cx = Math.floor(x0 * inv), cy = Math.floor(y0 * inv);
    const ex = Math.floor(x1 * inv), ey = Math.floor(y1 * inv);
    const dx = x1 - x0, dy = y1 - y0;
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
    let tx = dx !== 0 ? ((dx > 0 ? cx + 1 : cx) * cell - x0) / dx : Infinity;
    let ty = dy !== 0 ? ((dy > 0 ? cy + 1 : cy) * cell - y0) / dy : Infinity;
    const tdx = dx !== 0 ? cell / Math.abs(dx) : Infinity;
    const tdy = dy !== 0 ? cell / Math.abs(dy) : Infinity;
    this.visitCell(cx, cy);
    const steps = Math.abs(ex - cx) + Math.abs(ey - cy);
    for (let i = 0; i < steps; i++) {
      if (tx < ty) { cx += sx; tx += tdx; }
      else if (ty < tx) { cy += sy; ty += tdy; }
      else { this.visitCell(cx + sx, cy); this.visitCell(cx, cy + sy); cx += sx; cy += sy; tx += tdx; ty += tdy; }
      this.visitCell(cx, cy);
    }
    this.visitCell(ex, ey); // guard against float drift on the last cell
    this.qv = null;
  }
}
