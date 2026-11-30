// Shipyard turntable (design 6.3): a hull in its faction livery on a slow turntable, drawn by its own small renderer into
// a canvas inside the station screen. It owns every GPU resource it creates and frees them in dispose(); the shared hull
// materials and textures belong to the game and are left alone.
import * as THREE from 'three';
import type { ShipDef } from '../content/schema';
import { ShipKit, shipMesh } from './meshes';

export class Turntable {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 500);
  private kit = new ShipKit();
  private mesh: THREE.Group | null = null;
  private raf = 0; private last = 0; private spin = 0;
  private readonly still: boolean;
  private disposed = false;

  constructor() {
    this.canvas = document.createElement('canvas'); this.canvas.id = 'turntable'; this.canvas.setAttribute('aria-hidden', 'true');
    this.still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true }); } catch { this.renderer = null; } // no WebGL: the stats still show
    if (this.renderer) {
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.scene.add(new THREE.AmbientLight(0x8fa6c8, 0.9));
      const key = new THREE.DirectionalLight(0xfff0dc, 2.4); key.position.set(4, 6, 5); this.scene.add(key);
      const rim = new THREE.DirectionalLight(0x6aa8ff, 1.1); rim.position.set(-5, 2, -4); this.scene.add(rim);
    }
  }

  get usable(): boolean { return !!this.renderer && !this.disposed; }

  /** Shows `def` in `faction`'s livery, replacing the previous hull (its merged geometry is freed). */
  setShip(def: ShipDef, faction: string, mods?: readonly string[]): void {
    if (!this.renderer || this.disposed) return;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh = null; this.kit.dispose(); }
    const m = shipMesh(def, faction, this.kit, true, mods);
    const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    m.position.sub(c); const holder = new THREE.Group(); holder.add(m); holder.rotation.order = 'YXZ'; holder.rotation.x = 0.32;
    const r = Math.max(size.x, size.y, size.z) / 2 || 1; this.camera.position.set(0, r * 0.55, r * 3.6); this.camera.lookAt(0, 0, 0);
    this.mesh = holder; this.scene.add(holder);
    if (this.still) { holder.rotation.y = -0.6; this.draw(); }
  }

  /** Puts the canvas in `host` (replacing what is there) and starts spinning. Safe to call again after the screen re-renders. */
  attach(host: HTMLElement): void {
    if (this.disposed) return;
    host.replaceChildren(this.canvas); this.resize(host);
    if (!this.raf && !this.still) { this.last = performance.now(); this.raf = requestAnimationFrame(t => this.frame(t)); }
    else if (this.still) this.draw();
  }

  private resize(host: HTMLElement): void {
    if (!this.renderer) return;
    const w = Math.max(120, host.clientWidth || 300), h = Math.max(100, host.clientHeight || 180);
    this.renderer.setSize(w, h, false); this.canvas.style.width = '100%'; this.canvas.style.height = '100%'; this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  private frame(now: number): void {
    this.raf = 0; if (this.disposed) return;
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (this.mesh && !document.hidden) { this.spin += dt * 0.7; this.mesh.rotation.y = this.spin; this.draw(); }
    this.raf = requestAnimationFrame(t => this.frame(t));
  }
  private draw(): void { if (this.renderer && this.mesh) this.renderer.render(this.scene, this.camera); }

  /** Stops the loop and frees the renderer, its context and the ship geometry. Idempotent. */
  dispose(): void {
    if (this.disposed) return; this.disposed = true;
    if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh = null; }
    this.kit.dispose(); this.canvas.remove();
    if (this.renderer) { this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer = null; }
  }
}
