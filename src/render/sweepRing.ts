// ISL-62: the visible ping. A flat ring on the ecliptic that expands from where the ping was fired out to the scanner's full
// range and fades as it goes. Pure presentation of SensorSuite state (sweepR, sweepMax); it owns no game rules.
import * as THREE from 'three';
import type { SensorSuite } from '../sim/game/sensors';

export function makeSweepRing(): THREE.Mesh {
  const g = new THREE.RingGeometry(0.99, 1, 128); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(0x40e0ff).multiplyScalar(1.6), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  m.visible = false; m.frustumCulled = false; m.renderOrder = 5; return m;
}

/** Positions and fades the ring from the sensor state. `camH` keeps the line a visible width however far out it is. */
export function updateSweepRing(m: THREE.Mesh, s: SensorSuite, camH: number): void {
  if (s.sweepR <= 0 || s.sweepMax <= 0) { m.visible = false; return; }
  const r = s.sweepR, f = r / s.sweepMax;
  m.visible = true; m.position.set(s.sweepX, 0, s.sweepZ); m.scale.set(r, 1, r);
  // The inner edge sits at 0.99 of the radius; widen it when the ring is large against the view so it stays a few pixels thick.
  const want = camH * 0.02 / r, thick = want > 0.04 ? 0.08 : want > 0.02 ? 0.04 : want > 0.01 ? 0.02 : 0.01; // a few steps, so the geometry is rebuilt rarely
  const geo = m.geometry as THREE.RingGeometry; if ((geo.userData.t ?? 0.01) !== thick) { geo.dispose(); m.geometry = Object.assign(new THREE.RingGeometry(1 - thick, 1, 128).rotateX(-Math.PI / 2), { userData: { t: thick } }); }
  (m.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - f * f);
}
