# ADR-007: When the picture may change its size

**Status:** accepted, 2026-12-25 · **In force since:** 0.18.0

## Context
The automatic sharpness changed the canvas after drawing. A canvas is emptied when its size changes, so the browser showed an empty picture until the next one was drawn: the 3D world turned black every few seconds while the HUD (HTML) stayed. A phone draws the pipeline's shaders anew at the new size, which made it longer.

## Decision
`engine/renderer.ts` keeps wishes for another size in `due` and carries them out in `onBeforeAnimationsObservable`, directly before the next picture. After a rebuild of the pipeline the old picture stays until its shaders are ready (at most 3 s). How sharp the picture is, is decided by `engine/governor.ts`: a window of 90 frames, down only when slow for long, up after 4 s of calm, and after a failed attempt twice as long a wait each time (up to 128 s). Changes are written to the diary. Lost graphics: page starts anew (decision 16).

## Consequences
No empty picture by construction. The sharpness settles instead of swinging. Whatever else changes the canvas has to go through `Renderer`. Guarded by `tests/unit/steadiness.test.ts` and `tests/browser/viewport.mjs` (40 drawn pictures, none black; the old build showed 5).

## Alternatives looked at
Drawing twice after a change (costs a picture just when the phone is slow) · `preserveDrawingBuffer` (memory and speed on every phone, does not help against resizing) · fixed sharpness (either blurred or slow).
