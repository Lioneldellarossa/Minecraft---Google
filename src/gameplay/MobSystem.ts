import { BlockIds, getBlockDef, isSolidBlock } from '../blocks/BlockRegistry';
import { WORLD_HEIGHT } from '../core/constants';
import { createItemStack, type ItemStack } from './Inventory';
import type { WorldStore } from '../world/WorldStore';

export type MobType = 'sheep' | 'pig' | 'cow' | 'zombie' | 'skeleton' | 'creeper';

export interface MobEntity {
  readonly id: string;
  readonly type: MobType;
  readonly hostile: boolean;
  readonly width: number;
  readonly height: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  health: number;
  maxHealth: number;
  onGround: boolean;
  hurtFlashTimer: number;
  onFire: boolean;
  burnTickTimer: number;
  fuseTimer: number;
  isFusing: boolean;
  attackCooldown: number;
  walkPhase: number;
  wanderAngle: number;
  wanderTimer: number;
}

export interface ArrowProjectile {
  readonly id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  damage: number;
}

export interface ExplosionEvent {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly droppedLoot: Array<{ x: number; y: number; z: number; stack: ItemStack }>;
  readonly affectedBlocks: Array<{ x: number; y: number; z: number; prevId: number }>;
}

export interface MobStepContext {
  readonly playerX: number;
  readonly playerY: number;
  readonly playerZ: number;
  readonly sunIntensity: number;
  readonly playerAlive: boolean;
}

export interface MobStepResult {
  readonly playerDamage: number;
  readonly damageCause: string;
  readonly explosions: ExplosionEvent[];
  readonly bowFired: boolean;
  readonly creeperHissed: boolean;
}

interface MobArchetype {
  readonly hostile: boolean;
  readonly width: number;
  readonly height: number;
  readonly maxHealth: number;
  readonly speed: number;
}

const ARCHETYPES: Record<MobType, MobArchetype> = {
  sheep: { hostile: false, width: 0.75, height: 1.25, maxHealth: 8, speed: 1.7 },
  pig: { hostile: false, width: 0.75, height: 0.9, maxHealth: 10, speed: 1.8 },
  cow: { hostile: false, width: 0.85, height: 1.35, maxHealth: 10, speed: 1.6 },
  zombie: { hostile: true, width: 0.65, height: 1.85, maxHealth: 20, speed: 2.6 },
  skeleton: { hostile: true, width: 0.65, height: 1.85, maxHealth: 20, speed: 2.5 },
  creeper: { hostile: true, width: 0.65, height: 1.7, maxHealth: 20, speed: 2.55 },
};

const MAX_MOBS = 24;
const DESPAWN_DIST = 96;
const GRAVITY = 26;

export class MobManager {
  private readonly mobs: MobEntity[] = [];
  private readonly arrows: ArrowProjectile[] = [];
  private nextId = 1;
  private spawnCooldown = 2.0;

  public getMobs(): readonly MobEntity[] {
    return this.mobs;
  }

  public getArrows(): readonly ArrowProjectile[] {
    return this.arrows;
  }

  public clear(): void {
    this.mobs.length = 0;
    this.arrows.length = 0;
  }

  public spawn(type: MobType, x: number, y: number, z: number): MobEntity | null {
    const arch = ARCHETYPES[type];
    const mob: MobEntity = {
      id: `mob_${this.nextId++}`,
      type,
      hostile: arch.hostile,
      width: arch.width,
      height: arch.height,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.random() * Math.PI * 2,
      health: arch.maxHealth,
      maxHealth: arch.maxHealth,
      onGround: false,
      hurtFlashTimer: 0,
      onFire: false,
      burnTickTimer: 0,
      fuseTimer: 0,
      isFusing: false,
      attackCooldown: 0.6,
      walkPhase: 0,
      wanderAngle: Math.random() * Math.PI * 2,
      wanderTimer: 1 + Math.random() * 3,
    };
    this.mobs.push(mob);
    return mob;
  }

  public raycastHitMob(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxReach = 4.2,
  ): { readonly mob: MobEntity; readonly distance: number } | null {
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return null;
    const ndx = dx / len;
    const ndy = dy / len;
    const ndz = dz / len;

    let bestMob: MobEntity | null = null;
    let bestDist = maxReach;

    for (const mob of this.mobs) {
      if (mob.health <= 0) continue;
      const hw = mob.width * 0.65;
      const minX = mob.x - hw;
      const maxX = mob.x + hw;
      const minY = mob.y;
      const maxY = mob.y + mob.height;
      const minZ = mob.z - hw;
      const maxZ = mob.z + hw;

      const t1 = (minX - ox) / (ndx || 1e-8);
      const t2 = (maxX - ox) / (ndx || 1e-8);
      const t3 = (minY - oy) / (ndy || 1e-8);
      const t4 = (maxY - oy) / (ndy || 1e-8);
      const t5 = (minZ - oz) / (ndz || 1e-8);
      const t6 = (maxZ - oz) / (ndz || 1e-8);

      const tMin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
      const tMax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));

      if (tMax >= 0 && tMin <= tMax && tMin <= bestDist) {
        bestDist = Math.max(0, tMin);
        bestMob = mob;
      }
    }

    return bestMob ? { mob: bestMob, distance: bestDist } : null;
  }

  public damageMob(
    mobId: string,
    damage: number,
    knockDirX: number,
    knockDirZ: number,
  ): { readonly hit: boolean; readonly killed: boolean; readonly drops: ItemStack[] } {
    const mob = this.mobs.find((m) => m.id === mobId);
    if (!mob || mob.health <= 0) return { hit: false, killed: false, drops: [] };

    mob.health = Math.max(0, mob.health - damage);
    mob.hurtFlashTimer = 0.28;
    const kLen = Math.hypot(knockDirX, knockDirZ) || 1;
    mob.vx = (knockDirX / kLen) * 5.8;
    mob.vz = (knockDirZ / kLen) * 5.8;
    if (mob.onGround) {
      mob.vy = 4.6;
      mob.onGround = false;
    }

    if (mob.health <= 0) {
      return { hit: true, killed: true, drops: this.rollDrops(mob.type) };
    }
    return { hit: true, killed: false, drops: [] };
  }

  private rollDrops(type: MobType): ItemStack[] {
    switch (type) {
      case 'sheep':
        return [createItemStack('white_wool', 1), createItemStack('raw_mutton', 1)];
      case 'pig':
        return [createItemStack('raw_porkchop', 1 + (Math.random() < 0.5 ? 1 : 0))];
      case 'cow':
        return [createItemStack('raw_beef', 1), createItemStack('leather', 1)];
      case 'zombie':
        return Math.random() < 0.35 ? [createItemStack('iron_ingot', 1)] : [];
      case 'skeleton':
        return [createItemStack('bone', 1), createItemStack('arrow', 1 + (Math.random() < 0.5 ? 1 : 0))];
      case 'creeper':
        return [createItemStack('gunpowder', 1)];
    }
  }

  public tryNaturalSpawn(
    world: WorldStore,
    playerX: number,
    _playerY: number,
    playerZ: number,
    sunIntensity: number,
  ): void {
    if (this.mobs.length >= MAX_MOBS) return;
    const angle = Math.random() * Math.PI * 2;
    const dist = 16 + Math.random() * 24;
    const wx = Math.floor(playerX + Math.cos(angle) * dist);
    const wz = Math.floor(playerZ + Math.sin(angle) * dist);
    if (!world.hasChunk(Math.floor(wx / 16), Math.floor(wz / 16))) return;

    // Scan surface downward for standable block
    let spawnY = -1;
    for (let y = 130; y >= 10; y--) {
      const ground = world.getBlock(wx, y, wz);
      if (isSolidBlock(ground)) {
        if (
          world.getBlock(wx, y + 1, wz) === BlockIds.AIR &&
          world.getBlock(wx, y + 2, wz) === BlockIds.AIR
        ) {
          spawnY = y + 1;
        }
        break;
      }
    }
    if (spawnY < 0) return;

    const sky = world.getSkyLight(wx, spawnY, wz);
    const blk = world.getBlockLight(wx, spawnY, wz);
    const groundId = world.getBlock(wx, spawnY - 1, wz);
    const effectiveLight = Math.max(sky * sunIntensity, blk);

    if (effectiveLight <= 7) {
      const hostiles: readonly MobType[] = ['zombie', 'skeleton', 'creeper'];
      const chosen = hostiles[Math.floor(Math.random() * hostiles.length)] ?? 'zombie';
      this.spawn(chosen, wx + 0.5, spawnY, wz + 0.5);
    } else if (sunIntensity > 0.65 && (groundId === BlockIds.GRASS_BLOCK || groundId === BlockIds.SNOW_GRASS)) {
      const passives: readonly MobType[] = ['sheep', 'pig', 'cow'];
      const chosen = passives[Math.floor(Math.random() * passives.length)] ?? 'sheep';
      this.spawn(chosen, wx + 0.5, spawnY, wz + 0.5);
    }
  }

  public update(dt: number, world: WorldStore, ctx: MobStepContext): MobStepResult {
    let playerDamage = 0;
    let damageCause = '';
    const explosions: ExplosionEvent[] = [];
    let bowFired = false;
    let creeperHissed = false;

    this.spawnCooldown -= dt;
    if (this.spawnCooldown <= 0) {
      this.spawnCooldown = 3.5;
      this.tryNaturalSpawn(world, ctx.playerX, ctx.playerY, ctx.playerZ, ctx.sunIntensity);
    }

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const mob = this.mobs[i];
      if (!mob) continue;
      if (mob.health <= 0) {
        this.mobs.splice(i, 1);
        continue;
      }

      const distToPlayer = Math.hypot(ctx.playerX - mob.x, ctx.playerY - mob.y, ctx.playerZ - mob.z);
      if (distToPlayer > DESPAWN_DIST) {
        this.mobs.splice(i, 1);
        continue;
      }

      if (mob.hurtFlashTimer > 0) mob.hurtFlashTimer = Math.max(0, mob.hurtFlashTimer - dt);
      if (mob.attackCooldown > 0) mob.attackCooldown = Math.max(0, mob.attackCooldown - dt);

      // Zombie daylight burn
      if (mob.type === 'zombie' && ctx.sunIntensity > 0.65) {
        const sky = world.getSkyLight(Math.floor(mob.x), Math.floor(mob.y + 1), Math.floor(mob.z));
        if (sky >= 12) {
          mob.onFire = true;
          mob.burnTickTimer += dt;
          if (mob.burnTickTimer >= 0.8) {
            mob.burnTickTimer -= 0.8;
            mob.health = Math.max(0, mob.health - 2);
            mob.hurtFlashTimer = 0.2;
          }
        } else {
          mob.onFire = false;
        }
      } else {
        mob.onFire = false;
      }
      if (mob.health <= 0) {
        this.mobs.splice(i, 1);
        continue;
      }

      const arch = ARCHETYPES[mob.type];
      let wishX = 0;
      let wishZ = 0;

      if (mob.hostile && ctx.playerAlive && distToPlayer <= 16) {
        const dx = ctx.playerX - mob.x;
        const dz = ctx.playerZ - mob.z;
        const hDist = Math.hypot(dx, dz) || 1;
        mob.yaw = Math.atan2(-dx, -dz);

        if (mob.type === 'creeper') {
          if (distToPlayer <= 3.2) {
            if (!mob.isFusing) {
              mob.isFusing = true;
              creeperHissed = true;
            }
            mob.fuseTimer += dt;
            if (mob.fuseTimer >= 1.5) {
              const exp = this.detonateCreeper(mob, world);
              explosions.push(exp);
              if (distToPlayer <= 5.5) {
                const dmg = Math.max(1, Math.round((1 - distToPlayer / 5.5) * 14));
                playerDamage += dmg;
                damageCause = 'Von einem Creeper gesprengt';
              }
              this.mobs.splice(i, 1);
              continue;
            }
          } else {
            mob.isFusing = false;
            mob.fuseTimer = Math.max(0, mob.fuseTimer - dt * 2);
            wishX = dx / hDist;
            wishZ = dz / hDist;
          }
        } else if (mob.type === 'skeleton') {
          if (hDist > 9.5) {
            wishX = dx / hDist;
            wishZ = dz / hDist;
          } else if (hDist < 5.0) {
            wishX = -dx / hDist;
            wishZ = -dz / hDist;
          }
          if (mob.attackCooldown <= 0) {
            mob.attackCooldown = 2.2;
            this.fireSkeletonArrow(mob, ctx.playerX, ctx.playerY + 1.1, ctx.playerZ);
            bowFired = true;
          }
        } else {
          // Zombie melee pursuit
          if (hDist > 1.1) {
            wishX = dx / hDist;
            wishZ = dz / hDist;
          }
          if (distToPlayer <= 1.6 && mob.attackCooldown <= 0) {
            mob.attackCooldown = 1.1;
            playerDamage += 3;
            damageCause = 'Von einem Zombie besiegt';
          }
        }
      } else {
        // Passive or idle wandering
        mob.wanderTimer -= dt;
        if (mob.wanderTimer <= 0) {
          mob.wanderTimer = 2.0 + Math.random() * 3.5;
          mob.wanderAngle = Math.random() < 0.35 ? -1 : Math.random() * Math.PI * 2;
        }
        if (mob.wanderAngle >= 0) {
          wishX = Math.cos(mob.wanderAngle);
          wishZ = Math.sin(mob.wanderAngle);
          mob.yaw = Math.atan2(-wishX, -wishZ);
        }
      }

      const targetVx = wishX * arch.speed;
      const targetVz = wishZ * arch.speed;
      mob.vx += (targetVx - mob.vx) * Math.min(1, 8 * dt);
      mob.vz += (targetVz - mob.vz) * Math.min(1, 8 * dt);

      // Jump over 1-block solid obstacles ahead
      if (mob.onGround && (wishX !== 0 || wishZ !== 0)) {
        const aheadX = Math.floor(mob.x + wishX * (mob.width * 0.7 + 0.35));
        const aheadZ = Math.floor(mob.z + wishZ * (mob.width * 0.7 + 0.35));
        const footY = Math.floor(mob.y + 0.2);
        if (
          isSolidBlock(world.getBlock(aheadX, footY, aheadZ)) &&
          !isSolidBlock(world.getBlock(aheadX, footY + 1, aheadZ))
        ) {
          mob.vy = 7.6;
          mob.onGround = false;
        }
      }

      // Gravity & simple AABB step
      mob.vy -= GRAVITY * dt;
      this.stepMobPhysics(mob, world, dt);
      mob.walkPhase += Math.hypot(mob.vx, mob.vz) * dt * 3.2;
    }

    // Update skeleton arrows
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      if (!a) continue;
      a.age += dt;
      if (a.age > 6.0) {
        this.arrows.splice(i, 1);
        continue;
      }
      a.vy -= 14 * dt;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.z += a.vz * dt;

      if (isSolidBlock(world.getBlock(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z)))) {
        this.arrows.splice(i, 1);
        continue;
      }

      if (
        ctx.playerAlive &&
        Math.abs(a.x - ctx.playerX) < 0.45 &&
        Math.abs(a.z - ctx.playerZ) < 0.45 &&
        a.y >= ctx.playerY &&
        a.y <= ctx.playerY + 1.8
      ) {
        playerDamage += a.damage;
        damageCause = 'Von einem Skelett erschossen';
        this.arrows.splice(i, 1);
      }
    }

    return { playerDamage, damageCause, explosions, bowFired, creeperHissed };
  }

  private fireSkeletonArrow(mob: MobEntity, tx: number, ty: number, tz: number): void {
    const sx = mob.x;
    const sy = mob.y + 1.45;
    const sz = mob.z;
    const dx = tx - sx;
    const dz = tz - sz;
    const hDist = Math.hypot(dx, dz) || 1;
    const speed = 15;
    const flightTime = hDist / speed;
    const dy = ty - sy + 0.5 * 14 * flightTime * flightTime * 0.45;
    const len = Math.hypot(dx, dy, dz) || 1;

    this.arrows.push({
      id: `arrow_${this.nextId++}`,
      x: sx,
      y: sy,
      z: sz,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      vz: (dz / len) * speed,
      age: 0,
      damage: 3,
    });
  }

  private detonateCreeper(mob: MobEntity, world: WorldStore): ExplosionEvent {
    const cx = Math.floor(mob.x);
    const cy = Math.floor(mob.y + 0.5);
    const cz = Math.floor(mob.z);
    const radius = 2.6;
    const rCeil = Math.ceil(radius);
    const droppedLoot: Array<{ x: number; y: number; z: number; stack: ItemStack }> = [];
    const affectedBlocks: Array<{ x: number; y: number; z: number; prevId: number }> = [];

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dz = -rCeil; dz <= rCeil; dz++) {
        for (let dx = -rCeil; dx <= rCeil; dx++) {
          if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
          const bx = cx + dx;
          const by = cy + dy;
          const bz = cz + dz;
          if (by <= 0 || by >= WORLD_HEIGHT) continue;
          const id = world.getBlock(bx, by, bz);
          if (id === BlockIds.AIR) continue;
          const def = getBlockDef(id);
          if (def.hardness < 0) continue; // Preserves bedrock & fluids
          world.setBlock(bx, by, bz, BlockIds.AIR);
          affectedBlocks.push({ x: bx, y: by, z: bz, prevId: id });
          if (def.dropItemKey && Math.random() < 0.4) {
            droppedLoot.push({
              x: bx + 0.5,
              y: by + 0.5,
              z: bz + 0.5,
              stack: createItemStack(def.dropItemKey, 1),
            });
          }
        }
      }
    }

    return {
      x: mob.x,
      y: mob.y + 0.5,
      z: mob.z,
      radius,
      droppedLoot,
      affectedBlocks,
    };
  }

  private stepMobPhysics(mob: MobEntity, world: WorldStore, dt: number): void {
    const hw = mob.width * 0.45;

    // Y axis
    const nextY = mob.y + mob.vy * dt;
    let grounded = false;
    const minBx = Math.floor(mob.x - hw);
    const maxBx = Math.floor(mob.x + hw);
    const minBz = Math.floor(mob.z - hw);
    const maxBz = Math.floor(mob.z + hw);

    if (mob.vy <= 0) {
      const footY = Math.floor(nextY);
      for (let bz = minBz; bz <= maxBz; bz++) {
        for (let bx = minBx; bx <= maxBx; bx++) {
          if (isSolidBlock(world.getBlock(bx, footY, bz))) {
            mob.y = footY + 1;
            mob.vy = 0;
            grounded = true;
            break;
          }
        }
        if (grounded) break;
      }
      if (!grounded) mob.y = nextY;
    } else {
      const headY = Math.floor(nextY + mob.height);
      let blocked = false;
      for (let bz = minBz; bz <= maxBz; bz++) {
        for (let bx = minBx; bx <= maxBx; bx++) {
          if (isSolidBlock(world.getBlock(bx, headY, bz))) {
            mob.vy = 0;
            blocked = true;
            break;
          }
        }
        if (blocked) break;
      }
      if (!blocked) mob.y = nextY;
    }
    mob.onGround = grounded;

    // X & Z horizontal collision
    const nextX = mob.x + mob.vx * dt;
    const bodyY0 = Math.floor(mob.y + 0.1);
    const bodyY1 = Math.floor(mob.y + mob.height - 0.1);
    let xBlocked = false;
    const checkBx = Math.floor(nextX + (mob.vx >= 0 ? hw : -hw));
    for (let by = bodyY0; by <= bodyY1 && !xBlocked; by++) {
      for (let bz = minBz; bz <= maxBz; bz++) {
        if (isSolidBlock(world.getBlock(checkBx, by, bz))) {
          xBlocked = true;
          break;
        }
      }
    }
    if (!xBlocked) mob.x = nextX;
    else mob.vx = 0;

    const nextZ = mob.z + mob.vz * dt;
    let zBlocked = false;
    const checkBz = Math.floor(nextZ + (mob.vz >= 0 ? hw : -hw));
    for (let by = bodyY0; by <= bodyY1 && !zBlocked; by++) {
      for (let bx = Math.floor(mob.x - hw); bx <= Math.floor(mob.x + hw); bx++) {
        if (isSolidBlock(world.getBlock(bx, by, checkBz))) {
          zBlocked = true;
          break;
        }
      }
    }
    if (!zBlocked) mob.z = nextZ;
    else mob.vz = 0;
  }
}
