# LankyBox minigames

Three HTML5 canvas games, no build step, no dependencies. Shared engine in `shared/lb.js`.

- `candy-cane-flyer/`: tap-to-fly through candy canes (character pick, best score saved).
- `donut-quest/`: platformer, 4 worlds x 3 levels. Levels are text maps in `donut-quest/levels.js` (key at the top of that file); edit a map and reload.
- `snow-catch/`: catch falling snowballs, presents and characters, avoid coal.
- `index.html`: hub page linking all three. `thumbs/`: hub images.

All pages are `noindex` and unlisted. Rebuilt from the original artwork only (the original code was lost), so controls and level layouts are reconstructions.

Embed any game with:

    <iframe src="https://demos.gamify.com/lankybox/candy-cane-flyer/" style="width:100%;aspect-ratio:16/9;border:0" allow="autoplay; fullscreen"></iframe>

## Upgraded versions (`plus/`)

Same engine, extra features: full 8-character cast (from the client's own Photoshop files), presents and power-ups, day to night, combos, a crew member to rescue in each Donut Quest level, new world backdrops, platform art, door, power-up icons and music (original assets generated in Higgsfield; no AI-generated characters). Hub page: `plus/index.html`. Leaderboards and progress are stored separately from the restored versions.
