# ADR-006: Local progression until accounts exist

**Status:** accepted (temporary) · 2026-12-18

## Decision
Profiles (XP, unlocks, credits, cosmetics) live in `localStorage` with versioned migration
and JSON export, for offline and online matches.

## Consequences
- + No accounts, no backend, no personal data stored by us.
- − Editable by the player; acceptable only because nothing is bought with real money or
  tradeable. Ranked play and leaderboards are blocked until server-side progression (Phase 4).
