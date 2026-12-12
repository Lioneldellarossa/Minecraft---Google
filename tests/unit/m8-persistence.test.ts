import { describe, expect, it } from 'vitest';
import { BlockIds } from '../../src/blocks/BlockRegistry';
import { ChunkColumn } from '../../src/world/ChunkColumn';
import { generateWorldChunk } from '../../src/world/WorldGenerator';
import { computeChunkDelta, applyChunkDelta } from '../../src/storage/ChunkDelta';
import { formatCardinalDirection, formatWorldClock } from '../../src/ui/F3DebugOverlay';
import { DEFAULT_SETTINGS, clampSettings } from '../../src/engine/Settings';
import { MemoryWorldStorage } from '../../src/storage/WorldStorage';

describe('M8 Chunk Delta Compression & Savegame Persistence', () => {
  it('computes compact sparse delta against generated seed baseline and restores edits bit-for-bit', () => {
    const seed = 1337;
    const baseline = generateWorldChunk(0, 0, seed);
    const modified = new ChunkColumn(0, 0, baseline.serialize());

    // Empty delta when unchanged
    const emptyDelta = computeChunkDelta(modified, seed);
    expect(emptyDelta.count).toBe(0);

    // Edit several blocks + metadata
    modified.setBlock(3, 70, 5, BlockIds.CRAFTING_TABLE);
    modified.setBlock(4, 70, 5, BlockIds.CHEST);
    modified.setMeta(4, 70, 5, 2);
    modified.setBlock(5, 70, 5, BlockIds.TORCH);
    modified.setMeta(5, 70, 5, 4);

    const delta = computeChunkDelta(modified, seed);
    expect(delta.count).toBe(3);

    // Apply delta onto freshly generated chunk
    const fresh = generateWorldChunk(0, 0, seed);
    applyChunkDelta(fresh, delta);

    expect(fresh.getBlock(3, 70, 5)).toBe(BlockIds.CRAFTING_TABLE);
    expect(fresh.getBlock(4, 70, 5)).toBe(BlockIds.CHEST);
    expect(fresh.getMeta(4, 70, 5)).toBe(2);
    expect(fresh.getBlock(5, 70, 5)).toBe(BlockIds.TORCH);
    expect(fresh.getMeta(5, 70, 5)).toBe(4);
  });

  it('saves, lists, loads, and deletes worlds cleanly in WorldStorage', async () => {
    const storage = new MemoryWorldStorage();
    const baseline = generateWorldChunk(1, -1, 42);
    baseline.setBlock(2, 65, 2, BlockIds.OBSIDIAN);
    const delta = computeChunkDelta(baseline, 42);

    await storage.saveWorld({
      meta: {
        id: 'world_1',
        name: 'Testwelt',
        seed: 42,
        gameMode: 'survival',
        keepInventory: true,
        worldTimeTicks: 8400,
        createdAt: 1000,
        lastPlayedAt: 2000,
      },
      player: {
        position: { x: 18.5, y: 66, z: -14.5 },
        yaw: 1.2,
        pitch: -0.2,
        health: 18,
        hunger: 16,
        saturation: 4,
        oxygen: 20,
        gameMode: 'survival',
        inventory: {
          hotbar: [{ itemId: 'diamond_pickaxe', count: 1, durability: 1500, maxDurability: 1561 }],
          main: new Array(27).fill(null),
          armor: new Array(4).fill(null),
          selectedSlot: 0,
        },
      },
      furnaces: [],
      chests: [{ key: '2,65,2', slots: new Array(27).fill(null) }],
      droppedItems: [],
      chunkDeltas: [delta],
    });

    const list = await storage.listWorlds();
    expect(list).toHaveLength(1);
    expect(list[0]?.name).toBe('Testwelt');

    const loaded = await storage.loadWorld('world_1');
    expect(loaded?.meta.seed).toBe(42);
    expect(loaded?.player.health).toBe(18);
    expect(loaded?.player.inventory.hotbar[0]?.itemId).toBe('diamond_pickaxe');
    expect(loaded?.chunkDeltas).toHaveLength(1);

    await storage.deleteWorld('world_1');
    expect(await storage.listWorlds()).toHaveLength(0);
  });
});

describe('M8 Settings Clamping & F3 Debug Formatters', () => {
  it('clamps settings within safe engine bounds', () => {
    const clamped = clampSettings({
      ...DEFAULT_SETTINGS,
      renderDistance: 99,
      fov: 10,
      masterVolume: -5,
    });
    expect(clamped.renderDistance).toBe(12);
    expect(clamped.fov).toBe(60);
    expect(clamped.masterVolume).toBe(0);
  });

  it('formats cardinal look direction and 24h world clock accurately', () => {
    expect(formatCardinalDirection(0)).toContain('Norden');
    expect(formatCardinalDirection(-Math.PI / 2)).toContain('Osten');
    expect(formatCardinalDirection(Math.PI)).toContain('Süden');
    expect(formatCardinalDirection(Math.PI / 2)).toContain('Westen');
    expect(formatWorldClock(6000)).toBe('12:00');
    expect(formatWorldClock(0)).toBe('06:00');
  });
});
