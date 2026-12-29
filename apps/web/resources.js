(function () {
  const MODELS = [
    { id: "bonebeast", name: "Kościana Bestia", note: "Przyzwanie Noctisa", file: "bonebeast.glb" },
    { id: "noctis", name: "Noctis", note: "Grywalna postać", file: "noctis.glb" },
    { id: "aurelion", name: "Aurelion", note: "Grywalna postać", file: "aurelion.glb" },
    { id: "cyclops", name: "Cyklop", note: "Boss HeavenFall", file: "cyclops.glb" },
    { id: "seraphine", name: "Seraphine", note: "Grywalna postać", file: "seraphine.glb" },
    { id: "moba-aniol-straznik", name: "Strażnik MOBA", note: "Jednostka MOBA", file: "moba/aniol-straznik.glb" },
    { id: "moba-aniol-lucznik", name: "Łucznik MOBA", note: "Jednostka MOBA", file: "moba/aniol-lucznik.glb" },
    { id: "moba-demon-sluga", name: "Sługa MOBA", note: "Jednostka MOBA", file: "moba/demon-sluga.glb" },
    { id: "moba-demon-zaklinacz", name: "Zaklinacz MOBA", note: "Jednostka MOBA", file: "moba/demon-zaklinacz.glb" },
    { id: "moba-aniol-wieza", name: "Wieża Aniołów MOBA", note: "Budowla MOBA", file: "moba/aniol-wieza.glb" },
    { id: "moba-demon-wieza", name: "Wieża Demonów MOBA", note: "Budowla MOBA", file: "moba/demon-wieza.glb" },
    { id: "moba-aniol-nexus", name: "Nexus Aniołów", note: "Budowla MOBA", file: "moba/aniol-nexus.glb" },
    { id: "moba-demon-nexus", name: "Nexus Demonów", note: "Budowla MOBA", file: "moba/demon-nexus.glb" },
    { id: "siege-seraphine", name: "Seraphine z Oblężenia", note: "Bohaterka Oblężenia", file: "siege/seraphine.glb" },
    { id: "siege-ignar", name: "Ignar", note: "Bohater Oblężenia", file: "siege/ignar.glb" },
    { id: "siege-vesper", name: "Vesper", note: "Bohater MOBA i Oblężenia", file: "siege/vesper.glb" },
    { id: "siege-herszt", name: "Herszt", note: "Boss Oblężenia", file: "siege/herszt.glb" },
    { id: "siege-pancerny", name: "Pancerny", note: "Atakujący w Oblężeniu", file: "siege/pancerny.glb" },
    { id: "siege-biegacz", name: "Biegacz", note: "Atakujący w Oblężeniu", file: "siege/biegacz.glb" },
    { id: "siege-pelzacz", name: "Pełzacz", note: "Atakujący w Oblężeniu", file: "siege/pelzacz.glb" },
  ];
  const UNIT_CLIPS = {
    walk: { frames: 8, fps: 12, label: "Chód" },
    attack: { frames: 6, fps: 12, label: "Atak" },
  };
  const BUILDER_CLIPS = {
    walk: { frames: 8, fps: 12, label: "Chód" },
    attack: { frames: 6, fps: 12, label: "Atak" },
    mine: { frames: 6, fps: 8, label: "Kopanie" },
  };
  const BUILDING_CLIPS = {
    idle: { frames: 4, fps: 4, label: "Bezczynność" },
    work: { frames: 4, fps: 6, label: "Praca" },
  };
  const SPRITES = [
    { id: "castle", name: "Ratusz", note: "Zamek startu", file: "castle.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "farm", name: "Farma", note: "Budynek", file: "farm.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "barracks", name: "Koszary", note: "Budynek", file: "barracks.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "archery-range", name: "Strzelnica", note: "Budynek", file: "archery-range.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "gold-mine", name: "Kopalnia", note: "Budynek", file: "gold-mine.png", previewClip: "idle", clips: BUILDING_CLIPS, wide: true },
    { id: "dwor-krag", name: "Wieża Magów", note: "Budynek", file: "dwor-krag.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "dwor-sanktuarium", name: "Kaplica", note: "Budynek", file: "dwor-sanktuarium.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "dwor-gniazdo", name: "Gniazdo gryfów", note: "Budynek", file: "dwor-gniazdo.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "dwor-warsztat", name: "Warsztat oblężniczy", note: "Budynek", file: "dwor-warsztat.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "krag-magow", name: "Krąg Magów", note: "Budynek", file: "krag-magow.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "sanktuarium", name: "Sanktuarium", note: "Budynek", file: "sanktuarium.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "gniazdo", name: "Gniazdo", note: "Budynek", file: "gniazdo.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "warsztat", name: "Warsztat", note: "Budynek", file: "warsztat.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "baszta", name: "Wieża", note: "Wieża", file: "baszta.png", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "builder", name: "Chłop", note: "Budowniczy", file: "builder.png", previewClip: "walk", clips: BUILDER_CLIPS },
    { id: "budowniczy", name: "Budowniczy", note: "Budowniczy", file: "budowniczy.png", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "warrior", name: "Piechur", note: "Wojownik", file: "warrior.png", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "archer", name: "Łucznik", note: "Strzelec", file: "archer.png", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "miotacz", name: "Miotacz", note: "Jednostka", file: "miotacz.png", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "swietlisty", name: "Świetlisty", note: "Jednostka", file: "swietlisty.png", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "skrzydlak", name: "Skrzydlak", note: "Jednostka", file: "skrzydlak.png", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "zaklinacz", name: "Zaklinacz", note: "Jednostka", file: "zaklinacz.png", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "tree", name: "Drzewo", note: "Dekoracja mapy", file: "tree.png" },
    { id: "wand", name: "Różdżka", note: "Broń budowniczego", file: "wand.png", square: true },
    { id: "straznica", name: "Strażnica", note: "Wieża", file: "straznica.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "lucznicza", name: "Łucznicza", note: "Wieża", file: "lucznicza.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "magiczna", name: "Magiczna", note: "Wieża", file: "magiczna.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "lodowa", name: "Lodowa", note: "Wieża", file: "lodowa.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "ogniowa", name: "Ogniowa", note: "Wieża", file: "ogniowa.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "kamienna", name: "Kamienna", note: "Wieża", file: "kamienna.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "gromowa", name: "Gromowa", note: "Wieża", file: "gromowa.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "jadowa", name: "Jadowa", note: "Wieża", file: "jadowa.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "obleznicza", name: "Oblężnicza", note: "Wieża", file: "obleznicza.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "swieta", name: "Święta", note: "Wieża", file: "swieta.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "pelzacz", name: "Pełzacz", note: "Potwór fali", file: "pelzacz.png", folder: "tower-defense", map: "Tower Defense", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "biegacz", name: "Biegacz", note: "Potwór fali", file: "biegacz.png", folder: "tower-defense", map: "Tower Defense", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "pancerny", name: "Pancerny", note: "Potwór fali", file: "pancerny.png", folder: "tower-defense", map: "Tower Defense", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "herszt", name: "Herszt", note: "Potwór fali", file: "herszt.png", folder: "tower-defense", map: "Tower Defense", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "portal", name: "Portal", note: "Wejście potworów", file: "portal.png", folder: "tower-defense", map: "Tower Defense", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "aniol-budowniczy", name: "Budowniczy Aniołów", note: "Budowniczy", file: "aniol-budowniczy.png", folder: "rts", map: "RTS", previewClip: "walk", clips: BUILDER_CLIPS },
    { id: "demon-budowniczy", name: "Budowniczy Demonów", note: "Budowniczy", file: "demon-budowniczy.png", folder: "rts", map: "RTS", previewClip: "walk", clips: BUILDER_CLIPS },
    { id: "aniol-straznik", name: "Strażnik Aniołów", note: "Wojownik", file: "aniol-straznik.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "demon-wojownik", name: "Wojownik Demonów", note: "Wojownik", file: "demon-wojownik.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "aniol-lucznik", name: "Łucznik Aniołów", note: "Strzelec", file: "aniol-lucznik.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "demon-lucznik", name: "Łucznik Demonów", note: "Strzelec", file: "demon-lucznik.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS },
    { id: "aniol-ratusz", name: "Ratusz Aniołów", note: "Zamek startu", file: "aniol-ratusz.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "demon-ratusz", name: "Ratusz Demonów", note: "Zamek startu", file: "demon-ratusz.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "aniol-koszary", name: "Koszary Aniołów", note: "Budynek", file: "aniol-koszary.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "demon-koszary", name: "Koszary Demonów", note: "Budynek", file: "demon-koszary.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "aniol-strzelnica", name: "Strzelnica Aniołów", note: "Budynek", file: "aniol-strzelnica.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "demon-strzelnica", name: "Strzelnica Demonów", note: "Budynek", file: "demon-strzelnica.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "aniol-miotacz", name: "Miotacz Aniołów", note: "Jednostka", file: "aniol-miotacz.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "aniol-swietlisty", name: "Świetlisty Aniołów", note: "Jednostka", file: "aniol-swietlisty.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "aniol-skrzydlak", name: "Skrzydlak Aniołów", note: "Jednostka", file: "aniol-skrzydlak.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "aniol-zaklinacz", name: "Zaklinacz Aniołów", note: "Jednostka", file: "aniol-zaklinacz.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "aniol-farm", name: "Farma Aniołów", note: "Budynek", file: "aniol-farm.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "aniol-krag-magow", name: "Krąg Magów Aniołów", note: "Budynek", file: "aniol-krag-magow.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "aniol-sanktuarium", name: "Sanktuarium Aniołów", note: "Budynek", file: "aniol-sanktuarium.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "aniol-gniazdo", name: "Gniazdo Aniołów", note: "Budynek", file: "aniol-gniazdo.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "aniol-warsztat", name: "Warsztat Aniołów", note: "Budynek", file: "aniol-warsztat.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "aniol-baszta", name: "Wieża Aniołów", note: "Wieża", file: "aniol-baszta.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "demon-miotacz", name: "Miotacz Demonów", note: "Jednostka", file: "demon-miotacz.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "demon-swietlisty", name: "Świetlisty Demonów", note: "Jednostka", file: "demon-swietlisty.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "demon-skrzydlak", name: "Skrzydlak Demonów", note: "Jednostka", file: "demon-skrzydlak.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "demon-zaklinacz", name: "Zaklinacz Demonów", note: "Jednostka", file: "demon-zaklinacz.png", folder: "rts", map: "RTS", previewClip: "walk", clips: UNIT_CLIPS, square: true },
    { id: "demon-farm", name: "Farma Demonów", note: "Budynek", file: "demon-farm.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "demon-krag-magow", name: "Krąg Magów Demonów", note: "Budynek", file: "demon-krag-magow.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "demon-sanktuarium", name: "Sanktuarium Demonów", note: "Budynek", file: "demon-sanktuarium.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "demon-gniazdo", name: "Gniazdo Demonów", note: "Budynek", file: "demon-gniazdo.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "demon-warsztat", name: "Warsztat Demonów", note: "Budynek", file: "demon-warsztat.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "demon-baszta", name: "Wieża Demonów", note: "Wieża", file: "demon-baszta.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "dom", name: "Dom", note: "Budynek", file: "dom.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, square: true },
    { id: "rts-gold-mine", name: "Kopalnia RTS", note: "Budynek", file: "gold-mine.png", folder: "rts", map: "RTS", previewClip: "idle", clips: BUILDING_CLIPS, wide: true },
    { id: "rts-tree", name: "Drzewo RTS", note: "Dekoracja mapy", file: "tree.png", folder: "rts", map: "RTS" },
  ];
  const PAGE_SIZE = 10;
  const TYPE_LABELS = {
    all: "Wszystkie",
    sprite: "Sprite 2D",
    model: "Model 3D",
    map: "Mapa",
  };
  const KIND_LABELS = { all: "Wszystkie", unit: "Postacie", building: "Budynki", tower: "Wieże", other: "Przedmioty" };
  // One section of the shelf for each type and kind, in this order. Each has its own pages.
  const SECTIONS = [{ name: "map", title: "Mapy", type: "map", kind: "" }];
  [["model", " 3D"], ["sprite", " 2D"]].forEach(([type, ending]) => {
    ["unit", "building", "tower", "other"].forEach((kind) => SECTIONS.push({ name: type + "-" + kind, title: KIND_LABELS[kind] + ending, type, kind }));
  });

  function spriteKind(sprite) {
    if (!sprite.previewClip) return "other";
    if (sprite.previewClip === "walk") return "unit";
    return sprite.note === "Wieża" || /baszta/.test(sprite.id) ? "tower" : "building";
  }

  function modelKind(model) {
    if (/-wieza$/.test(model.id)) return "tower";
    return /-nexus$/.test(model.id) ? "building" : "unit";
  }
  let viewer = null;
  let objectUrls = [];
  let animStops = [];
  // Every page loads anew, so the way back to the same place on the shelf is where the visitor came from.
  let listHref = String(document.referrer || "").startsWith(window.location.origin + "/resources?") ? document.referrer : "/resources";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  let making = null;

  function stopViewer() {
    if (making) making.stop();
    making = null;
    if (viewer) {
      viewer.dispose();
      viewer = null;
    }
  }

  function stopAnims() {
    animStops.forEach((stop) => stop());
    animStops = [];
  }

  function spriteFolder(sprite) {
    return sprite.folder || "two-camps";
  }

  function spriteMapName(sprite) {
    return sprite.map || "Dwa obozy";
  }

  function sheetStem(sprite) {
    return String(sprite.file || "").replace(/\.png$/i, "");
  }

  function sheetUrl(sprite, clip) {
    if (spriteFolder(sprite) === "two-camps") return "/sprites/two-camps/" + sheetStem(sprite) + "-" + clip + ".png";
    return "/sprites/" + spriteFolder(sprite) + "/" + sheetStem(sprite) + "-" + clip + ".png";
  }

  function frameSize(sprite) {
    if (sprite.wide) return { w: 144, h: 96 };
    if (sprite.square) return { w: 96, h: 96 };
    return { w: 72, h: 96 };
  }

  function animScale(sprite, className) {
    if (String(className || "").includes("resources-sprite-hero")) return 3;
    return sprite.wide ? 1 : 1.5;
  }

  function stillSprite(sprite, className) {
    const img = document.createElement("img");
    img.className = className;
    img.src = spriteUrl(sprite);
    img.alt = sprite.name;
    return img;
  }

  function mountSpriteAnim(sprite, clip, className) {
    const spec = sprite.clips[clip];
    const view = el("div", className + " resources-sprite-anim");
    view.setAttribute("role", "img");
    view.setAttribute("aria-label", sprite.name + ", " + spec.label);
    view.dataset.sprite = sprite.id;
    view.dataset.clip = clip;
    view.dataset.frames = String(spec.frames);
    view.dataset.sheet = sheetStem(sprite) + "-" + clip + ".png";
    if (sprite.square) view.dataset.square = "1";
    const frames = spec.frames;
    const size = frameSize(sprite);
    const scale = animScale(sprite, className);
    const frameW = size.w * scale;
    const frameH = size.h * scale;
    view.style.boxSizing = "content-box";
    view.style.width = frameW + "px";
    view.style.height = frameH + "px";
    view.style.backgroundImage = 'url("' + sheetUrl(sprite, clip) + '")';
    view.style.backgroundRepeat = "no-repeat";
    view.style.backgroundSize = frames * frameW + "px " + frameH + "px";
    let frame = 0;
    function paint() {
      view.style.backgroundPosition = -(frame * frameW) + "px 0px";
      view.dataset.frame = String(frame);
    }
    paint();
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const raf = window.requestAnimationFrame && window.requestAnimationFrame.bind(window);
    const caf = window.cancelAnimationFrame && window.cancelAnimationFrame.bind(window);
    if (reduce || !raf || frames <= 1) return view;
    const delay = Math.max(40, Math.round(1000 / spec.fps));
    let last = 0;
    let handle = 0;
    let stopped = false;
    function loop(now) {
      // A card that left the page stops by itself.
      if (stopped || view.isConnected === false) return;
      if (!last) last = now;
      if (now - last >= delay) {
        const steps = Math.floor((now - last) / delay);
        frame = (frame + steps) % frames;
        last += steps * delay;
        paint();
      }
      handle = raf(loop);
    }
    handle = raf(loop);
    animStops.push(() => {
      stopped = true;
      if (caf) caf(handle);
    });
    return view;
  }

  function spritePreview(sprite, className) {
    if (sprite.clips && sprite.previewClip) return mountSpriteAnim(sprite, sprite.previewClip, className);
    return stillSprite(sprite, className);
  }

  function revokeUrls() {
    objectUrls.forEach((url) => URL.revokeObjectURL(url));
    objectUrls = [];
  }

  function rememberUrl(url) {
    objectUrls.push(url);
    return url;
  }

  function modelById(id) {
    return MODELS.find((item) => item.id === id) || null;
  }

  function spriteById(id) {
    return SPRITES.find((item) => item.id === id) || null;
  }

  function fileUrl(model) {
    return "/models/" + model.file;
  }

  // A small picture made by tools/make-model-thumbs.mjs, so the shelf does not download the models.
  function thumbUrl(model) {
    return "/models/thumbs/" + model.id + ".jpg";
  }

  function spriteUrl(sprite) {
    if (spriteFolder(sprite) === "two-camps") return "/sprites/two-camps/" + sprite.file;
    return "/sprites/" + spriteFolder(sprite) + "/" + sprite.file;
  }

  function mapIdFromPath(pathId) {
    if (!pathId) return "";
    if (pathId === "maps") return "";
    if (pathId.startsWith("maps/")) return decodeURIComponent(pathId.slice("maps/".length));
    return "";
  }

  function spriteIdFromPath(pathId) {
    if (!pathId) return "";
    if (pathId === "sprites") return "";
    if (pathId.startsWith("sprites/")) return decodeURIComponent(pathId.slice("sprites/".length));
    return "";
  }

  function uploadIdFromPath(pathId) {
    if (!pathId) return "";
    if (pathId === "uploads") return "";
    if (pathId.startsWith("uploads/")) return decodeURIComponent(pathId.slice("uploads/".length));
    return "";
  }

  function tokenOf(user) {
    return user && user.tokens && (user.tokens.id_token || user.tokens.access_token);
  }

  function apiBase() {
    return ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");
  }

  async function apiJson(user, path, options) {
    const settings = options || {};
    const token = tokenOf(user);
    if (!token) throw new Error("Brak sesji.");
    const response = await fetch(apiBase() + path, {
      method: settings.method || "GET",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: settings.body ? JSON.stringify(settings.body) : undefined,
    });
    const data = await response.json().catch(() => null);
    if (!data) throw new Error("Serwer zasobów nie odpowiedział.");
    if (!response.ok) throw new Error(data.error || data.message || ("Serwer odrzucił żądanie (" + response.status + ")."));
    return data;
  }

  async function apiFile(user, path) {
    const token = tokenOf(user);
    if (!token) throw new Error("Brak sesji.");
    const response = await fetch(apiBase() + path, {
      headers: { authorization: "Bearer " + token },
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || data.message || "Nie udało się pobrać zasobu.");
    }
    return response.blob();
  }

  async function loadMaps() {
    const response = await fetch("/api/maps");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Nie udało się wczytać map.");
    return data.maps || [];
  }

  // Models made by Tripo that the admin put on the shelf.
  async function loadMade(user) {
    return (await apiJson(user, "/models")).models || [];
  }

  async function loadMap(id) {
    const response = await fetch("/api/maps/" + encodeURIComponent(id));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Nie ma tej mapy.");
    return data.map;
  }

  function previewImage(url, alt, className) {
    if (!url) return el("div", className || "resources-map-preview", "");
    const img = document.createElement("img");
    img.className = className || "resources-map-preview";
    img.src = url;
    img.alt = alt || "Podgląd mapy";
    return img;
  }

  function mapPreview(map, className) {
    if (window.CGFMapPreview && map && window.CGFMapPreview.canRender(map.id)) {
      return window.CGFMapPreview.create(map, className || "resources-map-preview");
    }
    return previewImage(map && map.previewUrl, map && map.name, className);
  }

  function kindFromFile(file) {
    const name = String(file && file.name || "").toLowerCase();
    if (/\.(png|jpe?g|webp|gif)$/.test(name)) return "2d";
    if (/\.(glb|gltf)$/.test(name)) return "3d";
    return "";
  }

  function fold(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/ł/g, "l")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function readFilters() {
    const params = new URLSearchParams(window.location.search || "");
    const type = params.get("type") || "all";
    const pages = {};
    SECTIONS.forEach(({ name }) => {
      const page = Number.parseInt(params.get("page-" + name) || "1", 10);
      pages[name] = page > 0 ? page : 1;
    });
    return { type: TYPE_LABELS[type] ? type : "all", kind: KIND_LABELS[params.get("kind")] ? params.get("kind") : "all", q: String(params.get("q") || "").trim(), pages };
  }

  function filtersHref(filters) {
    const params = new URLSearchParams();
    if (filters.type && filters.type !== "all") params.set("type", filters.type);
    if (filters.kind && filters.kind !== "all") params.set("kind", filters.kind);
    if (filters.q) params.set("q", filters.q);
    SECTIONS.forEach(({ name }) => {
      if (filters.pages && filters.pages[name] > 1) params.set("page-" + name, String(filters.pages[name]));
    });
    const query = params.toString();
    return query ? "/resources?" + query : "/resources";
  }

  function writeFilters(filters) {
    listHref = filtersHref(filters);
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, "", listHref);
    }
  }

  function officialItems(maps, made) {
    const items = [];
    window.CGFMapList.group(maps).forEach((map) => {
      items.push({
        type: "map",
        id: map.id,
        name: map.name,
        note: window.CGFMapList.note(map),
        href: "/resources/maps/" + encodeURIComponent(map.id),
        previewUrl: map.previewUrl || "",
        search: [...map.versions.flatMap((version) => [version.id, version.name]), map.view, "mapa", "map"].join(" "),
      });
    });
    SPRITES.forEach((sprite) => {
      items.push({
        type: "sprite",
        kind: spriteKind(sprite),
        id: sprite.id,
        name: sprite.name,
        note: sprite.note,
        href: "/resources/sprites/" + sprite.id,
        previewUrl: spriteUrl(sprite),
        search: [sprite.id, sprite.name, sprite.note, sprite.file, spriteFolder(sprite), spriteMapName(sprite), "sprite", "2d", sprite.previewClip || "", sprite.clips ? Object.keys(sprite.clips).join(" ") : ""].join(" "),
      });
    });
    MODELS.forEach((model) => {
      items.push({
        type: "model",
        kind: modelKind(model),
        id: model.id,
        name: model.name,
        note: model.note,
        href: "/resources/" + model.id,
        previewUrl: thumbUrl(model),
        search: [model.id, model.name, model.note, model.file, "model", "3d"].join(" "),
      });
    });
    (made || []).forEach((model) => {
      items.push({
        type: "model",
        // Models from before the kinds have none.
        kind: KIND_LABELS[model.kind] ? model.kind : "other",
        id: model.id,
        name: model.name,
        note: "Model fabryki",
        href: "/resources/made/" + encodeURIComponent(model.id),
        previewUrl: model.previewUrl,
        fileUrl: model.fileUrl,
        search: [model.id, model.name, "model", "3d", "tripo"].join(" "),
      });
    });
    return items;
  }

  function filterItems(items, filters) {
    const needle = fold(filters.q);
    return items.filter((item) => {
      if (filters.type !== "all" && item.type !== filters.type) return false;
      if (filters.kind && filters.kind !== "all" && item.kind !== filters.kind) return false;
      if (!needle) return true;
      const names = item.name + " " + item.note;
      const english = window.CGFLanguage ? window.CGFLanguage.translate(item.name) + " " + window.CGFLanguage.translate(item.note) : "";
      return fold(item.search + " " + names + " " + english).includes(needle);
    });
  }

  function pageSlice(items, page) {
    const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    const current = Math.min(Math.max(page, 1), pages);
    const start = (current - 1) * PAGE_SIZE;
    return {
      pages,
      page: current,
      items: items.slice(start, start + PAGE_SIZE),
    };
  }

  function renderGate(root) {
    stopViewer();
    stopAnims();
    revokeUrls();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const panel = el("section", "panel resources-gate");
    panel.append(el("h1", "", "Zasoby"));
    panel.append(el("p", "", "Półka modeli i map jest dostępna po zalogowaniu."));
    const login = el("button", "primary", "Zaloguj");
    login.type = "button";
    login.addEventListener("click", () => {
      sessionStorage.setItem("cgf.afterAuth", "/resources");
      window.CGFApp.startAuth("/oauth2/authorize");
    });
    const register = el("button", "", "Zarejestruj");
    register.type = "button";
    register.addEventListener("click", () => {
      sessionStorage.setItem("cgf.afterAuth", "/resources");
      window.CGFApp.startAuth("/signup");
    });
    panel.append(login, register);
    root.append(panel);
  }

  function catalogCard(item) {
    const card = el("a", "resources-card resources-catalog-card");
    card.href = item.href;
    if (item.type === "map") {
      card.className += " resources-map-card";
      card.append(mapPreview(item, "resources-map-preview"));
    } else if (item.type === "sprite") {
      card.className += " resources-sprite-card";
      const sprite = spriteById(item.id);
      card.append(sprite ? spritePreview(sprite, "resources-sprite") : previewImage(item.previewUrl, item.name, "resources-sprite"));
    } else {
      const thumb = previewImage(item.previewUrl, item.name, "resources-model-thumb");
      card.append(thumb);
      if (!item.previewUrl && item.fileUrl) whenSeen(card, () => drawModel(thumb, item.name, async () => item.fileUrl));
    }
    card.append(el("strong", "", item.name));
    card.append(el("span", "muted", item.note));
    return card;
  }

  // Runs once, when the card comes near the screen.
  function whenSeen(card, run) {
    if (!window.IntersectionObserver) return run();
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      run();
    }, { rootMargin: "200px" });
    seen.observe(card);
  }

  // Draws a picture of a model that has none. One at a time, because each one is a whole model to download and draw.
  let drawing = Promise.resolve();
  function drawModel(place, name, findUrl) {
    drawing = drawing.then(async () => {
      if (!place.isConnected) return;
      const module = await import("/resources-viewer.js");
      const blob = await module.snapshot(await findUrl());
      place.replaceWith(previewImage(rememberUrl(URL.createObjectURL(blob)), name, "resources-model-thumb"));
    }).catch(() => {
      place.textContent = "Bez podglądu";
    });
  }

  // A heading with the number of things, buttons of pages next to it and the cards below.
  function shelfSection(title, name, onPage) {
    const box = el("section", "resources-section");
    box.setAttribute("aria-label", title);
    box.dataset.section = name;
    const heading = el("h2", "", title + " ");
    const count = el("span", "resources-count");
    heading.append(count);
    const pager = el("nav", "resources-pager");
    pager.setAttribute("aria-label", "Strony: " + title);
    let page = 1;
    const step = (label, by) => {
      const button = el("button", "", label);
      button.type = "button";
      button.addEventListener("click", () => onPage(page + by));
      return button;
    };
    const prev = step("Poprzednia", -1);
    const next = step("Następna", 1);
    const where = el("span", "muted");
    pager.append(prev, where, next);
    pager.hidden = true;
    const head = el("div", "resources-section-head");
    head.append(heading, pager);
    const status = el("p", "muted", "Wczytuję…");
    const grid = el("div", "resources-grid resources-catalog");
    box.append(head, status, grid);
    return {
      box,
      say(text, isError) {
        status.className = isError ? "error" : "muted";
        status.textContent = text;
        status.hidden = !text;
      },
      // Returns the page that is really shown.
      show(items, wanted, cardOf) {
        const sliced = pageSlice(items, wanted);
        page = sliced.page;
        count.textContent = String(items.length);
        where.textContent = page + " z " + sliced.pages;
        prev.disabled = page <= 1;
        next.disabled = page >= sliced.pages;
        pager.hidden = sliced.pages < 2;
        grid.replaceChildren(...sliced.items.map(cardOf));
        return page;
      },
    };
  }

  function backLink() {
    const back = el("a", "button", "Wróć do zasobów");
    back.href = listHref || "/resources";
    return back;
  }

  async function renderList(root, user) {
    stopViewer();
    stopAnims();
    revokeUrls();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    wrap.append(el("h1", "", "Zasoby"));
    wrap.append(el("p", "muted", "Oficjalne mapy, sprite'y 2D i modele 3D fabryki. Każdy rodzaj ma swoją sekcję."));

    const filters = readFilters();
    writeFilters(filters);
    const form = el("form", "resources-filters");
    form.setAttribute("aria-label", "Filtry zasobów");
    const typeLabel = el("label", "", "Typ");
    typeLabel.htmlFor = "resource-type";
    const typeSelect = document.createElement("select");
    typeSelect.id = "resource-type";
    typeSelect.name = "type";
    ["all", "sprite", "model", "map"].forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = TYPE_LABELS[value];
      if (value === filters.type) option.selected = true;
      typeSelect.append(option);
    });
    typeSelect.value = filters.type;
    const kindLabel = el("label", "", "Rodzaj");
    kindLabel.htmlFor = "resource-kind";
    const kindSelect = document.createElement("select");
    kindSelect.id = "resource-kind";
    kindSelect.name = "kind";
    Object.entries(KIND_LABELS).forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      kindSelect.append(option);
    });
    kindSelect.value = filters.kind;
    const searchLabel = el("label", "", "Szukaj");
    searchLabel.htmlFor = "resource-search";
    const searchInput = document.createElement("input");
    searchInput.id = "resource-search";
    searchInput.name = "q";
    searchInput.type = "search";
    searchInput.placeholder = "Nazwa, plik albo opis";
    searchInput.value = filters.q;
    form.append(typeLabel, typeSelect, kindLabel, kindSelect, searchLabel, searchInput);
    wrap.append(form);

    const nothing = el("p", "muted", "Brak zasobów dla tych filtrów.");
    nothing.hidden = true;
    wrap.append(nothing);
    const sections = {};
    SECTIONS.forEach(({ name, title }) => {
      sections[name] = shelfSection(title, name, (page) => {
        filters.pages[name] = page;
        paintSection(name);
      });
      sections[name].box.hidden = true;
      wrap.append(sections[name].box);
    });

    // Stays empty until the admin turns it on.
    const maker = el("div", "resources-maker");
    wrap.append(maker);

    let own = [];
    const mine = shelfSection("Moje zasoby", "own", (page) => mine.show(own, page, uploadCard));
    wrap.append(mine.box);
    wrap.append(el("p", "muted", "Wgraj własny obraz 2D albo model 3D. Widzisz je tylko Ty."));
    const uploadForm = el("form", "resources-upload");
    uploadForm.setAttribute("aria-label", "Wgraj własny zasób");
    const fileLabel = el("label", "", "Plik 2D albo 3D");
    fileLabel.htmlFor = "resource-file";
    const fileInput = document.createElement("input");
    fileInput.id = "resource-file";
    fileInput.name = "file";
    fileInput.type = "file";
    fileInput.accept = ".png,.jpg,.jpeg,.webp,.gif,.glb,.gltf,image/png,image/jpeg,image/webp,image/gif,model/gltf-binary,model/gltf+json";
    const nameLabel = el("label", "", "Nazwa");
    nameLabel.htmlFor = "resource-name";
    const nameInput = document.createElement("input");
    nameInput.id = "resource-name";
    nameInput.name = "name";
    nameInput.type = "text";
    nameInput.maxLength = 48;
    nameInput.placeholder = "Opcjonalna nazwa";
    const uploadBtn = el("button", "primary", "Wgraj");
    uploadBtn.type = "submit";
    const uploadStatus = el("p", "muted", "");
    uploadForm.append(fileLabel, fileInput, nameLabel, nameInput, uploadBtn, uploadStatus);
    wrap.append(uploadForm);
    root.append(wrap);

    let maps = null;
    let made = null;
    let mapsError = "";

    function paintSection(name) {
      const shelf = sections[name];
      const { type, kind } = SECTIONS.find((section) => section.name === name);
      shelf.box.hidden = (filters.type !== "all" && filters.type !== type) || (filters.kind !== "all" && filters.kind !== kind);
      if (type === "map" && !maps) return;
      // A section hidden by the filter holds no cards, so nothing moves in it.
      const matched = shelf.box.hidden ? [] : filterItems(officialItems(maps || [], made), { type, kind: kind || "all", q: filters.q });
      const page = shelf.show(matched, filters.pages[name], catalogCard);
      // Before the models made by Tripo arrive, a far page may not be there yet.
      if (!shelf.box.hidden && (type !== "model" || made)) filters.pages[name] = page;
      const error = name === "map" ? mapsError : "";
      shelf.say(error, Boolean(error));
      if (!matched.length && !error) shelf.box.hidden = true;
      nothing.hidden = SECTIONS.some((other) => !sections[other.name].box.hidden);
      writeFilters(filters);
    }

    function applyFilters() {
      filters.type = typeSelect.value;
      filters.kind = kindSelect.value;
      filters.q = String(searchInput.value || "").trim();
      SECTIONS.forEach(({ name }) => {
        filters.pages[name] = 1;
        paintSection(name);
      });
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      applyFilters();
    });
    typeSelect.addEventListener("change", applyFilters);
    kindSelect.addEventListener("change", applyFilters);
    searchInput.addEventListener("input", applyFilters);

    apiJson(user, "/my-models").then((first) => {
      if (!first.enabled || !maker.isConnected) return;
      maker.append(el("h2", "", "Zrób model 3D"));
      maker.append(el("p", "muted", "Wybierz rodzaj: postać, budynek, wieża albo przedmiot, i opisz go. Model widzisz tylko Ty."));
      making = window.CGFModels.mount(maker, { api: (path, options) => apiJson(user, path, options), path: "/my-models", first });
    }).catch(() => {});

    SECTIONS.forEach(({ name }) => paintSection(name));
    // Without these models the rest of the shelf still works.
    loadMade(user).catch(() => []).then((models) => {
      made = models;
      SECTIONS.filter((section) => section.type === "model").forEach(({ name }) => paintSection(name));
    });
    loadMaps().catch((error) => {
      mapsError = error.message;
      return [];
    }).then((list) => {
      maps = list;
      paintSection("map");
    });

    function uploadCard(item) {
      const card = el("a", "resources-card resources-catalog-card resources-upload-card");
      card.href = "/resources/uploads/" + encodeURIComponent(item.id);
      const thumb = el("div", "resources-model-thumb");
      card.append(thumb, el("strong", "", item.name), el("span", "muted", (item.kind === "3d" ? "Model 3D" : "Obraz 2D") + " · " + item.fileName));
      const file = async () => rememberUrl(URL.createObjectURL(await apiFile(user, "/resources/" + encodeURIComponent(item.id) + "/file")));
      whenSeen(card, () => {
        if (item.kind === "3d") return drawModel(thumb, item.name, file);
        file().then((url) => thumb.replaceWith(previewImage(url, item.name, "resources-model-thumb")), () => { thumb.textContent = "Bez podglądu"; });
      });
      return card;
    }

    async function paintUploads() {
      try {
        own = (await apiJson(user, "/resources")).resources || [];
        mine.show(own, 1, uploadCard);
        mine.say(own.length ? "" : "Nie masz jeszcze własnych zasobów.");
      } catch (error) {
        mine.say(error.message, true);
      }
    }

    uploadForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const file = fileInput.files && fileInput.files[0];
      if (!file) {
        uploadStatus.className = "error";
        uploadStatus.textContent = "Wybierz plik.";
        return;
      }
      const kind = kindFromFile(file);
      if (!kind) {
        uploadStatus.className = "error";
        uploadStatus.textContent = "Dozwolone są obrazy 2D i modele GLB albo glTF.";
        return;
      }
      uploadStatus.className = "muted";
      uploadStatus.textContent = "Wgrywam…";
      try {
        const created = await apiJson(user, "/resources", {
          method: "POST",
          body: {
            kind,
            fileName: file.name,
            bytes: file.size,
            name: nameInput.value.trim(),
            contentType: file.type,
          },
        });
        const put = await fetch(created.uploadUrl, {
          method: "PUT",
          headers: created.headers || { "content-type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!put.ok) throw new Error("Magazyn odrzucił plik.");
        await apiJson(user, "/resources/" + encodeURIComponent(created.resource.id) + "/complete", {
          method: "POST",
          body: {},
        });
        fileInput.value = "";
        nameInput.value = "";
        uploadStatus.textContent = "Zapisano prywatny zasób.";
        await paintUploads();
      } catch (error) {
        uploadStatus.className = "error";
        uploadStatus.textContent = error.message;
      }
    });

    await paintUploads();
  }

  async function renderMap(root, mapId) {
    stopViewer();
    stopAnims();
    revokeUrls();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    const back = backLink();
    wrap.append(back);
    wrap.append(el("p", "muted", "Wczytuję mapę…"));
    root.append(wrap);
    try {
      const map = await loadMap(mapId);
      wrap.replaceChildren();
      wrap.append(back);
      wrap.append(el("h1", "", map.name));
      wrap.append(mapPreview(map, "resources-map-hero"));
      const versions = await window.CGFMapList.versionLinks(map, "/resources/maps/", loadMaps).catch(() => null);
      if (versions) wrap.append(versions);
      const how = window.CGFMapList.howTo(map.how);
      if (how) wrap.append(how);
      wrap.append(el("p", "", window.CGFMapList.note(map) + " · " + (map.bytes / 1048576).toFixed(1).replace(".", ",") + " MB"));
      if (window.CGFMapList.isPlayerMap(map)) {
        const card = window.CGFMapList.playerCard(map);
        wrap.append(el("p", "", card.text + " · wersja " + map.version), el("p", "resources-map-bill", card.note));
        wrap.append(el("p", "muted", "Koszt to rachunek autora u dostawcy modelu za całą rozmowę z agentem, także za nieudane próby. Grasz w CGFClient: przycisk Mapy graczy w menu."));
      }
      const hash = el("p", "muted resources-map-hash", "Hash: " + map.hash);
      wrap.append(hash);
    } catch (error) {
      wrap.replaceChildren();
      wrap.append(back);
      const text = el("p", "error", error.message);
      wrap.append(text);
    }
  }

  function renderSprite(root, sprite) {
    stopViewer();
    stopAnims();
    revokeUrls();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    const back = backLink();
    wrap.append(back);
    wrap.append(el("h1", "", sprite.name));
    wrap.append(el("p", "muted", sprite.note + ". Sprite 2D mapy " + spriteMapName(sprite) + "."));
    if (sprite.id === "builder") {
      wrap.append(el("p", "muted", "Chłop kopie arkuszem górnika. Tutaj animują się chód, atak i kopanie."));
    }
    if (sprite.id === "budowniczy") {
      wrap.append(el("p", "muted", "Budowniczy startu Dwa obozy. Tutaj animują się chód i atak."));
    }
    if (sprite.clips) {
      const clips = el("div", "resources-sprite-clips");
      Object.keys(sprite.clips).forEach((clip) => {
        const block = el("figure", "resources-sprite-clip");
        block.append(mountSpriteAnim(sprite, clip, "resources-sprite-hero"));
        block.append(el("figcaption", "muted", sprite.clips[clip].label));
        clips.append(block);
      });
      wrap.append(clips);
    } else {
      wrap.append(stillSprite(sprite, "resources-sprite-hero"));
    }
    root.append(wrap);
  }

  async function renderMade(root, user, id) {
    let model;
    try {
      model = (await loadMade(user)).find((item) => item.id === id);
      if (!model) throw new Error("Nie ma tego modelu na półce.");
    } catch (error) {
      root.replaceChildren(backLink(), el("p", "error", error.message));
      return;
    }
    renderModel(root, { id: model.id, name: model.name, note: "Model fabryki", file: model.id + ".glb", url: model.fileUrl });
  }

  async function renderModel(root, model) {
    const url = model.url || fileUrl(model);
    stopViewer();
    stopAnims();
    revokeUrls();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    const back = backLink();
    wrap.append(back);
    wrap.append(el("h1", "", model.name));
    wrap.append(el("p", "muted", model.note + ". Przeciągnij, żeby obrócić. Kółko albo szczypanie przybliża."));
    const canvas = document.createElement("canvas");
    canvas.className = "resources-canvas";
    canvas.setAttribute("aria-label", "Podgląd modelu " + model.name);
    wrap.append(canvas);
    const download = el("a", "button primary", "Pobierz");
    download.href = url;
    download.setAttribute("download", model.file);
    wrap.append(download);
    const status = el("p", "muted", "Wczytuję model…");
    wrap.append(status);
    root.append(wrap);

    try {
      const module = await import("/resources-viewer.js");
      viewer = module.mountViewer(canvas, url);
      await viewer.ready;
      status.textContent = "Model gotowy.";
    } catch (error) {
      status.className = "error";
      status.textContent = "Nie udało się wczytać modelu.";
    }
  }

  async function renderUpload(root, user, uploadId) {
    stopViewer();
    stopAnims();
    revokeUrls();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    const back = backLink();
    wrap.append(back);
    wrap.append(el("p", "muted", "Wczytuję zasób…"));
    root.append(wrap);
    try {
      const data = await apiJson(user, "/resources/" + encodeURIComponent(uploadId));
      const item = data.resource;
      const blob = await apiFile(user, "/resources/" + encodeURIComponent(uploadId) + "/file");
      const url = rememberUrl(URL.createObjectURL(blob));
      wrap.replaceChildren();
      wrap.append(back);
      wrap.append(el("h1", "", item.name));
      wrap.append(el("p", "muted", (item.kind === "3d" ? "Prywatny model 3D." : "Prywatny obraz 2D.") + " " + item.fileName));
      if (item.kind === "2d") {
        const img = document.createElement("img");
        img.className = "resources-sprite-hero";
        img.src = url;
        img.alt = item.name;
        wrap.append(img);
      } else {
        const canvas = document.createElement("canvas");
        canvas.className = "resources-canvas";
        canvas.setAttribute("aria-label", "Podgląd modelu " + item.name);
        wrap.append(canvas);
        const status = el("p", "muted", "Wczytuję model…");
        wrap.append(status);
        try {
          const module = await import("/resources-viewer.js");
          viewer = module.mountViewer(canvas, url);
          await viewer.ready;
          status.textContent = "Model gotowy.";
        } catch {
          status.className = "error";
          status.textContent = "Nie udało się wczytać modelu.";
        }
      }
      const download = el("a", "button primary", "Pobierz");
      download.href = url;
      download.setAttribute("download", item.fileName);
      wrap.append(download);
    } catch (error) {
      wrap.replaceChildren();
      wrap.append(back);
      wrap.append(el("p", "error", error.message));
    }
  }

  window.CGFResources = {
    PAGE_SIZE,
    SPRITES,
    MODELS,
    filterItems,
    pageSlice,
    officialItems,
    readFilters,
    filtersHref,
    stopAnims,
    render(root, user, pathId) {
      if (!user) {
        renderGate(root);
        return;
      }
      if (!pathId) {
        renderList(root, user);
        return;
      }
      const mapId = mapIdFromPath(pathId);
      if (pathId === "maps" || mapId) {
        if (!mapId) {
          renderList(root, user);
          return;
        }
        renderMap(root, mapId);
        return;
      }
      const spriteId = spriteIdFromPath(pathId);
      if (pathId === "sprites" || spriteId) {
        if (!spriteId) {
          renderList(root, user);
          return;
        }
        const sprite = spriteById(spriteId);
        if (!sprite) {
          renderList(root, user);
          return;
        }
        renderSprite(root, sprite);
        return;
      }
      const uploadId = uploadIdFromPath(pathId);
      if (pathId === "uploads" || uploadId) {
        if (!uploadId) {
          renderList(root, user);
          return;
        }
        renderUpload(root, user, uploadId);
        return;
      }
      if (pathId.startsWith("made/")) {
        renderMade(root, user, decodeURIComponent(pathId.slice("made/".length)));
        return;
      }
      const model = modelById(pathId);
      if (!model) {
        renderList(root, user);
        return;
      }
      renderModel(root, model);
    },
  };
})();
