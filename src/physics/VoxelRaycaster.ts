import { BlockIds, isFluidBlock } from '../blocks/BlockRegistry';
import { WORLD_HEIGHT } from '../core/constants';

export interface BlockAccessor {
  getBlock(wx: number, wy: number, wz: number): number;
  getMeta(wx: number, wy: number, wz: number): number;
}

export interface VoxelRaycastHit {
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly distance: number;
  readonly blockId: number;
}

export function rayDirFromYawPitch(yaw: number, pitch: number): {
  readonly x: number;
  readonly y: number;
  readonly z: number;
} {
  const cosPitch = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cosPitch,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosPitch,
  };
}

/**
 * 3D Voxel DDA (Amanatides & Woo) ray traversal up to maxDistance blocks.
 */
export function raycastVoxel(
  world: BlockAccessor,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDistance = 5,
): VoxelRaycastHit | null {
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-8) return null;
  const ndx = dx / len;
  const ndy = dy / len;
  const ndz = dz / len;

  let bx = Math.floor(ox);
  let by = Math.floor(oy);
  let bz = Math.floor(oz);

  const stepX = ndx >= 0 ? 1 : -1;
  const stepY = ndy >= 0 ? 1 : -1;
  const stepZ = ndz >= 0 ? 1 : -1;

  const tDeltaX = Math.abs(ndx) < 1e-8 ? Number.POSITIVE_INFINITY : Math.abs(1 / ndx);
  const tDeltaY = Math.abs(ndy) < 1e-8 ? Number.POSITIVE_INFINITY : Math.abs(1 / ndy);
  const tDeltaZ = Math.abs(ndz) < 1e-8 ? Number.POSITIVE_INFINITY : Math.abs(1 / ndz);

  let tMaxX =
    ndx >= 0
      ? (bx + 1 - ox) * tDeltaX
      : (ox - bx) * tDeltaX;
  let tMaxY =
    ndy >= 0
      ? (by + 1 - oy) * tDeltaY
      : (oy - by) * tDeltaY;
  let tMaxZ =
    ndz >= 0
      ? (bz + 1 - oz) * tDeltaZ
      : (oz - bz) * tDeltaZ;

  if (!Number.isFinite(tDeltaX)) tMaxX = Number.POSITIVE_INFINITY;
  if (!Number.isFinite(tDeltaY)) tMaxY = Number.POSITIVE_INFINITY;
  if (!Number.isFinite(tDeltaZ)) tMaxZ = Number.POSITIVE_INFINITY;

  let t = 0;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  for (let steps = 0; steps < 128; steps++) {
    if (by >= 0 && by < WORLD_HEIGHT) {
      const id = world.getBlock(bx, by, bz);
      if (id !== BlockIds.AIR && !isFluidBlock(id)) {
        return { bx, by, bz, nx, ny, nz, distance: t, blockId: id };
      }
    }

    if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
      t = tMaxX;
      if (t > maxDistance) break;
      bx += stepX;
      tMaxX += tDeltaX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (tMaxY <= tMaxZ) {
      t = tMaxY;
      if (t > maxDistance) break;
      by += stepY;
      tMaxY += tDeltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      t = tMaxZ;
      if (t > maxDistance) break;
      bz += stepZ;
      tMaxZ += tDeltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
  }

  return null;
}
