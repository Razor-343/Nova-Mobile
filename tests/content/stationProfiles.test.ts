// ISL-195: the station profile tuning (content/data/stationProfiles.ts) passes the content validator.
import { describe, it, expect } from 'vitest';
import { STATION_TYPES, SITE_SERVICES } from '../../src/sim/game/galaxy';
import { validateStationProfiles } from '../../src/sim/game/stationProfile';
import { FACTION_TRAITS, PLAYER_POP, PROFILE_TYPES } from '../../src/content/data/stationProfiles';

const types = Object.keys(STATION_TYPES), kinds = Object.keys(SITE_SERVICES).filter(k => k !== 'ruins' && k !== 'wild'); // nobody lives at ruins or on wild ground

describe('station profile data', () => {
  it('validates', () => { expect(validateStationProfiles(types, kinds)).toEqual([]); });
  it('catches a missing baseline, an unknown faction, an unknown module, an out-of-range upgrade and wealth', () => {
    expect(validateStationProfiles([...types, 'nebulahub'], kinds).join()).toMatch(/nebulahub.*no profile baseline/);
    const hub = { ...PROFILE_TYPES.tradehub };
    (FACTION_TRAITS as any).nobody = { pop: 0, upgrade: 0, wealth: 0, wear: 0 }; (PLAYER_POP as any).warpcore = 3; PROFILE_TYPES.tradehub.upgrade = 9; PROFILE_TYPES.tradehub.wealth = 2;
    try {
      const e = validateStationProfiles(types, kinds).join('\n');
      expect(e).toMatch(/nobody\]: unknown faction/); expect(e).toMatch(/warpcore.*not a base module/); expect(e).toMatch(/tradehub.*upgrade 0\.\.3/); expect(e).toMatch(/tradehub.*wealth 0\.\.1/);
    } finally { delete (FACTION_TRAITS as any).nobody; delete (PLAYER_POP as any).warpcore; PROFILE_TYPES.tradehub = hub; }
  });
});
