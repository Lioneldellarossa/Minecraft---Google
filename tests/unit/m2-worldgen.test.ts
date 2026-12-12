import { describe, expect, it } from 'vitest';
import { BlockIds } from '../../src/blocks/BlockRegistry';
import { SEA_LEVEL } from '../../src/core/constants';
import { SimplexNoise } from '../../src/core/noise';
import {
  BiomeIds,
  getAllBiomes,
  getBiomeTint,
  sampleClimate,
  selectBiome,
} from '../../src/world/Biomes';
import { generateWorldChunk } from '../../src/world/WorldGenerator';

describe('M2 Deterministic Noise & Biomes', () => {
  it('produces deterministic 2D and 3D simplex noise in [-1, 1]', () => {
    const n1 = new SimplexNoise(42);
    const n2 = new SimplexNoise(42);
    const n3 = new SimplexNoise(999);

    for (let i = -20; i <= 20; i++) {
      const v1 = n1.noise2D(i * 0.17, i * 0.23);
      const v2 = n2.noise2D(i * 0.17, i * 0.23);
      expect(v1).toBe(v2);
      expect(v1).toBeGreaterThanOrEqual(-1.01);
      expect(v1).toBeLessThanOrEqual(1.01);

      const d1 = n1.noise3D(i * 0.1, i * 0.2, -i * 0.15);
      const d2 = n2.noise3D(i * 0.1, i * 0.2, -i * 0.15);
      expect(d1).toBe(d2);
    }

    expect(n1.noise2D(12.3, 45.6)).not.toBe(n3.noise2D(12.3, 45.6));
  });

  it('defines >= 6 biomes and spawns diverse biomes across world coordinates', () => {
    const biomes = getAllBiomes();
    expect(biomes.length).toBeGreaterThanOrEqual(6);

    const seen = new Set<number>();
    for (let x = -2000; x <= 2000; x += 64) {
      for (let z = -2000; z <= 2000; z += 64) {
        const climate = sampleClimate(x, z, 1337);
        seen.add(selectBiome(climate));
      }
    }

    expect(seen.size).toBeGreaterThanOrEqual(6);
    expect(seen.has(BiomeIds.PLAINS)).toBe(true);
    expect(seen.has(BiomeIds.DESERT)).toBe(true);
    expect(seen.has(BiomeIds.OCEAN)).toBe(true);

    // Distinct grass & foliage tint per biome
    const desertGrass = getBiomeTint(BiomeIds.DESERT, 'grass');
    const forestGrass = getBiomeTint(BiomeIds.FOREST, 'grass');
    expect(desertGrass).not.toEqual(forestGrass);
  });
});

describe('M2 Procedural WorldGenerator', () => {
  it('generates identical chunks deterministically for the same seed', () => {
    const a = generateWorldChunk(2, -3, 12345);
    const b = generateWorldChunk(2, -3, 12345);
    const c = generateWorldChunk(2, -3, 99999);

    expect(a.biomeMap).toEqual(b.biomeMap);
    expect(a.heightMap).toEqual(b.heightMap);
    expect(a.subChunks[3]?.blocks).toEqual(b.subChunks[3]?.blocks);
    expect(a.subChunks[4]?.blocks).not.toEqual(c.subChunks[4]?.blocks);
  });

  it('places solid bedrock at y=0, ores at realistic depths, and carves 3D caves', () => {
    const seed = 1337;
    let totalAirUnderground = 0;
    let coalCount = 0;
    let ironCount = 0;
    let goldCount = 0;
    let diamondCount = 0;

    for (let cx = -2; cx <= 2; cx++) {
      for (let cz = -2; cz <= 2; cz++) {
        const chunk = generateWorldChunk(cx, cz, seed);
        for (let z = 0; z < 16; z++) {
          for (let x = 0; x < 16; x++) {
            expect(chunk.getBlock(x, 0, z)).toBe(BlockIds.BEDROCK);
            const surfaceY = chunk.getHeight(x, z);
            for (let y = 5; y < Math.min(surfaceY - 4, 52); y++) {
              const id = chunk.getBlock(x, y, z);
              if (id === BlockIds.AIR) totalAirUnderground++;
              if (id === BlockIds.COAL_ORE) coalCount++;
              if (id === BlockIds.IRON_ORE) {
                ironCount++;
                expect(y).toBeLessThanOrEqual(64);
              }
              if (id === BlockIds.GOLD_ORE) {
                goldCount++;
                expect(y).toBeLessThanOrEqual(32);
              }
              if (id === BlockIds.DIAMOND_ORE) {
                diamondCount++;
                expect(y).toBeLessThanOrEqual(16);
              }
            }
          }
        }
      }
    }

    expect(totalAirUnderground).toBeGreaterThan(200);
    expect(coalCount).toBeGreaterThan(10);
    expect(ironCount).toBeGreaterThan(5);
    expect(goldCount + diamondCount).toBeGreaterThan(0);
  });

  it('generates water at sea level in ocean columns and vegetation/trees on land', () => {
    const seed = 2026;
    let waterFound = false;
    let treeOrPlantFound = false;

    for (let cx = -6; cx <= 6; cx++) {
      for (let cz = -6; cz <= 6; cz++) {
        const chunk = generateWorldChunk(cx, cz, seed);
        for (let z = 0; z < 16; z++) {
          for (let x = 0; x < 16; x++) {
            if (chunk.getBlock(x, SEA_LEVEL, z) === BlockIds.WATER) {
              waterFound = true;
            }
            for (let y = SEA_LEVEL; y < 130; y++) {
              const id = chunk.getBlock(x, y, z);
              if (
                id === BlockIds.OAK_LOG ||
                id === BlockIds.BIRCH_LOG ||
                id === BlockIds.SPRUCE_LOG ||
                id === BlockIds.CACTUS ||
                id === BlockIds.TALL_GRASS ||
                id === BlockIds.POPPY
              ) {
                treeOrPlantFound = true;
              }
            }
          }
        }
      }
    }

    expect(waterFound).toBe(true);
    expect(treeOrPlantFound).toBe(true);
  });
});
