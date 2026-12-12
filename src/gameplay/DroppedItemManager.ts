import { isSolidBlock } from '../blocks/BlockRegistry';
import type { BlockAccessor } from '../physics/VoxelRaycaster';
import { cloneStack, type Inventory, type ItemStack } from './Inventory';
import { getItemDef } from './ItemRegistry';

export interface DroppedItemEntity {
  readonly id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  stack: ItemStack;
  age: number;
  pickupDelay: number;
}

const GRAVITY = 20;
const MAGNET_RADIUS = 2.4;
const PICKUP_RADIUS = 1.05;
const MAX_AGE_SECONDS = 300;

export class DroppedItemManager {
  private readonly items: DroppedItemEntity[] = [];
  private nextId = 1;

  public spawn(
    x: number,
    y: number,
    z: number,
    stack: ItemStack,
    vx = 0,
    vy = 3.2,
    vz = 0,
    pickupDelay = 0.25,
  ): DroppedItemEntity {
    const entity: DroppedItemEntity = {
      id: `drop_${this.nextId++}`,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      stack: cloneStack(stack) ?? stack,
      age: 0,
      pickupDelay,
    };
    this.items.push(entity);
    return entity;
  }

  public getItems(): readonly DroppedItemEntity[] {
    return this.items;
  }

  public clear(): void {
    this.items.length = 0;
  }

  public loadAll(saved: readonly { x: number; y: number; z: number; stack: ItemStack }[]): void {
    this.items.length = 0;
    for (const s of saved) {
      this.spawn(s.x, s.y, s.z, s.stack, 0, 0, 0, 0);
    }
  }

  public update(
    dt: number,
    world: BlockAccessor,
    playerX: number,
    playerY: number,
    playerZ: number,
    inventory: Inventory,
  ): number {
    let pickedUpCount = 0;

    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (!item) continue;

      item.age += dt;
      if (item.age >= MAX_AGE_SECONDS) {
        this.items.splice(i, 1);
        continue;
      }
      if (item.pickupDelay > 0) {
        item.pickupDelay = Math.max(0, item.pickupDelay - dt);
      }

      // Gravity & simple block floor resting
      item.vy -= GRAVITY * dt;
      const nextX = item.x + item.vx * dt;
      const nextY = item.y + item.vy * dt;
      const nextZ = item.z + item.vz * dt;

      if (!isSolidBlock(world.getBlock(Math.floor(nextX), Math.floor(item.y + 0.1), Math.floor(item.z)))) {
        item.x = nextX;
      } else {
        item.vx = 0;
      }
      if (!isSolidBlock(world.getBlock(Math.floor(item.x), Math.floor(item.y + 0.1), Math.floor(nextZ)))) {
        item.z = nextZ;
      } else {
        item.vz = 0;
      }

      const floorY = Math.floor(nextY);
      if (item.vy <= 0 && isSolidBlock(world.getBlock(Math.floor(item.x), floorY, Math.floor(item.z)))) {
        item.y = floorY + 1;
        item.vy = 0;
        item.vx *= Math.max(0, 1 - 10 * dt);
        item.vz *= Math.max(0, 1 - 10 * dt);
      } else {
        item.y = nextY;
      }

      // Magnetic pull & pickup
      if (item.pickupDelay <= 0) {
        const dx = playerX - item.x;
        const dy = playerY + 0.8 - item.y;
        const dz = playerZ - item.z;
        const dist = Math.hypot(dx, dy, dz);

        if (dist <= PICKUP_RADIUS) {
          const leftover = inventory.addStack(item.stack);
          if (leftover === 0) {
            this.items.splice(i, 1);
            pickedUpCount++;
            continue;
          }
          if (leftover < item.stack.count) {
            item.stack.count = leftover;
            pickedUpCount++;
          }
        } else if (dist <= MAGNET_RADIUS && dist > 1e-4) {
          const pull = 7.5 * dt;
          item.x += (dx / dist) * pull;
          item.y += (dy / dist) * pull;
          item.z += (dz / dist) * pull;
        }
      }

      // Merge nearby identical stackable items
      const maxStack = getItemDef(item.stack.itemId)?.maxStack ?? 64;
      if (maxStack > 1 && item.stack.count < maxStack) {
        for (let j = i - 1; j >= 0; j--) {
          const other = this.items[j];
          if (!other || other.stack.itemId !== item.stack.itemId) continue;
          if (other.stack.count >= maxStack) continue;
          const d = Math.hypot(other.x - item.x, other.y - item.y, other.z - item.z);
          if (d < 0.9) {
            const move = Math.min(maxStack - other.stack.count, item.stack.count);
            other.stack.count += move;
            item.stack.count -= move;
            if (item.stack.count <= 0) {
              this.items.splice(i, 1);
              break;
            }
          }
        }
      }
    }

    return pickedUpCount;
  }
}
