export type MapId = 'studio' | 'classroom' | 'garden' | 'blank';

export type StoryLevel = 0 | 1 | 2;

export type LightingMood = 'day' | 'sunset' | 'night';

export type WallMaterial = 'solid' | 'brick' | 'cement' | 'glass' | 'hedge' | 'half';

export type WallPlasterSide = 'front' | 'back';

export type WallFaceFinish = 'plaster' | 'brick';

export interface WallPlasterPatch {
  /** Which face of the wall: 'front' (+local Z, right of x1->x2) or 'back' (-local Z, left) */
  side: WallPlasterSide;
  /** Normalized horizontal span along the rendered wall face (0..1, u1 < u2) */
  u1: number;
  u2: number;
  /** Normalized vertical span on the plasterable wall shaft (0..1, v1 < v2; default 0..1 full height) */
  v1?: number;
  v2?: number;
  /** Surface coat hex color (e.g. '#F4EFE6' plaster or '#C9A462' yellow brick) */
  color: string;
  /** Surface finish material on this face region: 'plaster' (default) or 'brick' */
  finish?: WallFaceFinish;
}

export interface WallSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  material: WallMaterial;
  /** Low-pass cutoff target Hz when acoustic ray crosses this wall */
  occlusionHz: number;
  /** Gain attenuation factor (0..1) per crossing */
  attenuation: number;
  /** Optional custom architectural tint hex (e.g. '#F4EFE6') */
  color?: string;
  /** Optional custom wall height in meters (0.8 .. 6.5) */
  heightM?: number;
  /** Story level: 0 = ground floor (0m), 1 = second floor (+3.0m), 2 = rooftop (+6.0m) */
  level?: StoryLevel;
  /** Optional explicit raised foundation base elevation in meters (e.g. 0.45 = 3 steps above yard), even without a FloorRegion underneath */
  baseElevM?: number;
  /** Optional partial / one-sided plaster or brick coat regions painted onto this wall */
  plasters?: WallPlasterPatch[];
  /** For framed `win_*` segments: custom sill height above floor in meters */
  winSillM?: number;
  /** For framed `win_*` segments: custom glass opening height in meters */
  winHeightM?: number;
  /** For framed `win_*` segments: parent wall material preserved on knee wall & header */
  winBaseMaterial?: 'solid' | 'brick' | 'cement';
  /** For framed `win_*` segments: custom aluminum/uPVC/wood frame hex color */
  winFrameColor?: string;
}

export type ZoneKind = 'private' | 'stage' | 'ambient';

export interface MapZone {
  id: string;
  nameFa: string;
  nameEn: string;
  kind: ZoneKind;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  borderColor: string;
  labelPos?: { x: number; y: number };
  rounded?: number;
}

export type FloorSurfaceType =
  | 'oak'
  | 'terrazzo'
  | 'carpet'
  | 'cafe_tile'
  | 'stone'
  | 'grass'
  | 'football_turf'
  | 'sport_court'
  | 'asphalt'
  | 'cement_tile'
  | 'brick_paver'
  | 'ceramic'
  | 'marble'
  | 'concrete'
  | 'gravel'
  | 'stage_wood'
  | 'water';

export interface FloorRegion {
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  surface: FloorSurfaceType;
  color: string;
  accentColor?: string;
  rounded?: number;
  /** Story level: 0 = ground floor, 1 = second-floor deck slab (+3.0m), 2 = rooftop (+6.0m) */
  level?: StoryLevel;
  /** Optional raised plinth elevation in meters above the story base (e.g. 0.30 = 2 steps, 0.45 = 3 steps above yard) */
  elevM?: number;
}

export type FurnitureKind =
  | 'rect_table'
  | 'round_table'
  | 'desk'
  | 'sofa'
  | 'pouf'
  | 'plant'
  | 'tree'
  | 'bookshelf'
  | 'library_shelf'
  | 'library_wall_shelf'
  | 'counter'
  | 'vinyl'
  | 'fountain'
  | 'firepit'
  | 'pride_car'
  | 'peugeot_pars'
  | 'samand'
  | 'tiba2'
  | 'l90'
  | 'flag_pole'
  | 'wall_flag'
  | 'photo_frame'
  | 'wall_speaker'
  | 'pa_speaker'
  | 'media_laptop'
  | 'rug'
  | 'screen'
  | 'podium'
  | 'umbrella_table'
  | 'bench'
  | 'planter'
  | 'lamp'
  | 'school_desk'
  | 'single_desk'
  | 'teacher_desk'
  | 'teacher_desk_sm'
  | 'teacher_desk_lg'
  | 'teacher_desk_l'
  | 'teacher_desk_lectern'
  | 'single_chair'
  | 'armchair'
  | 'tufted_chair'
  | 'tablet_chair'
  | 'chalkboard'
  | 'free_whiteboard'
  | 'locker'
  | 'noticeboard'
  | 'lab_table'
  | 'water_cooler'
  | 'trash_bin'
  | 'doorway'
  | 'single_door'
  | 'double_door'
  | 'iron_door'
  | 'iron_glass_door'
  | 'iron_double_door'
  | 'window_frame'
  | 'wall_window'
  | 'radiator_sm'
  | 'radiator_md'
  | 'radiator_lg'
  | 'stairs'
  | 'tall_stairs'
  | 'step_stairs'
  | 'stone_dais'
  | 'free_stage'
  | 'platform'
  | 'roof_slab'
  | 'rooftop_deck'
  | 'brick_balcony'
  | 'water_tank'
  | 'ac_unit'
  | 'canopy'
  | 'pillar'
  | 'railing'
  | 'basketball_hoop'
  | 'soccer_goal'
  | 'volleyball_net'
  | 'kitchen_counter'
  | 'kitchen_sink'
  | 'fridge'
  | 'stove'
  | 'samovar'
  | 'microwave'
  | 'upper_cabinet'
  | 'coffee_machine'
  | 'dining_table';

export interface FurnitureItem {
  id: string;
  kind: FurnitureKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  color?: string;
  accent?: string;
  solid: boolean;
  /** Story level: 0 = ground floor, 1 = second floor (+3.0m), 2 = rooftop (+6.0m) */
  level?: StoryLevel;
  /** Optional starting vertical elevation offset in meters above its story floor (e.g. chained stairs: 0, 1, 2m) */
  baseElevM?: number;
  /** Optional custom vertical height in meters (e.g. free-size whiteboard height) */
  heightM?: number;
  /** Optional custom bottom mounting height in meters above story floor (e.g. free-size whiteboard sill) */
  mountY?: number;
  /** Hinged door state: `false` = closed (blocks walking & muffles sound), `true`/omitted = swung open */
  doorOpen?: boolean;
  /** Optional safe raster data URL or https image URL displayed inside `photo_frame` wall art */
  imageUrl?: string;
  labelFa?: string;
  labelEn?: string;
}

export interface SeatPoint {
  id: string;
  x: number;
  y: number;
  facing: number; // radians
  color?: string;
  style?: 'office' | 'stool' | 'lounge' | 'cushion' | 'wood';
  /** Story level: 0 = ground floor, 1 = second floor (+3.0m), 2 = rooftop (+6.0m) */
  level?: StoryLevel;
}

export interface WindowLight {
  x: number;
  y: number;
  w: number;
  h: number;
  side: 'north' | 'south' | 'east' | 'west';
}

export type DemoSourceKind = 'bot_voice_a' | 'bot_voice_b' | 'vinyl' | 'fountain' | 'firepit';

export interface DemoSourceDef {
  id: string;
  kind: DemoSourceKind;
  nameFa: string;
  nameEn: string;
  roleFa: string;
  roleEn: string;
  x: number;
  y: number;
  color: string;
  emoji: string;
  isPerson: boolean;
  facing?: number;
  zoneId: string | null;
  maxDistance?: number;
}

export interface MapDefinition {
  id: MapId;
  nameFa: string;
  nameEn: string;
  lighting?: LightingMood;
  /** Optional map scale override (pixels per real-world meter; defaults to PX_PER_METER = 44). */
  pxPerMeter?: number;
  width: number;
  height: number;
  background: string;
  outerBounds: { x: number; y: number; w: number; h: number };
  defaultSpawn: { x: number; y: number };
  spawnJitter: number;
  floors: FloorRegion[];
  zones: MapZone[];
  walls: WallSegment[];
  furniture: FurnitureItem[];
  seats: SeatPoint[];
  windows: WindowLight[];
  demoSources: DemoSourceDef[];
  hints: Array<{
    x: number;
    y: number;
    textFa: string;
    textEn: string;
  }>;
}
