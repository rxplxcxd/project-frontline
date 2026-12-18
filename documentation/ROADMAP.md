# Roadmap

Phases follow the master directive; dates are intentionally absent — each phase ends when its
exit criteria pass, not on a calendar.

## Phase 0 — Feasibility & foundation ✅
Environment audit, engine decision (Babylon.js), monorepo, documentation, CI/CD to Pages.

## Phase 1 — Vertical slice ✅ (this state)
Blackwater, TDM/FFA/Training (+ KC, DOM), 6 weapons + attachments, bots ×5, progression loop,
offline play, server-authoritative online prototype, PWA, automated tests.

## Phase 2 — Make it shippable (next)
1. **Bundle**: Babylon deep imports ✅ (main chunk 3.34 MB, 0.85 MB gzip); next: split menu vs
   match code → < 2 MB.
2. **Real-device performance pass** (desktop iGPU, mid-range Android, iPad) and quality-profile
   tuning; frame-time HUD graph.
3. **Server hosting** decision with the owner (free tier vs self-host), `wss://` endpoint,
   region tag in the Online dialog, health page.
4. **Relevance culling** in snapshots ✅ (line of sight + earshot, per-client snapshots).
5. Network impairment tests (100/200 ms RTT, 2 % loss) + tuning of interpolation delay.
6. Touch-control automated test ✅ (`npm run test:touch`); gamepad test still open.
7. Profile import; first-time experience polish (training range prompts).

## Phase 3 — Content
- Map 2 **Dead Freight** (rail yard, dawn) — operations already exist.
- Modes: Search & Destroy, King of the Hill, Capture the Flag.
- Weapons: burst rifle, LMG, second sidearm; more attachments and earn-only camos.
- Destruction tier 2: breakable glass, panels, doors (server-synced state).
- CC0 asset intake (Poly Haven HDRIs/textures, ambientCG materials, Kenney kits) once those
  hosts are reachable — license-recorded via `content/asset-manifest.json`.

## Phase 4 — Accounts & competitive integrity
Guest IDs + optional passkeys on our own server, server-awarded progression, private lobbies
with invite codes, party system, statistical aim analysis, reporting.

## Phase 5 — Live operations
Server-driven content manifest (operations, challenges, featured cosmetics without a client
rebuild), seasonal operation sets with dated windows, maps 3–6 (Deepwater, High Stakes,
Sunfall, Cold Storage), ranked playlists (only after Phase 4).
