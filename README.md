# Custom Games Factory

Public brand: **Custom Games Factory**.  
Credit: provided by **ZróbPostęp**.

Custom games in the Warcraft III sense. This repo is the website: browse maps, preview open games and chat, sign in, and download or launch CGFClient. Rooms are created, joined, readied, and started in CGFClient. First mode is isometric strategy. Third-person 3D comes later. Packs are data, addressed by hash.

## Open in Cursor

File → Open Folder → `C:\Projects\CustomGamesFactory`

## Monorepo

| Path | What |
|------|------|
| `apps/web` | Landing page with sign-in, sign-up, and the rock logo |
| `apps/api` | Pack metadata, upload, lobby contract |
| `apps/worker` | Tripo jobs, GLB gate, hash |
| `packages/pack-schema` | Pack schemas and the shared validator |
| `infra/aws` | Planned S3 and CloudFront layout |
| `assets/brand` | Logo and banner with the corner credit |
| `docs/decyzje.md` | Locked decisions, feature slices, and the architecture review |
| `docs/plan.md` | Delivery order: epics, features, tasks, and the gate before each next step |
| `docs/architecture.md` | File-hosting architecture |
| `docs/strona.md` | Website as the catalog and lobby server; game client is another repo |
| `docs/serwer.md` | Recommended browse-server shape: HTTP API, Lambda, DynamoDB |
| `docs/jak-to-dziala.md` | How a pack, lobby, and Tripo job fit together |
| `docs/logowanie.md` | Cognito sign-in for the site and the future game |
| `docs/admin.md` | First admin workshop at `/admin` |
| `docs/resources.md` | Signed-in factory models at `/resources` |
| `docs/editor.md` | Signed-in map preview and browse at `/editor` |
| `docs/research-similar.md` | Research of similar platforms |
| `docs/publish-domena-pl.md` | Old notes for a registrar host. The domain is on CloudFront now |

## Live landing

https://customgamesfactory.com

The same page is on https://www.customgamesfactory.com and https://d3kx4hhrk7gu0z.cloudfront.net.

Pack files will be served from https://dcebka9tigz8y.cloudfront.net after the worker publishes a hash.

A push to `main` publishes `apps/web` through GitHub Actions. Manual publish: `infra/aws/deploy-static.ps1`.

## Local Docker

```text
docker compose up --build
```

Then open http://localhost:8088. Sign-in returns to `http://localhost:8088/callback`. Port 8088 is used because 8080 is often already taken.

## Preview

Open http://localhost:8088 from Docker, or the CloudFront URL above.
