// Makes the small pictures of the factory models for /resources, with the same code that draws them on the page.
//
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/make-model-thumbs.mjs
//
// Run it after adding or changing a model in apps/web/models. Needs Playwright and Chrome.
import fs from "fs";
import http from "http";
import path from "path";
import { createRequire } from "module";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || "playwright");
const WEB = path.join(import.meta.dirname, "..", "apps", "web");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary" };
const shell = '<script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js"}}</script>';
const server = http.createServer((request, response) => {
  const file = path.join(WEB, path.normalize(request.url));
  const found = request.url !== "/" && fs.existsSync(file);
  response.writeHead(200, { "content-type": found ? TYPES[path.extname(file)] || "application/octet-stream" : "text/html" });
  response.end(found ? fs.readFileSync(file) : shell);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

const window = { location: {} };
new Function("window", "document", fs.readFileSync(path.join(WEB, "resources.js"), "utf8"))(window, {});
const out = path.join(WEB, "models", "thumbs");
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
await page.goto("http://127.0.0.1:" + server.address().port + "/");
for (const model of window.CGFResources.MODELS) {
  const bytes = await page.evaluate(async (url) => {
    const { snapshot } = await import("/resources-viewer.js");
    return [...new Uint8Array(await (await snapshot(url)).arrayBuffer())];
  }, "/models/" + model.file);
  fs.writeFileSync(path.join(out, model.id + ".jpg"), Buffer.from(bytes));
  console.log(model.id, bytes.length);
}
await browser.close();
server.close();
