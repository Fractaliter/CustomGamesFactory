# Pack schema

Contract for Custom Games Factory map packs.

- Schema 1 stays readable: `manifest.json`, `map.json`, `logic.json`, `preview.png`, optional `models/`.
- Schema 2 adds `mode` on the manifest and requires `catalog.json`, `paths.json`, and `textures/*.png` for a mode pack.
- Mode `two-camps` carries recruit and mine verbs, fractional base income, mine income, builder own-half, lane march, own-half mines, animation sheets, and builder GLBs.
- Hash is SHA-256 of sorted paths and bytes. Schema 2 includes catalog, paths, textures, and models.
- `validate_pack.py` and `validate-pack.js` run the same checks for the publisher and the website. CGFClient will use this contract in a later stage.
- A GLB may have up to 40000 triangles so the current builder models fit.

Official `two-camps` schema 2 files in `packages/official-maps/two-camps/` stay unpublished until the matching client is required.
