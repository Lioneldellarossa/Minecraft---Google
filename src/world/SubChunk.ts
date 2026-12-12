import { BlockIds } from '../blocks/BlockRegistry';
import { SUBCHUNK_VOLUME } from '../core/constants';
import { subChunkIndex } from '../core/coords';

export interface SubChunkSerialized {
  readonly blocks: Uint16Array;
  readonly meta: Uint8Array;
  readonly light: Uint8Array;
  readonly nonAirCount: number;
}

export class SubChunk {
  public readonly blocks: Uint16Array;
  public readonly meta: Uint8Array;
  public readonly light: Uint8Array;
  public nonAirCount: number;

  public constructor(data?: SubChunkSerialized) {
    if (data) {
      this.blocks = data.blocks;
      this.meta = data.meta;
      this.light = data.light;
      this.nonAirCount = data.nonAirCount;
    } else {
      this.blocks = new Uint16Array(SUBCHUNK_VOLUME);
      this.meta = new Uint8Array(SUBCHUNK_VOLUME);
      this.light = new Uint8Array(SUBCHUNK_VOLUME);
      this.nonAirCount = 0;
    }
  }

  public getBlock(x: number, y: number, z: number): number {
    return this.blocks[subChunkIndex(x, y, z)] ?? BlockIds.AIR;
  }

  public setBlock(x: number, y: number, z: number, id: number): void {
    const idx = subChunkIndex(x, y, z);
    const prev = this.blocks[idx] ?? BlockIds.AIR;
    if (prev === id) return;
    if (prev === BlockIds.AIR && id !== BlockIds.AIR) {
      this.nonAirCount += 1;
    } else if (prev !== BlockIds.AIR && id === BlockIds.AIR) {
      this.nonAirCount = Math.max(0, this.nonAirCount - 1);
    }
    this.blocks[idx] = id;
  }

  public getMeta(x: number, y: number, z: number): number {
    return this.meta[subChunkIndex(x, y, z)] ?? 0;
  }

  public setMeta(x: number, y: number, z: number, value: number): void {
    this.meta[subChunkIndex(x, y, z)] = value & 0xff;
  }

  public getPackedLight(x: number, y: number, z: number): number {
    return this.light[subChunkIndex(x, y, z)] ?? 0;
  }

  public getSkyLight(x: number, y: number, z: number): number {
    return (this.getPackedLight(x, y, z) >> 4) & 0x0f;
  }

  public setSkyLight(x: number, y: number, z: number, level: number): void {
    const idx = subChunkIndex(x, y, z);
    const prev = this.light[idx] ?? 0;
    this.light[idx] = ((level & 0x0f) << 4) | (prev & 0x0f);
  }

  public getBlockLight(x: number, y: number, z: number): number {
    return this.getPackedLight(x, y, z) & 0x0f;
  }

  public setBlockLight(x: number, y: number, z: number, level: number): void {
    const idx = subChunkIndex(x, y, z);
    const prev = this.light[idx] ?? 0;
    this.light[idx] = (prev & 0xf0) | (level & 0x0f);
  }

  public recomputeNonAirCount(): number {
    let count = 0;
    for (let i = 0; i < SUBCHUNK_VOLUME; i++) {
      if (this.blocks[i] !== BlockIds.AIR) {
        count++;
      }
    }
    this.nonAirCount = count;
    return count;
  }
}
