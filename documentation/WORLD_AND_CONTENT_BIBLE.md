# World & Content Bible

## Port Meridian
A fictional, mid-sized port city on a cold northern coast. Container terminals and rail yards
on the south side, "the Strip" of casinos and hotels downtown, old warehouses turned into
lofts, and the Cape Varden headland with its lighthouse and shipping approach. Offshore:
platforms, an island resort (Sunfall) and the anchorage where impounded ships wait.

Tone: grounded and lived-in. Rust streaks, salt crust, safety yellow, stencilled container
codes, sodium lamps against blue night. Nothing references real cities, companies, agencies
or brands. Container markings use invented line codes; signage is generic.

## Places (map slate)
| Map | Setting | Status |
|---|---|---|
| **Blackwater** | container freighter MV Halcyon Star off Cape Varden | ✅ playable, 4 weather variants |
| Dead Freight | Meridian South rail yard at dawn | ⬜ in production (operations already written) |
| Deepwater | offshore platform | ⬜ planned |
| High Stakes | casino on the Strip at night | ⬜ planned |
| Sunfall | resort island | ⬜ planned |
| Cold Storage | research complex / cold store | ⬜ planned |
Planned maps appear on the Play screen as "coming soon" chips; nothing pretends to be playable.

## Recurring world elements
- **MV Halcyon Star** — the freighter at the centre of several operations (diverted, impounded,
  inspected, fought over by contractors).
- **Container 7-Bravo** — the one that "opened from the inside" (Operation Grey Ledger).
- **The 2019 harbour riots** — the reason the Police SRD exists.
- **Atlas vs Northstar** — a contractor rivalry that spans maps and operations.

## Art direction
- Physically based materials generated in code (`apps/game-client/src/engine/textures.ts`):
  painted steel with rust and chips, wet deck, grating, concrete, wood, rubber, fabric,
  container paint per colour family, water. Wetness darkens albedo and lowers roughness
  per weather variant.
- Lighting: one key (moon/sun) per variant + hemispheric fill, up to 8 point lights by quality,
  light probes tint characters, exposure per variant, bloom/FXAA/grain on Medium+.
- Characters: one procedural operator mesh (Blender) with gear variations per faction and a
  palette texture (skin, cloth, vest, helmet, gloves, boots, pouches, reflective strips).
- Weapons: original silhouettes modelled procedurally with named sockets for attachments.

## Content rules
- Every asset is listed in `content/ASSET_LICENSES.md` with origin and license.
- Free-first: CC0 libraries (Poly Haven, ambientCG, Kenney) are the approved external sources
  once network access to them is granted; nothing external is used today.
- No brand-like logos, no real weapon trademarks, no real insignia, no extremist symbolism.
- Text content (briefings, lore, medal names) is original.

## Seasonal / event content (planned)
Operations already support `activeFrom`/`activeTo` dates and per-operation challenges, so a
"season" is a set of dated operations, a few cosmetics with earn-only unlocks and a map variant.
