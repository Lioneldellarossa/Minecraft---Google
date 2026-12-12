import { BlockIds, isOpaqueBlock } from '../blocks/BlockRegistry';
import { CHUNK_AREA, CHUNK_SIZE, SUBCHUNK_COUNT, WORLD_HEIGHT } from '../core/constants';
import { columnIndex, worldYToLocalY, worldYToSubChunkIndex } from '../core/coords';
import { SubChunk, type SubChunkSerialized } from './SubChunk';

export interface ChunkColumnSerialized {
  readonly cx: number;
  readonly cz: number;
  readonly subChunks: readonly SubChunkSerialized[];
  readonly heightMap: Uint8Array;
  readonly biomeMap: Uint8Array;
}

export class ChunkColumn {
  public readonly cx: number;
  public readonly cz: number;
  public readonly subChunks: SubChunk[];
  public readonly heightMap: Uint8Array;
  public readonly biomeMap: Uint8Array;
  public dirtyMask: number;
  public modified = false;

  public constructor(cx: number, cz: number, data?: ChunkColumnSerialized) {
    this.cx = cx;
    this.cz = cz;
    if (data) {
      this.subChunks = data.subChunks.map((s) => new SubChunk(s));
      this.heightMap = data.heightMap;
      this.biomeMap = data.biomeMap;
      this.dirtyMask = 0xffff;
    } else {
      this.subChunks = Array.from({ length: SUBCHUNK_COUNT }, () => new SubChunk());
      this.heightMap = new Uint8Array(CHUNK_AREA);
      this.biomeMap = new Uint8Array(CHUNK_AREA);
      this.dirtyMask = 0xffff;
    }
  }

  public getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT || x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) {
      return BlockIds.AIR;
    }
    const sub = this.subChunks[worldYToSubChunkIndex(y)];
    if (!sub || sub.nonAirCount === 0) return BlockIds.AIR;
    return sub.getBlock(x, worldYToLocalY(y), z);
  }

  public setBlock(x: number, y: number, z: number, id: number): void {
    if (y < 0 || y >= WORLD_HEIGHT || x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) {
      return;
    }
    const sy = worldYToSubChunkIndex(y);
    const sub = this.subChunks[sy];
    if (!sub) return;
    sub.setBlock(x, worldYToLocalY(y), z, id);
    this.dirtyMask |= 1 << sy;
    this.updateColumnHeightAt(x, z, y, id);
  }

  public getMeta(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT || x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) {
      return 0;
    }
    const sub = this.subChunks[worldYToSubChunkIndex(y)];
    return sub ? sub.getMeta(x, worldYToLocalY(y), z) : 0;
  }

  public setMeta(x: number, y: number, z: number, value: number): void {
    if (y < 0 || y >= WORLD_HEIGHT || x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) {
      return;
    }
    const sy = worldYToSubChunkIndex(y);
    const sub = this.subChunks[sy];
    if (!sub) return;
    sub.setMeta(x, worldYToLocalY(y), z, value);
    this.dirtyMask |= 1 << sy;
  }

  public getSkyLight(x: number, y: number, z: number): number {
    if (y >= WORLD_HEIGHT) return 15;
    if (y < 0 || x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) return 0;
    const sub = this.subChunks[worldYToSubChunkIndex(y)];
    return sub ? sub.getSkyLight(x, worldYToLocalY(y), z) : 0;
  }

  public setSkyLight(x: number, y: number, z: number, level: number): void {
    if (y < 0 || y >= WORLD_HEIGHT || x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) {
      return;
    }
    const sy = worldYToSubChunkIndex(y);
    const sub = this.subChunks[sy];
    if (!sub) return;
    sub.setSkyLight(x, worldYToLocalY(y), z, level);
    this.dirtyMask |= 1 << sy;
  }

  public getBlockLight(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT || x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) {
      return 0;
    }
    const sub = this.subChunks[worldYToSubChunkIndex(y)];
    return sub ? sub.getBlockLight(x, worldYToLocalY(y), z) : 0;
  }

  public setBlockLight(x: number, y: number, z: number, level: number): void {
    if (y < 0 || y >= WORLD_HEIGHT || x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) {
      return;
    }
    const sy = worldYToSubChunkIndex(y);
    const sub = this.subChunks[sy];
    if (!sub) return;
    sub.setBlockLight(x, worldYToLocalY(y), z, level);
    this.dirtyMask |= 1 << sy;
  }

  public getHeight(x: number, z: number): number {
    return this.heightMap[columnIndex(x, z)] ?? 0;
  }

  public getBiome(x: number, z: number): number {
    return this.biomeMap[columnIndex(x, z)] ?? 0;
  }

  public setBiome(x: number, z: number, biomeId: number): void {
    this.biomeMap[columnIndex(x, z)] = biomeId & 0xff;
  }

  public recomputeHeightMap(): void {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        let top = 0;
        for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
          if (isOpaqueBlock(this.getBlock(x, y, z))) {
            top = y + 1;
            break;
          }
        }
        this.heightMap[columnIndex(x, z)] = top;
      }
    }
  }

  private updateColumnHeightAt(x: number, z: number, y: number, id: number): void {
    const cIdx = columnIndex(x, z);
    const currentTop = this.heightMap[cIdx] ?? 0;
    if (isOpaqueBlock(id)) {
      if (y + 1 > currentTop) {
        this.heightMap[cIdx] = y + 1;
      }
    } else if (y + 1 === currentTop) {
      let nextTop = 0;
      for (let scanY = y - 1; scanY >= 0; scanY--) {
        if (isOpaqueBlock(this.getBlock(x, scanY, z))) {
          nextTop = scanY + 1;
          break;
        }
      }
      this.heightMap[cIdx] = nextTop;
    }
  }

  public serialize(): ChunkColumnSerialized {
    return {
      cx: this.cx,
      cz: this.cz,
      subChunks: this.subChunks.map((s) => ({
        blocks: s.blocks,
        meta: s.meta,
        light: s.light,
        nonAirCount: s.nonAirCount,
      })),
      heightMap: this.heightMap,
      biomeMap: this.biomeMap,
    };
  }
}
