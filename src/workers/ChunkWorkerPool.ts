import { SUBCHUNK_COUNT } from '../core/constants';
import { ChunkColumn, type ChunkColumnSerialized } from '../world/ChunkColumn';
import { generateWorldChunk } from '../world/WorldGenerator';
import {
  defaultTintResolver,
  meshSubChunk,
  type ChunkNeighborhood,
  type SubChunkMeshData,
} from '../meshing/ChunkMesher';
import type { WorkerRequest, WorkerResponse } from './workerProtocol';

interface PendingJob {
  resolve: (res: WorkerResponse) => void;
  reject: (err: unknown) => void;
}

function cloneColumnForTransfer(col: ChunkColumn, transferables: Transferable[]): ChunkColumnSerialized {
  const heightMap = new Uint8Array(col.heightMap);
  const biomeMap = new Uint8Array(col.biomeMap);
  transferables.push(heightMap.buffer, biomeMap.buffer);

  const subChunks = col.subChunks.map((s) => {
    const light = new Uint8Array(s.light);
    transferables.push(light.buffer);
    if (s.nonAirCount === 0) {
      return {
        blocks: new Uint16Array(4096),
        meta: new Uint8Array(4096),
        light,
        nonAirCount: 0,
      };
    }
    const blocks = new Uint16Array(s.blocks);
    const meta = new Uint8Array(s.meta);
    transferables.push(blocks.buffer, meta.buffer);
    return {
      blocks,
      meta,
      light,
      nonAirCount: s.nonAirCount,
    };
  });

  return {
    cx: col.cx,
    cz: col.cz,
    heightMap,
    biomeMap,
    subChunks,
  };
}

export class ChunkWorkerPool {
  private readonly workers: Worker[] = [];
  private readonly pending = new Map<number, PendingJob>();
  private nextJobId = 1;
  private rrIndex = 0;

  public constructor(workerCount?: number) {
    const count =
      workerCount ??
      (typeof navigator !== 'undefined'
        ? Math.max(2, Math.min(4, navigator.hardwareConcurrency || 2))
        : 0);

    if (typeof Worker !== 'undefined' && count > 0) {
      for (let i = 0; i < count; i++) {
        const w = new Worker(new URL('./chunk.worker.ts', import.meta.url), { type: 'module' });
        w.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
          const job = this.pending.get(event.data.jobId);
          if (job) {
            this.pending.delete(event.data.jobId);
            job.resolve(event.data);
          }
        });
        w.addEventListener('error', (err) => {
          console.error('[ChunkWorkerPool] Worker error:', err);
        });
        this.workers.push(w);
      }
    }
  }

  public get workerCount(): number {
    return this.workers.length;
  }

  public get activeJobCount(): number {
    return this.pending.size;
  }

  public async generateChunk(cx: number, cz: number, seed: number): Promise<ChunkColumn> {
    if (this.workers.length === 0) {
      return generateWorldChunk(cx, cz, seed);
    }

    const res = await this.dispatch({
      kind: 'generate',
      jobId: 0,
      cx,
      cz,
      seed,
    });
    if (res.kind !== 'generated') {
      throw new Error('Unexpected worker response for generate');
    }
    return new ChunkColumn(res.chunk.cx, res.chunk.cz, res.chunk);
  }

  public async meshColumn(
    hood: ChunkNeighborhood,
    subChunkMask = 0xffff,
    aoEnabled = true,
  ): Promise<SubChunkMeshData[]> {
    if (this.workers.length === 0) {
      const meshes: SubChunkMeshData[] = [];
      for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
        if ((subChunkMask & (1 << sy)) === 0) continue;
        meshes.push(meshSubChunk(hood, sy, defaultTintResolver, aoEnabled));
      }
      return meshes;
    }

    const transferables: Transferable[] = [];
    const center = cloneColumnForTransfer(hood.center, transferables);
    const nx = hood.nx ? cloneColumnForTransfer(hood.nx, transferables) : undefined;
    const px = hood.px ? cloneColumnForTransfer(hood.px, transferables) : undefined;
    const nz = hood.nz ? cloneColumnForTransfer(hood.nz, transferables) : undefined;
    const pz = hood.pz ? cloneColumnForTransfer(hood.pz, transferables) : undefined;

    const res = await this.dispatch(
      {
        kind: 'meshColumn',
        jobId: 0,
        subChunkMask,
        aoEnabled,
        center,
        nx,
        px,
        nz,
        pz,
      },
      transferables,
    );
    if (res.kind !== 'meshedColumn') {
      throw new Error('Unexpected worker response for meshColumn');
    }
    return res.meshes;
  }

  private dispatch(req: WorkerRequest, transferables: Transferable[] = []): Promise<WorkerResponse> {
    const jobId = this.nextJobId++;
    const payload = { ...req, jobId } as WorkerRequest;
    const worker = this.workers[this.rrIndex % this.workers.length];
    this.rrIndex++;
    if (!worker) {
      return Promise.reject(new Error('No worker available'));
    }

    return new Promise<WorkerResponse>((resolve, reject) => {
      this.pending.set(jobId, { resolve, reject });
      worker.postMessage(payload, transferables);
    });
  }

  public dispose(): void {
    for (const w of this.workers) {
      w.terminate();
    }
    this.workers.length = 0;
    this.pending.clear();
  }
}
