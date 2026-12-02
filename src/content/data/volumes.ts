// Volumes and property (ISL-148, Addendum E7): storage is measured in cubic metres and has no time-based fee.
// Pure data. The research behind every figure is docs/research/storage-volumes.md; tests/content/volumes.test.ts checks that
// every commodity, module slot and size class below is named there.

/** Bulk density in kg per cubic metre of each commodity as it is stored (packed, crated or baled). One tonne takes 1000 / density m3. */
export const COMMODITY_DENSITY: Record<string, number> = {
  food: 700, water: 1000, biologics: 600, textiles: 300, medicine: 500,
  ferrous: 2400, rareearth: 2000, ice: 600, crystal: 1500,
  alloys: 3500, helium: 60, polymers: 600, machinery: 400, electronics: 250, luxuries: 200, arms: 350,
  relics: 800, glint: 500, blackice: 1000,
};

/** Installed density in kg per m3 of a module by slot, counting its housing and packing. */
export const SLOT_DENSITY: Record<string, number> = { W: 1200, T: 1000, D: 2000, C: 900, U: 600 };
/** Families whose density differs from their slot (hollow pods and tanks are light). */
export const FAMILY_DENSITY: Record<string, number> = { cargo: 150, bulkpod: 150, container: 150, tank: 300, cryotank: 300, rmtank: 300, bladder: 200 };

/** Volume in m3 of one unit of each fabricated job item (content/jobs.ts JOB_ITEMS), crated as shipped. */
export const JOB_ITEM_M3: Record<string, number> = {
  'ammo-pack': 0.4, 'missile-pack': 2.5, 'drone-pack': 1.2, 'repair-parts': 0.8, 'outpost-kit': 40, 'station-kit': 220, 'gate-kit': 900,
};

/** Smallest volume of any item, in m3. */
export const MIN_ITEM_M3 = 0.5;

/** Hangar volume of a parked ship by size class (1 fighter .. 6 capital): its bounding box plus working clearance, in m3. */
export const SHIP_BERTH_M3: Record<number, number> = { 1: 300, 2: 1500, 3: 6000, 4: 25000, 5: 100000, 6: 400000 };

export type PropertyKind = 'hangar' | 'warehouse' | 'berth';
export interface PropertyDef { id: PropertyKind; name: string; desc: string; m3: number; perM3: number; maxPerSite: number }
/** One-time purchases that add storage at a station. `perM3` is the base price per cubic metre before the station's multipliers. */
export const PROPERTY: Record<PropertyKind, PropertyDef> = {
  hangar: { id: 'hangar', name: 'Hangar lot', desc: 'A private bay for modules and small cargo.', m3: 2500, perM3: 6, maxPerSite: 8 },
  warehouse: { id: 'warehouse', name: 'Warehouse', desc: 'Racked bulk storage for trade goods.', m3: 25000, perM3: 3, maxPerSite: 6 },
  berth: { id: 'berth', name: 'Ship berth', desc: 'A docking cradle and hangar floor big enough for a warship.', m3: 120000, perM3: 1.5, maxPerSite: 4 },
};
export const PROPERTY_KINDS: readonly PropertyKind[] = ['hangar', 'warehouse', 'berth'];

export const STORAGE_RULES = {
  /** Free personal storage at every station, m3 (Addendum E15.6). */
  freeM3: 1000,
  /** A property sells back for this fraction of the price paid. */
  sellFraction: 0.7,
  /** Module resale value fraction (unchanged from the old storage rules). */
  moduleSellFraction: 0.6,
};

/** Price multiplier by the kind of site: land inside a city costs more than a berth on an outpost. */
export const SITE_KIND_FACTOR: Record<string, number> = { station: 1, orbital: 1, port: 0.8, city: 1.5, outpost: 0.5 };
/** Price multiplier by the station's economy (`Site.econ`): rich hubs charge more for floor space. */
export const ECON_FACTOR: Record<string, number> = {
  trade: 1.3, hightech: 1.25, tourism: 1.2, research: 1.1, industrial: 1, refinery: 0.95, military: 0.9, agri: 0.85, pirate: 0.75, mining: 0.8, colony: 0.7,
};
