import { getBlockByKey, getBlockDef } from './blocks/BlockRegistry';
import { attachDebugBridge, createDefaultDebugBridge } from './debug/DebugBridge';
import { GameEngine } from './engine/GameEngine';
import type { MobType } from './gameplay/MobSystem';

function bootstrap(): void {
  const app = document.getElementById('app');
  if (!app) {
    throw new Error('Missing #app root element');
  }

  const engine = new GameEngine(app, 1337);
  engine.start();

  if (__ENABLE_DEBUG_BRIDGE__) {
    attachDebugBridge(
      createDefaultDebugBridge({
        getScreen: () => 'playing',
        getPlayerState: () => ({
          position: { ...engine.player.position },
          velocity: { ...engine.player.velocity },
          yaw: engine.player.yaw,
          pitch: engine.player.pitch,
          onGround: engine.player.onGround,
          inWater: engine.player.inWater,
          isFlying: engine.player.isFlying,
          isSneaking: engine.player.isSneaking,
          health: engine.vitals.health,
          hunger: engine.vitals.hunger,
          oxygen: engine.vitals.oxygen,
          gameMode: engine.player.gameMode,
        }),
        getCameraState: () => ({
          position: {
            x: engine.player.position.x,
            y: engine.player.position.y + engine.player.eyeHeight,
            z: engine.player.position.z,
          },
          yaw: engine.player.yaw,
          pitch: engine.player.pitch,
          fov: engine.camera.fov,
        }),
        getWorldTime: () => {
          const sky = engine.getWorldTime();
          return {
            ticks: Math.round(sky.ticks),
            dayCount: sky.dayCount,
            phase: sky.phase,
          };
        },
        getInventory: () => {
          const ser = engine.inventory.serialize();
          return {
            selectedSlot: ser.selectedSlot,
            hotbar: ser.hotbar,
            main: ser.main,
            armor: ser.armor,
          };
        },
        getFps: () => engine.getPerfStats().fps,
        getPerfStats: () => engine.getPerfStats(),
        getLoadedChunks: () =>
          Array.from(engine.store.getAllChunks(), (c) => ({
            cx: c.cx,
            cz: c.cz,
            meshed: c.dirtyMask === 0,
          })),
        getBlockAt: (x, y, z) => getBlockDef(engine.store.getBlock(x, y, z)).key,
        getMetaAt: (x, y, z) => engine.store.getMeta(x, y, z),
        getLightAt: (x, y, z) => ({
          sky: engine.store.getSkyLight(x, y, z),
          block: engine.store.getBlockLight(x, y, z),
        }),
        getBiomeAt: (x, z) => engine.getBiomeAt(x, z),
        getTargetBlock: () => {
          const hit = engine.getTargetBlock();
          if (!hit) return null;
          return {
            position: { x: hit.bx, y: hit.by, z: hit.bz },
            normal: { x: hit.nx, y: hit.ny, z: hit.nz },
            blockKey: getBlockDef(hit.blockId).key,
            distance: hit.distance,
          };
        },
        getMobs: () =>
          engine.mobs.getMobs().map((m) => ({
            id: m.id,
            type: m.type,
            position: { x: m.x, y: m.y, z: m.z },
            health: m.health,
            onFire: m.onFire,
          })),
        getDroppedItems: () =>
          engine.droppedItems.getItems().map((d) => ({
            id: d.id,
            itemId: d.stack.itemId,
            count: d.stack.count,
            position: { x: d.x, y: d.y, z: d.z },
          })),
        teleport: (x, y, z) => engine.teleport(x, y, z),
        setLook: (yaw, pitch) => engine.setLook(yaw, pitch),
        setTime: (ticks) => engine.setTime(ticks),
        setBlock: (x, y, z, blockKey, meta = 0) => {
          const def = getBlockByKey(blockKey);
          if (!def) return;
          engine.worldManager.setBlockAndRelight(x, y, z, def.id, meta);
          engine.fluids.scheduleAround(x, y, z, engine.store);
        },
        giveItem: (itemId, count = 1) => engine.giveItem(itemId, count),
        setGameMode: (mode) => engine.setGameMode(mode),
        spawnMob: (type, x, y, z) => {
          const mob = engine.mobs.spawn(type as MobType, x, y, z);
          return mob ? mob.id : null;
        },
        waitForChunks: () =>
          engine.worldManager.waitUntilReady(engine.player.position.x, engine.player.position.z),
        stepSimulation: (dt) => engine.stepSimulation(dt),
      }),
    );
  }
}

bootstrap();
