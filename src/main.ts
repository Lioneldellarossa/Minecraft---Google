import * as THREE from 'three';
import { attachDebugBridge, createDefaultDebugBridge } from './debug/DebugBridge';

function bootstrapPhase0(): void {
  const app = document.getElementById('app');
  if (!app) {
    throw new Error('Missing #app root element');
  }

  app.innerHTML = '';
  app.style.cssText = 'position:relative;width:100vw;height:100vh;overflow:hidden;margin:0;background:#1e293b;';
  document.body.style.margin = '0';

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.id = 'game-canvas';
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);

  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.set(2.4, 2.0, 3.2);
  camera.lookAt(0, 0, 0);

  const light = new THREE.DirectionalLight(0xffffff, 1.2);
  light.position.set(4, 8, 6);
  scene.add(light);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));

  const cube = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 1.2, 1.2),
    new THREE.MeshLambertMaterial({ color: 0x55aa44 }),
  );
  scene.add(cube);

  const overlay = document.createElement('div');
  overlay.id = 'phase0-banner';
  overlay.textContent = 'VoxelCraft — Fundament aktiv';
  overlay.style.cssText =
    'position:absolute;top:16px;left:16px;padding:8px 14px;background:rgba(15,23,42,0.78);color:#f8fafc;font-family:monospace;font-size:14px;border:1px solid rgba(255,255,255,0.2);border-radius:4px;pointer-events:none;';
  app.appendChild(overlay);

  let fps = 60;
  let lastTime = performance.now();

  if (__ENABLE_DEBUG_BRIDGE__) {
    attachDebugBridge(
      createDefaultDebugBridge({
        getScreen: () => 'phase0',
        getFps: () => fps,
        getPerfStats: () => ({
          fps,
          frameTimeMs: Number((1000 / Math.max(1, fps)).toFixed(2)),
          loadedChunks: 0,
          meshTriangles: renderer.info.render.triangles,
          drawCalls: renderer.info.render.calls,
        }),
      }),
    );
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const animate = (now: number): void => {
    const dt = Math.max(0.001, (now - lastTime) / 1000);
    lastTime = now;
    fps = Math.round(1 / dt);
    cube.rotation.y += dt * 0.75;
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
}

bootstrapPhase0();
