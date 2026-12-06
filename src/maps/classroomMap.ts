import type { FurnitureItem, MapDefinition, SeatPoint } from './types';

/**
 * Exact 5.0 m × 3.0 m classroom matching the user's hand-drawn sketch:
 *  - Scale: pxPerMeter = 200 (1 m = 200 px, 1 cm = 2 px)
 *  - Clear interior length (West → East): x = 524 .. 1524  -> 1000 px = EXACT 5.00 m
 *  - Clear interior width  (North → South): y = 340 .. 940 ->  600 px = EXACT 3.00 m
 *    (walls centered at x=516, x=1532, y=332, y=948 with thickness=16)
 *  - Student floor section (left 75%): x = 524 .. 1274     ->  750 px = 3.75 m × 3.00 m
 *  - Raised small step-up section (right 25%): x = 1274 .. 1524 -> 250 px = 1.25 m × 3.00 m
 *  - North wall: 2 protruding framed glass windows looking out onto sunlit trees & grass
 *    - Window 1: x = 604 .. 796 (0.96 m wide), Window 2: x = 916 .. 1116 (1.00 m wide)
 *  - West wall: 7 student desks stacked top-to-bottom + 1 desk beside the top-left under Window 1
 *    (rotated +PI/2 so students sit on the west side facing East toward the board)
 *  - Upper-right on the raised step: curved D-front teacher desk & chair facing West toward students
 *  - East wall (middle-to-lower): chalkboard / whiteboard (1.35 m wide) facing West
 *  - South wall (just left of the step line x=1274): inward-opening class door (0.75 m wide)
 */
function buildStudentDesks(): { furniture: FurnitureItem[]; seats: SeatPoint[] } {
  // 7 rows spanning y = 340..940 (600 px = 3.00 m clear interior width; 54px top/bottom aisle entries)
  const rowCenters = [421, 494, 567, 640, 713, 786, 859];
  const deskW = 54; // 0.27 m vertical span after +PI/2 rotation
  const deskH = 48; // 0.24 m horizontal depth after +PI/2 rotation

  const col1CenterX = 620; // west face 596 -> 72 px clear behind-desk lane to inner wall 524
  const col2CenterX = 762; // right beside top-left desk, centered under Window 1 (x=604..796)

  const furniture: FurnitureItem[] = [];
  const seats: SeatPoint[] = [];

  const addDesk = (id: string, cx: number, cy: number) => {
    furniture.push({
      id: `sdesk_${id}`,
      kind: 'single_desk',
      x: cx - deskW / 2,
      y: cy - deskH / 2,
      w: deskW,
      h: deskH,
      rotation: Math.PI / 2,
      color: '#D8B68A',
      accent: '#5C646D',
      solid: true,
    });
    // Seat on the west side (-x), facing East (0 rad) toward the board
    seats.push({
      id: `sseat_${id}`,
      x: cx - (deskH / 2 + 24),
      y: cy,
      facing: 0,
      color: '#A97F56',
      style: 'wood',
    });
  };

  // 7 student desks lined down the left (West) wall
  rowCenters.forEach((cy, idx) => {
    addDesk(`w${idx + 1}`, col1CenterX, cy);
  });

  // 1 student desk beside the top-left desk, directly under Window 1
  addDesk('top2', col2CenterX, rowCenters[0]);

  return { furniture, seats };
}

const studentDesks = buildStudentDesks();

export const classroomMap: MapDefinition = {
  id: 'classroom',
  nameFa: 'کلاس مدرسه (۵×۳ متر)',
  nameEn: 'School Classroom (5×3m)',
  lighting: 'day',
  pxPerMeter: 200,
  width: 2048,
  height: 1344,
  background: '#D9E1CB',
  outerBounds: { x: 64, y: 64, w: 1920, h: 1216 },
  defaultSpawn: { x: 960, y: 640 },
  spawnJitter: 28,

  floors: [
    // Base outdoor campus lawn visible outside both north windows and around the building
    {
      id: 'fl_base',
      x: 64,
      y: 64,
      w: 1920,
      h: 1216,
      surface: 'grass',
      color: '#D6E2C3',
      accentColor: '#C2D1AA',
    },
    // Sunlit stone walkway running outside the north windows
    {
      id: 'fl_north_walk',
      x: 472,
      y: 192,
      w: 1104,
      h: 116,
      surface: 'stone',
      color: '#E7E0D3',
      accentColor: '#D6CEBF',
      rounded: 12,
    },
    // South school hallway / corridor outside the class door (5.0 m × 1.62 m)
    {
      id: 'fl_corridor',
      x: 516,
      y: 948,
      w: 1016,
      h: 332,
      surface: 'stone',
      color: '#E8E2D7',
      accentColor: '#D5CEC0',
    },
    // East recess basketball pad
    {
      id: 'fl_court',
      x: 1608,
      y: 688,
      w: 332,
      h: 344,
      surface: 'stone',
      color: '#DFD6C7',
      accentColor: '#C9BEA9',
      rounded: 14,
    },
    // Court key accent paint
    {
      id: 'fl_court_key',
      x: 1784,
      y: 786,
      w: 156,
      h: 148,
      surface: 'carpet',
      color: '#D98E6C',
      accentColor: '#C67B5A',
      rounded: 8,
    },
    // East courtyard private group gazebo deck
    {
      id: 'fl_yard_deck',
      x: 1612,
      y: 128,
      w: 320,
      h: 224,
      surface: 'oak',
      color: '#E6D5BC',
      accentColor: '#D5BF9E',
      rounded: 16,
    },
    // Main classroom clear interior floor: EXACT 1000 × 600 px = 5.00 m × 3.00 m
    {
      id: 'fl_class_main',
      x: 524,
      y: 340,
      w: 1000,
      h: 600,
      surface: 'terrazzo',
      color: '#F5F1E8',
      accentColor: '#E1D8C9',
    },
    // Raised small step-up teacher section along the entire East side: 250 × 600 px = 1.25 m × 3.00 m
    {
      id: 'fl_teacher_step',
      x: 1274,
      y: 340,
      w: 250,
      h: 600,
      surface: 'stage_wood',
      color: '#DFC39F',
      accentColor: '#C7A67D',
      rounded: 2,
    },
  ],

  zones: [
    {
      id: 'zone_board',
      nameFa: 'سکوی معلم (۱.۲۵ متر)',
      nameEn: 'Teacher Step (1.25m)',
      kind: 'stage',
      x: 1274,
      y: 340,
      w: 250,
      h: 600,
      color: 'rgba(217, 119, 87, 0.08)',
      borderColor: 'rgba(148, 86, 48, 0.62)',
      labelPos: { x: 1399, y: 906 },
      rounded: 2,
    },
    {
      id: 'zone_yard_group',
      nameFa: 'آلاچیق گفتگوی حیاط',
      nameEn: 'Courtyard Study Nook',
      kind: 'private',
      x: 1612,
      y: 128,
      w: 320,
      h: 224,
      color: 'rgba(59, 110, 140, 0.09)',
      borderColor: 'rgba(59, 110, 140, 0.52)',
      labelPos: { x: 1772, y: 158 },
      rounded: 16,
    },
  ],

  walls: [
    // Campus outer perimeter hedges/walls
    { id: 'outer_n', x1: 64, y1: 64, x2: 1984, y2: 64, thickness: 18, material: 'hedge', occlusionHz: 780, attenuation: 0.42 },
    { id: 'outer_s', x1: 64, y1: 1280, x2: 1984, y2: 1280, thickness: 18, material: 'solid', occlusionHz: 520, attenuation: 0.34 },
    { id: 'outer_w', x1: 64, y1: 64, x2: 64, y2: 1280, thickness: 18, material: 'hedge', occlusionHz: 780, attenuation: 0.42 },
    { id: 'outer_e', x1: 1984, y1: 64, x2: 1984, y2: 1280, thickness: 18, material: 'hedge', occlusionHz: 780, attenuation: 0.42 },

    // Classroom WEST wall (inner face x = 524)
    { id: 'cls_wall_w', x1: 516, y1: 332, x2: 516, y2: 948, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },

    // Classroom EAST wall — board wall (inner face x = 1524 -> 1524 - 524 = 1000 px = 5.00 m!)
    { id: 'cls_wall_e', x1: 1532, y1: 332, x2: 1532, y2: 948, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },

    // Classroom NORTH wall (inner face y = 340) with TWO framed glass windows
    { id: 'cls_wall_n1', x1: 516, y1: 332, x2: 604, y2: 332, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },
    { id: 'win_north_1', x1: 604, y1: 332, x2: 796, y2: 332, thickness: 16, material: 'glass', occlusionHz: 1150, attenuation: 0.52 },
    { id: 'cls_wall_n2', x1: 796, y1: 332, x2: 916, y2: 332, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },
    { id: 'win_north_2', x1: 916, y1: 332, x2: 1116, y2: 332, thickness: 16, material: 'glass', occlusionHz: 1150, attenuation: 0.52 },
    { id: 'cls_wall_n3', x1: 1116, y1: 332, x2: 1532, y2: 332, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },

    // Classroom SOUTH wall (inner face y = 940 -> 940 - 340 = 600 px = 3.00 m!)
    // Class door opening: x = 1094..1244 (150 px = 0.75 m wide, just left of step line x = 1274)
    { id: 'cls_wall_s1', x1: 516, y1: 948, x2: 1094, y2: 948, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },
    { id: 'cls_wall_s2', x1: 1244, y1: 948, x2: 1532, y2: 948, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },

    // South hallway west & east walls (with east exit doorway y = 1036..1186 -> 0.75 m wide)
    { id: 'cls_wall_hw', x1: 516, y1: 948, x2: 516, y2: 1280, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },
    { id: 'cls_wall_he1', x1: 1532, y1: 948, x2: 1532, y2: 1036, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },
    { id: 'cls_wall_he2', x1: 1532, y1: 1186, x2: 1532, y2: 1280, thickness: 16, material: 'solid', occlusionHz: 520, attenuation: 0.34 },
  ],

  furniture: [
    // --- Main Classroom (5.0 m × 3.0 m) ---
    // Board on the East wall (1.35 m wide, middle-to-lower, facing West toward students)
    {
      id: 'cls_board',
      kind: 'chalkboard',
      x: 1514 - 135,
      y: 696 - 8,
      w: 270,
      h: 16,
      rotation: Math.PI / 2,
      color: '#264E3B',
      accent: '#B88D61',
      solid: true,
    },
    // Curved D-front teacher desk in upper-right along the step-up edge (0.78 m × 0.38 m), facing West
    {
      id: 'cls_teacher_desk',
      kind: 'teacher_desk',
      x: 1344 - 78,
      y: 468 - 38,
      w: 156,
      h: 76,
      rotation: Math.PI / 2,
      color: '#9C714A',
      accent: '#3B7EA1',
      solid: true,
    },
    // Class door (South wall, 0.75 m wide, just left of step line x=1274, opens inward North)
    {
      id: 'door_class',
      kind: 'doorway',
      x: 1094,
      y: 938,
      w: 150,
      h: 20,
      color: '#8A6340',
      solid: false,
    },
    // Compact corner trash bin & south wall noticeboard
    {
      id: 'cls_trash',
      kind: 'trash_bin',
      x: 1054,
      y: 906,
      w: 36,
      h: 36,
      color: '#4E6B82',
      accent: '#2D3A45',
      solid: true,
    },
    {
      id: 'cls_noticeboard',
      kind: 'noticeboard',
      x: 780,
      y: 924,
      w: 150,
      h: 12,
      rotation: Math.PI,
      color: '#C69D72',
      accent: '#8D6740',
      solid: false,
    },
    // 7 student desks down the West wall + 1 top desk directly beneath Window 1
    ...studentDesks.furniture,

    // --- South hallway outside class door ---
    {
      id: 'hall_locker_1',
      kind: 'locker',
      x: 564,
      y: 1218,
      w: 144,
      h: 44,
      rotation: Math.PI,
      color: '#48657C',
      accent: '#CBD4DC',
      solid: true,
    },
    {
      id: 'hall_locker_2',
      kind: 'locker',
      x: 716,
      y: 1218,
      w: 144,
      h: 44,
      rotation: Math.PI,
      color: '#48657C',
      accent: '#CBD4DC',
      solid: true,
    },
    {
      id: 'hall_locker_3',
      kind: 'locker',
      x: 868,
      y: 1218,
      w: 144,
      h: 44,
      rotation: Math.PI,
      color: '#48657C',
      accent: '#CBD4DC',
      solid: true,
    },
    {
      id: 'hall_cooler',
      kind: 'water_cooler',
      x: 1072,
      y: 1232,
      w: 52,
      h: 52,
      color: '#F2F4F6',
      accent: '#62B6DC',
      solid: true,
    },
    {
      id: 'hall_trash',
      kind: 'trash_bin',
      x: 1132,
      y: 1236,
      w: 36,
      h: 36,
      color: '#4E6B82',
      accent: '#2D3A45',
      solid: true,
    },
    {
      id: 'hall_bench',
      kind: 'bench',
      x: 1276,
      y: 1218,
      w: 168,
      h: 42,
      color: '#B88D61',
      solid: true,
    },
    {
      id: 'door_yard_exit',
      kind: 'doorway',
      x: 1532 - 75,
      y: 1111 - 10,
      w: 150,
      h: 20,
      rotation: Math.PI / 2,
      color: '#8A6340',
      solid: false,
    },

    // --- Outdoor schoolyard greenery visible through the 2 North windows ---
    { id: 'tree_nw1', kind: 'tree', x: 256, y: 240, w: 128, h: 128, color: '#5A8B50', solid: true },
    { id: 'tree_n1', kind: 'tree', x: 690, y: 128, w: 92, h: 92, color: '#619356', solid: true },
    { id: 'tree_n2', kind: 'tree', x: 1020, y: 124, w: 98, h: 98, color: '#528048', solid: true },
    { id: 'tree_n3', kind: 'tree', x: 1360, y: 128, w: 92, h: 92, color: '#659659', solid: true },
    { id: 'tree_w1', kind: 'tree', x: 230, y: 640, w: 132, h: 132, color: '#4F7C47', solid: true },
    { id: 'tree_sw1', kind: 'tree', x: 248, y: 1040, w: 124, h: 124, color: '#5D8E52', solid: true },
    { id: 'plant_win1', kind: 'plant', x: 856, y: 138, w: 52, h: 52, color: '#649257', solid: false },
    { id: 'plant_win2', kind: 'plant', x: 1196, y: 138, w: 52, h: 52, color: '#649257', solid: false },

    // --- East recess courtyard ---
    {
      id: 'yard_umbrella_table',
      kind: 'umbrella_table',
      x: 1772,
      y: 240,
      w: 110,
      h: 110,
      color: '#C79B6E',
      accent: '#D97757',
      solid: true,
    },
    {
      id: 'yard_fountain',
      kind: 'fountain',
      x: 1772,
      y: 516,
      w: 116,
      h: 116,
      color: '#DBD3C5',
      accent: '#7EC4D6',
      solid: true,
    },
    {
      id: 'yard_hoop',
      kind: 'basketball_hoop',
      x: 1872,
      y: 828,
      w: 84,
      h: 84,
      rotation: Math.PI / 2,
      color: '#3E4348',
      accent: '#E0642E',
      solid: true,
    },
    { id: 'tree_se', kind: 'tree', x: 1872, y: 1152, w: 112, h: 112, color: '#56854C', solid: true },
  ],

  seats: [
    // Teacher chair behind the curved teacher desk (facing West toward students)
    {
      id: 'seat_teacher',
      x: 1432,
      y: 468,
      facing: Math.PI,
      color: '#3C556B',
      style: 'office',
    },
    // 7 West-wall student chairs + 1 Window-1 student chair
    ...studentDesks.seats,
    // Hallway waiting bench seats
    { id: 'seat_hall_1', x: 1326, y: 1188, facing: -Math.PI / 2, color: '#A97F56', style: 'wood' },
    { id: 'seat_hall_2', x: 1394, y: 1188, facing: -Math.PI / 2, color: '#A97F56', style: 'wood' },
    // Courtyard private study gazebo seats
    { id: 'seat_yard_1', x: 1684, y: 240, facing: 0, color: '#8F6A45', style: 'wood' },
    { id: 'seat_yard_2', x: 1860, y: 240, facing: Math.PI, color: '#8F6A45', style: 'wood' },
  ],

  // Warm sunlight washes pouring inside through both North classroom windows
  windows: [
    { x: 604, y: 332, w: 192, h: 156, side: 'north' },
    { x: 916, y: 332, w: 200, h: 156, side: 'north' },
  ],

  demoSources: [
    {
      id: 'demo-teacher',
      nameFa: 'معلم پای تخته',
      nameEn: 'Teacher (at Board)',
      roleFa: 'پخش صدا در کل کلاس از سکوی معلم',
      roleEn: 'Broadcasting from raised teacher area',
      kind: 'bot_voice_a',
      x: 1446,
      y: 656,
      facing: Math.PI,
      color: '#355D7A',
      emoji: '👩‍🏫',
      zoneId: 'zone_board',
      isPerson: true,
    },
    {
      id: 'demo-classmate',
      nameFa: 'هم‌کلاسی کنار پنجره',
      nameEn: 'Classmate (by Window)',
      roleFa: 'گفتگو کنار پنجره اول',
      roleEn: 'Speaking by first window',
      kind: 'bot_voice_b',
      x: 714,
      y: 421,
      facing: 0,
      color: '#D97757',
      emoji: '🧑‍🎓',
      zoneId: null,
      isPerson: true,
    },
    {
      id: 'demo-student-back',
      nameFa: 'هم‌کلاسی ردیف چپ',
      nameEn: 'Classmate (West Row)',
      roleFa: 'نشسته کنار دیوار چپ کلاس',
      roleEn: 'Seated along the west wall',
      kind: 'bot_voice_b',
      x: 572,
      y: 713,
      facing: 0,
      color: '#4A7C59',
      emoji: '🎓',
      zoneId: null,
      isPerson: true,
    },
    {
      id: 'demo-yard-fountain',
      nameFa: 'آبنمای حیاط',
      nameEn: 'Courtyard Fountain',
      roleFa: 'صدای محیطی حیاط پشت پنجره و دیوار',
      roleEn: 'Soft outdoor fountain ambience',
      kind: 'fountain',
      x: 1772,
      y: 516,
      color: '#5C9EAD',
      emoji: '⛲',
      zoneId: null,
      isPerson: false,
    },
  ],

  hints: [
    { x: 1024, y: 282, textFa: '← طول کلاس: ۵.۰ متر →', textEn: '← Length: 5.0 m →' },
    { x: 438, y: 640, textFa: 'عرض: ۳.۰ متر', textEn: 'Width: 3.0 m' },
    { x: 700, y: 314, textFa: 'پنجره ۱', textEn: 'Window 1' },
    { x: 1016, y: 314, textFa: 'پنجره ۲', textEn: 'Window 2' },
    { x: 738, y: 492, textFa: 'میز دانش‌آموزان', textEn: 'Student Desks' },
    { x: 1344, y: 374, textFa: 'میز معلم', textEn: 'Teacher Desk' },
    { x: 1468, y: 696, textFa: 'تخته', textEn: 'Board' },
    { x: 1169, y: 980, textFa: 'در کلاس', textEn: 'Class Door' },
    { x: 1274, y: 640, textFa: 'پله کوچک ↑', textEn: 'Step up ↑' },
  ],
};
