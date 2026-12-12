import { cloneStack, type ItemStack } from './Inventory';

export interface ChestTileData {
  readonly key: string;
  readonly slots: (ItemStack | null)[];
}

export class ChestManager {
  private readonly chests = new Map<string, ChestTileData>();

  public get(key: string): ChestTileData | undefined {
    return this.chests.get(key);
  }

  public getOrCreate(key: string): ChestTileData {
    let chest = this.chests.get(key);
    if (!chest) {
      chest = {
        key,
        slots: new Array<ItemStack | null>(27).fill(null),
      };
      this.chests.set(key, chest);
    }
    return chest;
  }

  public remove(key: string): ChestTileData | undefined {
    const chest = this.chests.get(key);
    if (chest) {
      this.chests.delete(key);
    }
    return chest;
  }

  public getAll(): ChestTileData[] {
    return Array.from(this.chests.values()).map((c) => ({
      key: c.key,
      slots: c.slots.map((s) => cloneStack(s)),
    }));
  }

  public loadAll(items: readonly ChestTileData[]): void {
    this.chests.clear();
    for (const c of items) {
      this.chests.set(c.key, {
        key: c.key,
        slots: Array.from({ length: 27 }, (_, i) => cloneStack(c.slots[i] ?? null)),
      });
    }
  }
}
