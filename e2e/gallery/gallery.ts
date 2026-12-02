// Turntable gallery page (ISL-53): renders contact sheets of hulls and stations through the real grammar, materials and lights,
// one WebGL canvas per sheet. Driven by e2e/gallery.spec.ts, which screenshots it. Dev server only; never part of the build.
import * as THREE from 'three';
import { SHIPS, SHIP } from '/src/content/tables';
import { SHIP_MAKERS, SHIP_CLASSES, HULL_CLASS, DESIGN_LANGUAGE, makerHull, hullLengthM, hullCrew, type MkTier, type SizeVariant } from '/src/content';
import { shipMesh, stationMesh, ShipKit } from '/src/render/meshes';
import { STATION_KINDS } from '/src/render/stationGen';
import { playerStationMesh } from '/src/render/playerStation';
import { partsKey, playerStationParts, ModuleLike } from '/src/render/parts/playerParts';
import type { BaseModuleId } from '/src/content/data/bases';

interface Tile { label: string; make: () => THREE.Object3D; yaw: number }
const TW = 300, TH = 220;
const kit = new ShipKit();
const stdFit = (id: string) => SHIP[id].stdModules;

const bases = SHIPS.filter(s => !s.variantOf);
function sheet(name: string): { tiles: Tile[]; cols: number } {
  const hull = (id: string, faction?: string, mods?: string[], label?: string, yaw = -0.7): Tile =>
    ({ label: label ?? `${SHIP[id].name}${mods ? '' : ''}`, yaw, make: () => shipMesh(SHIP[id], faction ?? SHIP[id].faction ?? 'independent', kit, true, mods) });
  let m = /^hulls-(\d)$/.exec(name);
  if (m) return { cols: 5, tiles: bases.filter(s => s.sizeClass === +m![1]).map(s => hull(s.id, undefined, s.stdModules, `${s.name} · ${s.faction ?? 'neutral'}`)) };
  if (name === 'stations') {
    const tiles: Tile[] = [];
    for (const f of ['concord', 'hegemony', 'redwake']) for (const t of STATION_KINDS) tiles.push({ label: `${t} · ${f}`, yaw: 0.5, make: () => stationMesh(t, 0x88aaff, 100, f, 7) });
    return { cols: 9, tiles };
  }
  if (name === 'player-stations') {
    // ISL-120: one player station growing from its modules (same seed throughout), then the states a module can be in.
    const m = (id: BaseModuleId, state: 'building' | 'built' = 'built', level = 1, downUntil = 0): ModuleLike => ({ id, level, state, downUntil });
    const order: BaseModuleId[] = ['core', 'dock', 'habitat', 'storage', 'reactor', 'market', 'factory', 'turret', 'sensor', 'shipyard', 'rig', 'refinery'];
    const upto = (n: number) => order.slice(0, n).map(id => m(id));
    const player = (label: string, mods: ModuleLike[]): Tile => {
      const parts = playerStationParts(mods, 10);
      return { label, yaw: 0.5, make: () => playerStationMesh(parts, partsKey(parts), 120, 110, 0x6fe08a) };
    };
    return { cols: 4, tiles: [
      player('0 modules · claimed slot', []), player('core ordered · scaffolding', [m('core', 'building')]), player('1 module · core', upto(1)), player('4 modules', upto(4)),
      player('12 modules', upto(12)), player('12 · upgraded factory + rig', [...upto(6), m('factory', 'built', 3), ...order.slice(7, 10).map(id => m(id)), m('rig', 'built', 3), m('refinery', 'built', 3)]),
      player('4 + dock building', [...upto(1), m('habitat'), m('storage'), m('dock', 'building')]), player('4 · raid hit the market', [...upto(3), m('market', 'built', 1, 99)]),
    ] };
  }
  // ISL-146: manufacturer builds. One maker per design language (maker i uses language i mod 30), each on the same four classes.
  const made = (def: ReturnType<typeof makerHull>, label: string): Tile => ({ label, yaw: -0.7, make: () => shipMesh(def, def.faction ?? 'independent', kit, true) });
  m = /^makers-(\d)$/.exec(name);
  if (m) {
    const makers = SHIP_MAKERS.slice((+m[1] - 1) * 15, +m[1] * 15), classes: [string, string][] = [['warden', 'frigate'], ['lawgiver', 'cruiser'], ['mule', 'container'], ['paramount', 'carrier']];
    return { cols: 4, tiles: makers.flatMap(mk => classes.map(([id, cls]) => made(makerHull(SHIP[id], mk, 2, 'M'), `${mk.short} · ${DESIGN_LANGUAGE[mk.language].name} · ${cls}`))) };
  }
  if (name === 'variants') { // one maker's frigate across Mk I-V, and its cruiser across the five sizes
    const mk = SHIP_MAKERS[0], tiers: MkTier[] = [1, 2, 3, 4, 5], sizes: SizeVariant[] = ['S', 'M', 'L', 'XL', 'capital'];
    return { cols: 5, tiles: [...tiers.map(tier => made(makerHull(SHIP.warden, mk, tier, 'M'), `${mk.short} Warden · Mk ${'I II III IV V'.split(' ')[tier - 1]}`)), ...sizes.map(s => made(makerHull(SHIP.lawgiver, mk, 2, s), `${mk.short} Lawgiver · ${s}`))] };
  }
  if (name === 'classes') { // one authored hull per real class, labelled with the real length and crew it stands for
    const pick: Record<string, string> = { fighter: 'gnat', corvette: 'bulwark', frigate: 'warden', destroyer: 'tribune', cruiser: 'lawgiver', battlecruiser: 'sovereign', battleship: 'tyrant', carrier: 'paramount',
      bulk: 'colossus', container: 'drover', tanker: 'brimstone', ore: 'laker', liner: 'grandtour', tug: 'pallet', mining: 'pickaxe', survey: 'wayfinder', salvage: 'gantry', support: 'rivet' };
    return { cols: 6, tiles: SHIP_CLASSES.map(c => { const id = pick[c.id]; if (HULL_CLASS[id] !== c.id) throw new Error(`${id} is not a ${c.id}`); return hull(id, undefined, SHIP[id].stdModules, `${c.name} · ${SHIP[id].name} · ~${hullLengthM(SHIP[id])} m · crew ${hullCrew(SHIP[id])}`); }) };
  }
  if (name === 'factions') {
    const facs = ['concord', 'hegemony', 'combine', 'freehold', 'covenant', 'drift', 'redwake', 'ashen', 'korvane', 'helix', 'ironvein', 'thalassa', 'kestrel', 'sable', 'stellan', 'orison'];
    return { cols: 8, tiles: ['mule', 'tribune'].flatMap(id => facs.map(f => hull(id, f, undefined, `${SHIP[id].name} · ${f}`))) };
  }
  // fits: one hull bare, then what it carries
  const fits: [string, string[]][] = [
    ['bare', []], ['fixed S/M guns', ['wm-ac30', 'wm-ac40', 'wm-ac30', 'wm-ac40']], ['turrets', ['tm-pdc25', 'tm-pdc35', 'tm-pdc25', 'tm-pdc35', 'tm-pdc40']],
    ['rail L + spinal', ['wm-rail200', 'wm-rail200', 'wm-rail800']], ['missiles + torpedo', ['wm-msl70', 'wm-msl70', 'wm-torp400', 'wm-rkt127']], ['lasers', ['wm-las1000', 'wm-las1000']],
    ['armour x4', ['armor2', 'armor2', 'armor2', 'armor2']], ['extra drives', ['thruster2', 'thruster2', 'overdrive2']], ['cargo pods', ['cargo2', 'cargo2', 'cargo2', 'cargo2', 'cargo2']],
    ['reactors', ['reactor3', 'reactor3', 'reactor3', 'reactor3']], ['utility', ['scoop1', 'scanner1', 'tractor1', 'drones1', 'refinery2']], ['full loadout', stdFit('sovereign') ?? []],
  ];
  return { cols: 4, tiles: fits.map(([l, mods]) => hull('tribune', 'concord', mods, `tribune · ${l}`)) };
}

function run() {
  const name = new URLSearchParams(location.search).get('sheet') ?? 'hulls-1';
  const { tiles, cols } = sheet(name), rows = Math.ceil(tiles.length / cols), W = cols * TW, H = rows * TH;
  const wrap = document.getElementById('wrap')!;
  const canvas = document.createElement('canvas'); wrap.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.setScissorTest(true);
  canvas.style.width = `${W}px`; canvas.style.height = `${H}px`; canvas.style.display = 'block';
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0x8fa6c8, 0.9));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.4); key.position.set(4, 6, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x6aa8ff, 1.1); rim.position.set(-5, 2, -4); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(32, TW / TH, 0.1, 5000);
  let calls = 0, triangles = 0, maxTilesTris = 0;
  tiles.forEach((t, i) => {
    const x = (i % cols) * TW, y = H - (Math.floor(i / cols) + 1) * TH;
    const obj = t.make(), holder = new THREE.Group();
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    obj.position.sub(c); holder.add(obj); holder.rotation.order = 'YXZ'; holder.rotation.x = 0.32; holder.rotation.y = t.yaw; scene.add(holder);
    const r = Math.max(size.x, size.y, size.z) / 2 || 1; cam.position.set(0, r * 0.55, r * 3.2); cam.lookAt(0, 0, 0);
    renderer.setViewport(x, y, TW, TH); renderer.setScissor(x, y, TW, TH); renderer.setClearColor(i % 2 ? 0x0d1424 : 0x0a101c, 1); renderer.clear();
    renderer.info.reset(); renderer.render(scene, cam);
    calls += renderer.info.render.calls; triangles += renderer.info.render.triangles; maxTilesTris = Math.max(maxTilesTris, renderer.info.render.triangles);
    scene.remove(holder);
    const lab = document.createElement('div'); lab.textContent = t.label;
    lab.style.cssText = `position:absolute;left:${(i % cols) * TW + 6}px;top:${Math.floor(i / cols) * TH + 4}px;color:#9fc4ee;text-shadow:0 0 3px #000`; wrap.appendChild(lab);
  });
  (window as any).__gallery = { sheet: name, tiles: tiles.length, cols, rows, width: W, height: H, calls, triangles, maxTileTriangles: maxTilesTris, kitSize: kit.size, done: true };
}
run();
