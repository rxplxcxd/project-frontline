# ADR-004: Colyseus rooms with custom snapshots

**Status:** accepted · 2026-12-18

## Decision
Use Colyseus for rooms, matchmaking (`filterBy(['mode'])`) and transport, but not its schema
state sync. The server sends compact, quantised snapshots at 20 Hz and roster messages at 1 Hz;
clients send batched quantised inputs at 60 Hz steps. Client-side prediction with
reconciliation for the local player, 100 ms interpolation for others, server-side lag
compensation capped at 400 ms since 0.19.0 (250 ms before), to the moment the shooter's client says it was showing: a guess from the ping
missed nearly every running target as soon as the line had jitter.

## Consequences
- + Full control over what is sent, when, and how it is predicted.
- + Inputs are the only authority a client has → speed/teleport hacks are ineffective.
- − We own snapshot encoding and relevance filtering (not yet implemented).
