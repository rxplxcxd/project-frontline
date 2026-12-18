# Decision Log

Short entries; architectural decisions get an ADR in `documentation/adr/`.

| # | Decision | Why | Who / when |
|---|---|---|---|
| 1 | Work directly on `main` | Owner chose it (Pages deploys from `main`) | owner, widget answer |
| 2 | Install Blender as pip `bpy` 5.3.1 in a venv | headless, no GUI download, scriptable | owner approved |
| 3 | Babylon.js 9 + WebGL2 as the shipping renderer (ADR-001, ADR-002) | mature, TS-native, Havok integration, glTF; WebGPU later | dev |
| 4 | One deterministic simulation shared by client and server (ADR-003) | prediction = server logic; offline = online rules | dev |
| 5 | Colyseus rooms with custom snapshots instead of schema sync (ADR-004) | full control over prediction, interpolation, quantisation | dev |
| 6 | Use `@colyseus/core` + `@colyseus/ws-transport` directly, not the `colyseus` umbrella | umbrella pulls many optional peers; smaller, explicit | dev |
| 7 | Procedural assets only for now (ADR-005) | zero license risk, no network access to asset hosts | dev |
| 8 | Synthesized audio | no sample licensing, tiny download, faction motifs | dev |
| 9 | Local profile progression, also online (ADR-006) | no accounts/hosting yet; no real money involved | dev, revisit in Phase 4 |
| 10 | Characters coloured by palette texture, not vertex colours | Babylon instanced `color` buffer overrides vertex colours | dev, after white-character bug |
| 11 | Remote players permanently protected in the client's local sim | predicted shots must never deal damage | dev |
| 12 | RTT = median of last 5 samples | one long frame must not skew lag compensation | dev, after online test |
| 13 | Documentation in English | matches code/UI language; summaries to the owner in German | dev |
| 14 | No dedicated server hosting yet | any always-on host may need an account/payment → owner decision | dev, per directive |
