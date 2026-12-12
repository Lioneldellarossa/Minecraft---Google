import { ATLAS_GRID_SIZE, ATLAS_SIZE_PX, TILE_SIZE_PX } from '../core/constants';
import { getItemDef } from '../gameplay/ItemRegistry';
import { generateAtlasPixels } from '../render/AtlasGenerator';

const ICON_CACHE = new Map<string, string>();
let cachedAtlasPixels: Uint8ClampedArray | null = null;

function getAtlasPixels(): Uint8ClampedArray {
  if (!cachedAtlasPixels) {
    cachedAtlasPixels = generateAtlasPixels();
  }
  return cachedAtlasPixels;
}

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export function getItemIconUrl(itemId: string): string {
  const existing = ICON_CACHE.get(itemId);
  if (existing) return existing;
  if (typeof document === 'undefined') return '';

  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const def = getItemDef(itemId);
  if (def?.tileId !== null && def?.tileId !== undefined) {
    const pixels = getAtlasPixels();
    const col = def.tileId % ATLAS_GRID_SIZE;
    const row = Math.floor(def.tileId / ATLAS_GRID_SIZE);
    const img = ctx.createImageData(16, 16);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const src = ((row * TILE_SIZE_PX + y) * ATLAS_SIZE_PX + (col * TILE_SIZE_PX + x)) * 4;
        const dst = (y * 16 + x) * 4;
        img.data[dst] = pixels[src] ?? 0;
        img.data[dst + 1] = pixels[src + 1] ?? 0;
        img.data[dst + 2] = pixels[src + 2] ?? 0;
        img.data[dst + 3] = pixels[src + 3] ?? 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  } else {
    const col = hexToCss(def?.iconColor ?? 0x94a3b8);
    ctx.clearRect(0, 0, 16, 16);
    if (itemId.endsWith('_pickaxe')) {
      ctx.fillStyle = '#8b5e34';
      for (let i = 3; i < 14; i++) ctx.fillRect(i, 15 - i, 2, 2);
      ctx.fillStyle = col;
      ctx.fillRect(3, 2, 10, 2);
      ctx.fillRect(11, 3, 2, 5);
    } else if (itemId.endsWith('_axe')) {
      ctx.fillStyle = '#8b5e34';
      for (let i = 3; i < 14; i++) ctx.fillRect(i, 15 - i, 2, 2);
      ctx.fillStyle = col;
      ctx.fillRect(5, 2, 6, 5);
      ctx.fillRect(3, 4, 3, 4);
    } else if (itemId.endsWith('_shovel')) {
      ctx.fillStyle = '#8b5e34';
      for (let i = 3; i < 13; i++) ctx.fillRect(i, 15 - i, 2, 2);
      ctx.fillStyle = col;
      ctx.fillRect(10, 1, 5, 5);
    } else if (itemId.endsWith('_sword')) {
      ctx.fillStyle = '#6b4226';
      ctx.fillRect(2, 12, 3, 3);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(4, 9, 4, 3);
      ctx.fillStyle = col;
      for (let i = 5; i < 14; i++) ctx.fillRect(i, 15 - i, 2, 2);
    } else if (itemId.endsWith('_helmet')) {
      ctx.fillStyle = col;
      ctx.fillRect(3, 4, 10, 8);
      ctx.clearRect(5, 8, 6, 4);
    } else if (itemId.endsWith('_chestplate')) {
      ctx.fillStyle = col;
      ctx.fillRect(2, 3, 12, 10);
      ctx.clearRect(6, 3, 4, 2);
    } else if (itemId.endsWith('_leggings')) {
      ctx.fillStyle = col;
      ctx.fillRect(3, 3, 10, 4);
      ctx.fillRect(3, 7, 4, 7);
      ctx.fillRect(9, 7, 4, 7);
    } else if (itemId.endsWith('_boots')) {
      ctx.fillStyle = col;
      ctx.fillRect(2, 7, 5, 7);
      ctx.fillRect(9, 7, 5, 7);
    } else if (itemId === 'stick') {
      ctx.fillStyle = col;
      for (let i = 3; i < 13; i++) ctx.fillRect(i, 15 - i, 2, 2);
    } else if (itemId === 'bread') {
      ctx.fillStyle = '#d99b43';
      ctx.fillRect(2, 5, 12, 7);
      ctx.fillStyle = '#8a551c';
      ctx.fillRect(4, 6, 2, 2);
      ctx.fillRect(9, 6, 2, 2);
    } else if (itemId.includes('ingot') || itemId === 'coal' || itemId === 'charcoal') {
      ctx.fillStyle = col;
      ctx.fillRect(3, 5, 10, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(4, 6, 6, 2);
    } else if (itemId === 'diamond') {
      ctx.fillStyle = col;
      ctx.fillRect(5, 3, 6, 10);
      ctx.fillRect(3, 5, 10, 6);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(6, 5, 2, 2);
    } else {
      ctx.fillStyle = col;
      ctx.fillRect(3, 3, 10, 10);
    }
  }

  const url = canvas.toDataURL();
  ICON_CACHE.set(itemId, url);
  return url;
}
