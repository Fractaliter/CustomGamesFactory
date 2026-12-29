// Makes any GLB fit for the game: one mesh with one texture, feet at zero, few triangles.
// The game reads only that much of a file (GlbRig.cs in CGFClient), so nothing else is kept.
const MAX_TRIANGLES = 15000;
const MAX_READ = 1500000;
const MAX_BYTES = 3 * 1024 * 1024;
const TEXTURE = 1024;
// The longest side of a picture in a board game.
const PICTURE = 1024;
const MAX_PIXELS = 8192 * 8192;

// The reason is for the player.
class ModelProblem extends Error {}

let loaded;

async function tools() {
  if (!loaded) {
    loaded = Promise.all([
      import("@gltf-transform/core"), import("@gltf-transform/extensions"), import("@gltf-transform/functions"), import("meshoptimizer"), import("draco3dgltf"), import("sharp"),
    ]).then(async ([core, extensions, functions, meshopt, draco, sharp]) => {
      await meshopt.MeshoptDecoder.ready;
      const io = new core.NodeIO().registerExtensions(extensions.ALL_EXTENSIONS).registerDependencies({
        "meshopt.decoder": meshopt.MeshoptDecoder,
        "draco3d.decoder": await draco.default.createDecoderModule(),
      });
      return { ...core, ...functions, simplifier: meshopt.MeshoptSimplifier, sharp: sharp.default, io };
    });
  }
  return loaded;
}

function put(matrix, [x, y, z], w) {
  return [0, 1, 2].map((i) => matrix[i] * x + matrix[4 + i] * y + matrix[8 + i] * z + matrix[12 + i] * w);
}

function unit(v) {
  const length = Math.hypot(...v) || 1;
  return v.map((one) => one / length);
}

// Normals turn by the inverse transpose, which for our needs is the matrix of cofactors.
function cofactors(m) {
  const at = (row, column) => m[column * 4 + row];
  const made = new Array(16).fill(0);
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      const [a, b, c, d] = [(row + 1) % 3, (row + 2) % 3, (column + 1) % 3, (column + 2) % 3];
      made[column * 4 + row] = at(a, c) * at(b, d) - at(a, d) * at(b, c);
    }
  }
  return made;
}

// The place on the picture, with the shift that KHR_texture_transform adds. Compressed files use it often.
function uvReader(prim) {
  const info = prim.getMaterial() && prim.getMaterial().getBaseColorTextureInfo();
  const shift = info && info.getExtension("KHR_texture_transform");
  const channel = shift && shift.getTexCoord() !== null ? shift.getTexCoord() : info ? info.getTexCoord() : 0;
  const uvs = prim.getAttribute("TEXCOORD_" + channel);
  if (!uvs) return () => [0, 0];
  if (!shift) return (i) => uvs.getElement(i, []);
  const [dx, dy] = shift.getOffset(), [sx, sy] = shift.getScale(), turn = shift.getRotation();
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return (i) => {
    const [u, v] = uvs.getElement(i, []);
    return [cos * u * sx + sin * v * sy + dx, -sin * u * sx + cos * v * sy + dy];
  };
}

// Triangles of the whole scene in one space, apart for every material.
function collect(source) {
  const parts = new Map();
  let triangles = 0;
  const scene = source.getRoot().getDefaultScene() || source.getRoot().listScenes()[0];
  if (!scene) throw new ModelProblem("W pliku nie ma sceny.");
  scene.traverse((node) => {
    const mesh = node.getMesh();
    if (!mesh) return;
    if (node.getSkin()) throw new ModelProblem("Ten model ma szkielet, czyli jest postacią. Budynek i wieża muszą być bez szkieletu.");
    const world = node.getWorldMatrix();
    const turned = cofactors(world);
    const mirrored = world[0] * turned[0] + world[1] * turned[1] + world[2] * turned[2] < 0;
    for (const prim of mesh.listPrimitives()) {
      const positions = prim.getAttribute("POSITION");
      if (prim.getMode() !== 4 || !positions) continue;
      const indices = prim.getIndices();
      const count = Math.floor((indices ? indices.getCount() : positions.getCount()) / 3) * 3;
      triangles += count / 3;
      if (triangles > MAX_READ) throw new ModelProblem("Model ma za dużo trójkątów.");
      const material = prim.getMaterial();
      if (!parts.has(material)) parts.set(material, { at: [], up: [], uv: [], faces: [] });
      const part = parts.get(material);
      const first = part.at.length / 3;
      const normals = prim.getAttribute("NORMAL");
      const uvOf = uvReader(prim);
      for (let i = 0; i < positions.getCount(); i++) {
        for (const value of put(world, positions.getElement(i, []), 1)) part.at.push(value);
        for (const value of normals ? unit(put(turned, normals.getElement(i, []), 0).map((one) => (mirrored ? -one : one))) : [0, 0, 0]) part.up.push(value);
        for (const value of uvOf(i)) part.uv.push(value);
      }
      for (let i = 0; i < count; i += 3) {
        const face = [i, i + 1, i + 2].map((one) => first + (indices ? indices.getScalar(one) : one));
        if (mirrored) face.reverse();
        for (const one of face) part.faces.push(one);
      }
      if (!normals) shade(part, first, part.faces.length - count);
    }
  });
  if (!triangles) throw new ModelProblem("W pliku nie ma żadnego kształtu.");
  return { parts, triangles };
}

// Without normals in the file the light comes from the faces around each point.
function shade(part, first, from) {
  const { at, up, faces } = part;
  for (let i = from; i < faces.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at.slice(faces[i + k] * 3, faces[i + k] * 3 + 3));
    const [p, q] = [b, c].map((one) => one.map((value, k) => value - a[k]));
    const normal = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    for (let k = 0; k < 3; k++) for (let axis = 0; axis < 3; axis++) up[faces[i + k] * 3 + axis] += normal[axis];
  }
  for (let i = first * 3; i < up.length; i += 3) [up[i], up[i + 1], up[i + 2]] = unit([up[i], up[i + 1], up[i + 2]]);
}

// The middle of the ground plan goes to zero and the lowest point to the ground, at a height of 1.
function settle(parts) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const { at, faces } of parts.values()) {
    for (const face of faces) {
      for (let axis = 0; axis < 3; axis++) {
        const value = at[face * 3 + axis];
        if (!Number.isFinite(value)) throw new ModelProblem("Plik modelu jest uszkodzony.");
        low[axis] = Math.min(low[axis], value);
        high[axis] = Math.max(high[axis], value);
      }
    }
  }
  const height = high[1] - low[1];
  const wide = Math.max(high[0] - low[0], high[2] - low[2]);
  if (!(height > 0) || wide / height > 6) throw new ModelProblem("Model jest płaski, więc nie nadaje się na budynek ani wieżę.");
  const middle = [(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2];
  for (const { at } of parts.values()) for (let i = 0; i < at.length; i++) at[i] = (at[i] - middle[i % 3]) / height;
  return wide / height;
}

async function picture(sharp, parts) {
  const textures = new Set([...parts.keys()].map((material) => material && material.getBaseColorTexture()).filter(Boolean));
  if (textures.size > 1) throw new ModelProblem("Model ma kilka tekstur koloru, a gra czyta jedną. Połącz je w programie 3D albo wybierz inny model.");
  if (!textures.size) return null;
  const image = [...textures][0].getImage();
  if (!image) throw new ModelProblem("Tekstura modelu nie jest w pliku.");
  try {
    return await sharp(image, { limitInputPixels: MAX_PIXELS }).resize(TEXTURE, TEXTURE, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#808080" }).jpeg({ quality: 85 }).toBuffer();
  } catch {
    throw new ModelProblem("Nie da się odczytać tekstury modelu.");
  }
}

// A strange file must not stop the whole map, so every failure becomes a reason.
async function prepareModel(bytes) {
  try {
    return await prepare(bytes);
  } catch (error) {
    if (error instanceof ModelProblem) throw error;
    throw new ModelProblem("Nie udało się przygotować tego modelu.", { cause: error });
  }
}

// bytes of a GLB -> { bytes, triangles, wide }. wide: the width of the model for a height of 1.
async function prepare(bytes) {
  if (Buffer.from(bytes.slice(0, 4)).toString("latin1") !== "glTF") throw new ModelProblem("Model musi być plikiem GLB.");
  const { Document, Logger, Verbosity, VertexLayout, io, metalRough, prune, sharp, simplifier, simplify, weld } = await tools();
  const quiet = new Logger(Verbosity.ERROR);
  let source;
  try {
    source = await io.readBinary(new Uint8Array(bytes));
    source.setLogger(quiet);
    await source.transform(metalRough());
  } catch {
    throw new ModelProblem("Nie da się odczytać pliku modelu.");
  }
  const { parts, triangles } = collect(source);
  const wide = settle(parts);
  const image = await picture(sharp, parts);

  const made = new Document().setLogger(quiet);
  const buffer = made.createBuffer();
  const texture = image && made.createTexture("color").setImage(new Uint8Array(image)).setMimeType("image/jpeg");
  const mesh = made.createMesh("model");
  made.createScene().addChild(made.createNode("model").setMesh(mesh));
  for (const [material, part] of parts) {
    const accessor = (type, array) => made.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const look = made.createMaterial().setMetallicFactor(0).setRoughnessFactor(1);
    if (material) look.setBaseColorFactor([...material.getBaseColorFactor().slice(0, 3), 1]);
    if (material && material.getBaseColorTexture()) look.setBaseColorTexture(texture);
    mesh.addPrimitive(made.createPrimitive().setMaterial(look)
      .setAttribute("POSITION", accessor("VEC3", new Float32Array(part.at)))
      .setAttribute("NORMAL", accessor("VEC3", new Float32Array(part.up)))
      .setAttribute("TEXCOORD_0", accessor("VEC2", new Float32Array(part.uv)))
      .setIndices(accessor("SCALAR", new Uint32Array(part.faces))));
  }
  const count = () => mesh.listPrimitives().reduce((sum, prim) => sum + prim.getIndices().getCount() / 3, 0);
  await made.transform(weld());
  if (triangles > MAX_TRIANGLES) await made.transform(simplify({ simplifier, ratio: MAX_TRIANGLES / triangles, error: 0.02 }));
  // The seams of the texture stop the first try sometimes. A larger mistake is still small on the screen of a match.
  if (count() > MAX_TRIANGLES * 1.2) await made.transform(simplify({ simplifier, ratio: MAX_TRIANGLES / count(), error: 0.2 }));
  if (count() > MAX_TRIANGLES * 1.5) throw new ModelProblem("Modelu nie da się uprościć do " + MAX_TRIANGLES + " trójkątów. Zmniejsz ich liczbę w programie 3D.");
  await made.transform(prune({ keepAttributes: true, keepSolidTextures: true }));
  if (!mesh.listPrimitives().length) throw new ModelProblem("Po uproszczeniu nic z modelu nie zostało.");
  const file = Buffer.from(await io.setVertexLayout(VertexLayout.SEPARATE).writeBinary(made));
  if (file.length > MAX_BYTES) throw new ModelProblem("Model po przygotowaniu jest nadal za duży.");
  return { bytes: file, triangles: count(), wide };
}

// A picture of a board game: a small PNG that every client reads. An animation gives its first frame.
async function preparePicture(bytes) {
  const { sharp } = await tools();
  const { data, info } = await sharp(bytes, { limitInputPixels: MAX_PIXELS }).rotate().resize(PICTURE, PICTURE, { fit: "inside", withoutEnlargement: true })
    .png({ palette: true, quality: 90 }).toBuffer({ resolveWithObject: true });
  return { bytes: data, wide: info.width, high: info.height };
}

module.exports = { MAX_BYTES, MAX_TRIANGLES, ModelProblem, cofactors, picture, prepareModel, preparePicture, put, tools, unit, uvReader };
