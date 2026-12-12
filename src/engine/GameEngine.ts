import * as THREE from 'three';
import { SoundEngine } from '../audio/SoundEngine';
import { BlockIds, getBlockDef, type MaterialGroup } from '../blocks/BlockRegistry';
import { WORLD_HEIGHT } from '../core/constants';
import { worldToChunkCoord } from '../core/coords';
import { ChestManager } from '../gameplay/ChestManager';
import { DroppedItemManager } from '../gameplay/DroppedItemManager';
import { FurnaceManager } from '../gameplay/FurnaceManager';
import { createItemStack, Inventory } from '../gameplay/Inventory';
import {
  canHarvestBlock,
  computeBreakDurationSeconds,
  getItemDef,
} from '../gameplay/ItemRegistry';
import { MobManager } from '../gameplay/MobSystem';
import {
  applyPlayerDamage,
  createSurvivalState,
  respawnSurvivalState,
  stepPlayerSurvival,
  tryEatFood,
  type SurvivalState,
} from '../gameplay/PlayerSurvival';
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
import { DroppedItemRenderer } from '../render/DroppedItemRenderer';
import { MobRenderer } from '../render/MobRenderer';
import { ParticleSystem } from '../render/ParticleSystem';
import { SelectionAndCrackOverlay } from '../render/SelectionAndCrackOverlay';
import { SkyRenderer } from '../render/SkyRenderer';
import type { SavedWorldPayload } from '../storage/WorldStorage';
import { F3DebugOverlay } from '../ui/F3DebugOverlay';
import { InventoryScreen, renderSlotContent } from '../ui/InventoryScreen';
import { PauseSettingsScreen } from '../ui/PauseSettingsScreen';
import { DeathScreen, VitalsHud } from '../ui/VitalsHud';
import { ChunkWorkerPool } from '../workers/ChunkWorkerPool';
import { getBiomeDef } from '../world/Biomes';
import { FluidSimulator } from '../world/FluidSimulator';
import { DAY_DURATION_SECONDS, evaluateSkyState, TICKS_PER_DAY, type SkyState } from '../world/SkyTime';
import { updateLightOnBlockChange } from '../lighting/VoxelLighting';
import { WorldStore } from '../world/WorldStore';
import { InputManager } from './InputManager';
import type { GameSettings } from './Settings';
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

export interface GameLaunchConfig {
  readonly worldId: string;
  readonly worldName: string;
  readonly seed: number;
  readonly gameMode: 'survival' | 'creative';
  readonly keepInventory: boolean;
  readonly createdAt: number;
  readonly savedPayload?: SavedWorldPayload | undefined;
  readonly settings: GameSettings;
  readonly onSaveWorld: (payload: SavedWorldPayload) => Promise<void>;
  readonly onSettingsChanged: (next: GameSettings) => void;
  readonly onQuitToMenu: () => void;
}

export class GameEngine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly store: WorldStore;
  public readonly worldManager: VoxelWorldManager;
  public readonly materials: ChunkMaterialSet;
  public readonly player: PlayerState;
  public readonly vitals: SurvivalState;
  public readonly inventory: Inventory;
  public readonly furnaces: FurnaceManager;
  public readonly chests: ChestManager;
  public readonly fluids: FluidSimulator;
  public readonly droppedItems: DroppedItemManager;
  public readonly mobs: MobManager;
  public readonly input: InputManager;
  public readonly overlay: SelectionAndCrackOverlay;
  public readonly particles: ParticleSystem;
  public readonly skyRenderer: SkyRenderer;
  public readonly droppedItemRenderer: DroppedItemRenderer;
  public readonly mobRenderer: MobRenderer;
  public readonly sound: SoundEngine;
  public readonly inventoryScreen: InventoryScreen;
  public readonly vitalsHud: VitalsHud;
  public readonly deathScreen: DeathScreen;
  public readonly f3Overlay: F3DebugOverlay;
  public readonly pauseScreen: PauseSettingsScreen;

  public keepInventory: boolean;
  public spawnPoint = { x: 8.5, y: 90, z: 8.5 };

  private readonly config: GameLaunchConfig;
  private readonly container: HTMLElement;
  private readonly blockAccessor: BlockAccessor;
  private readonly hudEl: HTMLElement;
  private readonly hotbarEls: HTMLElement[] = [];
  private readonly heldLabelEl: HTMLElement;
  private readonly modeBadgeEl: HTMLElement;
  private readonly skyColorObj = new THREE.Color(0x7bc2f5);
  private readonly fogColorObj = new THREE.Color(0x99d1fa);

  private settings: GameSettings;
  private baseFov: number;
  private worldTimeTicks = 6000;
  private simTimeSec = 0;
  private autoSaveTimer = 0;
  private currentSkyState: SkyState = evaluateSkyState(6000);
  private stepDistAccum = 0;
  private wasInWater = false;
  private currentTarget: VoxelRaycastHit | null = null;
  private breakTargetKey = '';
  private breakProgress = 0;
  private creativeBreakCooldown = 0;
  private meleeCooldown = 0;
  private hitParticleTimer = 0;
  private torchParticleTimer = 0;
  private hasSpawnedOnSurface = false;
  private physicsAccumulator = 0;
  private lastInventorySig = '';
  private deathHandled = false;

  private fps = 60;
  private frameTimeMs = 16.6;
  private lastFrameMs = performance.now();
  private rafId = 0;

  public constructor(container: HTMLElement, config: GameLaunchConfig) {
    this.container = container;
    this.config = config;
    this.settings = { ...config.settings };
    this.keepInventory = config.keepInventory;
    this.baseFov = this.settings.fov;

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
      240,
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
      config.seed,
      this.settings.renderDistance,
      config.savedPayload?.chunkDeltas ?? [],
    );

    this.player = createInitialPlayerState(8.5, 90, 8.5);
    this.vitals = createSurvivalState();
    this.inventory = new Inventory(config.savedPayload?.player.inventory);
    this.furnaces = new FurnaceManager();
    this.chests = new ChestManager();
    this.fluids = new FluidSimulator();
    this.droppedItems = new DroppedItemManager();
    this.mobs = new MobManager();

    // Restore saved player, entities, time if loading an existing world
    if (config.savedPayload) {
      const sp = config.savedPayload.player;
      this.player.position.x = sp.position.x;
      this.player.position.y = sp.position.y;
      this.player.position.z = sp.position.z;
      this.player.yaw = sp.yaw;
      this.player.pitch = sp.pitch;
      this.player.gameMode = sp.gameMode;
      this.vitals.health = sp.health;
      this.vitals.hunger = sp.hunger;
      this.vitals.saturation = sp.saturation;
      this.vitals.oxygen = sp.oxygen;
      this.worldTimeTicks = config.savedPayload.meta.worldTimeTicks;
      this.furnaces.loadAll(config.savedPayload.furnaces);
      this.chests.loadAll(config.savedPayload.chests);
      this.droppedItems.loadAll(config.savedPayload.droppedItems);
      this.hasSpawnedOnSurface = true;
    } else {
      this.player.gameMode = config.gameMode;
    }

    this.overlay = new SelectionAndCrackOverlay(this.scene);
    this.particles = new ParticleSystem(this.scene);
    this.skyRenderer = new SkyRenderer(this.scene);
    this.droppedItemRenderer = new DroppedItemRenderer(this.scene, atlas);
    this.mobRenderer = new MobRenderer(this.scene);
    this.sound = new SoundEngine();
    this.input = new InputManager(this.renderer.domElement);

    this.inventoryScreen = new InventoryScreen(
      container,
      this.inventory,
      () => this.sound.playUiClick(),
      () => {
        this.refreshHotbarUi(true);
      },
    );
    this.vitalsHud = new VitalsHud(container);
    this.deathScreen = new DeathScreen(
      container,
      () => this.respawn(),
      () => {
        void this.saveWorld().then(() => this.config.onQuitToMenu());
      },
    );
    this.f3Overlay = new F3DebugOverlay(container);
    this.pauseScreen = new PauseSettingsScreen(container, this.settings, {
      onResume: () => {
        this.input.requestPointerLock();
      },
      onSaveManual: () => this.saveWorld(),
      onSettingsChanged: (next) => this.applySettings(next),
      onSaveAndQuit: async () => {
        await this.saveWorld();
        this.config.onQuitToMenu();
      },
    });

    this.renderer.domElement.addEventListener('click', () => {
      this.sound.unlock();
      if (!this.inventoryScreen.isOpen() && !this.pauseScreen.isOpen()) {
        this.input.requestPointerLock();
      }
    });
    window.addEventListener('keydown', this.handleGlobalKeys);

    this.input.onHotbarSelect(
      (idx) => {
        if (this.inventoryScreen.isOpen() || this.pauseScreen.isOpen()) return;
        this.sound.playUiClick();
        this.selectHotbarSlot(idx);
      },
      (delta) => {
        if (this.inventoryScreen.isOpen() || this.pauseScreen.isOpen()) return;
        this.sound.playUiClick();
        this.selectHotbarSlot((this.inventory.selectedSlot + delta + 9) % 9);
      },
    );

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

    this.heldLabelEl = document.createElement('div');
    this.heldLabelEl.id = 'held-item-label';
    this.heldLabelEl.style.cssText =
      'position:absolute;bottom:106px;left:50%;transform:translateX(-50%);padding:3px 10px;background:rgba(15,23,42,0.72);color:#f8fafc;font-size:12px;border-radius:4px;white-space:nowrap;';
    this.hudEl.appendChild(this.heldLabelEl);

    const hotbar = document.createElement('div');
    hotbar.id = 'hotbar';
    hotbar.style.cssText =
      'position:absolute;bottom:16px;left:50%;transform:translateX(-50%);display:flex;gap:4px;padding:4px;background:rgba(15,23,42,0.82);border:2px solid rgba(255,255,255,0.22);border-radius:6px;';

    for (let i = 0; i < 9; i++) {
      const slot = document.createElement('div');
      slot.style.cssText =
        'position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;border:2px solid rgba(255,255,255,0.18);border-radius:4px;background:rgba(15,23,42,0.88);';
      hotbar.appendChild(slot);
      this.hotbarEls.push(slot);
    }
    this.hudEl.appendChild(hotbar);
    container.appendChild(this.hudEl);

    this.applySettings(this.settings);
    this.setGameMode(this.player.gameMode);
    this.selectHotbarSlot(this.inventory.selectedSlot);
    this.refreshHotbarUi(true);
    this.updateModeBadge();

    window.addEventListener('resize', this.handleResize);
    this.worldManager.updateAroundPlayer(this.player.position.x, this.player.position.z, 32);
  }

  private readonly handleGlobalKeys = (e: KeyboardEvent): void => {
    this.sound.unlock();
    if (e.code === 'F3') {
      e.preventDefault();
      this.f3Overlay.toggle();
      return;
    }
    if (e.code === 'KeyE') {
      e.preventDefault();
      if (this.pauseScreen.isOpen() || this.vitals.dead) return;
      if (this.inventoryScreen.isOpen()) {
        this.inventoryScreen.close();
      } else {
        this.input.clearKeys();
        if (document.pointerLockElement) document.exitPointerLock();
        this.inventoryScreen.open('inventory');
      }
      this.sound.playUiClick();
    } else if (e.code === 'Escape') {
      if (this.inventoryScreen.isOpen()) {
        this.inventoryScreen.close();
        this.sound.playUiClick();
      } else if (!this.vitals.dead) {
        this.input.clearKeys();
        if (this.pauseScreen.isOpen()) {
          this.pauseScreen.close();
        } else {
          if (document.pointerLockElement) document.exitPointerLock();
          this.pauseScreen.open(this.settings);
        }
        this.sound.playUiClick();
      }
    } else if (e.code === 'KeyQ' && !this.inventoryScreen.isOpen() && !this.pauseScreen.isOpen()) {
      this.dropHeldItem();
    }
  };

  public applySettings(next: GameSettings): void {
    this.settings = { ...next };
    this.baseFov = next.fov;
    this.worldManager.setRenderDistance(next.renderDistance);
    this.worldManager.setAoEnabled(next.aoEnabled);
    this.input.setSensitivity(next.mouseSensitivity);
    this.sound.setMasterVolume(next.masterVolume);
    this.skyRenderer.setCloudsEnabled(next.cloudsEnabled);
    this.keepInventory = next.keepInventory;
    this.config.onSettingsChanged(this.settings);
  }

  public exportSavePayload(): SavedWorldPayload {
    return {
      meta: {
        id: this.config.worldId,
        name: this.config.worldName,
        seed: this.config.seed,
        gameMode: this.player.gameMode,
        keepInventory: this.keepInventory,
        worldTimeTicks: Math.round(this.worldTimeTicks),
        createdAt: this.config.createdAt,
        lastPlayedAt: Date.now(),
      },
      player: {
        position: { ...this.player.position },
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        health: this.vitals.health,
        hunger: this.vitals.hunger,
        saturation: this.vitals.saturation,
        oxygen: this.vitals.oxygen,
        gameMode: this.player.gameMode,
        inventory: this.inventory.serialize(),
      },
      furnaces: this.furnaces.getAll(),
      chests: this.chests.getAll(),
      droppedItems: this.droppedItems.getItems().map((d) => ({
        x: d.x,
        y: d.y,
        z: d.z,
        stack: d.stack,
      })),
      chunkDeltas: this.worldManager.collectAllDeltas(),
    };
  }

  public async saveWorld(): Promise<void> {
    await this.config.onSaveWorld(this.exportSavePayload());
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
    window.removeEventListener('keydown', this.handleGlobalKeys);
  }

  public selectHotbarSlot(index: number): void {
    this.inventory.selectedSlot = Math.max(0, Math.min(8, index));
    this.refreshHotbarUi(true);
  }

  public getSelectedSlot(): number {
    return this.inventory.selectedSlot;
  }

  public giveItem(itemId: string, count = 1): void {
    this.inventory.addItem(itemId, count);
    this.refreshHotbarUi(true);
  }

  public dropHeldItem(): void {
    const held = this.inventory.getSelectedStack();
    if (!held) return;
    const dropOne = createItemStack(held.itemId, 1);
    if (held.durability !== undefined) {
      dropOne.durability = held.durability;
      dropOne.maxDurability = held.maxDurability;
    }
    this.inventory.consumeSelected(1);
    const dir = rayDirFromYawPitch(this.player.yaw, this.player.pitch);
    this.droppedItems.spawn(
      this.player.position.x + dir.x * 0.9,
      this.player.position.y + 1.2,
      this.player.position.z + dir.z * 0.9,
      dropOne,
      dir.x * 4.5,
      2.2,
      dir.z * 4.5,
      0.8,
    );
    this.refreshHotbarUi(true);
  }

  public respawn(): void {
    respawnSurvivalState(this.vitals);
    this.deathHandled = false;
    this.deathScreen.hide();
    this.teleport(this.spawnPoint.x, this.spawnPoint.y, this.spawnPoint.z);
    this.vitalsHud.update(this.vitals, this.player.gameMode);
    this.refreshHotbarUi(true);
  }

  public setGameMode(mode: 'survival' | 'creative'): void {
    this.player.gameMode = mode;
    if (mode !== 'creative') {
      this.player.isFlying = false;
    } else if (!this.config.savedPayload && this.inventory.hotbar.every((s) => s === null)) {
      const kit = ['grass_block', 'cobblestone', 'oak_planks', 'oak_log', 'glass', 'torch', 'crafting_table', 'furnace', 'diamond_pickaxe'];
      for (const k of kit) this.inventory.addItem(k, k === 'diamond_pickaxe' ? 1 : 64);
    }
    this.vitalsHud.update(this.vitals, this.player.gameMode);
    this.refreshHotbarUi(true);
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
    this.simTimeSec += dt;
    const paused = this.pauseScreen.isOpen();
    const modalOpen = this.inventoryScreen.isOpen() || paused;

    if (!modalOpen) {
      const look = this.input.consumeLookDelta();
      if (look.dx !== 0 || look.dy !== 0) {
        this.player.yaw -= look.dx;
        this.player.pitch = Math.max(-1.55, Math.min(1.55, this.player.pitch - look.dy));
      }
    } else {
      this.input.consumeLookDelta();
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
          this.spawnPoint = { x: this.player.position.x, y: y + 1.01, z: this.player.position.z };
          this.player.onGround = true;
          break;
        }
      }
      this.hasSpawnedOnSurface = true;
    }

    if (chunkLoaded && !modalOpen && !this.vitals.dead) {
      this.physicsAccumulator += dt;
      const fixedDt = 1 / 60;
      while (this.physicsAccumulator >= fixedDt) {
        const prevX = this.player.position.x;
        const prevZ = this.player.position.z;
        const pInput = this.input.readPlayerInput();
        const physRes = stepPlayerPhysics(this.player, pInput, this.blockAccessor, fixedDt, nowMs);
        const survRes = stepPlayerSurvival(this.vitals, {
          dt: fixedDt,
          gameMode: this.player.gameMode,
          headInWater: this.player.headInWater,
          isSprinting: this.player.isSprinting,
          landedFallDistance: physRes.landedFallDistance,
          armorDefense: this.inventory.getTotalArmorDefense(),
        });
        if (survRes.damageTaken > 0) {
          this.sound.playHurt();
        }
        this.updateFootstepAudio(prevX, prevZ);
        this.physicsAccumulator -= fixedDt;
      }
    }

    if (chunkLoaded && !paused) {
      const mobRes = this.mobs.update(dt, this.store, {
        playerX: this.player.position.x,
        playerY: this.player.position.y,
        playerZ: this.player.position.z,
        sunIntensity: this.currentSkyState.sunIntensity,
        playerAlive: !this.vitals.dead && this.player.gameMode === 'survival',
      });
      if (mobRes.playerDamage > 0 && this.player.gameMode === 'survival') {
        applyPlayerDamage(
          this.vitals,
          mobRes.playerDamage,
          this.inventory.getTotalArmorDefense(),
          mobRes.damageCause,
        );
        this.inventory.damageArmor(1);
        this.sound.playHurt();
      }
      if (mobRes.bowFired) {
        this.sound.playBow();
      }
      for (const exp of mobRes.explosions) {
        this.sound.playExplosion();
        for (const ab of exp.affectedBlocks) {
          updateLightOnBlockChange(this.store, ab.x, ab.y, ab.z, ab.prevId, BlockIds.AIR);
        }
        this.particles.spawnBurst(exp.x, exp.y, exp.z, 0xd4d4d8, 28, 7.2, 6, 1.8);
        this.particles.spawnBurst(exp.x, exp.y, exp.z, 0xf97316, 16, 5.5, 4, 1.4);
        for (const drop of exp.droppedLoot) {
          this.droppedItems.spawn(drop.x, drop.y, drop.z, drop.stack);
        }
      }
      this.mobRenderer.sync(
        this.mobs.getMobs(),
        this.mobs.getArrows(),
        this.currentSkyState.sunIntensity,
      );
    }

    if (this.vitals.dead && !this.deathHandled) {
      this.deathHandled = true;
      this.input.clearKeys();
      if (document.pointerLockElement) document.exitPointerLock();
      if (this.inventoryScreen.isOpen()) this.inventoryScreen.close();
      if (!this.keepInventory) {
        const dropped = this.inventory.drainAllItems();
        for (const s of dropped) {
          this.droppedItems.spawn(
            this.player.position.x,
            this.player.position.y + 0.5,
            this.player.position.z,
            s,
            (Math.random() - 0.5) * 3,
            3.5,
            (Math.random() - 0.5) * 3,
            1.0,
          );
        }
      }
      this.deathScreen.show(this.vitals.lastDamageCause);
    }
    this.vitalsHud.update(this.vitals, this.player.gameMode);

    if (!paused) {
      const litChanges = this.furnaces.tick(dt);
      for (const c of litChanges) {
        const cur = this.store.getBlock(c.x, c.y, c.z);
        if (cur === BlockIds.FURNACE || cur === BlockIds.FURNACE_LIT) {
          const meta = this.store.getMeta(c.x, c.y, c.z);
          this.worldManager.setBlockAndRelight(
            c.x,
            c.y,
            c.z,
            c.lit ? BlockIds.FURNACE_LIT : BlockIds.FURNACE,
            meta,
          );
        }
      }
      this.inventoryScreen.refreshDynamicProgress();

      const picked = this.droppedItems.update(
        dt,
        this.blockAccessor,
        this.player.position.x,
        this.player.position.y,
        this.player.position.z,
        this.inventory,
      );
      if (picked > 0) {
        this.sound.playPickup();
        this.refreshHotbarUi(false);
      }
      this.droppedItemRenderer.sync(this.droppedItems.getItems(), this.simTimeSec);

      if (chunkLoaded) {
        const steamEvents = this.fluids.tick(dt, this.store);
        for (const s of steamEvents) {
          this.sound.playBreak('water');
          this.particles.spawnBurst(s.x, s.y + 0.5, s.z, 0xe2e8f0, 10, 2.5, 2, 1.2);
        }

        this.torchParticleTimer += dt;
        if (this.torchParticleTimer >= 0.18) {
          this.torchParticleTimer = 0;
          this.emitNearbyTorchParticles();
        }
      }

      this.worldTimeTicks += (TICKS_PER_DAY / DAY_DURATION_SECONDS) * dt;
      this.autoSaveTimer += dt;
      if (this.autoSaveTimer >= 30) {
        this.autoSaveTimer = 0;
        void this.saveWorld();
      }
    }

    this.updateAtmosphere(dt);

    const targetFov = this.baseFov + (this.player.isSprinting ? 8 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 12);
      this.camera.updateProjectionMatrix();
    }

    this.syncCamera();
    this.updateTargetBlock();
    if (!modalOpen && !this.vitals.dead) {
      this.handleBlockInteractions(dt);
    } else {
      this.breakProgress = 0;
      this.overlay.update(null, null, null, 0);
    }
    this.particles.update(dt);
    this.refreshHotbarUi(false);

    if (this.f3Overlay.isVisible()) {
      const bx = Math.floor(this.player.position.x);
      const by = Math.floor(this.player.position.y);
      const bz = Math.floor(this.player.position.z);
      const biomeDef = getBiomeDef(this.store.getBiome(bx, bz));
      this.f3Overlay.update({
        fps: this.fps,
        frameTimeMs: this.frameTimeMs,
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        biomeName: `${biomeDef.displayName} (${biomeDef.key})`,
        skyLight: this.store.getSkyLight(bx, by, bz),
        blockLight: this.store.getBlockLight(bx, by, bz),
        loadedChunks: this.store.getChunkCount(),
        triangles: this.renderer.info.render.triangles,
        drawCalls: this.renderer.info.render.calls,
        geometries: this.renderer.info.memory.geometries,
        worldTicks: this.worldTimeTicks,
        dayCount: this.currentSkyState.dayCount,
        gameMode: this.player.gameMode,
      });
    }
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
    if (this.meleeCooldown > 0) {
      this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    }

    const hit = this.currentTarget;

    if (this.input.isLeftMouseDown() && this.meleeCooldown <= 0) {
      const dir = rayDirFromYawPitch(this.player.yaw, this.player.pitch);
      const mobHit = this.mobs.raycastHitMob(
        this.player.position.x,
        this.player.position.y + this.player.eyeHeight,
        this.player.position.z,
        dir.x,
        dir.y,
        dir.z,
        4.2,
      );
      if (mobHit && (!hit || mobHit.distance <= hit.distance)) {
        const res = this.mobs.damageMob(
          mobHit.mob.id,
          this.inventory.getAttackDamage(),
          dir.x,
          dir.z,
        );
        if (res.hit) {
          this.meleeCooldown = 0.35;
          this.sound.playHurt();
          this.particles.spawnBurst(mobHit.mob.x, mobHit.mob.y + 1, mobHit.mob.z, 0xef4444, 8, 2.5);
          if (this.player.gameMode === 'survival') {
            this.inventory.damageSelectedTool(1);
          }
          if (res.killed) {
            for (const d of res.drops) {
              this.droppedItems.spawn(mobHit.mob.x, mobHit.mob.y + 0.5, mobHit.mob.z, d);
            }
          }
          this.breakProgress = 0;
          this.overlay.update(null, null, null, 0);
          return;
        }
      }
    }

    if (hit && this.input.isLeftMouseDown()) {
      const targetKey = `${hit.bx},${hit.by},${hit.bz}`;
      if (targetKey !== this.breakTargetKey) {
        this.breakTargetKey = targetKey;
        this.breakProgress = 0;
      }

      const def = getBlockDef(hit.blockId);
      if (this.player.gameMode === 'creative') {
        if (this.creativeBreakCooldown <= 0) {
          this.breakBlockAt(hit.bx, hit.by, hit.bz, hit.blockId, false);
          this.creativeBreakCooldown = 0.18;
          this.breakProgress = 0;
        }
      } else if (def.hardness >= 0) {
        const held = this.inventory.getSelectedStack();
        const breakTime = computeBreakDurationSeconds(hit.blockId, held?.itemId);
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
          this.breakBlockAt(hit.bx, hit.by, hit.bz, hit.blockId, true);
          this.breakProgress = 0;
          this.breakTargetKey = '';
        }
      }
    } else {
      this.breakProgress = 0;
      this.breakTargetKey = '';
    }

    if (this.input.consumeRightClick()) {
      if (hit && getBlockDef(hit.blockId).interactive && !this.player.isSneaking) {
        if (hit.blockId === BlockIds.OAK_DOOR) {
          this.toggleDoor(hit.bx, hit.by, hit.bz);
        } else if (hit.blockId === BlockIds.CRAFTING_TABLE) {
          this.openModal('crafting_table');
        } else if (hit.blockId === BlockIds.FURNACE || hit.blockId === BlockIds.FURNACE_LIT) {
          const furnace = this.furnaces.getOrCreate(`${hit.bx},${hit.by},${hit.bz}`);
          this.openModal('furnace', { furnace });
        } else if (hit.blockId === BlockIds.CHEST) {
          const chest = this.chests.getOrCreate(`${hit.bx},${hit.by},${hit.bz}`);
          this.openModal('chest', { chest });
        }
      } else if (this.player.gameMode === 'survival' && tryEatFood(this.vitals, this.inventory)) {
        this.sound.playPickup();
        this.vitalsHud.update(this.vitals, this.player.gameMode);
        this.refreshHotbarUi(true);
      } else if (hit) {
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

  private openModal(
    mode: 'crafting_table' | 'furnace' | 'chest',
    opts?: {
      furnace?: ReturnType<FurnaceManager['getOrCreate']>;
      chest?: ReturnType<ChestManager['getOrCreate']>;
    },
  ): void {
    this.input.clearKeys();
    if (document.pointerLockElement) document.exitPointerLock();
    this.sound.playUiClick();
    this.inventoryScreen.open(mode, opts);
  }

  private breakBlockAt(
    bx: number,
    by: number,
    bz: number,
    id: number,
    dropLoot: boolean,
  ): void {
    const def = getBlockDef(id);
    const held = this.inventory.getSelectedStack();
    const shouldDrop = dropLoot && canHarvestBlock(id, held?.itemId);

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

    if (id === BlockIds.FURNACE || id === BlockIds.FURNACE_LIT) {
      const removed = this.furnaces.remove(`${bx},${by},${bz}`);
      if (removed) {
        for (const extra of [removed.input, removed.fuel, removed.output]) {
          if (extra) this.droppedItems.spawn(bx + 0.5, by + 0.4, bz + 0.5, extra);
        }
      }
    } else if (id === BlockIds.CHEST) {
      const removed = this.chests.remove(`${bx},${by},${bz}`);
      if (removed) {
        for (const slot of removed.slots) {
          if (slot) this.droppedItems.spawn(bx + 0.5, by + 0.4, bz + 0.5, slot);
        }
      }
    }

    this.checkTorchSupportNeighbors(bx, by, bz);
    this.fluids.scheduleAround(bx, by, bz, this.store);

    if (shouldDrop && def.dropItemKey) {
      if (id !== BlockIds.TALL_GRASS || Math.random() < 0.25) {
        this.droppedItems.spawn(
          bx + 0.5,
          by + 0.35,
          bz + 0.5,
          createItemStack(def.dropItemKey, def.dropCount),
          (Math.random() - 0.5) * 1.4,
          3.0,
          (Math.random() - 0.5) * 1.4,
        );
      }
    }

    if (dropLoot && def.hardness > 0 && held && getItemDef(held.itemId)?.maxDurability) {
      this.inventory.damageSelectedTool(1);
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
    this.refreshHotbarUi(true);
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
    const held = this.inventory.getSelectedStack();
    if (!held) return;
    const itemDef = getItemDef(held.itemId);
    if (!itemDef || itemDef.placeBlockId === null) return;
    const def = getBlockDef(itemDef.placeBlockId);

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
      if (this.player.gameMode !== 'creative') this.inventory.consumeSelected(1);
      this.sound.playPlace(def.materialGroup);
      this.refreshHotbarUi(true);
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
    } else if (def.id === BlockIds.LADDER) {
      if (hit.nz === -1) meta = 0;
      else if (hit.nz === 1) meta = 1;
      else if (hit.nx === -1) meta = 2;
      else if (hit.nx === 1) meta = 3;
      else meta = this.playerFacingDir();
    } else if (
      def.id === BlockIds.FURNACE ||
      def.id === BlockIds.CHEST ||
      def.id === BlockIds.OAK_STAIRS
    ) {
      meta = this.playerFacingDir();
    }

    this.worldManager.setBlockAndRelight(px, py, pz, def.id, meta);
    this.fluids.scheduleAround(px, py, pz, this.store);
    if (this.player.gameMode !== 'creative') this.inventory.consumeSelected(1);
    this.sound.playPlace(def.materialGroup);
    this.refreshHotbarUi(true);
    this.updateTargetBlock();
  }

  private refreshHotbarUi(force: boolean): void {
    const sig = `${this.inventory.selectedSlot}|${this.inventory.hotbar
      .map((s) => (s ? `${s.itemId}:${s.count}:${s.durability ?? ''}` : ''))
      .join(',')}`;
    if (!force && sig === this.lastInventorySig) return;
    this.lastInventorySig = sig;

    for (let i = 0; i < 9; i++) {
      const el = this.hotbarEls[i];
      if (!el) continue;
      const stack = this.inventory.hotbar[i] ?? null;
      renderSlotContent(el, stack);
      el.style.borderColor = i === this.inventory.selectedSlot ? '#facc15' : 'rgba(255,255,255,0.18)';
      el.style.background =
        i === this.inventory.selectedSlot ? 'rgba(51,65,85,0.96)' : 'rgba(15,23,42,0.88)';
    }

    const held = this.inventory.getSelectedStack();
    if (held) {
      this.heldLabelEl.style.display = 'block';
      this.heldLabelEl.textContent = getItemDef(held.itemId)?.displayName ?? held.itemId;
    } else {
      this.heldLabelEl.style.display = 'none';
    }
  }

  private updateFootstepAudio(prevX: number, prevZ: number): void {
    if (this.player.inWater && !this.wasInWater) {
      this.sound.playBreak('water');
      this.particles.spawnBurst(
        this.player.position.x,
        this.player.position.y + 0.6,
        this.player.position.z,
        0x60a5fa,
        12,
        3.2,
        16,
        0.9,
      );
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

  private checkTorchSupportNeighbors(bx: number, by: number, bz: number): void {
    const checks: readonly [number, number, number, number][] = [
      [bx, by + 1, bz, 0],
      [bx + 1, by, bz, 2],
      [bx - 1, by, bz, 1],
      [bx, by, bz + 1, 4],
      [bx, by, bz - 1, 3],
    ];
    for (const [tx, ty, tz, reqMeta] of checks) {
      if (this.store.getBlock(tx, ty, tz) === BlockIds.TORCH && (this.store.getMeta(tx, ty, tz) & 0x07) === reqMeta) {
        this.worldManager.setBlockAndRelight(tx, ty, tz, BlockIds.AIR, 0);
        this.droppedItems.spawn(tx + 0.5, ty + 0.3, tz + 0.5, createItemStack('torch', 1));
      }
    }
  }

  private emitNearbyTorchParticles(): void {
    const px = Math.floor(this.player.position.x);
    const py = Math.floor(this.player.position.y + 1);
    const pz = Math.floor(this.player.position.z);

    for (let dy = -3; dy <= 4; dy++) {
      for (let dz = -5; dz <= 5; dz++) {
        for (let dx = -5; dx <= 5; dx++) {
          const tx = px + dx;
          const ty = py + dy;
          const tz = pz + dz;
          if (this.store.getBlock(tx, ty, tz) !== BlockIds.TORCH) continue;
          const wall = this.store.getMeta(tx, ty, tz) & 0x07;
          const ox = wall === 1 ? 0.28 : wall === 2 ? -0.28 : 0;
          const oz = wall === 3 ? 0.28 : wall === 4 ? -0.28 : 0;
          const oy = wall === 0 ? 0.72 : 0.92;
          this.particles.spawnSingle({
            x: tx + 0.5 + ox + (Math.random() - 0.5) * 0.06,
            y: ty + oy,
            z: tz + 0.5 + oz + (Math.random() - 0.5) * 0.06,
            vx: (Math.random() - 0.5) * 0.25,
            vy: 0.9 + Math.random() * 0.5,
            vz: (Math.random() - 0.5) * 0.25,
            colorHex: Math.random() < 0.65 ? 0xfacc15 : 0x94a3b8,
            maxLife: 0.45,
            gravity: -0.4,
            scale: 0.55,
          });
        }
      }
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
    if (norm < Math.PI * 0.25 || norm >= Math.PI * 1.75) return 0;
    if (norm < Math.PI * 0.75) return 2;
    if (norm < Math.PI * 1.25) return 1;
    return 3;
  }

  private updateModeBadge(): void {
    const modeName = this.player.gameMode === 'creative' ? 'Kreativ' : 'Überleben';
    this.modeBadgeEl.textContent = `VoxelCraft — ${this.config.worldName} (${modeName}) | E: Inventar | F3: Debug | Esc: Pause`;
  }

  public getPerfStats(): {
    readonly fps: number;
    readonly frameTimeMs: number;
    readonly loadedChunks: number;
    readonly meshTriangles: number;
    readonly drawCalls: number;
    readonly geometries: number;
  } {
    return {
      fps: this.fps,
      frameTimeMs: Number(this.frameTimeMs.toFixed(2)),
      loadedChunks: this.store.getChunkCount(),
      meshTriangles: this.renderer.info.render.triangles,
      drawCalls: this.renderer.info.render.calls,
      geometries: this.renderer.info.memory.geometries,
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
    this.droppedItemRenderer.dispose();
    this.mobRenderer.dispose();
    this.worldManager.dispose();
    this.materials.dispose();
    this.renderer.dispose();
    this.container.innerHTML = '';
  }
}
