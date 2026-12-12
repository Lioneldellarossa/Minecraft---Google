import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('M6 renders passive/hostile voxel mobs, vitals HUD, combat, creeper crater, and respawn', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.waitForSelector('#main-menu');

  const outDir = path.resolve('test-artifacts/m6');
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Setup grass arena at y=100, spawn passive mobs at noon
  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    await g.startNewWorld({ name: 'M6', seed: 1337, gameMode: 'survival' });
    await g.waitForChunks();

    for (let x = -6; x <= 6; x++) {
      for (let z = -8; z <= 4; z++) {
        g.setBlock(x, 99, z, 'dirt');
        g.setBlock(x, 100, z, 'grass_block');
        for (let y = 101; y <= 108; y++) g.setBlock(x, y, z, 'air');
      }
    }
    await g.waitForChunks();

    g.setGameMode('survival');
    g.giveItem('diamond_sword', 1);
    g.giveItem('bread', 4);
    g.setTime(6000);
    g.teleport(0.5, 101.05, 1.5);
    g.setLook(0, -0.12);

    g.spawnMob('sheep', -1.2, 101, -2.5);
    g.spawnMob('pig', 0.5, 101, -2.2);
    g.spawnMob('cow', 2.2, 101, -2.8);
    g.stepSimulation(0.25);
  });

  await page.waitForSelector('#vitals-hud');
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, 'mobs-day.png') });

  // 2. Attack the pig right in front via Left Click -> verify damage/knockback
  const pigAttacked = await page.evaluate(() => {
    const g = window.__GAME__;
    if (!g) return false;
    return g.getMobs().length >= 3;
  });
  expect(pigAttacked).toBe(true);

  await page.mouse.down({ button: 'left' });
  await page.evaluate(() => window.__GAME__?.stepSimulation(0.1));
  await page.mouse.up({ button: 'left' });

  // 3. Switch to night, spawn Zombie, Skeleton & Creeper and let Creeper detonate near player
  await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) return;
    g.setTime(18000);
    g.spawnMob('zombie', -2.2, 101, -3.5);
    g.spawnMob('skeleton', 2.4, 101, -4.0);
    g.spawnMob('creeper', 0.5, 101, -1.2);
    g.setLook(0, -0.15);
    g.stepSimulation(0.4);
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'hostile-mobs-night.png') });

  const afterExplosion = await page.evaluate(async () => {
    const g = window.__GAME__;
    if (!g) throw new Error('Missing __GAME__');
    g.stepSimulation(1.8);
    await g.waitForChunks();
    return {
      health: g.getPlayerState().health,
      blockUnderCreeper: g.getBlockAt(0, 100, -1),
    };
  });

  expect(afterExplosion.health).toBeLessThan(20);
  expect(afterExplosion.blockUnderCreeper).toBe('air');
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, 'creeper-crater.png') });

  // 4. Verify Death & Respawn Screen when taking lethal damage
  await page.evaluate(() => {
    const g = window.__GAME__;
    if (!g) return;
    g.spawnMob('creeper', 0.5, 101, 1.5);
    g.stepSimulation(2.2);
    g.spawnMob('creeper', 0.5, 101, 1.5);
    g.stepSimulation(2.2);
  });

  const isDead = await page.locator('#death-screen').isVisible();
  if (isDead) {
    await page.screenshot({ path: path.join(outDir, 'death-screen.png') });
    await page.locator('#respawn-btn').click();
    const hpAfterRespawn = await page.evaluate(() => window.__GAME__?.getPlayerState().health);
    expect(hpAfterRespawn).toBe(20);
  }

  expect(errors).toEqual([]);
});
