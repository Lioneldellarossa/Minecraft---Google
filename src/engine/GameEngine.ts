import * as THREE from 'three';
import { SoundEngine } from '../audio/SoundEngine';
import { BlockIds, getBlockByKey, getBlockDef, type MaterialGroup } from '../blocks/BlockRegistry';
import { DEFAULT_RENDER_DISTANCE, WORLD_HEIGHT } from '../core/constants';
import { worldToChunkCoord } from '../core/coords';
import {
  createInitialPlayerState,
  doesBlockIntersectPlayer,
  stepPlayerPhysics,
  type PlayerState,
} from '../physics/PlayerPhysics';
import { raycastVoxel, rayDirFromYawPitch, type BlockAccessor, type VoxelRaycastHit } from '../physics/VoxelRaycaster';
import { createAtlasTexture } from '../render/AtlasGenerator';
import { createChunkMaterialSet, type ChunkMaterialSet } from '../render/ChunkMaterial';
import { ChunkSceneRenderer } from '../render/ChunkSceneRenderer';
import { ParticleSystem } from '../render/ParticleSystem';
import { SelectionAndCrackOverlay } from '../render/SelectionAndCrackOverlay';
import { SkyRenderer } from '../render/SkyRenderer';
import { ChunkWorkerPool } from '../workers/ChunkWorkerPool';
import { getBiomeDef } from '../world/Biomes';
import { DAY_DURATION_SECONDS, evaluateSkyState, TICKS_PER_DAY, type SkyState } from '../world/SkyTime';
import { WorldStore } from '../world/WorldStore';
import { InputManager } from './InputManager';
import { VoxelWorldManager } from './VoxelWorldManager';

const MATERIAL_PARTICLE_COLORS: Record<MaterialGroup, number> = {
  none: 0xffffff,
  stone: 0x808084,
  wood: 0x9c7242,
  grass_dirt: 0x6f9e48,
  sand: 0xdcc88c,
  glass: 0xbfe7f5,
  water: 0x3b82f6,
  lava: 0xf97316,
  metal: 0xd4d4d8,
  wool: 0xf1f5f9,
  snow: 0xf8fafc,
  foliage: 0x4b943a,
};

export interface HotbarSlotItem {
  readonly blockKey: string;
  readonly label: string;
}

const DEFAULT_M3_HOTBAR: readonly HotbarSlotItem[] = [
  { blockKey: 'grass_block', label: 'Gras' },
  { blockKey: 'dirt', label: 'Erde' },
  { blockKey: 'cobblestone', label: 'Bruchstein' },
  { blockKey: 'oak_planks', label: 'Bretter' },
  { blockKey: 'oak_log', label: 'Stamm' },
  { blockKey: 'glass', label: 'Glas' },
  { blockKey: 'torch', label: 'Fackel' },
  { blockKey: 'oak_door', label: 'Tür' },
  { blockKey: 'crafting_table', label: 'Werkbank' },
];

export class GameEngine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly store: WorldStore;
  public readonly worldManager: VoxelWorldManager;
  public readonly materials: ChunkMaterialSet;
  public readonly player: PlayerState;
  public readonly input: InputManager;
  public readonly overlay: SelectionAndCrackOverlay;
  public readonly particles: ParticleSystem;
  public readonly skyRenderer: SkyRenderer;
  public readonly sound: SoundEngine;

  private readonly blockAccessor: BlockAccessor;
  private readonly hudEl: HTMLElement;
  private readonly hotbarEls: HTMLElement[] = [];
  private readonly modeBadgeEl: HTMLElement;
  private readonly skyColorObj = new THREE.Color(0x7bc2f5);
  private readonly fogColorObj = new THREE.Color(0x99d1fa);

  private selectedSlot = 0;
  private baseFov = 75;
  private worldTimeTicks = 6000;
  private currentSkyState: SkyState = evaluateSkyState(6000);
  private stepDistAccum = 0;
  private wasInWater = false;
  private currentTarget: VoxelRaycastHit | null = null;
  private breakTargetKey = '';
  private breakProgress = 0;
  private creativeBreakCooldown = 0;
  private hitParticleTimer = 0;
  private hasSpawnedOnSurface = false;
  private physicsAccumulator = 0;

  private fps = 60;
  private frameTimeMs = 16.6;
  private lastFrameMs = performance.now();
  private rafId = 0;

  public constructor(container: HTMLElement, seed = 1337) {
    container.innerHTML = '';
    container.style.cssText =
      'position:relative;width:100vw;height:100vh;overflow:hidden;margin:0;background:#87ceeb;user-select:none;';
    document.body.style.margin = '0';

    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.id = 'game-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x87ceeb);
    this.scene.background = skyColor;

    this.camera = new THREE.PerspectiveCamera(
      this.baseFov,
      window.innerWidth / window.innerHeight,
      0.1,
      180,
    );

    const atlas = createAtlasTexture();
    this.materials = createChunkMaterialSet(atlas);
    this.materials.setFog(skyColor, 80, 145);

    this.store = new WorldStore();
    this.blockAccessor = {
      getBlock: (wx, wy, wz) => this.store.getBlock(wx, wy, wz),
      getMeta: (wx, wy, wz) => this.store.getMeta(wx, wy, wz),
    };

    const workerPool = new ChunkWorkerPool();
    const chunkRenderer = new ChunkSceneRenderer(this.scene, this.materials);
    this.worldManager = new VoxelWorldManager(
      this.store,
      workerPool,
      chunkRenderer,
      seed,
      DEFAULT_RENDER_DISTANCE,
    );

    this.player = createInitialPlayerState(8.5, 90, 8.5);
    this.overlay = new SelectionAndCrackOverlay(this.scene);
    this.particles = new ParticleSystem(this.scene);
    this.skyRenderer = new SkyRenderer(this.scene);
    this.sound = new SoundEngine();
    this.input = new InputManager(this.renderer.domElement);

    this.renderer.domElement.addEventListener('click', () => {
      this.sound.unlock();
      this.input.requestPointerLock();
    });
    window.addEventListener('keydown', () => this.sound.unlock(), { once: true });

    this.input.onHotbarSelect(
      (idx) => {
        this.sound.playUiClick();
        this.selectHotbarSlot(idx);
      },
      (delta) => {
        this.sound.playUiClick();
        this.selectHotbarSlot((this.selectedSlot + delta + 9) % 9);
      },
    );

    // Build M3 HUD (Crosshair + Mode Badge + 9-Slot Hotbar)
    this.hudEl = document.createElement('div');
    this.hudEl.id = 'game-hud';
    this.hudEl.style.cssText =
      'position:absolute;inset:0;pointer-events:none;font-family:monospace;';

    const crosshair = document.createElement('div');
    crosshair.id = 'crosshair';
    crosshair.textContent = '+';
    crosshair.style.cssText =
      'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:rgba(255,255,255,0.92);font-size:22px;font-weight:bold;text-shadow:0 1px 2px rgba(0,0,0,0.85);';
    this.hudEl.appendChild(crosshair);

    this.modeBadgeEl = document.createElement('div');
    this.modeBadgeEl.id = 'hud-status';
    this.modeBadgeEl.style.cssText =
      'position:absolute;top:12px;left:12px;padding:6px 12px;background:rgba(15,23,42,0.75);color:#f8fafc;font-size:13px;border-radius:4px;';
    this.hudEl.appendChild(this.modeBadgeEl);

    const hotbar = document.createElement('div');
    hotbar.id = 'hotbar';
    hotbar.style.cssText =
      'position:absolute;bottom:16px;left:50%;transform:translateX(-50%);display:flex;gap:4px;padding:4px;background:rgba(15,23,42,0.78);border:2px solid rgba(255,255,255,0.22);border-radius:6px;';

    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('div');
      const item = DEFAULT_M3_HOTBAR[i];
      slot.style.cssText =
        'width:52px;height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;border:2px solid rgba(255,255,255,0.18);border-radius:4px;background:rgba(30,41,59,0.85);color:#e2e8f0;font-size:10px;text-align:center;';
      slot.innerHTML = `<span style="font-size:9px;opacity:0.7">${i + 1}</span><span style="margin-top:2px;line-height:1.1">${item?.label ?? ''}</span>`;
      hotbar.appendChild(slot);
      this.hotbarEls.push(slot);
    }
    this.hudEl.appendChild(hotbar);
    container.appendChild(this.hudEl);

    this.selectHotbarSlot(0);
    this.updateModeBadge();

    window.addEventListener('resize', this.handleResize);
    this.worldManager.updateAroundPlayer(this.player.position.x, this.player.position.z, 32);
  }

  public start(): void {
    this.lastFrameMs = performance.now();
    const loop = (now: number): void => {
      const dtMs = Math.max(1, now - this.lastFrameMs);
      this.lastFrameMs = now;
      this.frameTimeMs = dtMs;
      this.fps = Math.round(1000 / dtMs);

      this.tick(Math.min(0.1, dtMs / 1000), now);
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public stop(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
  }

  public selectHotbarSlot(index: number): void {
    this.selectedSlot = Math.max(0, Math.min(8, index));
    for (let i = 0; i < this.hotbarEls.length; i++) {
      const el = this.hotbarEls[i];
      if (!el) continue;
      el.style.borderColor = i === this.selectedSlot ? '#facc15' : 'rgba(255,255,255,0.18)';
      el.style.background =
        i === this.selectedSlot ? 'rgba(51,65,85,0.98)' : 'rgba(30,41,59,0.85)';
    }
  }

  public getSelectedSlot(): number {
    return this.selectedSlot;
  }

  public setGameMode(mode: 'survival' | 'creative'): void {
    this.player.gameMode = mode;
    if (mode !== 'creative') {
      this.player.isFlying = false;
    }
    this.updateModeBadge();
  }

  public setFov(fov: number): void {
    this.baseFov = Math.max(60, Math.min(110, fov));
  }

  public setTime(ticks: number): void {
    this.worldTimeTicks = Math.max(0, ticks);
    this.updateAtmosphere(0);
  }

  public getWorldTime(): SkyState {
    return this.currentSkyState;
  }

  public getTargetBlock(): VoxelRaycastHit | null {
    return this.currentTarget;
  }

  public getBiomeAt(x: number, z: number): string {
    return getBiomeDef(this.store.getBiome(x, z)).key;
  }

  public teleport(x: number, y: number, z: number): void {
    this.player.position.x = x;
    this.player.position.y = y;
    this.player.position.z = z;
    this.player.velocity.x = 0;
    this.player.velocity.y = 0;
    this.player.velocity.z = 0;
    this.hasSpawnedOnSurface = true;
    this.worldManager.updateAroundPlayer(x, z, 32);
    this.syncCamera();
  }

  public setLook(yaw: number, pitch: number): void {
    this.player.yaw = yaw;
    this.player.pitch = Math.max(-1.55, Math.min(1.55, pitch));
    this.syncCamera();
    this.updateTargetBlock();
  }

  public stepSimulation(dtSeconds: number): void {
    const step = 1 / 60;
    let remaining = Math.max(0, dtSeconds);
    let nowMs = performance.now();
    while (remaining > 1e-6) {
      const slice = Math.min(step, remaining);
      this.tick(slice, nowMs);
      remaining -= slice;
      nowMs += slice * 1000;
    }
  }

  private tick(dt: number, nowMs: number): void {
    // Look delta from Pointer Lock
    const look = this.input.consumeLookDelta();
    if (look.dx !== 0 || look.dy !== 0) {
      this.player.yaw -= look.dx;
      this.player.pitch = Math.max(-1.55, Math.min(1.55, this.player.pitch - look.dy));
    }

    this.worldManager.updateAroundPlayer(this.player.position.x, this.player.position.z, 12);

    const playerCx = worldToChunkCoord(this.player.position.x);
    const playerCz = worldToChunkCoord(this.player.position.z);
    const chunkLoaded = this.store.hasChunk(playerCx, playerCz);

    if (chunkLoaded && !this.hasSpawnedOnSurface) {
      const sx = Math.floor(this.player.position.x);
      const sz = Math.floor(this.player.position.z);
      for (let y = WORLD_HEIGHT - 2; y >= 1; y--) {
        const id = this.store.getBlock(sx, y, sz);
        if (id !== BlockIds.AIR && getBlockDef(id).solid) {
          this.player.position.y = y + 1.01;
          this.player.onGround = true;
          break;
        }
      }
      this.hasSpawnedOnSurface = true;
    }

    if (chunkLoaded) {
      this.physicsAccumulator += dt;
      const fixedDt = 1 / 60;
      while (this.physicsAccumulator >= fixedDt) {
        const prevX = this.player.position.x;
        const prevZ = this.player.position.z;
        const pInput = this.input.readPlayerInput();
        stepPlayerPhysics(this.player, pInput, this.blockAccessor, fixedDt, nowMs);
        this.updateFootstepAudio(prevX, prevZ);
        this.physicsAccumulator -= fixedDt;
      }
    }

    // Advance world day/night cycle
    this.worldTimeTicks += (TICKS_PER_DAY / DAY_DURATION_SECONDS) * dt;
    this.updateAtmosphere(dt);

    // Smooth sprint FOV kick
    const targetFov = this.baseFov + (this.player.isSprinting ? 8 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 12);
      this.camera.updateProjectionMatrix();
    }

    this.syncCamera();
    this.updateTargetBlock();
    this.handleBlockInteractions(dt);
    this.particles.update(dt);
  }

  private syncCamera(): void {
    this.camera.position.set(
      this.player.position.x,
      this.player.position.y + this.player.eyeHeight,
      this.player.position.z,
    );
    this.camera.rotation.set(this.player.pitch, this.player.yaw, 0, 'YXZ');
  }

  private updateTargetBlock(): void {
    const dir = rayDirFromYawPitch(this.player.yaw, this.player.pitch);
    this.currentTarget = raycastVoxel(
      this.blockAccessor,
      this.player.position.x,
      this.player.position.y + this.player.eyeHeight,
      this.player.position.z,
      dir.x,
      dir.y,
      dir.z,
      5.0,
    );
  }

  private handleBlockInteractions(dt: number): void {
    if (this.creativeBreakCooldown > 0) {
      this.creativeBreakCooldown = Math.max(0, this.creativeBreakCooldown - dt);
    }

    const hit = this.currentTarget;

    // Left Mouse = Break Block
    if (hit && this.input.isLeftMouseDown()) {
      const targetKey = `${hit.bx},${hit.by},${hit.bz}`;
      if (targetKey !== this.breakTargetKey) {
        this.breakTargetKey = targetKey;
        this.breakProgress = 0;
      }

      const def = getBlockDef(hit.blockId);
      if (this.player.gameMode === 'creative') {
        if (this.creativeBreakCooldown <= 0) {
          this.breakBlockAt(hit.bx, hit.by, hit.bz, hit.blockId);
          this.creativeBreakCooldown = 0.18;
          this.breakProgress = 0;
        }
      } else if (def.hardness >= 0) {
        const breakTime = def.hardness === 0 ? 0.05 : Math.max(0.2, def.hardness * 1.15);
        this.breakProgress += dt / breakTime;
        this.hitParticleTimer += dt;
        if (this.hitParticleTimer >= 0.12) {
          this.hitParticleTimer = 0;
          this.particles.spawnBurst(
            hit.bx + 0.5 + hit.nx * 0.55,
            hit.by + 0.5 + hit.ny * 0.55,
            hit.bz + 0.5 + hit.nz * 0.55,
            MATERIAL_PARTICLE_COLORS[def.materialGroup],
            6,
            2.4,
          );
        }
        if (this.breakProgress >= 1) {
          this.breakBlockAt(hit.bx, hit.by, hit.bz, hit.blockId);
          this.breakProgress = 0;
          this.breakTargetKey = '';
        }
      }
    } else {
      this.breakProgress = 0;
      this.breakTargetKey = '';
    }

    // Right Mouse = Interact or Place Block
    if (this.input.consumeRightClick() && hit) {
      const targetDef = getBlockDef(hit.blockId);
      if (targetDef.interactive && !this.player.isSneaking) {
        if (hit.blockId === BlockIds.OAK_DOOR) {
          this.toggleDoor(hit.bx, hit.by, hit.bz);
        }
      } else {
        this.placeSelectedBlock(hit);
      }
    }

    const refreshed = this.currentTarget;
    this.overlay.update(
      refreshed ? refreshed.bx : null,
      refreshed ? refreshed.by : null,
      refreshed ? refreshed.bz : null,
      this.breakProgress,
    );
  }

  private breakBlockAt(bx: number, by: number, bz: number, id: number): void {
    const def = getBlockDef(id);
    if (id === BlockIds.OAK_DOOR) {
      const meta = this.store.getMeta(bx, by, bz);
      const isUpper = (meta & 0x08) !== 0;
      this.worldManager.setBlockAndRelight(bx, by, bz, BlockIds.AIR, 0);
      const partnerY = isUpper ? by - 1 : by + 1;
      if (this.store.getBlock(bx, partnerY, bz) === BlockIds.OAK_DOOR) {
        this.worldManager.setBlockAndRelight(bx, partnerY, bz, BlockIds.AIR, 0);
      }
    } else {
      this.worldManager.setBlockAndRelight(bx, by, bz, BlockIds.AIR, 0);
    }

    this.sound.playBreak(def.materialGroup);
    this.particles.spawnBurst(
      bx + 0.5,
      by + 0.5,
      bz + 0.5,
      MATERIAL_PARTICLE_COLORS[def.materialGroup],
      16,
      3.5,
    );
    this.updateTargetBlock();
  }

  private toggleDoor(bx: number, by: number, bz: number): void {
    const meta = this.store.getMeta(bx, by, bz);
    const nextOpen = (meta ^ 0x04) & 0xff;
    this.store.setMeta(bx, by, bz, nextOpen);
    const isUpper = (meta & 0x08) !== 0;
    const partnerY = isUpper ? by - 1 : by + 1;
    if (this.store.getBlock(bx, partnerY, bz) === BlockIds.OAK_DOOR) {
      const pMeta = this.store.getMeta(bx, partnerY, bz);
      this.store.setMeta(bx, partnerY, bz, (pMeta & ~0x04) | (nextOpen & 0x04));
    }
    this.sound.playDoor();
  }

  private placeSelectedBlock(hit: VoxelRaycastHit): void {
    const slot = DEFAULT_M3_HOTBAR[this.selectedSlot];
    if (!slot) return;
    const def = getBlockByKey(slot.blockKey);
    if (!def) return;

    const px = hit.bx + hit.nx;
    const py = hit.by + hit.ny;
    const pz = hit.bz + hit.nz;
    if (py < 0 || py >= WORLD_HEIGHT) return;

    const existing = this.store.getBlock(px, py, pz);
    if (!getBlockDef(existing).replaceable) return;

    if (
      def.solid &&
      doesBlockIntersectPlayer(
        this.player.position.x,
        this.player.position.y,
        this.player.position.z,
        px,
        py,
        pz,
      )
    ) {
      return;
    }

    if (def.id === BlockIds.OAK_DOOR) {
      if (py + 1 >= WORLD_HEIGHT) return;
      const above = this.store.getBlock(px, py + 1, pz);
      if (!getBlockDef(above).replaceable) return;
      const facing = this.playerFacingDir();
      this.worldManager.setBlockAndRelight(px, py, pz, BlockIds.OAK_DOOR, facing);
      this.worldManager.setBlockAndRelight(px, py + 1, pz, BlockIds.OAK_DOOR, facing | 0x08);
      this.sound.playPlace(def.materialGroup);
      this.updateTargetBlock();
      return;
    }

    let meta = 0;
    if (def.id === BlockIds.TORCH) {
      if (hit.nx === 1) meta = 2;
      else if (hit.nx === -1) meta = 1;
      else if (hit.nz === 1) meta = 4;
      else if (hit.nz === -1) meta = 3;
      else meta = 0;
    } else if (def.id === BlockIds.FURNACE || def.id === BlockIds.CHEST || def.id === BlockIds.LADDER || def.id === BlockIds.OAK_STAIRS) {
      meta = this.playerFacingDir();
    }

    this.worldManager.setBlockAndRelight(px, py, pz, def.id, meta);
    this.sound.playPlace(def.materialGroup);
    this.updateTargetBlock();
  }

  private updateFootstepAudio(prevX: number, prevZ: number): void {
    if (this.player.inWater && !this.wasInWater) {
      this.sound.playBreak('water');
    }
    this.wasInWater = this.player.inWater;

    if (!this.player.onGround || this.player.isSneaking || this.player.isFlying) return;
    const moved = Math.hypot(this.player.position.x - prevX, this.player.position.z - prevZ);
    this.stepDistAccum += moved;
    if (this.stepDistAccum >= 1.85) {
      this.stepDistAccum = 0;
      const belowId = this.store.getBlock(
        Math.floor(this.player.position.x),
        Math.floor(this.player.position.y - 0.1),
        Math.floor(this.player.position.z),
      );
      const group = getBlockDef(belowId).materialGroup;
      this.sound.playStep(group);
    }
  }

  private updateAtmosphere(dt: number): void {
    const sky = evaluateSkyState(this.worldTimeTicks);
    this.currentSkyState = sky;
    this.skyColorObj.setHex(sky.skyHex);
    this.fogColorObj.setHex(this.player.headInWater ? 0x164a94 : sky.fogHex);

    this.scene.background = this.player.headInWater ? this.fogColorObj : this.skyColorObj;
    const rdBlocks = this.worldManager.getRenderDistance() * 16;
    const fogNear = this.player.headInWater ? 4 : Math.max(48, rdBlocks * 0.56);
    const fogFar = this.player.headInWater ? 34 : Math.max(96, rdBlocks * 0.96);

    this.materials.setSunIntensity(sky.sunIntensity);
    this.materials.setFog(this.fogColorObj, fogNear, fogFar);
    this.materials.setUnderwater(this.player.headInWater);
    this.skyRenderer.update(this.player.position.x, this.player.position.z, sky, dt);
  }

  private playerFacingDir(): number {
    const norm = ((this.player.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    if (norm < Math.PI * 0.25 || norm >= Math.PI * 1.75) return 0; // +Z facing player
    if (norm < Math.PI * 0.75) return 2; // +X
    if (norm < Math.PI * 1.25) return 1; // -Z
    return 3; // -X
  }

  private updateModeBadge(): void {
    const modeName = this.player.gameMode === 'creative' ? 'Kreativ' : 'Überleben';
    this.modeBadgeEl.textContent = `VoxelCraft — Modus: ${modeName} | Klick: Maus sperren | WASD / Leertaste / Shift`;
  }

  public getPerfStats(): {
    readonly fps: number;
    readonly frameTimeMs: number;
    readonly loadedChunks: number;
    readonly meshTriangles: number;
    readonly drawCalls: number;
  } {
    return {
      fps: this.fps,
      frameTimeMs: Number(this.frameTimeMs.toFixed(2)),
      loadedChunks: this.store.getChunkCount(),
      meshTriangles: this.renderer.info.render.triangles,
      drawCalls: this.renderer.info.render.calls,
    };
  }

  private readonly handleResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  public dispose(): void {
    this.stop();
    this.overlay.dispose();
    this.particles.dispose();
    this.skyRenderer.dispose();
    this.worldManager.dispose();
    this.materials.dispose();
    this.renderer.dispose();
  }
}
