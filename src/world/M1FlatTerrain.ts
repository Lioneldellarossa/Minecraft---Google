import { BlockIds } from '../blocks/BlockRegistry';
import { CHUNK_SIZE, SEA_LEVEL, SUBCHUNK_COUNT } from '../core/constants';
import { ChunkColumn } from './ChunkColumn';

/**
 * Simple deterministic M1 wave terrain generator (replaced by full biome WorldGen in M2).
 */
export function generateM1Chunk(cx: number, cz: number, _seed: number): ChunkColumn {
  const chunk = new ChunkColumn(cx, cz);

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = cz * CHUNK_SIZE + lz;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = cx * CHUNK_SIZE + lx;
      const wave =
        Math.sin(wx * 0.065) * 4.5 +
        Math.cos(wz * 0.055) * 4.5 +
        Math.sin((wx + wz) * 0.03) * 3.0;
      const height = Math.max(4, Math.min(120, Math.round(SEA_LEVEL + 2 + wave)));

      for (let y = 0; y <= height; y++) {
        if (y === 0) {
          chunk.setBlock(lx, y, lz, BlockIds.BEDROCK);
        } else if (y < height - 3) {
          chunk.setBlock(lx, y, lz, BlockIds.STONE);
        } else if (y < height) {
          chunk.setBlock(lx, y, lz, height <= SEA_LEVEL + 1 ? BlockIds.SAND : BlockIds.DIRT);
        } else {
          chunk.setBlock(lx, y, lz, height <= SEA_LEVEL + 1 ? BlockIds.SAND : BlockIds.GRASS_BLOCK);
        }
      }

      if (height < SEA_LEVEL) {
        for (let y = height + 1; y <= SEA_LEVEL; y++) {
          chunk.setBlock(lx, y, lz, BlockIds.WATER);
        }
      }
    }
  }

  // Place a small M1 showcase glass/wood/ore cluster near origin (0,0) for visual inspection
  if (cx === 0 && cz === 0) {
    const base = chunk.getHeight(6, 6);
    chunk.setBlock(6, base, 6, BlockIds.OAK_LOG);
    chunk.setBlock(6, base + 1, 6, BlockIds.OAK_LOG);
    chunk.setBlock(6, base + 2, 6, BlockIds.OAK_LEAVES);
    chunk.setBlock(7, base, 6, BlockIds.GLASS);
    chunk.setBlock(8, base, 6, BlockIds.CRAFTING_TABLE);
    chunk.setBlock(9, base, 6, BlockIds.DIAMOND_ORE);
  }

  // Seed default full skyLight = 15 for air/transparent cells until M4 BFS lighting replaces this
  for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
    const sub = chunk.subChunks[sy];
    if (!sub) continue;
    for (let i = 0; i < 4096; i++) {
      sub.light[i] = 0xf0;
    }
  }
  chunk.recomputeHeightMap();
  return chunk;
}
