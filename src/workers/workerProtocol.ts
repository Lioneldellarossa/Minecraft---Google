import type { ChunkColumnSerialized } from '../world/ChunkColumn';
import type { SubChunkMeshData } from '../meshing/ChunkMesher';

export interface GenerateChunkRequest {
  readonly kind: 'generate';
  readonly jobId: number;
  readonly cx: number;
  readonly cz: number;
  readonly seed: number;
}

export interface MeshColumnRequest {
  readonly kind: 'meshColumn';
  readonly jobId: number;
  readonly subChunkMask: number;
  readonly aoEnabled: boolean;
  readonly center: ChunkColumnSerialized;
  readonly nx?: ChunkColumnSerialized | undefined;
  readonly px?: ChunkColumnSerialized | undefined;
  readonly nz?: ChunkColumnSerialized | undefined;
  readonly pz?: ChunkColumnSerialized | undefined;
}

export type WorkerRequest = GenerateChunkRequest | MeshColumnRequest;

export interface GenerateChunkResponse {
  readonly kind: 'generated';
  readonly jobId: number;
  readonly chunk: ChunkColumnSerialized;
}

export interface MeshColumnResponse {
  readonly kind: 'meshedColumn';
  readonly jobId: number;
  readonly cx: number;
  readonly cz: number;
  readonly meshes: SubChunkMeshData[];
}

export type WorkerResponse = GenerateChunkResponse | MeshColumnResponse;
