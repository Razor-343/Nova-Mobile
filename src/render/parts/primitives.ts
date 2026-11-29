// Reusable solid primitives for the ship grammar and the station generator (ISL-53). Every helper returns a fresh geometry
// that PartBuilder consumes. Ships point along +X with Y up; wings and pylons extend toward +Z (mirror with PartBuilder.pair).
import * as THREE from 'three';
import { lerp } from '../../core/util';

/** A box that narrows toward the nose (+X). The basic hull building block. */
export function taperBox(len: number, w: number, h: number, noseTaper: number, tailTaper = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(len, h, w, 5, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) / len + 0.5;
    const k = t > 0.5 ? lerp(1, noseTaper, Math.pow((t - 0.5) * 2, 1.4)) : lerp(tailTaper, 1, t * 2);
    p.setY(i, p.getY(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals(); return g;
}

/** A round hull section: tapered cylinder along X, `w` wide and `h` tall (an ellipse when they differ). */
export function tube(len: number, w: number, h: number, noseTaper: number, tailTaper = 1, seg = 8): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.5 * noseTaper, 0.5 * tailTaper, len, seg, 1);
  g.rotateZ(-Math.PI / 2); g.scale(1, h, w);
  return g;
}

/** A swept wing lying in the XZ plane, extending to +Z. */
export function wing(span: number, chord: number, sweep: number, thick: number): THREE.BufferGeometry {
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

/** A cylinder lying along X (barrels, tanks, nozzles). */
export function rod(len: number, r: number, seg = 8, rTail = r): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, rTail, len, seg, 1); g.rotateZ(-Math.PI / 2); return g;
}

/** A flat disc in the XZ plane (turret rings, roundels, deck plates). */
export function disc(r: number, h: number, seg = 10): THREE.BufferGeometry { return new THREE.CylinderGeometry(r, r, h, seg, 1); }

/** A ring in the XZ plane (hab ring, station ring). */
export function ring(R: number, r: number, seg = 20, tube = 6): THREE.BufferGeometry { const g = new THREE.TorusGeometry(R, r, tube, seg); g.rotateX(Math.PI / 2); return g; }

/** A thin radial spoke from the centre out to radius `R` along +X, rotated about Y by `a`. */
export function spoke(R: number, t: number, a: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(R, t, t); g.translate(R / 2, 0, 0); g.rotateY(a); return g;
}

export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
