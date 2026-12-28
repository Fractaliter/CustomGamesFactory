# Pack schema

Contract for Custom Games Factory map packs.

- Schema 1 stays readable: `manifest.json`, `map.json`, `logic.json`, `preview.png`, optional `models/`.
- Schema 2 adds `mode` on the manifest and requires `catalog.json`, `paths.json`, and `textures/*.png` for a mode pack.
- Mode `two-camps` carries recruit and mine verbs, fractional base income, mine income, builder own-half, lane march, own-half mines, animation sheets, and builder GLBs.
- Mode `tower-defense` carries place-tower, wave, leak, and lives verbs, survive-waves, maze march, and wave spawn points.
- Mode `rts` carries select, move, attack, gather, train, and build verbs, races Anioły and Demony, supply caps, and a 2-player island map.
- Mode `moba` carries heroes with four skills, minions, towers, a nexus for each team, one lane, shop items, and GLB models with clips. All its numbers are whole: distances in thousandths of a tile, times in milliseconds. Every texture is listed in `catalog.decorations`.
- Schema 3 with `kind` `board` is a board game made by the agent: `manifest.json`, `board.json`, `script.luau`, `preview.png`, and `pictures/*.png` of the author, up to 8 MB and 4 players. `board-sample/` was made by `cgf-sim board-try` from CGFClient.
- Catalog entries may carry `attackType`, `armorType`, builder sprite sheets, and RTS `supply`.
- Hash is SHA-256 of sorted paths and bytes. Schema 2 includes catalog, paths, textures, and models.
- A catalog texture may be up to 1024 px on a side, so 8-direction sheets and the terrain atlas fit.
- `validate_pack.py` and `validate-pack.js` run the same checks for the publisher and the website. CGFClient will use this contract in a later stage.
- A GLB may have up to 40000 triangles so the current builder models fit.

Official schema 2 files in `packages/official-maps/two-camps/`, `packages/official-maps/tower-defense/`, `packages/official-maps/rts/`, and `packages/official-maps/moba/` stay unpublished until the matching client is required.
