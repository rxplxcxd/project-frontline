# Test strategy

Goal: every change is checked by what it can break, nothing is checked twice for the same code, and a word like "done" always
means the same thing.

## Five words for how far something is

Used in every document of the project.

| Word | Means | Mark |
|---|---|---|
| **Conceived** | worked out on paper, nothing built | 📝 |
| **Implemented** | in the code, type check passes, nothing more is claimed | 🔨 |
| **Technically tested** | automatic tests that fail without it | 🧪 |
| **Checked in the running game** | played or measured in the finished build: pictures, numbers, inputs as a player makes them | 🎮 |
| **Verified on real hardware** | on a real phone, controller, graphics card or over a real network | 📱 |

⬜ stands for not begun. A thing carries the highest word it has *earned*, never the one it is hoped to earn. What needs a real
device stops at 🎮 until somebody has tried it there.

## Which test when

| Moment | What runs |
|---|---|
| While writing | type check of the package, the unit tests of the file (`npx vitest run tests/unit/<file>`): seconds |
| A piece is finished | everything `node tools/due.mjs` names. It compares what each test looks at (`tests/plan.json`) with the state of the last passed run (`tests/passed.json`) |
| Pieces come together | the parts of the big tests that lie on the seam (`handling.mjs --only=…`, `loading.mjs --only=…`, `menu` in lanes) |
| Release | all of it once, on the very build that is published; then CI and a look at the published page |

Rules:

1. **A result belongs to a commit.** `tools/due.mjs --passed` refuses to note one for code that is not committed, and a result no
   longer counts as soon as one of the files behind it changes.
2. **A test that never failed proves nothing.** For each repair the test runs once against the old code and has to fail there.
3. **Expensive tools run when their input changed**: light baking, map photographs, walks through maps, picture sheets. The manifests
   (`content/asset-manifest.json`, `tools/visual-manifest.mjs`) say what belongs to which input.
4. **No waiting for nothing.** Tests that need the whole machine (touch, controls, tracers, camera, online: they play by the clock)
   run alone; the others side by side, at most as many as memory allows (about 2.5 GB for each browser).
5. A failed test is never repeated until it passes: first the cause, then the repair. A test found wrong is corrected and said so.
6. Not measured here, and never claimed: real iPhones, real controllers, frame rates on real graphics cards, how something sounds to a
   human ear.

## Working side by side

One change may be worked on in several places at once when the places do not touch: own files, own ports, own copy of the project
(`git worktree`). What comes back is read and tested together before it goes on `main`. Good pairs: a map and a mode's rules; sound and
animation; documents and long test runs. Bad pairs: two things that both change `game.ts`, `movement.ts` or the network protocol.
