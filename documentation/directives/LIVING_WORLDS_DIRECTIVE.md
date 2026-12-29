<!-- The owner's directive of 2026-12-29, word for word. Work on it begins after the ten maps and Battle Royale (owner's order). -->
document:
FRONTLINE – LIVING & INTERACTIVE WORLDS

World Reactivity, Physical Interactions, Environmental Detail & Gameplay Rewards

Repository: https://github.com/rxplxcxd/project-frontline

Current baseline: 0.29.0 – 2026-12-29

Engine: Babylon.js 9 / WebGL2
Language: TypeScript
Physics: Havok
Multiplayer: Colyseus
Platforms: Browser, Desktop, iPhone PWA

⸻

1. VISION

FRONTLINE must evolve from a technically functional FPS into a believable, living and deeply interactive game world.

The current game already has a substantial technical foundation, six playable arena maps, dynamic map mechanics, destruction, weapons, character animation, environmental audio and multiplayer infrastructure.

However, several parts of the world still feel too much like a prototype.

In particular:

* Environmental objects look too static or artificial.
* Materials sometimes feel plasticky.
* Interactions often feel like pressing a button rather than operating a physical machine.
* Many interactions lack convincing animations.
* Environmental consequences are sometimes too subtle.
* Several map mechanics lack sufficient gameplay motivation.
* The world could contain substantially more discoverable details and interactions.

We want to address these weaknesses systematically.

The goal is not to add arbitrary complexity. The goal is to make the existing world feel more believable, responsive, rewarding and memorable.

The player should constantly have reasons to observe, explore and interact with the environment.

2. PHYSICAL INTERACTION SYSTEM

This is one of the highest priorities.

Every meaningful physical interaction should have an appropriate animation and feedback.

Examples:

Mechanical controls

* Pulling and pushing levers.
* Rotating valves and wheels.
* Pressing switches and physical buttons.
* Turning keys.
* Operating mechanical locks.
* Pulling handles.
* Opening and closing panels.

Digital controls

* Typing on keypads.
* Entering access codes.
* Operating terminals.
* Selecting options on control panels.
* Using security consoles.
* Activating machinery through digital interfaces.

Object interactions

* Moving shelves and racks.
* Opening doors and hatches.
* Pulling emergency handles.
* Operating lifts and cranes.
* Moving movable cover.
* Handling physical objects.

Animation requirements

Whenever technically and physically possible:

* The player’s hands should visibly reach the object.
* Fingers should grip the correct part.
* The object should move according to the interaction.
* The hand should follow the movement naturally.
* Mechanical resistance and movement should feel believable.
* Objects should have appropriate starting, operating and ending animations.
* Interrupted interactions should transition cleanly.
* Other players should see the interaction correctly.

Do not use one generic animation for every interaction.

A large industrial lever, a rotary valve, a digital keypad and an emergency switch require different movements.

The existing character animation, hand rig and interaction systems should be investigated and reused where appropriate.

Do not introduce unnecessary animation systems that duplicate existing functionality.

3. OBJECT AND MATERIAL QUALITY

The entire environmental presentation needs another quality pass.

Currently, some objects and materials still look too plastic, too clean or too much like prototype geometry.

Investigate:

* Material roughness and metallic response.
* Normal and detail maps.
* Surface imperfections.
* Edge wear.
* Dirt, dust, scratches and stains.
* Material thickness and visual depth.
* Realistic light response.
* Reflections and wetness.
* Animation of loose and movable components.

Objects should not simply be static meshes with a texture.

Where appropriate, add:

* Small mechanical vibrations.
* Moving components.
* Hanging cables.
* Swinging chains.
* Loose panels.
* Rotating fans.
* Moving warning lights.
* Flickering displays.
* Moving signs and curtains.
* Small secondary movements.

Pay attention to believable movement, inertia and timing.

Avoid excessive animation that makes industrial environments look artificially busy.

4. ENVIRONMENTAL LIFE SYSTEM

The environment should react to wind, water, player movement, weapons and destruction.

Investigate and propose an efficient shared system.

Vegetation

* Individual grass blades or suitable GPU-driven grass animation.
* Wind-dependent movement.
* Different movement intensity for different plants.
* Bushes reacting to nearby players.
* Trees and palms responding to wind.
* Vegetation reacting to explosions where appropriate.

Sand, dust and ground

* Wind-driven sand movement.
* Small dust swirls.
* Dust kicked up by running.
* Dust clouds caused by explosions.
* Debris and particles after destruction.
* Different ground reactions depending on material.

Water

* Small ripples from bullets.
* Splashes from falling objects.
* Larger reactions to explosions.
* Water displacement around moving objects.
* Waves and wakes around boats.
* Reactions when players enter or leave water.
* Appropriate differences between shallow water, pools, lagoons and open sea.

Physical materials

* Chains swinging.
* Metal sheets vibrating.
* Cables moving.
* Hanging objects reacting to impacts.
* Doors moving after explosions.
* Glass cracking and breaking.
* Loose objects responding to nearby destruction.

Ambient life

Introduce small environmental details where appropriate:

* Birds.
* Small animals.
* Distant vehicles.
* Industrial workers or background figures.
* Window-cleaning equipment.
* Moving machinery.
* Distant activity.
* Small environmental events.
* Hidden objects and secrets.

These elements must respect the identity and atmosphere of each map.

Do not introduce unnecessary combat NPCs or distracting background activity.

Environmental details should enrich the world without compromising competitive readability.

5. MAP INTERACTIONS MUST MATTER

A major objective is to make interactions more rewarding and strategically meaningful.

Currently, some mechanics are technically interesting but lack a sufficiently compelling reason to use them.

For every important interactive machine or object, evaluate:

1. Why would a player interact with it?
2. What immediate advantage does it provide?
3. What longer-term consequences does it have?
4. Can the opposing team react?
5. Does it create new tactical opportunities?
6. Is the risk worth the potential reward?
7. Does the interaction create an interesting moment?

Avoid interactions that only move an object without creating meaningful gameplay.

DEAD FREIGHT

Investigate:

* Mechanical railway signal boxes.
* More convincing train requests and signalling.
* Interactive switching mechanisms.
* Container crane operations.
* Tactical changes to available routes.
* Additional discoverable logistics machinery.

BLACKWATER

Investigate:

* Ballast control systems.
* More detailed pump operations.
* Cargo securing mechanisms.
* Ship control and warning systems.
* Better consequences from waves and flooding.

DEEPWATER

Investigate:

* More detailed electrical distribution.
* Power allocation.
* Emergency systems.
* Bridge control sequences.
* More interesting interactions between darkness, visibility and power.

HIGH STAKES

Investigate:

* Security terminals.
* Surveillance systems.
* Vault access.
* Casino security.
* Lockdown improvements.
* More meaningful control over doors, shutters and access routes.

The existing lockdown is a promising example because it already changes the tactical situation considerably.

Use this as a quality benchmark.

SUNFALL

Investigate:

* Tide-related opportunities.
* Additional water interactions.
* Environmental objects that move with changing water levels.
* More interesting use of the lagoon and underwater routes.
* Small discoveries around the resort.

COLD STORAGE

Investigate:

* Heating distribution.
* Cooling systems.
* Ice and frozen access routes.
* Generator and emergency controls.
* More interesting consequences of temperature changes.
* Interaction with the station’s machinery and storage systems.

These are design directions, not permission to implement every idea immediately.

Read each map’s Bible before changing its mechanics.

6. DISCOVERABILITY AND SECRETS

The maps should contain more small discoveries and optional interactions.

Players should gradually learn that the world contains more than the obvious routes and objectives.

Investigate:

* Hidden control panels.
* Alternative entrances.
* Small environmental puzzles.
* Optional machinery.
* Secret passages.
* Discoverable audio details.
* Hidden objects.
* Environmental events.
* Unusual interactions.
* Map-specific surprises.

Not every discovery needs to be a large gameplay advantage.

Some should simply reward curiosity.

However, particularly important discoveries should provide a meaningful benefit or memorable experience.

Maintain competitive fairness:

* No secret interaction should create an unavoidable spawn advantage.
* No hidden weapon or reward should break balance.
* Important tactical effects must be visible and understandable to both teams.

7. ENVIRONMENTAL INTERACTION XP

Investigate an extension of the existing progression system.

Players should receive small amounts of XP for meaningful interactions with the environment.

Initial balancing suggestions:

Interaction	Suggested XP
Small environmental interaction	5
Activating an optional object	5–10
Operating a machine	10
Triggering a tactical map mechanic	10–20
Meaningfully supporting the team	10–25
Discovering a special map interaction	15–30

These are preliminary values, not fixed requirements.

Anti-exploit requirements

* No unlimited farming.
* Repeated actions must have appropriate cooldowns or diminishing rewards.
* Reward meaningful actions rather than button presses.
* The same interaction must not pay out repeatedly without a genuine state change.
* Rewards must not encourage harming harmless background characters.
* Avoid excessive reward notifications.
* Do not let optional interactions overshadow kills, objectives and match performance.

Investigate whether the existing progression ledger can accommodate these rewards.

Preserve the current authoritative and locally stored progression architecture.

Do not claim that online rewards are server-verified when they are not.

8. PERFORMANCE AND ARCHITECTURE

This is a non-negotiable requirement.

The additional detail must not compromise the game’s performance.

The iPhone and browser are important target platforms.

Investigate efficient solutions:

* GPU-driven vegetation.
* Instanced geometry.
* Vertex shader animation.
* Shared materials.
* Reusable particle systems.
* Event-driven effects.
* Distance-based detail.
* Quality-dependent effect density.
* Visibility and frustum culling.
* Limited physics simulation.
* Pooling of temporary effects.
* No unnecessary allocations every frame.
* No continuous animation of invisible objects.

Do not assume that every object needs a Havok body.

Use actual physics only when gameplay requires it.

Prefer deterministic, lightweight visual simulation for ambient effects.

New systems must support:

* Performance profile.
* Competitive profile.
* High profile.
* Ultra profile.

Provide sensible fallbacks for weaker devices.

Do not sacrifice visual quality indiscriminately. Find the best technical solution for the desired result.

9. MOBILE AND MULTIPLAYER

Preserve existing platform requirements.

* Landscape-only operation.
* Both landscape orientations must work.
* Rotating between landscape orientations must not reload the game.
* No interrupted matches.
* No restart of the loading process.
* Mobile interaction controls must remain ergonomic.
* New interaction animations must not block movement or cause input problems.

Multiplayer:

* Server-authoritative gameplay.
* Identical machine states for all clients.
* Correct interaction ownership.
* No duplicated XP.
* Proper event synchronisation.
* Predictable animation behaviour under latency.
* No client-only gameplay advantages.

10. IMPLEMENTATION STRATEGY

Do not attempt to rebuild every map at once.

First inspect the repository and create an honest quality assessment.

Phase A – Audit

Review:

* Existing interaction architecture.
* Character animation and hand IK.
* Map machines.
* Material system.
* Environmental shaders.
* Water and weather.
* Destruction.
* Progression.
* Performance budgets.
* Existing tests.

Identify what already exists and what is missing.

Phase B – Design

Produce a prioritized implementation plan.

For each proposed improvement specify:

* Existing implementation.
* Problem.
* Proposed solution.
* Files and systems involved.
* Performance implications.
* Multiplayer implications.
* Tests required.
* Priority.

Separate:

* Visual improvements.
* Interaction improvements.
* Gameplay improvements.
* Environmental details.
* New optional mechanics.

Phase C – Reference implementation

Choose one representative map and develop a small but high-quality vertical slice.

It should demonstrate:

* A physically animated interaction.
* A meaningful gameplay consequence.
* Appropriate sound and visual feedback.
* Optional XP reward.
* Environmental reactivity.
* Mobile compatibility.
* Multiplayer consistency.

Use the reference implementation to establish reusable standards.

Do not simply copy the same interaction design across every map.

Phase D – Expansion

Apply the proven systems to the other maps according to priority.

Each map should retain its own mechanical identity.

Phase E – Validation

Test:

* Visual quality.
* Animation correctness.
* Interaction interruptions.
* Gameplay balance.
* XP exploits.
* Multiplayer synchronisation.
* Mobile performance.
* Memory usage.
* Existing map functionality.

Use targeted tests during development and consolidated validation at checkpoints.

11. QUALITY STANDARD

Do not accept an implementation merely because it works.

The desired result is:

* Physically convincing.
* Visually coherent.
* Responsive.
* Tactically meaningful.
* Discoverable.
* Rewarding.
* Multiplayer-safe.
* Mobile-friendly.
* Performance-conscious.

Do not use placeholder animations as finished implementations.

Do not add visual effects merely for spectacle.

Every addition must have a reason to exist.

12. FIRST DELIVERABLE

Begin with a complete audit of the current repository at its latest main commit.

Check the latest documentation and actual code.

Then deliver:

1. Current state of all six existing maps.
2. Current state of their interaction systems.
3. Visual and material quality weaknesses.
4. Missing environmental reactivity.
5. Existing progression and XP integration opportunities.
6. Performance risks.
7. A prioritized development plan.
8. A recommended first vertical slice.

Do not immediately implement every proposal.

The owner wants quality, not rushed feature quantity.

Preserve existing working functionality and all project priorities.

Update the relevant documentation after the audit.

The final objective: FRONTLINE should feel like a real, living place where every meaningful interaction has weight, every machine has a purpose and every map offers something worth discovering.
