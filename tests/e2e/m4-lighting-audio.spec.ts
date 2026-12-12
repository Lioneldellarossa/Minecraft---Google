import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('M4 renders day/night sky cycle, dynamic torch BFS light, and stars/clouds', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#main-menu');

  const outDir = path.resolve('test-artifacts/m4');
  fs.mkdirSync(outDir, { recursive: true });

  // Build an elevated stone platform + dark shelter + torch at night
  const lightCheck = await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.startNewWorld({ name: 'M4', seed: 1337, gameMode: 'survival' });
    await g.waitForChunks();

    for (let x = -4; x <= 4; x++) {
      for (let z = -6; z <= 4; z++) {
        g.setBlock(x, 100, z, 'cobblestone');
        for (let y = 101; y <= 108; y++) {
          g.setBlock(x, y, z, 'air');
        }
      }
    }
    // Small stone wall & pillar to show warm torch light falloff & AO at night
    for (let y = 101; y <= 104; y++) {
      g.setBlock(-1, y, -4, 'stone');
      g.setBlock(0, y, -4, 'stone');
      g.setBlock(1, y, -4, 'stone');
    }
    g.setBlock(0, 102, -3, 'torch', 4); // Wall-mounted torch hugging -Z wall at z=-4

    g.teleport(0.5, 101.05, 1.5);
    g.setLook(0, -0.05);

    // 1. Sunset screenshot
    g.setTime(12350);
    g.stepSimulation(0.05);
    await g.waitForChunks();
    const sunsetInfo = g.getWorldTime();

    return {
      sunsetInfo,
      torchLightAtSource: g.getLightAt(0, 102, -3).block,
      torchLightAdjacent: g.getLightAt(0, 102, -2).block,
      torchLightFar: g.getLightAt(0, 102, 1).block,
    };
  });

  expect(lightCheck.sunsetInfo.phase).toBe('dusk');
  expect(lightCheck.torchLightAtSource).toBe(14);
  expect(lightCheck.torchLightAdjacent).toBe(13);
  expect(lightCheck.torchLightFar).toBe(10);

  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, 'sunset-sky.png') });

  // 2. Midnight screenshot with torch illumination & stars
  const nightInfo = await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    g.setTime(18000);
    g.setLook(0, -0.22);
    g.stepSimulation(0.05);
    await g.waitForChunks();
    return g.getWorldTime();
  });

  expect(nightInfo.phase).toBe('night');
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, 'night-torch.png') });

  expect(errors).toEqual([]);
});
