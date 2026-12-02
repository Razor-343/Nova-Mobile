// What size to say a body is (ISL-139). Real-layout bodies carry their physical radius in km (realDetail.ts). A mining patch's
// "radius" is the half-width of the stretch of belt it covers, so it is an extent, not a radius, and a belt or field must never
// be valued or described by its orbit. Legacy bodies keep their old display scale (1 radius unit = 22 km).
import type { Body } from './galaxy';
import { distanceReadout } from './scale';

const LEGACY_KM_PER_RADIUS = 22;

/** Radius in km for a star, planet, moon, comet or station (a patch's half-extent for a field). */
export function bodyRadiusKm(b: Body): number {
  const km = (b as { radiusKm?: number }).radiusKm;
  return km !== undefined ? km : b.radius * LEGACY_KM_PER_RADIUS;
}
const isComet = (b: Body) => (b as { realKind?: string }).realKind === 'comet';
const isPatch = (b: Body) => b.kind === 'field' && !isComet(b);

/** The size rows for the body panel: right quantity per kind, in km / AU. */
export function bodySizeRows(b: Body): { label: string; value: string }[] {
  const km = bodyRadiusKm(b), fmt = (k: number) => distanceReadout(k).main;
  if (isPatch(b)) return [{ label: 'Extent', value: fmt(km * 2) }];
  const rows = [{ label: 'Radius', value: fmt(km) }];
  if (b.ring) rows.push({ label: 'Ring span', value: fmt(km * 2 * 2.3) }, { label: 'Ring width', value: fmt(km * (2.3 - 1.35)) });
  return rows;
}
