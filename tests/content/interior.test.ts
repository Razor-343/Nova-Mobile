// ISL-186: the room and station-set data passes the content validator (run by `npm run validate:content`).
import { describe, it, expect } from 'vitest';
import { validateInteriorData } from '../../src/interior/stationSets';

describe('interior room data', () => { it('validates', () => { expect(validateInteriorData()).toEqual([]); }); });
