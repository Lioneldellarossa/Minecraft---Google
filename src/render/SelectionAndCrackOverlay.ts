import * as THREE from 'three';

function createCrackStageTextures(): THREE.Texture[] {
  const textures: THREE.Texture[] = [];
  for (let stage = 0; stage < 10; stage++) {
    if (typeof document === 'undefined') continue;
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 16, 16);
      const alpha = Math.min(0.92, 0.42 + stage * 0.055);
      ctx.fillStyle = `rgba(8, 10, 14, ${alpha})`;
      // Radiating fracture branches growing across stages 0..9
      const arms: readonly (readonly (readonly [number, number])[])[] = [
        [[8, 8], [6, 6], [4, 5], [2, 3], [0, 2]],
        [[8, 8], [10, 6], [12, 4], [14, 2], [15, 0]],
        [[8, 8], [10, 10], [12, 12], [14, 13], [15, 15]],
        [[8, 8], [6, 10], [4, 12], [2, 14], [0, 15]],
        [[7, 8], [5, 8], [3, 9], [1, 8]],
        [[9, 8], [11, 7], [13, 8], [15, 9]],
        [[8, 6], [7, 4], [8, 2], [9, 0]],
        [[8, 10], [9, 12], [8, 14], [7, 15]],
      ];
      const maxArmCount = Math.min(arms.length, 2 + stage);
      const maxSteps = Math.min(5, 1 + Math.floor(stage / 2));
      for (let a = 0; a < maxArmCount; a++) {
        const arm = arms[a];
        if (!arm) continue;
        for (let s = 0; s < Math.min(arm.length, maxSteps); s++) {
          const pt = arm[s];
          if (!pt) continue;
          ctx.fillRect(pt[0], pt[1], 1, 1);
          if (stage >= 4) ctx.fillRect(Math.min(15, pt[0] + 1), pt[1], 1, 1);
          if (stage >= 7) ctx.fillRect(pt[0], Math.min(15, pt[1] + 1), 1, 1);
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    textures.push(tex);
  }
  return textures;
}

export class SelectionAndCrackOverlay {
  private readonly outline: THREE.LineSegments;
  private readonly crackBox: THREE.Mesh;
  private readonly crackMat: THREE.MeshBasicMaterial;
  private readonly crackTextures: THREE.Texture[];

  public constructor(scene: THREE.Scene) {
    const boxGeo = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    const edges = new THREE.EdgesGeometry(boxGeo);
    boxGeo.dispose();

    const lineMat = new THREE.LineBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.78,
      depthTest: true,
    });
    this.outline = new THREE.LineSegments(edges, lineMat);
    this.outline.visible = false;
    this.outline.renderOrder = 15;
    scene.add(this.outline);

    this.crackTextures = createCrackStageTextures();
    this.crackMat = new THREE.MeshBasicMaterial({
      map: this.crackTextures[0] ?? null,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.crackBox = new THREE.Mesh(new THREE.BoxGeometry(1.005, 1.005, 1.005), this.crackMat);
    this.crackBox.visible = false;
    this.crackBox.renderOrder = 14;
    scene.add(this.crackBox);
  }

  public update(
    bx: number | null,
    by: number | null,
    bz: number | null,
    breakProgress: number,
  ): void {
    if (bx === null || by === null || bz === null) {
      this.outline.visible = false;
      this.crackBox.visible = false;
      return;
    }

    this.outline.visible = true;
    this.outline.position.set(bx + 0.5, by + 0.5, bz + 0.5);

    if (breakProgress > 0.01 && this.crackTextures.length > 0) {
      const stage = Math.min(9, Math.max(0, Math.floor(breakProgress * 10)));
      const tex = this.crackTextures[stage] ?? null;
      if (this.crackMat.map !== tex) {
        this.crackMat.map = tex;
        this.crackMat.needsUpdate = true;
      }
      this.crackBox.position.set(bx + 0.5, by + 0.5, bz + 0.5);
      this.crackBox.visible = true;
    } else {
      this.crackBox.visible = false;
    }
  }

  public dispose(): void {
    this.outline.geometry.dispose();
    (this.outline.material as THREE.Material).dispose();
    this.crackBox.geometry.dispose();
    this.crackMat.dispose();
    for (const tex of this.crackTextures) {
      tex.dispose();
    }
  }
}
