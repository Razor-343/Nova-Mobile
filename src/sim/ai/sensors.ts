// Passive and active sensors (addendum A5 beat 1: both sides see a drive plume before they see the hull).
// Infra-red detection range grows with the square root of the IR signature (inverse-square falloff of a hot plume);
// radar range with the fourth root of the radar cross-section (two-way 1/r^4). A burning drive raises the IR
// signature several times over (ThermalSystem.irSignature), so a ship under thrust shows up on IR well before radar.
// Jamming shortens radar range only. Pure functions; the arena owns the per-ship pictures.

/** IR detection range (gu) of a signature-1 (cold, radiators in) ship. */
export const IR_RANGE = 1300;
/** Radar detection range (gu) of a cross-section-1 ship. */
export const RADAR_RANGE = 1700;

/** Passive radio range (gu) of an emission-1 source. A pinging scanner is a loud emitter (ISL-62). */
export const EM_RANGE = 6000;

export const IR = 1, RADAR = 2, EM = 4;

/** Range at which an observer hears an emitter of `emission` (0 = silent). */
export const emRange = (emission: number): number => EM_RANGE * Math.sqrt(Math.max(0, emission));

/** Range at which an observer detects a contact on IR. */
export const irRange = (irSignature: number): number => IR_RANGE * Math.sqrt(Math.max(0, irSignature));

/** Range at which an observer detects a contact on radar; `jam` (0..) shortens it, `eccm` (0..1) restores part of it. */
export function radarRange(crossSection: number, jam = 0, eccm = 0): number {
  const j = Math.max(0, jam) * (1 - Math.max(0, Math.min(1, eccm)));
  return RADAR_RANGE * Math.pow(Math.max(0, crossSection), 0.25) / (1 + j);
}

/** Bitmask of the sensors (IR | RADAR | EM) that hold a contact at `range`. `emission` is the contact's radio output. */
export function detect(range: number, irSignature: number, crossSection: number, jam = 0, eccm = 0, emission = 0): number {
  return (range <= irRange(irSignature) ? IR : 0) | (range <= radarRange(crossSection, jam, eccm) ? RADAR : 0) | (emission > 0 && range <= emRange(emission) ? EM : 0);
}

/** First detection of a contact by one sensor: what A5 beat 1 is asserted on. */
export interface SensorEvent { observer: number; contact: number; sensor: typeof IR | typeof RADAR | typeof EM; range: number; tick: number }
