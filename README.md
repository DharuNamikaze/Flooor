# Floorshock

A 3D LED-floor arcade game in three.js. Red burns, green pays, never stop moving.

**Play:** run `npm install` and `npm run build`, then open `dist/index.html` in a browser. It is one self-contained file and needs no server or internet.

## Controls

| | Player 1 | Player 2 |
|---|---|---|
| Run | WASD (arrows too, when playing alone) | Arrows |
| Jump (hold for height, press again in mid-air for a double jump) | Space | Enter |
| Dash (also in mid-air) | Left Shift | Right Shift |
| Overdrive, when full | Q | / |

C changes the camera (chase, ceiling, first person), Esc pauses, F is full screen. Touch works. In first person the mouse or the arrow keys look around, and R turns you right round.

**Controller:** left stick runs, A jumps (again in mid-air: double jump), X, B, RB or RT dashes, Y starts overdrive, LB or View changes the camera, Menu pauses. In first person the right stick looks around and pressing it turns you right round. The menu and the pause screen have a Controller guide that names every button and lights up what you press. In menus: d-pad or stick to move, A to choose, B to go back, left and right on a slider to change it. Settings has vibration strength and look speed.

**Burning out:** nine random death scenes, filmed in cuts with slow motion; the tiles sink, ripple and spring back under the body. Jump or dash skips one after a second. Only in the endless mode they bleed, each in its own way: drops, marks on floor and walls, soaked clothes and a growing pool. Blood in the options turns that off.

**Winning:** the winner does one of nine random emotes before the results appear; none repeats until all nine have been seen. Jump or dash cuts the emote short.

**On to the next floor:** after a campaign win there is no results card. The winner runs off the tiles, crosses the water over the stones, takes the stairs behind the arch and comes out on the next floor. Rank and score stay in the corner. When a ring closes on the jump button, press jump at that moment: a stylish move and 150, 250 or 400 bonus points. A miss only costs a splash or a stumble, never a heart. Dash skips the film. To replay a floor, pause and choose "Back to floor". Versus, endless and the last floor still end on the results card.

**Menu:** a title screen waits for Start, then arrow keys, mouse, touch or the controller move one cursor. Campaign opens the tower, where the hall already shows the place of the floor you are pointing at.

**Hits:** whoever is burned, shoved or loses a shield goes limp like a real body, lands heavily and gets back up. The controls answer just as before.

**Four places in the tower:** the cistern (floors 1-3), the overgrown ruins (4-5), the storm hall (6-8, also versus) and the burning summit (9-10, also endless). Each has its own light, and the storm hall and the summit their own sound: rain, thunder that follows each flash, and lava. Calm mode has no lightning, only soft far thunder. The Effects slider sets how loud the place is.

## Change it

    npm install
    npm run dev      # live preview
    npm test         # plays every stage with bots, without graphics
    npm run test:more  # death scenes, first person and double jump
    npm run build    # writes dist/index.html

Needs Node 22.12 or newer. On Vercel it is a plain Vite project: build command `npm run build`, output folder `dist`, no settings or environment variables.

Known problem: `test/inside.mjs`, the last test, fails for the scene Wall slam. A foot can poke about 10 cm into the crumpled body.

- `src/game/stages.js`: stages, difficulty, tempo. The easiest place to tweak.
- `src/game/patterns.js`: the hazards.
- `src/game/world.js`: all rules (movement, hearts, pads, scoring).
- `src/render/deaths.js`, `ragdoll.js`, `tilefield.js`: the death scenes, the falling body and the loose tiles under it. `bodylink.js` connects them to the characters (`human.js`, `cloth.js`).
- `src/render/hall.js`, `limestone.js`, `mirror.js`, `shadow.js`: the limestone hall, its stone, the reflections in the tiles and the soft shadows. `post.js`: glow and film look.
- `src/render/physique.js`: weight, landings, planted feet and loose arms of the living characters.
- `src/render/blood.js`: flying drops, the picture of the blood on the floor, marks on the walls. `deaths.js` says where each scene bleeds (`wound`).
- `src/render/emotes.js`: the nine victory emotes.
- `src/firstperson.js`: looking and head movement. `src/rumble.js`: how each event feels in the controller.
- `src/render/`, `src/audio/`, `src/ui/`: graphics, live-synthesised sound, menus.
