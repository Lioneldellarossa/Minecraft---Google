import { createItemStack, type ItemStack } from './Inventory';

export interface CraftingRecipeResult {
  readonly itemId: string;
  readonly count: number;
}

interface ShapedRecipe {
  readonly kind: 'shaped';
  readonly pattern: readonly string[];
  readonly key: Readonly<Record<string, string>>;
  readonly result: CraftingRecipeResult;
}

interface ShapelessRecipe {
  readonly kind: 'shapeless';
  readonly ingredients: readonly string[];
  readonly result: CraftingRecipeResult;
}

export type CraftingRecipe = ShapedRecipe | ShapelessRecipe;

function matchesIngredient(slotItemId: string, req: string): boolean {
  if (req === 'any_planks') {
    return slotItemId === 'oak_planks' || slotItemId === 'birch_planks' || slotItemId === 'spruce_planks';
  }
  if (req === 'any_coal') {
    return slotItemId === 'coal' || slotItemId === 'charcoal';
  }
  return slotItemId === req;
}

const RECIPES: readonly CraftingRecipe[] = [
  // Logs -> Planks
  { kind: 'shapeless', ingredients: ['oak_log'], result: { itemId: 'oak_planks', count: 4 } },
  { kind: 'shapeless', ingredients: ['birch_log'], result: { itemId: 'birch_planks', count: 4 } },
  { kind: 'shapeless', ingredients: ['spruce_log'], result: { itemId: 'spruce_planks', count: 4 } },

  // Basic crafting blocks & sticks & torches
  { kind: 'shaped', pattern: ['P', 'P'], key: { P: 'any_planks' }, result: { itemId: 'stick', count: 4 } },
  { kind: 'shaped', pattern: ['PP', 'PP'], key: { P: 'any_planks' }, result: { itemId: 'crafting_table', count: 1 } },
  { kind: 'shaped', pattern: ['CCC', 'C C', 'CCC'], key: { C: 'cobblestone' }, result: { itemId: 'furnace', count: 1 } },
  { kind: 'shaped', pattern: ['PPP', 'P P', 'PPP'], key: { P: 'any_planks' }, result: { itemId: 'chest', count: 1 } },
  { kind: 'shaped', pattern: ['K', 'S'], key: { K: 'any_coal', S: 'stick' }, result: { itemId: 'torch', count: 4 } },

  // Building blocks & food
  { kind: 'shaped', pattern: ['PP', 'PP', 'PP'], key: { P: 'any_planks' }, result: { itemId: 'oak_door', count: 3 } },
  { kind: 'shaped', pattern: ['S S', 'SSS', 'S S'], key: { S: 'stick' }, result: { itemId: 'ladder', count: 3 } },
  { kind: 'shaped', pattern: ['P  ', 'PP ', 'PPP'], key: { P: 'any_planks' }, result: { itemId: 'oak_stairs', count: 4 } },
  { kind: 'shaped', pattern: ['PPP'], key: { P: 'any_planks' }, result: { itemId: 'oak_slab', count: 6 } },
  { kind: 'shaped', pattern: ['WWW'], key: { W: 'wheat' }, result: { itemId: 'bread', count: 1 } },
  { kind: 'shaped', pattern: ['SS', 'SS'], key: { S: 'sand' }, result: { itemId: 'sandstone', count: 1 } },
  { kind: 'shaped', pattern: ['SS', 'SS'], key: { S: 'snow_block' }, result: { itemId: 'snow_block', count: 4 } },
];

// Tools & Weapons across all 5 tiers
const TOOL_RECIPES: readonly { prefix: string; mat: string }[] = [
  { prefix: 'wooden', mat: 'any_planks' },
  { prefix: 'stone', mat: 'cobblestone' },
  { prefix: 'iron', mat: 'iron_ingot' },
  { prefix: 'golden', mat: 'gold_ingot' },
  { prefix: 'diamond', mat: 'diamond' },
];

const ALL_RECIPES: CraftingRecipe[] = [...RECIPES];

for (const { prefix, mat } of TOOL_RECIPES) {
  ALL_RECIPES.push(
    { kind: 'shaped', pattern: ['MMM', ' S ', ' S '], key: { M: mat, S: 'stick' }, result: { itemId: `${prefix}_pickaxe`, count: 1 } },
    { kind: 'shaped', pattern: ['MM', 'MS', ' S'], key: { M: mat, S: 'stick' }, result: { itemId: `${prefix}_axe`, count: 1 } },
    { kind: 'shaped', pattern: ['M', 'S', 'S'], key: { M: mat, S: 'stick' }, result: { itemId: `${prefix}_shovel`, count: 1 } },
    { kind: 'shaped', pattern: ['M', 'M', 'S'], key: { M: mat, S: 'stick' }, result: { itemId: `${prefix}_sword`, count: 1 } },
  );
}

for (const { prefix, mat } of [
  { prefix: 'leather', mat: 'leather' },
  { prefix: 'iron', mat: 'iron_ingot' },
  { prefix: 'golden', mat: 'gold_ingot' },
  { prefix: 'diamond', mat: 'diamond' },
] as const) {
  ALL_RECIPES.push(
    { kind: 'shaped', pattern: ['MMM', 'M M'], key: { M: mat }, result: { itemId: `${prefix}_helmet`, count: 1 } },
    { kind: 'shaped', pattern: ['M M', 'MMM', 'MMM'], key: { M: mat }, result: { itemId: `${prefix}_chestplate`, count: 1 } },
    { kind: 'shaped', pattern: ['MMM', 'M M', 'M M'], key: { M: mat }, result: { itemId: `${prefix}_leggings`, count: 1 } },
    { kind: 'shaped', pattern: ['M M', 'M M'], key: { M: mat }, result: { itemId: `${prefix}_boots`, count: 1 } },
  );
}

function matchShaped(
  grid: readonly (ItemStack | null)[],
  gridSize: 2 | 3,
  recipe: ShapedRecipe,
): boolean {
  const patH = recipe.pattern.length;
  const patW = recipe.pattern[0]?.length ?? 0;
  if (patH > gridSize || patW > gridSize) return false;

  // Compute bounding box of non-empty cells in grid
  let minR: number = gridSize;
  let maxR = -1;
  let minC: number = gridSize;
  let maxC = -1;

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (grid[r * gridSize + c]) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }
  if (maxR === -1) return false;

  const boxH = maxR - minR + 1;
  const boxW = maxC - minC + 1;
  if (boxH !== patH || boxW !== patW) return false;

  for (let pr = 0; pr < patH; pr++) {
    const row = recipe.pattern[pr] ?? '';
    for (let pc = 0; pc < patW; pc++) {
      const ch = row[pc] ?? ' ';
      const cell = grid[(minR + pr) * gridSize + (minC + pc)] ?? null;
      if (ch === ' ') {
        if (cell !== null) return false;
      } else {
        const req = recipe.key[ch];
        if (!req || !cell || !matchesIngredient(cell.itemId, req)) {
          return false;
        }
      }
    }
  }
  return true;
}

function matchShapeless(grid: readonly (ItemStack | null)[], recipe: ShapelessRecipe): boolean {
  const items: string[] = [];
  for (const cell of grid) {
    if (cell) items.push(cell.itemId);
  }
  if (items.length !== recipe.ingredients.length) return false;
  const used = new Array<boolean>(items.length).fill(false);
  for (const req of recipe.ingredients) {
    let found = false;
    for (let i = 0; i < items.length; i++) {
      const id = items[i];
      if (!used[i] && id && matchesIngredient(id, req)) {
        used[i] = true;
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

export function matchCraftingRecipe(
  grid: readonly (ItemStack | null)[],
  gridSize: 2 | 3,
): { readonly recipe: CraftingRecipe; readonly result: CraftingRecipeResult } | null {
  for (const recipe of ALL_RECIPES) {
    const matched =
      recipe.kind === 'shaped'
        ? matchShaped(grid, gridSize, recipe)
        : matchShapeless(grid, recipe);
    if (matched) {
      return { recipe, result: recipe.result };
    }
  }
  return null;
}

export function craftOnce(
  grid: (ItemStack | null)[],
  gridSize: 2 | 3,
): { readonly result: ItemStack } | null {
  const match = matchCraftingRecipe(grid, gridSize);
  if (!match) return null;

  for (let i = 0; i < gridSize * gridSize; i++) {
    const s = grid[i];
    if (s) {
      s.count -= 1;
      if (s.count <= 0) {
        grid[i] = null;
      }
    }
  }

  return {
    result: createItemStack(match.result.itemId, match.result.count),
  };
}
