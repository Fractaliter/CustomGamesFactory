// Makes one light file for the game from a figure that Tripo gave a skeleton and moves: one mesh, one texture, feet at zero,
// facing +Z, moves named as the game knows them. The game reads it with GlbRig.cs in CGFClient, which knows no compression.
const { MAX_BYTES, MAX_TRIANGLES, ModelProblem, cofactors, picture, put, tools, unit, uvReader } = require("./index");

// Keys in a second. The game draws the way between them.
const RATE = 12;
// The good part of every ready move of Tripo, the same as in tools/make-moba-models.py of CGFClient. The moves of Tripo hold
// a few swings or steps, so only a part of them is one attack. `seconds` is the length these parts were measured on.
const MOVES = {
  "preset:idle": { seconds: 15.33, from: 0, to: 0.13, loop: true, back: true },
  "preset:walk": { seconds: 2.33, from: 0, to: 0.5, loop: true },
  "preset:slash": { seconds: 6.6, from: 0.2, to: 0.42 },
  // The shot goes to the side, so the figure is turned until both hands point ahead.
  "preset:shoot": { seconds: 9.07, from: 0.75, to: 0.95, aim: 0.85 },
  "preset:fall": { seconds: 3, from: 0.3, to: 0.7 },
};
// Fingers, eyes and helpers of a twist are not seen from the camera of the game, and every bone costs time on a phone.
const SMALL = /Pinky|Ring|Mid|Index|Thumb|Facial|Eye|Share|Toe|Twist/;
const small = (name) => SMALL.test(name) && !name.startsWith("Neck");
const STILL = [0, 0, 0, 1];

function multiply(a, b) {
  const made = new Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) made[column * 4 + row] = a[row] * b[column * 4] + a[4 + row] * b[column * 4 + 1] + a[8 + row] * b[column * 4 + 2] + a[12 + row] * b[column * 4 + 3];
  }
  return made;
}

function compose([x, y, z], [i, j, k, w], [sx, sy, sz]) {
  return [
    (1 - 2 * (j * j + k * k)) * sx, 2 * (i * j + k * w) * sx, 2 * (i * k - j * w) * sx, 0,
    2 * (i * j - k * w) * sy, (1 - 2 * (i * i + k * k)) * sy, 2 * (j * k + i * w) * sy, 0,
    2 * (i * k + j * w) * sz, 2 * (j * k - i * w) * sz, (1 - 2 * (i * i + j * j)) * sz, 0,
    x, y, z, 1,
  ];
}

function invert(m) {
  const c = cofactors(m);
  const size = m[0] * c[0] + m[1] * c[1] + m[2] * c[2];
  if (!size || !Number.isFinite(size)) throw new ModelProblem("Szkielet postaci jest uszkodzony.");
  const made = [c[0], c[4], c[8], 0, c[1], c[5], c[9], 0, c[2], c[6], c[10], 0, 0, 0, 0, 1].map((value, i) => (i < 11 ? value / size : value));
  const [x, y, z] = put(made, [m[12], m[13], m[14]], 0);
  return [...made.slice(0, 12), -x, -y, -z, 1];
}

const turnY = (angle) => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];

function between(a, b, t, turned) {
  if (!turned) return a.map((value, i) => value + (b[i] - value) * t);
  // The short way. Keys are close to each other, so a straight line and a unit length are enough.
  const side = a.reduce((sum, value, i) => sum + value * b[i], 0) < 0 ? -1 : 1;
  const made = a.map((value, i) => value + (side * b[i] - value) * t);
  const length = Math.hypot(...made) || 1;
  return made.map((value) => value / length);
}

// One move read into: name of a bone + path -> value at a time.
function readClip(document, wanted) {
  const list = document.getRoot().listAnimations();
  const clip = list.find((one) => wanted.some((word) => one.getName().toLowerCase().includes(word))) || list[0];
  if (!clip) throw new ModelProblem("W pliku z Tripo nie ma ruchu.");
  const tracks = new Map();
  let first = Infinity, last = -Infinity;
  for (const channel of clip.listChannels()) {
    const node = channel.getTargetNode(), way = channel.getTargetPath(), sampler = channel.getSampler();
    if (!node || !["translation", "rotation", "scale"].includes(way)) continue;
    const times = Array.from(sampler.getInput().getArray());
    const kind = sampler.getInterpolation();
    // A curve keeps three numbers for a key, and the middle one is the place.
    const output = sampler.getOutput();
    const values = times.map((_, i) => output.getElement(kind === "CUBICSPLINE" ? i * 3 + 1 : i, []));
    first = Math.min(first, times[0]);
    last = Math.max(last, times[times.length - 1]);
    tracks.set(node.getName() + "\n" + way, (time) => {
      let i = 0;
      while (i + 1 < times.length && times[i + 1] <= time) i++;
      if (i + 1 >= times.length || time <= times[i] || kind === "STEP") return values[i];
      return between(values[i], values[i + 1], (time - times[i]) / (times[i + 1] - times[i]), way === "rotation");
    });
  }
  if (!tracks.size || !(last > first)) throw new ModelProblem("Ruch z Tripo jest pusty.");
  return { tracks, first, last };
}

async function open(io, bytes) {
  try {
    return await io.readBinary(new Uint8Array(bytes));
  } catch {
    throw new ModelProblem("Nie da się odczytać pliku postaci z Tripo.");
  }
}

// moves: [{ name: "attack", preset: "preset:slash", bytes }], every file with the same figure -> { bytes, triangles, bones, clips: [{ name, seconds }] }
async function prepareFigure(moves) {
  try {
    return await prepare(moves);
  } catch (error) {
    if (error instanceof ModelProblem) throw error;
    throw new ModelProblem("Nie udało się przygotować postaci do gry.", { cause: error });
  }
}

async function prepare(moves) {
  const { Document, Logger, Verbosity, VertexLayout, io, metalRough, prune, sharp, simplifier, simplify, weld } = await tools();
  const quiet = new Logger(Verbosity.ERROR);
  const files = [];
  for (const move of moves) files.push(await open(io, move.bytes));
  const source = files[0].setLogger(quiet);
  await source.transform(metalRough());
  const bodies = source.getRoot().listNodes().filter((node) => node.getMesh() && node.getSkin());
  if (!bodies.length) throw new ModelProblem("Tripo oddało postać bez szkieletu.");
  const skin = bodies[0].getSkin();
  if (bodies.some((node) => node.getSkin() !== skin)) throw new ModelProblem("Postać ma kilka szkieletów, a gra czyta jeden.");

  // Bones that stay, and everything they hang on. Parents come first.
  const joints = skin.listJoints();
  const kept = joints.filter((joint) => !small(joint.getName()));
  const chain = [];
  const visit = (node) => {
    if (!node || chain.includes(node)) return;
    visit(node.getParentNode());
    chain.push(node);
  };
  kept.forEach(visit);
  if (new Set(chain.map((node) => node.getName())).size !== chain.length) throw new ModelProblem("Kości postaci mają powtórzone nazwy.");
  const column = joints.map((joint) => {
    let node = joint;
    while (node && !kept.includes(node)) node = node.getParentNode();
    return Math.max(0, kept.indexOf(node));
  });

  const rest = new Map(chain.map((node) => [node, { translation: node.getTranslation(), rotation: node.getRotation(), scale: node.getScale() }]));
  // Where every bone stands in the pose given by local(node, way).
  const stand = (local) => {
    const places = new Map();
    for (const node of chain) {
      const own = compose(local(node, "translation"), local(node, "rotation"), local(node, "scale"));
      const parent = node.getParentNode();
      places.set(node, parent ? multiply(places.get(parent), own) : own);
    }
    return places;
  };
  const still = stand((node, way) => rest.get(node)[way]);
  const at = (places, node) => places.get(node).slice(12, 15);
  const bone = (name) => kept.find((node) => node.getName() === name);
  const legs = [bone("L_Thigh"), bone("R_Thigh")], hands = [bone("L_Hand"), bone("R_Hand")];
  const hips = (legs[0] && legs[0].getParentNode()) || kept[0];

  // The mesh lies in its own space. The first bone says how to put it where the skeleton stands.
  const binds = joints.map((_, i) => skin.getInverseBindMatrices().getElement(i, []));
  const lay = multiply(still.get(kept[0]), binds[joints.indexOf(kept[0])]);
  const parts = new Map();
  for (const body of bodies) {
    for (const prim of body.getMesh().listPrimitives()) {
      const places = prim.getAttribute("POSITION"), normals = prim.getAttribute("NORMAL"), indices = prim.getIndices();
      const bones = prim.getAttribute("JOINTS_0"), weights = prim.getAttribute("WEIGHTS_0");
      if (prim.getMode() !== 4 || !places) continue;
      if (!bones || !weights || !normals || !indices) throw new ModelProblem("Siatka postaci jest niepełna.");
      if (!parts.has(prim.getMaterial())) parts.set(prim.getMaterial(), { at: [], up: [], uv: [], joints: [], weights: [], faces: [] });
      const part = parts.get(prim.getMaterial());
      const first = part.at.length / 3, uvOf = uvReader(prim), turned = cofactors(lay);
      for (let i = 0; i < places.getCount(); i++) {
        part.at.push(...put(lay, places.getElement(i, []), 1));
        part.up.push(...unit(put(turned, normals.getElement(i, []), 0)));
        part.uv.push(...uvOf(i));
        // The weight of a small bone goes to the bone it hangs on.
        const sum = new Map();
        const numbers = weights.getElement(i, []);
        bones.getElement(i, []).forEach((joint, k) => { if (numbers[k] > 0) sum.set(column[joint], (sum.get(column[joint]) || 0) + numbers[k]); });
        const pairs = [...sum].sort((a, b) => b[1] - a[1]);
        const whole = pairs.reduce((all, [, weight]) => all + weight, 0);
        if (!whole) pairs.push([0, 0]);
        for (let k = 0; k < 4; k++) {
          part.joints.push(pairs[k] ? pairs[k][0] : 0);
          part.weights.push(pairs[k] ? (whole ? pairs[k][1] / whole : k ? 0 : 1) : 0);
        }
      }
      for (let i = 0; i < indices.getCount(); i++) part.faces.push(first + indices.getScalar(i));
    }
  }

  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const { at: points } of parts.values()) {
    for (let i = 0; i < points.length; i++) {
      if (!Number.isFinite(points[i])) throw new ModelProblem("Plik postaci jest uszkodzony.");
      low[i % 3] = Math.min(low[i % 3], points[i]);
      high[i % 3] = Math.max(high[i % 3], points[i]);
    }
  }
  const height = high[1] - low[1];
  if (!(height > 0)) throw new ModelProblem("Postać nie ma wysokości.");
  // The front is to the side of the line between the legs. Tripo makes figures looking at +X and the game wants +Z.
  let front = 0;
  if (legs[0] && legs[1]) {
    const [left, right] = legs.map((leg) => at(still, leg));
    front = Math.atan2(-(left[2] - right[2]), left[0] - right[0]);
  }
  const turn = turnY(-front);
  const middle = at(still, hips);
  const size = 1 / height;
  const move = put(compose([0, 0, 0], turn, [size, size, size]), [-middle[0], -low[1], -middle[2]], 1);
  const settle = compose(move, turn, [size, size, size]);

  const made = new Document().setLogger(quiet);
  const buffer = made.createBuffer();
  const accessor = (type, array) => made.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const scene = made.createScene();
  const figure = made.createNode("figure").setTranslation(move).setRotation(turn).setScale([size, size, size]);
  // Holds the figure in its place while it moves.
  const place = made.createNode("place");
  scene.addChild(figure.addChild(place));
  const copies = new Map();
  for (const node of chain) {
    const own = rest.get(node);
    const copy = made.createNode(node.getName()).setTranslation(own.translation).setRotation(own.rotation).setScale(own.scale);
    copies.set(node, copy);
    (copies.get(node.getParentNode()) || place).addChild(copy);
  }
  const whole = multiply(settle, lay);
  const back = invert(whole);
  const bones = made.createSkin("skeleton").setInverseBindMatrices(accessor("MAT4", new Float32Array(kept.flatMap((joint) => multiply(binds[joints.indexOf(joint)], back)))));
  kept.forEach((joint) => bones.addJoint(copies.get(joint)));

  const image = await picture(sharp, parts);
  const texture = image && made.createTexture("color").setImage(new Uint8Array(image)).setMimeType("image/jpeg");
  const mesh = made.createMesh("model");
  scene.addChild(made.createNode("model").setMesh(mesh).setSkin(bones));
  for (const [material, part] of parts) {
    const look = made.createMaterial().setMetallicFactor(0).setRoughnessFactor(1);
    if (material) look.setBaseColorFactor([...material.getBaseColorFactor().slice(0, 3), 1]);
    if (material && material.getBaseColorTexture()) look.setBaseColorTexture(texture);
    const turned = cofactors(settle);
    const places = new Float32Array(part.at.length), normals = new Float32Array(part.up.length);
    for (let i = 0; i < part.at.length; i += 3) {
      places.set(put(settle, part.at.slice(i, i + 3), 1), i);
      normals.set(unit(put(turned, part.up.slice(i, i + 3), 0)), i);
    }
    mesh.addPrimitive(made.createPrimitive().setMaterial(look)
      .setAttribute("POSITION", accessor("VEC3", places))
      .setAttribute("NORMAL", accessor("VEC3", normals))
      .setAttribute("TEXCOORD_0", accessor("VEC2", new Float32Array(part.uv)))
      .setAttribute("JOINTS_0", accessor("VEC4", kept.length > 256 ? new Uint16Array(part.joints) : new Uint8Array(part.joints)))
      .setAttribute("WEIGHTS_0", accessor("VEC4", new Float32Array(part.weights)))
      .setIndices(accessor("SCALAR", new Uint32Array(part.faces))));
  }

  const names = new Set(chain.map((node) => node.getName()));
  const clips = moves.map((one, index) => {
    const { tracks, first, last } = readClip(files[index], [one.preset.replace("preset:", ""), one.name]);
    if (![...tracks.keys()].some((key) => names.has(key.split("\n")[0]))) throw new ModelProblem("Ruch z Tripo nie pasuje do szkieletu postaci.");
    const known = MOVES[one.preset] || {};
    // A move of another length than the measured one is another move, so it is kept whole.
    const cut = known.seconds && Math.abs((last - first) / known.seconds - 1) < 0.1 ? known : { loop: known.loop, aim: known.aim };
    const start = first + (last - first) * (cut.from || 0), end = first + (last - first) * (cut.to || 1);
    const pose = (time) => (node, way) => {
      const track = tracks.get(node.getName() + "\n" + way);
      return track ? track(time) : rest.get(node)[way];
    };
    let spin = STILL;
    if (cut.aim && hands[0] && hands[1]) {
      const places = stand(pose(first + (last - first) * cut.aim));
      const [left, right, center] = [...hands, hips].map((node) => at(places, node));
      spin = turnY(front - Math.atan2((left[0] + right[0]) / 2 - center[0], (left[2] + right[2]) / 2 - center[2]));
    }
    const count = Math.max(2, Math.round((end - start) * RATE));
    const times = Array.from({ length: count + 1 }, (_, i) => start + (end - start) * i / count);
    const begin = at(stand(pose(times[0])), hips), stop = at(stand(pose(end)), hips);
    const spun = compose([0, 0, 0], spin, [1, 1, 1]);
    let frames = times.map((time, i) => {
      const local = pose(time);
      const here = at(stand(local), hips);
      // A step swings the hips a little, so only the way forward is taken out. In other moves the hips stay over one point.
      const shift = !cut.loop ? here : cut.back ? begin : begin.map((value, axis) => value + (stop[axis] - value) * i / count);
      const [x, , z] = put(spun, [shift[0], 0, shift[2]], 1);
      return { place: [middle[0] - x, 0, middle[2] - z], local: chain.map((node) => ["translation", "rotation", "scale"].map((way) => local(node, way))) };
    });
    if (cut.back) frames = [...frames, ...frames.slice(0, -1).reverse()];
    const every = (end - start) / count;
    return { name: one.name, spin, frames, every, seconds: every * (frames.length - 1) };
  });

  // A bone that never leaves its place needs no keys. It has to be so in all moves, or one move would leave its pose to the next.
  const near = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 1e-4);
  const ways = ["translation", "rotation", "scale"];
  const moving = chain.map((node, n) => ways.map((way, w) => clips.some((clip) => clip.frames.some((frame) => !near(frame.local[n][w], rest.get(node)[way])))));
  for (const clip of clips) {
    const animation = made.createAnimation(clip.name);
    const input = accessor("SCALAR", new Float32Array(clip.frames.map((_, i) => i * clip.every)));
    const add = (node, way, values) => {
      const sampler = made.createAnimationSampler().setInput(input).setInterpolation("LINEAR").setOutput(accessor(way === "rotation" ? "VEC4" : "VEC3", new Float32Array(values.flat())));
      animation.addSampler(sampler).addChannel(made.createAnimationChannel().setTargetNode(node).setTargetPath(way).setSampler(sampler));
    };
    add(place, "translation", clip.frames.map((frame) => frame.place));
    add(place, "rotation", clip.frames.map(() => clip.spin));
    chain.forEach((node, n) => ways.forEach((way, w) => { if (moving[n][w]) add(copies.get(node), way, clip.frames.map((frame) => frame.local[n][w])); }));
  }

  const count = () => mesh.listPrimitives().reduce((sum, prim) => sum + prim.getIndices().getCount() / 3, 0);
  await made.transform(weld());
  if (count() > MAX_TRIANGLES) await made.transform(simplify({ simplifier, ratio: MAX_TRIANGLES / count(), error: 0.02 }));
  if (count() > MAX_TRIANGLES * 1.2) await made.transform(simplify({ simplifier, ratio: MAX_TRIANGLES / count(), error: 0.2 }));
  if (count() > MAX_TRIANGLES * 1.5) throw new ModelProblem("Postaci nie da się uprościć do " + MAX_TRIANGLES + " trójkątów.");
  await made.transform(prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }));
  const file = Buffer.from(await io.setVertexLayout(VertexLayout.SEPARATE).writeBinary(made));
  if (file.length > MAX_BYTES) throw new ModelProblem("Postać po przygotowaniu jest nadal za duża.");
  return { bytes: file, triangles: count(), bones: kept.length, clips: clips.map(({ name, seconds }) => ({ name, seconds: Math.round(seconds * 100) / 100 })) };
}

module.exports = { prepareFigure };
