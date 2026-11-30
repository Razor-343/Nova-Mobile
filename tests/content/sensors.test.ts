// ISL-62: the sensor content tables pass their validator (`npm run validate:content`).
import { describe, it, expect } from 'vitest';
import { MODULES } from '../../src/content/tables';
import { validateSensors, SENSOR_MODULES } from '../../src/content/data/sensors';

describe('sensor content', () => {
  const marks: Record<string, number> = {};
  for (const m of MODULES) marks[m.fam] = Math.max(marks[m.fam] ?? 0, Number(m.id.slice(m.fam.length)) || 0);
  it('passes the validator', () => expect(validateSensors(marks)).toEqual([]));
  it('covers the survey scanner, telescope, SAR, gamma, SIGINT and magnetometer families', () => {
    expect(SENSOR_MODULES.map(m => m.fam).sort()).toEqual(['gamma', 'magnet', 'sar', 'scanner', 'sigint', 'telescope']);
  });
});
