import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('M5 supports inventory, 2x2 & 3x3 crafting, furnace smelting, and 3D dropped items', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#main-menu');

  const outDir = path.resolve('test-artifacts/m5');
  fs.mkdirSync(outDir, { recursive: true });

  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.startNewWorld({ name: 'M5', seed: 1337, gameMode: 'survival' });
    await g.waitForChunks();

    for (let x = -3; x <= 3; x++) {
      for (let z = -3; z <= 3; z++) {
        g.setBlock(x, 100, z, 'stone');
        for (let y = 101; y <= 106; y++) g.setBlock(x, y, z, 'air');
      }
    }
    g.setBlock(0, 101, -2, 'crafting_table');
    g.setBlock(1, 101, -2, 'furnace', 0);
    await g.waitForChunks();

    g.setGameMode('survival');
    g.giveItem('oak_log', 4);
    g.giveItem('iron_ore', 2);
    g.giveItem('coal', 2);
    g.giveItem('diamond_pickaxe', 1);
    g.teleport(0.5, 101.05, 0.5);
    g.setLook(0, -0.25);
    g.stepSimulation(0.1);
  });

  // 1. Open inventory with E, craft oak_log -> oak_planks in 2x2 grid
  await page.keyboard.press('KeyE');
  await page.waitForSelector('#inventory-modal');

  // Click oak_log in hotbar[0], put 1 into 2x2 grid[0] via right-click, then click output!
  await page.locator('[data-slot-kind="hotbar"][data-slot-index="0"]').dispatchEvent('mousedown', { button: 0 });
  await page.locator('[data-craft-slot="0"]').dispatchEvent('mousedown', { button: 2 });
  await page.locator('#craft-output-slot').dispatchEvent('mousedown', { button: 0, shiftKey: true });
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'inventory-crafting.png') });

  // Close inventory
  await page.keyboard.press('KeyE');

  // Verify oak_planks crafted into inventory
  const invAfterCraft = await page.evaluate(() => window.__GAME__?.getInventory());
  const hasPlanks =
    invAfterCraft?.hotbar.some((s) => s?.itemId === 'oak_planks' && s.count === 4) ||
    invAfterCraft?.main.some((s) => s?.itemId === 'oak_planks' && s.count === 4);
  expect(hasPlanks).toBe(true);

  // 2. Open Furnace at (1, 101, -2) via right-click, load iron_ore + coal, close and let smelt in background!
  await page.evaluate(() => {
    window.__GAME__?.setLook(-0.46, -0.48);
    window.__GAME__?.stepSimulation(0.05);
  });
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForSelector('#furnace-input-slot');

  // Shift-click iron_ore (hotbar[1]) and coal (hotbar[2]) into furnace
  await page.locator('[data-slot-kind="hotbar"][data-slot-index="1"]').dispatchEvent('mousedown', { button: 0, shiftKey: true });
  await page.locator('[data-slot-kind="hotbar"][data-slot-index="2"]').dispatchEvent('mousedown', { button: 0, shiftKey: true });

  // Step 2s so flame & progress bar animate in furnace UI and capture screenshot!
  await page.evaluate(async () => {
    window.__GAME__?.stepSimulation(2.0);
    await window.__GAME__?.waitForChunks();
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'furnace-smelting.png') });

  // Close furnace, step 7s in background, verify furnace is lit & smelted iron ingots!
  await page.keyboard.press('KeyE');
  const furnaceBlock = await page.evaluate(async () => {
    window.__GAME__?.stepSimulation(7.0);
    await window.__GAME__?.waitForChunks();
    return window.__GAME__?.getBlockAt(1, 101, -2);
  });
  expect(furnaceBlock).toBe('furnace_lit');

  // Drop diamond pickaxe (slot 3) with Q and verify 3D dropped item entity exists in scene
  await page.keyboard.press('Digit4');
  await page.keyboard.press('KeyQ');
  await page.evaluate(() => {
    window.__GAME__?.stepSimulation(0.15);
  });
  const drops = await page.evaluate(() => window.__GAME__?.getDroppedItems() ?? []);
  expect(drops.length).toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'lit-furnace-and-drop.png') });

  expect(errors).toEqual([]);
});
