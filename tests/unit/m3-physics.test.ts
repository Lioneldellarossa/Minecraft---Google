import { describe, expect, it } from 'vitest';
import { BlockIds } from '../../src/blocks/BlockRegistry';
import { ChunkColumn } from '../../src/world/ChunkColumn';
import { WorldStore } from '../../src/world/WorldStore';
import { raycastVoxel } from '../../src/physics/VoxelRaycaster';
import {
  createInitialPlayerState,
  doesBlockIntersectPlayer,
  stepPlayerPhysics,
  type PlayerInput,
} from '../../src/physics/PlayerPhysics';

function createFlatTestWorld(floorY = 10): WorldStore {
  const store = new WorldStore();
  for (let cx = -1; cx <= 1; cx++) {
    for (let cz = -1; cz <= 1; cz++) {
      const col = new ChunkColumn(cx, cz);
      for (let z = 0; z < 16; z++) {
        for (let x = 0; x < 16; x++) {
          for (let y = 0; y <= floorY; y++) {
            col.setBlock(x, y, z, BlockIds.STONE);
          }
        }
      }
      store.setChunk(col);
    }
  }
  return store;
}

const emptyInput: PlayerInput = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jump: false,
  sneak: false,
  sprint: false,
  jumpEdge: false,
};

describe('M3 3D Voxel DDA Raycaster', () => {
  it('hits nearest solid block within 5 blocks and reports exact face normal', () => {
    const store = createFlatTestWorld(10);
    store.setBlock(4, 12, 0, BlockIds.OAK_LOG);

    // Ray from (0.5, 12.5, 0.5) looking +X
    const hit = raycastVoxel(store, 0.5, 12.5, 0.5, 1, 0, 0, 5);
    expect(hit).not.toBeNull();
    expect(hit?.bx).toBe(4);
    expect(hit?.by).toBe(12);
    expect(hit?.bz).toBe(0);
    expect(hit?.nx).toBe(-1);
    expect(hit?.ny).toBe(0);
    expect(hit?.nz).toBe(0);
    expect(hit?.blockId).toBe(BlockIds.OAK_LOG);
  });

  it('returns null when target block is beyond max reach', () => {
    const store = createFlatTestWorld(10);
    store.setBlock(8, 12, 0, BlockIds.STONE);

    const hit = raycastVoxel(store, 0.5, 12.5, 0.5, 1, 0, 0, 5);
    expect(hit).toBeNull();
  });

  it('ignores water and air when raycasting solid blocks', () => {
    const store = createFlatTestWorld(10);
    store.setBlock(2, 12, 0, BlockIds.WATER);
    store.setBlock(3, 12, 0, BlockIds.GLASS);

    const hit = raycastVoxel(store, 0.5, 12.5, 0.5, 1, 0, 0, 5);
    expect(hit?.bx).toBe(3);
    expect(hit?.blockId).toBe(BlockIds.GLASS);
  });
});

describe('M3 Player AABB Physics, Sneak Edge Clamp, Swimming & Creative Flight', () => {
  it('applies gravity and lands cleanly on solid floor', () => {
    const store = createFlatTestWorld(10);
    const player = createInitialPlayerState(4.5, 14, 4.5);

    for (let i = 0; i < 120; i++) {
      stepPlayerPhysics(player, emptyInput, store, 1 / 60);
    }

    expect(player.onGround).toBe(true);
    expect(player.position.y).toBeCloseTo(11, 2);
    expect(player.velocity.y).toBe(0);
  });

  it('slides cleanly along walls on X and Z without tunneling', () => {
    const store = createFlatTestWorld(10);
    // Wall along x = 6
    for (let y = 11; y <= 13; y++) {
      for (let z = 0; z < 10; z++) {
        store.setBlock(6, y, z, BlockIds.STONE);
      }
    }
    const player = createInitialPlayerState(5.2, 11, 4.5);
    player.onGround = true;
    // Look diagonally toward (+X, +Z): yaw = -3*PI/4 -> forward = (+0.707, +0.707)
    player.yaw = (-3 * Math.PI) / 4;

    const input: PlayerInput = { ...emptyInput, forward: true };
    for (let i = 0; i < 40; i++) {
      stepPlayerPhysics(player, input, store, 1 / 60);
    }

    // Stopped before wall x=6 (with half-width 0.3 -> max center x = 5.7), yet slid along +Z!
    expect(player.position.x).toBeLessThanOrEqual(5.701);
    expect(player.position.z).toBeGreaterThan(5.0);
  });

  it('prevents falling off block ledges while sneaking', () => {
    const store = new WorldStore();
    const col = new ChunkColumn(0, 0);
    // Build a narrow 2x2 platform at y=10 surrounded by air
    col.setBlock(4, 10, 4, BlockIds.STONE);
    col.setBlock(5, 10, 4, BlockIds.STONE);
    store.setChunk(col);

    const player = createInitialPlayerState(4.5, 11, 4.5);
    player.onGround = true;
    player.yaw = -Math.PI / 2; // +X forward

    const sneakWalk: PlayerInput = { ...emptyInput, forward: true, sneak: true };
    for (let i = 0; i < 120; i++) {
      stepPlayerPhysics(player, sneakWalk, store, 1 / 60);
    }

    expect(player.onGround).toBe(true);
    expect(player.position.y).toBeCloseTo(11, 2);
    expect(player.position.x).toBeLessThanOrEqual(6.35);
  });

  it('supports jumping, water swimming, and creative double-space flying', () => {
    const store = createFlatTestWorld(10);
    const player = createInitialPlayerState(4.5, 11, 4.5);
    player.onGround = true;

    // Jump
    stepPlayerPhysics(player, { ...emptyInput, jump: true, jumpEdge: true }, store, 1 / 60);
    expect(player.velocity.y).toBeGreaterThan(5);

    // Creative double-tap flight
    player.gameMode = 'creative';
    stepPlayerPhysics(player, { ...emptyInput, jump: true, jumpEdge: true }, store, 1 / 60, 100);
    stepPlayerPhysics(player, { ...emptyInput, jump: true, jumpEdge: true }, store, 1 / 60, 220);
    expect(player.isFlying).toBe(true);

    const yBefore = player.position.y;
    for (let i = 0; i < 20; i++) {
      stepPlayerPhysics(player, { ...emptyInput, jump: true }, store, 1 / 60, 300 + i * 16);
    }
    expect(player.position.y).toBeGreaterThan(yBefore + 0.5);

    // Swimming in water pool
    const waterPlayer = createInitialPlayerState(4.5, 12, 4.5);
    for (let y = 11; y <= 14; y++) {
      store.setBlock(4, y, 4, BlockIds.WATER);
    }
    stepPlayerPhysics(waterPlayer, { ...emptyInput, jump: true }, store, 1 / 60, 500);
    expect(waterPlayer.inWater).toBe(true);
    expect(waterPlayer.velocity.y).toBeGreaterThan(0);
  });

  it('detects player self-intersection before placing a solid block', () => {
    expect(doesBlockIntersectPlayer(4.5, 11, 4.5, 4, 11, 4)).toBe(true);
    expect(doesBlockIntersectPlayer(4.5, 11, 4.5, 4, 12, 4)).toBe(true);
    expect(doesBlockIntersectPlayer(4.5, 11, 4.5, 6, 11, 4)).toBe(false);
  });
});
