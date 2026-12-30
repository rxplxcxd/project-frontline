# Accounts

*Since 0.46.0. Status: technically tested against the service's local stand-in; not switched on for the published page yet (see "What only the owner can do").*

Playing needs no account. With one, the progress goes along to every device.

## What it is

| Part | Where |
|---|---|
| The service: Firebase Authentication and Cloud Firestore, free plan (Spark), project `frontline-9c8d5` | `apps/game-client/src/core/fire.ts`, a file of its own of 67 KB (gzip), loaded only on the way to signing in |
| Who is signed in, when to save | `core/account.ts` |
| Two devices | `core/sync.ts` decides, `packages/game-core/src/meet.ts` adds up |
| Who may read and write what | `firestore.rules` |
| The windows | `ui/accountDialog.ts`; Settings, *Profile data*, *Account* |

Ways in: e-mail with password (at least 8 characters; a letter confirms the address, another one brings back a forgotten password) or Google. Out: sign out, or delete the account with everything in it.

## One document for each player

`profiles/{uid}`: `rev` (counts up with every save), `saved` (the service's clock), `profile` (level, credits, mastery, unlocks, loadouts, statistics, records, challenges, last 30 matches). One document instead of the directive's eight collections: a match changes most of them at once, and one write either happens or does not. It also costs one write instead of eight; the free plan has [20,000 writes and 50,000 reads a day](https://firebase.google.com/docs/firestore/quotas). A save goes out 4 s after the last change, at most every 30 s, and when the page is put away. Nothing is written if nothing changed.

Settings of the device (graphics, touch layout) and the Salvage store stay on the device.

## Two devices

Beside the save lies how the account's was when both last agreed. From there each side goes on for itself, for days without a line if need be. When they meet, what was *earned* on each side since then is added up (points, credits, kills), what was *won* is joined (unlocks, medals, matches), a record is the better one, and what was *chosen* (camo, loadout, name) comes from the side that changed it. A challenge finished on both is paid once. If another device saves at the same moment, the write is refused and the meeting starts over.

If both have a past that never met, the player is asked: this device, the account, or both added up (only if no match is in both).

## What it does not do

- **It proves nothing.** Matches against bots run on the player's own device, so whoever wants to can write any level into their *own* profile. The rules shut out everybody else's, and values that make no sense. Therefore nothing in a profile may give an advantage against people, and no table of the best is built on it. Proof needs a server that runs the matches and keeps the books; Cloud Functions need the paid plan and were not used.
- No public name, no friends list, no picture.

## What only the owner can do

In the [Firebase console](https://console.firebase.google.com), project *frontline-9c8d5*:

1. **Let the page sign in:** *Authentication → Settings → Authorised domains → Add domain*: `rxplxcxd.github.io`. Without it the Google button says that it is not switched on; e-mail works.
2. **Open the database for players' own profiles:** *Firestore Database → Rules*: replace everything there by the contents of [`firestore.rules`](../firestore.rules), then *Publish*. Until then the service refuses every save and the game says that the account could not be reached; nothing is lost.

Found on 2026-12-30 by asking the service: both ways in are switched on, the database exists and is shut.

Also the owner's: a page with a privacy notice. The game says in the window what is kept and where; whether that is enough for the public is a question of law.

## Tests

`tests/unit/sync.test.ts` (two devices, broken lines, double saves) and `tests/browser/accounts.mjs` (the running game with three devices, the rules, letters, deleting). The window of Google itself is not tested: it needs Google.
