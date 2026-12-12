import * as THREE from 'three';

const MAX_PARTICLES = 512;

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  scale: number;
  r: number;
  g: number;
  b: number;
}

export class ParticleSystem {
  private readonly mesh: THREE.InstancedMesh;
  private readonly slots: ParticleSlot[];
  private readonly dummy = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();
  private cursor = 0;

  public constructor(scene: THREE.Scene) {
    const geo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    scene.add(this.mesh);

    this.slots = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      gravity: 16,
      scale: 1,
      r: 1,
      g: 1,
      b: 1,
    }));
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count = 14,
    speed = 3.2,
    gravity = 18,
    scale = 1,
  ): void {
    this.tempColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const slot = this.slots[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      if (!slot) continue;

      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.65;
      slot.y = y + (Math.random() - 0.5) * 0.65;
      slot.z = z + (Math.random() - 0.5) * 0.65;
      slot.vx = (Math.random() - 0.5) * speed * 1.4;
      slot.vy = Math.random() * speed * 0.9 + 0.8;
      slot.vz = (Math.random() - 0.5) * speed * 1.4;
      slot.life = 0;
      slot.maxLife = 0.35 + Math.random() * 0.35;
      slot.gravity = gravity;
      slot.scale = scale * (0.7 + Math.random() * 0.6);
      const jitter = 0.85 + Math.random() * 0.3;
      slot.r = this.tempColor.r * jitter;
      slot.g = this.tempColor.g * jitter;
      slot.b = this.tempColor.b * jitter;
    }
  }

  public spawnSingle(opts: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    colorHex: number;
    maxLife: number;
    gravity: number;
    scale: number;
  }): void {
    const slot = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    if (!slot) return;
    this.tempColor.setHex(opts.colorHex);
    slot.active = true;
    slot.x = opts.x;
    slot.y = opts.y;
    slot.z = opts.z;
    slot.vx = opts.vx;
    slot.vy = opts.vy;
    slot.vz = opts.vz;
    slot.life = 0;
    slot.maxLife = opts.maxLife;
    slot.gravity = opts.gravity;
    slot.scale = opts.scale;
    slot.r = this.tempColor.r;
    slot.g = this.tempColor.g;
    slot.b = this.tempColor.b;
  }

  public update(dt: number): void {
    let activeCount = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const s = this.slots[i];
      if (!s || !s.active) continue;

      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        continue;
      }

      s.vy -= s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const fade = 1 - s.life / s.maxLife;
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.scale.setScalar(s.scale * fade);
      this.dummy.updateMatrix();

      this.mesh.setMatrixAt(activeCount, this.dummy.matrix);
      this.tempColor.setRGB(s.r, s.g, s.b);
      this.mesh.setColorAt(activeCount, this.tempColor);
      activeCount++;
    }

    this.mesh.count = activeCount;
    if (activeCount > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) {
        this.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public getActiveCount(): number {
    return this.mesh.count;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
