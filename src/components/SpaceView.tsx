import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  Footprints,
  Headphones,
  Minus,
  Orbit,
  Plus,
  RotateCcw,
  RotateCw,
  Volume2,
  X,
} from 'lucide-react';
import {
  PHOTO_FRAME_MAX_H_M,
  PHOTO_FRAME_MAX_W_M,
  PHOTO_FRAME_MIN_H_M,
  PHOTO_FRAME_MIN_W_M,
  PHOTO_MAT_DEFAULT,
  PHOTO_MAT_NONE,
  sanitizePhotoImageUrl,
} from '../../shared/photoFrame';
import {
  QUICK_REACTIONS,
  type ChatMessage,
  type ChatScope,
  type ClientMessage,
  type CustomMapPatch,
  type LightingMood,
  type LiveBoardState,
  type MapId,
  type ReactionEvent,
  type ServerMessage,
  type UserStatus,
} from '../../shared/protocol';
import { getCarDisplayName } from '../../shared/carKinds';
import {
  LIVE_BOARD_RESOLUTIONS,
  buildBoardIframeUrl,
  computeSpeakerBroadcastLink,
  isLiveBoardKind,
  isMediaLaptopKind,
  isSpeakerKind,
  parseLiveBoardUrl,
  type LiveBoardResolution,
} from '../engine/liveBoard';
import { GameAudioEngine } from '../engine/gameAudio';
import { LiveBoardModal } from './LiveBoardModal';
import {
  applyCustomMapPatch,
  areMapsIdenticalExceptDoors,
  areMapsIdenticalExceptRuntime,
  buildMapFileName,
  cloneMap,
  createScratchMap,
  deleteSavedWorld,
  getMap,
  listSavedWorlds,
  parseMapFile,
  saveWorldLocally,
  serializeMapFile,
  toCustomMapPatch,
  type SavedLocalWorld,
  type ScratchMapOptions,
} from '../maps';
import type {
  FurnitureItem,
  MapDefinition,
  MapZone,
  SeatPoint,
  WallMaterial,
  WallPlasterSide,
  WallSegment,
} from '../maps/types';
import {
  computeAcousticLink,
  DEFAULT_PILLAR_BRICK_COLOR,
  findZoneAt,
  getFloorElevation,
  getFloorSlabBaseElevation,
  elevationToStoryLevel,
  hasWallOrClosedDoorBetween,
  getDominantWallHeightM,
  getMapPxPerMeter,
  getPillarHeightM,
  getStairTopElevOffsetForStory,
  getStoryBuildPlaneY,
  getStoryFloorElevOffset,
  getZoneById,
  getDaisHeightM,
  getBalconyOpenSide,
  getBalconyParapetHeightM,
  getWallBaseElevation,
  getWallWorldBaseY,
  isCircularFurniture,
  isOutdoorGroundSurface,
  lerpAngle,
  pickSafeSpawn,
  PX_PER_METER,
  resolveCollisions,
} from '../engine/geometry';
import { NavGrid, type Waypoint } from '../engine/pathfinding';
import {
  createJumpState,
  requestJump,
  stepJumpPhysics,
  type JumpState,
} from '../engine/jumpPhysics';
import {
  CAR_SPECS,
  computeCarExitPoint,
  createCarDriveState,
  isDrivableCarKind,
  stepCarPhysics,
  type CarDriveState,
} from '../engine/carPhysics';
import {
  createDriftRaceState,
  formatLapTime,
  getDriftTrackSpec,
  hasDriftTrack,
  startDriftRaceCountdown,
  stepDriftRaceState,
  type DriftRaceState,
} from '../engine/driftTrack';
import {
  CarHud,
  computeCarGaugeTelemetry,
  getCamPresetLabel,
  type CarCamPreset,
  type DrivingCarHudData,
} from './CarHud';
import { SpatialAudioEngine } from '../engine/spatialAudio';
import { DemoAudioController } from '../engine/demoAudio';
import {
  WebRTCMesh,
  type RemoteMediaBundle,
  type VoiceTransportInfo,
  type VoiceTransportMode,
} from '../engine/webrtc';
import { LiveKitVoiceClient } from '../engine/livekitVoice';
import { base64ToBytes, decodeMuLaw, VoiceRelayCapture } from '../engine/voiceRelay';
import { decodeServerVoiceFrame, encodeClientVoiceFrame } from '../../shared/voiceBinary';
import {
  FloorRenderer,
  type RenderDemoSource,
  type RenderPeer,
} from '../engine/canvasRenderer';
import {
  isWebGLAvailable,
  World3DEngine,
  type BuilderPreview3D,
  type Camera3DState,
  type CameraMode,
} from '../engine/world3d';
import {
  applyWallPlaster,
  buildAutoSeatsForFurniture,
  buildRoomElements,
  captureRoomResizeSnapshot,
  computeResizedRect,
  computeResizedRoomFromSnapshot,
  computeWallCornerJoins,
  computeWallMountedBoardItem,
  describeHitTarget,
  findAdjacentRaisedFloorElev,
  findBalconyPillarSpanAt,
  FLOOR_PRESETS,
  FURNITURE_CATALOG,
  getEffectiveWallFrame,
  getRoomCornerPos,
  getWallPlasterVerticalBounds,
  hitTestMapElement,
  hitTestRoomCorner2D,
  inferBalconyOpenRotation,
  insertFreeWallWindow,
  isDaisOrStageKind,
  isDoorKind,
  isRadiatorKind,
  isUpperLevelFloorSupported,
  isUpperLevelItemSupported,
  isUpperLevelPointSupported,
  isUpperLevelRoomSupported,
  isUpperLevelWallPointSupported,
  isUpperLevelWallSupported,
  isUpperLevelZoneSupported,
  isWallWindowTarget,
  makeId,
  mergeRoomWalls,
  pickWallFace2D,
  removeWallPlaster,
  resizeWindowWallWidth,
  resolvePlasterBandV,
  resolveResizableBounds,
  setAllWallsBaseElevation,
  setSchoolBuildingElevation,
  snapCoord,
  snapOpeningToWall,
  snapStairChain,
  snapPointToPillarEdges,
  snapPointToWallLines,
  snapToWallAnchor,
  snapWallMountToWall,
  splitWallsForDoorway,
  splitWallsForWindow,
  WALL_PRESETS,
  ZONE_STYLE_PRESETS,
  type EraseFilter,
  type HitTarget,
  type WallFacePick,
  type OpenedWallHighlight,
  type RectCorner,
  type RoomRect,
  type RoomResizeSnapshot,
} from '../engine/builderCatalog';
import type { Locale, Translations } from '../i18n/translations';
import type { JoinConfig } from './Lobby';
import { TopBar } from './TopBar';
import { BottomDock } from './BottomDock';
import { VideoStage, type ScreenShareItem, type VideoTileItem } from './VideoStage';
import { SidePanel, type DemoListItem, type PeerListItem } from './SidePanel';
import {
  loadSavedGraphics,
  saveGraphicsOptions,
  SettingsModal,
  type SpaceSettings,
} from './SettingsModal';
import { MiniMap } from './MiniMap';
import {
  LandscapeGuard,
  MinimalPlayHud,
  MobileTouchHud,
  useTouchAndOrientation,
  type TouchDriveState,
} from './MobilePlayControls';
import { WorldBuilderPanel, type BuilderConfig } from './WorldBuilderPanel';
import { ScratchMapModal } from './ScratchMapModal';

interface SpaceViewProps {
  config: JoinConfig;
  locale: Locale;
  t: Translations;
  audioEngine: SpatialAudioEngine;
  onToggleLocale: () => void;
  onLeave: () => void;
}

interface ToastItem {
  id: string;
  text: string;
  action?: { label: string; onClick: () => void };
}

interface HudSnapshot {
  selfX: number;
  selfY: number;
  zoneId: string | null;
  micLevel: number;
  canSit: boolean;
  isSitting: boolean;
  nearDoor: { id: string; isOpen: boolean } | null;
  nearCarId: string | null;
  nearBoardId: string | null;
  drivingCar: DrivingCarHudData | null;
  peerItems: PeerListItem[];
  demoItems: DemoListItem[];
  miniPeers: Array<{ id: string; x: number; y: number; color: string; speaking: boolean }>;
  videoTiles: VideoTileItem[];
  screenShare: ScreenShareItem | null;
  audioSuspended: boolean;
}

const DEFAULT_SETTINGS: SpaceSettings = {
  masterVolume: 0.9,
  sfxVolume: 0.48,
  hearingRadius: 1100,
  headTracked: false,
  wallOcclusion: true,
  showHearingRing: true,
  showAcousticRays: true,
  showMiniMap: true,
  selectedMicId: '',
  graphicsQuality: 'balanced',
  shadowsEnabled: true,
  resolutionScale: 1,
  showFps: false,
  adaptiveDpr: true,
  fpsCap: 0,
  indoorLightingMode: 'dim',
  frameGeneration: false,
  viewFrustumCulling: true,
};

export const SpaceView: React.FC<SpaceViewProps> = ({
  config,
  locale,
  t,
  audioEngine,
  onToggleLocale,
  onLeave,
}) => {
  const [roomId, setRoomId] = useState(config.roomId);
  const [map, setMap] = useState<MapDefinition>(() => {
    if (config.initialScratch) return createScratchMap(config.initialScratch);
    if (config.initialCustomPatch) return applyCustomMapPatch(config.initialCustomPatch);
    return cloneMap(getMap(config.mapId));
  });
  const pendingInitialPatchRef = useRef<boolean>(
    Boolean(config.initialScratch || config.initialCustomPatch),
  );
  const [mapVersion, setMapVersion] = useState(1);
  const mapId: MapId = map.id;
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'reconnecting' | 'offline'>('reconnecting');
  const [hasTurn, setHasTurn] = useState(false);
  const [voiceTransport, setVoiceTransport] = useState<VoiceTransportInfo>({
    mode: 'idle',
    hasLiveKit: false,
    hasTurn: false,
    connectedPeers: 0,
    relayPeers: 0,
    rttMs: null,
  });

  // 3D world & camera state (with graceful WebGL -> 2D fallback)
  const [webglSupported, setWebglSupported] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isWebGLAvailable() : false,
  );
  const [is3D, setIs3D] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isWebGLAvailable() : false,
  );
  const isPlayOnly = Boolean(config.playOnly);
  const { isTouch, isPortrait } = useTouchAndOrientation();
  const startsBuilding =
    !isPlayOnly && Boolean(config.startInBuildMode || (config.mapId === 'blank' && !config.initialCustomPatch));
  const [cameraMode, setCameraMode] = useState<CameraMode>(() =>
    startsBuilding ? 'orbit' : 'first_person',
  );
  const [pointerLocked, setPointerLocked] = useState(false);
  // Return to immersive 1st-person when exiting build mode so user can walk their new school!
  const preBuildCamModeRef = useRef<CameraMode>('first_person');

  // Interactive 3D World Builder state (auto-opens on 'blank' / Build-from-Scratch!)
  const [buildMode, setBuildMode] = useState<boolean>(() => startsBuilding);
  const [scratchModalOpen, setScratchModalOpen] = useState(false);
  const [builderCfg, setBuilderCfg] = useState<BuilderConfig>({
    tool: startsBuilding ? 'room' : 'furniture',
    buildLevel: 0,
    showUpperFloor: true,
    wallMaterial: 'solid',
    wallColor: '',
    wallHeightM: 2.92,
    wallFramedWindow: true,
    wallAngleSnap: true,
    wallChain: false,
    plasterMode: 'apply',
    plasterFinish: 'plaster',
    plasterColor: '#F4EFE6',
    plasterBand: 'full',
    furnitureKind: 'doorway',
    color: '#8A6340',
    rotationRad: 0,
    boardHeightM: 1.2,
    boardMountY: 0.95,
    photoImageUrl: '',
    photoWidthM: 1.15,
    photoHeightM: 0.86,
    photoMountY: 1.25,
    photoAspect: 4 / 3,
    photoLockAspect: true,
    photoWithMat: true,
    photoFrameColor: '#4B3222',
    windowHeightM: 1.45,
    windowSillM: 0.86,
    windowFrameColor: '#F3EFE7',
    seatStyle: 'wood',
    zoneKind: 'private',
    zoneName: '',
    zoneStyleIdx: 0,
    floorPresetIdx: 0,
    floorElevM: 0,
    stepStairsHeightM: 0.45,
    stageHeightM: 0.45,
    daisHeightM: 0.22,
    pillarHeightM: 2.92,
    balconyHeightM: 1.05,
    balconyFloorColor: '#6E747A',
    roomDoorSide: 'south',
    roomWithDoorFrame: true,
    roomWithWindows: true,
    roomWithPrivateZone: false,
    roomAutoMerge: true,
    roomName: '',
    snapGrid: true,
    snapStep: 32,
    autoSeats: true,
    eraseFilter: 'all',
  });
  const [mapTitle, setMapTitle] = useState<string>(
    () => config.initialMapTitle || config.initialScratch?.title || '',
  );
  const [onFloor2, setOnFloor2] = useState(false);
  const [onRooftop, setOnRooftop] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<HitTarget | null>(null);
  const [eraseHoverLabel, setEraseHoverLabel] = useState<string | null>(null);
  const [cornerCursor, setCornerCursor] = useState<'nwse-resize' | 'nesw-resize' | 'grabbing' | null>(null);
  const [roomActionHint, setRoomActionHint] = useState<{ label: string; tone: 'orange' | 'emerald' } | null>(null);
  const [isTopDown, setIsTopDown] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [savedWorlds, setSavedWorlds] = useState<SavedLocalWorld[]>(() => listSavedWorlds());

  const [selfId, setSelfId] = useState('self');
  const [micOn, setMicOn] = useState(config.micOn);
  const [pttActive, setPttActive] = useState(false);
  const [camOn, setCamOn] = useState(config.camOn);
  const [screenOn, setScreenOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [status, setStatus] = useState<UserStatus>('available');
  const [demoEnabled, setDemoEnabled] = useState(config.demoEnabled);
  const [showDemoTip, setShowDemoTip] = useState(config.demoEnabled);

  const [panelTab, setPanelTab] = useState<'people' | 'chat' | null>(null);
  const [unreadChat, setUnreadChat] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatScope, setChatScope] = useState<ChatScope>('nearby');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<SpaceSettings>(() => {
    let savedSfx = DEFAULT_SETTINGS.sfxVolume;
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('openfloor.sfxVolume') : null;
      if (raw !== null) {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0 && n <= 1) savedSfx = n;
      }
    } catch {
      // ignore storage errors
    }
    return {
      ...DEFAULT_SETTINGS,
      ...loadSavedGraphics(),
      sfxVolume: savedSfx,
    };
  });
  const gameAudioRef = useRef<GameAudioEngine | null>(null);
  const laptopIframeGainRef = useRef<Map<string, number>>(new Map());
  const lastYtVolSentRef = useRef<Map<string, number>>(new Map());
  const ytListeningSentRef = useRef<Set<string>>(new Set());
  const theaterIframeSlotRef = useRef<HTMLDivElement | null>(null);
  const [localScreenHasAudio, setLocalScreenHasAudio] = useState(false);
  const [localScreenMonitor, setLocalScreenMonitor] = useState(false);
  const localScreenMonitorRef = useRef(false);
  const lastFootPosRef = useRef<{ x: number; y: number }>({ x: Number.NaN, y: Number.NaN });
  const [liveFps, setLiveFps] = useState(0);
  const [liveCulledPct, setLiveCulledPct] = useState(0);
  const [liveDpr, setLiveDpr] = useState(0);
  const updateSettings = useCallback((patch: Partial<SpaceSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.sfxVolume !== undefined) {
        gameAudioRef.current?.setSfxVolume(next.sfxVolume);
        try {
          localStorage.setItem('openfloor.sfxVolume', String(next.sfxVolume));
        } catch {
          // ignore
        }
      }
      if (patch.masterVolume !== undefined) {
        gameAudioRef.current?.setMasterVolume(next.masterVolume);
      }
      if (
        patch.graphicsQuality !== undefined ||
        patch.shadowsEnabled !== undefined ||
        patch.resolutionScale !== undefined ||
        patch.showFps !== undefined ||
        patch.adaptiveDpr !== undefined ||
        patch.fpsCap !== undefined ||
        patch.indoorLightingMode !== undefined ||
        patch.frameGeneration !== undefined ||
        patch.viewFrustumCulling !== undefined
      ) {
        saveGraphicsOptions({
          graphicsQuality: next.graphicsQuality,
          shadowsEnabled: next.shadowsEnabled,
          resolutionScale: next.resolutionScale,
          showFps: next.showFps,
          adaptiveDpr: next.adaptiveDpr,
          fpsCap: next.fpsCap,
          indoorLightingMode: next.indoorLightingMode,
          frameGeneration: next.frameGeneration,
          viewFrustumCulling: next.viewFrustumCulling,
        });
      }
      return next;
    });
  }, []);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [hud, setHud] = useState<HudSnapshot>({
    selfX: 1012,
    selfY: 556,
    zoneId: null,
    micLevel: 0,
    canSit: false,
    isSitting: false,
    nearDoor: null,
    nearCarId: null,
    nearBoardId: null,
    drivingCar: null,
    peerItems: [],
    demoItems: [],
    miniPeers: [],
    videoTiles: [],
    screenShare: null,
    audioSuspended: false,
  });

  // Mutable simulation refs (keeps 60fps loop silky with zero React churn)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const rendererRef = useRef<FloorRenderer | null>(null);
  const world3dRef = useRef<World3DEngine | null>(null);
  const demoCtrlRef = useRef<DemoAudioController | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const meshRef = useRef<WebRTCMesh | null>(null);
  const liveKitRef = useRef<LiveKitVoiceClient | null>(null);
  const voiceRelayRef = useRef<VoiceRelayCapture | null>(null);
  const hasLiveKitRef = useRef(false);
  const hasTurnRef = useRef(false);
  const activeRoomIdRef = useRef(config.roomId);
  const mediaOwnerRef = useRef<Map<string, 'livekit' | 'p2p'>>(new Map());
  const peerFirstDesiredAtRef = useRef<Map<string, number>>(new Map());
  const maybeConnectLiveKitRef = useRef<() => void>(() => {});
  const remoteCarsRef = useRef<
    Map<
      string,
      {
        carId: string;
        driverId: string | null;
        targetX: number;
        targetY: number;
        targetRot: number;
        vx: number;
        vy: number;
        steerAngle: number;
        speedMps: number;
        driftIntensity: number;
        renderX: number;
        renderY: number;
        renderRot: number;
        updatedAt: number;
      }
    >
  >(new Map());

  const mapRef = useRef<MapDefinition>(map);
  mapRef.current = map;
  const mapVersionRef = useRef(mapVersion);
  mapVersionRef.current = mapVersion;

  const is3DRef = useRef(is3D);
  is3DRef.current = is3D;
  const buildModeRef = useRef(buildMode);
  buildModeRef.current = buildMode;
  const builderCfgRef = useRef(builderCfg);
  builderCfgRef.current = builderCfg;
  const selectedTargetRef = useRef<HitTarget | null>(selectedTarget);
  selectedTargetRef.current = selectedTarget;
  const eraseHoverRef = useRef<HitTarget | null>(null);
  const hoveredCornerRef = useRef<RectCorner | null>(null);
  const activeResizeCornerRef = useRef<RectCorner | null>(null);
  const resizeOpenHighlightsRef = useRef<OpenedWallHighlight[]>([]);
  const builderPreviewRef = useRef<BuilderPreview3D>({ kind: 'none' });
  const undoStackRef = useRef<CustomMapPatch[]>([]);
  const redoStackRef = useRef<CustomMapPatch[]>([]);
  const mapSyncTimerRef = useRef<number | null>(null);

  const navGridRef = useRef<NavGrid | null>(null);
  // Jump kinematics (vertical physics, coyote time, input buffer & landing dip)
  const jumpStateRef = useRef<JumpState>(createJumpState());
  const selfLandDipRef = useRef(0);
  const lastSentJumpYRef = useRef(0);
  const peerJumpRef = useRef<Map<string, { target: number; render: number }>>(new Map());
  const triggerJumpRef = useRef<() => void>(() => {});
  const wallChainAnchorRef = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    // Lazy-rebuild NavGrid only on click-to-walk so placing/erasing walls & props stays instant
    navGridRef.current = null;
    rendererRef.current?.invalidateCache();
  }, [map, mapVersion]);

  const localeRef = useRef(locale);
  localeRef.current = locale;
  const tRef = useRef(t);
  tRef.current = t;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const demoEnabledRef = useRef(demoEnabled);
  demoEnabledRef.current = demoEnabled;
  const panelTabRef = useRef(panelTab);
  panelTabRef.current = panelTab;

  const initialSpawn = useMemo(() => pickSafeSpawn(getMap(config.mapId)), [config.mapId]);

  const getDefaultYaw = (m: MapDefinition | MapId) => {
    const id = typeof m === 'string' ? m : m.id;
    // In classroom, spawn facing East-Northeast toward raised teacher step, curved desk, board & Window 2
    return id === 'classroom' ? Math.PI * 0.36 : 0;
  };

  const initialYaw = getDefaultYaw(config.mapId);

  const selfRef = useRef<RenderPeer>({
    id: 'self',
    name: config.name,
    color: config.color,
    emoji: config.emoji,
    x: initialSpawn.x,
    y: initialSpawn.y,
    renderX: initialSpawn.x,
    renderY: initialSpawn.y,
    facing: initialYaw - Math.PI / 2,
    renderFacing: initialYaw - Math.PI / 2,
    zoneId: null,
    status: 'available',
    micOn: config.micOn,
    camOn: config.camOn,
    screenOn: false,
    speaking: false,
    handRaised: false,
    sittingSeatId: null,
    audioLevel: 0,
    videoEl: null,
  });

  const peersRef = useRef<Map<string, RenderPeer>>(new Map());
  const remoteMediaRef = useRef<Map<string, RemoteMediaBundle>>(new Map());
  const remoteVideoElsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const activeDesiredPeersRef = useRef<Set<string>>(new Set());

  const localAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const localCamTrackRef = useRef<MediaStreamTrack | null>(null);
  const localScreenTrackRef = useRef<MediaStreamTrack | null>(null);
  const localScreenAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const localCamStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const localVideoElRef = useRef<HTMLVideoElement | null>(null);
  const [mutedBoards, setMutedBoards] = useState<Record<string, boolean>>({});
  const mutedBoardsRef = useRef<Record<string, boolean>>({});
  const toggleBoardMute = useCallback((boardId: string) => {
    setMutedBoards((prev) => {
      const next = { ...prev, [boardId]: !prev[boardId] };
      mutedBoardsRef.current = next;
      return next;
    });
  }, []);

  const micOnRef = useRef(config.micOn);
  const pttRef = useRef(false);
  const camOnRef = useRef(config.camOn);
  const screenOnRef = useRef(false);
  const lastZoneIdRef = useRef<string | null>(null);
  const selfElevRef = useRef<number>(
    getFloorElevation(mapRef.current, initialSpawn.x, initialSpawn.y),
  );
  const mapTitleRef = useRef<string>(mapTitle);
  mapTitleRef.current = mapTitle;

  const keysRef = useRef<Set<string>>(new Set());
  const joyVecRef = useRef<{ x: number; y: number; sprint: boolean }>({ x: 0, y: 0, sprint: false });
  const touchDriveRef = useRef<TouchDriveState>({
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
  });
  const pathRef = useRef<Waypoint[]>([]);
  const pendingSeatRef = useRef<SeatPoint | null>(null);
  const nearestSeatRef = useRef<SeatPoint | null>(null);
  const nearestDoorRef = useRef<{ id: string; isOpen: boolean } | null>(null);
  const nearestCarIdRef = useRef<string | null>(null);
  const nearestBoardIdRef = useRef<string | null>(null);
  const [liveBoards, setLiveBoards] = useState<Record<string, LiveBoardState>>({});
  const liveBoardsRef = useRef<Record<string, LiveBoardState>>({});
  const boardFallbackFramesRef = useRef<Record<string, string>>({});
  const [boardFallbackFrames, setBoardFallbackFrames] = useState<Record<string, string>>({});
  const activeCastBoardIdRef = useRef<string | null>(null);
  const [boardResolution, setBoardResolution] = useState<LiveBoardResolution>('1080p');
  const boardResolutionRef = useRef<LiveBoardResolution>('1080p');
  const [openBoardModal, setOpenBoardModal] = useState<{
    boardId: string;
    view: 'controls' | 'theater';
  } | null>(null);
  const openBoardModalRef = useRef<{ boardId: string; view: 'controls' | 'theater' } | null>(null);
  const iframeOverlayElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const remoteScreenMapRef = useRef<Map<string, MediaStream>>(new Map());
  const activeCarRef = useRef<CarDriveState | null>(null);
  const carCamManualUntilRef = useRef<number>(0);
  const carCamPresetRef = useRef<CarCamPreset>('cockpit');
  const carHeadlightsRef = useRef<boolean | null>(null);
  const carLastInputRef = useRef<{ throttle: number; brake: number; steer: number; handbrake: boolean }>({
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
  });
  const carLastHeadingRef = useRef<number>(0);
  const driftRaceRef = useRef<DriftRaceState | null>(null);
  const lastCarSyncAtRef = useRef<number>(0);
  const clickRippleRef = useRef<{ x: number; y: number; startedAt: number } | null>(null);
  const reactionsRef = useRef<ReactionEvent[]>([]);
  const hoveredPeerRef = useRef<string | null>(null);

  const cameraRef = useRef({
    x: initialSpawn.x,
    y: initialSpawn.y,
    zoom: typeof window !== 'undefined' && window.innerWidth < 640 ? 0.72 : 0.94,
    followSelf: true,
  });

  const getDefaultCameraDistance = (m: MapDefinition | MapId) => {
    const def = typeof m === 'string' ? getMap(m) : m;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
    if (def.id === 'blank') return 23;
    if (def.id === 'classroom') return isMobile ? 20 : 15.5;
    return isMobile ? 20 : 15.5;
  };

  const getCameraZoomBounds = (m: MapDefinition) => ({
    min: 4,
    max: m.width > 4096 || m.height > 4096 ? 135 : 52,
  });

  const camera3DRef = useRef<Camera3DState>({
    mode: startsBuilding ? 'orbit' : 'first_person',
    targetX: initialSpawn.x,
    targetY: initialSpawn.y,
    yaw: initialYaw,
    pitch: startsBuilding ? 0.94 : config.mapId === 'classroom' ? 0.8 : 0.78,
    distance: startsBuilding ? 24 : getDefaultCameraDistance(config.mapId),
    fpPitch: -0.02,
    followSelf: true,
  });

  const dragRef = useRef<{
    active: boolean;
    mode:
      | 'pan'
      | 'orbit'
      | 'build_wall'
      | 'build_plaster'
      | 'build_rect'
      | 'build_dais'
      | 'build_board'
      | 'build_wall_window'
      | 'build_move'
      | 'build_resize_room'
      | 'build_erase';
    moved: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    worldStartX: number;
    worldStartY: number;
    camStartX: number;
    camStartY: number;
    yawStart: number;
    pitchStart: number;
    fpPitchStart: number;
    moveTarget: HitTarget | null;
    moveOrigX: number;
    moveOrigY: number;
    moveOrigX2?: number;
    moveOrigY2?: number;
    moveLastSnapX?: number;
    moveLastSnapY?: number;
    movePending?: boolean;
    moveRecordedUndo: boolean;
    eraseAllowSurface?: boolean;
    resizeCorner?: RectCorner;
    resizeSnapshot?: RoomResizeSnapshot;
    resizeLastRect?: RoomRect;
    resizeLastCommitMs?: number;
    plasterWallId?: string;
    plasterSide?: WallPlasterSide;
    plasterStartU?: number;
    plasterStartV?: number;
    plasterEffLenPx?: number;
    winSpanS1?: number;
    winSpanS2?: number;
    winDragSillM?: number;
    winDragHeightM?: number;
  }>({
    active: false,
    mode: 'pan',
    moved: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    worldStartX: 0,
    worldStartY: 0,
    camStartX: 0,
    camStartY: 0,
    yawStart: 0,
    pitchStart: 0.78,
    fpPitchStart: 0,
    moveTarget: null,
    moveOrigX: 0,
    moveOrigY: 0,
    moveRecordedUndo: false,
  });

  const lookRef = useRef({
    lastX: 0,
    lastY: 0,
    lastAt: 0,
    velYaw: 0,
    velPitch: 0,
  });
  const moveVelRef = useRef({ x: 0, y: 0 });

  const lastSentMoveRef = useRef({
    x: -1,
    y: -1,
    elevM: -1,
    facing: 0,
    zoneId: null as string | null,
    seat: null as string | null,
    at: 0,
  });
  const lastSpeakingSentRef = useRef(false);

  const pushToast = useCallback((text: string, action?: ToastItem['action']) => {
    const id = Math.random().toString(36).slice(2, 10);
    setToasts((prev) => [...prev.slice(-1), { id, text, action }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const sendWs = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const walkTo = useCallback((targetX: number, targetY: number, seat?: SeatPoint | null) => {
    const self = selfRef.current;
    self.sittingSeatId = null;
    pendingSeatRef.current = seat ?? null;

    const currentMap = mapRef.current;
    const clampedX = Math.max(currentMap.outerBounds.x + 28, Math.min(currentMap.outerBounds.x + currentMap.outerBounds.w - 28, targetX));
    const clampedY = Math.max(currentMap.outerBounds.y + 28, Math.min(currentMap.outerBounds.y + currentMap.outerBounds.h - 28, targetY));

    if (!navGridRef.current) {
      navGridRef.current = new NavGrid(currentMap);
    }
    const path = navGridRef.current.findPath(self.x, self.y, clampedX, clampedY);
    if (path.length > 0) {
      pathRef.current = path;
      cameraRef.current.followSelf = true;
      camera3DRef.current.followSelf = true;
      clickRippleRef.current = { x: clampedX, y: clampedY, startedAt: performance.now() };
    }
  }, []);

  // Broadcast custom 3D map edits to everyone in the room (immediate or debounced during drag)
  const broadcastMapPatch = useCallback(
    (nextMap: MapDefinition, immediate = true) => {
      const send = () => {
        sendWs({ type: 'update_map', customMap: toCustomMapPatch(nextMap) });
      };
      if (mapSyncTimerRef.current !== null) {
        window.clearTimeout(mapSyncTimerRef.current);
        mapSyncTimerRef.current = null;
      }
      if (immediate) {
        send();
      } else {
        mapSyncTimerRef.current = window.setTimeout(() => {
          mapSyncTimerRef.current = null;
          send();
        }, 160);
      }
    },
    [sendWs],
  );

  // Cleanly mutate the editable map, record undo snapshot, refresh collisions/nav, and sync over WS
  const mutateMap = useCallback(
    (
      updater: (draft: MapDefinition) => void,
      opts?: { recordUndo?: boolean; broadcast?: 'immediate' | 'debounce' | 'none' },
    ) => {
      const recordUndo = opts?.recordUndo ?? true;
      const broadcast = opts?.broadcast ?? 'immediate';

      if (recordUndo) {
        undoStackRef.current.push(toCustomMapPatch(mapRef.current));
        if (undoStackRef.current.length > 40) undoStackRef.current.shift();
        redoStackRef.current = [];
        setUndoCount(undoStackRef.current.length);
        setRedoCount(0);
      }

      const draft = cloneMap(mapRef.current);
      updater(draft);
      // Keep demo bots' zoneId consistent with edited private/stage zones
      draft.demoSources = draft.demoSources.map((ds) => {
        const z = findZoneAt(draft, ds.x, ds.y);
        return { ...ds, zoneId: z ? z.id : null };
      });

      mapRef.current = draft;
      mapVersionRef.current += 1;
      setMap(draft);
      setMapVersion(mapVersionRef.current);

      // Gently nudge local avatar out if a wall/table was placed on top of them
      const curLvl = elevationToStoryLevel(selfElevRef.current, draft);
      const pushed = resolveCollisions(draft, selfRef.current.x, selfRef.current.y, undefined, curLvl);
      selfRef.current.x = pushed.x;
      selfRef.current.y = pushed.y;

      if (broadcast === 'immediate') broadcastMapPatch(draft, true);
      else if (broadcast === 'debounce') broadcastMapPatch(draft, false);
    },
    [broadcastMapPatch],
  );

  const handleUndo = useCallback(() => {
    const snap = undoStackRef.current.pop();
    if (!snap) return;
    redoStackRef.current.push(toCustomMapPatch(mapRef.current));
    const restored = applyCustomMapPatch(snap);
    const doorOnly = areMapsIdenticalExceptDoors(mapRef.current, restored);
    mapRef.current = restored;
    if (doorOnly) {
      navGridRef.current = null;
      rendererRef.current?.invalidateCache();
      world3dRef.current?.syncDoorStates(restored);
      setMap(restored);
    } else {
      mapVersionRef.current += 1;
      setMap(restored);
      setMapVersion(mapVersionRef.current);
      setSelectedTarget(null);
    }
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    broadcastMapPatch(restored, true);
  }, [broadcastMapPatch]);

  const handleRedo = useCallback(() => {
    const snap = redoStackRef.current.pop();
    if (!snap) return;
    undoStackRef.current.push(toCustomMapPatch(mapRef.current));
    const restored = applyCustomMapPatch(snap);
    const doorOnly = areMapsIdenticalExceptDoors(mapRef.current, restored);
    mapRef.current = restored;
    if (doorOnly) {
      navGridRef.current = null;
      rendererRef.current?.invalidateCache();
      world3dRef.current?.syncDoorStates(restored);
      setMap(restored);
    } else {
      mapVersionRef.current += 1;
      setMap(restored);
      setMapVersion(mapVersionRef.current);
      setSelectedTarget(null);
    }
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    broadcastMapPatch(restored, true);
  }, [broadcastMapPatch]);

  const deleteHitTarget = useCallback(
    (target: HitTarget, opts?: { recordUndo?: boolean; broadcast?: 'immediate' | 'debounce' | 'none' }) => {
      mutateMap(
        (draft) => {
          if (target.kind === 'furniture') {
            draft.furniture = draft.furniture.filter((f) => f.id !== target.id);
          } else if (target.kind === 'seat') {
            draft.seats = draft.seats.filter((s) => s.id !== target.id);
            if (selfRef.current.sittingSeatId === target.id) {
              selfRef.current.sittingSeatId = null;
            }
          } else if (target.kind === 'wall') {
            draft.walls = draft.walls.filter((w) => w.id !== target.id);
          } else if (target.kind === 'zone') {
            draft.zones = draft.zones.filter((z) => z.id !== target.id);
          } else if (target.kind === 'floor' && target.index >= 1) {
            draft.floors.splice(target.index, 1);
          }
        },
        {
          recordUndo: opts?.recordUndo ?? true,
          broadcast: opts?.broadcast ?? 'immediate',
        },
      );
      setSelectedTarget((prev) =>
        prev && JSON.stringify(prev) === JSON.stringify(target) ? null : prev,
      );
      eraseHoverRef.current = null;
    },
    [mutateMap],
  );

  const handleChangeSelectedWallMaterial = useCallback(
    (material: WallMaterial, framedWindow = false) => {
      const sel = selectedTargetRef.current;
      if (!sel || sel.kind !== 'wall') return;
      const wp = WALL_PRESETS.find((p) => p.material === material) ?? WALL_PRESETS[0];
      let nextId = sel.id;
      mutateMap((draft) => {
        const w = draft.walls.find((it) => it.id === sel.id);
        if (!w) return;
        w.material = wp.material;
        w.thickness = framedWindow ? 12 : wp.thickness;
        w.occlusionHz = wp.occlusionHz;
        w.attenuation = wp.attenuation;
        if (framedWindow && !w.id.startsWith('win_')) {
          w.id = makeId('win_u');
          nextId = w.id;
        } else if (!framedWindow && w.id.startsWith('win_')) {
          w.id = makeId('wall');
          nextId = w.id;
        }
      });
      if (nextId !== sel.id) {
        setSelectedTarget({ kind: 'wall', id: nextId });
      }
    },
    [mutateMap],
  );

  const handleRotateAction = useCallback(() => {
    const sel = selectedTargetRef.current;
    if (buildModeRef.current && builderCfgRef.current.tool === 'select' && sel) {
      if (sel.kind === 'furniture') {
        mutateMap((draft) => {
          const f = draft.furniture.find((it) => it.id === sel.id);
          if (f) f.rotation = ((f.rotation ?? 0) + Math.PI / 4) % (Math.PI * 2);
        });
        return;
      }
      if (sel.kind === 'seat') {
        mutateMap((draft) => {
          const s = draft.seats.find((it) => it.id === sel.id);
          if (s) s.facing = (s.facing + Math.PI / 4) % (Math.PI * 2);
        });
        return;
      }
    }
    setBuilderCfg((prev) => ({
      ...prev,
      rotationRad: (prev.rotationRad + Math.PI / 4) % (Math.PI * 2),
    }));
  }, [mutateMap]);

  const handleRecolorSelected = useCallback(
    (hex: string) => {
      const sel = selectedTargetRef.current;
      if (!sel) return;
      if (sel.kind === 'furniture') {
        mutateMap((draft) => {
          const f = draft.furniture.find((it) => it.id === sel.id);
          if (f) f.color = hex;
        });
      } else if (sel.kind === 'seat') {
        mutateMap((draft) => {
          const s = draft.seats.find((it) => it.id === sel.id);
          if (s) s.color = hex;
        });
      } else if (sel.kind === 'wall') {
        mutateMap((draft) => {
          const w = draft.walls.find((it) => it.id === sel.id);
          if (w) w.color = hex || undefined;
        });
      }
    },
    [mutateMap],
  );

  const handleChangeSelectedWallHeight = useCallback(
    (heightM: number) => {
      const sel = selectedTargetRef.current;
      if (!sel || sel.kind !== 'wall') return;
      const clamped = Math.max(0.8, Math.min(6.5, Number(heightM.toFixed(2))));
      mutateMap((draft) => {
        const w = draft.walls.find((it) => it.id === sel.id);
        if (w) w.heightM = clamped;
      });
    },
    [mutateMap],
  );

  const handleChangeLighting = useCallback(
    (mood: LightingMood) => {
      mutateMap((draft) => {
        draft.lighting = mood;
      });
    },
    [mutateMap],
  );

  const handleClearInterior = useCallback(() => {
    mutateMap((draft) => {
      draft.walls = draft.walls.filter((w) => w.id.includes('outer_'));
      draft.furniture = [];
      draft.seats = [];
      draft.zones = [];
      if (draft.floors.length > 1) {
        draft.floors = [draft.floors[0]];
      }
    });
    setSelectedTarget(null);
  }, [mutateMap]);

  const handleClearAllZero = useCallback(() => {
    mutateMap((draft) => {
      draft.id = 'blank';
      draft.walls = [];
      draft.furniture = [];
      draft.seats = [];
      draft.zones = [];
      draft.windows = [];
      draft.hints = [];
      draft.demoSources = [];
      if (draft.floors.length > 0) {
        draft.floors = [
          {
            ...draft.floors[0],
            id: 'base-floor',
            x: 64,
            y: 64,
            w: 1920,
            h: 1216,
          },
        ];
      }
    });
    setSelectedTarget(null);
    selfRef.current.sittingSeatId = null;
  }, [mutateMap]);

  const handleCreateScratchMap = useCallback(
    (opts: ScratchMapOptions) => {
      undoStackRef.current.push(toCustomMapPatch(mapRef.current));
      redoStackRef.current = [];
      setUndoCount(undoStackRef.current.length);
      setRedoCount(0);
      const fresh = createScratchMap(opts);
      setMapTitle(opts.title ?? '');
      selfElevRef.current = 0;
      setOnFloor2(false);
      mapRef.current = fresh;
      mapVersionRef.current += 1;
      setMap(fresh);
      setMapVersion(mapVersionRef.current);
      setSelectedTarget(null);
      selfRef.current.sittingSeatId = null;
      selfRef.current.x = fresh.defaultSpawn.x;
      selfRef.current.y = fresh.defaultSpawn.y;
      selfRef.current.renderX = fresh.defaultSpawn.x;
      selfRef.current.renderY = fresh.defaultSpawn.y;
      camera3DRef.current.mode = 'orbit';
      camera3DRef.current.targetX = fresh.defaultSpawn.x;
      camera3DRef.current.targetY = fresh.defaultSpawn.y;
      camera3DRef.current.pitch = 0.94;
      camera3DRef.current.distance = 25;
      setCameraMode('orbit');
      setBuildMode(true);
      setDemoEnabled(Boolean(opts.includeTestBot));
      setBuilderCfg((prev) => ({
        ...prev,
        tool: opts.layout === 'single_shell' ? 'furniture' : 'room',
      }));
      setScratchModalOpen(false);
      broadcastMapPatch(fresh, true);
      pushToast(
        locale === 'fa'
          ? `مپ «${fresh.nameFa}» آماده ساخت از صفر است`
          : `New blank map "${fresh.nameEn}" is ready`,
      );
    },
    [broadcastMapPatch, locale, pushToast],
  );

  const handleDuplicateSelected = useCallback(() => {
    const sel = selectedTargetRef.current;
    if (!sel) return;
    if (sel.kind === 'furniture') {
      const orig = mapRef.current.furniture.find((it) => it.id === sel.id);
      if (!orig) return;
      const copy: FurnitureItem = {
        ...orig,
        id: makeId('item'),
        x: Math.min(mapRef.current.width - orig.w - 32, orig.x + 32),
        y: Math.min(mapRef.current.height - orig.h - 32, orig.y + 32),
      };
      const pairedSeats = builderCfgRef.current.autoSeats ? buildAutoSeatsForFurniture(copy) : [];
      mutateMap((draft) => {
        draft.furniture.push(copy);
        if (pairedSeats.length > 0) draft.seats.push(...pairedSeats);
      });
      setSelectedTarget({ kind: 'furniture', id: copy.id });
    } else if (sel.kind === 'seat') {
      const orig = mapRef.current.seats.find((it) => it.id === sel.id);
      if (!orig) return;
      const copy: SeatPoint = {
        ...orig,
        id: makeId('seat'),
        x: Math.min(mapRef.current.width - 48, orig.x + 32),
        y: Math.min(mapRef.current.height - 48, orig.y + 32),
      };
      mutateMap((draft) => {
        draft.seats.push(copy);
      });
      setSelectedTarget({ kind: 'seat', id: copy.id });
    }
  }, [mutateMap]);

  const handleResizeSelected = useCallback(
    (dw: number, dh: number) => {
      const sel = selectedTargetRef.current;
      if (!sel) return;
      let openedCount = 0;
      let fallbackFloorIdx = -1;
      mutateMap((draft) => {
        if (sel.kind === 'furniture') {
          const f = draft.furniture.find((it) => it.id === sel.id);
          if (!f) return;
          f.w = Math.max(20, Math.min(800, f.w + dw));
          f.h = Math.max(12, Math.min(800, f.h + dh));
          return;
        }
        const roomInfo = resolveResizableBounds(draft, sel);
        if (roomInfo && roomInfo.kind === 'room') {
          const snap = captureRoomResizeSnapshot(draft, roomInfo);
          if (snap) {
            const nextRect: RoomRect = {
              x: snap.origRect.x,
              y: snap.origRect.y,
              w: Math.max(96, Math.min(2400, snap.origRect.w + dw * 2)),
              h: Math.max(96, Math.min(2400, snap.origRect.h + dh * 2)),
              level: snap.origRect.level,
            };
            const res = computeResizedRoomFromSnapshot(snap, nextRect);
            if (res.floor && snap.floorIndex >= 1 && draft.floors[snap.floorIndex]) {
              draft.floors[snap.floorIndex] = res.floor;
            }
            if (res.zone && snap.zoneId) {
              const zi = draft.zones.findIndex((z) => z.id === snap.zoneId);
              if (zi >= 0) draft.zones[zi] = res.zone;
            }
            if (builderCfgRef.current.roomAutoMerge) {
              const merged = mergeRoomWalls({
                existingWalls: res.foreignWalls,
                existingFloors: draft.floors,
                existingFurniture: res.furniture,
                newRoomRect: nextRect,
                newRoomWalls: res.roomWalls,
                ignoreFloorIndex: snap.floorIndex,
                ignoreCollinearWallIds: snap.preExistingTouchedWallIds,
              });
              draft.walls = [...merged.existingWalls, ...merged.newRoomWalls];
              draft.furniture = merged.existingFurniture;
              openedCount = merged.openedCount;
              if (sel.kind === 'wall' && !draft.walls.some((w) => w.id === sel.id)) {
                fallbackFloorIdx = snap.floorIndex;
              }
            } else {
              draft.walls = [...res.foreignWalls, ...res.roomWalls];
              draft.furniture = res.furniture;
            }
            return;
          }
        }
        if (sel.kind === 'zone') {
          const z = draft.zones.find((it) => it.id === sel.id);
          if (!z) return;
          z.w = Math.max(64, Math.min(2400, z.w + dw * 2));
          z.h = Math.max(64, Math.min(2400, z.h + dh * 2));
          if (z.labelPos) z.labelPos = { x: z.x + z.w / 2, y: z.y + 26 };
        } else if (sel.kind === 'floor' && sel.index >= 1) {
          const fl = draft.floors[sel.index];
          if (!fl) return;
          fl.w = Math.max(48, Math.min(2400, fl.w + dw * 2));
          fl.h = Math.max(48, Math.min(2400, fl.h + dh * 2));
        }
      });
      if (fallbackFloorIdx >= 1) {
        setSelectedTarget({ kind: 'floor', index: fallbackFloorIdx });
      }
      if (openedCount > 0) {
        pushToast(tRef.current.builder.wallOpenedToast(openedCount));
      }
    },
    [mutateMap, pushToast],
  );

  const handleSaveWorld = useCallback(
    (name: string) => {
      const list = saveWorldLocally(name, mapRef.current);
      setSavedWorlds(list);
      pushToast(tRef.current.toasts.worldSaved(name));
    },
    [pushToast],
  );

  const handleLoadSavedWorld = useCallback(
    (entry: SavedLocalWorld) => {
      undoStackRef.current.push(toCustomMapPatch(mapRef.current));
      redoStackRef.current = [];
      setUndoCount(undoStackRef.current.length);
      setRedoCount(0);
      const loaded = applyCustomMapPatch(entry.patch);
      setMapTitle(entry.title);
      selfElevRef.current = 0;
      setOnFloor2(false);
      mapRef.current = loaded;
      mapVersionRef.current += 1;
      setMap(loaded);
      setMapVersion(mapVersionRef.current);
      setSelectedTarget(null);
      broadcastMapPatch(loaded, true);
      pushToast(tRef.current.toasts.worldLoaded(entry.title));
    },
    [broadcastMapPatch, pushToast],
  );

  const handleDeleteSavedWorld = useCallback((id: string) => {
    setSavedWorlds(deleteSavedWorld(id));
  }, []);

  const handleExportJson = useCallback(() => {
    const title =
      mapTitleRef.current.trim() ||
      (localeRef.current === 'fa' ? mapRef.current.nameFa : mapRef.current.nameEn) ||
      roomId;
    const json = serializeMapFile(mapRef.current, title);
    const fileName = buildMapFileName(title);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    pushToast(tRef.current.toasts.worldExported(fileName));
  }, [pushToast, roomId]);

  const handleImportJson = useCallback(
    (rawText: string) => {
      const parsed = parseMapFile(rawText);
      if (!parsed) {
        pushToast(tRef.current.toasts.worldImportFailed);
        return;
      }
      undoStackRef.current.push(toCustomMapPatch(mapRef.current));
      redoStackRef.current = [];
      setUndoCount(undoStackRef.current.length);
      setRedoCount(0);
      const loaded = applyCustomMapPatch(parsed.patch);
      selfElevRef.current = 0;
      setOnFloor2(false);
      setMapTitle(parsed.title);
      mapRef.current = loaded;
      mapVersionRef.current += 1;
      setMap(loaded);
      setMapVersion(mapVersionRef.current);
      setSelectedTarget(null);
      setScratchModalOpen(false);
      broadcastMapPatch(loaded, true);
      pushToast(
        tRef.current.toasts.worldImportedNamed(
          parsed.title,
          loaded.walls.length,
          loaded.furniture.length,
        ),
      );
    },
    [broadcastMapPatch, pushToast],
  );

  const toggleBuildMode = useCallback(() => {
    if (isPlayOnly) return;
    setBuildMode((prev) => {
      const next = !prev;
      if (next) {
        if (typeof document !== 'undefined' && document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        preBuildCamModeRef.current = camera3DRef.current.mode;
        // Elevate camera gently for effortless architectural designing
        if (camera3DRef.current.mode === 'first_person') {
          camera3DRef.current.mode = 'orbit';
          setCameraMode('orbit');
        }
        camera3DRef.current.pitch = Math.max(camera3DRef.current.pitch, 0.88);
        const minBuildDist = mapRef.current.id === 'classroom' ? 19 : 21;
        camera3DRef.current.distance = Math.max(camera3DRef.current.distance, minBuildDist);
        // Auto-sync active buildLevel to the story the avatar is currently standing on
        // so entering Build Mode on Floor 2 / Rooftop immediately builds on that floor!
        const avatarLvl = elevationToStoryLevel(selfElevRef.current, mapRef.current);
        wallChainAnchorRef.current = null;
        if (avatarLvl !== builderCfgRef.current.buildLevel || (avatarLvl >= 1 && !builderCfgRef.current.showUpperFloor)) {
          const synced: BuilderConfig = {
            ...builderCfgRef.current,
            buildLevel: avatarLvl,
            ...(avatarLvl >= 1 ? { showUpperFloor: true } : {}),
          };
          builderCfgRef.current = synced;
          setBuilderCfg(synced);
          if (avatarLvl >= 1) {
            const planeY = getStoryBuildPlaneY(mapRef.current, avatarLvl);
            const planeStr = Number.isInteger(planeY) ? `${planeY}` : planeY.toFixed(2).replace(/0$/, '');
            pushToast(
              locale === 'fa'
                ? avatarLvl === 2
                  ? `🏗️ ساخت روی پشت‌بام (+${planeStr}m) فعال شد`
                  : `🏗️ ساخت روی طبقه ۲ (+${planeStr}m) فعال شد`
                : avatarLvl === 2
                  ? `🏗️ Building on Rooftop (+${planeStr}m)`
                  : `🏗️ Building on Floor 2 (+${planeStr}m)`,
            );
          }
        }
        setPanelTab(null);
      } else {
        builderPreviewRef.current = { kind: 'none' };
        eraseHoverRef.current = null;
        wallChainAnchorRef.current = null;
        setEraseHoverLabel(null);
        setIsTopDown(false);
        setSelectedTarget(null);
        // On a limitless open map, if user built far from where their avatar started,
        // move avatar safely right to where the build camera is looking so they walk inside!
        const curMap = mapRef.current;
        const cam = camera3DRef.current;
        const self = selfRef.current;
        if (
          (curMap.width > 4096 || curMap.height > 4096) &&
          Math.hypot(cam.targetX - self.x, cam.targetY - self.y) > 420
        ) {
          const exitLvl = elevationToStoryLevel(selfElevRef.current, curMap);
          const safe = resolveCollisions(curMap, cam.targetX, cam.targetY, undefined, exitLvl);
          self.x = safe.x;
          self.y = safe.y;
          self.renderX = safe.x;
          self.renderY = safe.y;
          pathRef.current = [];
        }
        camera3DRef.current.followSelf = true;
        if (preBuildCamModeRef.current === 'first_person') {
          camera3DRef.current.mode = 'first_person';
          camera3DRef.current.fpPitch = -0.02;
          setCameraMode('first_person');
        }
      }
      return next;
    });
  }, [locale, pushToast]);

  const toggleTopDownView = useCallback(() => {
    const cam = camera3DRef.current;
    setIsTopDown((prev) => {
      const next = !prev;
      if (next) {
        cam.pitch = 1.49;
        cam.distance = Math.max(cam.distance, 30);
      } else {
        cam.pitch = 0.88;
      }
      return next;
    });
  }, []);

  const toggleDoorOpen = useCallback(
    (doorId: string, recordUndo = false) => {
      const curMap = mapRef.current;
      const idx = curMap.furniture.findIndex((f) => f.id === doorId && isDoorKind(f.kind));
      if (idx === -1) return;

      if (recordUndo) {
        undoStackRef.current.push(toCustomMapPatch(curMap));
        if (undoStackRef.current.length > 40) undoStackRef.current.shift();
        redoStackRef.current = [];
        setUndoCount(undoStackRef.current.length);
        setRedoCount(0);
      }

      const prevItem = curMap.furniture[idx];
      const nextOpen = prevItem.doorOpen === false;

      // Fast ZERO-REBUILD update: flip `doorOpen` without bumping `mapVersion` so World3DEngine
      // smoothly rotates ONLY this door's hinge pivot on the GPU (no rebuildMap hitch!).
      const nextItem = { ...prevItem };
      if (nextOpen) {
        delete nextItem.doorOpen;
      } else {
        nextItem.doorOpen = false;
      }
      curMap.furniture[idx] = nextItem;
      navGridRef.current = null;
      rendererRef.current?.invalidateCache();
      world3dRef.current?.setDoorOpen(doorId, nextOpen);

      if (buildModeRef.current) {
        // Refresh sidebar door toggle label while keeping `mapVersion` untouched
        setMap({ ...curMap, furniture: curMap.furniture.slice() });
      }

      if (!nextOpen) {
        // Clear any queued auto-walk path & nudge local avatar out if standing directly in the doorway
        pathRef.current = [];
        const curLvl = elevationToStoryLevel(selfElevRef.current, curMap);
        const pushed = resolveCollisions(curMap, selfRef.current.x, selfRef.current.y, undefined, curLvl);
        selfRef.current.x = pushed.x;
        selfRef.current.y = pushed.y;
      }

      if (nearestDoorRef.current && nearestDoorRef.current.id === doorId) {
        nearestDoorRef.current = { id: doorId, isOpen: nextOpen };
        setHud((prev) => ({ ...prev, nearDoor: { id: doorId, isOpen: nextOpen } }));
      }

      // Send tiny ~60-byte `door_toggle` message instead of serializing the entire 126KB map!
      sendWs({ type: 'door_toggle', doorId, open: nextOpen });
      const toggledDoor = curMap.furniture.find((f) => f.id === doorId);
      const isMetalDoor = Boolean(toggledDoor && toggledDoor.kind.startsWith('iron'));
      gameAudioRef.current?.attachContext(audioEngine.getContext());
      gameAudioRef.current?.playDoor(nextOpen, isMetalDoor, 0);

      pushToast(
        nextOpen
          ? locale === 'fa'
            ? '🚪 در باز شد'
            : '🚪 Door opened'
          : locale === 'fa'
            ? '🚪 در بسته شد'
            : '🚪 Door closed',
      );
    },
    [sendWs, pushToast, locale],
  );

  const toggleDoorOpenRef = useRef(toggleDoorOpen);
  useEffect(() => {
    toggleDoorOpenRef.current = toggleDoorOpen;
  }, [toggleDoorOpen]);

  // Jump button / Space key entry point (buffered so early presses still fire on landing)
  useEffect(() => {
    triggerJumpRef.current = () => {
      if (buildModeRef.current || activeCarRef.current || selfRef.current.sittingSeatId) return;
      requestJump(jumpStateRef.current);
    };
  }, []);

  const ensureDriftRaceState = useCallback((): DriftRaceState => {
    if (driftRaceRef.current) return driftRaceRef.current;
    let seed: { bestLapMs?: number | null; bestDriftCombo?: number } | undefined;
    try {
      const saved = window.localStorage.getItem('openfloor_drift_records_v1');
      if (saved) seed = JSON.parse(saved);
    } catch {
      // ignore storage failure in private browsing
    }
    const created = createDriftRaceState(seed);
    driftRaceRef.current = created;
    return created;
  }, []);

  const persistDriftRecords = useCallback((st: DriftRaceState) => {
    try {
      window.localStorage.setItem(
        'openfloor_drift_records_v1',
        JSON.stringify({ bestLapMs: st.bestLapMs, bestDriftCombo: st.bestDriftCombo }),
      );
    } catch {
      // ignore
    }
  }, []);

  const buildDrivingHudSnapshot = useCallback(
    (st: CarDriveState, nowMs: number): DrivingCarHudData => {
      const curMap = mapRef.current;
      const race = ensureDriftRaceState();
      const inp = carLastInputRef.current;
      const spec = CAR_SPECS[st.carKind];
      const { rpmNorm, gearLabel } = computeCarGaugeTelemetry(
        st.speedMps,
        st.forwardSpeedMps,
        spec.maxFwdMps,
        st.reversing,
        inp.throttle,
        inp.handbrake,
      );
      const mood = curMap.lighting ?? 'day';
      const lightsOn =
        carHeadlightsRef.current !== null
          ? carHeadlightsRef.current
          : mood === 'night' || mood === 'sunset';
      const otherCars: Array<{ id: string; x: number; y: number }> = [];
      if (race.inPark) {
        for (const f of curMap.furniture) {
          if (f.id === st.carId || !isDrivableCarKind(f.kind)) continue;
          const rc = remoteCarsRef.current.get(f.id);
          otherCars.push({
            id: f.id,
            x: rc ? rc.renderX : f.x + f.w * 0.5,
            y: rc ? rc.renderY : f.y + f.h * 0.5,
          });
        }
      }
      return {
        carKind: st.carKind,
        speedKmh: Math.round(st.speedMps * 3.6 * 1.45),
        rpmNorm: Math.round(rpmNorm * 50) / 50,
        gearLabel,
        driftIntensity: Math.round(st.driftIntensity * 25) / 25,
        driftScore: st.driftScore,
        driftCooldownNorm: Math.max(0, Math.min(1, st.driftCooldown / 1.6)),
        slipAngleDeg: Math.min(89, Math.round((Math.abs(st.slipAngle) * 180) / Math.PI)),
        reversing: st.reversing,
        braking: st.braking,
        handbrake: inp.handbrake,
        throttle: Math.round(inp.throttle * 10) / 10,
        steer: Math.round(inp.steer * 10) / 10,
        headlightsOn: lightsOn,
        camPreset: carCamPresetRef.current,
        hasTrack: hasDriftTrack(curMap),
        inPark: race.inPark,
        zone: race.zone,
        lapActive: race.lapActive,
        lapNumber: race.lapNumber,
        currentLapMs: race.currentLapMs,
        lastLapMs: race.lastLapMs,
        bestLapMs: race.bestLapMs,
        lastLapDeltaMs: race.lastLapDeltaMs,
        checkpointsHit: race.checkpointsHit,
        totalCheckpoints: race.totalCheckpoints,
        lapDriftScore: race.lapDriftScore,
        bestDriftCombo: race.bestDriftCombo,
        totalDriftScore: race.totalDriftScore,
        lastBankedDrift: race.lastBankedDrift,
        showBankedPopup: race.lastBankedAtMs > 0 && nowMs - race.lastBankedAtMs < 2400,
        showLapPopup: race.lastLapCompletedAtMs > 0 && nowMs - race.lastLapCompletedAtMs < 4200,
        lastLapWasBest: race.lastLapWasBest,
        countdownPhase: race.countdownPhase,
        selfX: Math.round(st.x),
        selfY: Math.round(st.y),
        heading: Number(st.heading.toFixed(2)),
        otherCars,
      };
    },
    [ensureDriftRaceState],
  );

  const applyCarCamPreset = useCallback(
    (nextPreset: CarCamPreset, announce = false) => {
      carCamPresetRef.current = nextPreset;
      const cam3d = camera3DRef.current;
      const st = activeCarRef.current;
      const wantMode: CameraMode =
        nextPreset === 'cockpit' || nextPreset === 'hood' ? 'first_person' : 'orbit';
      cam3d.mode = wantMode;
      preBuildCamModeRef.current = wantMode;
      cam3d.followSelf = true;
      if (st) {
        cam3d.yaw = st.heading + Math.PI / 2;
      }
      if (wantMode === 'first_person') {
        cam3d.fpPitch = nextPreset === 'hood' ? -0.045 : -0.028;
      } else {
        if (typeof document !== 'undefined' && document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        cam3d.distance = nextPreset === 'chase_far' ? 11.4 : 7.8;
        cam3d.pitch = nextPreset === 'chase_far' ? 0.34 : 0.27;
      }
      carCamManualUntilRef.current = 0;
      setCameraMode(wantMode);
      if (announce) {
        pushToast(`📷 ${getCamPresetLabel(nextPreset, locale)}`);
      }
    },
    [locale, pushToast],
  );

  const cycleCarCamPreset = useCallback(() => {
    if (!is3DRef.current) return;
    const order: CarCamPreset[] = ['cockpit', 'hood', 'chase_near', 'chase_far'];
    const idx = order.indexOf(carCamPresetRef.current);
    const next = order[(idx + 1) % order.length];
    applyCarCamPreset(next, true);
  }, [applyCarCamPreset]);

  const toggleCarHeadlights = useCallback(() => {
    const mood = mapRef.current.lighting ?? 'day';
    const current =
      carHeadlightsRef.current !== null
        ? carHeadlightsRef.current
        : mood === 'night' || mood === 'sunset';
    const next = !current;
    carHeadlightsRef.current = next;
    pushToast(
      next
        ? locale === 'fa'
          ? '💡 چراغ‌های جلو روشن شد'
          : '💡 Headlights ON'
        : locale === 'fa'
          ? '💡 چراغ‌های جلو خاموش شد'
          : '💡 Headlights OFF',
    );
  }, [locale, pushToast]);

  const placeActiveCarAtPose = useCallback(
    (pose: { x: number; y: number; heading: number }) => {
      const st = activeCarRef.current;
      if (!st) return;
      st.x = pose.x;
      st.y = pose.y;
      st.heading = pose.heading;
      st.vx = 0;
      st.vy = 0;
      st.angularVel = 0;
      st.steerAngle = 0;
      st.forwardSpeedMps = 0;
      st.speedMps = 0;
      st.lateralSpeedMps = 0;
      st.slipAngle = 0;
      st.driftIntensity = 0;
      st.driftScore = 0;
      st.driftCooldown = 0;
      st.bodyRoll = 0;
      st.bodyPitch = 0;
      st.level = 0;
      carLastHeadingRef.current = pose.heading;

      const curMap = mapRef.current;
      const carFurn = curMap.furniture.find((f) => f.id === st.carId);
      if (carFurn) {
        carFurn.x = st.x - carFurn.w * 0.5;
        carFurn.y = st.y - carFurn.h * 0.5;
        carFurn.rotation = st.heading;
        rendererRef.current?.invalidateCache();
      }
      const cam3d = camera3DRef.current;
      cam3d.yaw = st.heading + Math.PI / 2;
      carCamManualUntilRef.current = 0;
      cameraRef.current.x = st.x;
      cameraRef.current.y = st.y;
      sendWs({
        type: 'car_pose',
        carId: st.carId,
        x: Number(st.x.toFixed(1)),
        y: Number(st.y.toFixed(1)),
        rotation: Number(st.heading.toFixed(4)),
        vx: 0,
        vy: 0,
        steerAngle: 0,
        speedMps: 0,
        driftIntensity: 0,
        driving: true,
      });
    },
    [sendWs],
  );

  const pickFreeGridPose = useCallback(() => {
    const spec = getDriftTrackSpec();
    const curMap = mapRef.current;
    const selfCarId = activeCarRef.current?.carId;
    for (const gp of spec.gridPoses) {
      let occupied = false;
      for (const f of curMap.furniture) {
        if (f.id === selfCarId || !isDrivableCarKind(f.kind)) continue;
        const rc = remoteCarsRef.current.get(f.id);
        const ox = rc ? rc.renderX : f.x + f.w * 0.5;
        const oy = rc ? rc.renderY : f.y + f.h * 0.5;
        if (Math.hypot(ox - gp.x, oy - gp.y) < 175) {
          occupied = true;
          break;
        }
      }
      if (!occupied) return gp;
    }
    return spec.startPose;
  }, []);

  const teleportCarToTrack = useCallback(() => {
    if (!activeCarRef.current || !hasDriftTrack(mapRef.current)) return;
    const race = ensureDriftRaceState();
    race.countdownStartMs = null;
    race.countdownPhase = 'idle';
    race.lapActive = false;
    race.currentLapMs = 0;
    race.checkpointsHit = 0;
    race.hasPrevPos = false;
    placeActiveCarAtPose(pickFreeGridPose());
    pushToast(
      locale === 'fa'
        ? '🏁 به پیست دریفت و مسابقه رسیدید! گاز بده یا «شروع مسابقه» رو بزن'
        : '🏁 Teleported to Drift & Race Circuit! Hit gas or Start Race',
    );
  }, [ensureDriftRaceState, pickFreeGridPose, placeActiveCarAtPose, pushToast, locale]);

  const startCarRaceCountdown = useCallback(() => {
    if (!activeCarRef.current || !hasDriftTrack(mapRef.current)) return;
    const now = performance.now();
    placeActiveCarAtPose(pickFreeGridPose());
    const race = ensureDriftRaceState();
    startDriftRaceCountdown(race, now);
    gameAudioRef.current?.attachContext(audioEngine.ensureContext());
    gameAudioRef.current?.playRaceTone('tick');
    pushToast(
      locale === 'fa' ? '🚦 آماده باش! ۳… ۲… ۱…' : '🚦 Get ready! 3… 2… 1…',
    );
  }, [audioEngine, ensureDriftRaceState, locale, pickFreeGridPose, placeActiveCarAtPose, pushToast]);

  const resetCarOnTrack = useCallback(() => {
    const st = activeCarRef.current;
    if (!st) return;
    if (hasDriftTrack(mapRef.current) && ensureDriftRaceState().inPark) {
      const race = ensureDriftRaceState();
      race.countdownStartMs = null;
      race.countdownPhase = 'idle';
      race.lapActive = false;
      race.currentLapMs = 0;
      race.checkpointsHit = 0;
      race.hasPrevPos = false;
      placeActiveCarAtPose(pickFreeGridPose());
      pushToast(locale === 'fa' ? '🔄 ماشین روی خط استارت قرار گرفت' : '🔄 Reset to start grid');
    } else {
      placeActiveCarAtPose({ x: st.x, y: st.y, heading: st.heading });
    }
  }, [ensureDriftRaceState, locale, pickFreeGridPose, placeActiveCarAtPose, pushToast]);

  const returnCarToSchool = useCallback(() => {
    if (!activeCarRef.current) return;
    const spec = getDriftTrackSpec();
    const race = ensureDriftRaceState();
    race.countdownStartMs = null;
    race.countdownPhase = 'idle';
    race.lapActive = false;
    race.currentLapMs = 0;
    race.checkpointsHit = 0;
    race.hasPrevPos = false;
    placeActiveCarAtPose(spec.schoolReturnPose);
    pushToast(locale === 'fa' ? '🏫 بازگشت به حیاط مدرسه' : '🏫 Returned to school courtyard');
  }, [ensureDriftRaceState, locale, placeActiveCarAtPose, pushToast]);

  const enterCar = useCallback(
    (carId: string) => {
      if (buildModeRef.current) return;
      const curMap = mapRef.current;
      const item = curMap.furniture.find((f) => f.id === carId && isDrivableCarKind(f.kind));
      if (!item) return;

      const state = createCarDriveState(item);
      activeCarRef.current = state;
      carLastHeadingRef.current = state.heading;
      carLastInputRef.current = { throttle: 0, brake: 0, steer: 0, handbrake: false };
      remoteCarsRef.current.delete(carId);
      pathRef.current = [];
      moveVelRef.current = { x: 0, y: 0 };
      selfRef.current.sittingSeatId = '__car_driver';
      sendWs({
        type: 'car_pose',
        carId: state.carId,
        x: state.x,
        y: state.y,
        rotation: state.heading,
        vx: 0,
        vy: 0,
        steerAngle: 0,
        speedMps: 0,
        driftIntensity: 0,
        driving: true,
      });
      const cam3d = camera3DRef.current;
      cam3d.followSelf = true;
      cam3d.yaw = state.heading + Math.PI / 2;
      if (cam3d.mode === 'first_person') {
        if (carCamPresetRef.current !== 'cockpit' && carCamPresetRef.current !== 'hood') {
          carCamPresetRef.current = 'cockpit';
        }
        cam3d.fpPitch = carCamPresetRef.current === 'hood' ? -0.045 : -0.028;
      } else {
        if (carCamPresetRef.current !== 'chase_near' && carCamPresetRef.current !== 'chase_far') {
          carCamPresetRef.current = 'chase_near';
        }
        cam3d.pitch = carCamPresetRef.current === 'chase_far' ? 0.34 : 0.27;
        cam3d.distance = carCamPresetRef.current === 'chase_far' ? 11.4 : 7.8;
      }
      carCamManualUntilRef.current = 0;
      const race = ensureDriftRaceState();
      race.hasPrevPos = false;
      race.countdownStartMs = null;
      race.countdownPhase = 'idle';

      const now = performance.now();
      setHud((prev) => ({
        ...prev,
        isSitting: true,
        nearCarId: null,
        drivingCar: buildDrivingHudSnapshot(state, now),
      }));
      const carLabel = getCarDisplayName(state.carKind, locale);
      gameAudioRef.current?.attachContext(audioEngine.ensureContext());
      gameAudioRef.current?.playCarStart();
      pushToast(
        locale === 'fa'
          ? `🚗 سوار ${carLabel} شدید! (WASD رانندگی · Space دریفت · C تغییر دوربین · L چراغ · E خروج)`
          : `🚗 Driving ${carLabel}! (WASD drive · Space drift · C camera · L lights · E exit)`,
      );
    },
    [sendWs, pushToast, locale, audioEngine, ensureDriftRaceState, buildDrivingHudSnapshot],
  );

  const exitCar = useCallback(
    (silent = false) => {
      const st = activeCarRef.current;
      if (!st) return;
      activeCarRef.current = null;
      gameAudioRef.current?.playCarStop();
      gameAudioRef.current?.updateDriving(null, performance.now());
      const curMap = mapRef.current;
      const idx = curMap.furniture.findIndex((f) => f.id === st.carId);
      if (idx !== -1) {
        const it = curMap.furniture[idx];
        curMap.furniture[idx] = {
          ...it,
          x: Math.round(st.x - it.w * 0.5),
          y: Math.round(st.y - it.h * 0.5),
          rotation: Number(st.heading.toFixed(4)),
        };
      }
      world3dRef.current?.syncCarPoses(curMap);
      navGridRef.current = null;
      rendererRef.current?.invalidateCache();

      const exitPt = computeCarExitPoint(curMap, st);
      selfRef.current.sittingSeatId = null;
      selfRef.current.x = exitPt.x;
      selfRef.current.y = exitPt.y;
      selfRef.current.renderX = exitPt.x;
      selfRef.current.renderY = exitPt.y;
      pathRef.current = [];

      setHud((prev) => ({ ...prev, isSitting: false, drivingCar: null }));
      // Announce final parked car pose with tiny ~110-byte packet (no 126KB map dump!)
      sendWs({
        type: 'car_pose',
        carId: st.carId,
        x: st.x,
        y: st.y,
        rotation: st.heading,
        vx: 0,
        vy: 0,
        steerAngle: 0,
        speedMps: 0,
        driftIntensity: 0,
        driving: false,
      });
      if (!silent) {
        const carLabel = getCarDisplayName(st.carKind, locale);
        pushToast(locale === 'fa' ? `🚶 از ${carLabel} پیاده شدید` : `🚶 Exited ${carLabel}`);
      }
    },
    [sendWs, pushToast, locale],
  );

  const enterCarRef = useRef(enterCar);
  useEffect(() => {
    enterCarRef.current = enterCar;
  }, [enterCar]);
  const exitCarRef = useRef(exitCar);
  useEffect(() => {
    exitCarRef.current = exitCar;
  }, [exitCar]);

  // Auto-park & exit the car smoothly if user opens World Builder mode
  useEffect(() => {
    if (buildMode && activeCarRef.current) {
      exitCarRef.current(true);
    }
  }, [buildMode]);

  const recenterBuildCamera = useCallback(() => {
    const cur = mapRef.current;
    const cam = camera3DRef.current;
    let tx = cur.defaultSpawn.x;
    let ty = cur.defaultSpawn.y;
    if (cur.walls.length > 0 || cur.furniture.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const w of cur.walls) {
        minX = Math.min(minX, w.x1, w.x2);
        maxX = Math.max(maxX, w.x1, w.x2);
        minY = Math.min(minY, w.y1, w.y2);
        maxY = Math.max(maxY, w.y1, w.y2);
      }
      for (const f of cur.furniture) {
        minX = Math.min(minX, f.x);
        maxX = Math.max(maxX, f.x + f.w);
        minY = Math.min(minY, f.y);
        maxY = Math.max(maxY, f.y + f.h);
      }
      if (Number.isFinite(minX)) {
        tx = (minX + maxX) / 2;
        ty = (minY + maxY) / 2;
      }
    }
    cam.followSelf = false;
    cam.targetX = tx;
    cam.targetY = ty;
    cameraRef.current.x = tx;
    cameraRef.current.y = ty;
  }, []);

  const toggleCameraMode = useCallback(() => {
    if (!is3DRef.current) return;
    if (activeCarRef.current && !buildModeRef.current) {
      cycleCarCamPreset();
      return;
    }
    setCameraMode((prev) => {
      const next: CameraMode = prev === 'orbit' ? 'first_person' : 'orbit';
      const cam3d = camera3DRef.current;
      cam3d.mode = next;
      preBuildCamModeRef.current = next;
      if (next === 'first_person') {
        setBuildMode(false);
        cam3d.followSelf = true;
        cam3d.fpPitch = -0.02;
      } else {
        if (typeof document !== 'undefined' && document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        // Frame a comfortable over-the-shoulder third-person view when switching during gameplay
        if (!buildModeRef.current) {
          cam3d.followSelf = true;
          cam3d.distance = 4.8;
          cam3d.pitch = 0.28;
        }
      }
      return next;
    });
  }, [cycleCarCamPreset]);

  // Initialize lightweight procedural game SFX synthesizer (auto-ducks under voice chat)
  useEffect(() => {
    const ga = new GameAudioEngine();
    ga.setMasterVolume(settingsRef.current.masterVolume);
    ga.setSfxVolume(settingsRef.current.sfxVolume ?? 0.48);
    gameAudioRef.current = ga;
    return () => {
      ga.dispose();
      gameAudioRef.current = null;
    };
  }, []);

  // Optional Pointer Lock free mouse-look in First-Person mode (double-click canvas to toggle, ESC to release)
  useEffect(() => {
    const onLockChange = () => {
      const locked = Boolean(canvasRef.current && document.pointerLockElement === canvasRef.current);
      setPointerLocked(locked);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!canvasRef.current || document.pointerLockElement !== canvasRef.current) return;
      if (!is3DRef.current || buildModeRef.current || camera3DRef.current.mode !== 'first_person') {
        return;
      }
      // Guard against occasional browser/iframe Pointer Lock single-frame movement spikes
      if (Math.abs(e.movementX) > 320 || Math.abs(e.movementY) > 320) return;
      const cam3d = camera3DRef.current;
      lookRef.current.velYaw = 0;
      lookRef.current.velPitch = 0;
      cam3d.yaw += e.movementX * 0.002;
      cam3d.fpPitch = Math.max(-1.12, Math.min(1.02, cam3d.fpPitch - e.movementY * 0.0017));
    };
    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('mousemove', onMouseMove);
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('mousemove', onMouseMove);
    };
  }, []);

  // Automatically release pointer lock if panels/settings open or viewport switches to 2D
  useEffect(() => {
    if ((!is3D || panelTab !== null || settingsOpen) && typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }, [is3D, panelTab, settingsOpen]);

  // Mount/dispose Three.js 3D renderer cleanly whenever is3D toggles
  useEffect(() => {
    if (!is3D) {
      world3dRef.current?.dispose();
      world3dRef.current = null;
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const engine = new World3DEngine(canvas);
      world3dRef.current = engine;
      return () => {
        engine.dispose();
        if (world3dRef.current === engine) world3dRef.current = null;
      };
    } catch (err) {
      console.warn('WebGL init failed, falling back to 2D canvas:', err);
      setWebglSupported(false);
      setIs3D(false);
      pushToast(tRef.current.toasts.webglFallback);
    }
  }, [is3D, pushToast]);

  // Clear pending map sync debounce timer on unmount
  useEffect(() => {
    return () => {
      if (mapSyncTimerRef.current !== null) {
        window.clearTimeout(mapSyncTimerRef.current);
      }
    };
  }, []);

  // Initialize offscreen local video element helper
  const attachLocalVideoPreview = useCallback((track: MediaStreamTrack | null) => {
    if (!track) {
      if (localVideoElRef.current) {
        localVideoElRef.current.pause();
        localVideoElRef.current.srcObject = null;
      }
      localCamStreamRef.current = null;
      selfRef.current.videoEl = null;
      return;
    }
    const stream = new MediaStream([track]);
    localCamStreamRef.current = stream;
    let vid = localVideoElRef.current;
    if (!vid) {
      vid = document.createElement('video');
      vid.muted = true;
      vid.autoplay = true;
      vid.setAttribute('playsinline', 'true');
      localVideoElRef.current = vid;
    }
    vid.srcObject = stream;
    void vid.play().catch(() => {});
    selfRef.current.videoEl = vid;
  }, []);

  // Re-render static canvas cache & 3D sprites once webfonts finish loading (ensures crisp Vazirmatn!)
  useEffect(() => {
    if (!document.fonts?.ready) return;
    let active = true;
    void document.fonts.ready.then(() => {
      if (active) {
        rendererRef.current?.invalidateCache();
        world3dRef.current?.invalidateFonts();
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Sync master volume into spatial audio engine
  useEffect(() => {
    audioEngine.setMasterVolume(settings.masterVolume);
  }, [audioEngine, settings.masterVolume]);

  // Initialize demo controller & toggle on base mapId / demoEnabled changes (don't restart on furniture edit!)
  useEffect(() => {
    if (!demoCtrlRef.current) {
      demoCtrlRef.current = new DemoAudioController(audioEngine);
    }
    const ctrl = demoCtrlRef.current;
    if (demoEnabled) {
      void audioEngine.resume();
      ctrl.start(getMap(mapId).demoSources);
    } else {
      ctrl.stop();
    }
    return () => {
      ctrl.stop();
    };
  }, [audioEngine, demoEnabled, mapId]);

  // Bootstrap preview stream handed off from Lobby
  useEffect(() => {
    const stream = config.previewStream;
    if (stream) {
      const aTrack = stream.getAudioTracks()[0] ?? null;
      const vTrack = stream.getVideoTracks()[0] ?? null;
      if (aTrack) {
        aTrack.enabled = config.micOn;
        try {
          if ('contentHint' in aTrack) aTrack.contentHint = 'speech';
        } catch {
          // ignore
        }
        localAudioTrackRef.current = aTrack;
        audioEngine.attachLocalMic(new MediaStream([aTrack]));
        if (voiceRelayRef.current) {
          voiceRelayRef.current.attach(audioEngine.ensureContext(), aTrack);
        }
        void meshRef.current?.setLocalTracks({ audio: aTrack });
        void liveKitRef.current?.setLocalTracks({ audio: aTrack });
      }
      if (vTrack) {
        localCamTrackRef.current = vTrack;
        attachLocalVideoPreview(vTrack);
        void meshRef.current?.setLocalTracks({ cam: vTrack });
        void liveKitRef.current?.setLocalTracks({ cam: vTrack });
      }
    }

    return () => {
      if (localAudioTrackRef.current) {
        localAudioTrackRef.current.stop();
      }
      voiceRelayRef.current?.detach();
      localCamTrackRef.current?.stop();
      localScreenTrackRef.current?.stop();
      localScreenAudioTrackRef.current?.stop();
      localAudioTrackRef.current = null;
      localCamTrackRef.current = null;
      localScreenTrackRef.current = null;
      localScreenAudioTrackRef.current = null;
      audioEngine.attachLocalMic(null);
      attachLocalVideoPreview(null);
    };
  }, [attachLocalVideoPreview, audioEngine, config.micOn, config.previewStream]);

  // Initialize 3-tier voice transport:
  //   Layer 1: LiveKit SFU (Opus 48kHz + RED + DTX, single upload, auto-enabled via env)
  //   Layer 2: Proximity WebRTC P2P Mesh (Opus 48kHz + FEC + DTX, adaptive video caps + optional TURN)
  //   Layer 3: Binary 16kHz AudioWorklet WebSocket relay fallback (zero main-thread stutter)
  useEffect(() => {
    const ownerMap = mediaOwnerRef.current;

    const applyRemoteMediaBundle = (
      peerId: string,
      bundle: RemoteMediaBundle,
      source: 'livekit' | 'p2p',
    ) => {
      // LiveKit SFU strictly owns any peer present in the SFU room (zero double audio)
      if (source === 'p2p' && liveKitRef.current?.isPeerConnected(peerId)) {
        return;
      }
      if (source === 'livekit') {
        const prevOwner = ownerMap.get(peerId);
        ownerMap.set(peerId, 'livekit');
        audioEngine.detachPeerRelay(peerId);
        if (prevOwner === 'p2p') {
          meshRef.current?.closePeer(peerId);
        }
      } else {
        ownerMap.set(peerId, 'p2p');
        if (bundle.connectionState === 'connected') {
          // Tear down fallback WS relay cleanly once direct/TURN WebRTC takes over
          audioEngine.detachPeerRelay(peerId);
        }
      }

      remoteMediaRef.current.set(peerId, bundle);

      if (bundle.audioStream) {
        audioEngine.attachPeerStream(peerId, bundle.audioStream);
      } else {
        audioEngine.detachPeerStream(peerId);
      }

      // Remote presenter's shared tab/screen audio — NEVER attach for self (prevents local echo!)
      if (bundle.screenAudioStream && peerId !== selfRef.current.id) {
        audioEngine.attachScreenAudio(peerId, bundle.screenAudioStream);
      } else {
        audioEngine.detachScreenAudio(peerId);
      }

      const peer = peersRef.current.get(peerId);
      if (bundle.camStream) {
        let vid = remoteVideoElsRef.current.get(peerId);
        if (!vid) {
          vid = document.createElement('video');
          vid.muted = true;
          vid.autoplay = true;
          vid.setAttribute('playsinline', 'true');
          remoteVideoElsRef.current.set(peerId, vid);
        }
        if (vid.srcObject !== bundle.camStream) {
          vid.srcObject = bundle.camStream;
          void vid.play().catch(() => {});
        }
        if (peer) peer.videoEl = vid;
      } else {
        const vid = remoteVideoElsRef.current.get(peerId);
        if (vid) {
          vid.pause();
          vid.srcObject = null;
          remoteVideoElsRef.current.delete(peerId);
        }
        if (peer) peer.videoEl = null;
      }
    };

    const clearRemoteMediaPeer = (peerId: string, source: 'livekit' | 'p2p') => {
      const owner = ownerMap.get(peerId);
      if (owner && owner !== source) return;
      ownerMap.delete(peerId);
      remoteMediaRef.current.delete(peerId);
      audioEngine.detachPeerStream(peerId);
      audioEngine.detachScreenAudio(peerId);
      const vid = remoteVideoElsRef.current.get(peerId);
      if (vid) {
        vid.pause();
        vid.srcObject = null;
        remoteVideoElsRef.current.delete(peerId);
      }
      const peer = peersRef.current.get(peerId);
      if (peer) peer.videoEl = null;
    };

    const mesh = new WebRTCMesh({
      sendSignal: (targetId, payload) => {
        sendWs({ type: 'signal', targetId, payload });
      },
      onRemoteMedia: (peerId, bundle) => {
        applyRemoteMediaBundle(peerId, bundle, 'p2p');
      },
      onPeerClosed: (peerId) => {
        clearRemoteMediaPeer(peerId, 'p2p');
      },
    });
    meshRef.current = mesh;

    const livekit = new LiveKitVoiceClient({
      onRemoteMedia: (peerId, bundle) => {
        applyRemoteMediaBundle(peerId, bundle, 'livekit');
      },
      onPeerClosed: (peerId) => {
        clearRemoteMediaPeer(peerId, 'livekit');
      },
      onStatusChange: (status) => {
        if (status === 'connected') {
          // Tear down redundant P2P peers that are already inside the SFU room
          for (const pid of activeDesiredPeersRef.current) {
            if (livekit.isPeerConnected(pid)) {
              ownerMap.set(pid, 'livekit');
              audioEngine.detachPeerRelay(pid);
              mesh.closePeer(pid);
            }
          }
          livekit.syncDesiredPeers(activeDesiredPeersRef.current);
        } else if (status === 'disconnected') {
          // Seamless fallback to Layer 2 P2P WebRTC + Layer 3 binary WS relay
          mesh.syncDesiredPeers(activeDesiredPeersRef.current);
        }
      },
    });
    liveKitRef.current = livekit;

    const maybeConnectLiveKit = () => {
      if (!hasLiveKitRef.current) return;
      const pid = selfRef.current.id;
      const rid = activeRoomIdRef.current;
      if (!pid || pid === 'self' || !rid) return;
      void livekit.connect({
        roomId: rid,
        peerId: pid,
        name: selfRef.current.name,
      });
    };
    maybeConnectLiveKitRef.current = maybeConnectLiveKit;

    // Layer 3: Automatic HD 16kHz AudioWorklet binary WebSocket relay ONLY for nearby peers
    // lacking BOTH LiveKit SFU and direct/TURN WebRTC connections
    const computeRelayTargets = (): string[] => {
      const desired = activeDesiredPeersRef.current;
      if (desired.size === 0) return [];
      const lkConnected = livekit.isConnected();
      const now = performance.now();
      const candidates = new Set<string>();
      for (const pid of desired) {
        if (lkConnected) {
          if (livekit.isPeerConnected(pid)) continue;
          // Give newly nearby peers 5.5s to join the LiveKit SFU room before bridging via WS relay
          const firstSeen = peerFirstDesiredAtRef.current.get(pid) ?? now;
          if (now - firstSeen < 5500) continue;
        }
        candidates.add(pid);
      }
      if (candidates.size === 0) return [];
      return mesh.getRelayNeededPeerIds(candidates, 2500);
    };

    const relay = new VoiceRelayCapture({
      isMicActive: () => micOnRef.current || pttRef.current,
      getRelayTargets: computeRelayTargets,
      onBinaryChunk: (targets, sr, seq, bytes) => {
        const sock = wsRef.current;
        if (!sock || sock.readyState !== WebSocket.OPEN) return;
        // Skip only if socket TCP send buffer is congested (> 80KB)
        if (sock.bufferedAmount > 80_000) return;
        const frame = encodeClientVoiceFrame(targets, sr, seq, bytes);
        if (frame) {
          sock.send(frame);
        }
      },
    });
    voiceRelayRef.current = relay;
    if (localAudioTrackRef.current) {
      relay.attach(audioEngine.ensureContext(), localAudioTrackRef.current);
    }

    const initialTracks = {
      audio: localAudioTrackRef.current,
      cam: localCamTrackRef.current,
      screen: localScreenTrackRef.current,
      screenAudio: localScreenAudioTrackRef.current,
    };
    void mesh.setLocalTracks(initialTracks);
    void livekit.setLocalTracks(initialTracks);

    if (import.meta.env.VITE_STATIC_PAGES !== 'true') {
      fetch('/api/ice-config')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.iceServers) {
            mesh.setIceServers(data.iceServers);
          }
          const turnFlag = Boolean(data?.hasTurn);
          const lkFlag = Boolean(data?.hasLiveKit);
          hasTurnRef.current = turnFlag;
          hasLiveKitRef.current = lkFlag;
          setHasTurn(turnFlag);
          setVoiceTransport((prev) => ({
            ...prev,
            hasTurn: turnFlag,
            hasLiveKit: lkFlag,
          }));
          if (lkFlag) {
            maybeConnectLiveKit();
          }
        })
        .catch(() => {});
    }

    // Periodic lightweight voice transport & RTT sampler for UI quality badge (~every 2.6s)
    const statsTimer = window.setInterval(async () => {
      const lkOk = livekit.isConnected();
      const lkPeers = lkOk ? livekit.getConnectedCount() : 0;
      const p2pPeers = mesh.getConnectedCount();
      const relayList = computeRelayTargets();
      const relayPeers = relayList.length;

      let mode: VoiceTransportMode = 'idle';
      let rttMs: number | null = null;
      if (lkOk && (lkPeers > 0 || activeDesiredPeersRef.current.size === 0)) {
        mode = lkPeers > 0 ? 'livekit' : 'idle';
        if (lkPeers > 0) rttMs = await livekit.sampleRttMs();
      } else if (lkOk && lkPeers > 0) {
        mode = 'livekit';
        rttMs = await livekit.sampleRttMs();
      } else if (p2pPeers > 0) {
        const s = await mesh.sampleTransportStats();
        mode = s.usingTurn ? 'turn' : 'p2p';
        rttMs = s.rttMs;
      } else if (relayPeers > 0) {
        mode = 'relay';
      }

      const connectedPeers = lkPeers + p2pPeers;
      const nextHasLk = hasLiveKitRef.current;
      const nextHasTurn = hasTurnRef.current;
      setVoiceTransport((prev) => {
        if (
          prev.mode === mode &&
          prev.hasLiveKit === nextHasLk &&
          prev.hasTurn === nextHasTurn &&
          prev.connectedPeers === connectedPeers &&
          prev.relayPeers === relayPeers &&
          prev.rttMs === rttMs
        ) {
          return prev;
        }
        return {
          mode,
          hasLiveKit: nextHasLk,
          hasTurn: nextHasTurn,
          connectedPeers,
          relayPeers,
          rttMs,
        };
      });
    }, 2600);

    // Keep AudioContext & any deferred <audio> unlocked on every user gesture (crucial on iOS Safari & Android Chrome)
    const unlockAudio = () => {
      if (audioEngine.getState() !== 'running') {
        void audioEngine.resume();
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('touchend', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });

    return () => {
      window.clearInterval(statsTimer);
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('touchend', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      maybeConnectLiveKitRef.current = () => {};
      relay.detach();
      voiceRelayRef.current = null;
      void livekit.disconnect();
      liveKitRef.current = null;
      mesh.closeAll();
      meshRef.current = null;
      ownerMap.clear();
    };
  }, [audioEngine, sendWs]);

  // WebSocket connection with automatic reconnect (skipped cleanly on static GitHub Pages builds)
  useEffect(() => {
    if (import.meta.env.VITE_STATIC_PAGES === 'true') {
      setConnectionStatus('offline');
      return;
    }
    let closedByUser = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByUser) return;
      const envWs = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
      const paramWs = (() => {
        try {
          const s = new URLSearchParams(window.location.search).get('server')?.trim();
          return s || '';
        } catch {
          return '';
        }
      })();
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = paramWs || envWs || `${proto}//${window.location.host}/ws`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
        ws.binaryType = 'arraybuffer';
      } catch {
        setConnectionStatus('offline');
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setConnectionStatus('connected');
        const s = selfRef.current;
        ws.send(
          JSON.stringify({
            type: 'join',
            roomId: config.roomId,
            mapId: mapRef.current.id,
            name: s.name,
            color: s.color,
            emoji: s.emoji,
            x: s.x,
            y: s.y,
            elevM: Math.round(selfElevRef.current * 100) / 100,
            micOn: micOnRef.current || pttRef.current,
            camOn: camOnRef.current,
          } satisfies ClientMessage),
        );

        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20_000);
      };

      ws.onmessage = (event) => {
        // Ultra-fast binary WebSocket voice relay frames (Layer 3 fallback)
        if (event.data instanceof ArrayBuffer) {
          const frame = decodeServerVoiceFrame(new Uint8Array(event.data));
          if (!frame) return;
          if (
            liveKitRef.current?.isPeerConnected(frame.fromId) ||
            meshRef.current?.isPeerConnected(frame.fromId)
          ) {
            return;
          }
          try {
            const samples = decodeMuLaw(frame.audio);
            audioEngine.pushRelayAudio(frame.fromId, samples, frame.sampleRate, frame.seq);
          } catch {
            // ignore malformed binary audio frame
          }
          return;
        }

        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'welcome': {
            selfRef.current.id = msg.selfId;
            setSelfId(msg.selfId);
            setRoomId(msg.roomId);
            activeRoomIdRef.current = msg.roomId;
            meshRef.current?.setSelfId(msg.selfId);
            maybeConnectLiveKitRef.current();

            if (msg.liveBoards && typeof msg.liveBoards === 'object') {
              liveBoardsRef.current = { ...msg.liveBoards };
              setLiveBoards({ ...msg.liveBoards });
            } else {
              liveBoardsRef.current = {};
              setLiveBoards({});
            }
            boardFallbackFramesRef.current = {};
            setBoardFallbackFrames({});

            // Sync URL cleanly without page reload
            try {
              const u = new URL(window.location.href);
              u.searchParams.set('room', msg.roomId);
              window.history.replaceState({}, '', u.toString());
            } catch {
              // ignore
            }

            if (msg.customMap) {
              pendingInitialPatchRef.current = false;
              const patched = applyCustomMapPatch(msg.customMap);
              mapRef.current = patched;
              mapVersionRef.current += 1;
              setMap(patched);
              setMapVersion(mapVersionRef.current);
              const curLvl = elevationToStoryLevel(selfElevRef.current, patched);
              const pushed = resolveCollisions(patched, selfRef.current.x, selfRef.current.y, undefined, curLvl);
              selfRef.current.x = pushed.x;
              selfRef.current.y = pushed.y;
              selfRef.current.renderX = pushed.x;
              selfRef.current.renderY = pushed.y;
              selfElevRef.current = getFloorElevation(patched, pushed.x, pushed.y, selfElevRef.current > 0.01 ? selfElevRef.current : undefined);
            } else if (pendingInitialPatchRef.current && msg.peers.length === 0) {
              pendingInitialPatchRef.current = false;
              broadcastMapPatch(mapRef.current, true);
            } else if (msg.mapId !== mapRef.current.id) {
              pendingInitialPatchRef.current = false;
              const nextMap = cloneMap(getMap(msg.mapId));
              mapRef.current = nextMap;
              mapVersionRef.current += 1;
              setMap(nextMap);
              setMapVersion(mapVersionRef.current);
              const sp = pickSafeSpawn(nextMap);
              selfRef.current.x = sp.x;
              selfRef.current.y = sp.y;
              selfRef.current.renderX = sp.x;
              selfRef.current.renderY = sp.y;
              cameraRef.current.x = sp.x;
              cameraRef.current.y = sp.y;
              camera3DRef.current.targetX = sp.x;
              camera3DRef.current.targetY = sp.y;
              camera3DRef.current.distance = getDefaultCameraDistance(mapRef.current);
            }

            const nextPeers = new Map<string, RenderPeer>();
            for (const p of msg.peers) {
              const initElev =
                typeof p.elevM === 'number' && Number.isFinite(p.elevM)
                  ? p.elevM
                  : getFloorElevation(mapRef.current, p.x, p.y);
              nextPeers.set(p.id, {
                ...p,
                renderX: p.x,
                renderY: p.y,
                renderElevM: initElev,
                renderFacing: p.facing,
                audioLevel: 0,
                videoEl: remoteVideoElsRef.current.get(p.id) ?? null,
              });
            }
            peersRef.current = nextPeers;
            setMessages(msg.recentChat);
            break;
          }

          case 'peer_joined': {
            const initElev =
              typeof msg.peer.elevM === 'number' && Number.isFinite(msg.peer.elevM)
                ? msg.peer.elevM
                : getFloorElevation(mapRef.current, msg.peer.x, msg.peer.y);
            peersRef.current.set(msg.peer.id, {
              ...msg.peer,
              renderX: msg.peer.x,
              renderY: msg.peer.y,
              renderElevM: initElev,
              renderFacing: msg.peer.facing,
              audioLevel: 0,
              videoEl: null,
            });
            break;
          }

          case 'peer_left': {
            peersRef.current.delete(msg.peerId);
            activeDesiredPeersRef.current.delete(msg.peerId);
            peerFirstDesiredAtRef.current.delete(msg.peerId);
            mediaOwnerRef.current.delete(msg.peerId);
            for (const rc of remoteCarsRef.current.values()) {
              if (rc.driverId === msg.peerId) {
                rc.driverId = null;
                rc.vx = 0;
                rc.vy = 0;
                rc.speedMps = 0;
                rc.driftIntensity = 0;
              }
            }
            meshRef.current?.closePeer(msg.peerId);
            audioEngine.detachPeerStream(msg.peerId);
            audioEngine.detachScreenAudio(msg.peerId);
            break;
          }

          case 'peer_moved': {
            const p = peersRef.current.get(msg.peerId);
            if (p) {
              p.x = msg.x;
              p.y = msg.y;
              if (typeof msg.elevM === 'number' && Number.isFinite(msg.elevM)) {
                p.elevM = msg.elevM;
              }
              // Remote jump arc: sanitized here, smoothed at 60 FPS in the render loop below
              const rawJumpY =
                typeof msg.jumpY === 'number' && Number.isFinite(msg.jumpY)
                  ? Math.max(0, Math.min(1.8, msg.jumpY))
                  : 0;
              const jumpTrack = peerJumpRef.current.get(msg.peerId);
              if (jumpTrack) jumpTrack.target = rawJumpY;
              else peerJumpRef.current.set(msg.peerId, { target: rawJumpY, render: rawJumpY });
              if (rawJumpY <= 0.01) p.jumpY = undefined;
              p.facing = msg.facing;
              p.zoneId = msg.zoneId;
              p.sittingSeatId = msg.sittingSeatId;
            }
            break;
          }

          case 'peer_state': {
            const p = peersRef.current.get(msg.peerId);
            if (p) {
              Object.assign(p, msg.patch);
            }
            break;
          }

          case 'chat': {
            setMessages((prev) => [...prev.slice(-99), msg.message]);
            if (panelTabRef.current !== 'chat' && msg.message.senderId !== selfRef.current.id) {
              setUnreadChat((n) => n + 1);
            }
            break;
          }

          case 'reaction': {
            reactionsRef.current.push(msg.event);
            if (reactionsRef.current.length > 40) {
              reactionsRef.current.shift();
            }
            break;
          }

          case 'wave': {
            audioEngine.playUiCue('wave');
            const targetX = msg.x;
            const targetY = msg.y;
            pushToast(tRef.current.toasts.wavedAtYou(msg.fromName), {
              label: tRef.current.toasts.walkToPerson,
              onClick: () => walkTo(targetX, targetY),
            });
            break;
          }

          case 'map_changed': {
            const nextMap = cloneMap(getMap(msg.mapId));
            mapRef.current = nextMap;
            mapVersionRef.current += 1;
            setMap(nextMap);
            setMapVersion(mapVersionRef.current);
            undoStackRef.current = [];
            redoStackRef.current = [];
            setUndoCount(0);
            setRedoCount(0);
            setSelectedTarget(null);
            const sp = pickSafeSpawn(nextMap);
            selfRef.current.x = sp.x;
            selfRef.current.y = sp.y;
            selfRef.current.renderX = sp.x;
            selfRef.current.renderY = sp.y;
            selfRef.current.zoneId = null;
            selfRef.current.sittingSeatId = null;
            pathRef.current = [];
            cameraRef.current.x = sp.x;
            cameraRef.current.y = sp.y;
            cameraRef.current.followSelf = true;
            camera3DRef.current.targetX = sp.x;
            camera3DRef.current.targetY = sp.y;
            camera3DRef.current.yaw = getDefaultYaw(nextMap);
            camera3DRef.current.fpPitch = -0.02;
            camera3DRef.current.distance = getDefaultCameraDistance(mapRef.current);
            camera3DRef.current.followSelf = true;
            selfRef.current.facing = camera3DRef.current.yaw - Math.PI / 2;
            selfRef.current.renderFacing = selfRef.current.facing;
            const mapLabel = tRef.current.maps[msg.mapId].name;
            pushToast(tRef.current.toasts.mapChanged(msg.byName, mapLabel));
            break;
          }

          case 'map_updated': {
            const patched = applyCustomMapPatch(msg.customMap);
            const runtimeOnly = areMapsIdenticalExceptRuntime(mapRef.current, patched, true);
            mapRef.current = patched;
            if (runtimeOnly) {
              // Fast path: remote user only toggled doors or moved a parked Pride car — ZERO 3D rebuild!
              navGridRef.current = null;
              rendererRef.current?.invalidateCache();
              world3dRef.current?.syncDoorStates(patched);
              world3dRef.current?.syncCarPoses(patched, activeCarRef.current?.carId);
              if (buildModeRef.current) setMap(patched);
            } else {
              // If the car we are driving was deleted remotely, exit safely
              if (
                activeCarRef.current &&
                !patched.furniture.some((f) => f.id === activeCarRef.current!.carId)
              ) {
                activeCarRef.current = null;
                selfRef.current.sittingSeatId = null;
                setHud((prev) => ({ ...prev, isSitting: false, drivingCar: null }));
              }
              mapVersionRef.current += 1;
              setMap(patched);
              setMapVersion(mapVersionRef.current);
              if (msg.byId !== selfRef.current.id) {
                pushToast(tRef.current.toasts.mapUpdated(msg.byName));
              }
            }
            if (!activeCarRef.current) {
              const curLvl = elevationToStoryLevel(selfElevRef.current, patched);
              const pushed = resolveCollisions(patched, selfRef.current.x, selfRef.current.y, undefined, curLvl);
              selfRef.current.x = pushed.x;
              selfRef.current.y = pushed.y;
            }
            break;
          }

          case 'car_pose': {
            // Smooth 60fps interpolated remote car pose (zero 126KB map patching, driver stays locked to seat!)
            if (activeCarRef.current?.carId === msg.carId) break;
            const curMap = mapRef.current;
            const carFurn = curMap.furniture.find(
              (f) => f.id === msg.carId && isDrivableCarKind(f.kind),
            );
            const nowMs = performance.now();
            const existing = remoteCarsRef.current.get(msg.carId);
            if (existing) {
              existing.driverId = msg.driverId;
              existing.targetX = msg.x;
              existing.targetY = msg.y;
              existing.targetRot = msg.rotation;
              existing.vx = msg.vx;
              existing.vy = msg.vy;
              existing.steerAngle = msg.steerAngle;
              existing.speedMps = msg.speedMps;
              existing.driftIntensity = msg.driftIntensity;
              existing.updatedAt = nowMs;
            } else {
              const startX = carFurn ? carFurn.x + carFurn.w * 0.5 : msg.x;
              const startY = carFurn ? carFurn.y + carFurn.h * 0.5 : msg.y;
              const startRot = carFurn?.rotation ?? msg.rotation;
              remoteCarsRef.current.set(msg.carId, {
                carId: msg.carId,
                driverId: msg.driverId,
                targetX: msg.x,
                targetY: msg.y,
                targetRot: msg.rotation,
                vx: msg.vx,
                vy: msg.vy,
                steerAngle: msg.steerAngle,
                speedMps: msg.speedMps,
                driftIntensity: msg.driftIntensity,
                renderX: startX,
                renderY: startY,
                renderRot: startRot,
                updatedAt: nowMs,
              });
            }
            if (msg.driverId === null) {
              navGridRef.current = null;
            }
            break;
          }

          case 'door_toggle': {
            const curMap = mapRef.current;
            const idx = curMap.furniture.findIndex(
              (f) => f.id === msg.doorId && isDoorKind(f.kind),
            );
            if (idx >= 0) {
              const prevItem = curMap.furniture[idx];
              const nextItem = { ...prevItem };
              if (msg.open) {
                delete nextItem.doorOpen;
              } else {
                nextItem.doorOpen = false;
              }
              curMap.furniture[idx] = nextItem;
              navGridRef.current = null;
              rendererRef.current?.invalidateCache();
              world3dRef.current?.setDoorOpen(msg.doorId, msg.open);
              const dCx = nextItem.x + nextItem.w * 0.5;
              const dCy = nextItem.y + nextItem.h * 0.5;
              const dDistM =
                Math.hypot(dCx - selfRef.current.renderX, dCy - selfRef.current.renderY) /
                Math.max(16, getMapPxPerMeter(curMap));
              gameAudioRef.current?.attachContext(audioEngine.getContext());
              gameAudioRef.current?.playDoor(msg.open, nextItem.kind.startsWith('iron'), dDistM);
              if (nearestDoorRef.current && nearestDoorRef.current.id === msg.doorId) {
                nearestDoorRef.current = { id: msg.doorId, isOpen: msg.open };
                setHud((prev) => ({ ...prev, nearDoor: { id: msg.doorId, isOpen: msg.open } }));
              }
            }
            break;
          }

          case 'board_updated': {
            const next = { ...liveBoardsRef.current };
            if (msg.state) {
              next[msg.boardId] = msg.state;
              if (msg.state.mode !== 'screen') {
                delete boardFallbackFramesRef.current[msg.boardId];
              }
            } else {
              delete next[msg.boardId];
              delete boardFallbackFramesRef.current[msg.boardId];
            }
            liveBoardsRef.current = next;
            setLiveBoards(next);
            if (!msg.state || msg.state.mode !== 'screen') {
              setBoardFallbackFrames({ ...boardFallbackFramesRef.current });
            }
            break;
          }

          case 'board_frame': {
            const cur = liveBoardsRef.current[msg.boardId];
            if (cur && cur.mode === 'screen' && cur.presenterId === msg.presenterId) {
              boardFallbackFramesRef.current[msg.boardId] = msg.dataUrl;
              // Only trigger React state update when theater modal is actively showing this board
              if (openBoardModalRef.current?.boardId === msg.boardId) {
                setBoardFallbackFrames((prev) => ({ ...prev, [msg.boardId]: msg.dataUrl }));
              }
            }
            break;
          }

          case 'signal': {
            // Skip redundant P2P signaling if this peer is already live on LiveKit SFU
            if (liveKitRef.current?.isPeerConnected(msg.fromId)) break;
            void meshRef.current?.handleSignal(msg.fromId, msg.payload);
            break;
          }

          case 'voice_chunk': {
            // Skip fallback relay packet if LiveKit SFU or direct WebRTC is already connected (zero double audio!)
            if (
              liveKitRef.current?.isPeerConnected(msg.fromId) ||
              meshRef.current?.isPeerConnected(msg.fromId)
            ) {
              break;
            }
            try {
              const samples = decodeMuLaw(base64ToBytes(msg.data));
              audioEngine.pushRelayAudio(msg.fromId, samples, msg.sr, msg.seq);
            } catch {
              // ignore malformed audio frame
            }
            break;
          }

          case 'error': {
            if (msg.code === 'ROOM_FULL') {
              pushToast(tRef.current.toasts.roomFull);
            }
            break;
          }
        }
      };

      ws.onclose = () => {
        if (pingTimer !== null) window.clearInterval(pingTimer);
        if (closedByUser) return;
        setConnectionStatus(attempt > 3 ? 'offline' : 'reconnecting');
        const delay = Math.min(8000, 1000 * Math.pow(1.6, attempt++));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [audioEngine, config.roomId, pushToast, walkTo]);

  // Media controls
  const ensureMicTrack = useCallback(
    async (deviceId?: string): Promise<MediaStreamTrack | null> => {
      const existing = localAudioTrackRef.current;
      if (existing && existing.readyState === 'live' && deviceId === undefined) {
        voiceRelayRef.current?.attach(audioEngine.ensureContext(), existing);
        return existing;
      }
      const fa = localeRef.current === 'fa';
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        pushToast(
          fa
            ? '🔒 برای کار کردن میکروفون، سایت باید با HTTPS باز شود'
            : '🔒 Microphone requires an HTTPS connection',
        );
        return null;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        pushToast(
          fa
            ? '🎤 این مرورگر دسترسی میکروفون را مسدود یا پشتیبانی نمی‌کند (با HTTPS و Chrome/Safari باز کن)'
            : '🎤 Microphone API unavailable in this browser (use HTTPS with Chrome/Safari)',
        );
        return null;
      }
      const requestStream = async (): Promise<MediaStream> => {
        try {
          return await navigator.mediaDevices.getUserMedia({
            audio: {
              ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
              sampleRate: { ideal: 48000 },
              sampleSize: { ideal: 16 },
              channelCount: 1,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
        } catch (err) {
          const name = err instanceof DOMException ? err.name : '';
          // Retry with plain `{ audio: true }` on devices/browsers that reject specific constraints
          if (name === 'OverconstrainedError' || name === 'TypeError' || (deviceId && name === 'NotFoundError')) {
            return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          }
          throw err;
        }
      };
      try {
        const s = await requestStream();
        const newTrack = s.getAudioTracks()[0];
        if (!newTrack) {
          pushToast(fa ? '🎤 میکروفونی پیدا نشد' : '🎤 No microphone found');
          return null;
        }
        try {
          if ('contentHint' in newTrack) newTrack.contentHint = 'speech';
        } catch {
          // ignore
        }
        if (existing && existing !== newTrack) existing.stop();
        localAudioTrackRef.current = newTrack;
        const ctx = audioEngine.ensureContext();
        void audioEngine.resume();
        audioEngine.attachLocalMic(new MediaStream([newTrack]));
        voiceRelayRef.current?.attach(ctx, newTrack);
        await Promise.all([
          meshRef.current?.setLocalTracks({ audio: newTrack }),
          liveKitRef.current?.setLocalTracks({ audio: newTrack }),
        ]);
        return newTrack;
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          pushToast(fa ? '🎤 هیچ میکروفونی به دستگاه وصل نیست' : '🎤 No microphone detected on this device');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          pushToast(
            fa
              ? '🎤 میکروفون توسط برنامه یا تب دیگری در حال استفاده است'
              : '🎤 Microphone is busy in another app or tab',
          );
        } else if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
          pushToast(
            fa
              ? '🎤 اجازه میکروفون داده نشد — روی آیکون قفل کنار آدرس سایت بزن و Microphone را Allow کن'
              : '🎤 Mic blocked — allow Microphone in your browser site settings',
          );
        } else {
          pushToast(tRef.current.toasts.micDenied);
        }
        return null;
      }
    },
    [audioEngine, pushToast],
  );

  const toggleMic = useCallback(async () => {
    void audioEngine.resume();
    if (micOnRef.current) {
      micOnRef.current = false;
      setMicOn(false);
      selfRef.current.micOn = pttRef.current;
      if (localAudioTrackRef.current) {
        localAudioTrackRef.current.enabled = pttRef.current;
      }
      sendWs({ type: 'state', micOn: pttRef.current, speaking: false });
      return;
    }

    const tr = await ensureMicTrack();
    if (!tr) return;
    tr.enabled = true;
    micOnRef.current = true;
    setMicOn(true);
    selfRef.current.micOn = true;
    sendWs({ type: 'state', micOn: true });
  }, [audioEngine, ensureMicTrack, sendWs]);

  const selectMicDevice = useCallback(
    async (deviceId: string) => {
      setSettings((s) => ({ ...s, selectedMicId: deviceId }));
      const tr = await ensureMicTrack(deviceId || undefined);
      if (tr) {
        tr.enabled = micOnRef.current || pttRef.current;
      }
    },
    [ensureMicTrack],
  );

  const toggleCam = useCallback(async () => {
    if (camOnRef.current) {
      localCamTrackRef.current?.stop();
      localCamTrackRef.current = null;
      attachLocalVideoPreview(null);
      camOnRef.current = false;
      setCamOn(false);
      selfRef.current.camOn = false;
      await Promise.all([
        meshRef.current?.setLocalTracks({ cam: null }),
        liveKitRef.current?.setLocalTracks({ cam: null }),
      ]);
      sendWs({ type: 'state', camOn: false });
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      pushToast(tRef.current.toasts.camDenied);
      return;
    }

    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24 } },
      });
      const track = s.getVideoTracks()[0];
      if (!track) return;
      localCamTrackRef.current = track;
      attachLocalVideoPreview(track);
      camOnRef.current = true;
      setCamOn(true);
      selfRef.current.camOn = true;
      await Promise.all([
        meshRef.current?.setLocalTracks({ cam: track }),
        liveKitRef.current?.setLocalTracks({ cam: track }),
      ]);
      sendWs({ type: 'state', camOn: true });
    } catch {
      pushToast(tRef.current.toasts.camDenied);
    }
  }, [attachLocalVideoPreview, pushToast, sendWs]);

  const stopScreenShare = useCallback(async () => {
    if (localScreenTrackRef.current) {
      localScreenTrackRef.current.onended = null;
      localScreenTrackRef.current.stop();
      localScreenTrackRef.current = null;
    }
    if (localScreenAudioTrackRef.current) {
      localScreenAudioTrackRef.current.onended = null;
      localScreenAudioTrackRef.current.stop();
      localScreenAudioTrackRef.current = null;
    }
    audioEngine.detachScreenAudio(selfRef.current.id);
    localScreenMonitorRef.current = false;
    setLocalScreenMonitor(false);
    setLocalScreenHasAudio(false);
    localScreenStreamRef.current = null;
    screenOnRef.current = false;
    setScreenOn(false);
    selfRef.current.screenOn = false;
    await Promise.all([
      meshRef.current?.setLocalTracks({ screen: null, screenAudio: null }),
      liveKitRef.current?.setLocalTracks({ screen: null, screenAudio: null }),
    ]);
    sendWs({ type: 'state', screenOn: false });
    if (activeCastBoardIdRef.current) {
      const bid = activeCastBoardIdRef.current;
      activeCastBoardIdRef.current = null;
      const cur = liveBoardsRef.current[bid];
      if (cur && cur.mode === 'screen' && cur.presenterId === selfRef.current.id) {
        const next = { ...liveBoardsRef.current };
        delete next[bid];
        liveBoardsRef.current = next;
        setLiveBoards(next);
        delete boardFallbackFramesRef.current[bid];
      }
      sendWs({ type: 'board_clear', boardId: bid });
    }
  }, [sendWs]);

  useEffect(() => {
    openBoardModalRef.current = openBoardModal;
  }, [openBoardModal]);

  useEffect(() => {
    boardResolutionRef.current = boardResolution;
  }, [boardResolution]);

  const castBoardUrl = useCallback(
    (boardId: string, url: string, label?: string) => {
      const parsed = parseLiveBoardUrl(url);
      if (!parsed) return;
      void audioEngine.resume();
      if (mutedBoardsRef.current[boardId]) {
        const nextM = { ...mutedBoardsRef.current };
        delete nextM[boardId];
        mutedBoardsRef.current = nextM;
        setMutedBoards(nextM);
      }
      if (activeCastBoardIdRef.current === boardId && screenOnRef.current) {
        activeCastBoardIdRef.current = null;
        void stopScreenShare();
      }
      const nextState: LiveBoardState = {
        boardId,
        mode: 'url',
        url: parsed.originalUrl,
        label: label?.trim() || parsed.host,
        presenterId: selfRef.current.id,
        presenterName: selfRef.current.name,
        updatedAt: Date.now(),
      };
      liveBoardsRef.current = { ...liveBoardsRef.current, [boardId]: nextState };
      delete boardFallbackFramesRef.current[boardId];
      setLiveBoards({ ...liveBoardsRef.current });
      sendWs({
        type: 'board_set',
        boardId,
        mode: 'url',
        url: parsed.originalUrl,
        label: nextState.label,
      });
    },
    [sendWs, stopScreenShare],
  );

  const startBoardScreenCast = useCallback(
    async (boardId: string, resolution: LiveBoardResolution = boardResolutionRef.current) => {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        pushToast(tRef.current.toasts.screenDenied);
        throw new Error('unsupported');
      }
      // Replace any previous screen video + audio tracks cleanly
      if (localScreenTrackRef.current) {
        localScreenTrackRef.current.onended = null;
        localScreenTrackRef.current.stop();
        localScreenTrackRef.current = null;
      }
      if (localScreenAudioTrackRef.current) {
        localScreenAudioTrackRef.current.onended = null;
        localScreenAudioTrackRef.current.stop();
        localScreenAudioTrackRef.current = null;
      }
      const dims = LIVE_BOARD_RESOLUTIONS[resolution];
      // Unlock Web Audio right on the user's click gesture so shared tab audio plays immediately
      void audioEngine.resume();
      if (mutedBoardsRef.current[boardId]) {
        const nextM = { ...mutedBoardsRef.current };
        delete nextM[boardId];
        mutedBoardsRef.current = nextM;
        setMutedBoards(nextM);
      }

      const videoConstraints: MediaTrackConstraints = {
        width: { ideal: dims.width },
        height: { ideal: dims.height },
        aspectRatio: { ideal: 16 / 9 },
        frameRate: { ideal: 24 },
      };
      const isUserCancel = (err: unknown) => {
        const name = err instanceof DOMException ? err.name : '';
        return name === 'NotAllowedError' || name === 'AbortError' || name === 'NotFoundError';
      };
      const supported =
        typeof navigator.mediaDevices.getSupportedConstraints === 'function'
          ? (navigator.mediaDevices.getSupportedConstraints() as Record<string, boolean | undefined>)
          : {};
      const canSuppressRawTab = Boolean(supported.suppressLocalAudioPlayback);
      let s: MediaStream;
      try {
        // Music-grade tab/system audio capture. When Chrome supports `suppressLocalAudioPlayback`,
        // ask it to suppress raw unspatialized tab audio so the presenter hears their own cast
        // spatially through the school's wall PA speakers / whiteboard with ZERO echo or double audio!
        const audioOpts: Record<string, unknown> = {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        };
        if (canSuppressRawTab) {
          audioOpts.suppressLocalAudioPlayback = true;
        }
        const opts = {
          video: videoConstraints,
          audio: audioOpts as MediaTrackConstraints,
          systemAudio: 'include',
          surfaceSwitching: 'include',
          selfBrowserSurface: 'exclude',
        } as DisplayMediaStreamOptions;
        s = await navigator.mediaDevices.getDisplayMedia(opts);
      } catch (err1) {
        if (isUserCancel(err1)) throw err1;
        try {
          s = await navigator.mediaDevices.getDisplayMedia({
            video: videoConstraints,
            audio: true,
          });
        } catch (err2) {
          if (isUserCancel(err2)) throw err2;
          s = await navigator.mediaDevices.getDisplayMedia({
            video: { ...videoConstraints, frameRate: { ideal: 20 } },
            audio: false,
          });
        }
      }
      const track = s.getVideoTracks()[0];
      if (!track) throw new Error('no_track');
      const screenAudioTrack = s.getAudioTracks()[0] ?? null;
      let suppressedRawTab = false;
      if (screenAudioTrack) {
        try {
          screenAudioTrack.enabled = true;
          if ('contentHint' in screenAudioTrack) screenAudioTrack.contentHint = 'music';
          const settingsObj = screenAudioTrack.getSettings?.() as
            | (MediaTrackSettings & { suppressLocalAudioPlayback?: boolean })
            | undefined;
          suppressedRawTab = settingsObj?.suppressLocalAudioPlayback === true;
        } catch {
          // ignore
        }
        screenAudioTrack.onended = () => {
          if (localScreenAudioTrackRef.current?.id === screenAudioTrack.id) {
            localScreenAudioTrackRef.current = null;
            audioEngine.detachScreenAudio(selfRef.current.id);
            localScreenMonitorRef.current = false;
            setLocalScreenMonitor(false);
            setLocalScreenHasAudio(false);
            void meshRef.current?.setLocalTracks({ screenAudio: null });
            void liveKitRef.current?.setLocalTracks({ screenAudio: null });
          }
        };
      }
      track.onended = () => {
        void stopScreenShare();
      };
      localScreenTrackRef.current = track;
      localScreenAudioTrackRef.current = screenAudioTrack;
      setLocalScreenHasAudio(Boolean(screenAudioTrack));
      if (screenAudioTrack && suppressedRawTab) {
        // Route presenter's own suppressed tab track through SpatialAudioEngine so they hear it from the board / wall speakers!
        audioEngine.attachScreenAudio(selfRef.current.id, new MediaStream([screenAudioTrack]));
        localScreenMonitorRef.current = true;
        setLocalScreenMonitor(true);
      } else {
        audioEngine.detachScreenAudio(selfRef.current.id);
        localScreenMonitorRef.current = false;
        setLocalScreenMonitor(false);
      }
      // Keep local preview video-only so the <video> element never doubles SpatialAudioEngine
      localScreenStreamRef.current = new MediaStream([track]);
      screenOnRef.current = true;
      setScreenOn(true);
      selfRef.current.screenOn = true;
      activeCastBoardIdRef.current = boardId;

      await Promise.all([
        meshRef.current?.setLocalTracks({ screen: track, screenAudio: screenAudioTrack }),
        liveKitRef.current?.setLocalTracks({ screen: track, screenAudio: screenAudioTrack }),
      ]);
      sendWs({ type: 'state', screenOn: true });

      const fa = localeRef.current === 'fa';
      if (screenAudioTrack) {
        pushToast(
          suppressedRawTab
            ? fa
              ? '🔊 پخش زنده با صدا روی بلندگوها و تخته فعال شد (هم برای شما و هم برای بقیه!)'
              : '🔊 Live cast with spatial audio active from the board & speakers!'
            : fa
              ? '🔊 پخش زنده با صدا فعال شد (برای شنیدن از بلندگوهای بازی، روی 🔊 کنار تخته/لپ‌تاپ بزنید)'
              : '🔊 Live cast with audio active (tap 🔊 on the board bar to also route locally)',
        );
      } else {
        pushToast(
          fa
            ? '⚠️ تب بدون صدا شیر شد! برای صدا، یک «Chrome Tab» انتخاب و تیک «Share tab audio» را روشن کنید.'
            : '⚠️ No tab audio captured! Select a Browser Tab and enable "Share tab audio".',
        );
      }

      const label =
        track.label && track.label.trim().length > 0
          ? track.label.trim().slice(0, 64)
          : localeRef.current === 'fa'
            ? 'پخش زنده تب مرورگر'
            : 'Live Browser Tab';
      const nextState: LiveBoardState = {
        boardId,
        mode: 'screen',
        label,
        presenterId: selfRef.current.id,
        presenterName: selfRef.current.name,
        updatedAt: Date.now(),
      };
      liveBoardsRef.current = { ...liveBoardsRef.current, [boardId]: nextState };
      setLiveBoards({ ...liveBoardsRef.current });
      sendWs({ type: 'board_set', boardId, mode: 'screen', label });
    },
    [pushToast, sendWs, stopScreenShare],
  );

  const stopBoardCast = useCallback(
    (boardId: string) => {
      const cur = liveBoardsRef.current[boardId];
      const next = { ...liveBoardsRef.current };
      delete next[boardId];
      liveBoardsRef.current = next;
      delete boardFallbackFramesRef.current[boardId];
      setLiveBoards(next);
      sendWs({ type: 'board_clear', boardId });
      if (
        activeCastBoardIdRef.current === boardId ||
        (cur?.mode === 'screen' && cur.presenterId === selfRef.current.id && screenOnRef.current)
      ) {
        activeCastBoardIdRef.current = null;
        void stopScreenShare();
      }
    },
    [sendWs, stopScreenShare],
  );

  // Lightweight fallback JPEG snapshot relay (~2.3 FPS, <= 60KB) while casting a live browser tab
  // onto a 3D board so mobile / NAT-blocked / late-joining viewers see live updates immediately!
  useEffect(() => {
    if (!screenOn || !activeCastBoardIdRef.current || !localScreenStreamRef.current) return;
    const boardId = activeCastBoardIdRef.current;
    const stream = localScreenStreamRef.current;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = stream;
    void video.play().catch(() => undefined);

    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    let lastSentAt = 0;

    const pushFrame = () => {
      const sock = wsRef.current;
      if (
        !ctx ||
        activeCastBoardIdRef.current !== boardId ||
        !sock ||
        sock.readyState !== WebSocket.OPEN ||
        video.readyState < 2 ||
        video.videoWidth === 0
      ) {
        return;
      }
      // Voice always wins on the shared TCP WebSocket: drop heavy JPEG frame if send buffer is busy
      if (sock.bufferedAmount > 48_000) return;

      const now = performance.now();
      const desired = activeDesiredPeersRef.current;
      const lkOk = liveKitRef.current?.isConnected() ?? false;
      let needsFallbackViewer = false;
      for (const pid of desired) {
        if (lkOk && liveKitRef.current?.isPeerConnected(pid)) continue;
        if (meshRef.current?.isPeerConnected(pid)) continue;
        needsFallbackViewer = true;
        break;
      }
      const speakingOnRelay = voiceRelayRef.current?.isTransmitting() ?? false;
      // When every nearby viewer already receives live UDP video via LiveKit SFU or WebRTC,
      // only emit a lightweight preview snapshot every 3.5s for late joiners.
      const minIntervalMs = !needsFallbackViewer ? 3500 : speakingOnRelay ? 950 : 420;
      if (lastSentAt > 0 && now - lastSentAt < minIntervalMs) return;

      const cw = canvas.width;
      const ch = canvas.height;
      ctx.fillStyle = '#090B10';
      ctx.fillRect(0, 0, cw, ch);
      const scale = Math.min(cw / video.videoWidth, ch / video.videoHeight);
      const dw = video.videoWidth * scale;
      const dh = video.videoHeight * scale;
      ctx.drawImage(video, (cw - dw) * 0.5, (ch - dh) * 0.5, dw, dh);
      try {
        const startQ = speakingOnRelay ? 0.38 : 0.56;
        const maxChars = speakingOnRelay ? 140_000 : 260_000;
        let dataUrl = canvas.toDataURL('image/jpeg', startQ);
        if (dataUrl.length > maxChars) dataUrl = canvas.toDataURL('image/jpeg', speakingOnRelay ? 0.28 : 0.42);
        if (dataUrl.length > maxChars) dataUrl = canvas.toDataURL('image/jpeg', 0.24);
        if (dataUrl.length <= 272_000) {
          lastSentAt = now;
          sendWs({ type: 'board_frame', boardId, dataUrl });
        }
      } catch {
        // ignore canvas capture error
      }
    };

    const timer = window.setInterval(pushFrame, 420);
    const firstTimer = window.setTimeout(pushFrame, 180);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(firstTimer);
      try {
        video.pause();
        video.srcObject = null;
      } catch {
        // ignore
      }
    };
  }, [screenOn, sendWs]);

  const toggleScreen = useCallback(async () => {
    if (screenOnRef.current) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      pushToast(tRef.current.toasts.screenDenied);
      return;
    }
    try {
      let s: MediaStream;
      try {
        s = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 20 } },
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            suppressLocalAudioPlayback: false,
          } as MediaTrackConstraints,
          systemAudio: 'include',
        } as DisplayMediaStreamOptions);
      } catch (err1) {
        const name = err1 instanceof DOMException ? err1.name : '';
        if (name === 'NotAllowedError' || name === 'AbortError' || name === 'NotFoundError') throw err1;
        s = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 20 } },
          audio: false,
        });
      }
      const track = s.getVideoTracks()[0];
      if (!track) return;
      const screenAudioTrack = s.getAudioTracks()[0] ?? null;
      if (screenAudioTrack) {
        try {
          if ('contentHint' in screenAudioTrack) screenAudioTrack.contentHint = 'music';
        } catch {
          // ignore
        }
        screenAudioTrack.onended = () => {
          if (localScreenAudioTrackRef.current?.id === screenAudioTrack.id) {
            localScreenAudioTrackRef.current = null;
            void meshRef.current?.setLocalTracks({ screenAudio: null });
            void liveKitRef.current?.setLocalTracks({ screenAudio: null });
          }
        };
      }
      track.onended = () => {
        void stopScreenShare();
      };
      localScreenTrackRef.current = track;
      localScreenAudioTrackRef.current = screenAudioTrack;
      // Keep local preview video-only so the presenter never hears their own shared audio in-game
      localScreenStreamRef.current = new MediaStream([track]);
      screenOnRef.current = true;
      setScreenOn(true);
      selfRef.current.screenOn = true;
      await Promise.all([
        meshRef.current?.setLocalTracks({ screen: track, screenAudio: screenAudioTrack }),
        liveKitRef.current?.setLocalTracks({ screen: track, screenAudio: screenAudioTrack }),
      ]);
      sendWs({ type: 'state', screenOn: true });
    } catch {
      pushToast(tRef.current.toasts.screenDenied);
    }
  }, [pushToast, sendWs, stopScreenShare]);

  const triggerReaction = useCallback(
    (emoji: string) => {
      sendWs({ type: 'reaction', emoji });
      // Optimistically render immediately if offline / subtle latency
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        reactionsRef.current.push({
          id: Math.random().toString(36).slice(2),
          peerId: selfRef.current.id,
          emoji,
          x: selfRef.current.x,
          y: selfRef.current.y,
          timestamp: Date.now(),
        });
      }
    },
    [sendWs],
  );

  const toggleHand = useCallback(() => {
    setHandRaised((prev) => {
      const next = !prev;
      selfRef.current.handRaised = next;
      sendWs({ type: 'state', handRaised: next });
      return next;
    });
  }, [sendWs]);

  const toggleDemo = useCallback(() => {
    void audioEngine.resume();
    setDemoEnabled((prev) => {
      const next = !prev;
      setShowDemoTip(next);
      pushToast(next ? tRef.current.toasts.demoEnabled : tRef.current.toasts.demoDisabled);
      return next;
    });
  }, [audioEngine, pushToast]);

  const sitNearest = useCallback(() => {
    const s = selfRef.current;
    const curMap = mapRef.current;
    const curLvl = elevationToStoryLevel(selfElevRef.current, curMap);
    // Allow tapping the Sit/Stand button or pressing E while seated to stand back up cleanly
    if (s.sittingSeatId && s.sittingSeatId !== '__car_driver') {
      s.sittingSeatId = null;
      pendingSeatRef.current = null;
      const freed = resolveCollisions(curMap, s.x, s.y, undefined, curLvl);
      s.x = freed.x;
      s.y = freed.y;
      return;
    }
    const seat = nearestSeatRef.current;
    if (!seat) return;
    const seatLvl = seat.level === 2 ? 2 : seat.level === 1 ? 1 : 0;
    // Never teleport across floors or through a wall/closed door when sitting!
    if (seatLvl !== curLvl) return;
    if (hasWallOrClosedDoorBetween(curMap, s.x, s.y, seat.x, seat.y, curLvl)) return;
    s.x = seat.x;
    s.y = seat.y;
    s.facing = seat.facing;
    s.sittingSeatId = seat.id;
    pathRef.current = [];
    pendingSeatRef.current = null;
    if (is3DRef.current && camera3DRef.current.mode === 'first_person') {
      camera3DRef.current.yaw = seat.facing + Math.PI / 2;
      camera3DRef.current.fpPitch = -0.02;
    }
  }, []);

  const handleCopyInvite = useCallback(() => {
    const basePath = isPlayOnly ? '/play' : window.location.pathname;
    const url = `${window.location.origin}${basePath}?room=${encodeURIComponent(roomId)}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).catch(() => {});
    }
    pushToast(tRef.current.toasts.copiedLink);
  }, [isPlayOnly, pushToast, roomId]);

  const handleTogglePanel = useCallback((tab: 'people' | 'chat') => {
    setPanelTab((prev) => {
      const next = prev === tab ? null : tab;
      if (next === 'chat') {
        setUnreadChat(0);
        window.setTimeout(() => chatInputRef.current?.focus(), 60);
      }
      return next;
    });
  }, []);

  const handleStatusChange = useCallback(
    (next: UserStatus) => {
      setStatus(next);
      selfRef.current.status = next;
      sendWs({ type: 'state', status: next });
    },
    [sendWs],
  );

  const handleSendChat = useCallback(
    (text: string, scope: ChatScope) => {
      sendWs({ type: 'chat', text, scope });
    },
    [sendWs],
  );

  const handleWave = useCallback(
    (peerId: string) => {
      const peer = peersRef.current.get(peerId);
      sendWs({ type: 'wave', targetId: peerId });
      if (peer) pushToast(tRef.current.toasts.waveSent(peer.name));
    },
    [pushToast, sendWs],
  );

  const handleSwitchMap = useCallback(
    (nextMapId: MapId) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        sendWs({ type: 'change_map', mapId: nextMapId });
      } else {
        // Offline / solo immediate reset
        const fresh = cloneMap(getMap(nextMapId));
        mapRef.current = fresh;
        mapVersionRef.current += 1;
        setMap(fresh);
        setMapVersion(mapVersionRef.current);
        undoStackRef.current = [];
        redoStackRef.current = [];
        setUndoCount(0);
        setRedoCount(0);
        setSelectedTarget(null);
        camera3DRef.current.targetX = fresh.defaultSpawn.x;
        camera3DRef.current.targetY = fresh.defaultSpawn.y;
        camera3DRef.current.yaw = getDefaultYaw(fresh);
        camera3DRef.current.fpPitch = -0.02;
        camera3DRef.current.distance = getDefaultCameraDistance(fresh);
        selfRef.current.facing = camera3DRef.current.yaw - Math.PI / 2;
        selfRef.current.renderFacing = selfRef.current.facing;
      }
      setSettingsOpen(false);
    },
    [sendWs],
  );

  // Keyboard shortcuts (using event.code so Persian/Farsi keyboard layout works flawlessly!)
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Undo / Redo in World Builder (works with Ctrl or Cmd)
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !isTyping(e.target) && buildModeRef.current) {
        if (e.code === 'KeyZ' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
          return;
        }
        if (e.code === 'KeyD' && selectedTargetRef.current) {
          e.preventDefault();
          handleDuplicateSelected();
          return;
        }
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTyping(e.target)) {
        if (e.code === 'Escape') {
          (e.target as HTMLElement).blur();
        }
        return;
      }

      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }

      keysRef.current.add(e.code);

      // Resume AudioContext gracefully on first interaction if needed
      if (audioEngine.getState() === 'suspended') {
        void audioEngine.resume();
      }

      if (e.repeat) return;

      switch (e.code) {
        case 'KeyM':
          void toggleMic();
          break;
        case 'KeyV':
          if (!isPlayOnly) void toggleCam();
          break;
        case 'KeyH':
          if (activeCarRef.current && !buildModeRef.current) {
            gameAudioRef.current?.attachContext(audioEngine.ensureContext());
            gameAudioRef.current?.setHorn(true);
          } else if (!isPlayOnly) {
            toggleHand();
          }
          break;
        case 'KeyB':
          if (!isPlayOnly) toggleBuildMode();
          break;
        case 'KeyC':
          toggleCameraMode();
          break;
        case 'KeyL':
          if (!e.repeat && activeCarRef.current && !buildModeRef.current) {
            e.preventDefault();
            toggleCarHeadlights();
          }
          break;
        case 'KeyR':
          if (buildModeRef.current) {
            e.preventDefault();
            handleRotateAction();
          } else if (!e.repeat && activeCarRef.current) {
            e.preventDefault();
            resetCarOnTrack();
          }
          break;
        case 'Delete':
        case 'Backspace':
          if (buildModeRef.current && selectedTargetRef.current) {
            e.preventDefault();
            deleteHitTarget(selectedTargetRef.current);
          }
          break;
        case 'KeyE':
          if (!e.repeat && !buildModeRef.current) {
            if (activeCarRef.current) {
              e.preventDefault();
              exitCarRef.current();
            } else if (nearestCarIdRef.current) {
              e.preventDefault();
              enterCarRef.current(nearestCarIdRef.current);
            } else if (nearestSeatRef.current || selfRef.current.sittingSeatId) {
              sitNearest();
            } else if (nearestDoorRef.current) {
              e.preventDefault();
              toggleDoorOpenRef.current(nearestDoorRef.current.id, false);
            } else if (nearestBoardIdRef.current) {
              e.preventDefault();
              setOpenBoardModal({ boardId: nearestBoardIdRef.current, view: 'controls' });
            }
          }
          break;
        case 'KeyG':
          if (!e.repeat && !buildModeRef.current && nearestBoardIdRef.current) {
            e.preventDefault();
            setOpenBoardModal({ boardId: nearestBoardIdRef.current, view: 'controls' });
          }
          break;
        case 'KeyF':
          if (!e.repeat && !buildModeRef.current) {
            if (activeCarRef.current) {
              e.preventDefault();
              exitCarRef.current();
            } else if (nearestDoorRef.current) {
              e.preventDefault();
              toggleDoorOpenRef.current(nearestDoorRef.current.id, false);
            } else if (nearestCarIdRef.current) {
              e.preventDefault();
              enterCarRef.current(nearestCarIdRef.current);
            }
          }
          break;
        case 'KeyT':
          if (isPlayOnly) break;
          e.preventDefault();
          if (buildModeRef.current && is3DRef.current) {
            toggleTopDownView();
          } else {
            setPanelTab('chat');
            setUnreadChat(0);
            window.setTimeout(() => chatInputRef.current?.focus(), 40);
          }
          break;
        case 'Slash':
          if (isPlayOnly) break;
          e.preventDefault();
          setPanelTab('chat');
          setUnreadChat(0);
          window.setTimeout(() => chatInputRef.current?.focus(), 40);
          break;
        case 'Escape':
          setSettingsOpen(false);
          setPanelTab(null);
          if (buildModeRef.current) {
            setSelectedTarget(null);
            wallChainAnchorRef.current = null;
            builderPreviewRef.current = { kind: 'none' };
          }
          break;
        case 'Space': {
          // While driving the Pride car, Space stays the handbrake for drifting.
          if (activeCarRef.current && !buildModeRef.current) {
            e.preventDefault();
            break;
          }
          if (buildModeRef.current) break;
          // Press-to-talk moved to `Y` (see KeyY) so Space is free for a responsive jump.
          // Holding Shift+Space also stacks a quick PTT so long-time users never get stuck.
          if (e.shiftKey) {
            e.preventDefault();
            if (!micOnRef.current && !pttRef.current) {
              pttRef.current = true;
              setPttActive(true);
              void ensureMicTrack().then((tr) => {
                if (tr && pttRef.current) {
                  tr.enabled = true;
                  selfRef.current.micOn = true;
                  sendWs({ type: 'state', micOn: true });
                } else if (!tr) {
                  pttRef.current = false;
                  setPttActive(false);
                }
              });
            }
            break;
          }
          e.preventDefault();
          triggerJumpRef.current();
          break;
        }
        case 'KeyY': {
          // Hold Y for push-to-talk (Space is now jump)
          if (activeCarRef.current && !buildModeRef.current) break;
          if (micOnRef.current || pttRef.current) break;
          pttRef.current = true;
          setPttActive(true);
          void ensureMicTrack().then((tr) => {
            if (tr && pttRef.current) {
              tr.enabled = true;
              selfRef.current.micOn = true;
              sendWs({ type: 'state', micOn: true });
            } else if (!tr) {
              pttRef.current = false;
              setPttActive(false);
            }
          });
          break;
        }
        case 'Digit1':
        case 'Digit2':
        case 'Digit3':
        case 'Digit4':
        case 'Digit5':
        case 'Digit6': {
          const idx = Number(e.code.slice(5)) - 1;
          const em = QUICK_REACTIONS[idx];
          if (em) triggerReaction(em);
          break;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      if (e.code === 'KeyH') {
        gameAudioRef.current?.setHorn(false);
      }
      if ((e.code === 'Space' || e.code === 'KeyY') && pttRef.current) {
        pttRef.current = false;
        setPttActive(false);
        if (!micOnRef.current) {
          if (localAudioTrackRef.current) {
            localAudioTrackRef.current.enabled = false;
          }
          selfRef.current.micOn = false;
          sendWs({ type: 'state', micOn: false, speaking: false });
        }
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
      if (pttRef.current) {
        pttRef.current = false;
        setPttActive(false);
        if (!micOnRef.current && localAudioTrackRef.current) {
          localAudioTrackRef.current.enabled = false;
          selfRef.current.micOn = false;
          sendWs({ type: 'state', micOn: false, speaking: false });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    audioEngine,
    deleteHitTarget,
    toggleTopDownView,
    ensureMicTrack,
    handleDuplicateSelected,
    handleRedo,
    handleRotateAction,
    handleUndo,
    sendWs,
    sitNearest,
    toggleBuildMode,
    toggleCam,
    toggleCameraMode,
    toggleCarHeadlights,
    resetCarOnTrack,
    toggleHand,
    toggleMic,
    triggerReaction,
  ]);

  // Main 60 FPS Simulation + Spatial Audio + Canvas Render loop
  useEffect(() => {
    if (!rendererRef.current) {
      rendererRef.current = new FloorRenderer();
    }
    const renderer = rendererRef.current;

    let rafId = 0;
    let lastFrame = performance.now();
    let lastHudSync = 0;
    let lastProximitySync = 0;
    let lastAcousticSync = 0;
    let fpsFrames = 0;
    let fpsWindowStart = lastFrame;
    const demoLinkCache = new Map<string, ReturnType<typeof computeAcousticLink>>();

    let lastRenderedAt = lastFrame;
    const frame = (now: number) => {
      // Pause heavy 3D rendering when the browser tab is hidden to prevent GPU heat & battery drain
      if (typeof document !== 'undefined' && document.hidden) {
        lastFrame = now;
        lastRenderedAt = now;
        fpsFrames = 0;
        fpsWindowStart = now;
        rafId = window.requestAnimationFrame(frame);
        return;
      }

      // Optional 30 / 60 FPS cap (helps prevent mobile thermal throttling over long sessions)
      const cap = settingsRef.current.fpsCap;
      if (cap > 0) {
        const minIntervalMs = 1000 / cap - 1.2;
        if (now - lastRenderedAt < minIntervalMs) {
          rafId = window.requestAnimationFrame(frame);
          return;
        }
      }
      lastRenderedAt = now;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;
      const timeSec = now / 1000;

      // Lightweight live FPS sampler (updates React state at most once per 650ms)
      fpsFrames += 1;
      const fpsElapsed = now - fpsWindowStart;
      if (fpsElapsed >= 650) {
        const measured = Math.round((fpsFrames * 1000) / fpsElapsed);
        fpsFrames = 0;
        fpsWindowStart = now;
        setLiveFps((prev) => (prev === measured ? prev : measured));
        const cullPct = world3dRef.current?.getViewCullingStats().skippedPct ?? 0;
        setLiveCulledPct((prev) => (prev === cullPct ? prev : cullPct));
        const curDpr = Number((world3dRef.current?.getEffectiveDpr() ?? 0).toFixed(2));
        setLiveDpr((prev) => (prev === curDpr ? prev : curDpr));
      }
      const doAcoustic = now - lastAcousticSync >= 60;
      if (doAcoustic) lastAcousticSync = now;

      const curMap = mapRef.current;
      const curSettings = settingsRef.current;
      const self = selfRef.current;
      const keys = keysRef.current;

      // 0. Smooth keyboard turning & subtle drag-release inertia in 3D mode
      const cam3d = camera3DRef.current;
      const inFirstPerson = is3DRef.current && cam3d.mode === 'first_person' && !buildModeRef.current;
      const isDrivingCar = Boolean(activeCarRef.current) && !buildModeRef.current;
      if (is3DRef.current) {
        const turnSpeed = inFirstPerson ? 1.75 : 1.85;
        if (keys.has('KeyQ') || (inFirstPerson && !isDrivingCar && keys.has('ArrowLeft'))) {
          cam3d.yaw -= dt * turnSpeed;
          lookRef.current.velYaw = 0;
          if (isDrivingCar) carCamManualUntilRef.current = now + 2200;
        }
        if (
          (keys.has('KeyE') &&
            (buildModeRef.current ||
              (!isDrivingCar &&
                !nearestCarIdRef.current &&
                !nearestSeatRef.current &&
                !nearestDoorRef.current &&
                !self.sittingSeatId))) ||
          (inFirstPerson && !isDrivingCar && keys.has('ArrowRight'))
        ) {
          cam3d.yaw += dt * turnSpeed;
          lookRef.current.velYaw = 0;
        }

        // Gentle exponential coast when releasing a mouse/touch flick drag
        const lk = lookRef.current;
        if (!dragRef.current.active && (Math.abs(lk.velYaw) > 0.004 || Math.abs(lk.velPitch) > 0.004)) {
          cam3d.yaw += lk.velYaw * dt;
          if (inFirstPerson) {
            cam3d.fpPitch = Math.max(-1.12, Math.min(1.02, cam3d.fpPitch + lk.velPitch * dt));
          } else {
            const minOrbitPitch = buildModeRef.current ? 0.28 : 0.08;
            cam3d.pitch = Math.max(minOrbitPitch, Math.min(1.52, cam3d.pitch + lk.velPitch * dt));
          }
          const damp = Math.exp(-11 * dt);
          lk.velYaw *= damp;
          lk.velPitch *= damp;
        }
      }

      // 1. Input vector (WASD / Arrows / Touch Joystick — drives Pride 131 when seated inside!)
      const activeCar = !buildModeRef.current ? activeCarRef.current : null;
      if (activeCar) {
        const joyX = joyVecRef.current.x;
        const joyY = joyVecRef.current.y;
        const td = touchDriveRef.current;
        const throttle = Math.max(
          td.throttle,
          keys.has('KeyW') || keys.has('ArrowUp') ? 1 : joyY < -0.1 ? Math.min(1, -joyY) : 0,
        );
        const brake = Math.max(
          td.brake,
          keys.has('KeyS') || keys.has('ArrowDown') ? 1 : joyY > 0.1 ? Math.min(1, joyY) : 0,
        );
        let steer = Math.abs(td.steer) > 0.05 ? td.steer : Math.abs(joyX) > 0.08 ? joyX : 0;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) steer -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) steer += 1;
        steer = Math.max(-1, Math.min(1, steer));
        const handbrake =
          td.handbrake || keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight');

        const raceState = hasDriftTrack(curMap) ? ensureDriftRaceState() : null;
        const holdingLaunch =
          raceState !== null &&
          (raceState.countdownPhase === '3' ||
            raceState.countdownPhase === '2' ||
            raceState.countdownPhase === '1');
        const physThrottle = holdingLaunch ? 0 : throttle;
        const physBrake = holdingLaunch ? 1 : brake;
        carLastInputRef.current = { throttle, brake, steer, handbrake };

        stepCarPhysics(
          activeCar,
          { throttle: physThrottle, brake: physBrake, steer, handbrake },
          curMap,
          dt,
        );

        // Advance Drift & Race Circuit lap timer, checkpoints, combo banking & 3-2-1-GO lights!
        if (raceState) {
          const ev = stepDriftRaceState(raceState, activeCar.x, activeCar.y, activeCar.driftScore, now);
          if (ev.countdownTick === '3' || ev.countdownTick === '2' || ev.countdownTick === '1') {
            gameAudioRef.current?.playRaceTone('tick');
          } else if (ev.countdownTick === 'go') {
            gameAudioRef.current?.playRaceTone('go');
          }
          if (ev.checkpointCleared) {
            gameAudioRef.current?.playRaceTone('cp');
          }
          if (ev.driftBanked?.isRecord) {
            persistDriftRecords(raceState);
          }
          if (ev.lapCompleted) {
            persistDriftRecords(raceState);
            gameAudioRef.current?.playRaceTone(ev.lapCompleted.isBest ? 'best' : 'lap');
            const timeStr = formatLapTime(ev.lapCompleted.lapMs);
            pushToast(
              ev.lapCompleted.isBest
                ? localeRef.current === 'fa'
                  ? `🏆 رکورد جدید دور ${ev.lapCompleted.lapNumber}: ${timeStr}!`
                  : `🏆 New Best Lap ${ev.lapCompleted.lapNumber}: ${timeStr}!`
                : localeRef.current === 'fa'
                  ? `🏁 پایان دور ${ev.lapCompleted.lapNumber}: ${timeStr}`
                  : `🏁 Lap ${ev.lapCompleted.lapNumber}: ${timeStr}`,
            );
          }
        }

        // Gentle procedural driving engine / tire / drift / bump SFX (auto-ducks under voice chat!)
        const ga = gameAudioRef.current;
        if (ga) {
          const actx = audioEngine.getContext();
          if (actx) ga.attachContext(actx);
          const latSpeed = Math.abs(
            -Math.sin(activeCar.heading) * activeCar.vx + Math.cos(activeCar.heading) * activeCar.vy,
          );
          ga.updateDriving(
            {
              kind: activeCar.carKind,
              speedMps: activeCar.speedMps,
              throttle,
              brake,
              handbrake,
              lateralSpeedMps: latSpeed,
            },
            now,
          );
        }

        // Keep live 2D furniture entry synced in place (zero clone, zero rebuild!)
        const carFurn = curMap.furniture.find((f) => f.id === activeCar.carId);
        if (carFurn) {
          carFurn.x = activeCar.x - carFurn.w * 0.5;
          carFurn.y = activeCar.y - carFurn.h * 0.5;
          carFurn.rotation = activeCar.heading;
          if (!is3DRef.current && activeCar.speedMps > 0.05) {
            rendererRef.current?.invalidateCache();
          }
        }

        // Seat the driver's avatar squarely behind the Pride's left-hand steering wheel!
        const renderPpm = Math.min(getMapPxPerMeter(curMap), 50);
        const cosH = Math.cos(activeCar.heading);
        const sinH = Math.sin(activeCar.heading);
        const leftX = sinH;
        const leftY = -cosH;
        const seatFwdPx = 0.06 * renderPpm;
        const seatLeftPx = 0.35 * renderPpm;
        self.x = activeCar.x + cosH * seatFwdPx + leftX * seatLeftPx;
        self.y = activeCar.y + sinH * seatFwdPx + leftY * seatLeftPx;
        self.renderX = self.x;
        self.renderY = self.y;
        self.facing = activeCar.heading;
        self.renderFacing = activeCar.heading;
        self.sittingSeatId = '__car_driver';
        pathRef.current = [];
        moveVelRef.current = { x: 0, y: 0 };

        // Smooth cinematic drift camera:
        // - In 1st-person (cockpit/hood): rigidly track car yaw delta so free-look stays relative to the cabin
        //   and snaps straight ahead with ZERO pillar-clipping lag when not looking around!
        // - In 3rd-person (chase): blend heading & velocity vector so wide sideways drifts stay framed!
        const headingDelta = activeCar.heading - carLastHeadingRef.current;
        carLastHeadingRef.current = activeCar.heading;
        if (inFirstPerson && Math.abs(headingDelta) < 1.5) {
          cam3d.yaw += headingDelta;
        }
        if (dragRef.current.active) {
          carCamManualUntilRef.current = now + 2000;
          if (inFirstPerson) {
            // Clamp cockpit head-turn relative to steering wheel (±130°) for natural inside-car look
            const forwardYaw = activeCar.heading + Math.PI / 2;
            let rel = ((cam3d.yaw - forwardYaw + Math.PI) % (Math.PI * 2));
            if (rel < 0) rel += Math.PI * 2;
            rel -= Math.PI;
            const clampedRel = Math.max(-2.25, Math.min(2.25, rel));
            cam3d.yaw = forwardYaw + clampedRel;
          }
        } else if (is3DRef.current && now >= carCamManualUntilRef.current) {
          if (inFirstPerson) {
            const targetYaw = activeCar.heading + Math.PI / 2;
            let diff = ((targetYaw - cam3d.yaw + Math.PI) % (Math.PI * 2));
            if (diff < 0) diff += Math.PI * 2;
            diff -= Math.PI;
            cam3d.yaw = Math.abs(diff) < 0.01 ? targetYaw : lerpAngle(cam3d.yaw, targetYaw, Math.min(1, dt * 12));
            const restPitch = carCamPresetRef.current === 'hood' ? -0.045 : -0.028;
            cam3d.fpPitch += (restPitch - cam3d.fpPitch) * Math.min(1, dt * 5);
          } else if (activeCar.speedMps > 0.35) {
            const velAngle =
              activeCar.forwardSpeedMps >= -0.4
                ? Math.atan2(activeCar.vy, activeCar.vx)
                : activeCar.heading;
            // Blend 65% nose heading + 35% travel angle so the rear swing-out stays framed during drifts
            const chaseAngle = lerpAngle(activeCar.heading, velAngle, 0.35);
            const targetYaw = chaseAngle + Math.PI / 2;
            const followRate = Math.min(6.4, 2.0 + activeCar.speedMps * 0.3);
            cam3d.yaw = lerpAngle(cam3d.yaw, targetYaw, Math.min(1, dt * followRate));
          }
        }

        // Ultra-lightweight ~110-byte live pose sync at 20Hz while driving (ZERO 126KB map serialization -> zero voice/car lag!)
        if (now - lastCarSyncAtRef.current >= 50) {
          lastCarSyncAtRef.current = now;
          const sock = wsRef.current;
          if (sock && sock.readyState === WebSocket.OPEN && sock.bufferedAmount < 64_000) {
            sock.send(
              JSON.stringify({
                type: 'car_pose',
                carId: activeCar.carId,
                x: Number(activeCar.x.toFixed(1)),
                y: Number(activeCar.y.toFixed(1)),
                rotation: Number(activeCar.heading.toFixed(4)),
                vx: Number(activeCar.vx.toFixed(1)),
                vy: Number(activeCar.vy.toFixed(1)),
                steerAngle: Number(activeCar.steerAngle.toFixed(3)),
                speedMps: Number(activeCar.speedMps.toFixed(2)),
                driftIntensity: Number(activeCar.driftIntensity.toFixed(2)),
                driving: true,
              }),
            );
          }
        }
      } else {
      let ix = joyVecRef.current.x;
      let iy = joyVecRef.current.y;
      if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;
      if (keys.has('KeyA') || (!inFirstPerson && keys.has('ArrowLeft'))) ix -= 1;
      if (keys.has('KeyD') || (!inFirstPerson && keys.has('ArrowRight'))) ix += 1;

      const sprinting = joyVecRef.current.sprint || keys.has('ShiftLeft') || keys.has('ShiftRight');
      const isCompactIndoor = curMap.id === 'classroom' && inFirstPerson;
      const moveSpeed = isCompactIndoor ? (sprinting ? 245 : 155) : sprinting ? 330 : 235;

      const inputMag = Math.hypot(ix, iy);
      if (inputMag > 0.05) {
        const localRight = ix / Math.max(1, inputMag);
        const localFwd = -iy / Math.max(1, inputMag);
        let wxDir = localRight;
        let wyDir = -localFwd;
        if (is3DRef.current) {
          const sinY = Math.sin(cam3d.yaw);
          const cosY = Math.cos(cam3d.yaw);
          // fwd = (sinY, -cosY), right = (cosY, sinY)
          wxDir = localFwd * sinY + localRight * cosY;
          wyDir = localFwd * -cosY + localRight * sinY;
        }

        if (buildModeRef.current) {
          // In Build Mode, WASD pans the architect camera smoothly over the 3D floor (scales w/ zoom!)
          moveVelRef.current.x = 0;
          moveVelRef.current.y = 0;
          cam3d.followSelf = false;
          cameraRef.current.followSelf = false;
          const basePan = Math.max(380, cam3d.distance * 24);
          const panSpeed = sprinting ? basePan * 1.9 : basePan;
          cam3d.targetX = Math.max(0, Math.min(curMap.width, cam3d.targetX + wxDir * panSpeed * dt));
          cam3d.targetY = Math.max(0, Math.min(curMap.height, cam3d.targetY + wyDir * panSpeed * dt));
          cameraRef.current.x = cam3d.targetX;
          cameraRef.current.y = cam3d.targetY;
        } else {
          // Manual movement cancels auto-walk & stands up, with smooth velocity acceleration
          pathRef.current = [];
          pendingSeatRef.current = null;
          self.sittingSeatId = null;
          cameraRef.current.followSelf = true;
          cam3d.followSelf = true;

          const accel = 1 - Math.exp(-15 * dt);
          moveVelRef.current.x += (wxDir * moveSpeed - moveVelRef.current.x) * accel;
          moveVelRef.current.y += (wyDir * moveSpeed - moveVelRef.current.y) * accel;

      const selfFloorLevel = elevationToStoryLevel(selfElevRef.current, curMap);
      const nextPos = resolveCollisions(
        curMap,
        self.x + moveVelRef.current.x * dt,
        self.y + moveVelRef.current.y * dt,
        undefined,
        selfFloorLevel,
      );
      self.x = nextPos.x;
      self.y = nextPos.y;
      self.facing = inFirstPerson ? cam3d.yaw - Math.PI / 2 : Math.atan2(wyDir, wxDir);
        }
      } else if (pathRef.current.length > 0) {
        moveVelRef.current.x = 0;
        moveVelRef.current.y = 0;
        const wp = pathRef.current[0];
        const dx = wp.x - self.x;
        const dy = wp.y - self.y;
        const dist = Math.hypot(dx, dy);
        const step = moveSpeed * dt;

        if (dist <= step + 2) {
          self.x = wp.x;
          self.y = wp.y;
          pathRef.current.shift();
          if (pathRef.current.length === 0 && pendingSeatRef.current) {
            const ps = pendingSeatRef.current;
            const psLvl = ps.level === 2 ? 2 : ps.level === 1 ? 1 : 0;
            const curLvl = elevationToStoryLevel(selfElevRef.current, curMap);
            let psTaken = false;
            for (const peer of peersRef.current.values()) {
              if (peer.sittingSeatId === ps.id) {
                psTaken = true;
                break;
              }
            }
            if (
              psLvl === curLvl &&
              !psTaken &&
              !hasWallOrClosedDoorBetween(curMap, self.x, self.y, ps.x, ps.y, curLvl)
            ) {
              self.x = ps.x;
              self.y = ps.y;
              self.facing = ps.facing;
              self.sittingSeatId = ps.id;
              if (is3DRef.current && cam3d.mode === 'first_person') {
                cam3d.yaw = ps.facing + Math.PI / 2;
                cam3d.fpPitch = -0.02;
              }
            }
            pendingSeatRef.current = null;
          }
        } else {
          const nx = dx / dist;
          const ny = dy / dist;
          const selfLvl = elevationToStoryLevel(selfElevRef.current, curMap);
          const resolved = resolveCollisions(curMap, self.x + nx * step, self.y + ny * step, undefined, selfLvl);
          // Abort path if wedged unexpectedly
          if (Math.hypot(resolved.x - self.x, resolved.y - self.y) < step * 0.12) {
            pathRef.current = [];
            pendingSeatRef.current = null;
          } else {
            self.x = resolved.x;
            self.y = resolved.y;
            self.facing = Math.atan2(ny, nx);
          }
        }
      }

      // Smooth gentle deceleration when releasing movement keys (eliminates stop-start jerk)
      if (inputMag <= 0.05 && pathRef.current.length === 0 && !buildModeRef.current && !self.sittingSeatId) {
        const mv = moveVelRef.current;
        if (Math.hypot(mv.x, mv.y) > 2) {
          const selfLvl = elevationToStoryLevel(selfElevRef.current, curMap);
          const nextPos = resolveCollisions(curMap, self.x + mv.x * dt, self.y + mv.y * dt, undefined, selfLvl);
          self.x = nextPos.x;
          self.y = nextPos.y;
          const decel = Math.exp(-16 * dt);
          mv.x *= decel;
          mv.y *= decel;
        } else {
          mv.x = 0;
          mv.y = 0;
        }
      }
      } // end walking vs driving Pride car

      // Smoothly update walkable floor elevation (stays under 2nd-floor ceilings, climbs stairs & tall_stairs to +3.0m!)
      const sittingSeat = self.sittingSeatId
        ? curMap.seats.find((s) => s.id === self.sittingSeatId)
        : undefined;
      const targetSelfElev = sittingSeat
        ? getFloorElevation(
            curMap,
            sittingSeat.x,
            sittingSeat.y,
            undefined,
            sittingSeat.level === 2 ? 2 : sittingSeat.level === 1 ? 1 : 0,
          )
        : getFloorElevation(curMap, self.x, self.y, selfElevRef.current);
      const prevSelfElev = selfElevRef.current;
      if (Math.abs(targetSelfElev - selfElevRef.current) > 0.002) {
        selfElevRef.current += (targetSelfElev - selfElevRef.current) * Math.min(1, dt * 16);
      } else {
        selfElevRef.current = targetSelfElev;
      }

      // Vertical jump physics: gravity, coyote time, buffered presses & a soft landing dip
      const jumpState = jumpStateRef.current;
      const canJump =
        !buildModeRef.current &&
        !activeCarRef.current &&
        !self.sittingSeatId &&
        pathRef.current.length === 0;
      const jumpResult = stepJumpPhysics(
        jumpState,
        dt,
        canJump,
        selfElevRef.current - prevSelfElev,
      );
      if (jumpResult.jumped) {
        gameAudioRef.current?.playJump();
      }
      if (jumpResult.landed) {
        gameAudioRef.current?.playLand(jumpResult.impactSpeed);
      }
      selfLandDipRef.current = jumpState.landDipM;
      const curJumpY = Math.round(jumpState.y * 1000) / 1000;
      self.jumpY = curJumpY > 0.01 ? curJumpY : undefined;

      // In 1st-person view, sync avatar head facing with your camera gaze so peers see where you look
      if (is3DRef.current && cam3d.mode === 'first_person' && !buildModeRef.current && !self.sittingSeatId && pathRef.current.length === 0) {
        self.facing = cam3d.yaw - Math.PI / 2;
      }

      // Smooth visual interpolation for self
      self.renderX += (self.x - self.renderX) * Math.min(1, dt * 22);
      self.renderY += (self.y - self.renderY) * Math.min(1, dt * 22);
      self.renderFacing = lerpAngle(self.renderFacing, self.facing, Math.min(1, dt * 16));

      // Detect active zone transitions
      const zone = findZoneAt(curMap, self.x, self.y);
      const nextZoneId = zone ? zone.id : null;
      self.zoneId = nextZoneId;

      if (nextZoneId !== lastZoneIdRef.current) {
        const prevZone = getZoneById(curMap, lastZoneIdRef.current);
        lastZoneIdRef.current = nextZoneId;
        if (zone?.kind === 'private') {
          audioEngine.playUiCue('enter_private');
          pushToast(
            tRef.current.toasts.enteredPrivate(
              localeRef.current === 'fa' ? zone.nameFa : zone.nameEn,
            ),
          );
          setChatScope('zone');
        } else if (zone?.kind === 'stage') {
          audioEngine.playUiCue('enter_stage');
          pushToast(
            tRef.current.toasts.enteredStage(
              localeRef.current === 'fa' ? zone.nameFa : zone.nameEn,
            ),
          );
        } else if (prevZone) {
          audioEngine.playUiCue('leave_private');
          pushToast(tRef.current.toasts.leftZone);
          setChatScope((prev) => (prev === 'zone' ? 'nearby' : prev));
        }
      }

      // Find nearest unoccupied seat on the SAME story level within 48px (and NEVER through walls or closed doors!)
      const curStoryLvl = elevationToStoryLevel(selfElevRef.current, curMap);
      let closestSeat: SeatPoint | null = null;
      let closestDist = 48;
      if (!self.sittingSeatId) {
        for (const seat of curMap.seats) {
          const seatLvl = seat.level === 2 ? 2 : seat.level === 1 ? 1 : 0;
          if (seatLvl !== curStoryLvl) continue;
          const d = Math.hypot(seat.x - self.x, seat.y - self.y);
          if (d < closestDist) {
            let taken = false;
            for (const p of peersRef.current.values()) {
              if (p.sittingSeatId === seat.id) {
                taken = true;
                break;
              }
            }
            if (!taken && !hasWallOrClosedDoorBetween(curMap, self.x, self.y, seat.x, seat.y, curStoryLvl)) {
              closestDist = d;
              closestSeat = seat;
            }
          }
        }
      }
      nearestSeatRef.current = closestSeat;

      // Nearest interactive hinged door on the active story level (within comfortable arm reach)
      const curDoorLvl = curStoryLvl;
      let bestDoor: { id: string; isOpen: boolean } | null = null;
      let bestDoorD = Infinity;
      for (const f of curMap.furniture) {
        if (!isDoorKind(f.kind) || (f.level ?? 0) !== curDoorLvl) continue;
        const cx = f.x + f.w / 2;
        const cy = f.y + f.h / 2;
        const reach = Math.max(92, f.w * 0.65 + 48);
        const d = Math.hypot(cx - self.x, cy - self.y);
        if (d < reach && d < bestDoorD) {
          bestDoorD = d;
          bestDoor = { id: f.id, isOpen: f.doorOpen !== false };
        }
      }
      nearestDoorRef.current = bestDoor;

      // Nearest drivable Pride 131 car on the active story level (when walking on foot)
      let bestCarId: string | null = null;
      if (!activeCarRef.current) {
        let bestCarD = Infinity;
        for (const f of curMap.furniture) {
          if (!isDrivableCarKind(f.kind) || (f.level ?? 0) !== curDoorLvl) continue;
          const cx = f.x + f.w / 2;
          const cy = f.y + f.h / 2;
          const reach = Math.max(128, f.w * 0.62 + 52);
          const d = Math.hypot(cx - self.x, cy - self.y);
          if (d < reach && d < bestCarD) {
            bestCarD = d;
            bestCarId = f.id;
          }
        }
      }
      nearestCarIdRef.current = bestCarId;

      // Nearest visible live display / whiteboard on active story level (large cinema screen reaches the whole café!)
      let bestBoardId: string | null = null;
      if (!activeCarRef.current && !buildModeRef.current) {
        let bestBoardD = Infinity;
        for (const f of curMap.furniture) {
          if (!isLiveBoardKind(f.kind) || (f.level ?? 0) !== curDoorLvl) continue;
          const cx = f.x + f.w * 0.5;
          const cy = f.y + f.h * 0.5;
          const isLargeScreen = f.kind === 'screen' && f.w >= 140;
          const reach = isLargeScreen ? 680 : Math.max(210, f.w * 1.15);
          const d = Math.hypot(cx - self.x, cy - self.y);
          if (d < reach && d < bestBoardD) {
            const rot = f.rotation ?? 0;
            // Offset slightly in front of board (+local Z = (-sin(rot), cos(rot))) so mounting wall doesn't occlude
            const frontX = cx - Math.sin(rot) * 18;
            const frontY = cy + Math.cos(rot) * 18;
            if (!hasWallOrClosedDoorBetween(curMap, self.x, self.y, frontX, frontY, curDoorLvl)) {
              bestBoardD = d;
              bestBoardId = f.id;
            }
          }
        }
      }
      nearestBoardIdRef.current = bestBoardId;

      // Broadcast movement + continuous elevation (stairs/landings/upper stories) cleanly (~20Hz when moving)
      const ls = lastSentMoveRef.current;
      const curElevRounded = Math.round(selfElevRef.current * 100) / 100;
      const curJumpRounded = Math.round((self.jumpY ?? 0) * 100) / 100;
      const jumpChanged = Math.abs(curJumpRounded - lastSentJumpYRef.current) >= 0.12;
      const movedEnough =
        Math.hypot(self.x - ls.x, self.y - ls.y) > 1.5 ||
        Math.abs(curElevRounded - ls.elevM) > 0.025 ||
        Math.abs(self.facing - ls.facing) > 0.12 ||
        self.zoneId !== ls.zoneId ||
        self.sittingSeatId !== ls.seat ||
        jumpChanged;
      if (movedEnough && now - ls.at >= (jumpChanged ? 0 : 48)) {
        ls.x = self.x;
        ls.y = self.y;
        ls.elevM = curElevRounded;
        ls.facing = self.facing;
        ls.zoneId = self.zoneId;
        ls.seat = self.sittingSeatId;
        ls.at = now;
        lastSentJumpYRef.current = curJumpRounded;
        sendWs({
          type: 'move',
          x: Math.round(self.x * 10) / 10,
          y: Math.round(self.y * 10) / 10,
          elevM: curElevRounded,
          jumpY: curJumpRounded,
          facing: Math.round(self.facing * 100) / 100,
          zoneId: self.zoneId,
          sittingSeatId: self.sittingSeatId,
        });
      }

      // Local microphone VAD
      const effectiveMic = micOnRef.current || pttRef.current;
      const micLevel = effectiveMic ? audioEngine.getLocalMicLevel() : 0;
      self.audioLevel = micLevel;
      const isSpeakingNow = effectiveMic && micLevel > 0.085;
      self.speaking = isSpeakingNow;
      if (isSpeakingNow !== lastSpeakingSentRef.current) {
        lastSpeakingSentRef.current = isSpeakingNow;
        sendWs({ type: 'state', speaking: isSpeakingNow });
      }

      // 2. Update 3D Web Audio listener position (synced to live 3D camera yaw so left/right ears match your view!)
      const earHeadTracked = is3DRef.current ? true : curSettings.headTracked;
      const earFacing = is3DRef.current
        ? curSettings.headTracked && cam3d.mode !== 'first_person'
          ? self.renderFacing
          : cam3d.yaw - Math.PI / 2
        : self.renderFacing;

      const curPpm = getMapPxPerMeter(curMap);
      const scaleFactor = curPpm / PX_PER_METER;
      // Generous open-campus hearing range (~25m default, ~35m in online play-only mode)
      const baseHearing = isPlayOnly
        ? Math.max(curSettings.hearingRadius, 1540)
        : curSettings.hearingRadius;
      const effectiveHearingPx = Math.round(baseHearing * scaleFactor);
      audioEngine.setPxPerMeter(curPpm);

      // Update on-foot footsteps & stop local car loop whenever not driving
      const gaFrame = gameAudioRef.current;
      if (gaFrame) {
        const actx = audioEngine.getContext();
        if (actx) gaFrame.attachContext(actx);
        if (!activeCarRef.current || buildModeRef.current) {
          gaFrame.updateDriving(null, now);
        }
        const lf = lastFootPosRef.current;
        if (
          !activeCarRef.current &&
          !buildModeRef.current &&
          !self.sittingSeatId &&
          Number.isFinite(lf.x)
        ) {
          const stepM = Math.hypot(self.renderX - lf.x, self.renderY - lf.y) / Math.max(16, curPpm);
          if (stepM > 0.002 && stepM < 1.5) {
            const isSpr = joyVecRef.current.sprint || keys.has('ShiftLeft') || keys.has('ShiftRight');
            const isInd = selfElevRef.current > 0.25;
            gaFrame.stepFootsteps(stepM, isSpr, isInd);
          }
        }
        lf.x = self.renderX;
        lf.y = self.renderY;
      }

      audioEngine.updateListener(
        self.renderX,
        self.renderY,
        earFacing,
        earHeadTracked,
      );

      // 2.5. Smoothly interpolate remote peers' drivable Pride 131 cars at 60fps (with short dead-reckoning)
      const driverSeatByPeer = new Map<string, { x: number; y: number; facing: number }>();
      if (remoteCarsRef.current.size > 0) {
        const carRenderPpm = Math.min(getMapPxPerMeter(curMap), 50);
        const seatFwdPx = 0.06 * carRenderPpm;
        const seatLeftPx = 0.35 * carRenderPpm;
        for (const [cid, rc] of remoteCarsRef.current.entries()) {
          if (activeCarRef.current?.carId === cid) {
            remoteCarsRef.current.delete(cid);
            continue;
          }
          const ageSec = Math.max(0, (now - rc.updatedAt) / 1000);
          // Clamp velocity extrapolation to 120ms so packet hiccups glide smoothly without overshooting walls
          const leadSec = rc.driverId ? Math.min(0.12, ageSec) : 0;
          const predX = rc.targetX + rc.vx * leadSec;
          const predY = rc.targetY + rc.vy * leadSec;
          const distErr = Math.hypot(predX - rc.renderX, predY - rc.renderY);
          if (distErr > 420) {
            rc.renderX = predX;
            rc.renderY = predY;
            rc.renderRot = rc.targetRot;
          } else {
            const blend = 1 - Math.exp(-16 * dt);
            rc.renderX += (predX - rc.renderX) * blend;
            rc.renderY += (predY - rc.renderY) * blend;
            rc.renderRot = lerpAngle(rc.renderRot, rc.targetRot, 1 - Math.exp(-15 * dt));
          }

          const carFurn = curMap.furniture.find((f) => f.id === cid);
          if (carFurn) {
            carFurn.x = rc.renderX - carFurn.w * 0.5;
            carFurn.y = rc.renderY - carFurn.h * 0.5;
            carFurn.rotation = rc.renderRot;
          }
          const liveSpeed = rc.driverId && ageSec < 0.35 ? rc.speedMps : 0;
          const liveDrift = rc.driverId && ageSec < 0.35 ? rc.driftIntensity : 0;
          if (is3DRef.current) {
            world3dRef.current?.updateRemoteCarRig(
              curMap,
              cid,
              rc.renderX,
              rc.renderY,
              rc.renderRot,
              rc.steerAngle,
              liveSpeed,
              liveDrift,
              rc.vx,
              rc.vy,
              dt,
            );
          } else if (distErr > 0.25) {
            rendererRef.current?.invalidateCache();
          }

          // Pin the remote driver's avatar squarely onto this exact interpolated car's driver seat (ZERO desync/separation!)
          if (rc.driverId) {
            const cosH = Math.cos(rc.renderRot);
            const sinH = Math.sin(rc.renderRot);
            const leftX = sinH;
            const leftY = -cosH;
            driverSeatByPeer.set(rc.driverId, {
              x: rc.renderX + cosH * seatFwdPx + leftX * seatLeftPx,
              y: rc.renderY + sinH * seatFwdPx + leftY * seatLeftPx,
              facing: rc.renderRot,
            });
          } else if (distErr < 0.15 && Math.abs(lerpAngle(rc.renderRot, rc.targetRot, 1) - rc.renderRot) < 0.002) {
            remoteCarsRef.current.delete(cid);
          }
        }
      }

      // 3. Smooth remote peers & update their spatial panner + wall occlusion filters
      const peersArr: RenderPeer[] = [];
      for (const p of peersRef.current.values()) {
        const pinnedSeat = driverSeatByPeer.get(p.id);
        if (pinnedSeat) {
          p.renderX = pinnedSeat.x;
          p.renderY = pinnedSeat.y;
          p.renderFacing = pinnedSeat.facing;
          p.sittingSeatId = '__car_driver';
        } else {
          p.renderX += (p.x - p.renderX) * Math.min(1, dt * 13);
          p.renderY += (p.y - p.renderY) * Math.min(1, dt * 13);
          p.renderFacing = lerpAngle(p.renderFacing, p.facing, Math.min(1, dt * 12));
        }
        // Smooth vertical elevation so remote players stay clearly visible on stairs, landings & 2nd floor!
        let targetPeerElev: number;
        if (typeof p.elevM === 'number' && Number.isFinite(p.elevM)) {
          targetPeerElev = p.elevM;
        } else if (p.sittingSeatId && p.sittingSeatId !== '__car_driver') {
          const ps = curMap.seats.find((s) => s.id === p.sittingSeatId);
          targetPeerElev = ps
            ? getFloorElevation(curMap, ps.x, ps.y, undefined, ps.level === 2 ? 2 : ps.level === 1 ? 1 : 0)
            : getFloorElevation(curMap, p.renderX, p.renderY, p.renderElevM);
        } else {
          targetPeerElev = getFloorElevation(curMap, p.renderX, p.renderY, p.renderElevM);
        }
        if (typeof p.renderElevM !== 'number' || !Number.isFinite(p.renderElevM)) {
          p.renderElevM = targetPeerElev;
        } else if (Math.abs(targetPeerElev - p.renderElevM) > 0.002) {
          p.renderElevM += (targetPeerElev - p.renderElevM) * Math.min(1, dt * 15);
        } else {
          p.renderElevM = targetPeerElev;
        }
        // Remote peers' jump arcs arrive at ~20Hz: smooth them so teammates glide instead of teleport
        const jumpTrack = peerJumpRef.current.get(p.id);
        if (jumpTrack) {
          const jumpAlpha = jumpTrack.target > jumpTrack.render ? dt * 26 : dt * 30;
          jumpTrack.render += (jumpTrack.target - jumpTrack.render) * Math.min(1, jumpAlpha);
          if (jumpTrack.target <= 0.001 && jumpTrack.render <= 0.02) {
            jumpTrack.render = 0;
            p.jumpY = undefined;
          } else {
            p.jumpY = Math.round(jumpTrack.render * 1000) / 1000;
          }
        }
        p.audioLevel = audioEngine.getPeerAudioLevel(p.id);

        if (doAcoustic || !p.link) {
          const link = computeAcousticLink({
            map: curMap,
            listenerX: self.renderX,
            listenerY: self.renderY,
            listenerFacing: earFacing,
            listenerZoneId: self.zoneId,
            sourceX: p.renderX,
            sourceY: p.renderY,
            sourceZoneId: p.zoneId,
            maxDistance: effectiveHearingPx,
            wallOcclusionEnabled: curSettings.wallOcclusion,
            headTracked: earHeadTracked,
          });
          p.link = link;
          audioEngine.updatePeerSpatial(p.id, p.renderX, p.renderY, link);
        }
        peersArr.push(p);
      }

      // 3b. Spatial audio for live screens, whiteboards & PA-speaker-linked media laptops
      if (doAcoustic) {
        // Auto-duck gentle game SFX whenever anyone (or local mic) is actively speaking
        if (gameAudioRef.current) {
          let maxRemoteVoice = 0;
          for (const pr of peersArr) {
            if (pr.audioLevel > maxRemoteVoice && pr.link?.audible) {
              maxRemoteVoice = pr.audioLevel;
            }
          }
          gameAudioRef.current.updateVoiceDucking(
            maxRemoteVoice,
            micOnRef.current || pttRef.current ? audioEngine.getLocalMicLevel() : 0,
          );

          // Soft proximity hum for closest moving remote player's car
          let bestRemDistM = Infinity;
          let bestRemSpeed = 0;
          for (const [cid, rc] of remoteCarsRef.current.entries()) {
            if (activeCarRef.current?.carId === cid) continue;
            const spd = Math.abs(rc.speedMps ?? 0);
            if (spd < 0.4) continue;
            const dm =
              Math.hypot(rc.renderX - self.renderX, rc.renderY - self.renderY) /
              Math.max(16, curPpm);
            if (dm < bestRemDistM) {
              bestRemDistM = dm;
              bestRemSpeed = spd;
            }
          }
          gameAudioRef.current.updateRemoteCar(bestRemSpeed, bestRemDistM);
        }

        const activeBoards = liveBoardsRef.current;
        const boardHandledPresenters = new Set<string>();
        const openModal = openBoardModalRef.current;
        const nextLaptopGains = new Map<string, number>();
        let anyLaptopPlaying = false;
        let maxLaptopLevel = 0;

        for (const st of Object.values(activeBoards)) {
          const isSelfPresenter = st.presenterId === self.id;
          const isMutedByViewer = Boolean(mutedBoardsRef.current[st.boardId]);
          const inTheater = openModal?.boardId === st.boardId && openModal.view === 'theater';
          const furn = curMap.furniture.find((it) => it.id === st.boardId);
          const isLaptop = Boolean(furn && isMediaLaptopKind(furn.kind));
          const bx = furn ? furn.x + furn.w * 0.5 : self.renderX;
          const by = furn ? furn.y + furn.h * 0.5 : self.renderY;
          const bZoneId = furn ? findZoneAt(curMap, bx, by)?.id ?? null : null;
          const isBigCinema = Boolean(furn && furn.kind === 'screen' && furn.w >= 140);

          let boardLink: ReturnType<typeof computeAcousticLink>;
          let emitX = bx;
          let emitY = by;

          if (isLaptop) {
            anyLaptopPlaying = true;
            const castRes = computeSpeakerBroadcastLink({
              map: curMap,
              laptopX: bx,
              laptopY: by,
              laptopZoneId: bZoneId,
              listenerX: self.renderX,
              listenerY: self.renderY,
              listenerFacing: earFacing,
              listenerZoneId: self.zoneId,
              laptopMaxDistPx: Math.max(Math.round(effectiveHearingPx * 0.72), Math.round(760 * scaleFactor)),
              speakerMaxDistPx: Math.max(Math.round(effectiveHearingPx * 1.45), Math.round(2150 * scaleFactor)),
              wallOcclusionEnabled: curSettings.wallOcclusion,
              headTracked: earHeadTracked,
            });
            boardLink = castRes.link;
            emitX = castRes.sourceX;
            emitY = castRes.sourceY;
            maxLaptopLevel = Math.max(maxLaptopLevel, boardLink.gain);
          } else {
            const boardMaxDist = Math.max(
              effectiveHearingPx,
              Math.round((isBigCinema ? 1350 : 960) * scaleFactor),
            );
            boardLink = computeAcousticLink({
              map: curMap,
              listenerX: self.renderX,
              listenerY: self.renderY,
              listenerFacing: earFacing,
              listenerZoneId: self.zoneId,
              sourceX: bx,
              sourceY: by,
              sourceZoneId: bZoneId,
              maxDistance: boardMaxDist,
              wallOcclusionEnabled: curSettings.wallOcclusion,
              headTracked: earHeadTracked,
            });
          }

          if (st.mode === 'screen') {
            boardHandledPresenters.add(st.presenterId);
            const routeAudio = isSelfPresenter
              ? localScreenMonitorRef.current && audioEngine.hasScreenAudio(self.id)
              : audioEngine.hasScreenAudio(st.presenterId);
            if (routeAudio) {
              const effLink = isMutedByViewer
                ? { ...boardLink, audible: false, gain: 0 }
                : inTheater
                  ? {
                      ...boardLink,
                      audible: true,
                      gain: 0.95,
                      filterHz: 20000,
                      occludedCount: 0,
                      roomReverb: 0,
                    }
                  : boardLink;
              audioEngine.updateScreenAudioSpatial(
                st.presenterId,
                inTheater ? self.renderX : emitX,
                inTheater ? self.renderY : emitY,
                effLink,
              );
            }
          } else if (st.mode === 'url' && st.url) {
            const parsed = parseLiveBoardUrl(st.url);
            if (parsed?.mediaKind === 'video' || parsed?.mediaKind === 'audio') {
              // In URL mode no separate browser tab is playing, so BOTH presenter & viewers hear audio!
              // (Only mute 3D texture while Theater modal plays its own <video>/<audio> element.)
              const mute3d = isMutedByViewer || inTheater || !boardLink.audible;
              world3dRef.current?.setBoardVideoAudio(st.boardId, {
                muted: mute3d,
                volume: mute3d ? 0 : Math.min(1, boardLink.gain * curSettings.masterVolume),
              });
            } else if (parsed?.mediaKind === 'iframe') {
              // Keep BOTH media_laptop AND whiteboard iframes audible while within range (or full volume in Theater!)
              const effGain = isMutedByViewer
                ? 0
                : inTheater
                  ? Math.min(1, curSettings.masterVolume)
                  : boardLink.audible
                    ? Math.min(1, boardLink.gain * curSettings.masterVolume)
                    : 0;
              nextLaptopGains.set(st.boardId, effGain);
              // Smoothly control YouTube iframe volume via official postMessage API based on board / speaker proximity!
              if (parsed.host === 'youtube.com') {
                const el = iframeOverlayElsRef.current.get(st.boardId);
                const iframe = el?.querySelector('iframe');
                const volInt = Math.round(effGain * 100);
                if (iframe?.contentWindow) {
                  if (!ytListeningSentRef.current.has(st.boardId)) {
                    ytListeningSentRef.current.add(st.boardId);
                    try {
                      iframe.contentWindow.postMessage(
                        JSON.stringify({ event: 'listening', id: st.boardId }),
                        '*',
                      );
                    } catch {
                      // ignore
                    }
                  }
                  if (lastYtVolSentRef.current.get(st.boardId) !== volInt) {
                    lastYtVolSentRef.current.set(st.boardId, volInt);
                    try {
                      iframe.contentWindow.postMessage(
                        JSON.stringify({
                          event: 'command',
                          func: volInt > 0 ? 'unMute' : 'mute',
                          args: [],
                        }),
                        '*',
                      );
                      iframe.contentWindow.postMessage(
                        JSON.stringify({ event: 'command', func: 'setVolume', args: [volInt] }),
                        '*',
                      );
                    } catch {
                      // ignore cross-origin postMessage restriction
                    }
                  }
                }
              }
            }
          }
        }

        laptopIframeGainRef.current = nextLaptopGains;
        world3dRef.current?.setSpeakersActive(anyLaptopPlaying, maxLaptopLevel);

        // Regular non-board screen share audio follows the presenter's own spatial link
        for (const p of peersArr) {
          if (boardHandledPresenters.has(p.id)) continue;
          if (p.id !== self.id && audioEngine.hasScreenAudio(p.id) && p.link) {
            audioEngine.updateScreenAudioSpatial(p.id, p.renderX, p.renderY, p.link);
          }
        }
      }

      // 4. Update synthesized spatial Demo Sources through exact same HRTF + wall occlusion (throttled ~16Hz)
      const demoRenderList: RenderDemoSource[] = [];
      const demoCtrl = demoCtrlRef.current;
      if (demoEnabledRef.current && demoCtrl) {
        for (const def of curMap.demoSources) {
          let link = demoLinkCache.get(def.id);
          if (doAcoustic || !link) {
            const demoMaxPx = def.maxDistance ? Math.round(def.maxDistance * scaleFactor) : Math.round(480 * scaleFactor);
            link = computeAcousticLink({
              map: curMap,
              listenerX: self.renderX,
              listenerY: self.renderY,
              listenerFacing: earFacing,
              listenerZoneId: self.zoneId,
              sourceX: def.x,
              sourceY: def.y,
              sourceZoneId: def.zoneId,
              maxDistance: Math.max(effectiveHearingPx, demoMaxPx),
              wallOcclusionEnabled: curSettings.wallOcclusion,
              headTracked: earHeadTracked,
            });
            demoLinkCache.set(def.id, link);
            demoCtrl.updateSpatial(def.id, link);
          }
          demoRenderList.push({
            def,
            speaking: demoCtrl.isSpeaking(def.id),
            audioLevel: demoCtrl.getLevel(def.id),
            link,
          });
        }
      }

      // 5. Proximity-aware P2P WebRTC connection sync (with hysteresis, ~2Hz)
      if (now - lastProximitySync >= 480) {
        lastProximitySync = now;
        const connectDist = effectiveHearingPx + Math.round(190 * scaleFactor);
        const disconnectDist = effectiveHearingPx + Math.round(320 * scaleFactor);
        const prevSet = activeDesiredPeersRef.current;
        const nextSet = new Set<string>();
        const selfZone = getZoneById(curMap, self.zoneId);

        for (const p of peersArr) {
          const d = Math.hypot(p.x - self.x, p.y - self.y);
          const pZone = getZoneById(curMap, p.zoneId);
          const samePrivate =
            selfZone?.kind === 'private' && pZone?.kind === 'private' && selfZone.id === pZone.id;
          const eitherStage = selfZone?.kind === 'stage' || pZone?.kind === 'stage';
          const threshold = prevSet.has(p.id) ? disconnectDist : connectDist;
          const screenVisible = (p.screenOn || screenOnRef.current) && d <= disconnectDist + 160;

          if (samePrivate || eitherStage || d <= threshold || screenVisible) {
            nextSet.add(p.id);
          }
        }

        // Also subscribe to any live board / media_laptop screen presenter when standing inside the board's room/zone,
        // near the screen itself, OR within broadcast range of ANY placed wall/stand PA speaker!
        const speakerConnectDist =
          Math.max(disconnectDist, Math.round(2150 * scaleFactor)) + Math.round(360 * scaleFactor);
        for (const st of Object.values(liveBoardsRef.current)) {
          if (st.mode !== 'screen' || !st.presenterId || st.presenterId === self.id) continue;
          if (!peersRef.current.has(st.presenterId)) continue;
          const furn = curMap.furniture.find((it) => it.id === st.boardId);
          if (!furn) continue;
          const bx = furn.x + furn.w * 0.5;
          const by = furn.y + furn.h * 0.5;
          const bZone = findZoneAt(curMap, bx, by);
          const sameBoardZone = Boolean(selfZone && bZone && selfZone.id === bZone.id);
          const nearBoardScreen = Math.hypot(bx - self.x, by - self.y) <= disconnectDist + 260;
          let nearLinkedSpeaker = false;
          if (isMediaLaptopKind(furn.kind)) {
            for (const sp of curMap.furniture) {
              if (!isSpeakerKind(sp.kind)) continue;
              const sx = sp.x + sp.w * 0.5;
              const sy = sp.y + sp.h * 0.5;
              if (Math.hypot(sx - self.x, sy - self.y) <= speakerConnectDist) {
                nearLinkedSpeaker = true;
                break;
              }
            }
          }
          if (sameBoardZone || nearBoardScreen || nearLinkedSpeaker) {
            nextSet.add(st.presenterId);
          }
        }

        activeDesiredPeersRef.current = nextSet;

        // Track when each peer entered proximity so Layer 2/3 can gracefully bridge
        // an individual peer if LiveKit SFU happens to be blocked on their network
        const firstSeenMap = peerFirstDesiredAtRef.current;
        for (const pid of nextSet) {
          if (!firstSeenMap.has(pid)) firstSeenMap.set(pid, now);
        }
        for (const pid of Array.from(firstSeenMap.keys())) {
          if (!nextSet.has(pid)) firstSeenMap.delete(pid);
        }

        const lk = liveKitRef.current;
        if (lk && lk.isConnected()) {
          lk.syncDesiredPeers(nextSet);
          const p2pFallback = new Set<string>();
          for (const pid of nextSet) {
            if (lk.isPeerConnected(pid)) continue;
            const seenAt = firstSeenMap.get(pid) ?? now;
            if (now - seenAt >= 5500) {
              p2pFallback.add(pid);
            }
          }
          meshRef.current?.syncDesiredPeers(p2pFallback);
        } else {
          lk?.syncDesiredPeers(nextSet);
          meshRef.current?.syncDesiredPeers(nextSet);
        }
      }

      // 6. Prune expired emoji reactions
      if (reactionsRef.current.length > 0) {
        const cutoff = Date.now() - 2500;
        if (reactionsRef.current[0].timestamp < cutoff) {
          reactionsRef.current = reactionsRef.current.filter((r) => r.timestamp >= cutoff);
        }
      }

      // 7. Smooth camera following (both 2D & 3D rigs)
      const cam = cameraRef.current;
      const draggingPan = dragRef.current.active && dragRef.current.mode === 'pan';
      if (cam.followSelf && !draggingPan) {
        const ease = Math.min(1, dt * 7.5);
        cam.x += (self.renderX - cam.x) * ease;
        cam.y += (self.renderY - cam.y) * ease;
      }
      if (cam3d.followSelf && !draggingPan && !buildModeRef.current) {
        const carSt = activeCarRef.current;
        const tgtX = carSt ? carSt.x : self.renderX;
        const tgtY = carSt ? carSt.y : self.renderY;
        const ease = Math.min(1, dt * (carSt ? 15 : 8.5));
        cam3d.targetX += (tgtX - cam3d.targetX) * ease;
        cam3d.targetY += (tgtY - cam3d.targetY) * ease;
      }

      // 8. Render active 3D WebGL world OR crisp 2D fallback canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const vw = canvas.clientWidth;
        const vh = canvas.clientHeight;
        if (vw > 0 && vh > 0) {
          if (is3DRef.current && world3dRef.current) {
            try {
              world3dRef.current.setGraphicsQuality(curSettings.graphicsQuality, {
                shadowsEnabled: curSettings.shadowsEnabled,
                resolutionScale: curSettings.resolutionScale,
                adaptiveDpr: curSettings.adaptiveDpr,
                indoorLightingMode: curSettings.indoorLightingMode,
                frameGeneration: curSettings.frameGeneration,
                viewFrustumCulling: curSettings.viewFrustumCulling,
                fpsCap: curSettings.fpsCap,
              });
              world3dRef.current.resize(vw, vh);
              world3dRef.current.render({
                map: curMap,
                mapVersion: mapVersionRef.current,
                locale: localeRef.current,
                timeSec,
                cameraState: cam3d,
                self,
                peers: peersArr,
                demoEnabled: demoEnabledRef.current,
                demoSources: demoRenderList,
                path: pathRef.current,
                clickRipple: clickRippleRef.current,
                reactions: reactionsRef.current,
                nearestSeat: nearestSeatRef.current,
                hearingRadius: effectiveHearingPx,
                showHearingRing: curSettings.showHearingRing,
                showAcousticRays: curSettings.showAcousticRays,
                hoveredPeerId: hoveredPeerRef.current,
                buildMode: buildModeRef.current,
                buildLevel: builderCfgRef.current.buildLevel,
                showUpperFloor: builderCfgRef.current.showUpperFloor,
                selfElevM: selfElevRef.current,
                selfLandDipM: selfLandDipRef.current,
                builderPreview: builderPreviewRef.current,
                selectedTarget: selectedTargetRef.current,
                eraseHoverTarget: eraseHoverRef.current,
                resizeRoomBounds:
                  buildModeRef.current &&
                  (builderCfgRef.current.tool === 'select' || builderCfgRef.current.tool === 'room')
                    ? (() => {
                        const info = resolveResizableBounds(curMap, selectedTargetRef.current);
                        return info ? { rect: info.rect, kind: info.kind } : null;
                      })()
                    : null,
                hoveredCorner: hoveredCornerRef.current,
                activeResizeCorner: activeResizeCornerRef.current,
                resizeOpenHighlights: resizeOpenHighlightsRef.current,
                activeCar: buildModeRef.current ? null : activeCarRef.current,
                carCamPreset: carCamPresetRef.current,
                carHeadlightsOn: carHeadlightsRef.current,
                raceCountdownPhase: driftRaceRef.current?.countdownPhase ?? 'idle',
              });

              // Sync live 3D board textures (WebRTC VideoTexture, fallback JPEG relay, MP4/Image/Web cards)
              const curBoards = liveBoardsRef.current;
              const rMap = remoteScreenMapRef.current;
              rMap.clear();
              for (const [pid, m] of remoteMediaRef.current.entries()) {
                if (m.screenStream) rMap.set(pid, m.screenStream);
              }
              world3dRef.current.syncLiveBoards(curBoards, {
                selfId: self.id,
                localScreenStream: localScreenStreamRef.current,
                remoteScreenStreams: rMap,
                fallbackFrames: boardFallbackFramesRef.current,
                locale: localeRef.current,
              });

              // Zero-React-rerender 60fps persistent iframe positioning:
              // - In Theater view: docks flush & interactive (`pointer-events: auto`, `z-index: 125`) over the modal slot
              // - In 3D world: CSS3D `matrix3d` homography on the board/laptop screen
              // - Out of frustum while audible (near whiteboard OR any wall speaker): kept alive at opacity 0 (NOT display:none!)
              //   so the browser NEVER pauses/reloads audio when closing the modal or turning around!
              const openM = openBoardModalRef.current;
              const resDims = LIVE_BOARD_RESOLUTIONS[boardResolutionRef.current];
              for (const [bid, el] of iframeOverlayElsRef.current.entries()) {
                const st = curBoards[bid];
                if (!st || st.mode !== 'url' || buildModeRef.current) {
                  if (el.style.display !== 'none') el.style.display = 'none';
                  continue;
                }
                const inTheaterNow = openM?.boardId === bid && openM.view === 'theater';
                const slot = inTheaterNow ? theaterIframeSlotRef.current : null;
                if (inTheaterNow && slot) {
                  const r = slot.getBoundingClientRect();
                  if (r.width > 16 && r.height > 16) {
                    el.style.display = 'block';
                    el.style.opacity = '1';
                    el.style.zIndex = '125';
                    el.style.pointerEvents = 'auto';
                    el.style.left = `${r.left}px`;
                    el.style.top = `${r.top}px`;
                    el.style.width = `${r.width}px`;
                    el.style.height = `${r.height}px`;
                    el.style.borderRadius = '12px';
                    el.style.transform = 'none';
                    const ifr = el.firstElementChild as HTMLIFrameElement | null;
                    if (ifr && ifr.style.pointerEvents !== 'auto') ifr.style.pointerEvents = 'auto';
                    continue;
                  }
                }
                // Restore non-interactive 3D plane dimensions/zIndex when outside Theater
                if (el.style.pointerEvents !== 'none') el.style.pointerEvents = 'none';
                if (el.style.zIndex !== '5') el.style.zIndex = '5';
                if (el.style.left !== '0px') el.style.left = '0px';
                if (el.style.top !== '0px') el.style.top = '0px';
                const wPx = `${resDims.width}px`;
                const hPx = `${resDims.height}px`;
                if (el.style.width !== wPx) el.style.width = wPx;
                if (el.style.height !== hPx) el.style.height = hPx;
                if (el.style.borderRadius !== '4px') el.style.borderRadius = '4px';
                const ifr = el.firstElementChild as HTMLIFrameElement | null;
                if (ifr && ifr.style.pointerEvents !== 'none') ifr.style.pointerEvents = 'none';

                const audibleGain = laptopIframeGainRef.current.get(bid) ?? 0;
                const proj = openM
                  ? null
                  : world3dRef.current.projectBoardOverlay(bid, curMap, resDims.width, resDims.height);
                if (!proj) {
                  // Keep in viewport at microscopic scale + opacity 0 while audible so Chromium keeps playing audio!
                  if (audibleGain > 0.005 || inTheaterNow) {
                    el.style.display = 'block';
                    el.style.opacity = '0';
                    el.style.transform = 'translate3d(0px, 0px, 0px) scale(0.001)';
                  } else if (el.style.display !== 'none') {
                    el.style.display = 'none';
                  }
                } else {
                  el.style.display = 'block';
                  el.style.opacity = '1';
                  el.style.transform = proj.transform;
                }
              }
            } catch (err) {
              console.error('3D render error, falling back to 2D:', err);
              setWebglSupported(false);
              setIs3D(false);
            }
          } else if (!is3DRef.current) {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const targetW = Math.max(1, Math.round(vw * dpr));
            const targetH = Math.max(1, Math.round(vh * dpr));
            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }
            const ctx = canvas.getContext('2d');
            if (ctx) {
              try {
                renderer.render(ctx, vw, vh, dpr, {
                  map: curMap,
                  locale: localeRef.current,
                  timeSec,
                  camera: cam,
                  self,
                  peers: peersArr,
                  demoEnabled: demoEnabledRef.current,
                  demoSources: demoRenderList,
                  path: pathRef.current,
                  clickRipple: clickRippleRef.current,
                  reactions: reactionsRef.current,
                  nearestSeat: nearestSeatRef.current,
                  hearingRadius: effectiveHearingPx,
                  showHearingRing: curSettings.showHearingRing,
                  showAcousticRays: curSettings.showAcousticRays,
                  hoveredPeerId: hoveredPeerRef.current,
                });
                // Subtle 2D builder preview & draggable room corner handles overlay
                if (buildModeRef.current) {
                  const showHandles =
                    builderCfgRef.current.tool === 'select' || builderCfgRef.current.tool === 'room';
                  const rInfo = showHandles
                    ? resolveResizableBounds(curMap, selectedTargetRef.current)
                    : null;
                  draw2DBuilderOverlay(ctx, vw, vh, dpr, cam, builderPreviewRef.current, {
                    ppm: curPpm,
                    walls: curMap.walls,
                    resizeBounds: rInfo ? { rect: rInfo.rect, kind: rInfo.kind } : null,
                    hoveredCorner: hoveredCornerRef.current,
                    activeCorner: activeResizeCornerRef.current,
                    openHighlights: resizeOpenHighlightsRef.current,
                  });
                }
              } catch (err) {
                console.error('Canvas render error:', err);
              }
            }
          }
        }
      }

      // 9. Throttled HUD snapshot update (~7 Hz)
      const hudIntervalMs = activeCarRef.current ? 55 : 140;
      if (now - lastHudSync >= hudIntervalMs) {
        lastHudSync = now;
        const isUpstairs = selfElevRef.current >= 1.85 && selfElevRef.current < 4.85;
        const isRoof = selfElevRef.current >= 4.85;
        setOnFloor2((prev) => (prev === isUpstairs ? prev : isUpstairs));
        setOnRooftop((prev) => (prev === isRoof ? prev : isRoof));

        const sortedPeers: PeerListItem[] = peersArr
          .map((p) => {
            const pz = getZoneById(curMap, p.zoneId);
            return {
              peer: { ...p },
              link: p.link!,
              volume: audioEngine.getPeerVolume(p.id),
              zoneName: pz ? (localeRef.current === 'fa' ? pz.nameFa : pz.nameEn) : null,
            };
          })
          .sort((a, b) => {
            if (a.link.audible !== b.link.audible) return a.link.audible ? -1 : 1;
            return a.link.distancePx - b.link.distancePx;
          });

        const demoItems: DemoListItem[] = demoRenderList.map((d) => ({
          def: d.def,
          link: d.link,
          speaking: d.speaking,
          volume: audioEngine.getPeerVolume(d.def.id),
        }));

        // Build nearby video tiles strip
        const videoTiles: VideoTileItem[] = [];
        if (camOnRef.current && localCamStreamRef.current) {
          videoTiles.push({
            id: self.id,
            name: self.name,
            color: self.color,
            stream: localCamStreamRef.current,
            isSelf: true,
            micOn: effectiveMic,
            speaking: self.speaking,
          });
        }
        let activeScreen: ScreenShareItem | null = null;
        const isCastingToBoard = (pid: string) =>
          Object.values(liveBoardsRef.current).some(
            (b) => b.mode === 'screen' && b.presenterId === pid,
          );
        if (screenOnRef.current && localScreenStreamRef.current && !isCastingToBoard(self.id)) {
          activeScreen = {
            id: self.id,
            name: self.name,
            stream: localScreenStreamRef.current,
          };
        }

        for (const item of sortedPeers) {
          const media = remoteMediaRef.current.get(item.peer.id);
          if (!media) continue;
          if (media.camStream && item.peer.camOn && item.link.audible) {
            videoTiles.push({
              id: item.peer.id,
              name: item.peer.name,
              color: item.peer.color,
              stream: media.camStream,
              isSelf: false,
              micOn: item.peer.micOn,
              speaking: item.peer.speaking,
              muffled: item.link.occludedCount > 0,
            });
          }
          if (!activeScreen && media.screenStream && item.peer.screenOn && !isCastingToBoard(item.peer.id)) {
            if (item.link.audible || item.link.relation === 'same_private' || item.link.relation === 'stage_broadcast') {
              activeScreen = {
                id: item.peer.id,
                name: item.peer.name,
                stream: media.screenStream,
              };
            }
          }
        }

        const nextCanSit = Boolean(nearestSeatRef.current) && !activeCarRef.current;
        const nextIsSitting = Boolean(self.sittingSeatId);
        const nextNearDoor = activeCarRef.current ? null : nearestDoorRef.current;
        const nextNearCarId = activeCarRef.current ? null : nearestCarIdRef.current;
        const nextNearBoardId = activeCarRef.current ? null : nearestBoardIdRef.current;
        const liveCar = activeCarRef.current;
        const nextDrivingCar = liveCar ? buildDrivingHudSnapshot(liveCar, now) : null;
        const nextAudioSuspended = audioEngine.getState() === 'suspended';
        const nextMicRounded = Math.round(micLevel * 20) / 20;

        setHud((prev) => {
          const samePos =
            Math.abs(prev.selfX - self.renderX) < 2 &&
            Math.abs(prev.selfY - self.renderY) < 2;
          const sameDoor =
            prev.nearDoor?.id === nextNearDoor?.id &&
            prev.nearDoor?.isOpen === nextNearDoor?.isOpen;
          const pCar = prev.drivingCar;
          const sameCarHud =
            prev.nearCarId === nextNearCarId &&
            Boolean(pCar) === Boolean(nextDrivingCar) &&
            (!nextDrivingCar ||
              (pCar!.speedKmh === nextDrivingCar.speedKmh &&
                pCar!.rpmNorm === nextDrivingCar.rpmNorm &&
                pCar!.gearLabel === nextDrivingCar.gearLabel &&
                pCar!.driftIntensity === nextDrivingCar.driftIntensity &&
                pCar!.driftScore === nextDrivingCar.driftScore &&
                pCar!.reversing === nextDrivingCar.reversing &&
                pCar!.braking === nextDrivingCar.braking &&
                pCar!.handbrake === nextDrivingCar.handbrake &&
                pCar!.throttle === nextDrivingCar.throttle &&
                pCar!.steer === nextDrivingCar.steer &&
                pCar!.headlightsOn === nextDrivingCar.headlightsOn &&
                pCar!.camPreset === nextDrivingCar.camPreset &&
                pCar!.inPark === nextDrivingCar.inPark &&
                pCar!.zone === nextDrivingCar.zone &&
                pCar!.lapActive === nextDrivingCar.lapActive &&
                !nextDrivingCar.lapActive &&
                pCar!.countdownPhase === nextDrivingCar.countdownPhase &&
                pCar!.showBankedPopup === nextDrivingCar.showBankedPopup &&
                pCar!.showLapPopup === nextDrivingCar.showLapPopup &&
                pCar!.checkpointsHit === nextDrivingCar.checkpointsHit &&
                (!nextDrivingCar.inPark ||
                  (Math.abs(pCar!.selfX - nextDrivingCar.selfX) < 8 &&
                    Math.abs(pCar!.selfY - nextDrivingCar.selfY) < 8 &&
                    pCar!.heading === nextDrivingCar.heading))));
          const sameSimple =
            samePos &&
            prev.zoneId === self.zoneId &&
            prev.canSit === nextCanSit &&
            prev.isSitting === nextIsSitting &&
            sameDoor &&
            sameCarHud &&
            prev.nearBoardId === nextNearBoardId &&
            prev.audioSuspended === nextAudioSuspended &&
            Math.abs(prev.micLevel - nextMicRounded) < 0.04 &&
            prev.peerItems.length === sortedPeers.length &&
            prev.demoItems.length === demoItems.length &&
            prev.videoTiles.length === videoTiles.length &&
            prev.screenShare?.id === activeScreen?.id;
          if (sameSimple && sortedPeers.length === 0 && demoItems.length === 0) {
            return prev;
          }
          if (
            sameSimple &&
            prev.peerItems.every(
              (p, i) =>
                p.peer.id === sortedPeers[i].peer.id &&
                p.peer.speaking === sortedPeers[i].peer.speaking &&
                p.peer.micOn === sortedPeers[i].peer.micOn &&
                p.peer.handRaised === sortedPeers[i].peer.handRaised &&
                p.link.relation === sortedPeers[i].link.relation &&
                Math.abs(p.link.distancePx - sortedPeers[i].link.distancePx) < 6 &&
                Math.abs(p.volume - sortedPeers[i].volume) < 0.02,
            ) &&
            prev.demoItems.every(
              (d, i) =>
                d.def.id === demoItems[i].def.id &&
                d.speaking === demoItems[i].speaking &&
                d.link.relation === demoItems[i].link.relation &&
                Math.abs(d.link.gain - demoItems[i].link.gain) < 0.04,
            )
          ) {
            return prev;
          }
          return {
            selfX: self.renderX,
            selfY: self.renderY,
            zoneId: self.zoneId,
            micLevel: nextMicRounded,
            canSit: nextCanSit,
            isSitting: nextIsSitting,
            nearDoor: nextNearDoor ? { ...nextNearDoor } : null,
            nearCarId: nextNearCarId,
            nearBoardId: nextNearBoardId,
            drivingCar: nextDrivingCar,
            peerItems: sortedPeers,
            demoItems,
            miniPeers: peersArr.map((p) => ({
              id: p.id,
              x: p.renderX,
              y: p.renderY,
              color: p.color,
              speaking: p.speaking,
            })),
            videoTiles,
            screenShare: activeScreen,
            audioSuspended: nextAudioSuspended,
          };
        });
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [audioEngine, pushToast, sendWs]);

  // Convert screen pointer coords -> world map pixel coords (3D floor raycast at active floor plane OR 2D inverse projection)
  const screenToWorld = useCallback((clientX: number, clientY: number, planeLevelOverride?: 0 | 1 | 2) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if (is3DRef.current && world3dRef.current) {
      const targetLvl =
        planeLevelOverride !== undefined
          ? planeLevelOverride
          : buildModeRef.current
            ? builderCfgRef.current.buildLevel
            : elevationToStoryLevel(selfElevRef.current, mapRef.current);
      const planeY = getStoryBuildPlaneY(mapRef.current, targetLvl);
      const hit = world3dRef.current.screenToWorldPx(clientX, clientY, rect, planeY);
      if (hit) return hit;
    }
    const cam = cameraRef.current;
    return {
      x: (clientX - rect.left - rect.width / 2) / cam.zoom + cam.x,
      y: (clientY - rect.top - rect.height / 2) / cam.zoom + cam.y,
    };
  }, []);

  const clampToFloor = useCallback((wx: number, wy: number) => {
    const b = mapRef.current.outerBounds;
    return {
      x: Math.max(b.x + 8, Math.min(b.x + b.w - 8, wx)),
      y: Math.max(b.y + 8, Math.min(b.y + b.h - 8, wy)),
    };
  }, []);

  const snapWithCfg = useCallback((val: number, cfg: BuilderConfig) => {
    const step = cfg.snapStep > 0 ? cfg.snapStep : 32;
    return snapCoord(val, cfg.snapGrid && cfg.snapStep > 0, step);
  }, []);

  const alignWallEnd = useCallback(
    (sx: number, sy: number, rawX: number, rawY: number, cfg: BuilderConfig) => {
      // 1. Magnet-snap directly onto any nearby existing wall endpoint OR segment (same floor, or lower story on Floor 2 / Roof!)
      const snapLower = cfg.buildLevel >= 1;
      const endMag = snapToWallAnchor(mapRef.current.walls, rawX, rawY, 28, 22, cfg.buildLevel, snapLower);
      if (endMag.snapped) return { x: endMag.x, y: endMag.y };

      let ex = snapWithCfg(rawX, cfg);
      let ey = snapWithCfg(rawY, cfg);
      if (cfg.wallAngleSnap) {
        const dx = ex - sx;
        const dy = ey - sy;
        const len = Math.hypot(dx, dy);
        if (len >= 12) {
          const oct = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          const snappedLen = cfg.snapGrid && cfg.snapStep > 0
            ? Math.max(cfg.snapStep, Math.round(len / cfg.snapStep) * cfg.snapStep)
            : len;
          ex = Math.round(sx + Math.cos(oct) * snappedLen);
          ey = Math.round(sy + Math.sin(oct) * snappedLen);
          // Also pull orthogonal ray endpoint flush onto any crossed/nearby perpendicular wall line!
          const rayMag = snapToWallAnchor(mapRef.current.walls, ex, ey, 24, 18, cfg.buildLevel, snapLower);
          if (rayMag.snapped) {
            if (Math.abs(Math.cos(oct)) > 0.95) ex = rayMag.x;
            else if (Math.abs(Math.sin(oct)) > 0.95) ey = rayMag.y;
            else return { x: rayMag.x, y: rayMag.y };
          }
        }
      }
      return { x: ex, y: ey };
    },
    [snapWithCfg],
  );

  /** Picks exact 3D geometry first via Three.js raycaster, then falls back to 2D floor hit-test */
  const pickWallFaceAt = useCallback(
    (
      clientX: number,
      clientY: number,
      worldPt: { x: number; y: number },
      lockWallId?: string,
      lockSide?: WallPlasterSide,
    ): WallFacePick | null => {
      const canvas = canvasRef.current;
      if (is3DRef.current && world3dRef.current && canvas) {
        return world3dRef.current.pickWallFaceAtScreen(
          clientX,
          clientY,
          canvas.getBoundingClientRect(),
          lockWallId,
          lockSide,
        );
      }
      const walls = mapRef.current.walls;
      const { joins } = computeWallCornerJoins(walls);
      const maxDist = 36 / Math.max(0.4, cameraRef.current.zoom);
      return pickWallFace2D(
        walls,
        joins,
        worldPt.x,
        worldPt.y,
        builderCfgRef.current.buildLevel,
        maxDist,
        lockWallId,
        lockSide,
      );
    },
    [],
  );

  const pickElementAt = useCallback(
    (clientX: number, clientY: number, worldPt: { x: number; y: number }, filter: EraseFilter = 'all'): HitTarget | null => {
      const canvas = canvasRef.current;
      if (is3DRef.current && world3dRef.current && canvas) {
        const hit3d = world3dRef.current.pickTargetAtScreen(
          clientX,
          clientY,
          canvas.getBoundingClientRect(),
          filter,
        );
        if (hit3d) return hit3d;
      }
      return hitTestMapElement(
        mapRef.current,
        worldPt.x,
        worldPt.y,
        filter,
        builderCfgRef.current.buildLevel,
      );
    },
    [],
  );

  const buildFurnitureFromCursor = useCallback(
    (wx: number, wy: number, cfg: BuilderConfig): FurnitureItem => {
      const preset = FURNITURE_CATALOG.find((p) => p.kind === cfg.furnitureKind) ?? FURNITURE_CATALOG[0];
      const sx = snapWithCfg(wx, cfg);
      const sy = snapWithCfg(wy, cfg);
      // tall_stairs connects Floor 1->2 (on F1) OR Floor 2->Rooftop (on F2/Rooftop)
      const itemLevel: 0 | 1 | 2 | undefined =
        preset.kind === 'tall_stairs'
          ? cfg.buildLevel >= 1
            ? 1
            : undefined
          : cfg.buildLevel === 2
            ? 2
            : cfg.buildLevel === 1
              ? 1
              : undefined;
      const temp: FurnitureItem = {
        id: '__ghost__',
        kind: preset.kind,
        x: sx,
        y: sy,
        w: preset.w,
        h: preset.h,
        rotation: cfg.rotationRad,
        color: cfg.color || preset.defaultColor,
        accent: preset.defaultAccent,
        solid: preset.solid,
        ...(itemLevel === 1 || itemLevel === 2 ? { level: itemLevel } : {}),
      };
      if (!isCircularFurniture(temp)) {
        temp.x = sx - preset.w / 2;
        temp.y = sy - preset.h / 2;
      }
      if (preset.autoCutWall) {
        // Preview-align doors, painted/iron doors & framed windows right onto the nearest wall on the active floor!
        const rawCenter: FurnitureItem = {
          ...temp,
          x: wx - preset.w / 2,
          y: wy - preset.h / 2,
        };
        const aligned = snapOpeningToWall(mapRef.current.walls, rawCenter, 40);
        if (aligned.snapped) return aligned.item;
      }
      if (isRadiatorKind(preset.kind)) {
        // Auto-snap radiators flush onto either face of the nearest wall or under a window knee wall!
        const rawCenter: FurnitureItem = {
          ...temp,
          x: wx - preset.w / 2,
          y: wy - preset.h / 2,
        };
        const mounted = snapWallMountToWall(mapRef.current.walls, rawCenter, {
          tolerance: 48,
          allowWindowWalls: true,
          faceGapPx: 1.5,
        });
        if (mounted.snapped) return mounted.item;
      }
      if (preset.kind === 'photo_frame') {
        const renderPpm = Math.min(getMapPxPerMeter(mapRef.current), 50);
        const frameW = Math.max(14, Number((cfg.photoWidthM * renderPpm).toFixed(1)));
        const safeUrl = sanitizePhotoImageUrl(cfg.photoImageUrl);
        temp.w = frameW;
        temp.h = preset.h;
        temp.x = wx - frameW / 2;
        temp.y = wy - preset.h / 2;
        temp.color = cfg.photoFrameColor || preset.defaultColor;
        temp.accent = cfg.photoWithMat ? PHOTO_MAT_DEFAULT : PHOTO_MAT_NONE;
        temp.heightM = Number(cfg.photoHeightM.toFixed(2));
        temp.mountY = Number(cfg.photoMountY.toFixed(2));
        if (safeUrl) temp.imageUrl = safeUrl;
        const mounted = snapWallMountToWall(mapRef.current.walls, temp, {
          tolerance: 76,
          allowWindowWalls: false,
          faceGapPx: 0.25,
        });
        if (mounted.snapped) return mounted.item;
        return temp;
      }
      if (preset.kind === 'wall_flag' || preset.kind === 'wall_speaker') {
        // Auto-snap wall flags & wall PA speakers flush onto either face of the nearest solid/brick/cement wall!
        const rawCenter: FurnitureItem = {
          ...temp,
          x: wx - preset.w / 2,
          y: wy - preset.h / 2,
          ...(preset.kind === 'wall_speaker' ? { mountY: 2.32 } : {}),
        };
        const mounted = snapWallMountToWall(mapRef.current.walls, rawCenter, {
          tolerance: 76,
          allowWindowWalls: false,
          faceGapPx: 0.25,
        });
        if (mounted.snapped) return mounted.item;
      }
      if (preset.kind === 'free_whiteboard') {
        temp.heightM = cfg.boardHeightM;
        temp.mountY = cfg.boardMountY;
        const rawCenter: FurnitureItem = {
          ...temp,
          x: wx - preset.w / 2,
          y: wy - preset.h / 2,
        };
        const mounted = snapWallMountToWall(mapRef.current.walls, rawCenter, {
          tolerance: 44,
          allowWindowWalls: false,
          faceGapPx: 1.5,
        });
        if (mounted.snapped) return mounted.item;
      }
      if (preset.kind === 'stairs' || preset.kind === 'platform') {
        // Auto-chain straight, 90° L-turn, or 180° U-turn switchback stone stairs & turning landings!
        const rawCenter: FurnitureItem = {
          ...temp,
          x: wx - preset.w / 2,
          y: wy - preset.h / 2,
        };
        const chained = snapStairChain(mapRef.current.furniture, rawCenter, 128);
        if (chained.snapped) return chained.item;
      }
      if (preset.kind === 'step_stairs') {
        const adjElev = findAdjacentRaisedFloorElev(
          mapRef.current.floors,
          temp,
          56,
          mapRef.current.furniture,
        );
        const riseH = adjElev ?? cfg.stepStairsHeightM;
        return {
          ...temp,
          heightM: Number(Math.max(0.12, Math.min(2.0, riseH)).toFixed(2)),
        };
      }
      if (isDaisOrStageKind(preset.kind)) {
        const hVal = preset.kind === 'free_stage' ? cfg.stageHeightM : cfg.daisHeightM;
        return {
          ...temp,
          heightM: Number(Math.max(0.08, Math.min(2.0, hVal)).toFixed(2)),
        };
      }
      if (preset.kind === 'pillar') {
        const ph = Number(Math.max(0.8, Math.min(6.5, cfg.pillarHeightM)).toFixed(2));
        return {
          ...temp,
          heightM: ph,
        };
      }
      if (preset.kind === 'brick_balcony') {
        const bh = Number(Math.max(0.35, Math.min(2.2, cfg.balconyHeightM)).toFixed(2));
        return {
          ...temp,
          color: cfg.color || preset.defaultColor,
          accent: cfg.balconyFloorColor || preset.defaultAccent,
          heightM: bh,
        };
      }
      return temp;
    },
    [snapWithCfg],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (audioEngine.getState() === 'suspended') {
      void audioEngine.resume();
    }
    if (typeof document !== 'undefined' && document.pointerLockElement === e.currentTarget) {
      return;
    }
    // Preserve clean multi-touch camera drag when a second stray finger taps the canvas
    if (e.pointerType === 'touch' && dragRef.current.active && !buildModeRef.current) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    lookRef.current = {
      lastX: e.clientX,
      lastY: e.clientY,
      lastAt: performance.now(),
      velYaw: 0,
      velPitch: 0,
    };

    const wRaw = screenToWorld(e.clientX, e.clientY);
    const wClamped = clampToFloor(wRaw.x, wRaw.y);
    const cam3d = camera3DRef.current;

    // Right-click / Middle-click / Alt+drag -> smooth 3D camera orbit (or 2D pan)
    const wantOrbit =
      is3DRef.current &&
      (e.button === 2 || e.button === 1 || e.altKey || (!buildModeRef.current && cam3d.mode === 'first_person'));
    const wantPan = e.shiftKey && e.button === 0;

    if (wantOrbit) {
      if (e.button === 2 && wallChainAnchorRef.current) {
        wallChainAnchorRef.current = null;
        builderPreviewRef.current = { kind: 'none' };
      }
      dragRef.current = {
        active: true,
        mode: 'orbit',
        moved: false,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        worldStartX: wClamped.x,
        worldStartY: wClamped.y,
        camStartX: cam3d.targetX,
        camStartY: cam3d.targetY,
        yawStart: cam3d.yaw,
        pitchStart: cam3d.pitch,
        fpPitchStart: cam3d.fpPitch,
        moveTarget: null,
        moveOrigX: 0,
        moveOrigY: 0,
        moveRecordedUndo: false,
      };
      return;
    }

    if (buildModeRef.current && e.button === 0 && !wantPan) {
      const cfg = builderCfgRef.current;

      // Priority: grabbing any of the 4 glowing corner resize handles on the selected room/floor/zone
      if (cfg.tool === 'select' || cfg.tool === 'room') {
        const resInfo = resolveResizableBounds(mapRef.current, selectedTargetRef.current);
        if (resInfo) {
          const canvas = canvasRef.current;
          const corner: RectCorner | null =
            is3DRef.current && world3dRef.current && canvas
              ? world3dRef.current.pickRoomCornerAtScreen(e.clientX, e.clientY, canvas.getBoundingClientRect())
              : hitTestRoomCorner2D(
                  resInfo.rect,
                  wRaw.x,
                  wRaw.y,
                  26 / Math.max(0.35, cameraRef.current.zoom),
                );
          if (corner) {
            const snap = captureRoomResizeSnapshot(mapRef.current, resInfo);
            if (snap) {
              const lvlPt = screenToWorld(e.clientX, e.clientY, resInfo.rect.level);
              activeResizeCornerRef.current = corner;
              hoveredCornerRef.current = corner;
              resizeOpenHighlightsRef.current = [];
              setCornerCursor('grabbing');
              const ppm = getMapPxPerMeter(mapRef.current);
              setRoomActionHint({
                label: `⤢ ${(resInfo.rect.w / ppm).toFixed(1)} × ${(resInfo.rect.h / ppm).toFixed(1)} m`,
                tone: 'orange',
              });
              dragRef.current = {
                active: true,
                mode: 'build_resize_room',
                moved: false,
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                worldStartX: lvlPt.x,
                worldStartY: lvlPt.y,
                camStartX: cam3d.targetX,
                camStartY: cam3d.targetY,
                yawStart: cam3d.yaw,
                pitchStart: cam3d.pitch,
                fpPitchStart: cam3d.fpPitch,
                moveTarget: selectedTargetRef.current,
                moveOrigX: resInfo.rect.x,
                moveOrigY: resInfo.rect.y,
                moveRecordedUndo: false,
                resizeCorner: corner,
                resizeSnapshot: snap,
                resizeLastRect: { ...resInfo.rect },
              };
              return;
            }
          }
        }
      }

      const sx = snapWithCfg(wClamped.x, cfg);
      const sy = snapWithCfg(wClamped.y, cfg);

      if (cfg.tool === 'plaster') {
        const hit = pickWallFaceAt(e.clientX, e.clientY, wClamped);
        if (hit) {
          const { v1, v2 } = resolvePlasterBandV(cfg.plasterBand, hit.v, hit.v);
          builderPreviewRef.current = {
            kind: 'plaster',
            wallId: hit.wallId,
            side: hit.side,
            u1: hit.u,
            u2: hit.u,
            v1,
            v2,
            color: cfg.plasterColor,
            mode: cfg.plasterMode,
            isHover: false,
          };
          const sideLbl =
            hit.side === 'front' ? tRef.current.builder.plasterSideFront : tRef.current.builder.plasterSideBack;
          setRoomActionHint({
            label: `${cfg.plasterMode === 'scrape' ? tRef.current.builder.plasterModeScrape : tRef.current.builder.plasterModeApply} · ${sideLbl}`,
            tone: cfg.plasterMode === 'scrape' ? 'orange' : 'emerald',
          });
          dragRef.current = {
            active: true,
            mode: 'build_plaster',
            moved: false,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            worldStartX: wClamped.x,
            worldStartY: wClamped.y,
            camStartX: cam3d.targetX,
            camStartY: cam3d.targetY,
            yawStart: cam3d.yaw,
            pitchStart: cam3d.pitch,
            fpPitchStart: cam3d.fpPitch,
            moveTarget: null,
            moveOrigX: 0,
            moveOrigY: 0,
            moveRecordedUndo: false,
            plasterWallId: hit.wallId,
            plasterSide: hit.side,
            plasterStartU: hit.u,
            plasterStartV: hit.v,
            plasterEffLenPx: hit.effLenPx,
          };
          return;
        }
        // Clicked empty space with Plaster tool -> smoothly orbit/pan so moving to the other side of a wall is effortless!
        builderPreviewRef.current = { kind: 'none' };
        setRoomActionHint(null);
        dragRef.current = {
          active: true,
          mode: is3DRef.current ? 'orbit' : 'pan',
          moved: false,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          worldStartX: wClamped.x,
          worldStartY: wClamped.y,
          camStartX: is3DRef.current ? cam3d.targetX : cameraRef.current.x,
          camStartY: is3DRef.current ? cam3d.targetY : cameraRef.current.y,
          yawStart: cam3d.yaw,
          pitchStart: cam3d.pitch,
          fpPitchStart: cam3d.fpPitch,
          moveTarget: null,
          moveOrigX: 0,
          moveOrigY: 0,
          moveRecordedUndo: false,
        };
        return;
      }

      if (cfg.tool === 'wall') {
        const wp = WALL_PRESETS.find((p) => p.material === cfg.wallMaterial) ?? WALL_PRESETS[0];
        const customColor = cfg.wallColor || undefined;
        const customHeight = cfg.wallHeightM;
        const lvl = cfg.buildLevel === 2 ? (2 as const) : cfg.buildLevel === 1 ? (1 as const) : undefined;
        const groundWallBase =
          cfg.buildLevel === 0 && cfg.floorElevM > 0.005
            ? Number(cfg.floorElevM.toFixed(2))
            : undefined;
        if (cfg.wallChain && wallChainAnchorRef.current) {
          const anchor = wallChainAnchorRef.current;
          const end = alignWallEnd(anchor.x, anchor.y, wClamped.x, wClamped.y, cfg);
          if (Math.hypot(end.x - anchor.x, end.y - anchor.y) >= 24) {
            if (
              cfg.buildLevel >= 1 &&
              !isUpperLevelWallSupported(mapRef.current, anchor.x, anchor.y, end.x, end.y, cfg.buildLevel)
            ) {
              pushToast(
                locale === 'fa'
                  ? '⛔ در طبقات بالا فقط روی دیوارهای زیرین یا کف/سقف می‌توان دیوار کشید!'
                  : '⛔ Upper-story walls must rest on lower walls/pillars or an existing floor slab!',
              );
              return;
            }
            const isWin = cfg.wallMaterial === 'glass' && cfg.wallFramedWindow;
            mutateMap((draft) => {
              draft.walls.push({
                id: makeId(isWin ? 'win_u' : 'wall'),
                x1: anchor.x,
                y1: anchor.y,
                x2: end.x,
                y2: end.y,
                thickness: wp.thickness,
                material: wp.material,
                ...(customColor ? { color: customColor } : {}),
                heightM: customHeight,
                ...(lvl === 1 || lvl === 2 ? { level: lvl } : {}),
                ...(groundWallBase ? { baseElevM: groundWallBase } : {}),
                occlusionHz: wp.occlusionHz,
                attenuation: wp.attenuation,
              });
            });
            wallChainAnchorRef.current = { x: end.x, y: end.y };
            builderPreviewRef.current = {
              kind: 'wall',
              x1: end.x,
              y1: end.y,
              x2: end.x,
              y2: end.y,
              thickness: wp.thickness,
              material: wp.material,
              color: customColor,
              heightM: customHeight,
              level: cfg.buildLevel,
              ...(groundWallBase ? { baseElevM: groundWallBase } : {}),
            };
          }
          return;
        }
        const mag = snapToWallAnchor(
          mapRef.current.walls,
          wClamped.x,
          wClamped.y,
          28,
          22,
          cfg.buildLevel,
          cfg.buildLevel >= 1,
        );
        const startX = mag.snapped ? mag.x : sx;
        const startY = mag.snapped ? mag.y : sy;
        if (
          cfg.buildLevel >= 1 &&
          !isUpperLevelWallPointSupported(mapRef.current, startX, startY, cfg.buildLevel, 26)
        ) {
          pushToast(
            locale === 'fa'
              ? '⛔ در طبقات بالا فقط روی دیوارهای زیرین، ستون یا کف/سقف می‌توان دیوار کشید!'
              : '⛔ Start upper-story walls on a lower wall, pillar, or floor slab!',
          );
          return;
        }
        builderPreviewRef.current = {
          kind: 'wall',
          x1: startX,
          y1: startY,
          x2: startX,
          y2: startY,
          thickness: wp.thickness,
          material: wp.material,
          color: customColor,
          heightM: customHeight,
          level: cfg.buildLevel,
          ...(groundWallBase ? { baseElevM: groundWallBase } : {}),
        };
        dragRef.current = {
          active: true,
          mode: 'build_wall',
          moved: false,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          worldStartX: startX,
          worldStartY: startY,
          camStartX: cam3d.targetX,
          camStartY: cam3d.targetY,
          yawStart: cam3d.yaw,
          pitchStart: cam3d.pitch,
          fpPitchStart: cam3d.fpPitch,
          moveTarget: null,
          moveOrigX: 0,
          moveOrigY: 0,
          moveRecordedUndo: false,
        };
        return;
      }

      if (cfg.tool === 'room' || cfg.tool === 'zone' || cfg.tool === 'floor') {
        let startRoomX = sx;
        let startRoomY = sy;
        if (cfg.tool === 'room') {
          const lineSnap = snapPointToWallLines(
            mapRef.current.walls,
            wClamped.x,
            wClamped.y,
            22,
            cfg.buildLevel,
            undefined,
            cfg.buildLevel >= 1,
          );
          if (lineSnap.snappedX) startRoomX = lineSnap.x;
          if (lineSnap.snappedY) startRoomY = lineSnap.y;
          const fp = FLOOR_PRESETS[cfg.floorPresetIdx] ?? FLOOR_PRESETS[0];
          builderPreviewRef.current = {
            kind: 'room',
            x: startRoomX,
            y: startRoomY,
            w: 64,
            h: 64,
            wallMaterial: cfg.wallMaterial,
            wallColor: cfg.wallColor || undefined,
            wallHeightM: cfg.wallHeightM,
            floorColor: fp.color,
            doorSide: cfg.roomDoorSide,
            withWindows: cfg.roomWithWindows,
            autoMerge: cfg.roomAutoMerge,
            level: cfg.buildLevel,
            ...(() => {
              const roomElev =
                cfg.floorElevM > 0.005
                  ? cfg.floorElevM
                  : cfg.buildLevel >= 1
                    ? getStoryFloorElevOffset(mapRef.current, cfg.buildLevel)
                    : 0;
              return roomElev > 0.005 ? { elevM: roomElev } : {};
            })(),
          };
        } else {
          if (cfg.tool === 'floor' && cfg.buildLevel >= 1) {
            const lineSnap = snapPointToWallLines(
              mapRef.current.walls,
              wClamped.x,
              wClamped.y,
              24,
              cfg.buildLevel,
              undefined,
              true,
            );
            if (lineSnap.snappedX) startRoomX = lineSnap.x;
            if (lineSnap.snappedY) startRoomY = lineSnap.y;
          }
          const floorFp = cfg.tool === 'floor' ? (FLOOR_PRESETS[cfg.floorPresetIdx] ?? FLOOR_PRESETS[0]) : null;
          const previewColor = floorFp
            ? floorFp.color
            : cfg.zoneKind === 'stage'
              ? '#D97757'
              : (ZONE_STYLE_PRESETS.private[cfg.zoneStyleIdx] ?? ZONE_STYLE_PRESETS.private[0]).swatch;
          const autoFloorElev =
            floorFp && floorFp.surface !== 'water'
              ? cfg.floorElevM > 0.005
                ? cfg.floorElevM
                : !isOutdoorGroundSurface(floorFp.surface) && cfg.buildLevel === 0
                  ? getFloorSlabBaseElevation(mapRef.current, sx, sy, 0, 0)
                  : 0
              : 0;
          builderPreviewRef.current = {
            kind: 'rect',
            x: startRoomX,
            y: startRoomY,
            w: 32,
            h: 32,
            color: previewColor,
            mode: cfg.tool === 'floor' ? 'floor' : cfg.zoneKind,
            level: cfg.tool === 'floor' ? cfg.buildLevel : 0,
            ...(autoFloorElev > 0.005 ? { elevM: autoFloorElev } : {}),
          };
        }
        dragRef.current = {
          active: true,
          mode: 'build_rect',
          moved: false,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          worldStartX: startRoomX,
          worldStartY: startRoomY,
          camStartX: cam3d.targetX,
          camStartY: cam3d.targetY,
          yawStart: cam3d.yaw,
          pitchStart: cam3d.pitch,
          fpPitchStart: cam3d.fpPitch,
          moveTarget: null,
          moveOrigX: 0,
          moveOrigY: 0,
          moveRecordedUndo: false,
        };
        return;
      }

      if (cfg.tool === 'furniture' && cfg.furnitureKind === 'wall_window') {
        // Strictly wall-only free-size window: must start on a solid or brick wall!
        const hit = pickWallFaceAt(e.clientX, e.clientY, wClamped);
        const walls = mapRef.current.walls;
        const wi = hit ? walls.findIndex((x) => x.id === hit.wallId) : -1;
        const wl = wi >= 0 ? walls[wi] : undefined;
        if (!hit || !wl || !isWallWindowTarget(wl)) {
          builderPreviewRef.current = { kind: 'none' };
          setRoomActionHint({
            label:
              locale === 'fa'
                ? '🪟 پنجره فقط روی دیوار قابل نصب است!'
                : '🪟 Windows can only be placed on a wall!',
            tone: 'orange',
          });
          pushToast(
            locale === 'fa'
              ? '🪟 پنجره فقط روی دیوار آجری یا گچی قابل نصب است — ماوس را روی دیوار ببرید و بکشید.'
              : '🪟 Wall-only window — click & drag directly on a solid or brick wall.',
          );
          return;
        }
        const { joins } = computeWallCornerJoins(walls);
        const join = joins[wi];
        const rawLen = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
        const ppm = getMapPxPerMeter(mapRef.current);
        const sCenter = Math.max(
          0,
          Math.min(rawLen, hit.u * hit.effLenPx - (join?.extStartPx ?? 0)),
        );
        const defaultW = Math.min(rawLen, Math.max(18, Math.round(1.6 * ppm)));
        const s1 = Math.max(0, sCenter - defaultW / 2);
        const s2 = Math.min(rawLen, s1 + defaultW);
        const wallH = wl.heightM ?? 2.92;
        const sillM = Number(Math.max(0.12, Math.min(wallH - 0.45, cfg.windowSillM)).toFixed(2));
        const winH = Number(
          Math.max(0.3, Math.min(wallH - sillM - 0.12, cfg.windowHeightM)).toFixed(2),
        );
        const ux = (wl.x2 - wl.x1) / Math.max(1, rawLen);
        const uy = (wl.y2 - wl.y1) / Math.max(1, rawLen);
        const midS = (s1 + s2) / 2;
        const ghostW = Math.max(16, s2 - s1);
        builderPreviewRef.current = {
          kind: 'furniture',
          item: {
            id: '__ghost__',
            kind: 'wall_window',
            x: wl.x1 + ux * midS - ghostW / 2,
            y: wl.y1 + uy * midS - wl.thickness / 2,
            w: ghostW,
            h: wl.thickness,
            rotation: Math.atan2(uy, ux),
            color: cfg.windowFrameColor || '#F3EFE7',
            accent: '#8BBAC7',
            solid: false,
            heightM: winH,
            mountY: sillM,
            ...(wl.level === 1 || wl.level === 2 ? { level: wl.level } : {}),
          },
        };
        dragRef.current = {
          active: true,
          mode: 'build_wall_window',
          moved: false,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          worldStartX: wClamped.x,
          worldStartY: wClamped.y,
          camStartX: cam3d.targetX,
          camStartY: cam3d.targetY,
          yawStart: cam3d.yaw,
          pitchStart: cam3d.pitch,
          fpPitchStart: cam3d.fpPitch,
          moveTarget: null,
          moveOrigX: 0,
          moveOrigY: 0,
          moveRecordedUndo: false,
          plasterWallId: hit.wallId,
          plasterSide: hit.side,
          plasterStartU: hit.u,
          plasterStartV: hit.v,
          plasterEffLenPx: hit.effLenPx,
          winSpanS1: s1,
          winSpanS2: s2,
          winDragSillM: sillM,
          winDragHeightM: winH,
        };
        return;
      }

      if (cfg.tool === 'furniture' && cfg.furnitureKind === 'free_whiteboard') {
        // Free-size drag-to-draw whiteboard: snaps flush onto wall face if started on a wall, OR drags freely anywhere!
        const hit = pickWallFaceAt(e.clientX, e.clientY, wClamped);
        const walls = mapRef.current.walls;
        const wi = hit ? walls.findIndex((x) => x.id === hit.wallId) : -1;
        const wl = wi >= 0 ? walls[wi] : undefined;
        const preset =
          FURNITURE_CATALOG.find((p) => p.kind === 'free_whiteboard') ?? FURNITURE_CATALOG[0];
        if (hit && wl) {
          const { joins } = computeWallCornerJoins(walls);
          const ppm = getMapPxPerMeter(mapRef.current);
          const halfU = Math.min(0.48, (1.1 * ppm) / Math.max(16, hit.effLenPx));
          const ghostBoard = computeWallMountedBoardItem({
            id: '__ghost__',
            wall: wl,
            join: joins[wi],
            side: hit.side,
            u1: Math.max(0, hit.u - halfU),
            u2: Math.min(1, hit.u + halfU),
            heightM: cfg.boardHeightM,
            mountY: cfg.boardMountY,
            color: cfg.color || preset.defaultColor,
            accent: preset.defaultAccent,
            level: wl.level,
          });
          builderPreviewRef.current = { kind: 'furniture', item: ghostBoard };
          dragRef.current = {
            active: true,
            mode: 'build_board',
            moved: false,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            worldStartX: wClamped.x,
            worldStartY: wClamped.y,
            camStartX: cam3d.targetX,
            camStartY: cam3d.targetY,
            yawStart: cam3d.yaw,
            pitchStart: cam3d.pitch,
            fpPitchStart: cam3d.fpPitch,
            moveTarget: null,
            moveOrigX: 0,
            moveOrigY: 0,
            moveRecordedUndo: false,
            plasterWallId: hit.wallId,
            plasterSide: hit.side,
            plasterStartU: hit.u,
            plasterStartV: hit.v,
            plasterEffLenPx: hit.effLenPx,
          };
          return;
        }
        // Free-space drag anywhere on the active floor
        const startX = sx;
        const startY = sy;
        builderPreviewRef.current = {
          kind: 'furniture',
          item: {
            id: '__ghost__',
            kind: 'free_whiteboard',
            x: startX - preset.w / 2,
            y: startY - 3,
            w: preset.w,
            h: 6,
            rotation: cfg.rotationRad,
            color: cfg.color || preset.defaultColor,
            accent: preset.defaultAccent,
            solid: false,
            heightM: cfg.boardHeightM,
            mountY: cfg.boardMountY,
            ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
          },
        };
        dragRef.current = {
          active: true,
          mode: 'build_board',
          moved: false,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          worldStartX: startX,
          worldStartY: startY,
          camStartX: cam3d.targetX,
          camStartY: cam3d.targetY,
          yawStart: cam3d.yaw,
          pitchStart: cam3d.pitch,
          fpPitchStart: cam3d.fpPitch,
          moveTarget: null,
          moveOrigX: 0,
          moveOrigY: 0,
          moveRecordedUndo: false,
        };
        return;
      }

      if (
        cfg.tool === 'furniture' &&
        (isDaisOrStageKind(cfg.furnitureKind) ||
          cfg.furnitureKind === 'brick_balcony' ||
          cfg.furnitureKind === 'roof_slab')
      ) {
        // Drag-to-draw free-size stage (`free_stage` / `stone_dais`), cantilevered `brick_balcony`, or classroom `roof_slab`!
        const kind = cfg.furnitureKind;
        const lineSnap = snapPointToWallLines(
          mapRef.current.walls,
          wClamped.x,
          wClamped.y,
          kind === 'brick_balcony' || kind === 'roof_slab' ? 24 : 18,
          cfg.buildLevel,
          undefined,
          cfg.buildLevel >= 1,
        );
        const pillarSnap =
          kind === 'brick_balcony' || kind === 'roof_slab'
            ? snapPointToPillarEdges(
                mapRef.current.furniture,
                wClamped.x,
                wClamped.y,
                28,
                cfg.buildLevel,
                cfg.buildLevel >= 1,
              )
            : { x: wClamped.x, y: wClamped.y, snappedX: false, snappedY: false };
        const startX = lineSnap.snappedX ? lineSnap.x : pillarSnap.snappedX ? pillarSnap.x : sx;
        const startY = lineSnap.snappedY ? lineSnap.y : pillarSnap.snappedY ? pillarSnap.y : sy;
        const preset =
          FURNITURE_CATALOG.find((p) => p.kind === kind) ?? FURNITURE_CATALOG[0];
        const stageH =
          kind === 'brick_balcony'
            ? Number(Math.max(0.35, Math.min(2.2, cfg.balconyHeightM)).toFixed(2))
            : kind === 'roof_slab'
              ? undefined
              : Number(
                  Math.max(
                    0.08,
                    Math.min(2.0, kind === 'free_stage' ? cfg.stageHeightM : cfg.daisHeightM),
                  ).toFixed(2),
                );
        const autoSpan =
          kind === 'brick_balcony' && cfg.buildLevel >= 1
            ? findBalconyPillarSpanAt(mapRef.current, wClamped.x, wClamped.y, cfg.buildLevel)
            : null;
        const ghostDais: FurnitureItem = {
          id: '__ghost__',
          kind,
          x: autoSpan ? autoSpan.x : startX,
          y: autoSpan ? autoSpan.y : startY,
          w: autoSpan ? autoSpan.w : kind === 'roof_slab' ? 64 : 44,
          h: autoSpan ? autoSpan.h : kind === 'roof_slab' ? 64 : 44,
          rotation: autoSpan ? autoSpan.rotation : kind === 'brick_balcony' ? cfg.rotationRad : 0,
          color: cfg.color || preset.defaultColor,
          accent:
            kind === 'brick_balcony'
              ? cfg.balconyFloorColor || preset.defaultAccent
              : preset.defaultAccent,
          ...(stageH !== undefined ? { heightM: stageH } : {}),
          solid: false,
          ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
        };
        builderPreviewRef.current = { kind: 'furniture', item: ghostDais };
        dragRef.current = {
          active: true,
          mode: 'build_dais',
          moved: false,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          worldStartX: startX,
          worldStartY: startY,
          camStartX: cam3d.targetX,
          camStartY: cam3d.targetY,
          yawStart: cam3d.yaw,
          pitchStart: cam3d.pitch,
          fpPitchStart: cam3d.fpPitch,
          moveTarget: null,
          moveOrigX: 0,
          moveOrigY: 0,
          moveRecordedUndo: false,
        };
        return;
      }

      if (cfg.tool === 'furniture') {
        let placed = buildFurnitureFromCursor(wClamped.x, wClamped.y, cfg);
        // When pointing directly at a 3D wall face with `wall_flag`, `photo_frame`, or `wall_speaker`, mount flush right at the clicked spot & height!
        if (
          cfg.furnitureKind === 'wall_flag' ||
          cfg.furnitureKind === 'photo_frame' ||
          cfg.furnitureKind === 'wall_speaker'
        ) {
          const hit = pickWallFaceAt(e.clientX, e.clientY, wClamped);
          const wl = hit ? mapRef.current.walls.find((x) => x.id === hit.wallId) : undefined;
          if (hit && wl) {
            const dx = wl.x2 - wl.x1;
            const dy = wl.y2 - wl.y1;
            const len = Math.max(1, Math.hypot(dx, dy));
            const ux = dx / len;
            const uy = dy / len;
            const frontNx = -uy;
            const frontNy = ux;
            const sideSign = hit.side === 'back' ? -1 : 1;
            const margin = Math.min(placed.w / 2, len * 0.48);
            const centerS = Math.max(margin, Math.min(len - margin, hit.u * len));
            const offset = wl.thickness / 2 + placed.h / 2 + 0.25;
            const snapCx = wl.x1 + ux * centerS + frontNx * sideSign * offset;
            const snapCy = wl.y1 + uy * centerS + frontNy * sideSign * offset;
            const rot = hit.side === 'front' ? Math.atan2(uy, ux) : Math.atan2(-uy, -ux);
            const renderPpm = Math.min(getMapPxPerMeter(mapRef.current), 50);
            const itemHm =
              cfg.furnitureKind === 'photo_frame'
                ? placed.heightM ?? cfg.photoHeightM
                : cfg.furnitureKind === 'wall_speaker'
                  ? placed.heightM ?? 0.44
                  : Math.max(1.35, placed.w / renderPpm) / 1.75;
            const wallHm = wl.heightM ?? 2.92;
            const defaultCenterY =
              cfg.furnitureKind === 'photo_frame'
                ? 1.62
                : cfg.furnitureKind === 'wall_speaker'
                  ? 2.52
                  : 1.92;
            const clickY = typeof hit.v === 'number' ? hit.v * wallHm : defaultCenterY;
            const minMountY =
              cfg.furnitureKind === 'photo_frame'
                ? 0.15
                : cfg.furnitureKind === 'wall_speaker'
                  ? 0.45
                  : 0.25;
            const mountY = Number(
              Math.max(
                minMountY,
                Math.min(Math.max(minMountY, wallHm - itemHm - 0.06), clickY - itemHm / 2),
              ).toFixed(2),
            );
            placed = {
              ...placed,
              x: Number((snapCx - placed.w / 2).toFixed(1)),
              y: Number((snapCy - placed.h / 2).toFixed(1)),
              rotation: rot,
              mountY,
              level: wl.level,
            };
          }
        }
        placed.id = makeId('item');
        if (cfg.buildLevel >= 1 && !isUpperLevelItemSupported(mapRef.current, placed, cfg.buildLevel)) {
          pushToast(
            locale === 'fa'
              ? isDoorKind(placed.kind) ||
                placed.kind === 'window_frame' ||
                placed.kind === 'chalkboard' ||
                placed.kind === 'noticeboard' ||
                placed.kind === 'wall_flag' ||
                placed.kind === 'photo_frame' ||
                placed.kind === 'wall_speaker' ||
                isRadiatorKind(placed.kind)
                ? '⛔ این مورد باید روی یکی از دیوارهای همین طبقه قرار بگیرد!'
                : placed.kind === 'pillar' || placed.kind === 'railing'
                  ? '⛔ در طبقات بالا ستون و نرده فقط روی کف/سقف یا دیوار زیرین قابل نصب است!'
                  : placed.kind === 'roof_slab' || placed.kind === 'rooftop_deck'
                    ? '⛔ سقف/بام باید روی دیوارها یا ستون‌های طبقه زیرین قرار بگیرد (نه روی هوا)!'
                    : '⛔ در طبقات بالا فقط روی کف یا سقف موجود می‌توان وسایل گذاشت (نه روی هوا)!'
              : '⛔ Cannot place floating in mid-air on upper floors — build a floor slab or snap to a wall first!',
          );
          return;
        }
        const pairedSeats = cfg.autoSeats ? buildAutoSeatsForFurniture(placed) : [];
        let windowWasCut = false;
        mutateMap((draft) => {
          if (isDoorKind(placed.kind)) {
            // Auto-cut a clean walkable doorway opening right through any wall underneath (wood, painted single & iron doors)!
            const res = splitWallsForDoorway(draft.walls, placed);
            draft.walls = res.walls;
            draft.furniture.push(res.door);
          } else if (placed.kind === 'window_frame') {
            // Auto-cut a real 3D framed school window directly into any wall (or place standalone!)
            const res = splitWallsForWindow(draft.walls, placed);
            draft.walls = res.walls;
            windowWasCut = res.didCut;
          } else if (
            placed.kind === 'rug' ||
            isDaisOrStageKind(placed.kind) ||
            placed.kind === 'platform' ||
            placed.kind === 'brick_balcony' ||
            placed.kind === 'rooftop_deck'
          ) {
            draft.furniture.unshift(placed);
          } else {
            draft.furniture.push(placed);
          }
          if (pairedSeats.length > 0) {
            draft.seats.push(...pairedSeats);
          }
        });
        if (windowWasCut) {
          pushToast(tRef.current.builder.windowCutToast);
        } else if (placed.kind === 'platform') {
          const top = (typeof placed.baseElevM === 'number' ? placed.baseElevM : 0) + 1;
          const fmt = Math.abs(top - Math.round(top)) < 0.04 ? top.toFixed(0) : top.toFixed(1);
          pushToast(
            locale === 'fa'
              ? `🧱 پاگرد پیچش در تراز +${fmt}m ثبت شد — حالا پله بعدی را کنار یا روی هر لبه بگذارید!`
              : `🧱 Turn landing placed at +${fmt}m — snap the next upward flight off any edge!`,
          );
        } else if (placed.kind === 'stairs' && typeof placed.baseElevM === 'number' && placed.baseElevM > 0.05) {
          const base = placed.baseElevM;
          const top = base + 1;
          const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 0.04 ? v.toFixed(0) : v.toFixed(1));
          const flightNo = Math.max(1, Math.round(top));
          pushToast(
            locale === 'fa'
              ? flightNo === 3
                ? `🪜 پله ۳ متصل شد (+${fmt(base)}→${fmt(top)}m · آماده پاگرد یا طبقه بعد!)`
                : `🪜 پله ${flightNo} متصل شد (+${fmt(base)}→${fmt(top)}m)`
              : flightNo === 3
                ? `🪜 Flight 3 chained (+${fmt(base)}→${fmt(top)}m · Ready for landing or next story!)`
                : `🪜 Flight ${flightNo} chained (+${fmt(base)}→${fmt(top)}m)`,
          );
        }
        return;
      }

      if (cfg.tool === 'seat') {
        if (cfg.buildLevel >= 1 && !isUpperLevelPointSupported(mapRef.current, sx, sy, cfg.buildLevel)) {
          pushToast(
            locale === 'fa'
              ? '⛔ در طبقات بالا صندلی را فقط می‌توان روی کف یا سقف موجود گذاشت!'
              : '⛔ Upper-story seats must be placed on an existing floor or roof slab!',
          );
          return;
        }
        const seat: SeatPoint = {
          id: makeId('seat'),
          x: sx,
          y: sy,
          facing: cfg.rotationRad,
          color: cfg.color,
          style: cfg.seatStyle,
          ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
        };
        mutateMap((draft) => {
          draft.seats.push(seat);
        });
        return;
      }

      if (cfg.tool === 'erase') {
        const hit = pickElementAt(e.clientX, e.clientY, wRaw, cfg.eraseFilter);
        const explicitSurface =
          cfg.eraseFilter === 'floor' ||
          cfg.eraseFilter === 'zone' ||
          hit?.kind === 'floor' ||
          hit?.kind === 'zone';
        let recorded = false;
        if (hit) {
          deleteHitTarget(hit, { recordUndo: true, broadcast: 'debounce' });
          setEraseHoverLabel(null);
          recorded = true;
        }
        dragRef.current = {
          active: true,
          mode: 'build_erase',
          moved: false,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          worldStartX: wRaw.x,
          worldStartY: wRaw.y,
          camStartX: cam3d.targetX,
          camStartY: cam3d.targetY,
          yawStart: cam3d.yaw,
          pitchStart: cam3d.pitch,
          fpPitchStart: cam3d.fpPitch,
          moveTarget: null,
          moveOrigX: 0,
          moveOrigY: 0,
          moveRecordedUndo: recorded,
          eraseAllowSurface: explicitSurface,
        };
        return;
      }

      if (cfg.tool === 'select') {
        const hit = pickElementAt(e.clientX, e.clientY, wRaw, 'all');
        setSelectedTarget(hit);
        if (hit) {
          let origX = 0;
          let origY = 0;
          let origX2: number | undefined;
          let origY2: number | undefined;
          const m = mapRef.current;
          if (hit.kind === 'furniture') {
            const f = m.furniture.find((it) => it.id === hit.id);
            if (f) {
              origX = f.x;
              origY = f.y;
            }
          } else if (hit.kind === 'seat') {
            const s = m.seats.find((it) => it.id === hit.id);
            if (s) {
              origX = s.x;
              origY = s.y;
            }
          } else if (hit.kind === 'wall') {
            const wl = m.walls.find((it) => it.id === hit.id);
            if (wl) {
              origX = wl.x1;
              origY = wl.y1;
              origX2 = wl.x2;
              origY2 = wl.y2;
            }
          } else if (hit.kind === 'zone') {
            const z = m.zones.find((it) => it.id === hit.id);
            if (z) {
              origX = z.x;
              origY = z.y;
            }
          } else if (hit.kind === 'floor' && m.floors[hit.index]) {
            origX = m.floors[hit.index].x;
            origY = m.floors[hit.index].y;
          }
          dragRef.current = {
            active: true,
            mode: 'build_move',
            moved: false,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            worldStartX: wClamped.x,
            worldStartY: wClamped.y,
            camStartX: cam3d.targetX,
            camStartY: cam3d.targetY,
            yawStart: cam3d.yaw,
            pitchStart: cam3d.pitch,
            fpPitchStart: cam3d.fpPitch,
            moveTarget: hit,
            moveOrigX: origX,
            moveOrigY: origY,
            moveOrigX2: origX2,
            moveOrigY2: origY2,
            moveRecordedUndo: false,
          };
          return;
        }
        // Clicked empty floor in select mode -> drag pans camera
      }
    }

    // Default Play Mode drag (orbit in 3D when dragged > 7px, pan in 2D or Shift+drag)
    dragRef.current = {
      active: true,
      mode: is3DRef.current && !wantPan && !buildModeRef.current ? 'orbit' : 'pan',
      moved: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      worldStartX: wClamped.x,
      worldStartY: wClamped.y,
      camStartX: is3DRef.current ? cam3d.targetX : cameraRef.current.x,
      camStartY: is3DRef.current ? cam3d.targetY : cameraRef.current.y,
      yawStart: cam3d.yaw,
      pitchStart: cam3d.pitch,
      fpPitchStart: cam3d.fpPitch,
      moveTarget: null,
      moveOrigX: 0,
      moveOrigY: 0,
      moveRecordedUndo: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    const cam3d = camera3DRef.current;

    if (d.active && d.pointerId === e.pointerId) {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      const wasMoved = d.moved;
      if (!wasMoved && Math.hypot(dx, dy) > 3) {
        d.moved = true;
        // Anchor incremental look origin right when crossing threshold so there is ZERO snap/jump!
        lookRef.current.lastX = e.clientX;
        lookRef.current.lastY = e.clientY;
        lookRef.current.lastAt = performance.now();
      }

      if (d.mode === 'orbit' && d.moved) {
        const lk = lookRef.current;
        const stepX = e.clientX - lk.lastX;
        const stepY = e.clientY - lk.lastY;
        const nowMs = performance.now();
        const segDt = Math.max(0.008, Math.min(0.06, (nowMs - lk.lastAt) / 1000));
        lk.lastX = e.clientX;
        lk.lastY = e.clientY;
        lk.lastAt = nowMs;

        if (cam3d.mode === 'first_person' && !buildModeRef.current) {
          // Consistent natural FPS look: right -> turn right, up -> look up, down -> look down
          const isTouch = e.pointerType === 'touch';
          const sensX = isTouch ? 0.0044 : 0.003;
          const sensY = isTouch ? 0.0034 : 0.0024;
          const dYaw = stepX * sensX;
          const dPitch = -stepY * sensY;
          cam3d.yaw += dYaw;
          cam3d.fpPitch = Math.max(-1.12, Math.min(1.02, cam3d.fpPitch + dPitch));
          // Blend velocity for soft, natural flick inertia (clamped to prevent wild spins)
          const instYaw = Math.max(-4.5, Math.min(4.5, dYaw / segDt));
          const instPitch = Math.max(-3.0, Math.min(3.0, dPitch / segDt));
          lk.velYaw = lk.velYaw * 0.45 + instYaw * 0.55;
          lk.velPitch = lk.velPitch * 0.45 + instPitch * 0.55;
        } else {
          const sensX = e.pointerType === 'touch' ? 0.0055 : 0.0042;
          const sensY = e.pointerType === 'touch' ? 0.0045 : 0.0034;
          const dYaw = stepX * sensX;
          const dPitch = stepY * sensY;
          cam3d.yaw += dYaw;
          const minOrbitPitch = buildModeRef.current ? 0.28 : 0.08;
          cam3d.pitch = Math.max(minOrbitPitch, Math.min(1.52, cam3d.pitch + dPitch));
          if (cam3d.pitch < 1.38) setIsTopDown(false);
          lk.velYaw = lk.velYaw * 0.45 + Math.max(-4, Math.min(4, dYaw / segDt)) * 0.55;
          lk.velPitch = lk.velPitch * 0.45 + Math.max(-2.5, Math.min(2.5, dPitch / segDt)) * 0.55;
        }
        return;
      }

      if (d.mode === 'pan' && d.moved) {
        const curMap = mapRef.current;
        if (is3DRef.current) {
          cam3d.followSelf = false;
          const speed = cam3d.distance * 0.065;
          const sinY = Math.sin(cam3d.yaw);
          const cosY = Math.cos(cam3d.yaw);
          const deltaRight = -dx * speed;
          const deltaFwd = dy * speed;
          cam3d.targetX = Math.max(
            0,
            Math.min(curMap.width, d.camStartX + deltaRight * cosY + deltaFwd * sinY),
          );
          cam3d.targetY = Math.max(
            0,
            Math.min(curMap.height, d.camStartY + deltaRight * sinY - deltaFwd * cosY),
          );
          cameraRef.current.x = cam3d.targetX;
          cameraRef.current.y = cam3d.targetY;
        } else {
          cameraRef.current.followSelf = false;
          cameraRef.current.x = Math.max(
            0,
            Math.min(curMap.width, d.camStartX - dx / cameraRef.current.zoom),
          );
          cameraRef.current.y = Math.max(
            0,
            Math.min(curMap.height, d.camStartY - dy / cameraRef.current.zoom),
          );
        }
        return;
      }

      if (d.mode === 'build_erase' && d.moved) {
        const pt = screenToWorld(e.clientX, e.clientY);
        const cfg = builderCfgRef.current;
        const hit = pickElementAt(e.clientX, e.clientY, pt, cfg.eraseFilter);
        if (hit) {
          // Protect room floors & zones from accidental wipe while drag-erasing walls/desks!
          if (!d.eraseAllowSurface && (hit.kind === 'floor' || hit.kind === 'zone')) {
            return;
          }
          const recordUndo = !d.moveRecordedUndo;
          d.moveRecordedUndo = true;
          deleteHitTarget(hit, { recordUndo, broadcast: 'debounce' });
        }
        return;
      }

      if (d.mode === 'build_plaster' && d.plasterWallId && d.plasterSide) {
        const pt = screenToWorld(e.clientX, e.clientY);
        const cfg = builderCfgRef.current;
        const cur = pickWallFaceAt(e.clientX, e.clientY, pt, d.plasterWallId, d.plasterSide);
        if (cur) {
          const su = d.plasterStartU ?? cur.u;
          const sv = d.plasterStartV ?? cur.v;
          const u1 = Math.min(su, cur.u);
          const u2 = Math.max(su, cur.u);
          const { v1, v2 } = resolvePlasterBandV(cfg.plasterBand, sv, cur.v);
          builderPreviewRef.current = {
            kind: 'plaster',
            wallId: d.plasterWallId,
            side: d.plasterSide,
            u1,
            u2,
            v1,
            v2,
            color: cfg.plasterColor,
            mode: cfg.plasterMode,
            isHover: false,
          };
          const wl = mapRef.current.walls.find((x) => x.id === d.plasterWallId);
          const ppm = getMapPxPerMeter(mapRef.current);
          const widthM = ((u2 - u1) * (d.plasterEffLenPx ?? cur.effLenPx)) / ppm;
          const vBounds = wl ? getWallPlasterVerticalBounds(wl) : { baseY: 0, topY: 2.7, wallH: 2.92 };
          const heightM = (v2 - v1) * Math.max(0.1, vBounds.topY - vBounds.baseY);
          const sideLbl =
            d.plasterSide === 'front'
              ? tRef.current.builder.plasterSideFront
              : tRef.current.builder.plasterSideBack;
          const actionLbl =
            cfg.plasterMode === 'scrape'
              ? tRef.current.builder.plasterModeScrape
              : tRef.current.builder.plasterModeApply;
          const label =
            widthM >= 0.08
              ? `${actionLbl} · ${widthM.toFixed(2)}m × ${heightM.toFixed(2)}m · ${sideLbl}`
              : `${actionLbl} · ${sideLbl}`;
          setRoomActionHint((prev) =>
            prev?.label === label
              ? prev
              : { label, tone: cfg.plasterMode === 'scrape' ? 'orange' : 'emerald' },
          );
        }
        return;
      }

      if (d.mode === 'build_wall_window' && d.plasterWallId && d.plasterSide) {
        const pt = screenToWorld(e.clientX, e.clientY);
        const cfg = builderCfgRef.current;
        const cur = pickWallFaceAt(e.clientX, e.clientY, pt, d.plasterWallId, d.plasterSide);
        const walls = mapRef.current.walls;
        const wi = walls.findIndex((x) => x.id === d.plasterWallId);
        const wl = wi >= 0 ? walls[wi] : undefined;
        if (cur && wl && isWallWindowTarget(wl)) {
          const { joins } = computeWallCornerJoins(walls);
          const join = joins[wi];
          const rawLen = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
          const extS = join?.extStartPx ?? 0;
          const effLen = d.plasterEffLenPx ?? cur.effLenPx;
          const su = d.plasterStartU ?? cur.u;
          const sv = d.plasterStartV ?? cur.v;
          const rawSStart = Math.max(0, Math.min(rawLen, su * effLen - extS));
          const rawSCur = Math.max(0, Math.min(rawLen, cur.u * effLen - extS));
          const ppm = getMapPxPerMeter(mapRef.current);
          const minW = Math.min(rawLen, Math.max(16, Math.round(0.38 * ppm)));
          let s1 = Math.min(rawSStart, rawSCur);
          let s2 = Math.max(rawSStart, rawSCur);
          if (cfg.snapGrid && s2 - s1 >= minW) {
            const snappedW = Math.max(minW, Math.round(((s2 - s1) / ppm) * 20) / 20 * ppm);
            if (rawSCur >= rawSStart) {
              s2 = Math.min(rawLen, s1 + snappedW);
            } else {
              s1 = Math.max(0, s2 - snappedW);
            }
          }
          if (s2 - s1 < minW) {
            const mid = (s1 + s2) / 2;
            s1 = Math.max(0, mid - minW / 2);
            s2 = Math.min(rawLen, s1 + minW);
            s1 = Math.max(0, s2 - minW);
          }

          const vBounds = getWallPlasterVerticalBounds(wl);
          const wallH = vBounds.wallH;
          const shaft = Math.max(0.2, vBounds.topY - vBounds.baseY);
          const yA = vBounds.baseY + sv * shaft;
          const yB = vBounds.baseY + cur.v * shaft;
          const vertDelta = is3DRef.current ? Math.abs(yB - yA) : 0;

          let sillM = Math.max(0.12, Math.min(wallH - 0.42, cfg.windowSillM));
          let winH = Math.max(0.3, Math.min(wallH - sillM - 0.12, cfg.windowHeightM));
          if (vertDelta >= 0.24) {
            const yLo = Math.max(0.12, Math.min(wallH - 0.42, Math.min(yA, yB)));
            const yHi = Math.max(yLo + 0.3, Math.min(wallH - 0.12, Math.max(yA, yB)));
            sillM = Math.round(yLo * 20) / 20;
            winH = Math.max(0.3, Math.round((yHi - sillM) * 20) / 20);
          }
          sillM = Number(sillM.toFixed(2));
          winH = Number(Math.min(wallH - sillM - 0.1, winH).toFixed(2));

          d.winSpanS1 = s1;
          d.winSpanS2 = s2;
          d.winDragSillM = sillM;
          d.winDragHeightM = winH;

          const ux = (wl.x2 - wl.x1) / Math.max(1, rawLen);
          const uy = (wl.y2 - wl.y1) / Math.max(1, rawLen);
          const midS = (s1 + s2) / 2;
          const gw = Math.max(14, s2 - s1);
          builderPreviewRef.current = {
            kind: 'furniture',
            item: {
              id: '__ghost__',
              kind: 'wall_window',
              x: wl.x1 + ux * midS - gw / 2,
              y: wl.y1 + uy * midS - wl.thickness / 2,
              w: gw,
              h: wl.thickness,
              rotation: Math.atan2(uy, ux),
              color: cfg.windowFrameColor || '#F3EFE7',
              accent: '#8BBAC7',
              solid: false,
              heightM: winH,
              mountY: sillM,
              ...(wl.level === 1 || wl.level === 2 ? { level: wl.level } : {}),
            },
          };
          const wM = (gw / ppm).toFixed(2);
          const label =
            locale === 'fa'
              ? `🪟 پنجره روی دیوار: ${wM} × ${winH.toFixed(2)} متر (کف ${sillM.toFixed(2)}m)`
              : `🪟 Wall Window: ${wM} × ${winH.toFixed(2)} m (sill ${sillM.toFixed(2)}m)`;
          setRoomActionHint((prev) => (prev?.label === label ? prev : { label, tone: 'emerald' }));
        }
        return;
      }

      if (d.mode === 'build_board') {
        const pt = screenToWorld(e.clientX, e.clientY);
        const cfg = builderCfgRef.current;
        const preset =
          FURNITURE_CATALOG.find((p) => p.kind === 'free_whiteboard') ?? FURNITURE_CATALOG[0];
        const ppm = getMapPxPerMeter(mapRef.current);
        if (d.plasterWallId && d.plasterSide) {
          const cur = pickWallFaceAt(e.clientX, e.clientY, pt, d.plasterWallId, d.plasterSide);
          const walls = mapRef.current.walls;
          const wi = walls.findIndex((x) => x.id === d.plasterWallId);
          const wl = wi >= 0 ? walls[wi] : undefined;
          if (cur && wl) {
            const { joins } = computeWallCornerJoins(walls);
            const su = d.plasterStartU ?? cur.u;
            const sv = d.plasterStartV ?? cur.v;
            const vBounds = getWallPlasterVerticalBounds(wl);
            const shaft = Math.max(0.2, vBounds.topY - vBounds.baseY);
            const yA = vBounds.baseY + sv * shaft;
            const yB = vBounds.baseY + cur.v * shaft;
            const vertDelta = is3DRef.current ? Math.abs(yB - yA) : 0;
            let mountY = cfg.boardMountY;
            let heightM = cfg.boardHeightM;
            if (vertDelta >= 0.22) {
              const yLo = Math.max(0.15, Math.min(vBounds.wallH - 0.4, Math.min(yA, yB)));
              const yHi = Math.max(yLo + 0.3, Math.min(vBounds.wallH - 0.08, Math.max(yA, yB)));
              mountY = Math.round(yLo * 20) / 20;
              heightM = Math.max(0.3, Math.round((yHi - mountY) * 20) / 20);
            }
            const ghostBoard = computeWallMountedBoardItem({
              id: '__ghost__',
              wall: wl,
              join: joins[wi],
              side: d.plasterSide,
              u1: su,
              u2: cur.u,
              heightM,
              mountY,
              color: cfg.color || preset.defaultColor,
              accent: preset.defaultAccent,
              level: wl.level,
              minWidthPx: Math.max(14, Math.round(0.38 * ppm)),
            });
            builderPreviewRef.current = { kind: 'furniture', item: ghostBoard };
            const label =
              locale === 'fa'
                ? `⬜ وایت‌برد آزاد: ${(ghostBoard.w / ppm).toFixed(2)} × ${(ghostBoard.heightM ?? 1.2).toFixed(2)} متر (کف ${(ghostBoard.mountY ?? 0.95).toFixed(2)}m)`
                : `⬜ Whiteboard: ${(ghostBoard.w / ppm).toFixed(2)} × ${(ghostBoard.heightM ?? 1.2).toFixed(2)} m (y ${(ghostBoard.mountY ?? 0.95).toFixed(2)}m)`;
            setRoomActionHint((prev) => (prev?.label === label ? prev : { label, tone: 'emerald' }));
          }
          return;
        }
        // Free-space floor drag (like drawing a wall!)
        const w = clampToFloor(pt.x, pt.y);
        const end = alignWallEnd(d.worldStartX, d.worldStartY, w.x, w.y, cfg);
        const dx = end.x - d.worldStartX;
        const dy = end.y - d.worldStartY;
        const dist = Math.max(Math.round(0.4 * ppm), Math.min(2400, Math.hypot(dx, dy)));
        const rot = dist > 4 ? Math.atan2(dy, dx) : cfg.rotationRad;
        const cx = (d.worldStartX + end.x) / 2;
        const cy = (d.worldStartY + end.y) / 2;
        const ghostBoard: FurnitureItem = {
          id: '__ghost__',
          kind: 'free_whiteboard',
          x: Number((cx - dist / 2).toFixed(1)),
          y: Number((cy - 3).toFixed(1)),
          w: Number(dist.toFixed(1)),
          h: 6,
          rotation: rot,
          color: cfg.color || preset.defaultColor,
          accent: preset.defaultAccent,
          solid: false,
          heightM: cfg.boardHeightM,
          mountY: cfg.boardMountY,
          ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
        };
        builderPreviewRef.current = { kind: 'furniture', item: ghostBoard };
        const label =
          locale === 'fa'
            ? `⬜ وایت‌برد آزاد: ${(ghostBoard.w / ppm).toFixed(2)} × ${cfg.boardHeightM.toFixed(2)} متر`
            : `⬜ Whiteboard: ${(ghostBoard.w / ppm).toFixed(2)} × ${cfg.boardHeightM.toFixed(2)} m`;
        setRoomActionHint((prev) => (prev?.label === label ? prev : { label, tone: 'emerald' }));
        return;
      }

      if (d.mode === 'build_dais') {
        const pt = screenToWorld(e.clientX, e.clientY);
        const w = clampToFloor(pt.x, pt.y);
        const cfg = builderCfgRef.current;
        const kind =
          cfg.furnitureKind === 'brick_balcony'
            ? 'brick_balcony'
            : cfg.furnitureKind === 'roof_slab'
              ? 'roof_slab'
              : cfg.furnitureKind === 'free_stage'
                ? 'free_stage'
                : 'stone_dais';
        const lineSnap = snapPointToWallLines(
          mapRef.current.walls,
          w.x,
          w.y,
          kind === 'brick_balcony' || kind === 'roof_slab' ? 24 : 18,
          cfg.buildLevel,
          undefined,
          cfg.buildLevel >= 1,
        );
        const pillarSnap =
          kind === 'brick_balcony' || kind === 'roof_slab'
            ? snapPointToPillarEdges(
                mapRef.current.furniture,
                w.x,
                w.y,
                28,
                cfg.buildLevel,
                cfg.buildLevel >= 1,
              )
            : { x: w.x, y: w.y, snappedX: false, snappedY: false };
        const ex = lineSnap.snappedX ? lineSnap.x : pillarSnap.snappedX ? pillarSnap.x : snapWithCfg(w.x, cfg);
        const ey = lineSnap.snappedY ? lineSnap.y : pillarSnap.snappedY ? pillarSnap.y : snapWithCfg(w.y, cfg);
        const rx = Math.min(d.worldStartX, ex);
        const ry = Math.min(d.worldStartY, ey);
        const minSide = kind === 'roof_slab' ? 56 : kind === 'brick_balcony' ? 40 : 28;
        const rw = Math.max(minSide, Math.min(2400, Math.abs(ex - d.worldStartX)));
        const rh = Math.max(minSide, Math.min(2400, Math.abs(ey - d.worldStartY)));
        const preset =
          FURNITURE_CATALOG.find((p) => p.kind === kind) ?? FURNITURE_CATALOG[0];
        const stageH =
          kind === 'brick_balcony'
            ? Number(Math.max(0.35, Math.min(2.2, cfg.balconyHeightM)).toFixed(2))
            : Number(
                Math.max(
                  0.08,
                  Math.min(2.0, kind === 'free_stage' ? cfg.stageHeightM : cfg.daisHeightM),
                ).toFixed(2),
              );
        const stCount = Math.max(1, Math.round(stageH / 0.15));
        const balconyRot =
          kind === 'brick_balcony'
            ? inferBalconyOpenRotation(mapRef.current, rx, ry, rw, rh, cfg.buildLevel, cfg.rotationRad)
            : 0;
        const draftItem: FurnitureItem = {
          id: '__ghost__',
          kind,
          x: rx,
          y: ry,
          w: rw,
          h: rh,
          rotation: balconyRot,
          color: cfg.color || preset.defaultColor,
          accent:
            kind === 'brick_balcony'
              ? cfg.balconyFloorColor || preset.defaultAccent
              : preset.defaultAccent,
          ...(kind === 'roof_slab' ? {} : { heightM: stageH }),
          solid: false,
          ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
        };
        const isInv =
          cfg.buildLevel >= 1 && !isUpperLevelItemSupported(mapRef.current, draftItem, cfg.buildLevel);
        builderPreviewRef.current = {
          kind: 'furniture',
          item: draftItem,
          ...(isInv
            ? {
                invalid: true,
                invalidReason:
                  locale === 'fa' ? 'روی دیوارهای زیرین یا کف بکشید!' : 'Need wall or floor below!',
              }
            : {}),
        };
        const ppm = getMapPxPerMeter(mapRef.current);
        const openSide = getBalconyOpenSide(kind === 'brick_balcony' ? balconyRot : cfg.rotationRad);
        const openFa =
          openSide === 'north'
            ? 'شمال'
            : openSide === 'south'
              ? 'جنوب'
              : openSide === 'east'
                ? 'شرق'
                : 'غرب';
        setRoomActionHint({
          label:
            kind === 'brick_balcony'
              ? locale === 'fa'
                ? `🧱 بالکن آجری: ${(rw / ppm).toFixed(1)} × ${(rh / ppm).toFixed(1)} متر · دیواره ${Math.round(stageH * 100)}cm · باز: ${openFa}`
                : `🧱 Brick Balcony: ${(rw / ppm).toFixed(1)} × ${(rh / ppm).toFixed(1)} m · H ${stageH.toFixed(2)}m · open ${openSide}`
              : kind === 'roof_slab'
                ? locale === 'fa'
                  ? `🏠 سقف کلاس: ${(rw / ppm).toFixed(1)} × ${(rh / ppm).toFixed(1)} متر`
                  : `🏠 Roof Slab: ${(rw / ppm).toFixed(1)} × ${(rh / ppm).toFixed(1)} m`
                : locale === 'fa'
                  ? `${kind === 'free_stage' ? '🎭 سن آزاد' : '🪨 نیم‌سن سنگی'}: ${(rw / ppm).toFixed(1)} × ${(rh / ppm).toFixed(1)} متر (+${Math.round(stageH * 100)}cm · ${stCount} پله)`
                  : `${kind === 'free_stage' ? '🎭 Free Stage' : '🪨 Stone Dais'}: ${(rw / ppm).toFixed(1)} × ${(rh / ppm).toFixed(1)} m (+${Math.round(stageH * 100)}cm · ${stCount} st)`,
          tone: kind === 'stone_dais' || kind === 'roof_slab' ? 'emerald' : 'orange',
        });
        return;
      }

      if (d.mode === 'build_wall') {
        const pt = screenToWorld(e.clientX, e.clientY);
        const w = clampToFloor(pt.x, pt.y);
        const cfg = builderCfgRef.current;
        const end = alignWallEnd(d.worldStartX, d.worldStartY, w.x, w.y, cfg);
        const wp = WALL_PRESETS.find((p) => p.material === cfg.wallMaterial) ?? WALL_PRESETS[0];
        const invalidWall =
          cfg.buildLevel >= 1 &&
          Math.hypot(end.x - d.worldStartX, end.y - d.worldStartY) >= 12 &&
          !isUpperLevelWallSupported(mapRef.current, d.worldStartX, d.worldStartY, end.x, end.y, cfg.buildLevel);
        builderPreviewRef.current = {
          kind: 'wall',
          x1: d.worldStartX,
          y1: d.worldStartY,
          x2: end.x,
          y2: end.y,
          thickness: wp.thickness,
          material: wp.material,
          color: cfg.wallColor || undefined,
          heightM: cfg.wallHeightM,
          level: cfg.buildLevel,
          ...(cfg.buildLevel === 0 && cfg.floorElevM > 0.005 ? { baseElevM: cfg.floorElevM } : {}),
          ...(invalidWall
            ? {
                invalid: true,
                invalidReason:
                  locale === 'fa' ? 'فقط روی دیوار زیرین یا کف/سقف!' : 'Need wall or floor below!',
              }
            : {}),
        };
        return;
      }

      if (d.mode === 'build_rect') {
        const pt = screenToWorld(e.clientX, e.clientY);
        const w = clampToFloor(pt.x, pt.y);
        const cfg = builderCfgRef.current;
        let ex = snapWithCfg(w.x, cfg);
        let ey = snapWithCfg(w.y, cfg);
        if (cfg.tool === 'room' || (cfg.tool === 'floor' && cfg.buildLevel >= 1)) {
          const lineSnap = snapPointToWallLines(
            mapRef.current.walls,
            w.x,
            w.y,
            cfg.buildLevel >= 1 ? 24 : 18,
            cfg.buildLevel,
            undefined,
            cfg.buildLevel >= 1,
          );
          if (lineSnap.snappedX) ex = lineSnap.x;
          if (lineSnap.snappedY) ey = lineSnap.y;
        }
        const rx = Math.min(d.worldStartX, ex);
        const ry = Math.min(d.worldStartY, ey);
        const rw = Math.min(2400, Math.max(cfg.tool === 'room' ? 64 : 32, Math.abs(ex - d.worldStartX)));
        const rh = Math.min(2400, Math.max(cfg.tool === 'room' ? 64 : 32, Math.abs(ey - d.worldStartY)));
        if (cfg.tool === 'room') {
          const fp = FLOOR_PRESETS[cfg.floorPresetIdx] ?? FLOOR_PRESETS[0];
          const invalidRoom =
            cfg.buildLevel >= 1 &&
            !isUpperLevelRoomSupported(mapRef.current, rx, ry, rw, rh, cfg.buildLevel);
          let openedSegments: OpenedWallHighlight[] = [];
          if (!invalidRoom && cfg.roomAutoMerge && rw >= 96 && rh >= 96) {
            const previewMerge = mergeRoomWalls({
              existingWalls: mapRef.current.walls,
              existingFloors: mapRef.current.floors,
              existingFurniture: mapRef.current.furniture,
              newRoomRect: { x: rx, y: ry, w: rw, h: rh, level: cfg.buildLevel },
              newRoomWalls: [],
            });
            openedSegments = previewMerge.openedSegments;
          }
          const ppm = getMapPxPerMeter(mapRef.current);
          const dimText = `${(rw / ppm).toFixed(1)} × ${(rh / ppm).toFixed(1)} m`;
          const nextHint = invalidRoom
            ? {
                label:
                  locale === 'fa'
                    ? `⛔ روی دیوارهای زیرین یا کف طبقه بکشید · ${dimText}`
                    : `⛔ Align on lower walls or floor slab · ${dimText}`,
                tone: 'orange' as const,
              }
            : openedSegments.length > 0
              ? { label: `↔ ${tRef.current.builder.wallWillOpen} · ${dimText}`, tone: 'emerald' as const }
              : { label: dimText, tone: 'orange' as const };
          setRoomActionHint((prev) =>
            prev && prev.label === nextHint.label && prev.tone === nextHint.tone ? prev : nextHint,
          );
          builderPreviewRef.current = {
            kind: 'room',
            x: rx,
            y: ry,
            w: rw,
            h: rh,
            wallMaterial: cfg.wallMaterial,
            wallColor: cfg.wallColor || undefined,
            wallHeightM: cfg.wallHeightM,
            floorColor: fp.color,
            doorSide: cfg.roomDoorSide,
            withWindows: cfg.roomWithWindows,
            ...(invalidRoom
              ? {
                  invalid: true,
                  invalidReason:
                    locale === 'fa' ? 'فقط روی دیوارهای زیرین یا کف!' : 'No support below!',
                }
              : {}),
            autoMerge: cfg.roomAutoMerge,
            openedSegments,
            level: cfg.buildLevel,
            ...(() => {
              const roomElev =
                cfg.floorElevM > 0.005
                  ? cfg.floorElevM
                  : cfg.buildLevel >= 1
                    ? getStoryFloorElevOffset(mapRef.current, cfg.buildLevel)
                    : 0;
              return roomElev > 0.005 ? { elevM: roomElev } : {};
            })(),
          };
        } else {
          const floorFp = cfg.tool === 'floor' ? (FLOOR_PRESETS[cfg.floorPresetIdx] ?? FLOOR_PRESETS[0]) : null;
          const previewColor = floorFp
            ? floorFp.color
            : cfg.zoneKind === 'stage'
              ? '#D97757'
              : (ZONE_STYLE_PRESETS.private[cfg.zoneStyleIdx] ?? ZONE_STYLE_PRESETS.private[0]).swatch;
          const autoFloorElev =
            floorFp && floorFp.surface !== 'water'
              ? cfg.floorElevM > 0.005
                ? cfg.floorElevM
                : !isOutdoorGroundSurface(floorFp.surface) && cfg.buildLevel === 0
                  ? getFloorSlabBaseElevation(mapRef.current, rx + rw / 2, ry + rh / 2, 0, 0)
                  : 0
              : 0;
          const invalidRect =
            cfg.buildLevel >= 1 &&
            (cfg.tool === 'floor'
              ? !isUpperLevelFloorSupported(mapRef.current, rx, ry, rw, rh, cfg.buildLevel)
              : !isUpperLevelZoneSupported(mapRef.current, rx, ry, rw, rh, cfg.buildLevel));
          builderPreviewRef.current = {
            kind: 'rect',
            x: rx,
            y: ry,
            w: rw,
            h: rh,
            color: previewColor,
            mode: cfg.tool === 'floor' ? 'floor' : cfg.zoneKind,
            level: cfg.tool === 'floor' ? cfg.buildLevel : 0,
            ...(autoFloorElev > 0.005 ? { elevM: autoFloorElev } : {}),
            ...(invalidRect
              ? {
                  invalid: true,
                  invalidReason:
                    locale === 'fa'
                      ? 'روی دیوارها یا ستون‌ها بکشید (نه هوا)!'
                      : 'Must rest on walls/deck!',
                }
              : {}),
          };
        }
        return;
      }

      if (d.mode === 'build_resize_room' && d.moved && d.resizeCorner && d.resizeSnapshot) {
        const snap = d.resizeSnapshot;
        const corner = d.resizeCorner;
        const cfg = builderCfgRef.current;
        const rawPt = screenToWorld(e.clientX, e.clientY, snap.origRect.level);
        const clamped = clampToFloor(rawPt.x, rawPt.y);
        let tx = snapWithCfg(clamped.x, cfg);
        let ty = snapWithCfg(clamped.y, cfg);
        const lineSnap = snapPointToWallLines(
          snap.baseWalls,
          clamped.x,
          clamped.y,
          20,
          snap.origRect.level,
          snap.ownedWallIds,
          snap.origRect.level >= 1,
        );
        const pillarSnap = snapPointToPillarEdges(
          mapRef.current.furniture,
          clamped.x,
          clamped.y,
          28,
          snap.origRect.level,
          snap.origRect.level >= 1,
        );
        if (lineSnap.snappedX) tx = lineSnap.x;
        else if (pillarSnap.snappedX) tx = pillarSnap.x;
        if (lineSnap.snappedY) ty = lineSnap.y;
        else if (pillarSnap.snappedY) ty = pillarSnap.y;

        const isRoom = snap.kind === 'room';
        const curMap = mapRef.current;
        const nextRect = computeResizedRect(snap.origRect, corner, tx, ty, {
          minW: isRoom ? 96 : snap.furnitureId ? 28 : snap.kind === 'zone' ? 64 : 48,
          minH: isRoom ? 96 : snap.furnitureId ? 28 : snap.kind === 'zone' ? 64 : 48,
          maxW: 2400,
          maxH: 2400,
          mapW: curMap.width,
          mapH: curMap.height,
        });
        const prevRect = d.resizeLastRect;
        if (
          prevRect &&
          prevRect.x === nextRect.x &&
          prevRect.y === nextRect.y &&
          prevRect.w === nextRect.w &&
          prevRect.h === nextRect.h
        ) {
          return;
        }
        d.resizeLastRect = nextRect;
        const nowResizeMs = performance.now();
        if (is3DRef.current && nowResizeMs - (d.resizeLastCommitMs ?? 0) < 55) {
          const ppm = getMapPxPerMeter(curMap);
          const dimText = `${(nextRect.w / ppm).toFixed(1)} × ${(nextRect.h / ppm).toFixed(1)} m`;
          setRoomActionHint((prev) =>
            prev && prev.label === `⤢ ${dimText}` ? prev : { label: `⤢ ${dimText}`, tone: 'orange' as const },
          );
          return;
        }
        d.resizeLastCommitMs = nowResizeMs;

        const res = computeResizedRoomFromSnapshot(snap, nextRect);
        let openHighlights: OpenedWallHighlight[] = [];
        if (isRoom && cfg.roomAutoMerge) {
          const previewMerge = mergeRoomWalls({
            existingWalls: res.foreignWalls,
            existingFloors: curMap.floors,
            existingFurniture: res.furniture,
            newRoomRect: nextRect,
            newRoomWalls: res.roomWalls,
            ignoreFloorIndex: snap.floorIndex,
            ignoreCollinearWallIds: snap.preExistingTouchedWallIds,
          });
          openHighlights = previewMerge.openedSegments;
        }
        resizeOpenHighlightsRef.current = openHighlights;

        const recordUndo = !d.moveRecordedUndo;
        d.moveRecordedUndo = true;
        mutateMap(
          (draft) => {
            if (isRoom) {
              draft.walls = [...res.foreignWalls, ...res.roomWalls];
              draft.furniture = res.furniture;
            } else if (snap.furnitureId) {
              draft.furniture = res.furniture;
            }
            if (res.floor && snap.floorIndex >= 1 && draft.floors[snap.floorIndex]) {
              draft.floors[snap.floorIndex] = res.floor;
            }
            if (res.zone && snap.zoneId) {
              const zi = draft.zones.findIndex((z) => z.id === snap.zoneId);
              if (zi >= 0) draft.zones[zi] = res.zone;
            }
          },
          { recordUndo, broadcast: 'debounce' },
        );

        const ppm = getMapPxPerMeter(curMap);
        const dimText = `${(nextRect.w / ppm).toFixed(1)} × ${(nextRect.h / ppm).toFixed(1)} m`;
        const nextHint =
          openHighlights.length > 0
            ? { label: `↔ ${tRef.current.builder.wallWillOpen} · ${dimText}`, tone: 'emerald' as const }
            : { label: `⤢ ${dimText}`, tone: 'orange' as const };
        setRoomActionHint((prev) =>
          prev && prev.label === nextHint.label && prev.tone === nextHint.tone ? prev : nextHint,
        );
        return;
      }

      if (d.mode === 'build_move' && d.moved && d.moveTarget) {
        const pt = screenToWorld(e.clientX, e.clientY);
        const w = clampToFloor(pt.x, pt.y);
        const cfg = builderCfgRef.current;
        const ddx = w.x - d.worldStartX;
        const ddy = w.y - d.worldStartY;
        const nx = snapWithCfg(d.moveOrigX + ddx, cfg);
        const ny = snapWithCfg(d.moveOrigY + ddy, cfg);
        // Skip redundant work whenever snapped grid coordinates haven't changed
        if (d.moveLastSnapX === nx && d.moveLastSnapY === ny) {
          return;
        }
        d.moveLastSnapX = nx;
        d.moveLastSnapY = ny;
        const target = d.moveTarget;

        // 3D mode: silky 60-120 FPS zero-rebuild GPU transform offset!
        // Commits ONE atomic mutateMap() + undo snapshot + network broadcast on pointerup.
        if (is3DRef.current && world3dRef.current) {
          d.movePending = true;
          const shiftX = nx - d.moveOrigX;
          const shiftY = ny - d.moveOrigY;
          let dyM = 0;
          const curMap = mapRef.current;
          if (target.kind === 'furniture') {
            const f = curMap.furniture.find((it) => it.id === target.id);
            if (f) {
              const lvl: 0 | 1 | 2 = f.level === 2 ? 2 : f.level === 1 ? 1 : 0;
              const isCirc = isCircularFurniture(f);
              const ox = isCirc ? d.moveOrigX : d.moveOrigX + f.w / 2;
              const oy = isCirc ? d.moveOrigY : d.moveOrigY + f.h / 2;
              const tx = isCirc ? nx : nx + f.w / 2;
              const ty = isCirc ? ny : ny + f.h / 2;
              if (
                isDaisOrStageKind(f.kind) ||
                f.kind === 'stairs' ||
                f.kind === 'tall_stairs' ||
                f.kind === 'platform' ||
                f.kind === 'roof_slab' ||
                f.kind === 'rooftop_deck' ||
                f.kind === 'brick_balcony' ||
                f.kind === 'canopy'
              ) {
                dyM =
                  f.kind === 'roof_slab'
                    ? 0
                    : getFloorSlabBaseElevation(curMap, tx, ty, lvl, 16) -
                      getFloorSlabBaseElevation(curMap, ox, oy, lvl, 16);
              } else if (f.kind !== 'step_stairs') {
                dyM =
                  getFloorElevation(curMap, tx, ty, undefined, lvl) -
                  getFloorElevation(curMap, ox, oy, undefined, lvl);
              }
            }
          } else if (target.kind === 'seat') {
            const s = curMap.seats.find((it) => it.id === target.id);
            if (s) {
              const lvl: 0 | 1 | 2 = s.level === 2 ? 2 : s.level === 1 ? 1 : 0;
              dyM =
                getFloorElevation(curMap, nx, ny, undefined, lvl) -
                getFloorElevation(curMap, d.moveOrigX, d.moveOrigY, undefined, lvl);
            }
          } else if (target.kind === 'wall' && d.moveOrigX2 !== undefined && d.moveOrigY2 !== undefined) {
            const wl = curMap.walls.find((it) => it.id === target.id);
            if (wl) {
              const shiftedWall = {
                ...wl,
                x1: nx,
                y1: ny,
                x2: Math.round(d.moveOrigX2 + shiftX),
                y2: Math.round(d.moveOrigY2 + shiftY),
              };
              dyM = getWallWorldBaseY(curMap, shiftedWall) - getWallWorldBaseY(curMap, wl);
            }
          } else if (target.kind === 'zone') {
            const z = curMap.zones.find((it) => it.id === target.id);
            if (z) {
              dyM =
                getFloorSlabBaseElevation(curMap, nx + z.w / 2, ny + z.h / 2, 0) -
                getFloorSlabBaseElevation(curMap, d.moveOrigX + z.w / 2, d.moveOrigY + z.h / 2, 0);
            }
          }
          world3dRef.current.setLiveDragOffset(target, shiftX, shiftY, dyM);
          return;
        }

        // 2D drag guard: prevent sliding upper-story items off their supporting wall/slab into mid-air
        const cur2d = mapRef.current;
        if (target.kind === 'furniture') {
          const f = cur2d.furniture.find((it) => it.id === target.id);
          const flvl: 0 | 1 | 2 = f?.level === 2 ? 2 : f?.level === 1 ? 1 : 0;
          if (f && flvl >= 1 && !isUpperLevelItemSupported(cur2d, { ...f, x: nx, y: ny }, flvl)) {
            return;
          }
        } else if (target.kind === 'seat') {
          const s = cur2d.seats.find((it) => it.id === target.id);
          const slvl: 0 | 1 | 2 = s?.level === 2 ? 2 : s?.level === 1 ? 1 : 0;
          if (s && slvl >= 1 && !isUpperLevelPointSupported(cur2d, nx, ny, slvl)) {
            return;
          }
        } else if (target.kind === 'wall' && d.moveOrigX2 !== undefined && d.moveOrigY2 !== undefined) {
          const wl = cur2d.walls.find((it) => it.id === target.id);
          const wlvl: 0 | 1 | 2 = wl?.level === 2 ? 2 : wl?.level === 1 ? 1 : 0;
          if (wl && wlvl >= 1) {
            const sx2 = nx - d.moveOrigX;
            const sy2 = ny - d.moveOrigY;
            if (
              !isUpperLevelWallSupported(
                cur2d,
                nx,
                ny,
                Math.round(d.moveOrigX2 + sx2),
                Math.round(d.moveOrigY2 + sy2),
                wlvl,
              )
            ) {
              return;
            }
          }
        } else if (target.kind === 'floor' && target.index >= 1) {
          const fl = cur2d.floors[target.index];
          const flvl: 0 | 1 | 2 = fl?.level === 2 ? 2 : fl?.level === 1 ? 1 : 0;
          if (fl && flvl >= 1) {
            const withoutSelf: typeof cur2d = {
              ...cur2d,
              floors: cur2d.floors.filter((_, idx) => idx !== target.index),
            };
            if (!isUpperLevelFloorSupported(withoutSelf, nx, ny, fl.w, fl.h, flvl)) {
              return;
            }
          }
        }

        const recordUndo = !d.moveRecordedUndo;
        d.moveRecordedUndo = true;
        mutateMap(
          (draft) => {
            if (target.kind === 'furniture') {
              const f = draft.furniture.find((it) => it.id === target.id);
              if (f) {
                f.x = nx;
                f.y = ny;
              }
            } else if (target.kind === 'seat') {
              const s = draft.seats.find((it) => it.id === target.id);
              if (s) {
                s.x = nx;
                s.y = ny;
              }
            } else if (target.kind === 'wall' && d.moveOrigX2 !== undefined && d.moveOrigY2 !== undefined) {
              const wl = draft.walls.find((it) => it.id === target.id);
              if (wl) {
                const shiftX = nx - d.moveOrigX;
                const shiftY = ny - d.moveOrigY;
                wl.x1 = nx;
                wl.y1 = ny;
                wl.x2 = Math.round(d.moveOrigX2 + shiftX);
                wl.y2 = Math.round(d.moveOrigY2 + shiftY);
              }
            } else if (target.kind === 'zone') {
              const z = draft.zones.find((it) => it.id === target.id);
              if (z) {
                const shiftX = nx - z.x;
                const shiftY = ny - z.y;
                z.x = nx;
                z.y = ny;
                if (z.labelPos) {
                  z.labelPos = { x: z.labelPos.x + shiftX, y: z.labelPos.y + shiftY };
                }
              }
            } else if (target.kind === 'floor' && draft.floors[target.index]) {
              draft.floors[target.index].x = nx;
              draft.floors[target.index].y = ny;
            }
          },
          { recordUndo, broadcast: 'debounce' },
        );
        return;
      }
      return;
    }

    // Idle hover: live 3D builder ghost preview OR peer hover highlight
    const w = screenToWorld(e.clientX, e.clientY);
    if (buildModeRef.current) {
      hoveredPeerRef.current = null;
      const cfg = builderCfgRef.current;
      const clamped = clampToFloor(w.x, w.y);
      if (cfg.tool === 'wall' && cfg.wallChain && wallChainAnchorRef.current) {
        const anchor = wallChainAnchorRef.current;
        const end = alignWallEnd(anchor.x, anchor.y, clamped.x, clamped.y, cfg);
        const wp = WALL_PRESETS.find((p) => p.material === cfg.wallMaterial) ?? WALL_PRESETS[0];
        const invalidChain =
          cfg.buildLevel >= 1 &&
          Math.hypot(end.x - anchor.x, end.y - anchor.y) >= 12 &&
          !isUpperLevelWallSupported(mapRef.current, anchor.x, anchor.y, end.x, end.y, cfg.buildLevel);
        builderPreviewRef.current = {
          kind: 'wall',
          x1: anchor.x,
          y1: anchor.y,
          x2: end.x,
          y2: end.y,
          thickness: wp.thickness,
          material: wp.material,
          color: cfg.wallColor || undefined,
          heightM: cfg.wallHeightM,
          level: cfg.buildLevel,
          ...(cfg.buildLevel === 0 && cfg.floorElevM > 0.005 ? { baseElevM: cfg.floorElevM } : {}),
          ...(invalidChain
            ? {
                invalid: true,
                invalidReason:
                  locale === 'fa' ? 'فقط روی دیوار زیرین یا کف/سقف!' : 'Need wall or floor below!',
              }
            : {}),
        };
        eraseHoverRef.current = null;
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
      } else if (cfg.tool === 'wall') {
        const wp = WALL_PRESETS.find((p) => p.material === cfg.wallMaterial) ?? WALL_PRESETS[0];
        const mag = snapToWallAnchor(
          mapRef.current.walls,
          clamped.x,
          clamped.y,
          28,
          22,
          cfg.buildLevel,
          cfg.buildLevel >= 1,
        );
        const hx = mag.snapped ? mag.x : snapWithCfg(clamped.x, cfg);
        const hy = mag.snapped ? mag.y : snapWithCfg(clamped.y, cfg);
        const invalidStart =
          cfg.buildLevel >= 1 &&
          !isUpperLevelWallPointSupported(mapRef.current, hx, hy, cfg.buildLevel, 26);
        builderPreviewRef.current = {
          kind: 'wall',
          x1: hx,
          y1: hy,
          x2: hx,
          y2: hy,
          thickness: wp.thickness,
          material: wp.material,
          color: cfg.wallColor || undefined,
          heightM: cfg.wallHeightM,
          level: cfg.buildLevel,
          ...(cfg.buildLevel === 0 && cfg.floorElevM > 0.005 ? { baseElevM: cfg.floorElevM } : {}),
          ...(invalidStart
            ? {
                invalid: true,
                invalidReason:
                  locale === 'fa' ? 'فقط روی دیوار زیرین یا کف/سقف!' : 'Need wall or floor below!',
              }
            : {}),
        };
        eraseHoverRef.current = null;
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
      } else if (cfg.tool === 'furniture' && cfg.furnitureKind === 'wall_window') {
        eraseHoverRef.current = null;
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
        const hit = pickWallFaceAt(e.clientX, e.clientY, w);
        const walls = mapRef.current.walls;
        const wi = hit ? walls.findIndex((x) => x.id === hit.wallId) : -1;
        const wl = wi >= 0 ? walls[wi] : undefined;
        if (hit && wl && isWallWindowTarget(wl)) {
          const { joins } = computeWallCornerJoins(walls);
          const join = joins[wi];
          const rawLen = Math.hypot(wl.x2 - wl.x1, wl.y2 - wl.y1);
          const ppm = getMapPxPerMeter(mapRef.current);
          const sCenter = Math.max(
            0,
            Math.min(rawLen, hit.u * hit.effLenPx - (join?.extStartPx ?? 0)),
          );
          const gw = Math.min(rawLen, Math.max(16, Math.round(1.6 * ppm)));
          const s1 = Math.max(0, Math.min(rawLen - gw, sCenter - gw / 2));
          const midS = s1 + gw / 2;
          const wallH = wl.heightM ?? 2.92;
          const sillM = Number(Math.max(0.12, Math.min(wallH - 0.45, cfg.windowSillM)).toFixed(2));
          const winH = Number(
            Math.max(0.3, Math.min(wallH - sillM - 0.12, cfg.windowHeightM)).toFixed(2),
          );
          const ux = (wl.x2 - wl.x1) / Math.max(1, rawLen);
          const uy = (wl.y2 - wl.y1) / Math.max(1, rawLen);
          builderPreviewRef.current = {
            kind: 'furniture',
            item: {
              id: '__ghost__',
              kind: 'wall_window',
              x: wl.x1 + ux * midS - gw / 2,
              y: wl.y1 + uy * midS - wl.thickness / 2,
              w: gw,
              h: wl.thickness,
              rotation: Math.atan2(uy, ux),
              color: cfg.windowFrameColor || '#F3EFE7',
              accent: '#8BBAC7',
              solid: false,
              heightM: winH,
              mountY: sillM,
              ...(wl.level === 1 || wl.level === 2 ? { level: wl.level } : {}),
            },
          };
          const lbl =
            localeRef.current === 'fa'
              ? '🪟 روی دیوار کلیک کن و بکش (افقی: عرض · مورب: عرض و ارتفاع)'
              : '🪟 Click & drag on wall (horizontal: width · diagonal: width × height)';
          setRoomActionHint((prev) => (prev?.label === lbl ? prev : { label: lbl, tone: 'emerald' }));
        } else {
          builderPreviewRef.current = { kind: 'none' };
          const lbl =
            localeRef.current === 'fa'
              ? '🪟 پنجره فقط روی دیوار قابل نصب است — ماوس را روی دیوار ببرید'
              : '🪟 Wall-only window — move cursor onto a solid or brick wall';
          setRoomActionHint((prev) => (prev?.label === lbl ? prev : { label: lbl, tone: 'orange' }));
        }
      } else if (
        cfg.tool === 'furniture' &&
        (cfg.furnitureKind === 'wall_flag' ||
          cfg.furnitureKind === 'photo_frame' ||
          cfg.furnitureKind === 'wall_speaker')
      ) {
        eraseHoverRef.current = null;
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
        const hit = pickWallFaceAt(e.clientX, e.clientY, w);
        const wl = hit ? mapRef.current.walls.find((x) => x.id === hit.wallId) : undefined;
        let ghostItem = buildFurnitureFromCursor(clamped.x, clamped.y, cfg);
        if (hit && wl) {
          const dx = wl.x2 - wl.x1;
          const dy = wl.y2 - wl.y1;
          const len = Math.max(1, Math.hypot(dx, dy));
          const ux = dx / len;
          const uy = dy / len;
          const frontNx = -uy;
          const frontNy = ux;
          const sideSign = hit.side === 'back' ? -1 : 1;
          const margin = Math.min(ghostItem.w / 2, len * 0.48);
          const centerS = Math.max(margin, Math.min(len - margin, hit.u * len));
          const offset = wl.thickness / 2 + ghostItem.h / 2 + 0.25;
          const snapCx = wl.x1 + ux * centerS + frontNx * sideSign * offset;
          const snapCy = wl.y1 + uy * centerS + frontNy * sideSign * offset;
          const rot = hit.side === 'front' ? Math.atan2(uy, ux) : Math.atan2(-uy, -ux);
          const renderPpm = Math.min(getMapPxPerMeter(mapRef.current), 50);
          const itemHm =
            cfg.furnitureKind === 'photo_frame'
              ? ghostItem.heightM ?? cfg.photoHeightM
              : cfg.furnitureKind === 'wall_speaker'
                ? ghostItem.heightM ?? 0.44
                : Math.max(1.35, ghostItem.w / renderPpm) / 1.75;
          const wallHm = wl.heightM ?? 2.92;
          const defaultCenterY =
            cfg.furnitureKind === 'photo_frame'
              ? 1.62
              : cfg.furnitureKind === 'wall_speaker'
                ? 2.52
                : 1.92;
          const clickY = typeof hit.v === 'number' ? hit.v * wallHm : defaultCenterY;
          const minMountY =
            cfg.furnitureKind === 'photo_frame'
              ? 0.15
              : cfg.furnitureKind === 'wall_speaker'
                ? 0.45
                : 0.25;
          const mountY = Number(
            Math.max(
              minMountY,
              Math.min(Math.max(minMountY, wallHm - itemHm - 0.06), clickY - itemHm / 2),
            ).toFixed(2),
          );
          ghostItem = {
            ...ghostItem,
            x: Number((snapCx - ghostItem.w / 2).toFixed(1)),
            y: Number((snapCy - ghostItem.h / 2).toFixed(1)),
            rotation: rot,
            mountY,
            level: wl.level,
          };
        }
        builderPreviewRef.current = { kind: 'furniture', item: ghostItem };
        if (cfg.furnitureKind === 'photo_frame') {
          const dimTxt = `${cfg.photoWidthM.toFixed(2)}×${cfg.photoHeightM.toFixed(2)}m`;
          const lbl =
            hit && wl
              ? locale === 'fa'
                ? cfg.photoImageUrl
                  ? `🖼️ کلیک کن تا قاب عکس (${dimTxt}) روی دیوار نصب شود`
                  : `🖼️ کلیک برای نصب قاب (${dimTxt}) — عکس را از پنل انتخاب کن`
                : cfg.photoImageUrl
                  ? `🖼️ Click to hang photo frame (${dimTxt})`
                  : `🖼️ Click to hang frame (${dimTxt}) — pick a photo in panel`
              : locale === 'fa'
                ? '🖼️ ماوس را روی هر دیواری ببر و کلیک کن'
                : '🖼️ Hover any wall face and click to hang photo';
          const tone: 'emerald' | 'orange' = hit && wl ? 'emerald' : 'orange';
          setRoomActionHint((prev) =>
            prev?.label === lbl && prev?.tone === tone ? prev : { label: lbl, tone },
          );
        } else if (cfg.furnitureKind === 'wall_speaker') {
          const myTxt = typeof ghostItem.mountY === 'number' ? `${ghostItem.mountY.toFixed(1)}m` : '2.3m';
          const lbl =
            hit && wl
              ? locale === 'fa'
                ? `🔊 کلیک کن تا بلندگوی دیواری در ارتفاع ${myTxt} نصب شود`
                : `🔊 Click to mount wall speaker at ${myTxt}`
              : locale === 'fa'
                ? '🔊 ماوس را روی هر دیواری (حیاط، راهرو یا کلاس) ببر و کلیک کن'
                : '🔊 Hover any wall face and click to mount wall speaker';
          const tone: 'emerald' | 'orange' = hit && wl ? 'emerald' : 'orange';
          setRoomActionHint((prev) =>
            prev?.label === lbl && prev?.tone === tone ? prev : { label: lbl, tone },
          );
        } else {
          setRoomActionHint((prev) => (prev === null ? prev : null));
        }
      } else if (cfg.tool === 'furniture' && cfg.furnitureKind === 'free_whiteboard') {
        eraseHoverRef.current = null;
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
        const hit = pickWallFaceAt(e.clientX, e.clientY, w);
        const walls = mapRef.current.walls;
        const wi = hit ? walls.findIndex((x) => x.id === hit.wallId) : -1;
        const wl = wi >= 0 ? walls[wi] : undefined;
        const preset =
          FURNITURE_CATALOG.find((p) => p.kind === 'free_whiteboard') ?? FURNITURE_CATALOG[0];
        if (hit && wl) {
          const { joins } = computeWallCornerJoins(walls);
          const ppm = getMapPxPerMeter(mapRef.current);
          const halfU = Math.min(0.45, (1.1 * ppm) / Math.max(16, hit.effLenPx));
          builderPreviewRef.current = {
            kind: 'furniture',
            item: computeWallMountedBoardItem({
              id: '__ghost__',
              wall: wl,
              join: joins[wi],
              side: hit.side,
              u1: Math.max(0, hit.u - halfU),
              u2: Math.min(1, hit.u + halfU),
              heightM: cfg.boardHeightM,
              mountY: cfg.boardMountY,
              color: cfg.color || preset.defaultColor,
              accent: preset.defaultAccent,
              level: wl.level,
            }),
          };
          const lbl =
            localeRef.current === 'fa'
              ? '⬜ روی دیوار کلیک کن و بکش تا ابعاد وایت‌برد را تعیین کنی'
              : '⬜ Click & drag on wall to draw exact whiteboard size';
          setRoomActionHint((prev) => (prev?.label === lbl ? prev : { label: lbl, tone: 'emerald' }));
        } else {
          const ghostItem = buildFurnitureFromCursor(clamped.x, clamped.y, cfg);
          builderPreviewRef.current = { kind: 'furniture', item: ghostItem };
          setRoomActionHint((prev) => (prev === null ? prev : null));
        }
      } else if (cfg.tool === 'furniture') {
        const baseGhost = buildFurnitureFromCursor(clamped.x, clamped.y, cfg);
        const autoBalconySpan =
          baseGhost.kind === 'brick_balcony' && cfg.buildLevel >= 1
            ? findBalconyPillarSpanAt(mapRef.current, clamped.x, clamped.y, cfg.buildLevel)
            : null;
        const ghostItem: FurnitureItem = autoBalconySpan
          ? {
              ...baseGhost,
              x: autoBalconySpan.x,
              y: autoBalconySpan.y,
              w: autoBalconySpan.w,
              h: autoBalconySpan.h,
              rotation: autoBalconySpan.rotation,
            }
          : baseGhost;
        const invalidItem =
          cfg.buildLevel >= 1 && !isUpperLevelItemSupported(mapRef.current, ghostItem, cfg.buildLevel);
        builderPreviewRef.current = {
          kind: 'furniture',
          item: ghostItem,
          autoSeats: !invalidItem && cfg.autoSeats ? buildAutoSeatsForFurniture(ghostItem) : undefined,
          ...(invalidItem
            ? {
                invalid: true,
                invalidReason:
                  locale === 'fa' ? 'فقط روی کف یا دیوار معتبر!' : 'Cannot float in air!',
              }
            : {}),
        };
        eraseHoverRef.current = null;
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
        if (autoBalconySpan) {
          const lbl =
            locale === 'fa'
              ? '🧱 قفل شد روی دیوار و ۲ ستون! کلیک کن برای نصب دقیق (یا بکش برای سایز دلخواه)'
              : '🧱 Snapped to wall & 2 pillars! Click to place flush (or drag for custom size)';
          setRoomActionHint((prev) => (prev?.label === lbl ? prev : { label: lbl, tone: 'emerald' }));
        } else {
          setRoomActionHint((prev) => (prev === null ? prev : null));
        }
      } else if (cfg.tool === 'seat') {
        const seatX = snapWithCfg(clamped.x, cfg);
        const seatY = snapWithCfg(clamped.y, cfg);
        const invalidSeat =
          cfg.buildLevel >= 1 && !isUpperLevelPointSupported(mapRef.current, seatX, seatY, cfg.buildLevel);
        builderPreviewRef.current = {
          kind: 'seat',
          seat: {
            id: '__ghost__',
            x: seatX,
            y: seatY,
            facing: cfg.rotationRad,
            color: cfg.color,
            style: cfg.seatStyle,
            ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
          },
          ...(invalidSeat
            ? {
                invalid: true,
                invalidReason: locale === 'fa' ? 'فقط روی کف/سقف!' : 'Need floor below!',
              }
            : {}),
        };
        eraseHoverRef.current = null;
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
      } else if (cfg.tool === 'plaster') {
        eraseHoverRef.current = null;
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
        const hit = pickWallFaceAt(e.clientX, e.clientY, w);
        if (hit) {
          const { v1, v2 } =
            cfg.plasterBand === 'custom'
              ? { v1: 0, v2: 1 }
              : resolvePlasterBandV(cfg.plasterBand, hit.v, hit.v);
          builderPreviewRef.current = {
            kind: 'plaster',
            wallId: hit.wallId,
            side: hit.side,
            u1: 0,
            u2: 1,
            v1,
            v2,
            color: cfg.plasterColor,
            mode: cfg.plasterMode,
            isHover: true,
            cursorU: hit.u,
          };
          const sideLbl =
            hit.side === 'front'
              ? tRef.current.builder.plasterSideFront
              : tRef.current.builder.plasterSideBack;
          const actionLbl =
            cfg.plasterMode === 'scrape'
              ? tRef.current.builder.plasterModeScrape
              : tRef.current.builder.plasterModeApply;
          const label = `${actionLbl} · ${sideLbl}`;
          setRoomActionHint((prev) =>
            prev?.label === label
              ? prev
              : { label, tone: cfg.plasterMode === 'scrape' ? 'orange' : 'emerald' },
          );
        } else {
          builderPreviewRef.current = { kind: 'none' };
          setRoomActionHint((prev) => (prev === null ? prev : null));
        }
      } else if (cfg.tool === 'erase') {
        builderPreviewRef.current = { kind: 'none' };
        const hit = pickElementAt(e.clientX, e.clientY, w, cfg.eraseFilter);
        eraseHoverRef.current = hit;
        const lbl = describeHitTarget(mapRef.current, hit, localeRef.current);
        setEraseHoverLabel((prev) => (prev === lbl ? prev : lbl));
      } else if (cfg.tool === 'select' || cfg.tool === 'room') {
        builderPreviewRef.current = { kind: 'none' };
        eraseHoverRef.current = null;
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
        const resInfo = resolveResizableBounds(mapRef.current, selectedTargetRef.current);
        const canvas = canvasRef.current;
        const corner: RectCorner | null = resInfo
          ? is3DRef.current && world3dRef.current && canvas
            ? world3dRef.current.pickRoomCornerAtScreen(e.clientX, e.clientY, canvas.getBoundingClientRect())
            : hitTestRoomCorner2D(
                resInfo.rect,
                w.x,
                w.y,
                26 / Math.max(0.35, cameraRef.current.zoom),
              )
          : null;
        hoveredCornerRef.current = corner;
        if (corner && resInfo) {
          const nextCur: 'nwse-resize' | 'nesw-resize' =
            is3DRef.current && world3dRef.current && canvas
              ? world3dRef.current.getCornerResizeCursor(corner, canvas.getBoundingClientRect())
              : corner === 'nw' || corner === 'se'
                ? 'nwse-resize'
                : 'nesw-resize';
          setCornerCursor((prev) => (prev === nextCur ? prev : nextCur));
          const lbl = `⤢ ${tRef.current.builder.roomCornerHover}`;
          setRoomActionHint((prev) =>
            prev && prev.label === lbl && prev.tone === 'orange' ? prev : { label: lbl, tone: 'orange' },
          );
        } else {
          setCornerCursor((prev) => (prev === null ? prev : null));
          setRoomActionHint((prev) => (prev === null ? prev : null));
        }
      } else {
        builderPreviewRef.current = { kind: 'none' };
        eraseHoverRef.current = null;
        hoveredCornerRef.current = null;
        setCornerCursor((prev) => (prev === null ? prev : null));
        setRoomActionHint((prev) => (prev === null ? prev : null));
        setEraseHoverLabel((prev) => (prev === null ? prev : null));
      }
      return;
    }

    builderPreviewRef.current = { kind: 'none' };
    eraseHoverRef.current = null;

    let found: string | null = null;
    for (const p of peersRef.current.values()) {
      if (Math.hypot(p.renderX - w.x, p.renderY - w.y) < 32) {
        found = p.id;
        break;
      }
    }
    if (!found && demoEnabledRef.current) {
      for (const ds of mapRef.current.demoSources) {
        if (ds.isPerson && Math.hypot(ds.x - w.x, ds.y - w.y) < 32) {
          found = ds.id;
          break;
        }
      }
    }
    hoveredPeerRef.current = found;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (d.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors when pointer capture already ended
    }
    // If the user paused their hand before releasing, stop cleanly without unwanted coast drift
    if (performance.now() - lookRef.current.lastAt > 65) {
      lookRef.current.velYaw = 0;
      lookRef.current.velPitch = 0;
    } else {
      lookRef.current.velYaw *= 0.52;
      lookRef.current.velPitch *= 0.35;
    }
    const mode = d.mode;
    const wasMoved = d.moved;
    const movedItem = d.moveRecordedUndo;
    const moveTarget = d.moveTarget;
    const movePending = Boolean(d.movePending);
    const moveFinalX = d.moveLastSnapX;
    const moveFinalY = d.moveLastSnapY;
    const moveOrigX = d.moveOrigX;
    const moveOrigY = d.moveOrigY;
    const moveOrigX2 = d.moveOrigX2;
    const moveOrigY2 = d.moveOrigY2;
    const resizeSnapshot = d.resizeSnapshot;
    const resizeLastRect = d.resizeLastRect;
    d.active = false;
    d.moved = false;
    d.pointerId = -1;
    d.moveTarget = null;
    d.moveRecordedUndo = false;
    d.movePending = false;
    d.moveLastSnapX = undefined;
    d.moveLastSnapY = undefined;
    d.resizeCorner = undefined;
    d.resizeLastCommitMs = undefined;
    d.resizeSnapshot = undefined;
    d.resizeLastRect = undefined;

    if (mode === 'build_resize_room') {
      activeResizeCornerRef.current = null;
      resizeOpenHighlightsRef.current = [];
      setCornerCursor(null);
      setRoomActionHint(null);
      if (resizeSnapshot && resizeLastRect && (movedItem || is3DRef.current)) {
        const finalRes = computeResizedRoomFromSnapshot(resizeSnapshot, resizeLastRect);
        const isRoomSnap = resizeSnapshot.kind === 'room';
        mutateMap(
          (draft) => {
            if (isRoomSnap) {
              draft.walls = [...finalRes.foreignWalls, ...finalRes.roomWalls];
              draft.furniture = finalRes.furniture;
            } else if (resizeSnapshot.furnitureId) {
              draft.furniture = finalRes.furniture;
            }
            if (finalRes.floor && resizeSnapshot.floorIndex >= 1 && draft.floors[resizeSnapshot.floorIndex]) {
              draft.floors[resizeSnapshot.floorIndex] = finalRes.floor;
            }
            if (finalRes.zone && resizeSnapshot.zoneId) {
              const zi = draft.zones.findIndex((z) => z.id === resizeSnapshot.zoneId);
              if (zi >= 0) draft.zones[zi] = finalRes.zone;
            }
          },
          { recordUndo: !movedItem, broadcast: 'none' },
        );
        let openedCount = 0;
        let fallbackFloorIdx = -1;
        if (resizeSnapshot.kind === 'room' && builderCfgRef.current.roomAutoMerge) {
          const res = computeResizedRoomFromSnapshot(resizeSnapshot, resizeLastRect);
          const merged = mergeRoomWalls({
            existingWalls: res.foreignWalls,
            existingFloors: mapRef.current.floors,
            existingFurniture: res.furniture,
            newRoomRect: resizeLastRect,
            newRoomWalls: res.roomWalls,
            ignoreFloorIndex: resizeSnapshot.floorIndex,
            ignoreCollinearWallIds: resizeSnapshot.preExistingTouchedWallIds,
          });
          if (merged.openedCount > 0 || merged.newRoomWalls.length !== res.roomWalls.length) {
            openedCount = merged.openedCount;
            mutateMap(
              (draft) => {
                draft.walls = [...merged.existingWalls, ...merged.newRoomWalls];
                draft.furniture = merged.existingFurniture;
                const curSel = selectedTargetRef.current;
                if (curSel?.kind === 'wall' && !draft.walls.some((w) => w.id === curSel.id)) {
                  fallbackFloorIdx = resizeSnapshot.floorIndex;
                }
              },
              { recordUndo: false, broadcast: 'immediate' },
            );
          } else {
            broadcastMapPatch(mapRef.current, true);
          }
        } else {
          broadcastMapPatch(mapRef.current, true);
        }
        if (fallbackFloorIdx >= 1) {
          setSelectedTarget({ kind: 'floor', index: fallbackFloorIdx });
        }
        if (openedCount > 0) {
          pushToast(tRef.current.builder.wallOpenedToast(openedCount));
        }
      }
      return;
    }

    if (mode === 'build_erase') {
      if (movedItem) {
        broadcastMapPatch(mapRef.current, true);
      }
      return;
    }

    if (mode === 'build_plaster') {
      const pv = builderPreviewRef.current;
      builderPreviewRef.current = { kind: 'none' };
      setRoomActionHint(null);
      const wallId = d.plasterWallId;
      const side = d.plasterSide;
      const effLenPx = d.plasterEffLenPx ?? 200;
      d.plasterWallId = undefined;
      d.plasterSide = undefined;
      d.plasterStartU = undefined;
      d.plasterStartV = undefined;
      d.plasterEffLenPx = undefined;
      if (wallId && side && pv.kind === 'plaster') {
        const cfg = builderCfgRef.current;
        const draggedPx = Math.abs(pv.u2 - pv.u1) * effLenPx;
        const isQuickClick = !d.moved || draggedPx < 10;
        const finalU1 = isQuickClick ? 0 : Math.min(pv.u1, pv.u2);
        const finalU2 = isQuickClick ? 1 : Math.max(pv.u1, pv.u2);
        const bandV =
          isQuickClick && cfg.plasterBand === 'custom'
            ? { v1: 0, v2: 1 }
            : { v1: Math.min(pv.v1, pv.v2), v2: Math.max(pv.v1, pv.v2) };
        if (finalU2 - finalU1 >= 0.01) {
          let changed = false;
          mutateMap((draft) => {
            const target = draft.walls.find((x) => x.id === wallId);
            if (!target) return;
            const prevJson = JSON.stringify(target.plasters ?? []);
            if (cfg.plasterMode === 'scrape') {
              target.plasters = removeWallPlaster(
                target.plasters,
                side,
                finalU1,
                finalU2,
                bandV.v1,
                bandV.v2,
              );
            } else {
              target.plasters = applyWallPlaster(target.plasters, {
                side,
                u1: finalU1,
                u2: finalU2,
                v1: bandV.v1,
                v2: bandV.v2,
                color: cfg.plasterColor,
                ...(cfg.plasterFinish === 'brick' ? { finish: 'brick' as const } : {}),
              });
            }
            changed = JSON.stringify(target.plasters ?? []) !== prevJson;
          });
          if (changed) {
            pushToast(
              cfg.plasterMode === 'scrape'
                ? tRef.current.builder.plasterScrapedToast
                : tRef.current.builder.plasterAppliedToast,
            );
          }
        }
      }
      return;
    }

    if (mode === 'build_wall') {
      const pv = builderPreviewRef.current;
      builderPreviewRef.current = { kind: 'none' };
      if (pv.kind === 'wall' && Math.hypot(pv.x2 - pv.x1, pv.y2 - pv.y1) >= 24) {
        const wp = WALL_PRESETS.find((p) => p.material === pv.material) ?? WALL_PRESETS[0];
        const cfg = builderCfgRef.current;
        if (
          cfg.buildLevel >= 1 &&
          !isUpperLevelWallSupported(mapRef.current, pv.x1, pv.y1, pv.x2, pv.y2, cfg.buildLevel)
        ) {
          pushToast(
            locale === 'fa'
              ? '⛔ در طبقات بالا فقط روی دیوارهای زیرین یا کف/سقف می‌توان دیوار کشید!'
              : '⛔ Upper-story walls must rest on lower walls/pillars or an existing floor slab!',
          );
          return;
        }
        const isWin = pv.material === 'glass' && cfg.wallFramedWindow;
        mutateMap((draft) => {
          draft.walls.push({
            id: makeId(isWin ? 'win_u' : 'wall'),
            x1: pv.x1,
            y1: pv.y1,
            x2: pv.x2,
            y2: pv.y2,
            thickness: wp.thickness,
            material: wp.material,
            ...(cfg.wallColor ? { color: cfg.wallColor } : {}),
            heightM: cfg.wallHeightM,
            ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
            ...(cfg.buildLevel === 0 && cfg.floorElevM > 0.005
              ? { baseElevM: Number(cfg.floorElevM.toFixed(2)) }
              : {}),
            occlusionHz: wp.occlusionHz,
            attenuation: wp.attenuation,
          });
        });
        if (cfg.wallChain) {
          wallChainAnchorRef.current = { x: pv.x2, y: pv.y2 };
        }
      }
      return;
    }

    if (mode === 'build_wall_window') {
      builderPreviewRef.current = { kind: 'none' };
      setRoomActionHint(null);
      const wallId = d.plasterWallId;
      const s1 = d.winSpanS1;
      const s2 = d.winSpanS2;
      const sillM = d.winDragSillM;
      const winH = d.winDragHeightM;
      d.plasterWallId = undefined;
      d.plasterSide = undefined;
      d.plasterStartU = undefined;
      d.plasterStartV = undefined;
      d.plasterEffLenPx = undefined;
      d.winSpanS1 = undefined;
      d.winSpanS2 = undefined;
      d.winDragSillM = undefined;
      d.winDragHeightM = undefined;
      if (wallId && typeof s1 === 'number' && typeof s2 === 'number') {
        const cfg = builderCfgRef.current;
        const ppm = getMapPxPerMeter(mapRef.current);
        let createdWin: WallSegment | null = null;
        mutateMap((draft) => {
          const res = insertFreeWallWindow(draft.walls, wallId, s1, s2, {
            winSillM: sillM ?? cfg.windowSillM,
            winHeightM: winH ?? cfg.windowHeightM,
            winFrameColor: cfg.windowFrameColor || '#F3EFE7',
            minWidthPx: Math.max(14, Math.round(0.35 * ppm)),
          });
          if (res.ok && res.windowWall) {
            draft.walls = res.walls;
            createdWin = res.windowWall;
          }
        });
        if (createdWin) {
          const cw = createdWin as WallSegment;
          setSelectedTarget({ kind: 'wall', id: cw.id });
          const wM = (Math.hypot(cw.x2 - cw.x1, cw.y2 - cw.y1) / ppm).toFixed(2);
          const hM = (cw.winHeightM ?? cfg.windowHeightM).toFixed(2);
          pushToast(
            locale === 'fa'
              ? `🪟 پنجره روی دیوار ساخته شد (${wM} × ${hM}m)`
              : `🪟 Wall window installed (${wM} × ${hM}m)`,
          );
        }
      }
      return;
    }

    if (mode === 'build_board') {
      const pv = builderPreviewRef.current;
      builderPreviewRef.current = { kind: 'none' };
      setRoomActionHint(null);
      d.plasterWallId = undefined;
      d.plasterSide = undefined;
      d.plasterStartU = undefined;
      d.plasterStartV = undefined;
      d.plasterEffLenPx = undefined;
      const cfg = builderCfgRef.current;
      const ppm = getMapPxPerMeter(mapRef.current);
      if (pv.kind === 'furniture' && pv.item.kind === 'free_whiteboard') {
        const placed: FurnitureItem = {
          ...pv.item,
          id: makeId('item'),
          w: Math.max(14, pv.item.w),
          h: 6,
          heightM: pv.item.heightM ?? cfg.boardHeightM,
          mountY: pv.item.mountY ?? cfg.boardMountY,
        };
        mutateMap((draft) => {
          draft.furniture.push(placed);
        });
        setSelectedTarget({ kind: 'furniture', id: placed.id });
        pushToast(
          locale === 'fa'
            ? `⬜ وایت‌برد اضافه شد (${(placed.w / ppm).toFixed(2)} × ${(placed.heightM ?? 1.2).toFixed(2)}m)`
            : `⬜ Whiteboard added (${(placed.w / ppm).toFixed(2)} × ${(placed.heightM ?? 1.2).toFixed(2)}m)`,
        );
      }
      return;
    }

    if (mode === 'build_dais') {
      const pv = builderPreviewRef.current;
      builderPreviewRef.current = { kind: 'none' };
      setRoomActionHint(null);
      const cfg = builderCfgRef.current;
      const kind =
        cfg.furnitureKind === 'brick_balcony'
          ? 'brick_balcony'
          : cfg.furnitureKind === 'roof_slab'
            ? 'roof_slab'
            : cfg.furnitureKind === 'free_stage'
              ? 'free_stage'
              : 'stone_dais';
      const preset =
        FURNITURE_CATALOG.find((p) => p.kind === kind) ?? FURNITURE_CATALOG[0];
      const stageH =
        kind === 'brick_balcony'
          ? Number(Math.max(0.35, Math.min(2.2, cfg.balconyHeightM)).toFixed(2))
          : Number(
              Math.max(
                0.08,
                Math.min(2.0, kind === 'free_stage' ? cfg.stageHeightM : cfg.daisHeightM),
              ).toFixed(2),
            );
      const minSide = kind === 'roof_slab' ? 56 : kind === 'brick_balcony' ? 40 : 28;
      const useDragged =
        pv.kind === 'furniture' &&
        pv.item.kind === kind &&
        wasMoved &&
        (pv.item.w >= minSide + 8 || pv.item.h >= minSide + 8);
      const clickPillarSpan =
        !useDragged && kind === 'brick_balcony' && cfg.buildLevel >= 1
          ? findBalconyPillarSpanAt(
              mapRef.current,
              dragRef.current.worldStartX,
              dragRef.current.worldStartY,
              cfg.buildLevel,
            )
          : null;
      const placed: FurnitureItem = useDragged
        ? {
            ...pv.item,
            id: makeId('item'),
            w: Math.max(minSide, pv.item.w),
            h: Math.max(minSide, pv.item.h),
            ...(kind === 'roof_slab' ? {} : { heightM: stageH }),
          }
        : clickPillarSpan
          ? {
              id: makeId('item'),
              kind,
              x: clickPillarSpan.x,
              y: clickPillarSpan.y,
              w: clickPillarSpan.w,
              h: clickPillarSpan.h,
              rotation: clickPillarSpan.rotation,
              color: cfg.color || preset.defaultColor,
              accent: cfg.balconyFloorColor || preset.defaultAccent,
              heightM: stageH,
              solid: false,
              ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
            }
          : {
              id: makeId('item'),
              kind,
              x: Math.round(dragRef.current.worldStartX - preset.w / 2),
              y: Math.round(dragRef.current.worldStartY - preset.h / 2),
              w: preset.w,
              h: preset.h,
              rotation: kind === 'roof_slab' ? 0 : cfg.rotationRad,
              color: cfg.color || preset.defaultColor,
              accent:
                kind === 'brick_balcony'
                  ? cfg.balconyFloorColor || preset.defaultAccent
                  : preset.defaultAccent,
              ...(kind === 'roof_slab' ? {} : { heightM: stageH }),
              solid: false,
              ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
            };
      if (cfg.buildLevel >= 1 && !isUpperLevelItemSupported(mapRef.current, placed, cfg.buildLevel)) {
        pushToast(
          locale === 'fa'
            ? kind === 'roof_slab'
              ? '⛔ سقف در طبقات بالا باید روی دیوارها یا ستون‌های طبقه زیرین قرار بگیرد!'
              : '⛔ در طبقات بالا سن فقط روی کف یا سقف موجود قابل نصب است!'
            : '⛔ Must rest on lower walls or an existing floor slab!',
        );
        return;
      }
      mutateMap((draft) => {
        draft.furniture.unshift(placed);
      });
      setSelectedTarget({ kind: 'furniture', id: placed.id });
      const ppm = getMapPxPerMeter(mapRef.current);
      const stCount = Math.max(1, Math.round(stageH / 0.15));
      pushToast(
        kind === 'brick_balcony'
          ? locale === 'fa'
            ? `🧱 بالکن آجری اضافه شد (${(placed.w / ppm).toFixed(1)} × ${(placed.h / ppm).toFixed(1)}m · برای تغییر ابعاد ۴ گوشه را بکشید)`
            : `🧱 Brick balcony added (${(placed.w / ppm).toFixed(1)} × ${(placed.h / ppm).toFixed(1)}m · drag 4 corners to resize)`
          : kind === 'roof_slab'
            ? locale === 'fa'
              ? `🏠 سقف کلاس اضافه شد (${(placed.w / ppm).toFixed(1)} × ${(placed.h / ppm).toFixed(1)}m · از طبقه بالا می‌توانید رویش کف بکشید)`
              : `🏠 Roof slab added (${(placed.w / ppm).toFixed(1)} × ${(placed.h / ppm).toFixed(1)}m)`
            : locale === 'fa'
              ? `${kind === 'free_stage' ? '🎭 سن آزاد' : '🪨 نیم‌سن سنگی'} اضافه شد (${(placed.w / ppm).toFixed(1)} × ${(placed.h / ppm).toFixed(1)}m · +${Math.round(stageH * 100)}cm · ${stCount} پله)`
              : `${kind === 'free_stage' ? '🎭 Free stage' : '🪨 Stone dais'} added (${(placed.w / ppm).toFixed(1)} × ${(placed.h / ppm).toFixed(1)}m · +${Math.round(stageH * 100)}cm)`,
      );
      return;
    }

    if (mode === 'build_rect') {
      const pv = builderPreviewRef.current;
      builderPreviewRef.current = { kind: 'none' };
      setRoomActionHint(null);
      if (pv.kind === 'room' && pv.w >= 96 && pv.h >= 96) {
        const cfg = builderCfgRef.current;
        if (
          cfg.buildLevel >= 1 &&
          !isUpperLevelRoomSupported(mapRef.current, pv.x, pv.y, pv.w, pv.h, cfg.buildLevel)
        ) {
          pushToast(
            locale === 'fa'
              ? '⛔ در طبقات بالا اتاق فقط روی دیوارهای زیرین یا کف/سقف موجود قابل ساخت است!'
              : '⛔ Upper-story rooms must align with lower walls or rest on an existing slab!',
          );
          return;
        }
        const resolvedRoomElev =
          cfg.floorElevM > 0.005
            ? cfg.floorElevM
            : cfg.buildLevel >= 1
              ? getStoryFloorElevOffset(mapRef.current, cfg.buildLevel)
              : 0;
        const built = buildRoomElements({
          x: pv.x,
          y: pv.y,
          w: pv.w,
          h: pv.h,
          wallMaterial: cfg.wallMaterial,
          wallColor: cfg.wallColor || undefined,
          wallHeightM: cfg.wallHeightM,
          floorPresetIdx: cfg.floorPresetIdx,
          doorSide: cfg.roomDoorSide,
          withDoorFrame: cfg.roomWithDoorFrame,
          withWindows: cfg.roomWithWindows,
          withPrivateZone: cfg.roomWithPrivateZone,
          roomName: cfg.roomName,
          level: cfg.buildLevel,
          ...(resolvedRoomElev > 0.005 ? { elevM: resolvedRoomElev } : {}),
        });
        let openedCount = 0;
        let newFloorIdx = -1;
        mutateMap((draft) => {
          if (cfg.roomAutoMerge) {
            const merged = mergeRoomWalls({
              existingWalls: draft.walls,
              existingFloors: draft.floors,
              existingFurniture: draft.furniture,
              newRoomRect: {
                x: pv.x,
                y: pv.y,
                w: pv.w,
                h: pv.h,
                level: cfg.buildLevel,
              },
              newRoomWalls: built.walls,
              newRoomDoorway: built.doorway,
            });
            draft.walls = [...merged.existingWalls, ...merged.newRoomWalls];
            draft.furniture = merged.existingFurniture;
            if (built.doorway && merged.keepNewDoorway) draft.furniture.push(built.doorway);
            openedCount = merged.openedCount;
          } else {
            draft.walls.push(...built.walls);
            if (built.doorway) draft.furniture.push(built.doorway);
          }
          draft.floors.push(built.floor);
          newFloorIdx = draft.floors.length - 1;
          if (built.zone) draft.zones.push(built.zone);
        });
        // Auto-select the newly placed room so its 4 glowing corner handles are ready to drag!
        if (newFloorIdx >= 1) {
          setSelectedTarget({ kind: 'floor', index: newFloorIdx });
        }
        if (openedCount > 0) {
          pushToast(tRef.current.builder.wallOpenedToast(openedCount));
        }
        return;
      }
      if (pv.kind === 'rect' && pv.w >= 24 && pv.h >= 24) {
        const cfg = builderCfgRef.current;
        if (pv.mode === 'floor') {
          if (
            cfg.buildLevel >= 1 &&
            !isUpperLevelFloorSupported(mapRef.current, pv.x, pv.y, pv.w, pv.h, cfg.buildLevel)
          ) {
            pushToast(
              locale === 'fa'
                ? '⛔ در طبقات بالا کف/سقف باید روی دیوارها یا ستون‌های طبقه زیرین قرار بگیرد (نه روی هوا)!'
                : '⛔ Upper-story floors/slabs must rest on lower walls, pillars, or adjacent slabs!',
            );
            return;
          }
          const fp = FLOOR_PRESETS[cfg.floorPresetIdx] ?? FLOOR_PRESETS[0];
          const rawElev =
            fp.surface === 'water'
              ? 0
              : cfg.buildLevel >= 1
                ? (getStairTopElevOffsetForStory(mapRef.current, cfg.buildLevel) ??
                  (cfg.floorElevM > 0.005 ? cfg.floorElevM : 0))
                : cfg.floorElevM > 0.005
                  ? cfg.floorElevM
                  : !isOutdoorGroundSurface(fp.surface)
                    ? getFloorSlabBaseElevation(
                        mapRef.current,
                        pv.x + pv.w / 2,
                        pv.y + pv.h / 2,
                        0,
                        0,
                      )
                    : 0;
          const flElev =
            rawElev > 0.005 ? Number(Math.max(0, Math.min(2.0, rawElev)).toFixed(2)) : 0;
          let createdFloorIdx = -1;
          mutateMap((draft) => {
            draft.floors.push({
              id: makeId('fl'),
              x: pv.x,
              y: pv.y,
              w: pv.w,
              h: pv.h,
              surface: fp.surface,
              color: fp.color,
              accentColor: fp.accentColor,
              ...(cfg.buildLevel === 1 || cfg.buildLevel === 2 ? { level: cfg.buildLevel } : {}),
              ...(flElev > 0.005 ? { elevM: flElev } : {}),
            });
            createdFloorIdx = draft.floors.length - 1;
          });
          if (createdFloorIdx >= 1) {
            setSelectedTarget({ kind: 'floor', index: createdFloorIdx });
          }
        } else {
          if (
            cfg.buildLevel >= 1 &&
            !isUpperLevelZoneSupported(mapRef.current, pv.x, pv.y, pv.w, pv.h, cfg.buildLevel)
          ) {
            pushToast(
              locale === 'fa'
                ? '⛔ در طبقات بالا ناحیه/صحنه فقط روی کف یا سقف موجود قابل ساخت است!'
                : '⛔ Upper-story zones must sit on an existing floor or roof slab!',
            );
            return;
          }
          const zKind = pv.mode === 'stage' ? 'stage' : 'private';
          const styles = ZONE_STYLE_PRESETS[zKind];
          const st = styles[cfg.zoneStyleIdx % styles.length] ?? styles[0];
          const customLabel = cfg.zoneName.trim();
          const nameFa = customLabel || (zKind === 'stage' ? 'صحنه ارائه' : 'اتاق خصوصی');
          const nameEn = customLabel || (zKind === 'stage' ? 'Stage' : 'Private Room');
          mutateMap((draft) => {
            if (zKind === 'stage') {
              draft.floors.push({
                id: makeId('fl_stage'),
                x: pv.x,
                y: pv.y,
                w: pv.w,
                h: pv.h,
                surface: 'stage_wood',
                color: '#D5A97E',
                accentColor: '#BA8B5D',
                rounded: 16,
              });
            }
            draft.zones.push({
              id: makeId('zone'),
              nameFa,
              nameEn,
              kind: zKind,
              x: pv.x,
              y: pv.y,
              w: pv.w,
              h: pv.h,
              color: st.color,
              borderColor: st.borderColor,
              labelPos: { x: pv.x + pv.w / 2, y: pv.y + 26 },
              rounded: 14,
            });
          });
        }
      }
      return;
    }

    if (mode === 'build_move') {
      world3dRef.current?.clearLiveDragOffset();
      if (
        movePending &&
        moveTarget &&
        moveFinalX !== undefined &&
        moveFinalY !== undefined &&
        (moveFinalX !== moveOrigX || moveFinalY !== moveOrigY)
      ) {
        // Prevent dropping upper-story elements into mid-air!
        const cur = mapRef.current;
        let blockedUpperDrop = false;
        if (moveTarget.kind === 'furniture') {
          const f = cur.furniture.find((it) => it.id === moveTarget.id);
          const flvl: 0 | 1 | 2 = f?.level === 2 ? 2 : f?.level === 1 ? 1 : 0;
          if (f && flvl >= 1 && !isUpperLevelItemSupported(cur, { ...f, x: moveFinalX, y: moveFinalY }, flvl)) {
            blockedUpperDrop = true;
          }
        } else if (moveTarget.kind === 'seat') {
          const s = cur.seats.find((it) => it.id === moveTarget.id);
          const slvl: 0 | 1 | 2 = s?.level === 2 ? 2 : s?.level === 1 ? 1 : 0;
          if (s && slvl >= 1 && !isUpperLevelPointSupported(cur, moveFinalX, moveFinalY, slvl)) {
            blockedUpperDrop = true;
          }
        } else if (
          moveTarget.kind === 'wall' &&
          moveOrigX2 !== undefined &&
          moveOrigY2 !== undefined
        ) {
          const wl = cur.walls.find((it) => it.id === moveTarget.id);
          const wlvl: 0 | 1 | 2 = wl?.level === 2 ? 2 : wl?.level === 1 ? 1 : 0;
          if (wl && wlvl >= 1) {
            const shiftX = moveFinalX - moveOrigX;
            const shiftY = moveFinalY - moveOrigY;
            if (
              !isUpperLevelWallSupported(
                cur,
                moveFinalX,
                moveFinalY,
                Math.round(moveOrigX2 + shiftX),
                Math.round(moveOrigY2 + shiftY),
                wlvl,
              )
            ) {
              blockedUpperDrop = true;
            }
          }
        } else if (moveTarget.kind === 'floor' && moveTarget.index >= 1) {
          const fl = cur.floors[moveTarget.index];
          const flvl: 0 | 1 | 2 = fl?.level === 2 ? 2 : fl?.level === 1 ? 1 : 0;
          if (fl && flvl >= 1) {
            // Check against map WITHOUT this moving slab so it can't support itself in mid-air
            const withoutSelf: typeof cur = {
              ...cur,
              floors: cur.floors.filter((_, idx) => idx !== moveTarget.index),
            };
            if (!isUpperLevelFloorSupported(withoutSelf, moveFinalX, moveFinalY, fl.w, fl.h, flvl)) {
              blockedUpperDrop = true;
            }
          }
        }
        if (blockedUpperDrop) {
          pushToast(
            locale === 'fa'
              ? '⛔ در طبقات بالا نمی‌توانید این مورد را روی هوا رها کنید!'
              : '⛔ Cannot drop upper-story elements into mid-air!',
          );
          return;
        }
        mutateMap(
          (draft) => {
            if (moveTarget.kind === 'furniture') {
              const f = draft.furniture.find((it) => it.id === moveTarget.id);
              if (f) {
                f.x = moveFinalX;
                f.y = moveFinalY;
                if (f.kind === 'wall_flag' || f.kind === 'photo_frame' || f.kind === 'wall_speaker') {
                  const res = snapWallMountToWall(draft.walls, f, {
                    tolerance: 76,
                    allowWindowWalls: false,
                    faceGapPx: 0.25,
                  });
                  if (res.snapped) {
                    f.x = res.item.x;
                    f.y = res.item.y;
                    f.rotation = res.item.rotation;
                  }
                }
              }
            } else if (moveTarget.kind === 'seat') {
              const s = draft.seats.find((it) => it.id === moveTarget.id);
              if (s) {
                s.x = moveFinalX;
                s.y = moveFinalY;
              }
            } else if (
              moveTarget.kind === 'wall' &&
              moveOrigX2 !== undefined &&
              moveOrigY2 !== undefined
            ) {
              const wl = draft.walls.find((it) => it.id === moveTarget.id);
              if (wl) {
                const shiftX = moveFinalX - moveOrigX;
                const shiftY = moveFinalY - moveOrigY;
                wl.x1 = moveFinalX;
                wl.y1 = moveFinalY;
                wl.x2 = Math.round(moveOrigX2 + shiftX);
                wl.y2 = Math.round(moveOrigY2 + shiftY);
              }
            } else if (moveTarget.kind === 'zone') {
              const z = draft.zones.find((it) => it.id === moveTarget.id);
              if (z) {
                const shiftX = moveFinalX - z.x;
                const shiftY = moveFinalY - z.y;
                z.x = moveFinalX;
                z.y = moveFinalY;
                if (z.labelPos) {
                  z.labelPos = { x: z.labelPos.x + shiftX, y: z.labelPos.y + shiftY };
                }
              }
            } else if (moveTarget.kind === 'floor' && draft.floors[moveTarget.index]) {
              draft.floors[moveTarget.index].x = moveFinalX;
              draft.floors[moveTarget.index].y = moveFinalY;
            }
          },
          { recordUndo: true, broadcast: 'immediate' },
        );
      } else if (movedItem) {
        broadcastMapPatch(mapRef.current, true);
      }
      return;
    }

    if (buildModeRef.current || wasMoved || e.button !== 0 || e.detail >= 2) return;
    if (typeof document !== 'undefined' && document.pointerLockElement === e.currentTarget) return;

    // Direct click on any hinged door or drivable Pride car in normal 3D mode interacts immediately!
    if (is3DRef.current && world3dRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const picked = world3dRef.current.pickTargetAtScreen(e.clientX, e.clientY, rect, 'furniture');
      if (picked && picked.kind === 'furniture') {
        const pickedItem = mapRef.current.furniture.find((f) => f.id === picked.id);
        if (pickedItem && isDoorKind(pickedItem.kind)) {
          toggleDoorOpenRef.current(pickedItem.id, false);
          return;
        }
        if (pickedItem && isDrivableCarKind(pickedItem.kind)) {
          if (activeCarRef.current?.carId === pickedItem.id) {
            exitCarRef.current();
          } else if (!activeCarRef.current) {
            enterCarRef.current(pickedItem.id);
          }
          return;
        }
        if (pickedItem && isLiveBoardKind(pickedItem.kind) && !activeCarRef.current) {
          const st = liveBoardsRef.current[pickedItem.id];
          setOpenBoardModal({
            boardId: pickedItem.id,
            view: st ? 'theater' : 'controls',
          });
          return;
        }
      }
    }

    // While driving the Pride car, ignore floor click-to-walk so drags/clicks never teleport you out
    if (activeCarRef.current) return;

    // In 3D first-person, ignore clicks above the horizon (sky / ceiling / upper walls)
    let w: { x: number; y: number };
    const clickStoryLvl = elevationToStoryLevel(selfElevRef.current, mapRef.current);
    if (is3DRef.current && world3dRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const walkPlaneY = selfElevRef.current;
      const hit = world3dRef.current.screenToWorldPx(e.clientX, e.clientY, rect, walkPlaneY);
      if (!hit) return;
      const b = mapRef.current.outerBounds;
      if (
        camera3DRef.current.mode === 'first_person' &&
        (hit.x < b.x - 40 || hit.x > b.x + b.w + 40 || hit.y < b.y - 40 || hit.y > b.y + b.h + 40)
      ) {
        return;
      }
      w = hit;
    } else {
      w = screenToWorld(e.clientX, e.clientY);
    }

    // Direct click on any hinged door or drivable Pride car on 2D floorplan
    {
      const doorHit = hitTestMapElement(mapRef.current, w.x, w.y, 'furniture', clickStoryLvl);
      if (doorHit && doorHit.kind === 'furniture') {
        const clickedItem = mapRef.current.furniture.find((f) => f.id === doorHit.id);
        if (clickedItem && isDoorKind(clickedItem.kind)) {
          toggleDoorOpenRef.current(clickedItem.id, false);
          return;
        }
        if (clickedItem && isDrivableCarKind(clickedItem.kind)) {
          enterCarRef.current(clickedItem.id);
          return;
        }
        if (clickedItem && isLiveBoardKind(clickedItem.kind)) {
          const st = liveBoardsRef.current[clickedItem.id];
          setOpenBoardModal({
            boardId: clickedItem.id,
            view: st ? 'theater' : 'controls',
          });
          return;
        }
      }
    }

    // Did user click an unoccupied chair seat on the SAME story level (never cross-floor or through walls!)?
    let clickedSeat: SeatPoint | null = null;
    let clickedSeatDist = 26;
    for (const seat of mapRef.current.seats) {
      const seatLvl = seat.level === 2 ? 2 : seat.level === 1 ? 1 : 0;
      if (seatLvl !== clickStoryLvl) continue;
      const d = Math.hypot(seat.x - w.x, seat.y - w.y);
      if (d < clickedSeatDist) {
        let taken = false;
        for (const p of peersRef.current.values()) {
          if (p.sittingSeatId === seat.id) {
            taken = true;
            break;
          }
        }
        if (!taken) {
          clickedSeatDist = d;
          clickedSeat = seat;
        }
      }
    }
    if (clickedSeat) {
      const s = selfRef.current;
      if (
        Math.hypot(clickedSeat.x - s.x, clickedSeat.y - s.y) <= 56 &&
        !hasWallOrClosedDoorBetween(mapRef.current, s.x, s.y, clickedSeat.x, clickedSeat.y, clickStoryLvl)
      ) {
        s.x = clickedSeat.x;
        s.y = clickedSeat.y;
        s.facing = clickedSeat.facing;
        s.sittingSeatId = clickedSeat.id;
        pathRef.current = [];
        pendingSeatRef.current = null;
        if (is3DRef.current && camera3DRef.current.mode === 'first_person') {
          camera3DRef.current.yaw = clickedSeat.facing + Math.PI / 2;
          camera3DRef.current.fpPitch = -0.02;
        }
      } else {
        walkTo(clickedSeat.x, clickedSeat.y, clickedSeat);
      }
      return;
    }

    // Did user click a remote peer on the SAME story level? Walk nicely right next to them
    for (const p of peersRef.current.values()) {
      const pLvl = elevationToStoryLevel(p.renderElevM ?? p.elevM ?? 0, mapRef.current);
      if (pLvl !== clickStoryLvl) continue;
      if (Math.hypot(p.renderX - w.x, p.renderY - w.y) < 30) {
        const angle = Math.atan2(selfRef.current.y - p.renderY, selfRef.current.x - p.renderX);
        walkTo(p.renderX + Math.cos(angle) * 56, p.renderY + Math.sin(angle) * 56);
        return;
      }
    }

    // In 1st-person mode, keep clicks focused on sitting/approaching people so clicking to grab/look
    // never accidentally starts auto-walking across empty floor (use WASD/Arrows or Mini-Map to move).
    if (is3DRef.current && camera3DRef.current.mode === 'first_person') {
      return;
    }

    // Otherwise pathfind directly to clicked floor spot (navigates through doors!)
    walkTo(w.x, w.y);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (is3DRef.current) {
      const factor = e.deltaY < 0 ? 0.9 : 1.11;
      const bounds = getCameraZoomBounds(mapRef.current);
      camera3DRef.current.distance = Math.max(
        bounds.min,
        Math.min(bounds.max, camera3DRef.current.distance * factor),
      );
      return;
    }
    const factor = e.deltaY < 0 ? 1.09 : 0.92;
    const next = Math.max(0.45, Math.min(1.65, cameraRef.current.zoom * factor));
    cameraRef.current.zoom = next;
  };

  const zoomBy = (factor: number) => {
    if (is3DRef.current) {
      const bounds = getCameraZoomBounds(mapRef.current);
      camera3DRef.current.distance = Math.max(
        bounds.min,
        Math.min(bounds.max, camera3DRef.current.distance / factor),
      );
      return;
    }
    cameraRef.current.zoom = Math.max(0.45, Math.min(1.65, cameraRef.current.zoom * factor));
  };

  const orbitBy = (deltaRad: number) => {
    camera3DRef.current.yaw += deltaRad;
  };

  const recenterCamera = () => {
    cameraRef.current.followSelf = true;
    camera3DRef.current.followSelf = true;
    camera3DRef.current.targetX = selfRef.current.renderX;
    camera3DRef.current.targetY = selfRef.current.renderY;
    if (!buildModeRef.current) {
      if (camera3DRef.current.mode === 'first_person') {
        camera3DRef.current.yaw = getDefaultYaw(mapRef.current);
        camera3DRef.current.fpPitch = -0.02;
      } else {
        camera3DRef.current.distance = getDefaultCameraDistance(mapRef.current);
        camera3DRef.current.pitch = mapRef.current.id === 'classroom' ? 0.8 : 0.78;
      }
    }
  };

  const currentZone: MapZone | null = useMemo(
    () => getZoneById(map, hud.zoneId),
    [map, hud.zoneId],
  );

  const canvasCursor = buildMode
    ? cornerCursor === 'grabbing'
      ? 'cursor-grabbing'
      : cornerCursor === 'nwse-resize'
        ? 'cursor-nwse-resize'
        : cornerCursor === 'nesw-resize'
          ? 'cursor-nesw-resize'
          : builderCfg.tool === 'erase'
            ? 'cursor-not-allowed'
            : builderCfg.tool === 'select'
              ? 'cursor-default'
              : 'cursor-crosshair'
    : 'cursor-grab active:cursor-grabbing';

  return (
    <div dir={t.dir} className="relative h-full w-full overflow-hidden select-none bg-[#e7e0d5]">
      {/* Full-bleed interactive 3D WebGL (or 2D Canvas fallback) viewport */}
      <canvas
        key={is3D ? 'viewport-3d' : 'viewport-2d'}
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          if (!dragRef.current.active) {
            builderPreviewRef.current = { kind: 'none' };
            eraseHoverRef.current = null;
            hoveredCornerRef.current = null;
            setCornerCursor(null);
            setRoomActionHint(null);
          }
        }}
        onPointerCancel={() => {
          world3dRef.current?.clearLiveDragOffset();
          dragRef.current.active = false;
          dragRef.current.pointerId = -1;
          dragRef.current.movePending = false;
          dragRef.current.moveLastSnapX = undefined;
          dragRef.current.moveLastSnapY = undefined;
          dragRef.current.resizeCorner = undefined;
          dragRef.current.resizeSnapshot = undefined;
          dragRef.current.resizeLastRect = undefined;
          dragRef.current.resizeLastCommitMs = undefined;
          activeResizeCornerRef.current = null;
          hoveredCornerRef.current = null;
          resizeOpenHighlightsRef.current = [];
          setCornerCursor(null);
          setRoomActionHint(null);
          lookRef.current.velYaw = 0;
          lookRef.current.velPitch = 0;
          builderPreviewRef.current = { kind: 'none' };
        }}
        onLostPointerCapture={() => {
          dragRef.current.active = false;
          dragRef.current.pointerId = -1;
          dragRef.current.resizeCorner = undefined;
          dragRef.current.resizeSnapshot = undefined;
          dragRef.current.resizeLastRect = undefined;
          activeResizeCornerRef.current = null;
          resizeOpenHighlightsRef.current = [];
          setCornerCursor(null);
          setRoomActionHint(null);
          lookRef.current.velYaw = 0;
          lookRef.current.velPitch = 0;
        }}
        onDoubleClick={(e) => {
          if (is3DRef.current && !buildModeRef.current && camera3DRef.current.mode === 'first_person') {
            try {
              if (document.pointerLockElement === e.currentTarget) {
                document.exitPointerLock?.();
              } else {
                const res = e.currentTarget.requestPointerLock?.() as unknown as Promise<void> | undefined;
                if (res && typeof res.catch === 'function') {
                  res.catch(() => {});
                }
              }
            } catch {
              // Sandboxed iframe may disallow pointer lock; smooth drag-to-look remains active
            }
          }
        }}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        className={`block w-full h-full touch-none ${pointerLocked ? 'cursor-none' : canvasCursor}`}
      />

      {/* Single persistent live iframe per active board/laptop — seamlessly docks into Theater modal OR warps onto 3D screens (never reloads/cuts audio when closing!) */}
      {is3D && !buildMode &&
        Object.values(liveBoards).map((st) => {
          if (st.mode !== 'url' || !st.url) return null;
          const parsed = parseLiveBoardUrl(st.url);
          if (!parsed || parsed.mediaKind !== 'iframe') return null;
          // If this board sits inside an enclosed private zone (e.g. Café), only mount the live iframe
          // when the player is inside that zone (unless linked to campus PA wall speakers)
          const bFurn = map.furniture.find((it) => it.id === st.boardId);
          const isLap = Boolean(bFurn && isMediaLaptopKind(bFurn.kind));
          const bZone = bFurn
            ? findZoneAt(map, bFurn.x + bFurn.w * 0.5, bFurn.y + bFurn.h * 0.5)
            : null;
          const hasPaSpeakers = isLap && map.furniture.some((it) => isSpeakerKind(it.kind));
          const isOpenThis = openBoardModal?.boardId === st.boardId && openBoardModal.view === 'theater';
          if (bZone?.kind === 'private' && hud.zoneId !== bZone.id && !hasPaSpeakers && !isOpenThis) return null;
          // URL mode has NO separate browser tab, so never mute the presenter automatically!
          const iframeMuted = Boolean(mutedBoards[st.boardId]);
          const iframeSrc = buildBoardIframeUrl(parsed.embedUrl, {
            muted: iframeMuted,
            autoplay: true,
          });
          return (
            <div
              key={`${st.boardId}:${iframeSrc}`}
              ref={(el) => {
                if (el) {
                  iframeOverlayElsRef.current.set(st.boardId, el);
                } else {
                  iframeOverlayElsRef.current.delete(st.boardId);
                  ytListeningSentRef.current.delete(st.boardId);
                  lastYtVolSentRef.current.delete(st.boardId);
                }
              }}
              style={{
                display: 'none',
                position: 'fixed',
                top: 0,
                left: 0,
                zIndex: 5,
                pointerEvents: 'none',
                width: LIVE_BOARD_RESOLUTIONS[boardResolution].width,
                height: LIVE_BOARD_RESOLUTIONS[boardResolution].height,
                transformOrigin: '0 0',
                willChange: 'transform',
                overflow: 'hidden',
                borderRadius: 4,
                background: '#0b0f17',
              }}
            >
              <iframe
                src={iframeSrc}
                title={st.label || parsed.host}
                style={{ pointerEvents: 'none' }}
                className="h-full w-full border-0 bg-white"
                allow="autoplay; fullscreen; picture-in-picture; encrypted-media; speaker-selection"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          );
        })}

      {/* Subtle First-Person crosshair & ESC indicator only while pointer lock is active */}
      {pointerLocked && is3D && cameraMode === 'first_person' && !buildMode && (
        <>
          <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-white/85 ring-2 ring-[#1c1917]/35 shadow-xs" />
          </div>
          <div className="pointer-events-none fixed top-20 inset-x-0 z-25 flex justify-center">
            <div className="px-3 py-1 rounded-full bg-[#1c1917]/80 text-[#fffcf7] text-[11px] font-medium backdrop-blur-xs shadow-sm">
              {t.telemetry.fpPointerLocked}
            </div>
          </div>
        </>
      )}

      {/* Top HUD Bar (hidden in minimal online play-only mode) */}
      {!isPlayOnly && (
        <TopBar
          locale={locale}
          t={t}
          roomId={roomId}
          currentZone={currentZone}
          totalOnline={hud.peerItems.length + 1}
          connectionStatus={connectionStatus}
          demoEnabled={demoEnabled}
          buildMode={buildMode}
          is3D={is3D}
          webglSupported={webglSupported}
          onToggleBuildMode={toggleBuildMode}
          onToggle3D={() => setIs3D((v) => !v)}
          onCopyInvite={handleCopyInvite}
          onToggleLocale={onToggleLocale}
          onOpenPeople={() => handleTogglePanel('people')}
          onToggleDemo={toggleDemo}
        />
      )}

      {/* Interactive 3D World Builder Studio Panel (strictly disabled in play-only mode) */}
      {!isPlayOnly && buildMode && (() => {
        const selWall =
          selectedTarget?.kind === 'wall'
            ? map.walls.find((w) => w.id === selectedTarget.id)
            : undefined;
        const selFurn =
          selectedTarget?.kind === 'furniture'
            ? map.furniture.find((f) => f.id === selectedTarget.id)
            : undefined;
        const selRoomInfo = resolveResizableBounds(map, selectedTarget);
        const ppm = getMapPxPerMeter(map);
        const selectedBoardInfo =
          selFurn && selFurn.kind === 'free_whiteboard'
            ? {
                widthM: Number((selFurn.w / ppm).toFixed(2)),
                heightM: Number((selFurn.heightM ?? 1.2).toFixed(2)),
                mountY: Number((selFurn.mountY ?? 0.95).toFixed(2)),
              }
            : null;
        const renderPpmSel = Math.min(ppm, 50);
        const selectedPhotoFrameInfo =
          selFurn && selFurn.kind === 'photo_frame'
            ? {
                id: selFurn.id,
                widthM: Number((selFurn.w / renderPpmSel).toFixed(2)),
                heightM: Number(
                  (selFurn.heightM ?? (selFurn.w / renderPpmSel) * 0.75).toFixed(2),
                ),
                mountY: Number((selFurn.mountY ?? 1.25).toFixed(2)),
                frameColor: selFurn.color ?? '#4B3222',
                withMat: selFurn.accent !== PHOTO_MAT_NONE,
                imageUrl: selFurn.imageUrl,
              }
            : null;
        const selectedWindowInfo = (() => {
          if (!selWall || !selWall.id.startsWith('win_')) return null;
          const dx = selWall.x2 - selWall.x1;
          const dy = selWall.y2 - selWall.y1;
          const curLen = Math.hypot(dx, dy);
          if (curLen < 4) return null;
          const ux = dx / curLen;
          const uy = dy / curLen;
          const lvl = selWall.level ?? 0;
          let extra = 0;
          for (const ow of map.walls) {
            if (ow.id === selWall.id || (ow.level ?? 0) !== lvl || !isWallWindowTarget(ow)) continue;
            const odx = ow.x2 - ow.x1;
            const ody = ow.y2 - ow.y1;
            const oLen = Math.hypot(odx, ody);
            if (oLen < 8) continue;
            if (Math.abs((odx * ux + ody * uy) / oLen) < 0.992) continue;
            const touchesStart =
              Math.hypot(ow.x2 - selWall.x1, ow.y2 - selWall.y1) <= 3 ||
              Math.hypot(ow.x1 - selWall.x1, ow.y1 - selWall.y1) <= 3;
            const touchesEnd =
              Math.hypot(ow.x1 - selWall.x2, ow.y1 - selWall.y2) <= 3 ||
              Math.hypot(ow.x2 - selWall.x2, ow.y2 - selWall.y2) <= 3;
            if (touchesStart || touchesEnd) extra += Math.max(0, oLen - 6);
          }
          const wh = selWall.heightM ?? 2.92;
          const sillM = selWall.winSillM ?? Math.min(0.86, wh * 0.3);
          const heightM = selWall.winHeightM ?? Math.max(0.55, wh - sillM - 0.44);
          return {
            widthM: Number((curLen / ppm).toFixed(2)),
            maxWidthM: Number(((curLen + extra) / ppm).toFixed(2)),
            heightM: Number(heightM.toFixed(2)),
            sillM: Number(sillM.toFixed(2)),
            wallHeightM: Number(wh.toFixed(2)),
            frameColor: selWall.winFrameColor ?? '#47433E',
          };
        })();
        const selectedRoomDims = selRoomInfo
          ? {
              wM: (selRoomInfo.rect.w / ppm).toFixed(1),
              hM: (selRoomInfo.rect.h / ppm).toFixed(1),
              isFullRoom: selRoomInfo.kind === 'room',
            }
          : null;
        const selFloorIdx =
          selectedTarget?.kind === 'floor' && selectedTarget.index >= 1
            ? selectedTarget.index
            : selRoomInfo && selRoomInfo.floorIndex >= 1
              ? selRoomInfo.floorIndex
              : -1;
        const selFloorObj = selFloorIdx >= 1 ? map.floors[selFloorIdx] : undefined;
        const selectedFloorElevM =
          selFloorObj && selFloorObj.surface !== 'water' ? (selFloorObj.elevM ?? 0) : null;
        const selectedStepStairsInfo =
          selFurn && selFurn.kind === 'step_stairs'
            ? {
                heightM: Number(
                  (typeof selFurn.heightM === 'number' && Number.isFinite(selFurn.heightM)
                    ? selFurn.heightM
                    : 0.42
                  ).toFixed(2),
                ),
                widthM: Number((selFurn.w / ppm).toFixed(2)),
                depthM: Number((selFurn.h / ppm).toFixed(2)),
              }
            : null;
        const selectedStageInfo =
          selFurn && (selFurn.kind === 'free_stage' || selFurn.kind === 'stone_dais')
            ? {
                kind: selFurn.kind,
                heightM: Number(getDaisHeightM(selFurn).toFixed(2)),
                widthM: Number((selFurn.w / ppm).toFixed(2)),
                depthM: Number((selFurn.h / ppm).toFixed(2)),
              }
            : null;
        const selectedBalconyInfo =
          selFurn && selFurn.kind === 'brick_balcony'
            ? {
                heightM: Number(getBalconyParapetHeightM(selFurn).toFixed(2)),
                widthM: Number((selFurn.w / ppm).toFixed(2)),
                depthM: Number((selFurn.h / ppm).toFixed(2)),
                openSide: getBalconyOpenSide(selFurn.rotation),
                color: selFurn.color || '#A84E3A',
                floorColor: selFurn.accent || '#6E747A',
              }
            : null;
        const selectedPillarInfo =
          selFurn && selFurn.kind === 'pillar'
            ? (() => {
                const isLeg34 = Math.abs(selFurn.w - 34) <= 1 && Math.abs(selFurn.h - 34) <= 1;
                const effW = isLeg34 ? 20 : selFurn.w;
                const effH = isLeg34 ? 20 : selFurn.h;
                const isLegCol = !selFurn.color || selFurn.color.toUpperCase() === '#EAE4D8';
                return {
                  heightM: Number(getPillarHeightM(selFurn).toFixed(2)),
                  widthM: Number(Math.max(0.2, (effW / ppm) * 0.78).toFixed(2)),
                  depthM: Number(Math.max(0.2, (effH / ppm) * 0.78).toFixed(2)),
                  color: isLegCol ? DEFAULT_PILLAR_BRICK_COLOR : selFurn.color!,
                };
              })()
            : null;
        const schoolWallHeightM = getDominantWallHeightM(
          map.walls,
          selFurn?.level === 2 ? 2 : selFurn?.level === 1 ? 1 : builderCfg.buildLevel,
          builderCfg.wallHeightM,
        );
        const buildingFloors = map.floors.filter(
          (fl, idx) => idx >= 1 && !isOutdoorGroundSurface(fl.surface),
        );
        const buildingFloorCount = buildingFloors.length;
        const maxFloorElevM = buildingFloors.reduce(
          (mx, fl) => Math.max(mx, fl.elevM ?? 0),
          0,
        );
        const maxWallElevM = map.walls.reduce(
          (mx, wl) => Math.max(mx, wl.baseElevM ?? 0),
          0,
        );
        const buildingCurrentElevM = Math.max(maxFloorElevM, maxWallElevM);
        return (
          <WorldBuilderPanel
            t={t}
            locale={locale}
            config={builderCfg}
            lighting={map.lighting ?? 'day'}
            baseMapId={map.id}
            mapTitle={mapTitle}
            mapStats={{
              walls: map.walls.length,
              furniture: map.furniture.length,
              seats: map.seats.length,
              zones: map.zones.length,
            }}
            selectedTarget={selectedTarget}
            selectedLabel={describeHitTarget(map, selectedTarget, locale)}
            selectedRoomDims={selectedRoomDims}
            selectedWallColor={selWall?.color}
            selectedWallHeightM={
              selWall?.heightM ??
              (selWall?.material === 'half'
                ? 1.02
                : selWall?.material === 'hedge'
                  ? 1.55
                  : 2.92)
            }
            selectedWallBaseElevM={selWall ? getWallBaseElevation(map, selWall) : 0}
            selectedWallPlasterCount={selWall?.plasters?.length ?? 0}
            selectedStairElevM={
              selFurn && (selFurn.kind === 'stairs' || selFurn.kind === 'platform')
                ? (selFurn.baseElevM ?? 0)
                : null
            }
            selectedDoorOpen={
              selFurn && isDoorKind(selFurn.kind) ? selFurn.doorOpen !== false : null
            }
            onToggleSelectedDoor={
              selFurn && isDoorKind(selFurn.kind)
                ? () => toggleDoorOpen(selFurn.id, true)
                : undefined
            }
            selectedStairRunPx={selFurn && selFurn.kind === 'stairs' ? selFurn.h : null}
            selectedFloorElevM={selectedFloorElevM}
            selectedFloorStairMatchM={
              selFloorObj && (selFloorObj.level === 1 || selFloorObj.level === 2)
                ? getStairTopElevOffsetForStory(map, selFloorObj.level)
                : null
            }
            selectedFloorSurface={selFloorObj?.surface ?? null}
            selectedFloorColor={selFloorObj?.color ?? null}
            selectedStepStairsInfo={selectedStepStairsInfo}
            selectedStageInfo={selectedStageInfo}
            selectedPillarInfo={selectedPillarInfo}
            selectedBalconyInfo={selectedBalconyInfo}
            schoolWallHeightM={schoolWallHeightM}
            buildingFloorCount={buildingFloorCount}
            buildingCurrentElevM={buildingCurrentElevM}
            selectedFurnitureKind={selFurn?.kind ?? null}
            selectedBoardInfo={selectedBoardInfo}
            selectedPhotoFrameInfo={selectedPhotoFrameInfo}
            selectedWindowInfo={selectedWindowInfo}
            canUndo={undoCount > 0}
            canRedo={redoCount > 0}
            savedWorlds={savedWorlds}
            onChangeConfig={(patch) => {
              if (patch.tool !== undefined || patch.wallChain === false || patch.buildLevel !== undefined) {
                wallChainAnchorRef.current = null;
                builderPreviewRef.current = { kind: 'none' };
                hoveredCornerRef.current = null;
                activeResizeCornerRef.current = null;
                resizeOpenHighlightsRef.current = [];
                setCornerCursor(null);
                setRoomActionHint(null);
                setEraseHoverLabel(null);
              }
              if (patch.buildLevel !== undefined && patch.buildLevel !== builderCfgRef.current.buildLevel) {
                wallChainAnchorRef.current = null;
                builderPreviewRef.current = { kind: 'none' };
              }
              setBuilderCfg((prev) => ({ ...prev, ...patch }));
            }}
            onChangeMapTitle={setMapTitle}
            onRotate={handleRotateAction}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onDeleteSelected={() => {
              if (selectedTarget) deleteHitTarget(selectedTarget);
            }}
            onDuplicateSelected={handleDuplicateSelected}
            onResizeSelected={handleResizeSelected}
            onAdjustSelectedStairElev={(deltaM) => {
              if (selectedTarget?.kind !== 'furniture') return;
              const targetId = selectedTarget.id;
              mutateMap((draft) => {
                const it = draft.furniture.find((f) => f.id === targetId);
                if (!it || (it.kind !== 'stairs' && it.kind !== 'platform')) return;
                const next = Math.max(0, Math.min(6, Number(((it.baseElevM ?? 0) + deltaM).toFixed(2))));
                it.baseElevM = next > 0.001 ? next : undefined;
              });
            }}
            onSetSelectedStairRunPx={(runPx) => {
              if (selectedTarget?.kind !== 'furniture') return;
              const targetId = selectedTarget.id;
              const clamped = Math.max(44, Math.min(120, Math.round(runPx)));
              mutateMap((draft) => {
                const it = draft.furniture.find((f) => f.id === targetId);
                if (!it || it.kind !== 'stairs') return;
                const cy = it.y + it.h / 2;
                it.h = clamped;
                it.y = Math.round(cy - clamped / 2);
              });
            }}
            onChangeSelectedFloorElev={(elevM) => {
              if (selFloorIdx < 1) return;
              const clamped = Number(Math.max(0, Math.min(2.0, elevM)).toFixed(2));
              mutateMap((draft) => {
                const fl = draft.floors[selFloorIdx];
                if (!fl || fl.surface === 'water') return;
                if (clamped > 0.005) {
                  fl.elevM = clamped;
                } else {
                  delete fl.elevM;
                }
              });
              if (clamped >= 0.15) {
                setBuilderCfg((prev) => ({ ...prev, stepStairsHeightM: clamped }));
              }
            }}
            onChangeSelectedFloorPreset={(presetIdx) => {
              if (selFloorIdx < 1) return;
              const fp = FLOOR_PRESETS[presetIdx];
              if (!fp) return;
              mutateMap((draft) => {
                const fl = draft.floors[selFloorIdx];
                if (!fl) return;
                fl.surface = fp.surface;
                fl.color = fp.color;
                fl.accentColor = fp.accentColor;
                if (fp.surface === 'water') {
                  delete fl.elevM;
                }
              });
            }}
            onUpdateSelectedStepStairs={(patch) => {
              if (selectedTarget?.kind !== 'furniture') return;
              const targetId = selectedTarget.id;
              mutateMap((draft) => {
                const it = draft.furniture.find((f) => f.id === targetId);
                if (!it || it.kind !== 'step_stairs') return;
                if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM)) {
                  it.heightM = Number(Math.max(0.12, Math.min(2.0, patch.heightM)).toFixed(2));
                }
                if (typeof patch.widthM === 'number' && Number.isFinite(patch.widthM)) {
                  const curCx = it.x + it.w / 2;
                  const nextW = Math.max(24, Math.min(2400, Math.round(patch.widthM * ppm)));
                  it.w = nextW;
                  it.x = Math.round(curCx - nextW / 2);
                }
                if (typeof patch.depthM === 'number' && Number.isFinite(patch.depthM)) {
                  const curCy = it.y + it.h / 2;
                  const nextH = Math.max(20, Math.min(800, Math.round(patch.depthM * ppm)));
                  it.h = nextH;
                  it.y = Math.round(curCy - nextH / 2);
                }
              });
            }}
            onUpdateSelectedStage={(patch) => {
              if (selectedTarget?.kind !== 'furniture') return;
              const targetId = selectedTarget.id;
              mutateMap((draft) => {
                const it = draft.furniture.find((f) => f.id === targetId);
                if (!it || !isDaisOrStageKind(it.kind)) return;
                if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM)) {
                  it.heightM = Number(Math.max(0.08, Math.min(2.0, patch.heightM)).toFixed(2));
                }
                if (typeof patch.widthM === 'number' && Number.isFinite(patch.widthM)) {
                  const curCx = it.x + it.w / 2;
                  const nextW = Math.max(28, Math.min(2400, Math.round(patch.widthM * ppm)));
                  it.w = nextW;
                  it.x = Math.round(curCx - nextW / 2);
                }
                if (typeof patch.depthM === 'number' && Number.isFinite(patch.depthM)) {
                  const curCy = it.y + it.h / 2;
                  const nextH = Math.max(28, Math.min(2400, Math.round(patch.depthM * ppm)));
                  it.h = nextH;
                  it.y = Math.round(curCy - nextH / 2);
                }
              });
              if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM) && patch.heightM >= 0.15) {
                setBuilderCfg((prev) => ({
                  ...prev,
                  stepStairsHeightM: Number(patch.heightM!.toFixed(2)),
                }));
              }
            }}
            onUpdateSelectedBalcony={(patch) => {
              if (selectedTarget?.kind !== 'furniture') return;
              const targetId = selectedTarget.id;
              mutateMap((draft) => {
                const it = draft.furniture.find((f) => f.id === targetId);
                if (!it || it.kind !== 'brick_balcony') return;
                if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM)) {
                  it.heightM = Number(Math.max(0.35, Math.min(2.2, patch.heightM)).toFixed(2));
                }
                if (typeof patch.widthM === 'number' && Number.isFinite(patch.widthM)) {
                  const curCx = it.x + it.w / 2;
                  const nextW = Math.max(40, Math.min(2400, Math.round(patch.widthM * ppm)));
                  it.w = nextW;
                  it.x = Math.round(curCx - nextW / 2);
                }
                if (typeof patch.depthM === 'number' && Number.isFinite(patch.depthM)) {
                  const curCy = it.y + it.h / 2;
                  const nextH = Math.max(40, Math.min(2400, Math.round(patch.depthM * ppm)));
                  it.h = nextH;
                  it.y = Math.round(curCy - nextH / 2);
                }
                if (patch.openSide) {
                  it.rotation =
                    patch.openSide === 'east'
                      ? Math.PI / 2
                      : patch.openSide === 'south'
                        ? Math.PI
                        : patch.openSide === 'west'
                          ? (3 * Math.PI) / 2
                          : 0;
                }
                if (typeof patch.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.color)) {
                  it.color = patch.color;
                }
                if (typeof patch.floorColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.floorColor)) {
                  it.accent = patch.floorColor;
                }
              });
              if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM)) {
                setBuilderCfg((prev) => ({
                  ...prev,
                  balconyHeightM: Number(Math.max(0.35, Math.min(2.2, patch.heightM!)).toFixed(2)),
                }));
              }
              if (typeof patch.floorColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.floorColor)) {
                setBuilderCfg((prev) => ({ ...prev, balconyFloorColor: patch.floorColor! }));
              }
            }}
            onUpdateSelectedPillar={(patch) => {
              if (selectedTarget?.kind !== 'furniture') return;
              const targetId = selectedTarget.id;
              mutateMap((draft) => {
                const it = draft.furniture.find((f) => f.id === targetId);
                if (!it || it.kind !== 'pillar') return;
                if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM)) {
                  it.heightM = Number(Math.max(0.8, Math.min(6.5, patch.heightM)).toFixed(2));
                }
                if (typeof patch.widthM === 'number' && Number.isFinite(patch.widthM)) {
                  const curCx = it.x + it.w / 2;
                  const nextW = Math.max(12, Math.min(80, Math.round((patch.widthM / 0.78) * ppm)));
                  it.w = nextW;
                  it.x = Math.round(curCx - nextW / 2);
                }
                if (typeof patch.depthM === 'number' && Number.isFinite(patch.depthM)) {
                  const curCy = it.y + it.h / 2;
                  const nextH = Math.max(12, Math.min(80, Math.round((patch.depthM / 0.78) * ppm)));
                  it.h = nextH;
                  it.y = Math.round(curCy - nextH / 2);
                }
                if (typeof patch.color === 'string' && patch.color.trim()) {
                  it.color = patch.color.trim();
                }
              });
              if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM)) {
                setBuilderCfg((prev) => ({
                  ...prev,
                  pillarHeightM: Number(Math.max(0.8, Math.min(6.5, patch.heightM!)).toFixed(2)),
                }));
              }
            }}
            onRaiseAllBuildingFloors={(elevM) => {
              const clamped = Number(Math.max(0, Math.min(1.8, elevM)).toFixed(2));
              let updatedFloors = 0;
              let updatedWalls = 0;
              mutateMap((draft) => {
                const fRes = setSchoolBuildingElevation(draft.floors, clamped);
                draft.floors = fRes.floors;
                updatedFloors = fRes.count;
                const wRes = setAllWallsBaseElevation(draft.walls, clamped);
                draft.walls = wRes.walls;
                updatedWalls = wRes.count;
              });
              setBuilderCfg((prev) => ({
                ...prev,
                floorElevM: clamped,
                ...(clamped >= 0.15 ? { stepStairsHeightM: clamped } : {}),
              }));
              if (updatedFloors > 0 || updatedWalls > 0) {
                const stCount = Math.max(1, Math.round(clamped / 0.15));
                pushToast(
                  clamped > 0.005
                    ? locale === 'fa'
                      ? `🏫 کل ساختمان (${updatedFloors} کف + ${updatedWalls} دیوار) هم‌سطح به +${Math.round(clamped * 100)}cm (${stCount} پله) بالا رفت!`
                      : `🏫 Leveled ${updatedFloors} floor(s) & ${updatedWalls} wall(s) to +${Math.round(clamped * 100)}cm (${stCount} steps)!`
                    : locale === 'fa'
                      ? `کل کف‌ها و دیوارها به هم‌کف حیاط (0m) برگشت.`
                      : `Reset all floors & walls to yard level (0m).`,
                );
              }
            }}
            onChangeSelectedWallBaseElev={(elevM) => {
              if (selectedTarget?.kind !== 'wall') return;
              const targetId = selectedTarget.id;
              const clamped = Number(Math.max(0, Math.min(2.0, elevM)).toFixed(2));
              mutateMap((draft) => {
                const wl = draft.walls.find((w) => w.id === targetId);
                if (!wl) return;
                if (clamped > 0.005) {
                  wl.baseElevM = clamped;
                } else {
                  delete wl.baseElevM;
                }
              });
            }}
            onRaiseAllWalls={(elevM) => {
              const clamped = Number(Math.max(0, Math.min(2.0, elevM)).toFixed(2));
              let updatedWalls = 0;
              mutateMap((draft) => {
                const wRes = setAllWallsBaseElevation(draft.walls, clamped);
                draft.walls = wRes.walls;
                updatedWalls = wRes.count;
              });
              setBuilderCfg((prev) => ({
                ...prev,
                floorElevM: clamped,
                ...(clamped >= 0.15 ? { stepStairsHeightM: clamped } : {}),
              }));
              if (updatedWalls > 0) {
                const stCount = Math.max(1, Math.round(clamped / 0.15));
                pushToast(
                  clamped > 0.005
                    ? locale === 'fa'
                      ? `🧱 پایهٔ همهٔ ${updatedWalls} دیوار هم‌سطح به +${Math.round(clamped * 100)}cm (${stCount} پله) بالا رفت!`
                      : `🧱 Leveled all ${updatedWalls} walls to +${Math.round(clamped * 100)}cm (${stCount} steps)!`
                    : locale === 'fa'
                      ? `پایهٔ همهٔ دیوارها به هم‌کف (0m) برگشت.`
                      : `Reset all wall bases to 0m.`,
                );
              }
            }}
            onUpdateSelectedBoard={(patch) => {
              if (selectedTarget?.kind !== 'furniture') return;
              const targetId = selectedTarget.id;
              mutateMap((draft) => {
                const it = draft.furniture.find((f) => f.id === targetId);
                if (!it || it.kind !== 'free_whiteboard') return;
                if (typeof patch.widthM === 'number' && Number.isFinite(patch.widthM)) {
                  const curCx = it.x + it.w / 2;
                  const nextW = Math.max(14, Math.min(2400, Number((patch.widthM * ppm).toFixed(1))));
                  it.w = nextW;
                  it.x = Number((curCx - nextW / 2).toFixed(1));
                }
                if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM)) {
                  it.heightM = Number(Math.max(0.3, Math.min(4.0, patch.heightM)).toFixed(2));
                }
                if (typeof patch.mountY === 'number' && Number.isFinite(patch.mountY)) {
                  it.mountY = Number(Math.max(0.1, Math.min(4.2, patch.mountY)).toFixed(2));
                }
              });
            }}
            onUpdateSelectedPhotoFrame={(patch) => {
              if (selectedTarget?.kind !== 'furniture') return;
              const targetId = selectedTarget.id;
              mutateMap((draft) => {
                const it = draft.furniture.find((f) => f.id === targetId);
                if (!it || it.kind !== 'photo_frame') return;
                if (typeof patch.widthM === 'number' && Number.isFinite(patch.widthM)) {
                  const clampedW = Math.max(PHOTO_FRAME_MIN_W_M, Math.min(PHOTO_FRAME_MAX_W_M, patch.widthM));
                  const curCx = it.x + it.w / 2;
                  const nextW = Math.max(14, Number((clampedW * renderPpmSel).toFixed(1)));
                  it.w = nextW;
                  it.x = Number((curCx - nextW / 2).toFixed(1));
                }
                if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM)) {
                  it.heightM = Number(
                    Math.max(PHOTO_FRAME_MIN_H_M, Math.min(PHOTO_FRAME_MAX_H_M, patch.heightM)).toFixed(2),
                  );
                }
                if (typeof patch.mountY === 'number' && Number.isFinite(patch.mountY)) {
                  it.mountY = Number(Math.max(0.15, Math.min(4.5, patch.mountY)).toFixed(2));
                }
                if (typeof patch.frameColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.frameColor)) {
                  it.color = patch.frameColor;
                }
                if (typeof patch.withMat === 'boolean') {
                  it.accent = patch.withMat ? PHOTO_MAT_DEFAULT : PHOTO_MAT_NONE;
                }
                if (patch.imageUrl === null) {
                  delete it.imageUrl;
                } else if (typeof patch.imageUrl === 'string') {
                  const safe = sanitizePhotoImageUrl(patch.imageUrl);
                  if (safe) it.imageUrl = safe;
                }
              });
            }}
            onUpdateSelectedWindow={(patch) => {
              if (selectedTarget?.kind !== 'wall') return;
              const targetId = selectedTarget.id;
              mutateMap((draft) => {
                if (typeof patch.widthM === 'number' && Number.isFinite(patch.widthM)) {
                  draft.walls = resizeWindowWallWidth(
                    draft.walls,
                    targetId,
                    patch.widthM * ppm,
                    Math.max(14, Math.round(0.35 * ppm)),
                  );
                }
                const wl = draft.walls.find((x) => x.id === targetId);
                if (!wl || !wl.id.startsWith('win_')) return;
                const wh = wl.heightM ?? 2.92;
                let sill = wl.winSillM ?? Math.min(0.86, wh * 0.3);
                let winH = wl.winHeightM ?? Math.max(0.55, wh - sill - 0.44);
                if (typeof patch.sillM === 'number' && Number.isFinite(patch.sillM)) {
                  sill = Number(Math.max(0.12, Math.min(wh - 0.42, patch.sillM)).toFixed(2));
                  winH = Number(Math.max(0.3, Math.min(wh - sill - 0.1, winH)).toFixed(2));
                  wl.winSillM = sill;
                  wl.winHeightM = winH;
                }
                if (typeof patch.heightM === 'number' && Number.isFinite(patch.heightM)) {
                  winH = Number(Math.max(0.3, Math.min(wh - sill - 0.1, patch.heightM)).toFixed(2));
                  wl.winHeightM = winH;
                }
                if (
                  typeof patch.frameColor === 'string' &&
                  /^#[0-9a-fA-F]{6}$/.test(patch.frameColor)
                ) {
                  wl.winFrameColor = patch.frameColor;
                }
              });
            }}
            onRecolorSelected={handleRecolorSelected}
            onChangeSelectedWallMaterial={handleChangeSelectedWallMaterial}
            onChangeSelectedWallHeight={handleChangeSelectedWallHeight}
            onClearSelectedWallPlaster={() => {
              if (!selWall) return;
              const targetId = selWall.id;
              mutateMap((draft) => {
                const wl = draft.walls.find((x) => x.id === targetId);
                if (wl) wl.plasters = undefined;
              });
              pushToast(tRef.current.builder.plasterScrapedToast);
            }}
            onChangeLighting={handleChangeLighting}
            onLoadTemplate={(nextId) => handleSwitchMap(nextId)}
            onOpenScratchModal={() => setScratchModalOpen(true)}
            onClearInterior={handleClearInterior}
            onClearAllZero={handleClearAllZero}
            onSaveWorld={handleSaveWorld}
            onLoadSavedWorld={handleLoadSavedWorld}
            onDeleteSavedWorld={handleDeleteSavedWorld}
            onExportJson={handleExportJson}
            onImportJson={handleImportJson}
            onClose={toggleBuildMode}
          />
        );
      })()}

      {/* Subtle indicator pill when walking on the 2nd floor (+3.0m) or Rooftop (+6.0m) */}
      {!buildMode && onRooftop && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-20 -translate-x-1/2 rounded-full bg-sky-800/92 px-3.5 py-1 text-[11px] font-bold text-white shadow-lg backdrop-blur-sm">
          {locale === 'fa' ? '🌤️ پشت‌بام (+۶ متر)' : '🌤️ Rooftop (+6.0m)'}
        </div>
      )}
      {!buildMode && !onRooftop && onFloor2 && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-20 -translate-x-1/2 rounded-full bg-[#1c1917]/88 px-3.5 py-1 text-[11px] font-bold text-[#fffcf7] shadow-lg backdrop-blur-sm">
          🏗️ {t.builder.onFloor2Badge}
        </div>
      )}

      {/* Live 3D Erase target badge + quick architectural camera strip during Build Mode */}
      {buildMode && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-25 flex -translate-x-1/2 flex-col items-center gap-1.5">
          {is3D && (
            <div className="pointer-events-auto glass-strong flex items-center gap-1 rounded-2xl px-2 py-1 text-[11px] font-semibold text-[#1c1917] shadow-lg">
              <button
                type="button"
                onClick={() => {
                  wallChainAnchorRef.current = null;
                  setBuilderCfg((prev) => ({
                    ...prev,
                    buildLevel: prev.buildLevel === 0 ? 1 : prev.buildLevel === 1 ? 2 : 0,
                    showUpperFloor: true,
                  }));
                }}
                className={`rounded-xl px-2 py-1 text-[10.5px] font-bold transition cursor-pointer ${
                  builderCfg.buildLevel === 2
                    ? 'bg-sky-700 text-white'
                    : builderCfg.buildLevel === 1
                      ? 'bg-[#d97757] text-white'
                      : 'bg-black/6 text-[#1c1917] hover:bg-black/10'
                }`}
              >
                {(() => {
                  const fmtY = (lvl: 1 | 2) => {
                    const y = getStoryBuildPlaneY(map, lvl);
                    return Number.isInteger(y) ? `${y}` : y.toFixed(2).replace(/0$/, '');
                  };
                  if (builderCfg.buildLevel === 2) {
                    return locale === 'fa' ? `بام (+${fmtY(2)}m)` : `Roof (+${fmtY(2)}m)`;
                  }
                  if (builderCfg.buildLevel === 1) {
                    return locale === 'fa' ? `ط۲ (+${fmtY(1)}m)` : `F2 (+${fmtY(1)}m)`;
                  }
                  return locale === 'fa' ? 'ط۱' : 'F1';
                })()}
              </button>
              <span className="h-3.5 w-px bg-black/15" />
              <button
                type="button"
                onClick={toggleTopDownView}
                className={`rounded-xl px-2.5 py-1 transition cursor-pointer ${
                  isTopDown
                    ? 'bg-[#1c1917] text-white'
                    : 'hover:bg-black/6 text-[#1c1917]'
                }`}
              >
                {isTopDown ? t.builder.camIso : t.builder.camTopDown}
              </button>
              <span className="h-3.5 w-px bg-black/15" />
              <button
                type="button"
                onClick={() => {
                  camera3DRef.current.yaw -= Math.PI / 4;
                }}
                title={locale === 'fa' ? 'چرخش چپ (Q)' : 'Rotate left (Q)'}
                className="rounded-lg px-2 py-1 hover:bg-black/6 cursor-pointer"
              >
                ↺
              </button>
              <button
                type="button"
                onClick={() => {
                  camera3DRef.current.yaw += Math.PI / 4;
                }}
                title={locale === 'fa' ? 'چرخش راست (E)' : 'Rotate right (E)'}
                className="rounded-lg px-2 py-1 hover:bg-black/6 cursor-pointer"
              >
                ↻
              </button>
              <span className="h-3.5 w-px bg-black/15" />
              <button
                type="button"
                onClick={recenterBuildCamera}
                className="rounded-xl px-2 py-1 text-[10.5px] hover:bg-black/6 cursor-pointer"
              >
                ⌖ {t.builder.camCenter}
              </button>
            </div>
          )}

          {builderCfg.tool === 'erase' && eraseHoverLabel && (
            <div className="flex items-center gap-1.5 rounded-full bg-red-600 px-3.5 py-1 text-xs font-bold text-white shadow-xl ring-2 ring-white/80">
              <span>🗑️</span>
              <span>{eraseHoverLabel}</span>
            </div>
          )}

          {(builderCfg.tool === 'select' || builderCfg.tool === 'room') && roomActionHint && (
            <div
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold text-white shadow-xl ring-2 ring-white/80 ${
                roomActionHint.tone === 'emerald' ? 'bg-emerald-600' : 'bg-orange-600'
              }`}
            >
              <span>{roomActionHint.label}</span>
            </div>
          )}
        </div>
      )}

      {/* Build Map / School from Scratch Wizard Modal */}
      <ScratchMapModal
        open={scratchModalOpen}
        locale={locale}
        t={t}
        onClose={() => setScratchModalOpen(false)}
        onConfirm={handleCreateScratchMap}
        onImportFile={handleImportJson}
      />

      {/* Nearby Webcams + Screen Share Viewer */}
      <VideoStage t={t} tiles={hud.videoTiles} screenShare={hud.screenShare} />

      {/* AudioContext unlock chip if browser kept audio suspended */}
      {hud.audioSuspended && (
        <div className="fixed top-16 inset-x-0 z-35 flex justify-center pointer-events-none px-4">
          <button
            type="button"
            onClick={() => {
              void audioEngine.resume().then((ok) => {
                if (ok) pushToast(t.toasts.audioResumed);
              });
            }}
            className="pointer-events-auto rounded-full bg-[#1c1917] text-[#fffcf7] px-4 py-2 text-xs font-semibold shadow-lg flex items-center gap-2 hover:bg-[#2f2a27] transition cursor-pointer animate-toast-in"
          >
            <Volume2 className="w-4 h-4 text-[#d97757]" />
            <span>{locale === 'fa' ? 'برای فعال شدن صدای سه‌بعدی کلیک کن' : 'Click to enable 3D audio'}</span>
          </button>
        </div>
      )}

      {/* Gentle dismissible spatial demo hint banner */}
      {demoEnabled && showDemoTip && hud.videoTiles.length === 0 && !hud.audioSuspended && (
        <div className="pointer-events-none fixed top-16 inset-x-4 z-20 flex justify-center">
          <div className="pointer-events-auto glass-panel rounded-2xl px-3.5 py-2 flex items-center gap-2.5 text-xs text-[#3a342e] max-w-xl animate-toast-in">
            <Headphones className="w-4 h-4 text-[#d97757] shrink-0" />
            <span className="leading-snug">{t.telemetry.demoBanner}</span>
            <button
              type="button"
              onClick={() => {
                const ali = map.demoSources.find((d) => d.id === 'demo-ali');
                if (ali) walkTo(ali.x + 150, ali.y);
              }}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#f3e7dc] hover:bg-[#ebd9c9] text-[#8c3d22] font-semibold text-[11px] shrink-0 cursor-pointer transition"
            >
              <Footprints className="w-3 h-3" />
              <span>{locale === 'fa' ? 'برو کنار دیوار' : 'Test wall'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDemoTip(false)}
              className="w-6 h-6 rounded-lg hover:bg-[#1c1917]/8 flex items-center justify-center text-[#6b655d] shrink-0 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Toast stack */}
      {toasts.length > 0 && (
        <div
          className={`pointer-events-none fixed inset-x-4 z-50 flex flex-col items-center gap-2 ${
            isPlayOnly ? 'top-16' : 'top-28'
          }`}
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto rounded-2xl bg-[#1c1917]/92 text-[#fffcf7] px-4 py-2 text-xs font-medium shadow-xl backdrop-blur-md flex items-center gap-2.5 animate-toast-in"
            >
              <span>{toast.text}</span>
              {toast.action && (
                <button
                  type="button"
                  onClick={toast.action.onClick}
                  className="px-2 py-0.5 rounded-lg bg-[#d97757] hover:bg-[#c56545] text-white text-[11px] font-semibold cursor-pointer transition"
                >
                  {toast.action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Slide-over People / Scoped Chat Panel */}
      {!isPlayOnly && panelTab && (
        <SidePanel
          locale={locale}
          t={t}
          tab={panelTab}
          onTabChange={(tab) => {
            setPanelTab(tab);
            if (tab === 'chat') setUnreadChat(0);
          }}
          onClose={() => setPanelTab(null)}
          self={{
            id: selfId,
            name: config.name,
            color: config.color,
            emoji: config.emoji,
            status,
            micOn: micOn || pttActive,
          }}
          currentZone={currentZone}
          peers={hud.peerItems}
          demoEnabled={demoEnabled}
          demoItems={hud.demoItems}
          messages={messages}
          chatScope={chatScope}
          onChatScopeChange={setChatScope}
          onSendChat={handleSendChat}
          onStatusChange={handleStatusChange}
          onWalkTo={(x, y) => {
            const angle = Math.atan2(selfRef.current.y - y, selfRef.current.x - x);
            walkTo(x + Math.cos(angle) * 56, y + Math.sin(angle) * 56);
          }}
          onWave={handleWave}
          onPeerVolume={(id, vol) => {
            audioEngine.setPeerVolume(id, vol);
            setHud((prev) => ({
              ...prev,
              peerItems: prev.peerItems.map((it) =>
                it.peer.id === id ? { ...it, volume: vol } : it,
              ),
            }));
          }}
          onDemoVolume={(id, vol) => {
            demoCtrlRef.current?.setVolume(id, vol);
            setHud((prev) => ({
              ...prev,
              demoItems: prev.demoItems.map((it) =>
                it.def.id === id ? { ...it, volume: vol } : it,
              ),
            }));
          }}
          onEnableDemo={toggleDemo}
          chatInputRef={chatInputRef}
        />
      )}

      {/* Interactive Architectural Mini-Map (hidden in minimal play-only & build modes) */}
      {!isPlayOnly && settings.showMiniMap && !buildMode && (
        <MiniMap
          map={map}
          self={{ x: hud.selfX, y: hud.selfY, color: config.color }}
          peers={hud.miniPeers}
          demoEnabled={demoEnabled}
          onJumpTo={(x, y) => walkTo(x, y)}
        />
      )}

      {/* Mobile landscape multi-touch controls: joystick + door/sit/drive buttons + Pride 131 pedals */}
      {isTouch && !buildMode && (
        <MobileTouchHud
          locale={locale}
          canSit={hud.canSit}
          isSitting={hud.isSitting}
          nearDoor={hud.nearDoor}
          nearCarId={hud.nearCarId}
          drivingCar={hud.drivingCar}
          playOnly={isPlayOnly}
          onWalkVector={(vx, vy, sprint) => {
            joyVecRef.current = { x: vx, y: vy, sprint };
          }}
          onDriveChange={(patch) => {
            touchDriveRef.current = { ...touchDriveRef.current, ...patch };
          }}
          onToggleDoor={(doorId) => toggleDoorOpen(doorId, false)}
          onSitToggle={sitNearest}
          onJump={() => triggerJumpRef.current()}
          onEnterCar={(carId) => enterCar(carId)}
          onExitCar={() => exitCar()}
          onHornChange={(on) => {
            if (on) gameAudioRef.current?.attachContext(audioEngine.ensureContext());
            gameAudioRef.current?.setHorn(on);
          }}
          onCycleCarCamera={is3D ? cycleCarCamPreset : undefined}
          onToggleHeadlights={is3D ? toggleCarHeadlights : undefined}
          onTeleportToTrack={teleportCarToTrack}
          onStartRaceCountdown={startCarRaceCountdown}
          onReturnToSchool={returnCarToSchool}
        />
      )}

      {/* Quiet 3D Camera Orbit, 1st-Person, Zoom & Recenter cluster (hidden while driving so speedo dial sits cleanly) */}
      {!isPlayOnly && !panelTab && !isTouch && !hud.drivingCar && (
        <div className="hidden md:flex fixed bottom-4 end-4 z-25 flex-col items-end gap-1.5">
          <div className="glass-panel rounded-2xl p-1 flex flex-col gap-0.5">
            {is3D && (
              <>
                <button
                  type="button"
                  onClick={toggleCameraMode}
                  title={cameraMode === 'orbit' ? t.telemetry.camFirstPerson : t.telemetry.camOrbit}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer ${
                    cameraMode === 'first_person'
                      ? 'bg-[#1c1917] text-white'
                      : 'hover:bg-[#1c1917]/8 text-[#3a342e]'
                  }`}
                >
                  {cameraMode === 'first_person' ? (
                    <Eye className="w-4 h-4" />
                  ) : (
                    <Orbit className="w-4 h-4" />
                  )}
                </button>
                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => orbitBy(-Math.PI / 4)}
                    title="Q"
                    className="w-8 h-7 rounded-xl hover:bg-[#1c1917]/8 text-[#3a342e] flex items-center justify-center transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => orbitBy(Math.PI / 4)}
                    title="E"
                    className="w-8 h-7 rounded-xl hover:bg-[#1c1917]/8 text-[#3a342e] flex items-center justify-center transition cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </div>
                <span className="h-px bg-[#1c1917]/8 mx-1" />
              </>
            )}
            <button
              type="button"
              onClick={() => zoomBy(1.16)}
              title={t.telemetry.zoomIn}
              className="w-8 h-8 rounded-xl hover:bg-[#1c1917]/8 text-[#3a342e] flex items-center justify-center transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(0.86)}
              title={t.telemetry.zoomOut}
              className="w-8 h-8 rounded-xl hover:bg-[#1c1917]/8 text-[#3a342e] flex items-center justify-center transition cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="h-px bg-[#1c1917]/8 mx-1" />
            <button
              type="button"
              onClick={recenterCamera}
              title={t.telemetry.recenter}
              className="w-8 h-8 rounded-xl hover:bg-[#1c1917]/8 text-[#d97757] flex items-center justify-center transition cursor-pointer"
            >
              <Crosshair className="w-4 h-4" />
            </button>
          </div>
          <div className="text-[10px] font-medium text-[#5c554c]/85 bg-[#fffcf7]/75 backdrop-blur-xs rounded-full px-2.5 py-0.5 border border-[#1c1917]/6">
            {is3D
              ? cameraMode === 'first_person'
                ? t.telemetry.fpCamHint
                : t.telemetry.rotateCamHint
              : t.dock.controlsHint}
          </div>
        </div>
      )}

      {/* Modern sporty driving dashboard, RPM dial, drift combo, lap timer & track radar minimap (desktop) */}
      {!buildMode && !isTouch && hud.drivingCar && (
        <CarHud
          data={hud.drivingCar}
          locale={locale}
          is3D={is3D}
          onCycleCamera={cycleCarCamPreset}
          onToggleHeadlights={toggleCarHeadlights}
          onHornChange={(on) => {
            if (on) gameAudioRef.current?.attachContext(audioEngine.ensureContext());
            gameAudioRef.current?.setHorn(on);
          }}
          onTeleportToTrack={teleportCarToTrack}
          onStartRaceCountdown={startCarRaceCountdown}
          onResetCar={resetCarOnTrack}
          onReturnToSchool={returnCarToSchool}
          onExitCar={() => exitCar()}
        />
      )}

      {/* Interactive proximity prompt (desktop only; mobile uses right-thumb action buttons in MobileTouchHud) */}
      {!buildMode && !isTouch && !hud.drivingCar && hud.nearCarId && (
        <div className="pointer-events-none fixed bottom-22 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2">
          <button
            type="button"
            onClick={() => hud.nearCarId && enterCar(hud.nearCarId)}
            className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-amber-300/40 bg-slate-900/92 px-4 py-1.5 text-xs font-bold text-white shadow-xl backdrop-blur-md transition hover:scale-[1.03] hover:bg-slate-800 cursor-pointer"
          >
            <span>🚗</span>
            <span>
              {(() => {
                const nearCarItem = mapRef.current.furniture.find((f) => f.id === hud.nearCarId);
                const carLabel = getCarDisplayName(nearCarItem?.kind ?? 'pride_car', locale);
                return locale === 'fa' ? `سوار ${carLabel} شوید` : `Drive ${carLabel}`;
              })()}
            </span>
            <kbd
              dir="ltr"
              className="rounded bg-amber-400/25 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-200"
            >
              E
            </kbd>
          </button>
          {hud.nearDoor && (
            <button
              type="button"
              onClick={() => hud.nearDoor && toggleDoorOpen(hud.nearDoor.id, false)}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-slate-900/88 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition hover:bg-slate-800 cursor-pointer"
            >
              <span>🚪</span>
              <span>
                {hud.nearDoor.isOpen
                  ? locale === 'fa'
                    ? 'بستن در'
                    : 'Close'
                  : locale === 'fa'
                    ? 'باز کردن در'
                    : 'Open'}
              </span>
              <kbd dir="ltr" className="rounded bg-white/18 px-1.5 py-0.5 text-[10px] font-bold">
                F
              </kbd>
            </button>
          )}
        </div>
      )}

      {!buildMode && !isTouch && !hud.drivingCar && !hud.nearCarId && hud.nearDoor && (
        <div className="pointer-events-none fixed bottom-22 left-1/2 z-30 -translate-x-1/2">
          <button
            type="button"
            onClick={() => hud.nearDoor && toggleDoorOpen(hud.nearDoor.id, false)}
            className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/25 bg-slate-900/88 px-4 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition hover:scale-[1.03] hover:bg-slate-800 cursor-pointer"
          >
            <span>🚪</span>
            <span>
              {hud.nearDoor.isOpen
                ? locale === 'fa'
                  ? 'بستن در'
                  : 'Close door'
                : locale === 'fa'
                  ? 'باز کردن در'
                  : 'Open door'}
            </span>
            <kbd
              dir="ltr"
              className="rounded bg-white/18 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white/95"
            >
              {hud.canSit || hud.isSitting ? 'F' : 'E'}
            </kbd>
          </button>
        </div>
      )}

      {/* Desktop sit / stand proximity pill in minimal play-only mode (since BottomDock is hidden) */}
      {isPlayOnly &&
        !isTouch &&
        !hud.drivingCar &&
        !hud.nearCarId &&
        !hud.nearDoor &&
        (hud.canSit || hud.isSitting) && (
          <div className="pointer-events-none fixed bottom-20 left-1/2 z-30 -translate-x-1/2">
            <button
              type="button"
              onClick={sitNearest}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/22 bg-[#181512]/82 px-4 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md hover:scale-[1.03] transition cursor-pointer"
            >
              <span>🪑</span>
              <span>
                {hud.isSitting
                  ? locale === 'fa'
                    ? 'بلند شدن'
                    : 'Stand up'
                  : locale === 'fa'
                    ? 'نشستن'
                    : 'Sit down'}
              </span>
              <kbd dir="ltr" className="rounded bg-white/18 px-1.5 py-0.5 text-[10px] font-bold">
                E
              </kbd>
            </button>
          </div>
        )}

      {/* Optional live FPS badge in full (builder/meeting) mode */}
      {!isPlayOnly && settings.showFps && liveFps > 0 && (
        <div
          dir="ltr"
          className={`pointer-events-none fixed bottom-4 left-4 z-30 rounded-full border border-white/15 bg-[#181512]/72 px-2.5 py-1 font-mono text-[11px] font-bold shadow-md backdrop-blur-md ${
            liveFps >= 50 ? 'text-emerald-300' : liveFps >= 32 ? 'text-amber-300' : 'text-rose-300'
          }`}
        >
          {liveFps} FPS
          {liveDpr > 0 ? ` · ${liveDpr.toFixed(2)}x` : ''}
          {settings.viewFrustumCulling && liveCulledPct > 0 ? ` · ${liveCulledPct}% culled` : ''}
        </div>
      )}

      {/* Minimal online play HUD (mic + graphics + leave + online pill) OR full Bottom Meeting Dock */}
      {isPlayOnly ? (
        <MinimalPlayHud
          locale={locale}
          isTouch={isTouch}
          micOn={micOn}
          pttActive={pttActive}
          micLevel={hud.micLevel}
          totalOnline={hud.peerItems.length + 1}
          connectionStatus={connectionStatus}
          voiceTransport={voiceTransport}
          graphics={{
            graphicsQuality: settings.graphicsQuality,
            shadowsEnabled: settings.shadowsEnabled,
            resolutionScale: settings.resolutionScale,
            showFps: settings.showFps,
            adaptiveDpr: settings.adaptiveDpr,
            fpsCap: settings.fpsCap,
            indoorLightingMode: settings.indoorLightingMode,
            frameGeneration: settings.frameGeneration,
            viewFrustumCulling: settings.viewFrustumCulling,
          }}
          fps={liveFps}
          culledPct={liveCulledPct}
          effectiveDpr={liveDpr}
          thirdPerson={cameraMode === 'orbit'}
          sfxEnabled={(settings.sfxVolume ?? 0.48) > 0.01}
          onToggleThirdPerson={toggleCameraMode}
          onToggleSfx={() =>
            updateSettings({ sfxVolume: (settings.sfxVolume ?? 0.48) > 0.01 ? 0 : 0.48 })
          }
          onChangeGraphics={(patch) => updateSettings(patch)}
          onToggleMic={() => void toggleMic()}
          onCopyInvite={handleCopyInvite}
          onLeave={onLeave}
        />
      ) : (
        <BottomDock
          t={t}
          locale={locale}
          voiceTransport={voiceTransport}
          micOn={micOn}
          pttActive={pttActive}
          micLevel={hud.micLevel}
          camOn={camOn}
          screenOn={screenOn}
          handRaised={handRaised}
          demoEnabled={demoEnabled}
          buildMode={buildMode}
          panelTab={panelTab}
          unreadChat={unreadChat}
          peerCount={hud.peerItems.length}
          canSit={hud.canSit && !buildMode}
          isSitting={hud.isSitting}
          onToggleMic={() => void toggleMic()}
          onToggleCam={() => void toggleCam()}
          onToggleScreen={() => void toggleScreen()}
          onReaction={triggerReaction}
          onToggleHand={toggleHand}
          onToggleDemo={toggleDemo}
          onToggleBuildMode={toggleBuildMode}
          onTogglePanel={handleTogglePanel}
          onOpenSettings={() => setSettingsOpen(true)}
          onSit={sitNearest}
          onLeave={onLeave}
        />
      )}

      {/* Enforce horizontal (landscape) phone holding after entering on mobile */}
      {isTouch && isPortrait && <LandscapeGuard locale={locale} onLeave={onLeave} />}

      {/* Live Screen / Whiteboard quick action bar (visible inside Café or near any whiteboard, works on desktop & mobile!) */}
      {!buildMode && !hud.drivingCar && !hud.nearCarId && hud.nearBoardId && (() => {
        const bId = hud.nearBoardId!;
        const bItem = map.furniture.find((f) => f.id === bId);
        const bState = liveBoards[bId] ?? null;
        const isCafeBig = bItem?.kind === 'screen' && bItem.w >= 140;
        const isLap = isMediaLaptopKind(bItem?.kind);
        const bLabel = isLap
          ? locale === 'fa'
            ? 'لپ‌تاپ پخش'
            : 'Media Laptop'
          : isCafeBig
            ? locale === 'fa'
              ? 'صفحه بزرگ کافه'
              : 'Café Big Screen'
            : locale === 'fa'
              ? 'تخته زنده'
              : 'Live Board';
        return (
          <div
            className={`pointer-events-none fixed left-1/2 z-30 -translate-x-1/2 ${
              isTouch ? 'top-14' : hud.nearDoor || hud.canSit || hud.isSitting ? 'bottom-32' : 'bottom-20'
            }`}
          >
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/22 bg-[#161412]/86 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl backdrop-blur-md">
              <button
                type="button"
                onClick={() => setOpenBoardModal({ boardId: bId, view: 'controls' })}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#d97757]/90 px-3 py-1 text-[11px] font-bold text-white hover:bg-[#e18464] transition cursor-pointer"
              >
                <span>{isLap ? '💻' : '📺'}</span>
                <span>
                  {bState
                    ? locale === 'fa'
                      ? `مدیریت ${bLabel}`
                      : `Manage ${bLabel}`
                    : isLap
                      ? locale === 'fa'
                        ? 'باز کردن لپ‌تاپ (سایت / تب / بلندگوها)'
                        : 'Open Laptop (Site / Tab / Speakers)'
                      : locale === 'fa'
                        ? `پخش سایت روی ${bLabel}`
                        : `Cast site on ${bLabel}`}
                </span>
                {!isTouch && (
                  <kbd dir="ltr" className="rounded bg-black/25 px-1.5 py-0.5 text-[10px] font-bold">
                    {hud.nearDoor || hud.canSit || hud.isSitting ? 'G' : 'E'}
                  </kbd>
                )}
              </button>
              {bState && (bState.mode === 'url' || bState.presenterId !== selfId) && (
                <button
                  type="button"
                  onClick={() => toggleBoardMute(bId)}
                  title={
                    mutedBoards[bId]
                      ? locale === 'fa'
                        ? 'وصل صدای صفحه'
                        : 'Unmute screen audio'
                      : locale === 'fa'
                        ? 'بی‌صدا کردن صفحه'
                        : 'Mute screen audio'
                  }
                  className="inline-flex items-center justify-center rounded-full border border-white/20 bg-white/12 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/22 transition cursor-pointer"
                >
                  {mutedBoards[bId] ? '🔇' : '🔊'}
                </button>
              )}
              {bState && bState.mode === 'screen' && bState.presenterId === selfId && localScreenHasAudio && (
                <button
                  type="button"
                  onClick={() => {
                    const tr = localScreenAudioTrackRef.current;
                    if (!tr) return;
                    void audioEngine.resume();
                    const next = !localScreenMonitorRef.current;
                    localScreenMonitorRef.current = next;
                    setLocalScreenMonitor(next);
                    if (next) {
                      audioEngine.attachScreenAudio(selfRef.current.id, new MediaStream([tr]));
                    } else {
                      audioEngine.detachScreenAudio(selfRef.current.id);
                    }
                  }}
                  title={
                    localScreenMonitor
                      ? locale === 'fa'
                        ? 'قطع صدای بلندگوها برای خودتان'
                        : 'Stop in-game monitoring of your tab'
                      : locale === 'fa'
                        ? 'پخش صدای تب از بلندگوهای بازی برای خودتان'
                        : 'Hear your shared tab spatially from the speakers'
                  }
                  className={`inline-flex items-center justify-center rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    localScreenMonitor
                      ? 'border-emerald-400/45 bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/35'
                      : 'border-white/20 bg-white/12 text-white hover:bg-white/22'
                  }`}
                >
                  {localScreenMonitor ? '🔊' : '🔇'}
                </button>
              )}
              {bState && (
                <button
                  type="button"
                  onClick={() => setOpenBoardModal({ boardId: bId, view: 'theater' })}
                  className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/12 px-3 py-1 text-[11px] font-semibold text-white hover:bg-white/22 transition cursor-pointer"
                >
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
                  <span>{locale === 'fa' ? 'بزرگ‌نمایی' : 'Expand'}</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Live Screen / Whiteboard Cast & Theater Modal */}
      {openBoardModal && (() => {
        const bId = openBoardModal.boardId;
        const bItem = map.furniture.find((f) => f.id === bId);
        const isCafeBig = bItem?.kind === 'screen' && bItem.w >= 140;
        const isLap = isMediaLaptopKind(bItem?.kind);
        const speakerCount = map.furniture.filter((f) => isSpeakerKind(f.kind)).length;
        const title =
          (locale === 'fa' ? bItem?.labelFa : bItem?.labelEn) ||
          (isLap
            ? locale === 'fa'
              ? 'لپ‌تاپ پخش و کنترل بلندگوها 💻'
              : 'Media Laptop & PA Control 💻'
            : isCafeBig
              ? locale === 'fa'
                ? 'صفحه نمایش بزرگ کافه ☕'
                : 'Café Live Big Screen ☕'
              : locale === 'fa'
                ? 'تخته وایت‌برد زنده'
                : 'Live Whiteboard');
        const activeBoardState = liveBoards[bId] ?? null;
        const rStreams = new Map<string, MediaStream>();
        for (const [pid, m] of remoteMediaRef.current.entries()) {
          if (m.screenStream) rStreams.set(pid, m.screenStream);
        }
        const remoteHasScreenAudio = Boolean(
          activeBoardState?.mode === 'screen' &&
            activeBoardState.presenterId !== selfId &&
            (remoteMediaRef.current.get(activeBoardState.presenterId)?.screenAudioStream ||
              audioEngine.hasScreenAudio(activeBoardState.presenterId)),
        );
        return (
          <LiveBoardModal
            locale={locale}
            boardId={bId}
            boardTitle={title}
            state={activeBoardState}
            selfId={selfId}
            resolution={boardResolution}
            onChangeResolution={setBoardResolution}
            localScreenStream={localScreenStreamRef.current}
            remoteScreenStreams={rStreams}
            fallbackFrameUrl={boardFallbackFrames[bId] ?? boardFallbackFramesRef.current[bId]}
            boardMuted={Boolean(mutedBoards[bId])}
            onToggleBoardMute={() => toggleBoardMute(bId)}
            hasScreenAudio={remoteHasScreenAudio}
            isLaptop={isLap}
            speakerCount={speakerCount}
            localScreenHasAudio={localScreenHasAudio}
            localMonitorAudio={localScreenMonitor}
            onToggleLocalMonitorAudio={() => {
              const tr = localScreenAudioTrackRef.current;
              if (!tr) return;
              void audioEngine.resume();
              const next = !localScreenMonitorRef.current;
              localScreenMonitorRef.current = next;
              setLocalScreenMonitor(next);
              if (next) {
                audioEngine.attachScreenAudio(selfRef.current.id, new MediaStream([tr]));
              } else {
                audioEngine.detachScreenAudio(selfRef.current.id);
              }
            }}
            externalIframeHost={is3D && !buildMode}
            onTheaterSlotEl={(el) => {
              theaterIframeSlotRef.current = el;
            }}
            onViewChange={(nextView) => {
              setOpenBoardModal((prev) =>
                prev && prev.boardId === bId && prev.view !== nextView
                  ? { ...prev, view: nextView }
                  : prev,
              );
            }}
            initialView={openBoardModal.view}
            onCastUrl={castBoardUrl}
            onStartScreenCast={startBoardScreenCast}
            onStopCast={stopBoardCast}
            onClose={() => setOpenBoardModal(null)}
          />
        );
      })()}

      {/* Audio & Map Settings Modal (disabled in minimal play-only mode) */}
      {!isPlayOnly && (
        <SettingsModal
          locale={locale}
          t={t}
          open={settingsOpen}
          settings={settings}
          currentMapId={mapId}
          hasTurn={hasTurn}
          voiceTransport={voiceTransport}
          thirdPerson={cameraMode === 'orbit'}
          onToggleThirdPerson={toggleCameraMode}
          onChange={(patch) => updateSettings(patch)}
          onSelectMic={(id) => void selectMicDevice(id)}
          onSwitchMap={handleSwitchMap}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
};

function draw2DBuilderOverlay(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  dpr: number,
  cam: { x: number; y: number; zoom: number },
  preview: BuilderPreview3D,
  opts?: {
    ppm: number;
    walls?: WallSegment[];
    resizeBounds: { rect: RoomRect; kind: 'room' | 'floor' | 'zone' } | null;
    hoveredCorner: RectCorner | null;
    activeCorner: RectCorner | null;
    openHighlights?: OpenedWallHighlight[];
  },
) {
  const hasHandles = Boolean(opts?.resizeBounds);
  if (preview.kind === 'none' && !hasHandles) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(vw / 2, vh / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  const drawOpenBars = (segs: OpenedWallHighlight[]) => {
    if (segs.length === 0) return;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = Math.max(12, 14 / Math.max(0.45, cam.zoom));
    ctx.lineCap = 'round';
    ctx.setLineDash([]);
    for (const s of segs) {
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.strokeStyle = '#D1FAE5';
    ctx.lineWidth = Math.max(3, 4 / Math.max(0.45, cam.zoom));
    ctx.setLineDash([8, 6]);
    for (const s of segs) {
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.restore();
  };

  if (preview.kind !== 'none') {
    ctx.globalAlpha = 0.65;
    if (preview.kind === 'wall') {
      ctx.strokeStyle = '#D97757';
      ctx.lineWidth = preview.thickness;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(preview.x1, preview.y1);
      ctx.lineTo(preview.x2, preview.y2);
      ctx.stroke();
    } else if (preview.kind === 'rect') {
      ctx.fillStyle = preview.color;
      ctx.fillRect(preview.x, preview.y, preview.w, preview.h);
      ctx.strokeStyle = '#D97757';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(preview.x, preview.y, preview.w, preview.h);
    } else if (preview.kind === 'plaster' && opts?.walls) {
      const idx = opts.walls.findIndex((x) => x.id === preview.wallId);
      if (idx >= 0) {
        const wl = opts.walls[idx];
        const { joins } = computeWallCornerJoins(opts.walls);
        const fr = getEffectiveWallFrame(wl, joins[idx]);
        const sSign = preview.side === 'back' ? -1 : 1;
        const bandW = Math.max(7, wl.thickness * 0.48);
        const off = wl.thickness * 0.5 + bandW * 0.5;
        const ox = fr.frontNx * off * sSign;
        const oy = fr.frontNy * off * sSign;
        const u1 = Math.max(0, Math.min(1, Math.min(preview.u1, preview.u2)));
        const u2 = Math.max(0, Math.min(1, Math.max(preview.u1, preview.u2)));
        const px1 = fr.effX1 + fr.ux * (fr.effLenPx * u1) + ox;
        const py1 = fr.effY1 + fr.uy * (fr.effLenPx * u1) + oy;
        const px2 = fr.effX1 + fr.ux * (fr.effLenPx * u2) + ox;
        const py2 = fr.effY1 + fr.uy * (fr.effLenPx * u2) + oy;
        const isScrape = preview.mode === 'scrape';

        ctx.save();
        ctx.lineCap = 'butt';
        ctx.globalAlpha = preview.isHover ? 0.5 : 0.92;
        ctx.strokeStyle = isScrape ? '#DC2626' : '#10B981';
        ctx.lineWidth = bandW + 4;
        ctx.beginPath();
        ctx.moveTo(px1, py1);
        ctx.lineTo(px2, py2);
        ctx.stroke();

        ctx.strokeStyle = isScrape ? '#FCA5A5' : preview.color;
        ctx.lineWidth = bandW;
        ctx.beginPath();
        ctx.moveTo(px1, py1);
        ctx.lineTo(px2, py2);
        ctx.stroke();

        if (preview.isHover && typeof preview.cursorU === 'number') {
          const cx = fr.effX1 + fr.ux * (fr.effLenPx * preview.cursorU) + ox;
          const cy = fr.effY1 + fr.uy * (fr.effLenPx * preview.cursorU) + oy;
          ctx.globalAlpha = 1;
          ctx.fillStyle = isScrape ? '#DC2626' : '#10B981';
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(6, 7 / Math.max(0.45, cam.zoom)), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    } else if (preview.kind === 'room') {
      ctx.fillStyle = preview.floorColor;
      ctx.fillRect(preview.x, preview.y, preview.w, preview.h);
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 10;
      ctx.strokeRect(preview.x, preview.y, preview.w, preview.h);
      const hasOpen = Boolean(preview.openedSegments && preview.openedSegments.length > 0);
      ctx.strokeStyle = hasOpen ? '#10B981' : '#D97757';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 5]);
      ctx.strokeRect(preview.x, preview.y, preview.w, preview.h);
      if (preview.openedSegments && preview.openedSegments.length > 0) {
        drawOpenBars(preview.openedSegments);
      }
    } else if (preview.kind === 'furniture') {
      const f = preview.item;
      ctx.fillStyle = f.color ?? '#C49A6C';
      ctx.strokeStyle = '#D97757';
      ctx.lineWidth = 2;
      if (isCircularFurniture(f)) {
        ctx.beginPath();
        ctx.arc(f.x, f.y, Math.max(8, f.w / 2), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.save();
        ctx.translate(f.x + f.w / 2, f.y + f.h / 2);
        ctx.rotate(f.rotation ?? 0);
        ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
        ctx.restore();
      }
      if (preview.autoSeats) {
        for (const s of preview.autoSeats) {
          ctx.fillStyle = s.color ?? '#A97F56';
          ctx.beginPath();
          ctx.arc(s.x, s.y, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    } else if (preview.kind === 'seat') {
      ctx.fillStyle = preview.seat.color ?? '#46423D';
      ctx.strokeStyle = '#D97757';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(preview.seat.x, preview.seat.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Draggable corner resize handles for the currently selected room / floor / zone
  if (opts?.resizeBounds) {
    const r = opts.resizeBounds.rect;
    const invZ = 1 / Math.max(0.35, cam.zoom);
    const hasOpens = Boolean(opts.openHighlights && opts.openHighlights.length > 0);

    ctx.globalAlpha = 1;
    ctx.strokeStyle = hasOpens ? '#10B981' : '#F97316';
    ctx.lineWidth = 2.6 * invZ;
    ctx.setLineDash([7 * invZ, 5 * invZ]);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.setLineDash([]);

    if (opts.openHighlights && opts.openHighlights.length > 0) {
      drawOpenBars(opts.openHighlights);
    }

    const corners: RectCorner[] = ['nw', 'ne', 'sw', 'se'];
    for (const c of corners) {
      const p = getRoomCornerPos(r, c);
      const isAct = opts.activeCorner === c;
      const isHov = opts.hoveredCorner === c || isAct;
      const rad = (isHov ? 11.5 : 8.8) * invZ;
      ctx.fillStyle = isAct ? '#10B981' : isHov ? '#FBBF24' : '#EA580C';
      ctx.strokeStyle = isHov ? '#1C1917' : '#FFFFFF';
      ctx.lineWidth = 3 * invZ;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}
