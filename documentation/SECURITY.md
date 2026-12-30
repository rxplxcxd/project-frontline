# Security

## 1. Secrets
- No secrets exist in the repository, and none are needed today: the client is static, the
  server needs only `PORT` and an optional `SERVER_NAME`.
- Rule: never commit tokens/keys/passwords; never ask anyone to publish an API key. Future
  secrets go to GitHub Actions secrets or the host's secret store, referenced by name only.
- `.gitignore` excludes `.env*`, test output and build artefacts.

## 2. Threat model (competitive browser FPS)
| Threat | Mitigation today | Status |
|---|---|---|
| Speed/teleport hacks | server simulates movement from inputs only; client positions are never trusted | ✅ tested (`test:mp`: 1 m max from a burst) |
| Input flooding / time manipulation | per-client queue cap (12), ≤ 8 inputs per message, input credit budget refilled once per tick, sequence must increase | ✅ |
| Message flooding | Colyseus `maxMessagesPerSecond = 240` | ✅ |
| Malformed messages | `sanitizeInput` clamps and type-checks every field; unknown/garbage dropped | ✅ tested |
| Fire-rate / ammo hacks | fire timing, magazines, reloads simulated on the server | ✅ |
| Hit fabrication | hits traced on the server; client never reports hits | ✅ |
| Lag-switch abuse of lag compensation | the moment a client says it was showing is never taken as the future, never behind one it had already shown at a shot, and the rewind is capped at 400 ms (`MAX_REWIND`) | ✅ |
| Wallhacks (ESP) | per-client snapshots: only self, teammates, players within 10 m, in line of sight (with peek margin and velocity lead) or audibly firing; positional events filtered the same way (`relevance.ts`) | ✅ tested (unit + `test:mp`: 40 of 55 snapshots withheld players) — radar-style info from loud gunfire remains by design |
| Aimbots | none (server-side statistical detection planned) | ⚠ open |
| Name injection (XSS) | `sanitizeName` strips to letters/digits/` ._-`, 16 chars; UI builds DOM via text nodes | ✅ tested |
| Loadout spoofing | loadouts validated against weapon/attachment tables | ✅ |
| Old/modified clients | protocol version check on join | ✅ tested |
| Idle slots | kicked after 60 s without input | ✅ |

## 3. Client
- No `eval`, no remote code; UI is built with DOM APIs and text nodes. The few `innerHTML`
  uses are fixed markup (medal SVGs from data) or escape player-provided text first
  (world name tags, `escapeHtml` in `ui/hud.ts`).
- Service worker only caches same-origin GET requests; versioned per build.
- Local profile in `localStorage` (`frontline.profile.v2`, with `.copy`, `.broken` and `.before` beside it) with versioned migration; export and import
  as a file in the settings. What is read in goes through the same check as what is stored: unknown fields fall away, numbers are bounded, text stays text.

## 4. Progression integrity (honest limitation)
Progression (XP, unlocks, credits) is stored **client-side** for offline and online play. A
player can edit their own local profile. This is acceptable only because there is no real
money and nothing tradeable; it is **not** acceptable for ranked play. Before any ranked mode
or public leaderboards: server-side accounts with server-awarded progression (see §5).

**Extraction** has things of lasting value. Its public form therefore waits for: accounts, a database only a trusted server writes to, booking in one step with
numbers used once, rules that refuse every direct write, tests with an altered client. The list stands in [EXTRACTION_MODE_BIBLE](EXTRACTION_MODE_BIBLE.md) part I. Until then only a local
prototype with a stash of its own, marked as such. **Zombies**: marks count within the match and are kept by the server; public tables of records only with accounts.

## 5. Accounts & auth (research, no decision implemented)
Requirements: free tier, no credit card, works on static hosting, GDPR-friendly, optional
(guest play must remain).
| Option | Pros | Cons |
|---|---|---|
| Self-hosted on the game server (passkeys/WebAuthn + signed session tokens, SQLite) | no third party, free, privacy | we own password-less recovery, backups, abuse handling |
| Supabase Auth (free tier) | OAuth providers, Postgres for profiles | external account needed; free-tier limits/pausing |
| Firebase Auth (Spark plan) | mature, anonymous → linked accounts | Google account/project needed; vendor lock-in |
| Colyseus `@colyseus/auth` | integrates with rooms | still needs a database/host |
Decided on 2026-12-30: **Firebase on the free plan**, in the project the owner set up. How it is used, what its rules shut out and what they cannot prove: [ACCOUNTS.md](ACCOUNTS.md). The values in `fire.ts` are the public ones; no private key exists in this repository.

## 6. Hosting the game server (not done)
The client is on GitHub Pages; the dedicated server is not hosted (any always-on host is a
service that may require an account or payment → owner decision). Players can run
`npm run server` locally and connect via the Online dialog.

## 7. Reporting
Security issues: open a private GitHub security advisory on the repository.
