# Custom Games Factory

Public brand: **Custom Games Factory**.  
Credit: provided by **ZróbPostęp**.

Custom games in the Warcraft III sense: a mode template, a map, 3D models, one pack, a lobby, and a client that runs the pack without a rebuild. Main view is third-person 3D. Isometric strategy is a separate mode. Models are generated with Tripo, then stored as validated packs.

## Open in Cursor

File → Open Folder → `C:\Projects\CustomGamesFactory`

## Monorepo

| Path | What |
|------|------|
| `apps/web` | Landing page with the rock logo and ZróbPostęp credit |
| `apps/api` | Pack metadata, upload, lobby contract |
| `apps/worker` | Tripo jobs, GLB gate, hash |
| `packages/pack-schema` | Manifest schema |
| `infra/aws` | Planned S3 and CloudFront layout |
| `assets/brand` | Logo and banner with the corner credit |
| `docs/architecture.md` | File-hosting architecture |
| `docs/research-similar.md` | Research of similar platforms |
| `docs/publish-domena-pl.md` | Temporary hosting notes until the domain moves to AWS |

## Domain

Target domain: `customgamesfactory.com`. Point it at AWS after the buckets exist. Until then the landing files live in `apps/web`.

## Preview

Open `apps/web/index.html`.
