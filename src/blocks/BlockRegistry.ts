export type RenderBucket = 'air' | 'opaque' | 'cutout' | 'transparent';
export type GeometryKind = 'cube' | 'cross' | 'torch' | 'slab' | 'stairs' | 'door' | 'ladder' | 'fluid';
export type MaterialGroup =
  | 'none'
  | 'stone'
  | 'wood'
  | 'grass_dirt'
  | 'sand'
  | 'glass'
  | 'water'
  | 'lava'
  | 'metal'
  | 'wool'
  | 'snow'
  | 'foliage';
export type ToolCategory = 'none' | 'pickaxe' | 'axe' | 'shovel' | 'sword';
export type ToolTier = 0 | 1 | 2 | 3 | 4 | 5;
export type TintKind = 'none' | 'grass' | 'foliage';

export const TileIds = {
  AIR: 0,
  BEDROCK: 1,
  STONE: 2,
  COBBLESTONE: 3,
  DIRT: 4,
  GRASS_TOP: 5,
  GRASS_SIDE: 6,
  SAND: 7,
  GRAVEL: 8,
  SANDSTONE_TOP: 9,
  SANDSTONE_SIDE: 10,
  CLAY: 11,
  OAK_LOG_TOP: 12,
  OAK_LOG_SIDE: 13,
  OAK_PLANKS: 14,
  OAK_LEAVES: 15,
  BIRCH_LOG_TOP: 16,
  BIRCH_LOG_SIDE: 17,
  BIRCH_PLANKS: 18,
  BIRCH_LEAVES: 19,
  SPRUCE_LOG_TOP: 20,
  SPRUCE_LOG_SIDE: 21,
  SPRUCE_PLANKS: 22,
  SPRUCE_LEAVES: 23,
  WATER: 24,
  LAVA: 25,
  GLASS: 26,
  COAL_ORE: 27,
  IRON_ORE: 28,
  GOLD_ORE: 29,
  DIAMOND_ORE: 30,
  CRAFTING_TOP: 31,
  CRAFTING_SIDE: 32,
  FURNACE_FRONT: 33,
  FURNACE_FRONT_LIT: 34,
  FURNACE_SIDE: 35,
  FURNACE_TOP: 36,
  CHEST_FRONT: 37,
  CHEST_SIDE: 38,
  CHEST_TOP: 39,
  TORCH: 40,
  WHITE_WOOL: 41,
  SNOW: 42,
  SNOW_GRASS_SIDE: 43,
  ICE: 44,
  CACTUS_TOP: 45,
  CACTUS_SIDE: 46,
  CACTUS_BOTTOM: 47,
  POPPY: 48,
  DANDELION: 49,
  TALL_GRASS: 50,
  OBSIDIAN: 51,
  OAK_DOOR_LOWER: 52,
  OAK_DOOR_UPPER: 53,
  LADDER: 54,
} as const;

export const BlockIds = {
  AIR: 0,
  BEDROCK: 1,
  STONE: 2,
  COBBLESTONE: 3,
  DIRT: 4,
  GRASS_BLOCK: 5,
  SAND: 6,
  GRAVEL: 7,
  SANDSTONE: 8,
  CLAY: 9,
  OAK_LOG: 10,
  OAK_PLANKS: 11,
  OAK_LEAVES: 12,
  BIRCH_LOG: 13,
  BIRCH_PLANKS: 14,
  BIRCH_LEAVES: 15,
  SPRUCE_LOG: 16,
  SPRUCE_PLANKS: 17,
  SPRUCE_LEAVES: 18,
  WATER: 19,
  LAVA: 20,
  GLASS: 21,
  COAL_ORE: 22,
  IRON_ORE: 23,
  GOLD_ORE: 24,
  DIAMOND_ORE: 25,
  CRAFTING_TABLE: 26,
  FURNACE: 27,
  FURNACE_LIT: 28,
  CHEST: 29,
  TORCH: 30,
  WHITE_WOOL: 31,
  SNOW_BLOCK: 32,
  SNOW_GRASS: 33,
  ICE: 34,
  CACTUS: 35,
  POPPY: 36,
  DANDELION: 37,
  TALL_GRASS: 38,
  OBSIDIAN: 39,
  OAK_DOOR: 40,
  LADDER: 41,
  OAK_STAIRS: 42,
  OAK_SLAB: 43,
} as const;

export type BlockId = (typeof BlockIds)[keyof typeof BlockIds];

export interface FaceTextureIndices {
  readonly top: number;
  readonly bottom: number;
  readonly side: number;
  readonly front: number;
}

export interface BlockDefinition {
  readonly id: BlockId;
  readonly key: string;
  readonly displayName: string;
  readonly renderBucket: RenderBucket;
  readonly geometry: GeometryKind;
  readonly solid: boolean;
  readonly opaque: boolean;
  readonly lightAttenuation: number;
  readonly lightEmission: number;
  readonly hardness: number;
  readonly preferredTool: ToolCategory;
  readonly minToolTier: ToolTier;
  readonly materialGroup: MaterialGroup;
  readonly tint: TintKind;
  readonly replaceable: boolean;
  readonly climbable: boolean;
  readonly interactive: boolean;
  readonly faces: FaceTextureIndices;
  readonly dropItemKey: string | null;
  readonly dropCount: number;
}

const uniformFaces = (tile: number): FaceTextureIndices => ({
  top: tile,
  bottom: tile,
  side: tile,
  front: tile,
});

const pillarFaces = (cap: number, side: number): FaceTextureIndices => ({
  top: cap,
  bottom: cap,
  side,
  front: side,
});

interface BlockInit {
  id: BlockId;
  key: string;
  displayName: string;
  renderBucket?: RenderBucket;
  geometry?: GeometryKind;
  solid?: boolean;
  opaque?: boolean;
  lightAttenuation?: number;
  lightEmission?: number;
  hardness?: number;
  preferredTool?: ToolCategory;
  minToolTier?: ToolTier;
  materialGroup?: MaterialGroup;
  tint?: TintKind;
  replaceable?: boolean;
  climbable?: boolean;
  interactive?: boolean;
  faces: FaceTextureIndices;
  dropItemKey?: string | null;
  dropCount?: number;
}

function makeBlock(init: BlockInit): BlockDefinition {
  const bucket = init.renderBucket ?? 'opaque';
  const opaque = init.opaque ?? bucket === 'opaque';
  return {
    id: init.id,
    key: init.key,
    displayName: init.displayName,
    renderBucket: bucket,
    geometry: init.geometry ?? 'cube',
    solid: init.solid ?? true,
    opaque,
    lightAttenuation: init.lightAttenuation ?? (opaque ? 15 : 1),
    lightEmission: init.lightEmission ?? 0,
    hardness: init.hardness ?? 1.0,
    preferredTool: init.preferredTool ?? 'none',
    minToolTier: init.minToolTier ?? 0,
    materialGroup: init.materialGroup ?? 'stone',
    tint: init.tint ?? 'none',
    replaceable: init.replaceable ?? false,
    climbable: init.climbable ?? false,
    interactive: init.interactive ?? false,
    faces: init.faces,
    dropItemKey: init.dropItemKey === undefined ? init.key : init.dropItemKey,
    dropCount: init.dropCount ?? 1,
  };
}

const BLOCK_LIST: readonly BlockDefinition[] = [
  makeBlock({
    id: BlockIds.AIR,
    key: 'air',
    displayName: 'Luft',
    renderBucket: 'air',
    solid: false,
    opaque: false,
    lightAttenuation: 1,
    hardness: 0,
    materialGroup: 'none',
    replaceable: true,
    faces: uniformFaces(TileIds.AIR),
    dropItemKey: null,
    dropCount: 0,
  }),
  makeBlock({
    id: BlockIds.BEDROCK,
    key: 'bedrock',
    displayName: 'Grundgestein',
    hardness: -1,
    preferredTool: 'pickaxe',
    faces: uniformFaces(TileIds.BEDROCK),
    dropItemKey: null,
    dropCount: 0,
  }),
  makeBlock({
    id: BlockIds.STONE,
    key: 'stone',
    displayName: 'Stein',
    hardness: 1.5,
    preferredTool: 'pickaxe',
    minToolTier: 1,
    faces: uniformFaces(TileIds.STONE),
    dropItemKey: 'cobblestone',
  }),
  makeBlock({
    id: BlockIds.COBBLESTONE,
    key: 'cobblestone',
    displayName: 'Bruchstein',
    hardness: 2.0,
    preferredTool: 'pickaxe',
    minToolTier: 1,
    faces: uniformFaces(TileIds.COBBLESTONE),
  }),
  makeBlock({
    id: BlockIds.DIRT,
    key: 'dirt',
    displayName: 'Erde',
    hardness: 0.5,
    preferredTool: 'shovel',
    materialGroup: 'grass_dirt',
    faces: uniformFaces(TileIds.DIRT),
  }),
  makeBlock({
    id: BlockIds.GRASS_BLOCK,
    key: 'grass_block',
    displayName: 'Grasblock',
    hardness: 0.6,
    preferredTool: 'shovel',
    materialGroup: 'grass_dirt',
    tint: 'grass',
    faces: {
      top: TileIds.GRASS_TOP,
      bottom: TileIds.DIRT,
      side: TileIds.GRASS_SIDE,
      front: TileIds.GRASS_SIDE,
    },
    dropItemKey: 'dirt',
  }),
  makeBlock({
    id: BlockIds.SAND,
    key: 'sand',
    displayName: 'Sand',
    hardness: 0.5,
    preferredTool: 'shovel',
    materialGroup: 'sand',
    faces: uniformFaces(TileIds.SAND),
  }),
  makeBlock({
    id: BlockIds.GRAVEL,
    key: 'gravel',
    displayName: 'Kies',
    hardness: 0.6,
    preferredTool: 'shovel',
    materialGroup: 'sand',
    faces: uniformFaces(TileIds.GRAVEL),
  }),
  makeBlock({
    id: BlockIds.SANDSTONE,
    key: 'sandstone',
    displayName: 'Sandstein',
    hardness: 0.8,
    preferredTool: 'pickaxe',
    minToolTier: 1,
    faces: pillarFaces(TileIds.SANDSTONE_TOP, TileIds.SANDSTONE_SIDE),
  }),
  makeBlock({
    id: BlockIds.CLAY,
    key: 'clay',
    displayName: 'Ton',
    hardness: 0.6,
    preferredTool: 'shovel',
    materialGroup: 'grass_dirt',
    faces: uniformFaces(TileIds.CLAY),
  }),
  makeBlock({
    id: BlockIds.OAK_LOG,
    key: 'oak_log',
    displayName: 'Eichenstamm',
    hardness: 2.0,
    preferredTool: 'axe',
    materialGroup: 'wood',
    faces: pillarFaces(TileIds.OAK_LOG_TOP, TileIds.OAK_LOG_SIDE),
  }),
  makeBlock({
    id: BlockIds.OAK_PLANKS,
    key: 'oak_planks',
    displayName: 'Eichenholzbretter',
    hardness: 2.0,
    preferredTool: 'axe',
    materialGroup: 'wood',
    faces: uniformFaces(TileIds.OAK_PLANKS),
  }),
  makeBlock({
    id: BlockIds.OAK_LEAVES,
    key: 'oak_leaves',
    displayName: 'Eichenlaub',
    renderBucket: 'cutout',
    opaque: false,
    lightAttenuation: 2,
    hardness: 0.2,
    materialGroup: 'foliage',
    tint: 'foliage',
    faces: uniformFaces(TileIds.OAK_LEAVES),
    dropItemKey: 'oak_leaves',
  }),
  makeBlock({
    id: BlockIds.BIRCH_LOG,
    key: 'birch_log',
    displayName: 'Birkenstamm',
    hardness: 2.0,
    preferredTool: 'axe',
    materialGroup: 'wood',
    faces: pillarFaces(TileIds.BIRCH_LOG_TOP, TileIds.BIRCH_LOG_SIDE),
  }),
  makeBlock({
    id: BlockIds.BIRCH_PLANKS,
    key: 'birch_planks',
    displayName: 'Birkenholzbretter',
    hardness: 2.0,
    preferredTool: 'axe',
    materialGroup: 'wood',
    faces: uniformFaces(TileIds.BIRCH_PLANKS),
  }),
  makeBlock({
    id: BlockIds.BIRCH_LEAVES,
    key: 'birch_leaves',
    displayName: 'Birkenlaub',
    renderBucket: 'cutout',
    opaque: false,
    lightAttenuation: 2,
    hardness: 0.2,
    materialGroup: 'foliage',
    tint: 'foliage',
    faces: uniformFaces(TileIds.BIRCH_LEAVES),
    dropItemKey: 'birch_leaves',
  }),
  makeBlock({
    id: BlockIds.SPRUCE_LOG,
    key: 'spruce_log',
    displayName: 'Fichtenstamm',
    hardness: 2.0,
    preferredTool: 'axe',
    materialGroup: 'wood',
    faces: pillarFaces(TileIds.SPRUCE_LOG_TOP, TileIds.SPRUCE_LOG_SIDE),
  }),
  makeBlock({
    id: BlockIds.SPRUCE_PLANKS,
    key: 'spruce_planks',
    displayName: 'Fichtenholzbretter',
    hardness: 2.0,
    preferredTool: 'axe',
    materialGroup: 'wood',
    faces: uniformFaces(TileIds.SPRUCE_PLANKS),
  }),
  makeBlock({
    id: BlockIds.SPRUCE_LEAVES,
    key: 'spruce_leaves',
    displayName: 'Fichtennadeln',
    renderBucket: 'cutout',
    opaque: false,
    lightAttenuation: 2,
    hardness: 0.2,
    materialGroup: 'foliage',
    tint: 'foliage',
    faces: uniformFaces(TileIds.SPRUCE_LEAVES),
    dropItemKey: 'spruce_leaves',
  }),
  makeBlock({
    id: BlockIds.WATER,
    key: 'water',
    displayName: 'Wasser',
    renderBucket: 'transparent',
    geometry: 'fluid',
    solid: false,
    opaque: false,
    lightAttenuation: 2,
    hardness: -1,
    materialGroup: 'water',
    replaceable: true,
    faces: uniformFaces(TileIds.WATER),
    dropItemKey: null,
    dropCount: 0,
  }),
  makeBlock({
    id: BlockIds.LAVA,
    key: 'lava',
    displayName: 'Lava',
    renderBucket: 'opaque',
    geometry: 'fluid',
    solid: false,
    opaque: false,
    lightAttenuation: 1,
    lightEmission: 15,
    hardness: -1,
    materialGroup: 'lava',
    replaceable: true,
    faces: uniformFaces(TileIds.LAVA),
    dropItemKey: null,
    dropCount: 0,
  }),
  makeBlock({
    id: BlockIds.GLASS,
    key: 'glass',
    displayName: 'Glas',
    renderBucket: 'transparent',
    opaque: false,
    lightAttenuation: 1,
    hardness: 0.3,
    materialGroup: 'glass',
    faces: uniformFaces(TileIds.GLASS),
    dropItemKey: null,
    dropCount: 0,
  }),
  makeBlock({
    id: BlockIds.COAL_ORE,
    key: 'coal_ore',
    displayName: 'Steinkohleerz',
    hardness: 3.0,
    preferredTool: 'pickaxe',
    minToolTier: 1,
    faces: uniformFaces(TileIds.COAL_ORE),
    dropItemKey: 'coal',
  }),
  makeBlock({
    id: BlockIds.IRON_ORE,
    key: 'iron_ore',
    displayName: 'Eisenerz',
    hardness: 3.0,
    preferredTool: 'pickaxe',
    minToolTier: 2,
    faces: uniformFaces(TileIds.IRON_ORE),
  }),
  makeBlock({
    id: BlockIds.GOLD_ORE,
    key: 'gold_ore',
    displayName: 'Golderz',
    hardness: 3.0,
    preferredTool: 'pickaxe',
    minToolTier: 3,
    faces: uniformFaces(TileIds.GOLD_ORE),
  }),
  makeBlock({
    id: BlockIds.DIAMOND_ORE,
    key: 'diamond_ore',
    displayName: 'Diamanterz',
    hardness: 3.0,
    preferredTool: 'pickaxe',
    minToolTier: 3,
    faces: uniformFaces(TileIds.DIAMOND_ORE),
    dropItemKey: 'diamond',
  }),
  makeBlock({
    id: BlockIds.CRAFTING_TABLE,
    key: 'crafting_table',
    displayName: 'Werkbank',
    hardness: 2.5,
    preferredTool: 'axe',
    materialGroup: 'wood',
    interactive: true,
    faces: {
      top: TileIds.CRAFTING_TOP,
      bottom: TileIds.OAK_PLANKS,
      side: TileIds.CRAFTING_SIDE,
      front: TileIds.CRAFTING_SIDE,
    },
  }),
  makeBlock({
    id: BlockIds.FURNACE,
    key: 'furnace',
    displayName: 'Ofen',
    hardness: 3.5,
    preferredTool: 'pickaxe',
    minToolTier: 1,
    interactive: true,
    faces: {
      top: TileIds.FURNACE_TOP,
      bottom: TileIds.FURNACE_TOP,
      side: TileIds.FURNACE_SIDE,
      front: TileIds.FURNACE_FRONT,
    },
  }),
  makeBlock({
    id: BlockIds.FURNACE_LIT,
    key: 'furnace_lit',
    displayName: 'Brennender Ofen',
    hardness: 3.5,
    preferredTool: 'pickaxe',
    minToolTier: 1,
    lightEmission: 13,
    interactive: true,
    faces: {
      top: TileIds.FURNACE_TOP,
      bottom: TileIds.FURNACE_TOP,
      side: TileIds.FURNACE_SIDE,
      front: TileIds.FURNACE_FRONT_LIT,
    },
    dropItemKey: 'furnace',
  }),
  makeBlock({
    id: BlockIds.CHEST,
    key: 'chest',
    displayName: 'Truhe',
    hardness: 2.5,
    preferredTool: 'axe',
    materialGroup: 'wood',
    interactive: true,
    faces: {
      top: TileIds.CHEST_TOP,
      bottom: TileIds.CHEST_TOP,
      side: TileIds.CHEST_SIDE,
      front: TileIds.CHEST_FRONT,
    },
  }),
  makeBlock({
    id: BlockIds.TORCH,
    key: 'torch',
    displayName: 'Fackel',
    renderBucket: 'cutout',
    geometry: 'torch',
    solid: false,
    opaque: false,
    lightAttenuation: 1,
    lightEmission: 14,
    hardness: 0,
    materialGroup: 'wood',
    faces: uniformFaces(TileIds.TORCH),
  }),
  makeBlock({
    id: BlockIds.WHITE_WOOL,
    key: 'white_wool',
    displayName: 'Weiße Wolle',
    hardness: 0.8,
    materialGroup: 'wool',
    faces: uniformFaces(TileIds.WHITE_WOOL),
  }),
  makeBlock({
    id: BlockIds.SNOW_BLOCK,
    key: 'snow_block',
    displayName: 'Schneeblock',
    hardness: 0.4,
    preferredTool: 'shovel',
    materialGroup: 'snow',
    faces: uniformFaces(TileIds.SNOW),
  }),
  makeBlock({
    id: BlockIds.SNOW_GRASS,
    key: 'snow_grass',
    displayName: 'Verschneites Gras',
    hardness: 0.6,
    preferredTool: 'shovel',
    materialGroup: 'snow',
    faces: {
      top: TileIds.SNOW,
      bottom: TileIds.DIRT,
      side: TileIds.SNOW_GRASS_SIDE,
      front: TileIds.SNOW_GRASS_SIDE,
    },
    dropItemKey: 'dirt',
  }),
  makeBlock({
    id: BlockIds.ICE,
    key: 'ice',
    displayName: 'Eis',
    renderBucket: 'transparent',
    opaque: false,
    lightAttenuation: 2,
    hardness: 0.5,
    preferredTool: 'pickaxe',
    materialGroup: 'glass',
    faces: uniformFaces(TileIds.ICE),
    dropItemKey: null,
    dropCount: 0,
  }),
  makeBlock({
    id: BlockIds.CACTUS,
    key: 'cactus',
    displayName: 'Kaktus',
    hardness: 0.4,
    materialGroup: 'foliage',
    faces: {
      top: TileIds.CACTUS_TOP,
      bottom: TileIds.CACTUS_BOTTOM,
      side: TileIds.CACTUS_SIDE,
      front: TileIds.CACTUS_SIDE,
    },
  }),
  makeBlock({
    id: BlockIds.POPPY,
    key: 'poppy',
    displayName: 'Mohnblume',
    renderBucket: 'cutout',
    geometry: 'cross',
    solid: false,
    opaque: false,
    lightAttenuation: 1,
    hardness: 0,
    materialGroup: 'foliage',
    faces: uniformFaces(TileIds.POPPY),
  }),
  makeBlock({
    id: BlockIds.DANDELION,
    key: 'dandelion',
    displayName: 'Löwenzahn',
    renderBucket: 'cutout',
    geometry: 'cross',
    solid: false,
    opaque: false,
    lightAttenuation: 1,
    hardness: 0,
    materialGroup: 'foliage',
    faces: uniformFaces(TileIds.DANDELION),
  }),
  makeBlock({
    id: BlockIds.TALL_GRASS,
    key: 'tall_grass',
    displayName: 'Hohes Gras',
    renderBucket: 'cutout',
    geometry: 'cross',
    solid: false,
    opaque: false,
    lightAttenuation: 1,
    hardness: 0,
    materialGroup: 'foliage',
    tint: 'grass',
    replaceable: true,
    faces: uniformFaces(TileIds.TALL_GRASS),
    dropItemKey: 'wheat',
    dropCount: 1,
  }),
  makeBlock({
    id: BlockIds.OBSIDIAN,
    key: 'obsidian',
    displayName: 'Obsidian',
    hardness: 12.0,
    preferredTool: 'pickaxe',
    minToolTier: 5,
    faces: uniformFaces(TileIds.OBSIDIAN),
  }),
  makeBlock({
    id: BlockIds.OAK_DOOR,
    key: 'oak_door',
    displayName: 'Eichentür',
    renderBucket: 'cutout',
    geometry: 'door',
    solid: true,
    opaque: false,
    lightAttenuation: 1,
    hardness: 3.0,
    preferredTool: 'axe',
    materialGroup: 'wood',
    interactive: true,
    faces: uniformFaces(TileIds.OAK_DOOR_LOWER),
  }),
  makeBlock({
    id: BlockIds.LADDER,
    key: 'ladder',
    displayName: 'Leiter',
    renderBucket: 'cutout',
    geometry: 'ladder',
    solid: false,
    opaque: false,
    lightAttenuation: 1,
    hardness: 0.4,
    preferredTool: 'axe',
    materialGroup: 'wood',
    climbable: true,
    faces: uniformFaces(TileIds.LADDER),
  }),
  makeBlock({
    id: BlockIds.OAK_STAIRS,
    key: 'oak_stairs',
    displayName: 'Eichenholztreppe',
    renderBucket: 'cutout',
    geometry: 'stairs',
    opaque: false,
    lightAttenuation: 1,
    hardness: 2.0,
    preferredTool: 'axe',
    materialGroup: 'wood',
    faces: uniformFaces(TileIds.OAK_PLANKS),
  }),
  makeBlock({
    id: BlockIds.OAK_SLAB,
    key: 'oak_slab',
    displayName: 'Eichenholzstufe',
    renderBucket: 'cutout',
    geometry: 'slab',
    opaque: false,
    lightAttenuation: 1,
    hardness: 2.0,
    preferredTool: 'axe',
    materialGroup: 'wood',
    faces: uniformFaces(TileIds.OAK_PLANKS),
  }),
];

const BY_ID: BlockDefinition[] = [];
const BY_KEY = new Map<string, BlockDefinition>();

for (const def of BLOCK_LIST) {
  BY_ID[def.id] = def;
  BY_KEY.set(def.key, def);
}

const AIR_FALLBACK = BLOCK_LIST[0] as BlockDefinition;

export function getBlockDef(id: number): BlockDefinition {
  return BY_ID[id] ?? AIR_FALLBACK;
}

export function getBlockByKey(key: string): BlockDefinition | undefined {
  return BY_KEY.get(key);
}

export function getAllBlocks(): readonly BlockDefinition[] {
  return BLOCK_LIST;
}

export function isOpaqueBlock(id: number): boolean {
  return (BY_ID[id] ?? AIR_FALLBACK).opaque;
}

export function isSolidBlock(id: number, meta = 0): boolean {
  if (id === BlockIds.OAK_DOOR && (meta & 0x04) !== 0) {
    return false;
  }
  return (BY_ID[id] ?? AIR_FALLBACK).solid;
}

export function isFluidBlock(id: number): boolean {
  return id === BlockIds.WATER || id === BlockIds.LAVA;
}
