import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('M8 supports main menu, F3 overlay, settings, and IndexedDB save/load/delete', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  const outDir = path.resolve('test-artifacts/m8');
  fs.mkdirSync(outDir, { recursive: true });

  await page.goto('/');
  await page.waitForSelector('#main-menu', { state: 'visible' });
  await expect(page.locator('#saved-worlds-list')).toContainText(
    'Noch keine gespeicherten Welten vorhanden.',
  );
  await page.screenshot({ path: path.join(outDir, 'main-menu.png') });

  // Create new world through UI inputs
  await page.fill('#world-name-input', 'Abenteuerwelt');
  await page.fill('#world-seed-input', '4242');
  await page.selectOption('#world-mode-select', 'survival');
  await page.click('#create-world-btn');

  await page.waitForSelector('#game-canvas');
  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.waitForChunks();
  });

  // Toggle F3 Debug Overlay on and verify metrics
  await page.keyboard.press('F3');
  await page.waitForSelector('#f3-overlay', { state: 'visible' });
  await page.waitForTimeout(250);
  const f3Text = await page.locator('#f3-overlay').innerText();
  expect(f3Text).toContain('VoxelCraft');
  expect(f3Text).toContain('FPS:');
  expect(f3Text).toContain('XYZ:');
  expect(f3Text).toContain('Chunk:');
  expect(f3Text).toContain('Biom:');
  expect(f3Text).toContain('Licht:');
  expect(f3Text).toContain('Dreiecke:');
  expect(f3Text).toContain('Zeit: Tag');
  await page.screenshot({ path: path.join(outDir, 'f3-overlay.png') });
  await page.keyboard.press('F3');
  await page.waitForSelector('#f3-overlay', { state: 'hidden' });

  // Build persistent markers + chest and store items via real UI
  const targetKey = await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    for (let x = 6; x <= 12; x++) {
      for (let z = 6; z <= 12; z++) {
        g.setBlock(x, 100, z, 'stone');
        for (let y = 101; y <= 108; y++) {
          g.setBlock(x, y, z, 'air');
        }
      }
    }
    g.setBlock(8, 101, 10, 'obsidian');
    g.setBlock(9, 101, 10, 'diamond_ore');
    g.setBlock(10, 101, 10, 'chest', 0);
    g.setTime(1000);
    g.giveItem('coal', 12);

    const px = 8.5;
    const py = 101.05;
    const pz = 8.2;
    g.teleport(px, py, pz);
    const dx = 10.5 - px;
    const dy = 101.5 - (py + 1.62);
    const dz = 10.5 - pz;
    g.setLook(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    g.stepSimulation(0.05);
    await g.waitForChunks();
    return g.getTargetBlock()?.blockKey ?? null;
  });
  expect(targetKey).toBe('chest');

  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForSelector('#inventory-modal', { state: 'visible' });
  await page
    .locator('[data-slot-kind="hotbar"][data-slot-index="0"]')
    .dispatchEvent('mousedown', { button: 0, shiftKey: true });
  await page.waitForTimeout(80);
  await page.keyboard.press('KeyE');
  await page.waitForSelector('#inventory-modal', { state: 'hidden' });

  // Aim at obsidian/diamond/chest diorama before pausing
  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    g.setLook(Math.atan2(-0.8, -2.3), -0.32);
    g.stepSimulation(0.05);
    await g.waitForChunks();
  });

  // Pause & Settings Menu
  await page.keyboard.press('Escape');
  await page.waitForSelector('#pause-modal', { state: 'visible' });
  await page.click('#open-settings-btn');
  await page.waitForSelector('#setting-rd', { state: 'visible' });
  await page.locator('#setting-fov').fill('82');
  await page.locator('#setting-rd').fill('6');
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'pause-settings.png') });

  await page.click('#settings-back-btn');
  await page.click('#save-world-btn');
  await page.waitForSelector('#save-status-banner', { state: 'visible' });
  await expect(page.locator('#save-status-banner')).toContainText('Welt erfolgreich gespeichert!');
  await page.click('#quit-menu-btn');
  await page.waitForSelector('#main-menu', { state: 'visible' });

  // Full page reload -> IndexedDB restore -> verify blocks, player, settings, and chest
  await page.reload();
  await page.waitForSelector('#main-menu', { state: 'visible' });
  await expect(page.locator('#saved-worlds-list')).toContainText('Abenteuerwelt');
  await expect(page.locator('#saved-worlds-list')).toContainText('Seed: 4242');

  await page.click('.load-world-btn');
  await page.waitForSelector('#game-canvas');
  await page.evaluate(async () => {
    await window.__GAME__?.waitForChunks();
  });
  await page.waitForTimeout(200);

  const restored = await page.evaluate(() => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    return {
      player: g.getPlayerState(),
      fov: g.getCameraState().fov,
      obsidian: g.getBlockAt(8, 101, 10),
      diamond: g.getBlockAt(9, 101, 10),
      chest: g.getBlockAt(10, 101, 10),
    };
  });

  expect(restored.obsidian).toBe('obsidian');
  expect(restored.diamond).toBe('diamond_ore');
  expect(restored.chest).toBe('chest');
  expect(restored.player.position.x).toBeCloseTo(8.5, 0);
  expect(restored.player.position.z).toBeCloseTo(8.2, 0);
  expect(restored.player.position.y).toBeGreaterThanOrEqual(100.9);
  expect(Math.round(restored.fov)).toBe(82);

  await page.screenshot({ path: path.join(outDir, 'reloaded-world.png') });

  // Verify chest slot items survived reload
  const chestTargetAfter = await page.evaluate(() => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    const p = g.getPlayerState().position;
    const dx = 10.5 - p.x;
    const dy = 101.5 - (p.y + 1.62);
    const dz = 10.5 - p.z;
    g.setLook(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    g.stepSimulation(0.05);
    return g.getTargetBlock()?.blockKey ?? null;
  });
  expect(chestTargetAfter).toBe('chest');
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForSelector('#inventory-modal', { state: 'visible' });
  await expect(page.locator('#inventory-modal [title="Kohle"]')).toHaveText('12');
  await page.keyboard.press('KeyE');

  // Quit & delete saved world cleanly
  await page.keyboard.press('Escape');
  await page.waitForSelector('#pause-modal', { state: 'visible' });
  await page.click('#quit-menu-btn');
  await page.waitForSelector('#main-menu', { state: 'visible' });
  await page.click('.delete-world-btn');
  await expect(page.locator('#saved-worlds-list')).toContainText(
    'Noch keine gespeicherten Welten vorhanden.',
  );

  expect(errors).toEqual([]);
});

test('M8 passes Render Distance 8 chunk-streaming geometry leak and performance audit', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#main-menu', { state: 'visible' });
  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.startNewWorld({ name: 'Audit RD8', seed: 1337, gameMode: 'creative' });
  });
  await page.waitForSelector('#game-canvas');
  await page.waitForTimeout(200);

  const stops = [
    { x: 0, y: 112, z: 0 },
    { x: 64, y: 112, z: 0 },
    { x: 128, y: 112, z: 64 },
    { x: 192, y: 112, z: 128 },
    { x: 256, y: 112, z: 192 },
    { x: 0, y: 112, z: 0 },
  ];

  const samples: { loadedChunks: number; geometries: number; meshTriangles: number; drawCalls: number; simMs: number }[] = [];
  for (const s of stops) {
    const perf = await page.evaluate(async (pos) => {
      const g = window.__GAME__;
      if (!g) throw new Error('Missing __GAME__');
      g.teleport(pos.x, pos.y, pos.z);
      const t0 = performance.now();
      g.stepSimulation(1 / 60);
      const simMs = performance.now() - t0;
      await g.waitForChunks();
      return { ...g.getPerfStats(), simMs };
    }, s);
    await page.waitForTimeout(100);
    samples.push({
      loadedChunks: perf.loadedChunks,
      geometries: perf.geometries ?? 0,
      meshTriangles: perf.meshTriangles,
      drawCalls: perf.drawCalls,
      simMs: perf.simMs,
    });
  }

  const base = samples[0];
  const last = samples[samples.length - 1];
  expect(base).toBeDefined();
  expect(last).toBeDefined();
  const maxGeo = Math.max(...samples.map((s) => s.geometries));
  const avgSimMs = samples.reduce((sum, s) => sum + s.simMs, 0) / samples.length;

  // RD=8 radial disk (dx^2 + dz^2 <= 72) loads 225 chunks; hysteresis band caps <= 290 with full geometry disposal
  expect(base?.loadedChunks ?? 0).toBeGreaterThanOrEqual(220);
  expect(last?.loadedChunks ?? 0).toBeLessThanOrEqual(290);
  expect(maxGeo).toBeLessThanOrEqual((base?.geometries ?? 0) + 160);
  expect(last?.geometries ?? 0).toBeLessThanOrEqual((base?.geometries ?? 0) + 120);
  expect(avgSimMs).toBeLessThan(16);
  expect(errors).toEqual([]);
});
