import { CHUNK_SIZE, SUBCHUNK_HEIGHT } from './constants';

export interface ChunkCoord {
  readonly cx: number;
  readonly cz: number;
}

export function worldToChunkCoord(v: number): number {
  return Math.floor(v / CHUNK_SIZE);
}

export function worldToLocalCoord(v: number): number {
  return Math.floor(v) & (CHUNK_SIZE - 1);
}

export function worldYToSubChunkIndex(y: number): number {
  return Math.floor(y / SUBCHUNK_HEIGHT);
}

export function worldYToLocalY(y: number): number {
  return Math.floor(y) & (SUBCHUNK_HEIGHT - 1);
}

export function subChunkIndex(x: number, y: number, z: number): number {
  return (y << 8) | (z << 4) | x;
}

export function columnIndex(x: number, z: number): number {
  return (z << 4) | x;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function parseChunkKey(key: string): ChunkCoord {
  const comma = key.indexOf(',');
  const cx = Number(key.slice(0, comma));
  const cz = Number(key.slice(comma + 1));
  return { cx, cz };
}
