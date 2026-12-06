import type { MapDefinition } from './types';

export const OPEN_WORLD_SIZE = 16384;
export const OPEN_WORLD_CENTER = OPEN_WORLD_SIZE / 2;

export const blankMap: MapDefinition = {
  id: 'blank',
  nameFa: 'زمین باز بدون محدودیت',
  nameEn: 'Open World (Limitless)',
  lighting: 'day',
  width: OPEN_WORLD_SIZE,
  height: OPEN_WORLD_SIZE,
  background: '#DDE4D4',
  outerBounds: { x: 0, y: 0, w: OPEN_WORLD_SIZE, h: OPEN_WORLD_SIZE },
  defaultSpawn: { x: OPEN_WORLD_CENTER, y: OPEN_WORLD_CENTER },
  spawnJitter: 48,

  floors: [
    {
      id: 'base-floor',
      x: 0,
      y: 0,
      w: OPEN_WORLD_SIZE,
      h: OPEN_WORLD_SIZE,
      surface: 'grass',
      color: '#D8E3C6',
      accentColor: '#C5D4AE',
    },
  ],

  zones: [],
  walls: [],
  furniture: [],
  seats: [],
  windows: [],
  demoSources: [],
  hints: [],
};
