import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('M1 loads chunks around player, runs Web Worker greedy meshing, and renders terrain', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#main-menu');

  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.startNewWorld({ name: 'M1', seed: 1337, gameMode: 'survival' });
    await g.waitForChunks();
    g.setBlock(6, 80, 6, 'oak_log');
    g.setBlock(7, 80, 6, 'glass');
    g.setBlock(8, 80, 6, 'crafting_table');
    g.setBlock(9, 80, 6, 'diamond_ore');
    await g.waitForChunks();
  });

  await page.waitForTimeout(200);

  const stats = await page.evaluate(() => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    return {
      perf: g.getPerfStats(),
      chunks: g.getLoadedChunks().length,
      centerLog: g.getBlockAt(6, 80, 6),
      centerGlass: g.getBlockAt(7, 80, 6),
      centerTable: g.getBlockAt(8, 80, 6),
      centerDiamond: g.getBlockAt(9, 80, 6),
    };
  });

  expect(errors).toEqual([]);
  expect(stats.chunks).toBeGreaterThanOrEqual(190);
  expect(stats.perf.meshTriangles).toBeGreaterThan(1000);
  expect(stats.centerLog).toBe('oak_log');
  expect(stats.centerGlass).toBe('glass');
  expect(stats.centerTable).toBe('crafting_table');
  expect(stats.centerDiamond).toBe('diamond_ore');

  const outDir = path.resolve('test-artifacts/m1');
  fs.mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: path.join(outDir, 'terrain-day.png') });
});
