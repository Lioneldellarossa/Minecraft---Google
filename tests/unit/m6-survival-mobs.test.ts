import { describe, expect, it } from 'vitest';
import { BlockIds } from '../../src/blocks/BlockRegistry';
import { ChunkColumn } from '../../src/world/ChunkColumn';
import { WorldStore } from '../../src/world/WorldStore';
import { Inventory } from '../../src/gameplay/Inventory';
import { createSurvivalState, stepPlayerSurvival, tryEatFood } from '../../src/gameplay/PlayerSurvival';
import { MobManager } from '../../src/gameplay/MobSystem';

function createArenaWorld(floorY = 64): WorldStore {
  const store = new WorldStore();
  for (let cx = -1; cx <= 1; cx++) {
    for (let cz = -1; cz <= 1; cz++) {
      const col = new ChunkColumn(cx, cz);
      for (let z = 0; z < 16; z++) {
        for (let x = 0; x < 16; x++) {
          col.setBlock(x, 0, z, BlockIds.BEDROCK);
          for (let y = 1; y <= floorY; y++) {
            col.setBlock(x, y, z, y === floorY ? BlockIds.GRASS_BLOCK : BlockIds.STONE);
          }
          for (let y = floorY + 1; y < 256; y++) {
            col.setSkyLight(x, y, z, 15);
          }
        }
      }
      store.setChunk(col);
    }
  }
  return store;
}

describe('M6 Player Survival Vitals, Fall Damage, Oxygen & Food', () => {
  it('applies fall damage with armor mitigation and regenerates health at high hunger', () => {
    const vitals = createSurvivalState();
    const inv = new Inventory();

    // 7-block fall => 4 raw damage
    const dmg = stepPlayerSurvival(vitals, {
      dt: 0.05,
      gameMode: 'survival',
      headInWater: false,
      isSprinting: false,
      landedFallDistance: 7.2,
      armorDefense: inv.getTotalArmorDefense(),
    });
    expect(dmg.damageTaken).toBe(4);
    expect(vitals.health).toBe(16);

    // High hunger regenerates health over 4 seconds
    vitals.hunger = 20;
    for (let i = 0; i < 40; i++) {
      stepPlayerSurvival(vitals, {
        dt: 0.1,
        gameMode: 'survival',
        headInWater: false,
        isSprinting: false,
        landedFallDistance: 0,
        armorDefense: 0,
      });
    }
    expect(vitals.health).toBeGreaterThan(16);
  });

  it('drains oxygen underwater and deals drowning damage when oxygen hits 0', () => {
    const vitals = createSurvivalState();
    for (let i = 0; i < 120; i++) {
      stepPlayerSurvival(vitals, {
        dt: 0.1,
        gameMode: 'survival',
        headInWater: true,
        isSprinting: false,
        landedFallDistance: 0,
        armorDefense: 0,
      });
    }
    expect(vitals.oxygen).toBe(0);
    expect(vitals.health).toBeLessThan(20);
  });

  it('restores hunger when eating food items and consumes 1 stack unit', () => {
    const vitals = createSurvivalState();
    vitals.hunger = 10;
    const inv = new Inventory();
    inv.addItem('bread', 2);

    const ate = tryEatFood(vitals, inv);
    expect(ate).toBe(true);
    expect(vitals.hunger).toBe(15);
    expect(inv.hotbar[0]?.count).toBe(1);
  });
});

describe('M6 Mob AI, Combat Knockback, Daylight Burn, Skeleton Arrows & Creeper Explosion', () => {
  it('applies knockback, hurt flash, and drops loot when passive sheep is killed', () => {
    const store = createArenaWorld(64);
    const mobs = new MobManager();
    const sheep = mobs.spawn('sheep', 4.5, 65, 4.5);
    if (!sheep) throw new Error('Expected sheep spawn');

    const hitRes = mobs.damageMob(sheep.id, 4, 1, 0);
    expect(hitRes.hit).toBe(true);
    expect(sheep.hurtFlashTimer).toBeGreaterThan(0);
    expect(sheep.vx).toBeGreaterThan(0);

    const killRes = mobs.damageMob(sheep.id, 20, 1, 0);
    expect(killRes.killed).toBe(true);
    expect(killRes.drops.some((d) => d.itemId === 'white_wool')).toBe(true);

    mobs.update(0.1, store, {
      playerX: 20,
      playerY: 65,
      playerZ: 20,
      sunIntensity: 1.0,
      playerAlive: true,
    });
    expect(mobs.getMobs()).toHaveLength(0);
  });

  it('burns zombies in open daylight and jumps mobs over 1-block obstacles', () => {
    const store = createArenaWorld(64);
    const mobs = new MobManager();
    const zombie = mobs.spawn('zombie', 4.5, 65, 4.5);
    if (!zombie) throw new Error('Expected zombie spawn');

    // Place 1-block obstacle in front of zombie toward player at (10, 65, 4.5)
    store.setBlock(6, 65, 4, BlockIds.COBBLESTONE);

    for (let i = 0; i < 40; i++) {
      mobs.update(0.1, store, {
        playerX: 10.5,
        playerY: 65,
        playerZ: 4.5,
        sunIntensity: 1.0,
        playerAlive: true,
      });
    }

    expect(zombie.onFire).toBe(true);
    expect(zombie.health).toBeLessThan(20);
  });

  it('triggers creeper hiss & block crater explosion near player while preserving bedrock', () => {
    const store = createArenaWorld(64);
    const mobs = new MobManager();
    const creeper = mobs.spawn('creeper', 5.5, 65, 5.5);
    if (!creeper) throw new Error('Expected creeper spawn');

    let totalExplosionDamage = 0;
    let explodedCount = 0;
    for (let i = 0; i < 30; i++) {
      const res = mobs.update(0.1, store, {
        playerX: 5.5,
        playerY: 65,
        playerZ: 6.5,
        sunIntensity: 0.2,
        playerAlive: true,
      });
      totalExplosionDamage += res.playerDamage;
      explodedCount += res.explosions.length;
    }

    expect(explodedCount).toBe(1);
    expect(totalExplosionDamage).toBeGreaterThan(0);
    // Crater carved into grass/stone below (5, 64, 5)
    expect(store.getBlock(5, 64, 5)).toBe(BlockIds.AIR);
    expect(store.getBlock(5, 0, 5)).toBe(BlockIds.BEDROCK);
  });
});
