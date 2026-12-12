import * as THREE from 'three';
import type { DroppedItemEntity } from '../gameplay/DroppedItemManager';
import { getItemDef } from '../gameplay/ItemRegistry';
import { ATLAS_GRID_SIZE, ATLAS_TILE_UV_SPAN } from '../core/constants';

export class DroppedItemRenderer {
  private readonly root: THREE.Group;
  private readonly atlas: THREE.Texture;
  private readonly meshes = new Map<string, { mesh: THREE.Mesh; itemId: string }>();
  private readonly baseBoxGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);

  public constructor(scene: THREE.Scene, atlas: THREE.Texture) {
    this.root = new THREE.Group();
    this.root.name = 'DroppedItems';
    this.atlas = atlas;
    scene.add(this.root);
  }

  public sync(items: readonly DroppedItemEntity[], timeSec: number): void {
    const activeIds = new Set<string>();

    for (const item of items) {
      activeIds.add(item.id);
      let entry = this.meshes.get(item.id);
      if (!entry || entry.itemId !== item.stack.itemId) {
        if (entry) {
          this.root.remove(entry.mesh);
          entry.mesh.geometry.dispose();
          (entry.mesh.material as THREE.Material).dispose();
        }
        entry = {
          mesh: this.createItemMesh(item.stack.itemId),
          itemId: item.stack.itemId,
        };
        this.root.add(entry.mesh);
        this.meshes.set(item.id, entry);
      }

      const bob = Math.sin(timeSec * 3.0 + item.age * 2) * 0.08 + 0.22;
      entry.mesh.position.set(item.x, item.y + bob, item.z);
      entry.mesh.rotation.y = timeSec * 1.8 + item.age;
    }

    for (const [id, entry] of this.meshes.entries()) {
      if (!activeIds.has(id)) {
        this.root.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        (entry.mesh.material as THREE.Material).dispose();
        this.meshes.delete(id);
      }
    }
  }

  private createItemMesh(itemId: string): THREE.Mesh {
    const def = getItemDef(itemId);
    if (def?.tileId !== null && def?.tileId !== undefined) {
      const geo = this.baseBoxGeo.clone();
      const uv = geo.attributes['uv'];
      if (uv) {
        const col = def.tileId % ATLAS_GRID_SIZE;
        const row = Math.floor(def.tileId / ATLAS_GRID_SIZE);
        const u0 = col * ATLAS_TILE_UV_SPAN + 0.001;
        const v0 = 1 - (row + 1) * ATLAS_TILE_UV_SPAN + 0.001;
        const span = ATLAS_TILE_UV_SPAN - 0.002;
        for (let i = 0; i < uv.count; i++) {
          uv.setXY(i, u0 + uv.getX(i) * span, v0 + uv.getY(i) * span);
        }
        uv.needsUpdate = true;
      }
      const mat = new THREE.MeshBasicMaterial({ map: this.atlas });
      return new THREE.Mesh(geo, mat);
    }

    const geo = new THREE.BoxGeometry(0.24, 0.24, 0.08);
    const mat = new THREE.MeshBasicMaterial({ color: def?.iconColor ?? 0xfacc15 });
    return new THREE.Mesh(geo, mat);
  }

  public dispose(): void {
    this.baseBoxGeo.dispose();
    for (const entry of this.meshes.values()) {
      this.root.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      (entry.mesh.material as THREE.Material).dispose();
    }
    this.meshes.clear();
  }
}
