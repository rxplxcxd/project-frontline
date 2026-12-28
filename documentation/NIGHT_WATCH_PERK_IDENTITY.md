# NIGHT WATCH: perks with a character

Part of the [zombies bible](ZOMBIES_MODE_BIBLE.md), replaces the table of its section E. Owner's directive of 28 December 2026, section 4. Everything is **conceived** 📝.
Used from what exists: real hands with 20 grips on gear and the pack system for movements of medicine (K8c), fuzzy camera and strain model (`strainOf`), night vision and thermal picture (K15), light of muzzle and blasts, recorded sounds. New: stations, products, the effects below.

**Contents** · A Rules · B The twelve · C Profiles · D Stations · E How it looks to the others · F HUD · G Balance · H Technology · I What changed · J Open

## A. Rules for all of them
1. **A thing of this world.** Port Meridian is full of dubious goods: harbour kiosks, expired army stores, the Tidal Office's samples. Every product has a maker, a price in small print and one line on the pack that is funny only when it is true.
2. **Body first, number second.** What one takes is seen and felt in the hands: grip, taste, shiver, relief. 2.5 to 3.5 s, weapon away, can be broken off (marks back). The strong part lasts at most 2 s and never takes the view: at most 25 % of the picture's edge, no spinning, no strobing. "Reduced effects" in the settings leaves only sound and hand.
3. **The second time is shorter** (1.6 s): one knows it by then.
4. **At most four** at once, the fifth place is a quest's reward.
5. **Each changes how one plays, not only how much.** A perk that could be replaced by "+20 %" is not finished.
6. **Everyone sees it.** What burns lights walls and faces of all players, not just one's own.
7. **Down:** perks stay while one lies and is revived in time. **Lost** for the round: all gone except the one taken first ("*what holds you*"). So the order of buying is a decision.

## B. The twelve

| Perk (before) | Product | Kind | Marks | In one sentence |
|---|---|---|---|---|
| **Ballast** (Ballast) | *Ballast Stout No. 9*, bottle | drink | 2,500 | heavier, tougher, cannot be pushed over |
| **Quick Hands** (same) | *Fidget* caffeine gum | gum | 2,500 | reload fast; perfect timing even faster |
| **Sea Legs** (same) | *Dr. Moor's Sea Legs*, brown bottle and spoon | medicine | 2,000 | no ground slows, falls do not hurt |
| **Second Watch** (same) | *the Authority's Heart Starter*, two pads in a tin | device | 1,500 | revive in half the time; alone three times up by oneself |
| **Steady** (same) | *Stillwater 5 ml*, injector | injection | 2,000 | the first second of aiming, the world holds its breath |
| **Deep Pockets** (same) | *stevedore's harness* | gear | 3,000 | a third weapon, a fourth grenade |
| **Tapetum** (Night Eyes) | *Tapetum drops*, of the Tidal Office | laboratory | 2,000 | sees like a cat, and shines like one |
| **Union Card** (Carpenter) | *yellow helmet and stamped card* | tool | 1,500 | boards last, traps cheaper, the dead dockers hesitate |
| **Cold Blood** (same) | *Brine*, a sip out of a sealed ampoule | laboratory | 2,500 | the first hit costs nothing and freezes the one who gave it |
| **Echo** (Echo) | *Echo Mints*, a tin | sweets | 3,000 | what one throws and sets off happens twice |
| **Phosphor** (new) | *Phosphor cola*, glows in the bottle | drink | 3,000 | the last third of each magazine burns |
| **Dinner Bell** (new) | *a small brass bell from the canteen* | thing | 2,000 | calls the Tide to where one wants it |

## C. Profiles

Each: look and pack · where from · effect and limit · taking it · what the body does · what one sees · what one hears · how others see it · build.

### 1. Ballast · weight on a rope, rust red
- **Pack:** fat brown bottle, wax seal, label with a sinking ship. "*Goes down like one.*" Small: "Contains iron. Contains iron filings."
- **Lore:** brewed for the crews of the bulk carriers, who drank it instead of eating.
- **Effect:** +50 % health; shoves and leaps do not throw one over; one's own shove throws two. **Limit:** jumps 10 % lower, steps louder: runners hear one from 22 instead of 18 m.
- **Taking it:** seal off with the thumb, three swallows, the bottle is put down on the station, always with the same knock. **Body:** breath held, the fist strikes the chest once, shoulders sink. **Picture:** the camera drops 2 cm and comes back, heavy. **Sound:** a knock in the hull, deep. **Others:** broader stance, dust where one lands.
- **Build:** camera and stance exist; one more footstep layer.

### 2. Quick Hands · two crossed fingers, electric yellow
- **Pack:** a strip of gum in foil. "*For people who are already late.*" "Do not chew two. We mean it. Two."
- **Lore:** found in the drawers of the control room at Halden Deep, all empty.
- **Effect:** reload, plates, bandage 30 % faster, no jams. Pressing reload again **in the moment the magazine clicks** halves the rest; a miss costs nothing but the bonus. **Limit:** the hands never rest: 15 % more sway when standing still for longer than 4 s.
- **Taking it:** foil torn with the teeth. **Body:** the fingers drum on the hand guard, one after the other, much too fast; one drops the foil and catches it. **Picture:** none; the hands are the show. **Sound:** chewing, then a finger roll. **Others:** drumming fingers on the weapon while idle.
- **Build:** reload has exact moments of the hand (`reload.ts`); one input window.

### 3. Sea Legs · a boot on a wave, sea green
- **Pack:** apothecary's bottle, cork, a spoon on a string. "*One spoon in calm, two in weather, three in court.*"
- **Lore:** Dr. Moor was a ship's cook.
- **Effect:** water, snow, ice, wind and a tilting deck do not slow; sprint 40 % longer; falls up to 6 m without harm. **Limit:** not faster than anybody.
- **Taking it:** spoon in, face away, swallow. **Body:** gags once, one hand holds on to the station. **Picture:** the horizon tilts by 4° and then *stays level*, even on a ship that does not. **Sound:** gulls, for half a second, underground as well. **Others:** a sailor's walk.
- **Build:** surface factors in `movement.ts` per player, predicted; horizon only in the picture, never in the aim.

### 4. Second Watch · heart with a hand on a clock, white
- **Pack:** tin with a red lamp; form 12 glued to the lid: "*Sign here if deceased.*"
- **Lore:** issued by Claims & Condolences: cheaper than letters.
- **Effect:** revives in 2 s; whoever was revived has 3 s of peace. Alone: up by oneself after 6 s, three times in a match, the lamp shows how many are left. **Limit:** after getting up alone the health is a third.
- **Taking it:** pads under the vest, thumb on the button, *thump*. **Body:** back arches, hands open, weapon caught again. **Picture:** one white beat at the edge. **Sound:** whine of the charge, the thump, heart twice. **Others:** the lamp on the chest blinks in time with the heart, faster when hurt: one *sees* who needs help.
- **Build:** states of being down come with V20.

### 5. Steady · a level bubble, pale blue
- **Pack:** glass injector in felt. "*For surgeons, clockmakers and second violins.*"
- **Lore:** from the ship's hospital; the violinists were added by hand.
- **Effect:** in the first 1.0 s of aiming no sway, half the kick; 4 s until it works again. From the hip half the spread. **Limit:** the heart slows, sprinting starts 0.2 s later.
- **Taking it:** pushed through the sleeve into the forearm, thumb down, 1 s of watching the hand become quiet. **Body:** the hand shakes, more, and stops. Completely. **Picture:** what is in the air (dust, rain, sparks) moves at half speed for the first second *in the picture only*. **Sound:** noise falls away, one's own heart, then back. **Others:** weapon like nailed.
- **Build:** `handling.ts` has sway and breath as numbers; particle speed local.

### 6. Deep Pockets · three hooks, tan
- **Pack:** the harness of a docker who does not need it, hook number 114. A note in the pocket: "*Left strap sticks. K.*"
- **Effect:** third weapon on the back, a fourth grenade, ten boards carried. **Limit:** with three weapons on, the change takes 15 % longer; the third weapon falls at the feet when lost and lies for 60 s.
- **Taking it:** over the shoulder, strap sticks, a jerk, it holds. **Body:** shifts the weight twice. **Sound:** leather, buckles. **Others:** all three weapons really hang on the body.
- **Build:** weapons on the back exist for others; one more place.

### 7. Tapetum · an eye that shines, violet
- **Pack:** dropper, label typed: "TIDAL OFFICE. Sample 4 of 4. *Not for eyes.*" The "not" is underlined, then crossed out.
- **Lore:** what the Tide has behind its pupils.
- **Effect:** the dark is brighter by three stops, everywhere, without a sight; what is behind thin walls shows as rings when it makes a noise (12 m). **Limit:** **light hurts**: lamps, flares, own muzzle flash bloom; and one's own eyes shine in the dark: Lamplighters see one from further away.
- **Taking it:** head back, one drop each, blinking. **Body:** hand over the eyes. **Picture:** 1.5 s white and swimming, then the night opens from the centre outwards. Colours are thin and slightly violet. **Sound:** the drop, *much* too loud. **Others:** two points of light in the dark when one looks at them.
- **Build:** the gain of night vision (`optics.ts`) as a mild curve over the whole picture, without its grain; no additional pass on phones (part of the final image step).

### 8. Union Card · hammer in a cog, safety yellow
- **Pack:** helmet with a sticker "*154 days without an accident*", the number on paper; the card of the Dockers' Union, stamped until the end of October.
- **Effect:** boards hold twice as long and are nailed two at a time, traps cost 25 % less. **Dockers of the Tide hesitate for 1 s** before they strike a colleague (once each). **Limit:** a Breaker takes the helmet with the first blow; then the hesitation is gone until the next round.
- **Taking it:** helmet on, two knocks on it. **Body:** straightens up. **Picture:** the edge of the helmet at the top, 3 % of the height. **Sound:** everything is a little duller, rain drums on plastic. **Others:** the yellow helmet, visible from afar.
- **Build:** headgear for people exists; attack delay on the server.

### 9. Cold Blood · a drop with frost, ice blue
- **Pack:** sealed ampoule, seawater, something moves in it. "*Do not warm.*"
- **Lore:** from well 6. The Tidal Office gives it to staff "for comparison".
- **Effect:** after 5 s without a hit the next one costs nothing, and the attacker freezes for 2 s: a blow then breaks it. **Limit:** healing takes 25 % longer, warm rooms make it 7 s.
- **Taking it:** neck of the ampoule snapped, drunk. **Body:** the veins of the hand go dark blue up to the wrist, the breath smokes, everywhere, from now on. (A hint for layer 5 of the [story](NIGHT_WATCH_NARRATIVE_RADIO.md): *without* it the breath never smokes.) **Picture:** frost grows 5 % in from the edge and thaws. **Sound:** ice on a lake. **Others:** smoking breath; when ready, a trace of frost on the shoulders.
- **Build:** veins as a second picture on the hand mixed by one number; frost shader is made for Cold Storage (V7).

### 10. Echo · two rings, silver
- **Pack:** tin of peppermints. "*Fresh breath. Fresh breath.*"
- **Effect:** grenades and changes of the weapon work a second time after 1 s, at 60 %. **Limit:** harms oneself twice as well.
- **Taking it:** tin clicks, one mint, crunch. **Body:** the hand does the gesture once more by itself; one looks at it. **Picture:** 1 s after each strong movement a faint second outline of one's own hands. **Sound:** each sound of taking it comes twice. **Others:** the double outline is seen on the thrower, the second blast has a ring of dust instead of fire.
- **Build:** hands drawn a second time only on strong devices, otherwise only sound.

### 11. Phosphor · a burning bullet, orange
- **Pack:** glass bottle, content glows, crown cap. "*Drink cool. Stay cool. Do not smoke for an hour. Or near.*"
- **Lore:** summer campaign of 1974, taken off the shelves in the same week.
- **Effect:** the last third of each magazine burns: tracer, sets alight for 4 s, jumps to whoever stands within 1.2 m (at most 3). **Limit:** never with the change *Ember*; wet ones burn half as long; whoever empties the magazine early gives it away.
- **Taking it:** cap off on the edge of the station, drinks, shivers. **Body:** the veins glow orange up to the elbow, the fingers clench, **the muzzle flares once by itself**, then calm. **Picture:** warm light *from one's own hands* on the surroundings for 1.5 s. **Sound:** fizz that becomes a flame. **Others:** see E.
- **Build:** see H.

### 12. Dinner Bell · a bell, brass
- **Pack:** none. A brass bell with "Crew Mess" on it, tied to the wrist with a shoelace. The station's sign: "*Ring for service.*"
- **Effect:** the gesture (key of the last item) rings it: all within 20 m come to where one stands *now*, for 6 s, and leave the others alone. Rest 45 s. **Limit:** they come running. Bosses only turn their head.
- **Taking it:** the knot pulled tight with the teeth. **Body:** holds the clapper so that it is silent, and lets go. **Picture:** none. **Sound:** a small, friendly, terrible bell; from then on it jingles quietly when one sprints. **Others:** hear where it rings; the heads of the horde turn **all at once**: this is the picture of this perk.
- **Build:** source of noise for the director ([horde](NIGHT_WATCH_HORDE_ARCHITECTURE.md) C).

## D. Stations, each with a temper of its own

| Kind (maps) | Character | Small thing it does |
|---|---|---|
| gum machine 1962 (High Stakes, Sunfall, Last Train 1928) | vain | wants the coin turned twice; its lamp winks at whoever has enough marks |
| drinks machine (High Stakes, Last Train, Skyhook) | insulted | the can sticks; a blow helps, and *only* a blow |
| supply cabinet (Blackwater, Deepwater, Dead Freight, Cold Storage) | official | the door has a form; its light goes out in the middle and comes back |
| samovar (Dead Freight 1950, Cold Storage 1958) | motherly | hums louder when somebody hurt comes near |
| minibar and trolley (High Stakes) | discreet | puts the bill on room 208, always |
| props department (Final Cut) | theatrical | thunder, half a second too late |
| galley trolley (Paper Wings) | well brought up | seat belt chime; rolls half a metre when the floor tilts |
| hologram (Final Cut 2099, Skyhook 2042) | helpful, wrong language | bows, and *looks past one* |

**Who sells what.** Each product has a home; it can also stand in the general stations, but only here the buying is a scene of its own.

| Perk | At home in | The scene of buying (0.8 to 1.2 s, before taking it) | Lost: what one sees and hears |
|---|---|---|---|
| Ballast | crew mess, bar, canteen | cap of the last bottle knocked off at the counter's edge, which has a notch from all the others | shoulders drop, a hollow hull |
| Quick Hands | gum machine | coin, crank; the first ball gets stuck, the finger flicks the glass | hands slow down in the middle of a movement |
| Sea Legs | supply cabinet, ship's hospital | the spoon hangs on a string, others have used it | the horizon tilts, this time it stays for 1 s |
| Second Watch | first-aid locker beside doors | seal breaks, a tone says "stand clear" to nobody | the lamp on the chest goes out |
| Steady | supply cabinet, laboratory | felt box opens like a jewel case | the first tremble of the hand |
| Deep Pockets | lockers, changing room | locker 114 needs a kick at the bottom | strap tears, third weapon falls |
| Tapetum | Tidal Office's cooling box, one on each map | it says "thank you for taking part" | the night closes from the edges |
| Union Card | tool store, notice board | one stamps the card oneself; the date is already right | helmet falls and rolls |
| Cold Blood | cold store, diving bell | tongs, frost smoke; the ampoules knock softly in fours | breath does not smoke any more |
| Echo | kiosk, minibar | the tin is taken twice | a sound that comes only once |
| Phosphor | drinks machine | the can sticks, one blow, *it falls glowing* | embers under the skin go out from the elbow to the finger |
| Dinner Bell | galley, canteen | nailed to the wall, the shoelace is one's own | the bell falls and rolls far. They hear that, too |

**Down:** all of it goes to rest (signs grey), nothing works while one lies. **Revived:** all is back within 1 s, one after the other, in the order of buying. **Lost for the round:** the losses above are played for the nearest comrade to see, all but the first; it is back with the player at the next round.

Which products a station has is drawn in each match (5 of 6 to 8 places, 8 of 12 perks); the product is seen in the window from 15 m. Symbol and colour are the same on every map.

## E. How it looks to the others, and on a recording

**Fire is light.** Three examples that set the bar:
- **Burning shot:** the bullet is a glowing point 2 cm thick with a trail of 1.5 m that fades within 80 ms, and it **lights what it flies past**: walls, floor, faces, for that instant, along its path. Where it hits sparks spray, and the glow stays 0.3 s.
- **Somebody burning:** flames follow the body, light flickers irregularly (two noises, 7 and 13 per second), shadows of the bystanders move on the wall behind them, smoke darkens the lamp above.
- **The chain of a shared evening:** Dinner Bell calls, fifteen heads turn, Phosphor lights the first, it jumps from one to the next. This picture is what the perks are made for.

Priority when it gets too much: light on the surroundings before particles, particles before smoke, the *nearest* first. The player's own effect never covers the enemy one is aiming at.

## F. HUD
Four round signs, 28 px, bottom left above the health, in the perk's colour, in the order of taking; the first carries a small anchor ("what holds you"). States: ready · working (ring runs) · resting (ring fills) · lost (outline only, 3 s). Touch: tap shows name and one sentence for 2 s. Colour is never the only sign: every perk has its form. Buying: name, one sentence, price, limit in one line; no list of numbers in the match.

## G. Balance
| Danger | Answer |
|---|---|
| Ballast + Cold Blood + Second Watch: hard to kill | Cold Blood heals slower, Ballast is louder. If the simulation shows more than 25 % more rounds than any other three: Cold Blood 7 s |
| Phosphor + Quick Hands: always the last third | the third is counted from the full magazine; a quick reload begins with cold rounds |
| Echo + *Bell* or Dinner Bell: calls without end | Echo doubles only what is thrown or fired |
| Tapetum makes torches superfluous | light hurts, Lamplighters come, others see nothing by it |
| Union Card too weak on maps without dockers | the people of the place count as colleagues (croupiers, shunters, film crew) |
| only one right order of buying | goal of the simulation: every perk in at least 20 % of the 100 longest matches, none in more than 70 % |

## H. Technology
| Part | Status | Way |
|---|---|---|
| Movements of taking | needed extension | the pack system of the medicine (`gearMoves.ts`), one table each; 12 × about 3 s |
| Products as models | new | Blender, 1,500 to 4,000 triangles each, labels of our own |
| Veins, frost on the hand | new | one mask in the hand's material, one number; no second material |
| Burning shot | extension of the tracer | instanced ribbon, no light of its own; the *light on walls* comes from **one** moving point light per screen (the pool that muzzle and blast use), given to the shot nearest to the camera |
| Burning infected | new | flames as instanced cards, at most 6 fires near / 12 far as a glow in the material; 1 (phone) to 3 (strong PC) real lights, given to the largest fire; moving shadows only from `pc-high` on |
| Tapetum | extension | curve in the last image step |
| Sent | new | taken/lost and state: 12 + 4 bits per player, events by number; everything else is worked out by each device |
| Limits | to be measured | all perks of four players at once: at most 1.5 ms of picture time on the phone profile, 60 instanced cards |
"Reduced effects" and photosensitivity: no flash larger than 25 % of the picture and none faster than 3 per second.

## I. What changed against the first version
Kept: Ballast, Quick Hands, Sea Legs, Second Watch, Steady, Deep Pockets, Cold Blood, Echo, with their numbers, and each with one new ability and one drawback. **Night Eyes** became **Tapetum** (sound rings kept, light hurts). **Carpenter** became **Union Card** (both numbers kept). **New:** Phosphor, Dinner Bell. Lost only the rule "all lost when lost": the first one stays.

## J. Open
- Whether losing three of four feels hard or unfair: test with people.
- Whether twelve hand movements reach the quality of the medicine: the first one built is Phosphor, as the hardest; if it does not convince, none of the others is begun.
- Every number is a starting value for the simulation.
