# ADR-011: Zombies and Extraction as modes of the same game

**Status:** accepted, 2026-12-25 · **In force since:** planning

## Context
Both modes need many figures, things to carry and rules that change through the match; Extraction has values that last.

## Decision
Both live in the shared deterministic rules and run offline as online, as all modes (ADR-003). Before code: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md), [EXTRACTION_MODE_BIBLE](../EXTRACTION_MODE_BIBLE.md), then a simulation of their economy. Crowds get a figure of their own (movement in a texture, instances) and one flow field instead of a search for each. Extraction starts as a marked local prototype with its own stash; the public form needs accounts, a database only the server writes to, and booking in one step.

## Consequences
Nothing of value is ever believed to a client. No paid service follows from this decision; the server stays the owner's choice (V22).

## Alternatives looked at
A separate program for each mode (two sets of weapon rules) · Extraction with the browser profile online (can be edited by anyone).
