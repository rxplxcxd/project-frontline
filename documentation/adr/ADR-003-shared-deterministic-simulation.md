# ADR-003: One shared simulation for client, server and bots

**Status:** accepted · 2026-12-18

## Decision
All game rules live in `packages/game-core` as pure TypeScript with no rendering or I/O:
movement, collision, weapons, combat, modes, bots, progression, maps-as-code. The client runs
it for offline matches and prediction; the server runs it authoritatively; tests run it
headless.

## Consequences
- + Prediction matches the server exactly (verified: 0.000 m divergence at rest online).
- + Offline and online use identical rules; bots are tested without a browser.
- + Maps are data/code, diffable and reviewable.
- − Rendering must adapt to the simulation's representation (boxes, zones), not vice versa.
- − Floating-point determinism across machines is not guaranteed; the server stays
  authoritative and the client reconciles.
