import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('Phase 0 smoke test renders WebGL canvas and exposes __GAME__', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#main-menu');

  const menuScreen = await page.evaluate(() => window.__GAME__?.getScreen() ?? null);
  expect(menuScreen).toBe('main_menu');

  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.startNewWorld({ name: 'Smoke', seed: 1337, gameMode: 'survival' });
  });
  await page.waitForSelector('#game-canvas');

  const debugState = await page.evaluate(() => {
    const g = window.__GAME__;
    if (!g) return null;
    return {
      screen: g.getScreen(),
      mode: g.mode,
      fps: g.getFps(),
      perf: g.getPerfStats(),
      player: g.getPlayerState(),
    };
  });

  expect(debugState).not.toBeNull();
  expect(debugState?.screen).toBe('playing');
  expect(debugState?.mode).toBe('test');
  expect(debugState?.perf.meshTriangles).toBeGreaterThan(0);
  expect(errors).toEqual([]);

  const artifactDir = path.resolve('test-artifacts/phase0');
  fs.mkdirSync(artifactDir, { recursive: true });
  await page.screenshot({ path: path.join(artifactDir, 'smoke.png') });
});
