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
| `docs/strona.md` | Website as the catalog and lobby server; game client is another repo |
| `docs/jak-to-dziala.md` | How a pack, lobby, and Tripo job fit together |
| `docs/logowanie.md` | Cognito sign-in for the site and the future game |
| `docs/research-similar.md` | Research of similar platforms |
| `docs/publish-domena-pl.md` | Temporary hosting notes until the domain moves to AWS |

## Live landing

https://customgamesfactory.com

The same page is on https://www.customgamesfactory.com and https://d3kx4hhrk7gu0z.cloudfront.net.

Pack files will be served from https://dcebka9tigz8y.cloudfront.net after the worker publishes a hash.

Redeploy the landing with `infra/aws/deploy-static.ps1`.

## Preview

Open `apps/web/index.html`, or the CloudFront URL above.
