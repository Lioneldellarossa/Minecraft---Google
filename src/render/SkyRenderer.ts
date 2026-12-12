import * as THREE from 'three';
import { createPrng } from '../core/prng';
import type { SkyState } from '../world/SkyTime';

const CLOUD_COUNT = 48;

export class SkyRenderer {
  private readonly root: THREE.Group;
  private readonly sunMesh: THREE.Mesh;
  private readonly moonMesh: THREE.Mesh;
  private readonly stars: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly clouds: THREE.InstancedMesh;
  private readonly cloudMat: THREE.MeshBasicMaterial;
  private readonly cloudOffsets: Array<{ x: number; y: number; z: number; sx: number; sz: number }>;
  private readonly dummy = new THREE.Object3D();
  private cloudDrift = 0;
  private cloudsEnabled = true;

  public constructor(scene: THREE.Scene) {
    this.root = new THREE.Group();
    this.root.name = 'SkyDome';
    scene.add(this.root);

    // Sun & Moon quads
    this.sunMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ color: 0xfff3a8, side: THREE.DoubleSide, fog: false }),
    );
    this.root.add(this.sunMesh);

    this.moonMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0, side: THREE.DoubleSide, fog: false }),
    );
    this.root.add(this.moonMesh);

    // Deterministic Starfield
    const rng = createPrng(9001);
    const starPositions = new Float32Array(500 * 3);
    for (let i = 0; i < 500; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const r = 155;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) * 0.85 + 15;
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.6,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.root.add(this.stars);

    // 3D Voxel Clouds
    const cloudGeo = new THREE.BoxGeometry(1, 3.2, 1);
    this.cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      fog: true,
    });
    this.clouds = new THREE.InstancedMesh(cloudGeo, this.cloudMat, CLOUD_COUNT);
    this.clouds.frustumCulled = false;
    this.cloudOffsets = [];
    for (let i = 0; i < CLOUD_COUNT; i++) {
      this.cloudOffsets.push({
        x: (rng() - 0.5) * 260,
        y: 146 + (rng() - 0.5) * 6,
        z: (rng() - 0.5) * 260,
        sx: 10 + rng() * 18,
        sz: 8 + rng() * 14,
      });
    }
    scene.add(this.clouds);
  }

  public setCloudsEnabled(enabled: boolean): void {
    this.cloudsEnabled = enabled;
    this.clouds.visible = enabled;
  }

  public update(playerX: number, playerZ: number, sky: SkyState, dt: number): void {
    this.root.position.set(playerX, 64, playerZ);
    const orbitRadius = 138;
    const sx = Math.cos(sky.sunAngle) * orbitRadius;
    const sy = Math.sin(sky.sunAngle) * orbitRadius;

    this.sunMesh.position.set(sx, sy, -22);
    this.sunMesh.lookAt(playerX, 64, playerZ);

    this.moonMesh.position.set(-sx, -sy, 22);
    this.moonMesh.lookAt(playerX, 64, playerZ);

    this.starMat.opacity = sky.starOpacity;
    this.stars.visible = sky.starOpacity > 0.02;
    this.stars.rotation.z = sky.sunAngle * 0.25;

    if (this.cloudsEnabled) {
      this.cloudDrift = (this.cloudDrift + dt * 1.4) % 260;
      const shade = 0.28 + sky.sunIntensity * 0.72;
      this.cloudMat.color.setRGB(shade, shade, shade * 1.02);

      for (let i = 0; i < CLOUD_COUNT; i++) {
        const c = this.cloudOffsets[i];
        if (!c) continue;
        let wx = c.x + this.cloudDrift;
        if (wx > 130) wx -= 260;
        this.dummy.position.set(playerX + wx, c.y, playerZ + c.z);
        this.dummy.scale.set(c.sx, 1, c.sz);
        this.dummy.updateMatrix();
        this.clouds.setMatrixAt(i, this.dummy.matrix);
      }
      this.clouds.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.sunMesh.geometry.dispose();
    (this.sunMesh.material as THREE.Material).dispose();
    this.moonMesh.geometry.dispose();
    (this.moonMesh.material as THREE.Material).dispose();
    this.stars.geometry.dispose();
    this.starMat.dispose();
    this.clouds.geometry.dispose();
    this.cloudMat.dispose();
  }
}
