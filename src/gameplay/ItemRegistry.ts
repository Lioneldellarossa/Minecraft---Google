import {
  BlockIds,
  getAllBlocks,
  getBlockDef,
  type ToolCategory,
  type ToolTier,
} from '../blocks/BlockRegistry';

export type ItemCategory = 'block' | 'tool' | 'weapon' | 'armor' | 'food' | 'material';
export type ArmorSlotIndex = 0 | 1 | 2 | 3; // 0=Helm, 1=Brust, 2=Hose, 3=Stiefel

export interface ItemDefinition {
  readonly id: string;
  readonly displayName: string;
  readonly category: ItemCategory;
  readonly maxStack: number;
  readonly placeBlockId: number | null;
  readonly tileId: number | null;
  readonly toolCategory: ToolCategory;
  readonly toolTier: ToolTier;
  readonly maxDurability: number;
  readonly attackDamage: number;
  readonly armorSlot: ArmorSlotIndex | null;
  readonly armorDefense: number;
  readonly foodRestore: number;
  readonly saturationRestore: number;
  readonly fuelSeconds: number;
  readonly iconColor: number;
}

const ITEMS = new Map<string, ItemDefinition>();

function register(def: ItemDefinition): void {
  ITEMS.set(def.id, def);
}

// 1. Auto-register placeable blocks from BlockRegistry
for (const b of getAllBlocks()) {
  if (
    b.id === BlockIds.AIR ||
    b.id === BlockIds.BEDROCK ||
    b.id === BlockIds.WATER ||
    b.id === BlockIds.LAVA ||
    b.id === BlockIds.FURNACE_LIT
  ) {
    continue;
  }
  const fuelSeconds =
    b.id === BlockIds.OAK_LOG || b.id === BlockIds.BIRCH_LOG || b.id === BlockIds.SPRUCE_LOG
      ? 15
      : b.id === BlockIds.OAK_PLANKS ||
          b.id === BlockIds.BIRCH_PLANKS ||
          b.id === BlockIds.SPRUCE_PLANKS ||
          b.id === BlockIds.CRAFTING_TABLE ||
          b.id === BlockIds.CHEST
        ? 10
        : 0;

  register({
    id: b.key,
    displayName: b.displayName,
    category: 'block',
    maxStack: 64,
    placeBlockId: b.id,
    tileId: b.faces.front,
    toolCategory: 'none',
    toolTier: 0,
    maxDurability: 0,
    attackDamage: 1,
    armorSlot: null,
    armorDefense: 0,
    foodRestore: 0,
    saturationRestore: 0,
    fuelSeconds,
    iconColor: 0x94a3b8,
  });
}

// 2. Materials & Foods
const EXTRA_ITEMS: readonly ItemDefinition[] = [
  { id: 'stick', displayName: 'Stock', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 5, iconColor: 0x9c7242 },
  { id: 'coal', displayName: 'Kohle', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 40, iconColor: 0x26262a },
  { id: 'charcoal', displayName: 'Holzkohle', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 40, iconColor: 0x33302c },
  { id: 'iron_ingot', displayName: 'Eisenbarren', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 0, iconColor: 0xd8dce3 },
  { id: 'gold_ingot', displayName: 'Goldbarren', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 0, iconColor: 0xfacc15 },
  { id: 'diamond', displayName: 'Diamant', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 0, iconColor: 0x38bdf8 },
  { id: 'wheat', displayName: 'Weizen', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 0, iconColor: 0xeab308 },
  { id: 'leather', displayName: 'Leder', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 0, iconColor: 0xa16236 },
  { id: 'bone', displayName: 'Knochen', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 0, iconColor: 0xf1f5f9 },
  { id: 'arrow', displayName: 'Pfeil', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 0, iconColor: 0xcbd5e1 },
  { id: 'gunpowder', displayName: 'Schwarzpulver', category: 'material', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 0, saturationRestore: 0, fuelSeconds: 0, iconColor: 0x64748b },
  { id: 'bread', displayName: 'Brot', category: 'food', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 5, saturationRestore: 6, fuelSeconds: 0, iconColor: 0xc28a3d },
  { id: 'apple', displayName: 'Apfel', category: 'food', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 4, saturationRestore: 2.4, fuelSeconds: 0, iconColor: 0xdc2626 },
  { id: 'raw_porkchop', displayName: 'Rohes Schweinefleisch', category: 'food', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 3, saturationRestore: 1.8, fuelSeconds: 0, iconColor: 0xf472b6 },
  { id: 'cooked_porkchop', displayName: 'Gebratenes Schweinefleisch', category: 'food', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 8, saturationRestore: 12.8, fuelSeconds: 0, iconColor: 0xb45309 },
  { id: 'raw_beef', displayName: 'Rohes Rindfleisch', category: 'food', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 3, saturationRestore: 1.8, fuelSeconds: 0, iconColor: 0xef4444 },
  { id: 'steak', displayName: 'Gebratenes Steak', category: 'food', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 8, saturationRestore: 12.8, fuelSeconds: 0, iconColor: 0x7c2d12 },
  { id: 'raw_mutton', displayName: 'Rohes Hammelfleisch', category: 'food', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 2, saturationRestore: 1.2, fuelSeconds: 0, iconColor: 0xf87171 },
  { id: 'cooked_mutton', displayName: 'Gebratenes Hammelfleisch', category: 'food', maxStack: 64, placeBlockId: null, tileId: null, toolCategory: 'none', toolTier: 0, maxDurability: 0, attackDamage: 1, armorSlot: null, armorDefense: 0, foodRestore: 6, saturationRestore: 9.6, fuelSeconds: 0, iconColor: 0x9a3412 },
];

for (const item of EXTRA_ITEMS) {
  register(item);
}

// 3. Tools & Weapons across 5 tiers
interface TierSpec {
  readonly prefix: string;
  readonly labelPrefix: string;
  readonly tier: ToolTier;
  readonly durability: number;
  readonly swordDamage: number;
  readonly color: number;
  readonly fuelSeconds: number;
}

const TOOL_TIERS: readonly TierSpec[] = [
  { prefix: 'wooden', labelPrefix: 'Holz', tier: 1, durability: 59, swordDamage: 4, color: 0xb0894f, fuelSeconds: 8 },
  { prefix: 'stone', labelPrefix: 'Stein', tier: 2, durability: 131, swordDamage: 5, color: 0x8a8d94, fuelSeconds: 0 },
  { prefix: 'iron', labelPrefix: 'Eisen', tier: 3, durability: 250, swordDamage: 6, color: 0xd9dee6, fuelSeconds: 0 },
  { prefix: 'golden', labelPrefix: 'Gold', tier: 4, durability: 32, swordDamage: 4, color: 0xfacc15, fuelSeconds: 0 },
  { prefix: 'diamond', labelPrefix: 'Diamant', tier: 5, durability: 1561, swordDamage: 7, color: 0x38bdf8, fuelSeconds: 0 },
];

const TOOL_KINDS: readonly {
  readonly suffix: string;
  readonly category: ToolCategory;
  readonly labelSuffix: string;
  readonly isWeapon: boolean;
}[] = [
  { suffix: 'pickaxe', category: 'pickaxe', labelSuffix: 'spitzhacke', isWeapon: false },
  { suffix: 'axe', category: 'axe', labelSuffix: 'axt', isWeapon: false },
  { suffix: 'shovel', category: 'shovel', labelSuffix: 'schaufel', isWeapon: false },
  { suffix: 'sword', category: 'sword', labelSuffix: 'schwert', isWeapon: true },
];

for (const t of TOOL_TIERS) {
  for (const k of TOOL_KINDS) {
    register({
      id: `${t.prefix}_${k.suffix}`,
      displayName: `${t.labelPrefix}${k.labelSuffix}`,
      category: k.isWeapon ? 'weapon' : 'tool',
      maxStack: 1,
      placeBlockId: null,
      tileId: null,
      toolCategory: k.category,
      toolTier: t.tier,
      maxDurability: t.durability,
      attackDamage: k.isWeapon ? t.swordDamage : Math.max(2, t.swordDamage - 1),
      armorSlot: null,
      armorDefense: 0,
      foodRestore: 0,
      saturationRestore: 0,
      fuelSeconds: t.fuelSeconds,
      iconColor: t.color,
    });
  }
}

// 4. Armor sets
const ARMOR_MATERIALS: readonly {
  readonly prefix: string;
  readonly label: string;
  readonly durability: number;
  readonly defense: readonly [number, number, number, number];
  readonly color: number;
}[] = [
  { prefix: 'leather', label: 'Leder', durability: 80, defense: [1, 3, 2, 1], color: 0xa16236 },
  { prefix: 'iron', label: 'Eisen', durability: 200, defense: [2, 6, 5, 2], color: 0xd9dee6 },
  { prefix: 'golden', label: 'Gold', durability: 96, defense: [2, 5, 3, 1], color: 0xfacc15 },
  { prefix: 'diamond', label: 'Diamant', durability: 420, defense: [3, 8, 6, 3], color: 0x38bdf8 },
];

const ARMOR_SLOTS: readonly {
  readonly suffix: string;
  readonly label: string;
  readonly slot: ArmorSlotIndex;
}[] = [
  { suffix: 'helmet', label: 'helm', slot: 0 },
  { suffix: 'chestplate', label: 'brustpanzer', slot: 1 },
  { suffix: 'leggings', label: 'hose', slot: 2 },
  { suffix: 'boots', label: 'stiefel', slot: 3 },
];

for (const mat of ARMOR_MATERIALS) {
  for (const slot of ARMOR_SLOTS) {
    register({
      id: `${mat.prefix}_${slot.suffix}`,
      displayName: `${mat.label}${slot.label}`,
      category: 'armor',
      maxStack: 1,
      placeBlockId: null,
      tileId: null,
      toolCategory: 'none',
      toolTier: 0,
      maxDurability: mat.durability,
      attackDamage: 1,
      armorSlot: slot.slot,
      armorDefense: mat.defense[slot.slot] ?? 1,
      foodRestore: 0,
      saturationRestore: 0,
      fuelSeconds: 0,
      iconColor: mat.color,
    });
  }
}

export function getItemDef(itemId: string): ItemDefinition | undefined {
  return ITEMS.get(itemId);
}

export function getAllItems(): readonly ItemDefinition[] {
  return Array.from(ITEMS.values());
}

const TIER_SPEED_MULTIPLIER: Record<ToolTier, number> = {
  0: 1.0,
  1: 2.2,
  2: 4.0,
  3: 6.2,
  4: 10.0,
  5: 8.5,
};

export function canHarvestBlock(blockId: number, toolItemId?: string): boolean {
  const def = getBlockDef(blockId);
  if (def.hardness < 0) return false;
  if (def.minToolTier === 0) return true;
  if (!toolItemId) return false;
  const tool = getItemDef(toolItemId);
  if (!tool) return false;
  if (tool.toolCategory !== def.preferredTool) return false;
  // Gold tool tier (4) mines like wood/stone speed, only up to iron tier 2
  const effectiveHarvestTier = tool.toolTier === 4 ? 2 : tool.toolTier;
  return effectiveHarvestTier >= def.minToolTier;
}

export function computeBreakDurationSeconds(blockId: number, toolItemId?: string): number {
  const def = getBlockDef(blockId);
  if (def.hardness < 0) return Number.POSITIVE_INFINITY;
  if (def.hardness === 0) return 0.05;

  const tool = toolItemId ? getItemDef(toolItemId) : undefined;
  const matchesTool = tool && def.preferredTool !== 'none' && tool.toolCategory === def.preferredTool;
  const speed = matchesTool ? (TIER_SPEED_MULTIPLIER[tool.toolTier] ?? 1) : 1.0;
  const harvestable = canHarvestBlock(blockId, toolItemId);
  const baseFactor = harvestable ? 1.5 : 4.2;
  return Math.max(0.08, (def.hardness * baseFactor) / speed);
}

const SMELT_TABLE = new Map<string, string>([
  ['iron_ore', 'iron_ingot'],
  ['gold_ore', 'gold_ingot'],
  ['sand', 'glass'],
  ['cobblestone', 'stone'],
  ['oak_log', 'charcoal'],
  ['birch_log', 'charcoal'],
  ['spruce_log', 'charcoal'],
  ['raw_porkchop', 'cooked_porkchop'],
  ['raw_beef', 'steak'],
  ['raw_mutton', 'cooked_mutton'],
]);

export function getSmeltResult(inputItemId: string): string | undefined {
  return SMELT_TABLE.get(inputItemId);
}
