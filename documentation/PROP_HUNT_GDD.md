# Prop Hunt — game design

Status: design of 2026-12-30, work package V19. Source: the content expansion directive, section 6 ([requirements audit](PROJECT_REQUIREMENTS_AUDIT.md), C4). What is built is
marked in the last section; everything else is a plan.

## 1. The idea

One team turns into things that stand around on the map, the other one has to find them. Then the sides change.
FRONTLINE's own: **every map plays with its own furniture**. Whoever hides becomes a copy of a model that really stands on that map (the furniture library knows model, size and
material of each), so a slot machine hides on High Stakes and an oil drum on Dead Freight, and hunters who know a map notice what was not there before.

## 2. A match

| | |
|---|---|
| Players | 12, six a side, bots fill up; online and against bots |
| Rounds | 4, sides change after every round, so both hide twice; the side with more rounds wins, at 2:2 the one whose people stayed hidden longer |
| Hiding | 25 s: hunters stand in their base with a dark screen, hiders run, choose and settle |
| Hunt | 150 s. Hunters win when nobody is hidden any more, hiders when one still is |
| Lives | one a round |
| Settings | round time, hiding time, number of rounds, in the rule table (`HUNT` in `hunt.ts`), not in code |

## 3. Whoever hides

- **Shape**: a round begins with a shape drawn from the solid pieces of this map that fit the rules of size (footprint 0.28 to 1.35 m, height 0.35 to 2.15 m); what there is a lot of
  comes up more often. It can be changed three times a round: into the thing one stands before (looked at, within 3.2 m, not through walls) or by drawing again.
- **Health** goes by size: a small thing is hard to see and dies of two hits, a big one stands a magazine. That is the balance between the sizes.
- **Moving**: small things hop, round ones roll, tall ones shuffle, chairs slide; each kind has its own pace and its own look when it moves. A thing that moves is heard.
- **Standing still**: a quarter of a second after the last step the thing stands, square with the walls if it is nearly so, and the camera looks around freely. The aim control turns it on the spot.
- Seen from outside (third person); no weapon, no marker over the head for the enemy, own people see each other's outline names.
- **Whistle**: everybody hidden whistles from time to time, first every 28 s, at the end every 11 s; the last two of a side nearly twice as often. It is heard from where they are, through walls muffled, and not marked. A voluntary whistle pays points.
- **Tricks**, two in a round, of whichever kind: *decoy* (a copy of oneself stays behind for 25 s, it breaks at one hit), *stray whistle* (it sounds from 12 to 18 m away), *smoke puff* to get away.

## 4. Whoever hunts

- Rifle and pistol of their loadout, full reserve, no grenades.
- **A shot at an innocent thing costs 4 health**, so nobody sprays the room; below 12 the weapon stays silent for 3.5 s and health goes back to 35; whoever finds one gets 40 back.
- **Listen** (every 25 s): four seconds at half pace in which the picture closes in and everything that moves within 14 m is marked. It shows movement, not people: whoever sits still is not found by it.
- Killed is nobody but by own mistakes; hiders cannot hurt.

## 5. Points and experience

Hidden: 5 for every 10 s alive while a hunter is within 15 m, 100 for the whole round, 25 for a hunter who shot the decoy. Hunting: 100 a find, 50 for an assist, 75 for the round. Experience follows
the usual limits per minute; standing in a corner with nobody near brings nothing.

## 6. Fair play

The server decides shape, place, health, whistles, tricks and hits. A hunter's device learns of a hidden player only what it needs to draw the thing: model, place, turn; nothing marks it as a player in
what the game shows (the protocol says it, see limits). Bots hunt by what they see move, hear and by things that were not there before, never by the list of players.

## 7. Limits said openly

A changed client could tell hidden players from furniture, because the server has to send them. That is so in every game of this kind; reports and the checks on the server are the answer, not a promise.

## 8. What is built (0.42.0)

All of the above, on all ten maps, against bots and online, with mouse, finger and controller. Night and storm settings are left out except in the two lit houses (High Stakes, Last Train): in the dark a
thing cannot be told from anything. Not built: abilities to choose before a round, a scanner that identifies one thing, duplicates that walk, a choice of three shapes at the start, own statistics
page (found people count as kills, rounds never found as objectives), a lobby setting for round length. Sounds are made from CC0 recordings and measured, nobody has listened to them yet.
