import type { TintKind } from '../blocks/BlockRegistry';
import { SimplexNoise } from '../core/noise';

export const BiomeIds = {
  OCEAN: 0,
  BEACH: 1,
  PLAINS: 2,
  FOREST: 3,
  BIRCH_FOREST: 4,
  DESERT: 5,
  MOUNTAINS: 6,
  SNOWY_TAIGA: 7,
} as const;

export type BiomeId = (typeof BiomeIds)[keyof typeof BiomeIds];

export interface BiomeDefinition {
  readonly id: BiomeId;
  readonly key: string;
  readonly displayName: string;
  readonly baseHeight: number;
  readonly heightAmplitude: number;
  readonly grassTint: readonly [number, number, number];
  readonly foliageTint: readonly [number, number, number];
}

const BIOMES: readonly BiomeDefinition[] = [
  {
    id: BiomeIds.OCEAN,
    key: 'ocean',
    displayName: 'Ozean',
    baseHeight: 46,
    heightAmplitude: 7,
    grassTint: [0.47, 0.72, 0.42],
    foliageTint: [0.40, 0.65, 0.35],
  },
  {
    id: BiomeIds.BEACH,
    key: 'beach',
    displayName: 'Strand',
    baseHeight: 62.5,
    heightAmplitude: 2.2,
    grassTint: [0.56, 0.78, 0.38],
    foliageTint: [0.48, 0.71, 0.33],
  },
  {
    id: BiomeIds.PLAINS,
    key: 'plains',
    displayName: 'Ebenen',
    baseHeight: 66,
    heightAmplitude: 5,
    grassTint: [0.52, 0.80, 0.34],
    foliageTint: [0.44, 0.73, 0.28],
  },
  {
    id: BiomeIds.FOREST,
    key: 'forest',
    displayName: 'Wald',
    baseHeight: 68,
    heightAmplitude: 8,
    grassTint: [0.39, 0.72, 0.28],
    foliageTint: [0.33, 0.64, 0.23],
  },
  {
    id: BiomeIds.BIRCH_FOREST,
    key: 'birch_forest',
    displayName: 'Birkenwald',
    baseHeight: 68,
    heightAmplitude: 7,
    grassTint: [0.58, 0.81, 0.34],
    foliageTint: [0.52, 0.76, 0.31],
  },
  {
    id: BiomeIds.DESERT,
    key: 'desert',
    displayName: 'Wüste',
    baseHeight: 66,
    heightAmplitude: 5.5,
    grassTint: [0.76, 0.73, 0.34],
    foliageTint: [0.68, 0.65, 0.30],
  },
  {
    id: BiomeIds.MOUNTAINS,
    key: 'mountains',
    displayName: 'Gebirge',
    baseHeight: 82,
    heightAmplitude: 32,
    grassTint: [0.43, 0.67, 0.42],
    foliageTint: [0.37, 0.60, 0.36],
  },
  {
    id: BiomeIds.SNOWY_TAIGA,
    key: 'snowy_taiga',
    displayName: 'Schnee-Taiga',
    baseHeight: 68,
    heightAmplitude: 9,
    grassTint: [0.36, 0.62, 0.48],
    foliageTint: [0.31, 0.56, 0.44],
  },
];

export interface ClimateSample {
  readonly continentalness: number;
  readonly erosion: number;
  readonly temperature: number;
  readonly humidity: number;
}

export interface NoiseRig {
  readonly continental: SimplexNoise;
  readonly erosion: SimplexNoise;
  readonly temp: SimplexNoise;
  readonly humid: SimplexNoise;
  readonly detail: SimplexNoise;
  readonly ridge: SimplexNoise;
  readonly caveA: SimplexNoise;
  readonly caveB: SimplexNoise;
}

const RIG_CACHE = new Map<number, NoiseRig>();

export function getNoiseRig(seed: number): NoiseRig {
  const cached = RIG_CACHE.get(seed);
  if (cached) return cached;
  const rig: NoiseRig = {
    continental: new SimplexNoise(seed ^ 0x1a2b3c4d),
    erosion: new SimplexNoise(seed ^ 0x2b3c4d5e),
    temp: new SimplexNoise(seed ^ 0x3c4d5e6f),
    humid: new SimplexNoise(seed ^ 0x4d5e6f71),
    detail: new SimplexNoise(seed ^ 0x5e6f7182),
    ridge: new SimplexNoise(seed ^ 0x6f718293),
    caveA: new SimplexNoise(seed ^ 0x718293a4),
    caveB: new SimplexNoise(seed ^ 0x8293a4b5),
  };
  if (RIG_CACHE.size > 16) {
    RIG_CACHE.clear();
  }
  RIG_CACHE.set(seed, rig);
  return rig;
}

export function sampleClimateWithRig(wx: number, wz: number, rig: NoiseRig): ClimateSample {
  return {
    continentalness: rig.continental.fbm2D(wx * 0.0018, wz * 0.0018, 3),
    erosion: rig.erosion.fbm2D(wx * 0.0024, wz * 0.0024, 3),
    temperature: rig.temp.fbm2D(wx * 0.0015 + 31.7, wz * 0.0015 - 19.3, 3),
    humidity: rig.humid.fbm2D(wx * 0.0016 - 47.1, wz * 0.0016 + 11.9, 3),
  };
}

export function sampleClimate(wx: number, wz: number, seed: number): ClimateSample {
  return sampleClimateWithRig(wx, wz, getNoiseRig(seed));
}

export function selectBiome(c: ClimateSample): BiomeId {
  if (c.continentalness < -0.22) {
    return BiomeIds.OCEAN;
  }
  if (c.continentalness < -0.14 && c.temperature > -0.24) {
    return BiomeIds.BEACH;
  }
  if (c.continentalness > 0.30 || (c.erosion < -0.26 && c.continentalness > 0.08)) {
    return BiomeIds.MOUNTAINS;
  }
  if (c.temperature < -0.18) {
    return BiomeIds.SNOWY_TAIGA;
  }
  if (c.temperature > 0.18 && c.humidity < 0.02) {
    return BiomeIds.DESERT;
  }
  if (c.humidity > 0.14) {
    return c.temperature > 0.04 ? BiomeIds.BIRCH_FOREST : BiomeIds.FOREST;
  }
  if (c.humidity > -0.02 && c.temperature > 0.06) {
    return BiomeIds.BIRCH_FOREST;
  }
  return BiomeIds.PLAINS;
}

export function getBiomeDef(id: number): BiomeDefinition {
  return BIOMES[id] ?? (BIOMES[BiomeIds.PLAINS] as BiomeDefinition);
}

export function getAllBiomes(): readonly BiomeDefinition[] {
  return BIOMES;
}

const WHITE_TINT: readonly [number, number, number] = [1, 1, 1];

export function getBiomeTint(biomeId: number, tint: TintKind): readonly [number, number, number] {
  if (tint === 'none') return WHITE_TINT;
  const def = getBiomeDef(biomeId);
  return tint === 'grass' ? def.grassTint : def.foliageTint;
}
