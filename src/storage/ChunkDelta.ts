import { SUBCHUNK_COUNT, SUBCHUNK_VOLUME } from '../core/constants';
import { subChunkIndex } from '../core/coords';
import { ChunkColumn } from '../world/ChunkColumn';
import { generateWorldChunk } from '../world/WorldGenerator';

export interface ChunkDeltaRecord {
  readonly cx: number;
  readonly cz: number;
  readonly count: number;
  readonly packedPositions: Uint32Array;
  readonly blocks: Uint16Array;
  readonly meta: Uint8Array;
}

export function computeChunkDelta(chunk: ChunkColumn, seed: number): ChunkDeltaRecord {
  const baseline = generateWorldChunk(chunk.cx, chunk.cz, seed);
  const posList: number[] = [];
  const blockList: number[] = [];
  const metaList: number[] = [];

  for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
    const curSub = chunk.subChunks[sy];
    const baseSub = baseline.subChunks[sy];
    if (!curSub || !baseSub) continue;
    if (curSub.nonAirCount === 0 && baseSub.nonAirCount === 0) continue;

    for (let idx = 0; idx < SUBCHUNK_VOLUME; idx++) {
      const cb = curSub.blocks[idx] ?? 0;
      const bb = baseSub.blocks[idx] ?? 0;
      const cm = curSub.meta[idx] ?? 0;
      const bm = baseSub.meta[idx] ?? 0;
      if (cb !== bb || cm !== bm) {
        posList.push((sy << 12) | idx);
        blockList.push(cb);
        metaList.push(cm);
      }
    }
  }

  return {
    cx: chunk.cx,
    cz: chunk.cz,
    count: posList.length,
    packedPositions: new Uint32Array(posList),
    blocks: new Uint16Array(blockList),
    meta: new Uint8Array(metaList),
  };
}

export function applyChunkDelta(chunk: ChunkColumn, delta: ChunkDeltaRecord): void {
  for (let i = 0; i < delta.count; i++) {
    const packed = delta.packedPositions[i] ?? 0;
    const sy = (packed >> 12) & 0x0f;
    const idx = packed & 0x0fff;
    const x = idx & 0x0f;
    const z = (idx >> 4) & 0x0f;
    const ly = (idx >> 8) & 0x0f;
    const y = (sy << 4) | ly;

    const sub = chunk.subChunks[sy];
    if (!sub) continue;
    const blockId = delta.blocks[i] ?? 0;
    const metaVal = delta.meta[i] ?? 0;

    // Ensure subChunkIndex layout consistency
    const checkIdx = subChunkIndex(x, ly, z);
    chunk.setBlock(x, y, z, blockId);
    sub.meta[checkIdx] = metaVal;
  }
  chunk.dirtyMask = 0xffff;
}
