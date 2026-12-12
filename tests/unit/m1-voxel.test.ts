import { describe, expect, it } from 'vitest';
import {
  ATLAS_GRID_SIZE,
  CHUNK_SIZE,
  DEFAULT_RENDER_DISTANCE,
  SUBCHUNK_COUNT,
  SUBCHUNK_VOLUME,
  WORLD_HEIGHT,
} from '../../src/core/constants';
import {
  chunkKey,
  parseChunkKey,
  subChunkIndex,
  worldToChunkCoord,
  worldToLocalCoord,
} from '../../src/core/coords';
import {
  BlockIds,
  getAllBlocks,
  getBlockByKey,
  getBlockDef,
  TileIds,
} from '../../src/blocks/BlockRegistry';
import { SubChunk } from '../../src/world/SubChunk';
import { ChunkColumn } from '../../src/world/ChunkColumn';
import { WorldStore } from '../../src/world/WorldStore';
import { computeTileUvOrigin, generateAtlasPixels } from '../../src/render/AtlasGenerator';
import { meshSubChunk } from '../../src/meshing/ChunkMesher';
import { computeChunkDiff } from '../../src/world/ChunkStreamer';

describe('M1 Core Coordinates & SubChunk Storage', () => {
  it('converts world coordinates to chunk and local indices including negatives', () => {
    expect(CHUNK_SIZE).toBe(16);
    expect(SUBCHUNK_COUNT).toBe(16);
    expect(WORLD_HEIGHT).toBe(256);
    expect(SUBCHUNK_VOLUME).toBe(4096);
    expect(DEFAULT_RENDER_DISTANCE).toBe(8);

    expect(worldToChunkCoord(0)).toBe(0);
    expect(worldToChunkCoord(15)).toBe(0);
    expect(worldToChunkCoord(16)).toBe(1);
    expect(worldToChunkCoord(-1)).toBe(-1);
    expect(worldToChunkCoord(-16)).toBe(-1);
    expect(worldToChunkCoord(-17)).toBe(-2);

    expect(worldToLocalCoord(0)).toBe(0);
    expect(worldToLocalCoord(15)).toBe(15);
    expect(worldToLocalCoord(16)).toBe(0);
    expect(worldToLocalCoord(-1)).toBe(15);
    expect(worldToLocalCoord(-16)).toBe(0);
    expect(worldToLocalCoord(-17)).toBe(15);

    expect(subChunkIndex(0, 0, 0)).toBe(0);
    expect(subChunkIndex(15, 15, 15)).toBe(4095);
    expect(parseChunkKey(chunkKey(-3, 7))).toEqual({ cx: -3, cz: 7 });
  });

  it('stores flat Uint16Array/Uint8Array per 16x16x16 subchunk and tracks nonAirCount', () => {
    const sub = new SubChunk();
    expect(sub.blocks).toBeInstanceOf(Uint16Array);
    expect(sub.blocks.length).toBe(4096);
    expect(sub.meta).toBeInstanceOf(Uint8Array);
    expect(sub.light).toBeInstanceOf(Uint8Array);
    expect(sub.nonAirCount).toBe(0);

    sub.setBlock(3, 5, 7, BlockIds.STONE);
    expect(sub.getBlock(3, 5, 7)).toBe(BlockIds.STONE);
    expect(sub.nonAirCount).toBe(1);

    // Overwriting non-air with another non-air keeps nonAirCount accurate
    sub.setBlock(3, 5, 7, BlockIds.DIRT);
    expect(sub.getBlock(3, 5, 7)).toBe(BlockIds.DIRT);
    expect(sub.nonAirCount).toBe(1);

    // Clearing back to air decrements nonAirCount
    sub.setBlock(3, 5, 7, BlockIds.AIR);
    expect(sub.nonAirCount).toBe(0);

    sub.setSkyLight(1, 2, 3, 14);
    sub.setBlockLight(1, 2, 3, 9);
    expect(sub.getSkyLight(1, 2, 3)).toBe(14);
    expect(sub.getBlockLight(1, 2, 3)).toBe(9);
  });

  it('reads/writes blocks seamlessly across WorldStore chunks', () => {
    const store = new WorldStore();
    const c0 = new ChunkColumn(0, 0);
    const cNeg = new ChunkColumn(-1, -1);
    store.setChunk(c0);
    store.setChunk(cNeg);

    store.setBlock(0, 64, 0, BlockIds.GRASS_BLOCK);
    store.setBlock(-1, 64, -1, BlockIds.STONE);
    expect(store.getBlock(0, 64, 0)).toBe(BlockIds.GRASS_BLOCK);
    expect(store.getBlock(-1, 64, -1)).toBe(BlockIds.STONE);
    expect(store.getBlock(999, 64, 999)).toBe(BlockIds.AIR);
  });
});

describe('M1 Block Registry & Procedural Atlas', () => {
  it('defines at least 30 distinct block types with valid properties', () => {
    const blocks = getAllBlocks();
    expect(blocks.length).toBeGreaterThanOrEqual(30);

    const seenKeys = new Set<string>();
    const seenIds = new Set<number>();
    for (const def of blocks) {
      expect(seenKeys.has(def.key)).toBe(false);
      expect(seenIds.has(def.id)).toBe(false);
      seenKeys.add(def.key);
      seenIds.add(def.id);
    }

    const grass = getBlockDef(BlockIds.GRASS_BLOCK);
    expect(grass.faces.top).not.toBe(grass.faces.side);
    expect(grass.faces.top).not.toBe(grass.faces.bottom);
    expect(grass.faces.bottom).toBe(getBlockDef(BlockIds.DIRT).faces.top);

    expect(getBlockByKey('diamond_ore')?.id).toBe(BlockIds.DIAMOND_ORE);
    expect(getBlockDef(BlockIds.WATER).renderBucket).toBe('transparent');
    expect(getBlockDef(BlockIds.GLASS).renderBucket).toBe('transparent');
    expect(getBlockDef(BlockIds.OAK_LEAVES).renderBucket).toBe('cutout');
    expect(getBlockDef(BlockIds.TORCH).lightEmission).toBeGreaterThanOrEqual(14);
  });

  it('generates procedural 16x16 tiles with non-empty RGBA pixel data and safe UV origins', () => {
    const pixels = generateAtlasPixels();
    expect(pixels).toBeInstanceOf(Uint8ClampedArray);
    expect(pixels.length).toBe(256 * 256 * 4);

    // Check that grass top tile & diamond ore tile have visible non-zero pixel colors
    const grassOrigin = computeTileUvOrigin(TileIds.GRASS_TOP);
    expect(grassOrigin.u).toBeGreaterThanOrEqual(0);
    expect(grassOrigin.v).toBeGreaterThanOrEqual(0);
    expect(grassOrigin.u).toBeLessThan(1);
    expect(grassOrigin.v).toBeLessThan(1);

    const tileCol = TileIds.DIAMOND_ORE % ATLAS_GRID_SIZE;
    const tileRow = Math.floor(TileIds.DIAMOND_ORE / ATLAS_GRID_SIZE);
    const px = tileCol * 16 + 8;
    const py = tileRow * 16 + 8;
    const alpha = pixels[(py * 256 + px) * 4 + 3];
    expect(alpha).toBe(255);
  });
});

describe('M1 Greedy Meshing, Neighbor Culling & Transparent Bucket', () => {
  it('emits 6 quads (24 verts, 12 tris) for a single isolated opaque cube', () => {
    const center = new ChunkColumn(0, 0);
    center.setBlock(8, 10, 8, BlockIds.STONE);
    // Seed uniform full sky light so light doesn't split anything
    for (let i = 0; i < 4096; i++) {
      center.subChunks[0]?.light.fill(0xf0);
    }

    const mesh = meshSubChunk({ center }, 0);
    expect(mesh.opaque.vertexCount).toBe(24);
    expect(mesh.opaque.triangleCount).toBe(12);
    expect(mesh.transparent.triangleCount).toBe(0);
  });

  it('greedy-merges a flat 16x16 stone layer into minimal quads', () => {
    const center = new ChunkColumn(0, 0);
    for (let x = 0; x < 16; x++) {
      for (let z = 0; z < 16; z++) {
        center.setBlock(x, 8, z, BlockIds.STONE);
      }
    }
    center.subChunks[0]?.light.fill(0xf0);

    const mesh = meshSubChunk({ center }, 0);
    // 6 faces of the 16x1x16 slab = 6 quads = 24 vertices = 12 triangles!
    expect(mesh.opaque.vertexCount).toBe(24);
    expect(mesh.opaque.triangleCount).toBe(12);
  });

  it('culls faces against opaque neighbors across chunk boundaries', () => {
    const center = new ChunkColumn(0, 0);
    const east = new ChunkColumn(1, 0);
    center.subChunks[0]?.light.fill(0xf0);
    east.subChunks[0]?.light.fill(0xf0);

    center.setBlock(15, 5, 5, BlockIds.STONE);
    east.setBlock(0, 5, 5, BlockIds.STONE);

    const withoutNeighbor = meshSubChunk({ center }, 0);
    const withNeighbor = meshSubChunk({ center, px: east }, 0);

    expect(withoutNeighbor.opaque.triangleCount).toBe(12);
    // East (+X) face is culled when neighbor chunk has opaque block at x=0 -> 10 triangles
    expect(withNeighbor.opaque.triangleCount).toBe(10);
  });

  it('separates water and glass into transparent bucket and culls internal water-water faces', () => {
    const center = new ChunkColumn(0, 0);
    center.subChunks[0]?.light.fill(0xf0);
    center.setBlock(4, 5, 4, BlockIds.WATER);
    center.setBlock(5, 5, 4, BlockIds.WATER);
    center.setBlock(8, 5, 8, BlockIds.GLASS);

    const mesh = meshSubChunk({ center }, 0);
    expect(mesh.opaque.triangleCount).toBe(0);
    // Water pair: 10 external faces = 20 tris; Glass cube: 6 faces = 12 tris => 32 tris
    expect(mesh.transparent.triangleCount).toBe(32);
  });
});

describe('M1 Dynamic Chunk Streaming Plan', () => {
  it('computes chunks to load sorted by distance and unloads far chunks', () => {
    const loaded = new Set<string>([chunkKey(0, 0), chunkKey(20, 20)]);
    const diff = computeChunkDiff(0, 0, 2, loaded);

    expect(diff.toUnload).toEqual([{ cx: 20, cz: 20 }]);
    expect(diff.toLoad[0]).not.toEqual({ cx: 0, cz: 0 });
    expect(diff.toLoad.some((c) => c.cx === 1 && c.cz === 0)).toBe(true);

    // Closest chunks come first
    for (let i = 1; i < diff.toLoad.length; i++) {
      const prev = diff.toLoad[i - 1];
      const curr = diff.toLoad[i];
      if (!prev || !curr) continue;
      expect(prev.cx * prev.cx + prev.cz * prev.cz).toBeLessThanOrEqual(
        curr.cx * curr.cx + curr.cz * curr.cz,
      );
    }
  });
});
