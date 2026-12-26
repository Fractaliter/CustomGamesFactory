const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { ModelProblem, prepareModel } = require("./index");

const read = (name) => fs.readFileSync(path.join(__dirname, "../../web/models", name));

// What the game reads: one mesh, no extensions, and every number at the start of its own block.
function parts(bytes) {
  const length = bytes.readUInt32LE(12);
  const root = JSON.parse(bytes.subarray(20, 20 + length).toString("utf8"));
  const prims = root.meshes[0].primitives;
  const at = (name) => prims.map((prim) => root.accessors[prim.attributes[name]]);
  const low = [0, 1, 2].map((axis) => Math.min(...at("POSITION").map((one) => one.min[axis])));
  const high = [0, 1, 2].map((axis) => Math.max(...at("POSITION").map((one) => one.max[axis])));
  return { root, prims, low, high };
}

const near = (value, wanted, text) => assert.ok(Math.abs(value - wanted) < 0.02, text + ": " + value);

function standsWell(bytes) {
  const { root, prims, low, high } = parts(bytes);
  assert.deepEqual([root.meshes.length, root.nodes.length, root.extensionsUsed, (root.images || []).length <= 1], [1, 1, undefined, true]);
  assert.ok(prims.every((prim) => prim.indices >= 0 && prim.attributes.NORMAL >= 0 && prim.attributes.TEXCOORD_0 >= 0));
  near(low[1], 0, "feet on the ground");
  near(high[1], 1, "height");
  near(low[0] + high[0], 0, "middle x");
  near(low[2] + high[2], 0, "middle z");
}

// A box 2 wide, 4 high and 2 deep, without normals, moved, turned and mirrored by its nodes.
async function box(change) {
  const core = await import("@gltf-transform/core");
  const document = new core.Document();
  const buffer = document.createBuffer();
  const corners = [];
  for (const x of [-1, 1]) for (const y of [-2, 2]) for (const z of [-1, 1]) corners.push(x, y, z);
  const faces = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  const position = document.createAccessor().setType("VEC3").setArray(new Float32Array(corners)).setBuffer(buffer);
  const prim = document.createPrimitive().setAttribute("POSITION", position).setIndices(document.createAccessor().setType("SCALAR").setArray(new Uint16Array(faces)).setBuffer(buffer));
  const node = document.createNode("box").setMesh(document.createMesh().addPrimitive(prim)).setTranslation([5, 9, -3]).setScale([-1, 1, 1]);
  const scene = document.createScene().addChild(document.createNode("up").addChild(node).setScale([10, 10, 10]));
  if (change) await change({ core, document, buffer, prim, node, scene });
  return Buffer.from(await new core.NodeIO().registerExtensions((await import("@gltf-transform/extensions")).ALL_EXTENSIONS).writeBinary(document));
}

describe("models for the game", () => {
  it("takes the model as it stands in the scene and puts it on the ground", async () => {
    const made = await prepareModel(await box());
    standsWell(made.bytes);
    near(made.wide, 0.5, "wide");
    assert.equal(made.triangles, 12);
    // Triangles still look outside after the mirror: the volume counted from them is positive.
    const { root, prims } = parts(made.bytes);
    const bin = made.bytes.subarray(28 + made.bytes.readUInt32LE(12));
    const view = (index) => {
      const accessor = root.accessors[index];
      const start = root.bufferViews[accessor.bufferView].byteOffset + (accessor.byteOffset || 0);
      return { accessor, at: (i) => bin.readFloatLE(start + i * 4), index: (i) => (accessor.componentType === 5125 ? bin.readUInt32LE(start + i * 4) : bin.readUInt16LE(start + i * 2)) };
    };
    const points = view(prims[0].attributes.POSITION), indices = view(prims[0].indices);
    let volume = 0;
    for (let i = 0; i < indices.accessor.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((axis) => points.at(indices.index(i + k) * 3 + axis)));
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    near(volume, 0.25, "volume");
  });

  it("makes a detailed model with a picture light enough", async () => {
    const made = await prepareModel(read("cyclops.glb"));
    standsWell(made.bytes);
    assert.ok(made.triangles > 5000 && made.triangles <= 18000 && made.bytes.length < 1500000, made.triangles + " " + made.bytes.length);
    assert.deepEqual(parts(made.bytes).root.images.map((image) => image.mimeType), ["image/jpeg"]);
  });

  it("keeps an official tower as it was", async () => {
    const made = await prepareModel(read("moba/aniol-wieza.glb"));
    standsWell(made.bytes);
    assert.equal(made.triangles, 1028);
    near(made.wide, 0.66, "wide");
  });

  it("moves the shift of a texture into the model", async () => {
    const made = await prepareModel(await box(async ({ document, buffer, prim }) => {
      const { KHRTextureTransform } = await import("@gltf-transform/extensions");
      const sharp = require("sharp");
      const image = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: "#804020" } }).png().toBuffer();
      const texture = document.createTexture().setImage(new Uint8Array(image)).setMimeType("image/png");
      const material = document.createMaterial().setBaseColorTexture(texture);
      material.getBaseColorTextureInfo().setExtension("KHR_texture_transform", document.createExtension(KHRTextureTransform).createTransform().setOffset([0.25, 0.5]).setScale([0.5, 0.25]));
      prim.setMaterial(material).setAttribute("TEXCOORD_0", document.createAccessor().setType("VEC2").setArray(new Float32Array(16).fill(1)).setBuffer(buffer));
    }));
    const { root, prims } = parts(made.bytes);
    const accessor = root.accessors[prims[0].attributes.TEXCOORD_0];
    const at = 28 + made.bytes.readUInt32LE(12) + root.bufferViews[accessor.bufferView].byteOffset + (accessor.byteOffset || 0);
    assert.deepEqual([made.bytes.readFloatLE(at), made.bytes.readFloatLE(at + 4)], [0.75, 0.75]);
    const view = root.bufferViews[root.images[0].bufferView];
    const start = 28 + made.bytes.readUInt32LE(12) + (view.byteOffset || 0);
    const { width, height } = await require("sharp")(made.bytes.subarray(start, start + view.byteLength)).metadata();
    assert.deepEqual([width, height], [1024, 512]);
  });

  it("says why a model does not fit", async () => {
    const refuses = async (bytes, reason) => assert.rejects(prepareModel(await bytes), (error) => error instanceof ModelProblem && reason.test(error.message));
    await refuses(read("noctis.glb"), /ma szkielet/);
    await refuses(Buffer.from("{\"asset\":{}}"), /plikiem GLB/);
    await refuses(Buffer.concat([Buffer.from("glTF"), Buffer.alloc(60)]), /odczytać/);
    await refuses(read("noctis.glb").subarray(0, 5000), /odczytać/);
    await refuses(box(({ node }) => node.setScale([1, 0.001, 1])), /płaski/);
    await refuses(box(({ node }) => node.setMesh(null)), /żadnego kształtu/);
    await refuses(box(({ document, buffer, node }) => {
      const image = (name) => document.createTexture(name).setImage(new Uint8Array([1, 2, 3])).setMimeType("image/png");
      for (const name of ["a", "b"]) {
        const uv = document.createAccessor().setType("VEC2").setArray(new Float32Array(16)).setBuffer(buffer);
        const first = node.getMesh().listPrimitives()[0];
        node.getMesh().addPrimitive(first.clone().setAttribute("TEXCOORD_0", uv).setMaterial(document.createMaterial().setBaseColorTexture(image(name))));
      }
    }), /kilka tekstur/);
  });
});
