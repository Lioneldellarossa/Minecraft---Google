import * as THREE from 'three';
import { CHUNK_SIZE, SUBCHUNK_COUNT } from '../core/constants';
import { chunkKey } from '../core/coords';
import type { MeshBucketData, SubChunkMeshData } from '../meshing/ChunkMesher';
import { buildBufferGeometry, type ChunkMaterialSet } from './ChunkMaterial';

interface SubChunkMeshTriple {
  opaque?: THREE.Mesh | undefined;
  cutout?: THREE.Mesh | undefined;
  transparent?: THREE.Mesh | undefined;
}

interface RenderedChunkGroup {
  readonly group: THREE.Group;
  readonly subMeshes: SubChunkMeshTriple[];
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
        subMeshes: Array.from({ length: SUBCHUNK_COUNT }, () => ({})),
      };
      this.chunks.set(key, rendered);
    }

    const slot = rendered.subMeshes[meshData.sy];
    if (!slot) return;

    slot.opaque = this.replaceBucketMesh(rendered.group, slot.opaque, meshData.opaque, this.materials.opaque, 0);
    slot.cutout = this.replaceBucketMesh(rendered.group, slot.cutout, meshData.cutout, this.materials.cutout, 1);
    slot.transparent = this.replaceBucketMesh(
      rendered.group,
      slot.transparent,
      meshData.transparent,
      this.materials.transparent,
      10,
    );
  }

  public removeChunk(cx: number, cz: number): void {
    const key = chunkKey(cx, cz);
    const rendered = this.chunks.get(key);
    if (!rendered) return;

    for (const slot of rendered.subMeshes) {
      this.disposeMesh(rendered.group, slot.opaque);
      this.disposeMesh(rendered.group, slot.cutout);
      this.disposeMesh(rendered.group, slot.transparent);
    }
    this.root.remove(rendered.group);
    this.chunks.delete(key);
  }

  public clear(): void {
    for (const rendered of this.chunks.values()) {
      for (const slot of rendered.subMeshes) {
        this.disposeMesh(rendered.group, slot.opaque);
        this.disposeMesh(rendered.group, slot.cutout);
        this.disposeMesh(rendered.group, slot.transparent);
      }
      this.root.remove(rendered.group);
    }
    this.chunks.clear();
  }

  private replaceBucketMesh(
    group: THREE.Group,
    existing: THREE.Mesh | undefined,
    data: MeshBucketData,
    material: THREE.Material,
    renderOrder: number,
  ): THREE.Mesh | undefined {
    this.disposeMesh(group, existing);
    if (data.vertexCount === 0 || data.triangleCount === 0) {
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
