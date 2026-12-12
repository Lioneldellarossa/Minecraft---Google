import { cloneStack, createItemStack, type ItemStack } from './Inventory';
import { getItemDef, getSmeltResult } from './ItemRegistry';

export const FURNACE_COOK_DURATION = 4.0;

export interface FurnaceTileData {
  readonly key: string;
  input: ItemStack | null;
  fuel: ItemStack | null;
  output: ItemStack | null;
  burnTime: number;
  burnDuration: number;
  cookTime: number;
  cookDuration: number;
}

export interface FurnaceLitChange {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lit: boolean;
}

export class FurnaceManager {
  private readonly furnaces = new Map<string, FurnaceTileData>();

  public get(key: string): FurnaceTileData | undefined {
    return this.furnaces.get(key);
  }

  public getOrCreate(key: string): FurnaceTileData {
    let f = this.furnaces.get(key);
    if (!f) {
      f = {
        key,
        input: null,
        fuel: null,
        output: null,
        burnTime: 0,
        burnDuration: 0,
        cookTime: 0,
        cookDuration: FURNACE_COOK_DURATION,
      };
      this.furnaces.set(key, f);
    }
    return f;
  }

  public remove(key: string): FurnaceTileData | undefined {
    const f = this.furnaces.get(key);
    if (f) this.furnaces.delete(key);
    return f;
  }

  public getAll(): FurnaceTileData[] {
    return Array.from(this.furnaces.values()).map((f) => ({
      key: f.key,
      input: cloneStack(f.input),
      fuel: cloneStack(f.fuel),
      output: cloneStack(f.output),
      burnTime: f.burnTime,
      burnDuration: f.burnDuration,
      cookTime: f.cookTime,
      cookDuration: f.cookDuration,
    }));
  }

  public loadAll(items: readonly FurnaceTileData[]): void {
    this.furnaces.clear();
    for (const f of items) {
      this.furnaces.set(f.key, {
        key: f.key,
        input: cloneStack(f.input),
        fuel: cloneStack(f.fuel),
        output: cloneStack(f.output),
        burnTime: f.burnTime,
        burnDuration: f.burnDuration,
        cookTime: f.cookTime,
        cookDuration: f.cookDuration,
      });
    }
  }

  public tick(dt: number): FurnaceLitChange[] {
    const changes: FurnaceLitChange[] = [];

    for (const f of this.furnaces.values()) {
      const wasLit = f.burnTime > 0;
      if (f.burnTime > 0) {
        f.burnTime = Math.max(0, f.burnTime - dt);
      }

      const smeltOut = f.input ? getSmeltResult(f.input.itemId) : undefined;
      const canPlaceOutput =
        smeltOut !== undefined &&
        (!f.output ||
          (f.output.itemId === smeltOut &&
            f.output.count < (getItemDef(smeltOut)?.maxStack ?? 64)));

      if (f.burnTime <= 0 && canPlaceOutput && f.fuel) {
        const fuelSec = getItemDef(f.fuel.itemId)?.fuelSeconds ?? 0;
        if (fuelSec > 0) {
          f.burnTime = fuelSec;
          f.burnDuration = fuelSec;
          f.fuel.count -= 1;
          if (f.fuel.count <= 0) f.fuel = null;
        }
      }

      if (f.burnTime > 0 && canPlaceOutput && smeltOut && f.input) {
        f.cookTime += dt;
        if (f.cookTime >= f.cookDuration) {
          f.cookTime -= f.cookDuration;
          f.input.count -= 1;
          if (f.input.count <= 0) f.input = null;
          if (!f.output) {
            f.output = createItemStack(smeltOut, 1);
          } else {
            f.output.count += 1;
          }
        }
      } else {
        f.cookTime = 0;
      }

      const isLit = f.burnTime > 0;
      if (wasLit !== isLit) {
        const parts = f.key.split(',');
        changes.push({
          x: Number(parts[0]),
          y: Number(parts[1]),
          z: Number(parts[2]),
          lit: isLit,
        });
      }
    }

    return changes;
  }
}
