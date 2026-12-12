# The Hideaway

A walkable island of learning apps and games by Paul Hendrie. Step ashore at the landing, walk the pavilions and limestone causeways, climb the lighthouse and find what is hidden in the caves. Every exhibit opens the real app or game.

*Built on [Water World](https://github.com/iamtechartist/water-world) by Techartist, MIT licence.*

- **The Cove**: language and literacy apps, framed under the great dome
- **The Lighthouse**: climb it and the map fills in
- **The Causeway**: apps across the disciplines, on stone tablets running north to the arch
- **The Grotto**: browser games glowing in a cave beside the waterfall
- **Multiplayer Island**: cross the stone bridge from the far pavilion for room-code games including Feature Creep, Liability Grid, Imposter and Upgrade
- **The Hidden Lagoon**: coaching and tools for staff, in floating lanterns
- **The Smugglers' Tunnel and the Workshop**: games still being made

Fingerposts, area boards and a guidebook (G) say what kind of thing lies in each direction; the map (M) fills in as places are found. "Show me everything" in the guidebook skips the exploring.

## Built on Water World

The lagoon, the stone, the rock, the water and the sound come from [Water World](https://github.com/iamtechartist/water-world) by Techartist, used under the MIT licence (see [LICENSE](LICENSE)). This version adds the island's new pieces to the Blender build (`art/build.py`: landings, the two caves and the cliffs round the hidden lagoon), runtime limestone causeways and their walkable surfaces, a walking camera, the exhibits and guides, and a lighter default setting: the water mirrors only the sky, and the page lowers its resolution on slower machines (add `?mirror` to the address for full reflections).

## Run it

```
npm install
npm run dev        # http://localhost:5173
npm run build      # static files in dist/
```

Controls: W A S D or the arrow keys to walk (or click the ground), drag to look, G for the guidebook, M for the map, click an exhibit to see it.

## Changing what is where

- `tools/make_layout.py` writes `src/layout.json`: the paths, caves, exhibit spots, guides and areas. Both the page and Blender read it.
- `src/items.js` says which app or game stands in each exhibit spot; `src/guides.js` holds what the boards, fingerposts and guidebook say.
- After changing the shapes, rebuild and bake in Blender (`art/build.py` with `--bake`), then `node tools/pack.mjs`.
