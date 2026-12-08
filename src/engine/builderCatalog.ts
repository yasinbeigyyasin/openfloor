import type {
  FloorRegion,
  FloorSurfaceType,
  FurnitureItem,
  FurnitureKind,
  MapDefinition,
  MapZone,
  StoryLevel,
  WallFaceFinish,
  WallMaterial,
  WallPlasterPatch,
  WallPlasterSide,
  WallSegment,
  ZoneKind,
} from '../maps/types';
import { isCircularFurniture, isOutdoorGroundSurface, STAIR_FLIGHT_RISE_M } from './geometry';

export type BuildTool =
  | 'select'
  | 'room'
  | 'wall'
  | 'plaster'
  | 'furniture'
  | 'seat'
  | 'zone'
  | 'floor'
  | 'erase';
export type PlasterBand = 'full' | 'lower' | 'upper' | 'custom';
export type DoorSide = 'south' | 'north' | 'east' | 'west' | 'none';
export type EraseFilter = 'all' | 'wall' | 'furniture' | 'seat' | 'floor' | 'zone';

export type HitTarget =
  | { kind: 'furniture'; id: string }
  | { kind: 'seat'; id: string }
  | { kind: 'wall'; id: string }
  | { kind: 'zone'; id: string }
  | { kind: 'floor'; index: number };

export type FurnitureCategory =
  | 'arch'
  | 'school'
  | 'tables'
  | 'seating'
  | 'pantry'
  | 'nature'
  | 'decor'
  | 'vehicles';

export interface FurniturePreset {
  kind: FurnitureKind;
  nameFa: string;
  nameEn: string;
  category: FurnitureCategory;
  w: number;
  h: number;
  solid: boolean;
  defaultColor: string;
  defaultAccent?: string;
  icon: string;
  /** Number of auto-paired seats spawned when placed with Auto-Seats enabled */
  autoSeats?: number;
  /** Automatically snaps onto and cuts an opening into a wall when placed */
  autoCutWall?: 'door' | 'window';
}

export const FURNITURE_CATALOG: FurniturePreset[] = [
  // Architecture: Doors (Wood, Painted Single, Heavy Iron), Windows, Steep Stone Stairs, Platforms, Pillars, Railings
  { kind: 'doorway', nameFa: 'درِ باز کلاس (چوبی)', nameEn: 'Open Class Door (Wood)', category: 'arch', w: 76, h: 20, solid: false, defaultColor: '#8A6340', icon: '🚪', autoCutWall: 'door' },
  { kind: 'single_door', nameFa: 'تک‌درِ رنگی مدرن', nameEn: 'Single Painted Door', category: 'arch', w: 66, h: 20, solid: false, defaultColor: '#EFECE6', defaultAccent: '#46423D', icon: '🚪', autoCutWall: 'door' },
  { kind: 'iron_door', nameFa: 'تک‌درِ آهنی سنگین', nameEn: 'Single Iron Door', category: 'arch', w: 70, h: 22, solid: false, defaultColor: '#3B424A', defaultAccent: '#9FB6C3', icon: '🛡️', autoCutWall: 'door' },
  { kind: 'iron_glass_door', nameFa: 'درِ آهنی پنجره‌دار (نیمه‌شیشه‌ای)', nameEn: 'Half-Glass Iron Door', category: 'arch', w: 74, h: 22, solid: false, defaultColor: '#34495E', defaultAccent: '#C6E2EE', icon: '🪟', autoCutWall: 'door' },
  { kind: 'iron_double_door', nameFa: 'درِ آهنی دولنگه ورودی', nameEn: 'Double Iron Gate Door', category: 'arch', w: 168, h: 24, solid: false, defaultColor: '#2E5A88', defaultAccent: '#1E242B', icon: '🔩', autoCutWall: 'door' },
  { kind: 'double_door', nameFa: 'درِ دوتکه چوبی ورودی', nameEn: 'Double Wood Entrance', category: 'arch', w: 156, h: 22, solid: false, defaultColor: '#7A5434', defaultAccent: '#B8D4DF', icon: '🏛️', autoCutWall: 'door' },
  { kind: 'wall_window', nameFa: 'پنجره آزاد (فقط روی دیوار)', nameEn: 'Free-Size Window (Wall Only)', category: 'arch', w: 72, h: 16, solid: false, defaultColor: '#F3EFE7', defaultAccent: '#8BBAC7', icon: '🪟', autoCutWall: 'window' },
  { kind: 'window_frame', nameFa: 'پنجره قاب‌دار (برش دیوار)', nameEn: 'Framed Window (Auto-Cut)', category: 'arch', w: 168, h: 16, solid: false, defaultColor: '#F3EFE7', defaultAccent: '#8BBAC7', icon: '🪟', autoCutWall: 'window' },
  { kind: 'radiator_sm', nameFa: 'شوفاژ کوچک (۶ پره)', nameEn: 'Radiator · Small (6-Fin)', category: 'arch', w: 30, h: 10, solid: false, defaultColor: '#F1F2F4', defaultAccent: '#B8C0C8', icon: '♨️' },
  { kind: 'radiator_md', nameFa: 'شوفاژ متوسط (۱۲ پره)', nameEn: 'Radiator · Medium (12-Fin)', category: 'arch', w: 54, h: 10, solid: false, defaultColor: '#F1F2F4', defaultAccent: '#B8C0C8', icon: '♨️' },
  { kind: 'radiator_lg', nameFa: 'شوفاژ بزرگ (۲۰ پره)', nameEn: 'Radiator · Large (20-Fin)', category: 'arch', w: 84, h: 10, solid: false, defaultColor: '#F1F2F4', defaultAccent: '#B8C0C8', icon: '♨️' },
  { kind: 'stairs', nameFa: 'پله سنگی اتصالی (شیب‌دار · 1m)', nameEn: 'Steep Chainable Stone Stairs (1.0m)', category: 'arch', w: 112, h: 64, solid: false, defaultColor: '#C2BCB2', defaultAccent: '#343A40', icon: '🪜' },
  { kind: 'tall_stairs', nameFa: 'پله سنگی یکسره (3.0m)', nameEn: 'Full-Story Stone Stairs (3.0m)', category: 'arch', w: 120, h: 192, solid: false, defaultColor: '#BEB8AE', defaultAccent: '#2F353B', icon: '🏗️' },
  { kind: 'step_stairs', nameFa: 'پله سنگی کوتاه ورودی', nameEn: 'Steep Stone Entry Steps', category: 'arch', w: 144, h: 48, solid: false, defaultColor: '#C5BFB5', defaultAccent: '#68635B', icon: '📶' },
  { kind: 'platform', nameFa: 'پاگرد پیچش / سطح صاف پله (تغییر سایز)', nameEn: 'Stair Turn Landing / Platform (Resizable)', category: 'arch', w: 224, h: 112, solid: false, defaultColor: '#CEC8BE', defaultAccent: '#7C7468', icon: '🧱' },
  { kind: 'roof_slab', nameFa: 'سقف و نورگیر کلاس (ابعاد آزاد)', nameEn: 'Roof & Skylight Slab (Free-Size)', category: 'arch', w: 320, h: 256, solid: false, defaultColor: '#E7E2D8', defaultAccent: '#474F58', icon: '🏠' },
  { kind: 'brick_balcony', nameFa: 'بالکن آجری آزاد (تغییر سایز)', nameEn: 'Free-Size Brick Balcony', category: 'arch', w: 192, h: 112, solid: false, defaultColor: '#A84E3A', defaultAccent: '#6E747A', icon: '🧱' },
  { kind: 'rooftop_deck', nameFa: 'پشت‌بام آماده با جان‌پناه', nameEn: 'Walkable Rooftop Deck + Parapet', category: 'arch', w: 384, h: 288, solid: false, defaultColor: '#666E76', defaultAccent: '#C5BFB5', icon: '🌤️' },
  { kind: 'water_tank', nameFa: 'منبع آب پشت‌بام', nameEn: 'Rooftop Water Tank', category: 'arch', w: 72, h: 72, solid: true, defaultColor: '#DCE2E8', defaultAccent: '#46525E', icon: '🛢️' },
  { kind: 'ac_unit', nameFa: 'کولر آبی پشت‌بام', nameEn: 'Rooftop Evaporative Cooler', category: 'arch', w: 78, h: 78, solid: true, defaultColor: '#E2E5E8', defaultAccent: '#6A7A86', icon: '❄️' },
  { kind: 'canopy', nameFa: 'سایه‌بان حیاط / ورودی', nameEn: 'Yard Canopy / Pergola', category: 'arch', w: 256, h: 192, solid: false, defaultColor: '#D97757', defaultAccent: '#3C424A', icon: '🏕️' },
  { kind: 'pillar', nameFa: 'ستون آجری باریک مدرسه', nameEn: 'Slim Brick School Pillar', category: 'arch', w: 20, h: 20, solid: true, defaultColor: '#B46248', defaultAccent: '#CFC7BA', icon: '🧱' },
  { kind: 'railing', nameFa: 'نرده و حفاظ / فنس حیاط', nameEn: 'Railing / Yard Fence', category: 'arch', w: 128, h: 14, solid: true, defaultColor: '#4E565F', defaultAccent: '#B68A5C', icon: '🚧' },

  // School & Classroom (incl. 5 Teacher Desk styles & sizes!)
  { kind: 'school_desk', nameFa: 'نیمکت دونفره + ۲ صندلی', nameEn: 'Double Desk + 2 Seats', category: 'school', w: 128, h: 48, solid: true, defaultColor: '#D8B68A', defaultAccent: '#5C646D', icon: '🏫', autoSeats: 2 },
  { kind: 'single_desk', nameFa: 'میز تک‌نفره + صندلی', nameEn: 'Single Desk + Seat', category: 'school', w: 68, h: 46, solid: true, defaultColor: '#D8B68A', defaultAccent: '#5C646D', icon: '📝', autoSeats: 1 },
  { kind: 'tablet_chair', nameFa: 'صندلی دسته‌دار دانشجویی', nameEn: 'Student Tablet-Arm Chair', category: 'school', w: 50, h: 54, solid: false, defaultColor: '#1648A0', defaultAccent: '#BE7F4C', icon: '🪑', autoSeats: 1 },
  { kind: 'teacher_desk_sm', nameFa: 'میز معلم کوچک (جمع‌وجور)', nameEn: "Teacher Desk · Small", category: 'school', w: 108, h: 52, solid: true, defaultColor: '#C49A6C', defaultAccent: '#3E464E', icon: '📘', autoSeats: 1 },
  { kind: 'stone_dais', nameFa: 'نیم‌سن سنگی معلم (ابعاد آزاد)', nameEn: 'Low Stone Teacher Dais', category: 'school', w: 224, h: 112, solid: false, defaultColor: '#C9C3B8', defaultAccent: '#5C574F', icon: '🪨' },
  { kind: 'free_stage', nameFa: 'سن آزاد (۳ پله · ارتفاع دلخواه)', nameEn: 'Free-Size Stage (Adjustable)', category: 'arch', w: 176, h: 112, solid: false, defaultColor: '#C9C3B8', defaultAccent: '#5C574F', icon: '🎭' },
  { kind: 'teacher_desk', nameFa: 'میز معلم نیم‌گرد سنگی', nameEn: 'Stone Semi-Round Teacher Desk', category: 'school', w: 76, h: 38, solid: true, defaultColor: '#CEC8BD', defaultAccent: '#56524B', icon: '🪨', autoSeats: 1 },
  { kind: 'teacher_desk_lg', nameFa: 'میز معلم بزرگ (اساتید)', nameEn: "Teacher Desk · Large", category: 'school', w: 196, h: 72, solid: true, defaultColor: '#7A5434', defaultAccent: '#2E5A88', icon: '💼', autoSeats: 1 },
  { kind: 'teacher_desk_l', nameFa: 'میز معلم Lشکل مدیریتی', nameEn: "Teacher Desk · L-Shape", category: 'school', w: 212, h: 132, solid: true, defaultColor: '#6B4E34', defaultAccent: '#38414B', icon: '🖥️', autoSeats: 1 },
  { kind: 'teacher_desk_lectern', nameFa: 'میز تدریس با تریبون کتاب', nameEn: "Teacher Lectern Desk", category: 'school', w: 126, h: 56, solid: true, defaultColor: '#A97B50', defaultAccent: '#48525C', icon: '📖', autoSeats: 1 },
  { kind: 'free_whiteboard', nameFa: 'وایت‌برد آزاد (ابعاد دلخواه)', nameEn: 'Free-Size Whiteboard', category: 'school', w: 106, h: 8, solid: false, defaultColor: '#F7F9FB', defaultAccent: '#C2C8CE', icon: '⬜' },
  { kind: 'chalkboard', nameFa: 'تخته سیاه / وایت‌برد', nameEn: 'Chalk / Whiteboard', category: 'school', w: 280, h: 16, solid: true, defaultColor: '#264E3B', defaultAccent: '#B88D61', icon: '🧑‍🏫' },
  { kind: 'locker', nameFa: 'کمد دانش‌آموز (۳تایی)', nameEn: 'Student Lockers', category: 'school', w: 118, h: 36, solid: true, defaultColor: '#48657C', defaultAccent: '#CBD4DC', icon: '🗄️' },
  { kind: 'library_shelf', nameFa: 'شلف کتابخانه دوطرفه', nameEn: 'Double-Sided Library Shelf', category: 'school', w: 144, h: 42, solid: true, defaultColor: '#7C5A3C', defaultAccent: '#363E47', icon: '📚' },
  { kind: 'library_wall_shelf', nameFa: 'شلف کتابخانه دیواری (کمددار)', nameEn: 'Wall Library Bookcase', category: 'school', w: 156, h: 32, solid: true, defaultColor: '#8B6542', defaultAccent: '#E7DFD2', icon: '📖' },
  { kind: 'noticeboard', nameFa: 'تابلوی اعلانات', nameEn: 'Noticeboard', category: 'school', w: 116, h: 12, solid: false, defaultColor: '#C69D72', defaultAccent: '#6B4E34', icon: '📌' },
  { kind: 'flag_pole', nameFa: 'میله پرچم پهلوی (حیاط)', nameEn: 'Lion & Sun Flagpole (Yard)', category: 'school', w: 34, h: 34, solid: true, defaultColor: '#E8ECEF', defaultAccent: '#D4A017', icon: '🚩' },
  { kind: 'wall_flag', nameFa: 'پرچم دیواری پهلوی', nameEn: 'Lion & Sun Wall Flag', category: 'school', w: 96, h: 4, solid: false, defaultColor: '#D4A017', defaultAccent: '#1E963B', icon: '🏳️' },
  { kind: 'photo_frame', nameFa: 'قاب عکس دیواری (عکس دلخواه)', nameEn: 'Wall Photo Frame (Custom Photo)', category: 'decor', w: 56, h: 4, solid: false, defaultColor: '#4B3222', defaultAccent: '#F6F3EC', icon: '🖼️' },
  { kind: 'lab_table', nameFa: 'میز آزمایشگاه', nameEn: 'Science Lab Table', category: 'school', w: 164, h: 64, solid: true, defaultColor: '#2F343A', defaultAccent: '#4FA7B8', icon: '🧪', autoSeats: 2 },
  { kind: 'water_cooler', nameFa: 'آبسردکن مدرسه', nameEn: 'Water Cooler', category: 'school', w: 36, h: 36, solid: true, defaultColor: '#F2F4F6', defaultAccent: '#62B6DC', icon: '🚰' },
  { kind: 'trash_bin', nameFa: 'سطل زباله', nameEn: 'Trash Bin', category: 'school', w: 28, h: 28, solid: true, defaultColor: '#4E6B82', icon: '🗑️' },
  { kind: 'basketball_hoop', nameFa: 'سبد بسکتبال حیاط', nameEn: 'Basketball Hoop', category: 'school', w: 64, h: 64, solid: true, defaultColor: '#3E4348', defaultAccent: '#E0642E', icon: '🏀' },
  { kind: 'soccer_goal', nameFa: 'دروازه فوتبال حیاط', nameEn: 'Soccer Goal w/ Net', category: 'school', w: 192, h: 72, solid: false, defaultColor: '#F5F6F8', defaultAccent: '#D97757', icon: '⚽' },
  { kind: 'volleyball_net', nameFa: 'تور والیبال حیاط', nameEn: 'Volleyball Net', category: 'school', w: 288, h: 22, solid: true, defaultColor: '#2B4257', defaultAccent: '#F3D25B', icon: '🏐' },

  // Tables & Work
  { kind: 'desk', nameFa: 'میز کار + مانیتور', nameEn: 'Workstation Desk', category: 'tables', w: 114, h: 56, solid: true, defaultColor: '#DFC7A7', defaultAccent: '#C7A983', icon: '💻' },
  { kind: 'rect_table', nameFa: 'میز جلسه', nameEn: 'Meeting Table', category: 'tables', w: 220, h: 96, solid: true, defaultColor: '#B98C62', defaultAccent: '#9B7048', icon: '🪵' },
  { kind: 'round_table', nameFa: 'میز گرد', nameEn: 'Round Table', category: 'tables', w: 96, h: 96, solid: true, defaultColor: '#C49A6C', defaultAccent: '#A57C50', icon: '⭕' },
  { kind: 'umbrella_table', nameFa: 'میز چتری کافه', nameEn: 'Umbrella Table', category: 'tables', w: 84, h: 84, solid: true, defaultColor: '#D97757', defaultAccent: '#F6EDE1', icon: '⛱️' },
  { kind: 'counter', nameFa: 'کانتر کافه / بار', nameEn: 'Espresso Counter', category: 'tables', w: 72, h: 196, solid: true, defaultColor: '#7D5A44', defaultAccent: '#EFE6D9', icon: '☕' },
  { kind: 'podium', nameFa: 'تریبون ارائه', nameEn: 'Stage Podium', category: 'tables', w: 36, h: 52, solid: true, defaultColor: '#5E422E', defaultAccent: '#E8D5BC', icon: '🎙️' },

  // Seating (compact realistic classroom & visitor proportions)
  { kind: 'single_chair', nameFa: 'صندلی تک‌نفره کلاسی', nameEn: 'Single Class Chair', category: 'seating', w: 34, h: 34, solid: false, defaultColor: '#A97F56', defaultAccent: '#383E45', icon: '🪑', autoSeats: 1 },
  { kind: 'armchair', nameFa: 'صندلی تک‌نفره معلم / اداری', nameEn: 'Single Executive Chair', category: 'seating', w: 40, h: 40, solid: false, defaultColor: '#3B424A', defaultAccent: '#252A30', icon: '💺', autoSeats: 1 },
  { kind: 'tufted_chair', nameFa: 'صندلی چرم لمسه پایه استیل', nameEn: 'Tufted Chrome Visitor Chair', category: 'seating', w: 40, h: 42, solid: false, defaultColor: '#1E2023', defaultAccent: '#DCE2E8', icon: '🪑', autoSeats: 1 },

  // Pantry & Kitchenette (آبدارخانه)
  { kind: 'kitchen_counter', nameFa: 'کابینت و کانتر آبدارخانه', nameEn: 'Pantry Counter & Cabinet', category: 'pantry', w: 128, h: 54, solid: true, defaultColor: '#ECE7DE', defaultAccent: '#524B44', icon: '🗄️' },
  { kind: 'kitchen_sink', nameFa: 'کابینت سینک ظرفشویی استیل', nameEn: 'Stainless Kitchen Sink', category: 'pantry', w: 120, h: 54, solid: true, defaultColor: '#ECE7DE', defaultAccent: '#C8D0D8', icon: '🚰' },
  { kind: 'fridge', nameFa: 'یخچال و فریزر آبدارخانه', nameEn: 'Refrigerator / Freezer', category: 'pantry', w: 66, h: 64, solid: true, defaultColor: '#D6DCE2', defaultAccent: '#4A525A', icon: '🧊' },
  { kind: 'stove', nameFa: 'اجاق گاز ۴ شعله', nameEn: '4-Burner Gas Stove', category: 'pantry', w: 68, h: 56, solid: true, defaultColor: '#F0EEE9', defaultAccent: '#2A2E33', icon: '🔥' },
  { kind: 'samovar', nameFa: 'میز سماور و قوری چای', nameEn: 'Samovar & Tea Station', category: 'pantry', w: 80, h: 50, solid: true, defaultColor: '#B8956A', defaultAccent: '#D8B25C', icon: '🫖' },
  { kind: 'microwave', nameFa: 'میز مایکروویو و کتری برقی', nameEn: 'Microwave & Kettle Cart', category: 'pantry', w: 72, h: 48, solid: true, defaultColor: '#E5DFD3', defaultAccent: '#2F343A', icon: '📻' },
  { kind: 'coffee_machine', nameFa: 'دستگاه اسپرسوساز و فنجان', nameEn: 'Coffee & Espresso Station', category: 'pantry', w: 76, h: 48, solid: true, defaultColor: '#7C5A3C', defaultAccent: '#2B3036', icon: '☕' },
  { kind: 'upper_cabinet', nameFa: 'کابینت دیواری بالا', nameEn: 'Wall Upper Cabinet', category: 'pantry', w: 128, h: 32, solid: false, defaultColor: '#F2EDE4', defaultAccent: '#8C7A68', icon: '📦' },
  { kind: 'dining_table', nameFa: 'میز غذاخوری آبدارخانه + ۲ صندلی', nameEn: 'Pantry Dining Table + 2 Seats', category: 'pantry', w: 112, h: 68, solid: true, defaultColor: '#C9A47A', defaultAccent: '#3B424A', icon: '🍽️', autoSeats: 2 },
  { kind: 'sofa', nameFa: 'مبل دو نفره', nameEn: 'Lounge Sofa', category: 'seating', w: 136, h: 54, solid: true, defaultColor: '#D97757', defaultAccent: '#B35B3E', icon: '🛋️' },
  { kind: 'bench', nameFa: 'نیمکت چوبی', nameEn: 'Wood Bench', category: 'seating', w: 118, h: 34, solid: true, defaultColor: '#A67C52', icon: '🪑' },
  { kind: 'pouf', nameFa: 'پاف نشیمن', nameEn: 'Floor Pouf', category: 'seating', w: 42, h: 42, solid: false, defaultColor: '#C48B3F', icon: '🟠' },

  // Nature & Water
  { kind: 'plant', nameFa: 'گلدان گیاه', nameEn: 'Potted Plant', category: 'nature', w: 42, h: 42, solid: true, defaultColor: '#4B7D55', icon: '🪴' },
  { kind: 'planter', nameFa: 'باغچه خطی', nameEn: 'Planter Box', category: 'nature', w: 112, h: 32, solid: true, defaultColor: '#8A6F55', defaultAccent: '#4B7D55', icon: '🌿' },
  { kind: 'tree', nameFa: 'درخت حیاط', nameEn: 'Courtyard Tree', category: 'nature', w: 86, h: 86, solid: true, defaultColor: '#4E7B4E', defaultAccent: '#E59D3E', icon: '🌳' },
  { kind: 'fountain', nameFa: 'آبنما / چشمه', nameEn: 'Water Fountain', category: 'nature', w: 104, h: 104, solid: true, defaultColor: '#7EB3B8', defaultAccent: '#C6DDD9', icon: '⛲' },
  { kind: 'firepit', nameFa: 'آتشگاه', nameEn: 'Firepit', category: 'nature', w: 74, h: 74, solid: true, defaultColor: '#8A8177', defaultAccent: '#F08C42', icon: '🔥' },

  // Decor & Tech
  { kind: 'lamp', nameFa: 'چراغ ایستاده گرم', nameEn: 'Floor Lamp', category: 'decor', w: 28, h: 28, solid: true, defaultColor: '#C8A464', defaultAccent: '#FFF1CC', icon: '💡' },
  { kind: 'bookshelf', nameFa: 'کتابخانه', nameEn: 'Bookshelf', category: 'decor', w: 104, h: 32, solid: true, defaultColor: '#8F6A49', defaultAccent: '#D97757', icon: '📚' },
  { kind: 'screen', nameFa: 'نمایشگر / وایت‌برد', nameEn: 'Display / Board', category: 'decor', w: 148, h: 12, solid: true, defaultColor: '#272422', defaultAccent: '#5A7F68', icon: '🖥️' },
  { kind: 'wall_speaker', nameFa: 'بلندگوی دیواری (مدرسه / حیاط)', nameEn: 'Wall PA Speaker (School / Yard)', category: 'school', w: 16, h: 10, solid: false, defaultColor: '#252930', defaultAccent: '#10B981', icon: '🔊' },
  { kind: 'pa_speaker', nameFa: 'بلندگوی ایستاده (پایه‌دار)', nameEn: 'Stand PA Speaker (Tripod)', category: 'decor', w: 30, h: 26, solid: true, defaultColor: '#1E2126', defaultAccent: '#10B981', icon: '🔈' },
  { kind: 'media_laptop', nameFa: 'لپ‌تاپ پخش (سایت / تب / صدا)', nameEn: 'Media Laptop (Web / Tab / Audio)', category: 'decor', w: 38, h: 28, solid: false, defaultColor: '#CBD2D9', defaultAccent: '#1F242C', icon: '💻' },
  { kind: 'vinyl', nameFa: 'گرامافون', nameEn: 'Vinyl Player', category: 'decor', w: 60, h: 40, solid: true, defaultColor: '#5E4332', defaultAccent: '#1E1B18', icon: '🎵' },
  { kind: 'rug', nameFa: 'فرش بافته‌شده', nameEn: 'Woven Rug', category: 'decor', w: 240, h: 168, solid: false, defaultColor: '#E4D6C2', defaultAccent: '#CFBFA6', icon: '🟫' },

  // Vehicles (قابل رانندگی و دریفت!)
  { kind: 'pride_car', nameFa: 'ماشین پراید ۱۳۱ (قابل دریفت)', nameEn: 'Pride 131 Sedan (Drivable)', category: 'vehicles', w: 174, h: 72, solid: true, defaultColor: '#F2F4F7', defaultAccent: '#1F2328', icon: '🚗' },
  { kind: 'peugeot_pars', nameFa: 'پژو پارس ELX (قابل دریفت)', nameEn: 'Peugeot Pars ELX (Drivable)', category: 'vehicles', w: 198, h: 76, solid: true, defaultColor: '#F4F5F2', defaultAccent: '#1D2024', icon: '🚘' },
  { kind: 'samand', nameFa: 'سمند LX (قابل دریفت)', nameEn: 'IKCO Samand LX (Drivable)', category: 'vehicles', w: 194, h: 77, solid: true, defaultColor: '#C6CCD2', defaultAccent: '#22262B', icon: '🚙' },
  { kind: 'tiba2', nameFa: 'تیبا ۲ هاچ‌بک (قابل دریفت)', nameEn: 'Saipa Tiba 2 Hatchback (Drivable)', category: 'vehicles', w: 173, h: 73, solid: true, defaultColor: '#F2F3F0', defaultAccent: '#20242A', icon: '🚗' },
  { kind: 'l90', nameFa: 'ال ۹۰ / تندر ۹۰ (قابل دریفت)', nameEn: 'Renault Tondar L90 (Drivable)', category: 'vehicles', w: 189, h: 78, solid: true, defaultColor: '#F3F4F1', defaultAccent: '#24282E', icon: '🚘' },
];

export interface WallPreset {
  material: WallMaterial;
  nameFa: string;
  nameEn: string;
  thickness: number;
  occlusionHz: number;
  attenuation: number;
  descFa: string;
  descEn: string;
  swatch: string;
}

export const WALL_PRESETS: WallPreset[] = [
  {
    material: 'brick',
    nameFa: 'دیوار آجری (عایق قوی)',
    nameEn: 'Brick Wall (Heavy)',
    thickness: 20,
    occlusionHz: 280,
    attenuation: 0.1,
    descFa: 'آجر مدرسه · قطع ۹۰٪ صدا (280Hz)',
    descEn: 'Masonry brick · cuts 90% sound (280Hz)',
    swatch: '#A84E3A',
  },
  {
    material: 'cement',
    nameFa: 'دیوار سیمانی',
    nameEn: 'Cement Wall',
    thickness: 19,
    occlusionHz: 310,
    attenuation: 0.14,
    descFa: 'نمای سیمانی مات · قطع ۸۶٪ صدا (310Hz)',
    descEn: 'Matte rendered cement · cuts 86% sound (310Hz)',
    swatch: '#8B9094',
  },
  {
    material: 'solid',
    nameFa: 'دیوار آکوستیک',
    nameEn: 'Solid Acoustic',
    thickness: 16,
    occlusionHz: 520,
    attenuation: 0.34,
    descFa: 'خفگی قوی صدا (520Hz)',
    descEn: 'Strong muffling (520Hz)',
    swatch: '#4C433B',
  },
  {
    material: 'glass',
    nameFa: 'دیوار شیشه‌ای',
    nameEn: 'Glass Partition',
    thickness: 10,
    occlusionHz: 1150,
    attenuation: 0.52,
    descFa: 'شفاف · خفگی ملایم (1150Hz)',
    descEn: 'Framed glass (1150Hz)',
    swatch: '#8BBAC7',
  },
  {
    material: 'hedge',
    nameFa: 'پرچین سبز',
    nameEn: 'Cypress Hedge',
    thickness: 20,
    occlusionHz: 780,
    attenuation: 0.42,
    descFa: 'باغی · خفگی متوسط (780Hz)',
    descEn: 'Leafy hedge (780Hz)',
    swatch: '#4A7A4C',
  },
  {
    material: 'half',
    nameFa: 'نیم‌دیوار چوبی',
    nameEn: 'Oak Half-Wall',
    thickness: 12,
    occlusionHz: 2400,
    attenuation: 0.78,
    descFa: 'کوتاه · عبور آزادتر صدا',
    descEn: 'Low divider, light muffling',
    swatch: '#B08963',
  },
];

export type FloorPresetCategory = 'indoor' | 'yard' | 'roof';

export interface FloorPreset {
  surface: FloorSurfaceType;
  category: FloorPresetCategory;
  nameFa: string;
  nameEn: string;
  color: string;
  accentColor: string;
  badge?: string;
}

export const FLOOR_PRESETS: FloorPreset[] = [
  // Index 0 kept as classic school terrazzo for room default
  { surface: 'terrazzo', category: 'indoor', nameFa: 'موزاییک مدرسه', nameEn: 'School Terrazzo', color: '#E8E1D3', accentColor: '#C4B7A2' },
  { surface: 'football_turf', category: 'yard', nameFa: 'چمن فوتبال خط‌کشی‌شده', nameEn: 'Football Pitch Turf', color: '#2B8C45', accentColor: '#217036', badge: '⚽' },
  { surface: 'grass', category: 'yard', nameFa: 'چمن طبیعی حیاط', nameEn: 'Lush Yard Lawn', color: '#4B9B3F', accentColor: '#3A7F30', badge: '🌿' },
  { surface: 'grass', category: 'yard', nameFa: 'چمن پارک پررنگ', nameEn: 'Deep Park Grass', color: '#2F7532', accentColor: '#235B26', badge: '🌱' },
  { surface: 'sport_court', category: 'yard', nameFa: 'زمین بسکتبال / والیبال', nameEn: 'Basketball / Sport Court', color: '#2D6DA3', accentColor: '#CE623B', badge: '🏀' },
  { surface: 'sport_court', category: 'yard', nameFa: 'زمین ورزش سبز/آجری', nameEn: 'Green / Clay Sport Court', color: '#2E8061', accentColor: '#BD5A3E', badge: '🏐' },
  { surface: 'asphalt', category: 'yard', nameFa: 'آسفالت حیاط مدرسه', nameEn: 'Schoolyard Asphalt', color: '#3E434A', accentColor: '#2B3036', badge: '🛣️' },
  { surface: 'cement_tile', category: 'yard', nameFa: 'تایل سیمانی نیمه‌تیره (یک‌رنگ)', nameEn: 'Semi-Dark Cement Tile (Uniform)', color: '#6E747A', accentColor: '#484E54', badge: '⬛' },
  { surface: 'cement_tile', category: 'yard', nameFa: 'تایل سیمانی دودی تیره (یک‌رنگ)', nameEn: 'Dark Charcoal Cement Tile (Uniform)', color: '#575D63', accentColor: '#393E43' },
  { surface: 'cement_tile', category: 'yard', nameFa: 'تایل سیمانی طوسی (یک‌رنگ)', nameEn: 'Medium Gray Cement Tile (Uniform)', color: '#82878D', accentColor: '#5B6066' },
  { surface: 'brick_paver', category: 'yard', nameFa: 'سنگ‌فرش آجری حیاط', nameEn: 'Terracotta Brick Paver', color: '#B36148', accentColor: '#86422F', badge: '🧱' },
  { surface: 'brick_paver', category: 'yard', nameFa: 'کفپوش بتنی / کوبیک', nameEn: 'Interlock Cobble Paver', color: '#8F8A81', accentColor: '#6C6760' },
  { surface: 'stone', category: 'yard', nameFa: 'سنگ حیاط و پیاده‌رو', nameEn: 'Courtyard Stone Slab', color: '#CFC6B6', accentColor: '#ACA18F' },
  { surface: 'gravel', category: 'yard', nameFa: 'شن و ماسه باغچه', nameEn: 'Garden Gravel', color: '#C2B399', accentColor: '#97876D' },
  { surface: 'water', category: 'yard', nameFa: 'حوض آب / استخر', nameEn: 'Reflecting Pool', color: '#3896AE', accentColor: '#6DC8DB', badge: '💧' },
  // Indoor classrooms, hallways, offices, prayer hall, canteen, stage
  { surface: 'ceramic', category: 'indoor', nameFa: 'سرامیک براق روشن', nameEn: 'Glossy Cream Ceramic', color: '#EFECE5', accentColor: '#C2BBB0' },
  { surface: 'ceramic', category: 'indoor', nameFa: 'سرامیک طوسی مدرن', nameEn: 'Modern Gray Ceramic', color: '#CBD0D4', accentColor: '#98A0A7' },
  { surface: 'marble', category: 'indoor', nameFa: 'سنگ مرمر راهرو', nameEn: 'Veined Marble Hall', color: '#E5E1D9', accentColor: '#A9A194' },
  { surface: 'oak', category: 'indoor', nameFa: 'پارکت بلوط گرم', nameEn: 'Warm Oak Parquet', color: '#C99B69', accentColor: '#9B6F42' },
  { surface: 'oak', category: 'indoor', nameFa: 'پارکت گردویی تیره', nameEn: 'Dark Walnut Parquet', color: '#7D573A', accentColor: '#5B3D26' },
  { surface: 'cafe_tile', category: 'indoor', nameFa: 'کاشی شطرنجی بوفه', nameEn: 'Canteen Checkered Tile', color: '#F2E7D8', accentColor: '#8B5E3C' },
  { surface: 'carpet', category: 'indoor', nameFa: 'موکت سبز کلاس/نمازخانه', nameEn: 'Emerald Carpet', color: '#4D8060', accentColor: '#396449' },
  { surface: 'carpet', category: 'indoor', nameFa: 'موکت آبی سرمه‌ای', nameEn: 'Navy Slate Carpet', color: '#3F6482', accentColor: '#2D4B64' },
  { surface: 'carpet', category: 'indoor', nameFa: 'کفپوش ورزشی آجری', nameEn: 'Terracotta Gym Mat', color: '#C97553', accentColor: '#A45A3C' },
  { surface: 'stage_wood', category: 'indoor', nameFa: 'چوب صحنه و سکو', nameEn: 'Stage Timber Deck', color: '#B8824F', accentColor: '#8B5D32' },
  // Rooftop & industrial concrete
  { surface: 'concrete', category: 'roof', nameFa: 'بتن صیقلی / سیمان', nameEn: 'Polished Concrete', color: '#9FA5AC', accentColor: '#7B828A' },
  { surface: 'asphalt', category: 'roof', nameFa: 'ایزوگام پشت‌بام', nameEn: 'Rooftop Isogam', color: '#4A525B', accentColor: '#353C44' },
  { surface: 'terrazzo', category: 'roof', nameFa: 'موزاییک پشت‌بام', nameEn: 'Rooftop Mosaic', color: '#C8C1B6', accentColor: '#A69E91' },
];

export const ZONE_STYLE_PRESETS: Record<
  Exclude<ZoneKind, 'ambient'>,
  Array<{ color: string; borderColor: string; swatch: string }>
> = {
  private: [
    { color: 'rgba(74, 124, 89, 0.08)', borderColor: 'rgba(74, 124, 89, 0.55)', swatch: '#4A7C59' },
    { color: 'rgba(59, 110, 140, 0.08)', borderColor: 'rgba(59, 110, 140, 0.55)', swatch: '#3B6E8C' },
    { color: 'rgba(196, 139, 63, 0.09)', borderColor: 'rgba(196, 139, 63, 0.55)', swatch: '#C48B3F' },
    { color: 'rgba(122, 92, 142, 0.09)', borderColor: 'rgba(122, 92, 142, 0.55)', swatch: '#7A5C8E' },
    { color: 'rgba(217, 119, 87, 0.09)', borderColor: 'rgba(217, 119, 87, 0.55)', swatch: '#D97757' },
  ],
  stage: [
    { color: 'rgba(217, 119, 87, 0.13)', borderColor: 'rgba(184, 84, 48, 0.65)', swatch: '#D97757' },
  ],
};

export function isDoorKind(kind: FurnitureKind | string): boolean {
  return (
    kind === 'doorway' ||
    kind === 'single_door' ||
    kind === 'double_door' ||
    kind === 'iron_door' ||
    kind === 'iron_glass_door' ||
    kind === 'iron_double_door'
  );
}

export function isRadiatorKind(kind: FurnitureKind | string): boolean {
  return kind === 'radiator_sm' || kind === 'radiator_md' || kind === 'radiator_lg';
}

export function isDaisOrStageKind(kind: FurnitureKind | string): boolean {
  return kind === 'stone_dais' || kind === 'free_stage';
}

export function isBrickBalconyKind(kind: FurnitureKind | string): boolean {
  return kind === 'brick_balcony';
}

export const BALCONY_PARAPET_PRESETS: Array<{ value: number; labelFa: string; labelEn: string }> = [
  { value: 0.55, labelFa: '55cm کوتاه', labelEn: '0.55m Low' },
  { value: 0.9, labelFa: '90cm استاندارد', labelEn: '0.90m Std' },
  { value: 1.05, labelFa: '105cm مدرسه', labelEn: '1.05m School' },
  { value: 1.25, labelFa: '125cm بلند', labelEn: '1.25m Tall' },
  { value: 1.6, labelFa: '160cm محرم', labelEn: '1.60m High' },
];

export const BALCONY_FLOOR_COLORS: Array<{ hex: string; nameFa: string; nameEn: string }> = [
  { hex: '#6E747A', nameFa: 'تایل سیمانی نیمه‌تیره', nameEn: 'Semi-Dark Cement Tile' },
  { hex: '#575D63', nameFa: 'تایل دودی تیره', nameEn: 'Dark Charcoal Tile' },
  { hex: '#82878D', nameFa: 'تایل طوسی', nameEn: 'Medium Gray Tile' },
  { hex: '#CFC6B6', nameFa: 'سنگ حیاط کرم', nameEn: 'Cream Courtyard Stone' },
  { hex: '#DDD5C7', nameFa: 'موزاییک روشن', nameEn: 'Light Terrazzo' },
  { hex: '#A65C43', nameFa: 'آجرکف سنتی', nameEn: 'Terracotta Paver' },
];

export const STAGE_HEIGHT_PRESETS: Array<{ value: number; labelFa: string; labelEn: string }> = [
  { value: 0.15, labelFa: '۱ پله (15cm)', labelEn: '1 st · 15cm' },
  { value: 0.22, labelFa: 'نیم‌سن (22cm)', labelEn: 'Dais · 22cm' },
  { value: 0.3, labelFa: '۲ پله (30cm)', labelEn: '2 st · 30cm' },
  { value: 0.45, labelFa: '۳ پله (45cm)', labelEn: '3 st · 45cm' },
  { value: 0.6, labelFa: '۴ پله (60cm)', labelEn: '4 st · 60cm' },
  { value: 0.75, labelFa: '۵ پله (75cm)', labelEn: '5 st · 75cm' },
];

export const STAGE_WOOD_COLORS: Array<{ hex: string; nameFa: string; nameEn: string }> = [
  { hex: '#B68A5C', nameFa: 'چوب بلوط سن', nameEn: 'Warm Oak Stage' },
  { hex: '#8E623D', nameFa: 'چوب گردویی سن', nameEn: 'Walnut Stage' },
];

export const RADIATOR_COLORS: Array<{ hex: string; nameFa: string; nameEn: string }> = [
  { hex: '#F1F2F4', nameFa: 'سفید براق', nameEn: 'Gloss White' },
  { hex: '#EAE4D8', nameFa: 'کرم شیری', nameEn: 'Warm Cream' },
  { hex: '#C6CCD2', nameFa: 'نقره‌ای متالیک', nameEn: 'Metallic Silver' },
  { hex: '#565E66', nameFa: 'طوسی آنتراسیت', nameEn: 'Anthracite' },
  { hex: '#2D3136', nameFa: 'مشکی مات', nameEn: 'Matte Black' },
];

export const WHITEBOARD_COLORS: Array<{ hex: string; nameFa: string; nameEn: string }> = [
  { hex: '#F7F9FB', nameFa: 'سفید مغناطیسی', nameEn: 'Porcelain White' },
  { hex: '#FAF7F0', nameFa: 'سفید گرم', nameEn: 'Warm Ivory' },
  { hex: '#E8F3F8', nameFa: 'شیشه‌ای آبی روشن', nameEn: 'Ice Glassboard' },
  { hex: '#264E3B', nameFa: 'سبز تخته کلاسی', nameEn: 'Classic Green' },
  { hex: '#24292E', nameFa: 'مشکی شیشه‌ای', nameEn: 'Black Glassboard' },
];

export const WINDOW_FRAME_COLORS: Array<{ hex: string; nameFa: string; nameEn: string }> = [
  { hex: '#F3EFE7', nameFa: 'سفید UPVC', nameEn: 'White uPVC' },
  { hex: '#47433E', nameFa: 'آنتراسیت کلاسیک', nameEn: 'Classic Charcoal' },
  { hex: '#24272B', nameFa: 'آلومینیوم مشکی', nameEn: 'Matte Black' },
  { hex: '#B9C1C8', nameFa: 'آلومینیوم نقره‌ای', nameEn: 'Anodized Silver' },
  { hex: '#6E5A46', nameFa: 'برنز قهوه‌ای', nameEn: 'Bronze Brown' },
  { hex: '#8A6340', nameFa: 'چوب بلوط', nameEn: 'Natural Oak' },
];

export const DOOR_COLORS: Array<{ hex: string; nameFa: string; nameEn: string }> = [
  { hex: '#2E5A88', nameFa: 'آبی مدرسه‌ای', nameEn: 'School Blue' },
  { hex: '#2E5E4E', nameFa: 'سبز یشمی', nameEn: 'Jade Green' },
  { hex: '#3B424A', nameFa: 'نوک‌مدادی آهنی', nameEn: 'Gunmetal Steel' },
  { hex: '#22252A', nameFa: 'مشکی مات', nameEn: 'Matte Black' },
  { hex: '#7B848E', nameFa: 'طوسی نقره‌ای', nameEn: 'Silver Gray' },
  { hex: '#EFECE6', nameFa: 'سفید شیری', nameEn: 'Warm White' },
  { hex: '#DDD2BE', nameFa: 'کرم استخوانی', nameEn: 'Ivory Cream' },
  { hex: '#8B2E2E', nameFa: 'زرشکی آهنی', nameEn: 'Crimson Iron' },
  { hex: '#B3523B', nameFa: 'آجری گرم', nameEn: 'Terracotta' },
  { hex: '#24344D', nameFa: 'سرمه‌ای', nameEn: 'Navy Steel' },
  { hex: '#7A5434', nameFa: 'گردویی تیره', nameEn: 'Dark Walnut' },
  { hex: '#B98C62', nameFa: 'بلوطی روشن', nameEn: 'Warm Oak' },
];

export const STONE_COLORS: Array<{ hex: string; nameFa: string; nameEn: string }> = [
  { hex: '#CEC8BD', nameFa: 'تراورتن کرم', nameEn: 'Cream Travertine' },
  { hex: '#C2BCB2', nameFa: 'تراورتن روشن', nameEn: 'Light Travertine' },
  { hex: '#8F9398', nameFa: 'گرانیت طوسی', nameEn: 'Gray Granite' },
  { hex: '#E3DFD7', nameFa: 'مرمر سفید', nameEn: 'White Marble' },
  { hex: '#5D5A56', nameFa: 'بازالت تیره', nameEn: 'Dark Basalt' },
  { hex: '#C9B69C', nameFa: 'ماسه سنگ گرم', nameEn: 'Warm Sandstone' },
];

export const BUILDER_COLORS = [
  '#D8B68A',
  '#B98C62',
  '#9C714A',
  '#6B4E34',
  '#2E5A88',
  '#264E3B',
  '#48657C',
  '#8B2E2E',
  '#D97757',
  '#4A7C59',
  '#C48B3F',
  '#7A5C8E',
  '#3B424A',
  '#22252A',
  '#C2BCB2',
  '#F5F3EE',
] as const;

export function buildAutoSeatsForFurniture(
  item: FurnitureItem,
): Array<{ id: string; x: number; y: number; facing: number; color: string; style: 'office' | 'stool' | 'wood' }> {
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  const rot = item.rotation ?? 0;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const place = (lx: number, ly: number, localFacing: number, style: 'office' | 'stool' | 'wood', color: string) => ({
    id: makeId('seat'),
    x: Math.round(cx + lx * cosR - ly * sinR),
    y: Math.round(cy + lx * sinR + ly * cosR),
    facing: localFacing + rot,
    color,
    style,
    ...(item.level === 1 || item.level === 2 ? { level: item.level } : {}),
  });

  if (item.kind === 'school_desk') {
    const sy = item.h / 2 + 24;
    const ox = Math.max(22, item.w * 0.24);
    return [
      place(-ox, sy, -Math.PI / 2, 'wood', '#A97F56'),
      place(ox, sy, -Math.PI / 2, 'wood', '#A97F56'),
    ];
  }
  if (item.kind === 'single_desk') {
    return [place(0, item.h / 2 + 24, -Math.PI / 2, 'wood', '#A97F56')];
  }
  if (
    item.kind === 'teacher_desk' ||
    item.kind === 'teacher_desk_sm' ||
    item.kind === 'teacher_desk_lg' ||
    item.kind === 'teacher_desk_lectern'
  ) {
    return [place(0, -(item.h / 2 + 28), Math.PI / 2, 'office', '#3B3632')];
  }
  if (item.kind === 'teacher_desk_l') {
    return [place(-item.w * 0.14, -(item.h * 0.14), Math.PI / 2, 'office', '#323840')];
  }
  if (item.kind === 'single_chair') {
    return [place(0, 0, Math.PI / 2, 'wood', item.color ?? '#A97F56')];
  }
  if (item.kind === 'armchair') {
    return [place(0, 0, Math.PI / 2, 'office', item.color ?? '#3B424A')];
  }
  if (item.kind === 'tufted_chair') {
    return [place(0, 0, Math.PI / 2, 'office', item.color ?? '#1E2023')];
  }
  if (item.kind === 'tablet_chair') {
    return [place(0, 0, Math.PI / 2, 'wood', item.accent ?? '#BE7F4C')];
  }
  if (item.kind === 'dining_table') {
    const sx = item.w / 2 + 24;
    return [
      place(-sx, 0, 0, 'wood', '#3B424A'),
      place(sx, 0, Math.PI, 'wood', '#3B424A'),
    ];
  }
  if (item.kind === 'lab_table') {
    const sy = item.h / 2 + 24;
    return [
      place(-item.w * 0.23, sy, -Math.PI / 2, 'stool', '#3B6E8C'),
      place(item.w * 0.23, sy, -Math.PI / 2, 'stool', '#3B6E8C'),
    ];
  }
  return [];
}

export const BUILD_GRID_PX = 32;

export function snapCoord(val: number, enabled: boolean, step = BUILD_GRID_PX): number {
  if (!enabled) return Math.round(val);
  return Math.round(val / step) * step;
}

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function isPointInFurniture(f: FurnitureItem, wx: number, wy: number): boolean {
  if (isCircularFurniture(f)) {
    const r = Math.max(20, Math.max(f.w, f.h) * 0.52);
    return Math.hypot(wx - f.x, wy - f.y) <= r;
  }
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  const rot = f.kind === 'brick_balcony' ? 0 : -(f.rotation ?? 0);
  const dx = wx - cx;
  const dy = wy - cy;
  const lx = dx * Math.cos(rot) - dy * Math.sin(rot);
  const ly = dx * Math.sin(rot) + dy * Math.cos(rot);
  return Math.abs(lx) <= f.w / 2 + 8 && Math.abs(ly) <= f.h / 2 + 8;
}

const LOW_PRIORITY_FURNITURE = new Set<FurnitureKind>([
  'rug',
  'stone_dais',
  'free_stage',
  'platform',
  'roof_slab',
  'rooftop_deck',
  'brick_balcony',
  'canopy',
]);

/** Curated architectural wall colors for classrooms, corridors & exterior facades */
export const WALL_COLORS: string[] = [
  '#F4EFE6', // Warm school plaster
  '#FFFFFF', // Crisp ivory white
  '#E9DEC9', // Sandstone cream
  '#D8A47F', // Warm ochre / peach
  '#B85D43', // Terracotta / brick
  '#DCE6DB', // Soft sage school green
  '#6E8B74', // Deep classroom sage
  '#D3E0EA', // Pale sky blue
  '#4A647B', // Slate campus blue
  '#5A4E43', // Espresso walnut
  '#C9CED4', // Modern concrete gray
  '#3A3F45', // Charcoal architectural
];

export const WALL_HEIGHT_PRESETS: Array<{ value: number; labelFa: string; labelEn: string }> = [
  { value: 1.8, labelFa: '1.8m کوتاه', labelEn: '1.8m Low' },
  { value: 2.92, labelFa: '2.9m استاندارد', labelEn: '2.9m Std' },
  { value: 3.6, labelFa: '3.6m بلند', labelEn: '3.6m Tall' },
  { value: 4.8, labelFa: '4.8m سالن', labelEn: '4.8m Hall' },
];

export function matchesEraseFilter(target: HitTarget, filter: EraseFilter): boolean {
  if (filter === 'all') return true;
  return target.kind === filter;
}

/**
 * Picks the top-most editable element under a world `(wx, wy)` point:
 * regular furniture -> seats -> walls -> rugs/platforms -> zones -> custom floor patches (index > 0).
 * Every wall (including outer walls) is pickable so the user always has complete creative freedom.
 */
export function hitTestMapElement(
  map: MapDefinition,
  wx: number,
  wy: number,
  filter: EraseFilter = 'all',
  preferredLevel?: StoryLevel,
): HitTarget | null {
  const passLevels: Array<StoryLevel | undefined> =
    preferredLevel === undefined
      ? [undefined]
      : preferredLevel === 2
        ? [2, 1, 0]
        : preferredLevel === 1
          ? [1, 2, 0]
          : [0, 1, 2];

  for (const lvl of passLevels) {
    const matchLvl = (v?: StoryLevel) =>
      lvl === undefined || (v === 2 ? 2 : v === 1 ? 1 : 0) === lvl;

    // 1. Non-rug, non-platform, non-roof furniture (reverse order = newest on top)
    if (filter === 'all' || filter === 'furniture') {
      for (let i = map.furniture.length - 1; i >= 0; i--) {
        const f = map.furniture[i];
        if (!matchLvl(f.level)) continue;
        if (LOW_PRIORITY_FURNITURE.has(f.kind)) continue;
        if (isPointInFurniture(f, wx, wy)) return { kind: 'furniture', id: f.id };
      }
    }

    // 2. Seats
    if (filter === 'all' || filter === 'seat') {
      for (let i = map.seats.length - 1; i >= 0; i--) {
        const s = map.seats[i];
        if (!matchLvl(s.level)) continue;
        if (Math.hypot(wx - s.x, wy - s.y) <= 24) return { kind: 'seat', id: s.id };
      }
    }

    // 3. Walls (every wall is editable & erasable!)
    if (filter === 'all' || filter === 'wall') {
      for (let i = map.walls.length - 1; i >= 0; i--) {
        const w = map.walls[i];
        if (!matchLvl(w.level)) continue;
        if (pointToSegmentDist(wx, wy, w.x1, w.y1, w.x2, w.y2) <= Math.max(20, w.thickness * 1.1)) {
          return { kind: 'wall', id: w.id };
        }
      }
    }

    // 4. Low-priority furniture (rugs, raised platforms, roofs & canopies)
    if (filter === 'all' || filter === 'furniture') {
      for (let i = map.furniture.length - 1; i >= 0; i--) {
        const f = map.furniture[i];
        if (!matchLvl(f.level)) continue;
        if (!LOW_PRIORITY_FURNITURE.has(f.kind)) continue;
        if (isPointInFurniture(f, wx, wy)) return { kind: 'furniture', id: f.id };
      }
    }

    // 5. Zones (ground-level)
    if ((lvl === undefined || lvl === 0) && (filter === 'all' || filter === 'zone')) {
      for (let i = map.zones.length - 1; i >= 0; i--) {
        const z = map.zones[i];
        if (wx >= z.x && wx <= z.x + z.w && wy >= z.y && wy <= z.y + z.h) {
          return { kind: 'zone', id: z.id };
        }
      }
    }

    // 6. Custom overlaid floor regions (keep index 0 endless base ground intact)
    if (filter === 'all' || filter === 'floor') {
      for (let i = map.floors.length - 1; i >= 1; i--) {
        const fl = map.floors[i];
        if (!matchLvl(fl.level)) continue;
        if (wx >= fl.x && wx <= fl.x + fl.w && wy >= fl.y && wy <= fl.y + fl.h) {
          return { kind: 'floor', index: i };
        }
      }
    }
  }

  return null;
}

/** Human-readable bilingual label for any picked target (shown on Erase/Select hover chip) */
export function describeHitTarget(
  map: MapDefinition,
  target: HitTarget | null,
  locale: 'fa' | 'en',
): string | null {
  if (!target) return null;
  if (target.kind === 'wall') {
    const w = map.walls.find((x) => x.id === target.id);
    if (!w) return null;
    if (w.id.startsWith('win_')) return locale === 'fa' ? 'پنجره قاب‌دار' : 'Framed Window';
    const wp = WALL_PRESETS.find((p) => p.material === w.material);
    return wp ? (locale === 'fa' ? wp.nameFa : wp.nameEn) : locale === 'fa' ? 'دیوار' : 'Wall';
  }
  if (target.kind === 'furniture') {
    const f = map.furniture.find((x) => x.id === target.id);
    if (!f) return null;
    const fp = FURNITURE_CATALOG.find((p) => p.kind === f.kind);
    return fp ? (locale === 'fa' ? fp.nameFa : fp.nameEn) : f.kind;
  }
  if (target.kind === 'seat') {
    return locale === 'fa' ? 'صندلی' : 'Seat';
  }
  if (target.kind === 'zone') {
    const z = map.zones.find((x) => x.id === target.id);
    return z ? (locale === 'fa' ? `ناحیه: ${z.nameFa}` : `Zone: ${z.nameEn}`) : locale === 'fa' ? 'ناحیه' : 'Zone';
  }
  if (target.kind === 'floor') {
    const fl = map.floors[target.index];
    if (!fl) return null;
    const fp = FLOOR_PRESETS.find((p) => p.surface === fl.surface);
    return fp
      ? locale === 'fa'
        ? `کف‌پوش ${fp.nameFa}`
        : `${fp.nameEn} Floor`
      : locale === 'fa'
        ? 'کف‌پوش'
        : 'Floor Patch';
  }
  return null;
}

/** Magnet-snap a point to the nearest existing wall endpoint for seamless zero-gap corners */
export function snapToWallEndpoint(
  walls: WallSegment[],
  x: number,
  y: number,
  radius = 22,
  level: StoryLevel = 0,
): { x: number; y: number; snapped: boolean } {
  let bestX = x;
  let bestY = y;
  let bestD = radius;
  let snapped = false;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if ((w.level ?? 0) !== level) continue;
    const d1 = Math.hypot(x - w.x1, y - w.y1);
    if (d1 < bestD) {
      bestD = d1;
      bestX = w.x1;
      bestY = w.y1;
      snapped = true;
    }
    const d2 = Math.hypot(x - w.x2, y - w.y2);
    if (d2 < bestD) {
      bestD = d2;
      bestX = w.x2;
      bestY = w.y2;
      snapped = true;
    }
  }
  return { x: bestX, y: bestY, snapped };
}

/**
 * Enhanced wall anchor snap: prioritizes exact existing wall endpoints (for 0-gap L/X corners),
 * then falls back to snapping onto the centerline of any nearby wall segment (for crisp T-junctions).
 */
export function snapToWallAnchor(
  walls: WallSegment[],
  x: number,
  y: number,
  endpointRadius = 28,
  segmentRadius = 20,
  level: StoryLevel = 0,
  includeLowerLevel = false,
): { x: number; y: number; snapped: boolean; kind: 'none' | 'endpoint' | 'segment'; fromLowerLevel?: boolean } {
  const tryLevel = (
    targetLvl: StoryLevel,
    structuralOnly: boolean,
  ): { x: number; y: number; snapped: boolean; kind: 'none' | 'endpoint' | 'segment' } => {
    const filtered = structuralOnly
      ? walls.filter((w) => w.material !== 'half' && w.material !== 'hedge')
      : walls;
    const ep = snapToWallEndpoint(filtered, x, y, endpointRadius, targetLvl);
    if (ep.snapped) return { x: ep.x, y: ep.y, snapped: true, kind: 'endpoint' };

    let bestX = x;
    let bestY = y;
    let bestD = segmentRadius;
    let snapped = false;
    for (let i = 0; i < filtered.length; i++) {
      const w = filtered[i];
      if ((w.level ?? 0) !== targetLvl) continue;
      const dx = w.x2 - w.x1;
      const dy = w.y2 - w.y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 16) continue;
      const t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (y - w.y1) * dy) / lenSq));
      const px = w.x1 + dx * t;
      const py = w.y1 + dy * t;
      const d = Math.hypot(x - px, y - py);
      if (d < bestD) {
        bestD = d;
        bestX = Math.round(px);
        bestY = Math.round(py);
        snapped = true;
      }
    }
    return { x: bestX, y: bestY, snapped, kind: snapped ? 'segment' : 'none' };
  };

  const same = tryLevel(level, false);
  if (same.snapped) return same;

  if (includeLowerLevel && level >= 1) {
    const lower = tryLevel((level - 1) as StoryLevel, true);
    if (lower.snapped) return { ...lower, fromLowerLevel: true };
  }
  return { x, y, snapped: false, kind: 'none' };
}

export interface WallEndJoin {
  /** Signed length adjustment in map px at start (x1,y1): >0 extends outward, <0 butts inward */
  extStartPx: number;
  /** Signed length adjustment in map px at end (x2,y2): >0 extends outward, <0 butts inward */
  extEndPx: number;
  /** True when start butts flush against another wall face */
  buttStart: boolean;
  /** True when end butts flush against another wall face */
  buttEnd: boolean;
  /** True when start connects collinearly to a continuing wall */
  collinearStart: boolean;
  /** True when end connects collinearly to a continuing wall */
  collinearEnd: boolean;
  /** At an equal-height 90° L-corner, exposed exterior face that wraps over winner's end cap when plastered */
  outerWrapStartSide?: WallPlasterSide;
  outerWrapStartPx?: number;
  outerWrapEndSide?: WallPlasterSide;
  outerWrapEndPx?: number;
}

export interface AngledCornerPost {
  x: number;
  y: number;
  level: StoryLevel;
  thicknessPx: number;
  heightM: number;
  material: WallMaterial;
  color?: string;
}

function defaultWallHeightM(w: WallSegment): number {
  if (typeof w.heightM === 'number' && Number.isFinite(w.heightM)) {
    return Math.max(0.6, Math.min(6.5, w.heightM));
  }
  if (w.material === 'brick' || w.material === 'cement') return 2.92;
  if (w.material === 'solid') {
    return w.id.startsWith('cls_wall_') ? 2.92 : w.id.includes('outer_') ? 2.45 : 2.15;
  }
  if (w.material === 'glass') return w.id.startsWith('win_') ? 2.92 : 2.15;
  if (w.material === 'hedge') return 1.55;
  return 1.02;
}

const MAT_JOIN_RANK: Record<WallMaterial, number> = {
  brick: 5,
  cement: 4,
  solid: 3,
  hedge: 2,
  half: 1,
  glass: 0,
};

function compareWallJoinPriority(
  a: WallSegment,
  aLen: number,
  aIdx: number,
  aHasCollinear: boolean,
  b: WallSegment,
  bLen: number,
  bIdx: number,
  bHasCollinear: boolean,
): number {
  const aStruct = a.material === 'glass' && !a.id.startsWith('win_') ? 0 : 1;
  const bStruct = b.material === 'glass' && !b.id.startsWith('win_') ? 0 : 1;
  if (aStruct !== bStruct) return aStruct - bStruct;

  const ah = Math.round(defaultWallHeightM(a) * 100);
  const bh = Math.round(defaultWallHeightM(b) * 100);
  if (ah !== bh) return ah - bh;

  // A straight collinear run through a T-junction wins over a dead-ending perpendicular stem
  if (aHasCollinear !== bHasCollinear) return aHasCollinear ? 1 : -1;

  const at = Math.round(a.thickness * 10);
  const bt = Math.round(b.thickness * 10);
  if (at !== bt) return at - bt;

  const am = MAT_JOIN_RANK[a.material] ?? 0;
  const bm = MAT_JOIN_RANK[b.material] ?? 0;
  if (am !== bm) return am - bm;

  // Prefer horizontal walls extending across vertical walls so rectangular rooms join symmetrically
  const aHoriz = Math.abs(a.x2 - a.x1) >= Math.abs(a.y2 - a.y1) ? 1 : 0;
  const bHoriz = Math.abs(b.x2 - b.x1) >= Math.abs(b.y2 - b.y1) ? 1 : 0;
  if (aHoriz !== bHoriz) return aHoriz - bHoriz;

  if (Math.abs(aLen - bLen) > 1) return aLen - bLen;
  return bIdx - aIdx;
}

/**
 * Computes exact, zero-notch, zero-Z-fighting corner join extensions for every wall segment:
 * - At 90° L-corners: the winning wall extends outward by +otherHalfThick to the exact outer edge,
 *   while the meeting wall retracts by -winnerHalfThick to butt strictly flush against its face.
 * - At T-junctions: the stem wall adjusts cleanly to meet the continuous wall's exact surface.
 * - At collinear straight joins: closes tiny sub-5px gaps and suppresses trim bumps.
 * - At oblique (e.g. 45°) corners: emits a single matching cylindrical corner pier post.
 */
export function computeWallCornerJoins(walls: WallSegment[]): {
  joins: WallEndJoin[];
  angledPosts: AngledCornerPost[];
} {
  const n = walls.length;
  const joins: WallEndJoin[] = new Array(n);
  const lens = new Float64Array(n);
  const uxs = new Float64Array(n);
  const uys = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const w = walls[i];
    const l = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    lens[i] = l;
    if (l > 1e-4) {
      uxs[i] = (w.x2 - w.x1) / l;
      uys[i] = (w.y2 - w.y1) / l;
    }
    joins[i] = {
      extStartPx: 0,
      extEndPx: 0,
      buttStart: false,
      buttEnd: false,
      collinearStart: false,
      collinearEnd: false,
    };
  }

  const END_TOL = 7; // closes exact & near-touching drawn corners seamlessly

  // Pre-detect whether each endpoint (i, endIdx) has a collinear continuation partner
  const hasCollinear: Array<[boolean, boolean]> = Array.from({ length: n }, () => [false, false]);
  const collinearGap: Array<[number, number]> = Array.from({ length: n }, () => [0, 0]);

  for (let i = 0; i < n; i++) {
    if (lens[i] < 4) continue;
    const wi = walls[i];
    const lvlI = wi.level === 2 ? 2 : wi.level === 1 ? 1 : 0;
    for (let eI = 0; eI < 2; eI++) {
      const px = eI === 0 ? wi.x1 : wi.x2;
      const py = eI === 0 ? wi.y1 : wi.y2;
      const ox = eI === 0 ? -uxs[i] : uxs[i];
      const oy = eI === 0 ? -uys[i] : uys[i];
      for (let j = 0; j < n; j++) {
        if (j === i || lens[j] < 4) continue;
        const wj = walls[j];
        if ((wj.level === 2 ? 2 : wj.level === 1 ? 1 : 0) !== lvlI) continue;
        const cross = Math.abs(uxs[i] * uys[j] - uys[i] * uxs[j]);
        if (cross >= 0.14) continue;
        for (let eJ = 0; eJ < 2; eJ++) {
          const qx = eJ === 0 ? wj.x1 : wj.x2;
          const qy = eJ === 0 ? wj.y1 : wj.y2;
          const d = Math.hypot(qx - px, qy - py);
          if (d > END_TOL) continue;
          const jox = eJ === 0 ? -uxs[j] : uxs[j];
          const joy = eJ === 0 ? -uys[j] : uys[j];
          if (ox * jox + oy * joy < -0.6) {
            const sameH = Math.abs(defaultWallHeightM(wi) - defaultWallHeightM(wj)) < 0.08;
            if (sameH && wi.material === wj.material) {
              hasCollinear[i][eI] = true;
            }
            const along = (qx - px) * ox + (qy - py) * oy;
            if (along > 0.2 && along <= END_TOL) {
              collinearGap[i][eI] = Math.max(collinearGap[i][eI], along * 0.5);
            }
          }
        }
      }
    }
  }

  const angledPosts: AngledCornerPost[] = [];
  const registerAngledPost = (x: number, y: number, w: WallSegment) => {
    const lvl: StoryLevel = w.level === 2 ? 2 : w.level === 1 ? 1 : 0;
    const h = defaultWallHeightM(w);
    const existing = angledPosts.find(
      (p) => p.level === lvl && Math.hypot(p.x - x, p.y - y) <= END_TOL + 2,
    );
    if (existing) {
      if (
        h > existing.heightM ||
        (Math.abs(h - existing.heightM) < 0.01 &&
          (w.thickness > existing.thicknessPx ||
            (MAT_JOIN_RANK[w.material] ?? 0) > (MAT_JOIN_RANK[existing.material] ?? 0)))
      ) {
        existing.heightM = Math.max(existing.heightM, h);
        existing.thicknessPx = Math.max(existing.thicknessPx, w.thickness);
        existing.material = w.material;
        existing.color = w.color;
      } else {
        existing.thicknessPx = Math.max(existing.thicknessPx, w.thickness);
        existing.heightM = Math.max(existing.heightM, h);
      }
      return;
    }
    angledPosts.push({
      x: Math.round(x),
      y: Math.round(y),
      level: lvl,
      thicknessPx: w.thickness,
      heightM: h,
      material: w.material,
      color: w.color,
    });
  };

  for (let i = 0; i < n; i++) {
    const li = lens[i];
    if (li < 4) continue;
    const wi = walls[i];
    const lvlI = wi.level === 2 ? 2 : wi.level === 1 ? 1 : 0;
    const jRec = joins[i];

    for (let eI = 0; eI < 2; eI++) {
      const px = eI === 0 ? wi.x1 : wi.x2;
      const py = eI === 0 ? wi.y1 : wi.y2;
      const ox = eI === 0 ? -uxs[i] : uxs[i];
      const oy = eI === 0 ? -uys[i] : uys[i];
      const selfCol = hasCollinear[i][eI];

      let ext = selfCol ? collinearGap[i][eI] : 0;
      let butt = false;
      const collinear = selfCol;

      // Collect right-angle endpoint neighbors (L / T / + corner)
      interface PerpNeighbor {
        j: number;
        eJ: number;
        qx: number;
        qy: number;
        w: WallSegment;
        col: boolean;
      }
      const perpNeighbors: PerpNeighbor[] = [];
      let hitOblique = false;

      for (let j = 0; j < n; j++) {
        if (j === i || lens[j] < 4) continue;
        const wj = walls[j];
        if ((wj.level === 2 ? 2 : wj.level === 1 ? 1 : 0) !== lvlI) continue;
        const dot = Math.abs(uxs[i] * uxs[j] + uys[i] * uys[j]);
        const cross = Math.abs(uxs[i] * uys[j] - uys[i] * uxs[j]);
        if (cross < 0.14) continue; // parallel / collinear already handled

        let matchedEnd = false;
        const perpEndTol = Math.max(END_TOL, (wi.thickness + wj.thickness) * 0.32);
        for (let eJ = 0; eJ < 2; eJ++) {
          const qx = eJ === 0 ? wj.x1 : wj.x2;
          const qy = eJ === 0 ? wj.y1 : wj.y2;
          const dEnd = Math.hypot(qx - px, qy - py);
          if (dot < 0.22 ? dEnd <= perpEndTol : dEnd <= END_TOL) {
            matchedEnd = true;
            if (dot < 0.22) {
              perpNeighbors.push({ j, eJ, qx, qy, w: wj, col: hasCollinear[j][eJ] });
            } else {
              hitOblique = true;
              registerAngledPost((px + qx) / 2, (py + qy) / 2, wi);
              registerAngledPost((px + qx) / 2, (py + qy) / 2, wj);
            }
          }
        }
        if (matchedEnd) continue;

        // T-junction: endpoint (px, py) meets the interior of continuous wall j
        const dxj = wj.x2 - wj.x1;
        const dyj = wj.y2 - wj.y1;
        const t = ((px - wj.x1) * dxj + (py - wj.y1) * dyj) / (lens[j] * lens[j]);
        const distFromEnds = Math.min(t * lens[j], (1 - t) * lens[j]);
        if (distFromEnds > END_TOL * 0.75) {
          const projX = wj.x1 + dxj * t;
          const projY = wj.y1 + dyj * t;
          const perpD = Math.hypot(projX - px, projY - py);
          const tol = Math.max(END_TOL, wj.thickness * 0.58 + 3);
          if (perpD <= tol) {
            const signedToCenter = (projX - px) * ox + (projY - py) * oy;
            if (Math.abs(signedToCenter) <= wj.thickness * 0.7 + 4) {
              const targetExt = signedToCenter - (wj.thickness * 0.5) / Math.max(0.55, cross);
              if (!butt || targetExt < ext) {
                ext = targetExt;
                butt = true;
              }
            }
          }
        }
      }

      if (perpNeighbors.length > 0 && !butt) {
        // Pick highest-priority perpendicular neighbor
        let best = perpNeighbors[0];
        for (let k = 1; k < perpNeighbors.length; k++) {
          const cand = perpNeighbors[k];
          if (
            compareWallJoinPriority(
              cand.w,
              lens[cand.j],
              cand.j,
              cand.col,
              best.w,
              lens[best.j],
              best.j,
              best.col,
            ) > 0
          ) {
            best = cand;
          }
        }
        const maxPerpThick = perpNeighbors.reduce((m, p) => Math.max(m, p.w.thickness), 0);
        const cmp = compareWallJoinPriority(
          wi,
          li,
          i,
          selfCol,
          best.w,
          lens[best.j],
          best.j,
          best.col,
        );
        const signedToCenter = (best.qx - px) * ox + (best.qy - py) * oy;
        if (cmp > 0) {
          // Winner wall: if collinear run passes through, stop cleanly at midpoint; else extend to outer corner face!
          if (!selfCol) {
            ext = signedToCenter + maxPerpThick * 0.5;
          }
        } else {
          // Butting wall: stop strictly flush against winner wall's inner face (zero overlap, zero Z-fighting!)
          ext = signedToCenter - best.w.thickness * 0.5;
          butt = true;
          // At a clean equal-height 90° L-corner, record exposed outer face so exterior plaster wraps over winner's end cap
          if (
            perpNeighbors.length === 1 &&
            !best.col &&
            best.w.material !== 'glass' &&
            best.w.material !== 'hedge' &&
            Math.abs(defaultWallHeightM(wi) - defaultWallHeightM(best.w)) < 0.08
          ) {
            const jInX = best.eJ === 0 ? uxs[best.j] : -uxs[best.j];
            const jInY = best.eJ === 0 ? uys[best.j] : -uys[best.j];
            const fnx = -uys[i];
            const fny = uxs[i];
            const dFront = fnx * jInX + fny * jInY;
            const wrapSide: WallPlasterSide | undefined =
              dFront < -0.5 ? 'front' : dFront > 0.5 ? 'back' : undefined;
            if (wrapSide) {
              if (eI === 0) {
                jRec.outerWrapStartSide = wrapSide;
                jRec.outerWrapStartPx = best.w.thickness;
              } else {
                jRec.outerWrapEndSide = wrapSide;
                jRec.outerWrapEndPx = best.w.thickness;
              }
            }
          }
        }
      } else if (hitOblique && !selfCol && !butt) {
        // Taper trim cleanly into the cylindrical angled corner pier
        butt = true;
      }

      if (eI === 0) {
        jRec.extStartPx = ext;
        jRec.buttStart = butt;
        jRec.collinearStart = collinear;
      } else {
        jRec.extEndPx = ext;
        jRec.buttEnd = butt;
        jRec.collinearEnd = collinear;
      }
    }

    // Guard against inverting very short wall stubs
    if (li + jRec.extStartPx + jRec.extEndPx < 4) {
      const avail = Math.max(0, li - 4);
      const shrink = -(jRec.extStartPx + jRec.extEndPx);
      if (shrink > 0) {
        const ratio = avail / shrink;
        if (jRec.extStartPx < 0) jRec.extStartPx *= ratio;
        if (jRec.extEndPx < 0) jRec.extEndPx *= ratio;
      }
    }
  }

  return { joins, angledPosts };
}

/** Preview-align a doorway, double door, or window frame directly onto the nearest wall segment */
export function snapOpeningToWall(
  walls: WallSegment[],
  item: FurnitureItem,
  tolerance = 40,
): { item: FurnitureItem; wallIndex: number; snapped: boolean } {
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  const targetLvl = item.level ?? 0;
  let bestIdx = -1;
  let bestDist = tolerance;
  let bestT = 0.5;
  for (let i = 0; i < walls.length; i++) {
    const wl = walls[i];
    if ((wl.level ?? 0) !== targetLvl) continue;
    const dx = wl.x2 - wl.x1;
    const dy = wl.y2 - wl.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 36 * 36) continue;
    const t = Math.max(0, Math.min(1, ((cx - wl.x1) * dx + (cy - wl.y1) * dy) / lenSq));
    const px = wl.x1 + dx * t;
    const py = wl.y1 + dy * t;
    const d = Math.hypot(cx - px, cy - py);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
      bestT = t;
    }
  }
  if (bestIdx < 0) return { item, wallIndex: -1, snapped: false };
  const wl = walls[bestIdx];
  const dx = wl.x2 - wl.x1;
  const dy = wl.y2 - wl.y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const halfGap = Math.min(item.w / 2, Math.max(24, len * 0.44));
  const centerS = Math.max(halfGap, Math.min(len - halfGap, bestT * len));
  const snapCx = wl.x1 + ux * centerS;
  const snapCy = wl.y1 + uy * centerS;
  return {
    item: {
      ...item,
      x: Math.round(snapCx - item.w / 2),
      y: Math.round(snapCy - item.h / 2),
      rotation: Math.atan2(dy, dx),
    },
    wallIndex: bestIdx,
    snapped: true,
  };
}

/** True when a wall segment can host a wall-only free-size window cutout (`solid` or `brick`). */
export function isWallWindowTarget(wall: WallSegment): boolean {
  return (
    !wall.id.startsWith('win_') &&
    (wall.material === 'solid' || wall.material === 'brick' || wall.material === 'cement')
  );
}

/**
 * Snaps a slim wall-mounted fixture (e.g. radiator or whiteboard) flush onto whichever face
 * (`front` or `back`) of the nearest wall the cursor sits on, orienting local `+Z` outward.
 */
export function snapWallMountToWall(
  walls: WallSegment[],
  item: FurnitureItem,
  opts?: { tolerance?: number; allowWindowWalls?: boolean; faceGapPx?: number },
): { item: FurnitureItem; wallIndex: number; side: WallPlasterSide; snapped: boolean } {
  const tolerance = opts?.tolerance ?? 44;
  const allowWindowWalls = opts?.allowWindowWalls ?? true;
  const faceGapPx = opts?.faceGapPx ?? 1.8;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  const targetLvl = item.level ?? 0;

  let bestIdx = -1;
  let bestDist = tolerance;
  let bestT = 0.5;
  let bestSide: WallPlasterSide = 'front';

  for (let i = 0; i < walls.length; i++) {
    const wl = walls[i];
    if ((wl.level ?? 0) !== targetLvl) continue;
    const isWin = wl.id.startsWith('win_');
    if (isWin && !allowWindowWalls) continue;
    if (
      !isWin &&
      wl.material !== 'solid' &&
      wl.material !== 'brick' &&
      wl.material !== 'cement' &&
      wl.material !== 'half'
    ) {
      continue;
    }
    const dx = wl.x2 - wl.x1;
    const dy = wl.y2 - wl.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 24 * 24) continue;
    const len = Math.sqrt(lenSq);
    const t = Math.max(0, Math.min(1, ((cx - wl.x1) * dx + (cy - wl.y1) * dy) / lenSq));
    const px = wl.x1 + dx * t;
    const py = wl.y1 + dy * t;
    const d = Math.hypot(cx - px, cy - py);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
      bestT = t;
      const frontNx = -dy / len;
      const frontNy = dx / len;
      const signed = (cx - px) * frontNx + (cy - py) * frontNy;
      bestSide = signed < 0 ? 'back' : 'front';
    }
  }

  if (bestIdx < 0) {
    return { item, wallIndex: -1, side: 'front', snapped: false };
  }

  const wl = walls[bestIdx];
  const dx = wl.x2 - wl.x1;
  const dy = wl.y2 - wl.y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const frontNx = -uy;
  const frontNy = ux;
  const sideSign = bestSide === 'back' ? -1 : 1;
  const margin = Math.min(item.w / 2, len * 0.48);
  const centerS = Math.max(margin, Math.min(len - margin, bestT * len));
  const offset = wl.thickness / 2 + item.h / 2 + faceGapPx;
  const snapCx = wl.x1 + ux * centerS + frontNx * sideSign * offset;
  const snapCy = wl.y1 + uy * centerS + frontNy * sideSign * offset;
  const rot = bestSide === 'front' ? Math.atan2(uy, ux) : Math.atan2(-uy, -ux);

  return {
    item: {
      ...item,
      x: Number((snapCx - item.w / 2).toFixed(1)),
      y: Number((snapCy - item.h / 2).toFixed(1)),
      rotation: rot,
    },
    wallIndex: bestIdx,
    side: bestSide,
    snapped: true,
  };
}

/**
 * Builds a flush wall-mounted `free_whiteboard` `FurnitureItem` from normalized effective wall
 * coordinates `[u1, u2]`, bottom height `mountY`, and vertical height `heightM`.
 */
export function computeWallMountedBoardItem(opts: {
  id?: string;
  wall: WallSegment;
  join?: WallEndJoin;
  side: WallPlasterSide;
  u1: number;
  u2: number;
  heightM: number;
  mountY: number;
  color: string;
  accent?: string;
  level?: StoryLevel;
  minWidthPx?: number;
}): FurnitureItem {
  const { wall, join, side, color, accent, level } = opts;
  const f = getEffectiveWallFrame(wall, join);
  const lo = Math.max(0, Math.min(1, Math.min(opts.u1, opts.u2)));
  const hi = Math.max(0, Math.min(1, Math.max(opts.u1, opts.u2)));
  const minW = Math.min(opts.minWidthPx ?? 16, Math.max(8, f.effLenPx));
  let s1 = lo * f.effLenPx;
  let s2 = hi * f.effLenPx;
  if (s2 - s1 < minW) {
    const mid = (s1 + s2) / 2;
    s1 = Math.max(0, mid - minW / 2);
    s2 = Math.min(f.effLenPx, s1 + minW);
    s1 = Math.max(0, s2 - minW);
  }
  const boardW = Math.max(8, Number((s2 - s1).toFixed(1)));
  const boardDepth = 6;
  const midS = (s1 + s2) / 2;
  const sideSign = side === 'back' ? -1 : 1;
  // Sit proud of both bare wall and optional 2.4cm one-sided plaster coat
  const offset = wall.thickness / 2 + boardDepth / 2 + 1.5;
  const cx = f.effX1 + f.ux * midS + f.frontNx * sideSign * offset;
  const cy = f.effY1 + f.uy * midS + f.frontNy * sideSign * offset;
  const rot = side === 'front' ? Math.atan2(f.uy, f.ux) : Math.atan2(-f.uy, -f.ux);
  const wallH = defaultWallHeightM(wall);
  const safeH = Number(Math.max(0.3, Math.min(Math.max(0.35, wallH - 0.16), opts.heightM)).toFixed(2));
  const safeMount = Number(
    Math.max(0.12, Math.min(Math.max(0.12, wallH - safeH - 0.06), opts.mountY)).toFixed(2),
  );
  const lvl = level ?? wall.level;

  return {
    id: opts.id ?? makeId('item'),
    kind: 'free_whiteboard',
    x: Number((cx - boardW / 2).toFixed(1)),
    y: Number((cy - boardDepth / 2).toFixed(1)),
    w: boardW,
    h: boardDepth,
    rotation: rot,
    color,
    accent: accent ?? '#C2C8CE',
    solid: false,
    heightM: safeH,
    mountY: safeMount,
    ...(lvl === 1 || lvl === 2 ? { level: lvl } : {}),
  };
}

export interface StairChainSnapResult {
  item: FurnitureItem;
  snapped: boolean;
  /** 1-based flight index when chained (e.g. 2 for 1→2m, 3 for 2→3m reaching Floor 2) */
  flightNumber?: number;
  /** Resulting top elevation (meters above this item's story base) */
  topElevM?: number;
  /** Type of chain attachment for UI feedback */
  snapMode?: 'straight' | 'l_turn' | 'u_turn' | 'landing' | 'landing_extend' | 'below';
}

function normAngleDiff(a: number, b: number): number {
  let d = ((a - b) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
  return Math.abs(d);
}

/**
 * Auto-snaps modular stone `stairs` (1.0m rise each) and turning landing `platform`s into seamless
 * straight, 90° L-turn, or 180° U-turn switchback staircases.
 *
 * Typical U-turn switchback flow:
 * 1. Chain 2 or 3 `stairs` flights back-to-back (`0 → 1 → 2m` or `0 → 1 → 2 → 3m`).
 * 2. Snap a `platform` landing flush onto the top of the last flight — left-flush, right-flush
 *    (leaving room right beside the incoming flight for a parallel return run!), or centered.
 *    Additional `platform`s also snap edge-to-edge at the exact same height.
 * 3. Place the next `stairs` flight off ANY edge of the landing — including right beside the
 *    incoming flight heading 180° upward (U-turn switchback) or 90° sideways (L-turn). The snap
 *    avoids overlapping the incoming flight and even auto-orients outward when hovering past an edge.
 */
export function snapStairChain(
  furniture: FurnitureItem[],
  item: FurnitureItem,
  maxDistPx = 124,
): StairChainSnapResult {
  if (item.kind !== 'stairs' && item.kind !== 'platform') {
    return { item, snapped: false };
  }
  const itLvl: StoryLevel = item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  const candRot = item.rotation ?? 0;

  let bestScore = maxDistPx;
  let best: {
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
    baseElevM: number;
    snapMode: StairChainSnapResult['snapMode'];
  } | null = null;

  if (item.kind === 'stairs') {
    for (let i = 0; i < furniture.length; i++) {
      const prev = furniture[i];
      if (prev.id === item.id) continue;
      const pLvl: StoryLevel = prev.level === 2 ? 2 : prev.level === 1 ? 1 : 0;
      if (pLvl !== itLvl) continue;

      if (prev.kind === 'stairs') {
        const pRot = prev.rotation ?? 0;
        const pfx = -Math.sin(pRot);
        const pfy = Math.cos(pRot);
        const pcx = prev.x + prev.w / 2;
        const pcy = prev.y + prev.h / 2;
        const topX = pcx + pfx * (prev.h / 2);
        const topY = pcy + pfy * (prev.h / 2);
        const botX = pcx - pfx * (prev.h / 2);
        const botY = pcy - pfy * (prev.h / 2);
        const prevBase = typeof prev.baseElevM === 'number' ? prev.baseElevM : 0;
        const nextBase = Math.min(6, Number((prevBase + STAIR_FLIGHT_RISE_M).toFixed(2)));
        const angDiff = normAngleDiff(candRot, pRot);
        const isSameDir = angDiff < 0.95;
        const isLTurn = angDiff >= 0.95 && angDiff < 2.2;

        // 1. Continue UP straight back-to-back off `prev` top step (only when facing same direction,
        //    so a user who rotated 180° for a U-turn off a landing is never yanked back!)
        const straightCx = topX + pfx * (item.h / 2);
        const straightCy = topY + pfy * (item.h / 2);
        const dStraight = Math.hypot(cx - straightCx, cy - straightCy);
        const dTop = Math.hypot(cx - topX, cy - topY);

        if (isSameDir && Math.min(dStraight, dTop + 14) < bestScore) {
          // Ensure candidate isn't hovering behind the bottom entry step or far off to the side
          const alongPrev = (cx - pcx) * pfx + (cy - pcy) * pfy;
          const lateralPrev = Math.abs((cx - pcx) * Math.cos(pRot) + (cy - pcy) * Math.sin(pRot));
          if (alongPrev > prev.h * 0.15 && lateralPrev < prev.w * 0.82) {
            bestScore = Math.min(dStraight, dTop + 14);
            best = {
              x: Math.round(straightCx - item.w / 2),
              y: Math.round(straightCy - item.h / 2),
              w: item.w,
              h: item.h,
              rotation: pRot,
              baseElevM: nextBase,
              snapMode: 'straight',
            };
          }
        } else if (isLTurn) {
          // 2. Continue UP with 90° L-turn right off `prev` top edge
          const cfx = -Math.sin(candRot);
          const cfy = Math.cos(candRot);
          const turnCx = topX + pfx * (item.w / 2) + cfx * (item.h / 2);
          const turnCy = topY + pfy * (item.w / 2) + cfy * (item.h / 2);
          const dTurn = Math.hypot(cx - turnCx, cy - turnCy);
          if (dTurn < bestScore) {
            bestScore = dTurn;
            best = {
              x: Math.round(turnCx - item.w / 2),
              y: Math.round(turnCy - item.h / 2),
              w: item.w,
              h: item.h,
              rotation: candRot,
              baseElevM: nextBase,
              snapMode: 'l_turn',
            };
          }
        }

        // 3. Prepend DOWN before an already-elevated flight's bottom step (same direction only)
        if (prevBase >= STAIR_FLIGHT_RISE_M - 0.01 && isSameDir) {
          const belowCx = botX - pfx * (item.h / 2);
          const belowCy = botY - pfy * (item.h / 2);
          const dBelow = Math.hypot(cx - belowCx, cy - belowCy);
          const lateralPrev = Math.abs((cx - pcx) * Math.cos(pRot) + (cy - pcy) * Math.sin(pRot));
          if (dBelow < bestScore && lateralPrev < prev.w * 0.72) {
            bestScore = dBelow;
            best = {
              x: Math.round(belowCx - item.w / 2),
              y: Math.round(belowCy - item.h / 2),
              w: item.w,
              h: item.h,
              rotation: pRot,
              baseElevM: Math.max(0, Number((prevBase - STAIR_FLIGHT_RISE_M).toFixed(2))),
              snapMode: 'below',
            };
          }
        }
      } else if (prev.kind === 'platform') {
        // 4. Continue UP departing outward from ANY edge of a turning landing platform
        //    (straight, 90° L-turn, OR 180° U-turn switchback right alongside an incoming flight!)
        const pRot = prev.rotation ?? 0;
        const pCos = Math.cos(pRot);
        const pSin = Math.sin(pRot);
        const pcx = prev.x + prev.w / 2;
        const pcy = prev.y + prev.h / 2;
        const platBase = typeof prev.baseElevM === 'number' ? prev.baseElevM : 0;
        const platTop = Math.min(6, Number((platBase + STAIR_FLIGHT_RISE_M).toFixed(2)));
        const hw = prev.w / 2;
        const hh = prev.h / 2;

        // Cursor center in platform local coordinates
        const cdx = cx - pcx;
        const cdy = cy - pcy;
        const clx = cdx * pCos + cdy * pSin;
        const cly = -cdx * pSin + cdy * pCos;

        // Candidate's current climbing forward direction & bottom entry in platform local coords
        const cfx = -Math.sin(candRot);
        const cfy = Math.cos(candRot);
        const lfx = cfx * pCos + cfy * pSin;
        const lfy = -cfx * pSin + cfy * pCos;
        const botDx = cx - cfx * (item.h / 2) - pcx;
        const botDy = cy - cfy * (item.h / 2) - pcy;
        const blx = botDx * pCos + botDy * pSin;
        const bly = -botDx * pSin + botDy * pCos;

        // Collect flights feeding INTO this landing edge (so U-turn flights snap cleanly beside them!)
        const incomingByEdge: Record<number, Array<{ min: number; max: number; center: number }>> = {
          0: [],
          1: [],
          2: [],
          3: [],
        };
        for (let j = 0; j < furniture.length; j++) {
          const st = furniture[j];
          if (st.id === item.id || st.kind !== 'stairs') continue;
          const sLvl: StoryLevel = st.level === 2 ? 2 : st.level === 1 ? 1 : 0;
          if (sLvl !== itLvl) continue;
          const sTop = Number(((typeof st.baseElevM === 'number' ? st.baseElevM : 0) + STAIR_FLIGHT_RISE_M).toFixed(2));
          if (Math.abs(sTop - platTop) > 0.35) continue;
          const sRot = st.rotation ?? 0;
          const sfx = -Math.sin(sRot);
          const sfy = Math.cos(sRot);
          const sTopX = st.x + st.w / 2 + sfx * (st.h / 2);
          const sTopY = st.y + st.h / 2 + sfy * (st.h / 2);
          const slx = (sTopX - pcx) * pCos + (sTopY - pcy) * pSin;
          const sly = -(sTopX - pcx) * pSin + (sTopY - pcy) * pCos;
          const slfx = sfx * pCos + sfy * pSin;
          const slfy = -sfx * pSin + sfy * pCos;
          const shw = st.w / 2;
          if (Math.abs(sly - hh) <= 22 && slfy < -0.65 && Math.abs(slx) <= hw + shw) {
            incomingByEdge[0].push({ min: slx - shw, max: slx + shw, center: slx });
          } else if (Math.abs(sly + hh) <= 22 && slfy > 0.65 && Math.abs(slx) <= hw + shw) {
            incomingByEdge[1].push({ min: slx - shw, max: slx + shw, center: slx });
          } else if (Math.abs(slx - hw) <= 22 && slfx < -0.65 && Math.abs(sly) <= hh + shw) {
            incomingByEdge[2].push({ min: sly - shw, max: sly + shw, center: sly });
          } else if (Math.abs(slx + hw) <= 22 && slfx > 0.65 && Math.abs(sly) <= hh + shw) {
            incomingByEdge[3].push({ min: sly - shw, max: sly + shw, center: sly });
          }
        }

        const edges = [
          { idx: 0, nx: 0, ny: 1, edgePos: hh, halfSpan: hw, botDist: Math.abs(bly - hh), botAlong: blx, cOut: cly - hh, cAlong: clx, axis: 'y' as const },
          { idx: 1, nx: 0, ny: -1, edgePos: -hh, halfSpan: hw, botDist: Math.abs(bly + hh), botAlong: blx, cOut: -hh - cly, cAlong: clx, axis: 'y' as const },
          { idx: 2, nx: 1, ny: 0, edgePos: hw, halfSpan: hh, botDist: Math.abs(blx - hw), botAlong: bly, cOut: clx - hw, cAlong: cly, axis: 'x' as const },
          { idx: 3, nx: -1, ny: 0, edgePos: -hw, halfSpan: hh, botDist: Math.abs(blx + hw), botAlong: bly, cOut: -hw - clx, cAlong: cly, axis: 'x' as const },
        ];

        const clampAlong = (val: number, halfSpan: number) => {
          const margin = halfSpan - item.w / 2;
          if (margin <= 0) return 0;
          return Math.max(-margin, Math.min(margin, val));
        };

        for (const e of edges) {
          const facingOut = lfx * e.nx + lfy * e.ny > 0.7;
          const wnx = e.nx * pCos - e.ny * pSin;
          const wny = e.nx * pSin + e.ny * pCos;
          const autoOutRot = Math.atan2(-wnx, wny);

          let useRot = candRot;
          let rawAlong = e.botAlong;
          let edgeDist = e.botDist;
          let isAutoOriented = false;

          if (facingOut) {
            if (e.botDist > 76 || Math.abs(e.botAlong) > e.halfSpan + 36) continue;
          } else {
            // Auto-orient outward when cursor hovers cleanly outside this landing edge!
            // Makes L-turn (90°) & U-turn (180° return beside incoming stairs) effortless even before pressing R.
            if (e.cOut < 6 || e.cOut > item.h + 56 || Math.abs(e.cAlong) > e.halfSpan + 28) continue;
            useRot = autoOutRot;
            rawAlong = e.cAlong;
            edgeDist = Math.abs(e.cOut - item.h / 2);
            isAutoOriented = true;
          }

          const inc = incomingByEdge[e.idx];
          let snapAlong = clampAlong(rawAlong, e.halfSpan);
          let hasIncomingOnEdge = inc.length > 0;

          if (hasIncomingOnEdge) {
            // If auto-orienting while hovering right on top of the incoming flight, skip it so we don't fight straight chains
            const insideIncoming = inc.some(
              (span) => rawAlong > span.min + 10 && rawAlong < span.max - 10,
            );
            if (isAutoOriented && insideIncoming && e.halfSpan * 2 < item.w * 1.65) {
              continue;
            }
            // Shift flush alongside the incoming flight so U-turn switchback stairs sit side-by-side with 0 overlap!
            for (const span of inc) {
              const leftEdge = snapAlong - item.w / 2;
              const rightEdge = snapAlong + item.w / 2;
              const overlaps = leftEdge < span.max - 0.1 && rightEdge > span.min + 0.1;
              const rightCand = span.max + item.w / 2;
              const leftCand = span.min - item.w / 2;
              const rightFits = rightCand + item.w / 2 <= e.halfSpan + 10;
              const leftFits = leftCand - item.w / 2 >= -e.halfSpan - 10;
              if (overlaps) {
                if (rightFits && leftFits) {
                  snapAlong = rawAlong >= span.center ? rightCand : leftCand;
                } else if (rightFits) {
                  snapAlong = rightCand;
                } else if (leftFits) {
                  snapAlong = leftCand;
                } else {
                  // Narrow custom landing: allow small overhang beside incoming flight if user holds to that side
                  const preferRight = rawAlong >= span.center;
                  const cand = preferRight ? rightCand : leftCand;
                  if (Math.abs(cand) <= e.halfSpan + item.w * 0.15) {
                    snapAlong = cand;
                  }
                }
              } else if (rightFits && Math.abs(leftEdge - span.max) <= 14) {
                // Magnetic 0px seam lock right alongside the incoming flight
                snapAlong = rightCand;
              } else if (leftFits && Math.abs(rightEdge - span.min) <= 14) {
                snapAlong = leftCand;
              }
            }
            // If cursor is clearly directly over the incoming flight while auto-orienting, only snap if shifted cleanly beside it
            if (isAutoOriented && insideIncoming && Math.abs(rawAlong - snapAlong) > item.w * 0.92) {
              continue;
            }
          }

          const snapLx = e.axis === 'y' ? snapAlong : e.edgePos;
          const snapLy = e.axis === 'y' ? e.edgePos : snapAlong;
          const ufx = -Math.sin(useRot);
          const ufy = Math.cos(useRot);
          const worldEdgeX = pcx + snapLx * pCos - snapLy * pSin;
          const worldEdgeY = pcy + snapLx * pSin + snapLy * pCos;
          const sCx = worldEdgeX + ufx * (item.h / 2);
          const sCy = worldEdgeY + ufy * (item.h / 2);
          const centerDist = Math.hypot(cx - sCx, cy - sCy);
          // Give landing edges strong priority over lower flights right beside them
          const score = isAutoOriented
            ? Math.min(edgeDist + 10, centerDist + 4)
            : Math.min(edgeDist + 2, centerDist);

          if (score < bestScore) {
            bestScore = score;
            const snapMode: StairChainSnapResult['snapMode'] = hasIncomingOnEdge
              ? 'u_turn'
              : Object.values(incomingByEdge).some((arr) => arr.length > 0) &&
                  (incomingByEdge[e.idx ^ 1]?.length ?? 0) === 0
                ? 'l_turn'
                : 'straight';
            best = {
              x: Math.round(sCx - item.w / 2),
              y: Math.round(sCy - item.h / 2),
              w: item.w,
              h: item.h,
              rotation: useRot,
              baseElevM: platTop,
              snapMode,
            };
          }
        }
      }
    }
  } else {
    // `platform` turning landing snapping:
    // A) Flush onto the top edge of any `stairs` flight (left-flush, right-flush for U-turns, or centered!)
    // B) Edge-to-edge onto an existing `platform` at the EXACT same height (for wider / L-shape landings!)
    const shortSide = Math.min(item.w, item.h);
    const longSide = Math.max(item.w, item.h);

    for (let i = 0; i < furniture.length; i++) {
      const prev = furniture[i];
      if (prev.id === item.id) continue;
      const pLvl: StoryLevel = prev.level === 2 ? 2 : prev.level === 1 ? 1 : 0;
      if (pLvl !== itLvl) continue;
      const prevBase = typeof prev.baseElevM === 'number' ? prev.baseElevM : 0;

      if (prev.kind === 'stairs') {
        const pRot = prev.rotation ?? 0;
        const pfx = -Math.sin(pRot);
        const pfy = Math.cos(pRot);
        const prx = Math.cos(pRot);
        const pry = Math.sin(pRot);
        const pcx = prev.x + prev.w / 2;
        const pcy = prev.y + prev.h / 2;
        const topX = pcx + pfx * (prev.h / 2);
        const topY = pcy + pfy * (prev.h / 2);

        // Keep cardinal-aligned platforms rotation=0 with swapped (w, h) so 4-corner free resizing always works!
        const isEastWest = Math.abs(pfx) > 0.99;
        const isNorthSouth = Math.abs(pfy) > 0.99;
        const platDepth = shortSide;
        const platSpan = longSide;
        const outW = isEastWest ? platDepth : isNorthSouth ? platSpan : item.w;
        const outH = isEastWest ? platSpan : isNorthSouth ? platDepth : item.h;
        const outRot = isEastWest || isNorthSouth ? 0 : pRot;

        // 3 magnetic alignments along top edge: centered, flush-left (room to turn right), flush-right (room to turn left)
        const effSpan = isEastWest || isNorthSouth ? platSpan : item.w;
        const effDepth = isEastWest || isNorthSouth ? platDepth : item.h;
        const shift = Math.max(0, (effSpan - prev.w) / 2);
        const offsets = shift > 6 ? [0, shift, -shift] : [0];

        for (const off of offsets) {
          const candCx = topX + pfx * (effDepth / 2) + prx * off;
          const candCy = topY + pfy * (effDepth / 2) + pry * off;
          const d = Math.hypot(cx - candCx, cy - candCy);
          if (d < bestScore) {
            bestScore = d;
            best = {
              x: Math.round(candCx - outW / 2),
              y: Math.round(candCy - outH / 2),
              w: outW,
              h: outH,
              rotation: outRot,
              baseElevM: prevBase,
              snapMode: 'landing',
            };
          }
        }
      } else if (prev.kind === 'platform') {
        const pRot = prev.rotation ?? 0;
        const normPRot = Math.abs(((pRot % Math.PI) + Math.PI) % Math.PI);
        if (normPRot > 0.05 && Math.abs(normPRot - Math.PI) > 0.05) continue;
        const pcx = prev.x + prev.w / 2;
        const pcy = prev.y + prev.h / 2;
        const iw = item.w;
        const ih = item.h;
        const cands = [
          // East & West extensions (match Y top/bottom/center)
          { x: prev.x + prev.w, y: prev.y },
          { x: prev.x + prev.w, y: prev.y + prev.h - ih },
          { x: prev.x - iw, y: prev.y },
          { x: prev.x - iw, y: prev.y + prev.h - ih },
          // South & North extensions (match X left/right/center)
          { x: prev.x, y: prev.y + prev.h },
          { x: prev.x + prev.w - iw, y: prev.y + prev.h },
          { x: prev.x, y: prev.y - ih },
          { x: prev.x + prev.w - iw, y: prev.y - ih },
        ];
        // Also centered on each side if sizes differ
        if (prev.w !== iw || prev.h !== ih) {
          cands.push(
            { x: prev.x + prev.w, y: Math.round(pcy - ih / 2) },
            { x: prev.x - iw, y: Math.round(pcy - ih / 2) },
            { x: Math.round(pcx - iw / 2), y: prev.y + prev.h },
            { x: Math.round(pcx - iw / 2), y: prev.y - ih },
          );
        }
        for (const c of cands) {
          const d = Math.hypot(cx - (c.x + iw / 2), cy - (c.y + ih / 2)) + 10;
          if (d < bestScore) {
            bestScore = d;
            best = {
              x: Math.round(c.x),
              y: Math.round(c.y),
              w: iw,
              h: ih,
              rotation: 0,
              baseElevM: prevBase,
              snapMode: 'landing_extend',
            };
          }
        }
      }
    }
  }

  if (!best) return { item, snapped: false };
  const topElevM = Number((best.baseElevM + STAIR_FLIGHT_RISE_M).toFixed(2));
  const flightNumber = Math.round(topElevM / STAIR_FLIGHT_RISE_M);
  return {
    item: {
      ...item,
      x: best.x,
      y: best.y,
      w: best.w,
      h: best.h,
      rotation: best.rotation,
      ...(best.baseElevM > 0.001 ? { baseElevM: best.baseElevM } : { baseElevM: undefined }),
    },
    snapped: true,
    flightNumber,
    topElevM,
    snapMode: best.snapMode,
  };
}

export const FLOOR_ELEV_PRESETS: Array<{ value: number; steps: number; labelFa: string; labelEn: string }> = [
  { value: 0, steps: 0, labelFa: 'هم‌کف (حیاط)', labelEn: '0m Yard' },
  { value: 0.15, steps: 1, labelFa: '۱ پله (15cm)', labelEn: '1 Step' },
  { value: 0.3, steps: 2, labelFa: '۲ پله (30cm)', labelEn: '2 Steps' },
  { value: 0.45, steps: 3, labelFa: '۳ پله (45cm)', labelEn: '3 Steps' },
  { value: 0.6, steps: 4, labelFa: '۴ پله (60cm)', labelEn: '4 Steps' },
  { value: 0.75, steps: 5, labelFa: '۵ پله (75cm)', labelEn: '5 Steps' },
];

/**
 * Raises or lowers all non-yard building floor slabs (`index >= 1`, excluding lawns & pools)
 * uniformly across stories so a 1-, 2-, or 3-story school building elevates cleanly above the yard
 * while preserving exact 3.0m floor-to-floor spacing.
 */
export function setSchoolBuildingElevation(
  floors: FloorRegion[],
  rawElevM: number,
): { floors: FloorRegion[]; count: number } {
  const clamped = Number(Math.max(0, Math.min(1.8, rawElevM)).toFixed(2));
  let count = 0;
  const next = floors.map((fl, idx) => {
    if (idx === 0) return fl;
    if (isOutdoorGroundSurface(fl.surface)) return fl;
    count++;
    const copy: FloorRegion = { ...fl };
    if (clamped > 0.005) {
      copy.elevM = clamped;
    } else {
      delete copy.elevM;
    }
    return copy;
  });
  return { floors: next, count };
}

/**
 * Raises or lowers the explicit foundation base elevation (`WallSegment.baseElevM`) of ALL
 * building walls uniformly across stories so even walls drawn without a `FloorRegion` slab
 * underneath sit at the exact same plinth height (e.g. +0.45m = 3 steps).
 */
export function setAllWallsBaseElevation(
  walls: WallSegment[],
  rawElevM: number,
  options?: { includeHedges?: boolean },
): { walls: WallSegment[]; count: number } {
  const clamped = Number(Math.max(0, Math.min(2.0, rawElevM)).toFixed(2));
  const includeHedges = options?.includeHedges ?? false;
  let count = 0;
  const next = walls.map((wl) => {
    if (!includeHedges && wl.material === 'hedge') return wl;
    count++;
    const copy: WallSegment = { ...wl };
    if (clamped > 0.005) {
      copy.baseElevM = clamped;
    } else {
      delete copy.baseElevM;
    }
    return copy;
  });
  return { walls: next, count };
}

/** Default header bottom Y (meters above door base) where an overhead wall lintel begins seamlessly. */
export function getDoorHeaderBottomM(kind: FurnitureKind | string): number {
  switch (kind) {
    case 'single_door':
      return 2.27;
    case 'iron_door':
    case 'iron_glass_door':
      return 2.31;
    case 'iron_double_door':
      return 2.96; // Above forged iron transom grille
    case 'double_door':
      return 3.02; // Above glazed wooden transom window
    case 'doorway':
    default:
      return 2.26;
  }
}

export interface DoorLintelCoat {
  side: 'front' | 'back'; // In door local frame (+Z = front, -Z = back)
  color: string;
  finish: 'plaster' | 'brick';
  y1M: number; // Relative to door base (meters)
  y2M: number; // Relative to door base (meters)
}

export interface DoorLintelSpec {
  /** Span center offset along door local +X axis (map px) */
  centerOffsetPx: number;
  /** Lateral offset along door local +Z axis to match flanking wall centerline (map px) */
  perpOffsetPx: number;
  /** Total span width between flanking wall stub ends (map px) */
  spanPx: number;
  /** Wall thickness (map px) */
  thicknessPx: number;
  material: 'solid' | 'brick' | 'cement';
  color?: string;
  isOuter: boolean;
  isClassPlaster: boolean;
  /** Lintel bottom Y relative to door base (meters) */
  botYRelM: number;
  /** Lintel top Y relative to door base (meters, matching flanking wall top) */
  topYRelM: number;
  /** Matching one-sided plaster / brick coats bridging across the overhead door lintel */
  coats: DoorLintelCoat[];
}

function resolveEffectiveWallHeightM(wl: WallSegment): number {
  if (typeof wl.heightM === 'number' && Number.isFinite(wl.heightM)) {
    return Math.max(0.8, Math.min(6.5, wl.heightM));
  }
  if (wl.material === 'brick' || wl.material === 'cement') return 2.92;
  if (wl.id.startsWith('cls_wall_')) return 2.92;
  if (wl.id.includes('outer_')) return 2.45;
  return 2.15;
}

/**
 * Finds collinear flanking wall stub(s) beside a placed door (`isDoorKind`) so the 3D renderer
 * keeps a continuous solid/brick header wall (lintel) ABOVE the door frame instead of leaving an
 * open slot up to the sky. Works seamlessly for both newly placed AND existing saved doors while
 * keeping the doorway 100% open & walkable for collision and pathfinding!
 */
export function findDoorFlankingWallLintel(
  walls: WallSegment[],
  door: Pick<FurnitureItem, 'kind' | 'x' | 'y' | 'w' | 'h' | 'rotation' | 'level'>,
  doorBaseElevM: number,
  resolveWallBaseElevM: (wall: WallSegment) => number,
): DoorLintelSpec | null {
  if (!isDoorKind(door.kind)) return null;
  const lvl: StoryLevel = door.level === 2 ? 2 : door.level === 1 ? 1 : 0;
  const cx = door.x + door.w / 2;
  const cy = door.y + door.h / 2;
  const rot = door.rotation ?? 0;
  const ux = Math.cos(rot);
  const uy = Math.sin(rot);
  const nx = -Math.sin(rot);
  const ny = Math.cos(rot);
  const halfW = door.w / 2;
  const reach = halfW + 52;

  interface FlankHit {
    wall: WallSegment;
    edgeS: number;
    touchIsEnd: boolean; // true if wall's (x2,y2) is the edge facing the door
    dotSign: 1 | -1; // +1 if wall +X matches door +X
    perp: number;
    mat: 'solid' | 'brick' | 'cement';
    topAbsM: number;
  }

  let leftHit: FlankHit | null = null;
  let rightHit: FlankHit | null = null;

  for (let i = 0; i < walls.length; i++) {
    const wl = walls[i];
    const wlLvl: StoryLevel = wl.level === 2 ? 2 : wl.level === 1 ? 1 : 0;
    if (wlLvl !== lvl) continue;
    let mat: 'solid' | 'brick' | 'cement' | null = null;
    if (wl.material === 'brick') mat = 'brick';
    else if (wl.material === 'cement') mat = 'cement';
    else if (wl.material === 'solid') mat = 'solid';
    else if (
      wl.material === 'glass' &&
      (wl.winBaseMaterial === 'brick' || wl.winBaseMaterial === 'cement' || wl.winBaseMaterial === 'solid')
    ) {
      mat = wl.winBaseMaterial;
    }
    if (!mat) continue;

    const dx = wl.x2 - wl.x1;
    const dy = wl.y2 - wl.y1;
    const wLen = Math.hypot(dx, dy);
    if (wLen < 6) continue;
    const wux = dx / wLen;
    const wuy = dy / wLen;
    const dot = wux * ux + wuy * uy;
    if (Math.abs(dot) < 0.94) continue;

    const sA = (wl.x1 - cx) * ux + (wl.y1 - cy) * uy;
    const sB = (wl.x2 - cx) * ux + (wl.y2 - cy) * uy;
    const pA = (wl.x1 - cx) * nx + (wl.y1 - cy) * ny;
    const pB = (wl.x2 - cx) * nx + (wl.y2 - cy) * ny;
    const perp = (pA + pB) / 2;
    if (Math.abs(perp) > 22) continue;

    const sMin = Math.min(sA, sB);
    const sMax = Math.max(sA, sB);

    // If a continuous solid wall already runs uninterrupted across the door, skip duplicate header
    if (sMin < -halfW * 0.4 && sMax > halfW * 0.4) return null;

    const dotSign: 1 | -1 = dot >= 0 ? 1 : -1;
    const topAbsM = resolveWallBaseElevM(wl) + resolveEffectiveWallHeightM(wl);

    if (sMax <= 10 && sMax >= -reach) {
      if (!leftHit || sMax > leftHit.edgeS) {
        leftHit = {
          wall: wl,
          edgeS: sMax,
          touchIsEnd: sB >= sA,
          dotSign,
          perp: sB >= sA ? pB : pA,
          mat,
          topAbsM,
        };
      }
    } else if (sMin >= -10 && sMin <= reach) {
      if (!rightHit || sMin < rightHit.edgeS) {
        rightHit = {
          wall: wl,
          edgeS: sMin,
          touchIsEnd: sB <= sA,
          dotSign,
          perp: sB <= sA ? pB : pA,
          mat,
          topAbsM,
        };
      }
    }
  }

  if (!leftHit && !rightHit) return null;

  const leftS = leftHit ? leftHit.edgeS : Math.min(rightHit!.edgeS - 20, -halfW);
  const rightS = rightHit ? rightHit.edgeS : Math.max(leftHit!.edgeS + 20, halfW);
  const spanPx = rightS - leftS;
  if (spanPx < 8) return null;

  const ref = leftHit ?? rightHit!;
  const botYRelM = getDoorHeaderBottomM(door.kind);
  const maxTopAbsM = Math.max(leftHit ? leftHit.topAbsM : 0, rightHit ? rightHit.topAbsM : 0);
  const topYRelM = maxTopAbsM - doorBaseElevM;
  if (topYRelM - botYRelM <= 0.04) return null;

  const perpOffsetPx =
    leftHit && rightHit ? (leftHit.perp + rightHit.perp) / 2 : ref.perp;
  const thicknessPx = Math.max(
    leftHit ? leftHit.wall.thickness : 0,
    rightHit ? rightHit.wall.thickness : 0,
  );

  // Carry over any one-sided plaster or brick coat touching the doorway cut on the flanking wall(s)
  const coats: DoorLintelCoat[] = [];
  const seenSideKey = new Set<string>();
  const collectCoats = (hit: FlankHit | null) => {
    if (!hit || !hit.wall.plasters || hit.wall.plasters.length === 0) return;
    const wlBase = resolveWallBaseElevM(hit.wall);
    const { baseY, topY } = getWallPlasterVerticalBounds(hit.wall);
    const vSpan = Math.max(0.05, topY - baseY);
    for (const p of hit.wall.plasters) {
      const touchesDoor = hit.touchIsEnd ? p.u2 >= 0.92 : p.u1 <= 0.08;
      if (!touchesDoor) continue;
      const pv1 = wlBase + baseY + (p.v1 ?? 0) * vSpan - doorBaseElevM;
      const pv2 = wlBase + baseY + (p.v2 ?? 1) * vSpan - doorBaseElevM;
      const y1M = Math.max(botYRelM, pv1);
      const y2M = Math.min(topYRelM, pv2);
      if (y2M - y1M < 0.03) continue;
      // If wall runs opposite to door local +X (dotSign === -1), front/back normal flips!
      const doorSide: 'front' | 'back' =
        hit.dotSign === 1 ? p.side : p.side === 'front' ? 'back' : 'front';
      const key = `${doorSide}:${p.color}:${p.finish ?? 'plaster'}:${y1M.toFixed(2)}:${y2M.toFixed(2)}`;
      if (seenSideKey.has(key)) continue;
      seenSideKey.add(key);
      coats.push({
        side: doorSide,
        color: p.color,
        finish: p.finish === 'brick' ? 'brick' : 'plaster',
        y1M,
        y2M,
      });
    }
  };
  collectCoats(leftHit);
  collectCoats(rightHit);

  return {
    centerOffsetPx: (leftS + rightS) / 2,
    perpOffsetPx,
    spanPx,
    thicknessPx,
    material: ref.mat,
    color: ref.wall.color,
    isOuter: ref.wall.id.includes('outer_'),
    isClassPlaster: ref.wall.id.startsWith('cls_wall_'),
    botYRelM,
    topYRelM,
    coats,
  };
}

/**
 * Finds the nearest raised `FloorRegion` (`elevM > 0.05`) OR raised `free_stage` / `stone_dais`
 * adjacent to a `step_stairs` entry staircase so dropping steps next to a raised school plinth
 * OR a custom yard stage auto-matches the exact rise height!
 */
export function findAdjacentRaisedFloorElev(
  floors: FloorRegion[],
  item: Pick<FurnitureItem, 'x' | 'y' | 'w' | 'h' | 'level'>,
  searchMarginPx = 56,
  furniture?: FurnitureItem[],
): number | null {
  const lvl: StoryLevel = item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  const rx = item.w / 2 + searchMarginPx;
  const ry = item.h / 2 + searchMarginPx;
  let bestDist = Infinity;
  let bestElev: number | null = null;
  for (let i = 1; i < floors.length; i++) {
    const fl = floors[i];
    const flLvl: StoryLevel = fl.level === 2 ? 2 : fl.level === 1 ? 1 : 0;
    if (flLvl !== lvl) continue;
    const ev = typeof fl.elevM === 'number' && Number.isFinite(fl.elevM) ? fl.elevM : 0;
    if (ev <= 0.05) continue;
    if (cx + rx < fl.x || cx - rx > fl.x + fl.w || cy + ry < fl.y || cy - ry > fl.y + fl.h) {
      continue;
    }
    const nearX = Math.max(fl.x, Math.min(fl.x + fl.w, cx));
    const nearY = Math.max(fl.y, Math.min(fl.y + fl.h, cy));
    const dist = Math.hypot(cx - nearX, cy - nearY);
    if (dist < bestDist) {
      bestDist = dist;
      bestElev = Number(Math.min(1.8, ev).toFixed(2));
    }
  }
  if (furniture) {
    for (let i = 0; i < furniture.length; i++) {
      const f = furniture[i];
      if (!isDaisOrStageKind(f.kind)) continue;
      const fLvl: StoryLevel = f.level === 2 ? 2 : f.level === 1 ? 1 : 0;
      if (fLvl !== lvl) continue;
      const ev =
        typeof f.heightM === 'number' && Number.isFinite(f.heightM) && f.heightM > 0.05
          ? f.heightM
          : f.kind === 'free_stage'
            ? 0.45
            : 0.22;
      if (cx + rx < f.x || cx - rx > f.x + f.w || cy + ry < f.y || cy - ry > f.y + f.h) {
        continue;
      }
      const nearX = Math.max(f.x, Math.min(f.x + f.w, cx));
      const nearY = Math.max(f.y, Math.min(f.y + f.h, cy));
      const dist = Math.hypot(cx - nearX, cy - nearY);
      if (dist < bestDist) {
        bestDist = dist;
        bestElev = Number(Math.min(1.8, ev).toFixed(2));
      }
    }
  }
  return bestElev;
}

export interface BuildRoomParams {
  x: number;
  y: number;
  w: number;
  h: number;
  wallMaterial: WallMaterial;
  wallColor?: string;
  wallHeightM?: number;
  level?: StoryLevel;
  elevM?: number;
  floorPresetIdx: number;
  doorSide: DoorSide;
  withDoorFrame: boolean;
  withWindows: boolean;
  withPrivateZone: boolean;
  roomName?: string;
}

/**
 * Generates a full 4-wall room (walls with clean door gap + optional framed glass windows +
 * interior floor + optional 3D open doorway + optional private acoustic zone) from a single drag.
 */
export function buildRoomElements(params: BuildRoomParams): {
  walls: WallSegment[];
  floor: FloorRegion;
  doorway: FurnitureItem | null;
  zone: MapZone | null;
} {
  const { x, y, w, h, wallMaterial, doorSide, withDoorFrame, withWindows, withPrivateZone } = params;
  const wp = WALL_PRESETS.find((p) => p.material === wallMaterial) ?? WALL_PRESETS[0];
  const fp = FLOOR_PRESETS[params.floorPresetIdx] ?? FLOOR_PRESETS[0];
  const lvl: StoryLevel | undefined =
    params.level === 2 ? 2 : params.level === 1 ? 1 : undefined;
  const customColor = params.wallColor;
  const customHeight = params.wallHeightM;

  const makeWall = (x1: number, y1: number, x2: number, y2: number, isWin = false): WallSegment => ({
    id: makeId(isWin ? 'win_r' : 'wall'),
    x1: Math.round(x1),
    y1: Math.round(y1),
    x2: Math.round(x2),
    y2: Math.round(y2),
    thickness: isWin ? 12 : wp.thickness,
    material: isWin ? 'glass' : wp.material,
    occlusionHz: isWin ? 1150 : wp.occlusionHz,
    attenuation: isWin ? 0.52 : wp.attenuation,
    ...(customColor ? { color: customColor } : {}),
    ...(customHeight ? { heightM: customHeight } : {}),
    ...(lvl === 1 || lvl === 2 ? { level: lvl } : {}),
  });

  const walls: WallSegment[] = [];
  let doorway: FurnitureItem | null = null;

  const oppositeSide: DoorSide =
    doorSide === 'south'
      ? 'north'
      : doorSide === 'north'
        ? 'south'
        : doorSide === 'east'
          ? 'west'
          : doorSide === 'west'
            ? 'east'
            : 'north';

  const buildSide = (
    side: Exclude<DoorSide, 'none'>,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / Math.max(1, len);
    const uy = (y2 - y1) / Math.max(1, len);
    const pt = (t: number) => [x1 + ux * t, y1 + uy * t] as const;

    // Leave open walkable doorway gap
    if (doorSide === side && len >= 140) {
      const gap = Math.min(120, Math.max(84, Math.round(len * 0.24)));
      const a = (len - gap) / 2;
      const b = a + gap;
      const [ax, ay] = pt(a);
      const [bx, by] = pt(b);
      if (a >= 16) walls.push(makeWall(x1, y1, ax, ay));
      if (len - b >= 16) walls.push(makeWall(bx, by, x2, y2));

      if (withDoorFrame) {
        const cx = (ax + bx) / 2;
        const cy = (ay + by) / 2;
        const isVert = side === 'east' || side === 'west';
        const doorH = 20;
        doorway = {
          id: makeId('door'),
          kind: 'doorway',
          x: Math.round(cx - gap / 2),
          y: Math.round(cy - doorH / 2),
          w: gap,
          h: doorH,
          rotation: isVert ? Math.PI / 2 : 0,
          color: '#8A6340',
          solid: false,
          ...(lvl === 1 ? { level: 1 as const } : {}),
        };
      }
      return;
    }

    // Add 1 or 2 framed classroom windows on the opposite wall when enabled
    if (
      withWindows &&
      (wallMaterial === 'solid' || wallMaterial === 'brick') &&
      side === oppositeSide &&
      len >= 220
    ) {
      const count = len >= 480 ? 2 : 1;
      const winW = count === 2 ? Math.min(180, Math.round(len * 0.24)) : Math.min(200, Math.round(len * 0.4));
      const pad = (len - count * winW) / (count + 1);
      let cursor = 0;
      for (let i = 0; i < count; i++) {
        const ws = pad * (i + 1) + winW * i;
        const we = ws + winW;
        const [p0x, p0y] = pt(cursor);
        const [p1x, p1y] = pt(ws);
        const [p2x, p2y] = pt(we);
        if (ws - cursor >= 14) walls.push(makeWall(p0x, p0y, p1x, p1y));
        walls.push(makeWall(p1x, p1y, p2x, p2y, true));
        cursor = we;
      }
      const [plx, ply] = pt(cursor);
      if (len - cursor >= 14) walls.push(makeWall(plx, ply, x2, y2));
      return;
    }

    walls.push(makeWall(x1, y1, x2, y2));
  };

  buildSide('north', x, y, x + w, y);
  buildSide('south', x, y + h, x + w, y + h);
  buildSide('west', x, y, x, y + h);
  buildSide('east', x + w, y, x + w, y + h);

  const floorElev =
    typeof params.elevM === 'number' && Number.isFinite(params.elevM) && params.elevM > 0.005
      ? Number(Math.max(0, Math.min(2.0, params.elevM)).toFixed(2))
      : 0;
  const floor: FloorRegion = {
    id: makeId('fl'),
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(w),
    h: Math.round(h),
    surface: fp.surface,
    color: fp.color,
    accentColor: fp.accentColor,
    ...(lvl === 1 || lvl === 2 ? { level: lvl } : {}),
    ...(floorElev > 0.005 ? { elevM: floorElev } : {}),
  };

  let zone: MapZone | null = null;
  if (withPrivateZone) {
    const label = params.roomName?.trim();
    zone = {
      id: makeId('zone'),
      nameFa: label || 'کلاس / اتاق',
      nameEn: label || 'Classroom',
      kind: 'private',
      x: Math.round(x + 8),
      y: Math.round(y + 8),
      w: Math.max(32, Math.round(w - 16)),
      h: Math.max(32, Math.round(h - 16)),
      color: 'rgba(74, 124, 89, 0.06)',
      borderColor: 'rgba(74, 124, 89, 0.42)',
      labelPos: { x: Math.round(x + w / 2), y: Math.round(y + 28) },
      rounded: 10,
    };
  }

  return { walls, floor, doorway, zone };
}

export interface WallPlasterColorPreset {
  hex: string;
  nameFa: string;
  nameEn: string;
}

export const BRICK_FACE_COLORS: WallPlasterColorPreset[] = [
  { hex: '#B46248', nameFa: 'آجر قرمز کلاسیک', nameEn: 'Classic Terracotta' },
  { hex: '#8F3E32', nameFa: 'آجر قهوه‌ای سرخ', nameEn: 'Deep Rust Brick' },
  { hex: '#C9A462', nameFa: 'آجر زرد اصفهانی', nameEn: 'Yellow Ochre Brick' },
  { hex: '#D8C398', nameFa: 'آجر بهمنی کرم', nameEn: 'Cream Sand Brick' },
  { hex: '#E5DED2', nameFa: 'آجر سفید نما', nameEn: 'Whitewashed Brick' },
  { hex: '#C87B5A', nameFa: 'آجر گلبهی گرم', nameEn: 'Warm Salmon Brick' },
  { hex: '#6E4E3D', nameFa: 'آجر شکلاتی تیره', nameEn: 'Dark Espresso Brick' },
  { hex: '#8A867E', nameFa: 'آجر طوسی سنگی', nameEn: 'Stone Gray Brick' },
  { hex: '#44484E', nameFa: 'آجر دودی / لافت', nameEn: 'Charcoal Loft Brick' },
  { hex: '#6F3138', nameFa: 'آجر زرشکی سنتی', nameEn: 'Aged Burgundy Brick' },
];

export const PLASTER_COLORS: WallPlasterColorPreset[] = [
  { hex: '#F4EFE6', nameFa: 'گچ سفید گرم', nameEn: 'Warm White' },
  { hex: '#FAF8F4', nameFa: 'سفید صدفی', nameEn: 'Pure Gypsum' },
  { hex: '#E8DDC9', nameFa: 'کرم شیری', nameEn: 'Soft Cream' },
  { hex: '#D8C8AE', nameFa: 'کاهگل روشن', nameEn: 'Sand Plaster' },
  { hex: '#D2CFC8', nameFa: 'سیمان سفید', nameEn: 'Lime Cement' },
  { hex: '#D4DFD1', nameFa: 'سبز مریم‌گلی', nameEn: 'Sage Lime' },
  { hex: '#E8D2C5', nameFa: 'هلویی گچی', nameEn: 'Warm Clay' },
  { hex: '#CBD8E0', nameFa: 'آبی یخی', nameEn: 'Mist Blue' },
  { hex: '#B79A7E', nameFa: 'کاهگل سنتی', nameEn: 'Earth Mud' },
  { hex: '#48525C', nameFa: 'طوسی ذغالی', nameEn: 'Slate Matte' },
];

export function isWallPlasterable(wall: WallSegment): boolean {
  return (
    wall.material === 'brick' ||
    wall.material === 'cement' ||
    wall.material === 'solid' ||
    wall.material === 'half'
  );
}

/**
 * Exact plasterable vertical shaft bounds [baseY, topY] in meters for a wall segment,
 * shared between 3D rendering and 3D face raycasting so coats frame cleanly between plinth/baseboard & cap.
 */
export function getWallPlasterVerticalBounds(wall: WallSegment): {
  baseY: number;
  topY: number;
  wallH: number;
} {
  const wallH = defaultWallHeightM(wall);
  if (wall.material === 'brick') {
    const plinthH = Math.min(0.22, wallH * 0.22);
    return { baseY: plinthH, topY: wallH, wallH };
  }
  if (wall.material === 'cement') {
    const plinthH = Math.min(0.18, wallH * 0.2);
    return { baseY: plinthH, topY: wallH, wallH };
  }
  if (wall.material === 'solid') {
    const baseH = Math.min(0.14, wallH * 0.16);
    return { baseY: baseH, topY: wallH, wallH };
  }
  return { baseY: 0, topY: wallH, wallH };
}

export function resolvePlasterBandV(
  band: PlasterBand,
  startV: number,
  endV: number,
): { v1: number; v2: number } {
  if (band === 'full') return { v1: 0, v2: 1 };
  if (band === 'lower') return { v1: 0, v2: 0.45 };
  if (band === 'upper') return { v1: 0.45, v2: 1 };
  const c1 = Math.max(0, Math.min(1, startV));
  const c2 = Math.max(0, Math.min(1, endV));
  let v1 = Math.min(c1, c2);
  let v2 = Math.max(c1, c2);
  if (v1 <= 0.035) v1 = 0;
  if (v2 >= 0.965) v2 = 1;
  if (v2 - v1 < 0.08) {
    const mid = (v1 + v2) / 2;
    v1 = Math.max(0, mid - 0.06);
    v2 = Math.min(1, v1 + 0.12);
  }
  return { v1: Number(v1.toFixed(4)), v2: Number(v2.toFixed(4)) };
}

const PLASTER_EPS = 0.002;
const MIN_PLASTER_DU = 0.01;
const MIN_PLASTER_DV = 0.04;
const MAX_PLASTERS_PER_WALL = 24;

function normalizePlasterRect(p: WallPlasterPatch): WallPlasterPatch {
  const u1 = Number(Math.max(0, Math.min(1, Math.min(p.u1, p.u2))).toFixed(4));
  const u2 = Number(Math.max(0, Math.min(1, Math.max(p.u1, p.u2))).toFixed(4));
  const rv1 = p.v1 ?? 0;
  const rv2 = p.v2 ?? 1;
  const v1 = Number(Math.max(0, Math.min(1, Math.min(rv1, rv2))).toFixed(4));
  const v2 = Number(Math.max(0, Math.min(1, Math.max(rv1, rv2))).toFixed(4));
  const color = /^#[0-9a-fA-F]{6}$/.test(p.color.trim()) ? p.color.trim().toUpperCase() : '#F4EFE6';
  const finish: WallFaceFinish | undefined = p.finish === 'brick' ? 'brick' : undefined;
  return {
    side: p.side === 'back' ? 'back' : 'front',
    u1,
    u2,
    ...(v1 > 0.001 || v2 < 0.999 ? { v1, v2 } : {}),
    color,
    ...(finish ? { finish } : {}),
  };
}

/** Splits existing rectangle `a` into 0..4 non-overlapping pieces around cutter rectangle `b`. */
function subtractPlasterRect(
  a: WallPlasterPatch,
  bu1: number,
  bu2: number,
  bv1: number,
  bv2: number,
): WallPlasterPatch[] {
  const av1 = a.v1 ?? 0;
  const av2 = a.v2 ?? 1;
  const ix1 = Math.max(a.u1, bu1);
  const ix2 = Math.min(a.u2, bu2);
  const iy1 = Math.max(av1, bv1);
  const iy2 = Math.min(av2, bv2);
  if (ix2 - ix1 <= PLASTER_EPS || iy2 - iy1 <= PLASTER_EPS) {
    return [a];
  }
  const out: WallPlasterPatch[] = [];
  const push = (u1: number, u2: number, v1: number, v2: number) => {
    if (u2 - u1 >= MIN_PLASTER_DU && v2 - v1 >= MIN_PLASTER_DV) {
      out.push(
        normalizePlasterRect({
          side: a.side,
          u1,
          u2,
          v1,
          v2,
          color: a.color,
          finish: a.finish,
        }),
      );
    }
  };
  // Left & right full-height strips
  if (ix1 > a.u1 + PLASTER_EPS) push(a.u1, ix1, av1, av2);
  if (ix2 < a.u2 - PLASTER_EPS) push(ix2, a.u2, av1, av2);
  // Top & bottom strips spanning the cut width
  if (iy1 > av1 + PLASTER_EPS) push(ix1, ix2, av1, iy1);
  if (iy2 < av2 - PLASTER_EPS) push(ix1, ix2, iy2, av2);
  return out;
}

/** Greedily merges touching/adjacent same-side, same-color, same-finish coat rectangles sharing an exact edge. */
function mergeAdjacentPlasters(list: WallPlasterPatch[]): WallPlasterPatch[] {
  const arr = list.map(normalizePlasterRect);
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      const av1 = a.v1 ?? 0;
      const av2 = a.v2 ?? 1;
      const aFin = a.finish === 'brick' ? 'brick' : 'plaster';
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j];
        const bFin = b.finish === 'brick' ? 'brick' : 'plaster';
        if (
          a.side !== b.side ||
          aFin !== bFin ||
          a.color.toUpperCase() !== b.color.toUpperCase()
        ) {
          continue;
        }
        const bv1 = b.v1 ?? 0;
        const bv2 = b.v2 ?? 1;
        // Horizontal merge (matching vertical span)
        if (
          Math.abs(av1 - bv1) <= PLASTER_EPS &&
          Math.abs(av2 - bv2) <= PLASTER_EPS &&
          a.u2 >= b.u1 - PLASTER_EPS &&
          b.u2 >= a.u1 - PLASTER_EPS
        ) {
          arr[i] = normalizePlasterRect({
            side: a.side,
            u1: Math.min(a.u1, b.u1),
            u2: Math.max(a.u2, b.u2),
            v1: Math.min(av1, bv1),
            v2: Math.max(av2, bv2),
            color: a.color,
            finish: a.finish,
          });
          arr.splice(j, 1);
          changed = true;
          break outer;
        }
        // Vertical merge (matching horizontal span)
        if (
          Math.abs(a.u1 - b.u1) <= PLASTER_EPS &&
          Math.abs(a.u2 - b.u2) <= PLASTER_EPS &&
          av2 >= bv1 - PLASTER_EPS &&
          bv2 >= av1 - PLASTER_EPS
        ) {
          arr[i] = normalizePlasterRect({
            side: a.side,
            u1: Math.min(a.u1, b.u1),
            u2: Math.max(a.u2, b.u2),
            v1: Math.min(av1, bv1),
            v2: Math.max(av2, bv2),
            color: a.color,
            finish: a.finish,
          });
          arr.splice(j, 1);
          changed = true;
          break outer;
        }
      }
    }
  }
  return arr.slice(-MAX_PLASTERS_PER_WALL);
}

/**
 * Applies a partial/one-sided plaster patch cleanly without overlapping Z-fighting:
 * overlapping regions on the same wall face are trimmed, and touching same-color coats merge seamlessly.
 */
export function applyWallPlaster(
  existing: WallPlasterPatch[] | undefined,
  rawNext: WallPlasterPatch,
): WallPlasterPatch[] {
  const next = normalizePlasterRect(rawNext);
  const nv1 = next.v1 ?? 0;
  const nv2 = next.v2 ?? 1;
  if (next.u2 - next.u1 < MIN_PLASTER_DU || nv2 - nv1 < MIN_PLASTER_DV) {
    return existing ? existing.map((p) => ({ ...p })) : [];
  }
  const kept: WallPlasterPatch[] = [];
  for (const p of existing ?? []) {
    if (p.side !== next.side) {
      kept.push(normalizePlasterRect(p));
    } else {
      kept.push(...subtractPlasterRect(p, next.u1, next.u2, nv1, nv2));
    }
  }
  kept.push(next);
  return mergeAdjacentPlasters(kept);
}

/** Scrapes/removes plaster from the specified [u1..u2] × [v1..v2] region on one side of a wall. */
export function removeWallPlaster(
  existing: WallPlasterPatch[] | undefined,
  side: WallPlasterSide,
  rawU1: number,
  rawU2: number,
  rawV1 = 0,
  rawV2 = 1,
): WallPlasterPatch[] | undefined {
  if (!existing || existing.length === 0) return undefined;
  const u1 = Math.max(0, Math.min(1, Math.min(rawU1, rawU2)));
  const u2 = Math.max(0, Math.min(1, Math.max(rawU1, rawU2)));
  const v1 = Math.max(0, Math.min(1, Math.min(rawV1, rawV2)));
  const v2 = Math.max(0, Math.min(1, Math.max(rawV1, rawV2)));
  const out: WallPlasterPatch[] = [];
  for (const p of existing) {
    if (p.side !== side) {
      out.push(normalizePlasterRect(p));
    } else {
      out.push(...subtractPlasterRect(p, u1, u2, v1, v2));
    }
  }
  const merged = mergeAdjacentPlasters(out);
  return merged.length > 0 ? merged : undefined;
}

/** Remaps wall plaster coordinates when splitting a wall segment into sub-interval [fracStart, fracEnd]. */
export function remapPlastersForSubSegment(
  existing: WallPlasterPatch[] | undefined,
  fracStart: number,
  fracEnd: number,
): WallPlasterPatch[] | undefined {
  if (!existing || existing.length === 0) return undefined;
  const span = fracEnd - fracStart;
  if (span <= 1e-4) return undefined;
  const out: WallPlasterPatch[] = [];
  for (const p of existing) {
    const cu1 = Math.max(p.u1, fracStart);
    const cu2 = Math.min(p.u2, fracEnd);
    if (cu2 - cu1 <= 1e-4) continue;
    const nu1 = (cu1 - fracStart) / span;
    const nu2 = (cu2 - fracStart) / span;
    if (nu2 - nu1 < MIN_PLASTER_DU) continue;
    out.push(
      normalizePlasterRect({
        side: p.side,
        u1: nu1,
        u2: nu2,
        v1: p.v1,
        v2: p.v2,
        color: p.color,
        finish: p.finish,
      }),
    );
  }
  return out.length > 0 ? out : undefined;
}

export interface WallFacePick {
  wallId: string;
  side: WallPlasterSide;
  /** Normalized horizontal coordinate along effective rendered wall face (0..1) */
  u: number;
  /** Normalized vertical coordinate along plasterable wall shaft (0..1) */
  v: number;
  /** Effective rendered wall length in map pixels */
  effLenPx: number;
}

/** Returns corner-joined effective wall endpoints, unit tangent, and 'front' (+local Z) normal. */
export function getEffectiveWallFrame(wall: WallSegment, join?: WallEndJoin) {
  const rdx = wall.x2 - wall.x1;
  const rdy = wall.y2 - wall.y1;
  const rawLen = Math.hypot(rdx, rdy);
  const ux = rawLen > 1e-4 ? rdx / rawLen : 1;
  const uy = rawLen > 1e-4 ? rdy / rawLen : 0;
  const extS = join?.extStartPx ?? 0;
  const extE = join?.extEndPx ?? 0;
  const effX1 = wall.x1 - ux * extS;
  const effY1 = wall.y1 - uy * extS;
  const effX2 = wall.x2 + ux * extE;
  const effY2 = wall.y2 + uy * extE;
  const effLenPx = Math.max(4, Math.hypot(effX2 - effX1, effY2 - effY1));
  // Matches Three.js group.rotation.y = -atan2(rdy, rdx) local +Z world vector (-uy, 0, ux)
  const frontNx = -uy;
  const frontNy = ux;
  return { effX1, effY1, effX2, effY2, effLenPx, ux, uy, frontNx, frontNy };
}

/** 2D top-down wall-face picker for one-sided plastering (also tracks cleanly past wall ends when locked). */
export function pickWallFace2D(
  walls: WallSegment[],
  joins: WallEndJoin[],
  mx: number,
  my: number,
  level: StoryLevel,
  maxDistPx = 38,
  lockWallId?: string,
  lockSide?: WallPlasterSide,
): WallFacePick | null {
  if (lockWallId) {
    const idx = walls.findIndex((w) => w.id === lockWallId);
    if (idx < 0) return null;
    const wl = walls[idx];
    const f = getEffectiveWallFrame(wl, joins[idx]);
    const rawU = ((mx - f.effX1) * f.ux + (my - f.effY1) * f.uy) / f.effLenPx;
    let u = Math.max(0, Math.min(1, rawU));
    if (u <= 0.025) u = 0;
    if (u >= 0.975) u = 1;
    const signed = (mx - f.effX1) * f.frontNx + (my - f.effY1) * f.frontNy;
    return {
      wallId: wl.id,
      side: lockSide ?? (signed >= 0 ? 'front' : 'back'),
      u,
      v: 0.5,
      effLenPx: f.effLenPx,
    };
  }

  let best: WallFacePick | null = null;
  let bestDist = maxDistPx;
  for (let i = 0; i < walls.length; i++) {
    const wl = walls[i];
    if (!isWallPlasterable(wl)) continue;
    if ((wl.level === 2 ? 2 : wl.level === 1 ? 1 : 0) !== level) continue;
    const f = getEffectiveWallFrame(wl, joins[i]);
    const proj = (mx - f.effX1) * f.ux + (my - f.effY1) * f.uy;
    const clampedProj = Math.max(0, Math.min(f.effLenPx, proj));
    const px = f.effX1 + f.ux * clampedProj;
    const py = f.effY1 + f.uy * clampedProj;
    const dist = Math.hypot(mx - px, my - py);
    const halfT = wl.thickness * 0.5;
    if (dist <= bestDist + halfT * 0.5) {
      const score = Math.max(0, dist - halfT * 0.5);
      if (score < bestDist) {
        bestDist = score;
        const signed = (mx - f.effX1) * f.frontNx + (my - f.effY1) * f.frontNy;
        let u = clampedProj / f.effLenPx;
        if (u <= 0.025) u = 0;
        if (u >= 0.975) u = 1;
        best = {
          wallId: wl.id,
          side: signed >= 0 ? 'front' : 'back',
          u,
          v: 0.5,
          effLenPx: f.effLenPx,
        };
      }
    }
  }
  return best;
}

/**
 * When a `doorway` is placed near an existing wall, automatically cuts a clean walkable opening
 * into that wall (splitting it into 0..2 collinear segments) and snaps the doorway onto the wall line.
 */
export function splitWallsForDoorway(
  walls: WallSegment[],
  door: FurnitureItem,
): { walls: WallSegment[]; door: FurnitureItem; didCut: boolean } {
  const cx = door.x + door.w / 2;
  const cy = door.y + door.h / 2;
  let bestIdx = -1;
  let bestDist = 40; // snap tolerance in map px
  let bestT = 0.5;

  const doorLvl = door.level ?? 0;
  for (let i = 0; i < walls.length; i++) {
    const wl = walls[i];
    if ((wl.level ?? 0) !== doorLvl) continue;
    const dx = wl.x2 - wl.x1;
    const dy = wl.y2 - wl.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 36 * 36) continue;
    const t = Math.max(0, Math.min(1, ((cx - wl.x1) * dx + (cy - wl.y1) * dy) / lenSq));
    const px = wl.x1 + dx * t;
    const py = wl.y1 + dy * t;
    const dist = Math.hypot(cx - px, cy - py);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
      bestT = t;
    }
  }

  if (bestIdx < 0) return { walls, door, didCut: false };

  const wl = walls[bestIdx];
  const dx = wl.x2 - wl.x1;
  const dy = wl.y2 - wl.y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const halfGap = Math.min(door.w / 2, Math.max(28, len * 0.42));
  const centerS = Math.max(halfGap, Math.min(len - halfGap, bestT * len));
  const s1 = centerS - halfGap;
  const s2 = centerS + halfGap;

  const replacement: WallSegment[] = [];
  if (s1 >= 14) {
    const leftPlasters = remapPlastersForSubSegment(wl.plasters, 0, s1 / len);
    replacement.push({
      ...wl,
      id: makeId('wall'),
      x2: Math.round(wl.x1 + ux * s1),
      y2: Math.round(wl.y1 + uy * s1),
      plasters: leftPlasters,
    });
  }
  if (len - s2 >= 14) {
    const rightPlasters = remapPlastersForSubSegment(wl.plasters, s2 / len, 1);
    replacement.push({
      ...wl,
      id: makeId('wall'),
      x1: Math.round(wl.x1 + ux * s2),
      y1: Math.round(wl.y1 + uy * s2),
      plasters: rightPlasters,
    });
  }

  const nextWalls = walls.slice();
  nextWalls.splice(bestIdx, 1, ...replacement);

  const snapCx = wl.x1 + ux * centerS;
  const snapCy = wl.y1 + uy * centerS;
  const angle = Math.atan2(dy, dx);
  const alignedDoor: FurnitureItem = {
    ...door,
    x: Math.round(snapCx - door.w / 2),
    y: Math.round(snapCy - door.h / 2),
    rotation: angle,
  };

  return { walls: nextWalls, door: alignedDoor, didCut: true };
}

/**
 * When a `window_frame` is placed onto an existing wall, splits that wall cleanly and inserts
 * a real 3D framed school glass window segment (`win_u_*`). If placed in open air, spawns a
 * standalone framed window wall segment directly at the cursor!
 */
export function splitWallsForWindow(
  walls: WallSegment[],
  winItem: FurnitureItem,
): { walls: WallSegment[]; windowWall: WallSegment; didCut: boolean } {
  const cx = winItem.x + winItem.w / 2;
  const cy = winItem.y + winItem.h / 2;
  let bestIdx = -1;
  let bestDist = 40;
  let bestT = 0.5;

  const winLvl = winItem.level ?? 0;
  for (let i = 0; i < walls.length; i++) {
    const wl = walls[i];
    if ((wl.level ?? 0) !== winLvl) continue;
    if (wl.id.startsWith('win_')) continue;
    const dx = wl.x2 - wl.x1;
    const dy = wl.y2 - wl.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 36 * 36) continue;
    const t = Math.max(0, Math.min(1, ((cx - wl.x1) * dx + (cy - wl.y1) * dy) / lenSq));
    const px = wl.x1 + dx * t;
    const py = wl.y1 + dy * t;
    const dist = Math.hypot(cx - px, cy - py);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
      bestT = t;
    }
  }

  if (bestIdx < 0) {
    // Standalone framed window placed freely anywhere on the open ground!
    const ang = winItem.rotation ?? 0;
    const hw = winItem.w / 2;
    const standalone: WallSegment = {
      id: makeId('win_u'),
      x1: Math.round(cx - Math.cos(ang) * hw),
      y1: Math.round(cy - Math.sin(ang) * hw),
      x2: Math.round(cx + Math.cos(ang) * hw),
      y2: Math.round(cy + Math.sin(ang) * hw),
      thickness: 12,
      material: 'glass',
      occlusionHz: 1150,
      attenuation: 0.52,
      ...(winItem.level === 1 || winItem.level === 2 ? { level: winItem.level } : {}),
    };
    return { walls: [...walls, standalone], windowWall: standalone, didCut: false };
  }

  const wl = walls[bestIdx];
  const dx = wl.x2 - wl.x1;
  const dy = wl.y2 - wl.y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const halfGap = Math.min(winItem.w / 2, Math.max(24, len * 0.44));
  const centerS = Math.max(halfGap, Math.min(len - halfGap, bestT * len));
  const s1 = centerS - halfGap;
  const s2 = centerS + halfGap;

  const wx1 = Math.round(wl.x1 + ux * s1);
  const wy1 = Math.round(wl.y1 + uy * s1);
  const wx2 = Math.round(wl.x1 + ux * s2);
  const wy2 = Math.round(wl.y1 + uy * s2);

  const windowWall: WallSegment = {
    id: makeId('win_u'),
    x1: wx1,
    y1: wy1,
    x2: wx2,
    y2: wy2,
    thickness: wl.thickness,
    material: 'glass',
    occlusionHz: 1150,
    attenuation: 0.52,
    ...(wl.color ? { color: wl.color } : {}),
    ...(wl.heightM ? { heightM: wl.heightM } : {}),
    ...(wl.level === 1 || wl.level === 2 ? { level: wl.level } : {}),
    ...(wl.material === 'brick' || wl.material === 'cement' || wl.material === 'solid'
      ? { winBaseMaterial: wl.material }
      : {}),
    ...(winItem.color && /^#[0-9a-fA-F]{6}$/.test(winItem.color)
      ? { winFrameColor: winItem.color }
      : {}),
    ...(remapPlastersForSubSegment(wl.plasters, s1 / len, s2 / len)
      ? { plasters: remapPlastersForSubSegment(wl.plasters, s1 / len, s2 / len) }
      : {}),
  };

  const replacement: WallSegment[] = [];
  if (s1 >= 14) {
    const leftPlasters = remapPlastersForSubSegment(wl.plasters, 0, s1 / len);
    replacement.push({
      ...wl,
      id: makeId('wall'),
      x2: wx1,
      y2: wy1,
      plasters: leftPlasters,
    });
  }
  replacement.push(windowWall);
  if (len - s2 >= 14) {
    const rightPlasters = remapPlastersForSubSegment(wl.plasters, s2 / len, 1);
    replacement.push({
      ...wl,
      id: makeId('wall'),
      x1: wx2,
      y1: wy2,
      plasters: rightPlasters,
    });
  }

  const nextWalls = walls.slice();
  nextWalls.splice(bestIdx, 1, ...replacement);
  return { walls: nextWalls, windowWall, didCut: true };
}

/**
 * Strictly wall-only free-size window cutter: splits an existing `solid` or `brick` wall along
 * pixel span `[rawS1, rawS2]` (measured from `(x1,y1)` toward `(x2,y2)`), inserts a real framed
 * glass window segment (`win_u_*`) preserving parent wall thickness, material, color, height,
 * custom sill/glass height, frame color, and sliced one-sided plaster/brick coats.
 * NEVER spawns a floating open-air window.
 */
export function insertFreeWallWindow(
  walls: WallSegment[],
  wallId: string,
  rawS1: number,
  rawS2: number,
  opts?: {
    winSillM?: number;
    winHeightM?: number;
    winFrameColor?: string;
    minWidthPx?: number;
    minStubPx?: number;
  },
): { walls: WallSegment[]; windowWall: WallSegment | null; ok: boolean } {
  const idx = walls.findIndex((w) => w.id === wallId);
  if (idx < 0) return { walls, windowWall: null, ok: false };
  const wl = walls[idx];
  if (!isWallWindowTarget(wl)) return { walls, windowWall: null, ok: false };

  const dx = wl.x2 - wl.x1;
  const dy = wl.y2 - wl.y1;
  const len = Math.hypot(dx, dy);
  const minW = opts?.minWidthPx ?? 16;
  if (len < minW + 2) return { walls, windowWall: null, ok: false };

  const ux = dx / len;
  const uy = dy / len;
  const edgePad = len >= minW + 16 ? 4 : 0;
  let s1 = Math.max(edgePad, Math.min(len - edgePad, Math.min(rawS1, rawS2)));
  let s2 = Math.max(edgePad, Math.min(len - edgePad, Math.max(rawS1, rawS2)));
  if (s2 - s1 < minW) {
    const mid = (s1 + s2) / 2;
    s1 = Math.max(edgePad, mid - minW / 2);
    s2 = Math.min(len - edgePad, s1 + minW);
    s1 = Math.max(edgePad, s2 - minW);
  }
  const minStub = opts?.minStubPx ?? 8;
  if (s1 < minStub) s1 = 0;
  if (len - s2 < minStub) s2 = len;
  if (s2 - s1 < minW) return { walls, windowWall: null, ok: false };

  const wx1 = s1 === 0 ? wl.x1 : Math.round(wl.x1 + ux * s1);
  const wy1 = s1 === 0 ? wl.y1 : Math.round(wl.y1 + uy * s1);
  const wx2 = s2 === len ? wl.x2 : Math.round(wl.x1 + ux * s2);
  const wy2 = s2 === len ? wl.y2 : Math.round(wl.y1 + uy * s2);
  if (Math.hypot(wx2 - wx1, wy2 - wy1) < minW * 0.8) {
    return { walls, windowWall: null, ok: false };
  }

  const wallH = defaultWallHeightM(wl);
  const rawSill = opts?.winSillM ?? Math.min(0.86, wallH * 0.3);
  const winSillM = Number(Math.max(0.12, Math.min(Math.max(0.15, wallH - 0.45), rawSill)).toFixed(2));
  const rawWinH = opts?.winHeightM ?? Math.max(0.55, wallH - winSillM - 0.42);
  const winHeightM = Number(
    Math.max(0.3, Math.min(Math.max(0.32, wallH - winSillM - 0.12), rawWinH)).toFixed(2),
  );
  const frameHex =
    opts?.winFrameColor && /^#[0-9a-fA-F]{6}$/.test(opts.winFrameColor.trim())
      ? opts.winFrameColor.trim()
      : '#F3EFE7';

  const winPlasters = remapPlastersForSubSegment(wl.plasters, s1 / len, s2 / len);
  const windowWall: WallSegment = {
    id: makeId('win_u'),
    x1: wx1,
    y1: wy1,
    x2: wx2,
    y2: wy2,
    thickness: wl.thickness,
    material: 'glass',
    occlusionHz: 1150,
    attenuation: 0.52,
    winSillM,
    winHeightM,
    winBaseMaterial:
      wl.material === 'brick' ? 'brick' : wl.material === 'cement' ? 'cement' : 'solid',
    winFrameColor: frameHex,
    ...(wl.color ? { color: wl.color } : {}),
    ...(wl.heightM ? { heightM: wl.heightM } : {}),
    ...(wl.level === 1 || wl.level === 2 ? { level: wl.level } : {}),
    ...(winPlasters ? { plasters: winPlasters } : {}),
  };

  const replacement: WallSegment[] = [];
  if (s1 >= minStub) {
    const leftPlasters = remapPlastersForSubSegment(wl.plasters, 0, s1 / len);
    replacement.push({
      ...wl,
      id: makeId('wall'),
      x2: wx1,
      y2: wy1,
      plasters: leftPlasters,
    });
  }
  replacement.push(windowWall);
  if (len - s2 >= minStub) {
    const rightPlasters = remapPlastersForSubSegment(wl.plasters, s2 / len, 1);
    replacement.push({
      ...wl,
      id: makeId('wall'),
      x1: wx2,
      y1: wy2,
      plasters: rightPlasters,
    });
  }

  const nextWalls = walls.slice();
  nextWalls.splice(idx, 1, ...replacement);
  return { walls: nextWalls, windowWall, ok: true };
}

/**
 * Grows or shrinks an existing `win_*` window wall segment in-place along its axis, seamlessly
 * adjusting collinear neighboring `solid`/`brick` wall stubs so no gaps ever appear.
 */
export function resizeWindowWallWidth(
  walls: WallSegment[],
  windowWallId: string,
  targetWidthPx: number,
  minWidthPx = 16,
): WallSegment[] {
  const idx = walls.findIndex((w) => w.id === windowWallId);
  if (idx < 0) return walls;
  const win = walls[idx];
  if (!win.id.startsWith('win_')) return walls;

  const dx = win.x2 - win.x1;
  const dy = win.y2 - win.y1;
  const curLen = Math.hypot(dx, dy);
  if (curLen < 4) return walls;
  const ux = dx / curLen;
  const uy = dy / curLen;
  const lvl = win.level ?? 0;

  const matchNeighbor = (px: number, py: number, dirSign: -1 | 1) => {
    for (let i = 0; i < walls.length; i++) {
      if (i === idx) continue;
      const w = walls[i];
      if ((w.level ?? 0) !== lvl) continue;
      if (!isWallWindowTarget(w)) continue;
      const wdx = w.x2 - w.x1;
      const wdy = w.y2 - w.y1;
      const wLen = Math.hypot(wdx, wdy);
      if (wLen < 2) continue;
      const dot = Math.abs((wdx * ux + wdy * uy) / wLen);
      if (dot < 0.992) continue;
      const d1 = Math.hypot(w.x1 - px, w.y1 - py);
      const d2 = Math.hypot(w.x2 - px, w.y2 - py);
      if (d2 <= 3 && (w.x1 - px) * ux * dirSign + (w.y1 - py) * uy * dirSign > 1) {
        return { index: i, touchEnd: 2 as const, avail: wLen };
      }
      if (d1 <= 3 && (w.x2 - px) * ux * dirSign + (w.y2 - py) * uy * dirSign > 1) {
        return { index: i, touchEnd: 1 as const, avail: wLen };
      }
    }
    return null;
  };

  const left = matchNeighbor(win.x1, win.y1, -1);
  const right = matchNeighbor(win.x2, win.y2, 1);
  const maxExtendL = left ? Math.max(0, left.avail - 6) : 0;
  const maxExtendR = right ? Math.max(0, right.avail - 6) : 0;
  const desired = Math.max(minWidthPx, targetWidthPx);
  const delta = desired - curLen;

  let shiftL = 0; // positive extends window toward -u (left)
  let shiftR = 0; // positive extends window toward +u (right)
  if (delta >= 0) {
    const clampedDelta = Math.min(delta, maxExtendL + maxExtendR);
    if (clampedDelta < 0.5) return walls;
    const half = clampedDelta / 2;
    shiftL = Math.min(half, maxExtendL);
    shiftR = Math.min(clampedDelta - shiftL, maxExtendR);
    shiftL = Math.min(clampedDelta - shiftR, maxExtendL);
  } else {
    const shrink = Math.min(-delta, curLen - minWidthPx);
    if (shrink < 0.5) return walls;
    shiftL = -shrink / 2;
    shiftR = -shrink / 2;
  }

  const nx1 = Math.round(win.x1 - ux * shiftL);
  const ny1 = Math.round(win.y1 - uy * shiftL);
  const nx2 = Math.round(win.x2 + ux * shiftR);
  const ny2 = Math.round(win.y2 + uy * shiftR);
  if (Math.hypot(nx2 - nx1, ny2 - ny1) < minWidthPx * 0.85) return walls;

  const baseMat: 'brick' | 'cement' | 'solid' =
    win.winBaseMaterial === 'brick'
      ? 'brick'
      : win.winBaseMaterial === 'cement'
        ? 'cement'
        : 'solid';
  const makeFillerStub = (x1: number, y1: number, x2: number, y2: number): WallSegment => ({
    id: makeId('wall'),
    x1,
    y1,
    x2,
    y2,
    thickness: win.thickness,
    material: baseMat,
    occlusionHz: baseMat === 'brick' ? 280 : baseMat === 'cement' ? 310 : 520,
    attenuation: baseMat === 'brick' ? 0.1 : baseMat === 'cement' ? 0.14 : 0.34,
    ...(win.color ? { color: win.color } : {}),
    ...(win.heightM ? { heightM: win.heightM } : {}),
    ...(win.level === 1 || win.level === 2 ? { level: win.level } : {}),
  });

  const next = walls.map((w) => ({ ...w }));
  next[idx] = { ...next[idx], x1: nx1, y1: ny1, x2: nx2, y2: ny2 };

  if (left) {
    const lw = next[left.index];
    if (left.touchEnd === 2) {
      lw.x2 = nx1;
      lw.y2 = ny1;
    } else {
      lw.x1 = nx1;
      lw.y1 = ny1;
    }
  } else if (shiftL < -2) {
    next.push(makeFillerStub(win.x1, win.y1, nx1, ny1));
  }

  if (right) {
    const rw = next[right.index];
    if (right.touchEnd === 1) {
      rw.x1 = nx2;
      rw.y1 = ny2;
    } else {
      rw.x2 = nx2;
      rw.y2 = ny2;
    }
  } else if (shiftR < -2) {
    next.push(makeFillerStub(nx2, ny2, win.x2, win.y2));
  }

  return next.filter((w) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1) >= 2);
}

// ============================================================================
// Interactive Full-Room Corner Resizing & Automatic Wall-Opening / Merging
// ============================================================================

export type RectCorner = 'nw' | 'ne' | 'sw' | 'se';
export type RoomSide = 'north' | 'south' | 'west' | 'east';

export interface RoomRect {
  x: number;
  y: number;
  w: number;
  h: number;
  level: StoryLevel;
}

export interface ResizableRoomInfo {
  kind: 'room' | 'floor' | 'zone';
  floorIndex: number; // -1 for standalone zone or resizable surface furniture (e.g. stone_dais)
  zoneId: string | null;
  furnitureId?: string;
  rect: RoomRect;
  wallCount: number;
}

export interface OpenedWallHighlight {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  level: StoryLevel;
}

interface MountedPropRecord {
  item: FurnitureItem;
  t: number;
  perpOffset: number;
}

interface RoomSideSnapshot {
  side: RoomSide;
  walls: WallSegment[];
  doors: FurnitureItem[];
  mounts: MountedPropRecord[];
  templateWall?: WallSegment;
  adjacentFloorSpans: Array<[number, number]>;
}

export interface RoomResizeSnapshot {
  kind: 'room' | 'floor' | 'zone';
  floorIndex: number;
  zoneId: string | null;
  furnitureId?: string;
  origRect: RoomRect;
  sides: Record<RoomSide, RoomSideSnapshot>;
  ownedWallIds: Set<string>;
  ownedDoorIds: Set<string>;
  ownedMountIds: Set<string>;
  /** Foreign walls already touching origRect before drag began (avoid opening untouched sides) */
  preExistingTouchedWallIds: Set<string>;
  fallbackWallTemplate?: WallSegment;
  baseWalls: WallSegment[];
  baseFurniture: FurnitureItem[];
  baseFloor?: FloorRegion;
  baseZone?: MapZone;
}

const ROOM_EDGE_TOL = 18;
const ROOM_MIN_OVERLAP = 28;
const ROOM_MIN_STUB = 14;
const ROOM_INTERIOR_EPS = 2;
const WALL_MOUNT_KINDS = new Set<FurnitureKind>(['chalkboard', 'noticeboard', 'wall_flag', 'photo_frame', 'wall_speaker', 'screen']);

function isHorizontalWall(w: WallSegment): boolean {
  return Math.abs(w.y1 - w.y2) <= 4 && Math.abs(w.x2 - w.x1) > 4;
}

function isVerticalWall(w: WallSegment): boolean {
  return Math.abs(w.x1 - w.x2) <= 4 && Math.abs(w.y2 - w.y1) > 4;
}

function mergeIntervals(spans: Array<[number, number]>): Array<[number, number]> {
  if (spans.length <= 1) return spans.slice();
  const sorted = spans
    .filter(([a, b]) => b > a)
    .slice()
    .sort((a, b) => a[0] - b[0]);
  if (sorted.length === 0) return [];
  const out: Array<[number, number]> = [[sorted[0][0], sorted[0][1]]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1];
    const [a, b] = sorted[i];
    if (a <= prev[1] + 2) {
      prev[1] = Math.max(prev[1], b);
    } else {
      out.push([a, b]);
    }
  }
  return out;
}

function subtractIntervals(
  lo: number,
  hi: number,
  cuts: Array<[number, number]>,
  minLen = ROOM_MIN_STUB,
): Array<[number, number]> {
  if (hi - lo < minLen) return [];
  const merged = mergeIntervals(cuts);
  let cur: Array<[number, number]> = [[lo, hi]];
  for (const [ca, cb] of merged) {
    const next: Array<[number, number]> = [];
    for (const [sa, sb] of cur) {
      if (cb <= sa || ca >= sb) {
        next.push([sa, sb]);
      } else {
        if (ca - sa >= minLen) next.push([sa, ca]);
        if (sb - cb >= minLen) next.push([cb, sb]);
      }
    }
    cur = next;
  }
  return cur.filter(([a, b]) => b - a >= minLen);
}

function intervalsOverlap(a0: number, a1: number, b0: number, b1: number, minOv = 12): boolean {
  return Math.min(a1, b1) - Math.max(a0, b0) >= minOv;
}

/**
 * Liang–Barsky clip of segment (x1,y1)->(x2,y2) against axis-aligned rectangle [rx,rx+rw]×[ry,ry+rh].
 * Returns normalized t-intervals inside and outside the rectangle.
 */
function clipSegmentAgainstRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): { inside: [number, number] | null; outside: Array<[number, number]> } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rx, rx + rw - x1, y1 - ry, ry + rh - y1];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-8) {
      if (q[i] < 0) return { inside: null, outside: [[0, 1]] };
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return { inside: null, outside: [[0, 1]] };
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return { inside: null, outside: [[0, 1]] };
        if (r < t1) t1 = r;
      }
    }
  }
  if (t1 <= t0) return { inside: null, outside: [[0, 1]] };
  const outside: Array<[number, number]> = [];
  if (t0 > 1e-6) outside.push([0, t0]);
  if (t1 < 1 - 1e-6) outside.push([t1, 1]);
  return { inside: [t0, t1], outside };
}

function classifyWallOnRectSide(
  w: WallSegment,
  rect: RoomRect,
  tol = ROOM_EDGE_TOL,
  requireContained = true,
): RoomSide | null {
  if ((w.level ?? 0) !== rect.level) return null;
  const left = rect.x;
  const right = rect.x + rect.w;
  const top = rect.y;
  const bottom = rect.y + rect.h;

  if (isHorizontalWall(w)) {
    const wy = (w.y1 + w.y2) / 2;
    const lo = Math.min(w.x1, w.x2);
    const hi = Math.max(w.x1, w.x2);
    if (requireContained) {
      if (lo < left - tol || hi > right + tol || hi - lo < 8) return null;
    } else if (Math.min(hi, right) - Math.max(lo, left) < ROOM_MIN_OVERLAP) {
      return null;
    }
    const dN = Math.abs(wy - top);
    const dS = Math.abs(wy - bottom);
    if (dN <= tol && dN <= dS) return 'north';
    if (dS <= tol) return 'south';
    return null;
  }

  if (isVerticalWall(w)) {
    const wx = (w.x1 + w.x2) / 2;
    const lo = Math.min(w.y1, w.y2);
    const hi = Math.max(w.y1, w.y2);
    if (requireContained) {
      if (lo < top - tol || hi > bottom + tol || hi - lo < 8) return null;
    } else if (Math.min(hi, bottom) - Math.max(lo, top) < ROOM_MIN_OVERLAP) {
      return null;
    }
    const dW = Math.abs(wx - left);
    const dE = Math.abs(wx - right);
    if (dW <= tol && dW <= dE) return 'west';
    if (dE <= tol) return 'east';
    return null;
  }

  return null;
}

function findMatchingZoneForFloor(map: MapDefinition, fl: FloorRegion): MapZone | null {
  if ((fl.level ?? 0) !== 0) return null;
  const tol = 24;
  for (let i = map.zones.length - 1; i >= 0; i--) {
    const z = map.zones[i];
    if (
      Math.abs(z.x - fl.x) <= tol &&
      Math.abs(z.y - fl.y) <= tol &&
      Math.abs(z.x + z.w - (fl.x + fl.w)) <= tol &&
      Math.abs(z.y + z.h - (fl.y + fl.h)) <= tol
    ) {
      return z;
    }
  }
  return null;
}

export function getRoomCornerPos(rect: RoomRect, corner: RectCorner): { x: number; y: number } {
  switch (corner) {
    case 'nw':
      return { x: rect.x, y: rect.y };
    case 'ne':
      return { x: rect.x + rect.w, y: rect.y };
    case 'sw':
      return { x: rect.x, y: rect.y + rect.h };
    case 'se':
      return { x: rect.x + rect.w, y: rect.y + rect.h };
  }
}

export function hitTestRoomCorner2D(
  rect: RoomRect,
  wx: number,
  wy: number,
  radius = 28,
): RectCorner | null {
  const corners: RectCorner[] = ['nw', 'ne', 'sw', 'se'];
  let best: RectCorner | null = null;
  let bestD = radius;
  for (const c of corners) {
    const p = getRoomCornerPos(rect, c);
    const d = Math.hypot(wx - p.x, wy - p.y);
    if (d <= bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/**
 * Magnet-snap a point's X to nearby vertical wall lines and Y to nearby horizontal wall lines
 * on the same level so dragging/resizing a room aligns seamlessly edge-to-edge onto any wall.
 */
export function snapPointToWallLines(
  walls: WallSegment[],
  x: number,
  y: number,
  radius = 18,
  level: StoryLevel = 0,
  excludeWallIds?: Set<string>,
  includeLowerLevel = false,
): { x: number; y: number; snappedX: boolean; snappedY: boolean } {
  let bestX = x;
  let bestY = y;
  let distX = radius;
  let distY = radius;
  let snappedX = false;
  let snappedY = false;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const wLvl: StoryLevel = w.level === 2 ? 2 : w.level === 1 ? 1 : 0;
    const isLower = includeLowerLevel && level >= 1 && wLvl === level - 1 && w.material !== 'half' && w.material !== 'hedge';
    if (wLvl !== level && !isLower) continue;
    if (excludeWallIds && excludeWallIds.has(w.id)) continue;
    if (isVerticalWall(w)) {
      const lo = Math.min(w.y1, w.y2);
      const hi = Math.max(w.y1, w.y2);
      if (y < lo - 240 || y > hi + 240) continue;
      const wx = Math.round((w.x1 + w.x2) / 2);
      const d = Math.abs(x - wx);
      if (d < distX) {
        distX = d;
        bestX = wx;
        snappedX = true;
      }
    } else if (isHorizontalWall(w)) {
      const lo = Math.min(w.x1, w.x2);
      const hi = Math.max(w.x1, w.x2);
      if (x < lo - 240 || x > hi + 240) continue;
      const wy = Math.round((w.y1 + w.y2) / 2);
      const d = Math.abs(y - wy);
      if (d < distY) {
        distY = d;
        bestY = wy;
        snappedY = true;
      }
    }
  }

  return { x: bestX, y: bestY, snappedX, snappedY };
}

/** Compute the new room rectangle when dragging one corner while pinning the opposite corner */
export function computeResizedRect(
  orig: RoomRect,
  corner: RectCorner,
  targetX: number,
  targetY: number,
  opts?: {
    minW?: number;
    minH?: number;
    maxW?: number;
    maxH?: number;
    mapW?: number;
    mapH?: number;
  },
): RoomRect {
  const minW = opts?.minW ?? 96;
  const minH = opts?.minH ?? 96;
  const maxW = opts?.maxW ?? 2400;
  const maxH = opts?.maxH ?? 2400;
  const mapW = opts?.mapW ?? 20000;
  const mapH = opts?.mapH ?? 20000;

  let left = orig.x;
  let right = orig.x + orig.w;
  let top = orig.y;
  let bottom = orig.y + orig.h;

  const clampedX = Math.max(0, Math.min(mapW, Math.round(targetX)));
  const clampedY = Math.max(0, Math.min(mapH, Math.round(targetY)));

  if (corner === 'nw' || corner === 'sw') {
    left = Math.max(Math.max(0, right - maxW), Math.min(right - minW, clampedX));
  } else {
    right = Math.min(Math.min(mapW, left + maxW), Math.max(left + minW, clampedX));
  }

  if (corner === 'nw' || corner === 'ne') {
    top = Math.max(Math.max(0, bottom - maxH), Math.min(bottom - minH, clampedY));
  } else {
    bottom = Math.min(Math.min(mapH, top + maxH), Math.max(top + minH, clampedY));
  }

  return {
    x: Math.round(left),
    y: Math.round(top),
    w: Math.round(right - left),
    h: Math.round(bottom - top),
    level: orig.level,
  };
}

/**
 * Given any selected target (`floor`, `zone`, or a room's perimeter `wall`), returns the
 * enclosing resizable room/floor/zone bounds so corner resize handles show automatically.
 */
export function resolveResizableBounds(
  map: MapDefinition,
  target: HitTarget | null,
): ResizableRoomInfo | null {
  if (!target) return null;

  const inspectFloor = (idx: number): ResizableRoomInfo | null => {
    if (idx < 1 || idx >= map.floors.length) return null;
    const fl = map.floors[idx];
    if (!fl || fl.w < 24 || fl.h < 24) return null;
    const rect: RoomRect = {
      x: fl.x,
      y: fl.y,
      w: fl.w,
      h: fl.h,
      level: fl.level === 2 ? 2 : fl.level === 1 ? 1 : 0,
    };
    let wallCount = 0;
    for (let i = 0; i < map.walls.length; i++) {
      if (classifyWallOnRectSide(map.walls[i], rect, ROOM_EDGE_TOL, true)) wallCount++;
    }
    const zone = findMatchingZoneForFloor(map, fl);
    return {
      kind: wallCount >= 1 && fl.surface !== 'water' ? 'room' : 'floor',
      floorIndex: idx,
      zoneId: zone?.id ?? null,
      rect,
      wallCount,
    };
  };

  if (target.kind === 'floor') {
    return inspectFloor(target.index);
  }

  if (target.kind === 'zone') {
    const z = map.zones.find((it) => it.id === target.id);
    if (!z) return null;
    for (let i = map.floors.length - 1; i >= 1; i--) {
      const fl = map.floors[i];
      if ((fl.level ?? 0) !== 0) continue;
      if (
        Math.abs(z.x - fl.x) <= 24 &&
        Math.abs(z.y - fl.y) <= 24 &&
        Math.abs(z.x + z.w - (fl.x + fl.w)) <= 24 &&
        Math.abs(z.y + z.h - (fl.y + fl.h)) <= 24
      ) {
        const info = inspectFloor(i);
        if (info) return { ...info, zoneId: z.id };
      }
    }
    return {
      kind: 'zone',
      floorIndex: -1,
      zoneId: z.id,
      rect: { x: z.x, y: z.y, w: z.w, h: z.h, level: 0 },
      wallCount: 0,
    };
  }

  if (target.kind === 'wall') {
    const w = map.walls.find((it) => it.id === target.id);
    if (!w) return null;
    const wLvl: StoryLevel = w.level === 2 ? 2 : w.level === 1 ? 1 : 0;
    let best: ResizableRoomInfo | null = null;
    let bestArea = Infinity;
    for (let i = map.floors.length - 1; i >= 1; i--) {
      const fl = map.floors[i];
      if ((fl.level ?? 0) !== wLvl) continue;
      if (fl.surface === 'water' || fl.w > 2400 || fl.h > 2400) continue;
      const rect: RoomRect = { x: fl.x, y: fl.y, w: fl.w, h: fl.h, level: wLvl };
      if (!classifyWallOnRectSide(w, rect, ROOM_EDGE_TOL, true)) continue;
      const info = inspectFloor(i);
      if (!info || info.wallCount < 1) continue;
      const area = fl.w * fl.h;
      if (!best || info.wallCount > best.wallCount || (info.wallCount === best.wallCount && area < bestArea)) {
        best = info;
        bestArea = area;
      }
    }
    return best;
  }

  if (target.kind === 'furniture') {
    const f = map.furniture.find((it) => it.id === target.id);
    if (
      !f ||
      (!isDaisOrStageKind(f.kind) &&
        f.kind !== 'platform' &&
        f.kind !== 'brick_balcony' &&
        f.kind !== 'roof_slab' &&
        f.kind !== 'rooftop_deck')
    ) {
      return null;
    }
    // `brick_balcony` keeps its (x, y, w, h) axis-aligned in all 4 open-side orientations!
    if (f.kind !== 'brick_balcony') {
      const rot = Math.abs((((f.rotation ?? 0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
      const axisAligned =
        rot < 0.05 || Math.abs(rot - Math.PI) < 0.05 || Math.abs(rot - Math.PI * 2) < 0.05;
      if (!axisAligned) return null;
    }
    const fLvl: StoryLevel = f.level === 2 ? 2 : f.level === 1 ? 1 : 0;
    return {
      kind: 'floor',
      floorIndex: -1,
      zoneId: null,
      furnitureId: f.id,
      rect: { x: f.x, y: f.y, w: f.w, h: f.h, level: fLvl },
      wallCount: 0,
    };
  }

  return null;
}

/** Captures an immutable pre-drag snapshot of a room (walls, doors, windows, mounts, floor, zone) */
export function captureRoomResizeSnapshot(
  map: MapDefinition,
  info: ResizableRoomInfo,
): RoomResizeSnapshot | null {
  const emptySide = (side: RoomSide): RoomSideSnapshot => ({
    side,
    walls: [],
    doors: [],
    mounts: [],
    adjacentFloorSpans: [],
  });
  const sides: Record<RoomSide, RoomSideSnapshot> = {
    north: emptySide('north'),
    south: emptySide('south'),
    west: emptySide('west'),
    east: emptySide('east'),
  };
  const ownedWallIds = new Set<string>();
  const ownedDoorIds = new Set<string>();
  const ownedMountIds = new Set<string>();
  const preExistingTouchedWallIds = new Set<string>();

  const baseWalls = map.walls.map((w) => ({ ...w }));
  const baseFurniture = map.furniture.map((f) => ({ ...f }));
  const baseFloor = info.floorIndex >= 1 && map.floors[info.floorIndex] ? { ...map.floors[info.floorIndex] } : undefined;
  const baseZone = info.zoneId
    ? (() => {
        const z = map.zones.find((it) => it.id === info.zoneId);
        return z ? { ...z, labelPos: z.labelPos ? { ...z.labelPos } : undefined } : undefined;
      })()
    : undefined;

  const rect = { ...info.rect };
  if (info.kind === 'room' && baseFloor) {
    const left = rect.x;
    const right = rect.x + rect.w;
    const top = rect.y;
    const bottom = rect.y + rect.h;

    for (const w of baseWalls) {
      const side = classifyWallOnRectSide(w, rect, ROOM_EDGE_TOL, true);
      if (side) {
        sides[side].walls.push(w);
        ownedWallIds.add(w.id);
      } else if (classifyWallOnRectSide(w, rect, ROOM_EDGE_TOL, false)) {
        preExistingTouchedWallIds.add(w.id);
      }
    }

    const sortSideWalls = (side: RoomSide) => {
      const horiz = side === 'north' || side === 'south';
      sides[side].walls.sort((a, b) =>
        horiz
          ? Math.min(a.x1, a.x2) - Math.min(b.x1, b.x2)
          : Math.min(a.y1, a.y2) - Math.min(b.y1, b.y2),
      );
      const nonWin = sides[side].walls.find((w) => !w.id.startsWith('win_') && w.material !== 'glass');
      sides[side].templateWall = nonWin ?? sides[side].walls[0];
    };
    sortSideWalls('north');
    sortSideWalls('south');
    sortSideWalls('west');
    sortSideWalls('east');

    for (const f of baseFurniture) {
      if ((f.level ?? 0) !== rect.level) continue;
      const cx = f.x + f.w / 2;
      const cy = f.y + f.h / 2;
      const isVert = Math.abs(Math.sin(f.rotation ?? 0)) > 0.707;
      if (isDoorKind(f.kind)) {
        if (!isVert && cx >= left - 8 && cx <= right + 8) {
          const dN = Math.abs(cy - top);
          const dS = Math.abs(cy - bottom);
          if (dN <= 22 && dN <= dS) {
            sides.north.doors.push(f);
            ownedDoorIds.add(f.id);
          } else if (dS <= 22) {
            sides.south.doors.push(f);
            ownedDoorIds.add(f.id);
          }
        } else if (isVert && cy >= top - 8 && cy <= bottom + 8) {
          const dW = Math.abs(cx - left);
          const dE = Math.abs(cx - right);
          if (dW <= 22 && dW <= dE) {
            sides.west.doors.push(f);
            ownedDoorIds.add(f.id);
          } else if (dE <= 22) {
            sides.east.doors.push(f);
            ownedDoorIds.add(f.id);
          }
        }
      } else if (WALL_MOUNT_KINDS.has(f.kind)) {
        if (!isVert && cx >= left + 8 && cx <= right - 8) {
          const dN = Math.abs(cy - top);
          const dS = Math.abs(cy - bottom);
          if (dN <= 24 && dN <= dS) {
            sides.north.mounts.push({ item: f, t: (cx - left) / Math.max(1, rect.w), perpOffset: cy - top });
            ownedMountIds.add(f.id);
          } else if (dS <= 24) {
            sides.south.mounts.push({ item: f, t: (cx - left) / Math.max(1, rect.w), perpOffset: cy - bottom });
            ownedMountIds.add(f.id);
          }
        } else if (isVert && cy >= top + 8 && cy <= bottom - 8) {
          const dW = Math.abs(cx - left);
          const dE = Math.abs(cx - right);
          if (dW <= 24 && dW <= dE) {
            sides.west.mounts.push({ item: f, t: (cy - top) / Math.max(1, rect.h), perpOffset: cx - left });
            ownedMountIds.add(f.id);
          } else if (dE <= 24) {
            sides.east.mounts.push({ item: f, t: (cy - top) / Math.max(1, rect.h), perpOffset: cx - right });
            ownedMountIds.add(f.id);
          }
        }
      }
    }

    // Track adjacent same-level room floors right outside each side (locks merged open passages!)
    for (let j = 1; j < map.floors.length; j++) {
      if (j === info.floorIndex) continue;
      const other = map.floors[j];
      if ((other.level ?? 0) !== rect.level || other.surface === 'water') continue;
      const oL = other.x;
      const oR = other.x + other.w;
      const oT = other.y;
      const oB = other.y + other.h;
      if (oL < left - 16 && oR >= left - ROOM_EDGE_TOL) {
        const ov0 = Math.max(top, oT);
        const ov1 = Math.min(bottom, oB);
        if (ov1 - ov0 >= 20) sides.west.adjacentFloorSpans.push([ov0, ov1]);
      }
      if (oR > right + 16 && oL <= right + ROOM_EDGE_TOL) {
        const ov0 = Math.max(top, oT);
        const ov1 = Math.min(bottom, oB);
        if (ov1 - ov0 >= 20) sides.east.adjacentFloorSpans.push([ov0, ov1]);
      }
      if (oT < top - 16 && oB >= top - ROOM_EDGE_TOL) {
        const ov0 = Math.max(left, oL);
        const ov1 = Math.min(right, oR);
        if (ov1 - ov0 >= 20) sides.north.adjacentFloorSpans.push([ov0, ov1]);
      }
      if (oB > bottom + 16 && oT <= bottom + ROOM_EDGE_TOL) {
        const ov0 = Math.max(left, oL);
        const ov1 = Math.min(right, oR);
        if (ov1 - ov0 >= 20) sides.south.adjacentFloorSpans.push([ov0, ov1]);
      }
    }
    sides.north.adjacentFloorSpans = mergeIntervals(sides.north.adjacentFloorSpans);
    sides.south.adjacentFloorSpans = mergeIntervals(sides.south.adjacentFloorSpans);
    sides.west.adjacentFloorSpans = mergeIntervals(sides.west.adjacentFloorSpans);
    sides.east.adjacentFloorSpans = mergeIntervals(sides.east.adjacentFloorSpans);
  }

  const fallbackWallTemplate =
    sides.north.templateWall ??
    sides.south.templateWall ??
    sides.west.templateWall ??
    sides.east.templateWall;

  return {
    kind: info.kind,
    floorIndex: info.floorIndex,
    zoneId: info.zoneId,
    ...(info.furnitureId ? { furnitureId: info.furnitureId } : {}),
    origRect: rect,
    sides,
    ownedWallIds,
    ownedDoorIds,
    ownedMountIds,
    preExistingTouchedWallIds,
    fallbackWallTemplate,
    baseWalls,
    baseFurniture,
    baseFloor,
    baseZone,
  };
}

function makeAxisWallFromTemplate(
  side: RoomSide,
  template: WallSegment,
  id: string,
  a: number,
  b: number,
  perp: number,
): WallSegment {
  const horiz = side === 'north' || side === 'south';
  return {
    ...template,
    id,
    x1: Math.round(horiz ? a : perp),
    y1: Math.round(horiz ? perp : a),
    x2: Math.round(horiz ? b : perp),
    y2: Math.round(horiz ? perp : b),
  };
}

function resizeRoomSide(
  snap: RoomSideSnapshot,
  oldStart: number,
  oldEnd: number,
  newStart: number,
  newEnd: number,
  newPerp: number,
  perpMoved: boolean,
  idPrefix: string,
  fallbackTemplate?: WallSegment,
): { walls: WallSegment[]; doors: FurnitureItem[]; mounts: FurnitureItem[] } {
  const horiz = snap.side === 'north' || snap.side === 'south';
  const oldLen = Math.max(1, oldEnd - oldStart);
  const newLen = Math.max(1, newEnd - newStart);
  const structTemplate = snap.templateWall ?? fallbackTemplate;

  // Remap wall-mounted items (chalkboard / noticeboard / screen)
  const mounts: FurnitureItem[] = snap.mounts.map((m) => {
    const f = { ...m.item };
    const halfAlong = f.w / 2;
    const minC = newStart + Math.min(halfAlong + 6, newLen * 0.5);
    const maxC = newEnd - Math.min(halfAlong + 6, newLen * 0.5);
    const centerAlong = Math.max(minC, Math.min(maxC, newStart + m.t * newLen));
    const centerPerp = newPerp + m.perpOffset;
    if (horiz) {
      f.x = Math.round(centerAlong - f.w / 2);
      f.y = Math.round(centerPerp - f.h / 2);
    } else {
      f.x = Math.round(centerPerp - f.w / 2);
      f.y = Math.round(centerAlong - f.h / 2);
    }
    return f;
  });

  // Case 1: completely open side (e.g. merged wall with adjacent room)
  if (snap.walls.length === 0 && snap.doors.length === 0) {
    const walls: WallSegment[] = [];
    // If side was merged against an adjacent room and extended past it, seal newly exposed stubs
    if (!perpMoved && snap.adjacentFloorSpans.length > 0 && structTemplate) {
      if (oldStart - newStart >= ROOM_MIN_STUB) {
        walls.push(
          makeAxisWallFromTemplate(
            snap.side,
            structTemplate,
            `wall_${idPrefix}_ext_${snap.side}_a`,
            newStart,
            oldStart,
            newPerp,
          ),
        );
      }
      if (newEnd - oldEnd >= ROOM_MIN_STUB) {
        walls.push(
          makeAxisWallFromTemplate(
            snap.side,
            structTemplate,
            `wall_${idPrefix}_ext_${snap.side}_b`,
            oldEnd,
            newEnd,
            newPerp,
          ),
        );
      }
    }
    return { walls, doors: [], mounts };
  }

  const isWindowWall = (w: WallSegment): boolean =>
    w.id.startsWith('win_') ||
    (Boolean(structTemplate) && structTemplate!.material !== 'glass' && w.material === 'glass');

  const spanOf = (w: WallSegment): [number, number] =>
    horiz ? [Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)] : [Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)];

  const structuralOriginals = snap.walls.filter((w) => !isWindowWall(w));
  const windowOriginals = snap.walls.filter((w) => isWindowWall(w));
  const reuseIds = structuralOriginals.map((w) => w.id);
  let reuseCursor = 0;
  const nextStructId = (fallbackIdx: number) =>
    reuseCursor < reuseIds.length ? reuseIds[reuseCursor++] : `wall_${idPrefix}_rs_${snap.side}_${fallbackIdx}`;

  // Simple single full wall spanning the whole side
  if (
    snap.walls.length === 1 &&
    snap.doors.length === 0 &&
    !isWindowWall(snap.walls[0])
  ) {
    const [lo, hi] = spanOf(snap.walls[0]);
    const pinStart = Math.abs(lo - oldStart) <= ROOM_EDGE_TOL;
    const pinEnd = Math.abs(hi - oldEnd) <= ROOM_EDGE_TOL;
    if (pinStart && pinEnd) {
      return {
        walls: [makeAxisWallFromTemplate(snap.side, snap.walls[0], snap.walls[0].id, newStart, newEnd, newPerp)],
        doors: [],
        mounts,
      };
    }
  }

  // Collect original solid/window + door spans to detect frameless open gaps (e.g. merged archways!)
  const occupiedOrig: Array<[number, number]> = snap.walls.map(spanOf);
  for (const d of snap.doors) {
    const c = horiz ? d.x + d.w / 2 : d.y + d.h / 2;
    occupiedOrig.push([c - d.w / 2 - 4, c + d.w / 2 + 4]);
  }
  const emptyOrigGaps = subtractIntervals(oldStart, oldEnd, occupiedOrig, 24);

  // Build non-overlapping feature intervals (doors, framed windows, and frameless open gaps)
  interface PlacedFeature {
    kind: 'door' | 'window' | 'gap';
    origCenter: number;
    t: number;
    desiredW: number;
    minW: number;
    lockedSpan?: [number, number];
    door?: FurnitureItem;
    winWall?: WallSegment;
  }

  const features: PlacedFeature[] = [];

  for (const d of snap.doors) {
    const origC = horiz ? d.x + d.w / 2 : d.y + d.h / 2;
    features.push({
      kind: 'door',
      origCenter: origC,
      t: Math.max(0, Math.min(1, (origC - oldStart) / oldLen)),
      desiredW: d.w,
      minW: Math.min(d.w, 56),
      door: d,
    });
  }

  for (const ww of windowOriginals) {
    const [lo, hi] = spanOf(ww);
    const len = hi - lo;
    const origC = (lo + hi) / 2;
    features.push({
      kind: 'window',
      origCenter: origC,
      t: Math.max(0, Math.min(1, (origC - oldStart) / oldLen)),
      desiredW: len,
      minW: Math.min(len, 32),
      winWall: ww,
    });
  }

  for (const [ga, gb] of emptyOrigGaps) {
    const backedByAdj =
      !perpMoved &&
      snap.adjacentFloorSpans.some(([aa, ab]) => intervalsOverlap(ga, gb, aa, ab, 18));
    if (backedByAdj) {
      const clampedA = Math.max(newStart, ga);
      const clampedB = Math.min(newEnd, gb);
      if (clampedB - clampedA >= 18) {
        features.push({
          kind: 'gap',
          origCenter: (ga + gb) / 2,
          t: ((ga + gb) / 2 - oldStart) / oldLen,
          desiredW: clampedB - clampedA,
          minW: 18,
          lockedSpan: [clampedA, clampedB],
        });
      }
    } else {
      const scaledA = newStart + ((ga - oldStart) / oldLen) * newLen;
      const scaledB = newStart + ((gb - oldStart) / oldLen) * newLen;
      if (scaledB - scaledA >= 18) {
        features.push({
          kind: 'gap',
          origCenter: (ga + gb) / 2,
          t: ((ga + gb) / 2 - oldStart) / oldLen,
          desiredW: scaledB - scaledA,
          minW: 18,
          lockedSpan: [scaledA, scaledB],
        });
      }
    }
  }

  features.sort((a, b) => a.origCenter - b.origCenter);

  // Compute real-world widths for doors & windows (shrink proportionally ONLY if wall is too short!)
  const dynamicFeats = features.filter((ft) => !ft.lockedSpan);
  const lockedUsed = features
    .filter((ft) => Boolean(ft.lockedSpan))
    .reduce((acc, ft) => acc + (ft.lockedSpan![1] - ft.lockedSpan![0]), 0);
  const pierReserve = dynamicFeats.length > 0 ? Math.min(newLen * 0.28, (dynamicFeats.length + 1) * 16) : 0;
  const availForDynamic = Math.max(0, newLen - lockedUsed - pierReserve);
  const desiredDynamicSum = dynamicFeats.reduce((acc, ft) => acc + ft.desiredW, 0);
  const dynScale =
    desiredDynamicSum > 0 && desiredDynamicSum > availForDynamic
      ? Math.max(0.25, availForDynamic / desiredDynamicSum)
      : 1;

  const cutIntervals: Array<[number, number]> = [];
  const outWalls: WallSegment[] = [];
  const outDoors: FurnitureItem[] = [];

  // Place features sequentially left-to-right with zero overlap
  const placedSpans: Array<{ ft: PlacedFeature; a: number; b: number }> = [];
  for (const ft of features) {
    if (ft.lockedSpan) {
      placedSpans.push({ ft, a: ft.lockedSpan[0], b: ft.lockedSpan[1] });
      continue;
    }
    const w = Math.max(16, Math.round(ft.desiredW * dynScale));
    const pad = Math.min(16, Math.max(0, (newLen - w) / 2));
    const desiredC = newStart + ft.t * newLen;
    const a = Math.max(newStart + pad, Math.min(newEnd - pad - w, desiredC - w / 2));
    placedSpans.push({ ft, a, b: a + w });
  }

  // Forward pass to prevent collisions between adjacent features
  for (let i = 1; i < placedSpans.length; i++) {
    const prev = placedSpans[i - 1];
    const cur = placedSpans[i];
    if (cur.ft.lockedSpan) continue;
    const minSep = prev.ft.kind === 'gap' ? 0 : 14;
    if (cur.a < prev.b + minSep) {
      const shift = prev.b + minSep - cur.a;
      const w = cur.b - cur.a;
      cur.a = Math.min(newEnd - w, cur.a + shift);
      cur.b = cur.a + w;
    }
  }
  // Backward pass to keep everything inside [newStart, newEnd]
  for (let i = placedSpans.length - 1; i >= 0; i--) {
    const cur = placedSpans[i];
    if (cur.ft.lockedSpan) continue;
    const limit = i === placedSpans.length - 1 ? newEnd : placedSpans[i + 1].a - (placedSpans[i + 1].ft.kind === 'gap' ? 0 : 14);
    if (cur.b > limit) {
      const w = Math.min(cur.b - cur.a, Math.max(16, limit - newStart));
      cur.b = limit;
      cur.a = Math.max(newStart, limit - w);
    }
  }

  for (const ps of placedSpans) {
    const spanW = ps.b - ps.a;
    if (spanW < 14) continue;
    if (ps.ft.kind === 'door' && ps.ft.door) {
      const d = { ...ps.ft.door };
      const finalW = Math.max(36, Math.round(spanW));
      const c = (ps.a + ps.b) / 2;
      d.w = finalW;
      if (horiz) {
        d.x = Math.round(c - finalW / 2);
        d.y = Math.round(newPerp - d.h / 2);
      } else {
        d.x = Math.round(newPerp - finalW / 2);
        d.y = Math.round(c - d.h / 2);
      }
      outDoors.push(d);
      cutIntervals.push([c - finalW / 2, c + finalW / 2]);
    } else if (ps.ft.kind === 'window' && ps.ft.winWall) {
      outWalls.push(
        makeAxisWallFromTemplate(snap.side, ps.ft.winWall, ps.ft.winWall.id, ps.a, ps.b, newPerp),
      );
      cutIntervals.push([ps.a, ps.b]);
    } else if (ps.ft.kind === 'gap') {
      cutIntervals.push([ps.a, ps.b]);
    }
  }

  // Fill remaining intervals with crisp structural walls (brick / solid / etc.)
  if (structTemplate) {
    const solidSpans = subtractIntervals(newStart, newEnd, cutIntervals, 12);
    for (let i = 0; i < solidSpans.length; i++) {
      const [sa, sb] = solidSpans[i];
      outWalls.push(
        makeAxisWallFromTemplate(snap.side, structTemplate, nextStructId(i), sa, sb, newPerp),
      );
    }
  }

  return { walls: outWalls, doors: outDoors, mounts };
}

/**
 * Computes lossless resized room elements (floor, zone, walls, doors, wall-mounted props)
 * directly from the pre-drag snapshot.
 */
export function computeResizedRoomFromSnapshot(
  snapshot: RoomResizeSnapshot,
  newRect: RoomRect,
): {
  foreignWalls: WallSegment[];
  roomWalls: WallSegment[];
  furniture: FurnitureItem[];
  floor?: FloorRegion;
  zone?: MapZone;
} {
  const foreignWalls = snapshot.baseWalls
    .filter((w) => !snapshot.ownedWallIds.has(w.id))
    .map((w) => ({ ...w }));

  const floor = snapshot.baseFloor
    ? {
        ...snapshot.baseFloor,
        x: Math.round(newRect.x),
        y: Math.round(newRect.y),
        w: Math.round(newRect.w),
        h: Math.round(newRect.h),
      }
    : undefined;

  const zone = snapshot.baseZone
    ? (() => {
        const inset = snapshot.floorIndex >= 1 ? 8 : 0;
        const zx = Math.round(newRect.x + inset);
        const zy = Math.round(newRect.y + inset);
        const zw = Math.max(32, Math.round(newRect.w - inset * 2));
        const zh = Math.max(32, Math.round(newRect.h - inset * 2));
        return {
          ...snapshot.baseZone,
          x: zx,
          y: zy,
          w: zw,
          h: zh,
          labelPos: snapshot.baseZone.labelPos
            ? { x: Math.round(zx + zw / 2), y: Math.round(zy + 26) }
            : undefined,
        };
      })()
    : undefined;

  if (snapshot.kind !== 'room') {
    const fId = snapshot.furnitureId;
    return {
      foreignWalls,
      roomWalls: [],
      furniture: snapshot.baseFurniture.map((f) =>
        fId && f.id === fId
          ? {
              ...f,
              x: Math.round(newRect.x),
              y: Math.round(newRect.y),
              w: Math.max(28, Math.round(newRect.w)),
              h: Math.max(28, Math.round(newRect.h)),
            }
          : { ...f },
      ),
      floor,
      zone,
    };
  }

  const orig = snapshot.origRect;
  const oL = orig.x;
  const oR = orig.x + orig.w;
  const oT = orig.y;
  const oB = orig.y + orig.h;
  const nL = newRect.x;
  const nR = newRect.x + newRect.w;
  const nT = newRect.y;
  const nB = newRect.y + newRect.h;

  const idPrefix = (snapshot.baseFloor?.id || `f${snapshot.floorIndex}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(-10);
  const rN = resizeRoomSide(snapshot.sides.north, oL, oR, nL, nR, nT, Math.abs(nT - oT) > 2, idPrefix, snapshot.fallbackWallTemplate);
  const rS = resizeRoomSide(snapshot.sides.south, oL, oR, nL, nR, nB, Math.abs(nB - oB) > 2, idPrefix, snapshot.fallbackWallTemplate);
  const rW = resizeRoomSide(snapshot.sides.west, oT, oB, nT, nB, nL, Math.abs(nL - oL) > 2, idPrefix, snapshot.fallbackWallTemplate);
  const rE = resizeRoomSide(snapshot.sides.east, oT, oB, nT, nB, nR, Math.abs(nR - oR) > 2, idPrefix, snapshot.fallbackWallTemplate);

  const roomWalls = [...rN.walls, ...rS.walls, ...rW.walls, ...rE.walls];
  const updatedDoorMap = new Map<string, FurnitureItem>();
  for (const d of [...rN.doors, ...rS.doors, ...rW.doors, ...rE.doors]) {
    updatedDoorMap.set(d.id, d);
  }
  const updatedMountMap = new Map<string, FurnitureItem>();
  for (const m of [...rN.mounts, ...rS.mounts, ...rW.mounts, ...rE.mounts]) {
    updatedMountMap.set(m.id, m);
  }

  const furniture = snapshot.baseFurniture.map((f) => {
    const ud = updatedDoorMap.get(f.id);
    if (ud) return ud;
    const um = updatedMountMap.get(f.id);
    if (um) return um;
    return { ...f };
  });

  return { foreignWalls, roomWalls, furniture, floor, zone };
}

export interface MergeRoomWallsParams {
  existingWalls: WallSegment[];
  existingFloors: FloorRegion[];
  existingFurniture: FurnitureItem[];
  newRoomRect: RoomRect;
  newRoomWalls: WallSegment[];
  newRoomDoorway?: FurnitureItem | null;
  /** Skip this floor index in existingFloors (used when merging a resized room itself) */
  ignoreFloorIndex?: number;
  /** Skip opening collinear boundary overlap for these existing wall IDs (untouched pre-existing walls) */
  ignoreCollinearWallIds?: Set<string>;
}

export interface MergeRoomWallsResult {
  existingWalls: WallSegment[];
  newRoomWalls: WallSegment[];
  existingFurniture: FurnitureItem[];
  keepNewDoorway: boolean;
  openedSegments: OpenedWallHighlight[];
  openedCount: number;
}

function pointStrictlyInFloor(fl: FloorRegion, px: number, py: number): boolean {
  return px > fl.x + 2 && px < fl.x + fl.w - 2 && py > fl.y + 2 && py < fl.y + fl.h - 2;
}

/**
 * Boolean-merges a newly drawn (or resized) room against any existing walls / rooms on the same
 * story level:
 * - Walls passing strictly inside the new room are opened cleanly at the room's border.
 * - Dividing walls shared edge-to-edge between two rooms (or touched standalone walls) open on BOTH sides.
 * - Co-exterior overlapping walls (both rooms on the same side of an outer wall) stay CLOSED without duplicates!
 * - New room walls that fall inside a merged adjacent room's interior are clipped away cleanly.
 * - Orphaned doorway frames left hovering in opened wall spans are removed.
 */
export function mergeRoomWalls(params: MergeRoomWallsParams): MergeRoomWallsResult {
  const {
    existingWalls,
    existingFloors,
    existingFurniture,
    newRoomRect,
    newRoomWalls,
    newRoomDoorway,
    ignoreFloorIndex = -1,
    ignoreCollinearWallIds,
  } = params;

  const lvl = newRoomRect.level;
  const rx = newRoomRect.x;
  const ry = newRoomRect.y;
  const rw = newRoomRect.w;
  const rh = newRoomRect.h;
  const right = rx + rw;
  const bottom = ry + rh;

  // Candidate existing room floors (never base ground index 0, never water pools, same level)
  const candidateFloors: Array<{ index: number; fl: FloorRegion; rect: RoomRect }> = [];
  for (let i = 1; i < existingFloors.length; i++) {
    if (i === ignoreFloorIndex) continue;
    const fl = existingFloors[i];
    if ((fl.level ?? 0) !== lvl || fl.surface === 'water') continue;
    candidateFloors.push({
      index: i,
      fl,
      rect: { x: fl.x, y: fl.y, w: fl.w, h: fl.h, level: lvl },
    });
  }

  const mergedFloorIndices = new Set<number>();
  const openedSegments: OpenedWallHighlight[] = [];
  let openedCount = 0;

  const newWallCuts: Record<RoomSide, Array<[number, number]>> = {
    north: [],
    south: [],
    west: [],
    east: [],
  };
  const coExteriorCuts: Record<RoomSide, Array<[number, number]>> = {
    north: [],
    south: [],
    west: [],
    east: [],
  };

  const markFloorsContainingWall = (w: WallSegment) => {
    for (const cf of candidateFloors) {
      if (classifyWallOnRectSide(w, cf.rect, ROOM_EDGE_TOL + 4, false)) {
        mergedFloorIndices.add(cf.index);
      }
    }
  };

  // Track walls clipped strictly inside newRoomRect (also helps detect manual floorless co-exterior walls)
  const interiorClippedWalls: WallSegment[] = [];
  const nearEdgeOfNewRoom = (w: WallSegment): RoomSide | null =>
    classifyWallOnRectSide(w, newRoomRect, ROOM_EDGE_TOL, false);

  // Pass 1: identify walls strictly inside newRoomRect vs collinear on its boundary
  const deferredCollinear: Array<{ w: WallSegment; side: RoomSide; origIdx: number }> = [];
  const wallOutputs: WallSegment[][] = existingWalls.map((w) => [w]);

  for (let i = 0; i < existingWalls.length; i++) {
    const w = existingWalls[i];
    if ((w.level ?? 0) !== lvl) continue;

    const edgeSide = nearEdgeOfNewRoom(w);
    if (edgeSide) {
      deferredCollinear.push({ w, side: edgeSide, origIdx: i });
      continue;
    }

    const segLen = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    if (segLen < 8) continue;

    const clip = clipSegmentAgainstRect(
      w.x1,
      w.y1,
      w.x2,
      w.y2,
      rx + ROOM_INTERIOR_EPS,
      ry + ROOM_INTERIOR_EPS,
      Math.max(1, rw - ROOM_INTERIOR_EPS * 2),
      Math.max(1, rh - ROOM_INTERIOR_EPS * 2),
    );
    if (!clip.inside) continue;
    const [ti0, ti1] = clip.inside;
    if ((ti1 - ti0) * segLen < 12) continue;

    // Wall runs strictly inside the new room -> open it!
    const dx = w.x2 - w.x1;
    const dy = w.y2 - w.y1;
    openedSegments.push({
      x1: Math.round(w.x1 + dx * ti0),
      y1: Math.round(w.y1 + dy * ti0),
      x2: Math.round(w.x1 + dx * ti1),
      y2: Math.round(w.y1 + dy * ti1),
      level: lvl,
    });
    openedCount += 1;
    interiorClippedWalls.push(w);
    markFloorsContainingWall(w);

    const kept: WallSegment[] = [];
    for (let k = 0; k < clip.outside.length; k++) {
      const [ta, tb] = clip.outside[k];
      if ((tb - ta) * segLen < ROOM_MIN_STUB) continue;
      kept.push({
        ...w,
        id: kept.length === 0 ? w.id : makeId('wall'),
        x1: Math.round(w.x1 + dx * ta),
        y1: Math.round(w.y1 + dy * ta),
        x2: Math.round(w.x1 + dx * tb),
        y2: Math.round(w.y1 + dy * tb),
      });
    }
    wallOutputs[i] = kept;
  }

  // Helper: determine if an overlapping interval [ov0, ov1] on `side` is a co-exterior wall
  const isCoExteriorOverlap = (side: RoomSide, edgeCoord: number, ov0: number, ov1: number): boolean => {
    const mid = (ov0 + ov1) / 2;
    const sampleOffset = 24;
    let inX = mid;
    let inY = edgeCoord;
    let outX = mid;
    let outY = edgeCoord;
    if (side === 'north') {
      inY = edgeCoord + sampleOffset;
      outY = edgeCoord - sampleOffset;
    } else if (side === 'south') {
      inY = edgeCoord - sampleOffset;
      outY = edgeCoord + sampleOffset;
    } else if (side === 'west') {
      inX = edgeCoord + sampleOffset;
      outX = edgeCoord - sampleOffset;
    } else {
      inX = edgeCoord - sampleOffset;
      outX = edgeCoord + sampleOffset;
    }

    let hasFloorOut = false;
    let hasFloorIn = false;
    for (const cf of candidateFloors) {
      if (pointStrictlyInFloor(cf.fl, outX, outY)) hasFloorOut = true;
      if (pointStrictlyInFloor(cf.fl, inX, inY)) hasFloorIn = true;
    }
    if (hasFloorIn && !hasFloorOut) return true;
    if (hasFloorOut) return false;

    // Extra guard for floorless hand-built 4-wall rooms overlapped along a shared exterior wall
    if (interiorClippedWalls.length > 0) {
      const horiz = side === 'north' || side === 'south';
      let perpInside = false;
      let perpOutside = false;
      for (const cw of interiorClippedWalls) {
        if (horiz && isVerticalWall(cw)) {
          const cx = (cw.x1 + cw.x2) / 2;
          if (cx < ov0 - ROOM_EDGE_TOL || cx > ov1 + ROOM_EDGE_TOL) continue;
          const loY = Math.min(cw.y1, cw.y2);
          const hiY = Math.max(cw.y1, cw.y2);
          if (side === 'north') {
            if (Math.abs(loY - edgeCoord) <= ROOM_EDGE_TOL && hiY > edgeCoord + 24) perpInside = true;
            if (loY < edgeCoord - 24) perpOutside = true;
          } else {
            if (Math.abs(hiY - edgeCoord) <= ROOM_EDGE_TOL && loY < edgeCoord - 24) perpInside = true;
            if (hiY > edgeCoord + 24) perpOutside = true;
          }
        } else if (!horiz && isHorizontalWall(cw)) {
          const cy = (cw.y1 + cw.y2) / 2;
          if (cy < ov0 - ROOM_EDGE_TOL || cy > ov1 + ROOM_EDGE_TOL) continue;
          const loX = Math.min(cw.x1, cw.x2);
          const hiX = Math.max(cw.x1, cw.x2);
          if (side === 'west') {
            if (Math.abs(loX - edgeCoord) <= ROOM_EDGE_TOL && hiX > edgeCoord + 24) perpInside = true;
            if (loX < edgeCoord - 24) perpOutside = true;
          } else {
            if (Math.abs(hiX - edgeCoord) <= ROOM_EDGE_TOL && loX < edgeCoord - 24) perpInside = true;
            if (hiX > edgeCoord + 24) perpOutside = true;
          }
        }
      }
      if (perpInside && !perpOutside) return true;
    }

    return false;
  };

  // Pass 2: process collinear boundary walls
  for (const { w, side, origIdx } of deferredCollinear) {
    if (ignoreCollinearWallIds && ignoreCollinearWallIds.has(w.id)) continue;
    const horiz = side === 'north' || side === 'south';
    const edgeCoord =
      side === 'north' ? ry : side === 'south' ? bottom : side === 'west' ? rx : right;
    const wallCoord = Math.round(horiz ? (w.y1 + w.y2) / 2 : (w.x1 + w.x2) / 2);
    const wLo = horiz ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2);
    const wHi = horiz ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2);
    const eLo = horiz ? rx : ry;
    const eHi = horiz ? right : bottom;

    const ov0 = Math.max(wLo, eLo);
    const ov1 = Math.min(wHi, eHi);
    if (ov1 - ov0 < ROOM_MIN_OVERLAP) continue;

    if (isCoExteriorOverlap(side, edgeCoord, ov0, ov1)) {
      // Shared outer wall: keep existing outer wall intact, drop duplicate new wall segment!
      newWallCuts[side].push([ov0, ov1]);
      coExteriorCuts[side].push([ov0, ov1]);
      continue;
    }

    // Dividing wall between two spaces -> OPEN both existing wall and new room wall!
    newWallCuts[side].push([ov0, ov1]);
    openedSegments.push(
      horiz
        ? { x1: Math.round(ov0), y1: wallCoord, x2: Math.round(ov1), y2: wallCoord, level: lvl }
        : { x1: wallCoord, y1: Math.round(ov0), x2: wallCoord, y2: Math.round(ov1), level: lvl },
    );
    openedCount += 1;
    markFloorsContainingWall(w);

    const remnants = subtractIntervals(wLo, wHi, [[ov0, ov1]], ROOM_MIN_STUB);
    wallOutputs[origIdx] = remnants.map(([ra, rb], idx) => ({
      ...w,
      id: idx === 0 ? w.id : makeId('wall'),
      x1: Math.round(horiz ? ra : wallCoord),
      y1: Math.round(horiz ? wallCoord : ra),
      x2: Math.round(horiz ? rb : wallCoord),
      y2: Math.round(horiz ? wallCoord : rb),
    }));
  }

  // Pass 2b: honor existing doorways sitting directly on a touched edge so new room never bricks them up
  const removedDoorIds = new Set<string>();
  for (const f of existingFurniture) {
    if ((f.level ?? 0) !== lvl) continue;
    if (!isDoorKind(f.kind)) continue;
    const cx = f.x + f.w / 2;
    const cy = f.y + f.h / 2;
    const isVert = Math.abs(Math.sin(f.rotation ?? 0)) > 0.707;
    const half = f.w / 2;

    // Strictly inside new room -> remove orphaned door frame
    if (
      cx > rx + ROOM_EDGE_TOL &&
      cx < right - ROOM_EDGE_TOL &&
      cy > ry + ROOM_EDGE_TOL &&
      cy < bottom - ROOM_EDGE_TOL
    ) {
      removedDoorIds.add(f.id);
      continue;
    }

    // Lying along one of the 4 edges of the new room
    const checkDoorEdge = (side: RoomSide, edgeCoord: number, alongCoord: number, eLo: number, eHi: number) => {
      const ov0 = Math.max(alongCoord - half, eLo);
      const ov1 = Math.min(alongCoord + half, eHi);
      if (ov1 - ov0 < 24) return;
      newWallCuts[side].push([ov0 - 4, ov1 + 4]);
      if (isCoExteriorOverlap(side, edgeCoord, ov0, ov1)) {
        coExteriorCuts[side].push([ov0 - 4, ov1 + 4]);
      } else {
        // Doorway on a newly opened wall between two rooms -> open passage seamlessly!
        removedDoorIds.add(f.id);
        const horiz = side === 'north' || side === 'south';
        openedSegments.push(
          horiz
            ? { x1: Math.round(ov0), y1: Math.round(edgeCoord), x2: Math.round(ov1), y2: Math.round(edgeCoord), level: lvl }
            : { x1: Math.round(edgeCoord), y1: Math.round(ov0), x2: Math.round(edgeCoord), y2: Math.round(ov1), level: lvl },
        );
        if (openedCount === 0) openedCount = 1;
      }
    };

    if (!isVert) {
      if (Math.abs(cy - ry) <= ROOM_EDGE_TOL) checkDoorEdge('north', ry, cx, rx, right);
      else if (Math.abs(cy - bottom) <= ROOM_EDGE_TOL) checkDoorEdge('south', bottom, cx, rx, right);
    } else {
      if (Math.abs(cx - rx) <= ROOM_EDGE_TOL) checkDoorEdge('west', rx, cy, ry, bottom);
      else if (Math.abs(cx - right) <= ROOM_EDGE_TOL) checkDoorEdge('east', right, cy, ry, bottom);
    }
  }

  // Pass 3: clip newRoomWalls against per-side cuts AND strict interiors of merged adjacent floors
  let nextNewWalls: WallSegment[] = [];
  for (const nw of newRoomWalls) {
    const side = classifyWallOnRectSide(nw, newRoomRect, ROOM_EDGE_TOL, true);
    if (!side || newWallCuts[side].length === 0) {
      nextNewWalls.push(nw);
      continue;
    }
    const horiz = side === 'north' || side === 'south';
    const wCoord = Math.round(horiz ? (nw.y1 + nw.y2) / 2 : (nw.x1 + nw.x2) / 2);
    const wLo = horiz ? Math.min(nw.x1, nw.x2) : Math.min(nw.y1, nw.y2);
    const wHi = horiz ? Math.max(nw.x1, nw.x2) : Math.max(nw.y1, nw.y2);
    const pieces = subtractIntervals(wLo, wHi, newWallCuts[side], ROOM_MIN_STUB);
    for (let k = 0; k < pieces.length; k++) {
      const [pa, pb] = pieces[k];
      nextNewWalls.push({
        ...nw,
        id: k === 0 ? nw.id : makeId('wall'),
        x1: Math.round(horiz ? pa : wCoord),
        y1: Math.round(horiz ? wCoord : pa),
        x2: Math.round(horiz ? pb : wCoord),
        y2: Math.round(horiz ? wCoord : pb),
      });
    }
  }

  for (const cf of candidateFloors) {
    if (!mergedFloorIndices.has(cf.index)) continue;
    const fl = cf.fl;
    const clipped: WallSegment[] = [];
    for (const nw of nextNewWalls) {
      const segLen = Math.hypot(nw.x2 - nw.x1, nw.y2 - nw.y1);
      if (segLen < ROOM_MIN_STUB) continue;
      // Keep segments lying cleanly on a true outer co-exterior edge of `fl`
      // (skip if another merged floor lies on the opposite side of that same seam!)
      const onFlEdge = classifyWallOnRectSide(nw, cf.rect, ROOM_EDGE_TOL - 4, false);
      if (onFlEdge) {
        const mx = (nw.x1 + nw.x2) / 2;
        const my = (nw.y1 + nw.y2) / 2;
        const off = 22;
        const ox = onFlEdge === 'west' ? mx - off : onFlEdge === 'east' ? mx + off : mx;
        const oy = onFlEdge === 'north' ? my - off : onFlEdge === 'south' ? my + off : my;
        const insideOtherMerged = candidateFloors.some(
          (o) => o.index !== cf.index && mergedFloorIndices.has(o.index) && pointStrictlyInFloor(o.fl, ox, oy),
        );
        if (!insideOtherMerged) {
          clipped.push(nw);
          continue;
        }
      }
      const clip = clipSegmentAgainstRect(
        nw.x1,
        nw.y1,
        nw.x2,
        nw.y2,
        fl.x + ROOM_INTERIOR_EPS,
        fl.y + ROOM_INTERIOR_EPS,
        Math.max(1, fl.w - ROOM_INTERIOR_EPS * 2),
        Math.max(1, fl.h - ROOM_INTERIOR_EPS * 2),
      );
      if (!clip.inside || (clip.inside[1] - clip.inside[0]) * segLen < 12) {
        clipped.push(nw);
        continue;
      }
      const dx = nw.x2 - nw.x1;
      const dy = nw.y2 - nw.y1;
      for (let k = 0; k < clip.outside.length; k++) {
        const [ta, tb] = clip.outside[k];
        if ((tb - ta) * segLen < ROOM_MIN_STUB) continue;
        clipped.push({
          ...nw,
          id: k === 0 ? nw.id : makeId('wall'),
          x1: Math.round(nw.x1 + dx * ta),
          y1: Math.round(nw.y1 + dy * ta),
          x2: Math.round(nw.x1 + dx * tb),
          y2: Math.round(nw.y1 + dy * tb),
        });
      }
    }
    nextNewWalls = clipped;
  }

  // Pass 4: drop orphaned doorway frames on opened spans or inside merged rooms
  const pointNearOpened = (px: number, py: number): boolean => {
    for (const seg of openedSegments) {
      if (pointToSegmentDist(px, py, seg.x1, seg.y1, seg.x2, seg.y2) <= ROOM_EDGE_TOL + 4) {
        return true;
      }
    }
    return false;
  };

  let keepNewDoorway = Boolean(newRoomDoorway);
  if (newRoomDoorway) {
    const dcx = newRoomDoorway.x + newRoomDoorway.w / 2;
    const dcy = newRoomDoorway.y + newRoomDoorway.h / 2;
    if (pointNearOpened(dcx, dcy)) {
      keepNewDoorway = false;
    } else {
      for (const cf of candidateFloors) {
        if (mergedFloorIndices.has(cf.index) && pointStrictlyInFloor(cf.fl, dcx, dcy)) {
          keepNewDoorway = false;
          break;
        }
      }
    }
    // Also drop if overlapping a kept co-exterior existing wall so it doesn't bury inside masonry
    if (keepNewDoorway) {
      const checkCo = (side: RoomSide, edgeCoord: number, along: number, perp: number) => {
        if (Math.abs(perp - edgeCoord) > ROOM_EDGE_TOL) return false;
        return coExteriorCuts[side].some(([a, b]) =>
          intervalsOverlap(along - newRoomDoorway.w / 2, along + newRoomDoorway.w / 2, a, b, 16),
        );
      };
      if (
        checkCo('north', ry, dcx, dcy) ||
        checkCo('south', bottom, dcx, dcy) ||
        checkCo('west', rx, dcy, dcx) ||
        checkCo('east', right, dcy, dcx)
      ) {
        keepNewDoorway = false;
      }
    }
  }

  const nextExistingFurniture = existingFurniture.filter((f) => {
    if (removedDoorIds.has(f.id)) return false;
    if ((f.level ?? 0) === lvl && isDoorKind(f.kind)) {
      const cx = f.x + f.w / 2;
      const cy = f.y + f.h / 2;
      if (pointNearOpened(cx, cy)) return false;
    }
    return true;
  });

  const nextExistingWalls: WallSegment[] = [];
  for (const list of wallOutputs) {
    for (const w of list) nextExistingWalls.push(w);
  }

  return {
    existingWalls: nextExistingWalls,
    newRoomWalls: nextNewWalls,
    existingFurniture: nextExistingFurniture,
    keepNewDoorway,
    openedSegments,
    openedCount,
  };
}

/* -------------------------------------------------------------------------- */
/* Upper-story (Floor 2 / Rooftop) structural support validation              */
/* Prevents placing walls, rooms, floors, furniture, or seats floating in air */
/* -------------------------------------------------------------------------- */

function distPointToSegSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) {
    const ex = px - x1;
    const ey = py - y1;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const nx = x1 + dx * t;
  const ny = y1 + dy * t;
  return (px - nx) * (px - nx) + (py - ny) * (py - ny);
}

function isPointInsideRotatedRect(
  px: number,
  py: number,
  item: Pick<FurnitureItem, 'x' | 'y' | 'w' | 'h' | 'rotation'>,
  marginPx = 0,
): boolean {
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  const dx = px - cx;
  const dy = py - cy;
  const rot = -(item.rotation ?? 0);
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return Math.abs(lx) <= item.w / 2 + marginPx && Math.abs(ly) <= item.h / 2 + marginPx;
}

/**
 * Returns true if `(x, y)` sits on a real walkable floor/deck/roof surface on `level >= 1`:
 * - A `FloorRegion` placed on `level` (`idx >= 1`)
 * - A `roof_slab`, `rooftop_deck`, or `canopy` placed on `level - 1` (acting as the ceiling deck)
 * - A `rooftop_deck`, `free_stage`, `stone_dais`, or `platform` placed on `level`
 */
export function hasUpperLevelSurfaceAt(
  map: Pick<MapDefinition, 'floors' | 'furniture'>,
  x: number,
  y: number,
  level: StoryLevel,
  marginPx = 8,
): boolean {
  if (level === 0) return true;
  for (let i = 1; i < map.floors.length; i++) {
    const fl = map.floors[i];
    const flLvl: StoryLevel = fl.level === 2 ? 2 : fl.level === 1 ? 1 : 0;
    if (flLvl !== level) continue;
    if (
      x >= fl.x - marginPx &&
      x <= fl.x + fl.w + marginPx &&
      y >= fl.y - marginPx &&
      y <= fl.y + fl.h + marginPx
    ) {
      return true;
    }
  }
  const lowerLvl = level - 1;
  for (let i = 0; i < map.furniture.length; i++) {
    const it = map.furniture[i];
    const itLvl: StoryLevel = it.level === 2 ? 2 : it.level === 1 ? 1 : 0;
    if (
      itLvl === lowerLvl &&
      (it.kind === 'roof_slab' || it.kind === 'rooftop_deck' || it.kind === 'canopy')
    ) {
      if (isPointInsideRotatedRect(x, y, it, marginPx)) return true;
    }
    if (
      itLvl === level &&
      (it.kind === 'rooftop_deck' ||
        it.kind === 'brick_balcony' ||
        it.kind === 'free_stage' ||
        it.kind === 'stone_dais' ||
        it.kind === 'platform')
    ) {
      const checkRect = it.kind === 'brick_balcony' ? { ...it, rotation: 0 } : it;
      if (isPointInsideRotatedRect(x, y, checkRect, marginPx)) return true;
    }
  }
  return false;
}

/**
 * Returns true if `(x, y)` is directly supported by a load-bearing structure on `level - 1`:
 * a structural wall (`solid` / `brick` / `glass`), a `pillar`, or a door/window lintel opening.
 */
export function hasUpperLevelStructureAt(
  map: Pick<MapDefinition, 'walls' | 'furniture'>,
  x: number,
  y: number,
  level: StoryLevel,
  tolPx = 22,
): boolean {
  if (level === 0) return true;
  const lowerLvl: StoryLevel = (level - 1) as StoryLevel;
  for (let i = 0; i < map.walls.length; i++) {
    const w = map.walls[i];
    const wLvl: StoryLevel = w.level === 2 ? 2 : w.level === 1 ? 1 : 0;
    if (wLvl !== lowerLvl) continue;
    if (w.material === 'half' || w.material === 'hedge') continue;
    const maxD = tolPx + (w.thickness ?? 16) * 0.5;
    if (distPointToSegSq(x, y, w.x1, w.y1, w.x2, w.y2) <= maxD * maxD) {
      return true;
    }
  }
  for (let i = 0; i < map.furniture.length; i++) {
    const it = map.furniture[i];
    const itLvl: StoryLevel = it.level === 2 ? 2 : it.level === 1 ? 1 : 0;
    if (itLvl !== lowerLvl) continue;
    if (
      it.kind === 'pillar' ||
      isDoorKind(it.kind) ||
      it.kind === 'window_frame' ||
      it.kind === 'wall_window'
    ) {
      if (isPointInsideRotatedRect(x, y, it, tolPx)) return true;
    }
  }
  return false;
}

/** Returns true if `(x, y)` is near any structural wall on the SAME story `level`. */
function hasSameLevelWallNear(
  map: Pick<MapDefinition, 'walls'>,
  x: number,
  y: number,
  level: StoryLevel,
  tolPx = 30,
): boolean {
  for (let i = 0; i < map.walls.length; i++) {
    const w = map.walls[i];
    const wLvl: StoryLevel = w.level === 2 ? 2 : w.level === 1 ? 1 : 0;
    if (wLvl !== level) continue;
    if (w.material === 'hedge') continue;
    const maxD = tolPx + (w.thickness ?? 16) * 0.5;
    if (distPointToSegSq(x, y, w.x1, w.y1, w.x2, w.y2) <= maxD * maxD) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true if `(x, y)` sits on or immediately beside an elevated stairwell flight or landing
 * platform climbing from `level - 1` toward `level`, allowing walls/parapets to frame stairwell rims.
 */
function hasUpperLevelStairEdgeAt(
  map: Pick<MapDefinition, 'furniture'>,
  x: number,
  y: number,
  level: StoryLevel,
  marginPx = 24,
): boolean {
  if (level === 0) return false;
  const lowerLvl: StoryLevel = (level - 1) as StoryLevel;
  for (let i = 0; i < map.furniture.length; i++) {
    const it = map.furniture[i];
    const itLvl: StoryLevel = it.level === 2 ? 2 : it.level === 1 ? 1 : 0;
    if (itLvl !== lowerLvl) continue;
    if (it.kind !== 'stairs' && it.kind !== 'platform') continue;
    const base = typeof it.baseElevM === 'number' && Number.isFinite(it.baseElevM) ? it.baseElevM : 0;
    const h =
      typeof it.heightM === 'number' && Number.isFinite(it.heightM)
        ? it.heightM
        : it.kind === 'stairs'
          ? STAIR_FLIGHT_RISE_M
          : 0.4;
    // Only upper flights/landings that climb well toward the upper story count (never low garden steps)
    if (base < 1.0 && base + h < 2.0) continue;
    if (isPointInsideRotatedRect(x, y, it, marginPx)) return true;
  }
  return false;
}

/**
 * Returns true if a single point `(x, y)` on `level >= 1` can host a wall endpoint or interior sample:
 * resting on an upper-story floor/roof/balcony slab (with grid-snap edge tolerance), a lower-story
 * structural wall/pillar/opening lintel, an elevated stairwell landing/flight rim, or an adjoining
 * same-level structural wall.
 */
export function isUpperLevelWallPointSupported(
  map: Pick<MapDefinition, 'floors' | 'walls' | 'furniture'>,
  x: number,
  y: number,
  level: StoryLevel,
  tolPx = 24,
): boolean {
  if (level === 0) return true;
  const edgeTol = Math.max(24, tolPx);
  return (
    hasUpperLevelSurfaceAt(map, x, y, level, edgeTol) ||
    hasUpperLevelStructureAt(map, x, y, level, edgeTol) ||
    hasUpperLevelStairEdgeAt(map, x, y, level, edgeTol) ||
    hasSameLevelWallNear(map, x, y, level, 24)
  );
}

/**
 * Checks whether a wall drawn from `(x1,y1)` to `(x2,y2)` on `level >= 1` is continuously supported
 * along its entire span by lower-story walls/pillars/lintels, stairwell landings, adjoining same-level
 * walls, or an upper-story floor/roof/balcony slab.
 */
export function isUpperLevelWallSupported(
  map: Pick<MapDefinition, 'floors' | 'walls' | 'furniture'>,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  level: StoryLevel,
  tolPx = 22,
): boolean {
  if (level === 0) return true;
  const len = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(4, Math.ceil(len / 24));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    if (!isUpperLevelWallPointSupported(map, px, py, level, tolPx)) {
      return false;
    }
  }
  return true;
}

/** Returns true if a point falls inside an indoor/building FloorRegion on `level - 1`. */
function isInsideLowerBuildingFloor(
  map: Pick<MapDefinition, 'floors'>,
  x: number,
  y: number,
  level: StoryLevel,
  marginPx = 24,
): boolean {
  const lowerLvl: StoryLevel = (level - 1) as StoryLevel;
  for (let i = 1; i < map.floors.length; i++) {
    const fl = map.floors[i];
    const flLvl: StoryLevel = fl.level === 2 ? 2 : fl.level === 1 ? 1 : 0;
    if (flLvl !== lowerLvl) continue;
    if (lowerLvl === 0 && isOutdoorGroundSurface(fl.surface)) continue;
    if (
      x >= fl.x - marginPx &&
      x <= fl.x + fl.w + marginPx &&
      y >= fl.y - marginPx &&
      y <= fl.y + fl.h + marginPx
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a new floor/ceiling slab (`FloorRegion`, `roof_slab`, `rooftop_deck`) on `level >= 1`
 * rests on real structure (an existing upper deck OR lower-story walls/pillars enclosing it) rather
 * than floating over empty yard/air.
 */
export function isUpperLevelFloorSupported(
  map: Pick<MapDefinition, 'floors' | 'walls' | 'furniture'>,
  x: number,
  y: number,
  w: number,
  h: number,
  level: StoryLevel,
): boolean {
  if (level === 0) return true;
  const corners: Array<[number, number]> = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  const cx = x + w / 2;
  const cy = y + h / 2;

  // Case 1: Drawing an overlay texture (carpet/oak/ceramic) entirely inside an existing upper floor
  if (
    hasUpperLevelSurfaceAt(map, cx, cy, level, 12) &&
    corners.every(([px, py]) => hasUpperLevelSurfaceAt(map, px, py, level, 14))
  ) {
    return true;
  }

  // Case 2: Spanning a structural ceiling/floor slab across lower-story walls/pillars
  // Count how many distinct perimeter sides touch real support (lower wall/pillar/lintel or existing upper deck)
  const edges: Array<[number, number, number, number]> = [
    [x, y, x + w, y],
    [x + w, y, x + w, y + h],
    [x + w, y + h, x, y + h],
    [x, y + h, x, y],
  ];
  let supportedSides = 0;
  let totalEdgeHits = 0;
  for (const [ax, ay, bx, by] of edges) {
    let sideHits = 0;
    for (let s = 0; s <= 4; s++) {
      const t = s / 4;
      const px = ax + (bx - ax) * t;
      const py = ay + (by - ay) * t;
      if (
        hasUpperLevelStructureAt(map, px, py, level, 28) ||
        hasUpperLevelSurfaceAt(map, px, py, level, 16)
      ) {
        sideHits++;
        totalEdgeHits++;
      }
    }
    if (sideHits >= 2) supportedSides++;
  }
  if (supportedSides < 2 && totalEdgeHits < 4) return false;

  // Every corner must also lie on lower-story structure, an existing upper surface, or an indoor lower-floor slab
  return corners.every(
    ([px, py]) =>
      hasUpperLevelStructureAt(map, px, py, level, 42) ||
      hasUpperLevelSurfaceAt(map, px, py, level, 20) ||
      isInsideLowerBuildingFloor(map, px, py, level, 28),
  );
}

/**
 * Snaps a world point `(x, y)` to the outer edges of architectural `pillar` items on `level`
 * (and optionally `level - 1`), making it effortless to align upper-story balconies and entrance
 * canopies flush with the outer corners of ground-floor porch pillars.
 */
export function snapPointToPillarEdges(
  furniture: ReadonlyArray<Pick<FurnitureItem, 'kind' | 'x' | 'y' | 'w' | 'h' | 'level'>>,
  x: number,
  y: number,
  tolPx = 28,
  level: StoryLevel = 0,
  includeLower = false,
): { x: number; y: number; snappedX: boolean; snappedY: boolean } {
  let bestDx = tolPx + 1;
  let bestDy = tolPx + 1;
  let outX = x;
  let outY = y;
  let snappedX = false;
  let snappedY = false;
  const lowerLvl = level > 0 ? level - 1 : -1;

  for (let i = 0; i < furniture.length; i++) {
    const it = furniture[i];
    if (it.kind !== 'pillar') continue;
    const itLvl: StoryLevel = it.level === 2 ? 2 : it.level === 1 ? 1 : 0;
    if (itLvl !== level && !(includeLower && itLvl === lowerLvl)) continue;
    // Only snap to pillars reasonably near the cursor on the orthogonal axis so distant pillars don't hijack
    const nearY = y >= it.y - 380 && y <= it.y + it.h + 380;
    const nearX = x >= it.x - 380 && x <= it.x + it.w + 380;
    if (nearY) {
      for (const cx of [it.x, it.x + it.w]) {
        const d = Math.abs(x - cx);
        if (d < bestDx) {
          bestDx = d;
          outX = Math.round(cx);
          snappedX = true;
        }
      }
    }
    if (nearX) {
      for (const cy of [it.y, it.y + it.h]) {
        const d = Math.abs(y - cy);
        if (d < bestDy) {
          bestDy = d;
          outY = Math.round(cy);
          snappedY = true;
        }
      }
    }
  }
  return { x: outX, y: outY, snappedX, snappedY };
}

/**
 * Infers the best `brick_balcony` open-side rotation (`0`=north, `π/2`=east, `π`=south, `3π/2`=west)
 * by checking which edge of the rectangle rests directly against a structural wall on `level` or
 * `level - 1`. Keeps `fallbackRad` when ambiguous or detached.
 */
export function inferBalconyOpenRotation(
  map: Pick<MapDefinition, 'walls'>,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  level: StoryLevel,
  fallbackRad: number,
): number {
  const lowerLvl = level > 0 ? level - 1 : -1;
  const tol = 22;
  const overlap1D = (a1: number, a2: number, b1: number, b2: number) =>
    Math.max(0, Math.min(Math.max(a1, a2), Math.max(b1, b2)) - Math.max(Math.min(a1, a2), Math.min(b1, b2)));

  let covN = 0;
  let covS = 0;
  let covW = 0;
  let covE = 0;
  for (let i = 0; i < map.walls.length; i++) {
    const w = map.walls[i];
    if (w.material === 'half' || w.material === 'hedge') continue;
    const wLvl: StoryLevel = w.level === 2 ? 2 : w.level === 1 ? 1 : 0;
    if (wLvl !== level && wLvl !== lowerLvl) continue;
    const isH = Math.abs(w.y2 - w.y1) <= 10;
    const isV = Math.abs(w.x2 - w.x1) <= 10;
    const weight = wLvl === level ? 1.15 : 1.0;
    if (isH) {
      const wy = (w.y1 + w.y2) / 2;
      const ov = overlap1D(rx, rx + rw, w.x1, w.x2) * weight;
      if (Math.abs(wy - ry) <= tol) covN = Math.max(covN, ov / Math.max(1, rw));
      if (Math.abs(wy - (ry + rh)) <= tol) covS = Math.max(covS, ov / Math.max(1, rw));
    } else if (isV) {
      const wx = (w.x1 + w.x2) / 2;
      const ov = overlap1D(ry, ry + rh, w.y1, w.y2) * weight;
      if (Math.abs(wx - rx) <= tol) covW = Math.max(covW, ov / Math.max(1, rh));
      if (Math.abs(wx - (rx + rw)) <= tol) covE = Math.max(covE, ov / Math.max(1, rh));
    }
  }
  const scores: Array<{ side: 'north' | 'east' | 'south' | 'west'; score: number; opp: number; rad: number }> = [
    { side: 'north', score: covN, opp: covS, rad: 0 },
    { side: 'east', score: covE, opp: covW, rad: Math.PI / 2 },
    { side: 'south', score: covS, opp: covN, rad: Math.PI },
    { side: 'west', score: covW, opp: covE, rad: (Math.PI * 3) / 2 },
  ];
  scores.sort((a, b) => b.score - a.score);
  if (scores[0].score >= 0.45 && scores[0].opp < 0.3 && scores[0].score > scores[1].score + 0.12) {
    return scores[0].rad;
  }
  return fallbackRad;
}

/**
 * Finds an aligned pair of lower-story `pillar` columns standing in front of an exterior wall near
 * `(px, py)` on `level >= 1`, returning the exact axis-aligned balcony rectangle spanning flush from
 * the wall centerline out to the outer face of both pillars (with `openSide` facing the wall).
 */
export function findBalconyPillarSpanAt(
  map: Pick<MapDefinition, 'walls' | 'furniture'>,
  px: number,
  py: number,
  level: StoryLevel,
  maxDepthPx = 420,
): {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  openSide: 'north' | 'east' | 'south' | 'west';
} | null {
  if (level === 0) return null;
  const lowerLvl: StoryLevel = (level - 1) as StoryLevel;
  const pillars = map.furniture.filter((it) => {
    if (it.kind !== 'pillar') return false;
    const itLvl: StoryLevel = it.level === 2 ? 2 : it.level === 1 ? 1 : 0;
    return itLvl === lowerLvl;
  });
  if (pillars.length < 2) return null;

  const hoverPad = 56;
  let best: {
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
    openSide: 'north' | 'east' | 'south' | 'west';
    score: number;
  } | null = null;

  const tryCandidate = (
    x: number,
    y: number,
    w: number,
    h: number,
    openSide: 'north' | 'east' | 'south' | 'west',
    rotation: number,
    wallPriority: number,
  ) => {
    if (w < 44 || h < 44 || w > 1200 || h > 1200) return;
    if (px < x - hoverPad || px > x + w + hoverPad || py < y - hoverPad || py > y + h + hoverPad) {
      return;
    }
    const cx = x + w / 2;
    const cy = y + h / 2;
    const dist = Math.hypot(px - cx, py - cy);
    const inside = px >= x && px <= x + w && py >= y && py <= y + h;
    const score = (inside ? 1000 : 0) + wallPriority * 200 - dist;
    if (!best || score > best.score) {
      best = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), rotation, openSide, score };
    }
  };

  for (let i = 0; i < pillars.length; i++) {
    const a = pillars[i];
    const acx = a.x + a.w / 2;
    const acy = a.y + a.h / 2;
    for (let j = i + 1; j < pillars.length; j++) {
      const b = pillars[j];
      const bcx = b.x + b.w / 2;
      const bcy = b.y + b.h / 2;

      // Vertical pillar pair (aligned in X -> projects East or West off a vertical wall)
      if (Math.abs(acx - bcx) <= 28 && Math.abs(acy - bcy) >= 60 && Math.abs(acy - bcy) <= 900) {
        const minY = Math.min(a.y, b.y);
        const maxY = Math.max(a.y + a.h, b.y + b.h);
        const minX = Math.min(a.x, b.x);
        const maxX = Math.max(a.x + a.w, b.x + b.w);
        const pMidX = (acx + bcx) / 2;
        for (let wi = 0; wi < map.walls.length; wi++) {
          const wl = map.walls[wi];
          if (wl.material === 'half' || wl.material === 'hedge') continue;
          const wLvl: StoryLevel = wl.level === 2 ? 2 : wl.level === 1 ? 1 : 0;
          if (wLvl !== level && wLvl !== lowerLvl) continue;
          if (Math.abs(wl.x2 - wl.x1) > 10) continue;
          const wx = (wl.x1 + wl.x2) / 2;
          const depth = Math.abs(pMidX - wx);
          if (depth < 48 || depth > maxDepthPx) continue;
          const wMinY = Math.min(wl.y1, wl.y2);
          const wMaxY = Math.max(wl.y1, wl.y2);
          const ov = Math.max(0, Math.min(maxY, wMaxY) - Math.max(minY, wMinY));
          if (ov < (maxY - minY) * 0.55 && wLvl === level) continue;
          if (ov < 24) continue;
          const prio = wLvl === level ? 2 : 1;
          if (pMidX > wx) {
            // Balcony projects EAST from wall at wx; WEST side is open against the wall
            tryCandidate(wx, minY, maxX - wx, maxY - minY, 'west', (Math.PI * 3) / 2, prio);
          } else {
            // Balcony projects WEST from wall at wx; EAST side is open against the wall
            tryCandidate(minX, minY, wx - minX, maxY - minY, 'east', Math.PI / 2, prio);
          }
        }
      }

      // Horizontal pillar pair (aligned in Y -> projects North or South off a horizontal wall)
      if (Math.abs(acy - bcy) <= 28 && Math.abs(acx - bcx) >= 60 && Math.abs(acx - bcx) <= 900) {
        const minX = Math.min(a.x, b.x);
        const maxX = Math.max(a.x + a.w, b.x + b.w);
        const minY = Math.min(a.y, b.y);
        const maxY = Math.max(a.y + a.h, b.y + b.h);
        const pMidY = (acy + bcy) / 2;
        for (let wi = 0; wi < map.walls.length; wi++) {
          const wl = map.walls[wi];
          if (wl.material === 'half' || wl.material === 'hedge') continue;
          const wLvl: StoryLevel = wl.level === 2 ? 2 : wl.level === 1 ? 1 : 0;
          if (wLvl !== level && wLvl !== lowerLvl) continue;
          if (Math.abs(wl.y2 - wl.y1) > 10) continue;
          const wy = (wl.y1 + wl.y2) / 2;
          const depth = Math.abs(pMidY - wy);
          if (depth < 48 || depth > maxDepthPx) continue;
          const wMinX = Math.min(wl.x1, wl.x2);
          const wMaxX = Math.max(wl.x1, wl.x2);
          const ov = Math.max(0, Math.min(maxX, wMaxX) - Math.max(minX, wMinX));
          if (ov < (maxX - minX) * 0.55 && wLvl === level) continue;
          if (ov < 24) continue;
          const prio = wLvl === level ? 2 : 1;
          if (pMidY > wy) {
            // Balcony projects SOUTH from wall at wy; NORTH side is open against the wall
            tryCandidate(minX, wy, maxX - minX, maxY - wy, 'north', 0, prio);
          } else {
            // Balcony projects NORTH from wall at wy; SOUTH side is open against the wall
            tryCandidate(minX, minY, maxX - minX, wy - minY, 'south', Math.PI, prio);
          }
        }
      }
    }
  }

  if (!best) return null;
  const found = best as {
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
    openSide: 'north' | 'east' | 'south' | 'west';
  };
  return {
    x: found.x,
    y: found.y,
    w: found.w,
    h: found.h,
    rotation: found.rotation,
    openSide: found.openSide,
  };
}

/**
 * Checks whether a full 4-wall room drawn on `level >= 1` is supported on all 4 perimeter walls
 * (either over existing lower-story walls/pillars or on top of an existing upper-story floor slab).
 */
export function isUpperLevelRoomSupported(
  map: Pick<MapDefinition, 'floors' | 'walls' | 'furniture'>,
  x: number,
  y: number,
  w: number,
  h: number,
  level: StoryLevel,
): boolean {
  if (level === 0) return true;
  return (
    isUpperLevelWallSupported(map, x, y, x + w, y, level, 26) &&
    isUpperLevelWallSupported(map, x + w, y, x + w, y + h, level, 26) &&
    isUpperLevelWallSupported(map, x + w, y + h, x, y + h, level, 26) &&
    isUpperLevelWallSupported(map, x, y + h, x, y, level, 26)
  );
}

/** Checks whether a single furniture item can be placed/dropped on `level >= 1` without floating in air. */
export function isUpperLevelItemSupported(
  map: Pick<MapDefinition, 'floors' | 'walls' | 'furniture'>,
  item: Pick<FurnitureItem, 'kind' | 'x' | 'y' | 'w' | 'h' | 'rotation' | 'level'>,
  levelOverride?: StoryLevel,
): boolean {
  const lvl: StoryLevel =
    levelOverride !== undefined ? levelOverride : item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
  if (lvl === 0) return true;

  const isCirc = isCircularFurniture(item as FurnitureItem);
  const cx = isCirc ? item.x : item.x + item.w / 2;
  const cy = isCirc ? item.y : item.y + item.h / 2;

  // Free-size cantilevered brick balconies can be freely placed & extended over open air on any story!
  if (item.kind === 'brick_balcony') {
    return true;
  }

  if (item.kind === 'roof_slab' || item.kind === 'rooftop_deck') {
    return isUpperLevelFloorSupported(map, item.x, item.y, item.w, item.h, lvl);
  }

  // Wall-mounted openings & fixtures must attach to an actual wall on the same upper level
  if (
    isDoorKind(item.kind) ||
    item.kind === 'window_frame' ||
    item.kind === 'wall_window' ||
    item.kind === 'chalkboard' ||
    item.kind === 'noticeboard' ||
    item.kind === 'wall_flag' ||
    item.kind === 'photo_frame' ||
    item.kind === 'wall_speaker' ||
    isRadiatorKind(item.kind)
  ) {
    const wallReach = Math.max(30, Math.min(item.w, item.h) * 0.5 + 18);
    return hasSameLevelWallNear(map, cx, cy, lvl, wallReach);
  }

  // Pillars may stack directly on lower pillars/walls OR sit on an upper deck
  if (item.kind === 'pillar') {
    return (
      hasUpperLevelSurfaceAt(map, cx, cy, lvl, 10) ||
      hasUpperLevelStructureAt(map, cx, cy, lvl, 24)
    );
  }

  // Railings / parapets may sit along upper slab edges OR directly atop lower-story walls
  if (item.kind === 'railing') {
    const rot = item.rotation ?? 0;
    const halfL = item.w * 0.45;
    const dx = Math.cos(rot) * halfL;
    const dy = Math.sin(rot) * halfL;
    return isUpperLevelWallSupported(map, cx - dx, cy - dy, cx + dx, cy + dy, lvl, 24);
  }

  // Circular items (trees, plants, round tables, lamps, bins, coolers)
  if (isCirc) {
    const r = Math.max(item.w, item.h) * 0.25;
    return (
      hasUpperLevelSurfaceAt(map, cx, cy, lvl, 8) &&
      hasUpperLevelSurfaceAt(map, cx + r, cy, lvl, 10) &&
      hasUpperLevelSurfaceAt(map, cx - r, cy, lvl, 10) &&
      hasUpperLevelSurfaceAt(map, cx, cy + r, lvl, 10) &&
      hasUpperLevelSurfaceAt(map, cx, cy - r, lvl, 10)
    );
  }

  // General furniture, stages, seats, desks, lockers, coolers, tanks: center + inner 70% corners on surface!
  const rot = item.rotation ?? 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const hx = item.w * 0.35;
  const hy = item.h * 0.35;
  const pts: Array<[number, number]> = [
    [cx, cy],
    [cx - hx * cos + hy * sin, cy - hx * sin - hy * cos],
    [cx + hx * cos + hy * sin, cy + hx * sin - hy * cos],
    [cx + hx * cos - hy * sin, cy + hx * sin + hy * cos],
    [cx - hx * cos - hy * sin, cy - hx * sin + hy * cos],
  ];
  return pts.every(([px, py]) => hasUpperLevelSurfaceAt(map, px, py, lvl, 10));
}

/** Checks whether a standalone seat point on `level >= 1` rests on an existing surface. */
export function isUpperLevelPointSupported(
  map: Pick<MapDefinition, 'floors' | 'furniture'>,
  x: number,
  y: number,
  level: StoryLevel,
): boolean {
  if (level === 0) return true;
  return hasUpperLevelSurfaceAt(map, x, y, level, 8);
}

/** Checks whether a zone rectangle on `level >= 1` rests on an existing surface. */
export function isUpperLevelZoneSupported(
  map: Pick<MapDefinition, 'floors' | 'furniture'>,
  x: number,
  y: number,
  w: number,
  h: number,
  level: StoryLevel,
): boolean {
  if (level === 0) return true;
  const ix = w * 0.15;
  const iy = h * 0.15;
  const pts: Array<[number, number]> = [
    [x + w / 2, y + h / 2],
    [x + ix, y + iy],
    [x + w - ix, y + iy],
    [x + w - ix, y + h - iy],
    [x + ix, y + h - iy],
  ];
  return pts.every(([px, py]) => hasUpperLevelSurfaceAt(map, px, py, level, 10));
}


