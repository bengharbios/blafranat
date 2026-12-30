import { BiomeConfig, BiomeId } from '../types/game';

/**
 * Extensible Biome Registry.
 * Each Wilaya or Google Maps route binds to a BiomeId to render matching 3D scenery.
 */
export const BIOME_REGISTRY: Record<BiomeId, BiomeConfig> = {
  'coastal-algiers': {
    id: 'coastal-algiers',
    name: {
      ar: 'ساحل العاصمة (الصابلات)',
      fr: 'Côte d’Alger (Sablettes)',
      en: 'Algiers Coast (Sablettes)',
    },
    roadColor: 0x22272e,
    shoulderColor: 0x3b424c,
    groundColor: 0xc2b280,
    waterColor: 0x0b6e99,
    hasWater: true,
    waterSide: 'right',
    propType: 'palms-city',
    fogDensity: 0.0022,
  },
  'corniche-cliffs': {
    id: 'corniche-cliffs',
    name: {
      ar: 'كورنيش ومنحدرات ساحلية',
      fr: 'Corniche & Falaises',
      en: 'Coastal Corniche & Cliffs',
    },
    roadColor: 0x1f242b,
    shoulderColor: 0x4b5563,
    groundColor: 0x78716c,
    waterColor: 0x085f85,
    hasWater: true,
    waterSide: 'right',
    propType: 'cliffs-palms',
    fogDensity: 0.0024,
  },
  'port-oran': {
    id: 'port-oran',
    name: {
      ar: 'ميناء وهران المتوسطي',
      fr: 'Port d’Oran',
      en: 'Oran Port & Bay',
    },
    roadColor: 0x252a32,
    shoulderColor: 0x475569,
    groundColor: 0x94a3b8,
    waterColor: 0x0c597d,
    hasWater: true,
    waterSide: 'right',
    propType: 'port-cranes',
    fogDensity: 0.002,
  },
  'mountain-gorges': {
    id: 'mountain-gorges',
    name: {
      ar: 'طرق جبلية ومضايق',
      fr: 'Routes de Montagne',
      en: 'Mountain Gorges',
    },
    roadColor: 0x23262c,
    shoulderColor: 0x52525b,
    groundColor: 0x4d5e3c,
    hasWater: false,
    waterSide: 'none',
    propType: 'mountains-pine',
    fogDensity: 0.0028,
  },
  'sahara-highway': {
    id: 'sahara-highway',
    name: {
      ar: 'الطريق الصحراوي',
      fr: 'Route du Sahara',
      en: 'Sahara Desert Highway',
    },
    roadColor: 0x262626,
    shoulderColor: 0x9a7b4f,
    groundColor: 0xd9a86c,
    hasWater: false,
    waterSide: 'none',
    propType: 'desert-dunes',
    fogDensity: 0.0018,
  },
  'urban-boulevard': {
    id: 'urban-boulevard',
    name: {
      ar: 'طريق سريع حضري',
      fr: 'Boulevard Urbain',
      en: 'Urban Expressway',
    },
    roadColor: 0x1e2229,
    shoulderColor: 0x374151,
    groundColor: 0x334155,
    hasWater: false,
    waterSide: 'none',
    propType: 'urban-towers',
    fogDensity: 0.0022,
  },
};

export function getBiome(id: BiomeId): BiomeConfig {
  return BIOME_REGISTRY[id] ?? BIOME_REGISTRY['coastal-algiers'];
}
