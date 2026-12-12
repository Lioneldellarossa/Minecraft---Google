import * as THREE from 'three';
import type { ArrowProjectile, MobEntity, MobType } from '../gameplay/MobSystem';

interface MobVisualRig {
  readonly root: THREE.Group;
  readonly head: THREE.Mesh;
  readonly body: THREE.Mesh;
  readonly legs: THREE.Mesh[];
  readonly arms: THREE.Mesh[];
  readonly materials: THREE.MeshLambertMaterial[];
  readonly baseColors: number[];
}

function makePart(
  w: number,
  h: number,
  d: number,
  color: number,
  materials: THREE.MeshLambertMaterial[],
  baseColors: number[],
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshLambertMaterial({ color });
  materials.push(mat);
  baseColors.push(color);
  return new THREE.Mesh(geo, mat);
}

function buildMobRig(type: MobType): MobVisualRig {
  const root = new THREE.Group();
  const materials: THREE.MeshLambertMaterial[] = [];
  const baseColors: number[] = [];
  const legs: THREE.Mesh[] = [];
  const arms: THREE.Mesh[] = [];

  if (type === 'sheep' || type === 'pig' || type === 'cow') {
    const bodyColor = type === 'sheep' ? 0xf1f5f9 : type === 'pig' ? 0xf48fb1 : 0x5c4033;
    const skinColor = type === 'sheep' ? 0xe7c6a5 : type === 'pig' ? 0xf8bbd0 : 0x422d23;
    const bodyH = type === 'pig' ? 0.45 : 0.55;
    const legH = type === 'pig' ? 0.35 : 0.5;

    const body = makePart(0.55, bodyH, 0.85, bodyColor, materials, baseColors);
    body.position.set(0, legH + bodyH / 2, 0);
    root.add(body);

    const head = makePart(0.42, 0.4, 0.44, skinColor, materials, baseColors);
    head.position.set(0, legH + bodyH * 0.72, -0.52);
    root.add(head);

    // Eyes on -Z front of head
    for (const ex of [-0.11, 0.11]) {
      const eye = makePart(0.08, 0.08, 0.03, 0x0f172a, materials, baseColors);
      eye.position.set(ex, legH + bodyH * 0.76, -0.74);
      root.add(eye);
    }
    if (type === 'pig') {
      const snout = makePart(0.2, 0.14, 0.08, 0xf06292, materials, baseColors);
      snout.position.set(0, legH + bodyH * 0.62, -0.76);
      root.add(snout);
    }

    if (type === 'cow') {
      const spot = makePart(0.57, 0.28, 0.35, 0xf1f5f9, materials, baseColors);
      spot.position.set(0, legH + bodyH / 2 + 0.05, 0.05);
      root.add(spot);
    }

    const legOffsets: readonly [number, number][] = [
      [-0.17, -0.28],
      [0.17, -0.28],
      [-0.17, 0.28],
      [0.17, 0.28],
    ];
    for (const [lx, lz] of legOffsets) {
      const legGeo = new THREE.BoxGeometry(0.18, legH, 0.18);
      legGeo.translate(0, -legH / 2, 0);
      const legMat = new THREE.MeshLambertMaterial({ color: skinColor });
      materials.push(legMat);
      baseColors.push(skinColor);
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, legH, lz);
      root.add(leg);
      legs.push(leg);
    }

    return { root, head, body, legs, arms, materials, baseColors };
  }

  // Bipeds / Creeper
  if (type === 'creeper') {
    const green = 0x3ba842;
    const darkGreen = 0x26732c;
    const body = makePart(0.46, 0.72, 0.28, green, materials, baseColors);
    body.position.set(0, 0.76, 0);
    root.add(body);

    const head = makePart(0.46, 0.46, 0.46, green, materials, baseColors);
    head.position.set(0, 1.35, 0);
    root.add(head);

    // Classic creeper dark eyes/mouth blocks on -Z front
    const face = makePart(0.28, 0.24, 0.04, 0x0f172a, materials, baseColors);
    face.position.set(0, 1.33, -0.23);
    root.add(face);

    for (const [lx, lz] of [[-0.14, -0.15], [0.14, -0.15], [-0.14, 0.15], [0.14, 0.15]] as const) {
      const legGeo = new THREE.BoxGeometry(0.18, 0.4, 0.18);
      legGeo.translate(0, -0.2, 0);
      const legMat = new THREE.MeshLambertMaterial({ color: darkGreen });
      materials.push(legMat);
      baseColors.push(darkGreen);
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, 0.4, lz);
      root.add(leg);
      legs.push(leg);
    }

    return { root, head, body, legs, arms, materials, baseColors };
  }

  // Zombie & Skeleton
  const isSkel = type === 'skeleton';
  const skinColor = isSkel ? 0xe2e8f0 : 0x5c9449;
  const shirtColor = isSkel ? 0xcbd5e1 : 0x2563eb;
  const legColor = isSkel ? 0xcbd5e1 : 0x3b2f63;

  const body = makePart(isSkel ? 0.36 : 0.48, 0.7, 0.24, shirtColor, materials, baseColors);
  body.position.set(0, 1.05, 0);
  root.add(body);

  const head = makePart(0.44, 0.44, 0.44, skinColor, materials, baseColors);
  head.position.set(0, 1.62, 0);
  root.add(head);

  const eyeColor = isSkel ? 0x0f172a : 0x1e293b;
  for (const ex of [-0.11, 0.11]) {
    const eye = makePart(0.09, 0.07, 0.03, eyeColor, materials, baseColors);
    eye.position.set(ex, 1.65, -0.22);
    root.add(eye);
  }

  for (const lx of [-0.12, 0.12]) {
    const legGeo = new THREE.BoxGeometry(isSkel ? 0.12 : 0.2, 0.7, isSkel ? 0.12 : 0.2);
    legGeo.translate(0, -0.35, 0);
    const legMat = new THREE.MeshLambertMaterial({ color: legColor });
    materials.push(legMat);
    baseColors.push(legColor);
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, 0.7, 0);
    root.add(leg);
    legs.push(leg);
  }

  for (const ax of [-0.32, 0.32]) {
    const armGeo = new THREE.BoxGeometry(isSkel ? 0.11 : 0.18, 0.65, isSkel ? 0.11 : 0.18);
    armGeo.translate(0, -0.25, -0.2);
    const armMat = new THREE.MeshLambertMaterial({ color: skinColor });
    materials.push(armMat);
    baseColors.push(skinColor);
    const arm = new THREE.Mesh(armGeo, armMat);
    arm.position.set(ax, 1.32, 0);
    arm.rotation.x = Math.PI * 0.45;
    root.add(arm);
    arms.push(arm);
  }

  return { root, head, body, legs, arms, materials, baseColors };
}

export class MobRenderer {
  private readonly root: THREE.Group;
  private readonly rigs = new Map<string, MobVisualRig>();
  private readonly arrowMeshes = new Map<string, THREE.Mesh>();
  private readonly arrowGeo = new THREE.BoxGeometry(0.08, 0.08, 0.55);
  private readonly arrowMat = new THREE.MeshBasicMaterial({ color: 0x9c7242 });

  public constructor(scene: THREE.Scene) {
    this.root = new THREE.Group();
    this.root.name = 'MobsRoot';
    scene.add(this.root);

    // Subtle directional + ambient lighting for Three.js MeshLambertMaterial mobs
    const ambient = new THREE.AmbientLight(0xffffff, 0.85);
    const sun = new THREE.DirectionalLight(0xffffff, 0.65);
    sun.position.set(1, 2, 1);
    this.root.add(ambient, sun);
  }

  public sync(
    mobs: readonly MobEntity[],
    arrows: readonly ArrowProjectile[],
    sunIntensity: number,
  ): void {
    const activeMobIds = new Set<string>();

    for (const mob of mobs) {
      activeMobIds.add(mob.id);
      let rig = this.rigs.get(mob.id);
      if (!rig) {
        rig = buildMobRig(mob.type);
        this.root.add(rig.root);
        this.rigs.set(mob.id, rig);
      }

      rig.root.position.set(mob.x, mob.y, mob.z);
      rig.root.rotation.y = mob.yaw;

      // Creeper fuse swelling
      if (mob.isFusing) {
        const swell = 1 + Math.sin(mob.fuseTimer * 24) * 0.08 + mob.fuseTimer * 0.14;
        rig.root.scale.set(swell, 1 + mob.fuseTimer * 0.08, swell);
      } else {
        rig.root.scale.set(1, 1, 1);
      }

      // Articulated limb swing animation
      const swing = Math.sin(mob.walkPhase) * 0.55 * Math.min(1, Math.hypot(mob.vx, mob.vz));
      if (rig.legs.length >= 4) {
        if (rig.legs[0]) rig.legs[0].rotation.x = swing;
        if (rig.legs[1]) rig.legs[1].rotation.x = -swing;
        if (rig.legs[2]) rig.legs[2].rotation.x = -swing;
        if (rig.legs[3]) rig.legs[3].rotation.x = swing;
      } else if (rig.legs.length >= 2) {
        if (rig.legs[0]) rig.legs[0].rotation.x = swing;
        if (rig.legs[1]) rig.legs[1].rotation.x = -swing;
      }

      // Hurt red flash / Creeper white flash / Burn orange tint / Day-Night brightness
      const flashRed = mob.hurtFlashTimer > 0;
      const flashWhite = mob.isFusing && Math.floor(mob.fuseTimer * 10) % 2 === 0;
      const shade = Math.max(0.28, sunIntensity);

      for (let m = 0; m < rig.materials.length; m++) {
        const mat = rig.materials[m];
        const base = rig.baseColors[m] ?? 0xffffff;
        if (!mat) continue;
        if (flashRed) {
          mat.color.setHex(0xff3b3b);
        } else if (flashWhite) {
          mat.color.setHex(0xffffff);
        } else if (mob.onFire) {
          mat.color.setHex(0xf97316);
        } else {
          mat.color.setHex(base).multiplyScalar(shade);
        }
      }
    }

    for (const [id, rig] of this.rigs.entries()) {
      if (!activeMobIds.has(id)) {
        this.root.remove(rig.root);
        for (const mat of rig.materials) mat.dispose();
        rig.root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.geometry.dispose();
        });
        this.rigs.delete(id);
      }
    }

    // Arrows
    const activeArrowIds = new Set<string>();
    for (const a of arrows) {
      activeArrowIds.add(a.id);
      let mesh = this.arrowMeshes.get(a.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.arrowGeo, this.arrowMat);
        this.root.add(mesh);
        this.arrowMeshes.set(a.id, mesh);
      }
      mesh.position.set(a.x, a.y, a.z);
      mesh.lookAt(a.x + a.vx, a.y + a.vy, a.z + a.vz);
    }

    for (const [id, mesh] of this.arrowMeshes.entries()) {
      if (!activeArrowIds.has(id)) {
        this.root.remove(mesh);
        this.arrowMeshes.delete(id);
      }
    }
  }

  public dispose(): void {
    for (const rig of this.rigs.values()) {
      this.root.remove(rig.root);
      for (const mat of rig.materials) mat.dispose();
      rig.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
    }
    this.rigs.clear();
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
  }
}
