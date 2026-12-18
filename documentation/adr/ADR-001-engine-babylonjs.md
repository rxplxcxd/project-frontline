# ADR-001: Babylon.js as the engine

**Status:** accepted · 2026-12-18

## Context
The directive names Babylon.js + Havok. Alternatives for a browser FPS: three.js (+ Rapier),
PlayCanvas (editor-centric, hosted tooling), Unity/Godot web exports (large downloads, weak
mobile web performance, no shared TS simulation).

## Decision
Babylon.js 9 (`@babylonjs/core`) with the Havok plugin, written in TypeScript, built by Vite.

## Consequences
- + First-class TypeScript, glTF loader, PBR, post-processing pipelines, thin instances,
  WebGPU engine available for later, Havok integration.
- + Engine code is npm-installed: no download outside the package registry.
- − Large library; barrel imports produce an 8 MB chunk → must move to deep imports.
- The engine must never be switched silently; any change requires a new ADR and owner consent.
