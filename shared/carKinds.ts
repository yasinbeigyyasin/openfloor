/**
 * Shared registry of all drivable Iranian vehicles in OpenFloor.
 * Consumed by client physics, 3D/2D renderers, builder catalog, UI hints,
 * and server `RoomManager` (`car_pose` sync & `playOnly` locks).
 */

export const DRIVABLE_CAR_KINDS = [
  'pride_car',
  'peugeot_pars',
  'samand',
  'tiba2',
  'l90',
] as const;

export type DrivableCarKind = (typeof DRIVABLE_CAR_KINDS)[number];

const DRIVABLE_CAR_SET = new Set<string>(DRIVABLE_CAR_KINDS);

export function isDrivableCarKind(kind: string): kind is DrivableCarKind {
  return DRIVABLE_CAR_SET.has(kind);
}

export interface CarColorPreset {
  hex: string;
  fa: string;
  en: string;
}

export interface CarModelSpec {
  kind: DrivableCarKind;
  nameFa: string;
  shortFa: string;
  nameEn: string;
  shortEn: string;
  icon: string;
  /** Real-world exterior dimensions in meters */
  lengthM: number;
  widthM: number;
  heightM: number;
  /** Footprint in map pixels (~44 px/m matching Pride 131 = 174×72) */
  wPx: number;
  hPx: number;
  defaultColor: string;
  defaultAccent: string;
  isHatchback: boolean;
  /** Tuned arcade physics parameters (Pride 131 retains baseline 16.2 / 11.8 / 0.56) */
  maxFwdMps: number;
  engineAccel: number;
  maxSteer: number;
  rearGripScale: number;
  badgeText: string;
  plateDigitsLeft: string;
  plateLetter: string;
  plateDigitsRight: string;
  plateRegion: string;
  colorPresets: readonly CarColorPreset[];
}

export const COMMON_CAR_COLORS: readonly CarColorPreset[] = [
  { hex: '#F4F5F2', fa: 'سفید روغنی', en: 'Classic White' },
  { hex: '#1B1F24', fa: 'مشکی متالیک', en: 'Jet Black' },
  { hex: '#C6CCD2', fa: 'نقره‌ای متالیک', en: 'Metallic Silver' },
  { hex: '#525A63', fa: 'نوک‌مدادی', en: 'Gunmetal Gray' },
  { hex: '#C8B99B', fa: 'بژ اطلسی', en: 'Champagne Beige' },
  { hex: '#1F3A60', fa: 'سرمه‌ای', en: 'Navy Blue' },
  { hex: '#1F4B8E', fa: 'آبی کاربنی', en: 'Cobalt Blue' },
  { hex: '#8E2429', fa: 'آلبالویی / زرشکی', en: 'Crimson Red' },
  { hex: '#EAB308', fa: 'زرد تاکسی', en: 'Taxi Yellow' },
  { hex: '#285E4B', fa: 'سبز یشمی', en: 'Jade Green' },
] as const;

export const CAR_SPECS: Record<DrivableCarKind, CarModelSpec> = {
  pride_car: {
    kind: 'pride_car',
    nameFa: 'ماشین پراید ۱۳۱ (قابل دریفت)',
    shortFa: 'پراید ۱۳۱',
    nameEn: 'Pride 131 Sedan (Drivable)',
    shortEn: 'Pride 131',
    icon: '🚗',
    lengthM: 3.95,
    widthM: 1.61,
    heightM: 1.45,
    wPx: 174,
    hPx: 72,
    defaultColor: '#F2F4F7',
    defaultAccent: '#1F2328',
    isHatchback: false,
    maxFwdMps: 16.2,
    engineAccel: 11.8,
    maxSteer: 0.56,
    rearGripScale: 1.0,
    badgeText: 'PRIDE 131',
    plateDigitsLeft: '14',
    plateLetter: 'ص',
    plateDigitsRight: '528',
    plateRegion: '11',
    colorPresets: COMMON_CAR_COLORS,
  },
  peugeot_pars: {
    kind: 'peugeot_pars',
    nameFa: 'پژو پارس ELX (قابل دریفت)',
    shortFa: 'پژو پارس',
    nameEn: 'Peugeot Pars ELX (Drivable)',
    shortEn: 'Peugeot Pars',
    icon: '🚘',
    lengthM: 4.5,
    widthM: 1.7,
    heightM: 1.41,
    wPx: 198,
    hPx: 76,
    defaultColor: '#F4F5F2',
    defaultAccent: '#1D2024',
    isHatchback: false,
    maxFwdMps: 18.8,
    engineAccel: 13.9,
    maxSteer: 0.55,
    rearGripScale: 0.96,
    badgeText: 'PARS ELX',
    plateDigitsLeft: '27',
    plateLetter: 'د',
    plateDigitsRight: '648',
    plateRegion: '44',
    colorPresets: COMMON_CAR_COLORS,
  },
  samand: {
    kind: 'samand',
    nameFa: 'سمند LX (قابل دریفت)',
    shortFa: 'سمند LX',
    nameEn: 'IKCO Samand LX (Drivable)',
    shortEn: 'Samand LX',
    icon: '🚙',
    lengthM: 4.41,
    widthM: 1.72,
    heightM: 1.46,
    wPx: 194,
    hPx: 77,
    defaultColor: '#C6CCD2',
    defaultAccent: '#22262B',
    isHatchback: false,
    maxFwdMps: 17.8,
    engineAccel: 12.9,
    maxSteer: 0.54,
    rearGripScale: 1.08,
    badgeText: 'SAMAND LX',
    plateDigitsLeft: '45',
    plateLetter: 'س',
    plateDigitsRight: '821',
    plateRegion: '22',
    colorPresets: COMMON_CAR_COLORS,
  },
  tiba2: {
    kind: 'tiba2',
    nameFa: 'تیبا ۲ هاچ‌بک (قابل دریفت)',
    shortFa: 'تیبا ۲',
    nameEn: 'Saipa Tiba 2 Hatchback (Drivable)',
    shortEn: 'Tiba 2',
    icon: '🚗',
    lengthM: 3.93,
    widthM: 1.64,
    heightM: 1.48,
    wPx: 173,
    hPx: 73,
    defaultColor: '#F2F3F0',
    defaultAccent: '#20242A',
    isHatchback: true,
    maxFwdMps: 16.8,
    engineAccel: 12.4,
    maxSteer: 0.62,
    rearGripScale: 0.98,
    badgeText: 'TIBA 2 EX',
    plateDigitsLeft: '63',
    plateLetter: 'ط',
    plateDigitsRight: '315',
    plateRegion: '77',
    colorPresets: COMMON_CAR_COLORS,
  },
  l90: {
    kind: 'l90',
    nameFa: 'ال ۹۰ / تندر ۹۰ (قابل دریفت)',
    shortFa: 'ال ۹۰',
    nameEn: 'Renault Tondar L90 (Drivable)',
    shortEn: 'Tondar L90',
    icon: '🚘',
    lengthM: 4.29,
    widthM: 1.74,
    heightM: 1.53,
    wPx: 189,
    hPx: 78,
    defaultColor: '#F3F4F1',
    defaultAccent: '#24282E',
    isHatchback: false,
    maxFwdMps: 17.6,
    engineAccel: 13.0,
    maxSteer: 0.57,
    rearGripScale: 1.06,
    badgeText: 'TONDAR 90',
    plateDigitsLeft: '19',
    plateLetter: 'ب',
    plateDigitsRight: '904',
    plateRegion: '66',
    colorPresets: COMMON_CAR_COLORS,
  },
};

export function getCarDisplayName(kind: string, locale: 'fa' | 'en'): string {
  if (isDrivableCarKind(kind)) {
    return locale === 'fa' ? CAR_SPECS[kind].shortFa : CAR_SPECS[kind].shortEn;
  }
  return locale === 'fa' ? 'ماشین' : 'Car';
}
