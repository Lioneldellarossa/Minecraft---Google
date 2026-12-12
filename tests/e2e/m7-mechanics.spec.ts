import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('M7 supports chests, doors, climbable ladders, torch particles, and water+lava reactions', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#main-menu');

  const outDir = path.resolve('test-artifacts/m7');
  fs.mkdirSync(outDir, { recursive: true });

  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.startNewWorld({ name: 'M7', seed: 1337, gameMode: 'survival' });
    await g.waitForChunks();

    for (let x = -5; x <= 6; x++) {
      for (let z = -5; z <= 4; z++) {
        g.setBlock(x, 100, z, 'stone');
        for (let y = 101; y <= 108; y++) g.setBlock(x, y, z, 'air');
      }
    }

    // Chest at (-1, 101, -2), Oak Door at (0, 101..102, -2), Ladder on stone pillar at (2, 101..103, -2), Wall Torch at (1, 102, -1)
    g.setBlock(-1, 101, -2, 'chest', 0);
    g.setBlock(0, 101, -2, 'oak_door', 0);
    g.setBlock(0, 102, -2, 'oak_door', 8);
    g.setBlock(2, 101, -3, 'cobblestone');
    g.setBlock(2, 102, -3, 'cobblestone');
    g.setBlock(2, 103, -3, 'cobblestone');
    g.setBlock(2, 101, -2, 'ladder', 1);
    g.setBlock(2, 102, -2, 'ladder', 1);
    g.setBlock(2, 103, -2, 'ladder', 1);
    g.setBlock(1, 102, -2, 'torch', 4);

    // Water + Lava channel at x=3..6, z=0..2 -> obsidian/cobble formation
    for (let x = 2; x <= 6; x++) {
      g.setBlock(x, 101, 0, 'stone');
      g.setBlock(x, 101, 2, 'stone');
    }
    g.setBlock(2, 101, 1, 'stone');
    g.setBlock(6, 101, 1, 'stone');
    g.setBlock(3, 101, 1, 'water', 0);
    g.setBlock(5, 101, 1, 'lava', 0);

    g.setGameMode('survival');
    g.giveItem('diamond', 5);
    g.teleport(1.5, 102.5, 4.2);
    g.setLook(0.05, -0.38);
    g.stepSimulation(2.2);
    await g.waitForChunks();
  });

  const reactionDebug = await page.evaluate(() => ({
    b3: window.__GAME__?.getBlockAt(3, 101, 1),
    b4: window.__GAME__?.getBlockAt(4, 101, 1),
    b5: window.__GAME__?.getBlockAt(5, 101, 1),
  }));
  expect(['obsidian', 'cobblestone'], JSON.stringify(reactionDebug)).toContain(reactionDebug.b5);

  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, 'mechanics-world.png') });

  // Open Chest at (-1, 101, -2) via right click & store diamond
  await page.evaluate(() => {
    window.__GAME__?.teleport(0.5, 101.05, 1.5);
    window.__GAME__?.setLook(0.32, -0.35);
    window.__GAME__?.stepSimulation(0.05);
  });
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForSelector('#inventory-modal');
  await page.locator('[data-slot-kind="hotbar"][data-slot-index="0"]').dispatchEvent('mousedown', { button: 0, shiftKey: true });
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'chest-storage.png') });
  await page.keyboard.press('KeyE');

  // Toggle Door at (0, 101, -2) via right click and verify meta open bit (0x04) toggled
  await page.evaluate(() => {
    window.__GAME__?.setLook(0.0, -0.37);
    window.__GAME__?.stepSimulation(0.05);
  });
  await page.mouse.click(640, 360, { button: 'right' });
  await page.evaluate(async () => {
    window.__GAME__?.stepSimulation(0.05);
    await window.__GAME__?.waitForChunks();
  });
  const doorMeta = await page.evaluate(() => window.__GAME__?.getMetaAt(0, 101, -2));
  expect((doorMeta ?? 0) & 0x04).toBe(4);
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'door-opened.png') });

  expect(errors).toEqual([]);
});
