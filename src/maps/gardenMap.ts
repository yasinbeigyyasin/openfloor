import type { MapDefinition, WallSegment } from './types';

function hedgeWall(id: string, x1: number, y1: number, x2: number, y2: number, thickness = 18): WallSegment {
  return {
    id,
    x1,
    y1,
    x2,
    y2,
    thickness,
    material: 'hedge',
    occlusionHz: 780,
    attenuation: 0.42,
  };
}

function stoneWall(id: string, x1: number, y1: number, x2: number, y2: number, thickness = 18): WallSegment {
  return {
    id,
    x1,
    y1,
    x2,
    y2,
    thickness,
    material: 'solid',
    occlusionHz: 500,
    attenuation: 0.3,
  };
}

export const gardenMap: MapDefinition = {
  id: 'garden',
  nameFa: 'باغ و کافه حیاط',
  nameEn: 'Garden Courtyard',
  width: 2048,
  height: 1344,
  background: '#D5DEC9',
  outerBounds: { x: 64, y: 64, w: 1920, h: 1216 },
  defaultSpawn: { x: 1024, y: 472 },
  spawnJitter: 55,

  floors: [
    // Lush sunlit sage lawn
    { x: 64, y: 64, w: 1920, h: 1216, surface: 'grass', color: '#DCE5CC', accentColor: '#CFDAB9' },
    // Cross travertine garden walkways (inspired by Chahar-Bagh)
    { x: 912, y: 64, w: 224, h: 1216, surface: 'stone', color: '#EFE8DC', accentColor: '#DFD5C5' },
    { x: 64, y: 572, w: 1920, h: 200, surface: 'stone', color: '#EFE8DC', accentColor: '#DFD5C5' },
    // Central reflecting courtyard plaza
    { x: 760, y: 460, w: 528, h: 424, surface: 'stone', color: '#F2ECE1', accentColor: '#E1D7C6', rounded: 44 },
    // Turquoise reflecting pool
    { x: 924, y: 586, w: 200, h: 172, surface: 'water', color: '#6FB4B9', accentColor: '#95CED2', rounded: 24 },
    // NW Jasmine Gazebo deck
    { x: 136, y: 120, w: 480, h: 336, surface: 'oak', color: '#E8D2B5', accentColor: '#D6BC99', rounded: 22 },
    // NE Orange-blossom Gazebo deck
    { x: 1432, y: 120, w: 480, h: 336, surface: 'oak', color: '#E8D2B5', accentColor: '#D6BC99', rounded: 22 },
    // SW Garden Café gravel patio
    { x: 112, y: 848, w: 620, h: 380, surface: 'gravel', color: '#EDE4D5', accentColor: '#DCD0BD', rounded: 28 },
    // SE Firepit stone amphitheater
    { x: 1320, y: 848, w: 600, h: 380, surface: 'stone', color: '#E7DFD2', accentColor: '#D6CBB8', rounded: 32 },
    // SE Raised stone stage
    { x: 1690, y: 920, w: 196, h: 240, surface: 'stage_wood', color: '#D1A579', accentColor: '#BA8B5D', rounded: 20 },
  ],

  zones: [
    {
      id: 'jasmine-gazebo',
      nameFa: 'آلاچیق یاس',
      nameEn: 'Jasmine Gazebo',
      kind: 'private',
      x: 146,
      y: 130,
      w: 460,
      h: 316,
      color: 'rgba(74, 124, 89, 0.08)',
      borderColor: 'rgba(74, 124, 89, 0.50)',
      labelPos: { x: 376, y: 160 },
      rounded: 18,
    },
    {
      id: 'narenj-gazebo',
      nameFa: 'آلاچیق نارنج',
      nameEn: 'Citrus Gazebo',
      kind: 'private',
      x: 1442,
      y: 130,
      w: 460,
      h: 316,
      color: 'rgba(196, 139, 63, 0.09)',
      borderColor: 'rgba(196, 139, 63, 0.52)',
      labelPos: { x: 1672, y: 160 },
      rounded: 18,
    },
    {
      id: 'patio-umbrella-1',
      nameFa: 'چتر کافه ۱',
      nameEn: 'Patio Table 1',
      kind: 'private',
      x: 344,
      y: 924,
      w: 176,
      h: 176,
      color: 'rgba(217, 119, 87, 0.09)',
      borderColor: 'rgba(217, 119, 87, 0.48)',
      labelPos: { x: 432, y: 1084 },
      rounded: 88,
    },
    {
      id: 'patio-umbrella-2',
      nameFa: 'چتر کافه ۲',
      nameEn: 'Patio Table 2',
      kind: 'private',
      x: 540,
      y: 1030,
      w: 172,
      h: 172,
      color: 'rgba(217, 119, 87, 0.09)',
      borderColor: 'rgba(217, 119, 87, 0.48)',
      labelPos: { x: 626, y: 1186 },
      rounded: 86,
    },
    {
      id: 'garden-stage',
      nameFa: 'صحنه باغ',
      nameEn: 'Garden Stage',
      kind: 'stage',
      x: 1690,
      y: 920,
      w: 196,
      h: 240,
      color: 'rgba(217, 119, 87, 0.11)',
      borderColor: 'rgba(184, 84, 48, 0.58)',
      labelPos: { x: 1788, y: 952 },
      rounded: 20,
    },
  ],

  walls: [
    // Perimeter brick/stone garden walls
    stoneWall('g_outer_n', 64, 64, 1984, 64, 20),
    stoneWall('g_outer_s', 64, 1280, 1984, 1280, 20),
    stoneWall('g_outer_w', 64, 64, 64, 1280, 20),
    stoneWall('g_outer_e', 1984, 64, 1984, 1280, 20),

    // Jasmine Gazebo cypress hedges (door south x: 420..540)
    hedgeWall('jas_n', 136, 120, 616, 120, 16),
    hedgeWall('jas_w', 136, 120, 136, 456, 16),
    hedgeWall('jas_e', 616, 120, 616, 456, 16),
    hedgeWall('jas_s1', 136, 456, 420, 456, 16),
    hedgeWall('jas_s2', 540, 456, 616, 456, 16),

    // Citrus Gazebo cypress hedges (door south x: 1508..1628)
    hedgeWall('nar_n', 1432, 120, 1912, 120, 16),
    hedgeWall('nar_w', 1432, 120, 1432, 456, 16),
    hedgeWall('nar_e', 1912, 120, 1912, 456, 16),
    hedgeWall('nar_s1', 1432, 456, 1508, 456, 16),
    hedgeWall('nar_s2', 1628, 456, 1912, 456, 16),

    // Acoustic garden hedge dividers (great for occlusion testing!)
    hedgeWall('mid_hedge_w', 730, 180, 730, 460, 20),
    hedgeWall('mid_hedge_e', 1318, 180, 1318, 460, 20),
  ],

  furniture: [
    // Central pool fountain collider
    { id: 'pool_fountain', kind: 'fountain', x: 1024, y: 672, w: 120, h: 120, color: '#6FB4B9', accent: '#C9EAEB', solid: true },

    // Gazebo tables
    { id: 'jas_table', kind: 'rect_table', x: 244, y: 236, w: 260, h: 98, color: '#B48458', accent: '#8E633C', solid: true },
    { id: 'nar_table', kind: 'round_table', x: 1672, y: 288, w: 140, h: 140, color: '#C29463', accent: '#9B7043', solid: true },

    // Garden Café cart & umbrella tables
    { id: 'g_cart', kind: 'counter', x: 154, y: 928, w: 68, h: 224, color: '#7D5A44', accent: '#F2E7D8', solid: true },
    { id: 'g_vinyl', kind: 'vinyl', x: 252, y: 896, w: 58, h: 38, color: '#5E4332', accent: '#1E1B18', solid: true },
    { id: 'g_umb_1', kind: 'umbrella_table', x: 432, y: 1012, w: 80, h: 80, color: '#D97757', accent: '#F6EDE1', solid: true },
    { id: 'g_umb_2', kind: 'umbrella_table', x: 626, y: 1116, w: 80, h: 80, color: '#4A7C59', accent: '#F6EDE1', solid: true },

    // Firepit & benches in SE Amphitheater
    { id: 'g_firepit', kind: 'firepit', x: 1500, y: 1044, w: 72, h: 72, color: '#8A8177', accent: '#F08C42', solid: true },
    { id: 'g_podium', kind: 'podium', x: 1718, y: 1016, w: 32, h: 50, color: '#61422C', accent: '#E8D5BC', solid: true },
    { id: 'g_pouf_1', kind: 'pouf', x: 1402, y: 970, w: 40, h: 40, color: '#D97757', solid: false },
    { id: 'g_pouf_2', kind: 'pouf', x: 1384, y: 1044, w: 40, h: 40, color: '#C48B3F', solid: false },
    { id: 'g_pouf_3', kind: 'pouf', x: 1402, y: 1118, w: 40, h: 40, color: '#4A7C59', solid: false },
    { id: 'g_pouf_4', kind: 'pouf', x: 1594, y: 966, w: 40, h: 40, color: '#3B6E8C', solid: false },
    { id: 'g_pouf_5', kind: 'pouf', x: 1594, y: 1122, w: 40, h: 40, color: '#7A5C8E', solid: false },

    // Courtyard benches
    { id: 'bench_n1', kind: 'bench', x: 804, y: 170, w: 32, h: 116, color: '#A67C52', solid: true },
    { id: 'bench_n2', kind: 'bench', x: 1212, y: 170, w: 32, h: 116, color: '#A67C52', solid: true },
    { id: 'bench_s1', kind: 'bench', x: 822, y: 1010, w: 32, h: 120, color: '#A67C52', solid: true },
    { id: 'bench_s2', kind: 'bench', x: 1194, y: 1010, w: 32, h: 120, color: '#A67C52', solid: true },

    // Lush olive & citrus trees
    { id: 'tree_1', kind: 'tree', x: 162, y: 520, w: 86, h: 86, color: '#4E7B4E', accent: '#E59D3E', solid: true },
    { id: 'tree_2', kind: 'tree', x: 1876, y: 520, w: 86, h: 86, color: '#4B7850', accent: '#E59D3E', solid: true },
    { id: 'tree_3', kind: 'tree', x: 168, y: 786, w: 82, h: 82, color: '#588454', accent: '#D86A4A', solid: true },
    { id: 'tree_4', kind: 'tree', x: 1882, y: 790, w: 84, h: 84, color: '#48744B', solid: true },
    { id: 'tree_5', kind: 'tree', x: 814, y: 866, w: 72, h: 72, color: '#5C8758', accent: '#E59D3E', solid: true },
    { id: 'tree_6', kind: 'tree', x: 1236, y: 866, w: 72, h: 72, color: '#4F7B4E', accent: '#E59D3E', solid: true },
    { id: 'tree_7', kind: 'tree', x: 780, y: 382, w: 66, h: 66, color: '#588355', solid: true },
    { id: 'tree_8', kind: 'tree', x: 1268, y: 382, w: 66, h: 66, color: '#537E51', solid: true },
    { id: 'glamp_1', kind: 'lamp', x: 874, y: 492, w: 26, h: 26, color: '#46413C', accent: '#FFEBB8', solid: true },
    { id: 'glamp_2', kind: 'lamp', x: 1174, y: 492, w: 26, h: 26, color: '#46413C', accent: '#FFEBB8', solid: true },
    { id: 'glamp_3', kind: 'lamp', x: 874, y: 844, w: 26, h: 26, color: '#46413C', accent: '#FFEBB8', solid: true },
    { id: 'glamp_4', kind: 'lamp', x: 1174, y: 844, w: 26, h: 26, color: '#46413C', accent: '#FFEBB8', solid: true },
  ],

  seats: [
    // Jasmine gazebo seats
    { id: 'jg_n1', x: 294, y: 204, facing: Math.PI / 2, color: '#4A7C59', style: 'wood' },
    { id: 'jg_n2', x: 374, y: 204, facing: Math.PI / 2, color: '#4A7C59', style: 'wood' },
    { id: 'jg_n3', x: 454, y: 204, facing: Math.PI / 2, color: '#4A7C59', style: 'wood' },
    { id: 'jg_s1', x: 294, y: 366, facing: -Math.PI / 2, color: '#4A7C59', style: 'wood' },
    { id: 'jg_s2', x: 374, y: 366, facing: -Math.PI / 2, color: '#4A7C59', style: 'wood' },
    { id: 'jg_s3', x: 454, y: 366, facing: -Math.PI / 2, color: '#4A7C59', style: 'wood' },
    // Citrus gazebo seats
    ...Array.from({ length: 6 }, (_, i) => {
      const a = (i * Math.PI * 2) / 6;
      return {
        id: `ng_${i}`,
        x: Math.round(1672 + Math.cos(a) * 102),
        y: Math.round(288 + Math.sin(a) * 102),
        facing: a + Math.PI,
        color: '#C48B3F',
        style: 'wood' as const,
      };
    }),
    // Patio umbrella 1
    { id: 'pu1_1', x: 378, y: 1012, facing: 0, color: '#B76246', style: 'wood' },
    { id: 'pu1_2', x: 486, y: 1012, facing: Math.PI, color: '#B76246', style: 'wood' },
    { id: 'pu1_3', x: 432, y: 958, facing: Math.PI / 2, color: '#B76246', style: 'wood' },
    // Patio umbrella 2
    { id: 'pu2_1', x: 572, y: 1116, facing: 0, color: '#4A7C59', style: 'wood' },
    { id: 'pu2_2', x: 680, y: 1116, facing: Math.PI, color: '#4A7C59', style: 'wood' },
    // Firepit cushions
    { id: 'fp_1', x: 1402, y: 970, facing: 0.5, style: 'cushion' },
    { id: 'fp_2', x: 1384, y: 1044, facing: 0, style: 'cushion' },
    { id: 'fp_3', x: 1402, y: 1118, facing: -0.5, style: 'cushion' },
    { id: 'fp_4', x: 1594, y: 966, facing: 2.5, style: 'cushion' },
    { id: 'fp_5', x: 1594, y: 1122, facing: -2.5, style: 'cushion' },
  ],

  windows: [],

  demoSources: [
    {
      id: 'demo-ali',
      kind: 'bot_voice_a',
      nameFa: 'علی (پشت پرچین)',
      nameEn: 'Ali (Hedge test)',
      roleFa: 'پشت پرچین سرو غربی',
      roleEn: 'Behind west hedge',
      x: 674,
      y: 332,
      color: '#3B6E8C',
      emoji: '🎧',
      isPerson: true,
      facing: 0,
      zoneId: null,
      maxDistance: 540,
    },
    {
      id: 'demo-sara',
      kind: 'bot_voice_b',
      nameFa: 'سارا (آلاچیق یاس)',
      nameEn: 'Sara (Gazebo)',
      roleFa: 'داخل آلاچیق خصوصی',
      roleEn: 'Inside Jasmine Gazebo',
      x: 374,
      y: 366,
      color: '#4A7C59',
      emoji: '🌿',
      isPerson: true,
      facing: -Math.PI / 2,
      zoneId: 'jasmine-gazebo',
      maxDistance: 500,
    },
    {
      id: 'demo-vinyl',
      kind: 'vinyl',
      nameFa: 'گرامافون حیاط',
      nameEn: 'Patio Vinyl',
      roleFa: 'موسیقی ملایم کافه باغ',
      roleEn: 'Warm acoustic chords',
      x: 280,
      y: 916,
      color: '#D97757',
      emoji: '🎵',
      isPerson: false,
      zoneId: null,
      maxDistance: 560,
    },
    {
      id: 'demo-fountain',
      kind: 'fountain',
      nameFa: 'حوض فیروزه‌ای',
      nameEn: 'Courtyard Pool',
      roleFa: 'صدای فواره حیاط',
      roleEn: 'Reflecting pool fountain',
      x: 1024,
      y: 672,
      color: '#2E8B7A',
      emoji: '💧',
      isPerson: false,
      zoneId: null,
      maxDistance: 480,
    },
    {
      id: 'demo-firepit',
      kind: 'firepit',
      nameFa: 'آتشگاه',
      nameEn: 'Evening Firepit',
      roleFa: 'صدای آرامش‌بخش آتش',
      roleEn: 'Crackling campfire',
      x: 1500,
      y: 1044,
      color: '#C48B3F',
      emoji: '🔥',
      isPerson: false,
      zoneId: null,
      maxDistance: 440,
    },
  ],

  hints: [
    { x: 1024, y: 806, textFa: 'حوض مرکزی', textEn: 'Central Pool' },
    { x: 266, y: 1196, textFa: 'کافه حیاط', textEn: 'Garden Café' },
    { x: 1500, y: 1200, textFa: 'نشیمن آتشگاه', textEn: 'Firepit Lounge' },
    { x: 704, y: 150, textFa: 'پرچین صوتی', textEn: 'Acoustic Hedge' },
  ],
};
