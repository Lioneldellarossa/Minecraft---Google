import { chunkKey, worldToChunkCoord } from '../core/coords';
import { DEFAULT_RENDER_DISTANCE } from '../core/constants';
import { recomputeInitialColumnLight, updateLightOnBlockChange } from '../lighting/VoxelLighting';
import { computeChunkDiff } from '../world/ChunkStreamer';
import { WorldStore } from '../world/WorldStore';
import { ChunkWorkerPool } from '../workers/ChunkWorkerPool';
import type { ChunkSceneRenderer } from '../render/ChunkSceneRenderer';

export class VoxelWorldManager {
  public readonly store: WorldStore;
  private readonly workerPool: ChunkWorkerPool;
  private readonly renderer: ChunkSceneRenderer;
  private readonly seed: number;
  private renderDistance: number;

  private readonly generatingKeys = new Set<string>();
  private readonly meshingKeys = new Set<string>();

  public constructor(
    store: WorldStore,
    workerPool: ChunkWorkerPool,
    renderer: ChunkSceneRenderer,
    seed = 1337,
    renderDistance = DEFAULT_RENDER_DISTANCE,
  ) {
    this.store = store;
    this.workerPool = workerPool;
    this.renderer = renderer;
    this.seed = seed;
    this.renderDistance = renderDistance;
  }

  public setRenderDistance(rd: number): void {
    this.renderDistance = Math.max(2, Math.min(16, Math.floor(rd)));
  }

  public getRenderDistance(): number {
    return this.renderDistance;
  }

  public updateAroundPlayer(px: number, pz: number, maxDispatchesPerFrame = 8): void {
    const centerCx = worldToChunkCoord(px);
    const centerCz = worldToChunkCoord(pz);

    const loaded = new Set<string>();
    for (const chunk of this.store.getAllChunks()) {
      loaded.add(chunkKey(chunk.cx, chunk.cz));
    }
    for (const key of this.generatingKeys) {
      loaded.add(key);
    }

    const diff = computeChunkDiff(centerCx, centerCz, this.renderDistance, loaded);

    for (const coord of diff.toUnload) {
      this.store.removeChunk(coord.cx, coord.cz);
      this.renderer.removeChunk(coord.cx, coord.cz);
    }

    let dispatched = 0;
    for (const coord of diff.toLoad) {
      if (dispatched >= maxDispatchesPerFrame) break;
      const key = chunkKey(coord.cx, coord.cz);
      if (this.generatingKeys.has(key) || this.store.hasChunk(coord.cx, coord.cz)) continue;
      this.generatingKeys.add(key);
      dispatched++;
      void this.generateAndQueueNeighbors(coord.cx, coord.cz);
    }

    // Mesh dirty chunks (batched to avoid flooding main thread during initial burst)
    let meshDispatched = 0;
    for (const chunk of this.store.getAllChunks()) {
      if (chunk.dirtyMask === 0) continue;
      if (meshDispatched >= maxDispatchesPerFrame) break;
      const key = chunkKey(chunk.cx, chunk.cz);
      if (this.meshingKeys.has(key)) continue;
      const mask = chunk.dirtyMask;
      chunk.dirtyMask = 0;
      this.meshingKeys.add(key);
      meshDispatched++;
      void this.meshChunkColumn(chunk.cx, chunk.cz, mask);
    }
  }

  public setBlockAndRelight(wx: number, wy: number, wz: number, id: number, meta = 0): void {
    const prev = this.store.getBlock(wx, wy, wz);
    this.store.setBlock(wx, wy, wz, id);
    this.store.setMeta(wx, wy, wz, meta);
    updateLightOnBlockChange(this.store, wx, wy, wz, prev, id);
  }

  private async generateAndQueueNeighbors(cx: number, cz: number): Promise<void> {
    const key = chunkKey(cx, cz);
    try {
      const chunk = await this.workerPool.generateChunk(cx, cz, this.seed);
      this.store.setChunk(chunk);
      recomputeInitialColumnLight(this.store, cx, cz);
      // Mark cardinal neighbors dirty so boundary faces re-cull cleanly
      for (const [dx, dz] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ] as const) {
        const neighbor = this.store.getChunk(cx + dx, cz + dz);
        if (neighbor) {
          neighbor.dirtyMask = 0xffff;
        }
      }
    } finally {
      this.generatingKeys.delete(key);
    }
  }

  private async meshChunkColumn(cx: number, cz: number, mask: number): Promise<void> {
    const key = chunkKey(cx, cz);
    try {
      const center = this.store.getChunk(cx, cz);
      if (!center) return;
      const meshes = await this.workerPool.meshColumn(
        {
          center,
          nx: this.store.getChunk(cx - 1, cz),
          px: this.store.getChunk(cx + 1, cz),
          nz: this.store.getChunk(cx, cz - 1),
          pz: this.store.getChunk(cx, cz + 1),
        },
        mask,
      );
      if (!this.store.hasChunk(cx, cz)) return;
      for (const m of meshes) {
        this.renderer.applySubChunkMesh(m);
      }
    } finally {
      this.meshingKeys.delete(key);
    }
  }

  public isIdle(): boolean {
    return (
      this.generatingKeys.size === 0 &&
      this.meshingKeys.size === 0 &&
      this.workerPool.activeJobCount === 0
    );
  }

  public async waitUntilReady(px: number, pz: number): Promise<void> {
    const start = performance.now();
    while (performance.now() - start < 20_000) {
      this.updateAroundPlayer(px, pz, 64);
      const centerCx = worldToChunkCoord(px);
      const centerCz = worldToChunkCoord(pz);
      const diff = computeChunkDiff(
        centerCx,
        centerCz,
        this.renderDistance,
        new Set(Array.from(this.store.getAllChunks(), (c) => chunkKey(c.cx, c.cz))),
      );
      let anyDirty = false;
      for (const c of this.store.getAllChunks()) {
        if (c.dirtyMask !== 0) {
          anyDirty = true;
          break;
        }
      }
      if (diff.toLoad.length === 0 && !anyDirty && this.isIdle()) {
        return;
      }
      await new Promise((r) => setTimeout(r, 15));
    }
  }

  public dispose(): void {
    this.renderer.clear();
    this.store.clear();
    this.workerPool.dispose();
  }
}
