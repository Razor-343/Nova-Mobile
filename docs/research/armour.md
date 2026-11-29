# Armour modules (`kind: 'armour'`)

Analogues for the `armor` and `reactive` module families:

- Composite armour: layered ceramic and steel/aluminium laminates. Typical rolled homogeneous armour (RHA) equivalence for modern ceramic composites is 1.5 to 3 times steel by mass against kinetic rounds.
- Reactive armour: explosive reactive armour (ERA) tiles, which disrupt shaped-charge jets and long-rod penetrators. Effective against HEAT-type payloads, much less so against slow large kinetic slugs.

The prototype stats are balance values (hull bonus, damage resist fraction). Penetration values in ammo records (baseline ball = 1.0) are the relative scale future armour mechanics will compare against. See `scaling.md`.

## Armour material classes (`ArmourMaterial`, ISL-30)

Ammo records carry `armourMult`: effectiveness against each class (1 = neutral). The sim multiplies it into penetration and damage. Values are balance numbers anchored to the behaviours below.

- `steel`: rolled homogeneous armour (RHA). The baseline. Kinetic rods and shaped charges do best here (rod multipliers 1.4-1.7, HEAT 1.6-1.7).
- `composite`: layered ceramic/steel/polymer laminate, about 1.5-3x RHA by mass against kinetic rounds, better still against shaped charges. Multipliers for ball and AP drop to 0.4-0.9.
- `ceramic`: monolithic or tiled ceramic (alumina, boron carbide, silicon carbide). Shatters small and medium penetrators, weaker against heavy long rods and tungsten. Also resists laser heating (ablative); lasers 0.3.
- `whipple`: spaced Whipple/stuffed shield, the standard answer to hypervelocity debris and shaped-charge jets. A sacrificial bumper breaks up the projectile or disrupts the jet before the main plate. HEAT 0.5, long rods 0.9-1.0 (a long rod survives a thin bumper).
- `reactive`: explosive reactive armour tiles. Disrupt shaped-charge jets (HEAT 0.3) and long rods (APFSDS 0.7); little effect on ball, HE or lasers (1.0). Heavy slugs 0.9.

Real analogues: RHA (MIL-A-12560), Chobham-type composite, alumina/silicon-carbide ceramic tiles (Dragon Skin-class for personal armour, 14-30 mm), the Whipple shield (Fred Whipple, 1946; ISS micrometeoroid shields), ERA (Kontakt-1 / M19 and Relikt-class tiles).

Penetration scale: baseline ball = 1.0. Dedicated penetrators (APDS 2.2, APFSDS 2.8, sabot slug 4.0, tungsten 4.2, DU 4.8) and HEAT (3.0-3.5) sit above; blast and fragmentation (0.4-0.6) below. See the per-record notes in `ammo-*.md`.

## Module ids: composite and reactive plating
Game modules for the analogues above. `armor` (Composite Armour) is the ceramic-steel laminate, `reactive` (Reactive Plating) the explosive reactive tiles. Further plating, spaced shields and countermeasures are in `modules-defence.md`.

- `armor1` Composite Armour I: tech 1, size 1, mass 14, power +0, cost 2000; hull +110.
- `armor2` Composite Armour II: tech 2, size 2, mass 31, power +0, cost 6800; hull +209.
- `armor3` Composite Armour III: tech 3, size 3, mass 63, power +0, cost 20000; hull +385.
- `reactive1` Reactive Plating I: tech 3, size 1, mass 9, power -2, cost 5500; resist +0.13, hull +30.
- `reactive2` Reactive Plating II: tech 4, size 2, mass 20, power -4, cost 18700; resist +0.18, hull +57.
- `reactive3` Reactive Plating III: tech 5, size 3, mass 41, power -7, cost 55000; resist +0.23000000000000004, hull +105.
