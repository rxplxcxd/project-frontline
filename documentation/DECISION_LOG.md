# Decision Log

Short entries; architectural decisions get an ADR in `documentation/adr/`.

| # | Decision | Why | Who / when |
|---|---|---|---|
| 1 | Work directly on `main` | Owner chose it (Pages deploys from `main`) | owner, widget answer |
| 2 | Install Blender as pip `bpy` 5.3.1 in a venv | headless, no GUI download, scriptable | owner approved |
| 3 | Babylon.js 9 + WebGL2 as the shipping renderer (ADR-001, ADR-002) | mature, TS-native, Havok integration, glTF; WebGPU later | dev |
| 4 | One deterministic simulation shared by client and server (ADR-003) | prediction = server logic; offline = online rules | dev |
| 5 | Colyseus rooms with custom snapshots instead of schema sync (ADR-004) | full control over prediction, interpolation, quantisation | dev |
| 6 | Use `@colyseus/core` + `@colyseus/ws-transport` directly, not the `colyseus` umbrella | umbrella pulls many optional peers; smaller, explicit | dev |
| 7 | Procedural assets only for now (ADR-005) | zero license risk, no network access to asset hosts | dev |
| 8 | Synthesized audio | no sample licensing, tiny download, faction motifs | dev |
| 9 | Local profile progression, also online (ADR-006) | no accounts/hosting yet; no real money involved | dev, revisit in Phase 4 |
| 10 | Characters coloured by palette texture, not vertex colours | Babylon instanced `color` buffer overrides vertex colours | dev, after white-character bug |
| 11 | Remote players permanently protected in the client's local sim | predicted shots must never deal damage | dev |
| 12 | RTT = median of last 5 samples | one long frame must not skew lag compensation | dev, after online test |
| 13 | Documentation in English | matches code/UI language; summaries to the owner in German | dev |
| 14 | No dedicated server hosting yet | any always-on host may need an account/payment → owner decision | dev, per directive |
| 15 | Pictures are squeezed in the player's browser (ASTC/BC7), not shipped as KTX2 | WebP is 5 to 8 times smaller to download; encoding takes 10 to 35 ms each in workers and checks itself on the graphics card | dev, 0.9.4 |
| 16 | After lost graphics the page starts anew instead of keeping second copies for a repair | the copies cost 100 MB on exactly the devices that lose graphics; the match's score is kept | dev, 0.9.4 |
| 17 | A lost connection ends a load with a message | a world with grey surfaces looks broken and cannot be repaired by the player | dev, 0.9.4 |
| 18 | Copies of a material share the original's pictures (`copyMaterial`) | Babylon copies them and nobody disposes the copies | dev, after a leak of 60 textures per map change |
| 19 | Rewards are a ledger: every line says what it alone adds, sums are sums of lines | two counts of the same thing had drifted apart in five places | dev, 0.9.5 |
| 20 | A match is booked the moment it is decided, before anything is shown | a page can go away at any time, on phones it does | dev, 0.9.5 |
| 21 | Online the server's account of a match counts, not the client's own counting | the directive asks for the authoritative state; the prediction counted hits twice | dev, 0.9.5 |
| 22 | An interrupted match counts for kills and experience, not for wins and losses; credits by the minute | nobody shall lose what was earned, and nobody a win rate to a flat battery | dev, 0.9.5 |
| 23 | The pieces of a large map are a file, not program code; whoever opens the map fetches it first (`fetchMap`) | everybody paid for the island at the first start, also for an arena; `getMap` stays synchronous for the simulation | dev, 0.10.1 |
| 24 | glTF extensions are registered one by one, and a test compares them with every model shipped | the loader's full index is half a megabyte of code for formats we do not use | dev, 0.10.1 |
| 25 | Weapons are own models, not free ones from the net | the free ones carry engraved names of real makers or were made for other styles; six designs of one generator belong together, and every attachment fits every weapon | dev, 0.11.0 |
| 26 | A weapon's finer pictures are files of their own, fetched for the one in the hands | eight megabytes for all of them in every first download would be wasted on most players | dev, 0.11.0 |
| 27 | People come from a free library of scanned people (Microsoft Rocketbox, MIT), not from our own generator or paid packs | photographed faces and cloth, recorded movements; MIT allows it with the notice, which is delivered; real flags, badges and names are taken off | dev, 0.12.0 |
| 28 | The visible head stays inside the zone that counts as a head: whoever aims up or down balances with the hips | what one sees must be what one hits; the zones themselves stay the same for everybody | dev, 0.12.0 |
| 29 | Core gameplay first: P0 core, P1 maps, modes, platforms, P2 weapons and operators, P3 cosmetics and seasons | a complete game matters more than decoration | owner, 2026-12-24 |
| 30 | The Christmas hall rests half finished instead of being rushed or thrown away | everything placed and secured, about five steps left, see `content/season/xmas/README.md` | owner, 2026-12-24 |
