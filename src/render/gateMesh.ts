// An Antecedent jump gate (ISL-145): a ring lying in the flight plane that the ship flies through, its rim lit, with a chevron on the
// rim pointing along the gate's bearing (toward the system it leads to, the same direction as on the galaxy map). Trunk gates, the
// long lanes between hubs, are larger and warmer in colour. Cosmetic: the gate's place and capture range are sim/game/jumpGates.ts.
import * as THREE from 'three';

export function gateMesh(ringGu: number, bearing: number, trunk: boolean): THREE.Object3D {
  const g = new THREE.Group(), R = ringGu * (trunk ? 1.4 : 1), color = trunk ? 0xffc46a : 0x7fd8ff;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R, R * 0.07, 10, 64), new THREE.MeshStandardMaterial({ color: 0x3a4250, metalness: 0.8, roughness: 0.35, emissive: new THREE.Color(color), emissiveIntensity: 0.9 }));
  ring.rotation.x = Math.PI / 2; g.add(ring);
  const field = new THREE.Mesh(new THREE.CircleGeometry(R * 0.93, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  field.rotation.x = -Math.PI / 2; g.add(field);
  const chev = new THREE.Shape(); chev.moveTo(0, 0); chev.lineTo(-R * 0.18, R * 0.12); chev.lineTo(-R * 0.1, 0); chev.lineTo(-R * 0.18, -R * 0.12); chev.lineTo(0, 0);
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(chev), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  arrow.rotation.x = -Math.PI / 2; arrow.position.set(R * 1.25, 0, 0);
  const pivot = new THREE.Group(); pivot.add(arrow); pivot.rotation.y = -bearing; g.add(pivot);   // arena z is the map's y: a bearing turns about -y
  g.userData.ring = ring;
  return g;
}
