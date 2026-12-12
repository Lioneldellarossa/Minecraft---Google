import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('M3 supports physics, raycasting, selection box, mining cracks, and block placement', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#main-menu');

  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.startNewWorld({ name: 'M3', seed: 1337, gameMode: 'survival' });
    await g.waitForChunks();

    // Build a clean flat stone platform at y=99..100 for deterministic interaction testing
    for (let x = -4; x <= 4; x++) {
      for (let z = -4; z <= 4; z++) {
        g.setBlock(x, 99, z, 'stone');
        for (let y = 100; y <= 115; y++) {
          g.setBlock(x, y, z, 'air');
        }
      }
    }
    // Place target cobblestone wall in front of player (at z=-2)
    g.setBlock(0, 100, -2, 'cobblestone');
    g.setBlock(0, 101, -2, 'cobblestone');
    g.setBlock(1, 100, -2, 'oak_planks');
    await g.waitForChunks();

    g.setGameMode('survival');
    g.giveItem('stone_pickaxe', 1);
    g.giveItem('dirt', 1);
    g.giveItem('cobblestone', 1);
    g.giveItem('oak_planks', 16);
    g.teleport(0.5, 100.05, 0.5);
    g.setLook(0, -0.28);
    g.stepSimulation(0.2);
  });

  // Verify gravity landed cleanly on stone platform & raycast hits cobblestone
  const preState = await page.evaluate(() => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    return {
      player: g.getPlayerState(),
      target: g.getTargetBlock(),
    };
  });

  expect(preState.player.onGround).toBe(true);
  expect(preState.player.position.y).toBeCloseTo(100, 1);
  expect(preState.target?.blockKey).toBe('cobblestone');
  expect(preState.target?.position).toEqual({ x: 0, y: 101, z: -2 });

  const outDir = path.resolve('test-artifacts/m3');
  fs.mkdirSync(outDir, { recursive: true });

  // Hold left mouse down briefly to show mining crack overlay & particles!
  await page.mouse.move(640, 360);
  await page.mouse.down({ button: 'left' });
  await page.evaluate(() => {
    window.__GAME__?.stepSimulation(0.35);
  });
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'mining-cracks.png') });

  // Finish mining cobblestone without breaking the block underneath
  await page.evaluate(async () => {
    window.__GAME__?.stepSimulation(0.45);
    await window.__GAME__?.waitForChunks();
  });
  await page.mouse.up({ button: 'left' });

  const afterBreak = await page.evaluate(() => window.__GAME__?.getBlockAt(0, 101, -2));
  expect(afterBreak).toBe('air');

  // Switch hotbar slot 3 (oak_planks) and place block back via right click
  await page.keyboard.press('Digit4');
  await page.mouse.click(640, 360, { button: 'right' });
  await page.evaluate(async () => {
    window.__GAME__?.stepSimulation(0.05);
    await window.__GAME__?.waitForChunks();
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'placed-block-hud.png') });

  const afterPlace = await page.evaluate(() => window.__GAME__?.getBlockAt(0, 101, -2));
  expect(afterPlace).toBe('oak_planks');

  // Verify keyboard movement (W) + Sprint (Ctrl) moves player forward along -Z
  const zBeforeWalk = await page.evaluate(() => window.__GAME__?.getPlayerState().position.z ?? 0);
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ControlLeft');
  await page.evaluate(() => {
    window.__GAME__?.stepSimulation(0.35);
  });
  await page.keyboard.up('ControlLeft');
  await page.keyboard.up('KeyW');
  const zAfterWalk = await page.evaluate(() => window.__GAME__?.getPlayerState().position.z ?? 0);
  expect(zAfterWalk).toBeLessThan(zBeforeWalk - 0.5);

  expect(errors).toEqual([]);
});
