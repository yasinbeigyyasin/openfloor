import type { MapDefinition, WallSegment, FurnitureItem, SeatPoint } from './types';

function solidWall(id: string, x1: number, y1: number, x2: number, y2: number, thickness = 14): WallSegment {
  return {
    id,
    x1,
    y1,
    x2,
    y2,
    thickness,
    material: 'solid',
    occlusionHz: 520,
    attenuation: 0.34,
  };
}

function glassWall(id: string, x1: number, y1: number, x2: number, y2: number, thickness = 10): WallSegment {
  return {
    id,
    x1,
    y1,
    x2,
    y2,
    thickness,
    material: 'glass',
    occlusionHz: 1150,
    attenuation: 0.52,
  };
}

function halfWall(id: string, x1: number, y1: number, x2: number, y2: number, thickness = 10): WallSegment {
  return {
    id,
    x1,
    y1,
    x2,
    y2,
    thickness,
    material: 'half',
    occlusionHz: 2400,
    attenuation: 0.78,
  };
}

function buildDeskCluster(
  prefix: string,
  originX: number,
  originY: number,
  cols: number,
): { items: FurnitureItem[]; seats: SeatPoint[] } {
  const items: FurnitureItem[] = [];
  const seats: SeatPoint[] = [];
  const deskW = 114;
  const deskH = 56;
  const gapX = 10;
  const gapY = 8;

  for (let c = 0; c < cols; c++) {
    const x = originX + c * (deskW + gapX);
    // North row facing south
    items.push({
      id: `${prefix}_dn_${c}`,
      kind: 'desk',
      x,
      y: originY,
      w: deskW,
      h: deskH,
      rotation: 0,
      color: '#DFC7A7',
      accent: '#C7A983',
      solid: true,
    });
    seats.push({
      id: `${prefix}_sn_${c}`,
      x: x + deskW / 2,
      y: originY - 24,
      facing: Math.PI / 2,
      color: '#46423D',
      style: 'office',
    });

    // South row facing north
    const sy = originY + deskH + gapY;
    items.push({
      id: `${prefix}_ds_${c}`,
      kind: 'desk',
      x,
      y: sy,
      w: deskW,
      h: deskH,
      rotation: Math.PI,
      color: '#DFC7A7',
      accent: '#C7A983',
      solid: true,
    });
    seats.push({
      id: `${prefix}_ss_${c}`,
      x: x + deskW / 2,
      y: sy + deskH + 24,
      facing: -Math.PI / 2,
      color: '#46423D',
      style: 'office',
    });
  }

  return { items, seats };
}

const leftCluster = buildDeskCluster('lc', 164, 598, 3);
const rightCluster = buildDeskCluster('rc', 1356, 598, 3);

// Radial seats around round workshop table in Cedar room
const cedarCenter = { x: 1690, y: 248 };
const cedarSeats: SeatPoint[] = Array.from({ length: 6 }, (_, i) => {
  const angle = (i * Math.PI * 2) / 6 - Math.PI / 6;
  return {
    id: `cedar_seat_${i}`,
    x: Math.round(cedarCenter.x + Math.cos(angle) * 106),
    y: Math.round(cedarCenter.y + Math.sin(angle) * 106),
    facing: angle + Math.PI,
    color: '#3B6E8C',
    style: 'office',
  };
});

// Cypress boardroom seats (4 north + 4 south)
const cypressSeats: SeatPoint[] = [
  ...Array.from({ length: 4 }, (_, i) => ({
    id: `cypress_n_${i}`,
    x: 205 + i * 74,
    y: 158,
    facing: Math.PI / 2,
    color: '#4A7C59',
    style: 'office' as const,
  })),
  ...Array.from({ length: 4 }, (_, i) => ({
    id: `cypress_s_${i}`,
    x: 205 + i * 74,
    y: 342,
    facing: -Math.PI / 2,
    color: '#4A7C59',
    style: 'office' as const,
  })),
];

export const studioMap: MapDefinition = {
  id: 'studio',
  nameFa: 'استودیوی مدرن',
  nameEn: 'Modern Studio',
  width: 2048,
  height: 1344,
  background: '#E7E0D5',
  outerBounds: { x: 64, y: 64, w: 1920, h: 1216 },
  defaultSpawn: { x: 1012, y: 556 },
  spawnJitter: 55,

  floors: [
    // Main open-floor warm oak hardwood
    {
      x: 64,
      y: 64,
      w: 1920,
      h: 1216,
      surface: 'oak',
      color: '#F1E6D6',
      accentColor: '#E5D6C0',
    },
    // Cypress boardroom sage carpet
    {
      x: 64,
      y: 64,
      w: 560,
      h: 384,
      surface: 'carpet',
      color: '#E3EBE4',
      accentColor: '#D3E0D5',
    },
    // Focus Booth 1 warm sand carpet
    {
      x: 624,
      y: 64,
      w: 240,
      h: 272,
      surface: 'carpet',
      color: '#EFE7DA',
      accentColor: '#E3D7C4',
    },
    // Focus Booth 2 cool mist carpet
    {
      x: 864,
      y: 64,
      w: 240,
      h: 272,
      surface: 'carpet',
      color: '#E6ECEF',
      accentColor: '#D7E1E6',
    },
    // North library alcove terrazzo
    {
      x: 1104,
      y: 64,
      w: 272,
      h: 272,
      surface: 'terrazzo',
      color: '#F4F0E8',
      accentColor: '#DDD4C6',
    },
    // Cedar workshop room dusty slate carpet
    {
      x: 1376,
      y: 64,
      w: 608,
      h: 384,
      surface: 'carpet',
      color: '#E2E9EF',
      accentColor: '#D2DCE6',
    },
    // Espresso bar terracotta-cream checkered tile
    {
      x: 64,
      y: 880,
      w: 576,
      h: 400,
      surface: 'cafe_tile',
      color: '#F6EDE1',
      accentColor: '#E9D6C2',
    },
    // Sunlit central atrium travertine stone
    {
      x: 640,
      y: 880,
      w: 720,
      h: 400,
      surface: 'stone',
      color: '#EFECE5',
      accentColor: '#DFD9CE',
    },
    // Town Hall zone subtle slate terrazzo
    {
      x: 1360,
      y: 880,
      w: 624,
      h: 400,
      surface: 'terrazzo',
      color: '#EEE7DC',
      accentColor: '#DED4C5',
    },
    // Raised stage timber platform
    {
      x: 1712,
      y: 940,
      w: 230,
      h: 280,
      surface: 'stage_wood',
      color: '#D5A97E',
      accentColor: '#C19061',
      rounded: 18,
    },
  ],

  zones: [
    {
      id: 'cypress-room',
      nameFa: 'اتاق جلسه سرو',
      nameEn: 'Cypress Boardroom',
      kind: 'private',
      x: 72,
      y: 72,
      w: 544,
      h: 368,
      color: 'rgba(74, 124, 89, 0.06)',
      borderColor: 'rgba(74, 124, 89, 0.42)',
      labelPos: { x: 344, y: 102 },
    },
    {
      id: 'booth-1',
      nameFa: 'غرفه تماس ۱',
      nameEn: 'Phone Booth 1',
      kind: 'private',
      x: 632,
      y: 72,
      w: 224,
      h: 256,
      color: 'rgba(196, 139, 63, 0.06)',
      borderColor: 'rgba(196, 139, 63, 0.42)',
      labelPos: { x: 744, y: 100 },
    },
    {
      id: 'booth-2',
      nameFa: 'غرفه تماس ۲',
      nameEn: 'Phone Booth 2',
      kind: 'private',
      x: 872,
      y: 72,
      w: 224,
      h: 256,
      color: 'rgba(46, 139, 122, 0.06)',
      borderColor: 'rgba(46, 139, 122, 0.42)',
      labelPos: { x: 984, y: 100 },
    },
    {
      id: 'cedar-room',
      nameFa: 'اتاق جلسه ارس',
      nameEn: 'Cedar Workshop',
      kind: 'private',
      x: 1384,
      y: 72,
      w: 592,
      h: 368,
      color: 'rgba(59, 110, 140, 0.06)',
      borderColor: 'rgba(59, 110, 140, 0.42)',
      labelPos: { x: 1680, y: 102 },
    },
    {
      id: 'cafe-table-1',
      nameFa: 'میز کافه ۱',
      nameEn: 'Café Table 1',
      kind: 'private',
      x: 278,
      y: 974,
      w: 168,
      h: 168,
      color: 'rgba(217, 119, 87, 0.08)',
      borderColor: 'rgba(217, 119, 87, 0.48)',
      labelPos: { x: 362, y: 1126 },
      rounded: 84,
    },
    {
      id: 'cafe-table-2',
      nameFa: 'میز کافه ۲',
      nameEn: 'Café Table 2',
      kind: 'private',
      x: 458,
      y: 1084,
      w: 164,
      h: 164,
      color: 'rgba(217, 119, 87, 0.08)',
      borderColor: 'rgba(217, 119, 87, 0.48)',
      labelPos: { x: 540, y: 1232 },
      rounded: 82,
    },
    {
      id: 'townhall-stage',
      nameFa: 'صحنه ارائه',
      nameEn: 'Town Hall Stage',
      kind: 'stage',
      x: 1712,
      y: 940,
      w: 230,
      h: 280,
      color: 'rgba(217, 119, 87, 0.10)',
      borderColor: 'rgba(184, 84, 48, 0.58)',
      labelPos: { x: 1827, y: 972 },
      rounded: 18,
    },
  ],

  walls: [
    // Outer perimeter walls
    solidWall('outer_n', 64, 64, 1984, 64, 18),
    solidWall('outer_s', 64, 1280, 1984, 1280, 18),
    solidWall('outer_w', 64, 64, 64, 1280, 18),
    solidWall('outer_e', 1984, 64, 1984, 1280, 18),

    // Cypress Boardroom walls (door on bottom x: 432..540)
    solidWall('cypress_e', 624, 64, 624, 448, 12),
    glassWall('cypress_s1', 64, 448, 432, 448, 10),
    glassWall('cypress_s2', 540, 448, 624, 448, 10),

    // Focus Booth 1 (door on bottom x: 696..792)
    solidWall('booth1_e', 864, 64, 864, 336, 12),
    glassWall('booth1_s1', 624, 336, 696, 336, 10),
    glassWall('booth1_s2', 792, 336, 864, 336, 10),

    // Focus Booth 2 (door on bottom x: 936..1032)
    solidWall('booth2_e', 1104, 64, 1104, 336, 12),
    glassWall('booth2_s1', 864, 336, 936, 336, 10),
    glassWall('booth2_s2', 1032, 336, 1104, 336, 10),

    // Cedar Workshop Room (door on bottom x: 1472..1584)
    solidWall('cedar_w', 1376, 64, 1376, 448, 12),
    glassWall('cedar_s1', 1376, 448, 1472, 448, 10),
    glassWall('cedar_s2', 1584, 448, 1984, 448, 10),

    // Central Acoustic Partition Wall — ideal for walking around to test real wall occlusion!
    solidWall('acoustic_divider_center', 816, 512, 816, 796, 20),

    // Secondary open-floor slat glass baffle on the east side
    glassWall('baffle_east', 1244, 540, 1244, 756, 10),

    // Espresso bar cozy partition (wide opening on right x: 350..640)
    halfWall('cafe_n', 64, 880, 340, 880, 12),

    // Town hall subtle side divider (wide opening y: 940..1280)
    halfWall('townhall_n', 1660, 880, 1984, 880, 10),
  ],

  furniture: [
    // Soft woven rugs (non-solid)
    { id: 'rug_hub', kind: 'rug', x: 904, y: 496, w: 264, h: 276, color: '#E8DAC6', accent: '#D8C4AA', solid: false },
    { id: 'rug_atrium', kind: 'rug', x: 740, y: 960, w: 520, h: 220, color: '#E3DDD1', accent: '#CFC6B6', solid: false },
    { id: 'rug_cypress', kind: 'rug', x: 140, y: 144, w: 368, h: 212, color: '#CAD9CC', accent: '#B4C9B7', solid: false },
    { id: 'rug_cedar', kind: 'rug', x: 1528, y: 122, w: 324, h: 256, color: '#C9D6E2', accent: '#B3C4D4', solid: false },

    // Cypress Boardroom furniture
    { id: 'cypress_table', kind: 'rect_table', x: 170, y: 194, w: 300, h: 112, color: '#B98C62', accent: '#9B7048', solid: true },
    { id: 'cypress_screen', kind: 'screen', x: 80, y: 186, w: 12, h: 128, color: '#272422', accent: '#5A7F68', solid: true },
    { id: 'cypress_plant1', kind: 'plant', x: 110, y: 112, w: 42, h: 42, color: '#4B7D55', solid: true },
    { id: 'cypress_plant2', kind: 'plant', x: 110, y: 396, w: 38, h: 38, color: '#588B61', solid: true },

    // Booth 1 furniture
    { id: 'booth1_desk', kind: 'desk', x: 678, y: 126, w: 132, h: 48, color: '#D8BC98', accent: '#BE9F78', solid: true },
    { id: 'booth1_plant', kind: 'plant', x: 828, y: 112, w: 30, h: 30, color: '#56855E', solid: true },

    // Booth 2 furniture
    { id: 'booth2_desk', kind: 'desk', x: 918, y: 126, w: 132, h: 48, color: '#D8BC98', accent: '#BE9F78', solid: true },
    { id: 'booth2_plant', kind: 'plant', x: 1068, y: 112, w: 30, h: 30, color: '#4A7C59', solid: true },

    // North library alcove
    { id: 'lib_shelf1', kind: 'bookshelf', x: 1138, y: 80, w: 96, h: 30, color: '#8F6A49', accent: '#D97757', solid: true },
    { id: 'lib_shelf2', kind: 'bookshelf', x: 1248, y: 80, w: 96, h: 30, color: '#8F6A49', accent: '#3B6E8C', solid: true },
    { id: 'lib_sofa', kind: 'sofa', x: 1172, y: 168, w: 136, h: 52, rotation: 0, color: '#C48B3F', accent: '#A87430', solid: true },
    { id: 'lib_plant', kind: 'plant', x: 1142, y: 274, w: 36, h: 36, color: '#4A7C59', solid: true },

    // Cedar Workshop Room furniture
    { id: 'cedar_table', kind: 'round_table', x: 1690, y: 248, w: 148, h: 148, color: '#C49A6C', accent: '#A57C50', solid: true },
    { id: 'cedar_board', kind: 'screen', x: 1606, y: 78, w: 168, h: 10, color: '#F7F5F0', accent: '#3B6E8C', solid: true },
    { id: 'cedar_plant1', kind: 'plant', x: 1934, y: 114, w: 42, h: 42, color: '#4B7D55', solid: true },
    { id: 'cedar_plant2', kind: 'plant', x: 1934, y: 394, w: 40, h: 40, color: '#3F6F4C', solid: true },

    // Desk clusters in Open Floor
    ...leftCluster.items,
    ...rightCluster.items,

    // Accent plants framing the central acoustic partition wall
    { id: 'plant_div_n', kind: 'plant', x: 816, y: 484, w: 38, h: 38, color: '#4B7D55', solid: true },
    { id: 'plant_div_s', kind: 'plant', x: 816, y: 822, w: 38, h: 38, color: '#588B61', solid: true },
    { id: 'plant_w_mid', kind: 'plant', x: 106, y: 658, w: 40, h: 40, color: '#4B7D55', solid: true },
    { id: 'plant_e_mid', kind: 'plant', x: 1926, y: 658, w: 44, h: 44, color: '#4B7D55', solid: true },

    // Hub standing coffee table (small, plenty of space around)
    { id: 'hub_table', kind: 'round_table', x: 1036, y: 668, w: 68, h: 68, color: '#C9B296', accent: '#AD9476', solid: true },

    // Espresso Bar counter & vinyl station
    { id: 'cafe_counter', kind: 'counter', x: 96, y: 970, w: 72, h: 254, color: '#7D5A44', accent: '#E8DCCB', solid: true },
    { id: 'cafe_vinyl', kind: 'vinyl', x: 214, y: 904, w: 60, h: 40, color: '#5E4332', accent: '#1E1B18', solid: true },
    { id: 'cafe_t1', kind: 'round_table', x: 362, y: 1058, w: 68, h: 68, color: '#CE9F72', accent: '#B07F52', solid: true },
    { id: 'cafe_t2', kind: 'round_table', x: 540, y: 1166, w: 68, h: 68, color: '#CE9F72', accent: '#B07F52', solid: true },
    { id: 'cafe_plant', kind: 'plant', x: 120, y: 922, w: 38, h: 38, color: '#4C7E56', solid: true },

    // Sunlit Atrium Courtyard
    { id: 'atrium_fountain', kind: 'fountain', x: 1000, y: 1070, w: 104, h: 104, color: '#7EB3B8', accent: '#C6DDD9', solid: true },
    { id: 'atrium_sofa_w', kind: 'sofa', x: 709, y: 1045, w: 140, h: 54, rotation: -Math.PI / 2, color: '#D97757', accent: '#B95D40', solid: true },
    { id: 'atrium_sofa_e', kind: 'sofa', x: 1153, y: 1045, w: 140, h: 54, rotation: Math.PI / 2, color: '#587A68', accent: '#426050', solid: true },
    { id: 'atrium_planter_w', kind: 'planter', x: 668, y: 892, w: 110, h: 30, color: '#8A6F55', accent: '#4B7D55', solid: true },
    { id: 'atrium_planter_e', kind: 'planter', x: 1222, y: 892, w: 110, h: 30, color: '#8A6F55', accent: '#4B7D55', solid: true },
    { id: 'atrium_plant_sw', kind: 'plant', x: 706, y: 1228, w: 46, h: 46, color: '#3F6F4C', solid: true },
    { id: 'atrium_plant_se', kind: 'plant', x: 1296, y: 1228, w: 46, h: 46, color: '#4B7D55', solid: true },
    { id: 'lamp_atrium_w', kind: 'lamp', x: 760, y: 956, w: 28, h: 28, color: '#C8A464', accent: '#FFF1CC', solid: true },
    { id: 'lamp_atrium_e', kind: 'lamp', x: 1242, y: 956, w: 28, h: 28, color: '#C8A464', accent: '#FFF1CC', solid: true },
    { id: 'lamp_lib', kind: 'lamp', x: 1334, y: 184, w: 28, h: 28, color: '#C8A464', accent: '#FFF1CC', solid: true },
    { id: 'lamp_cafe', kind: 'lamp', x: 108, y: 1244, w: 28, h: 28, color: '#B97848', accent: '#FFE8B8', solid: true },

    // Town Hall Stage & Audience
    { id: 'stage_podium', kind: 'podium', x: 1742, y: 1054, w: 34, h: 52, color: '#5E422E', accent: '#E8D5BC', solid: true },
    { id: 'stage_plant_n', kind: 'plant', x: 1916, y: 970, w: 34, h: 34, color: '#4B7D55', solid: true },
    { id: 'stage_plant_s', kind: 'plant', x: 1916, y: 1188, w: 34, h: 34, color: '#4B7D55', solid: true },
    { id: 'th_pouf_1', kind: 'pouf', x: 1584, y: 992, w: 38, h: 38, color: '#D97757', solid: false },
    { id: 'th_pouf_2', kind: 'pouf', x: 1584, y: 1078, w: 38, h: 38, color: '#C48B3F', solid: false },
    { id: 'th_pouf_3', kind: 'pouf', x: 1584, y: 1164, w: 38, h: 38, color: '#4A7C59', solid: false },
    { id: 'th_pouf_4', kind: 'pouf', x: 1476, y: 1030, w: 42, h: 42, color: '#3B6E8C', solid: false },
    { id: 'th_pouf_5', kind: 'pouf', x: 1476, y: 1128, w: 42, h: 42, color: '#7A5C8E', solid: false },
  ],

  seats: [
    ...cypressSeats,
    ...cedarSeats,
    ...leftCluster.seats,
    ...rightCluster.seats,
    // Booth seats
    { id: 'booth1_s1', x: 744, y: 204, facing: -Math.PI / 2, color: '#C48B3F', style: 'office' },
    { id: 'booth2_s1', x: 984, y: 204, facing: -Math.PI / 2, color: '#2E8B7A', style: 'office' },
    // Library sofa seats
    { id: 'lib_s1', x: 1212, y: 194, facing: Math.PI / 2, style: 'lounge' },
    { id: 'lib_s2', x: 1268, y: 194, facing: Math.PI / 2, style: 'lounge' },
    // Café counter stools
    { id: 'cafe_bar_1', x: 196, y: 1020, facing: Math.PI, color: '#9F6D4F', style: 'stool' },
    { id: 'cafe_bar_2', x: 196, y: 1084, facing: Math.PI, color: '#9F6D4F', style: 'stool' },
    { id: 'cafe_bar_3', x: 196, y: 1148, facing: Math.PI, color: '#9F6D4F', style: 'stool' },
    // Café table 1 seats
    { id: 'ct1_s1', x: 312, y: 1058, facing: 0, color: '#B76246', style: 'wood' },
    { id: 'ct1_s2', x: 412, y: 1058, facing: Math.PI, color: '#B76246', style: 'wood' },
    { id: 'ct1_s3', x: 362, y: 1008, facing: Math.PI / 2, color: '#B76246', style: 'wood' },
    // Café table 2 seats
    { id: 'ct2_s1', x: 490, y: 1166, facing: 0, color: '#B76246', style: 'wood' },
    { id: 'ct2_s2', x: 590, y: 1166, facing: Math.PI, color: '#B76246', style: 'wood' },
    { id: 'ct2_s3', x: 540, y: 1116, facing: Math.PI / 2, color: '#B76246', style: 'wood' },
    // Atrium sofas
    { id: 'at_sw_1', x: 779, y: 1044, facing: 0, style: 'lounge' },
    { id: 'at_sw_2', x: 779, y: 1102, facing: 0, style: 'lounge' },
    { id: 'at_se_1', x: 1223, y: 1044, facing: Math.PI, style: 'lounge' },
    { id: 'at_se_2', x: 1223, y: 1102, facing: Math.PI, style: 'lounge' },
    // Town hall pouf seats
    { id: 'th_s1', x: 1584, y: 992, facing: 0, style: 'cushion' },
    { id: 'th_s2', x: 1584, y: 1078, facing: 0, style: 'cushion' },
    { id: 'th_s3', x: 1584, y: 1164, facing: 0, style: 'cushion' },
    { id: 'th_s4', x: 1476, y: 1030, facing: 0, style: 'cushion' },
    { id: 'th_s5', x: 1476, y: 1128, facing: 0, style: 'cushion' },
  ],

  windows: [
    { x: 140, y: 64, w: 380, h: 120, side: 'north' },
    { x: 1480, y: 64, w: 410, h: 120, side: 'north' },
    { x: 700, y: 1280, w: 600, h: 210, side: 'south' },
    { x: 180, y: 1280, w: 340, h: 160, side: 'south' },
    { x: 1460, y: 1280, w: 360, h: 160, side: 'south' },
  ],

  demoSources: [
    {
      id: 'demo-ali',
      kind: 'bot_voice_a',
      nameFa: 'علی (تست دیوار)',
      nameEn: 'Ali (Wall test)',
      roleFa: 'پشت دیوار صوتی وسط',
      roleEn: 'Near acoustic wall',
      x: 706,
      y: 660,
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
      nameFa: 'سارا (اتاق خصوصی)',
      nameEn: 'Sara (Private room)',
      roleFa: 'داخل اتاق جلسه سرو',
      roleEn: 'Inside Cypress room',
      x: 353,
      y: 342,
      color: '#4A7C59',
      emoji: '🌿',
      isPerson: true,
      facing: -Math.PI / 2,
      zoneId: 'cypress-room',
      maxDistance: 500,
    },
    {
      id: 'demo-vinyl',
      kind: 'vinyl',
      nameFa: 'گرامافون کافه',
      nameEn: 'Café Lo-Fi Vinyl',
      roleFa: 'موسیقی ملایم اسپرسو بار',
      roleEn: 'Warm Rhodes chords',
      x: 244,
      y: 924,
      color: '#D97757',
      emoji: '🎵',
      isPerson: false,
      zoneId: null,
      maxDistance: 560,
    },
    {
      id: 'demo-fountain',
      kind: 'fountain',
      nameFa: 'چشمه حیاط',
      nameEn: 'Atrium Fountain',
      roleFa: 'صدای ملایم آب',
      roleEn: 'Ambient courtyard water',
      x: 1000,
      y: 1070,
      color: '#2E8B7A',
      emoji: '💧',
      isPerson: false,
      zoneId: null,
      maxDistance: 460,
    },
  ],

  hints: [
    { x: 342, y: 526, textFa: 'میزهای کار غربی', textEn: 'West Workstations' },
    { x: 1538, y: 526, textFa: 'میزهای کار شرقی', textEn: 'East Workstations' },
    { x: 816, y: 856, textFa: 'دیوار آکوستیک (تست خفگی صدا)', textEn: 'Acoustic Wall' },
    { x: 256, y: 1246, textFa: 'کافه و اسپرسو بار', textEn: 'Espresso Lounge' },
    { x: 1000, y: 1236, textFa: 'نشیمن و باغچه مرکزی', textEn: 'Sunlit Atrium' },
    { x: 1546, y: 926, textFa: 'تالار ارائه', textEn: 'Town Hall' },
    { x: 1240, y: 298, textFa: 'کتابخانه', textEn: 'Reading Nook' },
  ],
};
