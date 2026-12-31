import * as THREE from "three";
import { OrbitControls } from "/vendor/three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "/vendor/three/addons/loaders/GLTFLoader.js";

const WIDTH = 480;
const HEIGHT = 360;
let studio = null;

function light(scene, background = 0x12100e, power = 1) {
  scene.background = new THREE.Color(background);
  scene.add(new THREE.HemisphereLight(0xf3efe8, 0x3a3226, 1.1 * power));
  const key = new THREE.DirectionalLight(0xffffff, 1.4 * power);
  key.position.set(2.4, 3.2, 1.8);
  scene.add(key);
}

function forget(root) {
  root.traverse((node) => {
    if (!node.isMesh) return;
    node.geometry.dispose();
    [node.material].flat().forEach((material) => {
      Object.values(material).forEach((value) => value && value.isTexture && value.dispose());
      material.dispose();
    });
  });
}

// A still picture of a model for a card of the shelf. All pictures share one renderer, because a browser allows only a few.
export async function snapshot(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  if (!studio) {
    studio = new THREE.WebGLRenderer({ antialias: true });
    studio.setSize(WIDTH, HEIGHT, false);
    studio.outputColorSpace = THREE.SRGBColorSpace;
  }
  const scene = new THREE.Scene();
  // Brighter than the viewer, so dark figures are seen in a small picture.
  light(scene, 0x28231f, 1.7);
  const root = gltf.scene;
  scene.add(root);
  // A figure standing calmly instead of the pose with spread arms.
  const idle = gltf.animations.find((clip) => /idle|stand/i.test(clip.name)) || gltf.animations[0];
  if (idle) {
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(idle).play();
    mixer.setTime(0.1);
  }
  root.updateMatrixWorld(true);
  root.traverse((node) => { node.frustumCulled = false; });
  const box = new THREE.Box3().setFromObject(root, true);
  const center = box.getCenter(new THREE.Vector3());
  const camera = new THREE.PerspectiveCamera(30, WIDTH / HEIGHT, 0.01, 1000);
  const toward = new THREE.Vector3(0.55, 0.35, 1).normalize();
  camera.position.copy(center).add(toward);
  camera.lookAt(center);
  camera.updateMatrixWorld(true);
  // The nearest place from which all corners of the box are in the picture.
  const tanY = Math.tan(THREE.MathUtils.degToRad(15)) * 0.92;
  const tanX = tanY * camera.aspect;
  const turn = camera.quaternion.clone().invert();
  let far = 0.001;
  for (let i = 0; i < 8; i += 1) {
    const corner = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center).applyQuaternion(turn);
    far = Math.max(far, corner.z + Math.abs(corner.x) / tanX, corner.z + Math.abs(corner.y) / tanY);
  }
  camera.position.copy(center).addScaledVector(toward, far);
  camera.near = far / 100;
  camera.far = far * 10;
  camera.updateProjectionMatrix();
  studio.render(scene, camera);
  // Right after the drawing, before the browser clears the canvas.
  const picture = await new Promise((resolve) => studio.domElement.toBlob(resolve, "image/jpeg", 0.86));
  forget(root);
  if (!picture) throw new Error("Brak obrazu.");
  return picture;
}

export function mountViewer(canvas, url) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  light(scene);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
  camera.position.set(1.6, 1.2, 2.2);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.target.set(0, 0.9, 0);

  const loader = new GLTFLoader();
  const clock = new THREE.Clock();
  let mixer = null;
  let clips = [];
  let frame = 0;
  let disposed = false;

  function resize() {
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 420;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function tick() {
    if (disposed) return;
    const passed = clock.getDelta();
    if (mixer) mixer.update(passed);
    controls.update();
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  }

  const ready = loader.loadAsync(url).then((gltf) => {
    if (disposed) return;
    const root = gltf.scene;
    scene.add(root);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    root.position.sub(center);
    clips = gltf.animations;
    if (clips.length) {
      mixer = new THREE.AnimationMixer(root);
      // A move goes outside of the box of the still figure.
      root.traverse((node) => { node.frustumCulled = false; });
    }
    const span = Math.max(size.x, size.y, size.z, 0.001);
    camera.position.set(span * 1.1, span * 0.7, span * 1.6);
    controls.target.set(0, 0, 0);
    controls.update();
    resize();
  });

  resize();
  tick();
  window.addEventListener("resize", resize);

  return {
    ready,
    moves: () => clips.map((clip) => clip.name),
    play(name) {
      const clip = clips.find((one) => one.name === name);
      if (!clip) return;
      mixer.stopAllAction();
      mixer.clipAction(clip).reset().play();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      controls.dispose();
      renderer.dispose();
    },
  };
}
