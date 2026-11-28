// Procedural 3D models and textures. No art assets: every ship, station and world is built from parameters.
import * as THREE from 'three';
import { ShipDef } from '../content/tables';
import { Body } from '../sim/game/galaxy';
import { keep } from './dispose';
import { RNG, makeNoise, hashStr, lerp, clamp, TAU } from '../core/util';

const texCache = new Map<string, THREE.Texture>();

export function glowTexture(): THREE.Texture {
  const hit = texCache.get('glow'); if (hit) return hit;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.55)'); grd.addColorStop(0.6, 'rgba(255,255,255,0.12)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = keep(new THREE.CanvasTexture(c)); texCache.set('glow', t); return t;
}

export function glowSprite(color: number, size: number, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }));
  s.scale.set(size, size, 1); return s;
}

/** A box that narrows toward the nose (+X). The basic hull building block. */
function taperBox(len: number, w: number, h: number, noseTaper: number, tailTaper = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(len, h, w, 5, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) / len + 0.5;
    const k = t > 0.5 ? lerp(1, noseTaper, Math.pow((t - 0.5) * 2, 1.4)) : lerp(tailTaper, 1, t * 2);
    p.setY(i, p.getY(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals(); return g;
}
/** A swept wing lying in the XZ plane, extending to +Z. */
function wing(span: number, chord: number, sweep: number, thick: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(chord, thick, span, 1, 1, 3);
  g.translate(0, 0, span / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) / span;
    p.setX(i, p.getX(i) * lerp(1, 0.45, z) - z * sweep);
    p.setY(i, p.getY(i) * lerp(1, 0.4, z));
  }
  g.computeVertexNormals(); return g;
}

export function shipLength(def: ShipDef): number {
  return [16, 40, 92][def.size - 1] * clamp(Math.pow(def.mass / [40, 190, 600][def.size - 1], 0.3), 0.75, 1.5);
}

export function shipMesh(def: ShipDef, accent: number): THREE.Group {
  const r = new RNG(hashStr(def.id));
  const L = shipLength(def);
  const grp = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x8d949e).lerp(new THREE.Color(accent), 0.18), metalness: 0.55, roughness: 0.5, flatShading: true });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x33383f, metalness: 0.6, roughness: 0.6, flatShading: true });
  const accMat = new THREE.MeshStandardMaterial({ color: accent, metalness: 0.3, roughness: 0.5, emissive: accent, emissiveIntensity: 0.25, flatShading: true });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x3a7fb0, emissiveIntensity: 0.7, metalness: 0.2, roughness: 0.2 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const me = new THREE.Mesh(g, m); me.position.set(x, y, z); grp.add(me); return me; };
  const mirror = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    add(g, m, x, y, z); const g2 = g.clone(); g2.scale(1, 1, -1);
    // flipping a mesh reverses its winding, so restore outward faces
    const idx = g2.index!; for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 2)); idx.setX(i + 2, a); }
    g2.computeVertexNormals(); add(g2, m, x, y, -z);
  };
  const engines: number[][] = [];
  const s = def.shape;
  if (s === 'dart') {
    add(taperBox(L, L * 0.2, L * 0.13, 0.08, 0.7), hullMat);
    mirror(wing(L * 0.42, L * 0.5, L * 0.3, L * 0.035), hullMat, -L * 0.12, 0, L * 0.07);
    add(taperBox(L * 0.5, L * 0.07, L * 0.07, 0.3), accMat, -L * 0.05, L * 0.07, 0);
    engines.push([-L * 0.5, 0, L * 0.06], [-L * 0.5, 0, -L * 0.06]);
  } else if (s === 'wedge') {
    add(taperBox(L, L * 0.46, L * 0.14, 0.12, 0.85), hullMat);
    add(taperBox(L * 0.45, L * 0.2, L * 0.1, 0.4, 0.8), darkMat, -L * 0.12, L * 0.1, 0);
    mirror(wing(L * 0.22, L * 0.4, L * 0.16, L * 0.04), accMat, -L * 0.25, 0, L * 0.2);
    engines.push([-L * 0.5, 0, L * 0.14], [-L * 0.5, 0, -L * 0.14], [-L * 0.5, 0, 0]);
  } else if (s === 'box') {
    add(taperBox(L, L * 0.32, L * 0.22, 0.6, 0.95), hullMat);
    add(taperBox(L * 0.2, L * 0.24, L * 0.12, 0.6), accMat, L * 0.3, L * 0.14, 0);
    const n = def.size + 1;
    for (let i = 0; i < n; i++) mirror(new THREE.BoxGeometry(L * 0.5 / n, L * 0.2, L * 0.1), darkMat, -L * 0.35 + i * (L * 0.62 / n), 0, L * 0.2);
    engines.push([-L * 0.5, 0, L * 0.09], [-L * 0.5, 0, -L * 0.09]);
  } else if (s === 'twin') {
    mirror(taperBox(L, L * 0.16, L * 0.16, 0.3, 0.8), hullMat, 0, 0, L * 0.2);
    add(new THREE.BoxGeometry(L * 0.4, L * 0.07, L * 0.36), darkMat, -L * 0.05, 0, 0);
    add(taperBox(L * 0.36, L * 0.14, L * 0.12, 0.35), accMat, L * 0.1, L * 0.06, 0);
    engines.push([-L * 0.5, 0, L * 0.2], [-L * 0.5, 0, -L * 0.2]);
  } else if (s === 'saucer') {
    const disc = new THREE.CylinderGeometry(L * 0.36, L * 0.44, L * 0.1, 14); add(disc, hullMat, L * 0.08, 0, 0);
    add(new THREE.SphereGeometry(L * 0.16, 12, 8, 0, TAU, 0, Math.PI / 2), glassMat, L * 0.08, L * 0.04, 0);
    add(taperBox(L * 0.5, L * 0.16, L * 0.09, 1, 0.7), accMat, -L * 0.3, 0, 0);
    engines.push([-L * 0.55, 0, 0]);
  } else if (s === 'ring') {
    add(taperBox(L, L * 0.12, L * 0.12, 0.15, 0.7), hullMat);
    const tor = new THREE.TorusGeometry(L * 0.26, L * 0.035, 6, 20); tor.rotateY(Math.PI / 2);
    add(tor, accMat, -L * 0.08, 0, 0);
    mirror(new THREE.BoxGeometry(L * 0.05, L * 0.03, L * 0.26), darkMat, -L * 0.08, 0, L * 0.13);
    engines.push([-L * 0.5, 0, 0]);
  } else { // spine: long keel with blocks, used for capital ships
    add(taperBox(L, L * 0.13, L * 0.11, 0.35, 0.9), hullMat);
    add(taperBox(L * 0.3, L * 0.26, L * 0.15, 0.3, 0.9), hullMat, L * 0.3, 0, 0);
    add(taperBox(L * 0.34, L * 0.34, L * 0.18, 0.8, 0.9), darkMat, -L * 0.3, 0, 0);
    add(new THREE.BoxGeometry(L * 0.12, L * 0.1, L * 0.1), accMat, -L * 0.05, L * 0.1, 0);
    mirror(wing(L * 0.18, L * 0.3, L * 0.1, L * 0.03), accMat, L * 0.05, 0, L * 0.06);
    engines.push([-L * 0.48, 0, L * 0.11], [-L * 0.48, 0, -L * 0.11], [-L * 0.48, L * 0.03, 0]);
  }
  if (s !== 'saucer') add(taperBox(L * 0.14, L * 0.07, L * 0.05, 0.3, 0.6), glassMat, L * (s === 'box' ? 0.36 : 0.18), L * (s === 'box' ? 0.2 : 0.075), 0);
  // Greebles break up large hulls
  for (let i = 0; i < def.size * 3; i++) add(new THREE.BoxGeometry(L * r.range(0.03, 0.08), L * 0.03, L * r.range(0.03, 0.08)), darkMat, L * r.range(-0.35, 0.25), L * 0.07, L * r.range(-0.08, 0.08));
  const glows: THREE.Sprite[] = [];
  for (const e of engines) { const sp = glowSprite(0x7fc8ff, L * 0.32); sp.position.set(e[0] - L * 0.03, e[1], e[2]); grp.add(sp); glows.push(sp); }
  grp.userData.glows = glows; grp.userData.len = L;
  grp.rotation.order = 'YXZ';
  return grp;
}

export function stationMesh(type: string, color: number, radius: number): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: 0x8f96a0, metalness: 0.6, roughness: 0.5, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3f47, metalness: 0.6, roughness: 0.6, flatShading: true });
  const acc = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, flatShading: true });
  const R = radius;
  const spin = new THREE.Group(); g.add(spin);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.22, R * 0.22, R * 0.7, 10), hull); spin.add(hub);
  if (type === 'tradehub' || type === 'habitat' || type === 'research') {
    const n = type === 'habitat' ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(R * (0.85 - i * 0.3), R * 0.09, 8, 28), i ? dark : hull); tor.rotation.x = Math.PI / 2; tor.position.y = i * R * 0.2; spin.add(tor);
    }
    for (let i = 0; i < 4; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(R * 1.7, R * 0.05, R * 0.05), dark); sp.rotation.y = i * Math.PI / 4; spin.add(sp); }
    const band = new THREE.Mesh(new THREE.TorusGeometry(R * 0.85, R * 0.02, 4, 28), acc); band.rotation.x = Math.PI / 2; band.position.y = R * 0.1; spin.add(band);
    if (type === 'research') { const dish = new THREE.Mesh(new THREE.SphereGeometry(R * 0.35, 12, 6, 0, TAU, 0, Math.PI / 2.5), acc); dish.position.y = R * 0.5; dish.rotation.x = Math.PI; spin.add(dish); }
  } else if (type === 'shipyard' || type === 'military') {
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(R * 1.1, R * 0.1, R * 0.14), type === 'military' ? dark : hull);
      arm.position.set(Math.cos(i * Math.PI / 2) * R * 0.6, 0, Math.sin(i * Math.PI / 2) * R * 0.6); arm.rotation.y = -i * Math.PI / 2; spin.add(arm);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(R * 0.2, R * 0.3, R * 0.5), acc); cap.position.set(Math.cos(i * Math.PI / 2) * R * 1.1, 0, Math.sin(i * Math.PI / 2) * R * 1.1); cap.rotation.y = -i * Math.PI / 2; spin.add(cap);
    }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.4, R * 0.3, R * 0.2, 8), hull); top.position.y = R * 0.35; spin.add(top);
  } else if (type === 'pirate') {
    const rock = asteroidGeometry(R * 0.7, 91); spin.add(new THREE.Mesh(rock, new THREE.MeshStandardMaterial({ color: 0x5b534a, roughness: 0.95, flatShading: true })));
    for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(R * 0.5, R * 0.12, R * 0.16), i % 2 ? acc : dark); b.position.set(Math.cos(i * 1.3) * R * 0.75, Math.sin(i * 2.1) * R * 0.15, Math.sin(i * 1.3) * R * 0.75); b.rotation.y = -i * 1.3; spin.add(b); }
  } else { // industrial: refinery, fuel depot, mining station
    for (let i = 0; i < 6; i++) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.16, R * 0.16, R * 0.5, 8), i % 3 === 0 ? acc : hull);
      tank.position.set(Math.cos(i * Math.PI / 3) * R * 0.55, 0, Math.sin(i * Math.PI / 3) * R * 0.55); spin.add(tank);
    }
    const truss = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, R * 0.03, 4, 6), dark); truss.rotation.x = Math.PI / 2; spin.add(truss);
  }
  const beacon = glowSprite(color, R * 0.9, 0.9); beacon.position.y = R * 0.6; g.add(beacon);
  g.userData.spin = spin;
  return g;
}

export function asteroidGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, 1);
  const n = makeNoise(seed); const p = g.attributes.position;
  // Icosahedron geometry is non-indexed; displace by direction so shared corners stay joined.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.62 + 0.75 * n((x / radius + 2) * 1.3, (y / radius + 2) * 1.3 + (z / radius) * 0.9, 2, 64);
    p.setXYZ(i, x * k, y * k * 0.8, z * k);
  }
  g.computeVertexNormals(); return g;
}

export const ROID_COLORS: Record<string, number> = { rock: 0x7b7167, metal: 0x9a8f86, ice: 0xbcd9e6, crystal: 0x8f7fd0 };

export function planetTexture(b: Body): THREE.Texture {
  const key = 'p' + b.id; const hit = texCache.get(key); if (hit) return hit;
  const W = 256, H = 128; const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!; const img = ctx.createImageData(W, H); const d = img.data;
  const n = makeNoise(b.seed); const n2 = makeNoise(b.seed + 77);
  const pal: Record<string, number[][]> = {
    lava: [[30, 14, 10], [80, 30, 16], [255, 110, 30], [255, 220, 120]],
    barren: [[70, 64, 58], [120, 112, 102], [160, 152, 140], [200, 194, 184]],
    desert: [[120, 84, 50], [176, 132, 80], [214, 176, 118], [238, 214, 170]],
    terran: [[20, 50, 110], [36, 86, 150], [70, 130, 70], [150, 140, 90]],
    ocean: [[12, 36, 96], [24, 70, 140], [40, 110, 180], [90, 150, 110]],
    jungle: [[20, 60, 70], [26, 90, 40], [60, 130, 44], [130, 160, 70]],
    toxic: [[70, 80, 20], [130, 140, 40], [180, 176, 70], [220, 200, 120]],
    ice: [[120, 160, 190], [170, 200, 220], [215, 232, 242], [250, 252, 255]],
    gas: [[120, 80, 50], [190, 140, 90], [226, 190, 140], [240, 224, 190]],
    icegiant: [[40, 90, 130], [80, 150, 180], [130, 200, 215], [190, 230, 236]],
  };
  const r = new RNG(b.seed);
  let p = pal[b.sub] || pal.barren;
  if (b.sub === 'gas' && r.chance(0.5)) p = r.pick([[[60, 40, 90], [120, 80, 150], [180, 130, 190], [230, 200, 230]], [[90, 50, 30], [170, 80, 40], [220, 150, 80], [250, 220, 170]], [[40, 70, 60], [90, 140, 110], [160, 200, 160], [220, 236, 210]]]);
  const giant = b.sub === 'gas' || b.sub === 'icegiant';
  const sea = b.sub === 'terran' ? 0.5 : b.sub === 'ocean' ? 0.64 : b.sub === 'jungle' ? 0.36 : 0;
  for (let y = 0; y < H; y++) {
    const lat = Math.abs(y / H - 0.5) * 2;
    for (let x = 0; x < W; x++) {
      const u = x / W * 8, v = y / H * 4;
      let t: number;
      if (giant) t = n(u * 0.25 + n2(u, v, 3) * 0.6, v * 3.2, 4, 2) * 0.75 + n2(u, v, 2) * 0.25;
      else t = n(u, v, 5);
      let col: number[];
      if (sea && t < sea) { const k = t / sea; col = [lerp(p[0][0], p[1][0], k), lerp(p[0][1], p[1][1], k), lerp(p[0][2], p[1][2], k)]; }
      else {
        const k = sea ? (t - sea) / (1 - sea) : t; const a = sea ? p[2] : k < 0.5 ? p[0] : k < 0.72 ? p[1] : p[2];
        const bb = sea ? p[3] : k < 0.5 ? p[1] : k < 0.72 ? p[2] : p[3];
        const kk = sea ? clamp(k * 1.6, 0, 1) : k < 0.5 ? k * 2 : k < 0.72 ? (k - 0.5) / 0.22 : (k - 0.72) / 0.28;
        col = [lerp(a[0], bb[0], kk), lerp(a[1], bb[1], kk), lerp(a[2], bb[2], kk)];
      }
      if (b.sub === 'lava' && t > 0.56 && t < 0.6) col = [255, 150, 40];
      // polar caps and cloud cover on living worlds
      if (sea && lat > 0.84 - n2(u, v, 2) * 0.12) col = [236, 242, 248];
      if (sea) { const cl = n2(u * 1.5 + 9, v * 1.5, 4); if (cl > 0.6) { const k = clamp((cl - 0.6) * 4, 0, 0.85); col = [lerp(col[0], 250, k), lerp(col[1], 250, k), lerp(col[2], 250, k)]; } }
      const i = (y * W + x) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  t.addEventListener('dispose', () => texCache.delete(key));
  texCache.set(key, t); return t;
}

export function planetMesh(b: Body): THREE.Group {
  const g = new THREE.Group();
  const lava = b.sub === 'lava';
  const mat = new THREE.MeshStandardMaterial({ map: planetTexture(b), roughness: 0.95, metalness: 0, emissive: lava ? 0xff5010 : 0x000000, emissiveIntensity: lava ? 0.35 : 0, emissiveMap: lava ? planetTexture(b) : null });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(b.radius, 40, 26), mat);
  sphere.rotation.x = -1.15; g.add(sphere); g.userData.spin = sphere; // tip the pole away from the camera so the texture seam is hidden
  const atmo: Record<string, number> = { terran: 0x6aa8ff, ocean: 0x6ab8ff, jungle: 0x8fd8a0, toxic: 0xd8e070, gas: 0xf0c890, icegiant: 0x9fe0f0, desert: 0xe0b080, lava: 0xff6030 };
  if (atmo[b.sub]) {
    const a = new THREE.Mesh(new THREE.SphereGeometry(b.radius * 1.06, 32, 20), new THREE.MeshBasicMaterial({ color: atmo[b.sub], transparent: true, opacity: 0.16, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(a);
  }
  if (b.ring) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 4; const x = c.getContext('2d')!;
    const r = new RNG(b.seed + 3);
    for (let i = 0; i < 128; i++) { const al = r.chance(0.12) ? 0 : r.range(0.15, 0.7); x.fillStyle = `rgba(${200 + r.int(-30, 30)},${185 + r.int(-30, 30)},${160 + r.int(-30, 30)},${al})`; x.fillRect(i, 0, 1, 4); }
    const t = new THREE.CanvasTexture(c);
    const rg = new THREE.RingGeometry(b.radius * 1.35, b.radius * 2.3, 64, 1);
    const uv = rg.attributes.uv; const pos = rg.attributes.position;
    for (let i = 0; i < uv.count; i++) { const rad = Math.hypot(pos.getX(i), pos.getY(i)); uv.setXY(i, (rad - b.radius * 1.35) / (b.radius * 0.95), 0.5); }
    const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2 + 0.18; g.add(ring);
  }
  return g;
}

export function starMesh(radius: number, color: number): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45) })));
  g.add(glowSprite(color, radius * 7, 0.9));
  g.add(glowSprite(0xffffff, radius * 3.4, 0.7));
  return g;
}

export function starfield(seed: number): THREE.Points {
  const r = new RNG(seed); const n = 2600; const pos = new Float32Array(n * 3); const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = r.range(-1, 1), th = r.range(0, TAU), s = Math.sqrt(1 - u * u);
    pos[i * 3] = s * Math.cos(th) * 900; pos[i * 3 + 1] = u * 900; pos[i * 3 + 2] = s * Math.sin(th) * 900;
    const b = r.range(0.35, 1), tint = r.next();
    col[i * 3] = b * (tint < 0.2 ? 1 : 0.85); col[i * 3 + 1] = b * 0.9; col[i * 3 + 2] = b * (tint > 0.75 ? 1 : 0.85);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, depthWrite: false, depthTest: false }));
  pts.renderOrder = -10; pts.frustumCulled = false;
  return pts;
}
