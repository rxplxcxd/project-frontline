# ADR-010: Tests by what was changed

**Status:** accepted, 2026-12-25 · **In force since:** 0.18.0

## Context
The complete row of browser tests takes about two hours on this machine. Running it for every small change is slow, leaving parts out by feeling is dangerous.

## Decision
[TEST_STRATEGY.md](../TEST_STRATEGY.md): `tests/plan.json` says for each test which files it depends on, `tools/due.mjs` names what is due since a commit and keeps results together with the commit they belong to. A result holds for unchanged files only. Before publishing everything due must have passed on exactly the published code.

## Consequences
Changes in documents or tools need no browser test. A file nobody listed makes every test due. Five words say how far something is proven; only a real device earns the last.

## Alternatives looked at
Everything always · by hand · only unit tests before publishing.
