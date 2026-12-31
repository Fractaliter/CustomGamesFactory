const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { prepareFigure } = require("./figure");

const TURN = Math.SQRT1_2;

// A figure as Tripo makes it: looking at +X, with a finger, and a walk that goes ahead. Its legs lie at z -1 (left) and 1.
async function walker(change) {
  const core = await import("@gltf-transform/core");
  const document = new core.Document();
  const buffer = document.createBuffer();
  const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const places = { Hip: [0, 4, 0], L_Thigh: [0, 0, -1], R_Thigh: [0, 0, 1], L_Hand: [0, 1, -3], L_Index1: [0, 0, -1] };
  const nodes = Object.fromEntries(Object.entries(places).map(([name, place]) => [name, document.createNode(name).setTranslation(place)]));
  nodes.Hip.addChild(nodes.L_Thigh).addChild(nodes.R_Thigh).addChild(nodes.L_Hand);
  nodes.L_Hand.addChild(nodes.L_Index1);
  const joints = Object.values(nodes);
  const binds = joints.flatMap((node) => { const [x, y, z] = node.getWorldTranslation(); return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]; });
  const skin = document.createSkin().setInverseBindMatrices(accessor("MAT4", new Float32Array(binds)));
  joints.forEach((joint) => skin.addJoint(joint));
  // Feet, head and the tip of a finger. The last point sticks out ahead, like a nose.
  const points = [[0, 0, -1], [0, 0, 1], [0, 8, 0], [0, 5, -5], [1, 7, 0]];
  const prim = document.createPrimitive()
    .setAttribute("POSITION", accessor("VEC3", new Float32Array(points.flat())))
    .setAttribute("NORMAL", accessor("VEC3", new Float32Array(points.flatMap(() => [1, 0, 0]))))
    .setAttribute("JOINTS_0", accessor("VEC4", new Uint8Array([1, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 4, 3, 0, 0, 0, 0, 0, 0])))
    .setAttribute("WEIGHTS_0", accessor("VEC4", new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0.75, 0.25, 0, 0, 1, 0, 0, 0])))
    .setIndices(accessor("SCALAR", new Uint16Array([0, 1, 2, 2, 3, 4, 0, 2, 4])));
  const body = document.createNode("body").setMesh(document.createMesh().addPrimitive(prim)).setSkin(skin);
  document.createScene().addChild(nodes.Hip).addChild(body);
  const clip = document.createAnimation("NlaTrack");
  const track = (node, path, times, values) => {
    const sampler = document.createAnimationSampler().setInput(accessor("SCALAR", new Float32Array(times))).setOutput(accessor(path === "rotation" ? "VEC4" : "VEC3", new Float32Array(values.flat())));
    clip.addSampler(sampler).addChannel(document.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
  };
  track(nodes.Hip, "translation", [1, 3], [[0, 4, 0], [6, 4, 0]]);
  track(nodes.L_Thigh, "rotation", [1, 3], [[0, 0, 0, 1], [0, 0, TURN, TURN]]);
  if (change) change({ document, nodes, body, skin, clip });
  return Buffer.from(await new core.NodeIO().writeBinary(document));
}

const moves = (bytes) => [["idle", "preset:idle"], ["run", "preset:walk"], ["attack", "preset:slash"], ["death", "preset:fall"]].map(([name, preset]) => ({ name, preset, bytes }));

async function read(bytes) {
  const core = await import("@gltf-transform/core");
  const root = (await new core.NodeIO().readBinary(new Uint8Array(bytes))).getRoot();
  const prim = root.listMeshes()[0].listPrimitives()[0];
  const position = prim.getAttribute("POSITION");
  const node = (name) => root.listNodes().find((one) => one.getName() === name);
  return { root, prim, node, points: Array.from({ length: position.getCount() }, (_, i) => position.getElement(i, [])) };
}

const near = (value, wanted, text) => value.forEach((one, i) => assert.ok(Math.abs(one - wanted[i]) < 1e-3, text + ": " + value));

describe("figures for the game", () => {
  it("stands on the ground, one high, looking at +Z, with the moves named as in the game", async () => {
    const made = await prepareFigure(moves(await walker()));
    const { root, points, node } = await read(made.bytes);
    assert.deepEqual(root.listAnimations().map((clip) => clip.getName()), ["idle", "run", "attack", "death"]);
    assert.deepEqual([root.listSkins().length, root.listMeshes().length, root.listExtensionsUsed().length], [1, 1, 0]);
    assert.deepEqual([Math.min(...points.map((one) => one[1])), Math.max(...points.map((one) => one[1]))], [0, 1]);
    // The nose is ahead and the left leg on the left.
    assert.ok(points.some((one) => Math.hypot(one[0], one[1] - 0.875, one[2] - 0.125) < 1e-3));
    near(node("L_Thigh").getWorldTranslation(), [0.125, 0.5, 0], "left leg");
  });

  it("gives the weight of a finger to the hand", async () => {
    const { root, prim, points } = await read((await prepareFigure(moves(await walker()))).bytes);
    const names = root.listSkins()[0].listJoints().map((joint) => joint.getName());
    assert.deepEqual(names, ["Hip", "L_Thigh", "R_Thigh", "L_Hand"]);
    const tip = points.findIndex((one) => one[0] > 0.6);
    assert.equal(names[prim.getAttribute("JOINTS_0").getElement(tip, [])[0]], "L_Hand");
    assert.deepEqual(prim.getAttribute("WEIGHTS_0").getElement(tip, []), [1, 0, 0, 0]);
  });

  it("walks in place and keeps the pose of the mesh", async () => {
    const { root, node, prim, points } = await read((await prepareFigure(moves(await walker()))).bytes);
    const clip = root.listAnimations().find((one) => one.getName() === "run");
    const skin = root.listSkins()[0];
    for (const at of [0, -1]) {
      for (const channel of clip.listChannels()) {
        const output = channel.getSampler().getOutput();
        const value = output.getElement(at < 0 ? output.getCount() - 1 : at, []);
        const target = channel.getTargetNode();
        ({ translation: () => target.setTranslation(value), rotation: () => target.setRotation(value), scale: () => target.setScale(value) })[channel.getTargetPath()]();
      }
      near(node("Hip").getWorldTranslation(), [0, 0.5, 0], "hips");
      // The left foot by its bone: straight down at first, and pointing ahead when the leg has turned.
      const foot = points.findIndex((one) => one[1] === 0 && one[0] > 0);
      const joint = prim.getAttribute("JOINTS_0").getElement(foot, [])[0];
      const world = skin.listJoints()[joint].getWorldMatrix(), bind = skin.getInverseBindMatrices().getElement(joint, []);
      const put = (m, [x, y, z]) => [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
      near(put(world, put(bind, points[foot])), at ? [0.125, 0.5, 0.5] : [0.125, 0, 0], "left foot");
    }
  });

  it("explains what is wrong with a file", async () => {
    await assert.rejects(prepareFigure(moves(Buffer.from("<html>"))), /odczytać/);
    await assert.rejects(prepareFigure(moves(await walker(({ body }) => body.setSkin(null)))), /bez szkieletu/);
    await assert.rejects(prepareFigure(moves(await walker(({ clip }) => clip.dispose()))), /nie ma ruchu/);
    const other = moves(await walker());
    other[1].bytes = await walker(({ nodes }) => Object.values(nodes).forEach((node) => node.setName("x" + node.getName())));
    await assert.rejects(prepareFigure(other), /nie pasuje/);
  });
});
