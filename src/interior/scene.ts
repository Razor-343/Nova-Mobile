// Builds the three.js scene of one interior from its layout. Three merged meshes (floor, walls, props) with vertex colours and
// plain Lambert materials: no textures, a handful of draw calls, and everything is released by disposeObject on exit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CELL_M, ROOMS } from './rooms';
import type { InteriorLayout, PlacedRoom } from './generate';
import { buildNpcs } from './npcs';

export const WALL_H = 2.4;

function box(x: number, y: number, z: number, sx: number, sy: number, sz: number, colour: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z);
  const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g;
}
const shade = (hex: number, k: number) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return c.getHex(); };
const roomAt = (l: InteriorLayout, x: number, y: number): PlacedRoom | undefined => l.rooms.find(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
function hash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** The props of a room: a few boxes along its far wall, by the room's prop kind. Deterministic from the room id. */
function props(r: PlacedRoom, out: THREE.BufferGeometry[]) {
  const d = ROOMS[r.type], h = hash(r.id), m = CELL_M;
  const x0 = r.x * m, z0 = r.y * m, w = r.w * m, dpt = r.h * m;
  const far = r.y * m + (r.door.y < r.y ? dpt - 0.5 : 0.5) ; // the wall away from the spine
  const n = Math.max(2, Math.min(r.w, 5));
  for (let i = 0; i < n; i++) {
    const px = x0 + 0.7 + i * ((w - 1.4) / Math.max(1, n - 1)), jitter = ((h >> i) & 3) * 0.1;
    switch (d.prop) {
      case 'crate': out.push(box(px, 0.4 + jitter, far, 0.8, 0.8 + jitter * 2, 0.8, 0x8a6a30), box(px, 1.05 + jitter, far, 0.6, 0.5, 0.6, 0xb08a40)); break;
      case 'bunk': out.push(box(px, 0.3, far, 0.7, 0.3, 1.6, 0x55407a), box(px, 0.9, far, 0.7, 0.3, 1.6, 0x6a50a0)); break;
      case 'reactor': out.push(box(px, 0.7, far, 0.7, 1.4, 0.7, 0xc8702a), box(px, 1.5, far, 0.4, 0.2, 0.4, 0xffb060)); break;
      case 'rack': out.push(box(px, 0.8, far, 0.6, 1.6, 0.5, 0x6a7890)); break;
      case 'bench': out.push(box(px, 0.45, far, 1, 0.9, 0.6, 0x7a8a40)); break;
      case 'table': out.push(box(px, 0.4, z0 + dpt / 2, 0.9, 0.8, 0.9, 0xa07080)); break;
      case 'stall': out.push(box(px, 0.45, far, 1.2, 0.9, 0.6, 0x8a7a3a), box(px, 1.5, far, 1.4, 0.12, 0.8, d.colour)); break; // counter under an awning
      case 'board': out.push(box(px, 1.2, far, 1.2, 1.1, 0.12, 0x24384c), box(px, 1.2, far, 1, 0.9, 0.16, 0x37566e)); break;
      case 'bar': out.push(box(px, 0.5, far, 1.2, 1, 0.5, 0x7a4a5a), box(px, 1.05, far, 1.2, 0.08, 0.6, 0xc08aa0)); break;
      case 'pad': out.push(box(px, 0.02, z0 + dpt / 2, 1.2, 0.06, 1.2, 0xc8a040)); break; // a painted berth
      case 'frame': out.push(box(px - 0.5, 1.2, far, 0.12, 2.4, 0.12, 0xc8d0e0), box(px + 0.5, 1.2, far, 0.12, 2.4, 0.12, 0xc8d0e0), box(px, 2.3, far, 1.2, 0.12, 0.12, 0xc8d0e0), box(px, 0.8 + jitter, far, 0.7, 0.5, 1.2, 0x5a6a80)); break; // a construction frame around a hull
      case 'tank': out.push(box(px, 1.1, far, 0.8, 2.2, 0.8, 0x7a6048), box(px, 2.25, far, 0.5, 0.1, 0.5, 0xffa060)); break;
      case 'planter': out.push(box(px, 0.3, far, 0.9, 0.6, 0.9, 0x5a4636), box(px, 0.8 + jitter, far, 0.7, 0.5 + jitter, 0.7, 0x3f9a50)); break;
      default: out.push(box(px, 0.5, far, 0.7, 1, 0.4, 0x2a4a70), box(px, 1.05, far, 0.6, 0.3, 0.1, d.colour)); // console with a lit screen
    }
  }
}

const lerp = (a: number, b: number, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();

export function buildInteriorScene(l: InteriorLayout): THREE.Group {
  const g = new THREE.Group(), floor: THREE.BufferGeometry[] = [], walls: THREE.BufferGeometry[] = [], pr: THREE.BufferGeometry[] = [], marks: THREE.BufferGeometry[] = [], m = CELL_M;
  const wallCol = l.accent === undefined ? 0x1c2638 : lerp(0x1c2638, l.accent, 0.28), deck = l.accent === undefined ? 0x3a4658 : lerp(0x3a4658, l.accent, 0.3);
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < l.w && y < l.h && l.walk[y * l.w + x] === 1;
  for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) {
    if (at(x, y)) { const r = roomAt(l, x, y); floor.push(box((x + 0.5) * m, -0.05, (y + 0.5) * m, m, 0.1, m, r ? shade(ROOMS[r.type].colour, 0.32) : deck)); continue; }
    let near = false; for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy)) { near = true; break; }
    if (near) walls.push(box((x + 0.5) * m, WALL_H / 2, (y + 0.5) * m, m, WALL_H, m, wallCol));
  }
  for (const r of l.rooms) props(r, pr);
  // Interactive points: a kiosk with a lit top. Closed doors: a hazard-coloured panel across the door cell (yellow = being built, red = restricted).
  for (const p of l.points) { const x = (p.x + 0.5) * m, z = (p.y + 0.5) * m; pr.push(box(x, 0.55, z, 0.6, 1.1, 0.6, 0x2a3446)); marks.push(box(x, 1.2, z, 0.5, 0.18, 0.5, p.colour), box(x, 1.65 + 0.001, z, 0.14, 0.4, 0.14, p.colour)); }
  for (const k of l.locks) {
    const cap = k.door.y === l.spine.y, x = (k.door.x + 0.5) * m, z = (k.door.y + 0.5) * m, c = k.kind === 'building' ? 0xffc030 : 0xff4a40;
    marks.push(cap ? box(x, 0.9, z, 0.2, 1.8, m * 0.9, c) : box(x, 0.9, z, m * 0.9, 1.8, 0.2, c));
    if (k.kind === 'building') { const r = l.rooms.find(q => q.id === k.roomId)!; for (const [cx, cz] of [[r.x + 0.3, r.y + 0.3], [r.x + r.w - 0.3, r.y + 0.3], [r.x + 0.3, r.y + r.h - 0.3], [r.x + r.w - 0.3, r.y + r.h - 0.3]]) pr.push(box(cx * m, 1.2, cz * m, 0.1, 2.4, 0.1, 0xd8a020)); } // scaffold poles
  }
  const add = (geos: THREE.BufferGeometry[], emissive = 0, basic = false) => {
    if (!geos.length) return; const merged = mergeGeometries(geos, false)!; for (const x of geos) x.dispose();
    g.add(new THREE.Mesh(merged, basic ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true, emissive, emissiveIntensity: 0.15 })));
  };
  add(floor, 0x223344); add(walls); add(pr); add(marks, 0, true);
  if (l.npcs.length) g.add(buildNpcs(l));
  g.add(new THREE.AmbientLight(0xa0b4d0, 0.9)); const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(0.4, 1, 0.3); g.add(sun);
  return g;
}

/** The avatar: a body and a head, tinted by suit colour. Two meshes, shared by nothing else. */
export function buildAvatar(): THREE.Group {
  const a = new THREE.Group(), suit = new THREE.MeshLambertMaterial({ color: 0xe8a040 }), visor = new THREE.MeshLambertMaterial({ color: 0x9fd8ff, emissive: 0x335577 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.7, 2, 8), suit); body.position.y = 0.65;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), visor); head.position.set(0.1, 1.45, 0);
  a.add(body, head); return a;
}
