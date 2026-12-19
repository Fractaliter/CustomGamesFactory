import * as THREE from "three";
import { OrbitControls } from "/vendor/three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "/vendor/three/addons/loaders/GLTFLoader.js";

export function mountViewer(canvas, url) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x12100e);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
  camera.position.set(1.6, 1.2, 2.2);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.target.set(0, 0.9, 0);

  scene.add(new THREE.HemisphereLight(0xf3efe8, 0x3a3226, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(2.4, 3.2, 1.8);
  scene.add(key);

  const loader = new GLTFLoader();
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
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      controls.dispose();
      renderer.dispose();
    },
  };
}
