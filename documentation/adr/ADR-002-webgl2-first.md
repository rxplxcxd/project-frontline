# ADR-002: Ship WebGL2 first, WebGPU later

**Status:** accepted · 2026-12-18

## Context
WebGPU availability is still uneven across browsers and especially mobile; the build
environment has no GPU (SwiftShader supports WebGL2 only), so WebGPU could not be tested.

## Decision
The renderer uses Babylon's WebGL2 `Engine`. A hidden `graphicsApi` setting reserves the switch
to `WebGPUEngine` once it can be tested on real hardware.

## Consequences
- + Works on every target browser today, testable in CI-like headless Chromium.
- − No compute-shader effects for now; post-processing limited to WebGL2 pipelines.
