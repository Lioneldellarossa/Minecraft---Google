import type { Inventory } from './Inventory';
import { getItemDef } from './ItemRegistry';

export interface SurvivalState {
  health: number;
  maxHealth: number;
  hunger: number;
  maxHunger: number;
  saturation: number;
  oxygen: number;
  maxOxygen: number;
  exhaustion: number;
  regenTimer: number;
  drownTimer: number;
  starveTimer: number;
  hurtFlashTimer: number;
  dead: boolean;
  lastDamageCause: string;
}

export function createSurvivalState(): SurvivalState {
  return {
    health: 20,
    maxHealth: 20,
    hunger: 20,
    maxHunger: 20,
    saturation: 5,
    oxygen: 20,
    maxOxygen: 20,
    exhaustion: 0,
    regenTimer: 0,
    drownTimer: 0,
    starveTimer: 0,
    hurtFlashTimer: 0,
    dead: false,
    lastDamageCause: '',
  };
}

export function applyPlayerDamage(
  vitals: SurvivalState,
  rawAmount: number,
  armorDefense: number,
  cause: string,
  ignoreArmor = false,
): number {
  if (vitals.dead || rawAmount <= 0) return 0;
  const mitigation = ignoreArmor ? 1 : Math.max(0.2, 1 - armorDefense * 0.035);
  const actual = Math.max(1, Math.round(rawAmount * mitigation));
  vitals.health = Math.max(0, vitals.health - actual);
  vitals.hurtFlashTimer = 0.35;
  vitals.lastDamageCause = cause;
  if (vitals.health <= 0) {
    vitals.dead = true;
  }
  return actual;
}

export function stepPlayerSurvival(
  vitals: SurvivalState,
  ctx: {
    readonly dt: number;
    readonly gameMode: 'survival' | 'creative';
    readonly headInWater: boolean;
    readonly isSprinting: boolean;
    readonly landedFallDistance: number;
    readonly armorDefense: number;
  },
): { readonly damageTaken: number } {
  if (vitals.hurtFlashTimer > 0) {
    vitals.hurtFlashTimer = Math.max(0, vitals.hurtFlashTimer - ctx.dt);
  }

  if (ctx.gameMode === 'creative') {
    vitals.health = vitals.maxHealth;
    vitals.hunger = vitals.maxHunger;
    vitals.oxygen = vitals.maxOxygen;
    vitals.dead = false;
    return { damageTaken: 0 };
  }

  if (vitals.dead) return { damageTaken: 0 };

  let damageTaken = 0;

  // 1. Fall damage
  if (ctx.landedFallDistance > 3.0) {
    const rawFall = Math.floor(ctx.landedFallDistance - 3.0);
    if (rawFall > 0) {
      damageTaken += applyPlayerDamage(vitals, rawFall, ctx.armorDefense, 'Aus großer Höhe gestürzt');
    }
  }

  // 2. Oxygen & drowning
  if (ctx.headInWater) {
    vitals.oxygen = Math.max(0, vitals.oxygen - 2.0 * ctx.dt);
    if (vitals.oxygen <= 0) {
      vitals.drownTimer += ctx.dt;
      if (vitals.drownTimer >= 1.0) {
        vitals.drownTimer -= 1.0;
        damageTaken += applyPlayerDamage(vitals, 2, 0, 'Ertrunken', true);
      }
    }
  } else {
    vitals.oxygen = Math.min(vitals.maxOxygen, vitals.oxygen + 10.0 * ctx.dt);
    vitals.drownTimer = 0;
  }

  // 3. Sprint exhaustion -> saturation/hunger
  if (ctx.isSprinting) {
    vitals.exhaustion += ctx.dt * 0.75;
    if (vitals.exhaustion >= 4.0) {
      vitals.exhaustion -= 4.0;
      if (vitals.saturation > 0) {
        vitals.saturation = Math.max(0, vitals.saturation - 1);
      } else {
        vitals.hunger = Math.max(0, vitals.hunger - 1);
      }
    }
  }

  // 4. Natural regeneration when hunger >= 18
  if (!vitals.dead && vitals.hunger >= 18 && vitals.health < vitals.maxHealth) {
    vitals.regenTimer += ctx.dt;
    if (vitals.regenTimer >= 3.0) {
      vitals.regenTimer -= 3.0;
      vitals.health = Math.min(vitals.maxHealth, vitals.health + 1);
      if (vitals.saturation > 0) {
        vitals.saturation = Math.max(0, vitals.saturation - 1);
      } else {
        vitals.hunger = Math.max(0, vitals.hunger - 1);
      }
    }
  } else {
    vitals.regenTimer = 0;
  }

  // 5. Starvation when hunger === 0
  if (!vitals.dead && vitals.hunger <= 0) {
    vitals.starveTimer += ctx.dt;
    if (vitals.starveTimer >= 4.0) {
      vitals.starveTimer -= 4.0;
      damageTaken += applyPlayerDamage(vitals, 1, 0, 'Verhungert', true);
    }
  } else {
    vitals.starveTimer = 0;
  }

  return { damageTaken };
}

export function tryEatFood(vitals: SurvivalState, inv: Inventory): boolean {
  if (vitals.dead || vitals.hunger >= vitals.maxHunger) return false;
  const held = inv.getSelectedStack();
  if (!held) return false;
  const def = getItemDef(held.itemId);
  if (!def || def.category !== 'food' || def.foodRestore <= 0) return false;

  if (!inv.consumeSelected(1)) return false;
  vitals.hunger = Math.min(vitals.maxHunger, vitals.hunger + def.foodRestore);
  vitals.saturation = Math.min(vitals.hunger, vitals.saturation + def.saturationRestore);
  return true;
}

export function respawnSurvivalState(vitals: SurvivalState): void {
  vitals.health = vitals.maxHealth;
  vitals.hunger = vitals.maxHunger;
  vitals.saturation = 5;
  vitals.oxygen = vitals.maxOxygen;
  vitals.exhaustion = 0;
  vitals.regenTimer = 0;
  vitals.drownTimer = 0;
  vitals.starveTimer = 0;
  vitals.hurtFlashTimer = 0;
  vitals.dead = false;
  vitals.lastDamageCause = '';
}
