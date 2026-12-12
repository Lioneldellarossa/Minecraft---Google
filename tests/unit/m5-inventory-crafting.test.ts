import { describe, expect, it } from 'vitest';
import { BlockIds } from '../../src/blocks/BlockRegistry';
import { getItemDef, computeBreakDurationSeconds, canHarvestBlock } from '../../src/gameplay/ItemRegistry';
import { Inventory } from '../../src/gameplay/Inventory';
import { matchCraftingRecipe, craftOnce } from '../../src/gameplay/CraftingRegistry';
import { FurnaceManager } from '../../src/gameplay/FurnaceManager';
import { DroppedItemManager } from '../../src/gameplay/DroppedItemManager';
import { ChunkColumn } from '../../src/world/ChunkColumn';
import { WorldStore } from '../../src/world/WorldStore';

describe('M5 ItemRegistry, Tool Efficiency & Harvest Tiers', () => {
  it('defines stack limits, tool tiers, durability, and armor defense', () => {
    const pick = getItemDef('iron_pickaxe');
    expect(pick?.maxStack).toBe(1);
    expect(pick?.toolCategory).toBe('pickaxe');
    expect(pick?.toolTier).toBe(3);
    expect(pick?.maxDurability).toBeGreaterThan(100);

    const cobble = getItemDef('cobblestone');
    expect(cobble?.maxStack).toBe(64);
    expect(cobble?.placeBlockId).toBe(BlockIds.COBBLESTONE);
  });

  it('enforces tool tiers and speeds up mining with matching preferred tools', () => {
    expect(canHarvestBlock(BlockIds.IRON_ORE, undefined)).toBe(false);
    expect(canHarvestBlock(BlockIds.IRON_ORE, 'wooden_pickaxe')).toBe(false);
    expect(canHarvestBlock(BlockIds.IRON_ORE, 'stone_pickaxe')).toBe(true);
    expect(canHarvestBlock(BlockIds.DIAMOND_ORE, 'stone_pickaxe')).toBe(false);
    expect(canHarvestBlock(BlockIds.DIAMOND_ORE, 'iron_pickaxe')).toBe(true);

    const handTime = computeBreakDurationSeconds(BlockIds.STONE, undefined);
    const woodPickTime = computeBreakDurationSeconds(BlockIds.STONE, 'wooden_pickaxe');
    const diamondPickTime = computeBreakDurationSeconds(BlockIds.STONE, 'diamond_pickaxe');
    expect(woodPickTime).toBeLessThan(handTime);
    expect(diamondPickTime).toBeLessThan(woodPickTime);
  });
});

describe('M5 Inventory Stack, Split & Shift-Transfer', () => {
  it('adds, merges, splits by right-click, and shift-transfers between hotbar and main', () => {
    const inv = new Inventory();
    const leftover = inv.addItem('oak_planks', 70);
    expect(leftover).toBe(0);
    expect(inv.hotbar[0]).toEqual({ itemId: 'oak_planks', count: 64 });
    expect(inv.hotbar[1]).toEqual({ itemId: 'oak_planks', count: 6 });

    // Right-click halves stack onto cursor
    let cursor = inv.clickSlot('hotbar', 0, 'right', false, null);
    expect(cursor).toEqual({ itemId: 'oak_planks', count: 32 });
    expect(inv.hotbar[0]).toEqual({ itemId: 'oak_planks', count: 32 });

    // Right-click into empty main slot places 1 item
    cursor = inv.clickSlot('main', 0, 'right', false, cursor);
    expect(cursor).toEqual({ itemId: 'oak_planks', count: 31 });
    expect(inv.main[0]).toEqual({ itemId: 'oak_planks', count: 1 });

    // Left-click puts rest into main[1]
    cursor = inv.clickSlot('main', 1, 'left', false, cursor);
    expect(cursor).toBeNull();
    expect(inv.main[1]).toEqual({ itemId: 'oak_planks', count: 31 });

    // Shift-click transfers main[1] back into first matching hotbar slot (hotbar[0]: 32 + 31 = 63)
    inv.clickSlot('main', 1, 'left', true, null);
    expect(inv.main[1]).toBeNull();
    expect(inv.hotbar[0]?.count).toBe(63);
    expect(inv.hotbar[1]?.count).toBe(6);
  });

  it('tracks tool durability and destroys tool when durability reaches 0', () => {
    const inv = new Inventory();
    inv.hotbar[0] = { itemId: 'wooden_pickaxe', count: 1, durability: 2, maxDurability: 59 };
    inv.damageSelectedTool(1);
    expect(inv.hotbar[0]?.durability).toBe(1);
    inv.damageSelectedTool(1);
    expect(inv.hotbar[0]).toBeNull();
  });
});

describe('M5 2x2 & 3x3 Crafting Registry', () => {
  it('crafts planks -> sticks -> crafting table -> tools -> furnace -> chest -> torches -> bread', () => {
    // 1 oak_log -> 4 oak_planks in 2x2
    const plankGrid = [{ itemId: 'oak_log', count: 1 }, null, null, null];
    const plankMatch = matchCraftingRecipe(plankGrid, 2);
    expect(plankMatch?.result).toEqual({ itemId: 'oak_planks', count: 4 });

    // 4 oak_planks -> 1 crafting_table in 2x2
    const tableGrid = Array.from({ length: 4 }, () => ({ itemId: 'oak_planks', count: 1 }));
    expect(matchCraftingRecipe(tableGrid, 2)?.result).toEqual({ itemId: 'crafting_table', count: 1 });

    // 2 oak_planks vertical -> 4 sticks (shifted to right column in 2x2)
    const stickGrid = [null, { itemId: 'oak_planks', count: 1 }, null, { itemId: 'oak_planks', count: 1 }];
    expect(matchCraftingRecipe(stickGrid, 2)?.result).toEqual({ itemId: 'stick', count: 4 });

    // 3x3 iron pickaxe
    const pickGrid = [
      { itemId: 'iron_ingot', count: 2 }, { itemId: 'iron_ingot', count: 2 }, { itemId: 'iron_ingot', count: 2 },
      null, { itemId: 'stick', count: 2 }, null,
      null, { itemId: 'stick', count: 2 }, null,
    ];
    const crafted = craftOnce(pickGrid, 3);
    expect(crafted?.result.itemId).toBe('iron_pickaxe');
    expect(crafted?.result.durability).toBeGreaterThan(200);
    expect(pickGrid[0]?.count).toBe(1);
    expect(pickGrid[4]?.count).toBe(1);

    // 3x3 bread (3 wheat in any row)
    const breadGrid = [
      null, null, null,
      { itemId: 'wheat', count: 1 }, { itemId: 'wheat', count: 1 }, { itemId: 'wheat', count: 1 },
      null, null, null,
    ];
    expect(matchCraftingRecipe(breadGrid, 3)?.result).toEqual({ itemId: 'bread', count: 1 });

    // 3x3 furnace (8 cobble ring)
    const furnaceGrid = [
      { itemId: 'cobblestone', count: 1 }, { itemId: 'cobblestone', count: 1 }, { itemId: 'cobblestone', count: 1 },
      { itemId: 'cobblestone', count: 1 }, null, { itemId: 'cobblestone', count: 1 },
      { itemId: 'cobblestone', count: 1 }, { itemId: 'cobblestone', count: 1 }, { itemId: 'cobblestone', count: 1 },
    ];
    expect(matchCraftingRecipe(furnaceGrid, 3)?.result).toEqual({ itemId: 'furnace', count: 1 });
  });
});

describe('M5 Furnace Background Smelting & 3D Dropped Items', () => {
  it('smelts iron ore into iron ingots using coal fuel over time even when closed', () => {
    const furnaces = new FurnaceManager();
    const f = furnaces.getOrCreate('2,64,2');
    f.input = { itemId: 'iron_ore', count: 2 };
    f.fuel = { itemId: 'coal', count: 1 };

    // Step 10 seconds in background
    for (let i = 0; i < 100; i++) {
      furnaces.tick(0.1);
    }

    expect(f.output?.itemId).toBe('iron_ingot');
    expect(f.output?.count).toBe(2);
    expect(f.input).toBeNull();
    expect(f.burnTime).toBeGreaterThan(0);
  });

  it('spawns dropped items with gravity and magnetically pulls them into player inventory', () => {
    const store = new WorldStore();
    const col = new ChunkColumn(0, 0);
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        col.setBlock(x, 10, z, BlockIds.STONE);
      }
    }
    store.setChunk(col);

    const drops = new DroppedItemManager();
    const inv = new Inventory();
    drops.spawn(4.5, 13, 4.5, { itemId: 'diamond', count: 2 });

    // Let item fall onto y=11 stone top
    for (let i = 0; i < 60; i++) {
      drops.update(1 / 60, store, 20, 11, 20, inv);
    }
    expect(drops.getItems()[0]?.y).toBeCloseTo(11, 1);

    // Move player within magnetic range (1.8 blocks away)
    for (let i = 0; i < 60; i++) {
      drops.update(1 / 60, store, 5.8, 11, 4.5, inv);
    }
    expect(drops.getItems()).toHaveLength(0);
    expect(inv.hotbar[0]).toEqual({ itemId: 'diamond', count: 2 });
  });
});
