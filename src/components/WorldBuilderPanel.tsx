import React, { useRef, useState } from 'react';
import {
  Armchair,
  BrickWall,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  Grid3x3,
  LayoutGrid,
  Layers,
  Minus,
  Moon,
  MousePointer2,
  PaintRoller,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Sofa,
  SquareDashed,
  Sun,
  Sunrise,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { LightingMood, MapId } from '../../shared/protocol';
import { CAR_SPECS, isDrivableCarKind } from '../../shared/carKinds';
import {
  computeFrameDimensionsForAspect,
  PHOTO_FRAME_FINISHES,
  PHOTO_FRAME_MAX_H_M,
  PHOTO_FRAME_MAX_W_M,
  PHOTO_FRAME_MIN_H_M,
  PHOTO_FRAME_MIN_W_M,
  PHOTO_MAT_DEFAULT,
  sanitizePhotoImageUrl,
} from '../../shared/photoFrame';
import { compressPhotoFileToDataUrl } from '../engine/photoFrame';
import type { Locale, Translations } from '../i18n/translations';
import type { SavedLocalWorld } from '../maps';
import { getBalconyOpenSide, type BalconyOpenSide } from '../engine/geometry';
import type {
  FurnitureKind,
  SeatPoint,
  StoryLevel,
  WallFaceFinish,
  WallMaterial,
} from '../maps/types';
import {
  BALCONY_FLOOR_COLORS,
  BALCONY_PARAPET_PRESETS,
  BRICK_FACE_COLORS,
  BUILDER_COLORS,
  DOOR_COLORS,
  FLOOR_ELEV_PRESETS,
  FLOOR_PRESETS,
  FURNITURE_CATALOG,
  isDaisOrStageKind,
  isDoorKind,
  isRadiatorKind,
  PLASTER_COLORS,
  RADIATOR_COLORS,
  STAGE_HEIGHT_PRESETS,
  STAGE_WOOD_COLORS,
  STONE_COLORS,
  WALL_COLORS,
  WALL_HEIGHT_PRESETS,
  WALL_PRESETS,
  WHITEBOARD_COLORS,
  WINDOW_FRAME_COLORS,
  ZONE_STYLE_PRESETS,
  type BuildTool,
  type DoorSide,
  type EraseFilter,
  type FloorPreset,
  type FloorPresetCategory,
  type FurniturePreset,
  type HitTarget,
  type PlasterBand,
} from '../engine/builderCatalog';

function getFloorSwatchStyle(fp: FloorPreset): React.CSSProperties {
  if (fp.surface === 'football_turf') {
    return {
      background: `linear-gradient(90deg, ${fp.color} 0 25%, ${fp.accentColor} 25% 50%, ${fp.color} 50% 75%, ${fp.accentColor} 75% 100%)`,
      boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.9)',
    };
  }
  if (fp.surface === 'sport_court') {
    return {
      background: fp.color,
      boxShadow: `inset 0 0 0 3px ${fp.accentColor}, inset 0 0 0 4px rgba(255,255,255,0.9)`,
    };
  }
  if (fp.surface === 'cafe_tile') {
    return {
      backgroundImage: `conic-gradient(${fp.color} 90deg, ${fp.accentColor} 90deg 180deg, ${fp.color} 180deg 270deg, ${fp.accentColor} 270deg)`,
      backgroundSize: '12px 12px',
    };
  }
  if (fp.surface === 'cement_tile') {
    return {
      backgroundColor: fp.color,
      backgroundImage: `linear-gradient(to right, ${fp.accentColor} 1px, transparent 1px), linear-gradient(to bottom, ${fp.accentColor} 1px, transparent 1px)`,
      backgroundSize: '8px 8px',
      boxShadow: `inset 0 0 0 1px ${fp.accentColor}`,
    };
  }
  if (fp.surface === 'brick_paver') {
    return {
      background: `repeating-linear-gradient(0deg, ${fp.color} 0 4px, rgba(232,222,206,0.8) 4px 5px, ${fp.accentColor} 5px 9px, rgba(232,222,206,0.8) 9px 10px)`,
    };
  }
  if (fp.surface === 'grass') {
    return {
      background: `repeating-linear-gradient(90deg, ${fp.color} 0 6px, ${fp.accentColor} 6px 12px)`,
    };
  }
  if (fp.surface === 'oak' || fp.surface === 'stage_wood') {
    return {
      background: `repeating-linear-gradient(0deg, ${fp.color} 0 5px, ${fp.accentColor} 5px 6px)`,
    };
  }
  return {
    background: `linear-gradient(135deg, ${fp.color} 55%, ${fp.accentColor} 55%)`,
  };
}

export interface BuilderConfig {
  tool: BuildTool;
  buildLevel: StoryLevel;
  showUpperFloor: boolean;
  wallMaterial: WallMaterial;
  wallColor: string; // '' = auto preset color, or #rrggbb
  wallHeightM: number; // 0.8..6.5 m
  wallFramedWindow: boolean;
  wallAngleSnap: boolean;
  wallChain: boolean;
  plasterMode: 'apply' | 'scrape';
  plasterFinish: WallFaceFinish;
  plasterColor: string;
  plasterBand: PlasterBand;
  furnitureKind: FurnitureKind;
  color: string;
  rotationRad: number;
  boardHeightM: number; // default height for free_whiteboard (0.3..3.0m)
  boardMountY: number; // default bottom elevation for free_whiteboard (0.15..2.4m)
  photoImageUrl: string; // data URL or safe https URL for custom wall photo_frame
  photoWidthM: number; // frame outer width in meters (0.35..3.6m)
  photoHeightM: number; // frame outer height in meters (0.28..2.8m)
  photoMountY: number; // fallback floor clearance in meters (0.2..2.6m; 3D click uses wall height)
  photoAspect: number | null; // natural width/height of the uploaded image (for auto-ratio lock)
  photoLockAspect: boolean; // keep natural aspect when dragging width slider
  photoWithMat: boolean; // show classic white inner passe-partout border
  photoFrameColor: string; // hex finish of the frame molding
  windowHeightM: number; // default glass height for wall_window (0.35..3.0m)
  windowSillM: number; // default sill height for wall_window (0.15..2.2m)
  windowFrameColor: string; // hex frame color for wall_window
  seatStyle: Extract<NonNullable<SeatPoint['style']>, 'office' | 'stool' | 'wood'>;
  zoneKind: 'private' | 'stage';
  zoneName: string;
  zoneStyleIdx: number;
  floorPresetIdx: number;
  floorElevM: number; // 0..1.5 m raised foundation plinth above yard level (e.g. 0.30 = 2 steps, 0.45 = 3 steps)
  stepStairsHeightM: number; // default total rise (0.15..1.5 m) for yard entrance step_stairs
  stageHeightM: number; // default height (0.10..1.5 m, default 0.45 = 3 steps) for free_stage
  daisHeightM: number; // default height (0.10..1.5 m, default 0.22) for stone_dais
  pillarHeightM: number; // default brick pillar height (0.8..6.5 m, synced with school walls)
  balconyHeightM: number; // default brick balcony parapet height (0.35..2.2 m, default 1.05 m)
  balconyFloorColor: string; // default brick balcony deck tile color (default #6E747A semi-dark cement tile)
  roomDoorSide: DoorSide;
  roomWithDoorFrame: boolean;
  roomWithWindows: boolean;
  roomWithPrivateZone: boolean;
  roomAutoMerge: boolean;
  roomName: string;
  snapGrid: boolean;
  snapStep: 0 | 16 | 32 | 64;
  autoSeats: boolean;
  eraseFilter: EraseFilter;
}

interface WorldBuilderPanelProps {
  t: Translations;
  locale: Locale;
  config: BuilderConfig;
  lighting: LightingMood;
  baseMapId: MapId;
  mapTitle: string;
  mapStats: { walls: number; furniture: number; seats: number; zones: number };
  selectedTarget: HitTarget | null;
  selectedLabel?: string | null;
  selectedRoomDims?: { wM: string; hM: string; isFullRoom: boolean } | null;
  selectedWallColor?: string;
  selectedWallHeightM?: number;
  selectedWallBaseElevM?: number;
  selectedWallPlasterCount?: number;
  selectedStairElevM?: number | null;
  selectedDoorOpen?: boolean | null;
  onToggleSelectedDoor?: () => void;
  selectedStairRunPx?: number | null;
  selectedFloorElevM?: number | null;
  selectedFloorStairMatchM?: number | null;
  selectedStepStairsInfo?: { heightM: number; widthM: number; depthM: number } | null;
  selectedStageInfo?: {
    kind: 'free_stage' | 'stone_dais';
    heightM: number;
    widthM: number;
    depthM: number;
  } | null;
  selectedPillarInfo?: {
    heightM: number;
    widthM: number;
    depthM: number;
    color: string;
  } | null;
  selectedBalconyInfo?: {
    heightM: number;
    widthM: number;
    depthM: number;
    openSide: BalconyOpenSide;
    color: string;
    floorColor: string;
  } | null;
  selectedFloorSurface?: string | null;
  selectedFloorColor?: string | null;
  schoolWallHeightM?: number;
  buildingFloorCount?: number;
  buildingCurrentElevM?: number;
  selectedFurnitureKind?: FurnitureKind | null;
  selectedBoardInfo?: { widthM: number; heightM: number; mountY: number } | null;
  selectedPhotoFrameInfo?: {
    id: string;
    widthM: number;
    heightM: number;
    mountY: number;
    frameColor: string;
    withMat: boolean;
    imageUrl?: string;
  } | null;
  selectedWindowInfo?: {
    widthM: number;
    maxWidthM: number;
    heightM: number;
    sillM: number;
    wallHeightM: number;
    frameColor: string;
  } | null;
  canUndo: boolean;
  canRedo: boolean;
  savedWorlds: SavedLocalWorld[];
  onChangeConfig: (patch: Partial<BuilderConfig>) => void;
  onChangeMapTitle: (title: string) => void;
  onRotate: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onResizeSelected: (dw: number, dh: number) => void;
  onAdjustSelectedStairElev?: (deltaM: number) => void;
  onSetSelectedStairRunPx?: (runPx: number) => void;
  onChangeSelectedFloorElev?: (elevM: number) => void;
  onChangeSelectedFloorPreset?: (presetIdx: number) => void;
  onUpdateSelectedStepStairs?: (patch: { heightM?: number; widthM?: number; depthM?: number }) => void;
  onUpdateSelectedStage?: (patch: { heightM?: number; widthM?: number; depthM?: number }) => void;
  onUpdateSelectedPillar?: (patch: { heightM?: number; widthM?: number; depthM?: number; color?: string }) => void;
  onUpdateSelectedBalcony?: (patch: {
    heightM?: number;
    widthM?: number;
    depthM?: number;
    openSide?: BalconyOpenSide;
    color?: string;
    floorColor?: string;
  }) => void;
  onRaiseAllBuildingFloors?: (elevM: number) => void;
  onUpdateSelectedBoard?: (patch: { widthM?: number; heightM?: number; mountY?: number }) => void;
  onUpdateSelectedPhotoFrame?: (patch: {
    widthM?: number;
    heightM?: number;
    mountY?: number;
    frameColor?: string;
    withMat?: boolean;
    imageUrl?: string | null;
  }) => void;
  onUpdateSelectedWindow?: (patch: {
    widthM?: number;
    heightM?: number;
    sillM?: number;
    frameColor?: string;
  }) => void;
  onRecolorSelected: (color: string) => void;
  onChangeSelectedWallMaterial: (material: WallMaterial, framedWindow?: boolean) => void;
  onChangeSelectedWallHeight: (heightM: number) => void;
  onChangeSelectedWallBaseElev?: (elevM: number) => void;
  onRaiseAllWalls?: (elevM: number) => void;
  onClearSelectedWallPlaster?: () => void;
  onChangeLighting: (mood: LightingMood) => void;
  onLoadTemplate: (mapId: MapId) => void;
  onOpenScratchModal: () => void;
  onClearInterior: () => void;
  onClearAllZero: () => void;
  onSaveWorld: (name: string) => void;
  onLoadSavedWorld: (entry: SavedLocalWorld) => void;
  onDeleteSavedWorld: (id: string) => void;
  onExportJson: () => void;
  onImportJson: (text: string, fileName?: string) => void;
  onClose: () => void;
}

export const WorldBuilderPanel: React.FC<WorldBuilderPanelProps> = ({
  t,
  locale,
  config,
  lighting,
  baseMapId,
  mapTitle,
  mapStats,
  selectedTarget,
  selectedLabel,
  selectedRoomDims,
  selectedWallColor,
  selectedWallHeightM,
  selectedWallBaseElevM = 0,
  selectedWallPlasterCount = 0,
  selectedStairElevM = null,
  selectedDoorOpen = null,
  onToggleSelectedDoor,
  selectedStairRunPx = null,
  selectedFloorElevM = null,
  selectedFloorStairMatchM = null,
  selectedStepStairsInfo = null,
  selectedStageInfo = null,
  selectedPillarInfo = null,
  selectedBalconyInfo = null,
  selectedFloorSurface = null,
  selectedFloorColor = null,
  schoolWallHeightM = 2.92,
  buildingFloorCount = 0,
  buildingCurrentElevM = 0,
  selectedFurnitureKind = null,
  selectedBoardInfo = null,
  selectedPhotoFrameInfo = null,
  selectedWindowInfo = null,
  canUndo,
  canRedo,
  savedWorlds,
  onChangeConfig,
  onChangeMapTitle,
  onRotate,
  onUndo,
  onRedo,
  onDeleteSelected,
  onDuplicateSelected,
  onResizeSelected,
  onAdjustSelectedStairElev,
  onSetSelectedStairRunPx,
  onChangeSelectedFloorElev,
  onChangeSelectedFloorPreset,
  onUpdateSelectedStepStairs,
  onUpdateSelectedStage,
  onUpdateSelectedPillar,
  onUpdateSelectedBalcony,
  onRaiseAllBuildingFloors,
  onUpdateSelectedBoard,
  onUpdateSelectedPhotoFrame,
  onUpdateSelectedWindow,
  onRecolorSelected,
  onChangeSelectedWallMaterial,
  onChangeSelectedWallHeight,
  onChangeSelectedWallBaseElev,
  onRaiseAllWalls,
  onClearSelectedWallPlaster,
  onChangeLighting,
  onLoadTemplate,
  onOpenScratchModal,
  onClearInterior,
  onClearAllZero,
  onSaveWorld,
  onLoadSavedWorld,
  onDeleteSavedWorld,
  onExportJson,
  onImportJson,
  onClose,
}) => {
  const [furnCat, setFurnCat] = useState<FurniturePreset['category']>('arch');
  const [floorCat, setFloorCat] = useState<'all' | FloorPresetCategory>('all');
  const [worldsOpen, setWorldsOpen] = useState(false);
  const [worldName, setWorldName] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedPhotoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoSizeKB, setPhotoSizeKB] = useState<number | null>(null);
  const [photoUrlDraft, setPhotoUrlDraft] = useState('');
  const [selectedPhotoUrlDraft, setSelectedPhotoUrlDraft] = useState('');
  const [photoDragOver, setPhotoDragOver] = useState(false);
  const [recentPhotos, setRecentPhotos] = useState<
    Array<{ url: string; aspect: number; sizeKB?: number }>
  >([]);

  const rememberRecentPhoto = (url: string, aspect: number, sizeKB?: number) => {
    setRecentPhotos((prev) => {
      const next = [{ url, aspect, sizeKB }, ...prev.filter((p) => p.url !== url)];
      return next.slice(0, 6);
    });
  };

  const describePhotoError = (code: string): string => {
    if (code === 'unsupported_type') {
      return locale === 'fa'
        ? 'فرمت فایل پشتیبانی نمی‌شود (JPG، PNG، WebP انتخاب کن).'
        : 'Unsupported image format (use JPG, PNG, or WebP).';
    }
    if (code === 'file_too_large') {
      return locale === 'fa'
        ? 'حجم فایل خام بیشتر از ۱۸ مگابایت است.'
        : 'File is larger than 18 MB.';
    }
    if (code === 'compress_too_large') {
      return locale === 'fa'
        ? 'این تصویر بیش از حد سنگین است؛ تصویر ساده‌تری انتخاب کن.'
        : 'Image stayed too large after compression.';
    }
    if (code === 'invalid_url') {
      return locale === 'fa'
        ? 'لینک معتبر https://... نیست.'
        : 'Please enter a valid https:// image URL.';
    }
    return locale === 'fa'
      ? 'خطا در خواندن عکس. فایل دیگری امتحان کن.'
      : 'Could not read image file.';
  };

  const handleUploadConfigPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const res = await compressPhotoFileToDataUrl(file);
      const dims = computeFrameDimensionsForAspect(config.photoWidthM, res.aspect);
      setPhotoSizeKB(res.sizeKB);
      rememberRecentPhoto(res.dataUrl, res.aspect, res.sizeKB);
      onChangeConfig({
        photoImageUrl: res.dataUrl,
        photoAspect: res.aspect,
        photoWidthM: dims.widthM,
        photoHeightM: dims.heightM,
        photoLockAspect: true,
      });
    } catch (err) {
      setPhotoError(describePhotoError(err instanceof Error ? err.message : 'unknown'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleUploadSelectedPhoto = async (file: File | undefined) => {
    if (!file || !onUpdateSelectedPhotoFrame || !selectedPhotoFrameInfo) return;
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const res = await compressPhotoFileToDataUrl(file);
      const dims = computeFrameDimensionsForAspect(selectedPhotoFrameInfo.widthM, res.aspect);
      rememberRecentPhoto(res.dataUrl, res.aspect, res.sizeKB);
      onUpdateSelectedPhotoFrame({
        imageUrl: res.dataUrl,
        widthM: dims.widthM,
        heightM: dims.heightM,
      });
    } catch (err) {
      setPhotoError(describePhotoError(err instanceof Error ? err.message : 'unknown'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const tools: Array<{ id: BuildTool; label: string; icon: React.ReactNode }> = [
    { id: 'select', label: t.builder.toolSelect, icon: <MousePointer2 className="h-3.5 w-3.5" /> },
    { id: 'room', label: t.builder.toolRoom, icon: <LayoutGrid className="h-3.5 w-3.5" /> },
    { id: 'wall', label: t.builder.toolWall, icon: <BrickWall className="h-3.5 w-3.5" /> },
    { id: 'plaster', label: t.builder.toolPlaster, icon: <PaintRoller className="h-3.5 w-3.5" /> },
    { id: 'furniture', label: t.builder.toolFurniture, icon: <Sofa className="h-3.5 w-3.5" /> },
    { id: 'seat', label: t.builder.toolSeat, icon: <Armchair className="h-3.5 w-3.5" /> },
    { id: 'floor', label: t.builder.toolFloor, icon: <Layers className="h-3.5 w-3.5" /> },
    { id: 'zone', label: t.builder.toolZone, icon: <SquareDashed className="h-3.5 w-3.5" /> },
    { id: 'erase', label: t.builder.toolErase, icon: <Eraser className="h-3.5 w-3.5" /> },
  ];

  const activeHint =
    config.tool === 'select'
      ? t.builder.hintSelect
      : config.tool === 'room'
        ? t.builder.hintRoom
        : config.tool === 'wall'
          ? t.builder.hintWall
          : config.tool === 'plaster'
            ? t.builder.hintPlaster
            : config.tool === 'furniture'
              ? t.builder.hintFurniture
              : config.tool === 'seat'
                ? t.builder.hintSeat
                : config.tool === 'zone'
                  ? t.builder.hintZone
                  : config.tool === 'floor'
                    ? t.builder.hintFloor
                    : t.builder.hintErase;

  const filteredFurniture = FURNITURE_CATALOG.filter(
    (it) =>
      it.category === furnCat ||
      (furnCat === 'seating' && it.kind === 'tablet_chair') ||
      (furnCat === 'school' &&
        (isRadiatorKind(it.kind) ||
          it.kind === 'stairs' ||
          it.kind === 'platform' ||
          it.kind === 'free_stage' ||
          it.kind === 'pillar' ||
          it.kind === 'brick_balcony' ||
          it.kind === 'roof_slab')) ||
      (furnCat === 'nature' && it.kind === 'flag_pole') ||
      (furnCat === 'school' &&
        (it.kind === 'photo_frame' || it.kind === 'wall_speaker' || it.kind === 'pa_speaker' || it.kind === 'media_laptop')) ||
      (furnCat === 'decor' && (it.kind === 'free_whiteboard' || it.kind === 'wall_flag' || it.kind === 'wall_speaker')),
  );
  const rotDeg = Math.round((((config.rotationRad * 180) / Math.PI) % 360 + 360) % 360);

  return (
    <aside
      className={`pointer-events-auto fixed top-16 z-30 flex max-h-[calc(100dvh-10.5rem)] w-[min(328px,calc(100vw-1.25rem))] flex-col overflow-hidden rounded-2xl glass-strong shadow-2xl ${
        locale === 'fa' ? 'right-3 sm:right-4' : 'left-3 sm:left-4'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--color-border)] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--color-accent)] animate-pulse" />
            <h2 className="truncate text-sm font-bold text-[var(--color-ink)]">{t.builder.title}</h2>
          </div>
          <p className="truncate text-[10.5px] text-[var(--color-ink-muted)]">
            {baseMapId === 'blank' ? t.builder.openWorldBadge : t.builder.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-8 items-center gap-1 rounded-xl bg-[var(--color-accent)] px-2.5 text-xs font-semibold text-white shadow-sm hover:opacity-95"
        >
          <Check className="h-3.5 w-3.5" />
          <span>{t.builder.doneBtn}</span>
        </button>
      </div>

      {/* Primary action bar: Undo / Redo / Grid Snap / Rotate */}
      <div className="flex items-center justify-between gap-1 border-b border-[var(--color-border)] bg-black/[0.025] px-2.5 py-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title={`${t.builder.undo} (Ctrl+Z)`}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--color-border)] bg-white/80 text-[var(--color-ink)] disabled:opacity-35 hover:bg-white cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title={`${t.builder.redo} (Ctrl+Y)`}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--color-border)] bg-white/80 text-[var(--color-ink)] disabled:opacity-35 hover:bg-white cursor-pointer"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenScratchModal}
            title={t.builder.scratchModalTitle}
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#1c1917] px-2 text-[10.5px] font-semibold text-white hover:bg-[#2f2a27] cursor-pointer"
          >
            <FilePlus2 className="h-3 w-3 text-[#f0a583]" />
            <span>{t.builder.newScratchBtn}</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRotate}
            title={t.builder.rotate}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--color-border)] bg-white/80 px-2 text-[11px] font-medium text-[var(--color-ink)] hover:bg-white cursor-pointer"
          >
            <RotateCw className="h-3 w-3" />
            <span className="tabular-nums">{rotDeg}°</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const order: Array<0 | 16 | 32 | 64> = [0, 16, 32, 64];
              const next = order[(order.indexOf(config.snapStep) + 1) % order.length];
              onChangeConfig({ snapStep: next, snapGrid: next > 0 });
            }}
            title={t.builder.gridSnap}
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-semibold transition cursor-pointer ${
              config.snapGrid && config.snapStep > 0
                ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-white'
                : 'border-[var(--color-border)] bg-white/80 text-[var(--color-ink-muted)] hover:bg-white'
            }`}
          >
            <Grid3x3 className="h-3 w-3" />
            <span className="tabular-nums">
              {config.snapStep > 0 ? config.snapStep : t.builder.snapFree}
            </span>
          </button>
        </div>
      </div>

      {/* Active Floor Switcher (Floor 1 / Floor 2 +3m / Rooftop +6m + Cutaway View Toggle) */}
      <div className="flex items-center gap-1 border-b border-[var(--color-border)] bg-[#f4ede2]/75 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => onChangeConfig({ buildLevel: 0 })}
          className={`flex-1 rounded-lg py-1 text-[10px] font-bold transition cursor-pointer ${
            config.buildLevel === 0
              ? 'bg-[var(--color-ink)] text-white shadow-xs'
              : 'bg-white/75 text-[var(--color-ink-muted)] hover:bg-white hover:text-[var(--color-ink)]'
          }`}
        >
          {t.builder.floor1Btn}
        </button>
        <button
          type="button"
          onClick={() => onChangeConfig({ buildLevel: 1, showUpperFloor: true })}
          className={`flex-1 rounded-lg py-1 text-[10px] font-bold transition cursor-pointer ${
            config.buildLevel === 1
              ? 'bg-[var(--color-accent)] text-white shadow-xs'
              : 'bg-white/75 text-[var(--color-ink-muted)] hover:bg-white hover:text-[var(--color-ink)]'
          }`}
        >
          {t.builder.floor2Btn}
        </button>
        <button
          type="button"
          onClick={() => onChangeConfig({ buildLevel: 2, showUpperFloor: true })}
          className={`flex-1 rounded-lg py-1 text-[10px] font-bold transition cursor-pointer ${
            config.buildLevel === 2
              ? 'bg-sky-700 text-white shadow-xs'
              : 'bg-white/75 text-[var(--color-ink-muted)] hover:bg-white hover:text-[var(--color-ink)]'
          }`}
        >
          {locale === 'fa' ? 'پشت‌بام' : 'Rooftop'}
        </button>
        {config.buildLevel < 2 && (
          <button
            type="button"
            onClick={() => onChangeConfig({ showUpperFloor: !config.showUpperFloor })}
            title={config.showUpperFloor ? t.builder.toggleUpperHide : t.builder.toggleUpperShow}
            className={`inline-flex h-6.5 items-center gap-1 rounded-lg border px-1.5 text-[10px] font-semibold transition cursor-pointer ${
              config.showUpperFloor
                ? 'border-[var(--color-border)] bg-white/85 text-[var(--color-ink)]'
                : 'border-amber-400 bg-amber-100 text-amber-900'
            }`}
          >
            {config.showUpperFloor ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          </button>
        )}
      </div>

      {/* Tool strip (3×3 balanced layout incl. Wall Plastering tool) */}
      <div className="grid grid-cols-3 gap-1 border-b border-[var(--color-border)] p-2">
        {tools.map((tool) => {
          const active = config.tool === tool.id;
          const isErase = tool.id === 'erase';
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onChangeConfig({ tool: tool.id })}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition cursor-pointer ${
                active
                  ? isErase
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-[var(--color-ink)] text-white shadow-sm'
                  : 'text-[var(--color-ink-muted)] hover:bg-black/5 hover:text-[var(--color-ink)]'
              }`}
            >
              {tool.icon}
              <span className="max-w-full truncate px-0.5">{tool.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable contextual inspector */}
      <div className="soft-scroll flex-1 space-y-3 overflow-y-auto px-3 py-2.5 text-xs">
        {/* Contextual Hint */}
        <div className="rounded-xl bg-[var(--color-accent)]/10 px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--color-ink)]">
          {activeHint}
        </div>

        {/* SELECT tool */}
        {config.tool === 'select' && selectedTarget && (
          <div className="space-y-2 rounded-xl border border-[var(--color-border)] bg-white/75 p-2.5">
            <div className="flex items-center justify-between">
              <span className="truncate font-semibold text-[var(--color-ink)]">
                {selectedLabel ||
                  (selectedTarget.kind === 'furniture'
                    ? t.builder.toolFurniture
                    : selectedTarget.kind === 'wall'
                      ? t.builder.toolWall
                      : selectedTarget.kind === 'seat'
                        ? t.builder.toolSeat
                        : selectedTarget.kind === 'zone'
                          ? t.builder.toolZone
                          : t.builder.toolFloor)}
              </span>
              <div className="flex items-center gap-1">
                {(selectedTarget.kind === 'furniture' || selectedTarget.kind === 'seat') && (
                  <>
                    <button
                      type="button"
                      onClick={onRotate}
                      title={t.builder.rotate}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-white px-2 py-1 text-[11px] font-medium hover:bg-black/5 cursor-pointer"
                    >
                      <RotateCw className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={onDuplicateSelected}
                      title={`${t.builder.duplicateBtn} (Ctrl+D)`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-white px-2 py-1 text-[11px] font-medium hover:bg-black/5 cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{t.builder.duplicateBtn}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={onDeleteSelected}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-700 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>{t.builder.toolErase}</span>
                </button>
              </div>
            </div>

            {selectedDoorOpen !== null && onToggleSelectedDoor && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/90 px-2.5 py-1.5 text-[11px] text-sky-950">
                <span className="font-semibold">
                  {selectedDoorOpen
                    ? locale === 'fa'
                      ? '🚪 وضعیت در: باز'
                      : '🚪 Door state: Open'
                    : locale === 'fa'
                      ? '🚪 وضعیت در: بسته'
                      : '🚪 Door state: Closed'}
                </span>
                <button
                  type="button"
                  onClick={onToggleSelectedDoor}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold text-white shadow-xs transition cursor-pointer ${
                    selectedDoorOpen
                      ? 'bg-slate-700 hover:bg-slate-800'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {selectedDoorOpen
                    ? locale === 'fa'
                      ? 'بستن در'
                      : 'Close door'
                    : locale === 'fa'
                      ? 'باز کردن در'
                      : 'Open door'}
                </button>
              </div>
            )}

            {selectedRoomDims?.isFullRoom && (
              <div className="rounded-lg border border-orange-200 bg-orange-50/90 px-2 py-1.5 text-[10.5px] leading-snug text-orange-950">
                <div className="flex items-center justify-between font-bold">
                  <span>⤢ {t.builder.roomFullLabel}</span>
                  <span className="tabular-nums text-orange-700" dir="ltr">
                    {selectedRoomDims.wM} × {selectedRoomDims.hM} m
                  </span>
                </div>
                <div className="mt-0.5 text-[9.5px] text-orange-900/80">
                  {t.builder.roomCornerBadge}
                </div>
              </div>
            )}

            {(selectedTarget.kind === 'furniture' ||
              selectedTarget.kind === 'zone' ||
              selectedTarget.kind === 'floor' ||
              Boolean(selectedRoomDims?.isFullRoom)) && (
              <div className="grid grid-cols-2 gap-1.5">
                <div className="flex items-center justify-between rounded-lg border border-[var(--color-border)] bg-white/90 px-2 py-1">
                  <span className="text-[10.5px] text-[var(--color-ink-muted)]">
                    {t.builder.resizeWidth}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onResizeSelected(-16, 0)}
                      className="flex h-5 w-5 items-center justify-center rounded bg-black/5 hover:bg-black/10 cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onResizeSelected(16, 0)}
                      className="flex h-5 w-5 items-center justify-center rounded bg-black/5 hover:bg-black/10 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-[var(--color-border)] bg-white/90 px-2 py-1">
                  <span className="text-[10.5px] text-[var(--color-ink-muted)]">
                    {t.builder.resizeDepth}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onResizeSelected(0, -16)}
                      className="flex h-5 w-5 items-center justify-center rounded bg-black/5 hover:bg-black/10 cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onResizeSelected(0, 16)}
                      className="flex h-5 w-5 items-center justify-center rounded bg-black/5 hover:bg-black/10 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                {selectedFloorElevM !== null && onChangeSelectedFloorElev && (
                  <div className="space-y-1.5 rounded-xl border border-amber-300/80 bg-amber-50/90 p-2">
                    <div className="flex items-center justify-between text-[10px] font-bold text-amber-950">
                      <span>🏛️ {locale === 'fa' ? 'ارتفاع کف از حیاط' : 'Floor Plinth Height'}</span>
                      <span className="font-mono tabular-nums">
                        +{Math.round(selectedFloorElevM * 100)}cm
                        {selectedFloorElevM > 0.02
                          ? locale === 'fa'
                            ? ` (${Math.max(1, Math.round(selectedFloorElevM / 0.15))} پله)`
                            : ` (${Math.max(1, Math.round(selectedFloorElevM / 0.15))} st)`
                          : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { v: 0, fa: 'هم‌کف', en: '0m' },
                        { v: 0.3, fa: '۲ پله', en: '2 st' },
                        { v: 0.45, fa: '۳ پله', en: '3 st' },
                        { v: 0.6, fa: '۴ پله', en: '4 st' },
                      ].map((opt) => (
                        <button
                          key={opt.v}
                          type="button"
                          onClick={() => onChangeSelectedFloorElev(opt.v)}
                          className={`rounded-lg border py-1 text-[9.5px] font-semibold cursor-pointer ${
                            Math.abs(selectedFloorElevM - opt.v) < 0.04
                              ? 'border-amber-700 bg-amber-700 text-white'
                              : 'border-amber-300/80 bg-white text-amber-950 hover:bg-amber-100/60'
                          }`}
                        >
                          {locale === 'fa' ? opt.fa : opt.en}
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={selectedFloorElevM}
                      onChange={(e) => onChangeSelectedFloorElev(Number(e.target.value))}
                      className="w-full accent-amber-700 cursor-pointer"
                    />
                    {selectedFloorStairMatchM !== null && (
                      <button
                        type="button"
                        onClick={() => onChangeSelectedFloorElev(selectedFloorStairMatchM)}
                        className={`w-full rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer ${
                          Math.abs(selectedFloorElevM - selectedFloorStairMatchM) < 0.02
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : 'border-teal-400 bg-teal-50 text-teal-900 hover:bg-teal-100'
                        }`}
                      >
                        🪜{' '}
                        {locale === 'fa'
                          ? `هم‌تراز با آخرین پله (+${Math.round(selectedFloorStairMatchM * 100)}cm)`
                          : `Flush with top stair step (+${Math.round(selectedFloorStairMatchM * 100)}cm)`}
                      </button>
                    )}
                  </div>
                )}
                {(selectedTarget?.kind === 'floor' || selectedFloorSurface !== null) && onChangeSelectedFloorPreset && (
                  <div className="space-y-1.5 rounded-xl border border-emerald-300/80 bg-emerald-50/80 p-2">
                    <div className="text-[10px] font-bold text-emerald-950">
                      🎨 {locale === 'fa' ? 'تغییر فوری بافت این کف' : 'Swap Selected Floor Texture'}
                    </div>
                    <div className="grid max-h-36 grid-cols-2 gap-1 overflow-y-auto pe-0.5">
                      {FLOOR_PRESETS.map((fp, idx) => {
                        const isCur =
                          selectedFloorSurface === fp.surface &&
                          selectedFloorColor?.toUpperCase() === fp.color.toUpperCase();
                        return (
                          <button
                            key={`swap-${fp.surface}-${idx}`}
                            type="button"
                            onClick={() => onChangeSelectedFloorPreset(idx)}
                            className={`flex items-center gap-1.5 rounded-lg border p-1 text-start text-[9.5px] transition cursor-pointer ${
                              isCur
                                ? 'border-emerald-700 bg-emerald-700/15 font-bold text-emerald-950'
                                : 'border-emerald-200/90 bg-white/90 text-[var(--color-ink)] hover:bg-white'
                            }`}
                          >
                            <span
                              className="h-4 w-4 shrink-0 rounded border border-black/20"
                              style={getFloorSwatchStyle(fp)}
                            />
                            <span className="truncate">{locale === 'fa' ? fp.nameFa : fp.nameEn}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {selectedStepStairsInfo && onUpdateSelectedStepStairs && (
                  <div className="space-y-1.5 rounded-xl border border-amber-300/80 bg-amber-50/90 p-2">
                    <div className="flex items-center justify-between text-[10px] font-bold text-amber-950">
                      <span>🪜 {locale === 'fa' ? 'پله سنگی ورودی' : 'Entrance Stone Steps'}</span>
                      <span className="font-mono tabular-nums">
                        {Math.max(1, Math.round(selectedStepStairsInfo.heightM / 0.15))}{' '}
                        {locale === 'fa' ? 'پله' : 'steps'} · +
                        {Math.round(selectedStepStairsInfo.heightM * 100)}cm
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[0.3, 0.45, 0.6, 0.75].map((hv) => (
                        <button
                          key={hv}
                          type="button"
                          onClick={() => onUpdateSelectedStepStairs({ heightM: hv })}
                          className={`rounded-lg border py-1 text-[9.5px] font-semibold cursor-pointer ${
                            Math.abs(selectedStepStairsInfo.heightM - hv) < 0.04
                              ? 'border-amber-700 bg-amber-700 text-white'
                              : 'border-amber-300/80 bg-white text-amber-950 hover:bg-amber-100/60'
                          }`}
                        >
                          {Math.round(hv / 0.15)} {locale === 'fa' ? 'پله' : 'st'}
                        </button>
                      ))}
                    </div>
                    <label className="block space-y-0.5 text-[10px] text-amber-950">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'ارتفاع کل' : 'Total Rise'}</span>
                        <span className="font-mono font-semibold">
                          {selectedStepStairsInfo.heightM.toFixed(2)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={1.5}
                        step={0.05}
                        value={selectedStepStairsInfo.heightM}
                        onChange={(e) =>
                          onUpdateSelectedStepStairs({ heightM: Number(e.target.value) })
                        }
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[10px] text-amber-950">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'عرض پله' : 'Width'}</span>
                        <span className="font-mono font-semibold">
                          {selectedStepStairsInfo.widthM.toFixed(1)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.8}
                        max={12}
                        step={0.2}
                        value={selectedStepStairsInfo.widthM}
                        onChange={(e) =>
                          onUpdateSelectedStepStairs({ widthM: Number(e.target.value) })
                        }
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[10px] text-amber-950">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'عمق (تعداد کف‌پله)' : 'Run Depth'}</span>
                        <span className="font-mono font-semibold">
                          {selectedStepStairsInfo.depthM.toFixed(1)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={4}
                        step={0.1}
                        value={selectedStepStairsInfo.depthM}
                        onChange={(e) =>
                          onUpdateSelectedStepStairs({ depthM: Number(e.target.value) })
                        }
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                    </label>
                  </div>
                )}
                {selectedStageInfo && onUpdateSelectedStage && (
                  <div className="space-y-1.5 rounded-xl border border-amber-300/90 bg-amber-50/90 p-2">
                    <div className="flex items-center justify-between text-[10px] font-bold text-amber-950">
                      <span>
                        {selectedStageInfo.kind === 'free_stage' ? '🎭' : '🪨'}{' '}
                        {locale === 'fa'
                          ? selectedStageInfo.kind === 'free_stage'
                            ? 'ابعاد و ارتفاع سن آزاد'
                            : 'ابعاد و ارتفاع نیم‌سن'
                          : selectedStageInfo.kind === 'free_stage'
                            ? 'Free Stage Size & Height'
                            : 'Stone Dais Size & Height'}
                      </span>
                      <span className="font-mono tabular-nums">
                        +{Math.round(selectedStageInfo.heightM * 100)}cm (
                        {Math.max(1, Math.round(selectedStageInfo.heightM / 0.15))}{' '}
                        {locale === 'fa' ? 'پله' : 'st'})
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {STAGE_HEIGHT_PRESETS.map((sp) => (
                        <button
                          key={sp.value}
                          type="button"
                          onClick={() => onUpdateSelectedStage({ heightM: sp.value })}
                          className={`rounded-lg border px-1 py-1 text-[9.5px] font-semibold cursor-pointer ${
                            Math.abs(selectedStageInfo.heightM - sp.value) < 0.03
                              ? 'border-amber-700 bg-amber-700 text-white'
                              : 'border-amber-300/80 bg-white text-amber-950 hover:bg-amber-100/70'
                          }`}
                        >
                          {locale === 'fa' ? sp.labelFa : sp.labelEn}
                        </button>
                      ))}
                    </div>
                    {buildingCurrentElevM > 0.05 && (
                      <button
                        type="button"
                        onClick={() => onUpdateSelectedStage({ heightM: buildingCurrentElevM })}
                        className="w-full rounded-lg border border-teal-400/80 bg-teal-50 py-1 text-[9.5px] font-semibold text-teal-900 transition hover:bg-teal-100 cursor-pointer"
                      >
                        🏫{' '}
                        {locale === 'fa'
                          ? `هم‌ارتفاع کل ساختمان (+${Math.round(buildingCurrentElevM * 100)}cm)`
                          : `Match Building Height (+${Math.round(buildingCurrentElevM * 100)}cm)`}
                      </button>
                    )}
                    <label className="block space-y-0.5 text-[10px] text-amber-950">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'ارتفاع سن' : 'Height'}</span>
                        <span className="font-mono font-semibold">
                          {selectedStageInfo.heightM.toFixed(2)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1.5}
                        step={0.01}
                        value={selectedStageInfo.heightM}
                        onChange={(e) =>
                          onUpdateSelectedStage({ heightM: Number(e.target.value) })
                        }
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[10px] text-amber-950">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'عرض سن' : 'Width'}</span>
                        <span className="font-mono font-semibold">
                          {selectedStageInfo.widthM.toFixed(1)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={24}
                        step={0.1}
                        value={Math.min(24, selectedStageInfo.widthM)}
                        onChange={(e) =>
                          onUpdateSelectedStage({ widthM: Number(e.target.value) })
                        }
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[10px] text-amber-950">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'عمق سن' : 'Depth'}</span>
                        <span className="font-mono font-semibold">
                          {selectedStageInfo.depthM.toFixed(1)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={24}
                        step={0.1}
                        value={Math.min(24, selectedStageInfo.depthM)}
                        onChange={(e) =>
                          onUpdateSelectedStage({ depthM: Number(e.target.value) })
                        }
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setFurnCat('arch');
                        onChangeConfig({
                          tool: 'furniture',
                          furnitureKind: 'step_stairs',
                          stepStairsHeightM: Math.max(0.15, selectedStageInfo.heightM),
                        });
                      }}
                      className="flex w-full items-center justify-center gap-1 rounded-lg border border-amber-400/80 bg-amber-100/80 py-1 text-[10px] font-semibold text-amber-950 transition hover:bg-amber-200/80 cursor-pointer"
                    >
                      🪜{' '}
                      {locale === 'fa'
                        ? `گذاشتن پله هم‌ارتفاع (+${Math.round(selectedStageInfo.heightM * 100)}cm)`
                        : `Add Matching Steps (+${Math.round(selectedStageInfo.heightM * 100)}cm)`}
                    </button>
                  </div>
                )}
                {selectedPillarInfo && onUpdateSelectedPillar && (
                  <div className="space-y-1.5 rounded-xl border border-orange-300/90 bg-orange-50/90 p-2">
                    <div className="flex items-center justify-between text-[10px] font-bold text-orange-950">
                      <span>🧱 {locale === 'fa' ? 'ستون آجری (ارتفاع و ضخامت)' : 'Brick Pillar Size & Height'}</span>
                      <span className="font-mono tabular-nums">
                        {selectedPillarInfo.heightM.toFixed(2)}m
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateSelectedPillar({ heightM: schoolWallHeightM })}
                      className="flex w-full items-center justify-center gap-1 rounded-lg border border-orange-500/80 bg-orange-600 py-1 text-[10px] font-bold text-white shadow-xs transition hover:bg-orange-700 cursor-pointer"
                    >
                      📏{' '}
                      {locale === 'fa'
                        ? `هم‌ارتفاع دیوارهای مدرسه (${schoolWallHeightM.toFixed(2)}m)`
                        : `Match School Wall Height (${schoolWallHeightM.toFixed(2)}m)`}
                    </button>
                    <div className="grid grid-cols-2 gap-1">
                      {WALL_HEIGHT_PRESETS.map((hp) => (
                        <button
                          key={`sel-pil-${hp.value}`}
                          type="button"
                          onClick={() => onUpdateSelectedPillar({ heightM: hp.value })}
                          className={`rounded-lg border py-1 text-[9.5px] font-semibold cursor-pointer ${
                            Math.abs(selectedPillarInfo.heightM - hp.value) < 0.05
                              ? 'border-orange-700 bg-orange-700 text-white'
                              : 'border-orange-300/80 bg-white text-orange-950 hover:bg-orange-100/60'
                          }`}
                        >
                          {locale === 'fa' ? hp.labelFa : hp.labelEn}
                        </button>
                      ))}
                    </div>
                    <label className="block space-y-0.5 text-[10px] text-orange-950">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'ارتفاع دقیق ستون' : 'Pillar Height'}</span>
                        <span className="font-mono font-semibold">{selectedPillarInfo.heightM.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.8}
                        max={6.5}
                        step={0.05}
                        value={selectedPillarInfo.heightM}
                        onChange={(e) => onUpdateSelectedPillar({ heightM: Number(e.target.value) })}
                        className="w-full accent-orange-700 cursor-pointer"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block space-y-0.5 text-[9.5px] text-orange-950">
                        <div className="flex justify-between">
                          <span>{locale === 'fa' ? 'پهنا' : 'Width'}</span>
                          <span className="font-mono font-semibold">{Math.round(selectedPillarInfo.widthM * 100)}cm</span>
                        </div>
                        <input
                          type="range"
                          min={0.22}
                          max={1.2}
                          step={0.02}
                          value={Math.min(1.2, Math.max(0.22, selectedPillarInfo.widthM))}
                          onChange={(e) => onUpdateSelectedPillar({ widthM: Number(e.target.value) })}
                          className="w-full accent-orange-700 cursor-pointer"
                        />
                      </label>
                      <label className="block space-y-0.5 text-[9.5px] text-orange-950">
                        <div className="flex justify-between">
                          <span>{locale === 'fa' ? 'ضخامت' : 'Depth'}</span>
                          <span className="font-mono font-semibold">{Math.round(selectedPillarInfo.depthM * 100)}cm</span>
                        </div>
                        <input
                          type="range"
                          min={0.22}
                          max={1.2}
                          step={0.02}
                          value={Math.min(1.2, Math.max(0.22, selectedPillarInfo.depthM))}
                          onChange={(e) => onUpdateSelectedPillar({ depthM: Number(e.target.value) })}
                          className="w-full accent-orange-700 cursor-pointer"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {BRICK_FACE_COLORS.map((bc) => (
                        <button
                          key={`sel-pil-col-${bc.hex}`}
                          type="button"
                          title={locale === 'fa' ? bc.nameFa : bc.nameEn}
                          onClick={() => onUpdateSelectedPillar({ color: bc.hex })}
                          style={{ backgroundColor: bc.hex }}
                          className={`h-5 w-5 rounded-full border transition cursor-pointer ${
                            selectedPillarInfo.color.toUpperCase() === bc.hex.toUpperCase()
                              ? 'scale-110 border-[var(--color-ink)] ring-2 ring-orange-600'
                              : 'border-black/25 hover:scale-105'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
                {selectedBalconyInfo && onUpdateSelectedBalcony && (
                  <div className="col-span-2 space-y-2 rounded-xl border border-orange-300/90 bg-orange-50/90 p-2.5">
                    <div className="flex items-center justify-between text-[10.5px] font-bold text-orange-950">
                      <span>🧱 {locale === 'fa' ? 'تنظیمات بالکن آجری آزاد' : 'Brick Balcony Settings'}</span>
                      <span className="font-mono tabular-nums">
                        {selectedBalconyInfo.widthM.toFixed(1)}×{selectedBalconyInfo.depthM.toFixed(1)}m
                      </span>
                    </div>
                    <div className="text-[9.5px] text-orange-900/80">
                      {locale === 'fa'
                        ? '💡 ۴ گوشه درخشان بالکن را برای تغییر ابعاد آزاد بکشید (یا با اسلایدر تنظیم کنید).'
                        : '💡 Drag any of the 4 glowing corners to freely resize the balcony.'}
                    </div>
                    <div>
                      <div className="mb-1 text-[9.5px] font-semibold text-orange-950">
                        {locale === 'fa' ? 'سمت باز بالکن (متصل به دیوار/در):' : 'Open side (against wall/door):'}
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            ['north', 'شمال', 'N'],
                            ['south', 'جنوب', 'S'],
                            ['east', 'شرق', 'E'],
                            ['west', 'غرب', 'W'],
                          ] as const
                        ).map(([side, fa, en]) => (
                          <button
                            key={side}
                            type="button"
                            onClick={() => onUpdateSelectedBalcony({ openSide: side })}
                            className={`rounded-lg border px-1 py-1 text-[9.5px] font-semibold cursor-pointer ${
                              selectedBalconyInfo.openSide === side
                                ? 'border-emerald-700 bg-emerald-700 text-white'
                                : 'border-orange-300/80 bg-white text-orange-950 hover:bg-orange-100/70'
                            }`}
                          >
                            {locale === 'fa' ? fa : en}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-0.5 text-[9.5px] text-orange-950">
                        <div className="flex justify-between">
                          <span>{locale === 'fa' ? 'عرض' : 'Width'}</span>
                          <span className="font-mono font-semibold">{selectedBalconyInfo.widthM.toFixed(1)}m</span>
                        </div>
                        <input
                          type="range"
                          min={0.9}
                          max={24}
                          step={0.1}
                          value={Math.min(24, Math.max(0.9, selectedBalconyInfo.widthM))}
                          onChange={(e) => onUpdateSelectedBalcony({ widthM: Number(e.target.value) })}
                          className="w-full accent-orange-700 cursor-pointer"
                        />
                      </label>
                      <label className="block space-y-0.5 text-[9.5px] text-orange-950">
                        <div className="flex justify-between">
                          <span>{locale === 'fa' ? 'عمق' : 'Depth'}</span>
                          <span className="font-mono font-semibold">{selectedBalconyInfo.depthM.toFixed(1)}m</span>
                        </div>
                        <input
                          type="range"
                          min={0.9}
                          max={16}
                          step={0.1}
                          value={Math.min(16, Math.max(0.9, selectedBalconyInfo.depthM))}
                          onChange={(e) => onUpdateSelectedBalcony({ depthM: Number(e.target.value) })}
                          className="w-full accent-orange-700 cursor-pointer"
                        />
                      </label>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[9.5px] font-semibold text-orange-950">
                        <span>{locale === 'fa' ? 'ارتفاع دیواره/جان‌پناه آجری' : 'Brick Parapet Height'}</span>
                        <span className="font-mono">{Math.round(selectedBalconyInfo.heightM * 100)}cm</span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {BALCONY_PARAPET_PRESETS.map((bp) => (
                          <button
                            key={bp.value}
                            type="button"
                            onClick={() => onUpdateSelectedBalcony({ heightM: bp.value })}
                            className={`rounded border px-0.5 py-0.5 text-[9px] font-semibold cursor-pointer ${
                              Math.abs(selectedBalconyInfo.heightM - bp.value) < 0.04
                                ? 'border-orange-700 bg-orange-700 text-white'
                                : 'border-orange-300/80 bg-white text-orange-950 hover:bg-orange-100/70'
                            }`}
                          >
                            {Math.round(bp.value * 100)}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={0.35}
                        max={2.2}
                        step={0.05}
                        value={selectedBalconyInfo.heightM}
                        onChange={(e) => onUpdateSelectedBalcony({ heightM: Number(e.target.value) })}
                        className="w-full accent-orange-700 cursor-pointer"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9.5px] font-semibold text-orange-950">
                        {locale === 'fa' ? 'رنگ آجر بالکن:' : 'Brick Color:'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {BRICK_FACE_COLORS.map((bc) => (
                          <button
                            key={`sel-bal-b-${bc.hex}`}
                            type="button"
                            title={locale === 'fa' ? bc.nameFa : bc.nameEn}
                            onClick={() => onUpdateSelectedBalcony({ color: bc.hex })}
                            style={{ backgroundColor: bc.hex }}
                            className={`h-5 w-5 rounded-full border transition cursor-pointer ${
                              selectedBalconyInfo.color.toUpperCase() === bc.hex.toUpperCase()
                                ? 'scale-110 border-[var(--color-ink)] ring-2 ring-orange-600'
                                : 'border-black/25 hover:scale-105'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9.5px] font-semibold text-orange-950">
                        {locale === 'fa' ? 'رنگ کف تایل بالکن:' : 'Balcony Floor Tile:'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {BALCONY_FLOOR_COLORS.map((fc) => (
                          <button
                            key={`sel-bal-f-${fc.hex}`}
                            type="button"
                            title={locale === 'fa' ? fc.nameFa : fc.nameEn}
                            onClick={() => onUpdateSelectedBalcony({ floorColor: fc.hex })}
                            style={{ backgroundColor: fc.hex }}
                            className={`h-5 w-5 rounded-md border transition cursor-pointer ${
                              selectedBalconyInfo.floorColor.toUpperCase() === fc.hex.toUpperCase()
                                ? 'scale-110 border-[var(--color-ink)] ring-2 ring-slate-700'
                                : 'border-black/25 hover:scale-105'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                {selectedStairElevM !== null && onAdjustSelectedStairElev && (
                  <div className="col-span-2 space-y-1.5 rounded-lg border border-teal-200 bg-teal-50/85 px-2 py-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10.5px] font-bold text-teal-900">
                        {selectedFurnitureKind === 'platform'
                          ? locale === 'fa'
                            ? `🧱 تراز پاگرد: +${(selectedStairElevM + 1).toFixed(1)}m`
                            : `🧱 Landing top: +${(selectedStairElevM + 1).toFixed(1)}m`
                          : locale === 'fa'
                            ? `🪜 تراز پله: +${selectedStairElevM.toFixed(1)}→${(selectedStairElevM + 1).toFixed(1)}m`
                            : `🪜 Stair: +${selectedStairElevM.toFixed(1)}→${(selectedStairElevM + 1).toFixed(1)}m`}
                      </span>
                      <div className="flex items-center gap-0.5">
                        {([-1, -0.5, 0.5, 1] as const).map((delta) => (
                          <button
                            key={delta}
                            type="button"
                            onClick={() => onAdjustSelectedStairElev(delta)}
                            className="rounded border border-teal-300 bg-white px-1 py-0.5 text-[9.5px] font-bold text-teal-900 hover:bg-teal-100 cursor-pointer"
                          >
                            {delta > 0 ? `+${delta}` : `${delta}`}
                          </button>
                        ))}
                      </div>
                    </div>
                    {selectedFurnitureKind === 'stairs' &&
                      selectedStairRunPx !== null &&
                      onSetSelectedStairRunPx && (
                        <div className="flex items-center justify-between gap-1 border-t border-teal-200/70 pt-1">
                          <span className="text-[9.5px] font-semibold text-teal-800">
                            {locale === 'fa' ? 'شیب پله:' : 'Slope:'}
                          </span>
                          <div className="flex items-center gap-0.5">
                            {[
                              { px: 52, fa: 'تند 40°', en: '40°' },
                              { px: 64, fa: '35°', en: '35°' },
                              { px: 78, fa: '29°', en: '29°' },
                              { px: 96, fa: 'ملایم 25°', en: '25°' },
                            ].map((opt) => {
                              const active = Math.abs(selectedStairRunPx - opt.px) <= 4;
                              return (
                                <button
                                  key={opt.px}
                                  type="button"
                                  onClick={() => onSetSelectedStairRunPx(opt.px)}
                                  className={`rounded border px-1 py-0.5 text-[9px] font-bold cursor-pointer ${
                                    active
                                      ? 'border-teal-700 bg-teal-700 text-white'
                                      : 'border-teal-300 bg-white text-teal-900 hover:bg-teal-100'
                                  }`}
                                >
                                  {locale === 'fa' ? opt.fa : opt.en}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    {selectedFurnitureKind === 'platform' && (
                      <div className="text-[9.5px] text-teal-800">
                        {locale === 'fa'
                          ? '↘️ از ۴ گوشه قابل تغییر سایز است — می‌توانید پله بعدی را به هر لبه (حتی برگشت ۱۸۰° کنار پله قبلی) بچسبانید.'
                          : '↘️ Drag any of the 4 corners to resize — snap the next upward flight off any edge (including 180° U-turn beside incoming stairs).'}
                      </div>
                    )}
                  </div>
                )}
                {selectedBoardInfo && onUpdateSelectedBoard && (
                  <div className="space-y-2 rounded-xl border border-sky-300/80 bg-sky-50/85 p-2">
                    <div className="flex items-center justify-between text-[10px] font-bold text-sky-950">
                      <span>⬜ {locale === 'fa' ? 'ابعاد دقیق وایت‌برد' : 'Whiteboard Dimensions'}</span>
                      <span className="font-mono tabular-nums">
                        {selectedBoardInfo.widthM.toFixed(2)}×{selectedBoardInfo.heightM.toFixed(2)}m
                      </span>
                    </div>
                    <label className="block space-y-0.5 text-[10px] text-sky-900">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'عرض (پهنا)' : 'Width'}</span>
                        <span className="font-mono font-semibold">{selectedBoardInfo.widthM.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={8}
                        step={0.05}
                        value={Math.min(8, Math.max(0.4, selectedBoardInfo.widthM))}
                        onChange={(e) => onUpdateSelectedBoard({ widthM: Number(e.target.value) })}
                        className="w-full accent-sky-600 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[10px] text-sky-900">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'ارتفاع تخته' : 'Height'}</span>
                        <span className="font-mono font-semibold">{selectedBoardInfo.heightM.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.35}
                        max={3.0}
                        step={0.05}
                        value={Math.min(3.0, Math.max(0.35, selectedBoardInfo.heightM))}
                        onChange={(e) => onUpdateSelectedBoard({ heightM: Number(e.target.value) })}
                        className="w-full accent-sky-600 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[10px] text-sky-900">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'فاصله از کف' : 'Height from floor'}</span>
                        <span className="font-mono font-semibold">{selectedBoardInfo.mountY.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={2.4}
                        step={0.05}
                        value={Math.min(2.4, Math.max(0.15, selectedBoardInfo.mountY))}
                        onChange={(e) => onUpdateSelectedBoard({ mountY: Number(e.target.value) })}
                        className="w-full accent-sky-600 cursor-pointer"
                      />
                    </label>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {WHITEBOARD_COLORS.map((wc) => (
                        <button
                          key={wc.hex}
                          type="button"
                          title={locale === 'fa' ? wc.nameFa : wc.nameEn}
                          onClick={() => onRecolorSelected(wc.hex)}
                          style={{ backgroundColor: wc.hex }}
                          className="h-5 w-5 rounded-full border border-black/25 shadow-xs transition hover:scale-110 cursor-pointer"
                        />
                      ))}
                    </div>
                  </div>
                )}
                {selectedPhotoFrameInfo && onUpdateSelectedPhotoFrame && (
                  <div className="space-y-2 rounded-lg border border-amber-300/80 bg-amber-50/85 p-2 text-[10px] text-stone-900">
                    <div className="flex items-center justify-between font-bold text-amber-950">
                      <span>🖼️ {locale === 'fa' ? 'تنظیمات قاب عکس' : 'Photo Frame Settings'}</span>
                      <span className="font-mono text-[9.5px]">
                        {selectedPhotoFrameInfo.widthM.toFixed(2)}×{selectedPhotoFrameInfo.heightM.toFixed(2)}m
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div
                        className="relative flex h-14 w-16 shrink-0 items-center justify-center overflow-hidden rounded shadow-xs"
                        style={{
                          border: `4px solid ${selectedPhotoFrameInfo.frameColor}`,
                          backgroundColor: selectedPhotoFrameInfo.withMat ? PHOTO_MAT_DEFAULT : '#25211D',
                          padding: selectedPhotoFrameInfo.withMat ? '3px' : '0px',
                        }}
                      >
                        {selectedPhotoFrameInfo.imageUrl ? (
                          <img
                            src={selectedPhotoFrameInfo.imageUrl}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-base">🖼️</span>
                        )}
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <input
                          ref={selectedPhotoFileInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            void handleUploadSelectedPhoto(f);
                          }}
                        />
                        <button
                          type="button"
                          disabled={photoBusy}
                          onClick={() => selectedPhotoFileInputRef.current?.click()}
                          className="flex items-center justify-center gap-1 rounded-md bg-amber-700 px-2 py-1 text-[10px] font-semibold text-white shadow-xs transition hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
                        >
                          <Upload className="h-3 w-3" />
                          <span>
                            {photoBusy
                              ? locale === 'fa'
                                ? 'در حال فشرده‌سازی...'
                                : 'Compressing...'
                              : selectedPhotoFrameInfo.imageUrl
                                ? locale === 'fa'
                                  ? 'تعویض عکس'
                                  : 'Replace photo'
                                : locale === 'fa'
                                  ? 'انتخاب عکس'
                                  : 'Choose photo'}
                          </span>
                        </button>
                        {selectedPhotoFrameInfo.imageUrl && (
                          <button
                            type="button"
                            onClick={() => onUpdateSelectedPhotoFrame({ imageUrl: null })}
                            className="flex items-center justify-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-0.5 text-[9.5px] font-medium text-rose-700 transition hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                            <span>{locale === 'fa' ? 'حذف عکس' : 'Clear photo'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex gap-1">
                      <input
                        type="url"
                        dir="ltr"
                        value={selectedPhotoUrlDraft}
                        onChange={(e) => setSelectedPhotoUrlDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const safe = sanitizePhotoImageUrl(selectedPhotoUrlDraft);
                            if (safe) {
                              setPhotoError(null);
                              onUpdateSelectedPhotoFrame({ imageUrl: safe });
                              setSelectedPhotoUrlDraft('');
                            } else {
                              setPhotoError(describePhotoError('invalid_url'));
                            }
                          }
                        }}
                        placeholder={locale === 'fa' ? 'لینک مستقیم https://...' : 'Direct https:// image URL'}
                        className="min-w-0 flex-1 rounded-md border border-amber-300/80 bg-white px-1.5 py-0.5 text-[9.5px] outline-none focus:border-amber-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const safe = sanitizePhotoImageUrl(selectedPhotoUrlDraft);
                          if (safe) {
                            setPhotoError(null);
                            onUpdateSelectedPhotoFrame({ imageUrl: safe });
                            setSelectedPhotoUrlDraft('');
                          } else {
                            setPhotoError(describePhotoError('invalid_url'));
                          }
                        }}
                        className="rounded-md bg-stone-800 px-2 py-0.5 text-[9.5px] font-semibold text-white hover:bg-stone-900 cursor-pointer"
                      >
                        {locale === 'fa' ? 'اعمال' : 'Set'}
                      </button>
                    </div>

                    {photoError && (
                      <div className="rounded bg-rose-100 px-1.5 py-0.5 text-[9.5px] text-rose-800">
                        {photoError}
                      </div>
                    )}

                    <label className="block space-y-0.5">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'عرض قاب' : 'Width'}</span>
                        <span className="font-mono font-semibold">{selectedPhotoFrameInfo.widthM.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={PHOTO_FRAME_MIN_W_M}
                        max={PHOTO_FRAME_MAX_W_M}
                        step={0.05}
                        value={Math.min(PHOTO_FRAME_MAX_W_M, Math.max(PHOTO_FRAME_MIN_W_M, selectedPhotoFrameInfo.widthM))}
                        onChange={(e) => onUpdateSelectedPhotoFrame({ widthM: Number(e.target.value) })}
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'ارتفاع قاب' : 'Height'}</span>
                        <span className="font-mono font-semibold">{selectedPhotoFrameInfo.heightM.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={PHOTO_FRAME_MIN_H_M}
                        max={PHOTO_FRAME_MAX_H_M}
                        step={0.05}
                        value={Math.min(PHOTO_FRAME_MAX_H_M, Math.max(PHOTO_FRAME_MIN_H_M, selectedPhotoFrameInfo.heightM))}
                        onChange={(e) => onUpdateSelectedPhotoFrame({ heightM: Number(e.target.value) })}
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'ارتفاع از کف' : 'Height from floor'}</span>
                        <span className="font-mono font-semibold">{selectedPhotoFrameInfo.mountY.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={3.2}
                        step={0.05}
                        value={Math.min(3.2, Math.max(0.15, selectedPhotoFrameInfo.mountY))}
                        onChange={(e) => onUpdateSelectedPhotoFrame({ mountY: Number(e.target.value) })}
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                    </label>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {PHOTO_FRAME_FINISHES.map((pf) => (
                          <button
                            key={pf.hex}
                            type="button"
                            title={locale === 'fa' ? pf.nameFa : pf.nameEn}
                            onClick={() => onUpdateSelectedPhotoFrame({ frameColor: pf.hex })}
                            style={{ backgroundColor: pf.hex }}
                            className={`h-5 w-5 rounded-full border shadow-xs transition cursor-pointer ${
                              selectedPhotoFrameInfo.frameColor.toUpperCase() === pf.hex.toUpperCase()
                                ? 'scale-110 border-stone-900 ring-2 ring-amber-600'
                                : 'border-black/25 hover:scale-105'
                            }`}
                          />
                        ))}
                      </div>
                      <label className="flex shrink-0 items-center gap-1 text-[9.5px] font-medium cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={selectedPhotoFrameInfo.withMat}
                          onChange={(e) => onUpdateSelectedPhotoFrame({ withMat: e.target.checked })}
                          className="h-3 w-3 accent-amber-700"
                        />
                        <span>{locale === 'fa' ? 'حاشیه سفید' : 'Mat'}</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {selectedTarget.kind === 'wall' && (
              <div className="space-y-2">
                {selectedWindowInfo && onUpdateSelectedWindow && (
                  <div className="space-y-2 rounded-xl border border-sky-300/80 bg-sky-50/90 p-2">
                    <div className="flex items-center justify-between text-[10px] font-bold text-sky-950">
                      <span>🪟 {locale === 'fa' ? 'ابعاد پنجره روی دیوار' : 'Wall Window Dimensions'}</span>
                      <span className="font-mono tabular-nums">
                        {selectedWindowInfo.widthM.toFixed(2)}×{selectedWindowInfo.heightM.toFixed(2)}m
                      </span>
                    </div>
                    <label className="block space-y-0.5 text-[10px] text-sky-900">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'عرض پنجره' : 'Width'}</span>
                        <span className="font-mono font-semibold">{selectedWindowInfo.widthM.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={Math.max(selectedWindowInfo.widthM, selectedWindowInfo.maxWidthM, 0.5)}
                        step={0.05}
                        value={selectedWindowInfo.widthM}
                        onChange={(e) => onUpdateSelectedWindow({ widthM: Number(e.target.value) })}
                        className="w-full accent-sky-600 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[10px] text-sky-900">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'ارتفاع پنجره' : 'Glass Height'}</span>
                        <span className="font-mono font-semibold">{selectedWindowInfo.heightM.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.35}
                        max={Math.max(0.4, Number((selectedWindowInfo.wallHeightM - selectedWindowInfo.sillM - 0.12).toFixed(2)))}
                        step={0.05}
                        value={selectedWindowInfo.heightM}
                        onChange={(e) => onUpdateSelectedWindow({ heightM: Number(e.target.value) })}
                        className="w-full accent-sky-600 cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[10px] text-sky-900">
                      <div className="flex justify-between">
                        <span>{locale === 'fa' ? 'ارتفاع از کف (جان‌پناه)' : 'Sill from floor'}</span>
                        <span className="font-mono font-semibold">{selectedWindowInfo.sillM.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={Math.max(0.2, Number((selectedWindowInfo.wallHeightM - selectedWindowInfo.heightM - 0.12).toFixed(2)))}
                        step={0.05}
                        value={selectedWindowInfo.sillM}
                        onChange={(e) => onUpdateSelectedWindow({ sillM: Number(e.target.value) })}
                        className="w-full accent-sky-600 cursor-pointer"
                      />
                    </label>
                    <div>
                      <div className="mb-1 text-[9.5px] font-semibold text-sky-900">
                        {locale === 'fa' ? 'رنگ قاب پنجره' : 'Frame color'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {WINDOW_FRAME_COLORS.map((fc) => (
                          <button
                            key={fc.hex}
                            type="button"
                            title={locale === 'fa' ? fc.nameFa : fc.nameEn}
                            onClick={() => onUpdateSelectedWindow({ frameColor: fc.hex })}
                            style={{ backgroundColor: fc.hex }}
                            className={`h-5 w-5 rounded-full border shadow-xs transition cursor-pointer ${
                              selectedWindowInfo.frameColor.toUpperCase() === fc.hex.toUpperCase()
                                ? 'scale-110 border-[var(--color-ink)] ring-2 ring-sky-500'
                                : 'border-black/25 hover:scale-105'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                <div>
                  <div className="mb-1 text-[10.5px] text-[var(--color-ink-muted)]">
                    {t.builder.wallMaterial}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {WALL_PRESETS.map((wp) => (
                      <button
                        key={wp.material}
                        type="button"
                        onClick={() => onChangeSelectedWallMaterial(wp.material, false)}
                        className={`flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-2 py-1 text-[10px] font-medium hover:bg-black/5 cursor-pointer ${
                          wp.material === 'brick' || wp.material === 'cement' ? 'font-semibold' : ''
                        }`}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-sm border border-black/15"
                          style={
                            wp.material === 'brick'
                              ? {
                                  backgroundColor: wp.swatch,
                                  backgroundImage:
                                    'repeating-linear-gradient(0deg, transparent 0 3px, rgba(235,225,212,0.7) 3px 4px)',
                                }
                              : wp.material === 'cement'
                                ? {
                                    backgroundColor: wp.swatch,
                                    backgroundImage:
                                      'radial-gradient(rgba(40,44,48,0.28) 0.7px, transparent 0.7px), linear-gradient(135deg, rgba(255,255,255,0.12), rgba(0,0,0,0.12))',
                                    backgroundSize: '4px 4px, 100% 100%',
                                  }
                                : { backgroundColor: wp.swatch }
                          }
                        />
                        <span className="truncate">{locale === 'fa' ? wp.nameFa : wp.nameEn}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => onChangeSelectedWallMaterial('glass', true)}
                      className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[#eef6f9] px-2 py-1 text-[10px] font-semibold text-[#234d5b] hover:bg-[#e1f0f5] cursor-pointer"
                    >
                      <span>🪟</span>
                      <span>{t.builder.framedWindowLabel}</span>
                    </button>
                  </div>
                </div>

                {/* Selected wall height presets + fine +/- */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[10.5px] text-[var(--color-ink-muted)]">
                    <span>{t.builder.wallHeightLabel}</span>
                    <span className="font-mono font-bold text-[var(--color-ink)]">
                      {(selectedWallHeightM ?? 2.92).toFixed(1)}m
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeSelectedWallHeight(
                          Math.max(0.8, Number(((selectedWallHeightM ?? 2.92) - 0.3).toFixed(2))),
                        )
                      }
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border)] bg-white hover:bg-black/5 cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <div className="grid flex-1 grid-cols-4 gap-1">
                      {WALL_HEIGHT_PRESETS.map((hp) => {
                        const active = Math.abs((selectedWallHeightM ?? 2.92) - hp.value) < 0.12;
                        return (
                          <button
                            key={hp.value}
                            type="button"
                            onClick={() => onChangeSelectedWallHeight(hp.value)}
                            className={`rounded-lg border py-1 text-[9.5px] font-semibold tabular-nums cursor-pointer ${
                              active
                                ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-white'
                                : 'border-[var(--color-border)] bg-white text-[var(--color-ink)] hover:bg-black/5'
                            }`}
                          >
                            {hp.value.toFixed(1)}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeSelectedWallHeight(
                          Math.min(6.5, Number(((selectedWallHeightM ?? 2.92) + 0.3).toFixed(2))),
                        )
                      }
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border)] bg-white hover:bg-black/5 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Selected wall base elevation (plinth footing above yard) */}
                {onChangeSelectedWallBaseElev && (
                  <div className="space-y-1.5 rounded-xl border border-amber-300/80 bg-amber-50/90 p-2">
                    <div className="flex items-center justify-between text-[10px] font-bold text-amber-950">
                      <span>🏛️ {locale === 'fa' ? 'ارتفاع پایه این دیوار' : 'Wall Base Level'}</span>
                      <span className="font-mono tabular-nums">
                        +{Math.round(selectedWallBaseElevM * 100)}cm
                        {selectedWallBaseElevM > 0.02
                          ? locale === 'fa'
                            ? ` (${Math.max(1, Math.round(selectedWallBaseElevM / 0.15))} پله)`
                            : ` (${Math.max(1, Math.round(selectedWallBaseElevM / 0.15))} st)`
                          : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { v: 0, fa: 'هم‌کف', en: '0m' },
                        { v: 0.3, fa: '۲ پله', en: '2 st' },
                        { v: 0.45, fa: '۳ پله', en: '3 st' },
                        { v: 0.6, fa: '۴ پله', en: '4 st' },
                      ].map((opt) => (
                        <button
                          key={opt.v}
                          type="button"
                          onClick={() => onChangeSelectedWallBaseElev(opt.v)}
                          className={`rounded-lg border py-1 text-[9.5px] font-semibold cursor-pointer ${
                            Math.abs(selectedWallBaseElevM - opt.v) < 0.04
                              ? 'border-amber-700 bg-amber-700 text-white'
                              : 'border-amber-300/80 bg-white text-amber-950 hover:bg-amber-100/60'
                          }`}
                        >
                          {locale === 'fa' ? opt.fa : opt.en}
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={selectedWallBaseElevM}
                      onChange={(e) => onChangeSelectedWallBaseElev(Number(e.target.value))}
                      className="w-full accent-amber-700 cursor-pointer"
                    />
                  </div>
                )}

                {/* Selected wall color swatches */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[10.5px] text-[var(--color-ink-muted)]">
                    <span>{t.builder.wallColorLabel}</span>
                    {selectedWallColor && (
                      <button
                        type="button"
                        onClick={() => onRecolorSelected('')}
                        className="text-[9.5px] font-semibold text-[var(--color-accent)] hover:underline cursor-pointer"
                      >
                        {t.builder.wallColorAuto}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {WALL_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onRecolorSelected(hex)}
                        style={{ backgroundColor: hex }}
                        className={`h-5 w-5 rounded-full border shadow-xs transition hover:scale-110 cursor-pointer ${
                          selectedWallColor === hex
                            ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                            : 'border-black/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* One-click jump to independent one-sided brick/plaster wall painting */}
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        tool: 'plaster',
                        plasterMode: 'apply',
                        plasterFinish: 'brick',
                        plasterColor: BRICK_FACE_COLORS[2].hex,
                        plasterBand: 'full',
                      })
                    }
                    className="rounded-lg border border-orange-300/80 bg-orange-50/90 px-2 py-1 text-[10px] font-bold text-orange-950 hover:bg-orange-100 cursor-pointer"
                  >
                    🧱 {locale === 'fa' ? 'رنگ آجر یک‌سمت' : '1-Side Brick'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        tool: 'plaster',
                        plasterMode: 'apply',
                        plasterFinish: 'plaster',
                        plasterColor: PLASTER_COLORS[0].hex,
                        plasterBand: 'full',
                      })
                    }
                    className="rounded-lg border border-stone-300 bg-stone-50 px-2 py-1 text-[10px] font-bold text-stone-800 hover:bg-stone-100 cursor-pointer"
                  >
                    🖌️ {locale === 'fa' ? 'گچ‌کاری یک‌سمت' : '1-Side Plaster'}
                  </button>
                </div>

                {selectedWallPlasterCount > 0 && onClearSelectedWallPlaster && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-2 py-1.5">
                    <span className="text-[10.5px] font-semibold text-amber-900">
                      {t.builder.plasterPatchCount(selectedWallPlasterCount)}
                    </span>
                    <button
                      type="button"
                      onClick={onClearSelectedWallPlaster}
                      className="rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold text-red-700 border border-red-200 hover:bg-red-50 cursor-pointer"
                    >
                      {t.builder.plasterClearWall}
                    </button>
                  </div>
                )}
              </div>
            )}

            {(selectedTarget.kind === 'furniture' || selectedTarget.kind === 'seat') && (
              <div className="space-y-1.5">
                {selectedTarget.kind === 'furniture' &&
                  (selectedFurnitureKind === 'teacher_desk' ||
                    selectedFurnitureKind === 'stone_dais' ||
                    selectedFurnitureKind === 'free_stage' ||
                    selectedFurnitureKind === 'stairs' ||
                    selectedFurnitureKind === 'tall_stairs' ||
                    selectedFurnitureKind === 'step_stairs') && (
                    <div className="rounded-lg border border-stone-300/80 bg-stone-100/80 p-1.5">
                      <div className="mb-1 text-[9.5px] font-semibold text-stone-700">
                        {selectedFurnitureKind === 'free_stage'
                          ? locale === 'fa'
                            ? '🎭 رنگ سنگ / چوب سن'
                            : 'Stage stone / wood finish'
                          : locale === 'fa'
                            ? '🪨 رنگ سنگ'
                            : 'Stone finish'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          ...STONE_COLORS,
                          ...(selectedFurnitureKind === 'free_stage' ? STAGE_WOOD_COLORS : []),
                        ].map((sc) => (
                          <button
                            key={sc.hex}
                            type="button"
                            title={locale === 'fa' ? sc.nameFa : sc.nameEn}
                            onClick={() => onRecolorSelected(sc.hex)}
                            style={{ backgroundColor: sc.hex }}
                            className="h-5 w-5 rounded-full border border-black/25 shadow-xs transition hover:scale-110 cursor-pointer"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                {selectedTarget.kind === 'furniture' &&
                  selectedFurnitureKind &&
                  isRadiatorKind(selectedFurnitureKind) && (
                    <div className="rounded-lg border border-slate-300/80 bg-slate-100/80 p-1.5">
                      <div className="mb-1 text-[9.5px] font-semibold text-slate-700">
                        ♨️ {locale === 'fa' ? 'رنگ شوفاژ' : 'Radiator finish'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {RADIATOR_COLORS.map((rc) => (
                          <button
                            key={rc.hex}
                            type="button"
                            title={locale === 'fa' ? rc.nameFa : rc.nameEn}
                            onClick={() => onRecolorSelected(rc.hex)}
                            style={{ backgroundColor: rc.hex }}
                            className="h-5 w-5 rounded-full border border-black/25 shadow-xs transition hover:scale-110 cursor-pointer"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                <div className="mb-1.5 text-[10.5px] text-[var(--color-ink-muted)]">
                  {t.builder.colorLabel}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {BUILDER_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onRecolorSelected(hex)}
                      style={{ backgroundColor: hex }}
                      className="h-5 w-5 rounded-full border border-black/20 shadow-xs transition hover:scale-110 cursor-pointer"
                    />
                  ))}
                  <label className="relative flex h-5 w-5 items-center justify-center overflow-hidden rounded-full border border-dashed border-stone-400 bg-white text-[9px] font-bold text-stone-600 hover:border-stone-700 cursor-pointer">
                    +
                    <input
                      type="color"
                      defaultValue="#3B424A"
                      onChange={(e) => onRecolorSelected(e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ROOM tool (1-drag complete classroom/room builder!) */}
        {config.tool === 'room' && (
          <div className="space-y-2.5">
            <div>
              <div className="mb-1 text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                {t.builder.roomDoorSide}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    ['south', t.builder.doorSouth],
                    ['north', t.builder.doorNorth],
                    ['east', t.builder.doorEast],
                    ['west', t.builder.doorWest],
                    ['none', t.builder.doorNone],
                  ] as const
                ).map(([side, label]) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => onChangeConfig({ roomDoorSide: side })}
                    className={`rounded-lg border py-1 text-[10px] font-semibold transition cursor-pointer ${
                      config.roomDoorSide === side
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                        : 'border-[var(--color-border)] bg-white/80 text-[var(--color-ink)] hover:bg-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl border border-[var(--color-border)] bg-white/75 p-2">
              {config.roomDoorSide !== 'none' && (
                <label className="flex items-center gap-2 text-[11px] font-medium text-[var(--color-ink)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.roomWithDoorFrame}
                    onChange={(e) => onChangeConfig({ roomWithDoorFrame: e.target.checked })}
                    className="accent-[var(--color-accent)] h-3.5 w-3.5 rounded"
                  />
                  <span>{t.builder.roomWithDoorFrame}</span>
                </label>
              )}
              <label className="flex items-center gap-2 text-[11px] font-medium text-[var(--color-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.roomWithWindows}
                  onChange={(e) => onChangeConfig({ roomWithWindows: e.target.checked })}
                  className="accent-[var(--color-accent)] h-3.5 w-3.5 rounded"
                />
                <span>{t.builder.roomWithWindows}</span>
              </label>
              <label className="flex items-center gap-2 text-[11px] font-medium text-[var(--color-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.roomWithPrivateZone}
                  onChange={(e) => onChangeConfig({ roomWithPrivateZone: e.target.checked })}
                  className="accent-[var(--color-accent)] h-3.5 w-3.5 rounded"
                />
                <span>{t.builder.roomWithPrivateZone}</span>
              </label>
              <label className="flex items-center gap-2 text-[11px] font-semibold text-emerald-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.roomAutoMerge}
                  onChange={(e) => onChangeConfig({ roomAutoMerge: e.target.checked })}
                  className="accent-emerald-600 h-3.5 w-3.5 rounded"
                />
                <span>↔ {t.builder.roomAutoMerge}</span>
              </label>
              {config.roomWithPrivateZone && (
                <input
                  type="text"
                  maxLength={28}
                  value={config.roomName}
                  onChange={(e) => onChangeConfig({ roomName: e.target.value })}
                  placeholder={locale === 'fa' ? 'مثلاً کلاس ۱۰۱، دفتر مدیر...' : 'e.g. Room 101, Library...'}
                  className="mt-1 w-full rounded-lg border border-[var(--color-border)] bg-white px-2 py-1 text-[11px] outline-none focus:border-[var(--color-accent)]"
                />
              )}
            </div>

            <div>
              <div className="mb-1 text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                {t.builder.wallMaterial}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {WALL_PRESETS.map((wp) => (
                  <button
                    key={wp.material}
                    type="button"
                    onClick={() => onChangeConfig({ wallMaterial: wp.material })}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-start text-[10.5px] transition cursor-pointer ${
                      config.wallMaterial === wp.material
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 font-semibold'
                        : 'border-[var(--color-border)] bg-white/80 hover:bg-white'
                    }`}
                  >
                    <span
                      className="h-4 w-4 shrink-0 rounded border border-black/15"
                      style={
                        wp.material === 'brick'
                          ? {
                              backgroundColor: wp.swatch,
                              backgroundImage:
                                'repeating-linear-gradient(0deg, transparent 0 3px, rgba(235,225,212,0.7) 3px 4px)',
                            }
                          : wp.material === 'cement'
                            ? {
                                backgroundColor: wp.swatch,
                                backgroundImage:
                                  'radial-gradient(rgba(40,44,48,0.28) 0.7px, transparent 0.7px), linear-gradient(135deg, rgba(255,255,255,0.12), rgba(0,0,0,0.12))',
                                backgroundSize: '4px 4px, 100% 100%',
                              }
                            : { backgroundColor: wp.swatch }
                      }
                    />
                    <span className="truncate">{locale === 'fa' ? wp.nameFa : wp.nameEn}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Wall color & height for new rooms */}
            <div className="space-y-1.5 rounded-xl border border-[var(--color-border)] bg-white/75 p-2">
              <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--color-ink-muted)]">
                <span>{t.builder.wallHeightLabel}</span>
                <span className="font-mono text-[var(--color-ink)]">{config.wallHeightM.toFixed(1)}m</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {WALL_HEIGHT_PRESETS.map((hp) => (
                  <button
                    key={hp.value}
                    type="button"
                    onClick={() => onChangeConfig({ wallHeightM: hp.value })}
                    className={`rounded-lg border py-1 text-[9.5px] font-semibold tabular-nums cursor-pointer ${
                      Math.abs(config.wallHeightM - hp.value) < 0.12
                        ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-white'
                        : 'border-[var(--color-border)] bg-white text-[var(--color-ink)]'
                    }`}
                  >
                    {locale === 'fa' ? hp.labelFa : hp.labelEn}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between pt-0.5 text-[10px] font-semibold text-[var(--color-ink-muted)]">
                <span>{t.builder.wallColorLabel}</span>
                {config.wallColor && (
                  <button
                    type="button"
                    onClick={() => onChangeConfig({ wallColor: '' })}
                    className="text-[9.5px] text-[var(--color-accent)] hover:underline cursor-pointer"
                  >
                    {t.builder.wallColorAuto}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WALL_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChangeConfig({ wallColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-4.5 w-4.5 rounded-full border transition cursor-pointer ${
                      config.wallColor === hex
                        ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                        : 'border-black/20 hover:scale-105'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between pt-1 text-[10px] font-semibold text-[var(--color-ink-muted)]">
                <span>🏛️ {locale === 'fa' ? 'ارتفاع کف از حیاط' : 'Floor Height'}</span>
                <span className="font-mono tabular-nums text-amber-800">
                  {config.floorElevM > 0.01 ? `+${Math.round(config.floorElevM * 100)}cm` : '0m'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { v: 0, fa: 'هم‌کف', en: '0m' },
                  { v: 0.3, fa: '۲ پله', en: '2 st' },
                  { v: 0.45, fa: '۳ پله', en: '3 st' },
                  { v: 0.6, fa: '۴ پله', en: '4 st' },
                ].map((opt) => (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        floorElevM: opt.v,
                        ...(opt.v >= 0.15 ? { stepStairsHeightM: opt.v } : {}),
                      })
                    }
                    className={`rounded-lg border py-1 text-[9.5px] font-semibold cursor-pointer ${
                      Math.abs(config.floorElevM - opt.v) < 0.04
                        ? 'border-amber-700 bg-amber-700 text-white'
                        : 'border-[var(--color-border)] bg-white text-[var(--color-ink)]'
                    }`}
                  >
                    {locale === 'fa' ? opt.fa : opt.en}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1 text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                {t.builder.roomFloorLabel}
              </div>
              <div className="grid max-h-36 grid-cols-2 gap-1 overflow-y-auto pe-0.5">
                {FLOOR_PRESETS.map((fp, idx) => (
                  <button
                    key={`${fp.surface}-${idx}`}
                    type="button"
                    onClick={() => onChangeConfig({ floorPresetIdx: idx })}
                    className={`flex items-center gap-1.5 rounded-lg border p-1 text-start text-[10px] transition cursor-pointer ${
                      config.floorPresetIdx === idx
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 font-semibold'
                        : 'border-[var(--color-border)] bg-white/80 hover:bg-white'
                    }`}
                  >
                    <span
                      className="h-4 w-4 shrink-0 rounded border border-black/15"
                      style={getFloorSwatchStyle(fp)}
                    />
                    <span className="truncate">{locale === 'fa' ? fp.nameFa : fp.nameEn}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* WALL tool */}
        {config.tool === 'wall' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--color-ink-muted)]">
              {t.builder.wallMaterial}
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {WALL_PRESETS.map((wp) => {
                const active = config.wallMaterial === wp.material;
                return (
                  <button
                    key={wp.material}
                    type="button"
                    onClick={() => onChangeConfig({ wallMaterial: wp.material })}
                    className={`flex items-center gap-2.5 rounded-xl border p-2 text-start transition cursor-pointer ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10'
                        : 'border-[var(--color-border)] bg-white/70 hover:bg-white'
                    }`}
                  >
                    <span
                      className="h-7 w-7 shrink-0 rounded-lg border border-black/15 shadow-inner"
                      style={
                        wp.material === 'brick'
                          ? {
                              backgroundColor: wp.swatch,
                              backgroundImage:
                                'repeating-linear-gradient(0deg, transparent 0 5px, rgba(235,225,212,0.72) 5px 6.5px), repeating-linear-gradient(90deg, transparent 0 11px, rgba(235,225,212,0.5) 11px 12.5px)',
                            }
                          : wp.material === 'cement'
                            ? {
                                backgroundColor: wp.swatch,
                                backgroundImage:
                                  'linear-gradient(to right, rgba(45,50,55,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(45,50,55,0.28) 1px, transparent 1px), radial-gradient(rgba(30,34,38,0.22) 0.8px, transparent 0.8px)',
                                backgroundSize: '14px 14px, 14px 14px, 5px 5px',
                              }
                            : { backgroundColor: wp.swatch }
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[var(--color-ink)]">
                        {locale === 'fa' ? wp.nameFa : wp.nameEn}
                      </div>
                      <div className="text-[10.5px] text-[var(--color-ink-muted)]">
                        {locale === 'fa' ? wp.descFa : wp.descEn}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            {config.wallMaterial === 'glass' && (
              <label className="flex items-center gap-2 rounded-xl border border-[var(--color-border)] bg-white/85 px-2.5 py-2 text-[11px] font-medium text-[var(--color-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.wallFramedWindow}
                  onChange={(e) => onChangeConfig({ wallFramedWindow: e.target.checked })}
                  className="accent-[var(--color-accent)] h-3.5 w-3.5 rounded"
                />
                <span>{t.builder.framedWindowLabel}</span>
              </label>
            )}
            {/* Wall height & color customization */}
            <div className="space-y-1.5 rounded-xl border border-[var(--color-border)] bg-white/80 p-2">
              <div className="flex items-center justify-between text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                <span>{t.builder.wallHeightLabel}</span>
                <span className="font-mono font-bold text-[var(--color-ink)]">
                  {config.wallHeightM.toFixed(1)}m
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onChangeConfig({
                      wallHeightM: Math.max(0.8, Number((config.wallHeightM - 0.3).toFixed(2))),
                    })
                  }
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border)] bg-white hover:bg-black/5 cursor-pointer"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <div className="grid flex-1 grid-cols-4 gap-1">
                  {WALL_HEIGHT_PRESETS.map((hp) => (
                    <button
                      key={hp.value}
                      type="button"
                      onClick={() => onChangeConfig({ wallHeightM: hp.value })}
                      className={`rounded-lg border py-1 text-[9.5px] font-semibold tabular-nums cursor-pointer ${
                        Math.abs(config.wallHeightM - hp.value) < 0.12
                          ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-white'
                          : 'border-[var(--color-border)] bg-white text-[var(--color-ink)]'
                      }`}
                    >
                      {hp.value.toFixed(1)}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeConfig({
                      wallHeightM: Math.min(6.5, Number((config.wallHeightM + 0.3).toFixed(2))),
                    })
                  }
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border)] bg-white hover:bg-black/5 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              <div className="flex items-center justify-between pt-0.5 text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                <span>{t.builder.wallColorLabel}</span>
                {config.wallColor && (
                  <button
                    type="button"
                    onClick={() => onChangeConfig({ wallColor: '' })}
                    className="text-[10px] text-[var(--color-accent)] hover:underline cursor-pointer"
                  >
                    {t.builder.wallColorAuto}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WALL_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChangeConfig({ wallColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-5 w-5 rounded-full border transition cursor-pointer ${
                      config.wallColor === hex
                        ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                        : 'border-black/20 hover:scale-105'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl border border-[var(--color-border)] bg-white/75 p-2">
              <label className="flex items-center gap-2 text-[11px] font-medium text-[var(--color-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.wallAngleSnap}
                  onChange={(e) => onChangeConfig({ wallAngleSnap: e.target.checked })}
                  className="accent-[var(--color-accent)] h-3.5 w-3.5 rounded"
                />
                <span>{t.builder.wallAngleSnapLabel}</span>
              </label>
              <label className="flex items-center gap-2 text-[11px] font-medium text-[var(--color-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.wallChain}
                  onChange={(e) => onChangeConfig({ wallChain: e.target.checked })}
                  className="accent-[var(--color-accent)] h-3.5 w-3.5 rounded"
                />
                <span>{t.builder.wallChainLabel}</span>
              </label>
            </div>

            {/* Wall base elevation (new walls + level all existing walls uniformly) */}
            <div className="space-y-1.5 rounded-xl border border-amber-300/80 bg-amber-50/85 p-2">
              <div className="flex items-center justify-between text-[10px] font-bold text-amber-950">
                <span>🏛️ {locale === 'fa' ? 'ارتفاع پایه دیوار جدید' : 'New Wall Base Level'}</span>
                <span className="font-mono tabular-nums">
                  {config.floorElevM > 0.01 ? `+${Math.round(config.floorElevM * 100)}cm` : '0m'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { v: 0, fa: 'هم‌کف', en: '0m' },
                  { v: 0.3, fa: '۲ پله', en: '2 st' },
                  { v: 0.45, fa: '۳ پله', en: '3 st' },
                  { v: 0.6, fa: '۴ پله', en: '4 st' },
                ].map((opt) => (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        floorElevM: opt.v,
                        ...(opt.v >= 0.15 ? { stepStairsHeightM: opt.v } : {}),
                      })
                    }
                    className={`rounded-lg border py-1 text-[9.5px] font-semibold cursor-pointer ${
                      Math.abs(config.floorElevM - opt.v) < 0.04
                        ? 'border-amber-700 bg-amber-700 text-white'
                        : 'border-amber-300/80 bg-white text-amber-950 hover:bg-amber-100/70'
                    }`}
                  >
                    {locale === 'fa' ? opt.fa : opt.en}
                  </button>
                ))}
              </div>
              {onRaiseAllWalls && mapStats.walls > 0 && (
                <div className="space-y-1 border-t border-amber-300/60 pt-1.5">
                  <div className="text-[9.5px] font-bold text-amber-950">
                    🧱{' '}
                    {locale === 'fa'
                      ? `هم‌سطح کردن همه دیوارها (${mapStats.walls})`
                      : `Level All Walls (${mapStats.walls})`}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { v: 0, fa: '0m', en: '0m' },
                      { v: 0.3, fa: '۲ پله', en: '2 st' },
                      { v: 0.45, fa: '۳ پله', en: '3 st' },
                      { v: 0.6, fa: '۴ پله', en: '4 st' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => onRaiseAllWalls(opt.v)}
                        className="rounded-lg border border-amber-400/80 bg-white py-1 text-[9.5px] font-semibold text-amber-950 transition hover:bg-amber-200/70 cursor-pointer"
                      >
                        {locale === 'fa' ? opt.fa : opt.en}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* PLASTER tool — Partial & one-sided wall plastering / scraping */}
        {config.tool === 'plaster' && (
          <div className="space-y-2.5 rounded-xl border border-stone-200 bg-white/80 p-2.5">
            {/* Apply vs Scrape toggle */}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => onChangeConfig({ plasterMode: 'apply' })}
                className={`rounded-lg py-1.5 text-[11px] font-bold transition cursor-pointer ${
                  config.plasterMode === 'apply'
                    ? 'bg-[var(--color-ink)] text-white shadow-xs'
                    : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                {t.builder.plasterModeApply}
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ plasterMode: 'scrape' })}
                className={`rounded-lg py-1.5 text-[11px] font-bold transition cursor-pointer ${
                  config.plasterMode === 'scrape'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-[var(--color-ink-muted)] hover:text-red-700'
                }`}
              >
                {t.builder.plasterModeScrape}
              </button>
            </div>

            {/* Vertical coverage band */}
            <div>
              <div className="mb-1 text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                {t.builder.plasterBandLabel}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ['full', t.builder.plasterBandFull],
                    ['lower', t.builder.plasterBandLower],
                    ['upper', t.builder.plasterBandUpper],
                    ['custom', t.builder.plasterBandCustom],
                  ] as const
                ).map(([bandId, label]) => {
                  const active = config.plasterBand === bandId;
                  return (
                    <button
                      key={bandId}
                      type="button"
                      onClick={() => onChangeConfig({ plasterBand: bandId })}
                      className={`rounded-lg border px-2 py-1.5 text-[10.5px] font-semibold transition cursor-pointer ${
                        active
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                          : 'border-[var(--color-border)] bg-white text-[var(--color-ink-muted)] hover:bg-black/5'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Surface finish toggle (Plaster vs One-Sided Independent Brick Color!) + color swatches */}
            {config.plasterMode === 'apply' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/5 p-1">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        plasterFinish: 'plaster',
                        ...(BRICK_FACE_COLORS.some(
                          (c) => c.hex.toUpperCase() === config.plasterColor.toUpperCase(),
                        )
                          ? { plasterColor: PLASTER_COLORS[0].hex }
                          : {}),
                      })
                    }
                    className={`rounded-lg py-1.5 text-[10.5px] font-bold transition cursor-pointer ${
                      config.plasterFinish !== 'brick'
                        ? 'bg-white text-[var(--color-ink)] shadow-xs'
                        : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    🖌️ {locale === 'fa' ? 'گچ‌کاری' : 'Plaster'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        plasterFinish: 'brick',
                        ...(PLASTER_COLORS.some(
                          (c) => c.hex.toUpperCase() === config.plasterColor.toUpperCase(),
                        )
                          ? { plasterColor: BRICK_FACE_COLORS[2].hex }
                          : {}),
                      })
                    }
                    className={`rounded-lg py-1.5 text-[10.5px] font-bold transition cursor-pointer ${
                      config.plasterFinish === 'brick'
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    🧱 {locale === 'fa' ? 'آجر یک‌سمت' : 'Brick Face'}
                  </button>
                </div>

                {config.plasterFinish === 'brick' && (
                  <p className="rounded-lg bg-orange-50 px-2 py-1 text-[10px] leading-relaxed text-orange-950">
                    {locale === 'fa'
                      ? 'روی هر سمت دیوار که بکشید یا کلیک کنید فقط همان سمت دیوار با این رنگ آجر می‌شود! سمت دیگر رنگ خودش را نگه می‌دارد.'
                      : 'Drag or click either wall face to color only that side with brick! The opposite face stays independent.'}
                  </p>
                )}

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
                    <span>
                      {config.plasterFinish === 'brick'
                        ? locale === 'fa'
                          ? 'رنگ آجر این سمت دیوار'
                          : 'Wall-face brick color'
                        : t.builder.plasterColorLabel}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--color-ink)]">
                      {(
                        (config.plasterFinish === 'brick' ? BRICK_FACE_COLORS : PLASTER_COLORS).find(
                          (c) => c.hex.toUpperCase() === config.plasterColor.toUpperCase(),
                        )?.[locale === 'fa' ? 'nameFa' : 'nameEn'] ?? config.plasterColor
                      )}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(config.plasterFinish === 'brick' ? BRICK_FACE_COLORS : PLASTER_COLORS).map(
                      (preset) => {
                        const active =
                          preset.hex.toUpperCase() === config.plasterColor.toUpperCase();
                        return (
                          <button
                            key={preset.hex}
                            type="button"
                            title={locale === 'fa' ? preset.nameFa : preset.nameEn}
                            onClick={() => onChangeConfig({ plasterColor: preset.hex })}
                            style={{ backgroundColor: preset.hex }}
                            className={`h-6 w-6 rounded-full border shadow-xs transition cursor-pointer ${
                              active
                                ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                                : 'border-black/20 hover:scale-105'
                            }`}
                          />
                        );
                      },
                    )}
                    <label
                      title={t.builder.plasterColorLabel}
                      className="relative flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border border-dashed border-stone-400 bg-white text-[10px] font-bold text-stone-600 hover:border-stone-700 cursor-pointer"
                    >
                      +
                      <input
                        type="color"
                        value={config.plasterColor}
                        onChange={(e) => onChangeConfig({ plasterColor: e.target.value })}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            <p className="rounded-lg bg-stone-100/90 px-2 py-1.5 text-[10px] leading-relaxed text-[var(--color-ink-muted)]">
              {t.builder.plasterFillFullHint}
            </p>
          </div>
        )}

        {/* ERASE tool — Layer filter pills */}
        {config.tool === 'erase' && (
          <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/75 p-2.5">
            <div className="text-[10.5px] font-semibold text-red-900">
              {t.builder.eraseFilterLabel}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['all', t.builder.eraseAll],
                  ['wall', t.builder.toolWall],
                  ['furniture', t.builder.toolFurniture],
                  ['seat', t.builder.toolSeat],
                  ['floor', t.builder.toolFloor],
                  ['zone', t.builder.toolZone],
                ] as const
              ).map(([fId, label]) => {
                const active = config.eraseFilter === fId;
                return (
                  <button
                    key={fId}
                    type="button"
                    onClick={() => onChangeConfig({ eraseFilter: fId })}
                    className={`rounded-lg border py-1.5 text-[10.5px] font-semibold transition cursor-pointer ${
                      active
                        ? 'border-red-600 bg-red-600 text-white shadow-xs'
                        : 'border-red-200/80 bg-white/90 text-red-950 hover:bg-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* FURNITURE tool */}
        {config.tool === 'furniture' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/5 p-1">
              {(
                [
                  ['arch', t.builder.catArch],
                  ['school', t.builder.catSchool],
                  ['pantry', t.builder.catPantry],
                  ['seating', t.builder.catSeating],
                  ['tables', t.builder.catTables],
                  ['nature', t.builder.catNature],
                  ['decor', t.builder.catDecor],
                  ['vehicles', locale === 'fa' ? '🚗 خودرو' : '🚗 Cars'],
                ] as const
              ).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFurnCat(cat)}
                  className={`rounded-lg py-1 text-[10px] font-semibold transition cursor-pointer ${
                    furnCat === cat
                      ? 'bg-white text-[var(--color-ink)] shadow-xs'
                      : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {furnCat === 'school' && (
              <label className="flex items-center gap-2 rounded-xl border border-[var(--color-border)] bg-white/80 px-2.5 py-1.5 text-[11px] font-medium text-[var(--color-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.autoSeats}
                  onChange={(e) => onChangeConfig({ autoSeats: e.target.checked })}
                  className="accent-[var(--color-accent)] h-3.5 w-3.5 rounded"
                />
                <span>{t.builder.autoSeatsLabel}</span>
              </label>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {filteredFurniture.map((preset) => {
                const active = config.furnitureKind === preset.kind;
                return (
                  <button
                    key={preset.kind}
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        furnitureKind: preset.kind,
                        color: preset.defaultColor,
                        ...(preset.kind === 'pillar' ? { pillarHeightM: schoolWallHeightM } : {}),
                      })
                    }
                    className={`flex items-center gap-2 rounded-xl border px-2 py-2 text-start transition cursor-pointer ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 font-semibold text-[var(--color-ink)]'
                        : 'border-[var(--color-border)] bg-white/75 text-[var(--color-ink)] hover:bg-white'
                    }`}
                  >
                    <span className="text-base leading-none">{preset.icon}</span>
                    <span className="truncate text-[10.5px]">
                      {locale === 'fa' ? preset.nameFa : preset.nameEn}
                    </span>
                  </button>
                );
              })}
            </div>

            {isDrivableCarKind(config.furnitureKind) && (() => {
              const carSpec = CAR_SPECS[config.furnitureKind];
              const carTitle = locale === 'fa' ? carSpec.shortFa : carSpec.shortEn;
              const speedTag = Math.round((carSpec.maxFwdMps / 16.2) * 100);
              const steerTag = Math.round((carSpec.maxSteer / 0.56) * 100);
              return (
                <div className="space-y-2">
                  <div className="rounded-xl border border-amber-300/60 bg-amber-50/90 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-amber-950">
                    {locale === 'fa'
                      ? `${carSpec.icon} ${carTitle} قابل رانندگی و دریفت! پس از قرار دادن و خروج از حالت ساخت، رویش کلیک کنید یا با E سوار شوید. (WASD رانندگی · Space ترمز دستی/دریفت)`
                      : `${carSpec.icon} Drivable ${carTitle}! Exit Build Mode and click the car or press E to drive. (WASD steer · Space handbrake drift)`}
                    <div className="mt-1 flex flex-wrap gap-2 text-[9.5px] font-semibold text-amber-900/85">
                      <span>
                        {locale === 'fa' ? `سرعت: ${speedTag}%` : `Speed: ${speedTag}%`}
                      </span>
                      <span>·</span>
                      <span>
                        {locale === 'fa' ? `فرمان‌پذیری: ${steerTag}%` : `Handling: ${steerTag}%`}
                      </span>
                      <span>·</span>
                      <span dir="ltr">
                        {carSpec.lengthM.toFixed(2)}×{carSpec.widthM.toFixed(2)}m
                      </span>
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--color-border)] bg-white/80 p-2">
                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-[var(--color-ink-muted)]">
                      <span>
                        {locale === 'fa' ? `رنگ بدنه ${carTitle}` : `${carTitle} paint presets`}
                      </span>
                      <span className="text-[var(--color-ink)]" dir="ltr">
                        {config.color.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {carSpec.colorPresets.map((pc) => (
                        <button
                          key={pc.hex}
                          type="button"
                          title={locale === 'fa' ? pc.fa : pc.en}
                          onClick={() => onChangeConfig({ color: pc.hex })}
                          className={`h-6 w-6 rounded-full border-2 transition cursor-pointer ${
                            config.color.toUpperCase() === pc.hex.toUpperCase()
                              ? 'scale-110 border-[var(--color-ink)] shadow-sm'
                              : 'border-black/15 hover:scale-105'
                          }`}
                          style={{ backgroundColor: pc.hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {isDoorKind(config.furnitureKind) && (
              <div className="space-y-2">
                <div className="rounded-xl border border-[#4a7c59]/30 bg-[#4a7c59]/10 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-[#2d5239]">
                  🚪 {t.builder.doorAutoCutTip}
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-white/80 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-[var(--color-ink-muted)]">
                    <span>{locale === 'fa' ? 'رنگ آماده در' : 'Door color presets'}</span>
                    <span className="text-[var(--color-ink)]">
                      {DOOR_COLORS.find((c) => c.hex.toUpperCase() === config.color.toUpperCase())?.[
                        locale === 'fa' ? 'nameFa' : 'nameEn'
                      ] ?? config.color}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {DOOR_COLORS.map((dc) => (
                      <button
                        key={dc.hex}
                        type="button"
                        title={locale === 'fa' ? dc.nameFa : dc.nameEn}
                        onClick={() => onChangeConfig({ color: dc.hex })}
                        style={{ backgroundColor: dc.hex }}
                        className={`h-6 w-6 rounded-full border shadow-xs transition cursor-pointer ${
                          config.color.toUpperCase() === dc.hex.toUpperCase()
                            ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                            : 'border-black/20 hover:scale-105'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {(config.furnitureKind === 'stairs' ||
              config.furnitureKind === 'tall_stairs' ||
              config.furnitureKind === 'step_stairs' ||
              config.furnitureKind === 'platform' ||
              isDaisOrStageKind(config.furnitureKind) ||
              config.furnitureKind === 'teacher_desk') && (
              <div className="rounded-xl border border-stone-300/80 bg-stone-100/80 p-2">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-stone-700">
                  <span>
                    {config.furnitureKind === 'free_stage'
                      ? locale === 'fa'
                        ? 'جنس رویه سن (سنگ / چوب)'
                        : 'Stage finish (stone / wood)'
                      : config.furnitureKind === 'stone_dais'
                        ? locale === 'fa'
                          ? 'نوع سنگ نیم‌سن'
                          : 'Stone dais finish'
                        : config.furnitureKind === 'platform'
                          ? locale === 'fa'
                            ? 'نوع سنگ پاگرد پیچش'
                            : 'Turning landing stone'
                          : config.furnitureKind === 'teacher_desk'
                            ? locale === 'fa'
                              ? 'نوع سنگ میز معلم نیم‌گرد'
                              : 'Stone desk finish'
                            : locale === 'fa'
                              ? 'نوع سنگ پله'
                              : 'Stone stair finish'}
                  </span>
                  <span className="text-stone-900">
                    {[...STONE_COLORS, ...STAGE_WOOD_COLORS].find(
                      (c) => c.hex.toUpperCase() === config.color.toUpperCase(),
                    )?.[locale === 'fa' ? 'nameFa' : 'nameEn'] ?? config.color}
                  </span>
                </div>
                {isDaisOrStageKind(config.furnitureKind) && (() => {
                  const isFreeStage = config.furnitureKind === 'free_stage';
                  const curH = isFreeStage ? config.stageHeightM : config.daisHeightM;
                  const setH = (v: number) =>
                    onChangeConfig(
                      isFreeStage
                        ? { stageHeightM: v, ...(v >= 0.15 ? { stepStairsHeightM: v } : {}) }
                        : { daisHeightM: v },
                    );
                  return (
                    <div className="mb-2 space-y-1.5 rounded-lg border border-amber-300/80 bg-amber-50/90 p-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold text-amber-950">
                        <span>
                          {isFreeStage ? '🎭' : '🪨'}{' '}
                          {locale === 'fa' ? 'ارتفاع سن (تعداد پله)' : 'Stage Height (Steps)'}
                        </span>
                        <span className="font-mono tabular-nums">
                          +{Math.round(curH * 100)}cm ({Math.max(1, Math.round(curH / 0.15))}{' '}
                          {locale === 'fa' ? 'پله' : 'st'})
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {STAGE_HEIGHT_PRESETS.map((sp) => (
                          <button
                            key={sp.value}
                            type="button"
                            onClick={() => setH(sp.value)}
                            className={`rounded-md border px-1 py-1 text-[9.5px] font-semibold cursor-pointer ${
                              Math.abs(curH - sp.value) < 0.03
                                ? 'border-amber-700 bg-amber-700 text-white'
                                : 'border-amber-300/80 bg-white text-amber-950 hover:bg-amber-100/70'
                            }`}
                          >
                            {locale === 'fa' ? sp.labelFa : sp.labelEn}
                          </button>
                        ))}
                      </div>
                      {buildingCurrentElevM > 0.05 && (
                        <button
                          type="button"
                          onClick={() => setH(buildingCurrentElevM)}
                          className="w-full rounded-md border border-teal-400/80 bg-teal-50 py-1 text-[9.5px] font-semibold text-teal-900 transition hover:bg-teal-100 cursor-pointer"
                        >
                          🏫{' '}
                          {locale === 'fa'
                            ? `هم‌ارتفاع کف ساختمان (+${Math.round(buildingCurrentElevM * 100)}cm)`
                            : `Match Building Height (+${Math.round(buildingCurrentElevM * 100)}cm)`}
                        </button>
                      )}
                      <input
                        type="range"
                        min={0.1}
                        max={1.5}
                        step={0.01}
                        value={curH}
                        onChange={(e) => setH(Number(e.target.value))}
                        className="w-full accent-amber-700 cursor-pointer"
                      />
                      <p className="rounded-md bg-white/80 px-1.5 py-1 text-[9.5px] leading-relaxed text-stone-700">
                        {locale === 'fa'
                          ? '🖱️ روی زمین کلیک کن و بکش تا سن دقیقاً به اندازه دلخواه ساخته شود! بعد از ساخت هم می‌توانی ۴ گوشه‌اش را بکشی یا کنارش پله سنگی بگذاری (ارتفاع پله خودکار هماهنگ می‌شود).'
                          : '🖱️ Click & drag on the floor to draw any exact width × depth! Resize by dragging any of its 4 corners or place stone steps beside it (auto-matches height).'}
                      </p>
                    </div>
                  );
                })()}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ...STONE_COLORS,
                    ...(config.furnitureKind === 'free_stage' ? STAGE_WOOD_COLORS : []),
                  ].map((sc) => (
                    <button
                      key={sc.hex}
                      type="button"
                      title={locale === 'fa' ? sc.nameFa : sc.nameEn}
                      onClick={() => onChangeConfig({ color: sc.hex })}
                      style={{ backgroundColor: sc.hex }}
                      className={`h-6 w-6 rounded-full border shadow-xs transition cursor-pointer ${
                        config.color.toUpperCase() === sc.hex.toUpperCase()
                          ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                          : 'border-black/25 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {config.furnitureKind === 'pillar' && (
              <div className="space-y-2 rounded-xl border border-orange-300/90 bg-orange-50/90 p-2">
                <div className="flex items-center justify-between text-[10px] font-bold text-orange-950">
                  <span>🧱 {locale === 'fa' ? 'ارتفاع و رنگ ستون آجری باریک' : 'Slim Brick Pillar Height & Tone'}</span>
                  <span className="font-mono tabular-nums">{config.pillarHeightM.toFixed(2)}m</span>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeConfig({ pillarHeightM: schoolWallHeightM })}
                  className="flex w-full items-center justify-center gap-1 rounded-lg border border-orange-500/80 bg-orange-600 py-1 text-[10px] font-bold text-white shadow-xs transition hover:bg-orange-700 cursor-pointer"
                >
                  📏{' '}
                  {locale === 'fa'
                    ? `هم‌ارتفاع دیوارهای مدرسه (${schoolWallHeightM.toFixed(2)}m)`
                    : `Match School Walls (${schoolWallHeightM.toFixed(2)}m)`}
                </button>
                <div className="grid grid-cols-2 gap-1">
                  {WALL_HEIGHT_PRESETS.map((hp) => (
                    <button
                      key={`new-pil-${hp.value}`}
                      type="button"
                      onClick={() => onChangeConfig({ pillarHeightM: hp.value })}
                      className={`rounded-lg border py-1 text-[9.5px] font-semibold transition cursor-pointer ${
                        Math.abs(config.pillarHeightM - hp.value) < 0.05
                          ? 'border-orange-700 bg-orange-700 text-white'
                          : 'border-orange-300/80 bg-white text-orange-950 hover:bg-orange-100/70'
                      }`}
                    >
                      {locale === 'fa' ? hp.labelFa : hp.labelEn}
                    </button>
                  ))}
                </div>
                <label className="block space-y-0.5 text-[10px] text-orange-950">
                  <div className="flex justify-between">
                    <span>{locale === 'fa' ? 'تنظیم دستی ارتفاع' : 'Custom height'}</span>
                    <span className="font-mono font-semibold">{config.pillarHeightM.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={6.5}
                    step={0.05}
                    value={config.pillarHeightM}
                    onChange={(e) => onChangeConfig({ pillarHeightM: Number(e.target.value) })}
                    className="w-full accent-orange-700 cursor-pointer"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                    {BRICK_FACE_COLORS.map((bc) => (
                    <button
                      key={`pil-brick-${bc.hex}`}
                      type="button"
                      title={locale === 'fa' ? bc.nameFa : bc.nameEn}
                      onClick={() => onChangeConfig({ color: bc.hex })}
                      style={{ backgroundColor: bc.hex }}
                      className={`h-6 w-6 rounded-full border shadow-xs transition cursor-pointer ${
                        (config.color || '#B46248').toUpperCase() === bc.hex.toUpperCase()
                          ? 'scale-110 border-[var(--color-ink)] ring-2 ring-orange-600'
                          : 'border-black/25 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {config.furnitureKind === 'brick_balcony' && (() => {
              const curOpen = getBalconyOpenSide(config.rotationRad);
              return (
                <div className="space-y-2 rounded-xl border border-orange-300/90 bg-orange-50/90 p-2.5">
                  <div className="flex items-center justify-between text-[10.5px] font-bold text-orange-950">
                    <span>🧱 {locale === 'fa' ? 'بالکن آجری آزاد (بکشید!)' : 'Free-Size Brick Balcony'}</span>
                    <span className="font-mono tabular-nums">{Math.round(config.balconyHeightM * 100)}cm</span>
                  </div>
                  <div className="text-[9.5px] leading-relaxed text-orange-900/85">
                    {locale === 'fa'
                      ? 'کلیک و درگ کنید تا به هر ابعادی (حتی بیرون‌زده روی هوا) ساخته شود. بعداً هم ۴ گوشه‌اش قابل تغییر سایز است.'
                      : 'Click & drag to draw any size freely (even cantilevered over open air). Resize anytime from 4 corners.'}
                  </div>
                  <div>
                    <div className="mb-1 text-[9.5px] font-semibold text-orange-950">
                      {locale === 'fa' ? 'سمت باز (نوار سبز · کلید R):' : 'Open side (green bar · R key):'}
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          ['north', 0, 'شمال', 'N'],
                          ['south', Math.PI, 'جنوب', 'S'],
                          ['east', Math.PI / 2, 'شرق', 'E'],
                          ['west', (3 * Math.PI) / 2, 'غرب', 'W'],
                        ] as const
                      ).map(([side, rad, fa, en]) => (
                        <button
                          key={`cfg-bal-${side}`}
                          type="button"
                          onClick={() => onChangeConfig({ rotationRad: rad })}
                          className={`rounded-lg border px-1 py-1 text-[9.5px] font-semibold cursor-pointer ${
                            curOpen === side
                              ? 'border-emerald-700 bg-emerald-700 text-white'
                              : 'border-orange-300/80 bg-white text-orange-950 hover:bg-orange-100/70'
                          }`}
                        >
                          {locale === 'fa' ? fa : en}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="grid grid-cols-5 gap-1">
                      {BALCONY_PARAPET_PRESETS.map((bp) => (
                        <button
                          key={`cfg-bh-${bp.value}`}
                          type="button"
                          onClick={() => onChangeConfig({ balconyHeightM: bp.value })}
                          className={`rounded border px-0.5 py-0.5 text-[9px] font-semibold cursor-pointer ${
                            Math.abs(config.balconyHeightM - bp.value) < 0.04
                              ? 'border-orange-700 bg-orange-700 text-white'
                              : 'border-orange-300/80 bg-white text-orange-950 hover:bg-orange-100/70'
                          }`}
                        >
                          {Math.round(bp.value * 100)}
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={2.2}
                      step={0.05}
                      value={config.balconyHeightM}
                      onChange={(e) => onChangeConfig({ balconyHeightM: Number(e.target.value) })}
                      className="w-full accent-orange-700 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-semibold text-orange-950">
                      {locale === 'fa' ? 'رنگ آجر:' : 'Brick color:'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {BRICK_FACE_COLORS.map((bc) => (
                        <button
                          key={`cfg-bal-b-${bc.hex}`}
                          type="button"
                          title={locale === 'fa' ? bc.nameFa : bc.nameEn}
                          onClick={() => onChangeConfig({ color: bc.hex })}
                          style={{ backgroundColor: bc.hex }}
                          className={`h-5 w-5 rounded-full border shadow-xs transition cursor-pointer ${
                            (config.color || '#A84E3A').toUpperCase() === bc.hex.toUpperCase()
                              ? 'scale-110 border-[var(--color-ink)] ring-2 ring-orange-600'
                              : 'border-black/25 hover:scale-105'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-semibold text-orange-950">
                      {locale === 'fa' ? 'رنگ کف تایل (یک‌رنگ):' : 'Floor tile (uniform):'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {BALCONY_FLOOR_COLORS.map((fc) => (
                        <button
                          key={`cfg-bal-f-${fc.hex}`}
                          type="button"
                          title={locale === 'fa' ? fc.nameFa : fc.nameEn}
                          onClick={() => onChangeConfig({ balconyFloorColor: fc.hex })}
                          style={{ backgroundColor: fc.hex }}
                          className={`h-5 w-5 rounded-md border shadow-xs transition cursor-pointer ${
                            config.balconyFloorColor.toUpperCase() === fc.hex.toUpperCase()
                              ? 'scale-110 border-[var(--color-ink)] ring-2 ring-slate-700'
                              : 'border-black/25 hover:scale-105'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {isRadiatorKind(config.furnitureKind) && (
              <div className="space-y-2 rounded-xl border border-slate-300/80 bg-slate-100/80 p-2">
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                  <span>♨️ {locale === 'fa' ? 'سایز شوفاژ' : 'Radiator size'}</span>
                  <span className="text-slate-900">
                    {RADIATOR_COLORS.find((c) => c.hex.toUpperCase() === config.color.toUpperCase())?.[
                      locale === 'fa' ? 'nameFa' : 'nameEn'
                    ] ?? config.color}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['radiator_sm', locale === 'fa' ? 'کوچک (۶ پره)' : 'Small'],
                      ['radiator_md', locale === 'fa' ? 'متوسط (۱۲ پره)' : 'Medium'],
                      ['radiator_lg', locale === 'fa' ? 'بزرگ (۲۰ پره)' : 'Large'],
                    ] as const
                  ).map(([rk, lbl]) => (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => onChangeConfig({ furnitureKind: rk })}
                      className={`rounded-lg border px-1.5 py-1 text-[9.5px] font-bold transition cursor-pointer ${
                        config.furnitureKind === rk
                          ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <p className="rounded-lg bg-white/80 px-2 py-1 text-[10px] leading-relaxed text-slate-700">
                  {locale === 'fa'
                    ? '🧲 نزدیک دیوار یا زیر پنجره ببر تا خودکار به همان سمت دیوار بچسبد (ارتفاع ۷۰cm · فیت زیر پنجره).'
                    : '🧲 Move near any wall or under a window to auto-snap flush to that side (70cm tall · fits below sills).'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {RADIATOR_COLORS.map((rc) => (
                    <button
                      key={rc.hex}
                      type="button"
                      title={locale === 'fa' ? rc.nameFa : rc.nameEn}
                      onClick={() => onChangeConfig({ color: rc.hex })}
                      style={{ backgroundColor: rc.hex }}
                      className={`h-6 w-6 rounded-full border shadow-xs transition cursor-pointer ${
                        config.color.toUpperCase() === rc.hex.toUpperCase()
                          ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                          : 'border-black/25 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {config.furnitureKind === 'free_whiteboard' && (
              <div className="space-y-2 rounded-xl border border-sky-300/80 bg-sky-50/85 p-2">
                <p className="rounded-lg bg-white/85 px-2 py-1 text-[10px] leading-relaxed text-sky-950">
                  {locale === 'fa'
                    ? '🖱️ روی دیوار کلیک کن و بکش! افقی = عرض دلخواه · مورب روی دیوار = عرض و ارتفاع همزمان! در فضای آزاد هم می‌توانی بکشی.'
                    : '🖱️ Click & drag on a wall (horizontal = width, diagonal = width × height!), or drag freely anywhere on the floor.'}
                </p>
                <label className="block space-y-0.5 text-[10px] text-sky-950">
                  <div className="flex justify-between font-semibold">
                    <span>{locale === 'fa' ? 'ارتفاع پیش‌فرض تخته' : 'Default board height'}</span>
                    <span className="font-mono">{config.boardHeightM.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.6}
                    step={0.05}
                    value={config.boardHeightM}
                    onChange={(e) => onChangeConfig({ boardHeightM: Number(e.target.value) })}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </label>
                <label className="block space-y-0.5 text-[10px] text-sky-950">
                  <div className="flex justify-between font-semibold">
                    <span>{locale === 'fa' ? 'فاصله از کف' : 'Height from floor'}</span>
                    <span className="font-mono">{config.boardMountY.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={2.2}
                    step={0.05}
                    value={config.boardMountY}
                    onChange={(e) => onChangeConfig({ boardMountY: Number(e.target.value) })}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WHITEBOARD_COLORS.map((wc) => (
                    <button
                      key={wc.hex}
                      type="button"
                      title={locale === 'fa' ? wc.nameFa : wc.nameEn}
                      onClick={() => onChangeConfig({ color: wc.hex })}
                      style={{ backgroundColor: wc.hex }}
                      className={`h-6 w-6 rounded-full border shadow-xs transition cursor-pointer ${
                        config.color.toUpperCase() === wc.hex.toUpperCase()
                          ? 'scale-110 border-[var(--color-ink)] ring-2 ring-sky-500'
                          : 'border-black/25 hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {config.furnitureKind === 'wall_speaker' && (
              <div className="rounded-xl border border-emerald-300/90 bg-emerald-50/90 p-2 text-stone-900">
                <p className="rounded-lg bg-white/90 px-2 py-1 text-[10px] leading-relaxed text-emerald-950">
                  {locale === 'fa'
                    ? '🔊 روی هر دیوار ۳بعدی (حیاط، راهرو یا کلاس) و در هر ارتفاعی که می‌خواهی کلیک کن تا بلندگو دیواری با پایه و شیب رو به پایین نصب شود و خودکار به لپ‌تاپ پخش وصل گردد!'
                    : '🔊 Click any 3D wall face (yard, hall, or classroom) at your desired height to mount the tilted wall PA speaker — auto-linked to any Media Laptop!'}
                </p>
              </div>
            )}

            {config.furnitureKind === 'photo_frame' && (
              <div className="space-y-2 rounded-xl border border-amber-300/90 bg-amber-50/90 p-2 text-stone-900">
                <p className="rounded-lg bg-white/90 px-2 py-1 text-[10px] leading-relaxed text-amber-950">
                  {locale === 'fa'
                    ? '🖼️ عکست را انتخاب کن و روی هر دیوار ۳بعدی کلیک کن تا دقیقاً همان‌جا قاب بخورد و نصب شود! (بعداً با ابزار انتخاب هم قابل تعویض و تغییر اندازه است.)'
                    : '🖼️ Pick your photo, then click any 3D wall face to hang it flush right there! (Replace or resize anytime with Select.)'}
                </p>

                <input
                  ref={photoFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleUploadConfigPhoto(f);
                  }}
                />

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setPhotoDragOver(true);
                  }}
                  onDragLeave={() => setPhotoDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setPhotoDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    void handleUploadConfigPhoto(f);
                  }}
                  onClick={() => !photoBusy && photoFileInputRef.current?.click()}
                  className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed p-2 text-center transition ${
                    photoDragOver
                      ? 'border-amber-600 bg-amber-100/80'
                      : 'border-amber-400/80 bg-white/85 hover:border-amber-600 hover:bg-white'
                  }`}
                >
                  {config.photoImageUrl ? (
                    <>
                      <div
                        className="relative max-h-28 max-w-full overflow-hidden rounded-xs shadow-md"
                        style={{
                          border: `6px solid ${config.photoFrameColor}`,
                          backgroundColor: config.photoWithMat ? PHOTO_MAT_DEFAULT : '#25211D',
                          padding: config.photoWithMat ? '5px' : '0px',
                        }}
                      >
                        <img
                          src={config.photoImageUrl}
                          alt=""
                          className="block max-h-20 max-w-[200px] object-cover"
                          style={{ aspectRatio: `${config.photoWidthM} / ${config.photoHeightM}` }}
                        />
                      </div>
                      <div className="flex w-full items-center justify-between gap-1 px-1 text-[9.5px]">
                        <span className="font-semibold text-amber-900">
                          {photoBusy
                            ? locale === 'fa'
                              ? 'در حال فشرده‌سازی...'
                              : 'Compressing...'
                            : locale === 'fa'
                              ? `آماده نصب${photoSizeKB ? ` (${photoSizeKB} KB)` : ''}`
                              : `Ready to hang${photoSizeKB ? ` (${photoSizeKB} KB)` : ''}`}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPhotoSizeKB(null);
                            onChangeConfig({ photoImageUrl: '', photoAspect: null });
                          }}
                          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          <span>{locale === 'fa' ? 'حذف' : 'Clear'}</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="py-1.5">
                      <div className="mx-auto mb-1 flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-800">
                        <Upload className="h-4 w-4" />
                      </div>
                      <div className="text-[10.5px] font-bold text-amber-950">
                        {photoBusy
                          ? locale === 'fa'
                            ? 'در حال بهینه‌سازی عکس...'
                            : 'Optimizing photo...'
                          : locale === 'fa'
                            ? 'انتخاب عکس از دستگاه (یا بکش اینجا)'
                            : 'Choose photo from device (or drop)'}
                      </div>
                      <div className="text-[9px] text-stone-500">
                        {locale === 'fa'
                          ? 'JPG · PNG · WebP — فشرده‌سازی خودکار و ذخیره داخل مپ'
                          : 'JPG · PNG · WebP — auto-optimized & embedded in map'}
                      </div>
                    </div>
                  )}
                </div>

                {recentPhotos.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-semibold text-stone-600">
                      {locale === 'fa' ? 'عکس‌های اخیر این جلسه:' : 'Recent photos:'}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {recentPhotos.map((rp, idx) => (
                        <button
                          key={`${rp.url.slice(0, 48)}_${idx}`}
                          type="button"
                          onClick={() => {
                            const dims = computeFrameDimensionsForAspect(config.photoWidthM, rp.aspect);
                            setPhotoSizeKB(rp.sizeKB ?? null);
                            onChangeConfig({
                              photoImageUrl: rp.url,
                              photoAspect: rp.aspect,
                              photoWidthM: dims.widthM,
                              photoHeightM: dims.heightM,
                              photoLockAspect: true,
                            });
                          }}
                          className={`h-9 w-9 overflow-hidden rounded border-2 transition cursor-pointer ${
                            config.photoImageUrl === rp.url
                              ? 'border-amber-700 ring-1 ring-amber-500 scale-105'
                              : 'border-stone-300 hover:border-amber-500'
                          }`}
                        >
                          <img src={rp.url} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex gap-1">
                  <input
                    type="url"
                    dir="ltr"
                    value={photoUrlDraft}
                    onChange={(e) => setPhotoUrlDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const safe = sanitizePhotoImageUrl(photoUrlDraft);
                        if (safe) {
                          setPhotoError(null);
                          setPhotoSizeKB(null);
                          onChangeConfig({ photoImageUrl: safe, photoAspect: null });
                          setPhotoUrlDraft('');
                        } else {
                          setPhotoError(describePhotoError('invalid_url'));
                        }
                      }
                    }}
                    placeholder={
                      locale === 'fa' ? 'یا لینک مستقیم عکس https://...' : 'Or direct https:// image URL'
                    }
                    className="min-w-0 flex-1 rounded-lg border border-amber-300 bg-white px-2 py-1 text-[9.5px] outline-none focus:border-amber-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const safe = sanitizePhotoImageUrl(photoUrlDraft);
                      if (safe) {
                        setPhotoError(null);
                        setPhotoSizeKB(null);
                        onChangeConfig({ photoImageUrl: safe, photoAspect: null });
                        setPhotoUrlDraft('');
                      } else {
                        setPhotoError(describePhotoError('invalid_url'));
                      }
                    }}
                    className="rounded-lg bg-stone-800 px-2.5 py-1 text-[9.5px] font-semibold text-white hover:bg-stone-900 cursor-pointer"
                  >
                    {locale === 'fa' ? 'اعمال' : 'Use'}
                  </button>
                </div>

                {photoError && (
                  <div className="rounded-lg bg-rose-100 px-2 py-1 text-[9.5px] text-rose-800">
                    {photoError}
                  </div>
                )}

                {/* Frame finish swatches + passe-partout mat toggle */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[9.5px] font-semibold text-amber-950">
                    <span>{locale === 'fa' ? 'رنگ و جنس قاب' : 'Frame finish'}</span>
                    <label className="flex items-center gap-1 font-medium cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={config.photoWithMat}
                        onChange={(e) => onChangeConfig({ photoWithMat: e.target.checked })}
                        className="h-3 w-3 accent-amber-700"
                      />
                      <span>{locale === 'fa' ? 'حاشیه سفید (پاسپارتو)' : 'White mat'}</span>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PHOTO_FRAME_FINISHES.map((pf) => (
                      <button
                        key={pf.hex}
                        type="button"
                        title={locale === 'fa' ? pf.nameFa : pf.nameEn}
                        onClick={() => onChangeConfig({ photoFrameColor: pf.hex })}
                        style={{ backgroundColor: pf.hex }}
                        className={`h-6 w-6 rounded-full border shadow-xs transition cursor-pointer ${
                          config.photoFrameColor.toUpperCase() === pf.hex.toUpperCase()
                            ? 'scale-110 border-stone-900 ring-2 ring-amber-600'
                            : 'border-black/25 hover:scale-105'
                        }`}
                      />
                    ))}
                    <label
                      title={locale === 'fa' ? 'رنگ دلخواه قاب' : 'Custom frame color'}
                      className="relative flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border border-dashed border-stone-400 bg-white text-[10px] font-bold text-stone-600 hover:border-stone-700 cursor-pointer"
                    >
                      +
                      <input
                        type="color"
                        value={config.photoFrameColor}
                        onChange={(e) => onChangeConfig({ photoFrameColor: e.target.value })}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                </div>

                {/* Quick aspect ratio presets */}
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ...(config.photoAspect
                        ? [{ label: locale === 'fa' ? 'اصلی' : 'Auto', ratio: config.photoAspect }]
                        : []),
                      { label: '4:3', ratio: 4 / 3 },
                      { label: '16:9', ratio: 16 / 9 },
                      { label: '1:1', ratio: 1 },
                      { label: '3:4', ratio: 3 / 4 },
                      { label: '9:16', ratio: 9 / 16 },
                    ] as Array<{ label: string; ratio: number }>
                  ).map((ap) => (
                    <button
                      key={ap.label}
                      type="button"
                      onClick={() => {
                        const dims = computeFrameDimensionsForAspect(config.photoWidthM, ap.ratio);
                        onChangeConfig({
                          photoWidthM: dims.widthM,
                          photoHeightM: dims.heightM,
                          photoAspect: ap.ratio,
                          photoLockAspect: true,
                        });
                      }}
                      className="rounded-md border border-amber-300/90 bg-white px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                    >
                      {ap.label}
                    </button>
                  ))}
                  <label className="ms-auto flex items-center gap-1 text-[9px] text-stone-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={config.photoLockAspect}
                      onChange={(e) => onChangeConfig({ photoLockAspect: e.target.checked })}
                      className="h-2.5 w-2.5 accent-amber-700"
                    />
                    <span>{locale === 'fa' ? 'قفل تناسب' : 'Lock ratio'}</span>
                  </label>
                </div>

                <label className="block space-y-0.5 text-[10px] text-amber-950">
                  <div className="flex justify-between font-semibold">
                    <span>{locale === 'fa' ? 'عرض قاب' : 'Frame width'}</span>
                    <span className="font-mono">{config.photoWidthM.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={PHOTO_FRAME_MIN_W_M}
                    max={PHOTO_FRAME_MAX_W_M}
                    step={0.05}
                    value={config.photoWidthM}
                    onChange={(e) => {
                      const nextW = Number(e.target.value);
                      if (config.photoLockAspect) {
                        const ratio = config.photoAspect ?? config.photoWidthM / Math.max(0.1, config.photoHeightM);
                        const dims = computeFrameDimensionsForAspect(nextW, ratio);
                        onChangeConfig({ photoWidthM: dims.widthM, photoHeightM: dims.heightM });
                      } else {
                        onChangeConfig({ photoWidthM: nextW });
                      }
                    }}
                    className="w-full accent-amber-700 cursor-pointer"
                  />
                </label>

                <label className="block space-y-0.5 text-[10px] text-amber-950">
                  <div className="flex justify-between font-semibold">
                    <span>{locale === 'fa' ? 'ارتفاع قاب' : 'Frame height'}</span>
                    <span className="font-mono">{config.photoHeightM.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={PHOTO_FRAME_MIN_H_M}
                    max={PHOTO_FRAME_MAX_H_M}
                    step={0.05}
                    value={config.photoHeightM}
                    onChange={(e) =>
                      onChangeConfig({
                        photoHeightM: Number(e.target.value),
                        photoLockAspect: false,
                      })
                    }
                    className="w-full accent-amber-700 cursor-pointer"
                  />
                </label>
              </div>
            )}

            {config.furnitureKind === 'wall_window' && (
              <div className="space-y-2 rounded-xl border border-sky-400/70 bg-sky-50/90 p-2">
                <p className="rounded-lg bg-white/90 px-2 py-1 text-[10px] leading-relaxed text-sky-950">
                  {locale === 'fa'
                    ? '🪟 فقط روی دیوار نصب می‌شود! ماوس را روی دیوار آجری یا گچی ببر، کلیک کن و بکش (افقی: عرض دلخواه · مورب: عرض و ارتفاع همزمان!).'
                    : '🪟 Wall-only! Hover any solid or brick wall, then click & drag (horizontal = width, diagonal = width × height!).'}
                </p>
                <label className="block space-y-0.5 text-[10px] text-sky-950">
                  <div className="flex justify-between font-semibold">
                    <span>{locale === 'fa' ? 'ارتفاع پیش‌فرض پنجره' : 'Default window height'}</span>
                    <span className="font-mono">{config.windowHeightM.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={0.35}
                    max={2.8}
                    step={0.05}
                    value={config.windowHeightM}
                    onChange={(e) => onChangeConfig({ windowHeightM: Number(e.target.value) })}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </label>
                <label className="block space-y-0.5 text-[10px] text-sky-950">
                  <div className="flex justify-between font-semibold">
                    <span>{locale === 'fa' ? 'ارتفاع از کف (جان‌پناه)' : 'Sill height from floor'}</span>
                    <span className="font-mono">{config.windowSillM.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={2.2}
                    step={0.05}
                    value={config.windowSillM}
                    onChange={(e) => onChangeConfig({ windowSillM: Number(e.target.value) })}
                    className="w-full accent-sky-600 cursor-pointer"
                  />
                </label>
                <div>
                  <div className="mb-1 text-[9.5px] font-semibold text-sky-900">
                    {locale === 'fa' ? 'رنگ قاب پنجره' : 'Frame color'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {WINDOW_FRAME_COLORS.map((fc) => (
                      <button
                        key={fc.hex}
                        type="button"
                        title={locale === 'fa' ? fc.nameFa : fc.nameEn}
                        onClick={() => onChangeConfig({ windowFrameColor: fc.hex, color: fc.hex })}
                        style={{ backgroundColor: fc.hex }}
                        className={`h-6 w-6 rounded-full border shadow-xs transition cursor-pointer ${
                          config.windowFrameColor.toUpperCase() === fc.hex.toUpperCase()
                            ? 'scale-110 border-[var(--color-ink)] ring-2 ring-sky-500'
                            : 'border-black/25 hover:scale-105'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {config.furnitureKind === 'window_frame' && (
              <div className="rounded-xl border border-[#3b6e8c]/30 bg-[#3b6e8c]/10 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-[#214559]">
                🪟 {t.builder.windowAutoCutTip}
              </div>
            )}

            {config.furnitureKind === 'step_stairs' && (
              <div className="space-y-1.5 rounded-xl border border-amber-300/80 bg-amber-50/90 p-2">
                <div className="flex items-center justify-between text-[10px] font-bold text-amber-950">
                  <span>🪜 {locale === 'fa' ? 'ارتفاع پله ورودی' : 'Step Stairs Rise'}</span>
                  <span className="font-mono tabular-nums">
                    {Math.max(1, Math.round(config.stepStairsHeightM / 0.15))}{' '}
                    {locale === 'fa' ? 'پله' : 'steps'} · +
                    {Math.round(config.stepStairsHeightM * 100)}cm
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[0.3, 0.45, 0.6, 0.75].map((hv) => (
                    <button
                      key={hv}
                      type="button"
                      onClick={() => onChangeConfig({ stepStairsHeightM: hv })}
                      className={`rounded-lg border py-1 text-[9.5px] font-semibold cursor-pointer ${
                        Math.abs(config.stepStairsHeightM - hv) < 0.04
                          ? 'border-amber-700 bg-amber-700 text-white'
                          : 'border-amber-300/80 bg-white text-amber-950 hover:bg-amber-100/60'
                      }`}
                    >
                      {Math.round(hv / 0.15)} {locale === 'fa' ? 'پله' : 'st'}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={1.5}
                  step={0.05}
                  value={config.stepStairsHeightM}
                  onChange={(e) => onChangeConfig({ stepStairsHeightM: Number(e.target.value) })}
                  className="w-full accent-amber-700 cursor-pointer"
                />
                <p className="text-[9.5px] leading-snug text-amber-900/90">
                  {locale === 'fa'
                    ? 'کنار لبه کفِ بلندشده بگذارید، ارتفاعش خودکار با سکوی مدرسه هماهنگ می‌شود! با ابزار انتخاب می‌توانید عرض پله را تا ۱۲ متر باز کنید.'
                    : 'Place next to any raised school floor to auto-match its height! Select it later to widen up to 12m.'}
                </p>
              </div>
            )}

            {(config.furnitureKind === 'stairs' ||
              config.furnitureKind === 'step_stairs' ||
              config.furnitureKind === 'platform') && (
              <div className="space-y-1.5 rounded-xl border border-[#b68a5c]/35 bg-[#f7efe3] px-2.5 py-2 text-[10.5px] leading-relaxed text-[#5e4228]">
                {(config.furnitureKind === 'stairs' || config.furnitureKind === 'platform') && (
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ tool: 'furniture', furnitureKind: 'stairs' })}
                      className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition cursor-pointer ${
                        config.furnitureKind === 'stairs'
                          ? 'border-teal-700 bg-teal-700 text-white shadow-xs'
                          : 'border-[#b68a5c]/40 bg-white/90 text-[#5e4228] hover:bg-white'
                      }`}
                    >
                      🪜 {locale === 'fa' ? 'پله شیب‌دار (+1m)' : 'Steep Flight (+1m)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ tool: 'furniture', furnitureKind: 'platform' })}
                      className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition cursor-pointer ${
                        config.furnitureKind === 'platform'
                          ? 'border-teal-700 bg-teal-700 text-white shadow-xs'
                          : 'border-[#b68a5c]/40 bg-white/90 text-[#5e4228] hover:bg-white'
                      }`}
                    >
                      🧱 {locale === 'fa' ? 'پاگرد پیچش (L/U)' : 'Turn Landing (L/U)'}
                    </button>
                  </div>
                )}
                <div>🪜 {t.builder.stairsWalkTip}</div>
              </div>
            )}

            {config.furnitureKind === 'tall_stairs' && (
              <div className="rounded-xl border border-[#d97757]/35 bg-[#fdf2ec] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-[#70331e]">
                🏗️ {t.builder.tallStairsTip}
              </div>
            )}

            {(config.furnitureKind === 'roof_slab' || config.furnitureKind === 'canopy') && (
              <div className="rounded-xl border border-[#475569]/25 bg-[#f1f5f9] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-[#334155]">
                🏠 {t.builder.roofCanopyTip}
              </div>
            )}

            {config.furnitureKind === 'chalkboard' && (
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['#264E3B', t.builder.boardGreen],
                    ['#F5F3EE', t.builder.boardWhite],
                    ['#1E242B', t.builder.boardSmart],
                  ] as const
                ).map(([hex, label]) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChangeConfig({ color: hex })}
                    className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[10px] font-semibold cursor-pointer transition ${
                      config.color === hex
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                        : 'border-[var(--color-border)] bg-white/80 text-[var(--color-ink-muted)]'
                    }`}
                  >
                    <span className="h-3 w-3 rounded-sm border border-black/20" style={{ backgroundColor: hex }} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}

            <div>
              <div className="mb-1.5 text-[10.5px] font-medium text-[var(--color-ink-muted)]">
                {t.builder.colorLabel}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {BUILDER_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChangeConfig({ color: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-5 w-5 rounded-full border transition cursor-pointer ${
                      config.color.toUpperCase() === hex.toUpperCase()
                        ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                        : 'border-black/20 hover:scale-105'
                    }`}
                  />
                ))}
                <label
                  title={t.builder.colorLabel}
                  className="relative flex h-5 w-5 items-center justify-center overflow-hidden rounded-full border border-dashed border-stone-400 bg-white text-[9px] font-bold text-stone-600 hover:border-stone-700 cursor-pointer"
                >
                  +
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(config.color) ? config.color : '#3B424A'}
                    onChange={(e) => onChangeConfig({ color: e.target.value })}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* SEAT tool */}
        {config.tool === 'seat' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['office', t.builder.seatOffice, '💺'],
                  ['wood', t.builder.seatWood, '🪑'],
                  ['stool', t.builder.seatStool, '⭕'],
                ] as const
              ).map(([st, label, icon]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onChangeConfig({ seatStyle: st })}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[10.5px] font-semibold transition ${
                    config.seatStyle === st
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                      : 'border-[var(--color-border)] bg-white/75 text-[var(--color-ink-muted)] hover:bg-white'
                  }`}
                >
                  <span className="text-base">{icon}</span>
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
            <div>
              <div className="mb-1.5 text-[10.5px] font-medium text-[var(--color-ink-muted)]">
                {t.builder.colorLabel}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BUILDER_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChangeConfig({ color: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-5 w-5 rounded-full border transition cursor-pointer ${
                      config.color === hex
                        ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                        : 'border-black/20 hover:scale-105'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ZONE tool */}
        {config.tool === 'zone' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => onChangeConfig({ zoneKind: 'private', zoneStyleIdx: 0 })}
                className={`rounded-xl border px-3 py-2 text-start font-semibold transition ${
                  config.zoneKind === 'private'
                    ? 'border-[var(--color-sage)] bg-[var(--color-sage)]/12 text-[var(--color-ink)]'
                    : 'border-[var(--color-border)] bg-white/75 text-[var(--color-ink-muted)]'
                }`}
              >
                🔒 {t.builder.zoneKindPrivate}
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ zoneKind: 'stage', zoneStyleIdx: 0 })}
                className={`rounded-xl border px-3 py-2 text-start font-semibold transition ${
                  config.zoneKind === 'stage'
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                    : 'border-[var(--color-border)] bg-white/75 text-[var(--color-ink-muted)]'
                }`}
              >
                🎙️ {t.builder.zoneKindStage}
              </button>
            </div>

            <div>
              <label className="mb-1 block text-[10.5px] font-medium text-[var(--color-ink-muted)]">
                {t.builder.zoneNameLabel}
              </label>
              <input
                type="text"
                maxLength={28}
                value={config.zoneName}
                onChange={(e) => onChangeConfig({ zoneName: e.target.value })}
                placeholder={t.builder.zoneNamePlaceholder}
                className="w-full rounded-xl border border-[var(--color-border)] bg-white/90 px-2.5 py-1.5 text-xs text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
              />
            </div>

            {config.zoneKind === 'private' && (
              <div className="flex items-center gap-1.5">
                {ZONE_STYLE_PRESETS.private.map((st, idx) => (
                  <button
                    key={st.swatch}
                    type="button"
                    onClick={() => onChangeConfig({ zoneStyleIdx: idx })}
                    style={{ backgroundColor: st.swatch }}
                    className={`h-6 w-6 rounded-full border transition ${
                      config.zoneStyleIdx === idx
                        ? 'scale-110 border-[var(--color-ink)] ring-2 ring-[var(--color-accent)]'
                        : 'border-black/20'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* FLOOR tool */}
        {config.tool === 'floor' && (
          <div className="space-y-2.5">
            {/* Category filter pills */}
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ['all', locale === 'fa' ? `همه (${FLOOR_PRESETS.length})` : `All (${FLOOR_PRESETS.length})`],
                  ['yard', locale === 'fa' ? '⚽ حیاط' : '⚽ Yard'],
                  ['indoor', locale === 'fa' ? '🏫 کلاس' : '🏫 Indoor'],
                  ['roof', locale === 'fa' ? '🌤️ بام' : '🌤️ Roof'],
                ] as const
              ).map(([catKey, lbl]) => (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setFloorCat(catKey)}
                  className={`rounded-lg border px-1 py-1 text-[9.5px] font-bold transition cursor-pointer ${
                    floorCat === catKey
                      ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-white'
                      : 'border-[var(--color-border)] bg-white/80 text-[var(--color-ink-muted)] hover:bg-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid max-h-60 grid-cols-2 gap-1.5 overflow-y-auto pe-0.5">
              {FLOOR_PRESETS.map((fp, idx) => ({ fp, idx }))
                .filter(({ fp }) => floorCat === 'all' || fp.category === floorCat)
                .map(({ fp, idx }) => {
                  const active = config.floorPresetIdx === idx;
                  return (
                    <button
                      key={`${fp.surface}-${idx}`}
                      type="button"
                      onClick={() => onChangeConfig({ floorPresetIdx: idx })}
                      className={`flex items-center gap-1.5 rounded-xl border p-1.5 text-start transition cursor-pointer ${
                        active
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 font-semibold ring-1 ring-[var(--color-accent)]/40'
                          : 'border-[var(--color-border)] bg-white/80 hover:bg-white'
                      }`}
                    >
                      <span
                        className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-black/20 text-[10px]"
                        style={getFloorSwatchStyle(fp)}
                      >
                        {fp.surface === 'football_turf' && (
                          <span className="h-3.5 w-[1px] bg-white/95" />
                        )}
                      </span>
                      <span className="truncate text-[10.5px] text-[var(--color-ink)]">
                        {locale === 'fa' ? fp.nameFa : fp.nameEn}
                      </span>
                    </button>
                  );
                })}
            </div>

            <p className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-2 py-1 text-[9.5px] leading-relaxed text-emerald-950">
              {locale === 'fa'
                ? '✨ روی نقشه بکش و رها کن تا کف گذاشته شود. بافت‌های داخل ساختمان اگر روی سکوی بلند کشیده شوند خودکار هم‌سطح همان طبقه قرار می‌گیرند!'
                : '✨ Click & drag on the map to place. Indoor textures drawn over a raised school plinth auto-match its height!'}
            </p>

            {/* Raised school plinth elevation selector (for newly drawn floors) */}
            <div className="space-y-1.5 rounded-xl border border-amber-300/80 bg-amber-50/85 p-2">
              <div className="flex items-center justify-between text-[10px] font-bold text-amber-950">
                <span>
                  🏛️ {locale === 'fa' ? 'ارتفاع کف از سطح حیاط' : 'Floor Elevation Above Yard'}
                </span>
                <span className="font-mono tabular-nums">
                  {config.floorElevM > 0.01 ? `+${Math.round(config.floorElevM * 100)}cm` : '0m'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {FLOOR_ELEV_PRESETS.map((ep) => (
                  <button
                    key={ep.value}
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        floorElevM: ep.value,
                        ...(ep.value >= 0.15 ? { stepStairsHeightM: ep.value } : {}),
                      })
                    }
                    className={`rounded-lg border px-1 py-1 text-[9.5px] font-semibold transition cursor-pointer ${
                      Math.abs(config.floorElevM - ep.value) < 0.04
                        ? 'border-amber-700 bg-amber-700 text-white'
                        : 'border-amber-300/80 bg-white text-amber-950 hover:bg-amber-100/70'
                    }`}
                  >
                    {locale === 'fa' ? ep.labelFa : ep.labelEn}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={config.floorElevM}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onChangeConfig({
                    floorElevM: v,
                    ...(v >= 0.15 ? { stepStairsHeightM: v } : {}),
                  });
                }}
                className="w-full accent-amber-700 cursor-pointer"
              />
            </div>

            {/* One-click raise existing school building (floors + ALL walls uniformly!) */}
            {onRaiseAllBuildingFloors && (buildingFloorCount > 0 || mapStats.walls > 0) && (
              <div className="space-y-1.5 rounded-xl border border-stone-300/90 bg-white/90 p-2">
                <div className="flex items-center justify-between text-[10px] font-bold text-[var(--color-ink)]">
                  <span>
                    🏫{' '}
                    {locale === 'fa'
                      ? `هم‌سطح کردن کل ساختمان (${buildingFloorCount} کف + ${mapStats.walls} دیوار)`
                      : `Raise Whole Building (${buildingFloorCount} fl · ${mapStats.walls} w)`}
                  </span>
                  {buildingCurrentElevM > 0.01 && (
                    <span className="font-mono text-[9.5px] text-amber-800">
                      +{Math.round(buildingCurrentElevM * 100)}cm
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[
                    { v: 0, fa: '0m حیاط', en: '0m' },
                    { v: 0.3, fa: '۲ پله', en: '2 st' },
                    { v: 0.45, fa: '۳ پله', en: '3 st' },
                    { v: 0.6, fa: '۴ پله', en: '4 st' },
                  ].map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => onRaiseAllBuildingFloors(opt.v)}
                      className={`rounded-lg border py-1 text-[9.5px] font-semibold transition cursor-pointer ${
                        Math.abs(buildingCurrentElevM - opt.v) < 0.04
                          ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-white'
                          : 'border-[var(--color-border)] bg-stone-50 text-[var(--color-ink)] hover:bg-amber-50'
                      }`}
                    >
                      {locale === 'fa' ? opt.fa : opt.en}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFurnCat('arch');
                    onChangeConfig({
                      tool: 'furniture',
                      furnitureKind: 'step_stairs',
                      stepStairsHeightM: Math.max(
                        0.15,
                        buildingCurrentElevM > 0.05
                          ? buildingCurrentElevM
                          : config.floorElevM > 0.05
                            ? config.floorElevM
                            : 0.45,
                      ),
                    });
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/80 bg-amber-100/80 py-1.5 text-[10.5px] font-semibold text-amber-950 transition hover:bg-amber-200/80 cursor-pointer"
                >
                  🪜{' '}
                  {locale === 'fa'
                    ? 'گذاشتن پله سنگی ورودی (از حیاط به مدرسه)'
                    : 'Place Stone Entrance Steps'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Lighting Mood switcher */}
        <div className="border-t border-[var(--color-border)] pt-2.5">
          <div className="mb-1.5 text-[10.5px] font-semibold text-[var(--color-ink-muted)]">
            {t.builder.lightingLabel}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['day', t.builder.lightDay, <Sun key="d" className="h-3.5 w-3.5" />],
                ['sunset', t.builder.lightSunset, <Sunrise key="s" className="h-3.5 w-3.5" />],
                ['night', t.builder.lightNight, <Moon key="n" className="h-3.5 w-3.5" />],
              ] as const
            ).map(([m, label, icon]) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeLighting(m)}
                className={`flex items-center justify-center gap-1 rounded-xl border py-1.5 text-[10.5px] font-semibold transition ${
                  lighting === m
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-white'
                    : 'border-[var(--color-border)] bg-white/75 text-[var(--color-ink)] hover:bg-white'
                }`}
              >
                {icon}
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Always-visible Prominent Map Download & Reload Card */}
        <div className="border-t border-[var(--color-border)] pt-2.5 space-y-1.5">
          <input
            type="text"
            maxLength={36}
            value={mapTitle}
            onChange={(e) => onChangeMapTitle(e.target.value)}
            placeholder={t.builder.mapTitlePlaceholder}
            className="w-full rounded-xl border border-[var(--color-border)] bg-white/90 px-2.5 py-1.5 text-[11px] font-medium text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1c1917] py-2 text-[11px] font-bold text-white shadow-xs hover:bg-[#2f2a27] cursor-pointer transition"
            >
              <Download className="h-3.5 w-3.5 text-[#f0a583]" />
              <span className="truncate">{t.builder.downloadMapBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--color-ink)]/20 bg-white/90 py-2 text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] hover:bg-white cursor-pointer transition"
            >
              <Upload className="h-3.5 w-3.5 text-[var(--color-accent)]" />
              <span className="truncate">{t.builder.loadMapFileBtn}</span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json,.openfloor.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              file.text().then((txt) => onImportJson(txt, file.name)).catch(() => {});
              e.target.value = '';
            }}
          />
        </div>

        {/* Collapsible Save / Load / Templates */}
        <div className="border-t border-[var(--color-border)] pt-2">
          <button
            type="button"
            onClick={() => setWorldsOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl px-1.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] hover:bg-black/5"
          >
            <span className="flex items-center gap-1.5">
              <FolderOpen className="h-3.5 w-3.5 text-[var(--color-accent)]" />
              {t.builder.worldSection}
            </span>
            {worldsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {worldsOpen && (
            <div className="mt-2 space-y-2.5">
              {/* Starter templates */}
              <div>
                <div className="mb-1 text-[10px] text-[var(--color-ink-muted)]">
                  {t.builder.starterTemplate}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(['classroom', 'studio', 'garden', 'blank'] as const).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onLoadTemplate(id)}
                      className={`rounded-lg border px-1.5 py-1 text-[10.5px] font-medium transition cursor-pointer truncate ${
                        baseMapId === id
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                          : 'border-[var(--color-border)] bg-white/75 text-[var(--color-ink-muted)] hover:bg-white'
                      }`}
                    >
                      {t.maps[id].name}
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 grid grid-cols-1 gap-1">
                  <button
                    type="button"
                    onClick={onClearInterior}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-amber-200 bg-amber-50/80 py-1 text-[10.5px] font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    {t.builder.clearRoom}
                  </button>
                  <button
                    type="button"
                    onClick={onClearAllZero}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50/80 py-1 text-[10.5px] font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    {t.builder.clearAllZero}
                  </button>
                </div>
              </div>

              {/* Save locally */}
              <div className="flex gap-1">
                <input
                  type="text"
                  maxLength={32}
                  value={worldName}
                  onChange={(e) => setWorldName(e.target.value)}
                  placeholder={t.builder.worldNamePlaceholder}
                  className="min-w-0 flex-1 rounded-lg border border-[var(--color-border)] bg-white/90 px-2 py-1 text-[11px] outline-none focus:border-[var(--color-accent)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSaveWorld(
                      worldName.trim() || (locale === 'fa' ? 'محیط سفارشی من' : 'My Custom Space'),
                    );
                    setWorldName('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--color-ink)] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                >
                  <Save className="h-3 w-3" />
                  <span>{t.builder.saveLocal}</span>
                </button>
              </div>

              {/* Saved list */}
              {savedWorlds.length > 0 ? (
                <div className="max-h-32 space-y-1 overflow-y-auto">
                  {savedWorlds.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-1 rounded-lg border border-[var(--color-border)] bg-white/80 px-2 py-1"
                    >
                      <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-[var(--color-ink)]">
                        {entry.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => onLoadSavedWorld(entry)}
                        className="rounded-md bg-[var(--color-accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-accent)] hover:bg-[var(--color-accent)]/25"
                      >
                        {t.builder.loadBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedWorld(entry.id)}
                        className="rounded-md p-0.5 text-[var(--color-ink-muted)] hover:text-red-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] text-[var(--color-ink-muted)]">{t.builder.noSavedWorlds}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Footer live element counts + sync note */}
      <div className="border-t border-[var(--color-border)] bg-black/[0.025] px-3 py-1.5 flex items-center justify-between gap-2 text-[10px] text-[var(--color-ink-muted)]">
        <span className="truncate">{t.builder.liveSyncNote}</span>
        <span className="shrink-0 font-mono tabular-nums text-[9.5px]">
          {mapStats.walls}W · {mapStats.furniture}F · {mapStats.seats}S
        </span>
      </div>
    </aside>
  );
};
