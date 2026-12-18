# PROJECT BIBLE — FRONTLINE

## One line
A fast, readable, modern competitive shooter that runs in a browser tab, set in a grounded
fictional port city, where every match — win or lose — leaves you with something earned.

## Pillars
1. **Instant and fair.** Open a link, play in seconds. Server-authoritative, lag-compensated,
   no pay-to-win, no hidden stat boosts, bots that never see through walls.
2. **Grounded, not grim.** Realistic materials, weather and gear in a fictional world (Port
   Meridian, Cape Varden). Factions are professionals with personalities, not caricatures.
3. **Movement you can feel.** Arcade-fluid walk/sprint/slide/crouch/jump/mantle/vault with
   weight: momentum, landing dips, viewmodel sway, audible footsteps by surface.
4. **Every match pays out.** XP, credits, weapon mastery, faction reputation, challenges and
   medals advance even on a loss. Death is a beat, not a punishment: a short, informative death
   screen, a "second wind" XP bonus after a rough life, and a respawn within seconds.
5. **Browser-honest performance.** Four quality profiles (Performance, Competitive, High, Ultra), auto-detected and never blurrier than a per-device floor,
   with the simulation independent of frame rate.

## Tone & look
- "Grounded realism": wet steel, rust, salt grime, sodium and LED light, rain and fog.
- UI: dark glass panels, warm amber accent (#ffb35a), team blue / enemy red, generous type.
- Audio: synthesized in WebAudio (no sample licensing risk) — layered gunshots with distance
  tails, surface footsteps, rain/wind/sea beds, faction radio barks.
- Humour lives in flavour text and medal names ("Legend of the Deck", "Ghost of Cape Varden"),
  never in mocking the player.

## Hard rules
- Fictional only: no real police badges, agency logos, brands, weapon manufacturers or
  extremist organisations. Weapons are original designs with invented names (KV-7 "Kestrel").
- No real-money purchases exist in the game. Cosmetics are bought with credits earned by
  playing. No loot boxes, no randomised paid rewards.
- No asset without a traceable license; today every asset is generated in code or Blender.
- No paid services, accounts or subscriptions without the owner's explicit consent.
- Never claim a test passed that did not run.

## Quality bar
- A new player reaches a live match in under 30 s from a cold load on desktop.
- Hit feedback (marker, sound, damage numbers on kill, kill feed) within the same frame as the
  server-confirmed hit; predicted shots feel instant.
- Every screen has keyboard, mouse and touch paths; no dead ends.

## Scope today (see CURRENT_STATE.md)
One map (Blackwater) in four weather variants, five modes (TDM, FFA, Kill Confirmed,
Domination, Bot Training), six weapons, thirteen attachments, nine factions, six operations,
five bot difficulties, full progression loop, offline + online play.
