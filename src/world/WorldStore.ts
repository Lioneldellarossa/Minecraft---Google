import { BlockIds } from '../blocks/BlockRegistry';
import { WORLD_HEIGHT } from '../core/constants';
import { chunkKey, worldToChunkCoord, worldToLocalCoord } from '../core/coords';
import type { ChunkColumn } from './ChunkColumn';

export class WorldStore {
  private readonly chunks = new Map<string, ChunkColumn>();

  public getChunk(cx: number, cz: number): ChunkColumn | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  public setChunk(chunk: ChunkColumn): void {
    this.chunks.set(chunkKey(chunk.cx, chunk.cz), chunk);
  }

  public removeChunk(cx: number, cz: number): ChunkColumn | undefined {
    const key = chunkKey(cx, cz);
    const existing = this.chunks.get(key);
    if (existing) {
      this.chunks.delete(key);
    }
    return existing;
  }

  public hasChunk(cx: number, cz: number): boolean {
    return this.chunks.has(chunkKey(cx, cz));
  }

  public getAllChunks(): IterableIterator<ChunkColumn> {
    return this.chunks.values();
  }

  public getChunkCount(): number {
    return this.chunks.size;
  }

  public clear(): void {
    this.chunks.clear();
  }

  public getBlock(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= WORLD_HEIGHT) return BlockIds.AIR;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return BlockIds.AIR;
    return chunk.getBlock(worldToLocalCoord(wx), Math.floor(wy), worldToLocalCoord(wz));
  }

  public setBlock(wx: number, wy: number, wz: number, id: number): boolean {
    if (wy < 0 || wy >= WORLD_HEIGHT) return false;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return false;
    const lx = worldToLocalCoord(wx);
    const ly = Math.floor(wy);
    const lz = worldToLocalCoord(wz);
    chunk.setBlock(lx, ly, lz, id);
    chunk.modified = true;
    this.markNeighborEdgeDirty(cx, cz, lx, ly, lz);
    return true;
  }

  public getMeta(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= WORLD_HEIGHT) return 0;
    const chunk = this.getChunk(worldToChunkCoord(wx), worldToChunkCoord(wz));
    if (!chunk) return 0;
    return chunk.getMeta(worldToLocalCoord(wx), Math.floor(wy), worldToLocalCoord(wz));
  }

  public setMeta(wx: number, wy: number, wz: number, value: number): boolean {
    if (wy < 0 || wy >= WORLD_HEIGHT) return false;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return false;
    const lx = worldToLocalCoord(wx);
    const ly = Math.floor(wy);
    const lz = worldToLocalCoord(wz);
    chunk.setMeta(lx, ly, lz, value);
    chunk.modified = true;
    this.markNeighborEdgeDirty(cx, cz, lx, ly, lz);
    return true;
  }

  public getSkyLight(wx: number, wy: number, wz: number): number {
    if (wy >= WORLD_HEIGHT) return 15;
    if (wy < 0) return 0;
    const chunk = this.getChunk(worldToChunkCoord(wx), worldToChunkCoord(wz));
    if (!chunk) return 15;
    return chunk.getSkyLight(worldToLocalCoord(wx), Math.floor(wy), worldToLocalCoord(wz));
  }

  public setSkyLight(wx: number, wy: number, wz: number, level: number): void {
    if (wy < 0 || wy >= WORLD_HEIGHT) return;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return;
    const lx = worldToLocalCoord(wx);
    const ly = Math.floor(wy);
    const lz = worldToLocalCoord(wz);
    chunk.setSkyLight(lx, ly, lz, level);
    this.markNeighborEdgeDirty(cx, cz, lx, ly, lz);
  }

  public getBlockLight(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= WORLD_HEIGHT) return 0;
    const chunk = this.getChunk(worldToChunkCoord(wx), worldToChunkCoord(wz));
    if (!chunk) return 0;
    return chunk.getBlockLight(worldToLocalCoord(wx), Math.floor(wy), worldToLocalCoord(wz));
  }

  public setBlockLight(wx: number, wy: number, wz: number, level: number): void {
    if (wy < 0 || wy >= WORLD_HEIGHT) return;
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return;
    const lx = worldToLocalCoord(wx);
    const ly = Math.floor(wy);
    const lz = worldToLocalCoord(wz);
    chunk.setBlockLight(lx, ly, lz, level);
    this.markNeighborEdgeDirty(cx, cz, lx, ly, lz);
  }

  public getBiome(wx: number, wz: number): number {
    const chunk = this.getChunk(worldToChunkCoord(wx), worldToChunkCoord(wz));
    if (!chunk) return 0;
    return chunk.getBiome(worldToLocalCoord(wx), worldToLocalCoord(wz));
  }

  private markNeighborEdgeDirty(cx: number, cz: number, lx: number, ly: number, lz: number): void {
    const sy = Math.floor(ly / 16);
    const bit = 1 << sy;
    if (lx === 0) {
      const c = this.getChunk(cx - 1, cz);
      if (c) c.dirtyMask |= bit;
    } else if (lx === 15) {
      const c = this.getChunk(cx + 1, cz);
      if (c) c.dirtyMask |= bit;
    }
    if (lz === 0) {
      const c = this.getChunk(cx, cz - 1);
      if (c) c.dirtyMask |= bit;
    } else if (lz === 15) {
      const c = this.getChunk(cx, cz + 1);
      if (c) c.dirtyMask |= bit;
    }
    const chunk = this.getChunk(cx, cz);
    if (chunk) {
      if ((ly & 15) === 0 && sy > 0) chunk.dirtyMask |= 1 << (sy - 1);
      if ((ly & 15) === 15 && sy < 15) chunk.dirtyMask |= 1 << (sy + 1);
    }
  }
}
