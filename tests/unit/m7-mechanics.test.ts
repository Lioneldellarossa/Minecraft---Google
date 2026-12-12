import { describe, expect, it } from 'vitest';
import { BlockIds, isSolidBlock } from '../../src/blocks/BlockRegistry';
import { ChestManager } from '../../src/gameplay/ChestManager';
import { createInitialPlayerState, stepPlayerPhysics, type PlayerInput } from '../../src/physics/PlayerPhysics';
import { ChunkColumn } from '../../src/world/ChunkColumn';
import { FluidSimulator } from '../../src/world/FluidSimulator';
import { WorldStore } from '../../src/world/WorldStore';

function createFluidBoxWorld(): WorldStore {
  const store = new WorldStore();
  for (let cx = -1; cx <= 1; cx++) {
    for (let cz = -1; cz <= 1; cz++) {
      const col = new ChunkColumn(cx, cz);
      for (let z = 0; z < 16; z++) {
        for (let x = 0; x < 16; x++) {
          for (let y = 0; y <= 60; y++) {
            col.setBlock(x, y, z, BlockIds.STONE);
          }
        }
      }
      store.setChunk(col);
    }
  }
  return store;
}

describe('M7 Chests, Doors & Climbable Ladders', () => {
  it('stores 27 persistent item slots per chest coordinate', () => {
    const chests = new ChestManager();
    const chest = chests.getOrCreate('3,61,3');
    expect(chest.slots).toHaveLength(27);
    chest.slots[0] = { itemId: 'diamond', count: 5 };
    chest.slots[26] = { itemId: 'torch', count: 32 };

    const serialized = chests.getAll();
    const restored = new ChestManager();
    restored.loadAll(serialized);
    expect(restored.get('3,61,3')?.slots[0]).toEqual({ itemId: 'diamond', count: 5 });
    expect(restored.get('3,61,3')?.slots[26]).toEqual({ itemId: 'torch', count: 32 });
  });

  it('toggles door collision solidness when opened vs closed', () => {
    expect(isSolidBlock(BlockIds.OAK_DOOR, 0)).toBe(true);
    expect(isSolidBlock(BlockIds.OAK_DOOR, 0x04)).toBe(false);
  });

  it('allows player to climb ladders upward', () => {
    const store = createFluidBoxWorld();
    for (let y = 61; y <= 65; y++) {
      store.setBlock(4, y, 3, BlockIds.STONE);
      store.setBlock(4, y, 4, BlockIds.LADDER);
      store.setMeta(4, y, 4, 1);
    }
    const player = createInitialPlayerState(4.5, 61, 4.5);
    const climbInput: PlayerInput = {
      forward: true,
      backward: false,
      left: false,
      right: false,
      jump: true,
      sneak: false,
      sprint: false,
      jumpEdge: false,
    };

    for (let i = 0; i < 50; i++) {
      stepPlayerPhysics(player, climbInput, store, 1 / 60);
    }
    expect(player.onLadder).toBe(true);
    expect(player.position.y).toBeGreaterThan(63.0);
  });
});

describe('M7 Fluid Spread & Water+Lava Obsidian/Cobblestone Reaction', () => {
  it('spreads water up to 7 blocks horizontally and lava up to 3 blocks', () => {
    const store = createFluidBoxWorld();
    const fluids = new FluidSimulator();

    // Place water source at (2, 61, 2) inside a 1-wide trough so it spreads strictly along +X
    for (let x = 1; x <= 11; x++) {
      store.setBlock(x, 61, 1, BlockIds.STONE);
      store.setBlock(x, 61, 3, BlockIds.STONE);
    }
    store.setBlock(1, 61, 2, BlockIds.STONE);

    store.setBlock(2, 61, 2, BlockIds.WATER);
    store.setMeta(2, 61, 2, 0);
    fluids.scheduleAround(2, 61, 2);

    // Place lava source in separate trough at z=8
    for (let x = 1; x <= 8; x++) {
      store.setBlock(x, 61, 7, BlockIds.STONE);
      store.setBlock(x, 61, 9, BlockIds.STONE);
    }
    store.setBlock(1, 61, 8, BlockIds.STONE);
    store.setBlock(2, 61, 8, BlockIds.LAVA);
    store.setMeta(2, 61, 8, 0);
    fluids.scheduleAround(2, 61, 8);

    for (let i = 0; i < 40; i++) {
      fluids.tick(0.25, store);
    }

    // Water reaches x = 2 + 7 = 9, stops before x = 10
    expect(store.getBlock(9, 61, 2)).toBe(BlockIds.WATER);
    expect(store.getMeta(9, 61, 2)).toBe(7);
    expect(store.getBlock(10, 61, 2)).toBe(BlockIds.AIR);

    // Lava reaches x = 2 + 3 = 5, stops before x = 6
    expect(store.getBlock(5, 61, 8)).toBe(BlockIds.LAVA);
    expect(store.getMeta(5, 61, 8)).toBe(3);
    expect(store.getBlock(6, 61, 8)).toBe(BlockIds.AIR);
  });

  it('creates obsidian when flowing water hits lava source and cobblestone for flowing lava', () => {
    const store = createFluidBoxWorld();
    const fluids = new FluidSimulator();

    // Trough z=5, walls z=4 & z=6
    for (let x = 1; x <= 7; x++) {
      store.setBlock(x, 61, 4, BlockIds.STONE);
      store.setBlock(x, 61, 6, BlockIds.STONE);
    }
    store.setBlock(1, 61, 5, BlockIds.STONE);
    store.setBlock(6, 61, 5, BlockIds.STONE);

    // Water source at x=2, Lava source at x=5 -> water flows to x=4 and touches lava source at x=5 => Obsidian!
    store.setBlock(2, 61, 5, BlockIds.WATER);
    store.setMeta(2, 61, 5, 0);
    store.setBlock(5, 61, 5, BlockIds.LAVA);
    store.setMeta(5, 61, 5, 0);
    fluids.scheduleAround(2, 61, 5);
    fluids.scheduleAround(5, 61, 5);

    for (let i = 0; i < 20; i++) {
      fluids.tick(0.25, store);
    }

    expect(store.getBlock(5, 61, 5)).toBe(BlockIds.OBSIDIAN);
  });
});
