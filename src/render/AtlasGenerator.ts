import * as THREE from 'three';
import { TileIds } from '../blocks/BlockRegistry';
import { ATLAS_GRID_SIZE, ATLAS_SIZE_PX, ATLAS_TILE_UV_SPAN, TILE_SIZE_PX } from '../core/constants';
import { hashCoords3D } from '../core/prng';

export interface TileUvOrigin {
  readonly u: number;
  readonly v: number;
}

export function computeTileUvOrigin(tileId: number): TileUvOrigin {
  const col = tileId % ATLAS_GRID_SIZE;
  const row = Math.floor(tileId / ATLAS_GRID_SIZE);
  // Three.js CanvasTexture flips Y by default (flipY = true), so row 0 is at v = 1 - span
  const u = col * ATLAS_TILE_UV_SPAN;
  const v = 1 - (row + 1) * ATLAS_TILE_UV_SPAN;
  return { u, v };
}

type Rgb = readonly [number, number, number];
type Rgba = readonly [number, number, number, number];

function setPixel(
  pixels: Uint8ClampedArray,
  tileId: number,
  px: number,
  py: number,
  rgba: Rgba,
): void {
  const col = tileId % ATLAS_GRID_SIZE;
  const row = Math.floor(tileId / ATLAS_GRID_SIZE);
  const ax = col * TILE_SIZE_PX + px;
  const ay = row * TILE_SIZE_PX + py;
  const offset = (ay * ATLAS_SIZE_PX + ax) * 4;
  pixels[offset] = rgba[0];
  pixels[offset + 1] = rgba[1];
  pixels[offset + 2] = rgba[2];
  pixels[offset + 3] = rgba[3];
}

function fillNoisyTile(
  pixels: Uint8ClampedArray,
  tileId: number,
  base: Rgb,
  variance: number,
  alpha = 255,
): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = hashCoords3D(x, tileId, y, 1337);
      const delta = ((h % (variance * 2 + 1)) - variance) | 0;
      setPixel(pixels, tileId, x, y, [
        Math.max(0, Math.min(255, base[0] + delta)),
        Math.max(0, Math.min(255, base[1] + delta)),
        Math.max(0, Math.min(255, base[2] + delta)),
        alpha,
      ]);
    }
  }
}

function paintOre(pixels: Uint8ClampedArray, tileId: number, fleckA: Rgb, fleckB: Rgb): void {
  fillNoisyTile(pixels, tileId, [126, 126, 126], 12);
  const spots: readonly [number, number, number, number][] = [
    [3, 3, 2, 2],
    [10, 2, 3, 2],
    [6, 7, 3, 2],
    [2, 11, 2, 3],
    [11, 10, 3, 2],
    [7, 13, 2, 2],
  ];
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    if (!s) continue;
    const [sx, sy, w, h] = s;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const col = (dx + dy + i) % 2 === 0 ? fleckA : fleckB;
        setPixel(pixels, tileId, sx + dx, sy + dy, [col[0], col[1], col[2], 255]);
      }
    }
  }
}

function paintPlanks(pixels: Uint8ClampedArray, tileId: number, base: Rgb, seam: Rgb): void {
  fillNoisyTile(pixels, tileId, base, 8);
  for (let x = 0; x < 16; x++) {
    for (const row of [0, 4, 8, 12]) {
      setPixel(pixels, tileId, x, row, [seam[0], seam[1], seam[2], 255]);
    }
  }
  for (let y = 0; y < 4; y++) {
    setPixel(pixels, tileId, 7, y, [seam[0], seam[1], seam[2], 255]);
    setPixel(pixels, tileId, 15, y + 4, [seam[0], seam[1], seam[2], 255]);
    setPixel(pixels, tileId, 3, y + 8, [seam[0], seam[1], seam[2], 255]);
    setPixel(pixels, tileId, 11, y + 12, [seam[0], seam[1], seam[2], 255]);
  }
}

function paintLogTop(pixels: Uint8ClampedArray, tileId: number, bark: Rgb, heart: Rgb): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const edge = x === 0 || x === 15 || y === 0 || y === 15;
      const ring = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      const c = edge ? bark : ring > 4.5 && ring < 5.6 ? bark : heart;
      const n = ((hashCoords3D(x, y, tileId, 99) % 13) - 6) | 0;
      setPixel(pixels, tileId, x, y, [
        Math.max(0, Math.min(255, c[0] + n)),
        Math.max(0, Math.min(255, c[1] + n)),
        Math.max(0, Math.min(255, c[2] + n)),
        255,
      ]);
    }
  }
}

function paintLogSide(pixels: Uint8ClampedArray, tileId: number, base: Rgb, stripe: Rgb): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = hashCoords3D(x, y >> 1, tileId, 42);
      const isStripe = x % 3 === 0 || h % 7 === 0;
      const c = isStripe ? stripe : base;
      const n = ((h % 11) - 5) | 0;
      setPixel(pixels, tileId, x, y, [
        Math.max(0, Math.min(255, c[0] + n)),
        Math.max(0, Math.min(255, c[1] + n)),
        Math.max(0, Math.min(255, c[2] + n)),
        255,
      ]);
    }
  }
}

function paintLeaves(pixels: Uint8ClampedArray, tileId: number, light: Rgb, dark: Rgb): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = hashCoords3D(x, y, tileId, 777);
      if (h % 5 === 0) {
        setPixel(pixels, tileId, x, y, [0, 0, 0, 0]);
      } else {
        const c = h % 3 === 0 ? dark : light;
        setPixel(pixels, tileId, x, y, [c[0], c[1], c[2], 255]);
      }
    }
  }
}

export function generateAtlasPixels(): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(ATLAS_SIZE_PX * ATLAS_SIZE_PX * 4);

  // Bedrock & Stone & Cobble & Dirt
  fillNoisyTile(pixels, TileIds.BEDROCK, [48, 48, 52], 22);
  fillNoisyTile(pixels, TileIds.STONE, [126, 126, 128], 14);
  fillNoisyTile(pixels, TileIds.COBBLESTONE, [115, 115, 118], 18);
  for (let i = 0; i < 16; i++) {
    setPixel(pixels, TileIds.COBBLESTONE, i, 4, [72, 72, 74, 255]);
    setPixel(pixels, TileIds.COBBLESTONE, i, 10, [72, 72, 74, 255]);
    setPixel(pixels, TileIds.COBBLESTONE, 5, i, [78, 78, 80, 255]);
    setPixel(pixels, TileIds.COBBLESTONE, 12, i, [78, 78, 80, 255]);
  }
  fillNoisyTile(pixels, TileIds.DIRT, [132, 92, 60], 14);

  // Grass top (grayscale-ish bright green base for biome tinting) & Grass side
  fillNoisyTile(pixels, TileIds.GRASS_TOP, [195, 225, 175], 18);
  fillNoisyTile(pixels, TileIds.GRASS_SIDE, [132, 92, 60], 14);
  for (let x = 0; x < 16; x++) {
    const overhang = 2 + (hashCoords3D(x, 0, 1, 55) % 3);
    for (let y = 0; y < overhang; y++) {
      const shade = 185 + ((x + y) % 3) * 14;
      setPixel(pixels, TileIds.GRASS_SIDE, x, y, [shade - 25, shade + 20, shade - 45, 255]);
    }
  }

  // Sand, Gravel, Sandstone, Clay
  fillNoisyTile(pixels, TileIds.SAND, [224, 208, 152], 12);
  fillNoisyTile(pixels, TileIds.GRAVEL, [134, 130, 128], 26);
  fillNoisyTile(pixels, TileIds.SANDSTONE_TOP, [218, 200, 144], 10);
  fillNoisyTile(pixels, TileIds.SANDSTONE_SIDE, [212, 194, 138], 10);
  for (let x = 0; x < 16; x++) {
    setPixel(pixels, TileIds.SANDSTONE_SIDE, x, 4, [186, 168, 114, 255]);
    setPixel(pixels, TileIds.SANDSTONE_SIDE, x, 11, [186, 168, 114, 255]);
  }
  fillNoisyTile(pixels, TileIds.CLAY, [158, 166, 178], 8);

  // Oak, Birch, Spruce
  paintLogTop(pixels, TileIds.OAK_LOG_TOP, [98, 74, 46], [176, 142, 96]);
  paintLogSide(pixels, TileIds.OAK_LOG_SIDE, [104, 78, 48], [76, 56, 34]);
  paintPlanks(pixels, TileIds.OAK_PLANKS, [172, 136, 86], [122, 92, 54]);
  paintLeaves(pixels, TileIds.OAK_LEAVES, [205, 225, 195], [145, 170, 135]);

  paintLogTop(pixels, TileIds.BIRCH_LOG_TOP, [218, 214, 206], [190, 164, 118]);
  fillNoisyTile(pixels, TileIds.BIRCH_LOG_SIDE, [228, 226, 220], 8);
  for (const [bx, by, bw] of [
    [2, 3, 4],
    [9, 5, 5],
    [1, 10, 6],
    [10, 12, 4],
    [5, 14, 3],
  ] as const) {
    for (let dx = 0; dx < bw; dx++) {
      setPixel(pixels, TileIds.BIRCH_LOG_SIDE, bx + dx, by, [44, 44, 48, 255]);
    }
  }
  paintPlanks(pixels, TileIds.BIRCH_PLANKS, [206, 192, 144], [164, 148, 102]);
  paintLeaves(pixels, TileIds.BIRCH_LEAVES, [215, 232, 195], [160, 186, 145]);

  paintLogTop(pixels, TileIds.SPRUCE_LOG_TOP, [62, 44, 28], [136, 100, 62]);
  paintLogSide(pixels, TileIds.SPRUCE_LOG_SIDE, [64, 46, 30], [42, 30, 18]);
  paintPlanks(pixels, TileIds.SPRUCE_PLANKS, [118, 86, 52], [80, 56, 34]);
  paintLeaves(pixels, TileIds.SPRUCE_LEAVES, [180, 205, 190], [125, 155, 140]);

  // Water, Lava, Glass
  fillNoisyTile(pixels, TileIds.WATER, [52, 118, 220], 14, 180);
  for (let x = 0; x < 16; x++) {
    setPixel(pixels, TileIds.WATER, x, (x * 2) % 16, [95, 165, 245, 200]);
  }
  fillNoisyTile(pixels, TileIds.LAVA, [238, 92, 18], 26, 255);
  for (let y = 0; y < 16; y += 3) {
    for (let x = 0; x < 16; x += 4) {
      setPixel(pixels, TileIds.LAVA, (x + y) % 16, y, [255, 205, 55, 255]);
    }
  }
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const border = x === 0 || x === 15 || y === 0 || y === 15;
      const glint = (x === 3 && y === 3) || (x === 4 && y === 4) || (x === 11 && y === 12);
      if (border) {
        setPixel(pixels, TileIds.GLASS, x, y, [210, 238, 248, 230]);
      } else if (glint) {
        setPixel(pixels, TileIds.GLASS, x, y, [245, 252, 255, 210]);
      } else {
        setPixel(pixels, TileIds.GLASS, x, y, [185, 225, 242, 48]);
      }
    }
  }

  // Ores
  paintOre(pixels, TileIds.COAL_ORE, [34, 34, 38], [56, 56, 62]);
  paintOre(pixels, TileIds.IRON_ORE, [210, 174, 144], [182, 138, 108]);
  paintOre(pixels, TileIds.GOLD_ORE, [245, 212, 62], [218, 172, 34]);
  paintOre(pixels, TileIds.DIAMOND_ORE, [72, 234, 228], [135, 250, 246]);

  // Crafting Table, Furnace, Chest
  paintPlanks(pixels, TileIds.CRAFTING_TOP, [162, 114, 68], [92, 58, 30]);
  for (let y = 2; y < 14; y++) {
    for (let x = 2; x < 14; x++) {
      if (x % 4 === 2 || y % 4 === 2) {
        setPixel(pixels, TileIds.CRAFTING_TOP, x, y, [70, 44, 22, 255]);
      }
    }
  }
  paintPlanks(pixels, TileIds.CRAFTING_SIDE, [156, 110, 66], [90, 56, 28]);
  for (let y = 5; y < 12; y++) {
    setPixel(pixels, TileIds.CRAFTING_SIDE, 4, y, [175, 185, 195, 255]);
    setPixel(pixels, TileIds.CRAFTING_SIDE, 11, y, [92, 60, 32, 255]);
  }

  fillNoisyTile(pixels, TileIds.FURNACE_TOP, [118, 118, 122], 14);
  fillNoisyTile(pixels, TileIds.FURNACE_SIDE, [112, 112, 116], 14);
  fillNoisyTile(pixels, TileIds.FURNACE_FRONT, [112, 112, 116], 12);
  fillNoisyTile(pixels, TileIds.FURNACE_FRONT_LIT, [112, 112, 116], 12);
  for (let y = 4; y < 7; y++) {
    for (let x = 4; x < 12; x++) {
      setPixel(pixels, TileIds.FURNACE_FRONT, x, y, [38, 38, 42, 255]);
      setPixel(pixels, TileIds.FURNACE_FRONT_LIT, x, y, [38, 38, 42, 255]);
    }
  }
  for (let y = 10; y < 15; y++) {
    for (let x = 4; x < 12; x++) {
      setPixel(pixels, TileIds.FURNACE_FRONT, x, y, [42, 42, 46, 255]);
      const flame: Rgba = y >= 12 ? [255, 185, 45, 255] : [235, 95, 20, 255];
      setPixel(pixels, TileIds.FURNACE_FRONT_LIT, x, y, flame);
    }
  }

  paintPlanks(pixels, TileIds.CHEST_TOP, [164, 112, 54], [92, 58, 22]);
  paintPlanks(pixels, TileIds.CHEST_SIDE, [154, 104, 48], [86, 54, 20]);
  paintPlanks(pixels, TileIds.CHEST_FRONT, [154, 104, 48], [86, 54, 20]);
  for (let x = 0; x < 16; x++) {
    setPixel(pixels, TileIds.CHEST_FRONT, x, 5, [54, 34, 14, 255]);
    setPixel(pixels, TileIds.CHEST_SIDE, x, 5, [54, 34, 14, 255]);
  }
  for (let y = 4; y < 8; y++) {
    for (let x = 7; x < 9; x++) {
      setPixel(pixels, TileIds.CHEST_FRONT, x, y, [215, 215, 220, 255]);
    }
  }

  // Torch (full 16x16 wood handle bottom + glowing orange/yellow flame top for crisp 3D post mapping)
  fillNoisyTile(pixels, TileIds.TORCH, [132, 90, 48], 12);
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 16; x++) {
      const core = y >= 1 && y <= 3 && x >= 4 && x <= 11;
      const rgba: Rgba = core ? [255, 245, 130, 255] : [255, 148, 28, 255];
      setPixel(pixels, TileIds.TORCH, x, y, rgba);
    }
  }
  for (let x = 0; x < 16; x++) {
    setPixel(pixels, TileIds.TORCH, x, 5, [76, 48, 26, 255]);
  }

  // Wool, Snow, Snow Grass, Ice, Obsidian
  fillNoisyTile(pixels, TileIds.WHITE_WOOL, [238, 238, 240], 9);
  fillNoisyTile(pixels, TileIds.SNOW, [242, 247, 252], 6);
  fillNoisyTile(pixels, TileIds.SNOW_GRASS_SIDE, [132, 92, 60], 14);
  for (let x = 0; x < 16; x++) {
    const h = 3 + (hashCoords3D(x, 2, 3, 19) % 3);
    for (let y = 0; y < h; y++) {
      setPixel(pixels, TileIds.SNOW_GRASS_SIDE, x, y, [240, 246, 252, 255]);
    }
  }
  fillNoisyTile(pixels, TileIds.ICE, [145, 204, 248], 10, 210);
  fillNoisyTile(pixels, TileIds.OBSIDIAN, [28, 18, 42], 12);

  // Cactus
  fillNoisyTile(pixels, TileIds.CACTUS_TOP, [74, 134, 52], 12);
  fillNoisyTile(pixels, TileIds.CACTUS_BOTTOM, [88, 124, 56], 10);
  fillNoisyTile(pixels, TileIds.CACTUS_SIDE, [64, 124, 44], 12);
  for (let y = 0; y < 16; y++) {
    setPixel(pixels, TileIds.CACTUS_SIDE, 3, y, [44, 92, 30, 255]);
    setPixel(pixels, TileIds.CACTUS_SIDE, 11, y, [44, 92, 30, 255]);
    if (y % 4 === 1) {
      setPixel(pixels, TileIds.CACTUS_SIDE, 2, y, [220, 224, 185, 255]);
      setPixel(pixels, TileIds.CACTUS_SIDE, 13, y, [220, 224, 185, 255]);
    }
  }

  // Flowers & Tall Grass
  for (let y = 8; y < 16; y++) {
    setPixel(pixels, TileIds.POPPY, 7, y, [56, 138, 48, 255]);
    setPixel(pixels, TileIds.POPPY, 8, y, [48, 122, 42, 255]);
    setPixel(pixels, TileIds.DANDELION, 7, y, [56, 138, 48, 255]);
    setPixel(pixels, TileIds.DANDELION, 8, y, [48, 122, 42, 255]);
  }
  for (let y = 4; y < 9; y++) {
    for (let x = 5; x < 11; x++) {
      setPixel(pixels, TileIds.POPPY, x, y, [220, 38, 38, 255]);
      setPixel(pixels, TileIds.DANDELION, x, y, [248, 212, 38, 255]);
    }
  }
  setPixel(pixels, TileIds.POPPY, 7, 6, [34, 24, 24, 255]);
  setPixel(pixels, TileIds.POPPY, 8, 6, [34, 24, 24, 255]);

  for (let x = 1; x < 15; x += 2) {
    const h = 4 + (hashCoords3D(x, 8, 1, 73) % 9);
    for (let y = h; y < 16; y++) {
      setPixel(pixels, TileIds.TALL_GRASS, x, y, [190, 220, 175, 255]);
    }
  }

  // Oak Door & Ladder
  paintPlanks(pixels, TileIds.OAK_DOOR_LOWER, [158, 118, 70], [102, 72, 38]);
  paintPlanks(pixels, TileIds.OAK_DOOR_UPPER, [158, 118, 70], [102, 72, 38]);
  for (let y = 2; y < 7; y++) {
    for (let x = 4; x < 7; x++) {
      setPixel(pixels, TileIds.OAK_DOOR_UPPER, x, y, [0, 0, 0, 0]);
      setPixel(pixels, TileIds.OAK_DOOR_UPPER, x + 5, y, [0, 0, 0, 0]);
    }
  }
  for (let y = 0; y < 16; y++) {
    setPixel(pixels, TileIds.LADDER, 2, y, [154, 116, 68, 255]);
    setPixel(pixels, TileIds.LADDER, 3, y, [132, 98, 56, 255]);
    setPixel(pixels, TileIds.LADDER, 12, y, [154, 116, 68, 255]);
    setPixel(pixels, TileIds.LADDER, 13, y, [132, 98, 56, 255]);
    if (y % 4 === 2) {
      for (let x = 2; x <= 13; x++) {
        setPixel(pixels, TileIds.LADDER, x, y, [168, 128, 78, 255]);
      }
    }
  }

  return pixels;
}

export function createAtlasTexture(): THREE.Texture {
  const pixels = generateAtlasPixels();

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS_SIZE_PX;
    canvas.height = ATLAS_SIZE_PX;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const imageData = new ImageData(new Uint8ClampedArray(pixels), ATLAS_SIZE_PX, ATLAS_SIZE_PX);
      ctx.putImageData(imageData, 0, 0);
      const texture = new THREE.CanvasTexture(canvas);
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      return texture;
    }
  }

  // Headless fallback: flip rows vertically into WebGL bottom-up DataTexture layout
  const flipped = new Uint8ClampedArray(pixels.length);
  const rowBytes = ATLAS_SIZE_PX * 4;
  for (let row = 0; row < ATLAS_SIZE_PX; row++) {
    const srcStart = row * rowBytes;
    const dstStart = (ATLAS_SIZE_PX - 1 - row) * rowBytes;
    flipped.set(pixels.subarray(srcStart, srcStart + rowBytes), dstStart);
  }
  const texture = new THREE.DataTexture(flipped, ATLAS_SIZE_PX, ATLAS_SIZE_PX, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
