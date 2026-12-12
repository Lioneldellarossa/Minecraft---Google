import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('Phase 0 smoke test renders WebGL canvas and exposes __GAME__', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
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
  expect(debugState?.screen).toBe('phase0');
  expect(debugState?.mode).toBe('test');
  expect(debugState?.perf.meshTriangles).toBeGreaterThan(0);
  expect(errors).toEqual([]);

  const artifactDir = path.resolve('test-artifacts/phase0');
  fs.mkdirSync(artifactDir, { recursive: true });
  await page.screenshot({ path: path.join(artifactDir, 'smoke.png') });
});
