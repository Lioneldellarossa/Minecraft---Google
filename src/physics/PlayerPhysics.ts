import { BlockIds, getBlockDef, isSolidBlock } from '../blocks/BlockRegistry';
import type { BlockAccessor } from './VoxelRaycaster';

export const PLAYER_HALF_WIDTH = 0.3;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT_STAND = 1.62;
export const EYE_HEIGHT_SNEAK = 1.42;

const GRAVITY = 28.0;
const JUMP_SPEED = 9.0;
const WALK_SPEED = 4.3;
const SPRINT_SPEED = 5.7;
const SNEAK_SPEED = 1.6;
const FLY_SPEED = 10.5;
const FLY_SPRINT_SPEED = 16.0;
const DOUBLE_TAP_WINDOW_MS = 280;
const EPS = 1e-4;

export interface PlayerInput {
  readonly forward: boolean;
  readonly backward: boolean;
  readonly left: boolean;
  readonly right: boolean;
  readonly jump: boolean;
  readonly sneak: boolean;
  readonly sprint: boolean;
  readonly jumpEdge: boolean;
}

export interface PlayerState {
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  onGround: boolean;
  inWater: boolean;
  headInWater: boolean;
  onLadder: boolean;
  isFlying: boolean;
  isSneaking: boolean;
  isSprinting: boolean;
  gameMode: 'survival' | 'creative';
  eyeHeight: number;
  fallDistance: number;
  lastJumpTapMs: number;
}

export function createInitialPlayerState(x = 0, y = 80, z = 0): PlayerState {
  return {
    position: { x, y, z },
    velocity: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    onGround: false,
    inWater: false,
    headInWater: false,
    onLadder: false,
    isFlying: false,
    isSneaking: false,
    isSprinting: false,
    gameMode: 'survival',
    eyeHeight: EYE_HEIGHT_STAND,
    fallDistance: 0,
    lastJumpTapMs: -1000,
  };
}

interface AabbBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

function getBlockCollisionBox(
  world: BlockAccessor,
  bx: number,
  by: number,
  bz: number,
): AabbBox | null {
  const id = world.getBlock(bx, by, bz);
  if (id === BlockIds.AIR) return null;
  const meta = world.getMeta(bx, by, bz);
  if (!isSolidBlock(id, meta)) return null;
  const def = getBlockDef(id);

  if (def.geometry === 'slab') {
    const top = (meta & 0x08) !== 0;
    return {
      minX: bx,
      minY: top ? by + 0.5 : by,
      minZ: bz,
      maxX: bx + 1,
      maxY: top ? by + 1 : by + 0.5,
      maxZ: bz + 1,
    };
  }

  return {
    minX: bx,
    minY: by,
    minZ: bz,
    maxX: bx + 1,
    maxY: by + 1,
    maxZ: bz + 1,
  };
}

function overlapsAabb(
  ax0: number,
  ay0: number,
  az0: number,
  ax1: number,
  ay1: number,
  az1: number,
  b: AabbBox,
): boolean {
  return (
    ax0 < b.maxX &&
    ax1 > b.minX &&
    ay0 < b.maxY &&
    ay1 > b.minY &&
    az0 < b.maxZ &&
    az1 > b.minZ
  );
}

function hasAnyCollision(
  world: BlockAccessor,
  px: number,
  py: number,
  pz: number,
): boolean {
  const minX = px - PLAYER_HALF_WIDTH;
  const maxX = px + PLAYER_HALF_WIDTH;
  const minY = py;
  const maxY = py + PLAYER_HEIGHT;
  const minZ = pz - PLAYER_HALF_WIDTH;
  const maxZ = pz + PLAYER_HALF_WIDTH;

  const bx0 = Math.floor(minX);
  const bx1 = Math.floor(maxX - EPS);
  const by0 = Math.floor(minY);
  const by1 = Math.floor(maxY - EPS);
  const bz0 = Math.floor(minZ);
  const bz1 = Math.floor(maxZ - EPS);

  for (let by = by0; by <= by1; by++) {
    for (let bz = bz0; bz <= bz1; bz++) {
      for (let bx = bx0; bx <= bx1; bx++) {
        const box = getBlockCollisionBox(world, bx, by, bz);
        if (box && overlapsAabb(minX, minY, minZ, maxX, maxY, maxZ, box)) {
          return true;
        }
      }
    }
  }
  return false;
}

export function doesBlockIntersectPlayer(
  px: number,
  py: number,
  pz: number,
  bx: number,
  by: number,
  bz: number,
): boolean {
  return (
    px - PLAYER_HALF_WIDTH + EPS < bx + 1 &&
    px + PLAYER_HALF_WIDTH - EPS > bx &&
    py + EPS < by + 1 &&
    py + PLAYER_HEIGHT - EPS > by &&
    pz - PLAYER_HALF_WIDTH + EPS < bz + 1 &&
    pz + PLAYER_HALF_WIDTH - EPS > bz
  );
}

function isSupportedAt(world: BlockAccessor, px: number, py: number, pz: number): boolean {
  return hasAnyCollision(world, px, py - 0.08, pz);
}

function resolveAxisY(state: PlayerState, world: BlockAccessor, dy: number): void {
  const px = state.position.x;
  const pz = state.position.z;
  let newY = state.position.y + dy;

  const minX = px - PLAYER_HALF_WIDTH + EPS;
  const maxX = px + PLAYER_HALF_WIDTH - EPS;
  const minZ = pz - PLAYER_HALF_WIDTH + EPS;
  const maxZ = pz + PLAYER_HALF_WIDTH - EPS;

  const bx0 = Math.floor(minX);
  const bx1 = Math.floor(maxX);
  const bz0 = Math.floor(minZ);
  const bz1 = Math.floor(maxZ);
  const by0 = Math.floor(newY);
  const by1 = Math.floor(newY + PLAYER_HEIGHT);

  let collidedGround = false;
  let collidedCeiling = false;

  for (let by = by0; by <= by1; by++) {
    for (let bz = bz0; bz <= bz1; bz++) {
      for (let bx = bx0; bx <= bx1; bx++) {
        const box = getBlockCollisionBox(world, bx, by, bz);
        if (!box) continue;
        if (overlapsAabb(minX, newY, minZ, maxX, newY + PLAYER_HEIGHT, maxZ, box)) {
          if (dy <= 0) {
            newY = Math.max(newY, box.maxY);
            collidedGround = true;
          } else {
            newY = Math.min(newY, box.minY - PLAYER_HEIGHT);
            collidedCeiling = true;
          }
        }
      }
    }
  }

  state.position.y = newY;
  if (collidedGround) {
    state.velocity.y = 0;
    state.onGround = true;
    if (state.isFlying) {
      state.isFlying = false;
    }
  } else {
    state.onGround = false;
  }
  if (collidedCeiling) {
    state.velocity.y = 0;
  }
}

function resolveAxisX(state: PlayerState, world: BlockAccessor, dx: number): void {
  let newX = state.position.x + dx;
  const py = state.position.y;
  const pz = state.position.z;

  const minY = py + EPS;
  const maxY = py + PLAYER_HEIGHT - EPS;
  const minZ = pz - PLAYER_HALF_WIDTH + EPS;
  const maxZ = pz + PLAYER_HALF_WIDTH - EPS;

  const bx0 = Math.floor(newX - PLAYER_HALF_WIDTH);
  const bx1 = Math.floor(newX + PLAYER_HALF_WIDTH);
  const by0 = Math.floor(minY);
  const by1 = Math.floor(maxY);
  const bz0 = Math.floor(minZ);
  const bz1 = Math.floor(maxZ);

  for (let by = by0; by <= by1; by++) {
    for (let bz = bz0; bz <= bz1; bz++) {
      for (let bx = bx0; bx <= bx1; bx++) {
        const box = getBlockCollisionBox(world, bx, by, bz);
        if (!box) continue;
        if (overlapsAabb(newX - PLAYER_HALF_WIDTH, minY, minZ, newX + PLAYER_HALF_WIDTH, maxY, maxZ, box)) {
          if (dx > 0) {
            newX = box.minX - PLAYER_HALF_WIDTH - EPS;
          } else if (dx < 0) {
            newX = box.maxX + PLAYER_HALF_WIDTH + EPS;
          }
          state.velocity.x = 0;
        }
      }
    }
  }

  state.position.x = newX;
}

function resolveAxisZ(state: PlayerState, world: BlockAccessor, dz: number): void {
  const px = state.position.x;
  const py = state.position.y;
  let newZ = state.position.z + dz;

  const minX = px - PLAYER_HALF_WIDTH + EPS;
  const maxX = px + PLAYER_HALF_WIDTH - EPS;
  const minY = py + EPS;
  const maxY = py + PLAYER_HEIGHT - EPS;

  const bx0 = Math.floor(minX);
  const bx1 = Math.floor(maxX);
  const by0 = Math.floor(minY);
  const by1 = Math.floor(maxY);
  const bz0 = Math.floor(newZ - PLAYER_HALF_WIDTH);
  const bz1 = Math.floor(newZ + PLAYER_HALF_WIDTH);

  for (let by = by0; by <= by1; by++) {
    for (let bz = bz0; bz <= bz1; bz++) {
      for (let bx = bx0; bx <= bx1; bx++) {
        const box = getBlockCollisionBox(world, bx, by, bz);
        if (!box) continue;
        if (overlapsAabb(minX, minY, newZ - PLAYER_HALF_WIDTH, maxX, maxY, newZ + PLAYER_HALF_WIDTH, box)) {
          if (dz > 0) {
            newZ = box.minZ - PLAYER_HALF_WIDTH - EPS;
          } else if (dz < 0) {
            newZ = box.maxZ + PLAYER_HALF_WIDTH + EPS;
          }
          state.velocity.z = 0;
        }
      }
    }
  }

  state.position.z = newZ;
}

export function stepPlayerPhysics(
  state: PlayerState,
  input: PlayerInput,
  world: BlockAccessor,
  dt: number,
  nowMs = 0,
): { readonly landedFallDistance: number } {
  const clampedDt = Math.min(0.05, Math.max(0, dt));
  if (clampedDt <= 0) return { landedFallDistance: 0 };

  // Creative double-tap Space toggle
  if (input.jumpEdge && state.gameMode === 'creative') {
    if (nowMs - state.lastJumpTapMs <= DOUBLE_TAP_WINDOW_MS) {
      state.isFlying = !state.isFlying;
      state.velocity.y = 0;
      state.lastJumpTapMs = -1000;
    } else {
      state.lastJumpTapMs = nowMs;
    }
  } else if (state.gameMode !== 'creative') {
    state.isFlying = false;
  }

  // Water & Ladder overlap detection
  const feetBlock = world.getBlock(
    Math.floor(state.position.x),
    Math.floor(state.position.y + 0.2),
    Math.floor(state.position.z),
  );
  const bodyBlock = world.getBlock(
    Math.floor(state.position.x),
    Math.floor(state.position.y + 0.9),
    Math.floor(state.position.z),
  );
  const headBlock = world.getBlock(
    Math.floor(state.position.x),
    Math.floor(state.position.y + state.eyeHeight),
    Math.floor(state.position.z),
  );

  state.inWater = feetBlock === BlockIds.WATER || bodyBlock === BlockIds.WATER;
  state.headInWater = headBlock === BlockIds.WATER;
  state.onLadder = feetBlock === BlockIds.LADDER || bodyBlock === BlockIds.LADDER;

  state.isSneaking = input.sneak && !state.isFlying;
  state.isSprinting = input.sprint && input.forward && !state.isSneaking;

  const targetEye = state.isSneaking ? EYE_HEIGHT_SNEAK : EYE_HEIGHT_STAND;
  state.eyeHeight += (targetEye - state.eyeHeight) * Math.min(1, clampedDt * 18);

  // Horizontal movement intent in XZ plane
  const fwdX = -Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);
  const rightX = Math.cos(state.yaw);
  const rightZ = -Math.sin(state.yaw);

  let wishX = 0;
  let wishZ = 0;
  if (input.forward) {
    wishX += fwdX;
    wishZ += fwdZ;
  }
  if (input.backward) {
    wishX -= fwdX;
    wishZ -= fwdZ;
  }
  if (input.right) {
    wishX += rightX;
    wishZ += rightZ;
  }
  if (input.left) {
    wishX -= rightX;
    wishZ -= rightZ;
  }

  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1e-6) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  let moveSpeed = WALK_SPEED;
  if (state.isFlying) {
    moveSpeed = state.isSprinting ? FLY_SPRINT_SPEED : FLY_SPEED;
  } else if (state.inWater) {
    moveSpeed = WALK_SPEED * 0.58;
  } else if (state.isSneaking) {
    moveSpeed = SNEAK_SPEED;
  } else if (state.isSprinting) {
    moveSpeed = SPRINT_SPEED;
  }

  const accel = state.onGround || state.isFlying ? 28 : 10;
  const targetVx = wishX * moveSpeed;
  const targetVz = wishZ * moveSpeed;
  state.velocity.x += (targetVx - state.velocity.x) * Math.min(1, accel * clampedDt);
  state.velocity.z += (targetVz - state.velocity.z) * Math.min(1, accel * clampedDt);

  // Vertical motion: Flight / Water / Ladder / Gravity + Jump
  if (state.isFlying) {
    let targetVy = 0;
    if (input.jump) targetVy += 8.5;
    if (input.sneak) targetVy -= 8.5;
    state.velocity.y += (targetVy - state.velocity.y) * Math.min(1, 14 * clampedDt);
    state.fallDistance = 0;
  } else if (state.onLadder) {
    if (input.jump || input.forward) {
      state.velocity.y = 3.6;
    } else if (input.sneak) {
      state.velocity.y = 0;
    } else {
      state.velocity.y = Math.max(-2.6, state.velocity.y - GRAVITY * 0.3 * clampedDt);
    }
    state.fallDistance = 0;
  } else if (state.inWater) {
    if (input.jump) {
      state.velocity.y = Math.min(4.5, state.velocity.y + 18 * clampedDt);
    } else if (input.sneak) {
      state.velocity.y = Math.max(-4.0, state.velocity.y - 14 * clampedDt);
    } else {
      state.velocity.y = Math.max(-3.0, state.velocity.y - GRAVITY * 0.22 * clampedDt);
    }
    state.velocity.y *= Math.max(0, 1 - 4.0 * clampedDt);
    state.fallDistance = 0;
  } else {
    if (input.jump && state.onGround) {
      state.velocity.y = JUMP_SPEED;
      state.onGround = false;
    }
    state.velocity.y -= GRAVITY * clampedDt;
    if (state.velocity.y < -55) state.velocity.y = -55;
  }

  // Track fall distance for Survival fall damage (M6)
  const prevY = state.position.y;
  const wasOnGround = state.onGround;

  resolveAxisY(state, world, state.velocity.y * clampedDt);

  let landedFallDistance = 0;
  if (!state.isFlying && !state.inWater && !state.onLadder) {
    if (state.position.y < prevY) {
      state.fallDistance += prevY - state.position.y;
    }
    if (!wasOnGround && state.onGround) {
      landedFallDistance = state.fallDistance;
      state.fallDistance = 0;
    } else if (state.onGround) {
      state.fallDistance = 0;
    }
  }

  // Horizontal movement with sneak-edge guard
  let dx = state.velocity.x * clampedDt;
  let dz = state.velocity.z * clampedDt;

  if (state.onGround && state.isSneaking && !state.isFlying) {
    if (dx !== 0 && !isSupportedAt(world, state.position.x + dx, state.position.y, state.position.z)) {
      dx = 0;
      state.velocity.x = 0;
    }
    if (dz !== 0 && !isSupportedAt(world, state.position.x, state.position.y, state.position.z + dz)) {
      dz = 0;
      state.velocity.z = 0;
    }
  }

  resolveAxisX(state, world, dx);
  resolveAxisZ(state, world, dz);

  return { landedFallDistance };
}
