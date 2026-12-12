import { getBlockByKey, getBlockDef } from './blocks/BlockRegistry';
import { attachDebugBridge, createDefaultDebugBridge } from './debug/DebugBridge';
import { GameEngine } from './engine/GameEngine';
import { loadSettings, saveSettings } from './engine/Settings';
import type { MobType } from './gameplay/MobSystem';
import { createWorldStorage, type SavedWorldPayload } from './storage/WorldStorage';
import { MainMenuScreen, type NewWorldFormOptions } from './ui/MainMenuScreen';

function bootstrap(): void {
  const app = document.getElementById('app');
  if (!app) {
    throw new Error('Missing #app root element');
  }

  app.innerHTML = '';
  app.style.cssText = 'position:relative;width:100vw;height:100vh;overflow:hidden;margin:0;background:#0f172a;';
  document.body.style.margin = '0';

  const gameContainer = document.createElement('div');
  gameContainer.id = 'game-container';
  gameContainer.style.cssText = 'position:absolute;inset:0;';
  app.appendChild(gameContainer);

  const storage = createWorldStorage();
  let settings = loadSettings();
  let activeEngine: GameEngine | null = null;
  let currentScreen: 'main_menu' | 'playing' = 'main_menu';

  const refreshMenu = async (): Promise<void> => {
    const worlds = await storage.listWorlds();
    menu.show(worlds);
  };

  const launchWorld = (opts: {
    worldId: string;
    name: string;
    seed: number;
    gameMode: 'survival' | 'creative';
    keepInventory: boolean;
    createdAt: number;
    savedPayload?: SavedWorldPayload;
  }): void => {
    if (activeEngine) {
      activeEngine.dispose();
      activeEngine = null;
    }
    menu.hide();
    currentScreen = 'playing';

    activeEngine = new GameEngine(gameContainer, {
      worldId: opts.worldId,
      worldName: opts.name,
      seed: opts.seed,
      gameMode: opts.gameMode,
      keepInventory: opts.keepInventory,
      createdAt: opts.createdAt,
      savedPayload: opts.savedPayload,
      settings,
      onSaveWorld: async (payload) => {
        await storage.saveWorld(payload);
      },
      onSettingsChanged: (next) => {
        settings = next;
        saveSettings(next);
      },
      onQuitToMenu: () => {
        if (activeEngine) {
          activeEngine.dispose();
          activeEngine = null;
        }
        if (document.pointerLockElement) document.exitPointerLock();
        currentScreen = 'main_menu';
        void refreshMenu();
      },
    });
    activeEngine.start();
  };

  const handleCreateWorld = async (form: NewWorldFormOptions): Promise<void> => {
    const worldId = `world_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const now = Date.now();
    launchWorld({
      worldId,
      name: form.name,
      seed: form.seed,
      gameMode: form.gameMode,
      keepInventory: form.keepInventory,
      createdAt: now,
    });
    if (activeEngine) {
      await activeEngine.saveWorld();
    }
  };

  const handleLoadWorld = async (worldId: string): Promise<void> => {
    const saved = await storage.loadWorld(worldId);
    if (!saved) return;
    launchWorld({
      worldId: saved.meta.id,
      name: saved.meta.name,
      seed: saved.meta.seed,
      gameMode: saved.meta.gameMode,
      keepInventory: saved.meta.keepInventory,
      createdAt: saved.meta.createdAt,
      savedPayload: saved,
    });
  };

  const menu = new MainMenuScreen(app, {
    onCreateWorld: (form) => {
      void handleCreateWorld(form);
    },
    onLoadWorld: (id) => {
      void handleLoadWorld(id);
    },
    onDeleteWorld: async (id) => {
      await storage.deleteWorld(id);
      await refreshMenu();
    },
  });

  void refreshMenu();

  if (__ENABLE_DEBUG_BRIDGE__) {
    const fallback = createDefaultDebugBridge();
    attachDebugBridge(
      createDefaultDebugBridge({
        getScreen: () => currentScreen,
        getPlayerState: () =>
          activeEngine
            ? {
                position: { ...activeEngine.player.position },
                velocity: { ...activeEngine.player.velocity },
                yaw: activeEngine.player.yaw,
                pitch: activeEngine.player.pitch,
                onGround: activeEngine.player.onGround,
                inWater: activeEngine.player.inWater,
                isFlying: activeEngine.player.isFlying,
                isSneaking: activeEngine.player.isSneaking,
                health: activeEngine.vitals.health,
                hunger: activeEngine.vitals.hunger,
                oxygen: activeEngine.vitals.oxygen,
                gameMode: activeEngine.player.gameMode,
              }
            : fallback.getPlayerState(),
        getCameraState: () =>
          activeEngine
            ? {
                position: {
                  x: activeEngine.player.position.x,
                  y: activeEngine.player.position.y + activeEngine.player.eyeHeight,
                  z: activeEngine.player.position.z,
                },
                yaw: activeEngine.player.yaw,
                pitch: activeEngine.player.pitch,
                fov: activeEngine.camera.fov,
              }
            : fallback.getCameraState(),
        getWorldTime: () => {
          if (!activeEngine) return fallback.getWorldTime();
          const sky = activeEngine.getWorldTime();
          return {
            ticks: Math.round(sky.ticks),
            dayCount: sky.dayCount,
            phase: sky.phase,
          };
        },
        getInventory: () => {
          if (!activeEngine) return fallback.getInventory();
          const ser = activeEngine.inventory.serialize();
          return {
            selectedSlot: ser.selectedSlot,
            hotbar: ser.hotbar,
            main: ser.main,
            armor: ser.armor,
          };
        },
        getFps: () => (activeEngine ? activeEngine.getPerfStats().fps : 60),
        getPerfStats: () =>
          activeEngine ? activeEngine.getPerfStats() : fallback.getPerfStats(),
        getLoadedChunks: () =>
          activeEngine
            ? Array.from(activeEngine.store.getAllChunks(), (c) => ({
                cx: c.cx,
                cz: c.cz,
                meshed: c.dirtyMask === 0,
              }))
            : [],
        getBlockAt: (x, y, z) =>
          activeEngine ? getBlockDef(activeEngine.store.getBlock(x, y, z)).key : 'air',
        getMetaAt: (x, y, z) => (activeEngine ? activeEngine.store.getMeta(x, y, z) : 0),
        getLightAt: (x, y, z) =>
          activeEngine
            ? {
                sky: activeEngine.store.getSkyLight(x, y, z),
                block: activeEngine.store.getBlockLight(x, y, z),
              }
            : { sky: 15, block: 0 },
        getBiomeAt: (x, z) => (activeEngine ? activeEngine.getBiomeAt(x, z) : 'plains'),
        getTargetBlock: () => {
          if (!activeEngine) return null;
          const hit = activeEngine.getTargetBlock();
          if (!hit) return null;
          return {
            position: { x: hit.bx, y: hit.by, z: hit.bz },
            normal: { x: hit.nx, y: hit.ny, z: hit.nz },
            blockKey: getBlockDef(hit.blockId).key,
            distance: hit.distance,
          };
        },
        getMobs: () =>
          activeEngine
            ? activeEngine.mobs.getMobs().map((m) => ({
                id: m.id,
                type: m.type,
                position: { x: m.x, y: m.y, z: m.z },
                health: m.health,
                onFire: m.onFire,
              }))
            : [],
        getDroppedItems: () =>
          activeEngine
            ? activeEngine.droppedItems.getItems().map((d) => ({
                id: d.id,
                itemId: d.stack.itemId,
                count: d.stack.count,
                position: { x: d.x, y: d.y, z: d.z },
              }))
            : [],
        teleport: (x, y, z) => activeEngine?.teleport(x, y, z),
        setLook: (yaw, pitch) => activeEngine?.setLook(yaw, pitch),
        setTime: (ticks) => activeEngine?.setTime(ticks),
        setBlock: (x, y, z, blockKey, meta = 0) => {
          if (!activeEngine) return;
          const def = getBlockByKey(blockKey);
          if (!def) return;
          activeEngine.worldManager.setBlockAndRelight(x, y, z, def.id, meta);
          activeEngine.fluids.scheduleAround(x, y, z, activeEngine.store);
        },
        giveItem: (itemId, count = 1) => activeEngine?.giveItem(itemId, count),
        setGameMode: (mode) => activeEngine?.setGameMode(mode),
        spawnMob: (type, x, y, z) => {
          if (!activeEngine) return null;
          const mob = activeEngine.mobs.spawn(type as MobType, x, y, z);
          return mob ? mob.id : null;
        },
        startNewWorld: async (opts) => {
          await handleCreateWorld({
            name: opts.name,
            seed: opts.seed ?? 1337,
            gameMode: opts.gameMode ?? 'creative',
            keepInventory: opts.keepInventory ?? false,
          });
          if (activeEngine) {
            await activeEngine.worldManager.waitUntilReady(
              activeEngine.player.position.x,
              activeEngine.player.position.z,
            );
          }
        },
        waitForChunks: async () => {
          if (!activeEngine) return;
          await activeEngine.worldManager.waitUntilReady(
            activeEngine.player.position.x,
            activeEngine.player.position.z,
          );
        },
        stepSimulation: (dt) => activeEngine?.stepSimulation(dt),
        saveWorldNow: async () => {
          if (activeEngine) {
            await activeEngine.saveWorld();
          }
        },
      }),
    );
  }
}

bootstrap();
