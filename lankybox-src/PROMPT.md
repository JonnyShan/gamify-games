# Claude Code prompt: rebuild the LankyBox minigames for Juniper Creates

This file and the art sit on the `lankybox-rebuild` branch of `JonnyShan/gamify-games`, in `lankybox-src/`. Work on that branch.

---

You are rebuilding lost HTML5 minigames for a Gamify client, Juniper Creates (the LankyBox YouTube brand; contact Chris Berneck). The original code was deleted when the old AWS host was retired. Only the artwork survives, and it's in `lankybox-src/` in this repo. Recreate the games as faithfully as the art allows, so the client feels they got their games back.

## Where this lives

- This repo (`JonnyShan/gamify-games`) is published by GitHub Pages at **demos.gamify.com**. Read the repo first (README, folder layout, how existing games are structured, any CNAME and library page) and follow its conventions.
- Put the games at:
  - `lankybox/candy-cane-flyer/` → demos.gamify.com/lankybox/candy-cane-flyer/
  - `lankybox/donut-quest/` → demos.gamify.com/lankybox/donut-quest/
  - `lankybox/snow-catch/` → demos.gamify.com/lankybox/snow-catch/ (bonus game, Phase 3)
  - `lankybox/index.html`: a simple, friendly LankyBox-branded hub page with a big tile for each game (use the share image as the hero). This is the page we send the client.
- Do NOT add these games to the public demos library page or any Gamify listing. They are unlisted client pages. Add `<meta name="robots" content="noindex">` to every page under `lankybox/`.
- No Gamify or Gizmo branding anywhere in the games or hub.
- Each game must work inside an iframe on another site (the client's Shopify store). GitHub Pages allows framing by default; don't add anything that blocks it.

## Shared technical rules (all games)

- Plain HTML5 Canvas and vanilla JS, or Phaser 3 vendored locally (no CDNs). No backend, tracking, analytics, cookies or login.
- Each game is self-contained in its folder: `index.html`, `game.js`, `assets/` (copy what it needs from `lankybox-src/`; slice sprite sheets in code or pre-slice them, your call).
- Fit any container: scale to fit, keep aspect ratio, letterbox in a colour that suits the art. Test in iframes of 800x450, 1280x720 and 375x667 (portrait phone).
- Input: mouse, touch AND keyboard. iOS Safari inside an iframe must work (handle touchstart, prevent page scroll/zoom while playing).
- Sound: no audio files exist. Generate short cheerful WebAudio effects (flap, collect, hit, win). Sound on/off button; start muted until the first tap (browser autoplay rules).
- Save best score / level progress in localStorage, wrapped in try/catch so it never crashes inside a sandboxed iframe.
- Gameplay only: no prizes, discount codes, email capture. The client confirmed the originals had none.
- Kids audience: gentle difficulty, quick restart, no fail screens that feel harsh.
- 60fps on a mid-range phone. Keep each game under ~5MB.

## Phase 1: LankyBox Candy Cane Flyer (`lankybox-src/candy-cane-flyer/`)

What the art tells us: a Christmas Flappy Bird game. No recording of the original exists, so treat details as best reconstruction.

- **Look:** `background.png` (2000x900 snowy LankyBox scene with Rocky, Shark, Milky, Ghosty and Foxy drawn in). Scroll it slowly in a loop for parallax. For portrait phones you may use `mobile-background.png` (same scene, tighter crop).
- **Title screen:** `lankybox_airship.png` (the cardboard box with LANKYBOX sign and snow on top) as the logo, a tap-to-play prompt, and a character picker with `boxy.png`, `lankybox_boxyreindeer.png` and `lankybox_sledfoxy.png` (default Boxy).
- **Play:** tap/click/space flaps the character upward, gravity pulls down, slight tilt with velocity. Pairs of candy canes scroll in from the right: `candycane_toppillar.png` hanging from the top and `candycane_bottom.png` rising from the bottom, with a gap to fly through. +1 per pair passed. Hitting a cane or the ground ends the run. Gap starts generous and narrows slightly every 10 points, with a floor. Light snowfall particles.
- **Score:** top centre, drawn with the `score.png` digit strip (600x65, digits 0 to 9 in ten equal cells).
- **End screen:** `endscreen-top-half.png` and `endscreen-bottomhalf.png` (2000 wide) slide in from top and bottom and close like a box. On it: this run's score, and the best score with `recordtext.png` ("RECORD") and the pink `record-numbers.png` digit strip (330x36, ten equal cells). Tap to play again. Short delay before restart is accepted so kids don't skip it by accident.
- **Buttons:** `volumebars.png` (128x128; top half = sound on, bottom half = muted) and `exitbar.png` (back to title).

## Phase 2: Justin's Donut Quest (`lankybox-src/donut-quest/`)

What the research tells us: the `-sheet0` names, `getvegetableeffect`, `vegetabletail`, `levelbt_` and `rabbit`/`carrot` names match a Construct 2 template called **Greedy Rabbit** (by Sharkanry, sold on CodeCanyon; a playable copy exists at plays.org/greedy-rabbit). LankyBox reskinned it: the rabbit is Justin, the vegetables are milk cartons, the stars are donuts. In Greedy Rabbit you run and jump through short platform levels, collect all the vegetables plus up to 3 stars, avoid spikes and blades, then reach the exit. Levels are grouped into coloured worlds (the original had carrot, cabbage and eggplant worlds), which matches the four coloured level buttons here. If you can reach plays.org/greedy-rabbit, look at it for feel and level design, but do not copy its code or art.

- **Title screen:** `startscreenback-sheet0.png` is a 1024x1024 sheet: the top 1024x512 is the full title art ("Justin's Donut Quest", Justin jumping with a donut and milk, pink icing drips, park). Below it are spare pieces: a green ground strip (right half, y 512 to 655) and a pink drip edge. Play button: `startscreenplay_button-sheet0.png`. Loading screen character: `loaderpick-sheet0.png`.
- **Level select:** four worlds, one button each: `levelbt_1` (orange), `levelbt_2` (green), `levelbt_3` (purple), `levelbt_4` (red). Each `-sheet0` holds four 128px states: the coloured circle with 0, 1, 2 or 3 donuts filled underneath. `levelbt_1-sheet1` / `levelbt_2-sheet1` are the grey padlock (locked) state; reuse it for any locked world. Simplest faithful structure: 4 worlds x 3 levels = 12 short levels (each 30 to 60 seconds), world 1 unlocked, finishing a level unlocks the next, best donut count per level saved. Show the world's best total on its button.
- **Player:** `rabbit-sheet0.png` and `rabbit-sheet1.png` are 1024x1024 sheets in a 4x4 grid of 256px cells with Justin side-on: idle, walk and run cycles, jump/fall, a dizzy-hit animation (stars circling his head) and a knocked-over fall sequence. Slice them and work out the frame order by eye. Flip horizontally for left movement.
- **Collectibles:** milk cartons from `carrot-sheet0.png` (several coloured variants on one sheet; slice each) are the main pickups, every level has 3 to 6. Donuts (`star-sheet0.png`, `star_for_pack-sheet0.png`, `carrot-sheet1.png`) are the 3 bonus "stars" per level, placed in harder spots. Pickup effects: `getvegetableeffect-sheet0.png` (sparkle frames) and `vegetabletail-sheet0.png` (splat frames).
- **Rules:** collect all milk to open the exit (draw a simple door or pink portal in the same flat, outlined cartoon style). Donuts are optional and give the 0 to 3 rating. Spikes/hazards (draw them: icing-drip spikes, rolling sprinkles) knock Justin dizzy and restart the level from the start or last checkpoint, kids-friendly. No timer pressure beyond an optional best-time.
- **Platforms and world look:** none of the tile art survived. Draw platforms yourself to match: rounded grassy platforms with the same green palette as the title art, sky blue background, tree and cloud shapes from the title art. Give each world a tint (orange, green, purple, red) to match its button.
- **HUD:** donuts collected top left using `gui_stars-sheet0.png` (empty ring vs filled donut), milk count top right, pause and sound buttons.
- **Level complete:** 3 donut slots with `winlevelstar-sheet0.png` (filled) and `winlevelstar-sheet1.png` (dark empty). Buttons: next, retry, levels.
- **Fail / quit screen:** `gameoverpicture-sheet0.png` (Justin dizzy, eyes shut).
- **Controls:** keyboard arrows/A-D + space/up to jump. On touch devices show big on-screen left, right and jump buttons (semi-transparent, bottom corners). Optional gamepad.

## Phase 3 (bonus): LankyBox Snow Catch (`lankybox/snow-catch/`)

A simple third game so the client gets a bonus, reusing the Christmas art. The open box (`lankybox_airship.png`, scaled down) slides left and right along the bottom (drag, arrow keys or tilt-free touch). Snowballs and wrapped presents fall from the top; catch them for points. Occasionally Boxy, Reindeer Boxy or Sled Foxy fall too, and catching one gives a big bonus with a happy bounce. Lumps of coal end the run after 3 misses/hits. Same background, score digits, record end screen and buttons as Candy Cane Flyer, so it feels like a sibling. Keep it short and polished rather than big.

## Process

1. Read the repo, then plan briefly in `lankybox/PLAN.md`.
2. Build Phase 1, then Phase 2, then Phase 3, committing after each.
3. Playwright-test each game in headless Chromium: load inside an iframe at the three sizes, play through (automated input) to score points / finish level 1, confirm no console errors, and save screenshots of title, gameplay, end screen for each game in `lankybox/screenshots/` (do NOT serve the screenshots folder publicly: add it to `.gitignore` or keep it outside the published path if the repo publishes everything).
4. Write `lankybox/README.md`: what each game is, what was reconstructed vs known, how to edit levels in Donut Quest.
5. Before merging, delete `lankybox-src/` and `lankybox/screenshots/` (the repo is public via GitHub Pages and the source art, this brief and the client's name should not be served). Push to `lankybox-rebuild`. **Do not merge to main** (main is live). Stop and show Jonny the screenshots and a summary, and ask: "Ready to go live? Merging to main publishes demos.gamify.com/lankybox/." Only merge after he says yes, then check the three live URLs load (GitHub Pages can take a few minutes) and report them.
