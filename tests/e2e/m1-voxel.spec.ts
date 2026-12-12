import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('M1 loads chunks around player, runs Web Worker greedy meshing, and renders terrain', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#game-canvas');

  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.waitForChunks();
  });

  await page.waitForTimeout(250);

  const stats = await page.evaluate(() => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    let logY = -1;
    for (let y = 120; y >= 1; y--) {
      if (g.getBlockAt(6, y, 6) === 'oak_log') {
        logY = y;
      }
    }
    return {
      perf: g.getPerfStats(),
      chunks: g.getLoadedChunks().length,
      logY,
      centerLog: logY >= 0 ? g.getBlockAt(6, logY, 6) : 'missing',
      centerGlass: logY >= 0 ? g.getBlockAt(7, logY, 6) : 'missing',
      centerTable: logY >= 0 ? g.getBlockAt(8, logY, 6) : 'missing',
      centerDiamond: logY >= 0 ? g.getBlockAt(9, logY, 6) : 'missing',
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

  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) return;
    g.teleport(28, 76, 36);
    g.setLook(0.6, -0.38);
    await g.waitForChunks();
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, 'terrain-day.png') });

  // Teleport right in front of the showcase cluster (log, glass, crafting_table, diamond_ore)
  await page.evaluate(async (yBase) => {
    const g = window.__GAME__;
    if (!g) return;
    g.teleport(8.0, yBase + 1.5, 11.5);
    g.setLook(0.05, -0.35);
    await g.waitForChunks();
  }, stats.logY);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, 'showcase-closeup.png') });
});
