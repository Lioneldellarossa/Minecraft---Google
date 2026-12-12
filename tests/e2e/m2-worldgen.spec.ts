import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { BiomeIds, sampleClimate, selectBiome } from '../../src/world/Biomes';

function findBiomeSpot(targetBiome: number, seed = 1337): { x: number; z: number } {
  for (let r = 0; r < 2400; r += 32) {
    for (let angle = 0; angle < 8; angle++) {
      const x = Math.round(Math.cos((angle * Math.PI) / 4) * r);
      const z = Math.round(Math.sin((angle * Math.PI) / 4) * r);
      // Prefer interior biome spots where surrounding 32-block radius matches target biome
      if (
        selectBiome(sampleClimate(x, z, seed)) === targetBiome &&
        selectBiome(sampleClimate(x + 24, z, seed)) === targetBiome &&
        selectBiome(sampleClimate(x - 24, z, seed)) === targetBiome
      ) {
        return { x, z };
      }
    }
  }
  for (let r = 0; r < 2400; r += 32) {
    for (let angle = 0; angle < 8; angle++) {
      const x = Math.round(Math.cos((angle * Math.PI) / 4) * r);
      const z = Math.round(Math.sin((angle * Math.PI) / 4) * r);
      if (selectBiome(sampleClimate(x, z, seed)) === targetBiome) {
        return { x, z };
      }
    }
  }
  return { x: 0, z: 0 };
}

test('M2 renders diverse biomes, trees, vegetation, and water deterministically', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#main-menu');
  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.startNewWorld({ name: 'M2', seed: 1337, gameMode: 'survival' });
  });
  await page.waitForSelector('#game-canvas');

  const outDir = path.resolve('test-artifacts/m2');
  fs.mkdirSync(outDir, { recursive: true });

  const forestSpot = findBiomeSpot(BiomeIds.FOREST);
  const desertSpot = findBiomeSpot(BiomeIds.DESERT);
  const snowSpot = findBiomeSpot(BiomeIds.SNOWY_TAIGA);

  const visitAndCapture = async (
    spot: { x: number; z: number },
    expectedBiome: string,
    fileName: string,
  ): Promise<void> => {
    const info = await page.evaluate(
      async ({ x, z }) => {
        const g = window.__GAME__;
        if (!g) throw new Error('Missing __GAME__');
        g.teleport(x, 96, z);
        g.setLook(0.4, -0.45);
        await g.waitForChunks();
        const findTop = (qx: number, qz: number): number => {
          for (let y = 160; y >= 40; y--) {
            if (g.getBlockAt(qx, y, qz) !== 'air') return y;
          }
          return 64;
        };
        const topY = findTop(x, z);
        const camX = x + 6;
        const camZ = z + 10;
        const camTopY = findTop(camX, camZ);
        const camY = Math.max(topY, camTopY) + 10;
        g.teleport(camX, camY, camZ);
        g.setLook(0.45, -0.45);
        await g.waitForChunks();
        return {
          biome: g.getBiomeAt(x, z),
          topY,
          chunks: g.getLoadedChunks().length,
          tris: g.getPerfStats().meshTriangles,
        };
      },
      spot,
    );

    expect(info.biome).toBe(expectedBiome);
    expect(info.chunks).toBeGreaterThanOrEqual(190);
    expect(info.tris).toBeGreaterThan(2000);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(outDir, fileName) });
  };

  await visitAndCapture(forestSpot, 'forest', 'biome-forest.png');
  await visitAndCapture(desertSpot, 'desert', 'biome-desert.png');
  await visitAndCapture(snowSpot, 'snowy_taiga', 'biome-snowy-taiga.png');

  expect(errors).toEqual([]);
});
