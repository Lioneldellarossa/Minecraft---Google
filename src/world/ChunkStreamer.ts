import { chunkKey, parseChunkKey, type ChunkCoord } from '../core/coords';

export interface ChunkStreamDiff {
  readonly toLoad: ChunkCoord[];
  readonly toUnload: ChunkCoord[];
}

export function computeChunkDiff(
  centerCx: number,
  centerCz: number,
  renderDistance: number,
  loadedKeys: ReadonlySet<string>,
): ChunkStreamDiff {
  const rdSq = renderDistance * renderDistance + renderDistance;
  const unloadDistSq = (renderDistance + 1) * (renderDistance + 1) + (renderDistance + 1);

  const toLoadWithDist: Array<{ cx: number; cz: number; distSq: number }> = [];
  for (let dz = -renderDistance; dz <= renderDistance; dz++) {
    for (let dx = -renderDistance; dx <= renderDistance; dx++) {
      const distSq = dx * dx + dz * dz;
      if (distSq > rdSq) continue;
      const cx = centerCx + dx;
      const cz = centerCz + dz;
      if (!loadedKeys.has(chunkKey(cx, cz))) {
        toLoadWithDist.push({ cx, cz, distSq });
      }
    }
  }

  toLoadWithDist.sort((a, b) => a.distSq - b.distSq);

  const toUnload: ChunkCoord[] = [];
  for (const key of loadedKeys) {
    const coord = parseChunkKey(key);
    const dx = coord.cx - centerCx;
    const dz = coord.cz - centerCz;
    if (dx * dx + dz * dz > unloadDistSq) {
      toUnload.push(coord);
    }
  }

  return {
    toLoad: toLoadWithDist.map(({ cx, cz }) => ({ cx, cz })),
    toUnload,
  };
}
