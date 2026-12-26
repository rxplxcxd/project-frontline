# ADR-009: One loader, honest bar, patient tries

**Status:** accepted, 2026-12-25 · **In force since:** 0.18.0

## Context
Three failures looked the same to the player: a file missing on the server, a phone without network for ten seconds, a step that waited for something the bar did not count.

## Decision
`core/files.ts` fetches everything, sky pictures and program parts included. Four tries, pauses of 0.5, 1.5 and 4 s; while the phone is offline or the page hidden it waits (up to 60 s) and no try counts; a definite no from the server (4xx) ends at once. What is missing after that is `FileLost`: one automatic new start of the match, then a message with a way out. The bar counts parts that are really awaited, figure included, and `missing` names them; nothing waits for a drawn picture any more.

## Consequences
Same behaviour for every file; no second list of tries anywhere. Last step of the start 20.0 → 0.8 s. A server that is really gone is noticed later (about 10 s).

## Alternatives looked at
More tries in each place that loads · a longer limit (hides the cause) · letting the service worker repeat (does not know what the player waits for).
