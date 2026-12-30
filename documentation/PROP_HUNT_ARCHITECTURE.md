# Prop Hunt — how it is built

| Part | File | What it does |
|---|---|---|
| Rules | `packages/game-core/src/hunt.ts` | table `HUNT`, `disguises(map)`, class `Hunt`: rounds, shapes, tricks, whistles, listening, cost of wrong shots |
| Bots that hide | `packages/game-core/src/hider.ts` | choose a place where their kind stands, settle, flee when hit, use tricks |
| Bots that hunt | `packages/game-core/src/bots.ts` (`seek`, `test`) | go where it whistled, look at things, become suspicious (`Hunt.suspects`), shoot at some that are only things |
| Wire | `net.ts` (`ph`), `relevance.ts`, `apps/game-server/src/room.ts` | the state each side may know: `Hunt.known` |
| Picture, sound, display | `apps/game-client/src/game/hunt.ts` (`HuntPlay`), `ui/hud/hunt.css` | things, dark, keys, marks |
| Furniture that is none | `engine/libraryRenderer.ts` (`guest`, `actor`, `reach`) | see below |

**Shapes** are not a list of their own: `disguises` reads the solid pieces of the map's furniture (size, frequency) and is cached per map. Client and server compute the same list, so an index is enough on the wire.

**A thing at rest is furniture.** `LibraryRenderer.guest` adds a group with one piece: the same light, soft shade, level of detail, shadow and draw distance as everything around it, through the same code. Nothing in the
picture can give it away. On its way it is a copy of its own (`actor`), lit for where it is and made anew every 2.5 m, that rolls, hops, slides or walks on its corners (`Thing.show`). The box a shot meets is
upright and as large as the model (`HitTarget.thing`); it does not tilt with the picture, which leans by at most 17° while a drum rolls.

**Buttons.** Whoever hides sends the usual input; `Hunt.hands` turns fire, reload, melee, grenade, medicine and plate into shape and tricks and passes on only movement. The server does the same with what a client sends.

**What a hunter is told**: shapes only of people the relevance rules let them see, without remaining changes and tricks; copies without the name of their owner; whistles without a name. A changed client can still tell
a hidden player from furniture once in view: the server has to say where to draw it.

**Tests**: `tests/unit/hunt.test.ts` (rules, whole matches of bots), `tests/multiplayer/hunt.ts` (server and two clients), `tests/browser/hunt.mjs` (`--touch`, `--pad`).
