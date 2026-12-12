import * as THREE from 'three';
import { getBlockByKey, getBlockDef } from './blocks/BlockRegistry';
import { DEFAULT_RENDER_DISTANCE } from './core/constants';
import { attachDebugBridge, createDefaultDebugBridge } from './debug/DebugBridge';
import { VoxelWorldManager } from './engine/VoxelWorldManager';
import { createAtlasTexture } from './render/AtlasGenerator';
import { createChunkMaterialSet } from './render/ChunkMaterial';
import { ChunkSceneRenderer } from './render/ChunkSceneRenderer';
import { ChunkWorkerPool } from './workers/ChunkWorkerPool';
import { getBiomeDef } from './world/Biomes';
import { WorldStore } from './world/WorldStore';

function bootstrapM1(): void {
  const app = document.getElementById('app');
  if (!app) {
    throw new Error('Missing #app root element');
  }

  app.innerHTML = '';
  app.style.cssText = 'position:relative;width:100vw;height:100vh;overflow:hidden;margin:0;background:#87ceeb;';
  document.body.style.margin = '0';

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.id = 'game-canvas';
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color(0x87ceeb);
  scene.background = skyColor;

  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 180);
  const playerPos = { x: 8.5, y: 72, z: 16.5 };
  let yaw = 0;
  let pitch = -0.35;

  const applyCamera = (): void => {
    camera.position.set(playerPos.x, playerPos.y + 1.62, playerPos.z);
    const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
  };
  applyCamera();

  const atlas = createAtlasTexture();
  const materials = createChunkMaterialSet(atlas);
  materials.setFog(skyColor, 80, 145);

  const store = new WorldStore();
  const workerPool = new ChunkWorkerPool();
  const chunkRenderer = new ChunkSceneRenderer(scene, materials);
  const worldManager = new VoxelWorldManager(store, workerPool, chunkRenderer, 1337, DEFAULT_RENDER_DISTANCE);

  const hud = document.createElement('div');
  hud.id = 'm1-hud';
  hud.textContent = 'VoxelCraft — M2 Prozedurale Biome & Weltgenerierung';
  hud.style.cssText =
    'position:absolute;top:12px;left:12px;padding:6px 12px;background:rgba(15,23,42,0.75);color:#f8fafc;font-family:monospace;font-size:13px;border-radius:4px;pointer-events:none;';
  app.appendChild(hud);

  let fps = 60;
  let frameTimeMs = 16.6;
  let lastTime = performance.now();

  if (__ENABLE_DEBUG_BRIDGE__) {
    attachDebugBridge(
      createDefaultDebugBridge({
        getScreen: () => 'playing',
        getPlayerState: () => ({
          position: { ...playerPos },
          velocity: { x: 0, y: 0, z: 0 },
          yaw,
          pitch,
          onGround: false,
          inWater: false,
          isFlying: true,
          isSneaking: false,
          health: 20,
          hunger: 20,
          oxygen: 20,
          gameMode: 'creative',
        }),
        getCameraState: () => ({
          position: { x: playerPos.x, y: playerPos.y + 1.62, z: playerPos.z },
          yaw,
          pitch,
          fov: camera.fov,
        }),
        getFps: () => fps,
        getPerfStats: () => ({
          fps,
          frameTimeMs: Number(frameTimeMs.toFixed(2)),
          loadedChunks: store.getChunkCount(),
          meshTriangles: renderer.info.render.triangles,
          drawCalls: renderer.info.render.calls,
        }),
        getLoadedChunks: () =>
          Array.from(store.getAllChunks(), (c) => ({
            cx: c.cx,
            cz: c.cz,
            meshed: chunkRenderer.hasMeshedChunk(c.cx, c.cz) || !c.dirtyMask,
          })),
        getBlockAt: (x, y, z) => getBlockDef(store.getBlock(x, y, z)).key,
        getMetaAt: (x, y, z) => store.getMeta(x, y, z),
        getLightAt: (x, y, z) => ({
          sky: store.getSkyLight(x, y, z),
          block: store.getBlockLight(x, y, z),
        }),
        getBiomeAt: (x, z) => getBiomeDef(store.getBiome(x, z)).key,
        teleport: (x, y, z) => {
          playerPos.x = x;
          playerPos.y = y;
          playerPos.z = z;
          applyCamera();
          worldManager.updateAroundPlayer(playerPos.x, playerPos.z, 32);
        },
        setLook: (newYaw, newPitch) => {
          yaw = newYaw;
          pitch = newPitch;
          applyCamera();
        },
        setBlock: (x, y, z, blockKey, meta = 0) => {
          const def = getBlockByKey(blockKey);
          if (!def) return;
          store.setBlock(x, y, z, def.id);
          store.setMeta(x, y, z, meta);
        },
        waitForChunks: () => worldManager.waitUntilReady(playerPos.x, playerPos.z),
      }),
    );
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  worldManager.updateAroundPlayer(playerPos.x, playerPos.z, 32);

  const animate = (now: number): void => {
    const dtMs = Math.max(1, now - lastTime);
    lastTime = now;
    frameTimeMs = dtMs;
    fps = Math.round(1000 / dtMs);

    worldManager.updateAroundPlayer(playerPos.x, playerPos.z, 12);
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
}

bootstrapM1();
