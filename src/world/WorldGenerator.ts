import { BlockIds, isOpaqueBlock } from '../blocks/BlockRegistry';
import { CHUNK_SIZE, SEA_LEVEL, SUBCHUNK_COUNT, SUBCHUNK_HEIGHT, WORLD_HEIGHT } from '../core/constants';
import { columnIndex, subChunkIndex } from '../core/coords';
import { createPrng, hashCoords3D } from '../core/prng';
import {
  BiomeIds,
  getNoiseRig,
  sampleClimateWithRig,
  selectBiome,
  type BiomeId,
  type NoiseRig,
} from './Biomes';
import { ChunkColumn } from './ChunkColumn';

interface ColumnSurfaceInfo {
  readonly height: number;
  readonly biome: BiomeId;
  readonly slope: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sampleBlendedSurface(wx: number, wz: number, rig: NoiseRig): ColumnSurfaceInfo {
  const climate = sampleClimateWithRig(wx, wz, rig);
  const biome = selectBiome(climate);

  const detail = rig.detail.fbm2D(wx * 0.0085, wz * 0.0085, 3);
  const ridge = rig.ridge.ridged2D(wx * 0.0045, wz * 0.0045, 3);

  // Continuous terrain shaping from climate splines (zero biome-border cliffs)
  const landFactor = smoothstep(-0.26, -0.11, climate.continentalness);
  const inlandFactor = smoothstep(-0.14, 0.12, climate.continentalness);
  const mountainFactor = Math.max(
    smoothstep(0.20, 0.42, climate.continentalness),
    smoothstep(-0.18, -0.36, climate.erosion) * smoothstep(0.0, 0.18, climate.continentalness),
  );

  const baseElevation =
    46 +
    landFactor * 16.5 +
    inlandFactor * 5.0 +
    mountainFactor * 20.0;

  const amp = 4.0 + inlandFactor * 4.5 + mountainFactor * 16.0;
  const ridgeContribution = mountainFactor * ridge * 26.0 + inlandFactor * (1 - mountainFactor) * ridge * 4.0;
  const rawHeight = baseElevation + detail * amp + ridgeContribution;

  const slope = Math.abs(detail) * 0.4 + mountainFactor * 0.65;

  return {
    height: Math.max(6, Math.min(WORLD_HEIGHT - 24, Math.round(rawHeight))),
    biome,
    slope,
  };
}

// Coarse 4x4x4 cave density grid (5 x 33 x 5 nodes up to y=128) for fast trilinear cave carving
const CAVE_GRID_X = 5;
const CAVE_GRID_Y = 33;
const CAVE_GRID_Z = 5;
const CAVE_MAX_Y = 128;
const CAVE_GRID = new Float32Array(CAVE_GRID_X * CAVE_GRID_Y * CAVE_GRID_Z);

function fillCaveGrid(cx: number, cz: number, maxSurfY: number, rig: NoiseRig): void {
  const maxGy = Math.min(CAVE_GRID_Y - 1, Math.ceil(maxSurfY / 4));
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  for (let gy = 0; gy <= maxGy; gy++) {
    const wy = gy * 4;
    for (let gz = 0; gz < CAVE_GRID_Z; gz++) {
      const wz = baseZ + gz * 4;
      for (let gx = 0; gx < CAVE_GRID_X; gx++) {
        const wx = baseX + gx * 4;
        const idx = (gy * CAVE_GRID_Z + gz) * CAVE_GRID_X + gx;

        const cheese = rig.caveA.noise3D(wx * 0.026, wy * 0.038, wz * 0.026);
        if (cheese > 0.58) {
          CAVE_GRID[idx] = 1.0;
          continue;
        }
        const t1 = Math.abs(rig.caveA.noise3D(wx * 0.042 + 41.2, wy * 0.052, wz * 0.042 - 17.8));
        if (t1 < 0.16) {
          const t2 = Math.abs(rig.caveB.noise3D(wx * 0.042 - 23.1, wy * 0.052, wz * 0.042 + 63.4));
          CAVE_GRID[idx] = 0.16 - (t1 + t2);
        } else {
          CAVE_GRID[idx] = -1.0;
        }
      }
    }
  }
}

function sampleCaveCarved(lx: number, wy: number, lz: number): boolean {
  if (wy <= 4 || wy >= CAVE_MAX_Y) return false;
  const gx = lx >> 2;
  const gz = lz >> 2;
  const gy = wy >> 2;
  const fx = (lx & 3) * 0.25;
  const fy = (wy & 3) * 0.25;
  const fz = (lz & 3) * 0.25;

  const strideY = CAVE_GRID_Z * CAVE_GRID_X;
  const i000 = (gy * CAVE_GRID_Z + gz) * CAVE_GRID_X + gx;
  const c000 = CAVE_GRID[i000] ?? -1;
  const c100 = CAVE_GRID[i000 + 1] ?? -1;
  const c001 = CAVE_GRID[i000 + CAVE_GRID_X] ?? -1;
  const c101 = CAVE_GRID[i000 + CAVE_GRID_X + 1] ?? -1;
  const c010 = CAVE_GRID[i000 + strideY] ?? -1;
  const c110 = CAVE_GRID[i000 + strideY + 1] ?? -1;
  const c011 = CAVE_GRID[i000 + strideY + CAVE_GRID_X] ?? -1;
  const c111 = CAVE_GRID[i000 + strideY + CAVE_GRID_X + 1] ?? -1;

  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c001 + (c101 - c001) * fx;
  const x01 = c010 + (c110 - c010) * fx;
  const x11 = c011 + (c111 - c011) * fx;
  const y0 = x00 + (x10 - x00) * fz;
  const y1 = x01 + (x11 - x01) * fz;
  return y0 + (y1 - y0) * fy > 0;
}

function setFastBlock(chunk: ChunkColumn, lx: number, y: number, lz: number, id: number): void {
  const sub = chunk.subChunks[y >> 4];
  if (!sub) return;
  const idx = subChunkIndex(lx, y & (SUBCHUNK_HEIGHT - 1), lz);
  const prev = sub.blocks[idx] ?? BlockIds.AIR;
  if (prev === id) return;
  if (prev === BlockIds.AIR) sub.nonAirCount++;
  else if (id === BlockIds.AIR) sub.nonAirCount--;
  sub.blocks[idx] = id;
}

function placeOreVein(
  chunk: ChunkColumn,
  startX: number,
  startY: number,
  startZ: number,
  oreId: number,
  veinSize: number,
  rng: () => number,
): void {
  let x = startX;
  let y = startY;
  let z = startZ;
  for (let i = 0; i < veinSize; i++) {
    if (x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE && y >= 2 && y < WORLD_HEIGHT - 1) {
      if (chunk.getBlock(x, y, z) === BlockIds.STONE) {
        setFastBlock(chunk, x, y, z, oreId);
      }
    }
    const dir = Math.floor(rng() * 6);
    if (dir === 0) x++;
    else if (dir === 1) x--;
    else if (dir === 2) y++;
    else if (dir === 3) y--;
    else if (dir === 4) z++;
    else z--;
  }
}

function setIfInChunk(
  chunk: ChunkColumn,
  wx: number,
  wy: number,
  wz: number,
  blockId: number,
  onlyReplaceAirOrLeaves = false,
): void {
  const lx = wx - chunk.cx * CHUNK_SIZE;
  const lz = wz - chunk.cz * CHUNK_SIZE;
  if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || wy < 1 || wy >= WORLD_HEIGHT) {
    return;
  }
  if (onlyReplaceAirOrLeaves) {
    const existing = chunk.getBlock(lx, wy, lz);
    if (
      existing !== BlockIds.AIR &&
      existing !== BlockIds.TALL_GRASS &&
      existing !== BlockIds.POPPY &&
      existing !== BlockIds.DANDELION &&
      existing !== BlockIds.OAK_LEAVES &&
      existing !== BlockIds.BIRCH_LEAVES &&
      existing !== BlockIds.SPRUCE_LEAVES
    ) {
      return;
    }
  }
  setFastBlock(chunk, lx, wy, lz, blockId);
}

function stampOakOrBirchTree(
  chunk: ChunkColumn,
  tx: number,
  ty: number,
  tz: number,
  birch: boolean,
  rng: () => number,
): void {
  const trunkHeight = birch ? 5 + Math.floor(rng() * 2) : 4 + Math.floor(rng() * 2);
  const logId = birch ? BlockIds.BIRCH_LOG : BlockIds.OAK_LOG;
  const leafId = birch ? BlockIds.BIRCH_LEAVES : BlockIds.OAK_LEAVES;

  for (let dy = 0; dy < trunkHeight; dy++) {
    setIfInChunk(chunk, tx, ty + dy, tz, logId);
  }
  const crownBase = ty + trunkHeight - 2;
  for (let dy = 0; dy <= 3; dy++) {
    const radius = dy >= 2 ? 1 : 2;
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dz === 0 && dy < 2) continue;
        if (Math.abs(dx) === radius && Math.abs(dz) === radius && (dy === 3 || rng() < 0.45)) {
          continue;
        }
        setIfInChunk(chunk, tx + dx, crownBase + dy, tz + dz, leafId, true);
      }
    }
  }
}

function stampSpruceTree(
  chunk: ChunkColumn,
  tx: number,
  ty: number,
  tz: number,
  rng: () => number,
): void {
  const trunkHeight = 6 + Math.floor(rng() * 3);
  for (let dy = 0; dy < trunkHeight; dy++) {
    setIfInChunk(chunk, tx, ty + dy, tz, BlockIds.SPRUCE_LOG);
  }
  for (let dy = 2; dy <= trunkHeight + 1; dy++) {
    const distFromTop = trunkHeight + 1 - dy;
    const radius = distFromTop === 0 ? 0 : distFromTop % 2 === 1 ? 2 : 1;
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dz === 0 && dy < trunkHeight) continue;
        if (radius >= 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
        setIfInChunk(chunk, tx + dx, ty + dy, tz + dz, BlockIds.SPRUCE_LEAVES, true);
      }
    }
  }
}

export function generateWorldChunk(cx: number, cz: number, seed: number): ChunkColumn {
  const chunk = new ChunkColumn(cx, cz);
  const rig = getNoiseRig(seed);

  const surfaces: ColumnSurfaceInfo[] = new Array<ColumnSurfaceInfo>(CHUNK_SIZE * CHUNK_SIZE);
  let maxSurfaceY = SEA_LEVEL;

  // 1. Sample 2D surface height & biome
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = cz * CHUNK_SIZE + lz;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = cx * CHUNK_SIZE + lx;
      const info = sampleBlendedSurface(wx, wz, rig);
      surfaces[columnIndex(lx, lz)] = info;
      chunk.setBiome(lx, lz, info.biome);
      if (info.height > maxSurfaceY) maxSurfaceY = info.height;
    }
  }

  // 2. Fill coarse 3D cave density grid
  fillCaveGrid(cx, cz, maxSurfaceY, rig);

  // 3. Strata, water & caves
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = cz * CHUNK_SIZE + lz;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = cx * CHUNK_SIZE + lx;
      const info = surfaces[columnIndex(lx, lz)];
      if (!info) continue;

      const h = info.height;
      const caveSafeMax = h < SEA_LEVEL ? h - 5 : h - 2;

      for (let y = 0; y <= h; y++) {
        if (y === 0 || (y <= 4 && (hashCoords3D(wx, y, wz, seed) % 5) < 5 - y)) {
          setFastBlock(chunk, lx, y, lz, BlockIds.BEDROCK);
          continue;
        }

        if (y <= caveSafeMax && sampleCaveCarved(lx, y, lz)) {
          if (y <= 9) {
            setFastBlock(chunk, lx, y, lz, BlockIds.LAVA);
          }
          continue;
        }

        if (y < h - 4) {
          setFastBlock(chunk, lx, y, lz, BlockIds.STONE);
          continue;
        }

        if (info.biome === BiomeIds.DESERT) {
          setFastBlock(chunk, lx, y, lz, y >= h - 2 ? BlockIds.SAND : BlockIds.SANDSTONE);
        } else if (info.biome === BiomeIds.BEACH) {
          setFastBlock(chunk, lx, y, lz, BlockIds.SAND);
        } else if (info.biome === BiomeIds.OCEAN) {
          if (y === h) {
            const patch = (hashCoords3D(wx >> 2, 0, wz >> 2, seed) % 6) === 0;
            setFastBlock(chunk, lx, y, lz, patch ? BlockIds.CLAY : h < 52 ? BlockIds.GRAVEL : BlockIds.SAND);
          } else {
            setFastBlock(chunk, lx, y, lz, BlockIds.SAND);
          }
        } else if (info.biome === BiomeIds.MOUNTAINS) {
          if (h > 102 && y >= h - 1) {
            setFastBlock(chunk, lx, y, lz, BlockIds.SNOW_BLOCK);
          } else if (info.slope > 0.85 || h > 92) {
            setFastBlock(chunk, lx, y, lz, BlockIds.STONE);
          } else {
            setFastBlock(chunk, lx, y, lz, y === h ? BlockIds.GRASS_BLOCK : BlockIds.DIRT);
          }
        } else if (info.biome === BiomeIds.SNOWY_TAIGA) {
          setFastBlock(chunk, lx, y, lz, y === h ? BlockIds.SNOW_GRASS : BlockIds.DIRT);
        } else if (h < SEA_LEVEL - 1) {
          setFastBlock(chunk, lx, y, lz, BlockIds.SAND);
        } else {
          setFastBlock(chunk, lx, y, lz, y === h ? BlockIds.GRASS_BLOCK : BlockIds.DIRT);
        }
      }

      if (h < SEA_LEVEL) {
        for (let y = h + 1; y <= SEA_LEVEL; y++) {
          const freezeSurface = info.biome === BiomeIds.SNOWY_TAIGA && y === SEA_LEVEL;
          setFastBlock(chunk, lx, y, lz, freezeSurface ? BlockIds.ICE : BlockIds.WATER);
        }
      }
    }
  }

  // 4. Depth-distributed ore veins inside stone
  const chunkRng = createPrng(hashCoords3D(cx, 777, cz, seed));
  const spawnOreType = (oreId: number, count: number, minY: number, maxY: number, size: number): void => {
    for (let i = 0; i < count; i++) {
      const ox = Math.floor(chunkRng() * CHUNK_SIZE);
      const oz = Math.floor(chunkRng() * CHUNK_SIZE);
      const oy = minY + Math.floor(chunkRng() * Math.max(1, maxY - minY));
      placeOreVein(chunk, ox, oy, oz, oreId, size, chunkRng);
    }
  };
  spawnOreType(BlockIds.COAL_ORE, 14, 6, 120, 8);
  spawnOreType(BlockIds.IRON_ORE, 12, 5, 64, 6);
  spawnOreType(BlockIds.GOLD_ORE, 5, 5, 32, 5);
  spawnOreType(BlockIds.DIAMOND_ORE, 3, 4, 16, 4);

  // 5. Deterministic cross-chunk trees (4x4 world grid cells across neighboring chunks)
  const minCellX = Math.floor((cx * CHUNK_SIZE - 4) / 4);
  const maxCellX = Math.floor((cx * CHUNK_SIZE + CHUNK_SIZE + 4) / 4);
  const minCellZ = Math.floor((cz * CHUNK_SIZE - 4) / 4);
  const maxCellZ = Math.floor((cz * CHUNK_SIZE + CHUNK_SIZE + 4) / 4);

  for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      const treeHash = hashCoords3D(cellX, 91, cellZ, seed);
      const treeRng = createPrng(treeHash);
      const tx = cellX * 4 + Math.floor(treeRng() * 4);
      const tz = cellZ * 4 + Math.floor(treeRng() * 4);
      const roll = treeRng();
      if (roll >= 0.22) continue;
      const surf = sampleBlendedSurface(tx, tz, rig);

      if (surf.height <= SEA_LEVEL) continue;

      if (surf.biome === BiomeIds.FOREST && roll < 0.22) {
        stampOakOrBirchTree(chunk, tx, surf.height + 1, tz, roll < 0.05, treeRng);
      } else if (surf.biome === BiomeIds.BIRCH_FOREST && roll < 0.20) {
        stampOakOrBirchTree(chunk, tx, surf.height + 1, tz, true, treeRng);
      } else if (surf.biome === BiomeIds.SNOWY_TAIGA && roll < 0.16) {
        stampSpruceTree(chunk, tx, surf.height + 1, tz, treeRng);
      } else if (surf.biome === BiomeIds.MOUNTAINS && surf.height < 92 && surf.slope < 0.7 && roll < 0.08) {
        stampSpruceTree(chunk, tx, surf.height + 1, tz, treeRng);
      } else if (surf.biome === BiomeIds.PLAINS && roll < 0.025) {
        stampOakOrBirchTree(chunk, tx, surf.height + 1, tz, false, treeRng);
      } else if (surf.biome === BiomeIds.DESERT && roll < 0.03) {
        const cactusH = 1 + Math.floor(treeRng() * 3);
        for (let dy = 0; dy < cactusH; dy++) {
          setIfInChunk(chunk, tx, surf.height + 1 + dy, tz, BlockIds.CACTUS);
        }
      }
    }
  }

  // 6. Surface vegetation (flowers & tall grass) inside this chunk
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const info = surfaces[columnIndex(lx, lz)];
      if (!info || info.height <= SEA_LEVEL) continue;
      const ground = chunk.getBlock(lx, info.height, lz);
      if (ground !== BlockIds.GRASS_BLOCK) continue;
      if (chunk.getBlock(lx, info.height + 1, lz) !== BlockIds.AIR) continue;

      const vRoll = (hashCoords3D(cx * CHUNK_SIZE + lx, info.height, cz * CHUNK_SIZE + lz, seed ^ 0x55aa) % 100) / 100;
      if (info.biome === BiomeIds.PLAINS || info.biome === BiomeIds.FOREST || info.biome === BiomeIds.BIRCH_FOREST) {
        if (vRoll < 0.12) {
          setFastBlock(chunk, lx, info.height + 1, lz, BlockIds.TALL_GRASS);
        } else if (vRoll < 0.138) {
          setFastBlock(chunk, lx, info.height + 1, lz, BlockIds.POPPY);
        } else if (vRoll < 0.155) {
          setFastBlock(chunk, lx, info.height + 1, lz, BlockIds.DANDELION);
        }
      }
    }
  }

  // 7. Recompute heightMap once & seed fast column skyLight
  chunk.recomputeHeightMap();
  const topPopulatedSub = Math.min(SUBCHUNK_COUNT - 1, Math.floor((maxSurfaceY + 12) / SUBCHUNK_HEIGHT));
  for (let sy = topPopulatedSub + 1; sy < SUBCHUNK_COUNT; sy++) {
    chunk.subChunks[sy]?.light.fill(0xf0);
  }
  const scanTopY = (topPopulatedSub + 1) * SUBCHUNK_HEIGHT - 1;
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      let sky = 15;
      for (let y = scanTopY; y >= 0; y--) {
        const sub = chunk.subChunks[y >> 4];
        if (sub) {
          sub.setSkyLight(lx, y & 15, lz, sky);
        }
        const id = chunk.getBlock(lx, y, lz);
        if (isOpaqueBlock(id)) {
          sky = Math.min(sky, 2);
        } else if (id === BlockIds.WATER || id === BlockIds.ICE || id === BlockIds.OAK_LEAVES || id === BlockIds.BIRCH_LEAVES || id === BlockIds.SPRUCE_LEAVES) {
          sky = Math.max(3, sky - 2);
        }
      }
    }
  }

  chunk.dirtyMask = 0xffff;
  return chunk;
}
