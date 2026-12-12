import { BlockIds, getBlockDef } from '../blocks/BlockRegistry';
import { WORLD_HEIGHT } from '../core/constants';
import { updateLightOnBlockChange } from '../lighting/VoxelLighting';
import type { WorldStore } from '../world/WorldStore';

export interface SteamEvent {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const HORIZ_DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export class FluidSimulator {
  private readonly waterQueue: string[] = [];
  private readonly waterSet = new Set<string>();
  private readonly lavaQueue: string[] = [];
  private readonly lavaSet = new Set<string>();

  private waterTimer = 0;
  private lavaTimer = 0;

  public schedule(wx: number, wy: number, wz: number, store?: WorldStore): void {
    if (wy < 1 || wy >= WORLD_HEIGHT - 1) return;
    const id = store ? store.getBlock(wx, wy, wz) : -1;
    const key = `${wx},${wy},${wz}`;
    if ((id === -1 || id === BlockIds.WATER) && !this.waterSet.has(key)) {
      this.waterSet.add(key);
      this.waterQueue.push(key);
    }
    if ((id === -1 || id === BlockIds.LAVA) && !this.lavaSet.has(key)) {
      this.lavaSet.add(key);
      this.lavaQueue.push(key);
    }
  }

  public scheduleAround(wx: number, wy: number, wz: number, store?: WorldStore): void {
    this.schedule(wx, wy, wz, store);
    this.schedule(wx + 1, wy, wz, store);
    this.schedule(wx - 1, wy, wz, store);
    this.schedule(wx, wy + 1, wz, store);
    this.schedule(wx, wy - 1, wz, store);
    this.schedule(wx, wy, wz + 1, store);
    this.schedule(wx, wy, wz - 1, store);
  }

  public clear(): void {
    this.waterQueue.length = 0;
    this.waterSet.clear();
    this.lavaQueue.length = 0;
    this.lavaSet.clear();
  }

  public tick(dt: number, store: WorldStore): SteamEvent[] {
    const steamEvents: SteamEvent[] = [];

    this.waterTimer += dt;
    if (this.waterTimer >= 0.2) {
      this.waterTimer -= 0.2;
      this.processQueue(this.waterQueue, this.waterSet, BlockIds.WATER, 7, store, steamEvents);
    }

    this.lavaTimer += dt;
    if (this.lavaTimer >= 0.45) {
      this.lavaTimer -= 0.45;
      this.processQueue(this.lavaQueue, this.lavaSet, BlockIds.LAVA, 3, store, steamEvents);
    }

    return steamEvents;
  }

  private processQueue(
    queue: string[],
    queuedSet: Set<string>,
    fluidId: number,
    maxSpread: number,
    store: WorldStore,
    steamEvents: SteamEvent[],
  ): void {
    const batchCount = Math.min(queue.length, 64);
    for (let i = 0; i < batchCount; i++) {
      const key = queue.shift();
      if (!key) continue;
      queuedSet.delete(key);

      const parts = key.split(',');
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);

      const cur = store.getBlock(x, y, z);
      if (cur !== fluidId) continue;

      const meta = store.getMeta(x, y, z);
      const isSource = meta === 0;
      const isFalling = meta === 8;
      const level = isFalling ? 0 : meta & 0x07;

      // 1. Check immediate fluid reaction (Water + Lava)
      if (this.checkFluidMixing(x, y, z, fluidId, store, steamEvents)) {
        continue;
      }

      // 2. Verify flowing block still has supply (drain if disconnected)
      if (!isSource) {
        const hasSupply = this.hasFluidSupply(x, y, z, fluidId, isFalling, level, store);
        if (!hasSupply) {
          this.setWorldBlock(store, x, y, z, BlockIds.AIR, 0);
          this.scheduleAround(x, y, z, store);
          continue;
        }
      }

      // 3. Flow straight down first
      if (y > 1) {
        const below = store.getBlock(x, y - 1, z);
        if (this.tryMixTarget(x, y - 1, z, fluidId, store, steamEvents)) {
          continue;
        }
        if (below === BlockIds.AIR || (below !== fluidId && getBlockDef(below).replaceable && below !== BlockIds.WATER && below !== BlockIds.LAVA)) {
          this.setWorldBlock(store, x, y - 1, z, fluidId, 8);
          this.schedule(x, y - 1, z, store);
          continue;
        }
      }

      // 4. Spread horizontally if resting on solid ground (or source block)
      if (level < maxSpread) {
        const belowId = store.getBlock(x, y - 1, z);
        if (isSource || (belowId !== BlockIds.AIR && belowId !== fluidId)) {
          const nextLevel = level + 1;
          for (const [dx, dz] of HORIZ_DIRS) {
            const nx = x + dx;
            const nz = z + dz;
            if (!store.hasChunk(Math.floor(nx / 16), Math.floor(nz / 16))) continue;

            if (this.tryMixTarget(nx, y, nz, fluidId, store, steamEvents)) {
              continue;
            }
            const nId = store.getBlock(nx, y, nz);
            const nMeta = store.getMeta(nx, y, nz);
            if (nId === fluidId) {
              const nLevel = nMeta === 8 ? 0 : nMeta & 0x07;
              if (nLevel > nextLevel) {
                store.setMeta(nx, y, nz, nextLevel);
                this.schedule(nx, y, nz, store);
              }
            } else if (nId === BlockIds.AIR || (getBlockDef(nId).replaceable && nId !== BlockIds.WATER && nId !== BlockIds.LAVA)) {
              this.setWorldBlock(store, nx, y, nz, fluidId, nextLevel);
              this.schedule(nx, y, nz, store);
            }
          }
        }
      }
    }
  }

  private hasFluidSupply(
    x: number,
    y: number,
    z: number,
    fluidId: number,
    isFalling: boolean,
    level: number,
    store: WorldStore,
  ): boolean {
    const above = store.getBlock(x, y + 1, z);
    if (isFalling) {
      return above === fluidId;
    }
    if (above === fluidId) return true;
    for (const [dx, dz] of HORIZ_DIRS) {
      const nId = store.getBlock(x + dx, y, z + dz);
      if (nId !== fluidId) continue;
      const nMeta = store.getMeta(x + dx, y, z + dz);
      const nLevel = nMeta === 8 ? 0 : nMeta & 0x07;
      if (nLevel < level) return true;
    }
    return false;
  }

  private checkFluidMixing(
    x: number,
    y: number,
    z: number,
    fluidId: number,
    store: WorldStore,
    steamEvents: SteamEvent[],
  ): boolean {
    const opposite = fluidId === BlockIds.WATER ? BlockIds.LAVA : BlockIds.WATER;
    const dirs: readonly (readonly [number, number, number])[] = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    for (const [dx, dy, dz] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (store.getBlock(nx, ny, nz) === opposite) {
        return this.resolveWaterLavaCollision(
          fluidId === BlockIds.LAVA ? x : nx,
          fluidId === BlockIds.LAVA ? y : ny,
          fluidId === BlockIds.LAVA ? z : nz,
          store,
          steamEvents,
        );
      }
    }
    return false;
  }

  private tryMixTarget(
    tx: number,
    ty: number,
    tz: number,
    fluidId: number,
    store: WorldStore,
    steamEvents: SteamEvent[],
  ): boolean {
    const opposite = fluidId === BlockIds.WATER ? BlockIds.LAVA : BlockIds.WATER;
    if (store.getBlock(tx, ty, tz) !== opposite) return false;
    if (opposite === BlockIds.LAVA) {
      return this.resolveWaterLavaCollision(tx, ty, tz, store, steamEvents);
    }
    this.setWorldBlock(store, tx, ty, tz, BlockIds.COBBLESTONE, 0);
    steamEvents.push({ x: tx + 0.5, y: ty + 0.5, z: tz + 0.5 });
    this.scheduleAround(tx, ty, tz, store);
    return true;
  }

  private resolveWaterLavaCollision(
    lx: number,
    ly: number,
    lz: number,
    store: WorldStore,
    steamEvents: SteamEvent[],
  ): boolean {
    const lavaMeta = store.getMeta(lx, ly, lz);
    const resultBlock = lavaMeta === 0 ? BlockIds.OBSIDIAN : BlockIds.COBBLESTONE;
    this.setWorldBlock(store, lx, ly, lz, resultBlock, 0);
    steamEvents.push({ x: lx + 0.5, y: ly + 0.5, z: lz + 0.5 });
    this.scheduleAround(lx, ly, lz, store);
    return true;
  }

  private setWorldBlock(
    store: WorldStore,
    x: number,
    y: number,
    z: number,
    nextId: number,
    meta: number,
  ): void {
    const prevId = store.getBlock(x, y, z);
    store.setBlock(x, y, z, nextId);
    store.setMeta(x, y, z, meta);
    if (prevId === BlockIds.LAVA || nextId === BlockIds.LAVA) {
      updateLightOnBlockChange(store, x, y, z, prevId, nextId);
    }
  }
}
