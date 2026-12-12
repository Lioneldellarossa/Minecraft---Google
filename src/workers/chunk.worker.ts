import { SUBCHUNK_COUNT } from '../core/constants';
import { ChunkColumn } from '../world/ChunkColumn';
import { generateWorldChunk } from '../world/WorldGenerator';
import {
  defaultTintResolver,
  meshSubChunk,
  type MeshBucketData,
  type SubChunkMeshData,
} from '../meshing/ChunkMesher';
import type { WorkerRequest, WorkerResponse } from './workerProtocol';

function collectBucketBuffers(bucket: MeshBucketData, list: Transferable[]): void {
  if (bucket.vertexCount === 0) return;
  list.push(
    bucket.positions.buffer,
    bucket.normals.buffer,
    bucket.uvs.buffer,
    bucket.tileOrigins.buffer,
    bucket.colors.buffer,
    bucket.lights.buffer,
    bucket.indices.buffer,
  );
}

export function processWorkerRequest(req: WorkerRequest): {
  response: WorkerResponse;
  transferables: Transferable[];
} {
  if (req.kind === 'generate') {
    const chunk = generateWorldChunk(req.cx, req.cz, req.seed);
    const serialized = chunk.serialize();
    const transferables: Transferable[] = [serialized.heightMap.buffer, serialized.biomeMap.buffer];
    for (const s of serialized.subChunks) {
      transferables.push(s.blocks.buffer, s.meta.buffer, s.light.buffer);
    }
    return {
      response: { kind: 'generated', jobId: req.jobId, chunk: serialized },
      transferables,
    };
  }

  const center = new ChunkColumn(req.center.cx, req.center.cz, req.center);
  const nx = req.nx ? new ChunkColumn(req.nx.cx, req.nx.cz, req.nx) : undefined;
  const px = req.px ? new ChunkColumn(req.px.cx, req.px.cz, req.px) : undefined;
  const nz = req.nz ? new ChunkColumn(req.nz.cx, req.nz.cz, req.nz) : undefined;
  const pz = req.pz ? new ChunkColumn(req.pz.cx, req.pz.cz, req.pz) : undefined;

  const meshes: SubChunkMeshData[] = [];
  const transferables: Transferable[] = [];

  for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
    if ((req.subChunkMask & (1 << sy)) === 0) continue;
    const mesh = meshSubChunk({ center, nx, px, nz, pz }, sy, defaultTintResolver, req.aoEnabled);
    collectBucketBuffers(mesh.opaque, transferables);
    collectBucketBuffers(mesh.cutout, transferables);
    collectBucketBuffers(mesh.transparent, transferables);
    meshes.push(mesh);
  }

  return {
    response: {
      kind: 'meshedColumn',
      jobId: req.jobId,
      cx: center.cx,
      cz: center.cz,
      meshes,
    },
    transferables,
  };
}

interface WorkerScopeLike {
  addEventListener(type: 'message', listener: (event: MessageEvent<WorkerRequest>) => void): void;
  postMessage(message: WorkerResponse, transfer: Transferable[]): void;
}

if (typeof window === 'undefined' && typeof self !== 'undefined') {
  const scope = self as unknown as Partial<WorkerScopeLike>;
  if (typeof scope.addEventListener === 'function' && typeof scope.postMessage === 'function') {
    const workerScope = scope as WorkerScopeLike;
    workerScope.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
      const { response, transferables } = processWorkerRequest(event.data);
      workerScope.postMessage(response, transferables);
    });
  }
}
