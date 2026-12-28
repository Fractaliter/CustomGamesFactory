(function () {
  const TILE = {
    g: "#3e6e34",
    p: "#c4a36a",
    f: "#1c4020",
    w: "#244878",
    r: "#605c54",
    m: "#e0c040",
  };
  const SPRITE = {
    "town-hall": "/sprites/two-camps/aniol-ratusz.png",
    barracks: "/sprites/two-camps/aniol-koszary.png",
    "gold-mine": "/sprites/two-camps/gold-mine.png",
    peasant: "/sprites/two-camps/builder.png",
    tree: "/sprites/two-camps/tree.png",
  };
  const LAYOUTS = {
    "two-camps": "/map-preview/two-camps.json",
    "two-camps-side-lanes": "/map-preview/two-camps-side-lanes.json",
  };
  const imageCache = new Map();
  const mapCache = new Map();

  function tileColor(tile) {
    return TILE[tile] || TILE.g;
  }

  function tilePosition(x, y, tileW) {
    const halfW = tileW / 2;
    const halfH = tileW / 4;
    return {
      x: (x - y) * halfW,
      y: -(x + y) * halfH,
    };
  }

  function layoutUrl(mapId) {
    return LAYOUTS[mapId] || "";
  }

  function canRender(mapId) {
    return Boolean(layoutUrl(mapId === "two-camps" ? "two-camps" : mapId));
  }

  function loadImage(src) {
    if (imageCache.has(src)) return imageCache.get(src);
    const pending = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Nie udało się wczytać " + src));
      img.src = src;
    });
    imageCache.set(src, pending);
    return pending;
  }

  function loadMap(mapId) {
    const url = layoutUrl(mapId);
    if (!url) return Promise.reject(new Error("Brak układu podglądu."));
    if (mapCache.has(url)) return mapCache.get(url);
    const pending = fetch(url).then((response) => {
      if (!response.ok) throw new Error("Nie udało się wczytać układu mapy.");
      return response.json();
    });
    mapCache.set(url, pending);
    return pending;
  }

  function pathBands(gameMap) {
    const bands = [];
    (gameMap.tiles || []).forEach((row, y) => {
      const dirt = String(row).split("").filter((tile) => tile === "p").length;
      if (dirt >= 20) bands.push(y);
    });
    return bands;
  }

  function sideLaneSummary(gameMap) {
    const bands = pathBands(gameMap);
    const groups = [];
    bands.forEach((y) => {
      const last = groups[groups.length - 1];
      if (last && y === last[last.length - 1] + 1) last.push(y);
      else groups.push([y]);
    });
    const mid = Math.floor((gameMap.height || 0) / 2);
    const midRow = String((gameMap.tiles || [])[mid] || "");
    const midDirt = midRow.split("").filter((tile) => tile === "p").length;
    return {
      bands: groups,
      sidePaths: groups.length,
      widths: groups.map((group) => group.length),
      middleLane: midDirt >= 20,
    };
  }

  function drawDiamond(ctx, x, y, tileW, color) {
    const halfW = tileW / 2;
    const halfH = tileW / 4;
    ctx.beginPath();
    ctx.moveTo(x, y - halfH);
    ctx.lineTo(x + halfW, y);
    ctx.lineTo(x, y + halfH);
    ctx.lineTo(x - halfW, y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawSprite(ctx, img, x, y, height) {
    if (!img) return;
    const scale = height / Math.max(1, img.height);
    const width = img.width * scale;
    ctx.drawImage(img, x - width / 2, y - height + height * 0.18, width, height);
  }

  function paintBackdrop(ctx, width, height) {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#8fb4d4");
    sky.addColorStop(0.55, "#c5d5e4");
    sky.addColorStop(0.56, "#6d675f");
    sky.addColorStop(1, "#4e4944");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
  }

  async function paint(canvas, gameMap) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const width = canvas.width;
    const height = canvas.height;
    paintBackdrop(ctx, width, height);

    const cols = gameMap.width;
    const rows = gameMap.height;
    const spanX = (cols + rows) / 2;
    const spanY = (cols + rows) / 4;
    const tileW = Math.min((width * 0.88) / spanX, (height * 0.78) / spanY);
    const halfW = tileW / 2;
    const halfH = tileW / 4;
    const corners = [
      tilePosition(0, 0, tileW),
      tilePosition(cols - 1, 0, tileW),
      tilePosition(0, rows - 1, tileW),
      tilePosition(cols - 1, rows - 1, tileW),
    ];
    const minX = Math.min(...corners.map((p) => p.x)) - halfW;
    const maxX = Math.max(...corners.map((p) => p.x)) + halfW;
    const minY = Math.min(...corners.map((p) => p.y)) - halfH - tileW * 1.2;
    const maxY = Math.max(...corners.map((p) => p.y)) + halfH;
    const originX = width / 2 - (minX + maxX) / 2;
    const originY = height / 2 - (minY + maxY) / 2;

    const sprites = {};
    await Promise.all(Object.keys(SPRITE).map(async (key) => {
      try {
        sprites[key] = await loadImage(SPRITE[key]);
      } catch {
        sprites[key] = null;
      }
    }));

    const tiles = [];
    for (let y = 0; y < rows; y++) {
      const row = String(gameMap.tiles[y] || "");
      for (let x = 0; x < cols; x++) {
        tiles.push({ x, y, tile: row[x] || "g" });
      }
    }
    tiles.sort((a, b) => (b.x + b.y) - (a.x + a.y) || a.x - b.x);

    tiles.forEach((cell) => {
      const pos = tilePosition(cell.x, cell.y, tileW);
      drawDiamond(ctx, originX + pos.x, originY + pos.y, tileW, tileColor(cell.tile));
    });

    const actors = [];
    tiles.forEach((cell) => {
      if (cell.tile === "f") actors.push({ kind: "tree", x: cell.x, y: cell.y, depth: cell.x + cell.y });
    });
    (gameMap.placements || []).forEach((item) => {
      actors.push({ kind: item.unit, x: item.x, y: item.y, depth: item.x + item.y + 0.2 });
    });
    actors.sort((a, b) => b.depth - a.depth || a.x - b.x);

    actors.forEach((actor) => {
      const pos = tilePosition(actor.x, actor.y, tileW);
      const sx = originX + pos.x;
      const sy = originY + pos.y;
      if (actor.kind === "tree") {
        drawSprite(ctx, sprites.tree, sx, sy, tileW * 1.15);
        return;
      }
      if (actor.kind === "gold-mine") {
        drawDiamond(ctx, sx, sy, tileW * 0.92, "#f0d24a");
        drawSprite(ctx, sprites["gold-mine"], sx, sy, tileW * 0.85);
        return;
      }
      if (actor.kind === "town-hall") {
        drawSprite(ctx, sprites["town-hall"], sx, sy, tileW * 1.7);
        return;
      }
      if (actor.kind === "barracks") {
        drawSprite(ctx, sprites.barracks, sx, sy, tileW * 1.25);
        return;
      }
      if (actor.kind === "peasant") {
        drawSprite(ctx, sprites.peasant, sx, sy, tileW * 1.05);
      }
    });
  }

  function create(map, className) {
    const canvas = document.createElement("canvas");
    canvas.className = (className || "resources-map-preview") + " map-preview-canvas";
    canvas.width = 960;
    canvas.height = 540;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", (map && map.name) || "Podgląd mapy");
    const mapId = map && map.id === "two-camps" ? "two-camps" : (map && map.id) || "";
    loadMap(mapId).then((gameMap) => paint(canvas, gameMap)).catch(() => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      paintBackdrop(ctx, canvas.width, canvas.height);
    });
    return canvas;
  }

  window.CGFMapPreview = {
    canRender,
    create,
    loadMap,
    pathBands,
    sideLaneSummary,
    tilePosition,
    layouts: LAYOUTS,
  };
})();
