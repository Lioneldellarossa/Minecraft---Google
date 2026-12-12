import * as THREE from 'three';
import { CHUNK_SIZE, SUBCHUNK_COUNT } from '../core/constants';
import { chunkKey } from '../core/coords';
import type { MeshBucketData, SubChunkMeshData } from '../meshing/ChunkMesher';
import { buildBufferGeometry, type ChunkMaterialSet } from './ChunkMaterial';

type BucketKind = 'opaque' | 'cutout' | 'transparent';

interface CachedSubChunkBuckets {
  opaque: MeshBucketData | null;
  cutout: MeshBucketData | null;
  transparent: MeshBucketData | null;
}

interface RenderedChunkGroup {
  readonly group: THREE.Group;
  readonly subBuckets: (CachedSubChunkBuckets | null)[];
  opaqueMesh?: THREE.Mesh | undefined;
  cutoutMesh?: THREE.Mesh | undefined;
  transparentMesh?: THREE.Mesh | undefined;
}

function mergeSubChunkBuckets(
  subBuckets: readonly (CachedSubChunkBuckets | null)[],
  kind: BucketKind,
): MeshBucketData | null {
  let totalVerts = 0;
  let totalIndices = 0;

  for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
    const bucket = subBuckets[sy]?.[kind];
    if (!bucket || bucket.vertexCount === 0) continue;
    totalVerts += bucket.vertexCount;
    totalIndices += bucket.indices.length;
  }

  if (totalVerts === 0 || totalIndices === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const tileOrigins = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const lights = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
    const bucket = subBuckets[sy]?.[kind];
    if (!bucket || bucket.vertexCount === 0) continue;

    positions.set(bucket.positions, vOffset * 3);
    normals.set(bucket.normals, vOffset * 3);
    uvs.set(bucket.uvs, vOffset * 2);
    tileOrigins.set(bucket.tileOrigins, vOffset * 2);
    colors.set(bucket.colors, vOffset * 3);
    lights.set(bucket.lights, vOffset * 2);

    const srcIdx = bucket.indices;
    for (let k = 0; k < srcIdx.length; k++) {
      indices[iOffset + k] = (srcIdx[k] ?? 0) + vOffset;
    }

    vOffset += bucket.vertexCount;
    iOffset += srcIdx.length;
  }

  return {
    positions,
    normals,
    uvs,
    tileOrigins,
    colors,
    lights,
    indices,
    vertexCount: totalVerts,
    triangleCount: totalIndices / 3,
  };
}

export class ChunkSceneRenderer {
  private readonly root: THREE.Group;
  private readonly materials: ChunkMaterialSet;
  private readonly chunks = new Map<string, RenderedChunkGroup>();

  public constructor(scene: THREE.Scene, materials: ChunkMaterialSet) {
    this.root = new THREE.Group();
    this.root.name = 'VoxelChunksRoot';
    this.materials = materials;
    scene.add(this.root);
  }

  public hasMeshedChunk(cx: number, cz: number): boolean {
    return this.chunks.has(chunkKey(cx, cz));
  }

  public getRenderedChunkCount(): number {
    return this.chunks.size;
  }

  public applySubChunkMesh(meshData: SubChunkMeshData): void {
    const key = chunkKey(meshData.cx, meshData.cz);
    let rendered = this.chunks.get(key);
    const hasGeometry =
      meshData.opaque.triangleCount > 0 ||
      meshData.cutout.triangleCount > 0 ||
      meshData.transparent.triangleCount > 0;
    if (!rendered && !hasGeometry) {
      return;
    }
    if (!rendered) {
      const group = new THREE.Group();
      group.position.set(meshData.cx * CHUNK_SIZE, 0, meshData.cz * CHUNK_SIZE);
      group.name = `chunk_${key}`;
      this.root.add(group);
      rendered = {
        group,
        subBuckets: new Array<CachedSubChunkBuckets | null>(SUBCHUNK_COUNT).fill(null),
      };
      this.chunks.set(key, rendered);
    }

    rendered.subBuckets[meshData.sy] = hasGeometry
      ? {
          opaque: meshData.opaque.triangleCount > 0 ? meshData.opaque : null,
          cutout: meshData.cutout.triangleCount > 0 ? meshData.cutout : null,
          transparent: meshData.transparent.triangleCount > 0 ? meshData.transparent : null,
        }
      : null;

    this.rebuildChunkDrawMeshes(rendered);
  }

  private rebuildChunkDrawMeshes(rendered: RenderedChunkGroup): void {
    rendered.opaqueMesh = this.replaceMesh(
      rendered.group,
      rendered.opaqueMesh,
      mergeSubChunkBuckets(rendered.subBuckets, 'opaque'),
      this.materials.opaque,
      0,
    );
    rendered.cutoutMesh = this.replaceMesh(
      rendered.group,
      rendered.cutoutMesh,
      mergeSubChunkBuckets(rendered.subBuckets, 'cutout'),
      this.materials.cutout,
      1,
    );
    rendered.transparentMesh = this.replaceMesh(
      rendered.group,
      rendered.transparentMesh,
      mergeSubChunkBuckets(rendered.subBuckets, 'transparent'),
      this.materials.transparent,
      10,
    );
  }

  public removeChunk(cx: number, cz: number): void {
    const key = chunkKey(cx, cz);
    const rendered = this.chunks.get(key);
    if (!rendered) return;

    this.disposeMesh(rendered.group, rendered.opaqueMesh);
    this.disposeMesh(rendered.group, rendered.cutoutMesh);
    this.disposeMesh(rendered.group, rendered.transparentMesh);
    this.root.remove(rendered.group);
    this.chunks.delete(key);
  }

  public clear(): void {
    for (const rendered of this.chunks.values()) {
      this.disposeMesh(rendered.group, rendered.opaqueMesh);
      this.disposeMesh(rendered.group, rendered.cutoutMesh);
      this.disposeMesh(rendered.group, rendered.transparentMesh);
      this.root.remove(rendered.group);
    }
    this.chunks.clear();
  }

  private replaceMesh(
    group: THREE.Group,
    existing: THREE.Mesh | undefined,
    data: MeshBucketData | null,
    material: THREE.Material,
    renderOrder: number,
  ): THREE.Mesh | undefined {
    this.disposeMesh(group, existing);
    if (!data || data.vertexCount === 0 || data.triangleCount === 0) {
      return undefined;
    }
    const geometry = buildBufferGeometry(data);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = renderOrder;
    mesh.frustumCulled = true;
    group.add(mesh);
    return mesh;
  }

  private disposeMesh(group: THREE.Group, mesh: THREE.Mesh | undefined): void {
    if (!mesh) return;
    group.remove(mesh);
    mesh.geometry.dispose();
  }
}
