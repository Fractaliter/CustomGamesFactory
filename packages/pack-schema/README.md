# Pack schema

Contract for Custom Games Factory map packs.

- Schema 1 stays readable: `manifest.json`, `map.json`, `logic.json`, `preview.png`, optional `models/`.
- Schema 2 adds `mode` on the manifest and requires `catalog.json`, `paths.json`, and `textures/*.png` for a mode pack.
- Hash is SHA-256 of sorted paths and bytes. Schema 2 includes catalog, paths, and textures.
- `validate_pack.py` and `validate-pack.js` run the same checks for the publisher and the website. CGFClient will use this contract in a later stage.

Official `two-camps` schema 2 files in `packages/official-maps/two-camps/` stay unpublished until the matching client is required.
