import { describe, expect, it } from 'vitest';
import { BlockIds } from '../../src/blocks/BlockRegistry';
import { ChunkColumn } from '../../src/world/ChunkColumn';
import { WorldStore } from '../../src/world/WorldStore';
import {
  recomputeInitialColumnLight,
  updateLightOnBlockChange,
} from '../../src/lighting/VoxelLighting';
import { evaluateSkyState } from '../../src/world/SkyTime';
import { meshSubChunk } from '../../src/meshing/ChunkMesher';
import { SoundEngine } from '../../src/audio/SoundEngine';

function createBoxRoomWorld(): WorldStore {
  const store = new WorldStore();
  for (let cx = -1; cx <= 1; cx++) {
    for (let cz = -1; cz <= 1; cz++) {
      const col = new ChunkColumn(cx, cz);
      // Floor at y=10, enclosed dark room at y=11..15 in chunk (0,0)
      for (let z = 0; z < 16; z++) {
        for (let x = 0; x < 16; x++) {
          col.setBlock(x, 10, z, BlockIds.STONE);
        }
      }
      store.setChunk(col);
    }
  }

  // Build dark enclosed cave room [x: 2..12, y: 11..14, z: 2..12] with stone roof at y=15
  for (let z = 2; z <= 12; z++) {
    for (let x = 2; x <= 12; x++) {
      store.setBlock(x, 15, z, BlockIds.STONE);
      for (let y = 11; y <= 14; y++) {
        if (x === 2 || x === 12 || z === 2 || z === 12) {
          store.setBlock(x, y, z, BlockIds.STONE);
        }
      }
    }
  }

  for (let cx = -1; cx <= 1; cx++) {
    for (let cz = -1; cz <= 1; cz++) {
      recomputeInitialColumnLight(store, cx, cz);
    }
  }

  return store;
}

describe('M4 Dual-Channel BFS Voxel Lighting', () => {
  it('propagates skyLight 15 outdoors and attenuates into shaded overhangs/dark rooms', () => {
    const store = createBoxRoomWorld();
    expect(store.getSkyLight(0, 11, 0)).toBe(15);
    // Inside sealed room center, skyLight should be 0
    expect(store.getSkyLight(7, 12, 7)).toBe(0);
    expect(store.getBlockLight(7, 12, 7)).toBe(0);

    // Breaking a skylight hole in roof propagates sunlight down and spreads horizontally
    store.setBlock(7, 15, 7, BlockIds.AIR);
    updateLightOnBlockChange(store, 7, 15, 7, BlockIds.STONE, BlockIds.AIR);
    expect(store.getSkyLight(7, 12, 7)).toBe(15);
    expect(store.getSkyLight(9, 12, 7)).toBe(13);
  });

  it('propagates blockLight 14 from torches via BFS and removes it cleanly on break', () => {
    const store = createBoxRoomWorld();
    store.setBlock(7, 11, 7, BlockIds.TORCH);
    updateLightOnBlockChange(store, 7, 11, 7, BlockIds.AIR, BlockIds.TORCH);

    expect(store.getBlockLight(7, 11, 7)).toBe(14);
    expect(store.getBlockLight(8, 11, 7)).toBe(13);
    expect(store.getBlockLight(10, 11, 7)).toBe(11);
    expect(store.getBlockLight(7, 11, 4)).toBe(11);

    // Break torch -> blockLight clears completely inside room
    store.setBlock(7, 11, 7, BlockIds.AIR);
    updateLightOnBlockChange(store, 7, 11, 7, BlockIds.TORCH, BlockIds.AIR);
    expect(store.getBlockLight(7, 11, 7)).toBe(0);
    expect(store.getBlockLight(8, 11, 7)).toBe(0);
  });

  it('preserves remaining light from nearby second torch when one torch is removed', () => {
    const store = createBoxRoomWorld();
    store.setBlock(5, 11, 7, BlockIds.TORCH);
    updateLightOnBlockChange(store, 5, 11, 7, BlockIds.AIR, BlockIds.TORCH);
    store.setBlock(9, 11, 7, BlockIds.TORCH);
    updateLightOnBlockChange(store, 9, 11, 7, BlockIds.AIR, BlockIds.TORCH);

    expect(store.getBlockLight(7, 11, 7)).toBe(12);

    // Remove left torch; right torch at x=9 must keep x=7 lit at 12
    store.setBlock(5, 11, 7, BlockIds.AIR);
    updateLightOnBlockChange(store, 5, 11, 7, BlockIds.TORCH, BlockIds.AIR);
    expect(store.getBlockLight(9, 11, 7)).toBe(14);
    expect(store.getBlockLight(7, 11, 7)).toBe(12);
    expect(store.getBlockLight(5, 11, 7)).toBe(10);
  });

  it('applies darker per-vertex AO in concave block corners than open flats', () => {
    const store = new WorldStore();
    const col = new ChunkColumn(0, 0);
    col.subChunks[0]?.light.fill(0xf0);
    // Floor at y=5, wall block at (5,6,5) creating a corner next to (6,5,5)
    for (let x = 4; x <= 7; x++) {
      for (let z = 4; z <= 7; z++) {
        col.setBlock(x, 5, z, BlockIds.STONE);
      }
    }
    col.setBlock(5, 6, 5, BlockIds.STONE);
    store.setChunk(col);

    const mesh = meshSubChunk({ center: col }, 0);
    const colors = mesh.opaque.colors;
    let minColor = 1;
    let maxColor = 0;
    for (let i = 0; i < colors.length; i += 3) {
      const c = colors[i] ?? 1;
      if (c < minColor) minColor = c;
      if (c > maxColor) maxColor = c;
    }
    expect(minColor).toBeLessThan(maxColor);
  });
});

describe('M4 Day/Night Cycle & Headless SoundEngine', () => {
  it('computes distinct sun intensity, sky colors, and star visibility across 24000 ticks', () => {
    const noon = evaluateSkyState(6000);
    const sunset = evaluateSkyState(12500);
    const midnight = evaluateSkyState(18000);
    const dawn = evaluateSkyState(500);

    expect(noon.phase).toBe('day');
    expect(noon.sunIntensity).toBeCloseTo(1.0, 1);
    expect(noon.starOpacity).toBe(0);

    expect(midnight.phase).toBe('night');
    expect(midnight.sunIntensity).toBeLessThan(0.25);
    expect(midnight.starOpacity).toBeGreaterThan(0.7);

    expect(sunset.phase).toBe('dusk');
    expect(dawn.phase).toBe('dawn');
    expect(noon.skyHex).not.toBe(midnight.skyHex);
  });

  it('handles SoundEngine material calls safely even without browser AudioContext', () => {
    const audio = new SoundEngine();
    expect(() => {
      audio.setMasterVolume(0.5);
      audio.playStep('stone');
      audio.playBreak('glass');
      audio.playPlace('wood');
      audio.playUiClick();
      audio.playHurt();
      audio.playPickup();
    }).not.toThrow();
  });
});
