import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LightingMood, LiveBoardState, PeerState, ReactionEvent } from '../../shared/protocol';
import {
  PHOTO_FRAME_FINISHES,
  PHOTO_MAT_DEFAULT,
  PHOTO_MAT_NONE,
  sanitizePhotoImageUrl,
} from '../../shared/photoFrame';
import {
  computeQuadCssMatrix3d,
  isLiveBoardKind,
  parseLiveBoardUrl,
} from './liveBoard';
import { resolveThirdPersonCamera } from './cameraCollision';
import type { CarDriveState } from './carPhysics';
import { isDrivableCarKind } from './carPhysics';
import { buildPride131Model } from './pride131Model';
import { buildIranCarModel } from './iranCarsModel';
import { getDriftTrackSpec, hasDriftTrack } from './driftTrack';
import { buildDriftTrack3D, type DriftTrack3DHandle } from './driftTrack3d';
import {
  buildViewCullingStats,
  selectLazyStreamBatch,
  ViewFrustumTester,
  type LazyStreamCandidate,
  type ViewCullingStats,
} from './viewCulling';
import iranLionSunFlagUrl from '../assets/iran-lion-sun-flag.png';
import { SkyCubeBaker } from './skyCubeBaker';
import { CameraTimewarpFG } from './timewarpFG';
import {
  buildIndoorLightingIndex,
  computeLightingRigTargets,
  createAdaptiveDprState,
  detectRecommendedDeviceQuality,
  sampleIndoorLighting,
  stepAdaptiveDpr,
  type AdaptiveDprState,
  type IndoorLightingIndex,
  type IndoorLightingMode,
} from './indoorLighting';
import {
  detectEnclosedRooms,
  findEnclosedRoomAt,
  findRoomForFurniture,
  type EnclosedRoom,
  type RoomCullingIndex,
} from './roomCulling';
import type { Locale } from '../i18n/translations';
import type {
  FloorRegion,
  FloorSurfaceType,
  FurnitureItem,
  MapDefinition,
  MapZone,
  SeatPoint,
  StoryLevel,
  WallFaceFinish,
  WallMaterial,
  WallPlasterSide,
  WallSegment,
  ZoneKind,
} from '../maps/types';
import {
  DEFAULT_PILLAR_BRICK_COLOR,
  elevationToStoryLevel,
  findSupportingLowerWallTopY,
  getBalconyOpenSide,
  getBalconyParapetHeightM,
  getBalconyWorldBaseY,
  getDaisHeightM,
  getFloorElevation,
  getFloorSlabBaseElevation,
  getMapPxPerMeter,
  getPillarHeightM,
  getStoryBaseY,
  getStoryBuildPlaneY,
  getWallBaseElevation,
  getWallEffectiveHeightM,
  getWallMountBaseElevation,
  getWallWorldBaseY,
  hasStackedUpperWall,
  hasWallOrClosedDoorBetween,
  isCircularFurniture,
  LEVEL_HEIGHT_M,
  PX_PER_METER,
  STAIR_FLIGHT_RISE_M,
  type AcousticLink,
} from './geometry';
import type { Waypoint } from './pathfinding';
import {
  computeWallCornerJoins,
  findDoorFlankingWallLintel,
  getRoomCornerPos,
  getWallPlasterVerticalBounds,
  isDaisOrStageKind,
  isDoorKind,
  isRadiatorKind,
  isWallPlasterable,
  matchesEraseFilter,
  mergeRoomWalls,
  type AngledCornerPost,
  type DoorSide,
  type EraseFilter,
  type HitTarget,
  type OpenedWallHighlight,
  type RectCorner,
  type RoomRect,
  type WallEndJoin,
  type WallFacePick,
} from './builderCatalog';
import type { RenderDemoSource, RenderPeer } from './canvasRenderer';
import {
  buildBarkPBR,
  buildBrickWallPBR,
  buildCeilingTilePBR,
  buildCementWallPBR,
  buildClockFaceTexture,
  buildCloudPuffTexture,
  buildCorkTexture,
  buildFabricBumpTexture,
  buildFloorPBR,
  buildGlobeTexture,
  buildHighResBoardTexture,
  buildPitchOverlayTexture,
  buildPlasterPBR,
  buildNormalMapFromBumpTexture,
  buildRealisticSkyShaderMaterial,
  buildSportsNetTexture,
  buildRuledPaperTexture,
  buildSunbeamTexture,
  buildWoodGrainPBR,
  type PBRTextureSet,
} from './proceduralTextures';

export type CameraMode = 'orbit' | 'first_person';

export interface Camera3DState {
  mode: CameraMode;
  targetX: number; // map px
  targetY: number; // map px
  yaw: number; // 0 = looking north (-Z)
  pitch: number; // orbit elevation (0.32..1.38 rad)
  distance: number; // orbit distance in meters (5..44)
  fpPitch: number; // first-person look up/down (-0.45..0.45)
  followSelf: boolean;
}

export type BuilderPreview3D =
  | { kind: 'none' }
  | {
      kind: 'wall';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      thickness: number;
      material: WallMaterial;
      color?: string;
      heightM?: number;
      level?: StoryLevel;
      baseElevM?: number;
      invalid?: boolean;
      invalidReason?: string;
    }
  | { kind: 'furniture'; item: FurnitureItem; autoSeats?: SeatPoint[]; invalid?: boolean; invalidReason?: string }
  | { kind: 'seat'; seat: SeatPoint; invalid?: boolean; invalidReason?: string }
  | {
      kind: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      mode: 'floor' | ZoneKind;
      level?: StoryLevel;
      elevM?: number;
      invalid?: boolean;
      invalidReason?: string;
    }
  | {
      kind: 'room';
      x: number;
      y: number;
      w: number;
      h: number;
      wallMaterial: WallMaterial;
      wallColor?: string;
      wallHeightM?: number;
      floorColor: string;
      doorSide: DoorSide;
      withWindows: boolean;
      autoMerge?: boolean;
      openedSegments?: OpenedWallHighlight[];
      level?: StoryLevel;
      invalid?: boolean;
      invalidReason?: string;
      elevM?: number;
    }
  | {
      kind: 'plaster';
      wallId: string;
      side: WallPlasterSide;
      u1: number;
      u2: number;
      v1: number;
      v2: number;
      color: string;
      finish?: WallFaceFinish;
      mode: 'apply' | 'scrape';
      /** True while merely hovering before drag starts */
      isHover?: boolean;
      cursorU?: number;
    };

export interface World3DRenderParams {
  map: MapDefinition;
  mapVersion: number;
  locale: Locale;
  timeSec: number;
  cameraState: Camera3DState;
  self: RenderPeer;
  selfElevM?: number;
  /** Smooth first-person landing knee-bend dip in meters (>= 0, subtracted from eye height) */
  selfLandDipM?: number;
  peers: RenderPeer[];
  demoEnabled: boolean;
  demoSources: RenderDemoSource[];
  path: Waypoint[];
  clickRipple: { x: number; y: number; startedAt: number } | null;
  reactions: ReactionEvent[];
  nearestSeat: SeatPoint | null;
  hearingRadius: number;
  showHearingRing: boolean;
  showAcousticRays: boolean;
  hoveredPeerId: string | null;
  buildMode: boolean;
  buildLevel?: StoryLevel;
  showUpperFloor?: boolean;
  builderPreview: BuilderPreview3D;
  selectedTarget: HitTarget | null;
  eraseHoverTarget: HitTarget | null;
  resizeRoomBounds?: { rect: RoomRect; kind: 'room' | 'floor' | 'zone' } | null;
  hoveredCorner?: RectCorner | null;
  activeResizeCorner?: RectCorner | null;
  resizeOpenHighlights?: OpenedWallHighlight[];
  /** Currently driven car physics state (updated smoothly on GPU with zero rebuild) */
  activeCar?: CarDriveState | null;
  /** Active camera preset while driving ('cockpit' & 'hood' use first_person, 'chase_near'/'chase_far' use orbit) */
  carCamPreset?: 'cockpit' | 'hood' | 'chase_near' | 'chase_far';
  /** Manual headlight toggle while driving (null = automatic from mood) */
  carHeadlightsOn?: boolean | null;
  /** Live countdown state for the outdoor Drift & Race Circuit Start/Finish gantry lights */
  raceCountdownPhase?: 'idle' | '3' | '2' | '1' | 'go';
}

interface AvatarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  upperBody: THREE.Group;
  headGroup: THREE.Group;
  torsoMat: THREE.MeshStandardMaterial;
  sleeveMat: THREE.MeshStandardMaterial;
  armL: THREE.Group;
  armR: THREE.Group;
  forearmL: THREE.Group;
  forearmR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  lowerLegL: THREE.Group;
  lowerLegR: THREE.Group;
  eyeL: THREE.Group;
  eyeR: THREE.Group;
  mouthMesh: THREE.Mesh;
  videoDisc: THREE.Mesh;
  videoMat: THREE.MeshBasicMaterial;
  videoTex: THREE.VideoTexture | null;
  videoSourceEl: HTMLVideoElement | null;
  headphoneGroup: THREE.Group;
  emojiSprite: THREE.Sprite;
  emojiKey: string;
  labelSprite: THREE.Sprite;
  labelKey: string;
  waveRings: THREE.Mesh[];
  hoverRing: THREE.Mesh;
  lastColor: string;
  lastX: number;
  lastZ: number;
  walkPhase: number;
  animSeed: number;
  smoothSpeed: number;
  visualFacing: number;
  turnVel: number;
  sitBlend: number;
  talkBlend: number;
  handBlend: number;
  smoothMouthY: number;
  smoothMouthW: number;
  lookYaw: number;
  lookPitch: number;
  targetLookYaw: number;
  targetLookPitch: number;
  nextLookAt: number;
  isTeacher: boolean;
  /** 0 → on the ground, 1 → fully airborne (drives the tucked-leg jump pose) */
  jumpBlend: number;
}

interface AnimatedFountain {
  ripples: THREE.Mesh[];
  drops: THREE.Mesh[];
  baseY: number;
}

interface AnimatedFirepit {
  flames: THREE.Mesh[];
  light: THREE.PointLight;
  baseIntensity: number;
}

interface CarRig3D {
  id: string;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontSteerPivots: THREE.Group[];
  wheelSpinGroups: THREE.Group[];
  steeringWheelPivot?: THREE.Group;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  rearAxleX: number;
  halfTrackZ: number;
  wheelRadius: number;
  baseY: number;
  glassMat?: THREE.MeshStandardMaterial;
  rearGlassMat?: THREE.MeshStandardMaterial;
  baseGlassOpacity?: number;
  baseRearGlassOpacity?: number;
  headlightMats?: THREE.MeshStandardMaterial[];
  baseHeadlightEmissive?: number[];
  driverHeadrest?: THREE.Object3D;
  driverEyeLocal?: { x: number; y: number; z: number };
  hoodCamLocal?: { x: number; y: number; z: number };
}

interface DriftSmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale0: number;
}

interface AnimatedFlag {
  mesh: THREE.Mesh;
  baseX: Float32Array;
  baseY: Float32Array;
  width: number;
  phase: number;
}

interface ReactionSpriteEntry {
  sprite: THREE.Sprite;
  emoji: string;
}

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false });
    return Boolean(gl);
  } catch {
    return false;
  }
}

export class World3DEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // Lighting rig
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly lampLights: THREE.PointLight[] = [];
  /** Pooled shadow-free indoor ceiling lights moved smoothly to the 2 nearest hallway/classroom troffers */
  private readonly indoorLightPool: THREE.PointLight[] = [];
  /** Subtle short-range fill attached near player only while indoors so dim classrooms remain readable */
  private readonly playerFillLight: THREE.PointLight;
  /** Batched InstancedMesh indoor FX: ceiling troffers, glow halos, window light pools, wall-floor AO & contact shadows */
  private readonly indoorFxGroup = new THREE.Group();
  private windowPoolMat: THREE.MeshBasicMaterial | null = null;
  private trofferGlowMat: THREE.MeshBasicMaterial | null = null;
  private trofferLedMat: THREE.MeshStandardMaterial | null = null;
  private indoorIndex: IndoorLightingIndex | null = null;
  private indoorLightingMode: IndoorLightingMode = 'dim';
  private adaptiveDprEnabled = true;
  private adaptiveDprState: AdaptiveDprState = createAdaptiveDprState(1);
  private smoothedIndoor = 0;
  private smoothedNearWin = 0;
  private readonly tmpColSky = new THREE.Color();
  private readonly tmpColGnd = new THREE.Color();
  private readonly tmpColFog = new THREE.Color();
  private readonly tmpColFill = new THREE.Color();
  private readonly tmpCullBox = new THREE.Box3();
  private readonly tmpCullSize = new THREE.Vector3();
  private readonly tmpWorldPos = new THREE.Vector3();
  private readonly viewFrustum = new ViewFrustumTester();
  private viewFrustumCulling = true;
  private deferPhotoFrameLoads = false;
  private streamWarmupFrames = 0;
  private viewCullingStats: ViewCullingStats = buildViewCullingStats(0, 0, 0);
  private readonly staticChunks: Array<{
    group: THREE.Group;
    cx: number;
    cz: number;
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
    level: StoryLevel;
  }> = [];
  private readonly archChunks: Array<{
    group: THREE.Group;
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
    level: StoryLevel;
  }> = [];
  private readonly lazyOutdoorChunks: Array<{
    key: string;
    group: THREE.Group;
    level: StoryLevel;
    cx: number;
    cz: number;
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
    pendingCount: number;
    built: boolean;
    visible: boolean;
    materialize: () => void;
  }> = [];
  private readonly lazyCars = new Map<
    string,
    {
      id: string;
      cx: number;
      cy: number;
      heading: number;
      level: StoryLevel;
      elevY: number;
      built: boolean;
      materialize: () => void;
    }
  >();
  private lazyDriftTrack: {
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
    cx: number;
    cz: number;
    built: boolean;
    materialize: () => void;
  } | null = null;
  private readonly lazyPhotoFrames: Array<{
    id: string;
    mesh: THREE.Mesh;
    geo: THREE.PlaneGeometry;
    mat: THREE.MeshStandardMaterial;
    url: string;
    boxAspect: number;
    loaded: boolean;
  }> = [];
  private readonly minAdaptiveDpr = 0.52;
  private targetFpsCap: 0 | 30 | 60 = 0;
  private autoLowShaderActive = false;
  private autoShadowDownscaled = false;
  private readonly doorOpenFallbackMap = new Map<string, boolean>();
  private lastSkyUpdateSec = -10;
  private lastLightCullSec = -10;
  private shadersCompiledOnce = false;
  private ecoLambertActive = false;
  private readonly originalPbrMats = new WeakMap<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private readonly ecoLambertCache = new Map<string, THREE.MeshLambertMaterial>();
  private readonly closedRoomIds = new Set<string>();

  // Scene groups
  private readonly envRT: THREE.WebGLRenderTarget | null = null;
  private readonly skyDomeMesh: THREE.Mesh;
  private readonly skyShaderMat: THREE.ShaderMaterial;
  private skyBaker: SkyCubeBaker | null = null;
  private readonly indoorBgColor = new THREE.Color('#232220');
  private readonly moodBgColor = new THREE.Color('#DCE9F2');
  private readonly timewarpFg: CameraTimewarpFG;
  private frameGenEnabled = false;
  private readonly texImageIds = new WeakMap<object, number>();
  private nextTexImageId = 1;
  private readonly canonicalTexCache = new Map<string, THREE.Texture>();
  private readonly pathLineMaxVerts = 256;
  private pathLinePosAttr: THREE.BufferAttribute | null = null;
  private readonly tmpCamFwd = new THREE.Vector3();
  private readonly tmpBoardCenter = new THREE.Vector3();
  private readonly tmpBoardNormal = new THREE.Vector3();
  private readonly tmpBoardQuat = new THREE.Quaternion();
  private readonly tmpBoardCorners = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  private photoFrameTexCache = new Map<
    string,
    {
      tex: THREE.CanvasTexture;
      loaded: boolean;
      failed: boolean;
      aspect: number;
      listeners: Set<() => void>;
    }
  >();
  private photoFramePlaceholderTex: THREE.CanvasTexture | null = null;
  private boardScreens = new Map<
    string,
    {
      id: string;
      kind: string;
      mesh: THREE.Mesh;
      widthM: number;
      heightM: number;
      defaultMat: THREE.MeshStandardMaterial;
      activeMat: THREE.MeshBasicMaterial | null;
      activeTex: THREE.Texture | null;
      activeKey: string;
      videoEl: HTMLVideoElement | null;
      audioEl: HTMLAudioElement | null;
      canvasEl: HTMLCanvasElement | null;
      canvasCtx: CanvasRenderingContext2D | null;
      lastFrameUrl: string;
      worldX: number;
      worldY: number;
      level: StoryLevel;
    }
  >();
  private idleCinemaTex: THREE.CanvasTexture | null = null;
  private readonly cloudGroup = new THREE.Group();
  private readonly cloudSprites: Array<{
    sprite: THREE.Sprite;
    angle: number;
    radius: number;
    baseY: number;
    speed: number;
    baseOpacity: number;
  }> = [];
  private readonly horizonHillsGroup = new THREE.Group();
  private readonly hillMats: THREE.MeshBasicMaterial[] = [];
  private readonly surroundMesh: THREE.Mesh;
  private readonly mapGroup = new THREE.Group();
  private wallFaceRecords = new Map<
    string,
    {
      wall: WallSegment;
      join: WallEndJoin;
      group: THREE.Object3D;
      lenM: number;
      thickM: number;
      effLenPx: number;
      baseY: number;
      topY: number;
      levelY: number;
    }
  >();
  private readonly upperFloorGroup = new THREE.Group();
  private readonly rooftopGroup = new THREE.Group();
  private readonly roofMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly fpCeilingGroup = new THREE.Group();
  private readonly dimBracketGroup = new THREE.Group();
  private readonly zoneHighlightGroup = new THREE.Group();
  private readonly gridGroup = new THREE.Group();
  private readonly overlayGroup = new THREE.Group();
  private readonly acousticGroup = new THREE.Group();
  private readonly avatarGroup = new THREE.Group();
  private readonly beaconGroup = new THREE.Group();
  private readonly reactionGroup = new THREE.Group();
  private readonly previewGroup = new THREE.Group();
  private readonly selectionGroup = new THREE.Group();
  private readonly cornerHandlesGroup = new THREE.Group();

  // Persistent reusable overlay visuals
  private readonly hearingRingMesh: THREE.Mesh;
  private readonly hearingDiscMesh: THREE.Mesh;
  private readonly stagePulseMesh: THREE.Mesh;
  private readonly seatRingMesh: THREE.Mesh;
  private readonly clickRippleMesh: THREE.Mesh;
  private pathLine: THREE.Line | null = null;
  private pathGoalMesh: THREE.Mesh;

  // Caches & pools
  private readonly textureCache = new Map<string, THREE.CanvasTexture>();
  private readonly pbrCache = new Map<string, PBRTextureSet>();
  private readonly labelTexCache = new Map<string, THREE.CanvasTexture>();
  private maxAniso: number;
  private readonly avatarRigs = new Map<string, AvatarRig>();
  private readonly reactionSprites = new Map<string, ReactionSpriteEntry>();
  private readonly beaconLabels = new Map<string, THREE.Group>();

  // Animated map props
  private fountains: AnimatedFountain[] = [];
  private firepits: AnimatedFirepit[] = [];
  private vinylDiscs: THREE.Object3D[] = [];
  private speakerRigs: Array<{
    woofer: THREE.Mesh;
    ledMat: THREE.MeshStandardMaterial;
    accentColor: string;
  }> = [];
  private speakersActive = false;
  private speakersLevel = 0;
  private wavingFlags: AnimatedFlag[] = [];
  private lampBulbs: THREE.MeshStandardMaterial[] = [];

  private builtKey = '';
  private doorAnimEntries: Array<{
    id: string;
    targetOpen: boolean;
    pivots: Array<{ pivot: THREE.Group; openAngle: number }>;
  }> = [];
  private doorAnimById = new Map<
    string,
    { id: string; targetOpen: boolean; pivots: Array<{ pivot: THREE.Group; openAngle: number }> }
  >();
  private doorAnimProgress = new Map<string, number>();
  private activeDoorAnims = 0;

  // Performance pools & throttled dynamic shadow state
  private sharedMaterialPool = new Map<string, THREE.MeshStandardMaterial>();
  private sharedMaterialSet = new Set<THREE.Material>();
  private graphicsQuality: 'eco' | 'balanced' | 'high' = 'balanced';
  private shadowsEnabled = true;
  private resolutionScale: number | undefined = undefined;
  private remoteCarShadowHash = '';
  // Automatic per-room lazy loading & door-portal occlusion culling (closed classrooms aren't built or drawn!)
  private roomCullingIndex: RoomCullingIndex | null = null;
  private lazyRooms: Array<{
    room: EnclosedRoom;
    group: THREE.Group;
    pendingCount: number;
    built: boolean;
    visible: boolean;
    closeAfterSec: number;
    /** Incrementally builds the room with a strict per-frame time budget; returns true when fully baked. */
    materializeStep: (budgetMs: number) => boolean;
    /** Builds the whole room in one shot (only used when the player already stands inside it). */
    materialize: () => void;
    /** Keep-alive countdown while the room is still time-slicing in across frames. */
    buildHoldSec?: number;
  }> = [];
  /** Classrooms currently being time-sliced in over several frames (door swing overlaps the build). */
  private roomsBuilding = new Set<number>();
  /** O(1) doorway centre lookup (map px) used by the door-portal line-of-sight culling. */
  private doorPortalCenters = new Map<string, { x: number; y: number }>();
  private readonly peerLastElev = new Map<string, number>();
  private lastWidth = 0;
  private lastHeight = 0;
  private lastDpr = 0;
  private shadowDirty = true;
  private forceShadowNow = true;
  private lastShadowUpdateSec = -10;
  private lastShadowActorHash = '';
  private lastPathHash = '';
  private readonly pathLineMat = new THREE.LineBasicMaterial({
    color: '#D97757',
    transparent: true,
    opacity: 0.72,
  });
  private readonly tmpNdc = new THREE.Vector2();

  // Drivable Iranian car rigs + 2-draw-call pooled drift FX (skid marks & tire smoke)
  private carRigMap = new Map<string, CarRig3D>();
  private driftTrackHandle: DriftTrack3DHandle | null = null;
  private activeCockpitCarId: string | null = null;
  private carHeadlightBeam: THREE.SpotLight | null = null;
  private carHeadlightTarget: THREE.Object3D | null = null;
  private smoothCarLookApex = 0;
  private smoothCarFov = 63;
  private readonly skidMesh: THREE.InstancedMesh;
  private readonly skidMax = 480;
  private skidCursor = 0;
  private skidCount = 0;
  private skidEmitAcc = 0;
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly smokeMax = 72;
  private smokeCursor = 0;
  private smokeEmitAcc = 0;
  private readonly smokeParticles: DriftSmokeParticle[] = [];
  private smokeActiveCount = 0;
  private readonly fxDummy = new THREE.Object3D();
  private ppm = PX_PER_METER;
  private s = 1 / PX_PER_METER;
  private isCompactScale = false;
  private lastRenderSec = Number.NaN;
  private smoothYaw = Number.NaN;
  private smoothFpPitch = Number.NaN;
  private smoothOrbitPitch = Number.NaN;
  private smoothOrbitDist = Number.NaN;
  private smoothTargetX = Number.NaN;
  private smoothTargetZ = Number.NaN;
  private smoothTargetY = Number.NaN;
  private smoothSafeCamDist = Number.NaN;
  private smoothSafeCamY = Number.NaN;
  private fpEyeY = 1.58;
  private fpBobAmp = 0;
  private fpLastX = Number.NaN;
  private fpLastZ = Number.NaN;
  private fpWalkPhase = 0;
  private currentMood: LightingMood = 'day';
  private lastZoneHighlightKey = '';
  private lastPreviewKey = '';
  private lastSelectKey = '';
  private lastCornerKey = '';
  private cornerHandleRect: RoomRect | null = null;
  private cornerHandleKind: 'room' | 'floor' | 'zone' = 'room';
  private cornerHandleTopY = 2.95;
  private disposed = false;
  private isOpenWorld = false;
  private sunOffset = new THREE.Vector3(12, 34, 26);
  private lastShadowSnapX = Number.NaN;
  private lastShadowSnapZ = Number.NaN;
  private pickableObjects: THREE.Object3D[] = [];
  private targetObjectMap = new Map<string, THREE.Object3D>();
  /** Dynamic world-space Y base (meters) for levels [0, 1, 2], adapting to actual lower-story wall heights */
  private storyBaseY: [number, number, number] = [0, LEVEL_HEIGHT_M, LEVEL_HEIGHT_M * 2];
  /** Bounded cache of quantized-repeat brick/floor PBR textures to eliminate redundant GPU mipmap uploads on rebuilds */
  private scaledBrickPbrCache = new Map<string, PBRTextureSet>();
  /** Active zero-rebuild GPU live drag transform (smooth 60-120 FPS moving of any entity in 3D) */
  private liveDragState: {
    key: string;
    obj: THREE.Object3D;
    basePos: THREE.Vector3;
    dxM: number;
    dyM: number;
    dzM: number;
  } | null = null;

  // Dynamic ray objects
  private rayMeshes: THREE.Object3D[] = [];

  constructor(canvas: HTMLCanvasElement) {
    const devCap = detectRecommendedDeviceQuality();
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: devCap.preferAntialias,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    this.timewarpFg = new CameraTimewarpFG(this.renderer);
    // Probe real GPU renderer string when available so software / integrated GPUs start crisp & smooth immediately
    let weakIntegratedGpu = false;
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      if (
        /SwiftShader|llvmpipe|Software|Microsoft Basic Render|Intel\(R\) (HD|UHD) Graphics|Mali-4|Mali-T|Adreno \(TM\) [3456]/i.test(
          rName,
        )
      ) {
        weakIntegratedGpu = true;
      }
    } catch {
      // Ignore restricted privacy contexts
    }
    // Cap pixel ratio at 1.5 max (saves 44% pixels on 2x Retina & 75% on 3x phones!)
    const cappedRawDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const initialDpr = weakIntegratedGpu
      ? Math.min(cappedRawDpr, 0.85)
      : devCap.quality === 'eco'
        ? Math.min(cappedRawDpr, 1)
        : cappedRawDpr;
    this.renderer.setPixelRatio(initialDpr);
    this.lastDpr = initialDpr;
    this.adaptiveDprState = createAdaptiveDprState(initialDpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.maxAniso = Math.min(
      devCap.quality === 'eco' ? 1 : 2,
      this.renderer.capabilities.getMaxAnisotropy() || 1,
    );

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#DCE9F2');
    this.scene.fog = new THREE.Fog('#E8E4DC', 46, 130);

    // Real-time IBL studio/architectural environment reflections (100% free & offline procedural!)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRT = pmrem.fromScene(roomEnv, 0.045);
      this.scene.environment = this.envRT.texture;
      (this.scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.52;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      this.envRT = null;
    }

    // Photorealistic procedural Rayleigh/Mie atmospheric sky dome (fallback when cube baking unavailable)
    const skyGeo = new THREE.SphereGeometry(520, 20, 12);
    this.skyShaderMat = buildRealisticSkyShaderMaterial();
    this.skyDomeMesh = new THREE.Mesh(skyGeo, this.skyShaderMat);
    this.skyDomeMesh.position.set(20, 0, 14);
    this.scene.add(this.skyDomeMesh);
    // Amortized Sky CubeMap Baker: replaces per-pixel 3×FBM (12×noise2) sky shader with 1 hardware cubemap lookup!
    try {
      this.skyBaker = new SkyCubeBaker(this.skyShaderMat, devCap.quality === 'high' ? 512 : 256);
    } catch {
      this.skyBaker = null;
    }

    // Multi-layered drifting 3D fluffy cumulus clouds high overhead for rich parallax & depth
    const cloudTexVariants = [
      buildCloudPuffTexture(0),
      buildCloudPuffTexture(1),
      buildCloudPuffTexture(2),
    ];
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.SpriteMaterial({
        map: cloudTexVariants[i % cloudTexVariants.length],
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      const angle = (i / 28) * Math.PI * 2 + ((i * 37) % 19) * 0.04;
      const tier = i % 3;
      const radius = 155 + tier * 95 + ((i * 53) % 41);
      const baseY = 52 + tier * 22 + ((i * 17) % 16);
      const wScale = 64 + ((i * 29) % 52) + tier * 20;
      sprite.scale.set(wScale, wScale * (0.44 + ((i * 11) % 10) * 0.014), 1);
      sprite.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      this.cloudGroup.add(sprite);
      this.cloudSprites.push({
        sprite,
        angle,
        radius,
        baseY,
        speed: 0.004 + (tier === 0 ? 0.0028 : tier === 1 ? 0.0018 : 0.0011),
        baseOpacity: 0.52 + ((i * 13) % 10) * 0.036,
      });
    }
    this.scene.add(this.cloudGroup);

    // Subtle distant layered valley mountain/hill horizon silhouette ring (visible on open world)
    for (let ring = 0; ring < 2; ring++) {
      const segs = 96;
      const rad = ring === 0 ? 395 : 445;
      const geo = new THREE.CylinderGeometry(rad, rad, 1, segs, 1, true);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y > 0) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          const th = Math.atan2(z, x);
          const hPeak =
            ring === 0
              ? 11 +
                Math.sin(th * 5 + 0.6) * 5.2 +
                Math.sin(th * 11 - 1.2) * 3.1 +
                Math.cos(th * 19 + 0.3) * 1.4
              : 24 +
                Math.sin(th * 4 - 0.8) * 10.5 +
                Math.cos(th * 9 + 1.5) * 5.8 +
                Math.sin(th * 15) * 2.4;
          pos.setY(i, Math.max(3, hPeak));
        } else {
          pos.setY(i, -6);
        }
      }
      pos.needsUpdate = true;
      const hMat = new THREE.MeshBasicMaterial({
        color: ring === 0 ? '#B7C8C2' : '#C5D5DC',
        side: THREE.BackSide,
        transparent: true,
        opacity: ring === 0 ? 0.42 : 0.3,
        depthWrite: false,
        fog: false,
      });
      this.hillMats.push(hMat);
      this.horizonHillsGroup.add(new THREE.Mesh(geo, hMat));
    }
    this.scene.add(this.horizonHillsGroup);

    this.camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.08, 860);

    // Rich three-point architectural lighting rig
    this.hemiLight = new THREE.HemisphereLight('#F2F7FF', '#CFC0AB', 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFF3DC', 1.75);
    this.sunLight.position.set(16, 32, -24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 104;
    this.sunLight.shadow.camera.left = -26;
    this.sunLight.shadow.camera.right = 26;
    this.sunLight.shadow.camera.top = 24;
    this.sunLight.shadow.camera.bottom = -24;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.022;
    this.sunLight.shadow.radius = 1.8;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight('#C2DAF4', 0.42);
    this.fillLight.position.set(-22, 18, 26);

    // 2 pooled shadow-free PointLights moved automatically to the nearest indoor ceiling fluorescent fixtures
    for (let i = 0; i < 2; i++) {
      const pl = new THREE.PointLight('#F4EFE2', 0, 12.5, 1.75);
      pl.castShadow = false;
      pl.visible = false;
      this.indoorLightPool.push(pl);
      this.scene.add(pl);
    }

    // Gentle short-range personal fill active ONLY inside dim classrooms/hallways so avatars & desks stay legible
    this.playerFillLight = new THREE.PointLight('#EFEBE0', 0, 7.2, 1.85);
    this.playerFillLight.castShadow = false;
    this.playerFillLight.visible = false;
    this.scene.add(this.playerFillLight);
    this.scene.add(this.fillLight);

    // Infinite soft architectural ground surround
    const surGeo = new THREE.PlaneGeometry(1400, 1400);
    const surMat = new THREE.MeshStandardMaterial({
      color: '#DDD5C7',
      roughness: 0.96,
      metalness: 0,
    });
    this.surroundMesh = new THREE.Mesh(surGeo, surMat);
    this.surroundMesh.rotation.x = -Math.PI / 2;
    this.surroundMesh.position.set(23, -0.09, 15);
    this.surroundMesh.receiveShadow = true;
    this.scene.add(this.surroundMesh);

    // Pooled 2-draw-call drift FX: rubber skid marks + soft tire smoke puffs
    const skidGeo = new THREE.PlaneGeometry(0.46, 0.21);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: '#17191C',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidMax);
    this.skidMesh.count = 0;
    this.skidMesh.frustumCulled = false;
    this.skidMesh.renderOrder = 2;
    this.scene.add(this.skidMesh);

    const smokeGeo = new THREE.IcosahedronGeometry(0.22, 0);
    const smokeMat = new THREE.MeshLambertMaterial({
      color: '#ECEFF3',
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, this.smokeMax);
    this.smokeMesh.count = this.smokeMax;
    this.smokeMesh.visible = false;
    this.smokeMesh.frustumCulled = false;
    this.fxDummy.scale.set(0, 0, 0);
    this.fxDummy.updateMatrix();
    for (let i = 0; i < this.smokeMax; i++) {
      this.smokeMesh.setMatrixAt(i, this.fxDummy.matrix);
      this.smokeParticles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.8,
        scale0: 0.5,
      });
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.smokeMesh);

    this.scene.add(
      this.mapGroup,
      this.upperFloorGroup,
      this.rooftopGroup,
      this.fpCeilingGroup,
      this.indoorFxGroup,
      this.dimBracketGroup,
      this.zoneHighlightGroup,
      this.gridGroup,
      this.overlayGroup,
      this.beaconGroup,
      this.avatarGroup,
      this.acousticGroup,
      this.reactionGroup,
      this.previewGroup,
      this.selectionGroup,
      this.cornerHandlesGroup,
    );

    // Persistent hearing radius ring + subtle wash
    const hrRingGeo = new THREE.RingGeometry(0.985, 1, 72);
    const hrRingMat = new THREE.MeshBasicMaterial({
      color: '#3F7D58',
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.hearingRingMesh = new THREE.Mesh(hrRingGeo, hrRingMat);
    this.hearingRingMesh.rotation.x = -Math.PI / 2;
    this.hearingRingMesh.position.y = 0.035;
    this.overlayGroup.add(this.hearingRingMesh);

    const hrDiscGeo = new THREE.CircleGeometry(1, 64);
    const hrDiscMat = new THREE.MeshBasicMaterial({
      color: '#4A7C59',
      transparent: true,
      opacity: 0.045,
      depthWrite: false,
    });
    this.hearingDiscMesh = new THREE.Mesh(hrDiscGeo, hrDiscMat);
    this.hearingDiscMesh.rotation.x = -Math.PI / 2;
    this.hearingDiscMesh.position.y = 0.03;
    this.overlayGroup.add(this.hearingDiscMesh);

    this.stagePulseMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1, 64),
      new THREE.MeshBasicMaterial({
        color: '#D97757',
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.stagePulseMesh.rotation.x = -Math.PI / 2;
    this.stagePulseMesh.position.y = 0.045;
    this.stagePulseMesh.visible = false;
    this.overlayGroup.add(this.stagePulseMesh);

    this.seatRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.44, 32),
      new THREE.MeshBasicMaterial({
        color: '#D97757',
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.seatRingMesh.rotation.x = -Math.PI / 2;
    this.seatRingMesh.position.y = 0.05;
    this.seatRingMesh.visible = false;
    this.overlayGroup.add(this.seatRingMesh);

    this.clickRippleMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 1, 32),
      new THREE.MeshBasicMaterial({
        color: '#D97757',
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.clickRippleMesh.rotation.x = -Math.PI / 2;
    this.clickRippleMesh.position.y = 0.055;
    this.clickRippleMesh.visible = false;
    this.overlayGroup.add(this.clickRippleMesh);

    this.pathGoalMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.24, 24),
      new THREE.MeshBasicMaterial({
        color: '#D97757',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.pathGoalMesh.rotation.x = -Math.PI / 2;
    this.pathGoalMesh.position.y = 0.055;
    this.pathGoalMesh.visible = false;
    this.overlayGroup.add(this.pathGoalMesh);
  }

  public invalidateFonts() {
    this.builtKey = '';
    for (const rig of this.avatarRigs.values()) {
      rig.labelKey = '';
    }
    for (const tex of this.labelTexCache.values()) tex.dispose();
    this.labelTexCache.clear();
  }

  /** Projects a screen client coordinate onto a horizontal floor plane (default y=0, or y=3.0 for 2nd floor!) */
  public screenToWorldPx(
    clientX: number,
    clientY: number,
    rect: DOMRect,
    planeY = 0,
  ): { x: number; y: number } | null {
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.tmpNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);
    const hit = new THREE.Vector3();
    const plane =
      planeY === 0 ? this.floorPlane : new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x / this.s, y: hit.z / this.s };
  }

  /**
   * True 3D mesh raycasting against every built wall, window, door, stair, furniture piece,
   * seat, zone, and overlaid floor patch — ensures clicking tall 3D objects in Select/Erase
   * always hits the exact object under the user's cursor!
   */
  public pickTargetAtScreen(
    clientX: number,
    clientY: number,
    rect: DOMRect,
    filter: EraseFilter = 'all',
  ): HitTarget | null {
    if (rect.width <= 0 || rect.height <= 0 || this.pickableObjects.length === 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.tmpNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickableObjects, true);
    if (hits.length === 0) return null;

    let bestTarget: HitTarget | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      // Skip objects hidden inside upperFloorGroup during Floor-1 cutaway editing
      let hidden = false;
      let visCheck: THREE.Object3D | null = h.object;
      while (visCheck) {
        if (!visCheck.visible) {
          hidden = true;
          break;
        }
        visCheck = visCheck.parent;
      }
      if (hidden) continue;
      let cur: THREE.Object3D | null = h.object;
      let target: HitTarget | undefined;
      let priority = 0;
      while (cur) {
        if (cur.userData?.hitTarget) {
          target = cur.userData.hitTarget as HitTarget;
          priority = (cur.userData.hitPriority as number) ?? 0;
          break;
        }
        cur = cur.parent;
      }
      if (!target || !matchesEraseFilter(target, filter)) continue;
      // Small depth bias lets wall-mounted doors/chalkboards beat their backing wall,
      // and desks/chairs sitting on a platform beat the platform surface right below them.
      const score = h.distance + priority;
      if (score < bestScore) {
        bestScore = score;
        bestTarget = target;
      }
    }
    return bestTarget;
  }

  /**
   * Picks an exact face ('front' | 'back') and normalized (u, v) coordinates on a plasterable 3D wall.
   * When `lockWallId` is provided (active drag), intersects the infinite vertical face plane so swiping
   * past wall corners or top/bottom edges tracks seamlessly and clamps flush to 0..1.
   */
  public pickWallFaceAtScreen(
    clientX: number,
    clientY: number,
    rect: DOMRect,
    lockWallId?: string,
    lockSide?: WallPlasterSide,
  ): WallFacePick | null {
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    if (lockWallId) {
      const rec = this.wallFaceRecords.get(lockWallId);
      if (!rec) return null;
      rec.group.updateMatrixWorld(true);
      const side: WallPlasterSide = lockSide ?? 'front';
      const sideSign = side === 'back' ? -1 : 1;
      const planePt = new THREE.Vector3(0, rec.baseY, sideSign * (rec.thickM * 0.5));
      rec.group.localToWorld(planePt);
      const q = new THREE.Quaternion();
      rec.group.getWorldQuaternion(q);
      const planeNormal = new THREE.Vector3(0, 0, sideSign).applyQuaternion(q).normalize();
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, planePt);
      const hitWorld = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(plane, hitWorld)) {
        return null;
      }
      const localPt = rec.group.worldToLocal(hitWorld.clone());
      let u = Math.max(0, Math.min(1, (localPt.x + rec.lenM * 0.5) / Math.max(0.05, rec.lenM)));
      if (u <= 0.028) u = 0;
      if (u >= 0.972) u = 1;
      let v = Math.max(
        0,
        Math.min(1, (localPt.y - rec.baseY) / Math.max(0.05, rec.topY - rec.baseY)),
      );
      if (v <= 0.03) v = 0;
      if (v >= 0.97) v = 1;
      return {
        wallId: rec.wall.id,
        side,
        u: Number(u.toFixed(4)),
        v: Number(v.toFixed(4)),
        effLenPx: rec.effLenPx,
      };
    }

    const hits = this.raycaster.intersectObjects(this.pickableObjects, true);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      let hidden = false;
      let visCheck: THREE.Object3D | null = h.object;
      while (visCheck) {
        if (!visCheck.visible) {
          hidden = true;
          break;
        }
        visCheck = visCheck.parent;
      }
      if (hidden) continue;

      let cur: THREE.Object3D | null = h.object;
      let target: HitTarget | undefined;
      while (cur) {
        if (cur.userData?.hitTarget) {
          target = cur.userData.hitTarget as HitTarget;
          break;
        }
        cur = cur.parent;
      }
      if (!target || target.kind !== 'wall') continue;

      const rec = this.wallFaceRecords.get(target.id);
      if (!rec || !isWallPlasterable(rec.wall)) continue;

      rec.group.updateMatrixWorld(true);
      const localPt = rec.group.worldToLocal(h.point.clone());

      // Determine which face ('front' = +local Z, 'back' = -local Z) was hit or faces the camera
      let side: WallPlasterSide;
      if (h.face) {
        const worldNormal = h.face.normal
          .clone()
          .transformDirection(h.object.matrixWorld);
        const invQ = new THREE.Quaternion();
        rec.group.getWorldQuaternion(invQ).invert();
        const localNormal = worldNormal.applyQuaternion(invQ);
        if (Math.abs(localNormal.z) > 0.45) {
          side = localNormal.z >= 0 ? 'front' : 'back';
        } else {
          // Clicked top coping or narrow edge: pick the face oriented toward the camera
          const camLocal = rec.group.worldToLocal(this.camera.position.clone());
          side = camLocal.z >= 0 ? 'front' : 'back';
        }
      } else {
        const camLocal = rec.group.worldToLocal(this.camera.position.clone());
        side = camLocal.z >= 0 ? 'front' : 'back';
      }

      let u = Math.max(0, Math.min(1, (localPt.x + rec.lenM * 0.5) / Math.max(0.05, rec.lenM)));
      if (u <= 0.028) u = 0;
      if (u >= 0.972) u = 1;
      let v = Math.max(
        0,
        Math.min(1, (localPt.y - rec.baseY) / Math.max(0.05, rec.topY - rec.baseY)),
      );
      if (v <= 0.03) v = 0;
      if (v >= 0.97) v = 1;

      return {
        wallId: rec.wall.id,
        side,
        u: Number(u.toFixed(4)),
        v: Number(v.toFixed(4)),
        effLenPx: rec.effLenPx,
      };
    }

    return null;
  }

  /**
   * Picks one of the 4 glowing 3D corner resize handles for the currently selected room/floor/zone.
   * Uses exact 3D mesh raycasting first, then falls back to generous screen-space projection so
   * grabbing corners from any camera angle (top-down, orbit, close or far) feels effortless.
   */
  public pickRoomCornerAtScreen(
    clientX: number,
    clientY: number,
    rect: DOMRect,
  ): RectCorner | null {
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      !this.cornerHandleRect ||
      !this.cornerHandlesGroup.visible ||
      this.cornerHandlesGroup.children.length === 0
    ) {
      return null;
    }

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.cornerHandlesGroup.children, true);
    for (let i = 0; i < hits.length; i++) {
      let cur: THREE.Object3D | null = hits[i].object;
      while (cur) {
        if (cur.userData?.roomCorner) {
          return cur.userData.roomCorner as RectCorner;
        }
        cur = cur.parent;
      }
    }

    // Generous screen-space projection fallback (tests both floor base & top-of-wall knob)
    const r = this.cornerHandleRect;
    const baseY = this.getStoryY(r.level);
    const ys = this.cornerHandleKind === 'room' ? [baseY + 0.14, baseY + this.cornerHandleTopY + 0.22] : [baseY + 0.14];
    const corners: RectCorner[] = ['nw', 'ne', 'sw', 'se'];
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    let best: RectCorner | null = null;
    let bestPx = 22;
    const proj = new THREE.Vector3();

    for (const c of corners) {
      const p = getRoomCornerPos(r, c);
      for (const y of ys) {
        proj.set(p.x * this.s, y, p.y * this.s).project(this.camera);
        if (proj.z < -1 || proj.z > 1) continue;
        const sx = (proj.x * 0.5 + 0.5) * rect.width;
        const sy = (-proj.y * 0.5 + 0.5) * rect.height;
        const d = Math.hypot(mx - sx, my - sy);
        if (d < bestPx) {
          bestPx = d;
          best = c;
        }
      }
    }
    return best;
  }

  /** Returns the visually accurate diagonal CSS resize cursor accounting for current 3D camera yaw */
  public getCornerResizeCursor(corner: RectCorner, rect: DOMRect): 'nwse-resize' | 'nesw-resize' {
    if (!this.cornerHandleRect || rect.width <= 0 || rect.height <= 0) {
      return corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize';
    }
    const r = this.cornerHandleRect;
    const baseY = this.getStoryY(r.level);
    const cp = getRoomCornerPos(r, corner);
    const vCenter = new THREE.Vector3((r.x + r.w / 2) * this.s, baseY, (r.y + r.h / 2) * this.s).project(this.camera);
    const vCorner = new THREE.Vector3(cp.x * this.s, baseY, cp.y * this.s).project(this.camera);
    const dx = vCorner.x - vCenter.x;
    const dy = -(vCorner.y - vCenter.y); // flip NDC Y to screen Y-down
    return dx * dy >= 0 ? 'nwse-resize' : 'nesw-resize';
  }

  private hitTargetKey(t: HitTarget): string {
    return t.kind === 'floor' ? `floor:${t.index}` : `${t.kind}:${t.id}`;
  }

  private getStoryY(level?: StoryLevel | number): number {
    if (level === 2) return this.storyBaseY[2];
    if (level === 1) return this.storyBaseY[1];
    return 0;
  }

  private tagPickable(obj: THREE.Object3D, target: HitTarget, priority = 0) {
    obj.userData.hitTarget = target;
    obj.userData.hitPriority = priority;
    this.pickableObjects.push(obj);
    this.targetObjectMap.set(this.hitTargetKey(target), obj);
  }

  /**
   * Moves an existing 3D entity mesh + selection highlight box directly on the GPU without
   * rebuilding the map geometry, disposing meshes, or re-uploading WebGL textures.
   */
  public setLiveDragOffset(target: HitTarget, dxPx: number, dyPx: number, dyM = 0) {
    if (this.disposed) return;
    const key = this.hitTargetKey(target);
    if (this.liveDragState && this.liveDragState.key !== key) {
      this.clearLiveDragOffset();
    }
    if (!this.liveDragState) {
      const obj = this.targetObjectMap.get(key);
      if (!obj) return;
      this.liveDragState = {
        key,
        obj,
        basePos: obj.position.clone(),
        dxM: 0,
        dyM: 0,
        dzM: 0,
      };
    }
    const dxM = dxPx * this.s;
    const dzM = dyPx * this.s;
    this.liveDragState.dxM = dxM;
    this.liveDragState.dyM = dyM;
    this.liveDragState.dzM = dzM;
    this.liveDragState.obj.position.set(
      this.liveDragState.basePos.x + dxM,
      this.liveDragState.basePos.y + dyM,
      this.liveDragState.basePos.z + dzM,
    );
    this.liveDragState.obj.updateMatrix();
    this.liveDragState.obj.updateMatrixWorld(true);
    this.selectionGroup.position.set(dxM, dyM, dzM);
    this.shadowDirty = true;
  }

  /** Restores any active GPU live drag offset (e.g. before commit rebuild or on drag cancel). */
  public clearLiveDragOffset() {
    if (this.liveDragState) {
      this.liveDragState.obj.position.copy(this.liveDragState.basePos);
      this.liveDragState.obj.updateMatrix();
      this.liveDragState.obj.updateMatrixWorld(true);
      this.liveDragState = null;
      this.shadowDirty = true;
    }
    this.selectionGroup.position.set(0, 0, 0);
  }

  /** Returns the current live GPU pixel ratio (including any dynamic adaptive DPR adjustment). */
  public getEffectiveDpr(): number {
    return this.lastDpr || 1;
  }

  /** Returns the current smoothed indoor dimming factor (0 = sunny outdoor, 1 = dim indoor room/hall). */
  public getIndoorFactor(): number {
    return this.smoothedIndoor;
  }

  /** Returns whether experimental WebGL2 Camera Timewarp 2× Frame Generation is available. */
  public isFrameGenSupported(): boolean {
    return this.timewarpFg.getStats().supported;
  }

  /** Returns live Frame Generation counters (full vs reprojected frames). */
  public getFrameGenStats() {
    return this.timewarpFg.getStats();
  }

  public getViewCullingStats(): ViewCullingStats {
    return this.viewCullingStats;
  }

  /** Adjusts runtime GPU quality preset, lighting mode, adaptive DPR, view-only frustum streaming & optional Timewarp FG cleanly without rebuilding meshes. */
  public setGraphicsQuality(
    quality: 'eco' | 'balanced' | 'high',
    opts?: {
      shadowsEnabled?: boolean;
      resolutionScale?: number;
      adaptiveDpr?: boolean;
      indoorLightingMode?: IndoorLightingMode;
      frameGeneration?: boolean;
      viewFrustumCulling?: boolean;
      fpsCap?: 0 | 30 | 60;
    },
  ) {
    if (this.disposed) return;
    const wantShadows = opts?.shadowsEnabled !== undefined ? opts.shadowsEnabled : quality !== 'eco';
    const nextRes = opts?.resolutionScale;
    const nextAdaptive = opts?.adaptiveDpr !== undefined ? opts.adaptiveDpr : this.adaptiveDprEnabled;
    const nextIndoorMode =
      opts?.indoorLightingMode !== undefined ? opts.indoorLightingMode : this.indoorLightingMode;
    const nextFrameGen =
      opts?.frameGeneration !== undefined ? opts.frameGeneration : this.frameGenEnabled;
    const nextViewCull =
      opts?.viewFrustumCulling !== undefined ? opts.viewFrustumCulling : this.viewFrustumCulling;
    const nextFpsCap: 0 | 30 | 60 =
      opts?.fpsCap === 30 || opts?.fpsCap === 60 || opts?.fpsCap === 0
        ? opts.fpsCap
        : this.targetFpsCap;
    if (
      this.graphicsQuality === quality &&
      this.shadowsEnabled === wantShadows &&
      this.resolutionScale === nextRes &&
      this.adaptiveDprEnabled === nextAdaptive &&
      this.indoorLightingMode === nextIndoorMode &&
      this.frameGenEnabled === nextFrameGen &&
      this.viewFrustumCulling === nextViewCull &&
      this.targetFpsCap === nextFpsCap
    ) {
      return;
    }
    const prevQuality = this.graphicsQuality;
    const prevRes = this.resolutionScale;
    const dprAnchorChanged =
      prevQuality !== quality ||
      prevRes !== nextRes ||
      this.adaptiveDprEnabled !== nextAdaptive;
    this.graphicsQuality = quality;
    this.shadowsEnabled = wantShadows;
    this.resolutionScale = nextRes;
    this.adaptiveDprEnabled = nextAdaptive;
    this.indoorLightingMode = nextIndoorMode;
    this.frameGenEnabled = nextFrameGen;
    this.viewFrustumCulling = nextViewCull;
    this.targetFpsCap = nextFpsCap;
    this.timewarpFg.setEnabled(nextFrameGen);
    this.skyBaker?.ensureSize(quality === 'high' ? 512 : 256);

    if (dprAnchorChanged) {
      const rawDpr = window.devicePixelRatio || 1;
      const baseDpr = this.resolveTargetDpr(rawDpr);
      // Reset auto-relief flags when user explicitly changes quality/scale
      this.autoLowShaderActive = false;
      this.autoShadowDownscaled = false;
      const isInitialSync = prevRes === undefined && this.lastWidth === 0;
      const nextDpr =
        nextAdaptive && isInitialSync
          ? Number(Math.min(baseDpr, Math.max(this.minAdaptiveDpr, this.lastDpr)).toFixed(2))
          : baseDpr;
      this.adaptiveDprState.currentDpr = nextDpr;
      this.adaptiveDprState.lowFpsSec = 0;
      this.adaptiveDprState.highFpsSec = 0;
      this.adaptiveDprState.cooldownSec = 0.6;
      if (Math.abs(nextDpr - this.lastDpr) > 0.005) {
        this.lastDpr = nextDpr;
        this.renderer.setPixelRatio(nextDpr);
        if (this.lastWidth > 0 && this.lastHeight > 0) {
          this.renderer.setSize(this.lastWidth, this.lastHeight, false);
        }
      }
    }

    const isEco = quality === 'eco' || this.autoLowShaderActive;
    // Toggle PMREM IBL cubemap reflections & secondary fill light (huge GPU win on mobile/integrated GPUs!)
    this.scene.environment = isEco ? null : (this.envRT?.texture ?? null);
    this.fillLight.visible = !isEco;

    // Scale texture anisotropy to tier (1 / 2 / 4)
    const capAniso = this.renderer.capabilities.getMaxAnisotropy() || 1;
    const nextAniso = Math.min(isEco ? 1 : quality === 'high' ? 4 : 2, capAniso);
    if (nextAniso !== this.maxAniso) {
      this.maxAniso = nextAniso;
      for (const t of this.textureCache.values()) {
        if (t.anisotropy !== nextAniso) {
          t.anisotropy = nextAniso;
          t.needsUpdate = true;
        }
      }
    }

    // Halve drifting cloud sprite count in eco tier to save alpha overdraw
    for (let i = 0; i < this.cloudSprites.length; i++) {
      this.cloudSprites[i].sprite.visible = !isEco || i % 2 === 0;
    }

    // Swap matte non-metallic PBR materials to fast MeshLambertMaterial in eco mode (2–3x lighter fragment shader!)
    this.applyEcoLambertMode(isEco);

    const wantSize = quality === 'high' ? 2048 : 1024;
    this.renderer.shadowMap.enabled = wantShadows;
    this.sunLight.castShadow = wantShadows;
    if (wantShadows && this.sunLight.shadow.mapSize.x !== wantSize) {
      this.sunLight.shadow.mapSize.set(wantSize, wantSize);
      this.sunLight.shadow.radius = quality === 'high' ? 2.2 : 1.6;
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.lastLightCullSec = -10;
    this.forceShadowNow = true;
    this.shadowDirty = true;
  }

  private resolveTargetDpr(rawDpr: number): number {
    const safeRaw = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
    // Cap pixel ratio at 1.5 max on Retina / 3x mobile displays (44–75% fewer fragment pixels shaded!)
    const maxCap = Math.min(safeRaw, 1.5);
    if (typeof this.resolutionScale === 'number' && Number.isFinite(this.resolutionScale)) {
      const s = Math.max(this.minAdaptiveDpr, Math.min(1.5, this.resolutionScale));
      return Number(Math.max(this.minAdaptiveDpr, s <= 1 ? s : Math.min(maxCap, s)).toFixed(2));
    }
    return this.graphicsQuality === 'eco' ? Math.min(safeRaw, 1) : maxCap;
  }

  /**
   * Immediately starts smooth hinge animation for a single door with ZERO map rebuild,
   * ZERO geometry disposal, and ZERO texture re-upload.
   */
  public setDoorOpen(doorId: string, isOpen: boolean) {
    if (this.disposed) return;
    this.doorOpenFallbackMap.set(doorId, isOpen);
    const entry = this.doorAnimById.get(doorId);
    if (!entry) return;
    if (entry.targetOpen === isOpen) return;
    entry.targetOpen = isOpen;
    this.activeDoorAnims = Math.max(1, this.activeDoorAnims + 1);
    this.shadowDirty = true;
  }

  /** Syncs all hinged door target states from an updated map without triggering a 3D map rebuild. */
  public syncDoorStates(map: MapDefinition) {
    if (this.disposed || this.doorAnimEntries.length === 0) return;
    let changed = false;
    for (let i = 0; i < map.furniture.length; i++) {
      const f = map.furniture[i];
      if (!isDoorKind(f.kind)) continue;
      const nextOpen = f.doorOpen !== false;
      this.doorOpenFallbackMap.set(f.id, nextOpen);
      const entry = this.doorAnimById.get(f.id);
      if (!entry) continue;
      if (entry.targetOpen !== nextOpen) {
        entry.targetOpen = nextOpen;
        changed = true;
      }
    }
    if (changed) {
      this.activeDoorAnims = this.doorAnimEntries.length;
      this.shadowDirty = true;
    }
  }

  /** Returns true if an object and all of its ancestor groups are visible. */
  private isAncestryVisible(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj.parent;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  /** Fast camera-frustum visibility probe for an individual 3D object (flags, speakers, live boards). */
  private isObjectInView(obj: THREE.Object3D, radiusM: number, maxDistM: number): boolean {
    if (!this.viewFrustum.isReady) return true;
    obj.getWorldPosition(this.tmpWorldPos);
    return this.viewFrustum.isSphereInView(
      this.tmpWorldPos.x,
      this.tmpWorldPos.y,
      this.tmpWorldPos.z,
      radiusM,
      { maxDistM, padM: 2.5, nearKeepM: 4.0 },
    );
  }

  /** Decodes and attaches a deferred custom photo_frame image texture once the frame enters view. */
  private loadLazyPhotoFrame(entry: {
    mesh: THREE.Mesh;
    geo: THREE.PlaneGeometry;
    mat: THREE.MeshStandardMaterial;
    url: string;
    boxAspect: number;
    loaded: boolean;
  }) {
    if (entry.loaded) return;
    entry.loaded = true;
    const texEntry = this.getPhotoFrameTexture(entry.url);
    if (texEntry.loaded && !texEntry.failed) {
      this.applyCoverUv(entry.geo, texEntry.aspect, entry.boxAspect);
    } else if (!texEntry.loaded) {
      texEntry.listeners.add(() => {
        if (!this.disposed && !texEntry.failed && entry.geo.attributes.uv) {
          this.applyCoverUv(entry.geo, texEntry.aspect, entry.boxAspect);
        }
      });
    }
    entry.mat.color.setHex(0xffffff);
    entry.mat.map = texEntry.tex;
    entry.mat.roughness = 0.34;
    entry.mat.emissiveMap = texEntry.tex;
    entry.mat.emissive.setHex(0xffffff);
    entry.mat.emissiveIntensity = 0.14;
    entry.mat.needsUpdate = true;
  }

  /**
   * Executes true view-only lazy streaming & behind-camera frustum occlusion culling across:
   *  - Enclosed interior rooms (`lazyRooms`, 1P + 3P frustum + door portals + story)
   *  - Deferred 16m×16m hallway/outdoor furniture chunks (`lazyOutdoorChunks`)
   *  - Eager 16m×16m static furniture chunks (`staticChunks`)
   *  - 24m×24m architecture wall/floor chunks (`archChunks`, never distance-culled ahead!)
   *  - The 384m 3D drift & race circuit (`lazyDriftTrack` / `driftTrackHandle`)
   *  - All 5 drivable Iranian cars (`lazyCars` / `carRigMap`)
   *  - Deferred custom `photo_frame` image textures (`lazyPhotoFrames`)
   */
  private applyViewFrustumStreamingAndCulling(ctx: {
    map: MapDefinition;
    buildMode: boolean;
    isFirstPerson: boolean;
    isEcoNow: boolean;
    hideSkyIndoors: boolean;
    selfX: number;
    selfY: number;
    selfLevel: StoryLevel;
    isCovered: boolean;
    inClosedRoom: boolean;
    activeCarId: string | null;
    isDoorOpenFast: (did: string) => boolean;
    timeSec: number;
  }): { visible: number; hidden: number; deferred: number } {
    const frustumOn = !ctx.buildMode && this.viewFrustumCulling;
    const isHigh = this.graphicsQuality === 'high';
    const maxRoomDist = ctx.isEcoNow ? 42 : isHigh ? 92 : 62;
    const maxChunkDist = ctx.isEcoNow ? 38 : isHigh ? 84 : 58;
    const maxCarDist = ctx.isEcoNow ? 64 : isHigh ? 145 : 105;
    const hideOtherStory = !ctx.buildMode && ctx.isFirstPerson && ctx.isCovered && ctx.inClosedRoom;
    const cullOtherRoomStories = !ctx.buildMode && ctx.isFirstPerson && ctx.isCovered;
    const pxM = ctx.selfX * this.s;
    const pzM = ctx.selfY * this.s;

    let visible = 0;
    let hidden = 0;
    let deferred = 0;
    let visibilityChanged = false;
    const streamCandidates: LazyStreamCandidate<() => void>[] = [];

    // 1. Enclosed rooms (`lazyRooms`): door portals + story + 1P/3P frustum culling
    this.closedRoomIds.clear();
    if (!ctx.buildMode && this.lazyRooms.length > 0 && this.roomCullingIndex) {
      const selfRoom = findEnclosedRoomAt(
        this.roomCullingIndex,
        ctx.selfLevel,
        ctx.selfX,
        ctx.selfY,
        1,
      );
      for (let i = 0; i < this.lazyRooms.length; i++) {
        const lr = this.lazyRooms[i];
        if (!lr.built && lr.pendingCount === 0) continue;
        if (cullOtherRoomStories && lr.room.level !== ctx.selfLevel) {
          this.closedRoomIds.add(lr.room.id);
          if (lr.visible) {
            lr.group.visible = false;
            lr.visible = false;
            visibilityChanged = true;
          }
          if (lr.built) hidden++;
          else deferred++;
          continue;
        }
        let anyDoorOpen = false;
        for (let d = 0; d < lr.room.doorIds.length; d++) {
          if (ctx.isDoorOpenFast(lr.room.doorIds[d])) {
            anyDoorOpen = true;
            break;
          }
        }
        const playerInside = selfRoom !== null && selfRoom.id === lr.room.id;
        const rMinX = lr.room.minX * this.s;
        const rMaxX = lr.room.maxX * this.s;
        const rMinZ = lr.room.minY * this.s;
        const rMaxZ = lr.room.maxY * this.s;
        const rBaseY = this.storyBaseY[lr.room.level] ?? 0;
        const rCx = (rMinX + rMaxX) * 0.5;
        const rCz = (rMinZ + rMaxZ) * 0.5;

        const inView = playerInside
          ? true
          : frustumOn
            ? this.viewFrustum.isBoxInView(rMinX, rBaseY, rMinZ, rMaxX, rBaseY + 3.4, rMaxZ, {
                maxDistM: maxRoomDist,
                padM: 2.8,
                nearKeepM: 4.5,
              })
            : Math.hypot(rCx - pxM, rCz - pzM) <= maxRoomDist;

        // Door-portal line-of-sight: an open classroom door behind a hallway wall (or 40m away) no
        // longer drags its whole interior into the render pass. Only the doorway we can actually
        // see through reveals the interior (plus a generous distance keep-alive).
        let doorVisibleThrough = false;
        if (anyDoorOpen && inView && !playerInside) {
          if (frustumOn && Math.hypot(rCx - pxM, rCz - pzM) > 26) {
            for (let d = 0; d < lr.room.doorIds.length; d++) {
              const portal = this.doorPortalCenters.get(lr.room.doorIds[d]);
              if (!portal) {
                doorVisibleThrough = true;
                break;
              }
              if (!ctx.isDoorOpenFast(lr.room.doorIds[d])) continue;
              if (
                !hasWallOrClosedDoorBetween(
                  ctx.map,
                  ctx.selfX,
                  ctx.selfY,
                  portal.x,
                  portal.y,
                  lr.room.level,
                )
              ) {
                doorVisibleThrough = true;
                break;
              }
            }
          } else {
            doorVisibleThrough = true;
          }
        }

        const shouldShow = playerInside || (anyDoorOpen && inView && doorVisibleThrough);
        if (shouldShow) {
          lr.closeAfterSec = Number.POSITIVE_INFINITY;
          if (!lr.built && !this.roomsBuilding.has(i)) {
            if (playerInside) {
              // Materialize immediately when player is standing inside the room!
              lr.materialize();
              if (this.ecoLambertActive) this.applyEcoLambertToSubtree(lr.group, true);
              lr.built = true;
              lr.group.visible = true;
              lr.visible = true;
              visibilityChanged = true;
              visible++;
            } else {
              // Start time-sliced construction instead of building 50+ desks in a single frame:
              // the classroom fades in while the door is still swinging, with no FPS cliff.
              visibilityChanged = true;
              this.roomsBuilding.add(i);
              lr.group.visible = true;
              lr.visible = true;
              deferred++;
            }
          } else {
            if (!lr.visible) {
              lr.group.visible = true;
              lr.visible = true;
              visibilityChanged = true;
            }
            visible++;
          }
        } else {
          // Keep the light/AO sampler aware of the open room while it is still time-slicing in,
          // and never drop a half-built interior out of the render mid-construction.
          if (!lr.built || this.roomsBuilding.has(i)) {
            deferred++;
            continue;
          }
          this.closedRoomIds.add(lr.room.id);
          if (lr.visible) {
            // Hide immediately when rotated out of camera view; keep 0.42s swing-close grace only when watching a door shut!
            if (frustumOn && !inView) {
              lr.group.visible = false;
              lr.visible = false;
              lr.closeAfterSec = Number.POSITIVE_INFINITY;
              visibilityChanged = true;
            } else if (!Number.isFinite(lr.closeAfterSec)) {
              lr.closeAfterSec = ctx.timeSec + 0.42;
            } else if (ctx.timeSec >= lr.closeAfterSec) {
              lr.group.visible = false;
              lr.visible = false;
              lr.closeAfterSec = Number.POSITIVE_INFINITY;
              visibilityChanged = true;
            }
          }
          if (lr.built) hidden++;
          else deferred++;
        }
      }
    }

    // 2. Deferred 16m×16m hallway/outdoor furniture chunks (`lazyOutdoorChunks`)
    for (let i = 0; i < this.lazyOutdoorChunks.length; i++) {
      const ch = this.lazyOutdoorChunks[i];
      let show = true;
      if (!ctx.buildMode) {
        if (hideOtherStory && ch.level !== ctx.selfLevel) {
          show = false;
        } else if (frustumOn) {
          show = this.viewFrustum.isBoxInView(
            ch.minX,
            ch.minY,
            ch.minZ,
            ch.maxX,
            ch.maxY,
            ch.maxZ,
            { maxDistM: maxChunkDist, padM: 3.0, nearKeepM: 7.5 },
          );
        } else {
          const dx = ch.cx - pxM;
          const dz = ch.cz - pzM;
          show = dx * dx + dz * dz <= maxChunkDist * maxChunkDist;
        }
      }
      if (show) {
        if (!ch.built) {
          const ref = ch;
          streamCandidates.push({
            priority: this.viewFrustum.computeStreamPriority(ch.cx, ch.cz),
            cost: 1,
            item: () => {
              if (ref.built) return;
              ref.materialize();
              ref.built = true;
              ref.group.visible = true;
              ref.visible = true;
              this.shadowDirty = true;
            },
          });
          deferred++;
        } else {
          if (!ch.visible) {
            ch.group.visible = true;
            ch.visible = true;
            visibilityChanged = true;
          }
          visible++;
        }
      } else {
        if (ch.built) {
          if (ch.visible) {
            ch.group.visible = false;
            ch.visible = false;
          }
          hidden++;
        } else {
          deferred++;
        }
      }
    }

    // 3. Eager 16m×16m static furniture chunks (`staticChunks`)
    const nearShadowBox = (minX: number, minZ: number, maxX: number, maxZ: number): boolean => {
      const qx = Math.max(minX, Math.min(pxM, maxX));
      const qz = Math.max(minZ, Math.min(pzM, maxZ));
      const dx = qx - pxM;
      const dz = qz - pzM;
      return dx * dx + dz * dz <= 54 * 54;
    };
    const maxChunkDistSq = maxChunkDist * maxChunkDist;
    for (let i = 0; i < this.staticChunks.length; i++) {
      const ch = this.staticChunks[i];
      let show = true;
      if (!ctx.buildMode) {
        if (hideOtherStory && ch.level !== ctx.selfLevel) {
          show = false;
        } else if (frustumOn) {
          show = this.viewFrustum.isBoxInView(
            ch.minX,
            ch.minY,
            ch.minZ,
            ch.maxX,
            ch.maxY,
            ch.maxZ,
            { maxDistM: maxChunkDist, padM: 2.6, nearKeepM: 6.5 },
          );
        } else {
          const dx = ch.cx - pxM;
          const dz = ch.cz - pzM;
          show = dx * dx + dz * dz <= maxChunkDistSq;
        }
      }
      if (show && !ch.group.visible && nearShadowBox(ch.minX, ch.minZ, ch.maxX, ch.maxZ)) {
        visibilityChanged = true;
      }
      ch.group.visible = show;
      if (show) visible++;
      else hidden++;
    }

    // 4. 24m×24m architecture chunks (`archChunks`): NEVER distance-culled ahead so buildings stay on the horizon,
    //    but fully hidden behind the camera (with generous padM/nearKeepM to preserve nearby sun shadows!).
    for (let i = 0; i < this.archChunks.length; i++) {
      const ac = this.archChunks[i];
      let show = true;
      if (frustumOn) {
        show = this.viewFrustum.isBoxInView(
          ac.minX,
          ac.minY,
          ac.minZ,
          ac.maxX,
          ac.maxY,
          ac.maxZ,
          { padM: 5.5, nearKeepM: 12.0 },
        );
      }
      if (show && !ac.group.visible && nearShadowBox(ac.minX, ac.minZ, ac.maxX, ac.maxZ)) {
        visibilityChanged = true;
      }
      ac.group.visible = show;
      if (show) visible++;
      else hidden++;
    }

    // 5. Outdoor 384m 3D drift & race circuit (`lazyDriftTrack` + `driftTrackHandle`)
    if (this.lazyDriftTrack) {
      const dt = this.lazyDriftTrack;
      const trackInView = ctx.buildMode || !frustumOn
        ? true
        : !ctx.hideSkyIndoors &&
          this.viewFrustum.isBoxInView(dt.minX, dt.minY, dt.minZ, dt.maxX, dt.maxY, dt.maxZ, {
            padM: 7.0,
            nearKeepM: 18.0,
          });
      if (!dt.built) {
        if (trackInView) {
          streamCandidates.push({
            priority: Math.max(0, this.viewFrustum.computeStreamPriority(dt.cx, dt.cz) - 18),
            cost: 2,
            item: () => {
              if (dt.built) return;
              dt.built = true;
              dt.materialize();
              if (this.driftTrackHandle) this.driftTrackHandle.group.visible = true;
            },
          });
        }
        deferred++;
      } else if (this.driftTrackHandle) {
        if (trackInView && !this.driftTrackHandle.group.visible) visibilityChanged = true;
        this.driftTrackHandle.group.visible = trackInView;
        if (trackInView) visible++;
        else hidden++;
      }
    } else if (this.driftTrackHandle) {
      const spec = getDriftTrackSpec();
      const fb = spec.fenceBounds;
      const trackInView = ctx.buildMode || !frustumOn
        ? true
        : !ctx.hideSkyIndoors &&
          this.viewFrustum.isBoxInView(
            (fb.minX - 240) * this.s,
            -0.5,
            (fb.minY - 120) * this.s,
            (fb.maxX + 120) * this.s,
            11.5,
            (fb.maxY + 120) * this.s,
            { padM: 7.0, nearKeepM: 18.0 },
          );
      if (trackInView && !this.driftTrackHandle.group.visible) visibilityChanged = true;
      this.driftTrackHandle.group.visible = trackInView;
      if (trackInView) visible++;
      else hidden++;
    }

    // 6. Drivable Iranian cars (`lazyCars` deferred + `carRigMap` built visibility)
    for (const lc of this.lazyCars.values()) {
      if (lc.built) continue;
      const wx = lc.cx * this.s;
      const wz = lc.cy * this.s;
      const mustLoad =
        ctx.buildMode ||
        !frustumOn ||
        ctx.activeCarId === lc.id ||
        this.viewFrustum.isSphereInView(wx, lc.elevY + 0.9, wz, 2.7, {
          maxDistM: maxCarDist,
          padM: 4.5,
          nearKeepM: 12.0,
        });
      if (mustLoad) {
        const carId = lc.id;
        streamCandidates.push({
          priority: this.viewFrustum.computeStreamPriority(wx, wz),
          cost: 2,
          item: () => {
            this.ensureCarMaterialized(carId);
          },
        });
      }
      deferred++;
    }
    for (const [carId, rig] of this.carRigMap.entries()) {
      let show = true;
      if (frustumOn && carId !== ctx.activeCarId) {
        show =
          !ctx.hideSkyIndoors &&
          this.viewFrustum.isSphereInView(
            rig.root.position.x,
            rig.root.position.y + 0.9,
            rig.root.position.z,
            2.7,
            { maxDistM: maxCarDist, padM: 4.5, nearKeepM: 10.0 },
          );
      }
      if (rig.root.visible !== show) {
        if (show) visibilityChanged = true;
        rig.root.visible = show;
      }
      if (show) visible++;
      else hidden++;
    }

    // 7. Deferred custom `photo_frame` image decoding/GPU upload (only once in view!)
    for (let i = 0; i < this.lazyPhotoFrames.length; i++) {
      const pf = this.lazyPhotoFrames[i];
      if (pf.loaded) continue;
      if (ctx.buildMode || !frustumOn) {
        streamCandidates.push({
          priority: 0,
          cost: 1,
          item: () => this.loadLazyPhotoFrame(pf),
        });
        deferred++;
        continue;
      }
      if (!this.isAncestryVisible(pf.mesh)) {
        deferred++;
        continue;
      }
      pf.mesh.getWorldPosition(this.tmpWorldPos);
      const inView = this.viewFrustum.isSphereInView(
        this.tmpWorldPos.x,
        this.tmpWorldPos.y,
        this.tmpWorldPos.z,
        1.4,
        { maxDistM: 46, padM: 3.0, nearKeepM: 6.0 },
      );
      if (inView) {
        streamCandidates.push({
          priority: this.viewFrustum.computeStreamPriority(this.tmpWorldPos.x, this.tmpWorldPos.z) + 4,
          cost: 1,
          item: () => this.loadLazyPhotoFrame(pf),
        });
      }
      deferred++;
    }

    // Materialize a bounded batch per frame so spinning the camera stays silky-smooth
    // (budget = 2 => at most ONE heavy 3D car/track OR two light chunks/photos per frame)!
    if (streamCandidates.length > 0) {
      let budget = ctx.buildMode || !frustumOn ? 16 : 2;
      if (this.streamWarmupFrames > 0) {
        this.streamWarmupFrames--;
        budget = Math.max(budget, 8);
      }
      const batch = selectLazyStreamBatch(streamCandidates, budget);
      for (let i = 0; i < batch.length; i++) {
        batch[i]();
      }
      if (batch.length > 0) {
        visibilityChanged = true;
      }
    } else if (this.streamWarmupFrames > 0) {
      this.streamWarmupFrames--;
    }

    // Also throttle far drift-track & car shadow invalidation to only objects inside shadow frustum
    if (visibilityChanged && !this.shadowsEnabled) {
      visibilityChanged = false;
    }
    if (visibilityChanged) {
      this.shadowDirty = true;
    }

    return { visible, hidden, deferred };
  }

  /** Materializes a deferred drivable car on demand (e.g. when entering view or stepping into it). */
  private ensureCarMaterialized(carId: string): CarRig3D | null {
    const existing = this.carRigMap.get(carId);
    if (existing) return existing;
    const lc = this.lazyCars.get(carId);
    if (!lc || lc.built) return null;
    lc.built = true;
    lc.materialize();
    const rig = this.carRigMap.get(carId) ?? null;
    if (rig) {
      rig.root.position.set(lc.cx * this.s, lc.elevY, lc.cy * this.s);
      rig.root.rotation.y = -lc.heading;
      rig.baseY = lc.elevY;
      rig.root.updateMatrix();
      rig.root.updateMatrixWorld(true);
      if (this.ecoLambertActive) this.applyEcoLambertToSubtree(rig.root, true);
      this.shadowDirty = true;
    }
    return rig;
  }

  /** Syncs parked drivable car transforms from a remote/undo map patch without rebuilding 3D geometry. */
  public syncCarPoses(map: MapDefinition, skipCarId?: string | null) {
    if (this.disposed || (this.carRigMap.size === 0 && this.lazyCars.size === 0)) return;
    let changed = false;
    for (let i = 0; i < map.furniture.length; i++) {
      const f = map.furniture[i];
      if (!isDrivableCarKind(f.kind) || f.id === skipCarId) continue;
      const lvl: StoryLevel = f.level === 2 ? 2 : f.level === 1 ? 1 : 0;
      const cx = f.x + f.w * 0.5;
      const cy = f.y + f.h * 0.5;
      const nextY = getFloorElevation(map, cx, cy, undefined, lvl);
      const rig = this.carRigMap.get(f.id);
      if (!rig) {
        // Keep deferred out-of-view car's latest pose without loading its 3D mesh!
        const lc = this.lazyCars.get(f.id);
        if (lc && !lc.built) {
          lc.cx = cx;
          lc.cy = cy;
          lc.heading = f.rotation ?? 0;
          lc.level = lvl;
          lc.elevY = nextY;
        }
        continue;
      }
      const nextX = cx * this.s;
      const nextZ = cy * this.s;
      const nextRot = -(f.rotation ?? 0);
      if (
        Math.abs(rig.root.position.x - nextX) > 0.002 ||
        Math.abs(rig.root.position.z - nextZ) > 0.002 ||
        Math.abs(rig.root.rotation.y - nextRot) > 0.002
      ) {
        rig.root.position.set(nextX, nextY, nextZ);
        rig.root.rotation.y = nextRot;
        rig.baseY = nextY;
        rig.bodyGroup.rotation.set(0, 0, 0);
        rig.brakeLightMat.emissiveIntensity = 0.28;
        rig.reverseLightMat.emissiveIntensity = 0;
        rig.root.updateMatrix();
        rig.root.updateMatrixWorld(true);
        changed = true;
      }
    }
    if (changed) this.shadowDirty = true;
  }

  /**
   * Smoothly animates a remote player's drivable car every frame at 60fps
   * (zero rebuilds, spinning wheels, steering angle, drift roll & optional pooled drift tire marks).
   */
  public updateRemoteCarRig(
    map: MapDefinition,
    carId: string,
    cx: number,
    cy: number,
    heading: number,
    steerAngle: number,
    speedMps: number,
    driftIntensity: number,
    vx: number,
    vy: number,
    dt: number,
  ) {
    if (this.disposed) return;
    const f = map.furniture.find((it) => it.id === carId);
    const lvl: StoryLevel = f?.level === 2 ? 2 : f?.level === 1 ? 1 : 0;
    const elevY = getFloorElevation(map, cx, cy, undefined, lvl);
    const rig = this.carRigMap.get(carId);
    if (!rig) {
      // Update cached pose for unbuilt car; it will materialize automatically once it enters view!
      const lc = this.lazyCars.get(carId);
      if (lc && !lc.built) {
        lc.cx = cx;
        lc.cy = cy;
        lc.heading = heading;
        lc.level = lvl;
        lc.elevY = elevY;
      }
      return;
    }
    const nextX = cx * this.s;
    const nextZ = cy * this.s;
    const nextRot = -heading;

    rig.root.position.set(nextX, elevY, nextZ);
    rig.root.rotation.y = nextRot;
    rig.baseY = elevY;

    // Skip expensive wheel/body-roll animation & shadow invalidation for remote cars hidden behind the camera
    if (this.viewFrustumCulling && !rig.root.visible) {
      return;
    }

    // Gentle body roll into turns & drifts
    const targetRoll = Math.max(-0.085, Math.min(0.085, -steerAngle * Math.min(1, speedMps / 8) * 0.14));
    rig.bodyGroup.rotation.x += (targetRoll - rig.bodyGroup.rotation.x) * Math.min(1, dt * 10);
    rig.bodyGroup.rotation.z *= Math.exp(-8 * dt);

    for (let i = 0; i < rig.frontSteerPivots.length; i++) {
      rig.frontSteerPivots[i].rotation.y = -steerAngle;
    }
    if (rig.steeringWheelPivot) {
      rig.steeringWheelPivot.rotation.x = steerAngle * 4.2;
    }
    if (speedMps > 0.05) {
      const spinDelta = (speedMps / (rig.wheelRadius || 0.278)) * dt;
      for (let i = 0; i < rig.wheelSpinGroups.length; i++) {
        rig.wheelSpinGroups[i].rotation.z -= spinDelta;
      }
    }

    const idleTail = this.currentMood === 'night' ? 0.65 : 0.28;
    rig.brakeLightMat.emissiveIntensity = driftIntensity > 0.25 ? 2.4 : idleTail;
    rig.reverseLightMat.emissiveIntensity = 0;
    rig.root.updateMatrix();
    rig.root.updateMatrixWorld(true);
    const carHash = `${carId}:${Math.round(cx * 0.25)},${Math.round(cy * 0.25)},${Math.round(heading * 10)}`;
    if (carHash !== this.remoteCarShadowHash) {
      this.remoteCarShadowHash = carHash;
      this.shadowDirty = true;
    }

    // Emit pooled rear tire skid marks while a remote peer drifts!
    if (driftIntensity > 0.25 && speedMps > 2.2) {
      this.skidEmitAcc += dt * (14 + speedMps * 1.8);
      if (this.skidEmitAcc >= 1) {
        this.skidEmitAcc = 0;
        const cosH = Math.cos(heading);
        const sinH = Math.sin(heading);
        const rightX = -sinH;
        const rightZ = cosH;
        const velAngle = Math.hypot(vx, vy) > 4 ? Math.atan2(vy, vx) : heading;
        const lenScale = Math.min(2.0, Math.max(0.75, speedMps * 0.14));
        for (const side of [-1, 1]) {
          const wx = nextX + cosH * rig.rearAxleX + rightX * (side * rig.halfTrackZ);
          const wz = nextZ + sinH * rig.rearAxleX + rightZ * (side * rig.halfTrackZ);
          this.fxDummy.position.set(wx, elevY + 0.042, wz);
          this.fxDummy.rotation.set(0, -velAngle, 0);
          this.fxDummy.scale.set(lenScale, 1, 0.72 + driftIntensity * 0.35);
          this.fxDummy.updateMatrix();
          this.skidMesh.setMatrixAt(this.skidCursor, this.fxDummy.matrix);
          this.skidCursor = (this.skidCursor + 1) % this.skidMax;
          if (this.skidCount < this.skidMax) this.skidCount++;
        }
        this.skidMesh.count = this.skidCount;
        this.skidMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  /** Clears pooled drift skid marks & tire smoke particles (e.g. when switching maps). */
  public clearDriftFx() {
    this.skidCursor = 0;
    this.skidCount = 0;
    this.skidMesh.count = 0;
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.smokeActiveCount = 0;
    this.smokeMesh.visible = false;
    for (let i = 0; i < this.smokeMax; i++) {
      this.smokeParticles[i].active = false;
    }
  }

  public resize(width: number, height: number) {
    if (this.disposed || width <= 0 || height <= 0) return;
    const rawDpr = window.devicePixelRatio || 1;
    const baseDpr = this.resolveTargetDpr(rawDpr);
    // CRITICAL: respect the live adaptive DPR instead of overwriting it back to baseDpr every frame!
    const targetDpr = this.adaptiveDprEnabled
      ? Number(Math.min(baseDpr, Math.max(this.minAdaptiveDpr, this.adaptiveDprState.currentDpr)).toFixed(2))
      : baseDpr;
    if (width === this.lastWidth && height === this.lastHeight && Math.abs(targetDpr - this.lastDpr) <= 0.005) {
      return;
    }
    this.lastWidth = width;
    this.lastHeight = height;
    if (Math.abs(targetDpr - this.lastDpr) > 0.005) {
      this.lastDpr = targetDpr;
      this.renderer.setPixelRatio(targetDpr);
    }
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public render(params: World3DRenderParams) {
    if (this.disposed) return;
    const {
      map,
      mapVersion,
      locale,
      timeSec,
      cameraState,
      self,
      peers,
      demoEnabled,
      demoSources,
      path,
      clickRipple,
      reactions,
      nearestSeat,
      hearingRadius,
      showHearingRing,
      showAcousticRays,
      hoveredPeerId,
      buildMode,
      buildLevel = 0,
      showUpperFloor = true,
      selfElevM,
      selfLandDipM = 0,
      builderPreview,
      selectedTarget,
      eraseHoverTarget,
      resizeRoomBounds = null,
      hoveredCorner = null,
      activeResizeCorner = null,
      resizeOpenHighlights,
      activeCar = null,
      carCamPreset = 'cockpit',
      carHeadlightsOn = null,
      raceCountdownPhase = 'idle',
    } = params;

    // 1. Rebuild static 3D map architecture whenever edited, map/locale changed, or toggling buildMode batching
    const nextKey = `${map.id}:${mapVersion}:${locale}:${map.lighting ?? 'day'}:${buildMode ? 'b' : 'v'}`;
    if (nextKey !== this.builtKey) {
      const prevMapId = this.builtKey.split(':')[0];
      if (prevMapId && prevMapId !== map.id) {
        this.clearDriftFx();
      }
      this.rebuildMap(map, locale, !buildMode);
      this.builtKey = nextKey;
      this.lastSelectKey = '';
      this.lastCornerKey = '';
      this.forceShadowNow = true;
      this.shadowDirty = true;
    }

    // 2. Toggle 3D build grid overlay, multi-story cutaway visibility & translucent build-mode roofs
    this.gridGroup.visible = buildMode;
    this.upperFloorGroup.visible = !buildMode || showUpperFloor || buildLevel >= 1;
    this.rooftopGroup.visible = !buildMode || showUpperFloor || buildLevel >= 2;
    const targetRoofOpacity = buildMode ? 0.34 : 1.0;
    for (let i = 0; i < this.roofMaterials.length; i++) {
      const rm = this.roofMaterials[i];
      if (rm.opacity !== targetRoofOpacity) {
        rm.opacity = targetRoofOpacity;
        rm.transparent = targetRoofOpacity < 0.99;
        rm.depthWrite = targetRoofOpacity >= 0.99;
        rm.needsUpdate = true;
      }
    }

    // 2a. Compute current story level & indoor lighting sample (zero-allocation spatial check)
    const isFirstPerson = cameraState.mode === 'first_person' && !buildMode;
    const curSelfElevForLight =
      typeof selfElevM === 'number'
        ? selfElevM
        : getFloorElevation(map, self.renderX, self.renderY);
    const selfLvlNow = elevationToStoryLevel(curSelfElevForLight, map);
    const isDoorOpenFast = (did: string): boolean => {
      const anim = this.doorAnimById.get(did);
      if (anim) return anim.targetOpen;
      return this.doorOpenFallbackMap.get(did) ?? false;
    };
    const indoorSample = this.indoorIndex
      ? sampleIndoorLighting(this.indoorIndex, self.renderX, self.renderY, selfLvlNow, isDoorOpenFast)
      : { indoor: 0, isCovered: false, inClosedRoom: false, nearWindow: 0, roomKind: 'outdoor' as const, roomId: null };

    // Hide sky dome, 28 drifting clouds & distant horizon hills when fully enclosed in a closed 1st-person room (saves 100% FBM sky shader cost!)
    const hideSkyIndoors =
      isFirstPerson && !buildMode && indoorSample.inClosedRoom && indoorSample.isCovered;
    this.cloudGroup.visible = !hideSkyIndoors;

    // Animate procedural realistic sky clouds/twinkling stars:
    // Use amortized SkyCubeBaker (1 hardware cubemap lookup/pixel instead of 12× noise2() FBM per pixel!),
    // with automatic transparent fallback to skyDomeMesh if cube render targets are unavailable.
    if (hideSkyIndoors) {
      this.skyDomeMesh.visible = false;
      if (this.scene.background !== this.indoorBgColor) {
        this.scene.background = this.indoorBgColor;
      }
    } else {
      const cubeInterval =
        this.graphicsQuality === 'eco' ? 2.4 : this.graphicsQuality === 'high' ? 0.75 : 1.25;
      if (this.skyBaker?.isSupported()) {
        this.skyBaker.update(this.renderer, timeSec, cubeInterval);
      }
      const bakedCube = this.skyBaker?.isSupported() ? this.skyBaker.texture : null;
      if (bakedCube) {
        this.skyDomeMesh.visible = false;
        if (this.scene.background !== bakedCube) {
          this.scene.background = bakedCube;
        }
      } else {
        this.skyDomeMesh.visible = true;
        if (this.scene.background !== this.moodBgColor) {
          this.scene.background = this.moodBgColor;
        }
        const skyInterval = this.graphicsQuality === 'eco' ? 0.085 : 0;
        if (timeSec - this.lastSkyUpdateSec >= skyInterval) {
          this.skyShaderMat.uniforms.uTime.value = timeSec;
        }
      }
      const cloudInterval = this.graphicsQuality === 'eco' ? 0.085 : 0;
      if (timeSec - this.lastSkyUpdateSec >= cloudInterval) {
        this.lastSkyUpdateSec = timeSec;
        const isEcoClouds = this.graphicsQuality === 'eco';
        for (let i = 0; i < this.cloudSprites.length; i++) {
          if (isEcoClouds && i % 2 !== 0) continue;
          const c = this.cloudSprites[i];
          const a = c.angle + timeSec * c.speed;
          c.sprite.position.set(
            Math.cos(a) * c.radius,
            c.baseY + Math.sin(timeSec * 0.14 + i) * 0.7,
            Math.sin(a) * c.radius,
          );
        }
      }
    }

    // 2b. Room/chunk/car/track/photo lazy streaming & view-frustum culling runs right after
    // camera positioning (step 3d below) so every visibility check uses this exact frame's frustum!

    // 3. Position 3D camera smoothly with frame-rate-independent exponential damping
    const rawDt = Number.isFinite(this.lastRenderSec)
      ? Math.max(0.001, timeSec - this.lastRenderSec)
      : 1 / 60;
    const rDt = Math.min(0.05, rawDt);
    this.lastRenderSec = timeSec;

    // 3a. Dynamic adaptive pixel ratio (uses real unclamped frame time so 10–30 FPS drops react fast!)
    if (this.lastWidth > 0 && this.lastHeight > 0) {
      const baseDpr = this.resolveTargetDpr(window.devicePixelRatio || 1);
      const effectiveTargetFps = this.targetFpsCap === 30 ? 30 : 60;
      const nextAdaptiveDpr = stepAdaptiveDpr(
        this.adaptiveDprState,
        rawDt,
        baseDpr,
        this.minAdaptiveDpr,
        this.adaptiveDprEnabled,
        effectiveTargetFps,
      );
      if (nextAdaptiveDpr !== null && Math.abs(nextAdaptiveDpr - this.lastDpr) >= 0.03) {
        this.lastDpr = nextAdaptiveDpr;
        this.renderer.setPixelRatio(nextAdaptiveDpr);
        this.renderer.setSize(this.lastWidth, this.lastHeight, false);
      }
      // Automatic GPU pressure relief when adaptive DPR is active:
      // 1) Step 2048px High shadow map down to 1024px (4x fewer shadow pixels) once DPR dips below 0.78
      if (this.adaptiveDprEnabled && this.shadowsEnabled && this.graphicsQuality === 'high') {
        const curDpr = this.adaptiveDprState.currentDpr;
        if (!this.autoShadowDownscaled && curDpr <= 0.78) {
          this.autoShadowDownscaled = true;
          this.sunLight.shadow.mapSize.set(1024, 1024);
          this.sunLight.shadow.radius = 1.5;
          if (this.sunLight.shadow.map) {
            this.sunLight.shadow.map.dispose();
            this.sunLight.shadow.map = null;
          }
          this.forceShadowNow = true;
        } else if (this.autoShadowDownscaled && curDpr >= 1.12 && this.adaptiveDprState.emaFps >= effectiveTargetFps * 0.95) {
          this.autoShadowDownscaled = false;
          this.sunLight.shadow.mapSize.set(2048, 2048);
          this.sunLight.shadow.radius = 2.2;
          if (this.sunLight.shadow.map) {
            this.sunLight.shadow.map.dispose();
            this.sunLight.shadow.map = null;
          }
          this.forceShadowNow = true;
        }
      }
      // 2) On severe sustained fill-rate strain (already near floor DPR & still < 58% target FPS),
      //    temporarily swap matte PBR materials to fast Lambert + disable PMREM IBL (~2.5x lighter shader).
      if (this.adaptiveDprEnabled && this.graphicsQuality !== 'eco') {
        const curDpr = this.adaptiveDprState.currentDpr;
        const ema = this.adaptiveDprState.emaFps;
        if (!this.autoLowShaderActive && curDpr <= this.minAdaptiveDpr + 0.08 && ema < effectiveTargetFps * 0.58) {
          this.autoLowShaderActive = true;
          this.scene.environment = null;
          this.fillLight.visible = false;
          this.applyEcoLambertMode(true);
        } else if (this.autoLowShaderActive && curDpr >= 0.85 && ema >= effectiveTargetFps * 0.94) {
          this.autoLowShaderActive = false;
          this.scene.environment = this.envRT?.texture ?? null;
          this.fillLight.visible = true;
          this.applyEcoLambertMode(false);
        }
      }
    }

    // 3a2. Smooth indoor/outdoor lighting adaptation (dim, atmospheric hallways & classrooms with ZERO extra FPS cost!)
    const lightLerp = 1 - Math.exp(-4.6 * rDt);
    this.smoothedIndoor += (indoorSample.indoor - this.smoothedIndoor) * lightLerp;
    this.smoothedNearWin += (indoorSample.nearWindow - this.smoothedNearWin) * lightLerp;
    const isEcoNow = this.graphicsQuality === 'eco';
    const rigTargets = computeLightingRigTargets({
      mood: this.currentMood,
      indoor: this.smoothedIndoor,
      nearWindow: this.smoothedNearWin,
      inClosedRoom: indoorSample.inClosedRoom,
      isCovered: indoorSample.isCovered,
      isOpenWorld: this.isOpenWorld,
      isGarden: map.id === 'garden',
      isClassroom: map.id === 'classroom',
      shadowsEnabled: this.renderer.shadowMap.enabled,
      quality: this.graphicsQuality,
      mode: this.indoorLightingMode,
      buildMode,
    });
    this.hemiLight.intensity += (rigTargets.hemiIntensity - this.hemiLight.intensity) * lightLerp;
    this.tmpColSky.set(rigTargets.hemiSkyHex);
    this.tmpColGnd.set(rigTargets.hemiGroundHex);
    this.hemiLight.color.lerp(this.tmpColSky, lightLerp);
    this.hemiLight.groundColor.lerp(this.tmpColGnd, lightLerp);
    this.sunLight.intensity += (rigTargets.sunIntensity - this.sunLight.intensity) * lightLerp;
    if (!isEcoNow) {
      this.fillLight.intensity += (rigTargets.fillIntensity - this.fillLight.intensity) * lightLerp;
      const sceneWithEnv = this.scene as THREE.Scene & { environmentIntensity?: number };
      const curEnv = sceneWithEnv.environmentIntensity ?? 0.5;
      sceneWithEnv.environmentIntensity = curEnv + (rigTargets.envIntensity - curEnv) * lightLerp;
    }
    this.renderer.toneMappingExposure +=
      (rigTargets.exposure - this.renderer.toneMappingExposure) * lightLerp;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near += (rigTargets.fogNear - this.scene.fog.near) * lightLerp;
      this.scene.fog.far += (rigTargets.fogFar - this.scene.fog.far) * lightLerp;
      this.tmpColFog.set(rigTargets.fogHex);
      this.scene.fog.color.lerp(this.tmpColFog, lightLerp);
    }
    if (Math.abs(this.camera.far - rigTargets.cameraFar) > 25) {
      this.camera.far = rigTargets.cameraFar;
      this.camera.updateProjectionMatrix();
    }
    // Gentle short-range personal fill only when inside dim rooms/hallways
    const wantPlayerFill = rigTargets.playerFillIntensity;
    if (wantPlayerFill > 0.03) {
      this.playerFillLight.visible = true;
      this.playerFillLight.intensity += (wantPlayerFill - this.playerFillLight.intensity) * lightLerp;
      this.tmpColFill.set(rigTargets.playerFillHex);
      this.playerFillLight.color.lerp(this.tmpColFill, lightLerp);
      this.playerFillLight.position.set(
        self.renderX * this.s,
        curSelfElevForLight + 2.05,
        self.renderY * this.s,
      );
    } else if (this.playerFillLight.visible) {
      this.playerFillLight.intensity *= Math.exp(-8 * rDt);
      if (this.playerFillLight.intensity < 0.02) {
        this.playerFillLight.intensity = 0;
        this.playerFillLight.visible = false;
      }
    }
    if (this.windowPoolMat) {
      const targetWinOp = buildMode ? 0.08 : rigTargets.windowPoolOpacity * (0.55 + this.smoothedIndoor * 0.7);
      this.windowPoolMat.opacity += (targetWinOp - this.windowPoolMat.opacity) * lightLerp;
    }
    if (this.trofferGlowMat) {
      const dimBoost = this.currentMood === 'night' ? 0.42 : this.indoorLightingMode === 'moody' ? 0.22 : 0.28;
      this.trofferGlowMat.opacity = buildMode ? 0.08 : dimBoost;
    }

    // 3a3. Pooled indoor ceiling PointLights + dynamic PointLight distance culling (~8Hz)
    if (timeSec - this.lastLightCullSec >= 0.125) {
      this.lastLightCullSec = timeSec;
      const pxM = self.renderX * this.s;
      const pzM = self.renderY * this.s;
      const maxPool = isEcoNow ? 1 : 2;
      const anchors = this.indoorIndex?.ceilingLights;
      if (anchors && anchors.length > 0 && !buildMode && this.smoothedIndoor > 0.18 && this.indoorLightingMode !== 'bright') {
        let bestIdx0 = -1;
        let bestD0 = 14 * 14;
        let bestIdx1 = -1;
        let bestD1 = 14 * 14;
        for (let i = 0; i < anchors.length; i++) {
          const a = anchors[i];
          if (a.level !== selfLvlNow) continue;
          if (a.roomId && this.closedRoomIds.has(a.roomId)) continue;
          const dx = a.xPx * this.s - pxM;
          const dz = a.yPx * this.s - pzM;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestD0) {
            bestD1 = bestD0;
            bestIdx1 = bestIdx0;
            bestD0 = dSq;
            bestIdx0 = i;
          } else if (dSq < bestD1) {
            bestD1 = dSq;
            bestIdx1 = i;
          }
        }
        const picks = [bestIdx0, bestIdx1];
        for (let slot = 0; slot < this.indoorLightPool.length; slot++) {
          const pl = this.indoorLightPool[slot];
          const idx = slot < maxPool ? picks[slot] : -1;
          if (idx >= 0) {
            const a = anchors[idx];
            pl.position.set(a.xPx * this.s, a.ceilYM - 0.18, a.yPx * this.s);
            const distFade = Math.max(0.25, 1 - Math.sqrt(slot === 0 ? bestD0 : bestD1) / 14);
            pl.intensity = rigTargets.ceilingPoolIntensity * distFade * Math.min(1, this.smoothedIndoor * 1.25);
            pl.color.set(a.kind === 'hallway' ? '#ECE8DC' : '#F4EFE2');
            pl.visible = pl.intensity > 0.08;
          } else {
            pl.visible = false;
            pl.intensity = 0;
          }
        }
      } else {
        for (let slot = 0; slot < this.indoorLightPool.length; slot++) {
          this.indoorLightPool[slot].visible = false;
          this.indoorLightPool[slot].intensity = 0;
        }
      }

      // Cull decorative map PointLights beyond active tier radius
      const maxLampCount = isEcoNow ? 2 : this.graphicsQuality === 'high' ? 6 : 4;
      const maxLampDistSq = (isEcoNow ? 18 : this.graphicsQuality === 'high' ? 38 : 26) ** 2;
      let enabledLamps = 0;
      for (let i = 0; i < this.lampLights.length; i++) {
        const l = this.lampLights[i];
        const dSq = (l.position.x - pxM) ** 2 + (l.position.z - pzM) ** 2;
        if (dSq <= maxLampDistSq && enabledLamps < maxLampCount) {
          l.visible = true;
          enabledLamps++;
        } else {
          l.visible = false;
        }
      }
    }

    this.fpCeilingGroup.visible = isFirstPerson;
    this.dimBracketGroup.visible = !isFirstPerson;

    if (!Number.isFinite(this.smoothYaw)) {
      const initSelfElev =
        typeof selfElevM === 'number'
          ? selfElevM
          : getFloorElevation(map, self.renderX, self.renderY);
      this.smoothYaw = cameraState.yaw;
      this.smoothFpPitch = cameraState.fpPitch;
      this.smoothOrbitPitch = cameraState.pitch;
      this.smoothOrbitDist = cameraState.distance;
      this.smoothTargetX = cameraState.targetX * this.s;
      this.smoothTargetZ = cameraState.targetY * this.s;
      this.smoothTargetY = buildMode ? getStoryBuildPlaneY(map, buildLevel) : initSelfElev;
      this.fpEyeY = initSelfElev + (activeCar ? 1.07 : self.sittingSeatId ? 1.16 : 1.58);
    }

    const yawDelta = normalizeAngleDelta(cameraState.yaw - this.smoothYaw);
    const rotAlpha = 1 - Math.exp(-(isFirstPerson ? 26 : 16) * rDt);
    this.smoothYaw += yawDelta * rotAlpha;
    this.smoothFpPitch += (cameraState.fpPitch - this.smoothFpPitch) * rotAlpha;

    const fwdX = Math.sin(this.smoothYaw);
    const fwdZ = -Math.cos(this.smoothYaw);

    // Pre-sync driven car transform BEFORE camera placement so 1st-person cockpit has ZERO 1-frame lag or pillar clip!
    const liveCar = !buildMode ? activeCar : null;
    const liveCarRig = liveCar ? this.ensureCarMaterialized(liveCar.carId) : null;
    if (liveCar && liveCarRig) {
      liveCarRig.root.visible = true;
      const carElevY = getFloorElevation(map, liveCar.x, liveCar.y, undefined, liveCar.level);
      liveCarRig.baseY = carElevY;
      liveCarRig.root.position.set(liveCar.x * this.s, carElevY, liveCar.y * this.s);
      liveCarRig.root.rotation.y = -liveCar.heading;
      liveCarRig.bodyGroup.rotation.x = liveCar.bodyRoll;
      liveCarRig.bodyGroup.rotation.z = -liveCar.bodyPitch;
    }

    // Toggle crystal-clear interior glass + hide driver's own headrest strictly while seated in 1st-person cockpit!
    const wantCockpitCarId =
      isFirstPerson && liveCar && liveCarRig && carCamPreset === 'cockpit' ? liveCar.carId : null;
    if (this.activeCockpitCarId !== wantCockpitCarId) {
      if (this.activeCockpitCarId) {
        const prevRig = this.carRigMap.get(this.activeCockpitCarId);
        if (prevRig) {
          if (prevRig.glassMat && prevRig.baseGlassOpacity !== undefined) {
            prevRig.glassMat.opacity = prevRig.baseGlassOpacity;
          }
          if (prevRig.rearGlassMat && prevRig.baseRearGlassOpacity !== undefined) {
            prevRig.rearGlassMat.opacity = prevRig.baseRearGlassOpacity;
          }
          if (prevRig.driverHeadrest) prevRig.driverHeadrest.visible = true;
        }
      }
      if (wantCockpitCarId && liveCarRig) {
        if (liveCarRig.glassMat) liveCarRig.glassMat.opacity = 0.055;
        if (liveCarRig.rearGlassMat) liveCarRig.rearGlassMat.opacity = 0.13;
        if (liveCarRig.driverHeadrest) liveCarRig.driverHeadrest.visible = false;
      }
      this.activeCockpitCarId = wantCockpitCarId;
    }

    // Update Start/Finish gantry countdown lights on the outdoor Drift & Race Circuit
    // (Drift start gantry lights animate after frustum visibility check in step 3d)

    if (isFirstPerson && liveCar && liveCarRig) {
      // Dedicated precision 1st-person car camera (Cockpit / Racing Hood) locked directly to car chassis!
      this.smoothSafeCamDist = Number.NaN;
      this.smoothSafeCamY = Number.NaN;
      this.fpLastX = Number.NaN;
      this.fpBobAmp = 0;

      const isHood = carCamPreset === 'hood';
      const anchor = isHood
        ? (liveCarRig.hoodCamLocal ?? { x: 0.9, y: 1.12, z: 0 })
        : (liveCarRig.driverEyeLocal ?? { x: -0.05, y: 1.2, z: -0.34 });

      // Apply subtle stabilized suspension pitch/roll (42% of chassis move) + tiny high-speed asphalt vibration
      const stabRoll = liveCar.bodyRoll * (isHood ? 0.55 : 0.42);
      const stabPitch = -liveCar.bodyPitch * (isHood ? 0.5 : 0.4);
      const roadVib =
        liveCar.speedMps > 2.5
          ? Math.sin(timeSec * 29) * Math.min(0.0045, liveCar.speedMps * 0.00022)
          : 0;
      const pivotH = 0.55;
      const relY = anchor.y - pivotH;
      const ly = pivotH + relY + anchor.x * Math.sin(stabPitch) - anchor.z * Math.sin(stabRoll) + roadVib;
      const lx = anchor.x - relY * Math.sin(stabPitch);
      const lz = anchor.z + relY * Math.sin(stabRoll);

      const cosH = Math.cos(liveCar.heading);
      const sinH = Math.sin(liveCar.heading);
      const worldX = liveCarRig.root.position.x + lx * cosH - lz * sinH;
      const worldZ = liveCarRig.root.position.z + lx * sinH + lz * cosH;
      const worldY = liveCarRig.baseY + ly;
      this.fpEyeY = worldY;

      // Dynamic racing FOV: crisp wide 76° cockpit (72° hood) expanding up to +8° at top speed & drift!
      const speedNorm = Math.min(1, liveCar.speedMps / 19);
      const targetFov = (isHood ? 72 : 76) + speedNorm * 7.5 + liveCar.driftIntensity * 2.2;
      this.smoothCarFov += (targetFov - this.smoothCarFov) * (1 - Math.exp(-7 * rDt));
      const wantNear = isHood ? 0.06 : 0.035;
      if (Math.abs(this.camera.fov - this.smoothCarFov) > 0.08 || Math.abs(this.camera.near - wantNear) > 0.005) {
        this.camera.fov = this.smoothCarFov;
        this.camera.near = wantNear;
        this.camera.updateProjectionMatrix();
      }

      // Intelligent Look-to-Apex & Drift counter-look: turns driver's head slightly into corners & slides!
      const rawApex =
        liveCar.speedMps > 1.8 && liveCar.forwardSpeedMps >= -0.3
          ? liveCar.steerAngle * 0.22 + liveCar.slipAngle * 0.36
          : 0;
      const clampedApex = Math.max(-0.26, Math.min(0.26, rawApex));
      this.smoothCarLookApex += (clampedApex - this.smoothCarLookApex) * (1 - Math.exp(-8.5 * rDt));

      // Lock yaw tightly to cameraState.yaw (which tracks activeCar.heading + any manual free-look offset)
      const camYaw = cameraState.yaw + (isHood ? this.smoothCarLookApex * 0.55 : this.smoothCarLookApex);
      this.smoothYaw = cameraState.yaw;
      const camRoll = -liveCar.bodyRoll * (isHood ? 0.35 : 0.26);
      const camPitch = this.smoothFpPitch + liveCar.bodyPitch * 0.22;

      this.camera.position.set(worldX, worldY, worldZ);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(camPitch, -camYaw, camRoll, 'YXZ');
    } else if (isFirstPerson) {
      this.smoothSafeCamDist = Number.NaN;
      this.smoothSafeCamY = Number.NaN;
      this.smoothCarLookApex = 0;
      this.smoothCarFov = 63;
      const eyeX = self.renderX * this.s;
      const eyeZ = self.renderY * this.s;
      let speedMps = 0;
      if (Number.isFinite(this.fpLastX)) {
        const stepDist = Math.hypot(eyeX - this.fpLastX, eyeZ - this.fpLastZ);
        if (stepDist > 0.0005 && stepDist < 1.5 && !self.sittingSeatId) {
          this.fpWalkPhase += stepDist * 2.85;
          speedMps = stepDist / rDt;
        }
      }
      this.fpLastX = eyeX;
      this.fpLastZ = eyeZ;

      const baseLift =
        typeof selfElevM === 'number'
          ? selfElevM
          : getFloorElevation(map, self.renderX, self.renderY);
      const jumpLift = self.jumpY && Number.isFinite(self.jumpY) ? Math.max(0, self.jumpY) : 0;
      const dipLift = selfLandDipM > 0 ? Math.min(0.2, selfLandDipM) : 0;
      // While airborne the eye height snaps to the physics arc (no lag = no nausea);
      // the landing knee-bend dip then eases back out on its own spring.
      const targetEyeY = baseLift + (self.sittingSeatId ? 1.16 : 1.58) + jumpLift - dipLift;
      const eyeAlpha = 1 - Math.exp(-(jumpLift > 0.01 ? 30 : 12) * rDt);
      this.fpEyeY += (targetEyeY - this.fpEyeY) * eyeAlpha;

      // Ultra-subtle walking bob that decays smoothly to exactly 0 whenever you stop
      const targetBobAmp = !self.sittingSeatId && speedMps > 0.25 ? Math.min(1, speedMps / 2.8) * 0.012 : 0;
      this.fpBobAmp += (targetBobAmp - this.fpBobAmp) * (1 - Math.exp(-10 * rDt));
      const headBob = Math.sin(this.fpWalkPhase * 2) * this.fpBobAmp;
      const eyeY = this.fpEyeY + headBob;

      if (Math.abs(this.camera.fov - 63) > 0.05 || Math.abs(this.camera.near - 0.08) > 0.005) {
        this.camera.fov = 63;
        this.camera.near = 0.08;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.set(eyeX, eyeY, eyeZ);
      // Native YXZ FPS Euler rotation: zero roll jitter & natural up/down tilt without fish-eye wobble
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.smoothFpPitch, -this.smoothYaw, 0, 'YXZ');
    } else {
      this.fpLastX = Number.NaN;
      this.fpBobAmp = 0;
      this.smoothCarLookApex = 0;
      const desiredOrbitFov = liveCar
        ? 48 + Math.min(1, liveCar.speedMps / 19) * 6.5 + liveCar.driftIntensity * 2.0
        : 44;
      if (Math.abs(this.camera.fov - desiredOrbitFov) > 0.12 || Math.abs(this.camera.near - 0.08) > 0.005) {
        this.camera.fov = liveCar
          ? this.camera.fov + (desiredOrbitFov - this.camera.fov) * (1 - Math.exp(-6 * rDt))
          : 44;
        this.camera.near = 0.08;
        this.camera.updateProjectionMatrix();
      }
      const orbAlpha = 1 - Math.exp(-14 * rDt);
      const walkElevY =
        typeof selfElevM === 'number'
          ? selfElevM
          : getFloorElevation(map, self.renderX, self.renderY);
      const desiredTargetY = buildMode ? getStoryBuildPlaneY(map, buildLevel) : walkElevY;
      this.smoothOrbitPitch += (cameraState.pitch - this.smoothOrbitPitch) * orbAlpha;
      this.smoothOrbitDist += (cameraState.distance - this.smoothOrbitDist) * orbAlpha;
      this.smoothTargetX += (cameraState.targetX * this.s - this.smoothTargetX) * orbAlpha;
      this.smoothTargetZ += (cameraState.targetY * this.s - this.smoothTargetZ) * orbAlpha;
      this.smoothTargetY += (desiredTargetY - this.smoothTargetY) * orbAlpha;

      const horiz = this.smoothOrbitDist * Math.cos(this.smoothOrbitPitch);
      const idealCamX = this.smoothTargetX - fwdX * horiz;
      const idealCamY = this.smoothTargetY + 0.75 + this.smoothOrbitDist * Math.sin(this.smoothOrbitPitch);
      const idealCamZ = this.smoothTargetZ - fwdZ * horiz;

      if (!buildMode && cameraState.followSelf) {
        // Strict third-person collision: never go behind walls/closed doors or stay above ceilings/roofs!
        const pivotX = this.smoothTargetX;
        const pivotY =
          this.smoothTargetY + (activeCar ? 1.32 : self.sittingSeatId ? 1.16 : 1.48);
        const pivotZ = this.smoothTargetZ;

        const safe = resolveThirdPersonCamera({
          map,
          scale: this.s,
          pivotX,
          pivotY,
          pivotZ,
          baseElevY: this.smoothTargetY,
          idealX: idealCamX,
          idealY: idealCamY,
          idealZ: idealCamZ,
          marginM: 0.24,
          minDistM: activeCar ? 1.65 : 0.55,
        });

        // Fast pull-in on wall/ceiling hit (zero clipping frames!), gentle smooth pull-out when space clears
        const safeHoriz = Math.hypot(safe.x - pivotX, safe.z - pivotZ);
        if (!Number.isFinite(this.smoothSafeCamDist)) {
          this.smoothSafeCamDist = safeHoriz;
          this.smoothSafeCamY = safe.y;
        } else {
          if (safeHoriz < this.smoothSafeCamDist) {
            // Immediate hard clamp when blocked so camera never peeks behind a wall
            this.smoothSafeCamDist = safeHoriz;
          } else {
            this.smoothSafeCamDist += (safeHoriz - this.smoothSafeCamDist) * (1 - Math.exp(-7 * rDt));
          }
          if (safe.hitCeiling && safe.y < this.smoothSafeCamY) {
            // Immediate drop underneath overhead roof/ceiling so the character stays fully visible
            this.smoothSafeCamY = safe.y;
          } else {
            const yRate = safe.y < this.smoothSafeCamY ? 18 : 6.5;
            this.smoothSafeCamY += (safe.y - this.smoothSafeCamY) * (1 - Math.exp(-yRate * rDt));
          }
        }

        const dirX = safeHoriz > 1e-4 ? (safe.x - pivotX) / safeHoriz : -fwdX;
        const dirZ = safeHoriz > 1e-4 ? (safe.z - pivotZ) / safeHoriz : -fwdZ;
        const finalDist = Math.min(safeHoriz, this.smoothSafeCamDist);
        const finalCamY =
          safe.overheadCeilingY !== null
            ? Math.min(this.smoothSafeCamY, Math.max(this.smoothTargetY + 0.6, safe.overheadCeilingY - 0.24))
            : this.smoothSafeCamY;

        this.camera.position.set(
          pivotX + dirX * finalDist,
          finalCamY,
          pivotZ + dirZ * finalDist,
        );
        const lookY =
          this.smoothTargetY + (activeCar ? 0.85 : self.sittingSeatId ? 0.88 : 1.18);
        this.camera.lookAt(pivotX, lookY, pivotZ);
      } else {
        this.smoothSafeCamDist = Number.NaN;
        this.smoothSafeCamY = Number.NaN;
        this.camera.position.set(idealCamX, idealCamY, idealCamZ);
        this.camera.lookAt(this.smoothTargetX, this.smoothTargetY + 0.55, this.smoothTargetZ);
      }
    }

    // 3b. Keep sky dome, drifting 3D clouds, horizon hills & crisp build grid cleanly positioned
    const activeBuildPlaneY = buildMode ? getStoryBuildPlaneY(map, buildLevel) : 0;
    const activeGridY = buildMode
      ? activeBuildPlaneY + (buildLevel >= 1 ? 0.015 : 0)
      : 0;
    this.horizonHillsGroup.visible = this.isOpenWorld && !hideSkyIndoors;
    if (this.isOpenWorld) {
      const focusX = isFirstPerson ? self.renderX * this.s : this.smoothTargetX;
      const focusZ = isFirstPerson ? self.renderY * this.s : this.smoothTargetZ;
      this.skyDomeMesh.position.set(focusX, 0, focusZ);
      this.cloudGroup.position.set(focusX, 0, focusZ);
      this.horizonHillsGroup.position.set(focusX, -0.5, focusZ);
      this.surroundMesh.position.set(focusX, -0.09, focusZ);

      const majorStep = 128 * this.s;
      this.gridGroup.position.set(
        Math.round(focusX / majorStep) * majorStep,
        activeGridY,
        Math.round(focusZ / majorStep) * majorStep,
      );

      // Snap directional shadow frustum cleanly around player (tighter indoors to stop edge light leaks!)
      const shadowSnap = 3;
      const sx = Math.round(focusX / shadowSnap) * shadowSnap;
      const sz = Math.round(focusZ / shadowSnap) * shadowSnap;
      if (sx !== this.lastShadowSnapX || sz !== this.lastShadowSnapZ) {
        this.lastShadowSnapX = sx;
        this.lastShadowSnapZ = sz;
        this.sunLight.target.position.set(sx, 0, sz);
        this.sunLight.position.set(
          sx + this.sunOffset.x,
          this.sunOffset.y,
          sz + this.sunOffset.z,
        );
        this.sunLight.target.updateMatrixWorld();
        this.forceShadowNow = true;
        this.shadowDirty = true;
      }
    } else {
      const cx = (map.width * this.s) / 2;
      const cz = (map.height * this.s) / 2;
      this.cloudGroup.position.set(cx, 0, cz);
      this.gridGroup.position.set(0, activeGridY, 0);
    }

    // 3d. True view-frustum lazy streaming & behind-camera occlusion culling
    // (runs right after camera matrix finalization, before animations, avatars & shadow map pass!)
    this.viewFrustum.updateFromCamera(this.camera);
    const baseCullCounts = this.applyViewFrustumStreamingAndCulling({
      map,
      buildMode,
      isFirstPerson,
      isEcoNow,
      hideSkyIndoors,
      selfX: self.renderX,
      selfY: self.renderY,
      selfLevel: selfLvlNow,
      isCovered: indoorSample.isCovered,
      inClosedRoom: indoorSample.inClosedRoom,
      activeCarId: liveCar?.carId ?? null,
      isDoorOpenFast,
      timeSec,
    });
    if (this.driftTrackHandle && this.driftTrackHandle.group.visible) {
      this.driftTrackHandle.setStartLightPhase(raceCountdownPhase, timeSec);
    }

    // 4. Animate fountains, firepits, vinyl platters & zero-allocation hinged doors
    this.animateProps(timeSec, demoEnabled);
    if (this.activeDoorAnims > 0 && this.doorAnimEntries.length > 0) {
      const doorAlpha = 1 - Math.exp(-11 * rDt);
      let stillMoving = 0;
      for (let i = 0; i < this.doorAnimEntries.length; i++) {
        const entry = this.doorAnimEntries[i];
        const target = entry.targetOpen ? 1 : 0;
        let cur = this.doorAnimProgress.get(entry.id) ?? target;
        const diff = target - cur;
        if (Math.abs(diff) > 0.001) {
          cur += diff * doorAlpha;
          if (Math.abs(target - cur) <= 0.002) {
            cur = target;
            // Only the settled pose invalidates the sun shadow map: re-rendering the whole
            // 2048² shadow map on EVERY swing frame was the actual door-open FPS spike.
            this.shadowDirty = true;
          } else {
            stillMoving++;
          }
          this.doorAnimProgress.set(entry.id, cur);
          for (let j = 0; j < entry.pivots.length; j++) {
            const p = entry.pivots[j];
            p.pivot.rotation.y = p.openAngle * cur;
            p.pivot.updateMatrix();
          }
        }
      }
      this.activeDoorAnims = stillMoving;
      if (stillMoving === 0) {
        // Doors came to rest: refresh shadows once so the open doorway casts correct light.
        this.shadowDirty = true;
      }
    }

    // 4a. Continue time-sliced classroom construction (~3.5ms/frame) so opening a door with 50+
    // desks, chairs & whiteboards never blocks the frame the door animation starts on.
    if (this.roomsBuilding.size > 0) {
      const buildBudgetMs = this.graphicsQuality === 'eco' ? 2.2 : 3.5;
      for (const idx of Array.from(this.roomsBuilding)) {
        const lr = this.lazyRooms[idx];
        if (!lr) {
          this.roomsBuilding.delete(idx);
          continue;
        }
        if (lr.materializeStep(buildBudgetMs)) {
          lr.built = true;
          lr.group.visible = lr.visible;
          if (this.ecoLambertActive) this.applyEcoLambertToSubtree(lr.group, true);
          this.roomsBuilding.delete(idx);
          this.shadowDirty = true;
        }
      }
    }

    // 4b. Live GPU update for active drivable car + headlight beam + pooled drift skid marks & smoke
    this.updateActiveCarAndFx(map, buildMode ? null : activeCar, rDt, carHeadlightsOn);

    // 5. Active zone subtle highlight pulse
    this.updateZoneHighlight(map, self.zoneId, timeSec);

    // 6. Hearing ring, stage pulse, nearest seat, click ripple, walking path
    const selfZone = self.zoneId ? map.zones.find((z) => z.id === self.zoneId) : null;
    const isPrivate = selfZone?.kind === 'private';
    const isStage = selfZone?.kind === 'stage';

    const r = hearingRadius * this.s;
    const mapSpanM = Math.max(map.outerBounds.w, map.outerBounds.h) * this.s;
    const selfFloorY =
      typeof selfElevM === 'number'
        ? selfElevM
        : getFloorElevation(map, self.renderX, self.renderY);
    const showRing =
      showHearingRing && !buildMode && !isFirstPerson && !isPrivate && !isStage && r < mapSpanM * 0.92;
    this.hearingRingMesh.visible = showRing;
    this.hearingDiscMesh.visible = showRing;
    if (showRing) {
      this.hearingRingMesh.position.set(self.renderX * this.s, selfFloorY + 0.035, self.renderY * this.s);
      this.hearingRingMesh.scale.set(r, r, 1);
      this.hearingDiscMesh.position.set(self.renderX * this.s, selfFloorY + 0.03, self.renderY * this.s);
      this.hearingDiscMesh.scale.set(r, r, 1);
    }

    this.stagePulseMesh.visible = Boolean(isStage && !buildMode && !isFirstPerson);
    if (this.stagePulseMesh.visible) {
      const ph = (timeSec * 0.55) % 1;
      const r = 0.9 + ph * 6.5;
      this.stagePulseMesh.position.set(self.renderX * this.s, selfFloorY + 0.045, self.renderY * this.s);
      this.stagePulseMesh.scale.set(r, r, 1);
      (this.stagePulseMesh.material as THREE.MeshBasicMaterial).opacity = (1 - ph) * 0.55;
    }

    if (nearestSeat && !self.sittingSeatId && !buildMode) {
      const seatLvl: StoryLevel = nearestSeat.level === 2 ? 2 : nearestSeat.level === 1 ? 1 : 0;
      const seatFloorY = getFloorElevation(map, nearestSeat.x, nearestSeat.y, undefined, seatLvl);
      const pulse = 1 + Math.sin(timeSec * 4.5) * 0.08;
      this.seatRingMesh.visible = true;
      this.seatRingMesh.position.set(nearestSeat.x * this.s, seatFloorY + 0.05, nearestSeat.y * this.s);
      this.seatRingMesh.scale.set(pulse, pulse, 1);
    } else {
      this.seatRingMesh.visible = false;
    }

    if (clickRipple && !buildMode) {
      const age = (performance.now() - clickRipple.startedAt) / 520;
      if (age >= 0 && age < 1) {
        const r = 0.16 + age * 0.72;
        this.clickRippleMesh.visible = true;
        this.clickRippleMesh.position.set(clickRipple.x * this.s, selfFloorY + 0.055, clickRipple.y * this.s);
        this.clickRippleMesh.scale.set(r, r, 1);
        (this.clickRippleMesh.material as THREE.MeshBasicMaterial).opacity = (1 - age) * 0.75;
      } else {
        this.clickRippleMesh.visible = false;
      }
    } else {
      this.clickRippleMesh.visible = false;
    }

    this.updatePathVisual(self, path, buildMode, timeSec);

    // 7. Demo non-person ambient beacon labels & rings
    this.updateDemoBeacons(demoEnabled, demoSources, locale, timeSec);

    // 8. Stylized 3D Avatars (self + remote peers + demo person bots)
    const activeIds = new Set<string>();

    const hideSelfBody = cameraState.mode === 'first_person' && !buildMode;
    activeIds.add('__self__');
    this.syncAvatarRig('__self__', {
      x: self.renderX,
      y: self.renderY,
      facing: self.renderFacing,
      name: self.name,
      color: self.color,
      emoji: self.emoji,
      isSelf: true,
      isDemo: false,
      micOn: self.micOn,
      speaking: self.speaking,
      audioLevel: self.audioLevel,
      handRaised: self.handRaised,
      status: self.status,
      sitting: Boolean(self.sittingSeatId),
      link: undefined,
      videoEl: self.camOn ? self.videoEl ?? null : null,
      hovered: false,
      visible: !hideSelfBody,
      floorLift:
        typeof selfElevM === 'number'
          ? selfElevM
          : getFloorElevation(map, self.renderX, self.renderY),
      jumpY: self.jumpY ?? 0,
      locale,
      timeSec,
      dt: rDt,
    });

    for (const p of peers) {
      activeIds.add(p.id);
      let peerFloorLift: number;
      if (typeof p.renderElevM === 'number' && Number.isFinite(p.renderElevM)) {
        peerFloorLift = p.renderElevM;
      } else if (typeof p.elevM === 'number' && Number.isFinite(p.elevM)) {
        peerFloorLift = p.elevM;
      } else if (p.sittingSeatId && p.sittingSeatId !== '__car_driver') {
        const pSeat = map.seats.find((s) => s.id === p.sittingSeatId);
        peerFloorLift = pSeat
          ? getFloorElevation(
              map,
              pSeat.x,
              pSeat.y,
              undefined,
              pSeat.level === 2 ? 2 : pSeat.level === 1 ? 1 : 0,
            )
          : getFloorElevation(map, p.renderX, p.renderY, this.peerLastElev.get(p.id));
      } else {
        peerFloorLift = getFloorElevation(map, p.renderX, p.renderY, this.peerLastElev.get(p.id));
      }
      this.peerLastElev.set(p.id, peerFloorLift);
      // Skip loading/rendering remote avatars sealed inside closed rooms, beyond fog range,
      // or behind/outside the active camera frustum (spatial voice audio keeps playing unimpaired!).
      let peerVisible = true;
      if (!buildMode) {
        const peerDistM = Math.hypot(
          (p.renderX - self.renderX) * this.s,
          (p.renderY - self.renderY) * this.s,
        );
        const maxPeerDist = this.scene.fog instanceof THREE.Fog ? this.scene.fog.far + 8 : 140;
        if (peerDistM > maxPeerDist) {
          peerVisible = false;
        } else if (this.roomCullingIndex && this.closedRoomIds.size > 0) {
          const pLvl = elevationToStoryLevel(peerFloorLift, map);
          const pRoom = findEnclosedRoomAt(this.roomCullingIndex, pLvl, p.renderX, p.renderY, 1);
          if (pRoom && this.closedRoomIds.has(pRoom.id)) {
            peerVisible = false;
          }
        }
        if (
          peerVisible &&
          this.viewFrustumCulling &&
          !this.viewFrustum.isSphereInView(
            p.renderX * this.s,
            peerFloorLift + 0.95,
            p.renderY * this.s,
            0.95,
            { padM: 2.2, nearKeepM: 3.2 },
          )
        ) {
          peerVisible = false;
        }
      }
      if (peerVisible) {
        baseCullCounts.visible++;
      } else if (this.avatarRigs.has(p.id)) {
        baseCullCounts.hidden++;
      } else {
        baseCullCounts.deferred++;
      }
      this.syncAvatarRig(p.id, {
        x: p.renderX,
        y: p.renderY,
        facing: p.renderFacing,
        name: p.name,
        color: p.color,
        emoji: p.emoji,
        isSelf: false,
        isDemo: false,
        micOn: p.micOn,
        speaking: p.speaking || p.audioLevel > 0.08,
        audioLevel: Math.max(p.audioLevel, p.speaking ? 0.35 : 0),
        handRaised: p.handRaised,
        status: p.status,
        sitting: Boolean(p.sittingSeatId),
        link: p.link,
        videoEl: p.camOn && peerVisible ? p.videoEl ?? null : null,
        hovered: hoveredPeerId === p.id,
        visible: peerVisible,
        floorLift: peerFloorLift,
        jumpY: p.jumpY ?? 0,
        locale,
        timeSec,
        dt: rDt,
      });
    }

    if (demoEnabled) {
      for (const ds of demoSources) {
        if (!ds.def.isPerson) continue;
        activeIds.add(ds.def.id);
        this.syncAvatarRig(ds.def.id, {
          x: ds.def.x,
          y: ds.def.y,
          facing: ds.def.facing ?? 0,
          name: locale === 'fa' ? ds.def.nameFa : ds.def.nameEn,
          color: ds.def.color,
          emoji: ds.def.emoji,
          isSelf: false,
          isDemo: true,
          micOn: true,
          speaking: ds.speaking,
          audioLevel: ds.audioLevel,
          handRaised: false,
          status: 'available',
          sitting:
            ds.def.id === 'demo-sara' ||
            ds.def.id === 'demo-classmate' ||
            ds.def.id === 'demo-student-back',
          link: ds.link,
          videoEl: null,
          hovered: hoveredPeerId === ds.def.id,
          visible: true,
          floorLift: getFloorElevation(map, ds.def.x, ds.def.y),
          locale,
          timeSec,
          dt: rDt,
        });
      }
    }

    for (const [id, rig] of this.avatarRigs.entries()) {
      if (!activeIds.has(id)) {
        this.disposeAvatarRig(rig);
        this.avatarGroup.remove(rig.root);
        this.avatarRigs.delete(id);
        this.peerLastElev.delete(id);
      }
    }

    this.viewCullingStats = buildViewCullingStats(
      baseCullCounts.visible,
      baseCullCounts.hidden,
      baseCullCounts.deferred,
    );

    // 9. 3D Acoustic tether arcs & wall-occlusion collision spheres (hidden in 1st-person so arcs never cross your eyes)
    this.updateAcousticArcs(
      showAcousticRays && !buildMode && !isFirstPerson,
      self,
      peers,
      demoEnabled ? demoSources : [],
      hoveredPeerId,
      locale,
    );

    // 10. Floating 3D emoji reactions
    this.updateReactions(reactions, self, peers);

    // 11. World Builder live 3D ghost preview, selection/erase highlight & draggable room corner handles
    this.updateBuilderPreview(map, buildMode ? builderPreview : { kind: 'none' }, locale);
    this.updateSelectionHighlight(map, buildMode ? selectedTarget : null, buildMode ? eraseHoverTarget : null, timeSec);
    this.updateCornerHandles(
      map,
      buildMode && !eraseHoverTarget ? resizeRoomBounds : null,
      buildMode ? hoveredCorner : null,
      buildMode ? activeResizeCorner : null,
      buildMode ? resizeOpenHighlights : undefined,
      cameraState.distance,
      locale,
      timeSec,
    );

    // Refresh shadow map ONLY when VISIBLE shadow casters (peers, cars, doors, or visible 3rd-person self) actually move!
    // In 1st-person mode `hideSelfBody` is true so walking around skips ~45% GPU shadow-pass cost with ZERO visual change!
    if (this.renderer.shadowMap.enabled) {
      const selfPart = hideSelfBody
        ? 'fp'
        : `${Math.round(self.renderX * 0.4)},${Math.round(self.renderY * 0.4)},${Math.round((selfElevM ?? 0) * 10)}`;
      let actorHash = `${selfPart}|${activeCar ? `${Math.round(activeCar.x * 0.4)},${Math.round(activeCar.y * 0.4)},${Math.round(activeCar.heading * 12)}` : '0'}`;
      const shadowMaxDistPxSq = (52 / this.s) * (52 / this.s);
      for (let i = 0; i < peers.length; i++) {
        const p = peers[i];
        const rig = this.avatarRigs.get(p.id);
        if (!rig || !rig.root.visible) continue;
        const dpx = p.renderX - self.renderX;
        const dpy = p.renderY - self.renderY;
        if (dpx * dpx + dpy * dpy > shadowMaxDistPxSq) continue;
        actorHash += `|${p.id}:${Math.round(p.renderX * 0.4)},${Math.round(p.renderY * 0.4)}`;
      }
      if (actorHash !== this.lastShadowActorHash) {
        this.lastShadowActorHash = actorHash;
        this.shadowDirty = true;
      }
      const shadowInterval = this.graphicsQuality === 'high' ? 0.11 : 0.24;
      if (this.forceShadowNow || (this.shadowDirty && timeSec - this.lastShadowUpdateSec >= shadowInterval)) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowDirty = false;
        this.forceShadowNow = false;
        this.lastShadowUpdateSec = timeSec;
      }
    }

    if (this.frameGenEnabled) {
      this.timewarpFg.render(this.renderer, this.scene, this.camera, buildMode);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private applyLighting(map: MapDefinition) {
    this.skyBaker?.markDirty();
    const mood: LightingMood = map.lighting ?? 'day';
    this.currentMood = mood;
    const isGarden = map.id === 'garden';
    const isClassroom = map.id === 'classroom';
    const isOpen = this.isOpenWorld;
    const baseFloorCol = map.floors[0]?.color ?? '#D8E3C6';

    const cx = (map.width * this.s) / 2;
    const cz = (map.height * this.s) / 2;
    this.sunLight.target.position.set(cx, 0, cz);
    this.skyDomeMesh.position.set(cx, 0, cz);
    this.cloudGroup.position.set(cx, 0, cz);
    this.horizonHillsGroup.position.set(cx, -0.5, cz);
    this.surroundMesh.position.set(cx, -0.09, cz);
    this.lastShadowSnapX = Number.NaN;
    this.lastShadowSnapZ = Number.NaN;

    const u = this.skyShaderMat.uniforms;
    const sunDirVec = new THREE.Vector3();
    if (mood === 'day') {
      u.uZenithColor.value.set('#2262B4');
      u.uMidColor.value.set('#6BAEE4');
      u.uHorizonColor.value.set('#DFECF5');
      u.uGroundColor.value.set(isOpen ? baseFloorCol : '#C9D2C0');
      u.uSunColor.value.set('#FFF9E8');
      u.uGlowColor.value.set('#FFE9BA');
      u.uCloudColor.value.set('#FFFFFF');
      u.uCloudShadow.value.set('#B4CBE0');
      u.uNightAmount.value = 0.0;
      u.uSunsetAmount.value = 0.0;
      sunDirVec.set(isClassroom ? -0.3 : 0.34, isClassroom ? 0.56 : 0.52, isClassroom ? -0.77 : -0.78).normalize();
      for (const c of this.cloudSprites) {
        c.sprite.material.color.set('#FFFFFF');
        c.sprite.material.opacity = c.baseOpacity;
      }
      if (this.hillMats[0]) this.hillMats[0].color.set('#A8BEB6');
      if (this.hillMats[1]) this.hillMats[1].color.set('#BDD0D8');
    } else if (mood === 'sunset') {
      u.uZenithColor.value.set('#21325C');
      u.uMidColor.value.set('#7A5678');
      u.uHorizonColor.value.set('#F5A26E');
      u.uGroundColor.value.set('#8F7664');
      u.uSunColor.value.set('#FFE3A8');
      u.uGlowColor.value.set('#FF9452');
      u.uCloudColor.value.set('#FFD8B2');
      u.uCloudShadow.value.set('#886075');
      u.uNightAmount.value = 0.0;
      u.uSunsetAmount.value = 1.0;
      sunDirVec.set(-0.68, 0.19, -0.7).normalize();
      for (const c of this.cloudSprites) {
        c.sprite.material.color.set('#FFD0AC');
        c.sprite.material.opacity = c.baseOpacity * 0.92;
      }
      if (this.hillMats[0]) this.hillMats[0].color.set('#7F656D');
      if (this.hillMats[1]) this.hillMats[1].color.set('#9E7B7D');
    } else {
      u.uZenithColor.value.set('#050A16');
      u.uMidColor.value.set('#0E1B34');
      u.uHorizonColor.value.set('#1E2F4A');
      u.uGroundColor.value.set('#141C28');
      u.uSunColor.value.set('#DDE9FF');
      u.uGlowColor.value.set('#304B75');
      u.uCloudColor.value.set('#445A7C');
      u.uCloudShadow.value.set('#182438');
      u.uNightAmount.value = 1.0;
      u.uSunsetAmount.value = 0.0;
      sunDirVec.set(-0.36, 0.54, -0.76).normalize();
      for (const c of this.cloudSprites) {
        c.sprite.material.color.set('#3A4F70');
        c.sprite.material.opacity = c.baseOpacity * 0.28;
      }
      if (this.hillMats[0]) this.hillMats[0].color.set('#141E2E');
      if (this.hillMats[1]) this.hillMats[1].color.set('#1B293E');
    }
    u.uSunDir.value.copy(sunDirVec);

    const sceneWithEnv = this.scene as THREE.Scene & { environmentIntensity?: number };

    if (mood === 'day') {
      const fogCol = isOpen ? '#D9E5EA' : isGarden ? '#D8E6DF' : '#E7E4DC';
      this.moodBgColor.set('#CBE0F0');
      this.scene.background = this.moodBgColor;
      this.scene.fog = new THREE.Fog(fogCol, isOpen ? 130 : 52, isOpen ? 390 : 138);
      (this.surroundMesh.material as THREE.MeshStandardMaterial).color.set(
        isOpen ? baseFloorCol : isGarden || isClassroom ? '#C5D3B4' : '#DDD5C8',
      );
      this.hemiLight.color.set('#F2F7FF');
      this.hemiLight.groundColor.set('#CEBCA4');
      this.hemiLight.intensity = 0.68;
      this.sunLight.color.set('#FFF2D8');
      this.sunLight.intensity = 1.88;
      this.sunOffset.set(isClassroom ? -10 : 18, isClassroom ? 26 : 38, isClassroom ? -28 : 28);
      // On classroom, angle warm morning sunlight from the North-Northwest so real window shadows cast INWARD!
      this.sunLight.position.set(cx + this.sunOffset.x, this.sunOffset.y, cz + this.sunOffset.z);
      this.fillLight.color.set('#BFD8F2');
      this.fillLight.intensity = 0.48;
      this.fillLight.position.set(cx + 22, 18, cz + 26);
      sceneWithEnv.environmentIntensity = 0.56;
      this.renderer.toneMappingExposure = 1.07;
    } else if (mood === 'sunset') {
      const fogCol = '#E5BE9E';
      this.moodBgColor.set('#E3A87E');
      this.scene.background = this.moodBgColor;
      this.scene.fog = new THREE.Fog(fogCol, isOpen ? 115 : 46, isOpen ? 360 : 128);
      (this.surroundMesh.material as THREE.MeshStandardMaterial).color.set(
        isOpen ? baseFloorCol : isGarden || isClassroom ? '#9AA67E' : '#BFA892',
      );
      this.hemiLight.color.set('#FFD8B2');
      this.hemiLight.groundColor.set('#6E574C');
      this.hemiLight.intensity = 0.6;
      this.sunLight.color.set('#FFA360');
      this.sunLight.intensity = 2.05;
      this.sunOffset.set(-28, 18, isClassroom ? -22 : 26);
      this.sunLight.position.set(cx + this.sunOffset.x, this.sunOffset.y, cz + this.sunOffset.z);
      this.fillLight.color.set('#8E94C8');
      this.fillLight.intensity = 0.5;
      this.fillLight.position.set(cx + 24, 16, cz + 20);
      sceneWithEnv.environmentIntensity = 0.4;
      this.renderer.toneMappingExposure = 1.03;
    } else {
      // Cozy evening / starry night
      const fogCol = '#192233';
      this.moodBgColor.set('#11192A');
      this.scene.background = this.moodBgColor;
      this.scene.fog = new THREE.Fog(fogCol, isOpen ? 105 : 42, isOpen ? 330 : 122);
      this.sunOffset.set(16, 30, 22);
      (this.surroundMesh.material as THREE.MeshStandardMaterial).color.set('#1E2634');
      this.hemiLight.color.set('#7392C2');
      this.hemiLight.groundColor.set('#3A2E26');
      this.hemiLight.intensity = 0.46;
      this.sunLight.color.set('#9DBCEB');
      this.sunLight.intensity = 0.62;
      this.sunLight.position.set(cx + 16, 30, cz - 24);
      this.fillLight.color.set('#F5BC7D');
      this.fillLight.intensity = 0.28;
      this.fillLight.position.set(cx - 18, 12, cz + 18);
      sceneWithEnv.environmentIntensity = 0.24;
      this.renderer.toneMappingExposure = 1.12;
    }
  }

  private rebuildMap(map: MapDefinition, locale: Locale, batchStaticForWalk = false) {
    this.clearGroup(this.mapGroup);
    this.clearGroup(this.upperFloorGroup);
    this.clearGroup(this.rooftopGroup);
    this.clearGroup(this.fpCeilingGroup);
    this.clearGroup(this.indoorFxGroup);
    this.clearGroup(this.dimBracketGroup);
    this.clearGroup(this.gridGroup);
    this.windowPoolMat = null;
    this.trofferGlowMat = null;
    this.trofferLedMat = null;
    this.indoorIndex = null;
    this.staticChunks.length = 0;
    this.archChunks.length = 0;
    this.lazyOutdoorChunks.length = 0;
    this.lazyCars.clear();
    this.lazyDriftTrack = null;
    this.lazyPhotoFrames.length = 0;
    this.deferPhotoFrameLoads = batchStaticForWalk && this.viewFrustumCulling;
    this.streamWarmupFrames = batchStaticForWalk && this.viewFrustumCulling ? 4 : 0;
    this.viewCullingStats = buildViewCullingStats(0, 0, 0);
    this.closedRoomIds.clear();
    this.roofMaterials.length = 0;
    this.clearBoardScreens();
    this.doorAnimEntries.length = 0;
    this.roomCullingIndex = null;
    this.lazyRooms = [];
    this.roomsBuilding.clear();
    this.doorPortalCenters.clear();
    this.doorAnimById.clear();
    this.carRigMap.clear();
    this.activeCockpitCarId = null;
    this.driftTrackHandle = null;
    this.activeDoorAnims = 0;
    const validDoorIds = new Set<string>();
    this.doorOpenFallbackMap.clear();
    for (let i = 0; i < map.furniture.length; i++) {
      const f = map.furniture[i];
      if (isDoorKind(f.kind)) {
        validDoorIds.add(f.id);
        this.doorOpenFallbackMap.set(f.id, f.doorOpen !== false);
      }
    }
    for (const id of this.doorAnimProgress.keys()) {
      if (!validDoorIds.has(id)) this.doorAnimProgress.delete(id);
    }
    this.clearLiveDragOffset();
    this.storyBaseY = [0, getStoryBaseY(map, 1), getStoryBaseY(map, 2)];
    this.pickableObjects = [];
    this.targetObjectMap.clear();
    this.lastSelectKey = '';
    this.fountains = [];
    this.firepits = [];
    this.vinylDiscs = [];
    this.speakerRigs = [];
    this.wavingFlags = [];
    this.lampBulbs = [];
    for (const l of this.lampLights) {
      this.scene.remove(l);
    }
    this.lampLights.length = 0;

    // Separate real-world metric scale (ppm, e.g. 200 px/m = 5×3m acoustics & readouts)
    // from comfortable, un-squished 3D architectural rendering proportions (s).
    this.ppm = getMapPxPerMeter(map);
    const renderPpm = Math.min(this.ppm, 50);
    this.s = 1 / renderPpm;
    this.isCompactScale = false;
    this.isOpenWorld = map.width > 4096 || map.height > 4096;

    this.applyLighting(map);

    const mood = this.currentMood;
    const bw = map.outerBounds.w * this.s;
    const bh = map.outerBounds.h * this.s;
    const bx = (map.outerBounds.x + map.outerBounds.w / 2) * this.s;
    const bz = (map.outerBounds.y + map.outerBounds.h / 2) * this.s;

    // Fit directional sun shadow frustum tightly to map scale (capped to local 48m window on open world)
    const halfX = this.isOpenWorld ? 48 : Math.max(7.5, bw * 0.66);
    const halfZ = this.isOpenWorld ? 48 : Math.max(6.5, bh * 0.68);
    this.sunLight.shadow.camera.left = -halfX;
    this.sunLight.shadow.camera.right = halfX;
    this.sunLight.shadow.camera.top = halfZ;
    this.sunLight.shadow.camera.bottom = -halfZ;
    this.sunLight.shadow.camera.far = this.isOpenWorld ? 160 : 115;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    // Reset beacon labels so their scale tracks map scale cleanly
    for (const grp of this.beaconLabels.values()) {
      this.beaconGroup.remove(grp);
    }
    this.beaconLabels.clear();

      // Architectural concrete plinth slab underneath bounded preset maps (omitted on limitless open world!)
    if (hasDriftTrack(map)) {
      const mountDriftTrack = () => {
        if (this.driftTrackHandle) return;
        const handle = buildDriftTrack3D(this.s, mood);
        this.driftTrackHandle = handle;
        this.mapGroup.add(handle.group);
        if (this.ecoLambertActive) this.applyEcoLambertToSubtree(handle.group, true);
        handle.group.updateMatrixWorld(true);
        handle.group.traverse((node) => {
          node.matrixAutoUpdate = false;
        });
        this.shadowDirty = true;
      };
      if (batchStaticForWalk && this.viewFrustumCulling) {
        // True lazy-load: zero track triangles/textures are allocated until the player looks toward the east park!
        const spec = getDriftTrackSpec();
        const fb = spec.fenceBounds;
        const minX = (fb.minX - 240) * this.s;
        const maxX = (fb.maxX + 120) * this.s;
        const minZ = (fb.minY - 120) * this.s;
        const maxZ = (fb.maxY + 120) * this.s;
        this.lazyDriftTrack = {
          minX,
          minY: -0.5,
          minZ,
          maxX,
          maxY: 11.5,
          maxZ,
          cx: (minX + maxX) * 0.5,
          cz: (minZ + maxZ) * 0.5,
          built: false,
          materialize: mountDriftTrack,
        };
      } else {
        mountDriftTrack();
      }
    }

    if (!this.isOpenWorld) {
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(bw + (this.isCompactScale ? 0.24 : 0.5), 0.26, bh + (this.isCompactScale ? 0.24 : 0.5)),
        new THREE.MeshStandardMaterial({ color: '#BEB4A5', roughness: 0.9 }),
      );
      plinth.position.set(bx, -0.14, bz);
      plinth.receiveShadow = true;
      plinth.castShadow = true;
      this.mapGroup.add(plinth);
    }

    // Floors (level 1 -> upperFloorGroup at +3m, level 2 -> rooftopGroup at +6m!)
    const addToLevelGroup = (lvl: StoryLevel, obj: THREE.Object3D) => {
      if (lvl === 2) this.rooftopGroup.add(obj);
      else if (lvl === 1) this.upperFloorGroup.add(obj);
      else this.mapGroup.add(obj);
    };
    map.floors.forEach((region, idx) => {
      const mesh = this.buildFloorMesh(region, idx);
      // Early-Z front-to-back ordering: opaque floors draw before furniture/foliage (after walls at -2)
      mesh.renderOrder = -1;
      if (idx >= 1) {
        this.tagPickable(mesh, { kind: 'floor', index: idx }, 0.45);
        if (batchStaticForWalk) {
          mesh.userData.archBatch = true;
        }
      }
      const flLvl: StoryLevel = region.level === 2 ? 2 : region.level === 1 ? 1 : 0;
      if (flLvl >= 1 && idx >= 1) {
        addToLevelGroup(flLvl, mesh);
      } else {
        this.mapGroup.add(mesh);
      }
    });

    // Zones (subtle glowing frame + floating architectural label)
    for (const zone of map.zones) {
      const obj = this.buildZoneObject(zone, locale);
      obj.position.y = getFloorSlabBaseElevation(map, zone.x + zone.w / 2, zone.y + zone.h / 2, 0);
      this.tagPickable(obj, { kind: 'zone', id: zone.id }, 0.35);
      this.mapGroup.add(obj);
    }

    // Walls (solid acoustic, brick masonry, framed glass, cypress hedge, oak half-wall)
    // Seamless corner joining eliminates exterior corner notches & Z-fighting at L/T/+ & 45° corners!
    this.wallFaceRecords.clear();
    const { joins: wallJoins, angledPosts } = computeWallCornerJoins(map.walls);
    for (let wi = 0; wi < map.walls.length; wi++) {
      const wall = map.walls[wi];
      const join = wallJoins[wi];
      const wallLvl: StoryLevel = wall.level === 2 ? 2 : wall.level === 1 ? 1 : 0;
      const wallWorldY = getWallWorldBaseY(map, wall);
      const lowerTopY = wallLvl >= 1 ? findSupportingLowerWallTopY(map, wall) : null;
      const stackedOnLower = lowerTopY !== null;
      const suppressCap = wallLvl < 2 && hasStackedUpperWall(map, wall);
      // When an upper-story structural wall stacks directly above a lower-story wall while an adjacent
      // raised floor slab lifts `wallWorldY` above `lowerTopY` (e.g. 4.45m vs 4.05m stair-aligned deck),
      // extend the exterior masonry seamlessly down to `lowerTopY` so NO white slab-core band or corner
      // air gap breaks the facade between Floor 1 & Floor 2!
      const canDropSkirt =
        stackedOnLower &&
        lowerTopY !== null &&
        wallWorldY > lowerTopY + 0.005 &&
        (wall.material === 'brick' ||
          wall.material === 'cement' ||
          wall.material === 'solid' ||
          (wall.material === 'glass' && wall.id.startsWith('win_')));
      const skirtDropM = canDropSkirt ? Number((wallWorldY - lowerTopY!).toFixed(3)) : 0;
      const renderWallY = skirtDropM > 0 ? lowerTopY! : wallWorldY;
      const effWallH = getWallEffectiveHeightM(wall);
      const renderWall: WallSegment =
        skirtDropM > 0
          ? {
              ...wall,
              heightM: Number((effWallH + skirtDropM).toFixed(3)),
              ...(wall.material === 'glass' && wall.id.startsWith('win_')
                ? {
                    winSillM: Number(
                      (
                        (typeof wall.winSillM === 'number' && Number.isFinite(wall.winSillM)
                          ? wall.winSillM
                          : Math.min(0.86, effWallH * 0.3)) + skirtDropM
                      ).toFixed(3),
                    ),
                  }
                : {}),
            }
          : wall;
      const obj = this.buildWallObject(renderWall, false, join, renderWallY, {
        suppressCap,
        stackedOnLower,
        isWorldY: true,
        skirtDropM,
      });
      this.tagPickable(obj, { kind: 'wall', id: wall.id }, 0.08);
      if (isWallPlasterable(wall)) {
        const rLen = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
        const effLenPx = Math.max(4, rLen + join.extStartPx + join.extEndPx);
        const lenM = Math.max(0.08, effLenPx * this.s);
        const thickM = Math.max(this.isCompactScale ? 0.08 : 0.14, wall.thickness * this.s);
        const { baseY, topY } = getWallPlasterVerticalBounds(wall);
        this.wallFaceRecords.set(wall.id, {
          wall,
          join,
          group: obj,
          lenM,
          thickM,
          effLenPx,
          baseY,
          topY,
          levelY: wallWorldY,
        });
      }
      // In walk/play mode, tag opaque walls & corner posts for lossless UV-baked static chunk merging,
      // hidden -Y bottom face removal (-16.7% wall tris), and Early-Z renderOrder = -2!
      if (batchStaticForWalk && wall.material !== 'glass') {
        obj.userData.archBatch = true;
        obj.userData.stripBottomFace = true;
        obj.traverse((n) => {
          if (n instanceof THREE.Mesh) {
            const m = n.material;
            const isOpaque = Array.isArray(m)
              ? m.every((sm) => !sm.transparent)
              : !m.transparent;
            if (isOpaque) n.renderOrder = -2;
          }
        });
      }
      addToLevelGroup(wallLvl, obj);
    }
    for (const post of angledPosts) {
      const postBaseElevM = getWallMountBaseElevation(map, post.x, post.y, post.level, 14);
      const postObj = this.buildAngledCornerPost(post, postBaseElevM);
      if (batchStaticForWalk) {
        postObj.userData.archBatch = true;
        postObj.userData.stripBottomFace = true;
        postObj.traverse((n) => {
          if (n instanceof THREE.Mesh) n.renderOrder = -2;
        });
      }
      addToLevelGroup(post.level, postObj);
    }

    // Glowing architectural window panes on perimeter + soft floor sunlight washes
    for (const win of map.windows) {
      const ww = win.w * this.s;
      const wh = win.h * this.s;
      const hasTransparentWinWall = map.walls.some(
        (wl) =>
          wl.material === 'glass' &&
          wl.id.startsWith('win_') &&
          Math.abs(wl.y1 - win.y) < 16 &&
          Math.abs(wl.y2 - win.y) < 16 &&
          Math.min(wl.x1, wl.x2) <= win.x + win.w &&
          Math.max(wl.x1, wl.x2) >= win.x,
      );

      if (!hasTransparentWinWall) {
        const pane = new THREE.Mesh(
          new THREE.BoxGeometry(ww, 1.45, 0.08),
          new THREE.MeshStandardMaterial({
            color: mood === 'night' ? '#395270' : mood === 'sunset' ? '#FFD6A5' : '#DEF0F8',
            emissive: mood === 'night' ? '#1E3046' : mood === 'sunset' ? '#FFAE6B' : '#B8E0F0',
            emissiveIntensity: mood === 'sunset' ? 0.55 : 0.28,
            roughness: 0.12,
            metalness: 0.1,
          }),
        );
        pane.position.set((win.x + win.w / 2) * this.s, 1.35, win.y * this.s);
        this.mapGroup.add(pane);
      } else if (mood !== 'night') {
        // Warm sunlit patch falling inside the room from the real framed window
        const dirZ = win.side === 'south' ? -1 : 1;
        const winCx = (win.x + win.w / 2) * this.s;
        const winCz = win.y * this.s;
        const wash = new THREE.Mesh(
          new THREE.PlaneGeometry(ww * 1.04, wh * 1.18),
          new THREE.MeshBasicMaterial({
            color: mood === 'sunset' ? '#FFC98A' : '#FFF6D8',
            transparent: true,
            opacity: mood === 'sunset' ? 0.22 : 0.14,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        wash.rotation.x = -Math.PI / 2;
        wash.position.set(winCx, 0.024, winCz + dirZ * (wh * 0.56 + 0.35));
        this.mapGroup.add(wash);

        // Soft volumetric diagonal window sunlight shaft (god-ray beam!)
        const beamTex = this.getSunbeamTex();
        const beamH = 3.85;
        const beamMat = new THREE.MeshBasicMaterial({
          map: beamTex,
          color: mood === 'sunset' ? '#FFC07A' : '#FFF4D2',
          transparent: true,
          opacity: mood === 'sunset' ? 0.13 : 0.085,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        });
        const beam = new THREE.Mesh(new THREE.PlaneGeometry(ww * 0.92, beamH), beamMat);
        beam.position.set(winCx + 0.22, 1.32, winCz + dirZ * 1.55);
        beam.rotation.x = dirZ * -0.74;
        beam.rotation.z = -0.1;
        this.mapGroup.add(beam);
      }
    }

    // Detect enclosed interior rooms (classrooms, offices, kitchenettes) in walk/play mode so
    // furniture & seats inside closed rooms stay completely UNBUILT & HIDDEN until opened or entered!
    const roomIndex = batchStaticForWalk ? detectEnclosedRooms(map) : null;
    this.roomCullingIndex = roomIndex;
    const lazySeatBuckets = new Map<string, SeatPoint[]>();
    const lazyFurnBuckets = new Map<string, FurnitureItem[]>();
    if (roomIndex) {
      for (const r of roomIndex.rooms) {
        lazySeatBuckets.set(r.id, []);
        lazyFurnBuckets.set(r.id, []);
      }
    }

    const enableLazyWorldStream = batchStaticForWalk && this.viewFrustumCulling;
    const OUTDOOR_CHUNK_M = 16;
    const outdoorChunkBuckets = new Map<
      string,
      {
        level: StoryLevel;
        gx: number;
        gz: number;
        minX: number;
        minZ: number;
        maxX: number;
        maxZ: number;
        seats: SeatPoint[];
        furn: FurnitureItem[];
      }
    >();
    const getOutdoorBucket = (
      lvl: StoryLevel,
      wxM: number,
      wzM: number,
      halfWM = 0.6,
      halfHM = 0.6,
    ) => {
      const gx = Math.floor(wxM / OUTDOOR_CHUNK_M);
      const gz = Math.floor(wzM / OUTDOOR_CHUNK_M);
      const key = `${lvl}:${gx}:${gz}`;
      let b = outdoorChunkBuckets.get(key);
      if (!b) {
        b = {
          level: lvl,
          gx,
          gz,
          minX: wxM - halfWM,
          minZ: wzM - halfHM,
          maxX: wxM + halfWM,
          maxZ: wzM + halfHM,
          seats: [],
          furn: [],
        };
        outdoorChunkBuckets.set(key, b);
      } else {
        if (wxM - halfWM < b.minX) b.minX = wxM - halfWM;
        if (wzM - halfHM < b.minZ) b.minZ = wzM - halfHM;
        if (wxM + halfWM > b.maxX) b.maxX = wxM + halfWM;
        if (wzM + halfHM > b.maxZ) b.maxZ = wzM + halfHM;
      }
      return b;
    };

    const mountSeat = (seat: SeatPoint, seatLvl: StoryLevel, targetParent?: THREE.Group) => {
      const obj = this.buildSeatObject(seat);
      obj.position.y = getFloorElevation(map, seat.x, seat.y, undefined, seatLvl);
      this.mergeStaticMeshesInRoot(obj, true);
      obj.userData.batchStatic = true;
      if (!batchStaticForWalk) {
        this.tagPickable(obj, { kind: 'seat', id: seat.id }, -0.04);
      }
      if (targetParent) targetParent.add(obj);
      else addToLevelGroup(seatLvl, obj);
    };

    // Chairs / Seats (elevate cleanly onto stage_wood, raised platform, or 2nd floor!)
    // Skip duplicate seat mesh when a standalone single_chair / armchair furniture sits directly on top
    for (const seat of map.seats) {
      if (seat.style === 'lounge' || seat.style === 'cushion') continue;
      const seatLvl: StoryLevel = seat.level === 2 ? 2 : seat.level === 1 ? 1 : 0;
      const coveredByFurnChair = map.furniture.some(
        (f) =>
          (f.kind === 'single_chair' ||
            f.kind === 'armchair' ||
            f.kind === 'tufted_chair' ||
            f.kind === 'tablet_chair') &&
          (f.level === 2 ? 2 : f.level === 1 ? 1 : 0) === seatLvl &&
          Math.hypot(f.x + f.w / 2 - seat.x, f.y + f.h / 2 - seat.y) < 16,
      );
      if (coveredByFurnChair) continue;
      if (roomIndex) {
        const ownerRoom = findEnclosedRoomAt(roomIndex, seatLvl, seat.x, seat.y, 1);
        if (ownerRoom) {
          lazySeatBuckets.get(ownerRoom.id)!.push(seat);
          continue;
        }
      }
      if (enableLazyWorldStream) {
        getOutdoorBucket(seatLvl, seat.x * this.s, seat.y * this.s, 0.55, 0.55).seats.push(seat);
        continue;
      }
      mountSeat(seat, seatLvl);
    }

    // 3D Furniture & Props (cap dynamic PointLights at 8 for silky FPS on all GPUs)
    let lampLightBudget = mood === 'day' ? 2 : 7;
    const mountFurniture = (item: FurnitureItem, targetParent?: THREE.Group) => {
      const itemLvl: StoryLevel = item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
      const coveredByUpperFloor =
        item.kind === 'roof_slab' &&
        itemLvl <= 1 &&
        map.floors.some((fl, fIdx) => {
          if (fIdx === 0) return false;
          const flLvl: StoryLevel = fl.level === 2 ? 2 : fl.level === 1 ? 1 : 0;
          if (flLvl !== itemLvl + 1) return false;
          const ox = Math.min(item.x + item.w, fl.x + fl.w) - Math.max(item.x, fl.x);
          const oy = Math.min(item.y + item.h, fl.y + fl.h) - Math.max(item.y, fl.y);
          return ox > 18 && oy > 18;
        });
      const balconyInfo =
        item.kind === 'brick_balcony' ? getBalconyWorldBaseY(map, item) : null;
      const obj = this.buildFurnitureObject(
        item,
        false,
        mood,
        locale,
        () => {
          if (lampLightBudget > 0) {
            lampLightBudget--;
            return true;
          }
          return false;
        },
        coveredByUpperFloor,
        balconyInfo
          ? { slabT: balconyInfo.slabT, onPillars: balconyInfo.supportedByPillars }
          : undefined,
      );
      const levelBaseY = this.getStoryY(itemLvl);
      const elevOff =
        typeof item.baseElevM === 'number' && Number.isFinite(item.baseElevM) ? item.baseElevM : 0;
      const isCircItem = isCircularFurniture(item);
      const itemCx = isCircItem ? item.x : item.x + item.w / 2;
      const itemCy = isCircItem ? item.y : item.y + item.h / 2;

      if (item.kind === 'stairs' || item.kind === 'platform') {
        const slabY = getFloorSlabBaseElevation(map, itemCx, itemCy, itemLvl, 14);
        obj.position.y = levelBaseY + slabY + elevOff;
      } else if (item.kind === 'step_stairs') {
        // Anchor entry steps on the LOWER ground at their bottom tread (`ly = -h/2`) so they climb UP onto a raised school plinth!
        const rot = item.rotation ?? 0;
        const botX = itemCx + Math.sin(rot) * (item.h / 2);
        const botY = itemCy - Math.cos(rot) * (item.h / 2);
        const lowerBase = getFloorSlabBaseElevation(map, botX, botY, itemLvl, 0);
        obj.position.y = levelBaseY + lowerBase + elevOff;
      } else if (item.kind === 'brick_balcony') {
        obj.position.y = balconyInfo ? balconyInfo.deckY : getBalconyWorldBaseY(map, item).deckY;
      } else if (
        item.kind === 'tall_stairs' ||
        isDaisOrStageKind(item.kind) ||
        item.kind === 'roof_slab' ||
        item.kind === 'rooftop_deck' ||
        item.kind === 'canopy'
      ) {
        const slabY =
          item.kind === 'roof_slab' ? 0 : getFloorSlabBaseElevation(map, itemCx, itemCy, itemLvl, 14);
        obj.position.y = levelBaseY + slabY;
      } else if (
        item.kind === 'chalkboard' ||
        item.kind === 'free_whiteboard' ||
        item.kind === 'noticeboard' ||
        item.kind === 'wall_flag' ||
        item.kind === 'photo_frame' ||
        item.kind === 'upper_cabinet' ||
        item.kind === 'wall_window' ||
        isRadiatorKind(item.kind)
      ) {
        const mountY = getWallMountBaseElevation(map, itemCx, itemCy, itemLvl, 22);
        obj.position.y = levelBaseY + mountY;
      } else if (isDoorKind(item.kind)) {
        const doorSlabY = getWallMountBaseElevation(
          map,
          itemCx,
          itemCy,
          itemLvl,
          Math.max(24, item.w / 2 + 24),
        );
        obj.position.y = levelBaseY + doorSlabY;
        // Solid stone doorway threshold block below raised ground-floor exterior doors
        if (itemLvl === 0 && doorSlabY > 0.015) {
          const sillW = Math.max(0.55, item.w * this.s + 0.08);
          const sillD = Math.max(0.28, item.h * this.s + 0.14);
          const sillMat = this.makeStoneMaterial('#A9A297', false, 0.84);
          const sillCapMat = this.makeStoneMaterial('#CFC9BE', false, 0.72);
          const sillBody = new THREE.Mesh(new THREE.BoxGeometry(sillW, doorSlabY, sillD), sillMat);
          sillBody.position.set(0, -doorSlabY / 2, 0);
          sillBody.castShadow = true;
          sillBody.receiveShadow = true;
          const sillCap = new THREE.Mesh(
            new THREE.BoxGeometry(sillW + 0.04, 0.042, sillD + 0.05),
            sillCapMat,
          );
          sillCap.position.set(0, -0.02, 0);
          sillCap.castShadow = true;
          sillCap.receiveShadow = true;
          obj.add(sillBody, sillCap);
        }
        // Keep continuous overhead wall lintel / header above the door frame matching flanking walls!
        const lintel = findDoorFlankingWallLintel(map.walls, item, doorSlabY, (wl) =>
          getWallBaseElevation(map, wl),
        );
        if (lintel) {
          const lLen = Math.max(0.12, lintel.spanPx * this.s + 0.008);
          const lH = lintel.topYRelM - lintel.botYRelM;
          const lThick = Math.max(this.isCompactScale ? 0.08 : 0.14, lintel.thicknessPx * this.s);
          const lCx = lintel.centerOffsetPx * this.s;
          const lCz = lintel.perpOffsetPx * this.s;
          const lCy = lintel.botYRelM + lH / 2;
          const dRot = item.rotation ?? 0;
          const halfSpanPx = Math.max(8, lintel.spanPx / 2);
          const suppressLintelCap =
            itemLvl < 2 &&
            hasStackedUpperWall(map, {
              id: `${item.id}_lintel`,
              x1: itemCx - Math.cos(dRot) * halfSpanPx,
              y1: itemCy - Math.sin(dRot) * halfSpanPx,
              x2: itemCx + Math.cos(dRot) * halfSpanPx,
              y2: itemCy + Math.sin(dRot) * halfSpanPx,
              thickness: lintel.thicknessPx,
              level: itemLvl,
              material: lintel.material,
            });

          if (lintel.material === 'brick') {
            const brickHex =
              lintel.color && /^#[0-9a-fA-F]{6}$/.test(lintel.color) ? lintel.color : '#A84E3A';
            const repY = Math.max(0.25, lH / 1.36);
            const faceMat = this.makeBrickMaterial(brickHex, Math.max(0.3, lLen / 1.12), repY);
            const sideMat = this.makeBrickMaterial(brickHex, Math.max(0.15, lThick / 1.12), repY);
            const capInnerMat = new THREE.MeshStandardMaterial({ color: '#9E9488', roughness: 0.9 });
            const lBody = new THREE.Mesh(
              new THREE.BoxGeometry(lLen, lH, lThick),
              [sideMat, sideMat, capInnerMat, capInnerMat, faceMat, faceMat],
            );
            lBody.position.set(lCx, lCy, lCz);
            lBody.castShadow = true;
            lBody.receiveShadow = true;
            obj.add(lBody);
            if (!suppressLintelCap) {
              // Matching cast-stone coping cap bridging across the doorway top (suppressed when an upper wall stacks on top!)
              const lCoping = new THREE.Mesh(
                new RoundedBoxGeometry(lLen + 0.014, 0.094, lThick + 0.074, 1, 0.014),
                new THREE.MeshStandardMaterial({ color: '#CFC7BA', roughness: 0.78 }),
              );
              lCoping.position.set(lCx, lintel.topYRelM + 0.0432, lCz);
              lCoping.castShadow = true;
              lCoping.receiveShadow = true;
              obj.add(lCoping);
            }
          } else if (lintel.material === 'cement') {
            const cementHex =
              lintel.color && /^#[0-9a-fA-F]{6}$/.test(lintel.color) ? lintel.color : '#8B9094';
            const repY = Math.max(0.22, lH / 1.8);
            const faceMat = this.makeCementMaterial(cementHex, Math.max(0.25, lLen / 1.8), repY);
            const sideMat = this.makeCementMaterial(cementHex, Math.max(0.15, lThick / 1.8), repY);
            const capInnerMat = new THREE.MeshStandardMaterial({ color: '#787E84', roughness: 0.92 });
            const lBody = new THREE.Mesh(
              new THREE.BoxGeometry(lLen, lH, lThick),
              [sideMat, sideMat, capInnerMat, capInnerMat, faceMat, faceMat],
            );
            lBody.position.set(lCx, lCy, lCz);
            lBody.castShadow = true;
            lBody.receiveShadow = true;
            obj.add(lBody);
            if (!suppressLintelCap) {
              const lCoping = new THREE.Mesh(
                new RoundedBoxGeometry(lLen + 0.012, 0.075, lThick + 0.056, 1, 0.012),
                new THREE.MeshStandardMaterial({ color: '#70767B', roughness: 0.85 }),
              );
              lCoping.position.set(lCx, lintel.topYRelM + 0.035, lCz);
              lCoping.castShadow = true;
              lCoping.receiveShadow = true;
              obj.add(lCoping);
            }
          } else {
            const wallHex =
              lintel.color && /^#[0-9a-fA-F]{6}$/.test(lintel.color)
                ? lintel.color
                : lintel.isClassPlaster
                  ? '#F4EFE6'
                  : lintel.isOuter
                    ? '#EFE9DF'
                    : '#5A4E43';
            const lBody = new THREE.Mesh(
              new THREE.BoxGeometry(lLen, lH, lThick),
              this.makePlasterMaterial(wallHex, lLen),
            );
            lBody.position.set(lCx, lCy, lCz);
            lBody.castShadow = true;
            lBody.receiveShadow = true;
            obj.add(lBody);
            if (!suppressLintelCap) {
              const lCap = new THREE.Mesh(
                new THREE.BoxGeometry(lLen + 0.014, 0.089, lThick + 0.039),
                new THREE.MeshStandardMaterial({
                  color: lintel.isOuter ? '#403831' : '#3A312A',
                  roughness: 0.5,
                }),
              );
              lCap.position.set(lCx, lintel.topYRelM + 0.0392, lCz);
              obj.add(lCap);
            }
          }

          // Bridge any matching one-sided plaster or brick face coats across the overhead header!
          const coatDepth = 0.018;
          const coatEmbed = 0.004;
          for (const c of lintel.coats) {
            const cH = c.y2M - c.y1M;
            if (cH < 0.03) continue;
            const isBrickCoat = c.finish === 'brick';
            const cHex = /^#[0-9a-fA-F]{6}$/.test(c.color)
              ? c.color
              : isBrickCoat
                ? '#B46248'
                : '#F4EFE6';
            const faceMat = isBrickCoat
              ? this.makeBrickMaterial(cHex, Math.max(0.3, lLen / 1.12), Math.max(0.25, cH / 1.36))
              : this.makePlasterMaterial(cHex, Math.max(0.35, lLen));
            const rimMat = new THREE.MeshStandardMaterial({
              color: new THREE.Color(cHex).lerp(
                new THREE.Color(isBrickCoat ? '#5B493E' : '#7C7266'),
                isBrickCoat ? 0.24 : 0.16,
              ),
              roughness: 0.94,
            });
            const sideSign = c.side === 'back' ? -1 : 1;
            const coatMesh = new THREE.Mesh(
              new THREE.BoxGeometry(lLen, cH, coatDepth),
              [rimMat, rimMat, rimMat, rimMat, faceMat, faceMat],
            );
            coatMesh.position.set(
              lCx,
              c.y1M + cH / 2,
              lCz + sideSign * (lThick / 2 + coatDepth / 2 - coatEmbed),
            );
            coatMesh.castShadow = true;
            coatMesh.receiveShadow = true;
            obj.add(coatMesh);
          }
        }
      } else {
        obj.position.y = getFloorElevation(map, itemCx, itemCy, undefined, itemLvl);
      }
      const isWallMount =
        isDoorKind(item.kind) ||
        item.kind === 'window_frame' ||
        item.kind === 'wall_window' ||
        item.kind === 'chalkboard' ||
        item.kind === 'free_whiteboard' ||
        item.kind === 'noticeboard' ||
        item.kind === 'wall_flag' ||
        item.kind === 'photo_frame' ||
        item.kind === 'upper_cabinet' ||
        isRadiatorKind(item.kind);
      const isLowSurface =
        item.kind === 'rug' ||
        isDaisOrStageKind(item.kind) ||
        item.kind === 'platform' ||
        item.kind === 'roof_slab' ||
        item.kind === 'rooftop_deck' ||
        item.kind === 'brick_balcony' ||
        item.kind === 'canopy';
      const canBatchItem =
        !isDoorKind(item.kind) &&
        !isDrivableCarKind(item.kind) &&
        item.kind !== 'firepit' &&
        item.kind !== 'fountain' &&
        item.kind !== 'vinyl' &&
        item.kind !== 'wall_speaker' &&
        item.kind !== 'pa_speaker' &&
        item.kind !== 'flag_pole' &&
        item.kind !== 'wall_flag' &&
        item.kind !== 'photo_frame' &&
        item.kind !== 'roof_slab' &&
        item.kind !== 'canopy' &&
        item.kind !== 'lamp' &&
        !isLiveBoardKind(item.kind);
      if (canBatchItem) {
        this.mergeStaticMeshesInRoot(obj, true);
        obj.userData.batchStatic = true;
      }
      if (
        !batchStaticForWalk ||
        isDoorKind(item.kind) ||
        isDrivableCarKind(item.kind) ||
        isLiveBoardKind(item.kind)
      ) {
        this.tagPickable(
          obj,
          { kind: 'furniture', id: item.id },
          isWallMount ? -0.18 : isLowSurface ? 0.28 : 0,
        );
      }
      if (isDrivableCarKind(item.kind)) {
        const carRig = this.carRigMap.get(item.id);
        if (carRig) carRig.baseY = obj.position.y;
      }
      if (targetParent) targetParent.add(obj);
      else addToLevelGroup(itemLvl, obj);
    };

    const canDeferOutdoorFurniture = (item: FurnitureItem): boolean =>
      !isDoorKind(item.kind) &&
      !isDrivableCarKind(item.kind) &&
      item.kind !== 'firepit' &&
      item.kind !== 'fountain' &&
      item.kind !== 'vinyl' &&
      item.kind !== 'wall_speaker' &&
      item.kind !== 'pa_speaker' &&
      item.kind !== 'flag_pole' &&
      item.kind !== 'wall_flag' &&
      item.kind !== 'photo_frame' &&
      item.kind !== 'roof_slab' &&
      item.kind !== 'rooftop_deck' &&
      item.kind !== 'brick_balcony' &&
      item.kind !== 'canopy' &&
      item.kind !== 'lamp' &&
      item.kind !== 'stairs' &&
      item.kind !== 'step_stairs' &&
      item.kind !== 'window_frame' &&
      item.kind !== 'wall_window' &&
      !isLiveBoardKind(item.kind);

    for (const item of map.furniture) {
      if (roomIndex) {
        const ownerRoom = findRoomForFurniture(roomIndex, item);
        if (ownerRoom) {
          lazyFurnBuckets.get(ownerRoom.id)!.push(item);
          continue;
        }
      }
      if (enableLazyWorldStream && isDrivableCarKind(item.kind)) {
        const lvl: StoryLevel = item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
        const cx = item.x + item.w * 0.5;
        const cy = item.y + item.h * 0.5;
        const elevY = getFloorElevation(map, cx, cy, undefined, lvl);
        this.lazyCars.set(item.id, {
          id: item.id,
          cx,
          cy,
          heading: item.rotation ?? 0,
          level: lvl,
          elevY,
          built: false,
          materialize: () => mountFurniture(item),
        });
        continue;
      }
      if (enableLazyWorldStream && canDeferOutdoorFurniture(item)) {
        const lvl: StoryLevel = item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
        const wxM = (item.x + item.w * 0.5) * this.s;
        const wzM = (item.y + item.h * 0.5) * this.s;
        const halfSpan = Math.max(item.w, item.h) * 0.5 * this.s + 0.35;
        getOutdoorBucket(lvl, wxM, wzM, halfSpan, halfSpan).furn.push(item);
        continue;
      }
      mountFurniture(item);
    }

    // Register deferred 16m×16m hallway/outdoor furniture chunks: unbuilt until first entering camera view!
    if (enableLazyWorldStream && outdoorChunkBuckets.size > 0) {
      for (const [key, b] of outdoorChunkBuckets.entries()) {
        if (b.seats.length === 0 && b.furn.length === 0) continue;
        const chunkGroup = new THREE.Group();
        chunkGroup.name = `lazy_outdoor_chunk_${key}`;
        chunkGroup.visible = false;
        addToLevelGroup(b.level, chunkGroup);
        const baseY = this.storyBaseY[b.level] ?? 0;
        const entry = {
          key,
          group: chunkGroup,
          level: b.level,
          cx: (b.minX + b.maxX) * 0.5,
          cz: (b.minZ + b.maxZ) * 0.5,
          minX: b.minX,
          minY: baseY - 0.2,
          minZ: b.minZ,
          maxX: b.maxX,
          maxY: baseY + 3.8,
          maxZ: b.maxZ,
          pendingCount: b.seats.length + b.furn.length,
          built: false,
          visible: false,
          materialize: () => {
            for (let i = 0; i < b.seats.length; i++) {
              mountSeat(b.seats[i], b.level, chunkGroup);
            }
            for (let i = 0; i < b.furn.length; i++) {
              mountFurniture(b.furn[i], chunkGroup);
            }
            b.seats.length = 0;
            b.furn.length = 0;
            this.pruneSmallShadowCasters(chunkGroup);
            this.bakeStaticLayerBatch(chunkGroup, b.level, false);
            if (this.ecoLambertActive) this.applyEcoLambertToSubtree(chunkGroup, true);
            chunkGroup.updateMatrixWorld(true);
            this.tmpCullBox.setFromObject(chunkGroup);
            if (!this.tmpCullBox.isEmpty()) {
              entry.minX = this.tmpCullBox.min.x;
              entry.minY = this.tmpCullBox.min.y;
              entry.minZ = this.tmpCullBox.min.z;
              entry.maxX = this.tmpCullBox.max.x;
              entry.maxY = this.tmpCullBox.max.y;
              entry.maxZ = this.tmpCullBox.max.z;
              entry.cx = (entry.minX + entry.maxX) * 0.5;
              entry.cz = (entry.minZ + entry.maxZ) * 0.5;
            }
            chunkGroup.traverse((node) => {
              node.matrixAutoUpdate = false;
            });
          },
        };
        this.lazyOutdoorChunks.push(entry);
      }
    }

    // Register deferred per-room containers: zero geometry is allocated for closed classrooms until opened!
    if (roomIndex) {
      for (const room of roomIndex.rooms) {
        const bucketSeats = lazySeatBuckets.get(room.id) ?? [];
        const bucketFurn = lazyFurnBuckets.get(room.id) ?? [];
        if (bucketSeats.length === 0 && bucketFurn.length === 0) continue;
        // Own the pending lists locally so the time-sliced builder can keep working across frames
        const pendingSeats = bucketSeats.slice();
        const pendingFurn = bucketFurn.slice();
        bucketSeats.length = 0;
        bucketFurn.length = 0;
        const roomGroup = new THREE.Group();
        roomGroup.name = `lazy_room_${room.id}`;
        roomGroup.visible = false;
        addToLevelGroup(room.level, roomGroup);
        let seatCursor = 0;
        let furnCursor = 0;
        let finished = false;
        const finishRoom = () => {
          finished = true;
          // Indoor furniture under a roof slab gets baked contact-shadow blobs & zero direct sun shadow:
          // this removes tens of tiny shadow casters from the sun shadow pass in one shot.
          this.pruneSmallShadowCasters(roomGroup);
          this.bakeStaticLayerBatch(roomGroup, room.level, false);
          roomGroup.updateMatrixWorld(true);
          roomGroup.traverse((node) => {
            node.matrixAutoUpdate = false;
          });
        };
        this.lazyRooms.push({
          room,
          group: roomGroup,
          pendingCount: pendingSeats.length + pendingFurn.length,
          built: false,
          visible: false,
          closeAfterSec: Number.POSITIVE_INFINITY,
          // Builds the classroom in small slices so opening a door with 50+ desks & chairs
          // never freezes a single frame (previously all 50 meshes + 2 merge passes hit one frame).
          materializeStep: (budgetMs: number): boolean => {
            if (finished) return true;
            const start = performance.now();
            while (seatCursor < pendingSeats.length) {
              mountSeat(pendingSeats[seatCursor++], room.level, roomGroup);
              if (performance.now() - start >= budgetMs) return false;
            }
            while (furnCursor < pendingFurn.length) {
              mountFurniture(pendingFurn[furnCursor++], roomGroup);
              if (performance.now() - start >= budgetMs) return false;
            }
            finishRoom();
            return true;
          },
          materialize: () => {
            if (finished) return;
            while (seatCursor < pendingSeats.length) {
              mountSeat(pendingSeats[seatCursor++], room.level, roomGroup);
            }
            while (furnCursor < pendingFurn.length) {
              mountFurniture(pendingFurn[furnCursor++], roomGroup);
            }
            finishRoom();
          },
        });
      }
    }

    // Crisp 3D architectural dimension brackets (5.0 m × 3.0 m) visible in Orbit / Build views
    if (map.id === 'classroom' && this.ppm >= 100) {
      this.addDimensionBracket(
        524 * this.s,
        296 * this.s,
        1524 * this.s,
        296 * this.s,
        locale === 'fa' ? '۵.۰ متر' : '5.0 m',
        locale,
        'x',
      );
      this.addDimensionBracket(
        470 * this.s,
        340 * this.s,
        470 * this.s,
        940 * this.s,
        locale === 'fa' ? '۳.۰ متر' : '3.0 m',
        locale,
        'z',
      );
    }

    // Airy architectural ceiling & recessed LED light panels (shown ONLY in 1st-person view!)
    if (map.id === 'classroom') {
      this.buildClassroomCeiling(mood);
    }

    // Soft ambient warm interior fill light in night mode so rooms stay readable
    if (mood === 'night') {
      const warmFill = new THREE.PointLight('#FFD4A3', 6, 48, 1.2);
      warmFill.position.set(bx, 7.5, bz);
      this.scene.add(warmFill);
      this.lampLights.push(warmFill);
    }

    // Build mode architectural dual-tier snap grid overlay
    const step = 32 * this.s;
    const majorEvery = 4; // 128px major lines
    if (this.isOpenWorld) {
      // Camera-following crisp local grid (covers ~116m × 116m around camera seamlessly forever!)
      const halfCells = 80;
      const halfSpan = halfCells * step;
      const minorPts: number[] = [];
      const majorPts: number[] = [];
      for (let i = -halfCells; i <= halfCells; i++) {
        const pos = i * step;
        const target = i % majorEvery === 0 ? majorPts : minorPts;
        target.push(pos, 0.032, -halfSpan, pos, 0.032, halfSpan);
        target.push(-halfSpan, 0.032, pos, halfSpan, 0.032, pos);
      }
      const minorGeo = new THREE.BufferGeometry();
      minorGeo.setAttribute('position', new THREE.Float32BufferAttribute(minorPts, 3));
      const majorGeo = new THREE.BufferGeometry();
      majorGeo.setAttribute('position', new THREE.Float32BufferAttribute(majorPts, 3));
      this.gridGroup.add(
        new THREE.LineSegments(
          minorGeo,
          new THREE.LineBasicMaterial({
            color: mood === 'night' ? '#FFFFFF' : '#1C1917',
            transparent: true,
            opacity: mood === 'night' ? 0.09 : 0.08,
          }),
        ),
        new THREE.LineSegments(
          majorGeo,
          new THREE.LineBasicMaterial({
            color: mood === 'night' ? '#FFFFFF' : '#1C1917',
            transparent: true,
            opacity: mood === 'night' ? 0.22 : 0.19,
          }),
        ),
      );
    } else {
      const minX = map.outerBounds.x * this.s;
      const maxX = (map.outerBounds.x + map.outerBounds.w) * this.s;
      const minZ = map.outerBounds.y * this.s;
      const maxZ = (map.outerBounds.y + map.outerBounds.h) * this.s;
      const pts: number[] = [];
      for (let x = minX; x <= maxX + 0.001; x += step) {
        pts.push(x, 0.032, minZ, x, 0.032, maxZ);
      }
      for (let z = minZ; z <= maxZ + 0.001; z += step) {
        pts.push(minX, 0.032, z, maxX, 0.032, z);
      }
      const gridGeo = new THREE.BufferGeometry();
      gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const gridLines = new THREE.LineSegments(
        gridGeo,
        new THREE.LineBasicMaterial({
          color: mood === 'night' ? '#FFFFFF' : '#1C1917',
          transparent: true,
          opacity: mood === 'night' ? 0.14 : 0.11,
        }),
      );
      this.gridGroup.add(gridLines);
    }

    // Strip expensive castShadow from tiny decorative props (< 0.52m) before static batching
    // so notebooks, bottles, vases, knobs & tiny molding pieces never bloat the shadow pass!
    this.pruneSmallShadowCasters(this.mapGroup);
    this.pruneSmallShadowCasters(this.upperFloorGroup);
    this.pruneSmallShadowCasters(this.rooftopGroup);

    // Cross-item static batching in walk/play mode merges:
    // 1) Architecture (walls, corner posts, non-base floors) into 24m×24m UV-baked chunks (frustum-culled, NEVER distance-culled!)
    // 2) Repeated chairs, desks, shelves & static props per story into 16m×16m frustum & distance-culled chunks!
    if (batchStaticForWalk) {
      this.bakeArchitectureLayerBatch(this.mapGroup, 0);
      this.bakeArchitectureLayerBatch(this.upperFloorGroup, 1);
      this.bakeArchitectureLayerBatch(this.rooftopGroup, 2);
      this.bakeStaticLayerBatch(this.mapGroup, 0);
      this.bakeStaticLayerBatch(this.upperFloorGroup, 1);
      this.bakeStaticLayerBatch(this.rooftopGroup, 2);
    }
    this.timewarpFg.invalidate();

    // Build ultra-light InstancedMesh indoor atmosphere: fluorescent troffers, glow halos,
    // daylight window floor pools, soft wall-floor AO strips & contact shadows (~5 draw calls total!)
    this.buildIndoorLightingFx(map);

    // If user is currently in eco quality mode, apply lightweight MeshLambertMaterial substitution now
    if (this.graphicsQuality === 'eco') {
      this.ecoLambertActive = false;
      this.applyEcoLambertMode(true);
    }

    // Freeze matrix auto-updates across all static architectural meshes (animated doors & props stay dynamic)
    const dynamicNodes = new Set<THREE.Object3D>();
    for (const entry of this.doorAnimEntries) {
      for (const p of entry.pivots) dynamicNodes.add(p.pivot);
    }
    for (const f of this.fountains) {
      for (const r of f.ripples) dynamicNodes.add(r);
      for (const d of f.drops) dynamicNodes.add(d);
    }
    for (const fp of this.firepits) {
      for (const fl of fp.flames) dynamicNodes.add(fl);
      dynamicNodes.add(fp.light);
    }
    for (const v of this.vinylDiscs) dynamicNodes.add(v);
    for (const sp of this.speakerRigs) dynamicNodes.add(sp.woofer);
    for (const fl of this.wavingFlags) dynamicNodes.add(fl.mesh);
    for (const rig of this.carRigMap.values()) {
      dynamicNodes.add(rig.root);
      dynamicNodes.add(rig.bodyGroup);
      if (rig.steeringWheelPivot) dynamicNodes.add(rig.steeringWheelPivot);
      for (const sp of rig.frontSteerPivots) dynamicNodes.add(sp);
      for (const ws of rig.wheelSpinGroups) dynamicNodes.add(ws);
    }

    this.freezeStaticSubtree(this.mapGroup, dynamicNodes);
    this.freezeStaticSubtree(this.upperFloorGroup, dynamicNodes);
    this.freezeStaticSubtree(this.rooftopGroup, dynamicNodes);
    this.freezeStaticSubtree(this.fpCeilingGroup, dynamicNodes);
    this.freezeStaticSubtree(this.indoorFxGroup, dynamicNodes);

    // Pre-compile WebGL shaders once on initial map build to prevent first-turn stutter
    if (!this.shadersCompiledOnce) {
      this.shadersCompiledOnce = true;
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Ignore headless/mock WebGL contexts
      }
    }
    this.lastLightCullSec = -10;
  }

  private buildFloorMesh(region: FloorRegion, index: number): THREE.Object3D {
    const w = Math.max(0.2, region.w * this.s);
    const h = Math.max(0.2, region.h * this.s);
    const cx = (region.x + region.w / 2) * this.s;
    const cz = (region.y + region.h / 2) * this.s;
    // Generous vertical separation + polygonOffset eliminates WebGL Z-fighting across huge 370m worlds
    const yBase = index === 0 ? 0 : 0.022 + (index % 28) * 0.004;

    const pbr = this.getFloorPBR(region.surface, region.color, region.accentColor ?? '#DDD3C2');
    const tileMeters =
      region.surface === 'oak' || region.surface === 'stage_wood'
        ? 3.1
        : region.surface === 'grass' || region.surface === 'football_turf'
          ? 3.8
          : region.surface === 'sport_court'
            ? 3.4
            : region.surface === 'asphalt'
              ? 3.6
              : region.surface === 'cement_tile'
                ? 1.65
                : region.surface === 'brick_paver'
                  ? 2.1
                : region.surface === 'ceramic'
                  ? 2.2
                  : region.surface === 'marble'
                    ? 2.8
                    : region.surface === 'concrete'
                      ? 3.2
                      : region.surface === 'terrazzo'
                        ? 2.2
                        : 2.6;
    const rx = Math.max(1, w / tileMeters);
    const ry = Math.max(1, h / tileMeters);
    const cloneScaled = (src: THREE.CanvasTexture | undefined) => {
      if (!src) return undefined;
      const c = src.clone();
      c.needsUpdate = true;
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      return c;
    };

    const isStage = region.surface === 'stage_wood';
    const isWater = region.surface === 'water';
    const isTerrazzo = region.surface === 'terrazzo';
    const isOak = region.surface === 'oak';
    const isCeramic = region.surface === 'ceramic';
    const isMarble = region.surface === 'marble';
    const isBrickPaver = region.surface === 'brick_paver';
    const isCementTile = region.surface === 'cement_tile';
    const isAsphalt = region.surface === 'asphalt';
    const isPitch = region.surface === 'football_turf' || region.surface === 'sport_court';
    const usePolyOffset = index >= 1 && !isWater;
    const polyFactor = usePolyOffset ? -((index % 16) + 2) : 0;

    const mat = new THREE.MeshStandardMaterial({
      map: cloneScaled(pbr.map),
      bumpMap: cloneScaled(pbr.bumpMap),
      bumpScale: isWater
        ? 0.025
        : isBrickPaver
          ? 0.042
          : isCementTile
            ? 0.044
            : isAsphalt
              ? 0.036
            : region.surface === 'grass' || region.surface === 'football_turf'
              ? 0.032
              : isStage || isOak
                ? 0.018
                : isCeramic || isMarble || isTerrazzo
                  ? 0.012
                  : region.surface === 'stone'
                    ? 0.022
                    : 0.024,
      roughnessMap: cloneScaled(pbr.roughnessMap),
      roughness: isWater
        ? 0.12
        : isCeramic
          ? 0.28
          : isMarble
            ? 0.36
            : isTerrazzo
              ? 0.56
              : isStage
                ? 0.62
                : region.surface === 'sport_court'
                  ? 0.72
                  : region.surface === 'concrete'
                    ? 0.76
                    : region.surface === 'carpet'
                      ? 0.96
                      : region.surface === 'grass' || region.surface === 'football_turf' || isAsphalt
                        ? 0.92
                        : isCementTile
                          ? 0.89
                          : 0.84,
      metalness: isWater ? 0.22 : isCeramic || isMarble ? 0.06 : 0.02,
      envMapIntensity: isWater
        ? 1.4
        : isCeramic || isMarble
          ? 1.15
          : isTerrazzo || isStage
            ? 0.95
            : region.surface === 'football_turf' || region.surface === 'grass'
              ? 0.45
              : 0.6,
      ...(usePolyOffset
        ? { polygonOffset: true, polygonOffsetFactor: polyFactor, polygonOffsetUnits: -3 }
        : {}),
    });

    const addPitchMarkingsOverlay = (parent: THREE.Group, surfaceY: number) => {
      if (!isPitch) return;
      const overlayTex = buildPitchOverlayTexture(
        region.surface as 'football_turf' | 'sport_court',
        w,
        h,
        region.color,
        region.accentColor ?? (region.surface === 'football_turf' ? '#217036' : '#CE623B'),
        this.maxAniso,
      );
      const overlayMat = new THREE.MeshStandardMaterial({
        map: overlayTex,
        transparent: true,
        roughness: region.surface === 'football_turf' ? 0.88 : 0.64,
        metalness: 0.01,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: polyFactor - 3,
        polygonOffsetUnits: -6,
      });
      const overlayMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), overlayMat);
      overlayMesh.rotation.x = -Math.PI / 2;
      overlayMesh.position.set(cx, surfaceY + 0.006, cz);
      overlayMesh.receiveShadow = true;
      parent.add(overlayMesh);
    };

    const customElevM =
      typeof region.elevM === 'number' && Number.isFinite(region.elevM) && region.elevM > 0.005
        ? Math.min(2.0, region.elevM)
        : 0;

    if ((region.level === 1 || region.level === 2) && index >= 1) {
      // Solid architectural walkable upper-story (+3.0m) or rooftop (+6.0m) deck slab with smooth ceiling & fascia trim
      const isRoof = region.level === 2;
      const group = new THREE.Group();
      const baseSlabT = isStage ? 0.36 : isRoof ? 0.22 : 0.18;
      const idxBias = (index % 28) * 0.004;
      // When an upper floor sits above the lower wall top (e.g. +0.40m to start flush at the top
      // stair step), thicken its underside structural core all the way down to `storyBaseY` with zero air gap!
      const slabT = customElevM > 0.01 ? Math.max(baseSlabT, customElevM + idxBias + 0.004) : baseSlabT;
      const topY =
        this.getStoryY(region.level) + customElevM + (isStage ? 0.22 : 0) + idxBias;
      const topMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      topMesh.rotation.x = -Math.PI / 2;
      topMesh.position.set(cx, topY, cz);
      topMesh.receiveShadow = true;
      const core = new THREE.Mesh(
        new THREE.BoxGeometry(w, slabT, h),
        new THREE.MeshStandardMaterial({ color: isRoof ? '#DEDAD2' : '#EAE5DC', roughness: 0.86 }),
      );
      core.position.set(cx, topY - slabT / 2 - 0.002, cz);
      core.castShadow = true;
      core.receiveShadow = true;
      const fasciaPad = customElevM > 0.01 ? 0.008 : 0.1;
      const fasciaH = customElevM > 0.01 ? Math.min(0.1, slabT * 0.35) : (slabT + 0.04) * 0.48;
      const fascia = new THREE.Mesh(
        new THREE.BoxGeometry(w + fasciaPad, fasciaH, h + fasciaPad),
        new THREE.MeshStandardMaterial({
          color: isRoof ? '#3D444C' : '#4B433B',
          roughness: isRoof ? 0.44 : 0.56,
          metalness: isRoof ? 0.38 : 0.05,
        }),
      );
      fascia.position.set(cx, topY - fasciaH / 2 - 0.004, cz);
      group.add(core, fascia, topMesh);
      addPitchMarkingsOverlay(group, topY);
      return group;
    }

    if (customElevM > 0.01 && index >= 1 && !isWater) {
      // Solid architectural raised school / building plinth (stone/concrete foundation from yard y=0 up to elevM)
      const group = new THREE.Group();
      const totalH = customElevM + (isStage ? 0.22 : 0);
      const topBias = 0.004 + (index % 28) * 0.005;
      const topY = totalH + topBias;
      const copingH = Math.min(0.052, totalH * 0.32);
      const bodyH = Math.max(0.04, totalH - copingH * 0.5);

      // Textured architectural concrete/stone foundation riser core
      const baseStoneMat = this.makeStoneMaterial('#A9A297', false, 0.86);
      const plinthCore = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, h), baseStoneMat);
      plinthCore.position.set(cx, bodyH / 2, cz);
      plinthCore.castShadow = true;
      plinthCore.receiveShadow = true;
      group.add(plinthCore);

      // Honed overhanging stone coping cap collar along top perimeter edge
      const copingHex = isStage ? '#8F6A4A' : '#CFC9BE';
      const copingMat = this.makeStoneMaterial(copingHex, false, 0.72);
      const coping = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.08, copingH, h + 0.08),
        copingMat,
      );
      coping.position.set(cx, totalH - copingH / 2 - 0.003, cz);
      coping.castShadow = true;
      coping.receiveShadow = true;
      group.add(coping);

      // Crisp dark-mortar drip/plinth band right where foundation meets the school yard
      const bandH = Math.min(0.042, totalH * 0.16);
      const bandMat = new THREE.MeshStandardMaterial({ color: '#6E685F', roughness: 0.94 });
      const baseBand = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.03, bandH, h + 0.03),
        bandMat,
      );
      baseBand.position.set(cx, bandH / 2, cz);
      baseBand.receiveShadow = true;
      group.add(baseBand);

      // Walkable PBR top floor finish right at y = topY
      const topMesh = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.004, h + 0.004), mat);
      topMesh.rotation.x = -Math.PI / 2;
      topMesh.position.set(cx, topY, cz);
      topMesh.receiveShadow = true;
      group.add(topMesh);
      addPitchMarkingsOverlay(group, topY);

      // Subtle yard contact shadow frame around foundation perimeter
      const aoMat = new THREE.MeshBasicMaterial({
        color: '#2A251F',
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      });
      const aoPad = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.42, h + 0.42), aoMat);
      aoPad.rotation.x = -Math.PI / 2;
      aoPad.position.set(cx, 0.0025, cz);
      group.add(aoPad);

      return group;
    }

    if (isStage) {
      const group = new THREE.Group();
      const stepH = 0.22;
      const stage = new THREE.Mesh(new THREE.BoxGeometry(w, stepH, h), mat);
      stage.position.set(cx, stepH / 2, cz);
      stage.receiveShadow = true;
      stage.castShadow = true;
      group.add(stage);

      // Architectural beveled walnut step-up nosing, riser trim & grounded floor AO shadow strip
      const riserMat = this.makeWoodMaterial('#7A5838', false, 0.52);
      const nosingH = 0.048;
      const nosingT = 0.085;
      const westNosing = new THREE.Mesh(new RoundedBoxGeometry(nosingT, nosingH, h + 0.02, 1, 0.012), riserMat);
      westNosing.position.set(cx - w / 2 + nosingT / 2 - 0.014, stepH - nosingH / 2 + 0.004, cz);
      const eastNosing = new THREE.Mesh(new THREE.BoxGeometry(nosingT, nosingH, h + 0.02), riserMat);
      eastNosing.position.set(cx + w / 2 - nosingT / 2 + 0.01, stepH - nosingH / 2 + 0.004, cz);
      const northNosing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, nosingH, nosingT), riserMat);
      northNosing.position.set(cx, stepH - nosingH / 2 + 0.004, cz - h / 2 + nosingT / 2 - 0.01);
      const southNosing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, nosingH, nosingT), riserMat);
      southNosing.position.set(cx, stepH - nosingH / 2 + 0.004, cz + h / 2 - nosingT / 2 + 0.01);
      // Brushed brass anti-slip stair edge strip along west step-up edge
      const brassTrim = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, 0.01, h - 0.06),
        new THREE.MeshStandardMaterial({ color: '#CFA968', roughness: 0.28, metalness: 0.82 }),
      );
      brassTrim.position.set(cx - w / 2 + 0.022, stepH + 0.005, cz);
      // Soft contact shadow directly along bottom of step riser
      const stepAo = new THREE.Mesh(
        new THREE.PlaneGeometry(0.32, h),
        new THREE.MeshBasicMaterial({ color: '#1F1812', transparent: true, opacity: 0.14, depthWrite: false }),
      );
      stepAo.rotation.x = -Math.PI / 2;
      stepAo.position.set(cx - w / 2 - 0.16, 0.018, cz);
      group.add(westNosing, eastNosing, northNosing, southNosing, brassTrim, stepAo);
      return group;
    }

    if (isWater) {
      const group = new THREE.Group();
      // Stone curb rim around reflecting pool
      const rimMat = new THREE.MeshStandardMaterial({ color: '#E8DFD1', roughness: 0.75 });
      const rim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, 0.14, h + 0.28), rimMat);
      rim.position.set(cx, 0.05, cz);
      rim.receiveShadow = true;
      group.add(rim);

      const water = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), mat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(cx, 0.125, cz);
      water.receiveShadow = true;
      group.add(water);
      return group;
    }

    if (index === 0) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(cx, 0, cz);
      plane.receiveShadow = true;
      return plane;
    }

    // Ground-level placed floor region (grass, football turf, sport court, asphalt, pavers, indoor mats):
    // thin architectural bevel skirt + elevated top plane + optional stadium/court white lines so it NEVER Z-fights or hides!
    const group = new THREE.Group();
    const edgeThick = 0.022;
    const edgeHex = isPitch
      ? '#D6D1C6'
      : region.surface === 'grass'
        ? '#5F7A4D'
        : isAsphalt
          ? '#2A2E34'
          : isCementTile
            ? '#747A80'
            : isBrickPaver
              ? '#7E4D3B'
            : '#B7AFA2';
    const edgeSlab = new THREE.Mesh(
      new THREE.BoxGeometry(w + (isPitch ? 0.14 : 0.03), edgeThick, h + (isPitch ? 0.14 : 0.03)),
      new THREE.MeshStandardMaterial({ color: edgeHex, roughness: 0.9 }),
    );
    edgeSlab.position.set(cx, yBase - edgeThick / 2 - 0.001, cz);
    edgeSlab.receiveShadow = true;
    group.add(edgeSlab);

    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(cx, yBase, cz);
    plane.receiveShadow = true;
    group.add(plane);
    addPitchMarkingsOverlay(group, yBase);
    return group;
  }

  private buildZoneObject(zone: MapZone, locale: Locale): THREE.Object3D {
    const group = new THREE.Group();
    const w = zone.w * this.s;
    const h = zone.h * this.s;
    const cx = (zone.x + zone.w / 2) * this.s;
    const cz = (zone.y + zone.h / 2) * this.s;
    const isCircle = Boolean(zone.rounded && zone.rounded >= Math.min(zone.w, zone.h) / 2 - 2);
    const y = zone.kind === 'stage' ? 0.232 : 0.024;
    const borderHex = extractBorderHex(zone.borderColor, zone.kind === 'stage' ? '#D97757' : '#4A7C59');

    if (isCircle) {
      const r = Math.min(w, h) / 2;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.1, r - 0.06), r, 48),
        new THREE.MeshBasicMaterial({
          color: borderHex,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cx, y, cz);
      group.add(ring);
    } else {
      const pts = [
        new THREE.Vector3(cx - w / 2, y, cz - h / 2),
        new THREE.Vector3(cx + w / 2, y, cz - h / 2),
        new THREE.Vector3(cx + w / 2, y, cz + h / 2),
        new THREE.Vector3(cx - w / 2, y, cz + h / 2),
        new THREE.Vector3(cx - w / 2, y, cz - h / 2),
      ];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({ color: borderHex, transparent: true, opacity: 0.65 }),
      );
      group.add(line);
    }

    // Crisp floating room badge
    const lx = (zone.labelPos?.x ?? zone.x + zone.w / 2) * this.s;
    const lz = (zone.labelPos?.y ?? zone.y + 26) * this.s;
    const icon = zone.kind === 'stage' ? '🎙' : '🔒';
    const text = `${icon} ${locale === 'fa' ? zone.nameFa : zone.nameEn}`;
    const sprite = this.makePillSprite(text, locale, {
      bg: zone.kind === 'stage' ? 'rgba(255, 241, 234, 0.92)' : 'rgba(255, 252, 247, 0.88)',
      fg: '#2B2622',
      border: borderHex,
      scale: this.isCompactScale ? 0.24 : 0.52,
    });
    sprite.position.set(
      lx,
      this.isCompactScale
        ? zone.kind === 'stage'
          ? 1.58
          : 1.72
        : zone.kind === 'stage'
          ? 2.1
          : 2.55,
      lz,
    );
    group.add(sprite);

    return group;
  }

  private buildWallObject(
    wall: WallSegment,
    ghost = false,
    join?: WallEndJoin,
    baseElevM = 0,
    stackOpts?: { suppressCap?: boolean; stackedOnLower?: boolean; isWorldY?: boolean; skirtDropM?: number },
  ): THREE.Object3D {
    const rawDx = wall.x2 - wall.x1;
    const rawDy = wall.y2 - wall.y1;
    const rawLenPx = Math.hypot(rawDx, rawDy);
    const ux = rawLenPx > 1e-4 ? rawDx / rawLenPx : 1;
    const uy = rawLenPx > 1e-4 ? rawDy / rawLenPx : 0;
    const extS = join?.extStartPx ?? 0;
    const extE = join?.extEndPx ?? 0;
    const effX1 = wall.x1 - ux * extS;
    const effY1 = wall.y1 - uy * extS;
    const effX2 = wall.x2 + ux * extE;
    const effY2 = wall.y2 + uy * extE;
    const dx = effX2 - effX1;
    const dy = effY2 - effY1;
    const len = Math.max(0.08, Math.hypot(dx, dy) * this.s);
    const thick = Math.max(this.isCompactScale ? 0.08 : 0.14, wall.thickness * this.s);
    const cx = ((effX1 + effX2) / 2) * this.s;
    const cz = ((effY1 + effY2) / 2) * this.s;
    const angle = Math.atan2(rawDy, rawDx);

    // Trim end-overhang helper: symmetrical outer corners, flush at butted inner seams, bump-free on collinear runs
    const trimSpan = (outerOverhang: number, buttInset = outerOverhang) => {
      const oS = join?.buttStart ? -buttInset : join?.collinearStart ? 0 : outerOverhang;
      const oE = join?.buttEnd ? -buttInset : join?.collinearEnd ? 0 : outerOverhang;
      const tLen = Math.max(0.04, len + oS + oE);
      const tX = (oE - oS) / 2;
      return { tLen, tX };
    };
    const isButted = Boolean(join?.buttStart || join?.buttEnd);

    const group = new THREE.Group();
    const levelY = stackOpts?.isWorldY
      ? baseElevM
      : this.getStoryY(wall.level) + baseElevM;
    const suppressCap = Boolean(stackOpts?.suppressCap);
    const stackedOnLower = Boolean(stackOpts?.stackedOnLower);
    const skirtDropM =
      typeof stackOpts?.skirtDropM === 'number' && stackOpts.skirtDropM > 0.001
        ? stackOpts.skirtDropM
        : 0;
    group.position.set(cx, levelY, cz);
    group.rotation.y = -angle;

    // Grounded stone foundation footing under raised ground-floor walls so perimeter walls never float above the yard
    if (!ghost && (wall.level ?? 0) === 0 && baseElevM > 0.015) {
      const footMat = this.makeStoneMaterial('#9E978C', false, 0.88);
      const footMesh = new THREE.Mesh(
        new THREE.BoxGeometry(len + 0.01, baseElevM + 0.01, thick + 0.04),
        footMat,
      );
      footMesh.position.set(0, -baseElevM / 2, 0);
      footMesh.castShadow = true;
      footMesh.receiveShadow = true;
      const bandH = Math.min(0.042, baseElevM * 0.18);
      const bandMesh = new THREE.Mesh(
        new THREE.BoxGeometry(len + 0.03, bandH, thick + 0.065),
        new THREE.MeshStandardMaterial({ color: '#6E685F', roughness: 0.94 }),
      );
      bandMesh.position.set(0, -baseElevM + bandH / 2, 0);
      bandMesh.receiveShadow = true;
      group.add(footMesh, bandMesh);
    }

    if (wall.material === 'solid') {
      const isOuter = wall.id.includes('outer_');
      const isClassPlaster = wall.id.startsWith('cls_wall_');
      const defaultH = isClassPlaster ? 2.92 : isOuter ? 2.45 : 2.15;
      const h =
        typeof wall.heightM === 'number' && Number.isFinite(wall.heightM)
          ? Math.max(0.8, Math.min(8.5, wall.heightM))
          : defaultH;
      const wallHex =
        wall.color && /^#[0-9a-fA-F]{6}$/.test(wall.color)
          ? wall.color
          : isClassPlaster
            ? '#F4EFE6'
            : isOuter
              ? '#EFE9DF'
              : '#5A4E43';
      const bodyMat = ghost
        ? new THREE.MeshStandardMaterial({ color: wallHex, roughness: 0.78, transparent: true, opacity: 0.58 })
        : this.makePlasterMaterial(wallHex, len);
      const body = new THREE.Mesh(new THREE.BoxGeometry(len, h, thick), bodyMat);
      body.position.y = h / 2;
      body.castShadow = !ghost;
      body.receiveShadow = !ghost;
      group.add(body);

      if (!ghost) {
        if (!suppressCap) {
          // Dark walnut architectural coping cap along top edge (flush mitered at 90° corners!)
          const capT = trimSpan(0.02, 0.02);
          const cap = new THREE.Mesh(
            new THREE.BoxGeometry(capT.tLen, 0.09, thick + 0.04),
            new THREE.MeshStandardMaterial({
              color: isOuter ? '#403831' : '#3A312A',
              roughness: 0.5,
            }),
          );
          cap.position.set(capT.tX, h + (isButted ? 0.039 : 0.04), 0);
          group.add(cap);
        }

        // Beveled hardwood baseboard trim (omit bulky ground baseboard when seamlessly stacked over lower wall)
        const baseT = trimSpan(0.025, 0.025);
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(baseT.tLen, stackedOnLower ? 0.055 : 0.14, thick + (stackedOnLower ? 0.016 : 0.05)),
          isClassPlaster
            ? this.makeWoodMaterial('#6B533E', false, 0.54)
            : new THREE.MeshStandardMaterial({ color: '#3E362F', roughness: 0.58 }),
        );
        base.position.set(baseT.tX, 0.07, 0);
        group.add(base);

        // Classroom warm oak chair rail (wainscot accent) + subtle contact AO shadow strip along floor
        if (isClassPlaster) {
          const railT = trimSpan(0.021, 0.021);
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(railT.tLen, 0.055, thick + 0.042),
            this.makeWoodMaterial('#C9AA83', false, 0.56),
          );
          rail.position.set(railT.tX, 0.92, 0);
          group.add(rail);

          const bandT = trimSpan(0.006, 0.006);
          const lowerBand = new THREE.Mesh(
            new THREE.BoxGeometry(bandT.tLen, 0.76, thick + 0.012),
            new THREE.MeshStandardMaterial({ color: '#EAE2D5', roughness: 0.86 }),
          );
          lowerBand.position.set(bandT.tX, 0.52, 0);
          lowerBand.receiveShadow = true;
          group.add(lowerBand);

          const aoMat = new THREE.MeshBasicMaterial({
            color: '#261E16',
            transparent: true,
            opacity: 0.11,
            depthWrite: false,
          });
          for (const side of [-1, 1]) {
            const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.24), aoMat);
            strip.rotation.x = -Math.PI / 2;
            strip.position.set(0, 0.016, side * (thick / 2 + 0.12));
            group.add(strip);
          }
        }
      }
    } else if (wall.material === 'brick') {
      const h =
        typeof wall.heightM === 'number' && Number.isFinite(wall.heightM)
          ? Math.max(0.8, Math.min(8.5, wall.heightM))
          : 2.92;
      const brickHex =
        wall.color && /^#[0-9a-fA-F]{6}$/.test(wall.color) ? wall.color : '#A84E3A';
      if (ghost) {
        const ghostBody = new THREE.Mesh(
          new THREE.BoxGeometry(len, h, thick),
          new THREE.MeshStandardMaterial({
            color: brickHex,
            roughness: 0.88,
            transparent: true,
            opacity: 0.62,
          }),
        );
        ghostBody.position.y = h / 2;
        group.add(ghostBody);
      } else {
        // Real-world meter-proportioned running-bond brick on both long faces & narrow ends (zero stretching!)
        const repY = Math.max(0.5, h / 1.36);
        const faceMat = this.makeBrickMaterial(brickHex, Math.max(0.4, len / 1.12), repY);
        const sideMat = this.makeBrickMaterial(brickHex, Math.max(0.18, thick / 1.12), repY);
        const capInnerMat = new THREE.MeshStandardMaterial({ color: '#9E9488', roughness: 0.9 });
        // BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(len, h, thick),
          [sideMat, sideMat, capInnerMat, capInnerMat, faceMat, faceMat],
        );
        body.position.y = h / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        if (!suppressCap) {
          // Chamfered cast-stone / concrete top coping cap — suppressed when an upper-story wall stacks seamlessly atop!
          const copT = trimSpan(0.0375, 0.022);
          const coping = new THREE.Mesh(
            new RoundedBoxGeometry(copT.tLen, 0.095, thick + 0.075, 1, 0.014),
            new THREE.MeshStandardMaterial({ color: '#CFC7BA', roughness: 0.78 }),
          );
          coping.position.set(copT.tX, h + (isButted ? 0.0428 : 0.044), 0);
          coping.castShadow = true;
          coping.receiveShadow = true;
          group.add(coping);
        }

        if (!stackedOnLower) {
          // Weathered cement plinth / foundation skirt — omitted when stacked directly on a lower brick wall
          // so Floor 1 & Floor 2 brick walls merge into one clean continuous masonry surface (ideal for stairwell windows!).
          const plinthH = Math.min(0.22, h * 0.22);
          const plT = trimSpan(0.0225, 0.0225);
          const plinth = new THREE.Mesh(
            new THREE.BoxGeometry(plT.tLen, plinthH, thick + 0.045),
            new THREE.MeshStandardMaterial({ color: '#A59E94', roughness: 0.88 }),
          );
          plinth.position.set(plT.tX, plinthH / 2, 0);
          plinth.receiveShadow = true;
          group.add(plinth);

          // Subtle contact AO shadow strip meeting the floor cleanly along the joined edges
          const aoMat = new THREE.MeshBasicMaterial({
            color: '#221712',
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
          });
          for (const side of [-1, 1]) {
            const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.24), aoMat);
            strip.rotation.x = -Math.PI / 2;
            strip.position.set(0, 0.015, side * (thick / 2 + 0.12));
            group.add(strip);
          }
        }
      }
    } else if (wall.material === 'cement') {
      const h =
        typeof wall.heightM === 'number' && Number.isFinite(wall.heightM)
          ? Math.max(0.8, Math.min(8.5, wall.heightM))
          : 2.92;
      const cementHex =
        wall.color && /^#[0-9a-fA-F]{6}$/.test(wall.color) ? wall.color : '#8B9094';
      if (ghost) {
        const ghostBody = new THREE.Mesh(
          new THREE.BoxGeometry(len, h, thick),
          new THREE.MeshStandardMaterial({
            color: cementHex,
            roughness: 0.92,
            transparent: true,
            opacity: 0.62,
          }),
        );
        ghostBody.position.y = h / 2;
        group.add(ghostBody);
      } else {
        // Real-world meter-proportioned seamless rendered cement on faces & ends (zero stretching!)
        const repY = Math.max(0.4, h / 1.8);
        const faceMat = this.makeCementMaterial(cementHex, Math.max(0.35, len / 1.8), repY);
        const sideMat = this.makeCementMaterial(cementHex, Math.max(0.15, thick / 1.8), repY);
        const capInnerMat = new THREE.MeshStandardMaterial({ color: '#787E84', roughness: 0.92 });
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(len, h, thick),
          [sideMat, sideMat, capInnerMat, capInnerMat, faceMat, faceMat],
        );
        body.position.y = h / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        if (!suppressCap) {
          // Subtle beveled cast-concrete top coping (suppressed when an upper-story wall stacks on top)
          const copT = trimSpan(0.028, 0.018);
          const coping = new THREE.Mesh(
            new RoundedBoxGeometry(copT.tLen, 0.075, thick + 0.056, 1, 0.012),
            new THREE.MeshStandardMaterial({ color: '#70767B', roughness: 0.85 }),
          );
          coping.position.set(copT.tX, h + (isButted ? 0.034 : 0.035), 0);
          coping.castShadow = true;
          coping.receiveShadow = true;
          group.add(coping);
        }

        if (!stackedOnLower) {
          // Clean dark-gray cement plinth / moisture skirt — omitted when stacked atop a lower cement wall
          // so multi-story cement walls read as one continuous seamless surface!
          const plinthH = Math.min(0.18, h * 0.2);
          const plT = trimSpan(0.016, 0.016);
          const plinth = new THREE.Mesh(
            new THREE.BoxGeometry(plT.tLen, plinthH, thick + 0.032),
            new THREE.MeshStandardMaterial({ color: '#6C7278', roughness: 0.92 }),
          );
          plinth.position.set(plT.tX, plinthH / 2, 0);
          plinth.receiveShadow = true;
          group.add(plinth);

          // Soft contact AO strip meeting the yard/floor surface
          const aoMat = new THREE.MeshBasicMaterial({
            color: '#1A1E22',
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
          });
          for (const side of [-1, 1]) {
            const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.22), aoMat);
            strip.rotation.x = -Math.PI / 2;
            strip.position.set(0, 0.015, side * (thick / 2 + 0.11));
            group.add(strip);
          }
        }
      }
    } else if (wall.material === 'glass') {
      const isFramedWindow = wall.id.startsWith('win_');
      const isUserWindow = wall.id.startsWith('win_u_');
      const isBrickBase = isFramedWindow && wall.winBaseMaterial === 'brick';
      const isCementBase = isFramedWindow && wall.winBaseMaterial === 'cement';
      const defaultH = isFramedWindow ? 2.92 : 2.15;
      const h =
        typeof wall.heightM === 'number' && Number.isFinite(wall.heightM)
          ? Math.max(1.2, Math.min(8.5, wall.heightM))
          : defaultH;
      const customWallHex =
        wall.color && /^#[0-9a-fA-F]{6}$/.test(wall.color)
          ? wall.color
          : isBrickBase
            ? '#A84E3A'
            : isCementBase
              ? '#8B9094'
              : '#F4EFE6';
      const defaultSill = Math.min(0.86, h * 0.3);
      const sillY = isFramedWindow
        ? typeof wall.winSillM === 'number' && Number.isFinite(wall.winSillM)
          ? Math.max(0.12, Math.min(Math.max(0.15, h - 0.42), wall.winSillM))
          : defaultSill
        : 0;
      const headY = isFramedWindow
        ? typeof wall.winHeightM === 'number' && Number.isFinite(wall.winHeightM)
          ? Math.max(sillY + 0.28, Math.min(h - 0.1, sillY + wall.winHeightM))
          : Math.max(sillY + 0.55, h - 0.44)
        : h;
      const openH = Math.max(0.26, headY - sillY);
      const paneH = Math.max(0.18, openH - 0.09);
      const customFrameHex =
        wall.winFrameColor && /^#[0-9a-fA-F]{6}$/.test(wall.winFrameColor)
          ? wall.winFrameColor
          : isFramedWindow
            ? '#47433E'
            : '#343230';

      if (isFramedWindow) {
        // Knee wall below window sill (preserves brick masonry when cut into a brick wall!)
        const makeMasonryMats = (segH: number) => {
          if (ghost) {
            return new THREE.MeshStandardMaterial({
              color: customWallHex,
              roughness: isBrickBase ? 0.88 : 0.78,
              transparent: true,
              opacity: 0.58,
            });
          }
          if (isBrickBase) {
            const repY = Math.max(0.22, segH / 1.36);
            const face = this.makeBrickMaterial(customWallHex, Math.max(0.25, len / 1.12), repY);
            const side = this.makeBrickMaterial(customWallHex, Math.max(0.16, thick / 1.12), repY);
            const topB = new THREE.MeshStandardMaterial({ color: '#9E9488', roughness: 0.9 });
            return [side, side, topB, topB, face, face];
          }
          if (isCementBase) {
            const repY = Math.max(0.2, segH / 1.8);
            const face = this.makeCementMaterial(customWallHex, Math.max(0.25, len / 1.8), repY);
            const side = this.makeCementMaterial(customWallHex, Math.max(0.15, thick / 1.8), repY);
            const topC = new THREE.MeshStandardMaterial({ color: '#787E84', roughness: 0.92 });
            return [side, side, topC, topC, face, face];
          }
          return this.makePlasterMaterial(wall.color ? customWallHex : '#ECE4D7', Math.max(0.35, len));
        };

        if (sillY > 0.04) {
          const knee = new THREE.Mesh(new THREE.BoxGeometry(len, sillY, thick), makeMasonryMats(sillY));
          knee.position.y = sillY / 2;
          knee.castShadow = !ghost;
          knee.receiveShadow = !ghost;
          group.add(knee);

          if (!ghost && !stackedOnLower) {
            if (isBrickBase || isCementBase) {
              const plinthH = Math.min(isCementBase ? 0.18 : 0.22, sillY * 0.65);
              const plinth = new THREE.Mesh(
                new THREE.BoxGeometry(len + 0.02, plinthH, thick + (isCementBase ? 0.032 : 0.044)),
                new THREE.MeshStandardMaterial({
                  color: isCementBase ? '#6C7278' : '#A59E94',
                  roughness: isCementBase ? 0.92 : 0.88,
                }),
              );
              plinth.position.y = plinthH / 2;
              plinth.receiveShadow = true;
              group.add(plinth);
            } else {
              const wBase = new THREE.Mesh(
                new THREE.BoxGeometry(len + 0.02, Math.min(0.14, sillY * 0.5), thick + 0.05),
                this.makeWoodMaterial('#6B533E', false, 0.54),
              );
              wBase.position.y = Math.min(0.14, sillY * 0.5) / 2;
              group.add(wBase);
            }
          }
        }

        // Protruding beveled windowsill ledge (cast stone on brick walls, warm oak on plaster walls)
        const sillMat = isBrickBase
          ? this.makeStoneMaterial('#D8D2C6', ghost, 0.62)
          : ghost
            ? new THREE.MeshStandardMaterial({ color: '#D8C7B0', roughness: 0.55 })
            : this.makeWoodMaterial('#D8BE9B', false, 0.46);
        const sillThick = 0.072;
        const sill = new THREE.Mesh(
          new RoundedBoxGeometry(len + 0.12, sillThick, thick + (isUserWindow ? 0.14 : 0.28), 1, 0.014),
          sillMat,
        );
        sill.position.y = sillY + sillThick * 0.35;
        sill.castShadow = !ghost;
        sill.receiveShadow = !ghost;
        group.add(sill);

        // Upper masonry header / lintel & top coping cap matching parent wall
        const headerH = Math.max(0.08, h - headY);
        const header = new THREE.Mesh(
          new THREE.BoxGeometry(len, headerH, thick),
          makeMasonryMats(headerH),
        );
        header.position.y = headY + headerH / 2;
        header.castShadow = !ghost;
        header.receiveShadow = !ghost;
        group.add(header);

        // Preserve any remapped one-sided plaster or independent brick-color patches on knee & header!
        if (!ghost && wall.plasters && wall.plasters.length > 0) {
          const baseMin = isBrickBase
            ? Math.min(0.22, h * 0.22)
            : isCementBase
              ? Math.min(0.18, h * 0.2)
              : Math.min(0.14, h * 0.16);
          const shaftH = Math.max(0.08, h - baseMin);
          const bands: Array<{ y0: number; y1: number }> = [];
          if (sillY - baseMin > 0.04) bands.push({ y0: baseMin, y1: sillY });
          if (h - headY > 0.04) bands.push({ y0: headY, y1: h });
          for (const patch of wall.plasters) {
            const pu1 = Math.max(0, Math.min(1, Math.min(patch.u1, patch.u2)));
            const pu2 = Math.max(0, Math.min(1, Math.max(patch.u1, patch.u2)));
            if (pu2 - pu1 < 0.01) continue;
            const py1 = baseMin + Math.max(0, Math.min(1, patch.v1 ?? 0)) * shaftH;
            const py2 = baseMin + Math.max(0, Math.min(1, patch.v2 ?? 1)) * shaftH;
            const isBrickCoat = patch.finish === 'brick';
            const coatD = isBrickCoat ? 0.014 : 0.024;
            const pLen = Math.max(0.04, (pu2 - pu1) * len);
            const pCx = -len / 2 + ((pu1 + pu2) / 2) * len;
            const sideSign = patch.side === 'back' ? -1 : 1;
            const pHex = /^#[0-9a-fA-F]{6}$/.test(patch.color)
              ? patch.color
              : isBrickCoat
                ? '#B46248'
                : '#F4EFE6';
            for (const b of bands) {
              const cy0 = Math.max(py1, b.y0);
              const cy1 = Math.min(py2, b.y1);
              if (cy1 - cy0 < 0.04) continue;
              const segMat = isBrickCoat
                ? this.makeBrickMaterial(pHex, Math.max(0.25, pLen / 1.12), Math.max(0.2, (cy1 - cy0) / 1.36))
                : this.makePlasterMaterial(pHex, Math.max(0.35, pLen));
              const coat = new THREE.Mesh(new THREE.BoxGeometry(pLen, cy1 - cy0, coatD), segMat);
              coat.position.set(pCx, (cy0 + cy1) / 2, sideSign * (thick / 2 + coatD / 2 - 0.003));
              coat.receiveShadow = true;
              group.add(coat);
            }
          }
        }

        if (!ghost) {
          if (!suppressCap) {
            const cap = new THREE.Mesh(
              new THREE.BoxGeometry(
                len + 0.04,
                isBrickBase ? 0.095 : isCementBase ? 0.075 : 0.09,
                thick + (isBrickBase ? 0.075 : isCementBase ? 0.056 : 0.06),
              ),
              new THREE.MeshStandardMaterial({
                color: isBrickBase ? '#CFC7BA' : isCementBase ? '#70767B' : '#403831',
                roughness: isBrickBase ? 0.78 : isCementBase ? 0.85 : 0.5,
              }),
            );
            cap.position.y = h + (isBrickBase ? 0.044 : isCementBase ? 0.035 : 0.04);
            group.add(cap);
          }

          // Decorative linen blind & potted succulent on preset classroom windows (not user free-size windows)
          if (!isUserWindow && len >= 0.9 && openH >= 0.85) {
            const blindRoll = new THREE.Mesh(
              new THREE.CylinderGeometry(0.055, 0.055, len - 0.08, 12),
              new THREE.MeshStandardMaterial({ color: '#F5EFE3', roughness: 0.85 }),
            );
            blindRoll.rotation.z = Math.PI / 2;
            blindRoll.position.set(0, headY - 0.08, thick * 0.42);
            group.add(blindRoll);

            const potX = len * 0.28 * (wall.id.endsWith('1') ? 1 : -1);
            const potZ = thick * 0.42;
            const pot = new THREE.Mesh(
              new THREE.CylinderGeometry(0.075, 0.055, 0.11, 14),
              new THREE.MeshStandardMaterial({ color: '#C97B5A', roughness: 0.72 }),
            );
            pot.position.set(potX, sillY + 0.125, potZ);
            pot.castShadow = true;
            group.add(pot);
            const succMat = new THREE.MeshStandardMaterial({ color: '#588B59', roughness: 0.65 });
            for (let s = 0; s < 5; s++) {
              const sa = (s * Math.PI * 2) / 5;
              const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), succMat);
              leaf.scale.set(1.2, 0.65, 0.7);
              leaf.position.set(potX + Math.cos(sa) * 0.04, sillY + 0.195, potZ + Math.sin(sa) * 0.04);
              leaf.rotation.y = -sa;
              group.add(leaf);
            }
          }
        }
      }

      const glassMat = new THREE.MeshStandardMaterial({
        color: isFramedWindow ? '#D6EFFA' : '#B5DCE6',
        transparent: true,
        opacity: ghost ? 0.42 : isFramedWindow ? 0.22 : 0.3,
        roughness: 0.05,
        metalness: 0.06,
        envMapIntensity: 1.45,
        depthWrite: false,
      });
      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.08, len - 0.06), paneH, Math.min(0.06, thick * 0.28)),
        glassMat,
      );
      pane.position.y = (sillY + headY) / 2;
      group.add(pane);

      const isLightFrame = isLightHex(customFrameHex);
      const frameMat = new THREE.MeshStandardMaterial({
        color: customFrameHex,
        roughness: isLightFrame ? 0.28 : 0.35,
        metalness: isLightFrame ? 0.12 : 0.48,
        transparent: ghost,
        opacity: ghost ? 0.6 : 1,
      });
      const frameDepth = isFramedWindow ? Math.min(thick * 0.76, 0.22) : thick * 0.78;
      const barH = Math.min(0.068, openH * 0.16);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(len + 0.02, barH, frameDepth), frameMat);
      topBar.position.y = headY - barH / 2;
      group.add(topBar);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(len + 0.02, barH, frameDepth), frameMat);
      botBar.position.y = sillY + (isFramedWindow ? 0.062 + barH * 0.2 : barH / 2);
      group.add(botBar);

      if (isFramedWindow && openH >= 1.15) {
        // Horizontal transom mullion across upper third of taller windows
        const trans = new THREE.Mesh(
          new THREE.BoxGeometry(len - 0.04, 0.042, frameDepth * 0.72),
          frameMat,
        );
        trans.position.y = sillY + openH * 0.73;
        group.add(trans);
      }

      // Vertical outer jambs + intermediate mullions scaled naturally to exact drawn window width
      const postCount = isFramedWindow
        ? isUserWindow
          ? len < 0.85
            ? 2
            : Math.max(3, Math.round(len / 0.92) + 1)
          : Math.max(3, Math.round(len / (this.isCompactScale ? 0.5 : 1.7)) + 1)
        : Math.max(2, Math.round(len / 2.2) + 1);
      const postW = this.isCompactScale ? 0.034 : 0.056;
      for (let i = 0; i < postCount; i++) {
        const isEdge = i === 0 || i === postCount - 1;
        const px = isEdge
          ? (i === 0 ? -len / 2 + postW / 2 : len / 2 - postW / 2)
          : -len / 2 + (i * len) / (postCount - 1);
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(isEdge ? postW * 1.1 : postW * 0.78, openH, isEdge ? frameDepth : frameDepth * 0.76),
          frameMat,
        );
        post.position.set(px, (sillY + headY) / 2, 0);
        post.castShadow = !ghost;
        group.add(post);
      }
    } else if (wall.material === 'hedge') {
      const h =
        typeof wall.heightM === 'number' && Number.isFinite(wall.heightM)
          ? Math.max(0.8, Math.min(5.0, wall.heightM))
          : 1.55;
      const hedgeHex =
        wall.color && /^#[0-9a-fA-F]{6}$/.test(wall.color) ? wall.color : '#3D693E';
      const baseMat = new THREE.MeshStandardMaterial({
        color: hedgeHex,
        roughness: 0.92,
        transparent: ghost,
        opacity: ghost ? 0.58 : 1,
      });
      const core = new THREE.Mesh(new THREE.BoxGeometry(len, h, thick), baseMat);
      core.position.y = h / 2;
      core.castShadow = !ghost;
      core.receiveShadow = !ghost;
      group.add(core);

      if (!ghost) {
        const puffs = Math.max(2, Math.floor(len / 0.65));
        const puffGeo = new THREE.DodecahedronGeometry(thick * 0.58, 0);
        const lightLeaf = new THREE.MeshStandardMaterial({ color: '#53864F', roughness: 0.88 });
        const darkLeaf = new THREE.MeshStandardMaterial({ color: '#427141', roughness: 0.9 });
        for (let i = 0; i <= puffs; i++) {
          const t = puffs === 0 ? 0.5 : i / puffs;
          const puff = new THREE.Mesh(puffGeo, i % 2 === 0 ? lightLeaf : darkLeaf);
          puff.position.set(-len / 2 + t * len, h * 0.88 + ((i * 17) % 5) * 0.025, ((i % 3) - 1) * 0.05);
          puff.scale.set(1.05, 0.72, 1.05);
          puff.castShadow = true;
          group.add(puff);
        }
      }
    } else {
      // Low oak half-wall divider (honors optional custom color & height!)
      const h =
        typeof wall.heightM === 'number' && Number.isFinite(wall.heightM)
          ? Math.max(0.6, Math.min(4.0, wall.heightM))
          : 1.02;
      const halfHex =
        wall.color && /^#[0-9a-fA-F]{6}$/.test(wall.color) ? wall.color : '#A7825E';
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(len, h, thick),
        new THREE.MeshStandardMaterial({
          color: halfHex,
          roughness: 0.68,
          transparent: ghost,
          opacity: ghost ? 0.58 : 1,
        }),
      );
      body.position.y = h / 2;
      body.castShadow = !ghost;
      body.receiveShadow = !ghost;
      group.add(body);

      if (!ghost) {
        const ledgeT = trimSpan(0.04, 0.04);
        const ledge = new THREE.Mesh(
          new THREE.BoxGeometry(ledgeT.tLen, 0.07, thick + 0.08),
          new THREE.MeshStandardMaterial({ color: '#D4B694', roughness: 0.5 }),
        );
        ledge.position.set(ledgeT.tX, h + (isButted ? 0.029 : 0.03), 0);
        group.add(ledge);
      }
    }

    // Physical partial / one-sided plaster (2.4cm proud) OR independent-color brick veneer (1.2cm flush PBR!)
    if (!ghost && isWallPlasterable(wall) && wall.plasters && wall.plasters.length > 0) {
      const plasterRefWall =
        skirtDropM > 0 && typeof wall.heightM === 'number'
          ? { ...wall, heightM: Math.max(0.8, wall.heightM - skirtDropM) }
          : wall;
      const bounds = getWallPlasterVerticalBounds(plasterRefWall);
      const baseY = bounds.baseY + skirtDropM;
      const topY = bounds.topY + skirtDropM;
      const shaftH = Math.max(0.08, topY - baseY);

      for (const patch of wall.plasters) {
        const u1 = Math.max(0, Math.min(1, Math.min(patch.u1, patch.u2)));
        const u2 = Math.max(0, Math.min(1, Math.max(patch.u1, patch.u2)));
        if (u2 - u1 < 0.008) continue;
        const v1 = Math.max(0, Math.min(1, Math.min(patch.v1 ?? 0, patch.v2 ?? 1)));
        const v2 = Math.max(0, Math.min(1, Math.max(patch.v1 ?? 0, patch.v2 ?? 1)));
        if (v2 - v1 < 0.03) continue;

        const isBrickFinish = patch.finish === 'brick';
        const coatDepth = isBrickFinish ? 0.014 : 0.024;
        const embed = 0.003;
        const proud = coatDepth - embed;

        let xStart = -len / 2 + u1 * len;
        let xEnd = -len / 2 + u2 * len;
        // Seamlessly wrap exterior face coat across the winner wall's exposed end cap at 90° L-corners
        if (u1 <= 0.002 && join?.outerWrapStartSide === patch.side && join.outerWrapStartPx) {
          xStart -= join.outerWrapStartPx * this.s + proud;
        }
        if (u2 >= 0.998 && join?.outerWrapEndSide === patch.side && join.outerWrapEndPx) {
          xEnd += join.outerWrapEndPx * this.s + proud;
        }
        const pLen = Math.max(0.04, xEnd - xStart);
        const pCx = (xStart + xEnd) / 2;
        const pH = Math.max(0.04, (v2 - v1) * shaftH);
        const pCy = baseY + ((v1 + v2) / 2) * shaftH;
        const sideSign = patch.side === 'back' ? -1 : 1;
        const hex = /^#[0-9a-fA-F]{6}$/.test(patch.color)
          ? patch.color
          : isBrickFinish
            ? '#B46248'
            : '#F4EFE6';

        const faceMat = isBrickFinish
          ? this.makeBrickMaterial(hex, Math.max(0.35, pLen / 1.12), Math.max(0.35, pH / 1.36))
          : this.makePlasterMaterial(hex, Math.max(0.45, pLen));
        const rimColor = new THREE.Color(hex).lerp(
          new THREE.Color(isBrickFinish ? '#5B493E' : '#7C7266'),
          isBrickFinish ? 0.24 : 0.16,
        );
        const rimMat = new THREE.MeshStandardMaterial({
          color: rimColor,
          roughness: 0.94,
          metalness: 0.0,
        });
        // BoxGeometry materials: [+X, -X, +Y, -Y, +Z, -Z]
        const coatMesh = new THREE.Mesh(
          new THREE.BoxGeometry(pLen, pH, coatDepth),
          [rimMat, rimMat, rimMat, rimMat, faceMat, faceMat],
        );
        coatMesh.position.set(pCx, pCy, sideSign * (thick / 2 + coatDepth / 2 - embed));
        coatMesh.castShadow = true;
        coatMesh.receiveShadow = true;
        group.add(coatMesh);
      }
    }

    return group;
  }

  /** Seamless cylindrical corner pier post where walls meet at oblique angles (e.g. 45° / 135°) */
  private buildAngledCornerPost(post: AngledCornerPost, baseElevM = 0): THREE.Object3D {
    const group = new THREE.Group();
    const levelY = this.getStoryY(post.level) + baseElevM;
    const thick = Math.max(this.isCompactScale ? 0.08 : 0.14, post.thicknessPx * this.s);
    const r = thick * 0.5;
    const h = post.heightM;
    group.position.set(post.x * this.s, levelY, post.y * this.s);
    if ((post.level ?? 0) === 0 && baseElevM > 0.015) {
      const foot = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.02, r + 0.025, baseElevM + 0.01, 16),
        this.makeStoneMaterial('#9E978C', false, 0.88),
      );
      foot.position.y = -baseElevM / 2;
      foot.castShadow = true;
      foot.receiveShadow = true;
      group.add(foot);
    }

    if (post.material === 'brick') {
      const hex = post.color && /^#[0-9a-fA-F]{6}$/.test(post.color) ? post.color : '#A84E3A';
      const mat = this.makeBrickMaterial(hex, Math.max(0.5, (Math.PI * thick) / 1.12), Math.max(0.5, h / 1.36));
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), mat);
      cyl.position.y = h / 2;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.0375, r + 0.0375, 0.095, 16),
        new THREE.MeshStandardMaterial({ color: '#CFC7BA', roughness: 0.78 }),
      );
      cap.position.y = h + 0.045;
      cap.castShadow = true;
      const plinthH = Math.min(0.22, h * 0.22);
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.0225, r + 0.0225, plinthH, 16),
        new THREE.MeshStandardMaterial({ color: '#A59E94', roughness: 0.88 }),
      );
      plinth.position.y = plinthH / 2;
      group.add(cyl, cap, plinth);
    } else if (post.material === 'cement') {
      const hex = post.color && /^#[0-9a-fA-F]{6}$/.test(post.color) ? post.color : '#8B9094';
      const mat = this.makeCementMaterial(hex, Math.max(0.4, (Math.PI * thick) / 1.8), Math.max(0.4, h / 1.8));
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), mat);
      cyl.position.y = h / 2;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.028, r + 0.028, 0.075, 16),
        new THREE.MeshStandardMaterial({ color: '#70767B', roughness: 0.85 }),
      );
      cap.position.y = h + 0.035;
      cap.castShadow = true;
      const plinthH = Math.min(0.18, h * 0.2);
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.016, r + 0.016, plinthH, 16),
        new THREE.MeshStandardMaterial({ color: '#6C7278', roughness: 0.92 }),
      );
      plinth.position.y = plinthH / 2;
      group.add(cyl, cap, plinth);
    } else if (post.material === 'solid') {
      const hex = post.color && /^#[0-9a-fA-F]{6}$/.test(post.color) ? post.color : '#EFE9DF';
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, h, 14),
        this.makePlasterMaterial(hex, Math.PI * thick),
      );
      cyl.position.y = h / 2;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.02, r + 0.02, 0.09, 14),
        new THREE.MeshStandardMaterial({ color: '#403831', roughness: 0.5 }),
      );
      cap.position.y = h + 0.041;
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.025, r + 0.025, 0.14, 14),
        new THREE.MeshStandardMaterial({ color: '#3E362F', roughness: 0.58 }),
      );
      base.position.y = 0.07;
      group.add(cyl, cap, base);
    } else if (post.material === 'hedge') {
      const hex = post.color && /^#[0-9a-fA-F]{6}$/.test(post.color) ? post.color : '#3D693E';
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, h, 10),
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.92 }),
      );
      cyl.position.y = h / 2;
      cyl.castShadow = true;
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(thick * 0.58, 0),
        new THREE.MeshStandardMaterial({ color: '#4B7D48', roughness: 0.88 }),
      );
      puff.position.y = h * 0.9;
      puff.scale.set(1.05, 0.72, 1.05);
      group.add(cyl, puff);
    } else if (post.material === 'half') {
      const hex = post.color && /^#[0-9a-fA-F]{6}$/.test(post.color) ? post.color : '#A7825E';
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, h, 12),
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.68 }),
      );
      cyl.position.y = h / 2;
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.07, 12),
        new THREE.MeshStandardMaterial({ color: '#D4B694', roughness: 0.5 }),
      );
      cap.position.y = h + 0.031;
      group.add(cyl, cap);
    } else {
      const mullion = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.max(0.035, r * 0.6), Math.max(0.035, r * 0.6), h, 10),
        new THREE.MeshStandardMaterial({ color: '#423C36', roughness: 0.45, metalness: 0.2 }),
      );
      mullion.position.y = h / 2;
      group.add(mullion);
    }
    return group;
  }

  private buildSeatObject(seat: SeatPoint, ghost = false): THREE.Object3D {
    const group = new THREE.Group();
    group.position.set(seat.x * this.s, 0, seat.y * this.s);
    group.rotation.y = -seat.facing;
    if (this.isCompactScale) {
      group.scale.set(0.54, 0.72, 0.54);
    }

    const col = seat.color ?? '#4A453F';
    const isWood = seat.style === 'wood';
    const mat = isWood
      ? this.makeWoodMaterial(col, ghost, 0.5)
      : ghost
        ? new THREE.MeshStandardMaterial({
            color: col,
            roughness: 0.78,
            transparent: true,
            opacity: 0.58,
          })
        : this.getSharedFabricMat(col);
    const metal = ghost
      ? new THREE.MeshStandardMaterial({
          color: '#2F3338',
          roughness: 0.3,
          metalness: 0.72,
          transparent: true,
          opacity: 0.58,
        })
      : this.getSharedStdMat('#2F3338', 0.3, 0.72);
    const glideMat = ghost
      ? new THREE.MeshStandardMaterial({ color: '#1A1A1A', roughness: 0.9, transparent: true, opacity: 0.58 })
      : this.getSharedStdMat('#1A1A1A', 0.9, 0.04);

    if (seat.style === 'stool') {
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.09, 22), mat);
      cushion.position.y = 0.62;
      cushion.castShadow = !ghost;
      group.add(cushion);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.6, 12), metal);
      stem.position.y = 0.3;
      group.add(stem);
      const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 8, 20), metal);
      footRing.rotation.x = Math.PI / 2;
      footRing.position.y = 0.22;
      group.add(footRing);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.03, 18), metal);
      base.position.y = 0.015;
      group.add(base);
    } else {
      // Sculpted ergonomic office / bent-plywood school chair (facing +X, backrest at -X)
      const cushion = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.075, 0.48, 1, 0.022), mat);
      cushion.position.y = 0.44;
      cushion.castShadow = !ghost;
      cushion.receiveShadow = !ghost;
      group.add(cushion);

      // Slightly tilted contoured backrest + dual tubular back uprights
      const back = new THREE.Mesh(
        new RoundedBoxGeometry(0.068, isWood ? 0.36 : 0.52, 0.45, 1, 0.02),
        mat,
      );
      back.position.set(-0.225, isWood ? 0.75 : 0.74, 0);
      back.rotation.z = 0.09;
      back.castShadow = !ghost;
      back.receiveShadow = !ghost;
      group.add(back);

      if (isWood) {
        for (const sz of [-0.14, 0.14]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 8), metal);
          post.position.set(-0.2, 0.59, sz);
          post.rotation.z = 0.1;
          group.add(post);
        }
        const legGeo = new THREE.CylinderGeometry(0.018, 0.015, 0.43, 8);
        const capGeo = new THREE.CylinderGeometry(0.02, 0.021, 0.025, 8);
        for (const [lx, lz] of [
          [-0.18, -0.19],
          [0.18, -0.19],
          [-0.18, 0.19],
          [0.18, 0.19],
        ]) {
          const leg = new THREE.Mesh(legGeo, metal);
          leg.position.set(lx, 0.215, lz);
          leg.rotation.z = lx > 0 ? 0.04 : -0.04;
          leg.rotation.x = lz > 0 ? -0.04 : 0.04;
          leg.castShadow = !ghost;
          group.add(leg);
          if (!ghost) {
            const cap = new THREE.Mesh(capGeo, glideMat);
            cap.position.set(lx * 1.04, 0.012, lz * 1.04);
            group.add(cap);
          }
        }
      } else {
        // Ergonomic teacher/office swivel chair with armrests & 5-star caster base
        const spine = new THREE.Mesh(new RoundedBoxGeometry(0.045, 0.34, 0.1, 1, 0.01), metal);
        spine.position.set(-0.21, 0.56, 0);
        spine.rotation.z = 0.12;
        group.add(spine);

        const armPadMat = new THREE.MeshStandardMaterial({ color: '#24272B', roughness: 0.55 });
        for (const sz of [-0.25, 0.25]) {
          const riser = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.2, 0.035), metal);
          riser.position.set(-0.02, 0.54, sz);
          const pad = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.032, 0.065, 1, 0.01), armPadMat);
          pad.position.set(0.01, 0.65, sz);
          group.add(riser, pad);
        }

        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.36, 12), metal);
        stem.position.y = 0.24;
        group.add(stem);
        for (let k = 0; k < 5; k++) {
          const ka = (k * Math.PI * 2) / 5;
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.03, 0.038), metal);
          spoke.position.set(Math.cos(ka) * 0.135, 0.065, Math.sin(ka) * 0.135);
          spoke.rotation.y = -ka;
          group.add(spoke);
          if (!ghost) {
            const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.024, 10), glideMat);
            wheel.rotation.x = Math.PI / 2;
            wheel.position.set(Math.cos(ka) * 0.25, 0.028, Math.sin(ka) * 0.25);
            group.add(wheel);
          }
        }
      }
    }

    return group;
  }

  private buildFurnitureObject(
    item: FurnitureItem,
    ghost = false,
    mood: LightingMood = 'day',
    locale: Locale = 'fa',
    claimLight?: () => boolean,
    coveredByUpperFloor = false,
    balconyLayout?: { slabT: number; onPillars: boolean },
  ): THREE.Object3D {
    const group = new THREE.Group();
    const isCirc = isCircularFurniture(item);
    const w = item.w * this.s;
    const h = item.h * this.s;
    const cx = isCirc ? item.x * this.s : (item.x + item.w / 2) * this.s;
    const cz = isCirc ? item.y * this.s : (item.y + item.h / 2) * this.s;

    group.position.set(cx, 0, cz);
    // `brick_balcony` keeps its (x, y, w, h) axis-aligned so 4-corner resizing works identically in all 4 orientations!
    group.rotation.y = item.kind === 'brick_balcony' ? 0 : -(item.rotation ?? 0);

    const std = (color: string, roughness = 0.72, metalness = 0.04) =>
      ghost
        ? new THREE.MeshStandardMaterial({
            color,
            roughness,
            metalness,
            transparent: true,
            opacity: 0.56,
          })
        : this.getSharedStdMat(color, roughness, metalness);

    const registerDoorPivot = (pivot: THREE.Group, openAngle: number) => {
      const targetOpen = item.doorOpen !== false;
      const target = targetOpen ? 1 : 0;
      const initial = ghost ? target : (this.doorAnimProgress.get(item.id) ?? target);
      pivot.rotation.y = openAngle * initial;
      if (!ghost) {
        // Cache the doorway centre (map px) for zero-allocation door-portal LOS culling
        this.doorPortalCenters.set(item.id, {
          x: item.x + item.w * 0.5,
          y: item.y + item.h * 0.5,
        });
        let entry = this.doorAnimById.get(item.id);
        if (!entry) {
          entry = { id: item.id, targetOpen, pivots: [] };
          this.doorAnimEntries.push(entry);
          this.doorAnimById.set(item.id, entry);
        }
        entry.targetOpen = targetOpen;
        entry.pivots.push({ pivot, openAngle });
        if (!this.doorAnimProgress.has(item.id)) {
          this.doorAnimProgress.set(item.id, target);
        } else if (Math.abs(initial - target) > 0.002) {
          this.activeDoorAnims = Math.max(1, this.activeDoorAnims + 1);
        }
      }
    };

    switch (item.kind) {
      case 'rug': {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(w, 0.025, h),
          std(item.color ?? '#E4D8C6', 0.96, 0),
        );
        m.position.y = 0.015;
        m.receiveShadow = !ghost;
        group.add(m);
        if (!ghost && item.accent) {
          const inner = new THREE.Mesh(
            new THREE.PlaneGeometry(Math.max(0.1, w - 0.26), Math.max(0.1, h - 0.26)),
            new THREE.MeshStandardMaterial({ color: item.accent, roughness: 0.96 }),
          );
          inner.rotation.x = -Math.PI / 2;
          inner.position.y = 0.029;
          inner.receiveShadow = true;
          group.add(inner);
        }
        break;
      }

      case 'rect_table': {
        const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, h), std(item.color ?? '#B98C62', 0.52));
        top.position.y = 0.74;
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        group.add(top);

        const legMat = std('#3B3632', 0.42, 0.45);
        const legGeo = new THREE.CylinderGeometry(0.045, 0.036, 0.71, 8);
        const ox = Math.max(0.2, w / 2 - 0.28);
        const oz = Math.max(0.2, h / 2 - 0.22);
        for (const [lx, lz] of [[-ox, -oz], [ox, -oz], [-ox, oz], [ox, oz]]) {
          const leg = new THREE.Mesh(legGeo, legMat);
          leg.position.set(lx, 0.355, lz);
          leg.castShadow = !ghost;
          group.add(leg);
        }

        if (!ghost) {
          // Subtle notepad + ceramic mug props
          const pad = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 0.3), std('#FAF6EF', 0.9));
          pad.position.set(-w * 0.24, 0.795, -h * 0.16);
          group.add(pad);
          const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.1, 12), std('#F5EFE5', 0.3));
          mug.position.set(w * 0.28, 0.835, h * 0.18);
          group.add(mug);
        }
        break;
      }

      case 'round_table': {
        const r = Math.max(0.25, w / 2);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.98, 0.08, 28), std(item.color ?? '#C49A6C', 0.52));
        top.position.y = 0.74;
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        group.add(top);

        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.7, 14), std('#3A3530', 0.45, 0.4));
        ped.position.y = 0.35;
        ped.castShadow = !ghost;
        group.add(ped);

        const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.46, r * 0.5, 0.04, 20), std('#3A3530', 0.45, 0.4));
        base.position.y = 0.02;
        group.add(base);

        if (!ghost && r >= 1.1) {
          const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 14), std('#FAF5EC', 0.3));
          vase.position.y = 0.9;
          group.add(vase);
          const sprig = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 0), std('#4B7D55', 0.85));
          sprig.position.y = 1.08;
          group.add(sprig);
        }
        break;
      }

      case 'umbrella_table': {
        const r = Math.max(0.45, w / 2);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.68, r * 0.66, 0.07, 22), std('#C99A6B', 0.55));
        top.position.y = 0.74;
        top.castShadow = !ghost;
        group.add(top);

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.38, 10), std('#5C412E', 0.6));
        pole.position.y = 1.19;
        pole.castShadow = !ghost;
        group.add(pole);

        const canopy = new THREE.Mesh(
          new THREE.ConeGeometry(r * 1.15, 0.54, 8),
          std(item.color ?? '#D97757', 0.82),
        );
        canopy.position.y = 2.4;
        canopy.castShadow = !ghost;
        group.add(canopy);
        break;
      }

      case 'desk': {
        const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, h), std(item.color ?? '#DFC7A7', 0.56));
        top.position.y = 0.74;
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        group.add(top);

        const legMat = std('#3B3733', 0.45, 0.45);
        for (const lx of [-w / 2 + 0.1, w / 2 - 0.1]) {
          const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.71, h - 0.14), legMat);
          frame.position.set(lx, 0.355, 0);
          frame.castShadow = !ghost;
          group.add(frame);
        }

        if (!ghost) {
          // Sleek monitor facing seated user (-Z side in local desk space)
          const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.08), legMat);
          stand.position.set(0, 0.88, h * 0.22);
          group.add(stand);
          const mon = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.48, 0.04), std('#242220', 0.35, 0.4));
          mon.position.set(0, 1.12, h * 0.2);
          mon.castShadow = true;
          group.add(mon);
          const screenFace = new THREE.Mesh(
            new THREE.PlaneGeometry(0.79, 0.41),
            new THREE.MeshStandardMaterial({
              color: '#9AC0D1',
              emissive: '#6E9AB0',
              emissiveIntensity: mood === 'night' ? 0.65 : 0.2,
              roughness: 0.2,
            }),
          );
          screenFace.rotation.y = Math.PI;
          screenFace.position.set(0, 1.12, h * 0.2 - 0.022);
          group.add(screenFace);

          // Keyboard & coffee mug
          const kb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.16), std('#ECE7DF', 0.6));
          kb.position.set(0, 0.785, -h * 0.14);
          group.add(kb);
          const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.09, 10), std('#FAF6EF', 0.3));
          mug.position.set(w * 0.32, 0.82, -h * 0.1);
          group.add(mug);
        }
        break;
      }

      case 'sofa': {
        const fabric = ghost
          ? std(item.color ?? '#D97757', 0.9, 0)
          : new THREE.MeshStandardMaterial({
              color: item.color ?? '#D97757',
              bumpMap: this.getFabricBump(),
              bumpScale: 0.012,
              roughness: 0.88,
            });
        const darkFabric = ghost
          ? std(item.accent ?? '#A65439', 0.92, 0)
          : new THREE.MeshStandardMaterial({
              color: item.accent ?? '#A65439',
              bumpMap: this.getFabricBump(),
              bumpScale: 0.012,
              roughness: 0.9,
            });
        const legWood = this.makeWoodMaterial('#5C4028', ghost, 0.55);
        for (const [lx, lz] of [
          [-w / 2 + 0.14, -h / 2 + 0.14],
          [w / 2 - 0.14, -h / 2 + 0.14],
          [-w / 2 + 0.14, h / 2 - 0.14],
          [w / 2 - 0.14, h / 2 - 0.14],
        ]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.12, 8), legWood);
          leg.position.set(lx, 0.06, lz);
          group.add(leg);
        }
        const base = new THREE.Mesh(new RoundedBoxGeometry(w - 0.08, 0.2, h - 0.06, 1, 0.03), darkFabric);
        base.position.set(0, 0.2, 0);
        base.castShadow = !ghost;
        base.receiveShadow = !ghost;
        group.add(base);

        // Tufted split seat cushions + plush backrest
        const nCush = w > 1.8 ? 3 : 2;
        const cw = (w - 0.48) / nCush;
        for (let i = 0; i < nCush; i++) {
          const cx = -(w - 0.48) / 2 + cw * (i + 0.5);
          const cush = new THREE.Mesh(new RoundedBoxGeometry(cw - 0.03, 0.16, h - 0.28, 1, 0.045), fabric);
          cush.position.set(cx, 0.36, 0.08);
          cush.castShadow = !ghost;
          cush.receiveShadow = !ghost;
          group.add(cush);
        }
        const back = new THREE.Mesh(new RoundedBoxGeometry(w, 0.64, 0.26, 1, 0.06), darkFabric);
        back.position.set(0, 0.48, -h / 2 + 0.14);
        back.castShadow = !ghost;
        group.add(back);
        for (const ax of [-w / 2 + 0.11, w / 2 - 0.11]) {
          const arm = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.46, h, 1, 0.055), darkFabric);
          arm.position.set(ax, 0.38, 0);
          arm.castShadow = !ghost;
          group.add(arm);
        }
        if (!ghost) {
          const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.28, 0.12, 1, 0.045), std('#F5ECE0', 0.9));
          pillow.position.set(-w / 2 + 0.42, 0.54, -h / 2 + 0.34);
          pillow.rotation.set(-0.22, 0.35, 0.15);
          group.add(pillow);
        }
        break;
      }

      case 'pouf': {
        const r = Math.max(0.28, w / 2);
        const m = new THREE.Mesh(
          new THREE.CylinderGeometry(r * 0.94, r, 0.38, 22),
          ghost
            ? std(item.color ?? '#D97757', 0.92, 0)
            : new THREE.MeshStandardMaterial({
                color: item.color ?? '#D97757',
                bumpMap: this.getFabricBump(),
                bumpScale: 0.012,
                roughness: 0.9,
              }),
        );
        m.position.y = 0.19;
        m.castShadow = !ghost;
        m.receiveShadow = !ghost;
        group.add(m);
        break;
      }

      case 'plant': {
        const r = Math.max(0.24, w / 2);
        const potMat = std('#C27B57', 0.72);
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.44, 0.48, 20), potMat);
        pot.position.y = 0.24;
        pot.castShadow = !ghost;
        pot.receiveShadow = !ghost;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.61, 0.032, 8, 22), potMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.47;
        const soil = new THREE.Mesh(new THREE.CircleGeometry(r * 0.56, 16), std('#423326', 0.96));
        soil.rotation.x = -Math.PI / 2;
        soil.position.y = 0.46;
        group.add(pot, rim, soil);

        const leafDeep = std('#3B6B46', 0.65);
        const leafMid = std(item.color ?? '#4E8258', 0.62);
        const leafLight = std('#73A672', 0.58);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI * 2) / 8;
          const leaf = new THREE.Mesh(
            new THREE.SphereGeometry(r * 0.36, 10, 8),
            i % 3 === 0 ? leafDeep : i % 3 === 1 ? leafMid : leafLight,
          );
          leaf.position.set(Math.cos(a) * r * 0.34, 0.64 + (i % 3) * 0.12, Math.sin(a) * r * 0.34);
          leaf.scale.set(1.28, 0.42, 0.68);
          leaf.rotation.set(0.18, -a, 0.36);
          leaf.castShadow = !ghost;
          group.add(leaf);
        }
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.34, 1), leafLight);
        crown.position.y = 0.96;
        crown.scale.y = 0.85;
        crown.castShadow = !ghost;
        group.add(crown);
        break;
      }

      case 'tree': {
        const r = Math.max(0.65, w / 2);
        const barkPbr = this.getBarkPBR('#684C38');
        const barkMat = ghost
          ? std('#6E503B', 0.9)
          : new THREE.MeshStandardMaterial({
              map: barkPbr.map,
              bumpMap: barkPbr.bumpMap,
              bumpScale: 0.04,
              roughness: 0.92,
            });
        // Subtle mulch ring & flared trunk root base
        if (!ghost) {
          const soil = new THREE.Mesh(
            new THREE.CylinderGeometry(r * 0.42, r * 0.46, 0.05, 16),
            std('#6B5A48', 0.95),
          );
          soil.position.y = 0.025;
          soil.receiveShadow = true;
          group.add(soil);
        }
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.26, 1.95, 12), barkMat);
        trunk.position.y = 0.97;
        trunk.castShadow = !ghost;
        trunk.receiveShadow = !ghost;
        group.add(trunk);

        // Reaching upper branches tucked into canopy
        if (!ghost) {
          for (let b = 0; b < 3; b++) {
            const ba = b * 2.1 + 0.4;
            const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.85, 8), barkMat);
            br.position.set(Math.cos(ba) * 0.24, 1.85, Math.sin(ba) * 0.24);
            br.rotation.z = -Math.cos(ba) * 0.55;
            br.rotation.x = Math.sin(ba) * 0.55;
            group.add(br);
          }
        }

        // Lush 3-tone multi-layered sunlit foliage clusters
        const leafDeep = std('#3E6B42', 0.86);
        const leafMid = std(item.color ?? '#548750', 0.82);
        const leafSun = std('#78A866', 0.78);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI * 2) / 6;
          const puff = new THREE.Mesh(
            new THREE.IcosahedronGeometry(r * (0.48 + (i % 2) * 0.08), 1),
            i % 3 === 0 ? leafDeep : leafMid,
          );
          puff.position.set(Math.cos(a) * r * 0.42, 2.22 + (i % 2) * 0.24, Math.sin(a) * r * 0.42);
          puff.scale.set(1.06, 0.78, 1.02);
          puff.rotation.set(i * 0.4, a, i * 0.2);
          puff.castShadow = !ghost;
          puff.receiveShadow = !ghost;
          group.add(puff);
        }
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3 + 0.5;
          const upper = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.46, 1), i === 0 ? leafSun : leafMid);
          upper.position.set(Math.cos(a) * r * 0.24, 2.72 + i * 0.06, Math.sin(a) * r * 0.24);
          upper.scale.y = 0.8;
          upper.castShadow = !ghost;
          group.add(upper);
        }
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.5, 1), leafSun);
        crown.position.y = 3.05;
        crown.scale.y = 0.74;
        crown.castShadow = !ghost;
        group.add(crown);

        if (!ghost && item.accent) {
          const fruitMat = std(item.accent, 0.35);
          for (let i = 0; i < 6; i++) {
            const a = i * 1.05 + 0.3;
            const fr = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), fruitMat);
            fr.position.set(Math.cos(a) * r * 0.74, 2.2 + (i % 2) * 0.28, Math.sin(a) * r * 0.74);
            group.add(fr);
          }
        }
        break;
      }

      case 'planter': {
        const box = new THREE.Mesh(new THREE.BoxGeometry(w, 0.48, h), std(item.color ?? '#8A6F55', 0.8));
        box.position.y = 0.24;
        box.castShadow = !ghost;
        group.add(box);
        const count = Math.max(2, Math.floor(w / 0.55));
        const leafMat = std(item.accent ?? '#4B7D55', 0.85);
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), leafMat);
          bush.position.set(-w / 2 + 0.3 + t * Math.max(0.1, w - 0.6), 0.62, 0);
          bush.castShadow = !ghost;
          group.add(bush);
        }
        break;
      }

      case 'bookshelf':
      case 'library_shelf':
      case 'library_wall_shelf': {
        // Architectural open-bay wooden library shelves with real recessed cubbies, varied book spines,
        // angled bookends, horizontal stacks, archive binders, brass classification plates & mini decor!
        const isDouble = item.kind === 'library_shelf';
        const isWall = item.kind === 'library_wall_shelf';
        const totalH = isWall ? 2.36 : isDouble ? 2.16 : 1.94;
        const woodHex = item.color ?? (isDouble ? '#7C5A3C' : isWall ? '#8B6542' : '#8F6A49');
        const wood = this.makeWoodMaterial(woodHex, ghost, 0.54);
        const darkWood = this.makeWoodMaterial(woodHex, ghost, 0.72);
        const sideT = isDouble ? 0.045 : 0.038;
        const shelfT = 0.03;
        const plinthH = isWall ? 0.07 : 0.09;
        const baseCabinetH = isWall ? 0.48 : 0;
        const crownH = isWall ? 0.085 : 0.065;
        const sw = Math.max(0.65, w);
        const sd = Math.max(isDouble ? 0.52 : 0.34, h);

        // Deterministic per-item seed so adjacent library shelves look naturally curated (zero flicker)
        let seed = 17;
        for (let ci = 0; ci < item.id.length; ci++) {
          seed = (seed * 31 + item.id.charCodeAt(ci)) | 0;
        }
        const rand = (k: number) => {
          const x = Math.sin(seed * 0.13 + k * 12.9898) * 43758.5453;
          return x - Math.floor(x);
        };

        const frameMetalHex = isDouble ? (item.accent ?? '#363E47') : '#383E46';
        const frameMetal = std(frameMetalHex, 0.36, 0.62);
        const brassMat = std('#C8A252', 0.28, 0.78);
        const backMat = isWall
          ? std(item.accent ?? '#E7DFD2', 0.84, 0.02)
          : darkWood;

        if (ghost) {
          // Crisp lightweight semi-transparent preview silhouette (shows front indicator on wall shelf!)
          const body = new THREE.Mesh(
            new RoundedBoxGeometry(sw, totalH, sd, 1, 0.015),
            wood,
          );
          body.position.y = totalH / 2;
          group.add(body);
          if (!isDouble) {
            const frontStrip = new THREE.Mesh(
              new THREE.BoxGeometry(sw * 0.86, 0.06, 0.03),
              new THREE.MeshBasicMaterial({ color: '#D97757', transparent: true, opacity: 0.85 }),
            );
            frontStrip.position.set(0, totalH * 0.55, sd / 2 + 0.016);
            group.add(frontStrip);
          }
          break;
        }

        // 1. Kick plinth
        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(sw - 0.02, plinthH, sd - 0.03),
          isDouble ? frameMetal : std('#2D241C', 0.78, 0.12),
        );
        plinth.position.y = plinthH / 2;
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        group.add(plinth);

        const bodyBotY = plinthH;
        const shelfStartY = bodyBotY + baseCabinetH;
        const bodyTopY = totalH - crownH;
        const openH = bodyTopY - shelfStartY;

        // 2. Lower enclosed archive cabinet for wall library bookcase (`library_wall_shelf`)
        if (isWall) {
          const cabBox = new THREE.Mesh(
            new THREE.BoxGeometry(sw, baseCabinetH, sd),
            wood,
          );
          cabBox.position.y = bodyBotY + baseCabinetH / 2;
          cabBox.castShadow = true;
          cabBox.receiveShadow = true;
          group.add(cabBox);
          // Slightly overhanging waist counter lip
          const lip = new THREE.Mesh(
            new RoundedBoxGeometry(sw + 0.03, 0.032, sd + 0.035, 1, 0.008),
            wood,
          );
          lip.position.set(0, shelfStartY, 0.012);
          lip.castShadow = true;
          lip.receiveShadow = true;
          group.add(lip);

          const doorCount = sw >= 2.6 ? 4 : sw >= 1.65 ? 3 : 2;
          const dw = (sw - 0.08) / doorCount;
          const seamMat = std('#3B2A1C', 0.82);
          for (let di = 0; di < doorCount; di++) {
            const dx = -sw / 2 + 0.04 + dw * (di + 0.5);
            const door = new THREE.Mesh(
              new RoundedBoxGeometry(dw - 0.024, baseCabinetH - 0.055, 0.018, 1, 0.004),
              wood,
            );
            door.position.set(dx, bodyBotY + baseCabinetH / 2 - 0.005, sd / 2 + 0.008);
            door.receiveShadow = true;
            const recess = new THREE.Mesh(
              new THREE.BoxGeometry(dw - 0.095, baseCabinetH - 0.13, 0.006),
              seamMat,
            );
            recess.position.set(dx, bodyBotY + baseCabinetH / 2 - 0.005, sd / 2 + 0.017);
            const knobSide = di % 2 === 0 ? 1 : -1;
            const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.022, 10), brassMat);
            knob.rotation.x = Math.PI / 2;
            knob.position.set(
              dx + knobSide * Math.max(0.04, dw / 2 - 0.065),
              bodyBotY + baseCabinetH * 0.62,
              sd / 2 + 0.026,
            );
            group.add(door, recess, knob);
          }
        }

        // 3. Open-bay structural uprights (outer sides + center vertical dividers)
        const bays = sw >= 3.2 ? 3 : sw >= 1.75 ? 2 : 1;
        const innerW = sw - sideT * 2;
        const divT = 0.028;
        const bayW = (innerW - divT * (bays - 1)) / bays;

        for (const sx of [-1, 1]) {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(sideT, openH, sd), wood);
          panel.position.set(sx * (sw / 2 - sideT / 2), shelfStartY + openH / 2, 0);
          panel.castShadow = true;
          panel.receiveShadow = true;
          group.add(panel);
          if (isDouble) {
            // Slim powder-coated steel edge columns framing both sides of the double-sided library stack
            for (const sz of [-1, 1]) {
              const post = new THREE.Mesh(
                new THREE.BoxGeometry(0.034, totalH - plinthH, 0.034),
                frameMetal,
              );
              post.position.set(
                sx * (sw / 2 - 0.008),
                plinthH + (totalH - plinthH) / 2,
                sz * (sd / 2 - 0.012),
              );
              post.castShadow = true;
              group.add(post);
            }
          }
        }
        for (let bi = 1; bi < bays; bi++) {
          const divX = -innerW / 2 + bi * bayW + (bi - 0.5) * divT;
          const div = new THREE.Mesh(new THREE.BoxGeometry(divT, openH, sd - 0.016), wood);
          div.position.set(divX, shelfStartY + openH / 2, 0);
          div.castShadow = true;
          div.receiveShadow = true;
          group.add(div);
        }

        // 4. Center spine divider (double-sided) OR rear panel (wall / single bookshelf)
        const spineT = 0.022;
        const spine = new THREE.Mesh(new THREE.BoxGeometry(innerW + 0.01, openH, spineT), backMat);
        spine.position.set(
          0,
          shelfStartY + openH / 2,
          isDouble ? 0 : -sd / 2 + spineT / 2 + 0.004,
        );
        spine.receiveShadow = true;
        group.add(spine);

        // 5. Horizontal shelves
        const rows = isDouble ? 5 : 4;
        const rowH = openH / rows;
        for (let r = 0; r <= rows; r++) {
          const sy = shelfStartY + r * rowH;
          if (r === 0 && isWall) continue;
          const board = new THREE.Mesh(
            new THREE.BoxGeometry(innerW + 0.008, shelfT, sd - (isDouble ? 0.01 : 0.014)),
            wood,
          );
          board.position.set(0, sy + (r === rows ? -shelfT / 2 : shelfT / 2), 0);
          board.castShadow = true;
          board.receiveShadow = true;
          group.add(board);
        }

        // 6. Molded architectural crown cornice + brass library section plates!
        const crownBase = new THREE.Mesh(
          new THREE.BoxGeometry(sw + 0.024, crownH * 0.62, sd + 0.026),
          isDouble ? frameMetal : wood,
        );
        crownBase.position.y = bodyTopY + crownH * 0.31;
        crownBase.castShadow = true;
        crownBase.receiveShadow = true;
        const crownCap = new THREE.Mesh(
          new RoundedBoxGeometry(sw + 0.075, crownH * 0.45, sd + 0.07, 1, 0.008),
          wood,
        );
        crownCap.position.y = totalH - crownH * 0.22;
        crownCap.castShadow = true;
        crownCap.receiveShadow = true;
        group.add(crownBase, crownCap);

        if (isDouble || isWall) {
          const labelSides = isDouble ? [-1, 1] : [1];
          const labelCardMat = std('#F5EFE4', 0.85);
          for (let bi = 0; bi < bays; bi++) {
            const bayCx = -innerW / 2 + bi * (bayW + divT) + bayW / 2;
            for (const ls of labelSides) {
              const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.034, 0.008), brassMat);
              plate.position.set(bayCx, bodyTopY + crownH * 0.31, ls * (sd / 2 + 0.015));
              const card = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.022, 0.004), labelCardMat);
              card.position.set(bayCx, bodyTopY + crownH * 0.31, ls * (sd / 2 + 0.019));
              group.add(plate, card);
            }
          }
        }

        // 7. Rich curated books, gilded spine bands, leaned volumes, bookends, stacks, binders & mini plant
        const bookPalette = [
          '#8E3B36', '#2C4E6C', '#3E6B52', '#C4923A', '#E7DCC8',
          '#6B4C3B', '#4A5560', '#336B7A', '#6A4D73', '#B85A3A',
          '#3B5978', '#5B7052', '#D8C7A8', '#7A2E3A',
        ];
        const bookMats = bookPalette.map((hex) => std(hex, 0.74, 0.04));
        const pageMat = std('#F0E8D8', 0.92);
        const goldBandMat = std('#DFC27A', 0.38, 0.65);
        const binderMatA = std('#2E4A62', 0.58, 0.08);
        const binderMatB = std('#6E3530', 0.58, 0.08);
        const potMat = std('#C27452', 0.76);
        const leafMat = std('#44744C', 0.72);
        const faces = isDouble ? [-1, 1] : [1];
        const slotDepth = isDouble ? (sd - spineT) / 2 - 0.022 : sd - spineT - 0.032;

        let rk = 1;
        for (const fSign of faces) {
          const zBack = isDouble
            ? fSign * (spineT / 2 + 0.004)
            : -sd / 2 + spineT + 0.008;
          for (let r = 0; r < rows; r++) {
            const floorY = shelfStartY + r * rowH + (r === 0 && isWall ? 0.016 : shelfT);
            const clearH = Math.max(0.22, rowH - shelfT - 0.025);
            for (let bi = 0; bi < bays; bi++) {
              const bayLeft = -innerW / 2 + bi * (bayW + divT) + 0.024;
              const bayRight = bayLeft + bayW - 0.048;
              const mode = Math.floor(rand(rk++) * 10);

              // Leave occasional curated breathing space, horizontal stack, binders, or tiny plant
              let curX = bayLeft;
              const fillLimit = mode === 0 ? bayRight - 0.22 : mode === 1 ? bayRight - 0.26 : bayRight;
              let idxInBay = 0;
              while (curX + 0.042 < fillLimit) {
                // Magazine / archive file box cluster on bottom or lower shelf
                if (r === 0 && idxInBay < 3 && (bi + (fSign > 0 ? 0 : 1)) % 2 === 0 && curX + 0.085 < fillLimit) {
                  const boxW = 0.072;
                  const boxH = Math.min(clearH * 0.88, 0.31);
                  const boxD = Math.min(slotDepth * 0.92, 0.22);
                  const mBox = new THREE.Mesh(
                    new THREE.BoxGeometry(boxW, boxH, boxD),
                    idxInBay % 2 === 0 ? binderMatA : binderMatB,
                  );
                  mBox.position.set(curX + boxW / 2, floorY + boxH / 2, zBack + fSign * (boxD / 2 + 0.006));
                  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.005, 8), brassMat);
                  ring.rotation.x = Math.PI / 2;
                  ring.position.set(
                    curX + boxW / 2,
                    floorY + boxH * 0.26,
                    zBack + fSign * (boxD + 0.008),
                  );
                  const tag = new THREE.Mesh(new THREE.BoxGeometry(boxW * 0.56, 0.055, 0.004), pageMat);
                  tag.position.set(
                    curX + boxW / 2,
                    floorY + boxH * 0.68,
                    zBack + fSign * (boxD + 0.008),
                  );
                  group.add(mBox, ring, tag);
                  curX += boxW + 0.01;
                  idxInBay++;
                  continue;
                }

                // Short horizontal stack of 3-4 books every few bays for realism
                if (mode === 2 && idxInBay === 4 && curX + 0.2 < fillLimit) {
                  const stackW = 0.18;
                  const stackD = Math.min(slotDepth * 0.84, 0.16);
                  let sy = floorY;
                  for (let sk = 0; sk < 3; sk++) {
                    const sth = 0.026 + rand(rk++) * 0.012;
                    const sm = bookMats[Math.floor(rand(rk++) * bookMats.length)];
                    const sb = new THREE.Mesh(new THREE.BoxGeometry(stackW - sk * 0.014, sth, stackD), sm);
                    sb.position.set(curX + stackW / 2, sy + sth / 2, zBack + fSign * (stackD / 2 + 0.01));
                    sb.rotation.y = (rand(rk++) - 0.5) * 0.08;
                    group.add(sb);
                    sy += sth + 0.001;
                  }
                  curX += stackW + 0.025;
                  idxInBay++;
                  continue;
                }

                // Regular vertical book volume
                const bw = 0.026 + rand(rk++) * 0.026;
                if (curX + bw > fillLimit) break;
                const bh = Math.min(clearH * 0.9, Math.max(0.16, clearH * (0.58 + rand(rk++) * 0.3)));
                const bd = Math.min(slotDepth * 0.9, Math.max(0.11, slotDepth * (0.68 + rand(rk++) * 0.22)));
                const matIdx = Math.floor(rand(rk++) * bookMats.length);
                const book = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bookMats[matIdx]);
                const zOff = zBack + fSign * (bd / 2 + 0.008 + rand(rk++) * Math.max(0, slotDepth - bd - 0.012) * 0.35);
                const shouldLean = curX + bw + 0.065 >= fillLimit && (mode === 0 || mode === 1) && bh < clearH * 0.82;
                book.position.set(curX + bw / 2 + (shouldLean ? 0.022 : 0), floorY + bh / 2, zOff);
                if (shouldLean) book.rotation.z = -0.22;
                group.add(book);

                // Subtle gilded spine rib on ~35% of books
                if (!shouldLean && bw >= 0.032 && rand(rk++) < 0.36) {
                  const stripe = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.78, 0.012, 0.003), goldBandMat);
                  stripe.position.set(
                    curX + bw / 2,
                    floorY + bh * 0.78,
                    zOff + fSign * (bd / 2 + 0.0015),
                  );
                  group.add(stripe);
                }

                curX += bw + 0.004 + (rand(rk++) < 0.08 ? 0.018 : 0);
                idxInBay++;
              }

              // Bookend & tiny potted accent in open gap of `mode === 0` or `mode === 1`
              if ((mode === 0 || mode === 1) && bayRight - curX >= 0.14) {
                const beX = curX + 0.022;
                const be = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.13, 0.11), frameMetal);
                be.position.set(beX, floorY + 0.065, zBack + fSign * Math.min(slotDepth * 0.5, 0.09));
                group.add(be);

                if (mode === 1 && r >= rows - 2 && bayRight - curX >= 0.18) {
                  const px = bayRight - 0.085;
                  const pz = zBack + fSign * Math.min(slotDepth * 0.55, 0.095);
                  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.036, 0.085, 10), potMat);
                  pot.position.set(px, floorY + 0.0425, pz);
                  const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.065, 0), leafMat);
                  foliage.position.set(px, floorY + 0.12, pz);
                  foliage.scale.set(1.05, 0.85, 1.05);
                  group.add(pot, foliage);
                }
              }
            }
          }
        }
        break;
      }

      case 'counter': {
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, 0.96, h), std(item.color ?? '#7D5A44', 0.68));
        body.position.y = 0.48;
        body.castShadow = !ghost;
        body.receiveShadow = !ghost;
        group.add(body);

        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.08, 0.08, h + 0.08),
          std(item.accent ?? '#EFE6D9', 0.28, 0.05),
        );
        slab.position.y = 0.99;
        slab.castShadow = !ghost;
        group.add(slab);

        if (!ghost) {
          // Chrome espresso machine & glass pastry box
          const esp = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.48, 0.78), std('#2E2B28', 0.28, 0.65));
          esp.position.set(-0.08, 1.27, -h * 0.26);
          esp.castShadow = true;
          group.add(esp);
          const chrome = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.38, 0.68), std('#D4CFC7', 0.16, 0.85));
          chrome.position.set(0.24, 1.22, -h * 0.26);
          group.add(chrome);
          const pastry = new THREE.Mesh(
            new THREE.BoxGeometry(0.58, 0.38, 0.92),
            new THREE.MeshStandardMaterial({ color: '#CBE4EB', transparent: true, opacity: 0.42, roughness: 0.1 }),
          );
          pastry.position.set(0, 1.22, h * 0.25);
          group.add(pastry);
        }
        break;
      }

      case 'wall_speaker': {
        // Wall-mounted school/courtyard PA loudspeaker anchored FLUSH to local -h/2 (wall face),
        // with U-bracket, downward acoustic tilt (~15°), perforated grille bars, woofer, tweeter & active LED.
        const cabCol = item.color ?? '#252930';
        const ledHex = item.accent ?? '#10B981';
        const cabMat = std(cabCol, 0.44, 0.18);
        const steelMat = std('#1A1D22', 0.34, 0.72);
        const screwMat = std('#8E96A0', 0.28, 0.82);
        const grilleMat = std('#101318', 0.68, 0.48);
        const slatMat = std('#1B2028', 0.55, 0.52);
        const coneMat = std('#2A303A', 0.46, 0.14);
        const rimMat = std('#555E6C', 0.28, 0.65);

        const cw = Math.max(0.28, Math.min(0.46, w * 0.88));
        const ch = typeof item.heightM === 'number' && Number.isFinite(item.heightM)
          ? Math.max(0.32, Math.min(0.75, item.heightM))
          : 0.44;
        const cd = Math.max(0.18, Math.min(0.28, h * 0.92));
        const wallZ = -h * 0.5;
        const mountY =
          typeof item.mountY === 'number' && Number.isFinite(item.mountY)
            ? item.mountY
            : 2.32;
        const centerY = mountY + ch * 0.5;

        // Flush steel wall mounting plate + 4 corner bolts
        const plateW = cw * 0.54;
        const plateH = ch * 0.48;
        const plateT = 0.014;
        const plate = new THREE.Mesh(
          new RoundedBoxGeometry(plateW, plateH, plateT, 1, 0.004),
          steelMat,
        );
        plate.position.set(0, centerY, wallZ + plateT * 0.5 + 0.002);
        plate.castShadow = !ghost;
        group.add(plate);

        for (const sx of [-1, 1] as const) {
          for (const sy of [-1, 1] as const) {
            const bolt = new THREE.Mesh(
              new THREE.CylinderGeometry(0.007, 0.007, 0.008, 8),
              screwMat,
            );
            bolt.rotation.x = Math.PI / 2;
            bolt.position.set(
              sx * (plateW * 0.36),
              centerY + sy * (plateH * 0.34),
              wallZ + plateT + 0.004,
            );
            group.add(bolt);
          }
        }

        // Articulated steel U-bracket arm gripping top & bottom of the cabinet
        const pivotZ = wallZ + plateT + cd * 0.56 + 0.04;
        const neck = new THREE.Mesh(
          new THREE.BoxGeometry(0.048, 0.052, 0.055),
          steelMat,
        );
        neck.position.set(0, centerY, wallZ + plateT + 0.028);
        group.add(neck);

        const uBack = new THREE.Mesh(
          new THREE.BoxGeometry(cw + 0.036, 0.026, 0.016),
          steelMat,
        );
        uBack.position.set(0, centerY, wallZ + plateT + 0.052);
        group.add(uBack);

        const armLen = Math.max(0.08, pivotZ - (wallZ + plateT + 0.052) + 0.025);
        for (const sx of [-1, 1] as const) {
          const arm = new THREE.Mesh(
            new THREE.BoxGeometry(0.014, 0.026, armLen),
            steelMat,
          );
          arm.position.set(
            sx * (cw * 0.5 + 0.012),
            centerY,
            wallZ + plateT + 0.052 + armLen * 0.5,
          );
          group.add(arm);

          const knob = new THREE.Mesh(
            new THREE.CylinderGeometry(0.017, 0.017, 0.016, 10),
            screwMat,
          );
          knob.rotation.z = Math.PI / 2;
          knob.position.set(sx * (cw * 0.5 + 0.024), centerY, pivotZ);
          group.add(knob);
        }

        // Speaker enclosure tilted downward ~15° toward students / courtyard
        const tiltGroup = new THREE.Group();
        tiltGroup.position.set(0, centerY, pivotZ);
        tiltGroup.rotation.x = 0.26;
        group.add(tiltGroup);

        const cab = new THREE.Mesh(
          new RoundedBoxGeometry(cw, ch, cd, 2, 0.022),
          cabMat,
        );
        cab.castShadow = !ghost;
        cab.receiveShadow = !ghost;
        tiltGroup.add(cab);

        // Subtle rear tapered collar (authentic trapezoidal wall-mount speaker silhouette)
        const rearCap = new THREE.Mesh(
          new RoundedBoxGeometry(cw * 0.78, ch * 0.86, 0.024, 1, 0.012),
          std('#16191F', 0.55, 0.25),
        );
        rearCap.position.set(0, 0, -cd * 0.5 - 0.006);
        tiltGroup.add(rearCap);

        // Recessed front baffle + metal grille trim
        const frontZ = cd * 0.5;
        const baffle = new THREE.Mesh(
          new RoundedBoxGeometry(cw * 0.88, ch * 0.9, 0.018, 1, 0.012),
          grilleMat,
        );
        baffle.position.set(0, 0, frontZ - 0.002);
        tiltGroup.add(baffle);

        // Animated mid-bass woofer driver cone
        const wRad = Math.min(cw, ch) * 0.34;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(wRad, 0.01, 10, 20),
          rimMat,
        );
        ring.position.set(0, -ch * 0.13, frontZ + 0.009);
        tiltGroup.add(ring);

        const woofer = new THREE.Mesh(
          new THREE.CylinderGeometry(wRad * 0.48, wRad * 0.9, 0.022, 18),
          coneMat,
        );
        woofer.rotation.x = Math.PI / 2;
        woofer.position.set(0, -ch * 0.13, frontZ + 0.007);
        const dustCap = new THREE.Mesh(
          new THREE.SphereGeometry(wRad * 0.28, 10, 8),
          std('#14171D', 0.26, 0.35),
        );
        dustCap.scale.set(1, 0.45, 1);
        dustCap.position.y = 0.009;
        woofer.add(dustCap);
        tiltGroup.add(woofer);

        // Upper dome tweeter + waveguide plate
        const twPlate = new THREE.Mesh(
          new RoundedBoxGeometry(cw * 0.5, ch * 0.17, 0.014, 1, 0.008),
          std('#1D222B', 0.36, 0.45),
        );
        twPlate.position.set(0, ch * 0.24, frontZ + 0.007);
        const twDome = new THREE.Mesh(
          new THREE.SphereGeometry(wRad * 0.28, 12, 8),
          std('#464E5C', 0.22, 0.72),
        );
        twDome.scale.set(1, 1, 0.48);
        twDome.position.set(0, ch * 0.24, frontZ + 0.014);
        tiltGroup.add(twPlate, twDome);

        // Fine acoustic horizontal mesh guard ribs across the front face
        for (let r = -3; r <= 3; r++) {
          const rib = new THREE.Mesh(
            new THREE.BoxGeometry(cw * 0.84, 0.0045, 0.004),
            slatMat,
          );
          rib.position.set(0, r * (ch * 0.11), frontZ + 0.019);
          tiltGroup.add(rib);
        }

        // Bottom bass-reflex vent slot
        const vent = new THREE.Mesh(
          new THREE.BoxGeometry(cw * 0.42, 0.018, 0.012),
          std('#050608', 0.92),
        );
        vent.position.set(0, -ch * 0.39, frontZ + 0.007);
        tiltGroup.add(vent);

        // Small silver badge + active green broadcast LED bar
        const ledMat = new THREE.MeshStandardMaterial({
          color: '#334155',
          emissive: ledHex,
          emissiveIntensity: ghost ? 0 : 0.22,
          roughness: 0.2,
          transparent: ghost,
          opacity: ghost ? 0.65 : 1,
        });
        const led = new THREE.Mesh(
          new THREE.BoxGeometry(cw * 0.24, 0.014, 0.012),
          ledMat,
        );
        led.position.set(0, ch * 0.39, frontZ + 0.013);
        tiltGroup.add(led);

        if (!ghost) {
          this.speakerRigs.push({ woofer, ledMat, accentColor: ledHex });
        }
        break;
      }

      case 'pa_speaker': {
        // Active PA loudspeaker on folding steel tripod stand (+Z faces audience)
        const cabCol = item.color ?? '#1E2126';
        const ledHex = item.accent ?? '#10B981';
        const cabMat = std(cabCol, 0.52, 0.22);
        const steelMat = std('#15171B', 0.36, 0.72);
        const grilleMat = std('#0D1014', 0.72, 0.45);
        const coneMat = std('#262B33', 0.48, 0.12);
        const rimMat = std('#4A5260', 0.3, 0.65);

        // Sturdy 3-leg folding steel tripod stand
        const poleH = 0.94;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, poleH, 12), steelMat);
        pole.position.y = poleH * 0.5 + 0.08;
        pole.castShadow = !ghost;
        group.add(pole);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.08, 12), std('#2C313A', 0.45));
        collar.position.y = 0.38;
        group.add(collar);

        for (let i = 0; i < 3; i++) {
          const ang = (i * Math.PI * 2) / 3 + Math.PI / 6;
          const footR = 0.28;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.012, 0.48, 8), steelMat);
          leg.position.set(Math.cos(ang) * footR * 0.52, 0.2, Math.sin(ang) * footR * 0.52);
          leg.rotation.order = 'YXZ';
          leg.rotation.y = -ang + Math.PI / 2;
          leg.rotation.x = 0.68;
          leg.castShadow = !ghost;
          group.add(leg);

          const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.025, 8), grilleMat);
          foot.position.set(Math.cos(ang) * footR, 0.0125, Math.sin(ang) * footR);
          group.add(foot);
        }

        // Sculpted PA speaker cabinet mounted on top of tripod pole
        const cw = Math.max(0.42, Math.min(0.68, w * 0.85));
        const ch = 0.68;
        const cd = Math.max(0.32, Math.min(0.5, h * 0.82));
        const cabY = poleH + ch * 0.5 + 0.02;

        const cab = new THREE.Mesh(new RoundedBoxGeometry(cw, ch, cd, 2, 0.032), cabMat);
        cab.position.set(0, cabY, 0);
        cab.castShadow = !ghost;
        cab.receiveShadow = !ghost;
        group.add(cab);

        // Recessed front baffle + acoustic metal grille backing
        const baffle = new THREE.Mesh(
          new RoundedBoxGeometry(cw * 0.88, ch * 0.88, 0.025, 1, 0.015),
          grilleMat,
        );
        baffle.position.set(0, cabY, cd * 0.5 - 0.002);
        group.add(baffle);

        // Lower 12-inch woofer surround ring + animated driver cone
        const wRad = Math.min(cw, ch) * 0.34;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(wRad, 0.014, 10, 22), rimMat);
        ring.position.set(0, cabY - ch * 0.13, cd * 0.5 + 0.014);
        group.add(ring);

        const woofer = new THREE.Mesh(new THREE.CylinderGeometry(wRad * 0.52, wRad * 0.92, 0.03, 20), coneMat);
        woofer.rotation.x = Math.PI / 2;
        woofer.position.set(0, cabY - ch * 0.13, cd * 0.5 + 0.012);
        const dustCap = new THREE.Mesh(new THREE.SphereGeometry(wRad * 0.28, 12, 8), std('#14171D', 0.28, 0.35));
        dustCap.scale.set(1, 0.45, 1);
        dustCap.position.y = 0.012;
        woofer.add(dustCap);
        group.add(woofer);

        // Upper compression tweeter horn
        const horn = new THREE.Mesh(
          new RoundedBoxGeometry(cw * 0.56, ch * 0.19, 0.026, 1, 0.012),
          std('#1A1E25', 0.35, 0.45),
        );
        horn.position.set(0, cabY + ch * 0.24, cd * 0.5 + 0.011);
        const hornThroat = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.26, ch * 0.075, 0.016), std('#090B0E', 0.8));
        hornThroat.position.set(0, cabY + ch * 0.24, cd * 0.5 + 0.022);
        group.add(horn, hornThroat);

        // Dual bass-reflex ports along bottom front edge
        for (const sx of [-1, 1] as const) {
          const port = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.2, 0.028, 0.018), std('#050608', 0.9));
          port.position.set(sx * cw * 0.22, cabY - ch * 0.39, cd * 0.5 + 0.01);
          group.add(port);
        }

        // Side molded carry handles
        for (const sx of [-1, 1] as const) {
          const hdl = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.13, 0.07, 1, 0.008), steelMat);
          hdl.position.set(sx * (cw * 0.5 + 0.004), cabY + 0.02, 0);
          group.add(hdl);
        }

        // Power / live-broadcast status LED bar (lights up bright emerald when laptop plays!)
        const ledMat = new THREE.MeshStandardMaterial({
          color: '#334155',
          emissive: ledHex,
          emissiveIntensity: ghost ? 0 : 0.22,
          roughness: 0.2,
          transparent: ghost,
          opacity: ghost ? 0.65 : 1,
        });
        const led = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.22, 0.018, 0.016), ledMat);
        led.position.set(0, cabY + ch * 0.39, cd * 0.5 + 0.014);
        group.add(led);

        if (!ghost) {
          this.speakerRigs.push({ woofer, ledMat, accentColor: ledHex });
        }
        break;
      }

      case 'media_laptop': {
        // Interactive Media / DJ Laptop on a sleek adjustable steel stand (also sits flush on standard ~0.78m desks!)
        // +Z faces the operator/viewer so live screen faces outward clearly.
        const bodyCol = item.color ?? '#CBD2D9';
        const kbCol = item.accent ?? '#1F242C';
        const aluMat = std(bodyCol, 0.24, 0.78);
        const darkMat = std(kbCol, 0.5, 0.2);
        const standMat = std('#1E2229', 0.38, 0.72);
        const deskY =
          typeof item.mountY === 'number' && Number.isFinite(item.mountY) && item.mountY > 0.1
            ? Math.min(2.0, item.mountY)
            : 0.79;

        // Slim weighted floor stand (fits inside courtyard/stage freely OR nests neatly under a desk!)
        const footBase = new THREE.Mesh(
          new RoundedBoxGeometry(0.36, 0.024, 0.3, 1, 0.008),
          standMat,
        );
        footBase.position.set(0, 0.012, 0);
        footBase.castShadow = !ghost;
        footBase.receiveShadow = !ghost;
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.02, 0.024, Math.max(0.2, deskY - 0.03), 12),
          standMat,
        );
        post.position.set(0, (deskY - 0.02) * 0.5 + 0.01, -0.02);
        post.castShadow = !ghost;
        const tray = new THREE.Mesh(
          new RoundedBoxGeometry(0.58, 0.022, 0.4, 1, 0.007),
          std('#252B34', 0.44, 0.52),
        );
        tray.position.set(0, deskY - 0.012, 0);
        tray.castShadow = !ghost;
        tray.receiveShadow = !ghost;
        group.add(footBase, post, tray);

        // Laptop chassis (generously scaled 17" pro workstation so screen is crisp & easy to tap in 3D!)
        const lapW = Math.max(0.52, Math.min(0.76, w * 0.78));
        const lapD = Math.max(0.34, Math.min(0.48, h * 0.74));
        const baseMesh = new THREE.Mesh(
          new RoundedBoxGeometry(lapW, 0.022, lapD, 1, 0.006),
          aluMat,
        );
        baseMesh.position.set(0, deskY + 0.011, 0.02);
        baseMesh.castShadow = !ghost;
        group.add(baseMesh);

        // Backlit island keyboard recess + glass trackpad + front glow strip
        const kbMesh = new THREE.Mesh(
          new THREE.BoxGeometry(lapW * 0.84, 0.006, lapD * 0.46),
          darkMat,
        );
        kbMesh.position.set(0, deskY + 0.023, -lapD * 0.06);
        const padMesh = new THREE.Mesh(
          new THREE.BoxGeometry(lapW * 0.34, 0.004, lapD * 0.24),
          std('#8D96A0', 0.22, 0.55),
        );
        padMesh.position.set(0, deskY + 0.0225, lapD * 0.3);
        const keyGlow = new THREE.Mesh(
          new THREE.BoxGeometry(lapW * 0.8, 0.003, lapD * 0.04),
          new THREE.MeshStandardMaterial({
            color: '#38BDF8',
            emissive: '#0EA5E9',
            emissiveIntensity: ghost ? 0 : 0.7,
            roughness: 0.2,
          }),
        );
        keyGlow.position.set(0, deskY + 0.025, -lapD * 0.31);
        group.add(kbMesh, padMesh, keyGlow);

        // Hinged 16:9 display lid tilted ~105° open toward operator (+Z)
        const lidH = (lapW * 0.94) * (9 / 16) + 0.04;
        const lidPivot = new THREE.Group();
        lidPivot.position.set(0, deskY + 0.022, -lapD * 0.45 + 0.02);
        lidPivot.rotation.x = -0.22; // gently tilted back for natural reading angle

        const hinge = new THREE.Mesh(
          new THREE.CylinderGeometry(0.011, 0.011, lapW * 0.72, 10),
          darkMat,
        );
        hinge.rotation.z = Math.PI / 2;
        lidPivot.add(hinge);

        const lidShell = new THREE.Mesh(
          new RoundedBoxGeometry(lapW, lidH, 0.016, 1, 0.005),
          aluMat,
        );
        lidShell.position.set(0, lidH * 0.5, 0);
        lidShell.castShadow = !ghost;
        lidPivot.add(lidShell);

        // Subtle glowing emblem on back of aluminum lid (-Z)
        const logoGlow = new THREE.Mesh(
          new THREE.CircleGeometry(0.032, 16),
          new THREE.MeshStandardMaterial({
            color: '#E2E8F0',
            emissive: '#38BDF8',
            emissiveIntensity: ghost ? 0 : 0.5,
            roughness: 0.15,
          }),
        );
        logoGlow.rotation.y = Math.PI;
        logoGlow.position.set(0, lidH * 0.52, -0.009);
        lidPivot.add(logoGlow);

        // Dark slim bezel around front screen (+Z)
        const bezel = new THREE.Mesh(
          new THREE.PlaneGeometry(lapW * 0.96, lidH * 0.94),
          std('#0D1117', 0.2, 0.15),
        );
        bezel.position.set(0, lidH * 0.5, 0.0086);
        lidPivot.add(bezel);

        // Live interactive 16:9 screen plane wired into `registerBoardScreen`!
        const scrW = lapW * 0.9;
        const scrH = scrW * (9 / 16);
        const scrMat = new THREE.MeshStandardMaterial({
          color: '#0F172A',
          emissive: '#0EA5E9',
          emissiveIntensity: ghost ? 0 : 0.32,
          roughness: 0.12,
          metalness: 0.05,
          transparent: ghost,
          opacity: ghost ? 0.65 : 1,
        });
        const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), scrMat);
        frontFace.position.set(0, lidH * 0.51, 0.0096);
        lidPivot.add(frontFace);
        group.add(lidPivot);

        if (!ghost && item.id) {
          this.registerBoardScreen(item, frontFace, scrW, scrH, scrMat);
        }
        break;
      }

      case 'vinyl': {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.82, h), std(item.color ?? '#5E4332', 0.58));
        cab.position.y = 0.41;
        cab.castShadow = !ghost;
        group.add(cab);

        const platter = new THREE.Group();
        platter.position.set(-w * 0.14, 0.85, 0);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.025, 24), std('#1C1917', 0.25, 0.2));
        platter.add(disc);
        const label = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.032, 16), std('#D97757', 0.5));
        platter.add(label);
        const notch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.034, 0.03), std('#E8DAC4', 0.5));
        notch.position.x = 0.16;
        platter.add(notch);
        group.add(platter);
        if (!ghost) this.vinylDiscs.push(platter);

        const spk = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, h * 0.72), std('#C8B69E', 0.85));
        spk.position.set(w * 0.32, 0.96, 0);
        group.add(spk);
        break;
      }

      case 'fountain': {
        const r = Math.max(0.65, w / 2);
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, 0.36, 28), std('#E5DDD0', 0.72));
        basin.position.y = 0.18;
        basin.castShadow = !ghost;
        basin.receiveShadow = !ghost;
        group.add(basin);

        const water = new THREE.Mesh(
          new THREE.CylinderGeometry(r - 0.14, r - 0.14, 0.38, 28),
          new THREE.MeshStandardMaterial({
            color: '#6BB8BF',
            roughness: 0.12,
            metalness: 0.16,
            transparent: ghost,
            opacity: ghost ? 0.55 : 0.92,
          }),
        );
        water.position.y = 0.19;
        group.add(water);

        const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.62, 16), std('#EFE9DE', 0.65));
        spout.position.y = 0.36;
        group.add(spout);

        if (!ghost) {
          const ripples: THREE.Mesh[] = [];
          for (let i = 0; i < 2; i++) {
            const rp = new THREE.Mesh(
              new THREE.RingGeometry(0.86, 1, 28),
              new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
            );
            rp.rotation.x = -Math.PI / 2;
            rp.position.y = 0.4;
            rp.userData.maxR = r - 0.2;
            group.add(rp);
            ripples.push(rp);
          }
          const drops: THREE.Mesh[] = [];
          const dMat = new THREE.MeshBasicMaterial({ color: '#DCF6F8', transparent: true, opacity: 0.8 });
          for (let i = 0; i < 6; i++) {
            const d = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), dMat);
            d.position.y = 0.72;
            group.add(d);
            drops.push(d);
          }
          this.fountains.push({ ripples, drops, baseY: 0.68 });
        }
        break;
      }

      case 'pride_car': {
        // High-detail, lightweight Saipa Pride 131 SE sedan (+X = front, +Y = up, -Z = left/driver)
        const pride = buildPride131Model({
          lengthM: Math.max(3.1, w),
          widthM: Math.max(1.38, h),
          color: item.color ?? '#F4F6F9',
          accent: item.accent ?? '#1F2328',
          mood: this.currentMood,
          ghost,
          castShadow: !ghost,
        });
        while (pride.group.children.length > 0) {
          group.add(pride.group.children[0]);
        }
        if (!ghost) {
          this.carRigMap.set(item.id, {
            id: item.id,
            root: group,
            bodyGroup: pride.bodyGroup,
            frontSteerPivots: pride.frontSteerPivots,
            wheelSpinGroups: pride.wheelSpinGroups,
            steeringWheelPivot: pride.steeringWheelPivot,
            brakeLightMat: pride.brakeLightMat,
            reverseLightMat: pride.reverseLightMat,
            rearAxleX: pride.rearAxleX,
            halfTrackZ: pride.halfTrackZ,
            wheelRadius: pride.wheelRadius,
            baseY: 0,
            glassMat: pride.glassMat,
            rearGlassMat: pride.rearGlassMat,
            baseGlassOpacity: pride.glassMat?.opacity,
            baseRearGlassOpacity: pride.rearGlassMat?.opacity,
            headlightMats: pride.headlightMats,
            baseHeadlightEmissive: pride.headlightMats?.map((m) => m.emissiveIntensity),
            driverHeadrest: pride.driverHeadrest,
            driverEyeLocal: pride.driverEyeLocal,
            hoodCamLocal: pride.hoodCamLocal,
          });
        }
        break;
      }

      case 'peugeot_pars':
      case 'samand':
      case 'tiba2':
      case 'l90': {
        // Distinct Iranian vehicle 3D models (+X = front, +Y = up, -Z = left/driver, wheels grounded at y=0)
        const car = buildIranCarModel(item.kind, {
          lengthM: Math.max(3.1, w),
          widthM: Math.max(1.42, h),
          color: item.color,
          accent: item.accent,
          mood: this.currentMood,
          ghost,
          castShadow: !ghost,
        });
        while (car.group.children.length > 0) {
          group.add(car.group.children[0]);
        }
        if (!ghost) {
          this.carRigMap.set(item.id, {
            id: item.id,
            root: group,
            bodyGroup: car.bodyGroup,
            frontSteerPivots: car.frontSteerPivots,
            wheelSpinGroups: car.wheelSpinGroups,
            steeringWheelPivot: car.steeringWheelPivot,
            brakeLightMat: car.brakeLightMat,
            reverseLightMat: car.reverseLightMat,
            rearAxleX: car.rearAxleX,
            halfTrackZ: car.halfTrackZ,
            wheelRadius: car.wheelRadius,
            baseY: 0,
            glassMat: car.glassMat,
            rearGlassMat: car.rearGlassMat,
            baseGlassOpacity: car.glassMat?.opacity,
            baseRearGlassOpacity: car.rearGlassMat?.opacity,
            headlightMats: car.headlightMats,
            baseHeadlightEmissive: car.headlightMats?.map((m) => m.emissiveIntensity),
            driverHeadrest: car.driverHeadrest,
            driverEyeLocal: car.driverEyeLocal,
            hoodCamLocal: car.hoodCamLocal,
          });
        }
        break;
      }

      case 'firepit': {
        const r = Math.max(0.5, w / 2);
        const stoneMat = std('#8A8177', 0.92);
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI * 2) / 10;
          const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stoneMat);
          st.position.set(Math.cos(a) * (r - 0.16), 0.16, Math.sin(a) * (r - 0.16));
          st.scale.y = 0.78;
          st.castShadow = !ghost;
          group.add(st);
        }
        const ash = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.22, r - 0.22, 0.12, 18), std('#2A221D', 0.95));
        ash.position.y = 0.06;
        group.add(ash);

        const logMat = std('#4F3624', 0.9);
        for (let i = 0; i < 3; i++) {
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, r * 1.1, 7), logMat);
          log.position.y = 0.16;
          log.rotation.z = Math.PI / 2.2;
          log.rotation.y = (i * Math.PI) / 3;
          group.add(log);
        }

        if (!ghost) {
          const flames: THREE.Mesh[] = [];
          const outerF = new THREE.Mesh(
            new THREE.ConeGeometry(0.28, 0.72, 7),
            new THREE.MeshBasicMaterial({ color: '#EE6C29', transparent: true, opacity: 0.9 }),
          );
          outerF.position.y = 0.45;
          group.add(outerF);
          flames.push(outerF);

          const innerF = new THREE.Mesh(
            new THREE.ConeGeometry(0.16, 0.48, 6),
            new THREE.MeshBasicMaterial({ color: '#FFD15C' }),
          );
          innerF.position.y = 0.36;
          group.add(innerF);
          flames.push(innerF);

          const baseIntensity = mood === 'night' ? 9.5 : mood === 'sunset' ? 5.5 : 2.2;
          const light = new THREE.PointLight('#FF9642', baseIntensity, 14, 1.5);
          light.position.set(cx, 1.05, cz);
          this.scene.add(light);
          this.lampLights.push(light);
          this.firepits.push({ flames, light, baseIntensity });
        }
        break;
      }

      case 'screen': {
        const bw = Math.max(0.8, w);
        const isLargeCinema = bw >= 2.6 || (typeof item.heightM === 'number' && item.heightM >= 1.6);
        const bh =
          typeof item.heightM === 'number' && Number.isFinite(item.heightM)
            ? Math.max(0.55, Math.min(3.8, item.heightM))
            : isLargeCinema
              ? Math.min(2.65, bw * 0.5625)
              : 1.18;
        const bottomY =
          typeof item.mountY === 'number' && Number.isFinite(item.mountY)
            ? Math.max(0.2, Math.min(3.8, item.mountY))
            : isLargeCinema
              ? 0.72
              : 0.82;
        const centerY = bottomY + bh * 0.5;
        const depth = Math.max(0.06, Math.min(0.16, h));
        const bezel = isLargeCinema ? 0.085 : 0.045;
        let innerW = Math.max(0.32, bw - bezel * 2);
        let innerH = Math.max(0.24, bh - bezel * 2);
        let frameW = bw;
        let frameH = bh;
        // Lock large cinema screens strictly to 16:9 inner active display area (1920×1080 / 1280×720 zero-stretch!)
        if (isLargeCinema) {
          const targetAspect = 16 / 9;
          if (innerW / innerH > targetAspect) {
            innerW = innerH * targetAspect;
          } else {
            innerH = innerW / targetAspect;
          }
          frameW = innerW + bezel * 2;
          frameH = innerH + bezel * 2;
        }

        const frameMat = std(item.color ?? '#17191D', 0.34, 0.65);
        const trimMat = std(item.accent ?? '#323842', 0.28, 0.82);

        // Sleek aluminum chassis
        const chassis = new THREE.Mesh(new THREE.BoxGeometry(frameW, frameH, depth), frameMat);
        chassis.position.set(0, centerY, 0);
        chassis.castShadow = !ghost;
        chassis.receiveShadow = !ghost;
        group.add(chassis);

        // Subtle warm cinema ambilight halo strip behind large café screen
        if (isLargeCinema && !ghost) {
          const glowMat = new THREE.MeshBasicMaterial({
            color: '#F4A261',
            transparent: true,
            opacity: mood === 'night' ? 0.32 : 0.18,
          });
          const topGlow = new THREE.Mesh(new THREE.PlaneGeometry(frameW + 0.18, 0.11), glowMat);
          topGlow.position.set(0, centerY + frameH * 0.5 + 0.03, -depth * 0.45);
          const botGlow = new THREE.Mesh(new THREE.PlaneGeometry(frameW + 0.18, 0.11), glowMat);
          botGlow.position.set(0, centerY - frameH * 0.5 - 0.03, -depth * 0.45);
          group.add(topGlow, botGlow);

          // Slim stereo wall speakers flanking the big 16:9 screen
          const spkMat = std('#1E2126', 0.48, 0.35);
          const grilleMat = std('#101215', 0.85, 0.12);
          for (const sx of [-1, 1] as const) {
            const spk = new THREE.Mesh(new THREE.BoxGeometry(0.22, Math.min(1.25, frameH * 0.48), 0.16), spkMat);
            spk.position.set(sx * (frameW * 0.5 + 0.22), centerY, 0.03);
            const grille = new THREE.Mesh(new THREE.PlaneGeometry(0.16, Math.min(1.1, frameH * 0.42)), grilleMat);
            grille.position.set(sx * (frameW * 0.5 + 0.22), centerY, 0.114);
            group.add(spk, grille);
          }
          const ledDot = new THREE.Mesh(
            new THREE.BoxGeometry(0.09, 0.018, 0.01),
            new THREE.MeshBasicMaterial({ color: '#4ADE80' }),
          );
          ledDot.position.set(frameW * 0.5 - 0.18, centerY - frameH * 0.5 + bezel * 0.45, depth * 0.5 + 0.008);
          group.add(ledDot);
        }

        // Raised perimeter bezel bars
        const topB = new THREE.Mesh(new THREE.BoxGeometry(frameW, bezel, 0.024), trimMat);
        topB.position.set(0, centerY + frameH * 0.5 - bezel * 0.5, depth * 0.5 + 0.006);
        const botB = new THREE.Mesh(new THREE.BoxGeometry(frameW, bezel, 0.024), trimMat);
        botB.position.set(0, centerY - frameH * 0.5 + bezel * 0.5, depth * 0.5 + 0.006);
        const leftB = new THREE.Mesh(new THREE.BoxGeometry(bezel, frameH - bezel * 2, 0.024), trimMat);
        leftB.position.set(-frameW * 0.5 + bezel * 0.5, centerY, depth * 0.5 + 0.006);
        const rightB = new THREE.Mesh(new THREE.BoxGeometry(bezel, frameH - bezel * 2, 0.024), trimMat);
        rightB.position.set(frameW * 0.5 - bezel * 0.5, centerY, depth * 0.5 + 0.006);
        group.add(topB, botB, leftB, rightB);

        const isLight = (item.color ?? '').toUpperCase().startsWith('#F');
        const idleTex = !ghost && isLargeCinema ? this.getIdleCinemaTexture(locale) : undefined;
        const faceMat = new THREE.MeshStandardMaterial({
          color: idleTex ? '#FFFFFF' : isLight ? '#F5F2EB' : '#18222B',
          ...(idleTex ? { map: idleTex, emissiveMap: idleTex } : {}),
          emissive: idleTex ? '#FFFFFF' : isLight ? '#F5F2EB' : '#2C434D',
          emissiveIntensity: idleTex ? (mood === 'night' ? 0.72 : 0.48) : isLight ? 0.18 : 0.25,
          roughness: 0.18,
          metalness: 0.05,
          transparent: ghost,
          opacity: ghost ? 0.58 : 1,
        });
        const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), faceMat);
        frontFace.position.set(0, centerY, depth * 0.5 + 0.007);
        group.add(frontFace);

        if (!ghost && item.id) {
          this.registerBoardScreen(item, frontFace, innerW, innerH, faceMat);
        }
        break;
      }

      case 'podium': {
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, 1.18, h), std(item.color ?? '#5E422E', 0.58));
        body.position.y = 0.59;
        body.castShadow = !ghost;
        group.add(body);
        const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.08, h + 0.14), std(item.accent ?? '#E8D5BC', 0.5));
        top.position.y = 1.2;
        top.rotation.z = -0.18;
        group.add(top);
        break;
      }

      case 'bench': {
        const wood = this.makeWoodMaterial(item.color ?? '#A67C52', ghost, 0.54);
        const isWide = w >= h;
        // Three crisp beveled hardwood bench slats
        for (let s = -1; s <= 1; s++) {
          const slat = new THREE.Mesh(
            new RoundedBoxGeometry(
              isWide ? w : h * 0.29,
              0.068,
              isWide ? h * 0.29 : w,
              2,
              0.012,
            ),
            wood,
          );
          slat.position.set(isWide ? 0 : s * h * 0.33, 0.45, isWide ? s * h * 0.33 : 0);
          slat.castShadow = !ghost;
          slat.receiveShadow = !ghost;
          group.add(slat);
        }
        const legMat = std('#323539', 0.34, 0.7);
        for (const sign of [-1, 1]) {
          const leg = new THREE.Mesh(
            new RoundedBoxGeometry(isWide ? 0.08 : w * 0.84, 0.42, isWide ? h * 0.84 : 0.08, 1, 0.01),
            legMat,
          );
          leg.position.set(isWide ? sign * (w / 2 - 0.24) : 0, 0.21, isWide ? 0 : sign * (h / 2 - 0.24));
          leg.castShadow = !ghost;
          group.add(leg);
        }
        break;
      }

      case 'lamp': {
        const brass = std(item.color ?? '#C8A464', 0.3, 0.72);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.05, 16), brass);
        base.position.y = 0.025;
        group.add(base);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.72, 10), brass);
        pole.position.y = 0.88;
        pole.castShadow = !ghost;
        group.add(pole);

        const glowStrength = mood === 'night' ? 1.8 : mood === 'sunset' ? 1.2 : 0.35;
        const shadeMat = new THREE.MeshStandardMaterial({
          color: item.accent ?? '#FFF2CE',
          emissive: '#FFCF7A',
          emissiveIntensity: glowStrength,
          roughness: 0.45,
          transparent: ghost,
          opacity: ghost ? 0.6 : 0.96,
        });
        const shade = new THREE.Mesh(new THREE.SphereGeometry(0.23, 16, 14), shadeMat);
        shade.position.y = 1.78;
        group.add(shade);

        if (!ghost) {
          this.lampBulbs.push(shadeMat);
          if (claimLight && claimLight()) {
            const pLight = new THREE.PointLight(
              '#FFD38A',
              mood === 'night' ? 6.8 : mood === 'sunset' ? 3.8 : 1.0,
              13,
              1.6,
            );
            pLight.position.set(cx, 1.95, cz);
            this.scene.add(pLight);
            this.lampLights.push(pLight);
          }
        }
        break;
      }

      case 'school_desk':
      case 'single_desk': {
        const isDouble = item.kind === 'school_desk';
        const wood = this.makeWoodMaterial(item.color ?? '#D8B68A', ghost, 0.46);
        const shelfWood = this.makeWoodMaterial('#BE9B6E', ghost, 0.62);
        const steel = std(item.accent ?? '#4C5560', 0.28, 0.74);
        const glideMat = std('#1D1E20', 0.88);
        const deskY = 0.74;
        const topThick = 0.056;

        // Beveled rounded wood desk tabletop catching satin sunlight sheen
        const top = new THREE.Mesh(new RoundedBoxGeometry(w, topThick, h, 1, 0.016), wood);
        top.position.y = deskY;
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        group.add(top);

        // Under-desk book storage shelf + modesty panel facing front (-Z)
        const shelf = new THREE.Mesh(
          new RoundedBoxGeometry(Math.max(0.1, w * 0.84), 0.024, Math.max(0.08, h * 0.74), 1, 0.006),
          shelfWood,
        );
        shelf.position.y = deskY - 0.14;
        shelf.receiveShadow = !ghost;
        group.add(shelf);

        const frontPanel = new THREE.Mesh(
          new RoundedBoxGeometry(Math.max(0.1, w * 0.88), deskY * 0.42, 0.026, 1, 0.006),
          wood,
        );
        frontPanel.position.set(0, deskY - 0.19, -h / 2 + 0.055);
        frontPanel.castShadow = !ghost;
        group.add(frontPanel);

        // Four brushed tubular steel legs + rubber floor glides + side stretcher rails
        const legR = 0.022;
        const legH = deskY - topThick * 0.4;
        const legGeo = new THREE.CylinderGeometry(legR, legR * 0.9, legH, 10);
        const capGeo = new THREE.CylinderGeometry(legR * 1.15, legR * 1.2, 0.028, 10);
        const ox = Math.max(w * 0.3, w / 2 - 0.085);
        const oz = Math.max(h * 0.28, h / 2 - 0.08);
        for (const [lx, lz] of [
          [-ox, -oz],
          [ox, -oz],
          [-ox, oz],
          [ox, oz],
        ]) {
          const leg = new THREE.Mesh(legGeo, steel);
          leg.position.set(lx, legH / 2, lz);
          leg.castShadow = !ghost;
          group.add(leg);
          if (!ghost) {
            const cap = new THREE.Mesh(capGeo, glideMat);
            cap.position.set(lx, 0.014, lz);
            group.add(cap);
          }
        }
        if (!ghost) {
          // Side lower cross-bars & rear steel stretcher bar
          const sideBarGeo = new THREE.CylinderGeometry(0.012, 0.012, oz * 2, 8);
          sideBarGeo.rotateX(Math.PI / 2);
          for (const sx of [-ox, ox]) {
            const bar = new THREE.Mesh(sideBarGeo, steel);
            bar.position.set(sx, 0.18, 0);
            group.add(bar);
          }
          const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, ox * 2, 8), steel);
          crossBar.rotation.z = Math.PI / 2;
          crossBar.position.set(0, 0.2, -oz);
          group.add(crossBar);

          // Crisp ruled open notebook, layered textbook (w/ cream pages!), pencil, eraser & optional bottle/backpack
          const seed = item.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
          const slots = isDouble ? [-w * 0.24, w * 0.24] : [0];
          const slotW = isDouble ? w * 0.46 : w * 0.9;
          const nbW = Math.min(0.36, slotW * 0.42);
          const nbD = Math.min(0.27, h * 0.42);
          const bkW = Math.min(0.24, slotW * 0.27);
          const bkD = Math.min(0.3, h * 0.42);
          const penLen = Math.min(0.2, slotW * 0.26);
          const surfaceY = deskY + topThick / 2;
          const coverPalette = ['#3B6E8C', '#D97757', '#4A7C59', '#C48B3F', '#6B5B8D'];
          const pageMat = new THREE.MeshStandardMaterial({
            map: this.getRuledPaperTex(),
            roughness: 0.88,
          });
          slots.forEach((sx, idx) => {
            const notebook = new THREE.Mesh(new THREE.BoxGeometry(nbW, 0.014, nbD), pageMat);
            notebook.position.set(sx + 0.04, surfaceY + 0.008, h * 0.08);
            notebook.rotation.y = (idx === 0 ? 1 : -1) * (0.04 + (seed % 3) * 0.03);
            notebook.castShadow = true;
            group.add(notebook);

            const bookCol = coverPalette[(seed + idx) % coverPalette.length];
            const bx = sx + (idx === 0 ? -slotW * 0.28 : slotW * 0.28);
            const cover = new THREE.Mesh(new RoundedBoxGeometry(bkW, 0.028, bkD, 1, 0.005), std(bookCol, 0.72));
            cover.position.set(bx, surfaceY + 0.015, -h * 0.14);
            cover.rotation.y = ((seed % 5) - 2) * 0.04;
            cover.castShadow = true;
            group.add(cover);

            const pages = new THREE.Mesh(new THREE.BoxGeometry(bkW * 0.92, 0.02, bkD * 0.94), std('#F7F1E3', 0.9));
            pages.position.set(bx + 0.006, surfaceY + 0.015, -h * 0.14);
            pages.rotation.y = cover.rotation.y;
            group.add(pages);

            const pen = new THREE.Mesh(
              new THREE.CylinderGeometry(0.007, 0.007, penLen, 8),
              std(idx === 0 ? '#E0A83A' : '#2C5C7D', 0.35),
            );
            pen.rotation.z = Math.PI / 2;
            pen.rotation.y = 0.22;
            pen.position.set(sx + 0.06, surfaceY + 0.009, -h * 0.18);
            group.add(pen);

            // Tiny white/blue eraser
            const eraser = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.012, 0.022), std('#F4F4F0', 0.8));
            eraser.position.set(sx + 0.18, surfaceY + 0.007, -h * 0.11);
            group.add(eraser);

            // Subtle stainless water bottle on alternating desks
            if ((seed + idx) % 2 === 0) {
              const bottleCol = ['#4E849C', '#5C8A68', '#C96D56'][seed % 3];
              const btl = new THREE.Mesh(
                new THREE.CylinderGeometry(0.032, 0.032, 0.18, 12),
                std(bottleCol, 0.25, 0.45),
              );
              btl.position.set(sx + slotW * 0.32, surfaceY + 0.09, -h * 0.24);
              btl.castShadow = true;
              const cap = new THREE.Mesh(
                new THREE.CylinderGeometry(0.022, 0.026, 0.035, 10),
                std('#2B2E33', 0.4, 0.5),
              );
              cap.position.set(btl.position.x, surfaceY + 0.195, btl.position.z);
              group.add(btl, cap);
            }
          });

          // Compact extra book tucked inside under-desk storage tray
          const underBook = new THREE.Mesh(
            new THREE.BoxGeometry(w * 0.32, 0.028, h * 0.4),
            std(coverPalette[(seed + 2) % coverPalette.length], 0.78),
          );
          underBook.position.set(-w * 0.14, deskY - 0.112, 0);
          underBook.rotation.y = 0.12;
          group.add(underBook);

          // Hanging fabric school backpack on select desks (never blocks aisle!)
          if (seed % 3 === 1 && !isDouble) {
            const bagCol = ['#3F5870', '#8C5242', '#4D6B55'][seed % 3];
            const bagMat = new THREE.MeshStandardMaterial({
              color: bagCol,
              bumpMap: this.getFabricBump(),
              bumpScale: 0.01,
              roughness: 0.85,
            });
            const bag = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.32, 0.24, 1, 0.03), bagMat);
            bag.position.set(w / 2 + 0.055, deskY - 0.26, 0.02);
            bag.castShadow = true;
            const pocket = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.14, 0.18, 1, 0.015), bagMat);
            pocket.position.set(w / 2 + 0.11, deskY - 0.32, 0.02);
            group.add(bag, pocket);
          }
        }
        break;
      }

      case 'teacher_desk_sm': {
        // Compact modern minimalist teacher desk (steel legs + right 3-drawer cabinet + notebooks & mug)
        const baseHex = item.color ?? '#C49A6C';
        const wood = this.makeWoodMaterial(baseHex, ghost, 0.46);
        const steel = std(item.accent ?? '#3E464E', 0.36, 0.68);
        const chrome = std('#CBD2D9', 0.22, 0.85);
        const deskY = 0.75;
        const top = new THREE.Mesh(new RoundedBoxGeometry(w, 0.056, h, 1, 0.012), wood);
        top.position.set(0, deskY, 0);
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        group.add(top);

        // Perforated-style front modesty panel facing students (+Z)
        const mod = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, 0.42, 0.03), steel);
        mod.position.set(0, deskY - 0.24, h / 2 - 0.06);
        mod.castShadow = !ghost;
        group.add(mod);

        // Slim steel left frame legs
        const lx = -w / 2 + 0.06;
        for (const lz of [-h / 2 + 0.06, h / 2 - 0.06]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.048, deskY - 0.02, 0.048), steel);
          leg.position.set(lx, (deskY - 0.02) / 2, lz);
          leg.castShadow = !ghost;
          group.add(leg);
        }
        const footBar = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.038, h - 0.08), steel);
        footBar.position.set(lx, 0.02, 0);
        group.add(footBar);

        // Right single-pedestal 3-drawer unit
        const pedW = Math.min(0.48, w * 0.3);
        const pedH = deskY - 0.03;
        const ped = new THREE.Mesh(new RoundedBoxGeometry(pedW, pedH, h * 0.86, 1, 0.01), wood);
        ped.position.set(w / 2 - pedW / 2 - 0.03, pedH / 2, 0);
        ped.castShadow = !ghost;
        ped.receiveShadow = !ghost;
        group.add(ped);
        if (!ghost) {
          for (let dr = 0; dr < 3; dr++) {
            const dy = 0.16 + dr * 0.19;
            const handle = new THREE.Mesh(new THREE.BoxGeometry(pedW * 0.36, 0.018, 0.026), chrome);
            handle.position.set(w / 2 - pedW / 2 - 0.03, dy, -h * 0.43 - 0.012);
            group.add(handle);
          }
          const sy = deskY + 0.028;
          // Notebooks stack + pen holder + mug
          const nbColors = ['#2E5A88', '#D97757', '#F4F0E6'];
          nbColors.forEach((nc, idx) => {
            const nb = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.022, 0.32), std(nc, 0.72));
            nb.position.set(-w * 0.24 + idx * 0.01, sy + 0.011 + idx * 0.022, 0.03);
            nb.rotation.y = (idx - 1) * 0.08;
            group.add(nb);
          });
          const penCup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.09, 10), steel);
          penCup.position.set(w * 0.28, sy + 0.045, h * 0.2);
          const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.085, 12), std('#F5F2EB', 0.3));
          mug.position.set(w * 0.14, sy + 0.042, -h * 0.14);
          group.add(penCup, mug);
        }
        break;
      }

      case 'teacher_desk_lg': {
        // Wide executive double-pedestal professor desk with leather blotter, laptop, brass lamp, globe & textbooks
        const baseHex = item.color ?? '#7A5434';
        const wood = this.makeWoodMaterial(baseHex, ghost, 0.42);
        const darkHex = '#' + new THREE.Color(baseHex).lerp(new THREE.Color('#2B1E14'), 0.32).getHexString();
        const darkWood = this.makeWoodMaterial(darkHex, ghost, 0.54);
        const brass = std('#D4B06A', 0.22, 0.86);
        const deskY = 0.77;
        const topThick = 0.075;

        const top = new THREE.Mesh(new RoundedBoxGeometry(w, topThick, h, 1, 0.018), wood);
        top.position.set(0, deskY, 0);
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        group.add(top);

        // Recessed front fluted modesty apron
        const apronH = deskY - topThick * 0.5 - 0.06;
        const apron = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, apronH, 0.06), darkWood);
        apron.position.set(0, apronH / 2 + 0.06, h / 2 - 0.08);
        apron.castShadow = !ghost;
        group.add(apron);
        if (!ghost) {
          const slatCount = Math.max(8, Math.floor(w * 6));
          for (let s = 0; s < slatCount; s++) {
            const sx = -w * 0.42 + (s / (slatCount - 1)) * (w * 0.84);
            const slat = new THREE.Mesh(new THREE.BoxGeometry(0.025, apronH - 0.08, 0.018), wood);
            slat.position.set(sx, apronH / 2 + 0.06, h / 2 - 0.045);
            group.add(slat);
          }
          const brassStrip = new THREE.Mesh(new THREE.BoxGeometry(w - 0.16, 0.016, 0.02), brass);
          brassStrip.position.set(0, 0.1, h / 2 - 0.045);
          group.add(brassStrip);
        }

        // Double locking pedestals
        const pedW = Math.min(0.62, w * 0.22);
        const pedH = deskY - topThick * 0.45;
        for (const side of [-1, 1] as const) {
          const px = side * (w / 2 - pedW / 2 - 0.04);
          const ped = new THREE.Mesh(new RoundedBoxGeometry(pedW, pedH, h * 0.86, 1, 0.012), wood);
          ped.position.set(px, pedH / 2, -0.02);
          ped.castShadow = !ghost;
          ped.receiveShadow = !ghost;
          group.add(ped);
          if (!ghost) {
            for (let dr = 0; dr < 3; dr++) {
              const dy = 0.16 + dr * 0.2;
              const df = new THREE.Mesh(
                new RoundedBoxGeometry(pedW * 0.86, 0.16, 0.02, 1, 0.005),
                darkWood,
              );
              df.position.set(px, dy, -h * 0.45);
              const pull = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.028), brass);
              pull.position.set(px, dy, -h * 0.45 - 0.016);
              group.add(df, pull);
            }
          }
        }

        if (!ghost) {
          const sy = deskY + topThick / 2;
          // Leather blotter pad
          const blotter = new THREE.Mesh(
            new RoundedBoxGeometry(Math.min(1.0, w * 0.34), 0.008, h * 0.52, 1, 0.003),
            std('#27292D', 0.62),
          );
          blotter.position.set(0, sy + 0.004, -h * 0.08);
          group.add(blotter);

          // Silver laptop
          const alu = std('#C8CDD2', 0.24, 0.8);
          const lapBase = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.016, 0.29, 1, 0.004), alu);
          lapBase.position.set(-0.06, sy + 0.014, -h * 0.06);
          const lapLid = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.27, 0.014, 1, 0.004), alu);
          lapLid.position.set(-0.06, sy + 0.145, -h * 0.06 + 0.155);
          lapLid.rotation.x = -0.24;
          const scr = new THREE.Mesh(
            new THREE.PlaneGeometry(0.38, 0.23),
            new THREE.MeshStandardMaterial({
              color: '#D8EAF6',
              emissive: '#9BC4E2',
              emissiveIntensity: mood === 'night' ? 0.8 : 0.32,
              roughness: 0.14,
            }),
          );
          scr.rotation.y = Math.PI;
          scr.position.z = -0.008;
          lapLid.add(scr);
          group.add(lapBase, lapLid);

          // Classic banker / architect brass desk lamp on left
          const lampX = -w * 0.34;
          const lampZ = h * 0.16;
          const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 0.028, 16), brass);
          lBase.position.set(lampX, sy + 0.014, lampZ);
          const lStem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.36, 10), brass);
          lStem.position.set(lampX, sy + 0.19, lampZ);
          const lShade = new THREE.Mesh(
            new THREE.CylinderGeometry(0.08, 0.13, 0.1, 16),
            new THREE.MeshStandardMaterial({
              color: '#2B5B44',
              emissive: mood === 'night' ? '#3B7F5C' : '#000000',
              emissiveIntensity: mood === 'night' ? 0.45 : 0,
              roughness: 0.28,
            }),
          );
          lShade.position.set(lampX + 0.04, sy + 0.38, lampZ - 0.03);
          lShade.rotation.z = -0.25;
          group.add(lBase, lStem, lShade);

          // Miniature globe on right
          const gx = w * 0.33;
          const gz = h * 0.14;
          const gStand = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.03, 14), brass);
          gStand.position.set(gx, sy + 0.015, gz);
          const gRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8), brass);
          gRod.position.set(gx, sy + 0.14, gz);
          const gBall = new THREE.Mesh(
            new THREE.SphereGeometry(0.14, 18, 14),
            std(item.accent ?? '#2E5A88', 0.48),
          );
          gBall.position.set(gx, sy + 0.27, gz);
          group.add(gStand, gRod, gBall);

          // Hardcover textbooks stack
          const books = ['#8B2E2E', '#264E3B', '#2E5A88', '#C48B3F'];
          books.forEach((bc, bi) => {
            const bk = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.032, 0.22), std(bc, 0.72));
            bk.position.set(w * 0.21, sy + 0.016 + bi * 0.032, -h * 0.12);
            bk.rotation.y = (bi % 2 === 0 ? 1 : -1) * 0.07;
            group.add(bk);
          });
        }
        break;
      }

      case 'teacher_desk_l': {
        // Grand L-shaped principal / professor corner desk with perpendicular side return cabinet
        const baseHex = item.color ?? '#6B4E34';
        const wood = this.makeWoodMaterial(baseHex, ghost, 0.44);
        const steel = std(item.accent ?? '#38414B', 0.38, 0.65);
        const brass = std('#D4B06A', 0.24, 0.84);
        const deskY = 0.76;
        const mainD = Math.min(h * 0.48, 1.38);
        const retW = Math.min(w * 0.34, 1.28);
        const mainZ = h / 2 - mainD / 2;

        // Primary front desktop span
        const mainTop = new THREE.Mesh(new RoundedBoxGeometry(w, 0.068, mainD, 1, 0.015), wood);
        mainTop.position.set(0, deskY, mainZ);
        mainTop.castShadow = !ghost;
        mainTop.receiveShadow = !ghost;
        group.add(mainTop);

        // Front modesty apron
        const frontApron = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, deskY - 0.12, 0.05), steel);
        frontApron.position.set(0, (deskY - 0.12) / 2 + 0.06, h / 2 - 0.06);
        frontApron.castShadow = !ghost;
        group.add(frontApron);

        // Left structural leg frame
        const leftPanel = new THREE.Mesh(new RoundedBoxGeometry(0.09, deskY - 0.03, mainD - 0.08, 1, 0.01), wood);
        leftPanel.position.set(-w / 2 + 0.08, (deskY - 0.03) / 2, mainZ);
        leftPanel.castShadow = !ghost;
        group.add(leftPanel);

        // Right perpendicular return wing + storage credenza
        const retD = Math.max(0.4, h - mainD + 0.04);
        const retX = w / 2 - retW / 2;
        const retZ = -h / 2 + retD / 2;
        const retTop = new THREE.Mesh(new RoundedBoxGeometry(retW, 0.062, retD, 1, 0.014), wood);
        retTop.position.set(retX, deskY - 0.004, retZ);
        retTop.castShadow = !ghost;
        retTop.receiveShadow = !ghost;
        const cred = new THREE.Mesh(
          new RoundedBoxGeometry(retW - 0.06, deskY - 0.05, retD - 0.08, 1, 0.012),
          steel,
        );
        cred.position.set(retX, (deskY - 0.05) / 2, retZ);
        cred.castShadow = !ghost;
        cred.receiveShadow = !ghost;
        group.add(retTop, cred);

        if (!ghost) {
          const sy = deskY + 0.034;
          // Drawer pulls on credenza facing teacher (-X)
          for (let d = 0; d < 3; d++) {
            const dz = retZ - retD * 0.28 + d * (retD * 0.28);
            const pull = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.14), brass);
            pull.position.set(retX - retW / 2 + 0.02, deskY * 0.62, dz);
            group.add(pull);
          }
          // Wide curved-style desktop monitor on main span
          const mx = -w * 0.14;
          const mz = mainZ + mainD * 0.12;
          const mStand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.18), steel);
          mStand.position.set(mx, sy + 0.009, mz);
          const mNeck = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.035), steel);
          mNeck.position.set(mx, sy + 0.13, mz + 0.04);
          const mBody = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.4, 0.026, 1, 0.006), std('#1F2328', 0.45));
          mBody.position.set(mx, sy + 0.34, mz + 0.02);
          const mScr = new THREE.Mesh(
            new THREE.PlaneGeometry(0.71, 0.35),
            new THREE.MeshStandardMaterial({
              color: '#CFE4F5',
              emissive: '#8DBBE0',
              emissiveIntensity: mood === 'night' ? 0.85 : 0.32,
              roughness: 0.15,
            }),
          );
          mScr.rotation.y = Math.PI;
          mScr.position.z = -0.015;
          mBody.add(mScr);
          const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.014, 0.14), std('#2A2E34', 0.65));
          kb.position.set(mx, sy + 0.007, mz - 0.26);
          group.add(mStand, mNeck, mBody, kb);

          // Ring binder files lined up on the return wing
          const bCols = ['#2E5A88', '#8B2E2E', '#264E3B', '#C48B3F', '#48525C'];
          bCols.forEach((bc, bi) => {
            const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.065), std(bc, 0.68));
            b.position.set(retX + retW * 0.16, sy + 0.145, retZ - retD * 0.22 + bi * 0.075);
            group.add(b);
          });

          // Warm ceramic coffee mug
          const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.09, 12), std('#EFECE6', 0.3));
          mug.position.set(w * 0.14, sy + 0.045, mainZ - mainD * 0.14);
          group.add(mug);
        }
        break;
      }

      case 'teacher_desk_lectern': {
        // Lecture / teaching desk with angled bookstand lectern, open pages, marker tray & lower book shelf
        const baseHex = item.color ?? '#A97B50';
        const wood = this.makeWoodMaterial(baseHex, ghost, 0.48);
        const steel = std(item.accent ?? '#48525C', 0.38, 0.66);
        const deskY = 0.84;

        const top = new THREE.Mesh(new RoundedBoxGeometry(w, 0.058, h, 1, 0.012), wood);
        top.position.set(0, deskY, 0);
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, deskY - 0.08, 0.045), wood);
        frontPanel.position.set(0, (deskY - 0.08) / 2 + 0.04, h / 2 - 0.06);
        frontPanel.castShadow = !ghost;
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(w - 0.18, 0.036, h * 0.56), wood);
        shelf.position.set(0, 0.32, h * 0.1);
        group.add(top, frontPanel, shelf);

        for (const side of [-1, 1] as const) {
          const sideLeg = new THREE.Mesh(new RoundedBoxGeometry(0.06, deskY - 0.02, h - 0.08, 1, 0.01), steel);
          sideLeg.position.set(side * (w / 2 - 0.06), (deskY - 0.02) / 2, 0);
          sideLeg.castShadow = !ghost;
          group.add(sideLeg);
        }

        // Raised angled oak book lectern riser on top
        const lecW = Math.min(0.68, w * 0.42);
        const lecD = Math.min(0.46, h * 0.62);
        const lecBase = new THREE.Mesh(new THREE.BoxGeometry(lecW * 0.82, 0.22, 0.05), wood);
        lecBase.position.set(0, deskY + 0.12, h * 0.12);
        const lecSlope = new THREE.Mesh(new RoundedBoxGeometry(lecW, 0.03, lecD, 1, 0.006), wood);
        lecSlope.position.set(0, deskY + 0.24, 0.02);
        lecSlope.rotation.x = 0.36;
        lecSlope.castShadow = !ghost;
        const lip = new THREE.Mesh(new THREE.BoxGeometry(lecW, 0.032, 0.022), steel);
        lip.position.set(0, deskY + 0.175, -lecD * 0.46 + 0.02);
        lip.rotation.x = 0.36;
        group.add(lecBase, lecSlope, lip);

        if (!ghost) {
          // Open textbook resting on the lectern slope
          const pageMat = std('#FAF7F0', 0.85);
          const pL = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.014, 0.28), pageMat);
          pL.position.set(-0.11, 0.022, 0);
          const pR = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.014, 0.28), pageMat);
          pR.position.set(0.11, 0.022, 0);
          lecSlope.add(pL, pR);

          // Colored whiteboard markers lined up on right + water glass on left
          const mCols = ['#1F2937', '#2563EB', '#DC2626', '#16A34A'];
          mCols.forEach((mc, mi) => {
            const mk = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.13, 8), std(mc, 0.4));
            mk.rotation.z = Math.PI / 2;
            mk.position.set(w * 0.32, deskY + 0.04, -0.09 + mi * 0.042);
            group.add(mk);
          });
          const glass = new THREE.Mesh(
            new THREE.CylinderGeometry(0.035, 0.028, 0.1, 12),
            new THREE.MeshStandardMaterial({ color: '#CBE6F0', transparent: true, opacity: 0.65, roughness: 0.08 }),
          );
          glass.position.set(-w * 0.33, deskY + 0.08, -0.02);
          group.add(glass);
        }
        break;
      }

      case 'single_chair': {
        // Standalone ergonomic classroom / student single chair (contoured seat & backrest + tubular steel frame)
        const seatCol = item.color ?? '#A97F56';
        const seatMat = this.makeWoodMaterial(seatCol, ghost, 0.5);
        const steel = std(item.accent ?? '#383E45', 0.36, 0.72);
        const seatY = 0.43;
        const cw = Math.max(0.38, Math.min(0.45, w * 0.56));
        const cd = Math.max(0.37, Math.min(0.44, h * 0.56));

        const seatPan = new THREE.Mesh(new RoundedBoxGeometry(cw, 0.038, cd, 1, 0.014), seatMat);
        seatPan.position.set(0, seatY, 0);
        seatPan.castShadow = !ghost;
        seatPan.receiveShadow = !ghost;
        group.add(seatPan);

        // Angled tubular 4 legs with rubber glides
        for (const sx of [-1, 1] as const) {
          for (const sz of [-1, 1] as const) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, seatY + 0.01, 8), steel);
            leg.position.set(sx * (cw * 0.42), seatY / 2, sz * (cd * 0.42));
            leg.rotation.z = sx * -0.06;
            leg.rotation.x = sz * 0.06;
            leg.castShadow = !ghost;
            group.add(leg);
          }
          // Backrest steel uprights rising at -Z
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.42, 8), steel);
          post.position.set(sx * (cw * 0.36), seatY + 0.2, -cd * 0.44);
          post.rotation.x = -0.14;
          post.castShadow = !ghost;
          group.add(post);
        }
        // Cross stretcher bar under seat
        const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, cw * 0.8, 8), steel);
        brace.rotation.z = Math.PI / 2;
        brace.position.set(0, 0.18, 0);
        group.add(brace);

        // Curved ergonomic backrest
        const back = new THREE.Mesh(new RoundedBoxGeometry(cw * 0.96, 0.24, 0.032, 1, 0.012), seatMat);
        back.position.set(0, seatY + 0.32, -cd * 0.48);
        back.rotation.x = -0.14;
        back.castShadow = !ghost;
        back.receiveShadow = !ghost;
        group.add(back);
        break;
      }

      case 'armchair': {
        // Standalone executive single swivel teacher / office chair with padded seat, high backrest & armrests
        const uphCol = item.color ?? '#3B424A';
        const uph = std(uphCol, 0.72, 0.04);
        const rimCol = '#' + new THREE.Color(uphCol).lerp(new THREE.Color('#181A1E'), 0.28).getHexString();
        const darkMetal = std(item.accent ?? '#252A30', 0.3, 0.78);
        const chrome = std('#C8CFD6', 0.2, 0.88);
        const seatY = 0.44;
        const cw = Math.max(0.44, Math.min(0.52, w * 0.56));
        const cd = Math.max(0.42, Math.min(0.5, h * 0.56));

        // 5-star caster swivel base + pneumatic gas column
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, seatY - 0.09, 10), chrome);
        col.position.set(0, (seatY + 0.05) / 2, 0);
        group.add(col);
        for (let i = 0; i < 5; i++) {
          const a = (i * Math.PI * 2) / 5;
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.028, 0.3), darkMetal);
          spoke.position.set(Math.sin(a) * 0.14, 0.075, Math.cos(a) * 0.14);
          spoke.rotation.y = a;
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.026, 8), darkMetal);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(Math.sin(a) * 0.27, 0.032, Math.cos(a) * 0.27);
          group.add(spoke, wheel);
        }

        // Thick cushioned seat + tall contoured bolster backrest
        const seat = new THREE.Mesh(new RoundedBoxGeometry(cw, 0.085, cd, 1, 0.028), uph);
        seat.position.set(0, seatY, 0);
        seat.castShadow = !ghost;
        seat.receiveShadow = !ghost;
        const back = new THREE.Mesh(new RoundedBoxGeometry(cw * 0.92, 0.56, 0.078, 1, 0.026), uph);
        back.position.set(0, seatY + 0.34, -cd * 0.43);
        back.rotation.x = -0.14;
        back.castShadow = !ghost;
        back.receiveShadow = !ghost;
        const headPad = new THREE.Mesh(
          new RoundedBoxGeometry(cw * 0.62, 0.13, 0.055, 1, 0.02),
          std(rimCol, 0.65),
        );
        headPad.position.set(0, seatY + 0.62, -cd * 0.48);
        headPad.rotation.x = -0.06;
        group.add(seat, back, headPad);

        // Curved loop armrests on left & right
        for (const sx of [-1, 1] as const) {
          const ax = sx * (cw / 2 + 0.02);
          const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.045), darkMetal);
          armPost.position.set(ax, seatY + 0.1, -0.04);
          const armPad = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.032, cd * 0.68, 1, 0.012), darkMetal);
          armPad.position.set(ax, seatY + 0.21, -0.02);
          armPad.castShadow = !ghost;
          group.add(armPost, armPad);
        }
        break;
      }

      case 'tufted_chair': {
        // Iconic black 3x3 chrome-button tufted leather visitor chair with curved tubular chrome arched legs & leather-wrapped armrests
        const leatherHex = item.color ?? '#1E2023';
        const leatherCol = new THREE.Color(leatherHex);
        const stitchHex = '#' + leatherCol.clone().lerp(new THREE.Color('#090A0C'), 0.55).getHexString();
        const pipeHex = '#' + leatherCol.clone().lerp(new THREE.Color('#383C42'), 0.25).getHexString();
        const leatherMat = std(leatherHex, 0.36, 0.08);
        const pillowMat = std(
          '#' + leatherCol.clone().lerp(new THREE.Color('#2E3136'), 0.14).getHexString(),
          0.32,
          0.1,
        );
        const stitchMat = std(stitchHex, 0.55, 0.04);
        const pipeMat = std(pipeHex, 0.3, 0.1);
        const chromeMat = std(item.accent ?? '#E2E8EE', 0.11, 0.94);
        const rubberMat = std('#141517', 0.88, 0.02);

        const cw = Math.max(0.56, Math.min(0.74, w * 0.54));
        const seatW = cw * 0.88;
        const seatD = 0.5;
        const seatH = 0.44;
        const seatT = 0.098;
        const armX = cw * 0.51;
        const armY = 0.655;
        const tubeR = 0.0165;

        // 1. Thick plush black leather seat cushion with soft beveled waterfall front & vertical seam lines
        const seatPan = new THREE.Mesh(
          new RoundedBoxGeometry(seatW - 0.02, 0.024, seatD - 0.02, 1, 0.008),
          rubberMat,
        );
        seatPan.position.set(0, seatH - seatT / 2 - 0.004, 0.025);
        group.add(seatPan);

        const seatCush = new THREE.Mesh(
          new RoundedBoxGeometry(seatW, seatT, seatD, 1, 0.028),
          leatherMat,
        );
        seatCush.position.set(0, seatH, 0.025);
        seatCush.castShadow = !ghost;
        seatCush.receiveShadow = !ghost;
        group.add(seatCush);

        // Perimeter piping + 3 crisp vertical tufted front/top seam channels across the seat cushion
        for (const px of [-seatW * 0.485, seatW * 0.485]) {
          const sidePipe = new THREE.Mesh(
            new THREE.CylinderGeometry(0.007, 0.007, seatD - 0.04, 8),
            pipeMat,
          );
          sidePipe.rotation.x = Math.PI / 2;
          sidePipe.position.set(px, seatH + seatT * 0.42, 0.025);
          group.add(sidePipe);
        }
        const frontPipe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.007, 0.007, seatW - 0.03, 8),
          pipeMat,
        );
        frontPipe.rotation.z = Math.PI / 2;
        frontPipe.position.set(0, seatH + seatT * 0.42, 0.025 + seatD * 0.475);
        group.add(frontPipe);

        for (const sxFrac of [-0.25, 0, 0.25]) {
          const sx = sxFrac * seatW;
          const topSeam = new THREE.Mesh(
            new THREE.BoxGeometry(0.006, 0.005, seatD - 0.04),
            stitchMat,
          );
          topSeam.position.set(sx, seatH + seatT * 0.495, 0.025);
          const frontSeam = new THREE.Mesh(
            new THREE.BoxGeometry(0.006, seatT * 0.72, 0.005),
            stitchMat,
          );
          frontSeam.position.set(sx, seatH + 0.002, 0.025 + seatD * 0.495);
          group.add(topSeam, frontSeam);
        }

        // 2. Tall slightly reclined rounded-rect backrest with 4×4 quilted pillow puffs & 3×3 chrome buttons!
        const backPivot = new THREE.Group();
        backPivot.position.set(0, seatH + 0.02, -seatD * 0.42);
        backPivot.rotation.x = -0.135;

        const backW = seatW * 0.99;
        const backH = 0.56;
        const backT = 0.072;
        const backCore = new THREE.Mesh(
          new RoundedBoxGeometry(backW, backH, backT, 1, 0.026),
          leatherMat,
        );
        backCore.position.set(0, backH * 0.5, 0);
        backCore.castShadow = !ghost;
        backCore.receiveShadow = !ghost;
        backPivot.add(backCore);

        // Subtle quilted 4×4 puffy leather pillow pads on front face (+Z)
        const cellW = (backW - 0.05) / 4;
        const cellH = (backH - 0.05) / 4;
        const puffGeo = new RoundedBoxGeometry(cellW - 0.009, cellH - 0.009, 0.02, 1, 0.008);
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            const cx = -((backW - 0.05) / 2) + (c + 0.5) * cellW;
            const cy = 0.025 + (r + 0.5) * cellH;
            const puff = new THREE.Mesh(puffGeo, pillowMat);
            puff.position.set(cx, cy, backT * 0.42);
            backPivot.add(puff);
          }
        }
        // Crisp 3×3 stitched seam grid & 9 gleaming silver/chrome round button studs
        const btnGeo = new THREE.SphereGeometry(0.0115, 6, 4);
        const dimpleGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.006, 6);
        for (let r = 1; r <= 3; r++) {
          const gy = 0.025 + r * cellH;
          const hSeam = new THREE.Mesh(
            new THREE.BoxGeometry(backW - 0.04, 0.005, 0.008),
            stitchMat,
          );
          hSeam.position.set(0, gy, backT * 0.51);
          backPivot.add(hSeam);
        }
        for (let c = 1; c <= 3; c++) {
          const gx = -((backW - 0.05) / 2) + c * cellW;
          const vSeam = new THREE.Mesh(
            new THREE.BoxGeometry(0.005, backH - 0.04, 0.008),
            stitchMat,
          );
          vSeam.position.set(gx, backH * 0.5, backT * 0.51);
          backPivot.add(vSeam);
        }
        for (let r = 1; r <= 3; r++) {
          for (let c = 1; c <= 3; c++) {
            const bx = -((backW - 0.05) / 2) + c * cellW;
            const by = 0.025 + r * cellH;
            const dimple = new THREE.Mesh(dimpleGeo, stitchMat);
            dimple.rotation.x = Math.PI / 2;
            dimple.position.set(bx, by, backT * 0.525);
            const btn = new THREE.Mesh(btnGeo, chromeMat);
            btn.scale.set(1, 1, 0.55);
            btn.position.set(bx, by, backT * 0.555);
            backPivot.add(dimple, btn);
          }
        }
        // Rear curved chrome mounting plates linking seat frame to backrest underside
        for (const side of [-1, 1] as const) {
          const br = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.22, 0.014), chromeMat);
          br.position.set(side * (backW * 0.34), 0.14, -backT * 0.52);
          backPivot.add(br);
        }
        group.add(backPivot);

        // 3. Thick polished-chrome tubular arched front legs curving into horizontal armrests + flared rear legs!
        for (const side of [-1, 1] as const) {
          const sx = side * armX;
          const frontLegCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(sx, 0.015, 0.275),
            new THREE.Vector3(sx, 0.28, 0.255),
            new THREE.Vector3(sx, 0.565, 0.235),
            new THREE.Vector3(sx, 0.642, 0.175),
            new THREE.Vector3(sx, armY, 0.08),
            new THREE.Vector3(sx, armY, -0.255),
          ]);
          const frontTube = new THREE.Mesh(
            new THREE.TubeGeometry(frontLegCurve, 14, tubeR, 6, false),
            chromeMat,
          );
          group.add(frontTube);

          // Exposed gleaming rounded chrome rear end peg protruding behind padded armrest sleeve
          const rearCap = new THREE.Mesh(new THREE.SphereGeometry(tubeR, 6, 4), chromeMat);
          rearCap.position.set(sx, armY, -0.255);
          group.add(rearCap);

          // Slightly backward-flaring rear chrome tubular leg welded under the armrest & descending to rubber foot
          const rearLegCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(sx, armY - 0.008, -0.175),
            new THREE.Vector3(sx, seatH - 0.06, -0.215),
            new THREE.Vector3(sx, 0.19, -0.28),
            new THREE.Vector3(sx, 0.015, -0.325),
          ]);
          const rearTube = new THREE.Mesh(
            new THREE.TubeGeometry(rearLegCurve, 8, tubeR * 0.94, 6, false),
            chromeMat,
          );
          group.add(rearTube);

          // Black padded leather armrest sleeve wrapped smoothly over horizontal section of chrome tube
          const sleeve = new THREE.Mesh(
            new RoundedBoxGeometry(0.048, 0.044, 0.295, 1, 0.018),
            leatherMat,
          );
          sleeve.position.set(sx, armY + 0.004, -0.045);
          sleeve.castShadow = !ghost;
          group.add(sleeve);

          // Subtle side chrome bracket strut connecting arched legs right into under-seat rails
          const sideRail = new THREE.Mesh(
            new THREE.CylinderGeometry(0.012, 0.012, 0.48, 6),
            chromeMat,
          );
          sideRail.rotation.x = Math.PI / 2;
          sideRail.position.set(sx, seatH - seatT * 0.62, 0.015);
          group.add(sideRail);

          // Black rubber floor glide caps on front & rear feet
          const fCap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.021, 0.026, 6), rubberMat);
          fCap.position.set(sx, 0.013, 0.275);
          const rCap = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.02, 0.026, 6), rubberMat);
          rCap.position.set(sx, 0.013, -0.325);
          group.add(fCap, rCap);
        }

        // Dual polished-chrome under-seat crossbars tying left & right tubular frames together
        for (const cz of [0.165, -0.145]) {
          const bar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.012, 0.012, armX * 2, 6),
            chromeMat,
          );
          bar.rotation.z = Math.PI / 2;
          bar.position.set(0, seatH - seatT * 0.62, cz);
          group.add(bar);
        }
        // Keep visitor chair compact & true-to-scale beside avatars & student desks (~0.49m wide × 0.86m tall)
        const tuftRig = new THREE.Group();
        while (group.children.length > 0) tuftRig.add(group.children[0]);
        tuftRig.scale.set(0.76, 0.87, 0.78);
        group.add(tuftRig);
        break;
      }

      case 'tablet_chair': {
        // Classic Iranian student tablet-arm chair (wood seat/backrest/paddle tablet + royal blue steel tube frame)
        // Wrapped in chairRig so both legacy saved (36×38) & default (50×54) chairs render full-size (~0.68×0.89×0.94m)
        // and respond cleanly to +/- resize controls in World Builder!
        const chairRig = new THREE.Group();
        const frameHex = item.color ?? '#1648A0';
        const woodHex = item.accent ?? '#BE7F4C';
        const frameMat = std(frameHex, 0.34, 0.44);
        const woodMat = this.makeWoodMaterial(woodHex, ghost, 0.42);
        const capMat = std('#181A1E', 0.88, 0.04);
        const rivetMat = std('#D6DCE2', 0.2, 0.9);
        const tubeR = 0.0108;

        // Unit dimensions scaled by chairRig below (~0.58m seat, ~0.68m w/ tablet, ~0.94m tall)
        const halfW = 0.195;
        const seatY = 0.42;

        // 1. Gently contoured laminated beech plywood seat (soft waterfall front + slight saddle dip)
        const seatShape = new THREE.Shape();
        seatShape.moveTo(-0.185, 0.165);
        seatShape.quadraticCurveTo(0, 0.18, 0.185, 0.165);
        seatShape.quadraticCurveTo(0.205, 0.16, 0.202, 0.0);
        seatShape.quadraticCurveTo(0.198, -0.175, 0.145, -0.198);
        seatShape.quadraticCurveTo(0, -0.228, -0.145, -0.198);
        seatShape.quadraticCurveTo(-0.198, -0.175, -0.202, 0.0);
        seatShape.quadraticCurveTo(-0.205, 0.16, -0.185, 0.165);
        const seatGeo = new THREE.ExtrudeGeometry(seatShape, {
          depth: 0.013,
          bevelEnabled: true,
          bevelThickness: 0.003,
          bevelSize: 0.003,
          bevelSegments: 1,
          curveSegments: 7,
        });
        seatGeo.rotateX(-Math.PI / 2);
        // Subtle ergonomic bucket curve along Z (dipped rear, gentle waterfall drop at front +Z)
        const sPos = seatGeo.attributes.position;
        for (let i = 0; i < sPos.count; i++) {
          const pz = sPos.getZ(i);
          const px = sPos.getX(i);
          const sag = -0.014 * Math.max(0, 1 - (pz * 4.2) ** 2) + 0.022 * (px * px) * 14;
          const drop = pz > 0.11 ? -0.095 * (pz - 0.11) : 0;
          sPos.setY(i, sPos.getY(i) + sag + drop);
        }
        seatGeo.computeVertexNormals();
        const seatMesh = new THREE.Mesh(seatGeo, woodMat);
        seatMesh.position.set(0, seatY, 0.005);
        seatMesh.castShadow = !ghost;
        seatMesh.receiveShadow = !ghost;
        chairRig.add(seatMesh);

        // 2. Curved laminated beech plywood backrest with gently arched top/bottom edges & 4 tiny rivets
        const backPivot = new THREE.Group();
        backPivot.position.set(0, 0.675, -0.246);
        backPivot.rotation.x = -0.185;

        const backW = 0.375;
        const backH = 0.168;
        const backGeo = new THREE.BoxGeometry(backW, backH, 0.014, 14, 4, 1);
        const bPos = backGeo.attributes.position;
        for (let i = 0; i < bPos.count; i++) {
          const px = bPos.getX(i);
          const py = bPos.getY(i);
          const xn = px / (backW / 2);
          // Concave wrap embracing the student's back (+Z toward front)
          const curveZ = 0.036 * (xn * xn);
          // Gently arched upper crown & softly tapered corners matching the photo
          const crownY = py > 0 ? 0.014 * (1 - xn * xn) - 0.01 * Math.pow(Math.abs(xn), 4) : 0.006 * (1 - xn * xn);
          bPos.setZ(i, bPos.getZ(i) + curveZ);
          bPos.setY(i, py + crownY);
        }
        backGeo.computeVertexNormals();
        const backMesh = new THREE.Mesh(backGeo, woodMat);
        backMesh.castShadow = !ghost;
        backMesh.receiveShadow = !ghost;
        backPivot.add(backMesh);

        // 4 subtle silver mounting rivets near left & right frame uprights
        for (const rx of [-backW * 0.43, backW * 0.43]) {
          for (const ry of [-0.042, 0.042]) {
            const riv = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 4, 4), rivetMat);
            riv.position.set(rx, ry, 0.036);
            backPivot.add(riv);
          }
        }
        chairRig.add(backPivot);

        // 3. Continuous royal blue powder-coated steel tubular frame (front legs -> seat rails -> backrest uprights + rear legs!)
        for (const side of [-1, 1] as const) {
          const sx = side * halfW;
          const mainRailCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(sx, 0.01, 0.185),
            new THREE.Vector3(sx, 0.34, 0.18),
            new THREE.Vector3(sx, seatY - 0.012, 0.135),
            new THREE.Vector3(sx, seatY - 0.012, -0.14),
            new THREE.Vector3(sx, seatY + 0.035, -0.185),
            new THREE.Vector3(sx, 0.768, -0.242),
          ]);
          const mainRail = new THREE.Mesh(
            new THREE.TubeGeometry(mainRailCurve, 14, tubeR, 6, false),
            frameMat,
          );
          chairRig.add(mainRail);

          // Slightly backward-splayed rear tubular leg welded at rear seat corner
          const rearLegCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(sx + side * 0.004, seatY - 0.008, -0.168),
            new THREE.Vector3(sx + side * 0.004, 0.22, -0.205),
            new THREE.Vector3(sx + side * 0.004, 0.01, -0.232),
          ]);
          const rearLeg = new THREE.Mesh(
            new THREE.TubeGeometry(rearLegCurve, 7, tubeR * 0.96, 5, false),
            frameMat,
          );
          chairRig.add(rearLeg);

          // Small weld collar plug + top backrest cap + black plastic foot glides
          const topCap = new THREE.Mesh(new THREE.CylinderGeometry(tubeR * 1.04, tubeR * 1.04, 0.012, 6), capMat);
          topCap.rotation.x = -0.18;
          topCap.position.set(sx, 0.77, -0.242);
          const fFoot = new THREE.Mesh(new THREE.CylinderGeometry(tubeR * 1.15, tubeR * 1.2, 0.018, 6), capMat);
          fFoot.position.set(sx, 0.009, 0.185);
          const rFoot = new THREE.Mesh(new THREE.CylinderGeometry(tubeR * 1.12, tubeR * 1.18, 0.018, 6), capMat);
          rFoot.position.set(sx + side * 0.004, 0.009, -0.232);
          chairRig.add(topCap, fFoot, rFoot);
        }

        // Dual under-seat steel crossbars
        for (const cz of [0.1, -0.11]) {
          const xBar = new THREE.Mesh(
            new THREE.CylinderGeometry(tubeR * 0.78, tubeR * 0.78, halfW * 2, 5),
            frameMat,
          );
          xBar.rotation.z = Math.PI / 2;
          xBar.position.set(0, seatY - 0.015, cz);
          chairRig.add(xBar);
        }

        // 4. Right-hand curved wooden paddle writing tablet (`دسته تحریر` on sitter's right = -X facing +Z!)
        const tabY = 0.635;
        // Build in (x, -z) plane so rotateX(-PI/2) places extrusion upward (+Y) and front at +Z
        const pad = new THREE.Shape();
        pad.moveTo(-0.245, 0.155); // rear-outer near right backrest (z = -0.155)
        pad.lineTo(-0.25, -0.05); // straight narrow outer armrest edge
        pad.quadraticCurveTo(-0.268, -0.21, -0.225, -0.305); // bold rounded outer-front sweep
        pad.quadraticCurveTo(-0.145, -0.372, -0.015, -0.352); // broad rounded front desk edge
        pad.quadraticCurveTo(0.055, -0.338, 0.048, -0.255); // rounded inner tip (leaves open walk-in side!)
        pad.quadraticCurveTo(0.038, -0.185, -0.06, -0.155); // concave inner return
        pad.quadraticCurveTo(-0.155, -0.125, -0.162, -0.02); // graceful S-curve into armrest
        pad.lineTo(-0.168, 0.148); // inner rear armrest edge
        pad.quadraticCurveTo(-0.206, 0.172, -0.245, 0.155); // rounded rear tail

        const padGeo = new THREE.ExtrudeGeometry(pad, {
          depth: 0.014,
          bevelEnabled: true,
          bevelThickness: 0.003,
          bevelSize: 0.003,
          bevelSegments: 1,
          curveSegments: 8,
        });
        padGeo.rotateX(-Math.PI / 2);
        const padMesh = new THREE.Mesh(padGeo, woodMat);
        padMesh.position.set(0, tabY, 0);
        padMesh.castShadow = !ghost;
        padMesh.receiveShadow = !ghost;
        chairRig.add(padMesh);

        // Signature royal blue curved U-loop support tube bolted underneath the writing tablet
        const uLoopCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.205, tabY - 0.011, -0.145),
          new THREE.Vector3(-0.212, tabY - 0.011, 0.1),
          new THREE.Vector3(-0.224, tabY - 0.011, 0.255),
          new THREE.Vector3(-0.17, tabY - 0.011, 0.318),
          new THREE.Vector3(-0.05, tabY - 0.011, 0.312),
          new THREE.Vector3(0.008, tabY - 0.011, 0.265),
        ]);
        const uLoop = new THREE.Mesh(
          new THREE.TubeGeometry(uLoopCurve, 12, tubeR * 0.88, 5, false),
          frameMat,
        );
        chairRig.add(uLoop);

        // Vertical royal blue riser strut rising from front-right leg bend up to the writing tablet + gusset bracket
        const riser = new THREE.Mesh(
          new THREE.CylinderGeometry(tubeR * 0.92, tubeR * 0.96, tabY - seatY + 0.01, 6),
          frameMat,
        );
        riser.position.set(-0.202, (tabY + seatY) / 2 - 0.005, 0.135);
        const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.028, 0.042), frameMat);
        gusset.position.set(-0.206, tabY - 0.022, 0.152);
        // Rear horizontal steel mounting bracket attaching armrest rail to right backrest upright post
        const rearBr = new THREE.Mesh(
          new THREE.CylinderGeometry(tubeR * 0.72, tubeR * 0.72, 0.088, 5),
          frameMat,
        );
        rearBr.rotation.x = Math.PI / 2;
        rearBr.position.set(-0.202, tabY - 0.014, -0.185);
        chairRig.add(riser, gusset, rearBr);

        // Enlarge both legacy saved (36×38) and new default (50×54) tablet chairs uniformly,
        // while honoring custom +/- resizing in World Builder!
        const isLegacyTablet = Math.abs(item.w - 36) <= 1 && Math.abs(item.h - 38) <= 1;
        const rw = isLegacyTablet ? 1 : Math.max(0.65, Math.min(2.4, item.w / 50));
        const rd = isLegacyTablet ? 1 : Math.max(0.65, Math.min(2.4, item.h / 54));
        const ry = Math.max(0.84, Math.min(1.85, (rw + rd) * 0.5));
        chairRig.scale.set(1.44 * rw, 1.22 * ry, 1.44 * rd);
        group.add(chairRig);
        break;
      }

      case 'rooftop_deck': {
        // Walkable insulated rooftop patio deck (isogam/mosaic + 3-sided safety parapet walls w/ stone coping + skylight!)
        const rw = Math.max(2.6, w);
        const rd = Math.max(2.2, h);
        const slabT = 0.22;
        const deckMat = this.makeStoneMaterial(item.color ?? '#666E76', ghost, 0.82);
        const parapetMat = this.makePlasterMaterial(item.accent ?? '#C5BFB5', Math.max(1.2, rw));
        const copingMat = this.makeStoneMaterial('#D8D3C9', ghost, 0.68);
        const flashMat = std('#363D45', 0.36, 0.58);

        // Main waterproofed roof slab (top flush at local y = 0 so avatars walk directly on it!)
        const slab = new THREE.Mesh(new THREE.BoxGeometry(rw, slabT, rd), deckMat);
        slab.position.set(0, -slabT / 2, 0);
        slab.castShadow = !ghost;
        slab.receiveShadow = !ghost;
        group.add(slab);

        // Dark galvanized perimeter flashing band
        const flash = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.08, 0.11, rd + 0.08), flashMat);
        flash.position.set(0, -0.055, 0);
        group.add(flash);

        // Subtle foil isogam roll seam strips across the rooftop surface
        if (!ghost) {
          const seamMat = std('#4A525A', 0.52, 0.32);
          const count = Math.max(2, Math.floor(rw / 1.15));
          for (let i = 1; i < count; i++) {
            const sx = -rw / 2 + (i / count) * rw;
            const seam = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.005, rd - 0.32), seamMat);
            seam.position.set(sx, 0.003, 0);
            group.add(seam);
          }
          // Corner cast-iron rainwater drain grate (ناودان کف‌شور)
          const drain = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.01, 0.28), flashMat);
          drain.position.set(rw / 2 - 0.55, 0.006, -rd / 2 + 0.55);
          group.add(drain);
        }

        // Low architectural safety parapet wall (0.86m) on North, West & East + partial South leaving wide stair entry!
        const pH = 0.86;
        const pT = 0.2;
        const addParapet = (px: number, pz: number, pw: number, pd: number) => {
          const wall = new THREE.Mesh(new THREE.BoxGeometry(pw, pH, pd), parapetMat);
          wall.position.set(px, pH / 2, pz);
          wall.castShadow = !ghost;
          wall.receiveShadow = !ghost;
          const cap = new THREE.Mesh(
            new RoundedBoxGeometry(pw + 0.07, 0.07, pd + 0.07, 1, 0.012),
            copingMat,
          );
          cap.position.set(px, pH + 0.032, pz);
          cap.castShadow = !ghost;
          group.add(wall, cap);
        };
        addParapet(0, -rd / 2 + pT / 2, rw, pT); // North
        addParapet(-rw / 2 + pT / 2, 0, pT, rd - pT * 2); // West
        addParapet(rw / 2 - pT / 2, 0, pT, rd - pT * 2); // East
        // South parapet with wide centered entry gap (1.75m) for staircase arrival
        const gapW = Math.min(1.8, rw * 0.42);
        const wingW = Math.max(0.35, (rw - gapW) / 2);
        if (wingW > 0.36) {
          addParapet(-rw / 2 + wingW / 2, rd / 2 - pT / 2, wingW, pT);
          addParapet(rw / 2 - wingW / 2, rd / 2 - pT / 2, wingW, pT);
        }
        break;
      }

      case 'water_tank': {
        // Tall multi-ribbed polyethylene rooftop water tank on steel frame stand with lid & pipes
        const r = Math.min(w, h) * 0.42;
        const standH = 0.42;
        const tankH = 1.52;
        const tankMat = std(item.color ?? '#DCE2E8', 0.36, 0.08);
        const steelMat = std(item.accent ?? '#46525E', 0.42, 0.72);
        const pipeMat = std('#2E5A88', 0.38, 0.25);
        const brassMat = std('#CFA44A', 0.26, 0.85);

        // Welded 4-leg steel support frame
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.06, 20), steelMat);
        ring.position.y = standH;
        group.add(ring);
        for (let i = 0; i < 4; i++) {
          const ang = (i * Math.PI) / 2 + Math.PI / 4;
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.065, standH, 0.065), steelMat);
          leg.position.set(Math.cos(ang) * r * 0.74, standH / 2, Math.sin(ang) * r * 0.74);
          leg.castShadow = !ghost;
          group.add(leg);
        }

        // Main ribbed vertical cylinder body + domed shoulder + screw manhole lid
        const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, tankH, 24), tankMat);
        body.position.y = standH + tankH / 2 + 0.03;
        body.castShadow = !ghost;
        body.receiveShadow = !ghost;
        group.add(body);
        for (const frac of [0.22, 0.48, 0.74]) {
          const rib = new THREE.Mesh(new THREE.TorusGeometry(r + 0.012, 0.022, 8, 24), tankMat);
          rib.rotation.x = Math.PI / 2;
          rib.position.y = standH + tankH * frac + 0.03;
          group.add(rib);
        }
        const dome = new THREE.Mesh(
          new THREE.CylinderGeometry(r * 0.48, r, 0.18, 24),
          tankMat,
        );
        dome.position.y = standH + tankH + 0.12;
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.34, r * 0.36, 0.1, 18), steelMat);
        lid.position.y = standH + tankH + 0.24;
        group.add(dome, lid);

        // Vertical PVC water pipe + brass ball valve
        const vPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, standH + tankH * 0.85, 10), pipeMat);
        vPipe.position.set(r + 0.06, (standH + tankH * 0.85) / 2, 0);
        const hPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 10), pipeMat);
        hPipe.rotation.z = Math.PI / 2;
        hPipe.position.set(r + 0.01, standH + 0.16, 0);
        const valve = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.03), brassMat);
        valve.position.set(r + 0.06, 0.56, 0.035);
        group.add(vPipe, hPipe, valve);
        break;
      }

      case 'ac_unit': {
        // Classic Iranian rooftop evaporative cooler (کولر آبی) with louvered straw pad vents & metal duct elbow!
        const bw = Math.max(0.95, w * 0.68);
        const bd = Math.max(0.95, h * 0.68);
        const bh = 1.02;
        const bodyMat = std(item.color ?? '#E2E5E8', 0.36, 0.35);
        const trimMat = std(item.accent ?? '#6A7A86', 0.42, 0.55);
        const padMat = std('#A58958', 0.94, 0.02); // straw پوشال behind louvers
        const ductMat = std('#B8C0C8', 0.28, 0.78);

        // Twin steel base mounting rails
        for (const sx of [-bw * 0.38, bw * 0.38]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, bd + 0.08), trimMat);
          rail.position.set(sx, 0.045, 0);
          group.add(rail);
        }
        // Main sheet-metal cube + recessed lid + bottom water basin lip
        const pan = new THREE.Mesh(new RoundedBoxGeometry(bw + 0.04, 0.14, bd + 0.04, 1, 0.012), trimMat);
        pan.position.y = 0.16;
        const box = new THREE.Mesh(new RoundedBoxGeometry(bw, bh - 0.12, bd, 1, 0.016), bodyMat);
        box.position.y = 0.16 + (bh - 0.12) / 2;
        box.castShadow = !ghost;
        box.receiveShadow = !ghost;
        const lid = new THREE.Mesh(new RoundedBoxGeometry(bw + 0.05, 0.075, bd + 0.05, 1, 0.014), bodyMat);
        lid.position.y = 0.16 + bh - 0.12 + 0.025;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), trimMat);
        cap.position.set(0, 0.16 + bh - 0.04, 0);
        group.add(pan, box, lid, cap);

        // Louvered intake vent panels with straw pads on 3 sides (West, East, North)
        const ventH = bh * 0.62;
        const ventY = 0.22 + (bh - 0.14) * 0.46;
        const addLouverPanel = (px: number, pz: number, rotY: number, pw: number) => {
          const pGrp = new THREE.Group();
          pGrp.position.set(px, ventY, pz);
          pGrp.rotation.y = rotY;
          const pad = new THREE.Mesh(new THREE.BoxGeometry(pw, ventH, 0.025), padMat);
          pGrp.add(pad);
          const slats = 7;
          for (let i = 0; i < slats; i++) {
            const sy = -ventH / 2 + ((i + 0.5) / slats) * ventH;
            const slat = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.02, 0.022, 0.036), bodyMat);
            slat.position.set(0, sy, 0.01);
            slat.rotation.x = 0.35;
            pGrp.add(slat);
          }
          group.add(pGrp);
        };
        addLouverPanel(-bw / 2 - 0.004, 0, -Math.PI / 2, bd * 0.78);
        addLouverPanel(bw / 2 + 0.004, 0, Math.PI / 2, bd * 0.78);
        addLouverPanel(0, -bd / 2 - 0.004, Math.PI, bw * 0.78);

        // Front galvanized sheet-metal air duct collar & elbow (کانال کولر)
        const duct = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.52, bh * 0.44, 0.32), ductMat);
        duct.position.set(0, ventY - 0.04, bd / 2 + 0.15);
        duct.castShadow = !ghost;
        const elbow = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.5, ventY - 0.04, 0.26), ductMat);
        elbow.position.set(0, (ventY - 0.04) / 2, bd / 2 + 0.22);
        group.add(duct, elbow);
        break;
      }

      case 'kitchen_counter': {
        // Sleek pantry base cabinet + quartz countertop + doors, drawers, steel handles, cutting board & plates
        const cw = Math.max(1.1, w);
        const cd = Math.max(0.58, h * 0.58);
        const ch = 0.88;
        const cabMat = std(item.color ?? '#ECE7DE', 0.46, 0.04);
        const topMat = this.makeStoneMaterial(item.accent ?? '#524B44', ghost, 0.32);
        const kickMat = std('#2B2E33', 0.78, 0.1);
        const chrome = std('#D6DCE2', 0.16, 0.9);
        const wood = this.makeWoodMaterial('#C89B6A', ghost, 0.56);

        const kick = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.06, 0.1, cd - 0.08), kickMat);
        kick.position.set(0, 0.05, -0.02);
        const body = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.02, ch - 0.15, cd - 0.03), cabMat);
        body.position.set(0, 0.1 + (ch - 0.15) / 2, 0);
        body.castShadow = !ghost;
        body.receiveShadow = !ghost;
        const counter = new THREE.Mesh(new RoundedBoxGeometry(cw + 0.04, 0.055, cd + 0.04, 1, 0.012), topMat);
        counter.position.set(0, ch - 0.025, 0.01);
        counter.castShadow = !ghost;
        counter.receiveShadow = !ghost;
        const splash = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.04, 0.12, 0.03), topMat);
        splash.position.set(0, ch + 0.055, -cd / 2 + 0.015);
        group.add(kick, body, counter, splash);

        const doors = Math.max(2, Math.min(4, Math.round(cw / 0.58)));
        const dw = (cw - 0.06) / doors;
        for (let i = 0; i < doors; i++) {
          const dx = -((cw - 0.06) / 2) + (i + 0.5) * dw;
          // Top utility drawer
          const drawer = new THREE.Mesh(new RoundedBoxGeometry(dw - 0.02, 0.16, 0.022, 1, 0.005), cabMat);
          drawer.position.set(dx, ch - 0.145, cd / 2 - 0.005);
          const dPull = new THREE.Mesh(new THREE.BoxGeometry(Math.min(0.16, dw * 0.38), 0.014, 0.026), chrome);
          dPull.position.set(dx, ch - 0.145, cd / 2 + 0.014);
          // Lower door leaf
          const door = new THREE.Mesh(new RoundedBoxGeometry(dw - 0.02, ch - 0.36, 0.022, 1, 0.005), cabMat);
          door.position.set(dx, 0.1 + (ch - 0.36) / 2 + 0.01, cd / 2 - 0.005);
          const pull = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.15, 0.026), chrome);
          pull.position.set(dx + (i % 2 === 0 ? dw * 0.32 : -dw * 0.32), ch - 0.34, cd / 2 + 0.014);
          group.add(drawer, dPull, door, pull);
        }
        if (!ghost) {
          // Wooden cutting board + stacked porcelain plates
          const board = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.022, 0.26, 1, 0.006), wood);
          board.position.set(-cw * 0.24, ch + 0.014, 0.04);
          group.add(board);
          const plateMat = std('#FAF9F5', 0.18, 0.04);
          for (let p = 0; p < 3; p++) {
            const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.095, 0.016, 16), plateMat);
            plate.position.set(cw * 0.26, ch + 0.012 + p * 0.017, -0.02);
            group.add(plate);
          }
        }
        break;
      }

      case 'kitchen_sink': {
        // Pantry sink cabinet with recessed stainless double-bowl sink, drainboard & tall chrome gooseneck faucet!
        const cw = Math.max(1.1, w);
        const cd = Math.max(0.58, h * 0.58);
        const ch = 0.88;
        const cabMat = std(item.color ?? '#ECE7DE', 0.46, 0.04);
        const topMat = this.makeStoneMaterial('#4B4640', ghost, 0.34);
        const steel = std(item.accent ?? '#C8D0D8', 0.18, 0.88);
        const basinDark = std('#6E7780', 0.26, 0.82);
        const chrome = std('#E6ECF2', 0.1, 0.95);
        const kickMat = std('#2B2E33', 0.78, 0.1);

        const kick = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.06, 0.1, cd - 0.08), kickMat);
        kick.position.set(0, 0.05, -0.02);
        const body = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.02, ch - 0.15, cd - 0.03), cabMat);
        body.position.set(0, 0.1 + (ch - 0.15) / 2, 0);
        body.castShadow = !ghost;
        body.receiveShadow = !ghost;
        const counter = new THREE.Mesh(new RoundedBoxGeometry(cw + 0.04, 0.055, cd + 0.04, 1, 0.012), topMat);
        counter.position.set(0, ch - 0.025, 0.01);
        const splash = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.04, 0.12, 0.03), topMat);
        splash.position.set(0, ch + 0.055, -cd / 2 + 0.015);
        group.add(kick, body, counter, splash);

        // Two under-sink doors
        const dw = (cw - 0.06) / 2;
        for (const side of [-1, 1] as const) {
          const door = new THREE.Mesh(new RoundedBoxGeometry(dw - 0.02, ch - 0.2, 0.022, 1, 0.005), cabMat);
          door.position.set(side * (dw / 2), 0.1 + (ch - 0.2) / 2 + 0.01, cd / 2 - 0.005);
          const pull = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.16, 0.026), chrome);
          pull.position.set(side * 0.08, ch - 0.24, cd / 2 + 0.014);
          group.add(door, pull);
        }

        // Stainless sink rim, twin recessed bowls & ribbed drying wing
        const sinkW = Math.min(cw - 0.18, 1.05);
        const sinkRim = new THREE.Mesh(new RoundedBoxGeometry(sinkW, 0.018, cd * 0.74, 1, 0.006), steel);
        sinkRim.position.set(0, ch + 0.008, 0.02);
        const bowl = new THREE.Mesh(new THREE.BoxGeometry(sinkW * 0.46, 0.014, cd * 0.56), basinDark);
        bowl.position.set(-sinkW * 0.21, ch + 0.012, 0.02);
        const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.006, 12), std('#2A2E33', 0.4, 0.6));
        drain.position.set(-sinkW * 0.21, ch + 0.018, 0.02);
        group.add(sinkRim, bowl, drain);
        for (let r = 0; r < 5; r++) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(sinkW * 0.34, 0.006, 0.012), steel);
          rib.position.set(sinkW * 0.25, ch + 0.019, -cd * 0.2 + r * (cd * 0.1));
          group.add(rib);
        }

        // Gleaming curved chrome gooseneck faucet + mixer lever + soap bottle
        const fBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.05, 12), chrome);
        fBase.position.set(-sinkW * 0.21, ch + 0.032, -cd * 0.29);
        const faucetCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-sinkW * 0.21, ch + 0.05, -cd * 0.29),
          new THREE.Vector3(-sinkW * 0.21, ch + 0.3, -cd * 0.29),
          new THREE.Vector3(-sinkW * 0.21, ch + 0.38, -cd * 0.18),
          new THREE.Vector3(-sinkW * 0.21, ch + 0.33, -cd * 0.06),
          new THREE.Vector3(-sinkW * 0.21, ch + 0.27, -cd * 0.05),
        ]);
        const neck = new THREE.Mesh(new THREE.TubeGeometry(faucetCurve, 18, 0.012, 10, false), chrome);
        const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 8), chrome);
        lever.rotation.z = -Math.PI / 3;
        lever.position.set(-sinkW * 0.21 + 0.05, ch + 0.075, -cd * 0.29);
        group.add(fBase, neck, lever);
        if (!ghost) {
          const soap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.028, 0.032, 0.12, 12),
            std('#4A9B8E', 0.25, 0.05),
          );
          soap.position.set(-sinkW * 0.21 + 0.16, ch + 0.07, -cd * 0.28);
          const sponge = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.028, 0.05), std('#E8C443', 0.92));
          sponge.position.set(0.02, ch + 0.028, -cd * 0.24);
          group.add(soap, sponge);
        }
        break;
      }

      case 'fridge': {
        // Tall modern double-door refrigerator with chrome handles & water/ice dispenser panel
        const fw = Math.max(0.74, w * 0.62);
        const fd = Math.max(0.68, h * 0.6);
        const fh = 1.82;
        const bodyMat = std(item.color ?? '#D6DCE2', 0.24, 0.62);
        const sideMat = std(
          '#' + new THREE.Color(item.color ?? '#D6DCE2').lerp(new THREE.Color('#646C74'), 0.28).getHexString(),
          0.38,
          0.45,
        );
        const darkMat = std(item.accent ?? '#262B31', 0.3, 0.25);
        const chrome = std('#E8EEF4', 0.12, 0.94);

        const chassis = new THREE.Mesh(new RoundedBoxGeometry(fw, fh, fd - 0.06, 1, 0.018), sideMat);
        chassis.position.set(0, fh / 2 + 0.02, -0.02);
        chassis.castShadow = !ghost;
        chassis.receiveShadow = !ghost;
        // Upper fresh-food door + lower freezer door
        const topDoor = new THREE.Mesh(new RoundedBoxGeometry(fw - 0.01, fh * 0.63, 0.065, 1, 0.018), bodyMat);
        topDoor.position.set(0, fh * 0.685 + 0.02, fd / 2 - 0.025);
        topDoor.castShadow = !ghost;
        const botDoor = new THREE.Mesh(new RoundedBoxGeometry(fw - 0.01, fh * 0.34, 0.065, 1, 0.018), bodyMat);
        botDoor.position.set(0, fh * 0.175 + 0.02, fd / 2 - 0.025);
        botDoor.castShadow = !ghost;
        // Long sleek chrome bar handles
        const hTop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, fh * 0.38, 10), chrome);
        hTop.position.set(-fw * 0.39, fh * 0.62, fd / 2 + 0.036);
        const hBot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, fh * 0.22, 10), chrome);
        hBot.position.set(-fw * 0.39, fh * 0.21, fd / 2 + 0.036);
        // Water & ice dispenser alcove with subtle digital temperature strip
        const disp = new THREE.Mesh(new RoundedBoxGeometry(fw * 0.3, 0.3, 0.022, 1, 0.008), darkMat);
        disp.position.set(fw * 0.08, fh * 0.66, fd / 2 + 0.008);
        const led = new THREE.Mesh(
          new THREE.BoxGeometry(fw * 0.2, 0.032, 0.006),
          new THREE.MeshBasicMaterial({ color: '#7DD3FC' }),
        );
        led.position.set(fw * 0.08, fh * 0.66 + 0.105, fd / 2 + 0.021);
        group.add(chassis, topDoor, botDoor, hTop, hBot, disp, led);
        break;
      }

      case 'stove': {
        // Free-standing 4-burner gas range (اجاق گاز فردار) with glass lid, grates, knobs & oven window!
        const sw = Math.max(0.76, w * 0.62);
        const sd = Math.max(0.62, h * 0.6);
        const sh = 0.87;
        const bodyMat = std(item.color ?? '#F0EEE9', 0.32, 0.22);
        const ironMat = std(item.accent ?? '#24282D', 0.56, 0.58);
        const steelMat = std('#CFD6DD', 0.2, 0.86);
        const glassMat = new THREE.MeshStandardMaterial({
          color: '#1C2228',
          roughness: 0.08,
          metalness: 0.15,
          transparent: true,
          opacity: ghost ? 0.35 : 0.88,
        });

        const body = new THREE.Mesh(new RoundedBoxGeometry(sw, sh - 0.04, sd, 1, 0.014), bodyMat);
        body.position.set(0, (sh - 0.04) / 2 + 0.04, 0);
        body.castShadow = !ghost;
        body.receiveShadow = !ghost;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(sw - 0.04, 0.02, sd - 0.06), steelMat);
        deck.position.set(0, sh + 0.004, 0);
        // Upright hinged tempered-glass back lid
        const backLid = new THREE.Mesh(new THREE.BoxGeometry(sw - 0.02, 0.52, 0.02), glassMat);
        backLid.position.set(0, sh + 0.26, -sd / 2 + 0.015);
        group.add(body, deck, backLid);

        // 4 gas burners + cast-iron cross grates
        for (const bx of [-sw * 0.24, sw * 0.24]) {
          for (const bz of [-sd * 0.2, sd * 0.2]) {
            const br = bx < 0 && bz > 0 ? 0.072 : 0.056;
            const cap = new THREE.Mesh(new THREE.CylinderGeometry(br, br * 1.06, 0.024, 16), ironMat);
            cap.position.set(bx, sh + 0.022, bz);
            const gx = new THREE.Mesh(new THREE.BoxGeometry(br * 3.1, 0.016, 0.016), ironMat);
            gx.position.set(bx, sh + 0.036, bz);
            const gz = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, br * 3.1), ironMat);
            gz.position.set(bx, sh + 0.036, bz);
            group.add(cap, gx, gz);
          }
        }
        // Front control console + 5 rotary gas knobs
        const panel = new THREE.Mesh(new THREE.BoxGeometry(sw - 0.02, 0.12, 0.03), steelMat);
        panel.position.set(0, sh - 0.08, sd / 2 + 0.008);
        group.add(panel);
        for (let k = 0; k < 5; k++) {
          const kx = -sw * 0.34 + (k / 4) * sw * 0.68;
          const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.028, 12), ironMat);
          knob.rotation.x = Math.PI / 2;
          knob.position.set(kx, sh - 0.08, sd / 2 + 0.03);
          group.add(knob);
        }
        // Large oven door with tinted viewing window & brushed bar handle
        const ovenWin = new THREE.Mesh(new RoundedBoxGeometry(sw * 0.78, 0.42, 0.025, 1, 0.008), glassMat);
        ovenWin.position.set(0, 0.42, sd / 2 + 0.008);
        const ovenHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, sw * 0.68, 10), steelMat);
        ovenHandle.rotation.z = Math.PI / 2;
        ovenHandle.position.set(0, 0.66, sd / 2 + 0.044);
        group.add(ovenWin, ovenHandle);
        break;
      }

      case 'samovar': {
        // Authentic Iranian pantry Samovar & Tea Station (میز سماور برنجی با قوری چینی و استکان کمرباریک!)
        const tw = Math.max(0.95, w * 0.68);
        const td = Math.max(0.54, h * 0.62);
        const th = 0.78;
        const wood = this.makeWoodMaterial(item.color ?? '#B8956A', ghost, 0.48);
        const brass = std(item.accent ?? '#D8B25C', 0.16, 0.92);
        const china = std('#FBF9F4', 0.14, 0.06);
        const trayMat = std('#CFD5DC', 0.18, 0.88);
        const legMat = std('#2F353B', 0.44, 0.68);

        // Sturdy pantry tea table with lower shelf
        const top = new THREE.Mesh(new RoundedBoxGeometry(tw, 0.045, td, 1, 0.01), wood);
        top.position.y = th;
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(tw - 0.08, 0.028, td - 0.08), wood);
        shelf.position.y = 0.24;
        group.add(top, shelf);
        for (const lx of [-tw / 2 + 0.05, tw / 2 - 0.05]) {
          for (const lz of [-td / 2 + 0.05, td / 2 - 0.05]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.042, th, 0.042), legMat);
            leg.position.set(lx, th / 2, lz);
            leg.castShadow = !ghost;
            group.add(leg);
          }
        }

        // Classic golden-brass Persian urn samovar (left side)
        const sx = -tw * 0.22;
        const samPts = [
          new THREE.Vector2(0.095, 0),
          new THREE.Vector2(0.095, 0.03),
          new THREE.Vector2(0.048, 0.07),
          new THREE.Vector2(0.065, 0.11),
          new THREE.Vector2(0.118, 0.2),
          new THREE.Vector2(0.128, 0.29),
          new THREE.Vector2(0.102, 0.36),
          new THREE.Vector2(0.072, 0.385),
          new THREE.Vector2(0.082, 0.425),
          new THREE.Vector2(0.064, 0.445),
        ];
        const samBody = new THREE.Mesh(new THREE.LatheGeometry(samPts, 20), brass);
        samBody.position.set(sx, th + 0.022, -0.02);
        samBody.castShadow = !ghost;
        group.add(samBody);
        // Side curved brass handles + front tap spout + drip bowl
        for (const side of [-1, 1] as const) {
          const ear = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 8, 14, Math.PI), brass);
          ear.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
          ear.position.set(sx + side * 0.125, th + 0.3, -0.02);
          group.add(ear);
        }
        const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.007, 0.08, 8), brass);
        tap.rotation.x = Math.PI / 2;
        tap.position.set(sx, th + 0.2, 0.115);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.038, 14), brass);
        bowl.position.set(sx, th + 0.041, 0.13);
        group.add(tap, bowl);

        // White porcelain teapot (قوری چینی) with gold rim perched on top of the samovar crown!
        const pot = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 10), china);
        pot.scale.set(1.04, 0.86, 1.04);
        pot.position.set(sx, th + 0.515, -0.02);
        const potBand = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.004, 6, 16), brass);
        potBand.rotation.x = Math.PI / 2;
        potBand.position.set(sx, th + 0.52, -0.02);
        const potKnob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), brass);
        potKnob.position.set(sx, th + 0.585, -0.02);
        const potSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.075, 8), china);
        potSpout.rotation.z = -0.7;
        potSpout.position.set(sx + 0.072, th + 0.53, -0.02);
        group.add(pot, potBand, potKnob, potSpout);

        // Serving tray with 4 amber Persian tea glasses (استکان چای) + sugar bowl (قندان)
        if (!ghost) {
          const tx = tw * 0.2;
          const tray = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.014, 0.28, 1, 0.005), trayMat);
          tray.position.set(tx, th + 0.029, 0.02);
          group.add(tray);
          const teaMat = std('#8E2B14', 0.1, 0.05);
          for (const gx of [-0.09, 0.02]) {
            for (const gz of [-0.06, 0.06]) {
              const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.024, 0.008, 12), china);
              saucer.position.set(tx + gx, th + 0.04, 0.02 + gz);
              const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.019, 0.058, 12), teaMat);
              glass.position.set(tx + gx, th + 0.072, 0.02 + gz);
              group.add(saucer, glass);
            }
          }
          const qandan = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), china);
          qandan.position.set(tx + 0.12, th + 0.072, 0.02);
          group.add(qandan);
        }
        break;
      }

      case 'microwave': {
        // Pantry appliance cart with sleek microwave oven & cordless electric kettle
        const cw = Math.max(0.86, w * 0.66);
        const cd = Math.max(0.5, h * 0.62);
        const ch = 0.82;
        const cabMat = std(item.color ?? '#E5DFD3', 0.48);
        const darkMat = std(item.accent ?? '#2B3036', 0.3, 0.48);
        const steelMat = std('#D4DBE2', 0.18, 0.88);

        const body = new THREE.Mesh(new RoundedBoxGeometry(cw, ch, cd, 1, 0.012), cabMat);
        body.position.y = ch / 2;
        body.castShadow = !ghost;
        body.receiveShadow = !ghost;
        const top = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.03, 0.036, cd + 0.03), darkMat);
        top.position.y = ch + 0.015;
        group.add(body, top);

        // Microwave box on left side
        const mwW = cw * 0.58;
        const mw = new THREE.Mesh(new RoundedBoxGeometry(mwW, 0.31, cd * 0.72, 1, 0.01), darkMat);
        mw.position.set(-cw * 0.16, ch + 0.185, -0.02);
        mw.castShadow = !ghost;
        const mwWin = new THREE.Mesh(
          new THREE.BoxGeometry(mwW * 0.64, 0.21, 0.014),
          std('#14181D', 0.08, 0.35),
        );
        mwWin.position.set(-cw * 0.16 - mwW * 0.12, ch + 0.185, cd * 0.345);
        const mwLed = new THREE.Mesh(
          new THREE.BoxGeometry(mwW * 0.18, 0.032, 0.01),
          new THREE.MeshBasicMaterial({ color: '#4ADE80' }),
        );
        mwLed.position.set(-cw * 0.16 + mwW * 0.33, ch + 0.27, cd * 0.345);
        const mwHandle = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.19, 0.028), steelMat);
        mwHandle.position.set(-cw * 0.16 + mwW * 0.21, ch + 0.185, cd * 0.36);
        group.add(mw, mwWin, mwLed, mwHandle);

        // Cordless stainless electric kettle on right side
        const kx = cw * 0.3;
        const kBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.022, 14), darkMat);
        kBase.position.set(kx, ch + 0.042, 0);
        const kBody = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.22, 14), steelMat);
        kBody.position.set(kx, ch + 0.162, 0);
        kBody.castShadow = !ghost;
        const kHandle = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.012, 8, 12, Math.PI), darkMat);
        kHandle.rotation.z = -Math.PI / 2;
        kHandle.position.set(kx + 0.072, ch + 0.165, 0);
        group.add(kBase, kBody, kHandle);
        break;
      }

      case 'coffee_machine': {
        // Espresso & coffee bar station with commercial machine, bean hopper, steam wand & ceramic cups
        const cw = Math.max(0.88, w * 0.66);
        const cd = Math.max(0.52, h * 0.62);
        const ch = 0.84;
        const wood = this.makeWoodMaterial(item.color ?? '#7C5A3C', ghost, 0.46);
        const bodyMat = std(item.accent ?? '#262B31', 0.26, 0.62);
        const chrome = std('#E4EAF0', 0.12, 0.94);
        const mugMat = std('#FAF8F2', 0.2, 0.04);

        const cab = new THREE.Mesh(new RoundedBoxGeometry(cw, ch, cd, 1, 0.012), wood);
        cab.position.y = ch / 2;
        cab.castShadow = !ghost;
        cab.receiveShadow = !ghost;
        const top = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.03, 0.04, cd + 0.03), std('#3A342E', 0.42));
        top.position.y = ch + 0.018;
        group.add(cab, top);

        // Espresso machine housing
        const mx = -cw * 0.12;
        const mach = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.38, 0.34, 1, 0.016), bodyMat);
        mach.position.set(mx, ch + 0.22, -0.04);
        mach.castShadow = !ghost;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.14), chrome);
        head.position.set(mx, ch + 0.31, 0.11);
        const grate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.025, 0.16), chrome);
        grate.position.set(mx, ch + 0.05, 0.12);
        const portafilter = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.14, 8), bodyMat);
        portafilter.rotation.x = Math.PI / 2;
        portafilter.position.set(mx - 0.08, ch + 0.23, 0.2);
        // Bean hopper with dark coffee beans
        const hopper = new THREE.Mesh(
          new THREE.CylinderGeometry(0.068, 0.036, 0.16, 14),
          std('#3B2618', 0.35),
        );
        hopper.position.set(mx + 0.11, ch + 0.48, -0.02);
        const pwrLed = new THREE.Mesh(
          new THREE.SphereGeometry(0.01, 8, 8),
          new THREE.MeshBasicMaterial({ color: '#F59E0B' }),
        );
        pwrLed.position.set(mx + 0.17, ch + 0.34, 0.184);
        group.add(mach, head, grate, portafilter, hopper, pwrLed);

        if (!ghost) {
          // Stacked cups on top warmer & beside machine
          for (const [ux, uy, uz] of [
            [mx - 0.12, ch + 0.44, -0.04],
            [mx - 0.02, ch + 0.44, -0.04],
            [cw * 0.31, ch + 0.08, 0.02],
            [cw * 0.31, ch + 0.15, 0.02],
          ]) {
            const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.068, 12), mugMat);
            cup.position.set(ux, uy, uz);
            group.add(cup);
          }
        }
        break;
      }

      case 'upper_cabinet': {
        // Floating wall-mounted overhead kitchen cabinets (y = 1.48m..2.18m) with under-cabinet LED task strip!
        const cw = Math.max(1.0, w);
        const cd = Math.max(0.34, h * 0.56);
        const ch = 0.7;
        const baseY = 1.48;
        const cabMat = std(item.color ?? '#F2EDE4', 0.44, 0.04);
        const trimMat = std(item.accent ?? '#8C7A68', 0.52);
        const chrome = std('#D6DCE2', 0.16, 0.9);

        const box = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cd), cabMat);
        box.position.set(0, baseY + ch / 2, 0);
        box.castShadow = !ghost;
        box.receiveShadow = !ghost;
        const crown = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.04, 0.045, cd + 0.03), trimMat);
        crown.position.set(0, baseY + ch + 0.02, 0.01);
        group.add(box, crown);

        const doors = Math.max(2, Math.min(4, Math.round(cw / 0.52)));
        const dw = (cw - 0.04) / doors;
        for (let i = 0; i < doors; i++) {
          const dx = -((cw - 0.04) / 2) + (i + 0.5) * dw;
          const leaf = new THREE.Mesh(new RoundedBoxGeometry(dw - 0.018, ch - 0.04, 0.022, 1, 0.005), cabMat);
          leaf.position.set(dx, baseY + ch / 2, cd / 2 + 0.008);
          const pull = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.15, 0.024), chrome);
          pull.position.set(dx + (i % 2 === 0 ? dw * 0.34 : -dw * 0.34), baseY + 0.14, cd / 2 + 0.026);
          group.add(leaf, pull);
        }
        // Subtle warm LED light bar under the cabinet
        if (!ghost) {
          const led = new THREE.Mesh(
            new THREE.BoxGeometry(cw - 0.16, 0.012, 0.03),
            new THREE.MeshBasicMaterial({ color: '#FFF3D6' }),
          );
          led.position.set(0, baseY - 0.006, 0);
          group.add(led);
        }
        break;
      }

      case 'dining_table': {
        // Warm wooden pantry dining table with tapered dark legs, centerpiece pitcher & two cups
        const tw = Math.max(1.15, w * 0.78);
        const td = Math.max(0.76, h * 0.72);
        const th = 0.75;
        const wood = this.makeWoodMaterial(item.color ?? '#C9A47A', ghost, 0.42);
        const legMat = std(item.accent ?? '#3B424A', 0.4, 0.68);
        const top = new THREE.Mesh(new RoundedBoxGeometry(tw, 0.048, td, 1, 0.014), wood);
        top.position.y = th;
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        const apron = new THREE.Mesh(new THREE.BoxGeometry(tw - 0.14, 0.06, td - 0.14), legMat);
        apron.position.y = th - 0.05;
        group.add(top, apron);
        for (const lx of [-tw / 2 + 0.08, tw / 2 - 0.08]) {
          for (const lz of [-td / 2 + 0.08, td / 2 - 0.08]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, th - 0.02, 10), legMat);
            leg.position.set(lx, (th - 0.02) / 2, lz);
            leg.castShadow = !ghost;
            group.add(leg);
          }
        }
        if (!ghost) {
          const runner = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.34, 0.005, td - 0.04), std('#EAE2D3', 0.88));
          runner.position.y = th + 0.026;
          const matCol = std('#5B6E63', 0.86);
          const cupMat = std('#FAF8F2', 0.18);
          for (const side of [-1, 1] as const) {
            const pm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.004, 0.38), matCol);
            pm.position.set(side * (tw * 0.32), th + 0.026, 0);
            const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.072, 12), cupMat);
            cup.position.set(side * (tw * 0.28), th + 0.064, 0.1);
            group.add(pm, cup);
          }
          const pitcher = new THREE.Mesh(
            new THREE.CylinderGeometry(0.044, 0.06, 0.2, 14),
            std('#DCE8EE', 0.12, 0.08),
          );
          pitcher.position.set(0, th + 0.125, 0);
          group.add(runner, pitcher);
        }
        break;
      }

      case 'teacher_desk': {
        // Slim sculpted architectural honed-stone semi-round teacher desk (میز معلم نیم‌گرد سنگی!)
        const rawHex = item.color ?? '#CEC8BD';
        const stoneHex = rawHex.toUpperCase() === '#9C714A' ? '#CEC8BD' : rawHex;
        const baseCol = new THREE.Color(stoneHex);
        const bodyHex = '#' + baseCol.clone().lerp(new THREE.Color('#6A655D'), 0.22).getHexString();
        const darkHex = '#' + baseCol.clone().lerp(new THREE.Color('#34312C'), 0.56).getHexString();
        const seamHex = '#' + baseCol.clone().lerp(new THREE.Color('#2E2B27'), 0.42).getHexString();
        const topStone = this.makeStoneMaterial(stoneHex, ghost, 0.34);
        const bodyStone = this.makeStoneMaterial(bodyHex, ghost, 0.62);
        const darkGranite = this.makeStoneMaterial(darkHex, ghost, 0.52);
        const seamMat = std(seamHex, 0.85, 0.04);
        const bronze = std('#B99F6E', 0.28, 0.76);

        // Balanced compact footprint (even legacy wider saved items stay trim relative to depth!)
        const dw = Math.max(0.55, w);
        const dd = Math.max(0.32, h);
        const deskY = 0.75;
        const topThick = 0.068;
        const plinthH = 0.055;
        const apronH = deskY - topThick * 0.5 - plinthH;
        const rectD = dd * 0.62;
        const bowDepth = Math.min(dd * 0.38, dw * 0.32);
        const bowScaleZ = Math.max(0.16, bowDepth / (dw / 2));
        const bowZ = -dd * 0.5 + rectD;

        // 1. Honed beveled stone slab top (rectangular back + graceful compact semi-round bow toward +Z)
        const topRect = new THREE.Mesh(
          new RoundedBoxGeometry(dw, topThick, rectD, 1, 0.014),
          topStone,
        );
        topRect.position.set(0, deskY, -dd * 0.5 + rectD * 0.5);
        topRect.castShadow = !ghost;
        topRect.receiveShadow = !ghost;
        group.add(topRect);

        const topBow = new THREE.Mesh(
          new THREE.CylinderGeometry(dw / 2, dw / 2, topThick, 32, 1, false, -Math.PI / 2, Math.PI),
          topStone,
        );
        topBow.scale.set(1, 1, bowScaleZ);
        topBow.position.set(0, deskY, bowZ);
        topBow.castShadow = !ghost;
        topBow.receiveShadow = !ghost;
        group.add(topBow);

        // Subtle dark-granite under-lip reveal tucked right below the cantilevered stone slab
        const lipRect = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(0.1, dw - 0.04), 0.018, Math.max(0.06, rectD - 0.03)),
          darkGranite,
        );
        lipRect.position.set(0, deskY - topThick * 0.5 - 0.008, -dd * 0.5 + rectD * 0.5);
        group.add(lipRect);

        const lipBow = new THREE.Mesh(
          new THREE.CylinderGeometry(
            Math.max(0.08, dw / 2 - 0.02),
            Math.max(0.08, dw / 2 - 0.02),
            0.018,
            28,
            1,
            false,
            -Math.PI / 2,
            Math.PI,
          ),
          darkGranite,
        );
        lipBow.scale.set(1, 1, bowScaleZ * 0.96);
        lipBow.position.set(0, deskY - topThick * 0.5 - 0.008, bowZ);
        group.add(lipBow);

        // 2. Monolithic curved stone front modesty apron + recessed dark granite kickplate plinth
        const arcR = Math.max(0.08, dw / 2 - 0.045);
        const frontArc = new THREE.Mesh(
          new THREE.CylinderGeometry(arcR, arcR, apronH, 32, 1, false, -Math.PI / 2, Math.PI),
          bodyStone,
        );
        frontArc.scale.set(1, 1, Math.max(0.14, bowScaleZ * 0.88));
        frontArc.position.set(0, plinthH + apronH / 2, bowZ - 0.015);
        frontArc.castShadow = !ghost;
        frontArc.receiveShadow = !ghost;
        group.add(frontArc);

        const plinthArc = new THREE.Mesh(
          new THREE.CylinderGeometry(
            Math.max(0.06, arcR - 0.025),
            Math.max(0.06, arcR - 0.025),
            plinthH,
            28,
            1,
            false,
            -Math.PI / 2,
            Math.PI,
          ),
          darkGranite,
        );
        plinthArc.scale.set(1, 1, Math.max(0.12, bowScaleZ * 0.84));
        plinthArc.position.set(0, plinthH / 2, bowZ - 0.02);
        group.add(plinthArc);

        if (!ghost) {
          // Architectural vertical carved stone panel ribs along the curved front bow + horizontal bronze accent strip
          const ribCount = Math.max(5, Math.min(11, Math.round(dw * 5.2)));
          for (let r = 0; r < ribCount; r++) {
            const ang = -Math.PI * 0.42 + (r / Math.max(1, ribCount - 1)) * (Math.PI * 0.84);
            const rx = Math.sin(ang) * (arcR + 0.004);
            const rz = bowZ - 0.015 + Math.cos(ang) * arcR * Math.max(0.14, bowScaleZ * 0.88);
            const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, apronH - 0.04, 0.014), seamMat);
            seam.position.set(rx, plinthH + apronH / 2, rz);
            seam.rotation.y = ang;
            group.add(seam);
          }
          const bronzeArc = new THREE.Mesh(
            new THREE.CylinderGeometry(
              arcR + 0.005,
              arcR + 0.005,
              0.016,
              32,
              1,
              true,
              -Math.PI / 2,
              Math.PI,
            ),
            bronze,
          );
          bronzeArc.scale.set(1, 1, Math.max(0.14, bowScaleZ * 0.88));
          bronzeArc.position.set(0, plinthH + 0.055, bowZ - 0.015);
          group.add(bronzeArc);
        }

        // 3. Twin carved stone side pedestal piers with dark granite drawer fronts facing teacher (-Z)
        const pedW = Math.min(0.36, dw * 0.22);
        const pedD = Math.max(0.18, rectD * 0.9);
        const pedH = deskY - topThick * 0.5 - plinthH;
        for (const side of [-1, 1] as const) {
          const sx = side * (dw / 2 - pedW * 0.5 - 0.025);
          const sz = -dd * 0.5 + pedD * 0.5 + 0.02;
          const pedPlinth = new THREE.Mesh(
            new THREE.BoxGeometry(pedW - 0.02, plinthH, pedD - 0.02),
            darkGranite,
          );
          pedPlinth.position.set(sx, plinthH / 2, sz);
          const ped = new THREE.Mesh(
            new RoundedBoxGeometry(pedW, pedH, pedD, 1, 0.008),
            bodyStone,
          );
          ped.position.set(sx, plinthH + pedH / 2, sz);
          ped.castShadow = !ghost;
          ped.receiveShadow = !ghost;
          group.add(pedPlinth, ped);
          if (!ghost && pedW >= 0.14) {
            for (let dr = 0; dr < 3; dr++) {
              const dy = plinthH + 0.12 + dr * (pedH * 0.31);
              const front = new THREE.Mesh(
                new RoundedBoxGeometry(pedW * 0.84, pedH * 0.24, 0.018, 1, 0.004),
                darkGranite,
              );
              front.position.set(sx, dy, sz - pedD * 0.5 - 0.006);
              const pull = new THREE.Mesh(
                new THREE.BoxGeometry(Math.min(0.09, pedW * 0.38), 0.013, 0.02),
                bronze,
              );
              pull.position.set(sx, dy, sz - pedD * 0.5 - 0.018);
              group.add(front, pull);
            }
          }
        }

        if (!ghost) {
          const surfY = deskY + topThick / 2;
          const ps = Math.max(0.45, Math.min(0.88, Math.min(dw / 1.75, dd / 0.85)));

          // Slim dark-slate leather desk blotter pad in center
          const matPad = new THREE.Mesh(
            new RoundedBoxGeometry(dw * 0.36, 0.006, dd * 0.42, 1, 0.003),
            std('#2B2E33', 0.62, 0.05),
          );
          matPad.position.set(-dw * 0.02, surfY + 0.003, -dd * 0.08);
          group.add(matPad);

          // Compact classroom globe on right wing (+X)
          const gr = 0.135 * ps;
          const gx = dw * 0.34;
          const gz = dd * 0.06;
          const globeBase = new THREE.Mesh(
            new THREE.CylinderGeometry(0.075 * ps, 0.095 * ps, 0.024 * ps, 18),
            darkGranite,
          );
          globeBase.position.set(gx, surfY + 0.012 * ps, gz);
          const globeStem = new THREE.Mesh(
            new THREE.CylinderGeometry(0.012 * ps, 0.015 * ps, 0.085 * ps, 10),
            bronze,
          );
          globeStem.position.set(gx, surfY + 0.055 * ps, gz);
          const arc = new THREE.Mesh(
            new THREE.TorusGeometry(gr + 0.02 * ps, 0.008 * ps, 8, 24, Math.PI * 1.1),
            bronze,
          );
          arc.position.set(gx, surfY + 0.095 * ps + gr, gz);
          arc.rotation.z = -Math.PI / 2 - 0.36;
          const globe = new THREE.Mesh(
            new THREE.SphereGeometry(gr, 24, 18),
            new THREE.MeshStandardMaterial({
              map: this.getGlobeTex(),
              roughness: 0.34,
              metalness: 0.04,
            }),
          );
          globe.position.set(gx, surfY + 0.095 * ps + gr, gz);
          globe.rotation.z = 0.38;
          globe.rotation.y = 0.8;
          globe.castShadow = true;
          group.add(globeBase, globeStem, arc, globe);

          // Proportionally scaled brushed-aluminum laptop facing teacher (-Z)
          const lapW = 0.36 * ps;
          const lapD = 0.25 * ps;
          const alu = std('#C8CDD2', 0.25, 0.78);
          const laptopBase = new THREE.Mesh(new RoundedBoxGeometry(lapW, 0.013 * ps, lapD, 1, 0.004), alu);
          laptopBase.position.set(-dw * 0.02, surfY + 0.012 * ps, -dd * 0.08);
          const kb = new THREE.Mesh(
            new THREE.BoxGeometry(lapW * 0.84, 0.003, lapD * 0.48),
            std('#2A2D32', 0.7),
          );
          kb.position.set(-dw * 0.02, surfY + 0.019 * ps, -dd * 0.06);
          const lidH = 0.23 * ps;
          const laptopLid = new THREE.Mesh(new RoundedBoxGeometry(lapW, lidH, 0.011 * ps, 1, 0.003), alu);
          laptopLid.position.set(
            -dw * 0.02,
            surfY + 0.015 * ps + lidH * 0.47,
            -dd * 0.08 + lapD * 0.52,
          );
          laptopLid.rotation.x = -0.26;
          const screen = new THREE.Mesh(
            new THREE.PlaneGeometry(lapW * 0.9, lidH * 0.84),
            new THREE.MeshStandardMaterial({
              color: '#D8EAF6',
              emissive: '#9BC4E2',
              emissiveIntensity: mood === 'night' ? 0.85 : 0.35,
              roughness: 0.12,
            }),
          );
          screen.rotation.y = Math.PI;
          screen.position.z = -0.007 * ps;
          laptopLid.add(screen);
          group.add(laptopBase, kb, laptopLid);

          // Compact mug + pen cup + notebook stack
          const mug = new THREE.Mesh(
            new THREE.CylinderGeometry(0.036 * ps, 0.032 * ps, 0.08 * ps, 14),
            std('#F4EDE2', 0.22, 0.04),
          );
          mug.position.set(dw * 0.18, surfY + 0.04 * ps, -dd * 0.14);
          group.add(mug);

          const bW = 0.24 * ps;
          const bD = 0.18 * ps;
          const bk1 = new THREE.Mesh(new RoundedBoxGeometry(bW, 0.026 * ps, bD, 1, 0.005), std('#3B6E8C', 0.72));
          bk1.position.set(-dw * 0.32, surfY + 0.013 * ps, -dd * 0.06);
          const bk2 = new THREE.Mesh(new RoundedBoxGeometry(bW * 0.92, 0.022 * ps, bD * 0.92, 1, 0.004), std('#D97757', 0.72));
          bk2.position.set(-dw * 0.31, surfY + 0.037 * ps, -dd * 0.07);
          bk2.rotation.y = 0.14;
          group.add(bk1, bk2);

          // Sleek bronze desk lamp on left edge
          const lx = -dw * 0.35;
          const lz = dd * 0.14;
          const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.058 * ps, 0.066 * ps, 0.018 * ps, 14), bronze);
          lampBase.position.set(lx, surfY + 0.009 * ps, lz);
          const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.009 * ps, 0.011 * ps, 0.26 * ps, 8), bronze);
          lampArm.position.set(lx + 0.015 * ps, surfY + 0.14 * ps, lz - 0.015 * ps);
          lampArm.rotation.z = -0.18;
          const shade = new THREE.Mesh(
            new THREE.ConeGeometry(0.082 * ps, 0.092 * ps, 16, 1, true),
            std('#2E4A3E', 0.32, 0.35),
          );
          shade.position.set(lx + 0.06 * ps, surfY + 0.26 * ps, lz - 0.03 * ps);
          shade.rotation.z = -0.32;
          shade.material.side = THREE.DoubleSide;
          const bulb = new THREE.Mesh(
            new THREE.SphereGeometry(0.024 * ps, 10, 10),
            new THREE.MeshStandardMaterial({
              color: '#FFF9E8',
              emissive: '#FFD98E',
              emissiveIntensity: mood === 'day' ? 0.3 : 1.6,
            }),
          );
          bulb.position.set(lx + 0.06 * ps, surfY + 0.238 * ps, lz - 0.03 * ps);
          group.add(lampBase, lampArm, shade, bulb);
        }
        break;
      }

      case 'chalkboard': {
        const boardColor = item.color ?? '#264E3B';
        const frameColor = item.accent ?? '#B88D61';
        const bw = Math.max(1.8, w);
        const bh = 1.32;
        const thick = Math.max(0.08, h * 0.45);
        const centerY = 1.64;

        // Beveled solid oak outer frame
        const frameMat = this.makeWoodMaterial(frameColor, ghost, 0.48);
        const frame = new THREE.Mesh(new RoundedBoxGeometry(bw + 0.2, bh + 0.2, thick, 1, 0.02), frameMat);
        frame.position.y = centerY;
        frame.castShadow = !ghost;
        frame.receiveShadow = !ghost;
        group.add(frame);

        // Ultra-sharp 1024×448 chalkboard / whiteboard surface (+Z faces students)
        const boardTex = this.getBoardTexture(boardColor, locale);
        const isLight = isLightHex(boardColor);
        const faceMat = new THREE.MeshStandardMaterial({
          map: boardTex,
          roughness: isLight ? 0.14 : 0.86,
          metalness: isLight ? 0.05 : 0.01,
          envMapIntensity: isLight ? 1.15 : 0.35,
          transparent: ghost,
          opacity: ghost ? 0.62 : 1,
        });
        const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), faceMat);
        frontFace.position.set(0, centerY, thick / 2 + 0.008);
        frontFace.receiveShadow = !ghost;
        group.add(frontFace);
        if (!ghost && item.id) {
          this.registerBoardScreen(item, frontFace, bw, bh, faceMat);
        }

        const backFace = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), std(boardColor, 0.85));
        backFace.rotation.y = Math.PI;
        backFace.position.set(0, centerY, -(thick / 2 + 0.008));
        group.add(backFace);

        // Full-width oak/aluminum chalk tray ledge
        const tray = new THREE.Mesh(
          new RoundedBoxGeometry(bw + 0.14, 0.055, 0.18, 1, 0.012),
          frameMat,
        );
        tray.position.set(0, centerY - bh / 2 - 0.078, thick / 2 + 0.085);
        tray.castShadow = !ghost;
        group.add(tray);

        if (!ghost) {
          // Felt & wood board eraser + colored chalk sticks
          const eraserWood = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.042, 0.08, 1, 0.008), this.makeWoodMaterial('#6B4A31', false, 0.6));
          eraserWood.position.set(-bw * 0.18, centerY - bh / 2 - 0.02, thick / 2 + 0.105);
          const eraserFelt = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.024, 0.078), std('#2C2A28', 0.95));
          eraserFelt.position.set(-bw * 0.18, centerY - bh / 2 - 0.045, thick / 2 + 0.105);
          group.add(eraserWood, eraserFelt);

          const chalkColors = ['#FFFFFF', '#FFE27A', '#E67A68', '#9CD8CE'];
          chalkColors.forEach((cc, i) => {
            const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.13, 8), std(cc, 0.72));
            stick.rotation.z = Math.PI / 2;
            stick.position.set(bw * 0.08 + i * 0.19, centerY - bh / 2 - 0.036, thick / 2 + 0.11);
            group.add(stick);
          });

          // Sleek over-board architectural gallery lamp bar
          const lampBarMat = std('#2E3034', 0.3, 0.75);
          const barW = Math.min(bw * 0.65, 2.8);
          const bar = new THREE.Mesh(new RoundedBoxGeometry(barW, 0.04, 0.075, 1, 0.01), lampBarMat);
          bar.position.set(0, centerY + bh / 2 + 0.18, thick / 2 + 0.24);
          const glow = new THREE.Mesh(
            new THREE.PlaneGeometry(barW * 0.92, 0.05),
            new THREE.MeshBasicMaterial({ color: '#FFF7E4' }),
          );
          glow.rotation.x = Math.PI / 2;
          glow.position.set(0, centerY + bh / 2 + 0.158, thick / 2 + 0.24);
          for (const sx of [-barW * 0.36, barW * 0.36]) {
            const arm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.24), lampBarMat);
            arm.position.set(sx, centerY + bh / 2 + 0.18, thick / 2 + 0.12);
            group.add(arm);
          }
          group.add(bar, glow);

          // Minimalist analog classroom wall clock centered cleanly above the board!
          if (item.id === 'cls_board') {
            const clockR = 0.22;
            const clockY = centerY + bh / 2 + 0.36;
            const clockX = bw * 0.38;
            const rim = new THREE.Mesh(
              new THREE.CylinderGeometry(clockR + 0.022, clockR + 0.022, 0.045, 28),
              std('#33302C', 0.35, 0.5),
            );
            rim.rotation.x = Math.PI / 2;
            rim.position.set(clockX, clockY, thick / 2 + 0.02);
            const dial = new THREE.Mesh(
              new THREE.CircleGeometry(clockR, 28),
              new THREE.MeshStandardMaterial({ map: this.getClockTex(), roughness: 0.25 }),
            );
            dial.position.set(clockX, clockY, thick / 2 + 0.045);
            group.add(rim, dial);
          }
        }
        break;
      }

      case 'free_whiteboard': {
        // True-to-size magnetic porcelain dry-erase whiteboard (وایت‌برد آزاد با ابعاد دلخواه!)
        const boardColor = item.color ?? '#F7F9FB';
        const aluHex = item.accent ?? '#C2C8CE';
        const bw = Math.max(0.32, w);
        const bh =
          typeof item.heightM === 'number' && Number.isFinite(item.heightM)
            ? Math.max(0.28, Math.min(4.2, item.heightM))
            : 1.2;
        const bottomY =
          typeof item.mountY === 'number' && Number.isFinite(item.mountY)
            ? Math.max(0.08, Math.min(4.5, item.mountY))
            : 0.95;
        const centerY = bottomY + bh / 2;
        const railW = Math.min(0.038, Math.min(bw, bh) * 0.09);
        const panelD = 0.028;
        const innerW = Math.max(0.18, bw - railW * 2);
        const innerH = Math.max(0.18, bh - railW * 2);
        const zBase = 0;

        const aluMat = std(aluHex, 0.28, 0.72);
        const cornerCapMat = std('#4A5158', 0.55, 0.14);
        const backMat = std('#B6BCC2', 0.68, 0.38);

        // Galvanized rear backing core
        const backing = new THREE.Mesh(
          new THREE.BoxGeometry(bw - 0.008, bh - 0.008, panelD),
          backMat,
        );
        backing.position.set(0, centerY, zBase);
        backing.castShadow = !ghost;
        backing.receiveShadow = !ghost;
        group.add(backing);

        // Anodized brushed aluminum perimeter frame rails (top, bottom, left, right)
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(bw - railW, railW, panelD + 0.012), aluMat);
        topRail.position.set(0, centerY + bh / 2 - railW / 2, zBase + 0.004);
        const botRail = new THREE.Mesh(new THREE.BoxGeometry(bw - railW, railW, panelD + 0.012), aluMat);
        botRail.position.set(0, centerY - bh / 2 + railW / 2, zBase + 0.004);
        const leftRail = new THREE.Mesh(new THREE.BoxGeometry(railW, bh - railW, panelD + 0.012), aluMat);
        leftRail.position.set(-bw / 2 + railW / 2, centerY, zBase + 0.004);
        const rightRail = new THREE.Mesh(new THREE.BoxGeometry(railW, bh - railW, panelD + 0.012), aluMat);
        rightRail.position.set(bw / 2 - railW / 2, centerY, zBase + 0.004);
        group.add(topRail, botRail, leftRail, rightRail);

        // 4 signature rounded dark ABS corner protectors
        for (const sx of [-1, 1] as const) {
          for (const sy of [-1, 1] as const) {
            const cap = new THREE.Mesh(
              new RoundedBoxGeometry(railW * 1.28, railW * 1.28, panelD + 0.018, 1, railW * 0.24),
              cornerCapMat,
            );
            cap.position.set(
              sx * (bw / 2 - railW * 0.56),
              centerY + sy * (bh / 2 - railW * 0.56),
              zBase + 0.005,
            );
            group.add(cap);
          }
        }

        // Clean glossy porcelain magnetic dry-erase surface (+Z faces room)
        const isLight = isLightHex(boardColor);
        const isDarkChalk = boardColor.toUpperCase() === '#264E3B';
        const faceMat = isDarkChalk
          ? new THREE.MeshStandardMaterial({
              color: boardColor,
              roughness: 0.86,
              metalness: 0.02,
              transparent: ghost,
              opacity: ghost ? 0.65 : 1,
            })
          : new THREE.MeshStandardMaterial({
              color: boardColor,
              roughness: isLight ? 0.11 : 0.14,
              metalness: 0.03,
              envMapIntensity: 1.1,
              transparent: ghost,
              opacity: ghost ? 0.68 : 1,
            });
        const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), faceMat);
        frontFace.position.set(0, centerY, zBase + panelD / 2 + 0.003);
        frontFace.receiveShadow = !ghost;
        group.add(frontFace);
        if (!ghost && item.id) {
          this.registerBoardScreen(item, frontFace, innerW, innerH, faceMat);
        }

        // Slim snap-on aluminum marker pen tray along lower edge
        const trayW = Math.min(bw - railW * 2, Math.max(0.28, bw * 0.62));
        const trayD = 0.068;
        const tray = new THREE.Mesh(
          new RoundedBoxGeometry(trayW, 0.016, trayD, 1, 0.004),
          aluMat,
        );
        tray.position.set(0, bottomY + 0.01, zBase + panelD / 2 + trayD / 2);
        const trayLip = new THREE.Mesh(new THREE.BoxGeometry(trayW, 0.018, 0.008), aluMat);
        trayLip.position.set(0, bottomY + 0.019, zBase + panelD / 2 + trayD - 0.003);
        group.add(tray, trayLip);

        if (!ghost && trayW >= 0.34) {
          // Magnetic blue & black felt whiteboard eraser
          const erTop = new THREE.Mesh(
            new RoundedBoxGeometry(0.115, 0.022, 0.044, 1, 0.006),
            std('#1D5CA8', 0.38),
          );
          erTop.position.set(-trayW * 0.28, bottomY + 0.034, zBase + panelD / 2 + trayD * 0.5);
          const erPad = new THREE.Mesh(
            new THREE.BoxGeometry(0.112, 0.014, 0.042),
            std('#25282C', 0.95),
          );
          erPad.position.set(-trayW * 0.28, bottomY + 0.022, zBase + panelD / 2 + trayD * 0.5);
          group.add(erTop, erPad);

          // 4 dry-erase markers (blue, black, red, green) with white barrels & colored caps
          const markerCaps = ['#1D4ED8', '#1F2937', '#DC2626', '#15803D'];
          const count = trayW >= 0.72 ? 4 : 2;
          for (let m = 0; m < count; m++) {
            const mx = trayW * 0.04 + m * 0.135;
            if (mx + 0.06 > trayW * 0.46) break;
            const barrel = new THREE.Mesh(
              new THREE.CylinderGeometry(0.009, 0.009, 0.085, 8),
              std('#F8FAFC', 0.25),
            );
            barrel.rotation.z = Math.PI / 2;
            barrel.position.set(mx, bottomY + 0.026, zBase + panelD / 2 + trayD * 0.52);
            const mCap = new THREE.Mesh(
              new THREE.CylinderGeometry(0.01, 0.0095, 0.032, 8),
              std(markerCaps[m], 0.32),
            );
            mCap.rotation.z = Math.PI / 2;
            mCap.position.set(mx + 0.048, bottomY + 0.026, zBase + panelD / 2 + trayD * 0.52);
            group.add(barrel, mCap);
          }
        }
        break;
      }

      case 'locker': {
        const bodyColor = item.color ?? '#48657C';
        const trimColor = item.accent ?? '#CBD4DC';
        const lh = 1.94;
        // Satin powder-coated steel body + dark kick plinth
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.08, h - 0.04), std('#242C34', 0.6, 0.4));
        plinth.position.y = 0.04;
        group.add(plinth);
        const body = new THREE.Mesh(
          new RoundedBoxGeometry(w, lh - 0.08, h, 1, 0.016),
          std(bodyColor, 0.34, 0.56),
        );
        body.position.y = 0.08 + (lh - 0.08) / 2;
        body.castShadow = !ghost;
        body.receiveShadow = !ghost;
        group.add(body);

        if (!ghost) {
          const doors = 3;
          const dw = (w - 0.1) / doors;
          const seamMat = std('#202A34', 0.5, 0.4);
          const chromeMat = std(trimColor, 0.18, 0.88);
          for (let i = 0; i < doors; i++) {
            const dx = -w / 2 + 0.05 + dw * (i + 0.5);
            for (const side of [-1, 1]) {
              const zPos = side * (h / 2 + 0.008);
              // Raised stamped steel door face
              const doorFace = new THREE.Mesh(
                new RoundedBoxGeometry(dw - 0.04, lh - 0.18, 0.014, 1, 0.004),
                std(bodyColor, 0.3, 0.6),
              );
              doorFace.position.set(dx, 0.08 + (lh - 0.08) / 2, zPos - side * 0.004);
              group.add(doorFace);
              // Upper & lower louvered vents
              for (let v = 0; v < 4; v++) {
                const ventTop = new THREE.Mesh(new THREE.BoxGeometry(dw * 0.56, 0.018, 0.012), seamMat);
                ventTop.position.set(dx, lh * 0.86 - v * 0.044, zPos + side * 0.005);
                group.add(ventTop);
              }
              for (let v = 0; v < 2; v++) {
                const ventBot = new THREE.Mesh(new THREE.BoxGeometry(dw * 0.56, 0.018, 0.012), seamMat);
                ventBot.position.set(dx, 0.24 + v * 0.042, zPos + side * 0.005);
                group.add(ventBot);
              }
              // Recessed latch handle & numbered brass/chrome plate
              const recess = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.014), seamMat);
              recess.position.set(dx + dw * 0.31 * side, lh * 0.52, zPos + side * 0.004);
              const handle = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.1, 0.026, 1, 0.006), chromeMat);
              handle.position.set(dx + dw * 0.31 * side, lh * 0.52, zPos + side * 0.01);
              const tag = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.052, 0.01), chromeMat);
              tag.position.set(dx, lh * 0.93, zPos + side * 0.005);
              group.add(recess, handle, tag);
            }
            if (i > 0) {
              const div = new THREE.Mesh(new THREE.BoxGeometry(0.024, lh - 0.1, h + 0.02), seamMat);
              div.position.set(-w / 2 + 0.05 + dw * i, 0.08 + (lh - 0.08) / 2, 0);
              group.add(div);
            }
          }
        }
        break;
      }

      case 'flag_pole': {
        // Tall schoolyard flagpole (~6.6m) with stepped concrete plinth, rope halyard, gold finial & waving Lion & Sun flag
        const poleH = 6.6;
        const poleCol = item.color ?? '#E8ECEF';
        const goldCol = item.accent ?? '#D4A017';

        const stoneDark = std('#ABA294', 0.9, 0.02);
        const stoneLight = std('#CEC6B8', 0.86, 0.02);
        const steelMat = std(poleCol, 0.28, 0.62);
        const flangeMat = std('#4B525A', 0.38, 0.78);
        const goldMat = std(goldCol, 0.2, 0.88);
        const ropeMat = std('#E6DFD1', 0.92, 0.0);

        // Two-tier square stone courtyard pedestal with chamfered top
        const base1 = new THREE.Mesh(
          new RoundedBoxGeometry(0.76, 0.2, 0.76, 1, 0.02),
          stoneDark,
        );
        base1.position.y = 0.1;
        base1.castShadow = !ghost;
        base1.receiveShadow = !ghost;
        const base2 = new THREE.Mesh(
          new RoundedBoxGeometry(0.52, 0.18, 0.52, 1, 0.018),
          stoneLight,
        );
        base2.position.y = 0.29;
        base2.castShadow = !ghost;
        base2.receiveShadow = !ghost;

        // Bolted steel base flange collar
        const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.045, 12), flangeMat);
        flange.position.y = 0.402;
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.14, 12), flangeMat);
        collar.position.y = 0.49;

        // Tapered steel mast pole
        const mastLen = poleH - 0.38;
        const mast = new THREE.Mesh(
          new THREE.CylinderGeometry(0.036, 0.064, mastLen, 14),
          steelMat,
        );
        mast.position.y = 0.38 + mastLen / 2;
        mast.castShadow = !ghost;

        // Decorative section coupling rings along the tall school mast
        const ring1 = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.055, 12), flangeMat);
        ring1.position.y = 2.45;
        const ring2 = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.051, 0.05, 12), flangeMat);
        ring2.position.y = 4.55;

        // Gold truck pulley neck & spherical finial ball at the very top
        const pulleyNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.04, 0.09, 12), goldMat);
        pulleyNeck.position.y = poleH + 0.04;
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 10), goldMat);
        finial.position.y = poleH + 0.165;
        finial.castShadow = !ghost;

        // Halyard rope + cleat handle at ~1.35m height
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, poleH - 1.35, 5), ropeMat);
        rope.position.set(0.064, 1.35 + (poleH - 1.35) / 2, 0);
        const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.025), flangeMat);
        cleat.position.set(0.072, 1.35, 0);

        group.add(base1, base2, flange, collar, mast, ring1, ring2, pulleyNeck, finial, rope, cleat);

        // Waving Pahlavi tricolor Lion & Sun flag near top of the mast (hoisted toward +X)
        const flagW = 2.18;
        const flagH = 1.24;
        const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 14, 2);
        // Shift vertices so x=0 is anchored cleanly at the mast hoist side (+X free edge)
        flagGeo.translate(flagW / 2, 0, 0);
        const flagTex = this.getPahlaviFlagTex();
        const flagMat = ghost
          ? new THREE.MeshStandardMaterial({
              map: flagTex,
              transparent: true,
              opacity: 0.68,
              side: THREE.DoubleSide,
              roughness: 0.72,
            })
          : new THREE.MeshStandardMaterial({
              map: flagTex,
              side: THREE.DoubleSide,
              roughness: 0.72,
              metalness: 0.02,
            });
        const flagMesh = new THREE.Mesh(flagGeo, flagMat);
        const flagCenterY = poleH - flagH / 2 - 0.12;
        flagMesh.position.set(0.05, flagCenterY, 0);
        flagMesh.castShadow = !ghost;

        // Top & bottom grommet hoist rings attaching the cloth to the rope/pole
        const topHook = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.008, 6, 10), goldMat);
        topHook.rotation.x = Math.PI / 2;
        topHook.position.set(0, flagCenterY + flagH / 2 - 0.06, 0);
        const botHook = topHook.clone();
        botHook.position.y = flagCenterY - flagH / 2 + 0.06;

        // White canvas hoist sleeve strip right along the mast edge
        const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.036, flagH + 0.01, 0.016), ropeMat);
        sleeve.position.set(0.045, flagCenterY, 0);
        group.add(flagMesh, topHook, botHook, sleeve);

        if (!ghost) {
          const posAttr = flagGeo.attributes.position as THREE.BufferAttribute;
          const baseX = new Float32Array(posAttr.count);
          const baseY = new Float32Array(posAttr.count);
          for (let i = 0; i < posAttr.count; i++) {
            baseX[i] = posAttr.getX(i);
            baseY[i] = posAttr.getY(i);
          }
          // Deterministic per-pole phase so multiple yard flags flutter naturally out of sync
          let hash = 0;
          for (let i = 0; i < item.id.length; i++) hash = (hash * 31 + item.id.charCodeAt(i)) | 0;
          this.wavingFlags.push({
            mesh: flagMesh,
            baseX,
            baseY,
            width: flagW,
            phase: (Math.abs(hash) % 628) * 0.01,
          });
        }
        break;
      }

      case 'photo_frame': {
        // Custom wall-mounted framed artwork anchored FLUSH against local -h/2 (wall face), facing +Z.
        const fw = Math.max(0.32, w);
        const fh =
          typeof item.heightM === 'number' && Number.isFinite(item.heightM) && item.heightM >= 0.2
            ? Math.min(3.2, item.heightM)
            : Number((fw * 0.75).toFixed(2));
        const cyFrame =
          typeof item.mountY === 'number' && Number.isFinite(item.mountY)
            ? item.mountY + fh * 0.5
            : 1.55;
        const wallFaceZ = -h * 0.5;

        // Frame molding thickness scales subtly with overall frame size
        const minDim = Math.min(fw, fh);
        const rimW = Math.max(0.028, Math.min(0.085, minDim * 0.062));
        const frameDepth = Math.max(0.026, Math.min(0.052, minDim * 0.036));
        const frameHex = item.color ?? '#4B3222';
        const isMetallicFinish =
          PHOTO_FRAME_FINISHES.some(
            (p) => p.metallic && p.hex.toLowerCase() === frameHex.toLowerCase(),
          ) || frameHex.toLowerCase() === '#d4af37';

        const frameMat = new THREE.MeshStandardMaterial({
          color: frameHex,
          roughness: isMetallicFinish ? 0.26 : 0.48,
          metalness: isMetallicFinish ? 0.78 : 0.06,
          transparent: ghost,
          opacity: ghost ? 0.78 : 1,
        });
        const frameInnerLipMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(frameHex).multiplyScalar(isMetallicFinish ? 0.88 : 0.74),
          roughness: isMetallicFinish ? 0.22 : 0.55,
          metalness: isMetallicFinish ? 0.82 : 0.08,
          transparent: ghost,
          opacity: ghost ? 0.78 : 1,
        });

        // Subtle recessed wall-contact backing plate (gives crisp shadow rim and zero wall gap)
        const backGeo = new THREE.BoxGeometry(fw - 0.008, fh - 0.008, 0.01);
        const backMat = new THREE.MeshStandardMaterial({
          color: '#25211D',
          roughness: 0.9,
          metalness: 0.0,
          transparent: ghost,
          opacity: ghost ? 0.65 : 1,
        });
        const backMesh = new THREE.Mesh(backGeo, backMat);
        backMesh.position.set(0, cyFrame, wallFaceZ + 0.006);
        backMesh.castShadow = !ghost;
        backMesh.receiveShadow = !ghost;
        group.add(backMesh);

        // 4 outer molded frame rails (top, bottom, left, right)
        const zRail = wallFaceZ + frameDepth * 0.5 + 0.004;
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(fw, rimW, frameDepth), frameMat);
        topRail.position.set(0, cyFrame + fh * 0.5 - rimW * 0.5, zRail);
        topRail.castShadow = !ghost;
        topRail.receiveShadow = !ghost;
        group.add(topRail);

        const botRail = new THREE.Mesh(new THREE.BoxGeometry(fw, rimW, frameDepth), frameMat);
        botRail.position.set(0, cyFrame - fh * 0.5 + rimW * 0.5, zRail);
        botRail.castShadow = !ghost;
        botRail.receiveShadow = !ghost;
        group.add(botRail);

        const innerSpanH = Math.max(0.08, fh - rimW * 2);
        const leftRail = new THREE.Mesh(
          new THREE.BoxGeometry(rimW, innerSpanH, frameDepth),
          frameMat,
        );
        leftRail.position.set(-fw * 0.5 + rimW * 0.5, cyFrame, zRail);
        leftRail.castShadow = !ghost;
        leftRail.receiveShadow = !ghost;
        group.add(leftRail);

        const rightRail = new THREE.Mesh(
          new THREE.BoxGeometry(rimW, innerSpanH, frameDepth),
          frameMat,
        );
        rightRail.position.set(fw * 0.5 - rimW * 0.5, cyFrame, zRail);
        rightRail.castShadow = !ghost;
        rightRail.receiveShadow = !ghost;
        group.add(rightRail);

        // Recessed inner rabbet bevel for authentic gallery molding depth
        const innerW = Math.max(0.1, fw - rimW * 2);
        const innerH = innerSpanH;
        const lipW = Math.max(0.007, rimW * 0.2);
        const lipDepth = frameDepth * 0.58;
        const zLip = wallFaceZ + lipDepth * 0.5 + 0.005;
        const addLip = (lw: number, lh: number, lx: number, ly: number) => {
          const lm = new THREE.Mesh(new THREE.BoxGeometry(lw, lh, lipDepth), frameInnerLipMat);
          lm.position.set(lx, ly, zLip);
          group.add(lm);
        };
        addLip(innerW, lipW, 0, cyFrame + innerH * 0.5 - lipW * 0.5);
        addLip(innerW, lipW, 0, cyFrame - innerH * 0.5 + lipW * 0.5);
        addLip(lipW, Math.max(0.04, innerH - lipW * 2), -innerW * 0.5 + lipW * 0.5, cyFrame);
        addLip(lipW, Math.max(0.04, innerH - lipW * 2), innerW * 0.5 - lipW * 0.5, cyFrame);

        // Optional passe-partout gallery mat border (`item.accent === 'none'` disables mat)
        const showMat = item.accent !== PHOTO_MAT_NONE;
        const matPad = showMat ? Math.max(0.02, Math.min(0.095, Math.min(innerW, innerH) * 0.085)) : 0;
        const zMat = wallFaceZ + Math.max(0.014, frameDepth * 0.42);
        if (showMat) {
          const matColor =
            typeof item.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.accent)
              ? item.accent
              : PHOTO_MAT_DEFAULT;
          const matBoard = new THREE.Mesh(
            new THREE.PlaneGeometry(innerW, innerH),
            new THREE.MeshStandardMaterial({
              color: matColor,
              roughness: 0.92,
              metalness: 0.0,
              transparent: ghost,
              opacity: ghost ? 0.78 : 1,
            }),
          );
          matBoard.position.set(0, cyFrame, zMat);
          matBoard.receiveShadow = !ghost;
          group.add(matBoard);
        }

        // Photo artwork plane with object-fit: cover UV mapping so images never stretch.
        // In view-only streaming mode, defer decoding/uploading large custom image URLs until first entering view!
        const artW = Math.max(0.08, innerW - matPad * 2);
        const artH = Math.max(0.08, innerH - matPad * 2);
        const boxAspect = artW / artH;
        const artGeo = new THREE.PlaneGeometry(artW, artH);
        const safeUrl = sanitizePhotoImageUrl(item.imageUrl);
        let artMat: THREE.MeshStandardMaterial;
        const deferDecode = Boolean(!ghost && this.deferPhotoFrameLoads && safeUrl);
        if (deferDecode && safeUrl) {
          artMat = new THREE.MeshStandardMaterial({
            color: '#E6E0D6',
            roughness: 0.7,
            metalness: 0.02,
          });
        } else {
          const texEntry = this.getPhotoFrameTexture(safeUrl);
          if (safeUrl && texEntry.loaded && !texEntry.failed) {
            this.applyCoverUv(artGeo, texEntry.aspect, boxAspect);
          } else if (safeUrl && !texEntry.loaded) {
            const onReady = () => {
              if (!texEntry.failed && artGeo.attributes.uv) {
                this.applyCoverUv(artGeo, texEntry.aspect, boxAspect);
              }
            };
            texEntry.listeners.add(onReady);
          }
          artMat = new THREE.MeshStandardMaterial({
            map: texEntry.tex,
            roughness: 0.34,
            metalness: 0.02,
            emissiveMap: texEntry.tex,
            emissive: new THREE.Color(0xffffff),
            emissiveIntensity: 0.14,
            transparent: ghost,
            opacity: ghost ? 0.84 : 1,
          });
        }
        const artMesh = new THREE.Mesh(artGeo, artMat);
        artMesh.position.set(0, cyFrame, zMat + (showMat ? 0.0025 : 0.001));
        artMesh.receiveShadow = !ghost;
        group.add(artMesh);
        if (deferDecode && safeUrl) {
          this.lazyPhotoFrames.push({
            id: item.id,
            mesh: artMesh,
            geo: artGeo,
            mat: artMat,
            url: safeUrl,
            boxAspect,
            loaded: false,
          });
        }

        // Thin hairline shadow recess around mat cutout when passe-partout is active
        if (showMat) {
          const lineMat = new THREE.MeshBasicMaterial({
            color: '#BEB7A9',
            transparent: ghost,
            opacity: ghost ? 0.75 : 1,
          });
          const tLine = 0.003;
          const zLine = zMat + 0.0016;
          const topL = new THREE.Mesh(new THREE.PlaneGeometry(artW + tLine * 2, tLine), lineMat);
          topL.position.set(0, cyFrame + artH * 0.5 + tLine * 0.5, zLine);
          group.add(topL);
          const botL = new THREE.Mesh(new THREE.PlaneGeometry(artW + tLine * 2, tLine), lineMat);
          botL.position.set(0, cyFrame - artH * 0.5 - tLine * 0.5, zLine);
          group.add(botL);
          const leftL = new THREE.Mesh(new THREE.PlaneGeometry(tLine, artH), lineMat);
          leftL.position.set(-artW * 0.5 - tLine * 0.5, cyFrame, zLine);
          group.add(leftL);
          const rightL = new THREE.Mesh(new THREE.PlaneGeometry(tLine, artH), lineMat);
          rightL.position.set(artW * 0.5 + tLine * 0.5, cyFrame, zLine);
          group.add(rightL);
        }
        break;
      }

      case 'wall_flag': {
        // Wall-mounted horizontal Lion & Sun (Pahlavi) flag anchored FLUSH against local -h/2 (wall face)!
        const fw = Math.max(1.35, w);
        const fh = fw / 1.75; // authentic 7:4 Iranian flag proportion
        const cyFlag =
          typeof item.mountY === 'number' && Number.isFinite(item.mountY)
            ? item.mountY + fh / 2
            : 1.92;
        const rodMat = std(item.color ?? '#D4A017', 0.22, 0.86);
        const bracketMat = std('#2E3238', 0.42, 0.72);
        const fringeMat = std('#E4B93B', 0.55, 0.38);

        // `snapWallMountToWall` places the wall face precisely at local z = -h/2 (with +Z pointing outward into the room).
        // Anchor mounting brackets slightly into -h/2 and hang the rod & cloth right at +2.6cm off the wall face (clears plaster with zero visible gap!).
        const wallFaceZ = -h * 0.5;
        const hangZ = wallFaceZ + 0.026;

        // Top gilded crossbar rod + ornate spherical finials + two flush wall mounting brackets
        const rodY = cyFlag + fh / 2 + 0.022;
        const rod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.018, 0.018, fw + 0.2, 10),
          rodMat,
        );
        rod.rotation.z = Math.PI / 2;
        rod.position.set(0, rodY, hangZ);
        rod.castShadow = !ghost;
        group.add(rod);

        for (const s of [-1, 1]) {
          const fin = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), rodMat);
          fin.position.set(s * (fw / 2 + 0.12), rodY, hangZ);
          const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.048, 8), rodMat);
          tip.rotation.z = s * (-Math.PI / 2);
          tip.position.set(s * (fw / 2 + 0.165), rodY, hangZ);
          // Bracket extends from inside the wall face (-0.025m) out to the hanging rod so it never floats
          const brkDepth = 0.064;
          const brk = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.034, brkDepth), bracketMat);
          brk.position.set(s * (fw * 0.4), rodY, wallFaceZ + brkDepth * 0.5 - 0.026);
          const wallPlate = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.012), rodMat);
          wallPlate.position.set(s * (fw * 0.4), rodY, wallFaceZ + 0.004);
          group.add(fin, tip, brk, wallPlate);
        }

        // Subtle sculpted hanging cloth flush against the wall (facing outward toward +Z, plus upright back face if free-placed)
        const wallFlagTex = this.getPahlaviFlagTex();
        const clothMat = ghost
          ? new THREE.MeshStandardMaterial({
              map: wallFlagTex,
              transparent: true,
              opacity: 0.72,
              roughness: 0.74,
            })
          : new THREE.MeshStandardMaterial({
              map: wallFlagTex,
              roughness: 0.74,
              metalness: 0.02,
              emissiveMap: wallFlagTex,
              emissive: new THREE.Color(0xffffff),
              emissiveIntensity: 0.12,
            });

        const buildClothFace = (zSign: 1 | -1) => {
          const geo = new THREE.PlaneGeometry(fw, fh, 12, 2);
          const pos = geo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i);
            const vy = pos.getY(i);
            const drop = Math.max(0, (fh / 2 - vy) / fh); // 0 pinned at top rod -> 1 at bottom hem
            // Gentle outward-only drape waves (never dipping back into the wall plane!)
            const fold = (0.5 + 0.5 * Math.sin((vx / fw) * Math.PI * 5.0)) * 0.014 * (0.2 + 0.8 * drop);
            pos.setZ(i, fold * zSign);
          }
          geo.computeVertexNormals();
          const m = new THREE.Mesh(geo, clothMat);
          m.position.set(0, cyFlag, hangZ + zSign * 0.006);
          if (zSign === -1) m.rotation.y = Math.PI;
          m.castShadow = !ghost;
          m.receiveShadow = !ghost;
          return m;
        };

        const core = new THREE.Mesh(new THREE.BoxGeometry(fw - 0.008, fh - 0.008, 0.008), bracketMat);
        core.position.set(0, cyFlag, hangZ);
        // Slim decorative gold bottom hem piping
        const bottomTrim = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.02, 0.024), fringeMat);
        bottomTrim.position.set(0, cyFlag - fh / 2 - 0.007, hangZ + 0.005);
        group.add(core, buildClothFace(1), buildClothFace(-1), bottomTrim);
        break;
      }

      case 'noticeboard': {
        const bw = Math.max(1.2, w);
        const bh = 1.06;
        const cyBoard = 1.62;
        const frame = new THREE.Mesh(
          new RoundedBoxGeometry(bw + 0.14, bh + 0.14, 0.075, 1, 0.014),
          this.makeWoodMaterial(item.accent ?? '#6B4E34', ghost, 0.56),
        );
        frame.position.y = cyBoard;
        frame.castShadow = !ghost;
        group.add(frame);
        const corkMat = ghost
          ? std(item.color ?? '#C69D72', 0.94)
          : new THREE.MeshStandardMaterial({
              map: this.getCorkTex(item.color ?? '#C69D72'),
              roughness: 0.94,
            });
        const cork = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.082), corkMat);
        cork.position.y = cyBoard;
        group.add(cork);

        if (!ghost) {
          const noteColors = ['#FFF8D6', '#FDE2D8', '#DDF0E4', '#DCEBF7', '#FFFFFF', '#F3E3F7'];
          const pinColors = ['#D94B43', '#3B6E8C', '#E0A83A', '#4A7C59'];
          for (let i = 0; i < 6; i++) {
            const col = i % 3;
            const row = Math.floor(i / 3);
            const nx = -bw * 0.3 + col * (bw * 0.3);
            const ny = cyBoard + (row === 0 ? 0.21 : -0.2);
            const nw = i === 4 ? 0.44 : 0.36;
            const nh = i === 1 ? 0.36 : 0.3;
            const note = new THREE.Mesh(
              new THREE.BoxGeometry(nw, nh, 0.012),
              i === 4
                ? new THREE.MeshStandardMaterial({ map: this.getRuledPaperTex(), roughness: 0.88 })
                : std(noteColors[i], 0.9),
            );
            note.position.set(nx, ny, 0.048);
            note.rotation.z = ((i % 3) - 1) * 0.065;
            group.add(note);
            const pin = new THREE.Mesh(
              new THREE.SphereGeometry(0.024, 10, 10),
              std(pinColors[i % pinColors.length], 0.22, 0.2),
            );
            pin.position.set(nx, ny + nh * 0.38, 0.058);
            group.add(pin);
          }
        }
        break;
      }

      case 'lab_table': {
        const topMat = std(item.color ?? '#2F343A', 0.28, 0.12);
        const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, h), topMat);
        top.position.y = 0.84;
        top.castShadow = !ghost;
        top.receiveShadow = !ghost;
        group.add(top);

        const cabinet = new THREE.Mesh(new THREE.BoxGeometry(w - 0.24, 0.78, h - 0.18), std('#D9D3C7', 0.65));
        cabinet.position.y = 0.39;
        cabinet.castShadow = !ghost;
        group.add(cabinet);

        if (!ghost) {
          // Small chrome faucet
          const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.32, 8), std('#D4D8DC', 0.18, 0.85));
          faucet.position.set(-w * 0.34, 1.04, -h * 0.18);
          group.add(faucet);

          // Colored translucent chemistry flasks
          const liqColors = [item.accent ?? '#4FA7B8', '#E07A52', '#5FB47A'];
          liqColors.forEach((lc, i) => {
            const flask = new THREE.Mesh(
              new THREE.ConeGeometry(0.11, 0.28, 12),
              new THREE.MeshStandardMaterial({ color: lc, transparent: true, opacity: 0.75, roughness: 0.1 }),
            );
            flask.position.set(-0.2 + i * 0.36, 1.02, 0.05 * (i % 2 ? 1 : -1));
            group.add(flask);
          });

          // Mini microscope
          const mBase = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.26), std('#F0ECE5', 0.4));
          mBase.position.set(w * 0.32, 0.91, 0);
          group.add(mBase);
          const mArm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.36, 8), std('#2B2D30', 0.35, 0.6));
          mArm.position.set(w * 0.32, 1.1, -0.02);
          mArm.rotation.x = 0.25;
          group.add(mArm);
        }
        break;
      }

      case 'water_cooler': {
        const body = new THREE.Mesh(
          new RoundedBoxGeometry(0.56, 1.02, 0.56, 1, 0.028),
          std(item.color ?? '#F4F6F8', 0.28, 0.12),
        );
        body.position.y = 0.51;
        body.castShadow = !ghost;
        body.receiveShadow = !ghost;
        group.add(body);

        const recess = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.3, 0.06, 1, 0.01), std('#252B32', 0.42));
        recess.position.set(0, 0.72, 0.268);
        const dripTray = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.025, 0.09), std('#BCC4CC', 0.24, 0.78));
        dripTray.position.set(0, 0.57, 0.29);
        group.add(recess, dripTray);

        const tapCold = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.075, 0.065, 1, 0.008), std('#2E86C1', 0.25));
        tapCold.position.set(-0.085, 0.8, 0.3);
        const tapHot = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.075, 0.065, 1, 0.008), std('#D94B43', 0.25));
        tapHot.position.set(0.085, 0.8, 0.3);
        group.add(tapCold, tapHot);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.06, 18), std('#DCE2E8', 0.3));
        collar.position.y = 1.04;
        const jug = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.21, 0.54, 24),
          new THREE.MeshStandardMaterial({
            color: item.accent ?? '#72C2E6',
            transparent: true,
            opacity: ghost ? 0.42 : 0.58,
            roughness: 0.06,
          }),
        );
        jug.position.y = 1.32;
        jug.castShadow = !ghost;
        const waterFill = new THREE.Mesh(
          new THREE.CylinderGeometry(0.2, 0.195, 0.36, 20),
          new THREE.MeshStandardMaterial({
            color: '#4CAED8',
            transparent: true,
            opacity: 0.5,
            roughness: 0.08,
          }),
        );
        waterFill.position.y = 1.24;
        group.add(collar, jug, waterFill);
        break;
      }

      case 'trash_bin': {
        const r = Math.max(0.22, w / 2);
        const bh = 0.58;
        const bin = new THREE.Mesh(
          new THREE.CylinderGeometry(r * 0.92, r * 0.72, bh, 22),
          std(item.color ?? '#4E6B82', 0.36, 0.45),
        );
        bin.position.y = bh / 2;
        bin.castShadow = !ghost;
        bin.receiveShadow = !ghost;
        const inner = new THREE.Mesh(
          new THREE.CircleGeometry(r * 0.86, 20),
          std('#1D2228', 0.95),
        );
        inner.rotation.x = -Math.PI / 2;
        inner.position.y = bh - 0.02;
        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(r * 0.9, 0.024, 10, 24),
          std('#C5CCD2', 0.22, 0.82),
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.y = bh;
        group.add(bin, inner, rim);
        break;
      }

      case 'doorway': {
        const dw = Math.max(0.96, w);
        const dh = 2.26;
        const wood = this.makeWoodMaterial(item.color ?? '#8A6340', ghost, 0.5);
        const postT = 0.11;
        const postD = Math.max(0.52, h + 0.08);
        // Left & right jambs + top transom header (open walkthrough!)
        const postGeo = new RoundedBoxGeometry(postT, dh, postD, 1, 0.012);
        const leftPost = new THREE.Mesh(postGeo, wood);
        leftPost.position.set(-dw / 2 + postT / 2, dh / 2, 0);
        const rightPost = new THREE.Mesh(postGeo, wood);
        rightPost.position.set(dw / 2 - postT / 2, dh / 2, 0);
        const header = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.08, 0.14, postD + 0.04), wood);
        header.position.set(0, dh, 0);
        leftPost.castShadow = !ghost;
        rightPost.castShadow = !ghost;
        group.add(leftPost, rightPost, header);

        // Classroom plaster lintel + frosted transom glass so the door meets the 2.92m wall/ceiling cleanly
        if (item.id.startsWith('door_') && !ghost) {
          const transomH = 0.24;
          const transomGlass = new THREE.Mesh(
            new THREE.BoxGeometry(dw - postT * 1.4, transomH, 0.08),
            new THREE.MeshStandardMaterial({
              color: '#DFEEF5',
              transparent: true,
              opacity: 0.42,
              roughness: 0.15,
            }),
          );
          transomGlass.position.set(0, dh + 0.07 + transomH / 2, 0);
          const transomBar = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.06, 0.07, postD * 0.9), wood);
          transomBar.position.set(0, dh + 0.07 + transomH, 0);
          const lintelBottom = dh + 0.07 + transomH + 0.035;
          const lintelH = Math.max(0.08, 2.92 - lintelBottom);
          const lintel = new THREE.Mesh(
            new THREE.BoxGeometry(dw + 0.02, lintelH, 0.32),
            std('#F2ECE2', 0.78),
          );
          lintel.position.set(0, lintelBottom + lintelH / 2, 0);
          const cap = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.06, 0.09, 0.36), std('#3A312A', 0.55));
          cap.position.set(0, 2.96, 0);
          group.add(transomGlass, transomBar, lintel, cap);
        }

        const baseDoorHex = item.color ?? '#8A6340';
        const leafHex =
          '#' + new THREE.Color(baseDoorHex).lerp(new THREE.Color('#FFFFFF'), 0.16).getHexString();
        const panelHex =
          '#' + new THREE.Color(baseDoorHex).lerp(new THREE.Color('#2B1D12'), 0.14).getHexString();
        const leafMat = this.makeWoodMaterial(leafHex, ghost, 0.48);
        const panelMat = this.makeWoodMaterial(panelHex, ghost, 0.56);
        const kickMat = std('#C8CDD2', 0.26, 0.82);
        const brassMat = std('#D9B46A', 0.2, 0.88);
        const isDouble = dw >= 2.25;
        const leafW = isDouble
          ? Math.max(0.65, (dw - postT * 1.82) * 0.5 - 0.006)
          : Math.max(0.7, dw - postT * 1.82);
        const leafH = dh - 0.06;

        const buildPanelLeaf = (dir: 1 | -1) => {
          const pivot = new THREE.Group();
          const slab = new THREE.Mesh(new RoundedBoxGeometry(leafW, leafH, 0.052, 1, 0.008), leafMat);
          slab.position.set(dir * (leafW / 2), leafH / 2, 0);
          slab.castShadow = !ghost;
          slab.receiveShadow = !ghost;
          pivot.add(slab);

          if (!ghost) {
            // Classic raised architectural door panels (upper + lower) + stainless kickplate
            for (const [py, ph] of [
              [leafH * 0.68, leafH * 0.38],
              [leafH * 0.27, leafH * 0.28],
            ]) {
              const pnl = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.68, ph, 0.066), panelMat);
              pnl.position.set(dir * (leafW / 2), py, 0);
              pivot.add(pnl);
            }
            const kick = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.94, 0.16, 0.058), kickMat);
            kick.position.set(dir * (leafW / 2), 0.09, 0);
            pivot.add(kick);

            // Polished brass architectural lever handles on both sides
            const hx = dir * (leafW - 0.11);
            const plate = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.15, 0.064), brassMat);
            plate.position.set(hx, dh * 0.45, 0);
            pivot.add(plate);
            for (const side of [-1, 1]) {
              const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.05, 8), brassMat);
              neck.rotation.x = Math.PI / 2;
              neck.position.set(hx, dh * 0.45, side * 0.046);
              const lever = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.018, 0.018, 1, 0.005), brassMat);
              lever.position.set(hx - dir * 0.046, dh * 0.45, side * 0.068);
              pivot.add(neck, lever);
            }
          }
          return pivot;
        };

        const leftPivot = buildPanelLeaf(1);
        leftPivot.position.set(-dw / 2 + postT * 0.9, 0, 0);
        registerDoorPivot(leftPivot, 1.32);
        group.add(leftPivot);

        if (isDouble) {
          const rightPivot = buildPanelLeaf(-1);
          rightPivot.position.set(dw / 2 - postT * 0.9, 0, 0);
          registerDoorPivot(rightPivot, -1.32);
          group.add(rightPivot);
        }
        break;
      }

      case 'single_door': {
        // Painted / modern single hinged door (slim crisp proportion, honors any door color cleanly!)
        const dw = Math.max(0.92, w);
        const dh = 2.24;
        const leafHex = item.color ?? '#EFECE6';
        const frameHex =
          '#' + new THREE.Color(leafHex).lerp(new THREE.Color('#2D2A26'), 0.22).getHexString();
        const panelHex =
          '#' + new THREE.Color(leafHex).lerp(new THREE.Color('#2D2A26'), 0.1).getHexString();
        const frameMat = std(frameHex, 0.46, 0.06);
        const leafMat = std(leafHex, 0.38, 0.05);
        const panelMat = std(panelHex, 0.44, 0.04);
        const chrome = std('#D2D7DC', 0.18, 0.88);
        const postT = 0.092;
        const postD = Math.max(0.52, h + 0.08);

        const lp = new THREE.Mesh(new RoundedBoxGeometry(postT, dh, postD, 1, 0.01), frameMat);
        lp.position.set(-dw / 2 + postT / 2, dh / 2, 0);
        const rp = new THREE.Mesh(new RoundedBoxGeometry(postT, dh, postD, 1, 0.01), frameMat);
        rp.position.set(dw / 2 - postT / 2, dh / 2, 0);
        const header = new THREE.Mesh(new RoundedBoxGeometry(dw + 0.1, 0.13, postD + 0.04, 1, 0.01), frameMat);
        header.position.set(0, dh + 0.03, 0);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(dw - postT, 0.018, postD * 0.72), chrome);
        sill.position.set(0, 0.009, 0);
        lp.castShadow = !ghost;
        rp.castShadow = !ghost;
        group.add(lp, rp, header, sill);

        // Single shaker-panel leaf with live animated hinge (open <-> closed)
        const leafW = Math.max(0.76, dw - postT * 1.84);
        const leafH = dh - 0.05;
        const pivot = new THREE.Group();
        pivot.position.set(-dw / 2 + postT * 0.92, 0, 0);
        registerDoorPivot(pivot, 1.12);

        const slab = new THREE.Mesh(new RoundedBoxGeometry(leafW, leafH, 0.052, 1, 0.008), leafMat);
        slab.position.set(leafW / 2, leafH / 2 + 0.01, 0);
        slab.castShadow = !ghost;
        slab.receiveShadow = !ghost;
        pivot.add(slab);

        if (!ghost) {
          // 3 horizontal architectural recessed shaker panels
          for (const [py, ph] of [
            [0.44, 0.56],
            [1.16, 0.52],
            [1.82, 0.44],
          ]) {
            const p = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.72, ph, 0.06), panelMat);
            p.position.set(leafW / 2, py, 0);
            pivot.add(p);
          }
          // 3 metallic barrel hinges
          for (const hy of [0.34, leafH * 0.5, leafH - 0.28]) {
            const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8), chrome);
            hinge.position.set(0.008, hy, 0.028);
            pivot.add(hinge);
          }
          // Satin chrome lever handle on both sides
          const hx = leafW - 0.1;
          const esc = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.16, 0.062), chrome);
          esc.position.set(hx, 1.0, 0);
          pivot.add(esc);
          for (const s of [-1, 1]) {
            const lever = new THREE.Mesh(new RoundedBoxGeometry(0.115, 0.02, 0.02, 1, 0.005), chrome);
            lever.position.set(hx - 0.046, 1.0, s * 0.058);
            const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.046, 8), chrome);
            neck.rotation.x = Math.PI / 2;
            neck.position.set(hx, 1.0, s * 0.038);
            pivot.add(lever, neck);
          }
        }
        group.add(pivot);
        break;
      }

      case 'iron_door': {
        // Heavy welded single iron / steel school & security door (slim single proportion, supports all custom steel colors!)
        const dw = Math.max(0.96, w);
        const dh = 2.26;
        const steelHex = item.color ?? '#3B424A';
        const frameHex =
          '#' + new THREE.Color(steelHex).lerp(new THREE.Color('#14171A'), 0.34).getHexString();
        const ribHex =
          '#' + new THREE.Color(steelHex).lerp(new THREE.Color('#14171A'), 0.18).getHexString();
        const frameMat = std(frameHex, 0.36, 0.72);
        const leafMat = std(steelHex, 0.34, 0.64);
        const ribMat = std(ribHex, 0.38, 0.7);
        const chrome = std('#D6DCE2', 0.2, 0.9);
        const glassMat = new THREE.MeshStandardMaterial({
          color: item.accent ?? '#9FB6C3',
          transparent: true,
          opacity: ghost ? 0.25 : 0.48,
          roughness: 0.18,
          metalness: 0.1,
        });
        const postT = 0.13;
        const postD = Math.max(0.54, h + 0.08);

        // Heavy boxed iron jambs + bolted steel header
        const lp = new THREE.Mesh(new THREE.BoxGeometry(postT, dh, postD), frameMat);
        lp.position.set(-dw / 2 + postT / 2, dh / 2, 0);
        const rp = new THREE.Mesh(new THREE.BoxGeometry(postT, dh, postD), frameMat);
        rp.position.set(dw / 2 - postT / 2, dh / 2, 0);
        const header = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.12, 0.16, postD + 0.06), frameMat);
        header.position.set(0, dh + 0.05, 0);
        const threshold = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.025, postD * 0.9), frameMat);
        threshold.position.set(0, 0.012, 0);
        lp.castShadow = !ghost;
        rp.castShadow = !ghost;
        header.castShadow = !ghost;
        group.add(lp, rp, header, threshold);

        // Reinforced welded steel door leaf with live animated hinge (open <-> closed)
        const leafW = Math.max(0.78, dw - postT * 1.84);
        const leafH = dh - 0.05;
        const pivot = new THREE.Group();
        pivot.position.set(-dw / 2 + postT * 0.92, 0.02, 0);
        registerDoorPivot(pivot, 1.12);

        const lowerH = leafH * 0.56;
        const lowerSheet = new THREE.Mesh(new RoundedBoxGeometry(leafW, lowerH, 0.064, 1, 0.006), leafMat);
        lowerSheet.position.set(leafW / 2, lowerH / 2, 0);
        lowerSheet.castShadow = !ghost;
        lowerSheet.receiveShadow = !ghost;
        pivot.add(lowerSheet);

        // Upper steel stile frame surrounding wired security glass lite with iron bars
        const upperH = leafH - lowerH;
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.18, 0.064), leafMat);
        topRail.position.set(leafW / 2, leafH - 0.09, 0);
        const sideW = Math.max(0.14, leafW * 0.19);
        const lStile = new THREE.Mesh(new THREE.BoxGeometry(sideW, upperH, 0.064), leafMat);
        lStile.position.set(sideW / 2, lowerH + upperH / 2, 0);
        const rStile = new THREE.Mesh(new THREE.BoxGeometry(sideW, upperH, 0.064), leafMat);
        rStile.position.set(leafW - sideW / 2, lowerH + upperH / 2, 0);
        const liteW = Math.max(0.22, leafW - sideW * 2);
        const liteH = Math.max(0.25, upperH - 0.18);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(liteW, liteH, 0.022), glassMat);
        pane.position.set(leafW / 2, lowerH + liteH / 2, 0);
        pivot.add(topRail, lStile, rStile, pane);

        if (!ghost) {
          // 3 vertical forged iron security bars over upper window lite
          for (let b = 0; b < 3; b++) {
            const bx = sideW + ((b + 1) / 4) * liteW;
            const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, liteH + 0.02, 8), frameMat);
            bar.position.set(bx, lowerH + liteH / 2, 0);
            pivot.add(bar);
          }
          // Embossed horizontal steel reinforcement ribs + heavy kickplate
          for (const ry of [0.36, 0.72, 1.06]) {
            const rib = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.86, 0.042, 0.078), ribMat);
            rib.position.set(leafW / 2, ry, 0);
            pivot.add(rib);
          }
          const kick = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.98, 0.18, 0.076), frameMat);
          kick.position.set(leafW / 2, 0.09, 0);
          pivot.add(kick);

          // Corner rivet studs
          for (const rx of [0.09, leafW - 0.09]) {
            for (const ry of [0.24, lowerH - 0.07, leafH - 0.09]) {
              const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.082, 6), chrome);
              bolt.rotation.x = Math.PI / 2;
              bolt.position.set(rx, ry, 0);
              pivot.add(bolt);
            }
          }
          // Heavy welded hinges
          for (const hy of [0.32, leafH * 0.5, leafH - 0.28]) {
            const hng = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.11, 8), frameMat);
            hng.position.set(0.008, hy, 0.036);
            pivot.add(hng);
          }
          // Industrial steel lockset & deadbolt lever
          const hx = leafW - 0.1;
          const lockBox = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.22, 0.084), frameMat);
          lockBox.position.set(hx, 1.02, 0);
          pivot.add(lockBox);
          for (const s of [-1, 1]) {
            const hdl = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.024, 0.024, 1, 0.006), chrome);
            hdl.position.set(hx - 0.048, 1.0, s * 0.068);
            const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 10), chrome);
            cyl.rotation.x = Math.PI / 2;
            cyl.position.set(hx, 1.08, s * 0.044);
            pivot.add(hdl, cyl);
          }
        }
        group.add(pivot);
        break;
      }

      case 'iron_glass_door': {
        // Painted steel / iron architectural door with a wide clear glazed window across the ENTIRE upper half
        const dw = Math.max(0.98, w);
        const dh = 2.26;
        const steelHex = item.color ?? '#34495E';
        const frameHex =
          '#' + new THREE.Color(steelHex).lerp(new THREE.Color('#12161B'), 0.3).getHexString();
        const panelHex =
          '#' + new THREE.Color(steelHex).lerp(new THREE.Color('#FFFFFF'), 0.1).getHexString();
        const frameMat = std(frameHex, 0.34, 0.72);
        const leafMat = std(steelHex, 0.32, 0.62);
        const panelMat = std(panelHex, 0.36, 0.56);
        const chrome = std('#DCE2E8', 0.16, 0.92);
        const beadMat = std('#23282E', 0.44, 0.45);
        const glassMat = ghost
          ? new THREE.MeshStandardMaterial({
              color: item.accent ?? '#C6E2EE',
              transparent: true,
              opacity: 0.24,
              roughness: 0.12,
            })
          : this.getSharedGlassMat(item.accent ?? '#C6E2EE', 0.36, 0.08);
        const postT = 0.115;
        const postD = Math.max(0.54, h + 0.08);

        // Crisp welded tubular steel jambs, top header & threshold bar
        const lp = new THREE.Mesh(new RoundedBoxGeometry(postT, dh, postD, 1, 0.008), frameMat);
        lp.position.set(-dw / 2 + postT / 2, dh / 2, 0);
        const rp = new THREE.Mesh(new RoundedBoxGeometry(postT, dh, postD, 1, 0.008), frameMat);
        rp.position.set(dw / 2 - postT / 2, dh / 2, 0);
        const header = new THREE.Mesh(
          new RoundedBoxGeometry(dw + 0.11, 0.15, postD + 0.05, 1, 0.008),
          frameMat,
        );
        header.position.set(0, dh + 0.045, 0);
        const threshold = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.022, postD * 0.84), chrome);
        threshold.position.set(0, 0.011, 0);
        lp.castShadow = !ghost;
        rp.castShadow = !ghost;
        header.castShadow = !ghost;
        group.add(lp, rp, header, threshold);

        // Animated hinged iron-and-glass leaf (solid lower half + bright panoramic upper window!)
        const leafW = Math.max(0.8, dw - postT * 1.84);
        const leafH = dh - 0.045;
        const pivot = new THREE.Group();
        pivot.position.set(-dw / 2 + postT * 0.92, 0.02, 0);
        registerDoorPivot(pivot, 1.15);

        const lowerH = leafH * 0.45;
        const upperH = leafH - lowerH;
        const stileW = Math.max(0.085, Math.min(0.115, leafW * 0.115));
        const topRailH = 0.105;
        const midRailH = 0.075;

        // Solid welded lower steel half
        const lowerSheet = new THREE.Mesh(
          new RoundedBoxGeometry(leafW, lowerH, 0.06, 1, 0.006),
          leafMat,
        );
        lowerSheet.position.set(leafW / 2, lowerH / 2, 0);
        lowerSheet.castShadow = !ghost;
        lowerSheet.receiveShadow = !ghost;
        pivot.add(lowerSheet);

        // Slim steel perimeter frame for the large upper window lite
        const midRail = new THREE.Mesh(new THREE.BoxGeometry(leafW, midRailH, 0.064), frameMat);
        midRail.position.set(leafW / 2, lowerH + midRailH / 2, 0);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(leafW, topRailH, 0.06), leafMat);
        topRail.position.set(leafW / 2, leafH - topRailH / 2, 0);
        const lStile = new THREE.Mesh(new THREE.BoxGeometry(stileW, upperH, 0.06), leafMat);
        lStile.position.set(stileW / 2, lowerH + upperH / 2, 0);
        const rStile = new THREE.Mesh(new THREE.BoxGeometry(stileW, upperH, 0.06), leafMat);
        rStile.position.set(leafW - stileW / 2, lowerH + upperH / 2, 0);
        lStile.castShadow = !ghost;
        rStile.castShadow = !ghost;
        topRail.castShadow = !ghost;

        const winBot = lowerH + midRailH;
        const winH = Math.max(0.35, leafH - topRailH - winBot);
        const winW = Math.max(0.3, leafW - stileW * 2);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.018), glassMat);
        pane.position.set(leafW / 2, winBot + winH / 2, 0);
        pivot.add(midRail, topRail, lStile, rStile, pane);

        if (!ghost) {
          // Glazing rubber gasket trim + clean architectural 2×2 iron window mullions
          for (const sz of [-1, 1]) {
            const topBead = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.02, 0.018, 0.014), beadMat);
            topBead.position.set(leafW / 2, winBot + winH - 0.009, sz * 0.026);
            const botBead = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.02, 0.018, 0.014), beadMat);
            botBead.position.set(leafW / 2, winBot + 0.009, sz * 0.026);
            pivot.add(topBead, botBead);
          }
          const vMullion = new THREE.Mesh(new THREE.BoxGeometry(0.028, winH + 0.01, 0.044), frameMat);
          vMullion.position.set(leafW / 2, winBot + winH / 2, 0);
          const hMullion = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.01, 0.026, 0.044), frameMat);
          hMullion.position.set(leafW / 2, winBot + winH * 0.5, 0);
          pivot.add(vMullion, hMullion);

          // Raised embossed rectangular steel panel on lower half + kickplate
          const relief = new THREE.Mesh(
            new RoundedBoxGeometry(leafW * 0.74, lowerH * 0.58, 0.072, 1, 0.004),
            panelMat,
          );
          relief.position.set(leafW / 2, lowerH * 0.55, 0);
          const kick = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.98, 0.15, 0.07), frameMat);
          kick.position.set(leafW / 2, 0.075, 0);
          pivot.add(relief, kick);

          // 3 heavy welded barrel hinges
          for (const hy of [0.32, leafH * 0.5, leafH - 0.28]) {
            const hng = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.1, 8), frameMat);
            hng.position.set(0.008, hy, 0.034);
            pivot.add(hng);
          }
          // Modern brushed steel lockset & lever handles on both sides (right on the waist rail)
          const hx = leafW - stileW * 0.62;
          const hyLock = lowerH - 0.04;
          const esc = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.2, 0.074), frameMat);
          esc.position.set(hx, hyLock, 0);
          pivot.add(esc);
          for (const s of [-1, 1]) {
            const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.048, 8), chrome);
            neck.rotation.x = Math.PI / 2;
            neck.position.set(hx, hyLock + 0.01, s * 0.042);
            const hdl = new THREE.Mesh(
              new RoundedBoxGeometry(0.125, 0.022, 0.022, 1, 0.005),
              chrome,
            );
            hdl.position.set(hx - 0.048, hyLock + 0.01, s * 0.064);
            const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.018, 10), chrome);
            cyl.rotation.x = Math.PI / 2;
            cyl.position.set(hx, hyLock - 0.055, s * 0.04);
            pivot.add(neck, hdl, cyl);
          }
        }
        group.add(pivot);
        break;
      }

      case 'iron_double_door': {
        // Grand Iranian school / courtyard double welded iron entrance gate door
        const dw = Math.max(2.6, w);
        const dh = 2.52;
        const steelHex = item.color ?? '#2E5A88';
        const frameHex =
          '#' + new THREE.Color(steelHex).lerp(new THREE.Color('#121519'), 0.36).getHexString();
        const trimHex =
          '#' + new THREE.Color(steelHex).lerp(new THREE.Color('#FFFFFF'), 0.12).getHexString();
        const frameMat = std(frameHex, 0.36, 0.74);
        const leafMat = std(steelHex, 0.34, 0.66);
        const trimMat = std(trimHex, 0.32, 0.62);
        const chrome = std('#D6DCE2', 0.2, 0.9);
        const glassMat = new THREE.MeshStandardMaterial({
          color: '#A9C4D1',
          transparent: true,
          opacity: ghost ? 0.2 : 0.36,
          roughness: 0.2,
        });
        const postT = 0.16;
        const postD = Math.max(0.56, h + 0.08);

        // Heavy boxed iron jamb pillars + steel header + forged transom grille
        const lp = new THREE.Mesh(new THREE.BoxGeometry(postT, dh + 0.44, postD), frameMat);
        lp.position.set(-dw / 2 + postT / 2, (dh + 0.44) / 2, 0);
        const rp = new THREE.Mesh(new THREE.BoxGeometry(postT, dh + 0.44, postD), frameMat);
        rp.position.set(dw / 2 - postT / 2, (dh + 0.44) / 2, 0);
        const header = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.16, 0.16, postD + 0.06), frameMat);
        header.position.set(0, dh + 0.04, 0);
        const topCrown = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.22, 0.12, postD + 0.1), frameMat);
        topCrown.position.set(0, dh + 0.44, 0);
        lp.castShadow = !ghost;
        rp.castShadow = !ghost;
        header.castShadow = !ghost;
        group.add(lp, rp, header, topCrown);

        if (!ghost) {
          const tBars = Math.max(8, Math.floor((dw - postT * 2) * 5));
          for (let i = 1; i < tBars; i++) {
            const bx = -dw / 2 + postT + (i / tBars) * (dw - postT * 2);
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.34, 0.028), frameMat);
            bar.position.set(bx, dh + 0.25, 0);
            group.add(bar);
          }
        }

        // Two heavy steel leaves with live animated hinges (open <-> closed flush at center)
        const leafW = Math.max(0.82, (dw - postT * 1.86) * 0.5 - 0.006);
        const leafH = dh - 0.06;
        for (const side of [-1, 1] as const) {
          const piv = new THREE.Group();
          const dir = -side;
          piv.position.set(side * (dw / 2 - postT * 0.92), 0.02, 0);
          registerDoorPivot(piv, side * -1.16);

          const lowH = leafH * 0.5;
          const lower = new THREE.Mesh(new THREE.BoxGeometry(leafW, lowH, 0.068), leafMat);
          lower.position.set(dir * (leafW / 2), lowH / 2, 0);
          lower.castShadow = !ghost;
          lower.receiveShadow = !ghost;
          const topR = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.16, 0.068), leafMat);
          topR.position.set(dir * (leafW / 2), leafH - 0.08, 0);
          const oStile = new THREE.Mesh(new THREE.BoxGeometry(0.13, leafH, 0.068), leafMat);
          oStile.position.set(dir * 0.065, leafH / 2, 0);
          const iStile = new THREE.Mesh(new THREE.BoxGeometry(0.13, leafH, 0.068), leafMat);
          iStile.position.set(dir * (leafW - 0.065), leafH / 2, 0);
          const openW = Math.max(0.25, leafW - 0.26);
          const openH = Math.max(0.3, leafH - lowH - 0.16);
          const pane = new THREE.Mesh(new THREE.BoxGeometry(openW, openH, 0.02), glassMat);
          pane.position.set(dir * (leafW / 2), lowH + openH / 2, 0);
          piv.add(lower, topR, oStile, iStile, pane);

          if (!ghost) {
            // Embossed rectangular plate relief on lower steel panel
            const relief = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.72, lowH * 0.64, 0.082), trimMat);
            relief.position.set(dir * (leafW / 2), lowH * 0.52, 0);
            const kick = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.16, 0.08), frameMat);
            kick.position.set(dir * (leafW / 2), 0.08, 0);
            piv.add(relief, kick);

            // Vertical forged iron security grille bars in upper window + mid horizontal tie bar
            const bCount = Math.max(3, Math.floor(openW * 5));
            for (let b = 1; b <= bCount; b++) {
              const bx = dir * (0.13 + (b / (bCount + 1)) * openW);
              const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, openH + 0.02, 8), frameMat);
              bar.position.set(bx, lowH + openH / 2, 0);
              piv.add(bar);
            }
            const midTie = new THREE.Mesh(new THREE.BoxGeometry(openW, 0.032, 0.044), frameMat);
            midTie.position.set(dir * (leafW / 2), lowH + openH * 0.5, 0);
            piv.add(midTie);

            // Long vertical chrome pull bars on both faces + drop latch
            for (const fz of [-1, 1]) {
              const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 8), chrome);
              pull.position.set(dir * (leafW - 0.1), lowH + 0.02, fz * 0.075);
              piv.add(pull);
            }
          }
          group.add(piv);
        }
        break;
      }

      case 'double_door': {
        const dw = Math.max(2.6, w);
        const dh = 2.48;
        const baseDblHex = item.color ?? '#7A5434';
        const dblLeafHex =
          '#' + new THREE.Color(baseDblHex).lerp(new THREE.Color('#FFFFFF'), 0.16).getHexString();
        const wood = this.makeWoodMaterial(baseDblHex, ghost, 0.46);
        const leafWood = this.makeWoodMaterial(dblLeafHex, ghost, 0.44);
        const brass = std('#D9B46A', 0.2, 0.88);
        const glassMat = ghost
          ? new THREE.MeshStandardMaterial({
              color: item.accent ?? '#B8D4DF',
              transparent: true,
              opacity: 0.25,
              roughness: 0.12,
            })
          : this.getSharedGlassMat(item.accent ?? '#B8D4DF', 0.42, 0.1);
        const postT = 0.16;
        const postD = Math.max(0.54, h + 0.08);
        const postGeo = new RoundedBoxGeometry(postT, dh, postD, 1, 0.014);
        const lp = new THREE.Mesh(postGeo, wood);
        lp.position.set(-dw / 2 + postT / 2, dh / 2, 0);
        const rp = new THREE.Mesh(postGeo, wood);
        rp.position.set(dw / 2 - postT / 2, dh / 2, 0);
        const header = new THREE.Mesh(
          new RoundedBoxGeometry(dw + 0.16, 0.2, postD + 0.08, 1, 0.015),
          wood,
        );
        header.position.set(0, dh + 0.06, 0);
        const transom = new THREE.Mesh(new THREE.BoxGeometry(dw - postT * 1.4, 0.34, 0.08), glassMat);
        transom.position.set(0, dh + 0.33, 0);
        const topCrown = new THREE.Mesh(
          new RoundedBoxGeometry(dw + 0.22, 0.14, postD + 0.12, 1, 0.014),
          wood,
        );
        topCrown.position.set(0, dh + 0.54, 0);
        lp.castShadow = !ghost;
        rp.castShadow = !ghost;
        header.castShadow = !ghost;
        group.add(lp, rp, header, transom, topCrown);

        // Two glazed school entrance leaves with live animated hinges (open <-> closed flush at center)
        const leafW = Math.max(0.75, (dw - postT * 1.9) * 0.5 - 0.006);
        const leafH = dh - 0.06;
        for (const side of [-1, 1] as const) {
          const piv = new THREE.Group();
          const dir = -side;
          // Stile & rail frame with clear glazed upper lite
          const botRail = new THREE.Mesh(new RoundedBoxGeometry(leafW, leafH * 0.42, 0.06, 1, 0.008), leafWood);
          botRail.position.set(dir * leafW / 2, leafH * 0.21, 0);
          const topRail = new THREE.Mesh(new RoundedBoxGeometry(leafW, 0.18, 0.06, 1, 0.008), leafWood);
          topRail.position.set(dir * leafW / 2, leafH - 0.09, 0);
          const outerStile = new THREE.Mesh(new THREE.BoxGeometry(0.14, leafH, 0.06), leafWood);
          outerStile.position.set(dir * 0.07, leafH / 2, 0);
          const innerStile = new THREE.Mesh(new THREE.BoxGeometry(0.14, leafH, 0.06), leafWood);
          innerStile.position.set(dir * (leafW - 0.07), leafH / 2, 0);
          const pane = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, leafW - 0.26), leafH * 0.52, 0.025), glassMat);
          pane.position.set(dir * leafW / 2, leafH * 0.67, 0);
          const kick = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.96, 0.2, 0.068), std('#C5CBD0', 0.28, 0.8));
          kick.position.set(dir * leafW / 2, 0.1, 0);
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), brass);
          bar.position.set(dir * (leafW - 0.11), leafH * 0.46, 0.07);
          botRail.castShadow = !ghost;
          piv.add(botRail, topRail, outerStile, innerStile, pane, kick, bar);
          piv.position.set(side * (dw / 2 - postT * 0.95), 0, 0);
          registerDoorPivot(piv, side === -1 ? 1.25 : -1.25);
          group.add(piv);
        }
        break;
      }

      case 'window_frame': {
        const ww = Math.max(1.2, w);
        const frameMat = std(item.color ?? '#F3EFE7', 0.52);
        const sillMat = this.makeWoodMaterial('#C8A47B', ghost, 0.48);
        const kneeMat = std('#EFEAE1', 0.85);
        const glassMat = ghost
          ? new THREE.MeshStandardMaterial({
              color: item.accent ?? '#9AC7D6',
              transparent: true,
              opacity: 0.35,
              roughness: 0.1,
            })
          : this.getSharedGlassMat(item.accent ?? '#9AC7D6', 0.4, 0.08);
        const sillY = 0.88;
        const winH = 1.56;
        const knee = new THREE.Mesh(new THREE.BoxGeometry(ww, sillY, 0.26), kneeMat);
        knee.position.set(0, sillY / 2, 0);
        const sill = new THREE.Mesh(new RoundedBoxGeometry(ww + 0.16, 0.08, 0.36, 1, 0.012), sillMat);
        sill.position.set(0, sillY + 0.03, 0);
        const header = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.08, 0.14, 0.28), frameMat);
        header.position.set(0, sillY + winH + 0.07, 0);
        const jambGeo = new THREE.BoxGeometry(0.1, winH, 0.26);
        const lj = new THREE.Mesh(jambGeo, frameMat);
        lj.position.set(-ww / 2 + 0.05, sillY + winH / 2, 0);
        const rj = new THREE.Mesh(jambGeo, frameMat);
        rj.position.set(ww / 2 - 0.05, sillY + winH / 2, 0);
        const mul = new THREE.Mesh(new THREE.BoxGeometry(0.06, winH, 0.16), frameMat);
        mul.position.set(0, sillY + winH / 2, 0);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(ww - 0.16, winH - 0.06, 0.04), glassMat);
        pane.position.set(0, sillY + winH / 2, 0);
        group.add(knee, sill, header, lj, rj, mul, pane);
        break;
      }

      case 'wall_window': {
        // Translucent live drag/hover preview for wall-only free-size framed glass window!
        const ww = Math.max(0.32, w);
        const wh =
          typeof item.heightM === 'number' && Number.isFinite(item.heightM)
            ? Math.max(0.28, Math.min(5.0, item.heightM))
            : 1.45;
        const sillY =
          typeof item.mountY === 'number' && Number.isFinite(item.mountY)
            ? Math.max(0.12, Math.min(4.8, item.mountY))
            : 0.86;
        const depth = Math.max(0.28, h + 0.09);
        const frameMat = new THREE.MeshStandardMaterial({
          color: item.color ?? '#F3EFE7',
          roughness: 0.32,
          metalness: 0.25,
          transparent: true,
          opacity: 0.9,
        });
        const glassMat = new THREE.MeshBasicMaterial({
          color: '#38BDF8',
          transparent: true,
          opacity: 0.44,
          depthWrite: false,
        });
        const cy = sillY + wh / 2;
        const pane = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.1, ww - 0.06), Math.max(0.1, wh - 0.06), depth * 0.92), glassMat);
        pane.position.set(0, cy, 0);
        const outline = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(ww + 0.02, wh + 0.02, depth + 0.02)),
          new THREE.LineBasicMaterial({ color: '#7DD3FC' }),
        );
        outline.position.set(0, cy, 0);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.14, 0.068, depth + 0.12), frameMat);
        sill.position.set(0, sillY + 0.02, 0);
        const topB = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.04, 0.056, depth), frameMat);
        topB.position.set(0, sillY + wh - 0.028, 0);
        group.add(pane, outline, sill, topB);

        const postCount = ww < 0.85 ? 2 : Math.max(3, Math.round(ww / 0.92) + 1);
        for (let i = 0; i < postCount; i++) {
          const px = -ww / 2 + (i * ww) / (postCount - 1);
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.048, wh, depth), frameMat);
          post.position.set(px, cy, 0);
          group.add(post);
        }
        if (wh >= 1.15) {
          const trans = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.04, depth * 0.96), frameMat);
          trans.position.set(0, sillY + wh * 0.73, 0);
          group.add(trans);
        }
        break;
      }

      case 'radiator_sm':
      case 'radiator_md':
      case 'radiator_lg': {
        // Classic Iranian sculpted finned aluminum/steel radiator (شوفاژ پره‌ای · fits right beneath window sills!)
        const bodyHex = item.color ?? '#F1F2F4';
        const isDark = !isLightHex(bodyHex);
        const enamelMat = new THREE.MeshStandardMaterial({
          color: bodyHex,
          roughness: isDark ? 0.34 : 0.22,
          metalness: isDark ? 0.35 : 0.16,
          transparent: ghost,
          opacity: ghost ? 0.6 : 1,
        });
        const gapHex =
          '#' + new THREE.Color(bodyHex).lerp(new THREE.Color('#1F242A'), isDark ? 0.55 : 0.44).getHexString();
        const gapMat = std(gapHex, 0.75, 0.2);
        const chromeMat = std(item.accent ?? '#C8D0D8', 0.18, 0.88);
        const brassMat = std('#CFA85A', 0.24, 0.84);
        const dialMat = std('#F8FAFC', 0.28, 0.05);

        const rw = Math.max(0.42, w);
        const radH = 0.56;
        const botY = 0.14;
        const cy = botY + radH / 2;
        const rd = 0.095;
        const finCount =
          item.kind === 'radiator_sm'
            ? Math.max(4, Math.min(14, Math.round(rw / 0.105)))
            : item.kind === 'radiator_lg'
              ? Math.max(10, Math.min(28, Math.round(rw / 0.094)))
              : Math.max(6, Math.min(20, Math.round(rw / 0.098)));
        const pitch = rw / finCount;
        const finW = Math.max(0.038, pitch * 0.78);
        const pipeReserve = 0.05;
        const coreW = Math.max(0.28, rw - pipeReserve * 2);
        const finStartX = -coreW / 2 + coreW / (finCount * 2);
        const finStep = coreW / finCount;

        // Horizontal internal upper & lower steel manifold cores linking every fin
        for (const my of [botY + 0.055, botY + radH - 0.055]) {
          const manifold = new THREE.Mesh(
            new THREE.CylinderGeometry(0.022, 0.022, coreW + 0.02, 12),
            gapMat,
          );
          manifold.rotation.z = Math.PI / 2;
          manifold.position.set(0, my, 0);
          group.add(manifold);
        }

        // Individual sculpted vertical radiator fins with rounded shoulders & front convection slots
        const finGeo = new RoundedBoxGeometry(
          Math.min(finW, finStep * 0.82),
          radH,
          rd,
          2,
          0.011,
        );
        const fluteGeo = new THREE.BoxGeometry(Math.min(finW, finStep * 0.82) * 0.44, radH - 0.12, 0.008);
        const louverGeo = new THREE.BoxGeometry(Math.min(finW, finStep * 0.82) * 0.72, 0.018, rd * 0.55);
        for (let i = 0; i < finCount; i++) {
          const fx = finStartX + i * finStep;
          const fin = new THREE.Mesh(finGeo, enamelMat);
          fin.position.set(fx, cy, 0);
          fin.castShadow = !ghost;
          fin.receiveShadow = !ghost;
          group.add(fin);

          if (!ghost) {
            const flute = new THREE.Mesh(fluteGeo, gapMat);
            flute.position.set(fx, cy, rd / 2 + 0.001);
            group.add(flute);

            const louver = new THREE.Mesh(louverGeo, enamelMat);
            louver.position.set(fx, botY + radH - 0.012, rd * 0.24);
            louver.rotation.x = -0.35;
            group.add(louver);
          }
        }

        if (!ghost) {
          // Subtle recessed rear mounting brackets attaching radiator cleanly to wall face (-Z)
          const brkOffsets = finCount >= 14 ? [-0.38, 0, 0.38] : [-0.32, 0.32];
          for (const bxFrac of brkOffsets) {
            for (const by of [botY + 0.09, botY + radH - 0.09]) {
              const brk = new THREE.Mesh(
                new THREE.BoxGeometry(0.022, 0.032, 0.068),
                std('#7A828A', 0.45, 0.65),
              );
              brk.position.set(coreW * bxFrac, by, -rd / 2 - 0.028);
              group.add(brk);
            }
          }

          // Left-side thermostatic radiator valve (TRV / شیر رادیاتور) + supply & return chrome pipes
          const leftX = -coreW / 2;
          const topPipeY = botY + radH - 0.055;
          const botPipeY = botY + 0.055;

          // Upper inlet valve body + white ribbed TRV dial + vertical chrome drop stub into wall
          const topNut = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.034, 8), brassMat);
          topNut.rotation.z = Math.PI / 2;
          topNut.position.set(leftX - 0.018, topPipeY, 0);
          const trvBody = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.038, 10), chromeMat);
          trvBody.position.set(leftX - 0.036, topPipeY + 0.016, 0);
          const trvDial = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.019, 0.044, 14), dialMat);
          trvDial.position.set(leftX - 0.036, topPipeY + 0.048, 0);
          const topWallPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.08, 8), chromeMat);
          topWallPipe.rotation.x = Math.PI / 2;
          topWallPipe.position.set(leftX - 0.036, topPipeY, -0.042);

          // Lower return lockshield valve + floor/wall pipe
          const botNut = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.034, 8), brassMat);
          botNut.rotation.z = Math.PI / 2;
          botNut.position.set(leftX - 0.018, botPipeY, 0);
          const botDrop = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, botPipeY, 8), chromeMat);
          botDrop.position.set(leftX - 0.036, botPipeY / 2, 0);
          const botWallPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.08, 8), chromeMat);
          botWallPipe.rotation.x = Math.PI / 2;
          botWallPipe.position.set(leftX - 0.036, botPipeY, -0.042);

          // Right-side chrome air bleed valve plug (شیر هواگیری)
          const bleed = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.022, 8), chromeMat);
          bleed.rotation.z = Math.PI / 2;
          bleed.position.set(coreW / 2 + 0.012, topPipeY, 0);

          group.add(topNut, trvBody, trvDial, topWallPipe, botNut, botDrop, botWallPipe, bleed);
        }
        break;
      }

      case 'stairs':
      case 'tall_stairs': {
        // Steep architectural carved stone / granite staircase with dark forged-iron handrails!
        const isTall = item.kind === 'tall_stairs';
        const sw = Math.max(1.25, w);
        const sd = Math.max(isTall ? 2.6 : 1.0, h);
        const storySpan =
          item.level === 1
            ? Math.max(LEVEL_HEIGHT_M, this.storyBaseY[2] - this.storyBaseY[1])
            : Math.max(LEVEL_HEIGHT_M, this.storyBaseY[1]);
        const totalH = isTall ? storySpan : STAIR_FLIGHT_RISE_M;
        const steps = isTall ? 16 : 6;
        const treadD = sd / steps;
        const riserH = totalH / steps;
        const baseElev = !isTall && typeof item.baseElevM === 'number' && item.baseElevM > 0.05 ? item.baseElevM : 0;
        const rawCol = item.color ?? (isTall ? '#BEB8AE' : '#C2BCB2');
        const stoneHex =
          rawCol.toUpperCase() === '#DFC7A5' || rawCol.toUpperCase() === '#D6BE99'
            ? '#C2BCB2'
            : rawCol;
        const riserHex =
          '#' + new THREE.Color(stoneHex).lerp(new THREE.Color('#5A554E'), 0.22).getHexString();
        const stringerHex =
          '#' + new THREE.Color(stoneHex).lerp(new THREE.Color('#47433E'), 0.34).getHexString();
        const nosingHex =
          '#' + new THREE.Color(stoneHex).lerp(new THREE.Color('#23211E'), 0.52).getHexString();
        const treadMat = this.makeStoneMaterial(stoneHex, ghost, 0.72);
        const riserMat = this.makeStoneMaterial(riserHex, ghost, 0.84);
        const stringerMat = this.makeStoneMaterial(stringerHex, ghost, 0.86);
        const nosingMat = std(nosingHex, 0.65, 0.08);
        const ironMat = std(item.accent ?? '#30363C', 0.34, 0.74);

        const slopeLen = Math.hypot(sd, totalH);
        const slopeAngle = Math.atan2(totalH, sd);
        const isElevatedFlight = !isTall && baseElev > 0.05;

        if (isTall || isElevatedFlight) {
          // Clean smooth sloped concrete/stone waist slab covering the entire underside of the steps
          // (deep enough that no riser/tread seam pokes through underneath, and zero floor-dropping piers!)
          const waistThick = isTall ? 0.24 : 0.22;
          const waist = new THREE.Mesh(
            new THREE.BoxGeometry(sw - 0.04, waistThick, slopeLen + 0.06),
            riserMat,
          );
          waist.position.set(0, totalH / 2 - (isTall ? 0.15 : 0.125), 0);
          waist.rotation.x = -slopeAngle;
          waist.castShadow = !ghost;
          waist.receiveShadow = !ghost;
          group.add(waist);
        }

        for (let i = 0; i < steps; i++) {
          const topY = (i + 1) * riserH;
          const zc = -sd / 2 + (i + 0.5) * treadD;
          if (isTall || isElevatedFlight) {
            const rBlockH = Math.max(0.04, riserH - 0.01);
            const riserBlock = new THREE.Mesh(
              new THREE.BoxGeometry(sw - 0.1, rBlockH, treadD + 0.01),
              riserMat,
            );
            riserBlock.position.set(0, topY - rBlockH / 2 - 0.01, zc);
            riserBlock.castShadow = !ghost;
            riserBlock.receiveShadow = !ghost;
            group.add(riserBlock);
          } else {
            const body = new THREE.Mesh(
              new THREE.BoxGeometry(sw - 0.08, topY - 0.04, treadD + 0.01),
              riserMat,
            );
            body.position.set(0, (topY - 0.04) / 2, zc);
            body.castShadow = !ghost;
            body.receiveShadow = !ghost;
            group.add(body);
          }
          // Thick bullnose chiseled stone tread slab
          const tread = new THREE.Mesh(
            new RoundedBoxGeometry(sw - 0.02, 0.068, treadD + 0.052, 1, 0.01),
            treadMat,
          );
          tread.position.set(0, topY - 0.032, zc - 0.016);
          tread.castShadow = !ghost;
          tread.receiveShadow = !ghost;
          group.add(tread);
          if (!ghost) {
            // Double anti-slip dark granite groove strip along each stone tread edge
            const nose = new THREE.Mesh(new THREE.BoxGeometry(sw - 0.12, 0.008, 0.024), nosingMat);
            nose.position.set(0, topY + 0.003, zc - treadD / 2 + 0.012);
            const nose2 = new THREE.Mesh(new THREE.BoxGeometry(sw - 0.12, 0.006, 0.012), nosingMat);
            nose2.position.set(0, topY + 0.003, zc - treadD / 2 + 0.044);
            group.add(nose, nose2);
          }
        }

        const railH = isTall ? 0.96 : 0.88;
        for (const side of [-1, 1] as const) {
          const sx = side * (sw / 2 - 0.055);
          // Heavy carved stone / concrete side stringer cheek beam
          const stringer = new THREE.Mesh(
            new RoundedBoxGeometry(isTall ? 0.13 : 0.11, isTall ? 0.34 : 0.25, slopeLen + 0.12, 1, 0.012),
            stringerMat,
          );
          stringer.position.set(sx, totalH / 2 - 0.04, 0);
          stringer.rotation.x = -slopeAngle;
          stringer.castShadow = !ghost;
          stringer.receiveShadow = !ghost;
          group.add(stringer);

          if (isTall) {
            // Structural concrete/stone support piers under steep flight
            for (const frac of [0.58, 0.93]) {
              const colH = Math.max(0.2, frac * totalH - 0.16);
              const col = new THREE.Mesh(new THREE.BoxGeometry(0.16, colH, 0.16), stringerMat);
              col.position.set(sx, colH / 2, -sd / 2 + frac * sd);
              col.castShadow = !ghost;
              col.receiveShadow = !ghost;
              group.add(col);
            }
          }

          // Matte forged-iron balusters & tubular iron handrails
          const postCount = isTall ? 10 : 5;
          for (let p = 0; p < postCount; p++) {
            const frac = p / (postCount - 1);
            const pz = -sd / 2 + 0.08 + frac * (sd - 0.16);
            const py = frac * totalH;
            const post = new THREE.Mesh(
              new THREE.BoxGeometry(0.032, railH, 0.032),
              ironMat,
            );
            post.position.set(sx, py + railH / 2, pz);
            post.castShadow = !ghost;
            group.add(post);
          }

          const handrail = new THREE.Mesh(
            new RoundedBoxGeometry(0.068, 0.048, slopeLen + 0.18, 1, 0.016),
            ironMat,
          );
          handrail.position.set(sx, totalH / 2 + railH, 0);
          handrail.rotation.x = -slopeAngle;
          handrail.castShadow = !ghost;
          group.add(handrail);

          for (const barRatio of isTall ? [0.34, 0.66] : [0.5]) {
            const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, slopeLen), ironMat);
            midBar.position.set(sx, totalH / 2 + railH * barRatio, 0);
            midBar.rotation.x = -slopeAngle;
            group.add(midBar);
          }
        }

        // Compact cantilevered tie beam at the top nose of elevated flights (NO floor-dropping support piers
        // that intrude into kitchens or hallways underneath the staircase!)
        if (baseElev > 0.05) {
          const topHeader = new THREE.Mesh(
            new THREE.BoxGeometry(sw - 0.06, 0.14, 0.14),
            stringerMat,
          );
          topHeader.position.set(0, totalH - 0.13, sd / 2 - 0.06);
          topHeader.castShadow = !ghost;
          topHeader.receiveShadow = !ghost;
          const botHeader = new THREE.Mesh(
            new THREE.BoxGeometry(sw - 0.06, 0.12, 0.12),
            stringerMat,
          );
          botHeader.position.set(0, -0.05, -sd / 2 + 0.05);
          botHeader.castShadow = !ghost;
          botHeader.receiveShadow = !ghost;
          group.add(topHeader, botHeader);
        }

        if (ghost) {
          const arrowShaft = new THREE.Mesh(
            new THREE.BoxGeometry(0.16, 0.04, sd * 0.55),
            new THREE.MeshBasicMaterial({ color: '#10B981', transparent: true, opacity: 0.85 }),
          );
          arrowShaft.position.set(0, totalH * 0.6, 0);
          arrowShaft.rotation.x = -slopeAngle;
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(0.28, 0.48, 4),
            new THREE.MeshBasicMaterial({ color: '#10B981', transparent: true, opacity: 0.92 }),
          );
          cone.rotation.x = Math.PI / 2 - slopeAngle;
          cone.position.set(0, totalH + 0.14, sd * 0.36);
          group.add(arrowShaft, cone);
        }
        break;
      }

      case 'brick_balcony': {
        // Free-size cantilevered or pillar-supported brick balcony (walkable uniform cement-tile deck + 3-sided brick parapet + stone coping)
        const bw = Math.max(0.85, w);
        const bd = Math.max(0.75, h);
        const slabT = balconyLayout?.slabT ?? 0.22;
        const onPillars = Boolean(balconyLayout?.onPillars);
        const pH = getBalconyParapetHeightM(item);
        const pT = Math.max(0.14, Math.min(0.22, Math.min(bw, bd) * 0.16));
        const openSide = getBalconyOpenSide(item.rotation);
        const brickHex =
          item.color && /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : '#A84E3A';
        const deckHex =
          item.accent && /^#[0-9a-fA-F]{6}$/.test(item.accent) ? item.accent : '#6E747A';

        // Derive darker mortar seam color directly from deckHex
        const darkenHex = (hex: string, delta: number) => {
          const n = parseInt(hex.slice(1), 16);
          const r = Math.max(0, ((n >> 16) & 255) - delta);
          const g = Math.max(0, ((n >> 8) & 255) - delta);
          const b = Math.max(0, (n & 255) - delta);
          return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
        };
        const seamHex = darkenHex(deckHex, 36);

        const mkBrick = (lenM: number, hM: number) => {
          if (ghost) {
            return new THREE.MeshStandardMaterial({
              color: brickHex,
              roughness: 0.88,
              transparent: true,
              opacity: 0.56,
            });
          }
          return this.makeBrickMaterial(brickHex, Math.max(0.22, lenM / 1.12), Math.max(0.16, hM / 1.36));
        };
        const copingMat = new THREE.MeshStandardMaterial({
          color: '#CFC7BA',
          roughness: 0.76,
          transparent: ghost,
          opacity: ghost ? 0.6 : 1,
        });
        const soffitMat = new THREE.MeshStandardMaterial({
          color: '#D5CFC5',
          roughness: 0.88,
          transparent: ghost,
          opacity: ghost ? 0.45 : 1,
        });
        const innerCapMat = new THREE.MeshStandardMaterial({
          color: '#9E9488',
          roughness: 0.9,
          transparent: ghost,
          opacity: ghost ? 0.5 : 1,
        });

        // 1. Structural balcony slab core (top flush at y = 0 so avatars walk smoothly from floor to balcony!)
        const edgeMatX = mkBrick(bw, slabT);
        const edgeMatZ = mkBrick(bd, slabT);
        const core = new THREE.Mesh(
          new THREE.BoxGeometry(bw, slabT, bd),
          [edgeMatZ, edgeMatZ, soffitMat, soffitMat, edgeMatX, edgeMatX],
        );
        core.position.set(0, -slabT / 2 - 0.002, 0);
        core.castShadow = !ghost;
        core.receiveShadow = !ghost;
        group.add(core);

        // Subtle protruding cast-stone drip-edge collar around slab perimeter
        const collar = new THREE.Mesh(
          new THREE.BoxGeometry(bw + 0.07, 0.055, bd + 0.07),
          copingMat,
        );
        collar.position.set(0, -0.028, 0);
        collar.receiveShadow = !ghost;
        group.add(collar);

        // 2. Walkable top floor surface using uniform single-color cement_tile PBR texture!
        let topMat: THREE.MeshStandardMaterial;
        if (ghost) {
          topMat = new THREE.MeshStandardMaterial({
            color: deckHex,
            roughness: 0.89,
            transparent: true,
            opacity: 0.58,
          });
        } else {
          const pbrKey = `floor:cement_tile:${deckHex}:${seamHex}`;
          let pbr = this.pbrCache.get(pbrKey);
          if (!pbr) {
            pbr = buildFloorPBR('cement_tile', deckHex, seamHex, this.maxAniso);
            this.pbrCache.set(pbrKey, pbr);
          }
          const rx = Math.max(0.6, bw / 1.65);
          const ry = Math.max(0.6, bd / 1.65);
          const mapTex = pbr.map.clone();
          mapTex.needsUpdate = true;
          mapTex.repeat.set(rx, ry);
          const bumpTex = pbr.bumpMap?.clone();
          if (bumpTex) {
            bumpTex.needsUpdate = true;
            bumpTex.repeat.set(rx, ry);
          }
          const roughTex = pbr.roughnessMap?.clone();
          if (roughTex) {
            roughTex.needsUpdate = true;
            roughTex.repeat.set(rx, ry);
          }
          topMat = new THREE.MeshStandardMaterial({
            map: mapTex,
            bumpMap: bumpTex,
            bumpScale: 0.038,
            roughnessMap: roughTex,
            roughness: 0.89,
            metalness: 0.02,
            envMapIntensity: 0.55,
            polygonOffset: true,
            polygonOffsetFactor: -4,
            polygonOffsetUnits: -3,
          });
        }
        const topMesh = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.01, bd - 0.01), topMat);
        topMesh.rotation.x = -Math.PI / 2;
        topMesh.position.y = 0.004;
        topMesh.receiveShadow = !ghost;
        group.add(topMesh);

        // 3. Architectural cantilever concrete corbel / support beams underneath when cantilevered over open air
        // (omitted when resting flush atop lower-story architectural pillars so column capitals stay crisp!)
        if (!ghost && !onPillars) {
          const beamMat = std('#B8B1A6', 0.88, 0.02);
          const alongZ = openSide === 'north' || openSide === 'south';
          const span = alongZ ? bw : bd;
          const depth = alongZ ? bd : bw;
          const beamCount = Math.max(2, Math.min(6, Math.round(span / 1.5) + 1));
          const bLen = Math.max(0.35, depth * 0.78);
          for (let i = 0; i < beamCount; i++) {
            const frac = beamCount === 1 ? 0 : i / (beamCount - 1) - 0.5;
            const offset = frac * Math.max(0.2, span - 0.48);
            const sign = openSide === 'north' || openSide === 'west' ? -1 : 1;
            const shift = sign * (depth / 2 - bLen / 2 - 0.04);
            const beam = new THREE.Mesh(
              new THREE.BoxGeometry(alongZ ? 0.16 : bLen, 0.15, alongZ ? bLen : 0.16),
              beamMat,
            );
            beam.position.set(
              alongZ ? offset : shift,
              -slabT - 0.075,
              alongZ ? shift : offset,
            );
            beam.castShadow = true;
            beam.receiveShadow = true;
            group.add(beam);
          }
        }

        // 4. Three-sided fired-brick parapet walls with beveled stone coping (leaving `openSide` completely open!)
        const addBrickParapet = (px: number, pz: number, pw: number, pd: number) => {
          if (pw < 0.08 || pd < 0.08) return;
          const isHoriz = pw >= pd;
          const faceMat = mkBrick(isHoriz ? pw : pd, pH);
          const endMat = mkBrick(isHoriz ? pd : pw, pH);
          const mats = isHoriz
            ? [endMat, endMat, innerCapMat, innerCapMat, faceMat, faceMat]
            : [faceMat, faceMat, innerCapMat, innerCapMat, endMat, endMat];
          const wall = new THREE.Mesh(new THREE.BoxGeometry(pw, pH, pd), mats);
          wall.position.set(px, pH / 2, pz);
          wall.castShadow = !ghost;
          wall.receiveShadow = !ghost;
          group.add(wall);

          const cap = new THREE.Mesh(
            new RoundedBoxGeometry(pw + 0.055, 0.07, pd + 0.055, 1, 0.012),
            copingMat,
          );
          cap.position.set(px, pH + 0.032, pz);
          cap.castShadow = !ghost;
          cap.receiveShadow = !ghost;
          group.add(cap);
        };

        const addCornerPier = (px: number, pz: number) => {
          const pierW = pT + 0.05;
          const pierH = pH + 0.04;
          const pierMat = mkBrick(pierW, pierH);
          const pier = new THREE.Mesh(
            new THREE.BoxGeometry(pierW, pierH, pierW),
            [pierMat, pierMat, innerCapMat, innerCapMat, pierMat, pierMat],
          );
          pier.position.set(px, pierH / 2, pz);
          pier.castShadow = !ghost;
          pier.receiveShadow = !ghost;
          const cap = new THREE.Mesh(
            new RoundedBoxGeometry(pierW + 0.065, 0.075, pierW + 0.065, 1, 0.014),
            copingMat,
          );
          cap.position.set(px, pierH + 0.035, pz);
          cap.castShadow = !ghost;
          group.add(pier, cap);
        };

        if (openSide !== 'north') {
          addBrickParapet(0, -bd / 2 + pT / 2, bw, pT);
        }
        if (openSide !== 'south') {
          addBrickParapet(0, bd / 2 - pT / 2, bw, pT);
        }
        const sideStartZ = openSide === 'north' ? -bd / 2 : -bd / 2 + pT;
        const sideEndZ = openSide === 'south' ? bd / 2 : bd / 2 - pT;
        const sideLenZ = Math.max(0.08, sideEndZ - sideStartZ);
        const sideMidZ = (sideStartZ + sideEndZ) / 2;
        if (openSide !== 'west') {
          addBrickParapet(-bw / 2 + pT / 2, sideMidZ, pT, sideLenZ);
        }
        if (openSide !== 'east') {
          addBrickParapet(bw / 2 - pT / 2, sideMidZ, pT, sideLenZ);
        }

        // Crisp brick corner piers on the 2 outer corners (and subtle end caps on the open-side jambs)
        const hx = bw / 2 - pT / 2;
        const hz = bd / 2 - pT / 2;
        if (openSide === 'north') {
          addCornerPier(-hx, hz);
          addCornerPier(hx, hz);
        } else if (openSide === 'south') {
          addCornerPier(-hx, -hz);
          addCornerPier(hx, -hz);
        } else if (openSide === 'west') {
          addCornerPier(hx, -hz);
          addCornerPier(hx, hz);
        } else {
          addCornerPier(-hx, -hz);
          addCornerPier(-hx, hz);
        }

        // In ghost preview mode, draw a bright emerald threshold bar showing which side is OPEN toward the room/wall!
        if (ghost) {
          const openBarMat = new THREE.MeshBasicMaterial({
            color: '#10B981',
            transparent: true,
            opacity: 0.9,
          });
          const isNS = openSide === 'north' || openSide === 'south';
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? Math.max(0.4, bw - pT * 2) : 0.14, 0.08, isNS ? 0.14 : Math.max(0.4, bd - pT * 2)),
            openBarMat,
          );
          bar.position.set(
            openSide === 'west' ? -bw / 2 + 0.07 : openSide === 'east' ? bw / 2 - 0.07 : 0,
            0.05,
            openSide === 'north' ? -bd / 2 + 0.07 : openSide === 'south' ? bd / 2 - 0.07 : 0,
          );
          group.add(bar);
        }
        break;
      }

      case 'roof_slab': {
        const rw = Math.max(1.2, w);
        const rd = Math.max(1.2, h);
        const defaultRoofY =
          item.level === 1
            ? Math.max(2.98, this.storyBaseY[2] - this.storyBaseY[1])
            : Math.max(2.98, this.storyBaseY[1]);
        const hasCustomCeilingH =
          typeof item.heightM === 'number' &&
          Number.isFinite(item.heightM) &&
          item.heightM >= 1.5 &&
          item.heightM <= 6.5;
        const roofY = hasCustomCeilingH ? item.heightM! : defaultRoofY;
        const isInteriorCeiling =
          coveredByUpperFloor ||
          (item.level !== 2 && hasCustomCeilingH && roofY < defaultRoofY - 0.05);
        const slabMat = new THREE.MeshStandardMaterial({
          color: item.color ?? '#E7E2D8',
          roughness: 0.84,
          transparent: ghost,
          opacity: ghost ? 0.36 : 1,
        });
        const fasciaMat = new THREE.MeshStandardMaterial({
          color: item.accent ?? '#474F58',
          roughness: 0.44,
          metalness: 0.45,
          transparent: ghost,
          opacity: ghost ? 0.55 : 1,
        });
        if (!ghost) {
          this.roofMaterials.push(slabMat, fasciaMat);
        }
        // Top-flush directly at `roofY` (= storyBaseY[level+1], matching classroom wall tops, or custom dropped ceiling `heightM`).
        // Interior / covered ceilings stay crisp & thin with zero exterior overhang so classroom walls keep full height.
        const slabThick = isInteriorCeiling ? 0.06 : 0.18;
        const deckTopY = coveredByUpperFloor && !hasCustomCeilingH ? roofY - 0.004 : roofY;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(rw, slabThick, rd), slabMat);
        deck.position.set(0, deckTopY - slabThick / 2, 0);
        deck.castShadow = !ghost;
        deck.receiveShadow = !ghost;
        group.add(deck);
        if (!isInteriorCeiling) {
          const fasciaH = 0.22;
          const fasciaY = roofY - 0.09;
          const fasciaN = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.2, fasciaH, 0.12), fasciaMat);
          fasciaN.position.set(0, fasciaY, -rd / 2 - 0.06);
          const fasciaS = fasciaN.clone();
          fasciaS.position.z = rd / 2 + 0.06;
          const fasciaW = new THREE.Mesh(new THREE.BoxGeometry(0.12, fasciaH, rd + 0.2), fasciaMat);
          fasciaW.position.set(-rw / 2 - 0.06, fasciaY, 0);
          const fasciaE = fasciaW.clone();
          fasciaE.position.x = rw / 2 + 0.06;
          group.add(fasciaN, fasciaS, fasciaW, fasciaE);
        }

        // Hide raised skylight lantern automatically for covered roofs or interior dropped ceilings!
        const skyW = Math.min(rw * 0.48, 3.2);
        const skyD = Math.min(rd * 0.42, 2.2);
        if (!isInteriorCeiling && skyW > 0.8 && skyD > 0.7) {
          const curb = new THREE.Mesh(new THREE.BoxGeometry(skyW + 0.18, 0.14, skyD + 0.18), fasciaMat);
          curb.position.set(0, roofY + 0.07, 0);
          const glass = new THREE.Mesh(
            new THREE.BoxGeometry(skyW, 0.04, skyD),
            new THREE.MeshStandardMaterial({
              color: '#CFE8F7',
              transparent: true,
              opacity: ghost ? 0.22 : 0.44,
              roughness: 0.08,
            }),
          );
          glass.position.set(0, roofY + 0.14, 0);
          group.add(curb, glass);
        }
        if (!ghost) {
          const ledMat = new THREE.MeshBasicMaterial({
            color: mood === 'night' ? '#FFEBC4' : '#FFFDF7',
          });
          const countX = Math.max(1, Math.min(3, Math.floor(rw / 2.6)));
          for (let i = 0; i < countX; i++) {
            const lx = countX === 1 ? 0 : -rw * 0.3 + (i / (countX - 1)) * rw * 0.6;
            const led = new THREE.Mesh(new THREE.PlaneGeometry(0.85, Math.min(1.4, rd * 0.48)), ledMat);
            led.rotation.x = Math.PI / 2;
            led.position.set(lx, deckTopY - slabThick - 0.004, 0);
            group.add(led);
          }
        }
        break;
      }

      case 'canopy': {
        const cw = Math.max(1.8, w);
        const cd = Math.max(1.6, h);
        const colH = 2.85;
        const steelMat = std(item.accent ?? '#3C424A', 0.36, 0.72);
        const fabricMat = std(item.color ?? '#D97757', 0.76);
        const creamMat = std('#F5EFE4', 0.78);

        // Four sturdy corner posts with bolted footplates (open walkable shade area inside!)
        const ix = cw / 2 - 0.16;
        const iz = cd / 2 - 0.16;
        for (const sx of [-1, 1] as const) {
          for (const sz of [-1, 1] as const) {
            const post = new THREE.Mesh(new RoundedBoxGeometry(0.11, colH, 0.11, 1, 0.012), steelMat);
            post.position.set(sx * ix, colH / 2, sz * iz);
            post.castShadow = !ghost;
            const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.24), steelMat);
            foot.position.set(sx * ix, 0.02, sz * iz);
            group.add(post, foot);
          }
        }

        // Perimeter horizontal steel header beams
        const beamN = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.12, 0.1), steelMat);
        beamN.position.set(0, colH, -iz);
        const beamS = beamN.clone();
        beamS.position.z = iz;
        const beamW = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, cd), steelMat);
        beamW.position.set(-ix, colH, 0);
        const beamE = beamW.clone();
        beamE.position.x = ix;
        group.add(beamN, beamS, beamW, beamE);

        // Gently pitched alternating architectural shade louvers / striped canopy panels
        const stripes = Math.max(4, Math.min(12, Math.round(cw / 0.58)));
        const stripeW = (cw + 0.24) / stripes;
        for (let i = 0; i < stripes; i++) {
          const px = -(cw + 0.24) / 2 + (i + 0.5) * stripeW;
          const panel = new THREE.Mesh(
            new THREE.BoxGeometry(stripeW - 0.03, 0.045, cd + 0.28),
            i % 2 === 0 ? fabricMat : creamMat,
          );
          panel.position.set(px, colH + 0.12, 0);
          panel.rotation.x = 0.055;
          panel.castShadow = !ghost;
          panel.receiveShadow = !ghost;
          group.add(panel);
        }
        break;
      }

      case 'soccer_goal': {
        const gw = Math.max(2.4, w);
        const gd = Math.max(1.0, h);
        const gh = 2.15;
        const postR = 0.058;
        const postMat = std(item.color ?? '#F5F6F8', 0.26, 0.22);
        const backMat = std('#CBD2D9', 0.34, 0.42);

        // Front uprights + crossbar (positioned along +Z front opening)
        const frontZ = gd / 2 - postR;
        const backZ = -gd / 2 + postR;
        const lp = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, gh, 12), postMat);
        lp.position.set(-gw / 2 + postR, gh / 2, frontZ);
        const rp = lp.clone();
        rp.position.x = gw / 2 - postR;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, gw, 12), postMat);
        bar.rotation.z = Math.PI / 2;
        bar.position.set(0, gh, frontZ);
        lp.castShadow = !ghost;
        rp.castShadow = !ghost;
        bar.castShadow = !ghost;

        // Ground back frame & angled stanchion struts
        const botBack = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, gw, 10), backMat);
        botBack.rotation.z = Math.PI / 2;
        botBack.position.set(0, 0.032, backZ);
        const topBack = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, gw, 10), backMat);
        topBack.rotation.z = Math.PI / 2;
        topBack.position.set(0, gh - 0.12, backZ + gd * 0.22);
        group.add(lp, rp, bar, botBack, topBack);

        const slopeZ = frontZ - (backZ + gd * 0.22);
        const backRun = gd * 0.22;
        const backDrop = gh - 0.12;
        const backLen = Math.hypot(backRun, backDrop);
        const backTilt = Math.atan2(backRun, backDrop);
        for (const side of [-1, 1] as const) {
          const sx = side * (gw / 2 - postR);
          const sideBot = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, gd, 8), backMat);
          sideBot.rotation.x = Math.PI / 2;
          sideBot.position.set(sx, 0.032, 0);
          const sideTop = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, Math.hypot(slopeZ, 0.12), 8), backMat);
          sideTop.rotation.x = Math.PI / 2 - Math.atan2(0.12, Math.max(0.1, slopeZ));
          sideTop.position.set(sx, gh - 0.06, (frontZ + backZ + gd * 0.22) / 2);
          const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, backLen, 8), backMat);
          strut.position.set(sx, backDrop / 2, backZ + backRun / 2);
          strut.rotation.x = backTilt;
          group.add(sideBot, sideTop, strut);
        }

        // Crisp transparent diamond rope net mesh on back, roof & sides
        let netTex = this.textureCache.get('sports-net:diamond');
        if (!netTex) {
          netTex = buildSportsNetTexture('diamond');
          this.textureCache.set('sports-net:diamond', netTex);
        }
        const makeNetMat = (rx: number, ry: number) => {
          const t = netTex!.clone();
          t.needsUpdate = true;
          t.repeat.set(rx, ry);
          return new THREE.MeshBasicMaterial({
            map: t,
            transparent: true,
            opacity: ghost ? 0.35 : 0.88,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
        };
        const backNet = new THREE.Mesh(
          new THREE.PlaneGeometry(gw - 0.1, backLen),
          makeNetMat(gw * 2.2, backLen * 2.2),
        );
        backNet.position.set(0, backDrop / 2, backZ + backRun / 2);
        backNet.rotation.x = backTilt;
        const roofNet = new THREE.Mesh(
          new THREE.PlaneGeometry(gw - 0.1, Math.max(0.2, slopeZ)),
          makeNetMat(gw * 2.2, Math.max(0.5, slopeZ * 2.2)),
        );
        roofNet.rotation.x = Math.PI / 2;
        roofNet.position.set(0, gh - 0.06, (frontZ + backZ + gd * 0.22) / 2);
        group.add(backNet, roofNet);
        for (const side of [-1, 1] as const) {
          const sideNet = new THREE.Mesh(
            new THREE.PlaneGeometry(gd - 0.08, gh - 0.08),
            makeNetMat(gd * 2.2, gh * 2.2),
          );
          sideNet.rotation.y = Math.PI / 2;
          sideNet.position.set(side * (gw / 2 - postR), gh / 2, 0);
          group.add(sideNet);
        }

        // Classic black-and-white soccer ball resting near the goal mouth!
        if (!ghost) {
          const ball = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.145, 1),
            std('#F8F9FA', 0.42),
          );
          ball.position.set(gw * 0.18, 0.145, frontZ + 0.55);
          ball.castShadow = true;
          const patch = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.148, 0),
            new THREE.MeshBasicMaterial({ color: '#1F2429', wireframe: true }),
          );
          patch.position.copy(ball.position);
          group.add(ball, patch);
        }
        break;
      }

      case 'volleyball_net': {
        const vw = Math.max(3.2, w);
        const poleH = 2.48;
        const netH = 0.96;
        const netTopY = 2.38;
        const poleMat = std(item.color ?? '#2B4257', 0.34, 0.62);
        const padMat = std('#2563EB', 0.72);
        const tapeMat = std('#F9FAFB', 0.65);

        for (const side of [-1, 1] as const) {
          const px = side * (vw / 2 - 0.06);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, poleH, 12), poleMat);
          pole.position.set(px, poleH / 2, 0);
          pole.castShadow = !ghost;
          const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 1.55, 12), padMat);
          pad.position.set(px, 0.84, 0);
          pad.castShadow = !ghost;
          const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.06, 12), poleMat);
          base.position.set(px, 0.03, 0);
          // Red & white fiberglass boundary antenna rising above the net
          const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.45, 6), std('#EF4444', 0.45));
          ant.position.set(side * (vw / 2 - 0.32), netTopY + 0.18, 0);
          group.add(pole, pad, base, ant);
        }

        // Top & bottom taut white headband canvas tapes
        const topTape = new THREE.Mesh(new THREE.BoxGeometry(vw - 0.14, 0.075, 0.025), tapeMat);
        topTape.position.set(0, netTopY, 0);
        const botTape = new THREE.Mesh(new THREE.BoxGeometry(vw - 0.14, 0.048, 0.022), tapeMat);
        botTape.position.set(0, netTopY - netH, 0);
        group.add(topTape, botTape);

        // Crisp transparent square mesh net
        let sqTex = this.textureCache.get('sports-net:square');
        if (!sqTex) {
          sqTex = buildSportsNetTexture('square');
          this.textureCache.set('sports-net:square', sqTex);
        }
        const netClone = sqTex.clone();
        netClone.needsUpdate = true;
        netClone.repeat.set(vw * 2.4, netH * 2.4);
        const netMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(vw - 0.16, netH - 0.06),
          new THREE.MeshBasicMaterial({
            map: netClone,
            transparent: true,
            opacity: ghost ? 0.35 : 0.9,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        netMesh.position.set(0, netTopY - netH / 2, 0);
        group.add(netMesh);

        // Bright yellow-and-blue volleyball resting beside the pole
        if (!ghost) {
          const vb = new THREE.Mesh(
            new THREE.SphereGeometry(0.135, 16, 12),
            std(item.accent ?? '#F3D25B', 0.48),
          );
          vb.position.set(-vw / 2 + 0.48, 0.135, 0.42);
          vb.castShadow = true;
          const stripe = new THREE.Mesh(
            new THREE.TorusGeometry(0.132, 0.018, 8, 20),
            std('#2563EB', 0.5),
          );
          stripe.position.copy(vb.position);
          stripe.rotation.x = 0.7;
          group.add(vb, stripe);
        }
        break;
      }

      case 'stone_dais':
      case 'free_stage': {
        // Free-size adjustable-height school stage / stone teacher dais (default 0.22m dais, 0.45m = 3-step free_stage!)
        const isFreeStage = item.kind === 'free_stage';
        const dw = Math.max(0.35, w);
        const dd = Math.max(0.35, h);
        const dh = getDaisHeightM(item);
        const capT = Math.min(0.064, Math.max(0.032, dh * 0.26));
        const riserH = Math.max(0.03, dh - capT);
        const topHex = item.color ?? '#C9C3B8';
        const upHex = topHex.toUpperCase();
        const isWoodStage = upHex === '#B68A5C' || upHex === '#8E623D';
        const baseCol = new THREE.Color(isWoodStage ? '#B3ACA0' : topHex);
        const riserHex = '#' + baseCol.clone().lerp(new THREE.Color('#57524A'), 0.26).getHexString();
        const groutHex = '#' + baseCol.clone().lerp(new THREE.Color('#3B3732'), 0.44).getHexString();
        const topMat = isWoodStage
          ? this.makeWoodMaterial(topHex, ghost, 0.48)
          : this.makeStoneMaterial(topHex, ghost, 0.56);
        const riserMat = this.makeStoneMaterial(riserHex, ghost, 0.84);
        const plinthMat = std('#4A4640', 0.92, 0.04);
        const nosingMat = std(item.accent ?? '#5C574F', 0.48, 0.22);
        const brassTrimMat = std(isWoodStage ? '#C9A86A' : '#B8A88A', 0.34, 0.62);

        // 1. Subtle recessed mortar plinth groove meeting yard / floor cleanly
        const plinthH = Math.min(0.042, Math.max(0.02, dh * 0.1));
        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(dw - 0.06, plinthH, dd - 0.06),
          plinthMat,
        );
        plinth.position.set(0, plinthH / 2, 0);
        group.add(plinth);

        // 2. Solid vertical stone/concrete foundation core (inset slightly under bullnose coping overhang!)
        const riser = new THREE.Mesh(
          new THREE.BoxGeometry(dw - 0.048, riserH, dd - 0.048),
          riserMat,
        );
        riser.position.set(0, riserH / 2 + 0.004, 0);
        riser.castShadow = !ghost;
        riser.receiveShadow = !ghost;
        group.add(riser);

        // Architectural horizontal stone course reveal band on multi-step stages (>= 34cm, e.g. 3-step 45cm!)
        if (!ghost && dh >= 0.34) {
          const courseCount = Math.min(4, Math.max(1, Math.floor(dh / 0.28)));
          const bandMat = std(groutHex, 0.9);
          for (let ci = 1; ci <= courseCount; ci++) {
            const by = (ci / (courseCount + 1)) * riserH;
            const band = new THREE.Mesh(
              new THREE.BoxGeometry(dw - 0.04, 0.012, dd - 0.04),
              bandMat,
            );
            band.position.set(0, by, 0);
            group.add(band);
          }
        }

        // 3. Thick overhanging chiseled bullnose stone or varnished hardwood stage top slab (flush at exact +dh!)
        const topSlab = new THREE.Mesh(
          new RoundedBoxGeometry(dw + 0.03, capT, dd + 0.03, 1, 0.012),
          topMat,
        );
        topSlab.position.set(0, dh - capT / 2, 0);
        topSlab.castShadow = !ghost;
        topSlab.receiveShadow = !ghost;
        group.add(topSlab);

        if (!ghost) {
          // 4. Crisp tiled stone slab grout lines (or subtle wood plank seams) across top surface
          if (!isWoodStage) {
            const groutMat = std(groutHex, 0.88);
            const cols = Math.max(2, Math.round(dw / 0.85));
            for (let c = 1; c < cols; c++) {
              const gx = -dw / 2 + (c / cols) * dw;
              const seam = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.004, dd - 0.04), groutMat);
              seam.position.set(gx, dh + 0.001, 0);
              group.add(seam);
            }
            const rows = Math.max(1, Math.round(dd / 0.85));
            for (let r = 1; r < rows; r++) {
              const gz = -dd / 2 + (r / rows) * dd;
              const seam = new THREE.Mesh(new THREE.BoxGeometry(dw - 0.04, 0.004, 0.009), groutMat);
              seam.position.set(0, dh + 0.001, gz);
              group.add(seam);
            }
          }

          // 5. Perimeter bullnose anti-slip edge nosing + brass lip on front (+Z)
          const frontLip = new THREE.Mesh(new THREE.BoxGeometry(dw - 0.01, 0.014, 0.024), brassTrimMat);
          frontLip.position.set(0, dh - 0.002, dd / 2 + 0.004);
          const frontGroove1 = new THREE.Mesh(new THREE.BoxGeometry(dw - 0.08, 0.005, 0.022), nosingMat);
          frontGroove1.position.set(0, dh + 0.0015, dd / 2 - 0.042);
          const frontGroove2 = new THREE.Mesh(new THREE.BoxGeometry(dw - 0.08, 0.004, 0.012), nosingMat);
          frontGroove2.position.set(0, dh + 0.0015, dd / 2 - 0.074);
          group.add(frontLip, frontGroove1, frontGroove2);

          for (const side of [-1, 1] as const) {
            const sideGroove = new THREE.Mesh(
              new THREE.BoxGeometry(0.016, 0.004, dd - 0.12),
              nosingMat,
            );
            sideGroove.position.set(side * (dw / 2 - 0.04), dh + 0.0015, 0);
            group.add(sideGroove);
          }

          // Subtle ground contact AO shadow frame around tall stages (>= 30cm)
          if (isFreeStage || dh >= 0.3) {
            const aoPad = new THREE.Mesh(
              new THREE.PlaneGeometry(dw + 0.34, dd + 0.34),
              new THREE.MeshBasicMaterial({
                color: '#26211B',
                transparent: true,
                opacity: 0.14,
                depthWrite: false,
              }),
            );
            aoPad.rotation.x = -Math.PI / 2;
            aoPad.position.set(0, 0.003, 0);
            group.add(aoPad);
          }
        }
        break;
      }

      case 'step_stairs': {
        // Adjustable carved stone entrance steps (1–12 steps matching raised school floor heightM!)
        const sw = Math.max(0.55, w);
        const sd = Math.max(0.45, h);
        const totalH =
          typeof item.heightM === 'number' && Number.isFinite(item.heightM) && item.heightM > 0.08
            ? Math.max(0.12, Math.min(2.0, item.heightM))
            : 0.42;
        const steps = Math.max(1, Math.min(12, Math.round(totalH / 0.15)));
        const treadD = sd / steps;
        const riserH = totalH / steps;
        const cheekW = Math.min(0.11, sw * 0.12);
        const innerW = Math.max(0.32, sw - cheekW * 1.5);
        const rawCol = item.color ?? '#C5BFB5';
        const stoneHex = rawCol.toUpperCase() === '#D6BE99' ? '#C5BFB5' : rawCol;
        const cheekHex =
          '#' + new THREE.Color(stoneHex).lerp(new THREE.Color('#47433E'), 0.28).getHexString();
        const stoneMat = this.makeStoneMaterial(stoneHex, ghost, 0.74);
        const cheekMat = this.makeStoneMaterial(cheekHex, ghost, 0.84);
        const gripMat = std(item.accent ?? '#5E5952', 0.68, 0.08);
        const nosingH = Math.min(0.052, Math.max(0.028, riserH * 0.34));

        for (let i = 0; i < steps; i++) {
          const topY = (i + 1) * riserH;
          const zc = -sd / 2 + (i + 0.5) * treadD;
          const bodyH = Math.max(0.02, topY - nosingH * 0.55);
          const slab = new THREE.Mesh(
            new RoundedBoxGeometry(innerW, bodyH, treadD + 0.012, 1, 0.008),
            cheekMat,
          );
          slab.position.set(0, bodyH / 2, zc);
          slab.castShadow = !ghost;
          slab.receiveShadow = !ghost;
          const tread = new THREE.Mesh(
            new RoundedBoxGeometry(innerW + 0.04, nosingH, treadD + 0.04, 1, 0.008),
            stoneMat,
          );
          tread.position.set(0, topY - nosingH / 2, zc - 0.012);
          tread.castShadow = !ghost;
          tread.receiveShadow = !ghost;
          group.add(slab, tread);
          if (!ghost) {
            const strip = new THREE.Mesh(
              new THREE.BoxGeometry(Math.max(0.2, innerW - 0.06), 0.007, 0.022),
              gripMat,
            );
            strip.position.set(0, topY + 0.003, zc - treadD / 2 + 0.012);
            group.add(strip);
          }
        }
        // Tapered stepped side stone cheeks flanking the yard stairs
        for (const side of [-1, 1] as const) {
          const cheek = new THREE.Mesh(
            new RoundedBoxGeometry(cheekW, totalH + 0.05, sd + 0.05, 1, 0.012),
            cheekMat,
          );
          cheek.position.set(side * (sw / 2 - cheekW / 2), (totalH + 0.05) / 2, 0);
          cheek.castShadow = !ghost;
          cheek.receiveShadow = !ghost;
          group.add(cheek);
        }
        break;
      }

      case 'platform': {
        const pw = Math.max(1.1, w);
        const pd = Math.max(1.1, h);
        const ph = STAIR_FLIGHT_RISE_M;
        const baseElev = typeof item.baseElevM === 'number' && item.baseElevM > 0.05 ? item.baseElevM : 0;
        const customThick =
          typeof item.heightM === 'number' && Number.isFinite(item.heightM) && item.heightM >= 0.15
            ? Math.min(3.5, item.heightM)
            : null;
        if (customThick !== null && baseElev >= 0.5) {
          // Flush vertical fascia / stairwell apron block (seals voids cleanly under an upper-story slab beside a landing!)
          const apronMat = new THREE.MeshStandardMaterial({
            color: item.color ?? '#EAE5DC',
            roughness: 0.86,
            transparent: ghost,
            opacity: ghost ? 0.45 : 1,
          });
          const apron = new THREE.Mesh(new THREE.BoxGeometry(pw, customThick, pd), apronMat);
          apron.position.set(0, ph - customThick / 2, 0);
          apron.castShadow = !ghost;
          apron.receiveShadow = !ghost;
          group.add(apron);
          break;
        }
        const topMat = this.makeStoneMaterial(item.color ?? '#CEC8BE', ghost, 0.72);
        const trimMat = std(item.accent ?? '#7C7468', 0.64);
        const coreMat = this.makeStoneMaterial('#B8B1A5', ghost, 0.86);

        // Flush walkable carved-stone landing deck sitting at exact top elevation `ph` (`baseElev + 1.0m` total)
        const deck = new THREE.Mesh(
          new RoundedBoxGeometry(pw, 0.14, pd, 1, 0.014),
          topMat,
        );
        deck.position.set(0, ph - 0.07, 0);
        deck.castShadow = !ghost;
        deck.receiveShadow = !ghost;

        const topTrim = new THREE.Mesh(
          new THREE.BoxGeometry(pw + 0.04, 0.06, pd + 0.04),
          trimMat,
        );
        topTrim.position.set(0, ph - 0.14, 0);
        group.add(deck, topTrim);

        if (baseElev >= 0.85) {
          // Elevated mid-stair turning landing (after 2–3+ flights): single seamless cantilevered
          // structural stone soffit (0.28m total depth, bottom at `ph - 0.28`) with zero coplanar
          // Z-fighting bands and NO floor-dropping columns intruding into kitchens underneath!
          const soffitH = 0.14;
          const soffit = new THREE.Mesh(
            new THREE.BoxGeometry(pw, soffitH, pd),
            coreMat,
          );
          soffit.position.set(0, ph - 0.14 - soffitH / 2, 0);
          soffit.castShadow = !ghost;
          soffit.receiveShadow = !ghost;
          group.add(soffit);
        } else {
          // Ground-level / 1st-flight solid recessed stone pedestal grounded cleanly down to story floor
          const totalCoreH = ph - 0.14 + baseElev;
          const baseCore = new THREE.Mesh(
            new THREE.BoxGeometry(Math.max(0.6, pw - 0.12), totalCoreH, Math.max(0.6, pd - 0.12)),
            coreMat,
          );
          baseCore.position.set(0, (ph - 0.14 - baseElev) / 2, 0);
          baseCore.castShadow = !ghost;
          baseCore.receiveShadow = !ghost;

          const plinthRim = new THREE.Mesh(
            new THREE.BoxGeometry(pw + 0.04, 0.1, pd + 0.04),
            trimMat,
          );
          plinthRim.position.set(0, -baseElev + 0.05, 0);
          plinthRim.receiveShadow = !ghost;
          group.add(baseCore, plinthRim);
        }
        break;
      }

      case 'pillar': {
        // Slim, narrow Iranian terracotta brick architectural pillar synced to school wall heights!
        const isLegacy34 = Math.abs(item.w - 34) <= 1 && Math.abs(item.h - 34) <= 1;
        const effWPx = isLegacy34 ? 20 : item.w;
        const effHPx = isLegacy34 ? 20 : item.h;
        const cw = Math.max(0.2, Math.min(1.4, effWPx * this.s * 0.78));
        const cd = Math.max(0.2, Math.min(1.4, effHPx * this.s * 0.78));
        const ch = getPillarHeightM(item);

        const isLegacyCream = !item.color || item.color.toUpperCase() === '#EAE4D8';
        const brickHex = isLegacyCream ? DEFAULT_PILLAR_BRICK_COLOR : item.color!;
        const isLegacyWoodAccent = !item.accent || item.accent.toUpperCase() === '#8C6C4D';
        const capHex = isLegacyWoodAccent ? '#CFC7BA' : item.accent!;

        const plinthH = Math.min(0.22, ch * 0.2);
        const capH = Math.min(0.09, ch * 0.08);
        const neckH = Math.min(0.045, ch * 0.04);
        const shaftH = Math.max(0.25, ch - plinthH - capH - neckH);

        const repX = Math.max(0.28, cw / 1.05);
        const repZ = Math.max(0.28, cd / 1.05);
        const repY = Math.max(0.45, shaftH / 1.32);

        const brickFaceX = this.makeBrickMaterial(brickHex, repZ, repY);
        const brickFaceZ = this.makeBrickMaterial(brickHex, repX, repY);
        const capInnerMat = std(brickHex, 0.92);
        if (ghost) {
          brickFaceX.transparent = true;
          brickFaceX.opacity = 0.56;
          brickFaceX.depthWrite = false;
          brickFaceZ.transparent = true;
          brickFaceZ.opacity = 0.56;
          brickFaceZ.depthWrite = false;
        }
        const plinthMat = this.makeStoneMaterial('#A59E94', ghost, 0.9);
        const capMat = this.makeStoneMaterial(capHex, ghost, 0.72);
        const neckMat = this.makeStoneMaterial('#B6AEA1', ghost, 0.8);

        // Grounded cement/stone plinth skirt (exact 0.22m match to brick school wall plinth)
        const base = new THREE.Mesh(
          new RoundedBoxGeometry(cw + 0.055, plinthH, cd + 0.055, 1, 0.01),
          plinthMat,
        );
        base.position.set(0, plinthH / 2, 0);

        // Slim dark drip reveal strip between stone plinth and terracotta brick shaft
        const drip = new THREE.Mesh(
          new THREE.BoxGeometry(cw + 0.025, 0.018, cd + 0.025),
          std('#6F685F', 0.94),
        );
        drip.position.set(0, plinthH + 0.008, 0);

        // Running-bond masonry brick shaft on all 4 vertical faces
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(cw, shaftH, cd), [
          brickFaceX,
          brickFaceX,
          capInnerMat,
          capInnerMat,
          brickFaceZ,
          brickFaceZ,
        ]);
        shaft.position.set(0, plinthH + shaftH / 2, 0);

        // Subtle stone necking collar + chamfered overhanging cast-stone coping cap (matches brick wall cap!)
        const neck = new THREE.Mesh(
          new THREE.BoxGeometry(cw + 0.04, neckH, cd + 0.04),
          neckMat,
        );
        neck.position.set(0, plinthH + shaftH + neckH / 2, 0);

        const capital = new THREE.Mesh(
          new RoundedBoxGeometry(cw + 0.095, capH, cd + 0.095, 1, 0.014),
          capMat,
        );
        capital.position.set(0, ch - capH / 2, 0);

        base.castShadow = !ghost;
        base.receiveShadow = !ghost;
        shaft.castShadow = !ghost;
        shaft.receiveShadow = !ghost;
        neck.castShadow = !ghost;
        capital.castShadow = !ghost;
        capital.receiveShadow = !ghost;
        group.add(base, drip, shaft, neck, capital);
        break;
      }

      case 'railing': {
        const rw = Math.max(0.8, w);
        const rh = 0.96;
        const steelMat = std(item.color ?? '#4E565F', 0.34, 0.75);
        const topWood = this.makeWoodMaterial(item.accent ?? '#B68A5C', ghost, 0.44);

        const topRail = new THREE.Mesh(new RoundedBoxGeometry(rw + 0.06, 0.055, 0.09, 1, 0.014), topWood);
        topRail.position.set(0, rh, 0);
        topRail.castShadow = !ghost;
        const subRail = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.032, 0.045), steelMat);
        subRail.position.set(0, rh - 0.1, 0);
        const botRail = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.035, 0.05), steelMat);
        botRail.position.set(0, 0.12, 0);
        group.add(topRail, subRail, botRail);

        // Sturdy end/mid newel posts + evenly spaced slim balusters
        const postCount = Math.max(2, Math.round(rw / 1.45) + 1);
        for (let i = 0; i < postCount; i++) {
          const px = -rw / 2 + (i / (postCount - 1)) * rw;
          const post = new THREE.Mesh(new RoundedBoxGeometry(0.06, rh, 0.06, 1, 0.008), steelMat);
          post.position.set(px, rh / 2, 0);
          post.castShadow = !ghost;
          const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.12), steelMat);
          plate.position.set(px, 0.012, 0);
          group.add(post, plate);
        }
        const pickets = Math.max(3, Math.floor(rw / 0.18));
        for (let i = 1; i < pickets; i++) {
          const px = -rw / 2 + (i / pickets) * rw;
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, rh - 0.22, 6), steelMat);
          bar.position.set(px, 0.12 + (rh - 0.22) / 2, 0);
          group.add(bar);
        }
        break;
      }

      case 'basketball_hoop': {
        if (this.isCompactScale) group.scale.setScalar(0.58);
        const poleMat = std(item.color ?? '#3E4348', 0.4, 0.6);
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.28, 0.85), poleMat);
        base.position.set(0, 0.14, -0.35);
        base.castShadow = !ghost;
        group.add(base);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.35, 10), poleMat);
        pole.position.set(0, 1.68, -0.35);
        pole.castShadow = !ghost;
        group.add(pole);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.72), poleMat);
        arm.position.set(0, 3.12, -0.02);
        group.add(arm);

        // Backboard facing +Z
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(1.75, 1.15, 0.06),
          std('#F5F4F0', 0.25, 0.05),
        );
        board.position.set(0, 3.22, 0.34);
        board.castShadow = !ghost;
        group.add(board);

        const targetSquare = new THREE.Mesh(
          new THREE.BoxGeometry(0.62, 0.45, 0.075),
          std(item.accent ?? '#E0642E', 0.4),
        );
        targetSquare.position.set(0, 3.04, 0.34);
        group.add(targetSquare);
        const innerSq = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.33, 0.082), std('#F5F4F0', 0.25));
        innerSq.position.set(0, 3.04, 0.34);
        group.add(innerSq);

        // Orange rim + net
        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(0.32, 0.032, 8, 22),
          std(item.accent ?? '#E0642E', 0.35, 0.5),
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.set(0, 2.84, 0.68);
        group.add(rim);

        const net = new THREE.Mesh(
          new THREE.CylinderGeometry(0.31, 0.19, 0.48, 12, 3, true),
          new THREE.MeshBasicMaterial({ color: '#FFFFFF', wireframe: true, transparent: true, opacity: 0.85 }),
        );
        net.position.set(0, 2.58, 0.68);
        group.add(net);
        break;
      }
    }

    return group;
  }

  private animateProps(timeSec: number, demoEnabled: boolean) {
    for (const f of this.fountains) {
      f.ripples.forEach((rp, i) => {
        const ph = (timeSec * 0.6 + i * 0.5) % 1;
        const maxR = (rp.userData.maxR as number) || 0.9;
        const s = 0.2 + ph * maxR;
        rp.scale.set(s, s, 1);
        (rp.material as THREE.MeshBasicMaterial).opacity = (1 - ph) * 0.55;
      });
      f.drops.forEach((d, i) => {
        const ph = (timeSec * 1.45 + i / f.drops.length) % 1;
        const a = (i * Math.PI * 2) / f.drops.length + timeSec * 0.3;
        const spread = ph * 0.42;
        const arcY = f.baseY + Math.sin(ph * Math.PI) * 0.62 - ph * 0.24;
        d.position.set(Math.cos(a) * spread, arcY, Math.sin(a) * spread);
      });
    }

    for (const fp of this.firepits) {
      const flick = Math.sin(timeSec * 13) * 0.12 + Math.cos(timeSec * 8.1) * 0.08;
      fp.flames[0].scale.set(1 + flick * 0.6, 1 + flick * 1.4, 1 - flick * 0.4);
      fp.flames[0].rotation.y = timeSec * 1.6;
      fp.flames[1].scale.set(1 - flick * 0.5, 1 + flick * 1.1, 1 + flick * 0.5);
      fp.light.intensity = Math.max(0.8, fp.baseIntensity * (1 + flick * 1.3));
    }

    if (demoEnabled) {
      for (const disc of this.vinylDiscs) {
        disc.rotation.y = -timeSec * 2.4;
      }
    }

    // Subtle live woofer pulse & status LED glow on placed PA speakers whenever a media laptop plays
    if (this.speakerRigs.length > 0) {
      const pulse = this.speakersActive
        ? 1 +
          (Math.sin(timeSec * 14.5) * 0.5 + 0.5) *
            (0.032 + Math.min(0.055, this.speakersLevel * 0.06))
        : 1;
      for (const sp of this.speakerRigs) {
        if (this.viewFrustumCulling && !this.isObjectInView(sp.woofer, 1.2, 42)) {
          continue;
        }
        sp.woofer.scale.set(pulse, 1, pulse);
        const targetGlow = this.speakersActive
          ? 1.15 + Math.sin(timeSec * 7.2) * 0.35
          : 0.18;
        if (Math.abs(sp.ledMat.emissiveIntensity - targetGlow) > 0.02) {
          sp.ledMat.emissiveIntensity = targetGlow;
          sp.ledMat.color.set(this.speakersActive ? sp.accentColor : '#334155');
        }
      }
    }

    // Gentle lightweight wind wave across hoisted yard flags (~45 vertices per flag) — skipped when behind camera!
    for (let fi = 0; fi < this.wavingFlags.length; fi++) {
      const fl = this.wavingFlags[fi];
      if (this.viewFrustumCulling) {
        const flagVisible = this.isObjectInView(fl.mesh, Math.max(1.8, fl.width * 1.4), 115);
        fl.mesh.visible = flagVisible;
        if (!flagVisible) continue;
      } else if (!fl.mesh.visible) {
        fl.mesh.visible = true;
      }
      const pos = fl.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const bx = fl.baseX;
      const by = fl.baseY;
      const invW = 1 / fl.width;
      const ph = fl.phase;
      for (let i = 0; i < pos.count; i++) {
        const u = bx[i] * invW; // 0 at pole (fixed) -> 1 at free fly edge
        const amp = u * u * 0.14 + u * 0.045;
        const wave =
          Math.sin(u * 5.2 - timeSec * 4.1 + ph) * 0.72 +
          Math.sin(u * 9.4 - timeSec * 6.4 + by[i] * 1.9 + ph) * 0.28;
        pos.setZ(i, wave * amp);
        pos.setY(i, by[i] - u * u * 0.045 + Math.cos(u * 4.5 - timeSec * 3.6 + ph) * u * 0.018);
      }
      pos.needsUpdate = true;
    }
  }

  private updateActiveCarAndFx(
    map: MapDefinition,
    activeCar: CarDriveState | null,
    rDt: number,
    headlightsOverride: boolean | null = null,
  ) {
    let showBeam = false;
    if (activeCar) {
      const rig = this.carRigMap.get(activeCar.carId);
      if (rig) {
        const elevY = getFloorElevation(map, activeCar.x, activeCar.y, undefined, activeCar.level);
        rig.baseY = elevY;
        rig.root.position.set(activeCar.x * this.s, elevY, activeCar.y * this.s);
        rig.root.rotation.y = -activeCar.heading;

        // Soft Pride suspension roll (around forward +X) & accel/brake pitch (around lateral Z)
        rig.bodyGroup.rotation.x = activeCar.bodyRoll;
        rig.bodyGroup.rotation.z = -activeCar.bodyPitch;

        for (let i = 0; i < rig.frontSteerPivots.length; i++) {
          rig.frontSteerPivots[i].rotation.y = -activeCar.steerAngle;
        }
        if (rig.steeringWheelPivot) {
          rig.steeringWheelPivot.rotation.x = activeCar.steerAngle * 4.2;
        }
        for (let i = 0; i < rig.wheelSpinGroups.length; i++) {
          rig.wheelSpinGroups[i].rotation.z = -activeCar.wheelSpin;
        }

        // Responsive brake, reverse & toggleable headlight lamps (+ lightweight pooled forward SpotLight beam!)
        const lightsOn =
          headlightsOverride !== null
            ? headlightsOverride
            : this.currentMood === 'night' || this.currentMood === 'sunset';
        const idleTail = lightsOn ? 0.72 : 0.22;
        rig.brakeLightMat.emissiveIntensity = activeCar.braking ? 2.8 : idleTail;
        rig.reverseLightMat.emissiveIntensity = activeCar.reversing ? 2.2 : 0;
        if (rig.headlightMats && rig.baseHeadlightEmissive) {
          for (let i = 0; i < rig.headlightMats.length; i++) {
            rig.headlightMats[i].emissiveIntensity =
              headlightsOverride === null
                ? rig.baseHeadlightEmissive[i]
                : headlightsOverride
                  ? 2.2
                  : 0.04;
          }
        }
        if (lightsOn) {
          if (!this.carHeadlightBeam || !this.carHeadlightTarget) {
            const beam = new THREE.SpotLight('#FFF4D6', 0, 42, Math.PI * 0.26, 0.58, 1.3);
            beam.castShadow = false;
            const tgt = new THREE.Object3D();
            this.scene.add(beam, tgt);
            beam.target = tgt;
            this.carHeadlightBeam = beam;
            this.carHeadlightTarget = tgt;
          }
          const cosH = Math.cos(activeCar.heading);
          const sinH = Math.sin(activeCar.heading);
          const frontDist = Math.max(1.5, activeCar.w * this.s * 0.46);
          const cx3 = activeCar.x * this.s;
          const cz3 = activeCar.y * this.s;
          this.carHeadlightBeam.position.set(
            cx3 + cosH * frontDist,
            elevY + 0.78,
            cz3 + sinH * frontDist,
          );
          this.carHeadlightTarget.position.set(
            cx3 + cosH * (frontDist + 18),
            elevY + 0.05,
            cz3 + sinH * (frontDist + 18),
          );
          this.carHeadlightBeam.intensity =
            this.currentMood === 'night' ? 38 : this.currentMood === 'sunset' ? 18 : 6;
          this.carHeadlightBeam.visible = true;
          showBeam = true;
        }

        // Emit pooled rubber skid marks & white tire smoke from BOTH rear tires while drifting!
        if (activeCar.driftIntensity > 0.2 && activeCar.speedMps > 2.0) {
          const cosH = Math.cos(activeCar.heading);
          const sinH = Math.sin(activeCar.heading);
          const rightX = -sinH;
          const rightZ = cosH;
          const velAngle = Math.atan2(activeCar.vy, activeCar.vx);
          const cx3 = activeCar.x * this.s;
          const cz3 = activeCar.y * this.s;

          this.skidEmitAcc += rDt * (18 + activeCar.speedMps * 2.2);
          if (this.skidEmitAcc >= 1) {
            this.skidEmitAcc = 0;
            const lenScale = Math.min(2.1, Math.max(0.75, activeCar.speedMps * 0.14));
            for (const side of [-1, 1]) {
              const wx = cx3 + cosH * rig.rearAxleX + rightX * (side * rig.halfTrackZ);
              const wz = cz3 + sinH * rig.rearAxleX + rightZ * (side * rig.halfTrackZ);
              this.fxDummy.position.set(wx, elevY + 0.042, wz);
              this.fxDummy.rotation.set(0, -velAngle, 0);
              this.fxDummy.scale.set(lenScale, 1, 0.75 + activeCar.driftIntensity * 0.4);
              this.fxDummy.updateMatrix();
              this.skidMesh.setMatrixAt(this.skidCursor, this.fxDummy.matrix);
              this.skidCursor = (this.skidCursor + 1) % this.skidMax;
              if (this.skidCount < this.skidMax) this.skidCount++;
            }
            this.skidMesh.count = this.skidCount;
            this.skidMesh.instanceMatrix.needsUpdate = true;
          }

          this.smokeEmitAcc += rDt * (10 + activeCar.driftIntensity * 22);
          if (this.smokeEmitAcc >= 1) {
            this.smokeEmitAcc = 0;
            for (const side of [-1, 1]) {
              const p = this.smokeParticles[this.smokeCursor];
              this.smokeCursor = (this.smokeCursor + 1) % this.smokeMax;
              if (!p.active) this.smokeActiveCount++;
              p.active = true;
              p.x = cx3 + cosH * (rig.rearAxleX - 0.12) + rightX * (side * rig.halfTrackZ);
              p.y = elevY + 0.16;
              p.z = cz3 + sinH * (rig.rearAxleX - 0.12) + rightZ * (side * rig.halfTrackZ);
              const jitter = (Math.random() - 0.5) * 0.9;
              p.vx = -cosH * 0.9 + rightX * jitter;
              p.vy = 0.85 + Math.random() * 0.65;
              p.vz = -sinH * 0.9 + rightZ * jitter;
              p.age = 0;
              p.life = 0.55 + Math.random() * 0.35;
              p.scale0 = 0.55 + activeCar.driftIntensity * 0.55;
            }
          }
        }
      }
    }
    if (!showBeam && this.carHeadlightBeam) {
      this.carHeadlightBeam.visible = false;
    }

    // Advance active smoke puffs with ZERO per-frame allocations
    if (this.smokeActiveCount > 0) {
      let alive = 0;
      for (let i = 0; i < this.smokeMax; i++) {
        const p = this.smokeParticles[i];
        if (!p.active) continue;
        p.age += rDt;
        if (p.age >= p.life) {
          p.active = false;
          this.fxDummy.position.set(0, -100, 0);
          this.fxDummy.scale.set(0, 0, 0);
          this.fxDummy.updateMatrix();
          this.smokeMesh.setMatrixAt(i, this.fxDummy.matrix);
          continue;
        }
        alive++;
        const t = p.age / p.life;
        p.x += p.vx * rDt;
        p.y += p.vy * rDt;
        p.z += p.vz * rDt;
        p.vx *= Math.exp(-2.2 * rDt);
        p.vz *= Math.exp(-2.2 * rDt);
        // Grow rapidly then shrink gently to zero at end of life (no per-instance alpha needed!)
        const env = t < 0.35 ? 0.65 + (t / 0.35) * 1.65 : 2.3 * (1 - (t - 0.35) / 0.65);
        const sc = Math.max(0.01, p.scale0 * env);
        this.fxDummy.position.set(p.x, p.y, p.z);
        this.fxDummy.rotation.set(t * 2.1, t * 1.4 + i, 0);
        this.fxDummy.scale.set(sc, sc * 0.78, sc);
        this.fxDummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.fxDummy.matrix);
      }
      this.smokeActiveCount = alive;
      this.smokeMesh.visible = alive > 0;
      this.smokeMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateZoneHighlight(map: MapDefinition, zoneId: string | null, timeSec: number) {
    const key = zoneId ? `${this.builtKey}:${zoneId}` : 'none';
    if (key !== this.lastZoneHighlightKey) {
      this.lastZoneHighlightKey = key;
      this.clearGroup(this.zoneHighlightGroup);
      if (zoneId) {
        const z = map.zones.find((it) => it.id === zoneId);
        if (z) {
          const w = z.w * this.s;
          const h = z.h * this.s;
          const cx = (z.x + z.w / 2) * this.s;
          const cz = (z.y + z.h / 2) * this.s;
          const isCircle = Boolean(z.rounded && z.rounded >= Math.min(z.w, z.h) / 2 - 2);
          const col = z.kind === 'stage' ? '#D97757' : '#4A7C59';
          const geo = isCircle
            ? new THREE.CircleGeometry(Math.min(w, h) / 2, 48)
            : new THREE.PlaneGeometry(w, h);
          const mat = new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: 0.12,
            depthWrite: false,
          });
          const m = new THREE.Mesh(geo, mat);
          m.rotation.x = -Math.PI / 2;
          m.position.set(cx, z.kind === 'stage' ? 0.236 : 0.028, cz);
          this.zoneHighlightGroup.add(m);
        }
      }
    }

    if (this.zoneHighlightGroup.children.length > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.2);
      const mesh = this.zoneHighlightGroup.children[0] as THREE.Mesh;
      (mesh.material as THREE.MeshBasicMaterial).opacity = 0.08 + pulse * 0.06;
    }
  }

  private updatePathVisual(self: RenderPeer, path: Waypoint[], buildMode: boolean, timeSec: number) {
    if (buildMode || path.length === 0) {
      if (this.pathLine) {
        this.pathLine.visible = false;
        this.lastPathHash = '';
      }
      this.pathGoalMesh.visible = false;
      return;
    }

    const last = path[path.length - 1];
    const hash = `${path.length}:${Math.round(self.renderX * 0.5)},${Math.round(self.renderY * 0.5)}:${Math.round(path[0].x)},${Math.round(path[0].y)}:${Math.round(last.x)},${Math.round(last.y)}`;
    if (hash !== this.lastPathHash || !this.pathLine || !this.pathLinePosAttr) {
      this.lastPathHash = hash;
      const vertCount = Math.min(path.length + 1, this.pathLineMaxVerts);
      if (!this.pathLine || !this.pathLinePosAttr) {
        const buf = new Float32Array(this.pathLineMaxVerts * 3);
        this.pathLinePosAttr = new THREE.BufferAttribute(buf, 3);
        this.pathLinePosAttr.setUsage(THREE.DynamicDrawUsage);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', this.pathLinePosAttr);
        this.pathLine = new THREE.Line(geo, this.pathLineMat);
        this.pathLine.frustumCulled = false;
        this.overlayGroup.add(this.pathLine);
      }
      const arr = this.pathLinePosAttr.array as Float32Array;
      arr[0] = self.renderX * this.s;
      arr[1] = 0.08;
      arr[2] = self.renderY * this.s;
      for (let i = 0; i < vertCount - 1; i++) {
        const wp = path[i];
        arr[(i + 1) * 3] = wp.x * this.s;
        arr[(i + 1) * 3 + 1] = 0.08;
        arr[(i + 1) * 3 + 2] = wp.y * this.s;
      }
      this.pathLinePosAttr.needsUpdate = true;
      this.pathLine.geometry.setDrawRange(0, vertCount);
      this.pathLine.visible = true;
    }

    const pulse = 1 + Math.sin(timeSec * 6) * 0.16;
    this.pathGoalMesh.visible = true;
    this.pathGoalMesh.position.set(last.x * this.s, 0.06, last.y * this.s);
    this.pathGoalMesh.scale.set(pulse, pulse, 1);
  }

  private updateDemoBeacons(
    enabled: boolean,
    sources: RenderDemoSource[],
    locale: Locale,
    timeSec: number,
  ) {
    const keep = new Set<string>();
    if (enabled) {
      for (const ds of sources) {
        if (ds.def.isPerson) continue;
        const key = `${ds.def.id}:${locale}`;
        keep.add(key);
        let grp = this.beaconLabels.get(key);
        if (!grp) {
          grp = new THREE.Group();
    const pill = this.makePillSprite(
      `${ds.def.emoji} ${locale === 'fa' ? ds.def.nameFa : ds.def.nameEn}`,
      locale,
      {
        bg: 'rgba(255, 252, 247, 0.92)',
        fg: '#2B2622',
        border: '#D97757',
        scale: this.isCompactScale ? 0.24 : 0.44,
      },
    );
    pill.position.y = this.isCompactScale ? 1.08 : 1.65;
    grp.add(pill);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(this.isCompactScale ? 0.36 : 0.84, this.isCompactScale ? 0.44 : 1, 32),
            new THREE.MeshBasicMaterial({
              color: '#D97757',
              transparent: true,
              opacity: 0.45,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.06;
          ring.name = 'ring';
          grp.add(ring);

          grp.position.set(ds.def.x * this.s, 0, ds.def.y * this.s);
          this.beaconGroup.add(grp);
          this.beaconLabels.set(key, grp);
        }

        const ring = grp.getObjectByName('ring') as THREE.Mesh | undefined;
        if (ring) {
          ring.visible = ds.link.audible;
          if (ds.link.audible) {
            const ph = (timeSec * 0.75) % 1;
            const s = 0.55 + ph * 1.1;
            ring.scale.set(s, s, 1);
            const mat = ring.material as THREE.MeshBasicMaterial;
            mat.color.set(ds.link.occludedCount > 0 ? '#C47A2A' : '#D97757');
            mat.opacity = (1 - ph) * 0.55;
          }
        }
      }
    }

    for (const [k, grp] of this.beaconLabels.entries()) {
      if (!keep.has(k)) {
        this.clearGroup(grp);
        this.beaconGroup.remove(grp);
        this.beaconLabels.delete(k);
      }
    }
  }

  private createAvatarRig(id: string, color: string, isSelf: boolean): AvatarRig {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    // Deterministic character styling (skin tone, hair shade, blocky hairstyle, trousers, glasses)
    let seed = 0;
    for (let i = 0; i < id.length; i++) seed = (Math.imul(seed, 31) + id.charCodeAt(i)) >>> 0;
    const isTeacher = id === 'demo-teacher';
    const isClassmateWin = id === 'demo-classmate';
    const isStudentBack = id === 'demo-student-back';

    const skinPalette = ['#F3D5BE', '#EAC2A3', '#DCB08D', '#F6DEC9', '#C9956E'];
    const hairPalette = ['#2B211A', '#4A3425', '#1F1E22', '#61412A', '#3D2B22'];
    const pantPalette = ['#2C3440', '#38414C', '#3E3934', '#2F3A38', '#333642'];

    const skinHex = isTeacher
      ? '#F2D2BA'
      : isClassmateWin
        ? '#E8C0A0'
        : isStudentBack
          ? '#DFB491'
          : skinPalette[seed % skinPalette.length];
    const hairHex = isTeacher
      ? '#3A281E'
      : isClassmateWin
        ? '#241D18'
        : isStudentBack
          ? '#4D3524'
          : hairPalette[(seed >>> 3) % hairPalette.length];
    const pantHex = isTeacher ? '#242B35' : pantPalette[(seed >>> 6) % pantPalette.length];
    const hairStyle = isTeacher ? 0 : isClassmateWin ? 1 : isStudentBack ? 2 : (seed >>> 9) % 4;
    const hasGlasses = isTeacher || (seed % 7 === 0);

    // Helper for crisp stylized micro-beveled square voxel blocks (catches sunlight/IBL edge sheen!)
    const box = (w: number, h: number, d: number, r = 0.012) =>
      new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.22));

    const fabricBump = this.getFabricBump();
    const skinMat = new THREE.MeshStandardMaterial({
      color: skinHex,
      roughness: 0.56,
      metalness: 0.01,
      envMapIntensity: 0.65,
    });
    const noseMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(skinHex).multiplyScalar(0.92),
      roughness: 0.6,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: hairHex,
      roughness: 0.42,
      metalness: 0.06,
      envMapIntensity: 0.85,
    });
    const hairHiMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hairHex).offsetHSL(0, 0, 0.06),
      roughness: 0.36,
      metalness: 0.08,
      envMapIntensity: 0.9,
    });
    const pantMat = new THREE.MeshStandardMaterial({
      color: pantHex,
      bumpMap: fabricBump,
      bumpScale: 0.008,
      roughness: 0.84,
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: isTeacher ? '#2F2620' : '#E8E3DA',
      roughness: isTeacher ? 0.34 : 0.62,
    });
    const shoeAccentMat = new THREE.MeshStandardMaterial({
      color: isTeacher ? '#44372E' : '#3C4654',
      roughness: 0.58,
    });
    const soleMat = new THREE.MeshStandardMaterial({ color: '#FAF8F4', roughness: 0.85 });
    const torsoMat = new THREE.MeshStandardMaterial({
      color,
      bumpMap: fabricBump,
      bumpScale: 0.011,
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.68,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      color,
      bumpMap: fabricBump,
      bumpScale: 0.011,
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.68,
    });
    const shirtMat = new THREE.MeshStandardMaterial({ color: '#F9F6F0', roughness: 0.74 });

    // Soft grounded shadow pad (subtle rounded square shadow matching blocky aesthetic)
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.68),
      new THREE.MeshBasicMaterial({ color: '#1A140F', transparent: true, opacity: 0.19, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.022;
    root.add(shadow);

    // Self subtle ground locator ring
    if (isSelf) {
      const selfRing = new THREE.Mesh(
        new THREE.RingGeometry(0.47, 0.54, 4),
        new THREE.MeshBasicMaterial({
          color: '#1C1917',
          transparent: true,
          opacity: 0.75,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      selfRing.rotation.x = -Math.PI / 2;
      selfRing.rotation.z = Math.PI / 4;
      selfRing.position.y = 0.034;
      root.add(selfRing);
    }

    const hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.54, 0.63, 4),
      new THREE.MeshBasicMaterial({
        color: '#D97757',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.rotation.z = Math.PI / 4;
    hoverRing.position.y = 0.036;
    hoverRing.visible = false;
    root.add(hoverRing);

    // --- Articulated Blocky Legs & Two-Tone Square Sneakers (hip y = 0.72, local +X = forward) ---
    const buildLeg = (sideZ: number) => {
      const hip = new THREE.Group();
      hip.position.set(0, 0.72, sideZ);

      const thigh = new THREE.Mesh(box(0.175, 0.34, 0.18, 0.014), pantMat);
      thigh.position.y = -0.16;
      thigh.castShadow = true;
      thigh.receiveShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.32, 0);
      hip.add(knee);

      const shin = new THREE.Mesh(box(0.16, 0.32, 0.165, 0.012), pantMat);
      shin.position.y = -0.155;
      shin.castShadow = true;
      shin.receiveShadow = true;
      knee.add(shin);

      // Trouser cuff band
      const cuff = new THREE.Mesh(box(0.172, 0.035, 0.176, 0.008), pantMat);
      cuff.position.y = -0.29;
      knee.add(cuff);

      // Crisp boxy two-tone sneaker / teacher loafer with flat sole at y = -0.40 (world y = 0.00!)
      const shoe = new THREE.Mesh(box(0.24, 0.082, 0.172, 0.014), shoeMat);
      shoe.position.set(0.036, -0.345, 0);
      shoe.castShadow = true;
      const stripe = new THREE.Mesh(box(0.09, 0.038, 0.178, 0.006), shoeAccentMat);
      stripe.position.set(0.01, -0.345, 0);
      const sole = new THREE.Mesh(box(0.252, 0.028, 0.182, 0.006), soleMat);
      sole.position.set(0.036, -0.386, 0);
      knee.add(shoe, stripe, sole);

      return { hip, knee };
    };
    const leftL = buildLeg(-0.105);
    const rightL = buildLeg(0.105);
    bodyGroup.add(leftL.hip, rightL.hip);

    // Blocky pelvis + crisp belt & metallic square buckle
    const hipsMesh = new THREE.Mesh(box(0.23, 0.12, 0.395, 0.014), pantMat);
    hipsMesh.position.y = 0.725;
    hipsMesh.castShadow = true;
    bodyGroup.add(hipsMesh);

    const belt = new THREE.Mesh(
      box(0.246, 0.044, 0.41, 0.008),
      new THREE.MeshStandardMaterial({ color: '#35281F', roughness: 0.46 }),
    );
    belt.position.y = 0.785;
    const buckle = new THREE.Mesh(
      box(0.022, 0.042, 0.068, 0.004),
      new THREE.MeshStandardMaterial({ color: '#D4B06A', roughness: 0.22, metalness: 0.86 }),
    );
    buckle.position.set(0.122, 0.785, 0);
    bodyGroup.add(belt, buckle);

    // --- Blocky Upper Body Group (breathes, twists opposite legs & leans while talking!) ---
    const upperBody = new THREE.Group();
    upperBody.position.y = 0.79;
    bodyGroup.add(upperBody);

    // Sculpted boxy torso (crisp micro-beveled rectangular block w/ fabric bump!)
    const chest = new THREE.Mesh(box(0.245, 0.48, 0.42, 0.018), torsoMat);
    chest.position.y = 0.245;
    chest.castShadow = true;
    chest.receiveShadow = true;
    upperBody.add(chest);

    // Ribbed bottom hem trim
    const hem = new THREE.Mesh(box(0.256, 0.048, 0.432, 0.01), torsoMat);
    hem.position.y = 0.032;
    upperBody.add(hem);

    // Crisp square shirt collar + front V-placket peek
    const collarBlock = new THREE.Mesh(box(0.21, 0.044, 0.23, 0.008), shirtMat);
    collarBlock.position.set(0.012, 0.492, 0);
    const vShirt = new THREE.Mesh(box(0.022, 0.17, 0.11, 0.005), shirtMat);
    vShirt.position.set(0.12, 0.39, 0);
    upperBody.add(collarBlock, vShirt);

    if (isTeacher) {
      // Tailored boxy blazer lapels, slim tie & ID badge for teacher
      const lapelMat = new THREE.MeshStandardMaterial({ color: '#244157', roughness: 0.64 });
      for (const sz of [-0.072, 0.072]) {
        const lapel = new THREE.Mesh(box(0.026, 0.22, 0.056, 0.006), lapelMat);
        lapel.position.set(0.126, 0.355, sz);
        upperBody.add(lapel);
      }
      const tie = new THREE.Mesh(
        box(0.024, 0.2, 0.038, 0.004),
        new THREE.MeshStandardMaterial({ color: '#B85442', roughness: 0.58 }),
      );
      tie.position.set(0.126, 0.335, 0);
      const badge = new THREE.Mesh(box(0.016, 0.082, 0.062, 0.004), shirtMat);
      badge.position.set(0.132, 0.24, -0.105);
      const badgeBar = new THREE.Mesh(box(0.018, 0.018, 0.056, 0.002), lapelMat);
      badgeBar.position.set(0.134, 0.268, -0.105);
      upperBody.add(tie, badge, badgeBar);
    } else {
      // Crisp varsity pocket & subtle contrasting stripe accent on student sweaters
      const accentBand = new THREE.Mesh(
        box(0.254, 0.036, 0.428, 0.006),
        shirtMat,
      );
      accentBand.position.y = 0.145;
      const pocket = new THREE.Mesh(box(0.018, 0.082, 0.078, 0.005), shirtMat);
      pocket.position.set(0.125, 0.305, -0.105);
      upperBody.add(accentBand, pocket);
    }

    // --- Articulated Blocky Arms with Real Elbow Joints + Square Cuffs & Hands ---
    const buildArm = (sideZ: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(0, 0.42, sideZ);

      // Subtle square shoulder cap
      const cap = new THREE.Mesh(box(0.145, 0.11, 0.142, 0.012), sleeveMat);
      cap.position.y = 0.005;
      cap.castShadow = true;
      shoulder.add(cap);

      const upper = new THREE.Mesh(box(0.132, 0.22, 0.132, 0.012), sleeveMat);
      upper.position.y = -0.115;
      upper.castShadow = true;
      upper.receiveShadow = true;
      shoulder.add(upper);

      // Real articulated elbow pivot at y = -0.22
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.22, 0);
      shoulder.add(elbow);

      const lower = new THREE.Mesh(box(0.122, 0.195, 0.122, 0.011), sleeveMat);
      lower.position.y = -0.095;
      lower.castShadow = true;
      elbow.add(lower);

      const cuff = new THREE.Mesh(box(0.13, 0.032, 0.13, 0.006), shirtMat);
      cuff.position.y = -0.19;
      elbow.add(cuff);

      const hand = new THREE.Mesh(box(0.112, 0.095, 0.11, 0.012), skinMat);
      hand.position.set(0.004, -0.245, 0);
      hand.castShadow = true;
      elbow.add(hand);

      return { shoulder, elbow };
    };
    const leftA = buildArm(-0.28);
    const rightA = buildArm(0.28);
    upperBody.add(leftA.shoulder, rightA.shoulder);

    // Blocky neck
    const neck = new THREE.Mesh(box(0.135, 0.1, 0.145, 0.01), skinMat);
    neck.position.y = 0.53;
    upperBody.add(neck);

    // --- Expressive Square/Voxel Head Group (pivots at neck top y = 0.56 inside upperBody) ---
    const headGroup = new THREE.Group();
    headGroup.position.set(0.008, 0.56, 0);
    upperBody.add(headGroup);

    // Iconic micro-beveled square character head (0.41 × 0.41 × 0.41, faces +X)
    const headMesh = new THREE.Mesh(box(0.4, 0.4, 0.4, 0.022), skinMat);
    headMesh.position.y = 0.205;
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headGroup.add(headMesh);

    // Crisp square side ears
    for (const sz of [-0.21, 0.21]) {
      const ear = new THREE.Mesh(box(0.06, 0.088, 0.036, 0.008), skinMat);
      ear.position.set(-0.01, 0.195, sz);
      headGroup.add(ear);
    }

    // Subtle square sculpted nose
    const nose = new THREE.Mesh(box(0.036, 0.044, 0.044, 0.007), noseMat);
    nose.position.set(0.212, 0.18, 0);
    headGroup.add(nose);

    // Warm rosy square cheek blush tiles
    const cheekMat = new THREE.MeshStandardMaterial({
      color: '#E58E7D',
      roughness: 0.78,
      transparent: true,
      opacity: 0.36,
    });
    for (const sz of [-0.118, 0.118]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.032, 0.056), cheekMat);
      cheek.position.set(0.201, 0.146, sz);
      headGroup.add(cheek);
    }

    // Crisp layered square glossy eyes (sclera + dark square iris + pixel white catchlight!)
    const scleraMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.14 });
    const irisMat = new THREE.MeshStandardMaterial({ color: '#1C1815', roughness: 0.08, metalness: 0.12 });
    const glintMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    const buildEye = (sz: number) => {
      const eg = new THREE.Group();
      eg.position.set(0.198, 0.218, sz);
      const sclera = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.072, 0.074), scleraMat);
      const iris = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.058, 0.054), irisMat);
      iris.position.set(0.003, -0.002, sz > 0 ? -0.005 : 0.005);
      const glint = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.02, 0.02), glintMat);
      glint.position.set(0.009, 0.016, sz > 0 ? -0.016 : 0.016);
      eg.add(sclera, iris, glint);
      return eg;
    };
    const eyeL = buildEye(-0.088);
    const eyeR = buildEye(0.088);
    headGroup.add(eyeL, eyeR);

    // Crisp square eyebrows
    for (const sz of [-0.088, 0.088]) {
      const brow = new THREE.Mesh(box(0.018, 0.02, 0.086, 0.004), hairMat);
      brow.position.set(0.204, 0.278, sz);
      brow.rotation.x = sz > 0 ? 0.04 : -0.04;
      headGroup.add(brow);
    }

    // Animated square mouth with soft recessed tone
    const mouthMesh = new THREE.Mesh(
      box(0.02, 0.022, 0.082, 0.005),
      new THREE.MeshStandardMaterial({ color: '#7D3F39', roughness: 0.52 }),
    );
    mouthMesh.position.set(0.202, 0.108, 0);
    headGroup.add(mouthMesh);

    // Stylish rectangular square-frame glasses (teacher + deterministic peers)
    if (hasGlasses) {
      const frameMat = new THREE.MeshStandardMaterial({
        color: isTeacher ? '#C69D59' : '#262422',
        roughness: 0.22,
        metalness: 0.82,
      });
      const lensMat = new THREE.MeshStandardMaterial({
        color: '#E4F3FA',
        transparent: true,
        opacity: 0.22,
        roughness: 0.04,
      });
      const gw = 0.112;
      const gh = 0.098;
      const bt = 0.012;
      for (const sz of [-0.088, 0.088]) {
        const topB = new THREE.Mesh(new THREE.BoxGeometry(0.014, bt, gw), frameMat);
        topB.position.set(0.218, 0.218 + gh / 2, sz);
        const botB = topB.clone();
        botB.position.y = 0.218 - gh / 2;
        const inB = new THREE.Mesh(new THREE.BoxGeometry(0.014, gh + bt, bt), frameMat);
        inB.position.set(0.218, 0.218, sz - (sz > 0 ? gw / 2 : -gw / 2));
        const outB = inB.clone();
        outB.position.z = sz + (sz > 0 ? gw / 2 : -gw / 2);
        const lens = new THREE.Mesh(new THREE.PlaneGeometry(gw - bt, gh - bt), lensMat);
        lens.rotation.y = Math.PI / 2;
        lens.position.set(0.216, 0.218, sz);
        const temple = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, 0.012), frameMat);
        temple.position.set(0.102, 0.226, sz + (sz > 0 ? gw / 2 : -gw / 2));
        headGroup.add(topB, botB, inB, outB, lens, temple);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.068), frameMat);
      bridge.position.set(0.218, 0.23, 0);
      headGroup.add(bridge);
    }

    // --- 4 Distinct Sculpted Blocky Voxel Hairstyles ---
    const topCap = new THREE.Mesh(box(0.435, 0.11, 0.435, 0.016), hairMat);
    topCap.position.set(-0.008, 0.39, 0);
    topCap.castShadow = true;
    headGroup.add(topCap);

    // Clean back hair wall
    const backWall = new THREE.Mesh(box(0.075, 0.34, 0.43, 0.012), hairMat);
    backWall.position.set(-0.19, 0.23, 0);
    backWall.castShadow = true;
    headGroup.add(backWall);

    // Upper side hair bands above ears
    for (const sz of [-0.202, 0.202]) {
      const sideBand = new THREE.Mesh(box(0.36, 0.13, 0.042, 0.008), hairMat);
      sideBand.position.set(-0.03, 0.31, sz);
      headGroup.add(sideBand);
    }

    if (hairStyle === 0) {
      // Teacher: sleek blocky side-parted bangs + square back chignon bun w/ gold band
      const crownHi = new THREE.Mesh(box(0.32, 0.04, 0.34, 0.01), hairHiMat);
      crownHi.position.set(0.01, 0.45, -0.02);
      const bangL = new THREE.Mesh(box(0.06, 0.088, 0.24, 0.01), hairMat);
      bangL.position.set(0.196, 0.342, -0.09);
      const bangR = new THREE.Mesh(box(0.056, 0.064, 0.14, 0.008), hairMat);
      bangR.position.set(0.194, 0.354, 0.135);
      const bun = new THREE.Mesh(box(0.13, 0.145, 0.16, 0.018), hairMat);
      bun.position.set(-0.275, 0.265, 0);
      bun.castShadow = true;
      const pinBand = new THREE.Mesh(
        box(0.032, 0.11, 0.12, 0.006),
        new THREE.MeshStandardMaterial({ color: '#D4B06A', roughness: 0.24, metalness: 0.84 }),
      );
      pinBand.position.set(-0.222, 0.265, 0);
      headGroup.add(crownHi, bangL, bangR, bun, pinBand);
    } else if (hairStyle === 1) {
      // Student messy voxel wave / side-swept blocky quiff
      const q1 = new THREE.Mesh(box(0.24, 0.085, 0.22, 0.012), hairHiMat);
      q1.position.set(0.11, 0.452, -0.05);
      const q2 = new THREE.Mesh(box(0.18, 0.065, 0.19, 0.01), hairMat);
      q2.position.set(0.03, 0.462, 0.11);
      const q3 = new THREE.Mesh(box(0.065, 0.092, 0.15, 0.01), hairMat);
      q3.position.set(0.198, 0.348, -0.07);
      const q4 = new THREE.Mesh(box(0.058, 0.065, 0.12, 0.008), hairHiMat);
      q4.position.set(0.195, 0.362, 0.11);
      for (const sz of [-0.204, 0.204]) {
        const sb = new THREE.Mesh(box(0.075, 0.12, 0.038, 0.006), hairMat);
        sb.position.set(0.085, 0.23, sz);
        headGroup.add(sb);
      }
      headGroup.add(q1, q2, q3, q4);
    } else if (hairStyle === 2) {
      // Clean stepped academic flat-top / side-part crop
      const topBlock = new THREE.Mesh(box(0.38, 0.078, 0.36, 0.014), hairHiMat);
      topBlock.position.set(0.022, 0.448, 0.025);
      topBlock.castShadow = true;
      const fringe = new THREE.Mesh(box(0.062, 0.065, 0.31, 0.008), hairMat);
      fringe.position.set(0.196, 0.362, 0.04);
      headGroup.add(topBlock, fringe);
    } else {
      // Sleek layered boxy shoulder-skimming bob
      const topHi = new THREE.Mesh(box(0.38, 0.042, 0.38, 0.01), hairHiMat);
      topHi.position.set(0, 0.448, 0);
      for (const sz of [-0.205, 0.205]) {
        const sideLock = new THREE.Mesh(box(0.24, 0.36, 0.065, 0.012), hairMat);
        sideLock.position.set(-0.075, 0.16, sz);
        sideLock.castShadow = true;
        headGroup.add(sideLock);
      }
      const curtain = new THREE.Mesh(box(0.085, 0.16, 0.44, 0.012), hairMat);
      curtain.position.set(-0.19, 0.04, 0);
      const fringe = new THREE.Mesh(box(0.056, 0.075, 0.38, 0.008), hairMat);
      fringe.position.set(0.196, 0.352, 0);
      headGroup.add(topHi, curtain, fringe);
    }

    // Crisp square studio headphones (real mic-active remote peers)
    const headphoneGroup = new THREE.Group();
    const hpMat = new THREE.MeshStandardMaterial({ color: '#262422', roughness: 0.3, metalness: 0.58 });
    const padMat = new THREE.MeshStandardMaterial({ color: '#3C3732', roughness: 0.78 });
    const bandTop = new THREE.Mesh(box(0.055, 0.036, 0.5, 0.008), hpMat);
    bandTop.position.set(-0.01, 0.485, 0);
    headphoneGroup.add(bandTop);
    for (const sz of [-0.248, 0.248]) {
      const armH = new THREE.Mesh(box(0.045, 0.27, 0.028, 0.006), hpMat);
      armH.position.set(-0.01, 0.35, sz);
      const cup = new THREE.Mesh(box(0.13, 0.14, 0.048, 0.012), hpMat);
      cup.position.set(-0.01, 0.2, sz + (sz > 0 ? 0.012 : -0.012));
      const pad = new THREE.Mesh(box(0.118, 0.128, 0.028, 0.008), padMat);
      pad.position.set(-0.01, 0.2, sz - (sz > 0 ? 0.01 : -0.01));
      headphoneGroup.add(armH, cup, pad);
    }
    headGroup.add(headphoneGroup);

    // Live circular webcam video billboard over head when camera is ON
    const videoMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    const videoDisc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), videoMat);
    videoDisc.position.y = 1.56;
    videoDisc.visible = false;
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.465, 32),
      new THREE.MeshBasicMaterial({ color: '#FFFCF7', side: THREE.DoubleSide }),
    );
    videoDisc.add(rim);
    root.add(videoDisc);

    // Subtle floating emoji crest (only for real peers with custom emoji & no webcam)
    const emojiSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    emojiSprite.position.set(0, 1.94, 0);
    emojiSprite.scale.set(0.32, 0.32, 1);
    emojiSprite.visible = false;
    root.add(emojiSprite);

    // High-contrast floating nameplate pill
    const labelSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    labelSprite.position.set(0, 2.16, 0);
    root.add(labelSprite);

    // Two expanding speaking rings on floor
    const waveRings: THREE.Mesh[] = [];
    for (let i = 0; i < 2; i++) {
      const wr = new THREE.Mesh(
        new THREE.RingGeometry(0.86, 1, 36),
        new THREE.MeshBasicMaterial({
          color: isSelf ? '#D97757' : '#2E8B7A',
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      wr.rotation.x = -Math.PI / 2;
      wr.position.y = 0.044;
      wr.visible = false;
      root.add(wr);
      waveRings.push(wr);
    }

    return {
      root,
      bodyGroup,
      upperBody,
      headGroup,
      torsoMat,
      sleeveMat,
      armL: leftA.shoulder,
      armR: rightA.shoulder,
      forearmL: leftA.elbow,
      forearmR: rightA.elbow,
      legL: leftL.hip,
      legR: rightL.hip,
      lowerLegL: leftL.knee,
      lowerLegR: rightL.knee,
      eyeL,
      eyeR,
      mouthMesh,
      videoDisc,
      videoMat,
      videoTex: null,
      videoSourceEl: null,
      headphoneGroup,
      emojiSprite,
      emojiKey: '',
      labelSprite,
      labelKey: '',
      waveRings,
      hoverRing,
      lastColor: color,
      lastX: 0,
      lastZ: 0,
      walkPhase: 0,
      animSeed: (seed % 1000) / 100,
      smoothSpeed: 0,
      visualFacing: Number.NaN,
      turnVel: 0,
      sitBlend: 0,
      talkBlend: 0,
      handBlend: 0,
      smoothMouthY: 0.72,
      smoothMouthW: 1.04,
      lookYaw: 0,
      lookPitch: 0,
      targetLookYaw: 0,
      targetLookPitch: 0,
      nextLookAt: 0,
      isTeacher,
      jumpBlend: 0,
    };
  }

  private syncAvatarRig(
    id: string,
    opts: {
      x: number;
      y: number;
      facing: number;
      name: string;
      color: string;
      emoji: string;
      isSelf: boolean;
      isDemo: boolean;
      micOn: boolean;
      speaking: boolean;
      audioLevel: number;
      handRaised: boolean;
      status: PeerState['status'];
      sitting: boolean;
      link?: AcousticLink;
      videoEl: HTMLVideoElement | null;
      hovered: boolean;
      visible: boolean;
      floorLift: number;
      /** Transient vertical jump offset above the walkable floor (meters, >= 0) */
      jumpY?: number;
      locale: Locale;
      timeSec: number;
      dt: number;
    },
  ) {
    let rig = this.avatarRigs.get(id);
    if (!rig) {
      // Defer creating 3D rig & nameplate canvas for out-of-view remote peers until they first enter view!
      if (!opts.visible && !opts.isSelf && this.viewFrustumCulling) return;
      rig = this.createAvatarRig(id, opts.color, opts.isSelf);
      rig.lastX = opts.x * this.s;
      rig.lastZ = opts.y * this.s;
      rig.visualFacing = opts.facing;
      rig.sitBlend = opts.sitting ? 1 : 0;
      rig.jumpBlend = 0;
      rig.nextLookAt = opts.timeSec + 1.5 + (rig.animSeed % 2.4);
      this.avatarGroup.add(rig.root);
      this.avatarRigs.set(id, rig);
    }

    rig.root.visible = opts.visible;
    if (!opts.visible) {
      // Track latest world coords quietly so turning back doesn't spike walk speed
      rig.lastX = opts.x * this.s;
      rig.lastZ = opts.y * this.s;
      rig.visualFacing = opts.facing;
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, opts.dt));
    const damp = (rate: number) => 1 - Math.exp(-rate * dt);
    const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

    // Frame-rate-independent linear velocity & stride cycle
    const wx = opts.x * this.s;
    const wz = opts.y * this.s;
    const rawStep = Math.hypot(wx - rig.lastX, wz - rig.lastZ);
    rig.lastX = wx;
    rig.lastZ = wz;
    const speedMps = rawStep < 1.8 && !opts.sitting ? rawStep / dt : 0;
    const targetSpeed01 = speedMps > 0.12 ? Math.min(1.25, speedMps / 3.1) : 0;
    rig.smoothSpeed = lerp(rig.smoothSpeed, targetSpeed01, damp(targetSpeed01 > rig.smoothSpeed ? 13 : 10));
    const move01 = Math.min(1, rig.smoothSpeed);
    const sprintBoost = Math.max(0, rig.smoothSpeed - 0.85);

    if (speedMps > 0.12) {
      rig.walkPhase += rawStep * 3.85;
    } else if (rig.smoothSpeed < 0.04) {
      // Gently settle walk phase to nearest neutral zero-crossing so feet finish aligned
      const nearest = Math.round(rig.walkPhase / Math.PI) * Math.PI;
      rig.walkPhase = lerp(rig.walkPhase, nearest, damp(8));
    }

    // Smooth visual facing with subtle anticipation head-lead on turns
    if (!Number.isFinite(rig.visualFacing)) rig.visualFacing = opts.facing;
    const fDelta = normalizeAngleDelta(opts.facing - rig.visualFacing);
    const stepYaw = fDelta * damp(14);
    rig.visualFacing += stepYaw;
    rig.turnVel = lerp(rig.turnVel, Math.max(-1, Math.min(1, (stepYaw / dt) * 0.22)), damp(10));

    // Smooth state transitions (standing <-> sitting, quiet <-> speaking, hand down <-> up)
    rig.sitBlend = lerp(rig.sitBlend, opts.sitting ? 1 : 0, damp(9.5));
    const rawTalk = opts.speaking ? Math.min(1, Math.max(0.3, opts.audioLevel * 1.45)) : 0;
    rig.talkBlend = lerp(rig.talkBlend, rawTalk, damp(rawTalk > rig.talkBlend ? 14 : 7.5));
    rig.handBlend = lerp(rig.handBlend, opts.handRaised ? 1 : 0, damp(8.5));

    const sb = rig.sitBlend;
    const tb = rig.talkBlend;
    const hb = rig.handBlend;
    const standFactor = 1 - sb;
    const t = opts.timeSec;
    const ph = rig.animSeed;

    // Periodic lifelike gaze targets (subtle glances around class / toward board / down at notes)
    if (t >= rig.nextLookAt) {
      const h1 = Math.sin(t * 12.9898 + ph * 78.233) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin(t * 39.346 + ph * 11.135) * 24634.6345;
      const r2 = h2 - Math.floor(h2);
      if (r1 < 0.38) {
        // Look straight ahead attentively
        rig.targetLookYaw = 0;
        rig.targetLookPitch = 0;
      } else {
        rig.targetLookYaw = (r1 - 0.69) * (rig.isTeacher ? 0.95 : 0.62);
        rig.targetLookPitch = (r2 - 0.5) * (opts.sitting ? 0.22 : 0.14);
      }
      rig.nextLookAt = t + 2.2 + r2 * 2.8;
    }
    rig.lookYaw = lerp(rig.lookYaw, rig.targetLookYaw * (1 - move01 * 0.8), damp(4.5));
    rig.lookPitch = lerp(rig.lookPitch, rig.targetLookPitch * (1 - move01 * 0.7), damp(4.5));

    // --- Root placement & bouncy blocky gait elevation ---
    const wp = rig.walkPhase;
    const strideSin = Math.sin(wp);
    const strideCos = Math.cos(wp);
    const walkBounce = (1 - Math.abs(strideCos)) * (0.068 + sprintBoost * 0.032) * move01;
    const talkBounce = Math.abs(Math.sin(t * 5.2 + ph)) * 0.012 * tb * standFactor;
    const jumpY = opts.jumpY && Number.isFinite(opts.jumpY) ? Math.max(0, opts.jumpY) : 0;
    // Airborne pose blend follows the actual jump arc, decaying instantly on touchdown
    const targetJumpBlend = jumpY > 0.02 && !opts.sitting ? Math.min(1, jumpY / 0.42 + 0.35) : 0;
    rig.jumpBlend = lerp(rig.jumpBlend, targetJumpBlend, damp(targetJumpBlend > rig.jumpBlend ? 18 : 12));
    const jb = rig.jumpBlend;
    // Legs tuck up under the body while in the air instead of floating straight down
    const baseY = lerp(walkBounce + talkBounce, -0.24, sb) + jb * 0.085;

    rig.root.position.set(wx, opts.floorLift + jumpY, wz);
    rig.root.scale.set(1, 1, 1);
    rig.bodyGroup.position.y = baseY;
    rig.bodyGroup.rotation.y = -rig.visualFacing;
    // Crisp side-to-side hip rock when walking
    rig.bodyGroup.rotation.x = strideSin * 0.042 * move01 * standFactor;
    rig.bodyGroup.rotation.z = 0;

    // --- Upper body: breathing, counter-twist during walk, forward lean (note: -rz leans forward +X!) ---
    const breath = Math.sin(t * 2.0 + ph) * 0.009;
    const idleSwayX = Math.sin(t * 0.95 + ph * 1.4) * 0.018 * (1 - move01) * standFactor;
    const walkTwistY = -strideSin * 0.13 * move01 * standFactor;
    const talkTwistY = Math.sin(t * 2.9 + ph) * 0.08 * tb;
    const walkLeanFwd = -(0.08 + sprintBoost * 0.1) * move01 * standFactor;
    const seatLeanFwd = -(0.07 + 0.04 * tb) * sb;
    const talkLeanFwd = -(0.045 * tb) * standFactor;

    rig.upperBody.position.y = 0.79 + breath;
    rig.upperBody.rotation.y = walkTwistY + talkTwistY;
    rig.upperBody.rotation.x = idleSwayX + Math.sin(t * 3.4 + ph) * 0.025 * tb;
    rig.upperBody.rotation.z = walkLeanFwd + seatLeanFwd + talkLeanFwd;

    // --- Articulated Legs & Realistic Swing-Recovery Knee Bend ---
    const walkHipL = strideSin * (0.64 + sprintBoost * 0.22) * move01;
    const walkHipR = -strideSin * (0.64 + sprintBoost * 0.22) * move01;
    // Bend knee cleanly backward (-rz) during swing recovery phase only, straighten on heel-strike!
    const walkKneeL = -Math.max(0, strideCos) * (0.78 + sprintBoost * 0.28) * move01;
    const walkKneeR = -Math.max(0, -strideCos) * (0.78 + sprintBoost * 0.28) * move01;
    // Subtle seated foot tap / natural shift
    const seatFidget = Math.sin(t * 1.45 + ph * 2.3) * 0.028 * sb;

    const jumpHipL = 0.62 + Math.sin(t * 8.2 + ph) * 0.06;
    const jumpHipR = 0.34 + Math.sin(t * 8.2 + ph + 0.9) * 0.06;
    rig.legL.rotation.z = lerp(lerp(walkHipL, 1.48 + seatFidget, sb), jumpHipL, jb);
    rig.legR.rotation.z = lerp(lerp(walkHipR, 1.48 - seatFidget, sb), jumpHipR, jb);
    rig.lowerLegL.rotation.z = lerp(lerp(walkKneeL, -1.48 - seatFidget, sb), -1.05, jb);
    rig.lowerLegR.rotation.z = lerp(lerp(walkKneeR, -1.48 + seatFidget, sb), -0.72, jb);

    // --- Articulated Shoulders & Bent Elbows (idle / walk / sitting note-taking / talking / wave!) ---
    const idleArmBreath = Math.sin(t * 2.0 + ph) * 0.025;
    // Standing walk / idle targets
    const standShL = -strideSin * (0.58 + sprintBoost * 0.22) * move01 + idleArmBreath * (1 - move01);
    const standShR = strideSin * (0.58 + sprintBoost * 0.22) * move01 - idleArmBreath * (1 - move01);
    // Natural forward elbow bend (+rz bends -Y hanging forearm toward +X forward!)
    const standElL = 0.1 + Math.max(0, -strideSin) * 0.56 * move01 + 0.14 * move01;
    const standElR = 0.1 + Math.max(0, strideSin) * 0.56 * move01 + 0.14 * move01;

    // Seated desk posture + occasional subtle writing strokes on quiet students!
    const writeCycle = Math.sin(t * 0.45 + ph * 1.7);
    const isWriting = sb > 0.7 && tb < 0.15 && hb < 0.1 && !rig.isTeacher && writeCycle > 0.25;
    const writeStroke = isWriting ? Math.sin(t * 9.5 + ph) * 0.09 : 0;
    const seatShL = 0.44;
    const seatShR = 0.48 + (isWriting ? 0.06 : 0);
    const seatElL = 0.72;
    const seatElR = 0.76 + (isWriting ? 0.1 + writeStroke * 0.5 : 0);

    let shL = lerp(standShL, seatShL, sb);
    let shR = lerp(standShR, seatShR, sb);
    let elL = lerp(standElL, seatElL, sb);
    let elR = lerp(standElR, seatElR, sb);
    let abdL = 0.065 + idleArmBreath * 0.4; // +X tilts hanging left arm slightly outward (-Z)
    let abdR = -0.065 - idleArmBreath * 0.4 + writeStroke; // -X tilts hanging right arm outward (+Z)

    // Expressive asymmetric conversational hand gestures when speaking!
    if (tb > 0.01) {
      const lectScale = rig.isTeacher ? 1.28 : 1.0;
      const gL = (0.36 + Math.sin(t * 6.2 + ph) * 0.24) * tb * lectScale;
      const gR = (0.42 + Math.cos(t * 5.6 + ph + 1.2) * 0.28) * tb * lectScale;
      shL = lerp(shL, 0.35 + gL, Math.min(1, tb * 0.9));
      shR = lerp(shR, 0.4 + gR, Math.min(1, tb * 0.9));
      elL = lerp(elL, 0.78 + Math.sin(t * 7.8 + ph + 0.6) * 0.26 * tb, tb);
      elR = lerp(elR, 0.85 + Math.cos(t * 7.2 + ph) * 0.3 * tb, tb);
      abdL += (0.14 + Math.sin(t * 4.1 + ph) * 0.09) * tb * lectScale;
      abdR -= (0.16 + Math.cos(t * 4.5 + ph) * 0.1) * tb * lectScale;
    }

    // Smooth friendly raised-hand wave override on right arm!
    const waveOsc = Math.sin(t * 6.4) * 0.18;
    const finalShR = lerp(shR, 2.86, hb);
    const finalElR = lerp(elR, 0.24 + Math.sin(t * 6.4 + 0.6) * 0.12, hb);
    const finalAbdR = lerp(abdR, 0.16 + waveOsc, hb); // +X abducts upward arm outward right (+Z)

    rig.armL.rotation.z = lerp(shL, 0.34, jb);
    rig.armL.rotation.x = abdL + jb * 0.42;
    rig.armR.rotation.z = lerp(finalShR, 0.3, jb);
    rig.armR.rotation.x = finalAbdR - jb * 0.42;
    rig.forearmL.rotation.z = elL;
    rig.forearmL.rotation.x = 0;
    rig.forearmR.rotation.z = finalElR;
    rig.forearmR.rotation.x = hb * waveOsc * 0.7;

    // --- Expressive Head Animation (glances, turn lead, speaking nods, writing look-down) ---
    const talkNod = Math.sin(t * 6.8 + ph) * 0.065 * tb;
    const talkTilt = Math.sin(t * 3.1 + ph * 1.3) * 0.065 * tb;
    const writeDip = isWriting ? -0.14 : 0;
    const headYaw =
      rig.lookYaw +
      Math.sin(t * 2.1 + ph) * 0.1 * tb -
      rig.turnVel * 0.26;
    const headPitch = rig.lookPitch + talkNod + writeDip - walkBounce * 0.25;
    const headRoll = talkTilt + Math.sin(t * 1.15 + ph) * 0.02 + hb * -0.08;

    rig.headGroup.rotation.y = headYaw;
    rig.headGroup.rotation.z = headPitch;
    rig.headGroup.rotation.x = headRoll;

    // Crisp periodic natural blinking (with occasional realistic double-blink!)
    const blinkPeriod = 3.5 + (ph % 2.1);
    const blinkPhase = (t + ph * 1.7) % blinkPeriod;
    const isDoubleCycle = Math.floor((t + ph * 1.7) / blinkPeriod) % 4 === 0;
    let eyeScaleY = 1;
    if (blinkPhase < 0.12) {
      eyeScaleY = Math.max(0.06, Math.abs(blinkPhase - 0.06) / 0.06);
    } else if (isDoubleCycle && blinkPhase > 0.21 && blinkPhase < 0.32) {
      eyeScaleY = Math.max(0.06, Math.abs(blinkPhase - 0.265) / 0.055);
    }
    rig.eyeL.scale.y = eyeScaleY;
    rig.eyeR.scale.y = eyeScaleY;

    // Multi-harmonic expressive square syllable mouth animation synced to voice energy
    const syl =
      Math.abs(Math.sin(t * 13.5 + ph)) * 0.65 +
      Math.abs(Math.sin(t * 21.3 + ph * 2.1)) * 0.35;
    const targetMouthY = tb > 0.06 ? 0.85 + syl * (1.55 + tb * 1.45) : 0.68;
    const targetMouthW = tb > 0.06 ? 0.78 + (1 - syl) * 0.38 : 1.08;
    rig.smoothMouthY = lerp(rig.smoothMouthY, targetMouthY, damp(24));
    rig.smoothMouthW = lerp(rig.smoothMouthW, targetMouthW, damp(20));
    rig.mouthMesh.scale.set(1, rig.smoothMouthY, rig.smoothMouthW);

    if (rig.lastColor !== opts.color) {
      rig.torsoMat.color.set(opts.color);
      rig.sleeveMat.color.set(opts.color);
      rig.lastColor = opts.color;
    }

    const isolated = !opts.isSelf && opts.link?.relation === 'isolated_private';
    rig.torsoMat.transparent = isolated;
    rig.torsoMat.opacity = isolated ? 0.48 : 1;
    rig.sleeveMat.transparent = isolated;
    rig.sleeveMat.opacity = isolated ? 0.48 : 1;

    // Show crisp square headphones only on real mic-active peers
    rig.headphoneGroup.visible = !opts.isDemo && opts.micOn;
    rig.hoverRing.visible = opts.hovered;

    // Live circular webcam billboard
    const hasVideo = Boolean(
      opts.videoEl && opts.videoEl.readyState >= 2 && opts.videoEl.videoWidth > 0,
    );
    if (hasVideo && opts.videoEl) {
      if (rig.videoSourceEl !== opts.videoEl) {
        rig.videoTex?.dispose();
        rig.videoTex = new THREE.VideoTexture(opts.videoEl);
        rig.videoTex.colorSpace = THREE.SRGBColorSpace;
        if (opts.isSelf) {
          rig.videoTex.wrapS = THREE.RepeatWrapping;
          rig.videoTex.repeat.x = -1;
        }
        rig.videoMat.map = rig.videoTex;
        rig.videoMat.needsUpdate = true;
        rig.videoSourceEl = opts.videoEl;
      }
      rig.videoDisc.visible = true;
      rig.videoDisc.position.y = 1.58 + lerp(0, -0.24, sb);
      rig.videoDisc.quaternion.copy(this.camera.quaternion);
      rig.headGroup.visible = false;
    } else {
      rig.videoDisc.visible = false;
      rig.headGroup.visible = true;
      if (rig.videoTex) {
        rig.videoTex.dispose();
        rig.videoTex = null;
        rig.videoSourceEl = null;
        rig.videoMat.map = null;
      }
    }

    // Keep demo classroom characters clean without redundant emoji icons blocking their hair
    if (opts.emoji && !hasVideo && !opts.isDemo) {
      if (rig.emojiKey !== opts.emoji) {
        const tex = this.makeEmojiTexture(opts.emoji);
        const sm = rig.emojiSprite.material as THREE.SpriteMaterial;
        sm.map = tex;
        sm.needsUpdate = true;
        rig.emojiKey = opts.emoji;
      }
      rig.emojiSprite.visible = true;
      rig.emojiSprite.position.y = 1.94 + baseY;
    } else {
      rig.emojiSprite.visible = false;
    }

    // Crisp nameplate sprite (rebuilt only on state change!)
    const nextLabelKey = `${opts.name}|${opts.isSelf}|${opts.isDemo}|${opts.micOn}|${opts.handRaised}|${opts.status}|${opts.locale}`;
    if (rig.labelKey !== nextLabelKey) {
      const tex = this.makeNameplateTexture({
        name: opts.name,
        isSelf: opts.isSelf,
        isDemo: opts.isDemo,
        micOn: opts.micOn,
        handRaised: opts.handRaised,
        status: opts.status,
        locale: opts.locale,
      });
      const sm = rig.labelSprite.material as THREE.SpriteMaterial;
      sm.map?.dispose();
      sm.map = tex;
      sm.needsUpdate = true;
      const aspect = (tex.userData.aspect as number) || 3;
      const sh = 0.36;
      rig.labelSprite.scale.set(sh * aspect, sh, 1);
      rig.labelKey = nextLabelKey;
    }
    rig.labelSprite.position.y =
      (hasVideo ? 2.28 : rig.emojiSprite.visible ? 2.22 : 2.04) + lerp(0, -0.24, sb);

    // Expanding floor voice ripples
    const muffled = !opts.isSelf && opts.link?.relation === 'open_muffled';
    const showWaves = opts.speaking && (!opts.link || opts.link.audible);
    const waveHex = muffled ? '#C47A2A' : opts.isSelf ? '#D97757' : '#2E8B7A';
    const intensity = Math.max(0.32, Math.min(1, opts.audioLevel + 0.25));

    rig.waveRings.forEach((wr, i) => {
      wr.visible = showWaves;
      if (!showWaves) return;
      const ph = (opts.timeSec * 1.45 + i * 0.5) % 1;
      const r = 0.52 + ph * (0.7 + intensity * 0.55);
      wr.scale.set(r, r, 1);
      const mat = wr.material as THREE.MeshBasicMaterial;
      mat.color.set(waveHex);
      mat.opacity = (1 - ph) * 0.65 * intensity;
    });
  }

  private updateAcousticArcs(
    enabled: boolean,
    self: RenderPeer,
    peers: RenderPeer[],
    demoSources: RenderDemoSource[],
    hoveredPeerId: string | null,
    locale: Locale,
  ) {
    // Dispose old frame's arc meshes cleanly
    for (const obj of this.rayMeshes) {
      this.acousticGroup.remove(obj);
      obj.traverse((child) => {
        if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
        const m = (child as THREE.Mesh).material;
        if (m && !Array.isArray(m)) {
          m.dispose();
        }
      });
    }
    this.rayMeshes.length = 0;

    if (!enabled) return;

    const addArc = (sx: number, sy: number, link: AcousticLink) => {
      const p0 = new THREE.Vector3(sx * this.s, 1.28, sy * this.s);
      const p2 = new THREE.Vector3(self.renderX * this.s, 1.28, self.renderY * this.s);
      const mid = p0.clone().lerp(p2, 0.5);
      mid.y += Math.min(1.6, p0.distanceTo(p2) * 0.08 + 0.28);

      const occluded = link.occludedCount > 0;
      const color =
        link.relation === 'stage_broadcast'
          ? '#D97757'
          : occluded
            ? '#C47A2A'
            : link.relation === 'same_private'
              ? '#4A7C59'
              : '#2E8B7A';

      const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
      const pts = curve.getPoints(24);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const alpha = Math.max(0.28, Math.min(0.85, link.gain * 0.8 + 0.25));

      let line: THREE.Line;
      if (occluded) {
        const mat = new THREE.LineDashedMaterial({
          color,
          dashSize: 0.26,
          gapSize: 0.18,
          transparent: true,
          opacity: alpha,
        });
        line = new THREE.Line(geo, mat);
        line.computeLineDistances();
      } else {
        const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: alpha });
        line = new THREE.Line(geo, mat);
      }
      this.acousticGroup.add(line);
      this.rayMeshes.push(line);

      // Glowing amber sphere at exact wall collision point(s) + Hz pill!
      for (let i = 0; i < link.wallHits.length; i++) {
        const hit = link.wallHits[i];
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 12, 12),
          new THREE.MeshBasicMaterial({ color: '#E08B2F' }),
        );
        orb.position.set(hit.x * this.s, 1.38, hit.y * this.s);
        this.acousticGroup.add(orb);
        this.rayMeshes.push(orb);

        if (i === 0) {
          const pill = this.makePillSprite(`${Math.round(link.filterHz)}Hz`, locale, {
            bg: 'rgba(28, 25, 23, 0.88)',
            fg: '#FDE6C4',
            border: '#E08B2F',
            scale: 0.34,
          });
          pill.position.set(hit.x * this.s, 2.38, hit.y * this.s);
          this.acousticGroup.add(pill);
          this.rayMeshes.push(pill);
        }
      }
    };

    for (const ds of demoSources) {
      if (ds.link.audible && (ds.speaking || ds.audioLevel > 0.03)) {
        addArc(ds.def.x, ds.def.y, ds.link);
      }
    }
    for (const p of peers) {
      if (p.link?.audible && (p.speaking || p.audioLevel > 0.04 || hoveredPeerId === p.id)) {
        addArc(p.renderX, p.renderY, p.link);
      }
    }
  }

  private updateReactions(reactions: ReactionEvent[], self: RenderPeer, peers: RenderPeer[]) {
    const now = Date.now();
    const keep = new Set<string>();

    for (const r of reactions) {
      const age = (now - r.timestamp) / 2400;
      if (age < 0 || age > 1) continue;
      keep.add(r.id);

      let entry = this.reactionSprites.get(r.id);
      if (!entry) {
        const tex = this.makeEmojiTexture(r.emoji);
        const spr = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
        );
        this.reactionGroup.add(spr);
        entry = { sprite: spr, emoji: r.emoji };
        this.reactionSprites.set(r.id, entry);
      }

      let rx = r.x;
      let ry = r.y;
      if (r.peerId === self.id) {
        rx = self.renderX;
        ry = self.renderY;
      } else {
        const p = peers.find((it) => it.id === r.peerId);
        if (p) {
          rx = p.renderX;
          ry = p.renderY;
        }
      }

      const rise = age * 1.9;
      const sway = Math.sin(age * Math.PI * 3) * 0.18;
      const alpha = age < 0.14 ? age / 0.14 : age > 0.72 ? (1 - age) / 0.28 : 1;
      const sc = 0.56 * (age < 0.16 ? 0.5 + (age / 0.16) * 0.7 : 1.15 - age * 0.15);

      entry.sprite.position.set(rx * this.s + sway, 2.25 + rise, ry * this.s);
      entry.sprite.scale.set(sc, sc, 1);
      (entry.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, Math.min(1, alpha));
    }

    for (const [id, entry] of this.reactionSprites.entries()) {
      if (!keep.has(id)) {
        this.reactionGroup.remove(entry.sprite);
        (entry.sprite.material as THREE.Material).dispose();
        this.reactionSprites.delete(id);
      }
    }
  }

  private updateBuilderPreview(map: MapDefinition, preview: BuilderPreview3D, locale: Locale) {
    const key = `${JSON.stringify(preview)}:${locale}:${map.walls.length}:${map.floors.length}`;
    if (key === this.lastPreviewKey) return;
    this.lastPreviewKey = key;
    this.clearGroup(this.previewGroup);

    if (preview.kind === 'none') return;

    if (preview.kind === 'plaster') {
      const rec = this.wallFaceRecords.get(preview.wallId);
      if (!rec) return;
      const shaftH = Math.max(0.08, rec.topY - rec.baseY);
      const sideSign = preview.side === 'back' ? -1 : 1;
      const zOff = sideSign * (rec.thickM * 0.5 + 0.032);

      const pGroup = new THREE.Group();
      pGroup.position.copy(rec.group.position);
      pGroup.rotation.copy(rec.group.rotation);

      const u1 = Math.max(0, Math.min(1, Math.min(preview.u1, preview.u2)));
      const u2 = Math.max(0, Math.min(1, Math.max(preview.u1, preview.u2)));
      const v1 = Math.max(0, Math.min(1, Math.min(preview.v1, preview.v2)));
      const v2 = Math.max(0, Math.min(1, Math.max(preview.v1, preview.v2)));

      if (preview.isHover) {
        // Subtle face tint showing which side will be plastered + vertical trowel guide line
        const isScrape = preview.mode === 'scrape';
        const tintHex = isScrape ? '#EF4444' : preview.color;
        const pH = Math.max(0.08, (v2 - v1) * shaftH);
        const pCy = rec.baseY + ((v1 + v2) / 2) * shaftH;
        const faceWash = new THREE.Mesh(
          new THREE.BoxGeometry(rec.lenM, pH, 0.014),
          new THREE.MeshBasicMaterial({
            color: tintHex,
            transparent: true,
            opacity: isScrape ? 0.2 : 0.28,
            depthWrite: false,
          }),
        );
        faceWash.position.set(0, pCy, zOff);
        pGroup.add(faceWash);

        const cu = Math.max(0, Math.min(1, preview.cursorU ?? 0.5));
        const guide = new THREE.Mesh(
          new THREE.BoxGeometry(0.055, pH + 0.04, 0.028),
          new THREE.MeshBasicMaterial({
            color: isScrape ? '#DC2626' : '#10B981',
          }),
        );
        guide.position.set(-rec.lenM / 2 + cu * rec.lenM, pCy, zOff + sideSign * 0.008);
        pGroup.add(guide);
      } else {
        // Active drag region: crisp translucent coat + glowing start/end edge rails
        const isScrape = preview.mode === 'scrape';
        let xStart = -rec.lenM / 2 + u1 * rec.lenM;
        let xEnd = -rec.lenM / 2 + u2 * rec.lenM;
        if (u1 <= 0.002 && rec.join.outerWrapStartSide === preview.side && rec.join.outerWrapStartPx) {
          xStart -= rec.join.outerWrapStartPx * this.s + 0.021;
        }
        if (u2 >= 0.998 && rec.join.outerWrapEndSide === preview.side && rec.join.outerWrapEndPx) {
          xEnd += rec.join.outerWrapEndPx * this.s + 0.021;
        }
        const pLen = Math.max(0.06, xEnd - xStart);
        const pCx = (xStart + xEnd) / 2;
        const pH = Math.max(0.06, (v2 - v1) * shaftH);
        const pCy = rec.baseY + ((v1 + v2) / 2) * shaftH;

        const ghostCoat = new THREE.Mesh(
          new THREE.BoxGeometry(pLen, pH, 0.028),
          new THREE.MeshStandardMaterial({
            color: isScrape ? '#EF4444' : preview.color,
            roughness: 0.85,
            transparent: true,
            opacity: isScrape ? 0.5 : 0.78,
          }),
        );
        ghostCoat.position.set(pCx, pCy, zOff);
        pGroup.add(ghostCoat);

        const railMat = new THREE.MeshBasicMaterial({
          color: isScrape ? '#DC2626' : '#10B981',
        });
        for (const rx of [xStart, xEnd]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, pH + 0.03, 0.042), railMat);
          rail.position.set(rx, pCy, zOff + sideSign * 0.006);
          pGroup.add(rail);
        }
        for (const ry of [rec.baseY + v1 * shaftH, rec.baseY + v2 * shaftH]) {
          const hRail = new THREE.Mesh(new THREE.BoxGeometry(pLen + 0.04, 0.04, 0.042), railMat);
          hRail.position.set(pCx, ry, zOff + sideSign * 0.006);
          pGroup.add(hRail);
        }
      }

      this.previewGroup.add(pGroup);
      return;
    }

    if (preview.kind === 'wall') {
      const lenPx = Math.hypot(preview.x2 - preview.x1, preview.y2 - preview.y1);
      const isInv = Boolean(preview.invalid);
      const previewSegBase: WallSegment = {
        id: '__preview__',
        x1: preview.x1,
        y1: preview.y1,
        x2: lenPx > 8 ? preview.x2 : preview.x1 + 12,
        y2: lenPx > 8 ? preview.y2 : preview.y1,
        thickness: preview.thickness,
        material: preview.material,
        color: isInv ? '#DC2626' : preview.color,
        heightM: preview.heightM,
        level: preview.level,
        ...(preview.baseElevM && preview.baseElevM > 0.005 ? { baseElevM: preview.baseElevM } : {}),
        occlusionHz: 520,
        attenuation: 0.34,
      };
      const ghostWorldY = getWallWorldBaseY(map, previewSegBase);
      const lvlY = ghostWorldY;
      // Start point beacon
      const dot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.25, 16),
        new THREE.MeshBasicMaterial({ color: isInv ? '#DC2626' : '#D97757' }),
      );
      dot.position.set(preview.x1 * this.s, lvlY + 0.13, preview.y1 * this.s);
      this.previewGroup.add(dot);

      if (lenPx > 8) {
        const ghostSegRaw: WallSegment = {
          ...previewSegBase,
          x2: preview.x2,
          y2: preview.y2,
        };
        const gLowerTop =
          (preview.level ?? 0) >= 1 ? findSupportingLowerWallTopY(map, ghostSegRaw) : null;
        const gDrop =
          gLowerTop !== null &&
          ghostWorldY > gLowerTop + 0.005 &&
          (ghostSegRaw.material === 'brick' ||
            ghostSegRaw.material === 'cement' ||
            ghostSegRaw.material === 'solid')
            ? Number((ghostWorldY - gLowerTop).toFixed(3))
            : 0;
        const ghostSeg: WallSegment =
          gDrop > 0
            ? { ...ghostSegRaw, heightM: Number((getWallEffectiveHeightM(ghostSegRaw) + gDrop).toFixed(3)) }
            : ghostSegRaw;
        const { joins: ghostJoins } = computeWallCornerJoins([...map.walls, ghostSeg]);
        const gJoin = ghostJoins[ghostJoins.length - 1];
        const wallObj = this.buildWallObject(
          ghostSeg,
          true,
          gJoin,
          gDrop > 0 ? gLowerTop! : ghostWorldY,
          {
            isWorldY: true,
            stackedOnLower: gLowerTop !== null,
          },
        );
        if (isInv) {
          wallObj.traverse((o) => {
            const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
            if (m && 'color' in m && m.color) {
              m.color.set('#DC2626');
              m.transparent = true;
              m.opacity = 0.52;
            }
          });
        }
        this.previewGroup.add(wallObj);
        if (isInv && preview.invalidReason) {
          const errTag = this.makePillSprite(`⛔ ${preview.invalidReason}`, locale, {
            bg: 'rgba(153, 27, 27, 0.95)',
            fg: '#FEF2F2',
            border: '#FCA5A5',
            scale: 0.44,
          });
          errTag.position.set(
            ((preview.x1 + preview.x2) / 2) * this.s,
            ghostWorldY + (preview.heightM ?? 2.92) + 0.82,
            ((preview.y1 + preview.y2) / 2) * this.s,
          );
          this.previewGroup.add(errTag);
        }

        // Crisp emerald anchor rings when start or end locks seamlessly to an existing wall!
        if (gJoin.extStartPx !== 0 || gJoin.buttStart || gJoin.collinearStart) {
          const ringS = new THREE.Mesh(
            new THREE.RingGeometry(0.24, 0.38, 20),
            new THREE.MeshBasicMaterial({ color: '#10B981', side: THREE.DoubleSide }),
          );
          ringS.rotation.x = -Math.PI / 2;
          ringS.position.set(preview.x1 * this.s, lvlY + 0.08, preview.y1 * this.s);
          this.previewGroup.add(ringS);
        }
        if (gJoin.extEndPx !== 0 || gJoin.buttEnd || gJoin.collinearEnd) {
          const ringE = new THREE.Mesh(
            new THREE.RingGeometry(0.24, 0.38, 20),
            new THREE.MeshBasicMaterial({ color: '#10B981', side: THREE.DoubleSide }),
          );
          ringE.rotation.x = -Math.PI / 2;
          ringE.position.set(preview.x2 * this.s, lvlY + 0.08, preview.y2 * this.s);
          this.previewGroup.add(ringE);
        }

        const meters = (lenPx / this.ppm).toFixed(2);
        const tag = this.makePillSprite(`${meters}m`, locale, {
          bg: 'rgba(28, 25, 23, 0.9)',
          fg: '#FFFCF7',
          border: '#D97757',
          scale: this.isCompactScale ? 0.24 : 0.42,
        });
        tag.position.set(
          ((preview.x1 + preview.x2) / 2) * this.s,
          lvlY + (preview.heightM ?? 2.55) + 0.25,
          ((preview.y1 + preview.y2) / 2) * this.s,
        );
        this.previewGroup.add(tag);
      }
    } else if (preview.kind === 'furniture') {
      const ghostBalcony =
        preview.item.kind === 'brick_balcony'
          ? getBalconyWorldBaseY(map, preview.item)
          : null;
      const ghost = this.buildFurnitureObject(
        preview.item,
        true,
        this.currentMood,
        locale,
        undefined,
        false,
        ghostBalcony
          ? { slabT: ghostBalcony.slabT, onPillars: ghostBalcony.supportedByPillars }
          : undefined,
      );
      const itLvl: StoryLevel = preview.item.level === 2 ? 2 : preview.item.level === 1 ? 1 : 0;
      const elevOff =
        typeof preview.item.baseElevM === 'number' && Number.isFinite(preview.item.baseElevM)
          ? preview.item.baseElevM
          : 0;
      const isCircPrev = isCircularFurniture(preview.item);
      const prevCx = isCircPrev ? preview.item.x : preview.item.x + preview.item.w / 2;
      const prevCy = isCircPrev ? preview.item.y : preview.item.y + preview.item.h / 2;
      const prevSlabY = getFloorSlabBaseElevation(map, prevCx, prevCy, itLvl, 16);
      const itStoryY = this.getStoryY(itLvl);
      if (preview.item.kind === 'stairs' || preview.item.kind === 'platform') {
        ghost.position.y = itStoryY + prevSlabY + elevOff;
      } else if (preview.item.kind === 'step_stairs') {
        const rot = preview.item.rotation ?? 0;
        const botX = prevCx + Math.sin(rot) * (preview.item.h / 2);
        const botY = prevCy - Math.cos(rot) * (preview.item.h / 2);
        ghost.position.y =
          itStoryY + getFloorSlabBaseElevation(map, botX, botY, itLvl, 0) + elevOff;
      } else if (preview.item.kind === 'brick_balcony') {
        ghost.position.y = ghostBalcony
          ? ghostBalcony.deckY
          : getBalconyWorldBaseY(map, preview.item).deckY;
      } else if (
        preview.item.kind === 'tall_stairs' ||
        isDaisOrStageKind(preview.item.kind) ||
        preview.item.kind === 'roof_slab' ||
        preview.item.kind === 'rooftop_deck' ||
        preview.item.kind === 'canopy'
      ) {
        ghost.position.y = itStoryY + (preview.item.kind === 'roof_slab' ? 0 : prevSlabY);
      } else if (
        preview.item.kind === 'chalkboard' ||
        preview.item.kind === 'free_whiteboard' ||
        preview.item.kind === 'noticeboard' ||
        preview.item.kind === 'wall_flag' ||
        preview.item.kind === 'photo_frame' ||
        preview.item.kind === 'upper_cabinet' ||
        preview.item.kind === 'wall_window' ||
        isRadiatorKind(preview.item.kind) ||
        isDoorKind(preview.item.kind)
      ) {
        const mountReach = isDoorKind(preview.item.kind)
          ? Math.max(24, preview.item.w / 2 + 24)
          : 22;
        ghost.position.y =
          itStoryY +
          getWallMountBaseElevation(map, prevCx, prevCy, itLvl, mountReach);
      } else {
        ghost.position.y = getFloorElevation(map, prevCx, prevCy, undefined, itLvl);
      }
      if (preview.invalid) {
        ghost.traverse((o) => {
          const mat = (o as THREE.Mesh).material;
          const tint = (m: THREE.Material) => {
            const sm = m as THREE.MeshStandardMaterial;
            if (sm && 'color' in sm && sm.color) sm.color.set('#DC2626');
            sm.transparent = true;
            sm.opacity = 0.45;
          };
          if (Array.isArray(mat)) mat.forEach(tint);
          else if (mat) tint(mat);
        });
      }
      this.previewGroup.add(ghost);
      if (preview.invalid && preview.invalidReason) {
        const errTag = this.makePillSprite(`⛔ ${preview.invalidReason}`, locale, {
          bg: 'rgba(153, 27, 27, 0.95)',
          fg: '#FEF2F2',
          border: '#FCA5A5',
          scale: 0.4,
        });
        errTag.position.set(prevCx * this.s, ghost.position.y + 1.55, prevCy * this.s);
        this.previewGroup.add(errTag);
      }
      if (preview.item.kind === 'step_stairs') {
        const riseH =
          typeof preview.item.heightM === 'number' && Number.isFinite(preview.item.heightM)
            ? Math.max(0.12, Math.min(2.0, preview.item.heightM))
            : 0.42;
        const stepsCount = Math.max(1, Math.min(12, Math.round(riseH / 0.15)));
        const wM = (preview.item.w / this.ppm).toFixed(1);
        const label =
          locale === 'fa'
            ? `${stepsCount} پله · +${Math.round(riseH * 100)}cm · عرض ${wM}m`
            : `${stepsCount} steps · +${Math.round(riseH * 100)}cm · ${wM}m`;
        const tag = this.makePillSprite(label, locale, {
          bg: 'rgba(120, 53, 15, 0.92)',
          fg: '#FFFBEB',
          border: '#F59E0B',
          scale: 0.38,
        });
        tag.position.set(prevCx * this.s, ghost.position.y + riseH + 0.52, prevCy * this.s);
        this.previewGroup.add(tag);
      }
      if (preview.item.kind === 'pillar') {
        const ph = getPillarHeightM(preview.item);
        const cw = Math.max(0.2, Math.min(1.4, preview.item.w * this.s * 0.78));
        const cd = Math.max(0.2, Math.min(1.4, preview.item.h * this.s * 0.78));
        const label =
          locale === 'fa'
            ? `🧱 ستون آجری · ${Math.round(cw * 100)}×${Math.round(cd * 100)}cm · ارتفاع ${ph.toFixed(2)}m`
            : `🧱 Brick Pillar · ${Math.round(cw * 100)}×${Math.round(cd * 100)}cm · H ${ph.toFixed(2)}m`;
        const tag = this.makePillSprite(label, locale, {
          bg: 'rgba(138, 52, 34, 0.94)',
          fg: '#FFF7F2',
          border: '#F59E0B',
          scale: 0.4,
        });
        tag.position.set(prevCx * this.s, ghost.position.y + ph + 0.48, prevCy * this.s);
        this.previewGroup.add(tag);
      }
      if (preview.item.kind === 'stairs' || preview.item.kind === 'platform') {
        const bElev = typeof preview.item.baseElevM === 'number' ? preview.item.baseElevM : 0;
        const topE = bElev + STAIR_FLIGHT_RISE_M;
        const fmtE = (v: number) => (Math.abs(v - Math.round(v)) < 0.04 ? v.toFixed(0) : v.toFixed(1));
        let label = '';
        if (preview.item.kind === 'stairs') {
          const runM = Math.max(1.0, preview.item.h / this.ppm);
          const deg = Math.round((Math.atan2(STAIR_FLIGHT_RISE_M, runM) * 180) / Math.PI);
          const fNo = Math.max(1, Math.round(topE / STAIR_FLIGHT_RISE_M));
          label =
            locale === 'fa'
              ? bElev > 0.05
                ? `🪜 پله ${fNo} (متصل ✓) · +${fmtE(bElev)}→${fmtE(topE)}m · ${deg}°`
                : `🪜 پله ۱ · 0→${fmtE(topE)}m · شیب ${deg}°`
              : bElev > 0.05
                ? `🪜 Flight ${fNo} (snapped ✓) · +${fmtE(bElev)}→${fmtE(topE)}m · ${deg}°`
                : `🪜 Flight 1 · 0→${fmtE(topE)}m · ${deg}°`;
        } else {
          const wM = (preview.item.w / this.ppm).toFixed(1);
          const hM = (preview.item.h / this.ppm).toFixed(1);
          label =
            locale === 'fa'
              ? `🧱 پاگرد پیچش · سطح +${fmtE(topE)}m · ${wM}×${hM}m`
              : `🧱 Turn Landing · top +${fmtE(topE)}m · ${wM}×${hM}m`;
        }
        const tag = this.makePillSprite(label, locale, {
          bg: bElev > 0.05 ? 'rgba(15, 118, 110, 0.94)' : 'rgba(68, 64, 60, 0.92)',
          fg: '#F8FAFC',
          border: bElev > 0.05 ? '#2DD4BF' : '#D6D3D1',
          scale: 0.4,
        });
        tag.position.set(prevCx * this.s, ghost.position.y + STAIR_FLIGHT_RISE_M + 0.58, prevCy * this.s);
        this.previewGroup.add(tag);
      }
      if (preview.item.kind === 'brick_balcony') {
        const wM = (preview.item.w / this.ppm).toFixed(1);
        const hM = (preview.item.h / this.ppm).toFixed(1);
        const ph = getBalconyParapetHeightM(preview.item);
        const side = getBalconyOpenSide(preview.item.rotation);
        const sideLabel =
          locale === 'fa'
            ? side === 'north'
              ? 'شمال'
              : side === 'south'
                ? 'جنوب'
                : side === 'east'
                  ? 'شرق'
                  : 'غرب'
            : side.toUpperCase();
        const tag = this.makePillSprite(
          locale === 'fa'
            ? `🧱 ${wM}×${hM}m · دیواره ${Math.round(ph * 100)}cm · باز: ${sideLabel}`
            : `🧱 ${wM}×${hM}m · H ${ph.toFixed(2)}m · open ${sideLabel}`,
          locale,
          {
            bg: 'rgba(124, 45, 18, 0.94)',
            fg: '#FFF7ED',
            border: '#FDBA74',
            scale: 0.4,
          },
        );
        tag.position.set(prevCx * this.s, ghost.position.y + ph + 0.55, prevCy * this.s);
        this.previewGroup.add(tag);
      } else if (preview.item.kind === 'roof_slab' && !preview.invalid) {
        const wM = (preview.item.w / this.ppm).toFixed(1);
        const hM = (preview.item.h / this.ppm).toFixed(1);
        const roofTop =
          itLvl === 1 ? this.storyBaseY[2] : this.storyBaseY[1];
        const tag = this.makePillSprite(
          locale === 'fa' ? `🏠 سقف ${wM}×${hM}m` : `🏠 Roof ${wM}×${hM}m`,
          locale,
          {
            bg: 'rgba(30, 41, 59, 0.92)',
            fg: '#F8FAFC',
            border: '#94A3B8',
            scale: 0.4,
          },
        );
        tag.position.set(prevCx * this.s, roofTop + 0.55, prevCy * this.s);
        this.previewGroup.add(tag);
      }
      if (isDaisOrStageKind(preview.item.kind)) {
        const wM = (preview.item.w / this.ppm).toFixed(1);
        const hM = (preview.item.h / this.ppm).toFixed(1);
        const dh = getDaisHeightM(preview.item);
        const stCount = Math.max(1, Math.round(dh / 0.15));
        const stSuffix =
          preview.item.kind === 'free_stage' || dh >= 0.28
            ? locale === 'fa'
              ? ` (${stCount} پله)`
              : ` (${stCount} st)`
            : '';
        const tag = this.makePillSprite(
          `${wM}×${hM}m · +${Math.round(dh * 100)}cm${stSuffix}`,
          locale,
          {
            bg:
              preview.item.kind === 'free_stage'
                ? 'rgba(146, 64, 14, 0.94)'
                : 'rgba(15, 118, 110, 0.92)',
            fg: '#FFFFFF',
            border: preview.item.kind === 'free_stage' ? '#FCD34D' : '#5EEAD4',
            scale: 0.4,
          },
        );
        tag.position.set(
          (preview.item.x + preview.item.w / 2) * this.s,
          itStoryY + prevSlabY + dh + 0.5,
          (preview.item.y + preview.item.h / 2) * this.s,
        );
        this.previewGroup.add(tag);
      } else if (preview.item.kind === 'free_whiteboard') {
        const wM = (preview.item.w / this.ppm).toFixed(2);
        const bh = (preview.item.heightM ?? 1.2).toFixed(2);
        const my = preview.item.mountY ?? 0.95;
        const tag = this.makePillSprite(`${wM}×${bh}m`, locale, {
          bg: 'rgba(15, 23, 42, 0.92)',
          fg: '#FFFFFF',
          border: '#38BDF8',
          scale: 0.36,
        });
        tag.position.set(
          (preview.item.x + preview.item.w / 2) * this.s,
          itStoryY + my + (preview.item.heightM ?? 1.2) + 0.28,
          (preview.item.y + preview.item.h / 2) * this.s,
        );
        this.previewGroup.add(tag);
      } else if (preview.item.kind === 'wall_window') {
        const wM = (preview.item.w / this.ppm).toFixed(2);
        const wh = (preview.item.heightM ?? 1.45).toFixed(2);
        const sill = preview.item.mountY ?? 0.86;
        const label =
          locale === 'fa'
            ? `🪟 ${wM}×${wh}m · کف ${sill.toFixed(2)}m`
            : `🪟 ${wM}×${wh}m · sill ${sill.toFixed(2)}m`;
        const tag = this.makePillSprite(label, locale, {
          bg: 'rgba(3, 105, 161, 0.94)',
          fg: '#FFFFFF',
          border: '#7DD3FC',
          scale: 0.38,
        });
        tag.position.set(
          (preview.item.x + preview.item.w / 2) * this.s,
          itStoryY + sill + (preview.item.heightM ?? 1.45) + 0.32,
          (preview.item.y + preview.item.h / 2) * this.s,
        );
        this.previewGroup.add(tag);
      } else if (isRadiatorKind(preview.item.kind)) {
        const wM = (preview.item.w / this.ppm).toFixed(2);
        const tag = this.makePillSprite(`♨️ ${wM}m`, locale, {
          bg: 'rgba(51, 65, 85, 0.9)',
          fg: '#FFFFFF',
          border: '#CBD5E1',
          scale: 0.3,
        });
        tag.position.set(
          (preview.item.x + preview.item.w / 2) * this.s,
          itStoryY + 0.96,
          (preview.item.y + preview.item.h / 2) * this.s,
        );
        this.previewGroup.add(tag);
      }
      if (preview.autoSeats) {
        for (const s of preview.autoSeats) {
          const so = this.buildSeatObject(s, true);
          so.position.y = getFloorElevation(map, s.x, s.y, undefined, itLvl);
          this.previewGroup.add(so);
        }
      }
    } else if (preview.kind === 'seat') {
      const ghost = this.buildSeatObject(preview.seat, true);
      const sLvl: StoryLevel = preview.seat.level === 2 ? 2 : preview.seat.level === 1 ? 1 : 0;
      ghost.position.y = getFloorElevation(map, preview.seat.x, preview.seat.y, undefined, sLvl);
      if (preview.invalid) {
        ghost.traverse((o) => {
          const sm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (sm && 'color' in sm && sm.color) sm.color.set('#DC2626');
        });
        if (preview.invalidReason) {
          const errTag = this.makePillSprite(`⛔ ${preview.invalidReason}`, locale, {
            bg: 'rgba(153, 27, 27, 0.95)',
            fg: '#FEF2F2',
            border: '#FCA5A5',
            scale: 0.38,
          });
          errTag.position.set(preview.seat.x * this.s, ghost.position.y + 1.35, preview.seat.y * this.s);
          this.previewGroup.add(errTag);
        }
      }
      this.previewGroup.add(ghost);
    } else if (preview.kind === 'rect') {
      const w = Math.max(0.25, preview.w * this.s);
      const h = Math.max(0.25, preview.h * this.s);
      const cx = (preview.x + preview.w / 2) * this.s;
      const cz = (preview.y + preview.h / 2) * this.s;
      const lvlY = this.getStoryY(preview.level);
      const isInv = Boolean(preview.invalid);
      const customElev =
        preview.mode === 'floor' && typeof preview.elevM === 'number' && preview.elevM > 0.01
          ? Math.min(2.0, preview.elevM)
          : 0;
      const slabH =
        customElev > 0.01 && (preview.level ?? 0) === 0
          ? customElev
          : preview.mode === 'stage'
            ? 0.24
            : (preview.level ?? 0) >= 1
              ? 0.18
              : 0.08;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, slabH, h),
        new THREE.MeshBasicMaterial({
          color: isInv ? '#DC2626' : preview.color,
          transparent: true,
          opacity: isInv ? 0.48 : customElev > 0.01 ? 0.56 : 0.44,
        }),
      );
      mesh.position.set(
        cx,
        (preview.level ?? 0) >= 1
          ? lvlY + customElev - slabH / 2 + 0.01
          : lvlY + slabH / 2 + 0.01,
        cz,
      );
      this.previewGroup.add(mesh);

      const baseDims = `${(preview.w / this.ppm).toFixed(1)}×${(preview.h / this.ppm).toFixed(1)}m`;
      const elevTag =
        customElev > 0.01
          ? locale === 'fa'
            ? ` · +${Math.round(customElev * 100)}cm (${Math.max(1, Math.round(customElev / 0.15))} پله)`
            : ` · +${Math.round(customElev * 100)}cm`
          : '';
      const tag = this.makePillSprite(
        isInv && preview.invalidReason ? `⛔ ${preview.invalidReason}` : `${baseDims}${elevTag}`,
        locale,
        {
          bg: isInv ? 'rgba(153, 27, 27, 0.95)' : 'rgba(28, 25, 23, 0.9)',
          fg: isInv ? '#FEF2F2' : '#FFFCF7',
          border: isInv ? '#FCA5A5' : customElev > 0.01 ? '#F59E0B' : '#D97757',
          scale: 0.42,
      });
      tag.position.set(cx, lvlY + customElev + 1.35, cz);
      this.previewGroup.add(tag);
    } else if (preview.kind === 'room') {
      const w = Math.max(0.25, preview.w * this.s);
      const h = Math.max(0.25, preview.h * this.s);
      const cx = (preview.x + preview.w / 2) * this.s;
      const cz = (preview.y + preview.h / 2) * this.s;
      const roomElevM =
        typeof preview.elevM === 'number' && Number.isFinite(preview.elevM) && preview.elevM > 0.01
          ? Math.min(2.0, preview.elevM)
          : 0;
      const lvlY = this.getStoryY(preview.level);
      const isInvRoom = Boolean(preview.invalid);
      const plinthH =
        roomElevM > 0.01 && (preview.level ?? 0) === 0
          ? roomElevM
          : (preview.level ?? 0) >= 1
            ? 0.16
            : 0.06;

      const floorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, plinthH, h),
        new THREE.MeshBasicMaterial({
          color: isInvRoom ? '#DC2626' : preview.floorColor,
          transparent: true,
          opacity: isInvRoom ? 0.48 : roomElevM > 0.01 ? 0.56 : 0.5,
        }),
      );
      floorMesh.position.set(
        cx,
        (preview.level ?? 0) >= 1
          ? lvlY + roomElevM - plinthH / 2 + 0.01
          : lvlY + plinthH / 2 + 0.01,
        cz,
      );
      this.previewGroup.add(floorMesh);

      const previewWalls: WallSegment[] = [];
      let previewDoorBar: { cx: number; cy: number; gap: number; isVert: boolean } | null = null;
      const baseThick =
        preview.wallMaterial === 'brick'
          ? 20
          : preview.wallMaterial === 'cement'
            ? 19
            : preview.wallMaterial === 'glass'
              ? 12
              : 16;

      const pushWallSeg = (x1: number, y1: number, x2: number, y2: number, mat: WallMaterial) => {
        if (Math.hypot(x2 - x1, y2 - y1) < 12) return;
        previewWalls.push({
          id: mat === 'glass' ? 'win_prev' : `__prev_${previewWalls.length}__`,
          x1: Math.round(x1),
          y1: Math.round(y1),
          x2: Math.round(x2),
          y2: Math.round(y2),
          thickness: mat === 'glass' ? 12 : baseThick,
          material: mat,
          color: preview.wallColor,
          heightM: preview.wallHeightM,
          level: preview.level,
          occlusionHz: mat === 'brick' ? 280 : mat === 'cement' ? 310 : 520,
          attenuation: mat === 'brick' ? 0.1 : mat === 'cement' ? 0.14 : 0.34,
        });
      };

      const rx = preview.x;
      const ry = preview.y;
      const rw = preview.w;
      const rh = preview.h;
      const drawSide = (side: Exclude<DoorSide, 'none'>, x1: number, y1: number, x2: number, y2: number) => {
        const len = Math.hypot(x2 - x1, y2 - y1);
        const ux = (x2 - x1) / Math.max(1, len);
        const uy = (y2 - y1) / Math.max(1, len);
        if (preview.doorSide === side && len >= 140) {
          const gap = Math.min(120, Math.max(84, Math.round(len * 0.24)));
          const a = (len - gap) / 2;
          const b = a + gap;
          pushWallSeg(x1, y1, x1 + ux * a, y1 + uy * a, preview.wallMaterial);
          pushWallSeg(x1 + ux * b, y1 + uy * b, x2, y2, preview.wallMaterial);
          previewDoorBar = {
            cx: x1 + ux * (len / 2),
            cy: y1 + uy * (len / 2),
            gap,
            isVert: side === 'east' || side === 'west',
          };
          return;
        }
        const opp: DoorSide =
          preview.doorSide === 'south'
            ? 'north'
            : preview.doorSide === 'north'
              ? 'south'
              : preview.doorSide === 'east'
                ? 'west'
                : preview.doorSide === 'west'
                  ? 'east'
                  : 'north';
        if (
          preview.withWindows &&
          (preview.wallMaterial === 'solid' || preview.wallMaterial === 'brick') &&
          side === opp &&
          len >= 220
        ) {
          const count = len >= 480 ? 2 : 1;
          const winW = count === 2 ? Math.min(180, Math.round(len * 0.24)) : Math.min(200, Math.round(len * 0.4));
          const pad = (len - count * winW) / (count + 1);
          let cur = 0;
          for (let i = 0; i < count; i++) {
            const ws = pad * (i + 1) + winW * i;
            const we = ws + winW;
            pushWallSeg(x1 + ux * cur, y1 + uy * cur, x1 + ux * ws, y1 + uy * ws, preview.wallMaterial);
            pushWallSeg(x1 + ux * ws, y1 + uy * ws, x1 + ux * we, y1 + uy * we, 'glass');
            cur = we;
          }
          pushWallSeg(x1 + ux * cur, y1 + uy * cur, x2, y2, preview.wallMaterial);
          return;
        }
        pushWallSeg(x1, y1, x2, y2, preview.wallMaterial);
      };
      drawSide('north', rx, ry, rx + rw, ry);
      drawSide('south', rx, ry + rh, rx + rw, ry + rh);
      drawSide('west', rx, ry, rx, ry + rh);
      drawSide('east', rx + rw, ry, rx + rw, ry + rh);

      let renderWalls = previewWalls;
      let openedSegs: OpenedWallHighlight[] = preview.openedSegments ?? [];
      let showDoorBar = Boolean(previewDoorBar);

      if (preview.autoMerge !== false && rw >= 64 && rh >= 64) {
        const fakeDoor: FurnitureItem | null = previewDoorBar
          ? {
              id: '__prev_door__',
              kind: 'doorway',
              x: (previewDoorBar as { cx: number; cy: number; gap: number; isVert: boolean }).cx -
                (previewDoorBar as { cx: number; cy: number; gap: number; isVert: boolean }).gap / 2,
              y: (previewDoorBar as { cx: number; cy: number; gap: number; isVert: boolean }).cy - 10,
              w: (previewDoorBar as { cx: number; cy: number; gap: number; isVert: boolean }).gap,
              h: 20,
              rotation: (previewDoorBar as { cx: number; cy: number; gap: number; isVert: boolean }).isVert ? Math.PI / 2 : 0,
              solid: false,
              level: (preview.level === 2 ? 2 : preview.level === 1 ? 1 : 0) as StoryLevel,
            }
          : null;
        const merged = mergeRoomWalls({
          existingWalls: map.walls,
          existingFloors: map.floors,
          existingFurniture: map.furniture,
          newRoomRect: {
            x: rx,
            y: ry,
            w: rw,
            h: rh,
            level: (preview.level === 2 ? 2 : preview.level === 1 ? 1 : 0) as StoryLevel,
          },
          newRoomWalls: previewWalls,
          newRoomDoorway: fakeDoor,
        });
        renderWalls = merged.newRoomWalls;
        openedSegs = merged.openedSegments;
        showDoorBar = merged.keepNewDoorway;
      }

      const { joins: prevJoins } = computeWallCornerJoins(renderWalls);
      for (let pi = 0; pi < renderWalls.length; pi++) {
        this.previewGroup.add(this.buildWallObject(renderWalls[pi], true, prevJoins[pi], roomElevM));
      }

      if (showDoorBar && previewDoorBar) {
        const db = previewDoorBar as { cx: number; cy: number; gap: number; isVert: boolean };
        const doorBar = new THREE.Mesh(
          new THREE.BoxGeometry(
            db.isVert ? 0.35 : db.gap * this.s,
            0.12,
            db.isVert ? db.gap * this.s : 0.35,
          ),
          new THREE.MeshBasicMaterial({ color: '#D97757', transparent: true, opacity: 0.8 }),
        );
        doorBar.position.set(db.cx * this.s, lvlY + 0.09, db.cy * this.s);
        this.previewGroup.add(doorBar);
      }

      // Glowing emerald bars highlight exact wall spans that will automatically open on release!
      if (openedSegs.length > 0) {
        const openH = Math.max(1.2, (preview.wallHeightM ?? 2.92) + 0.12);
        this.addOpenedWallBars(this.previewGroup, openedSegs, openH);
      }

      if (isInvRoom) {
        this.previewGroup.traverse((o) => {
          const sm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (sm && 'color' in sm && sm.color && !(o instanceof THREE.Sprite)) {
            sm.color.set('#DC2626');
          }
        });
      }
      const dims = `${(rw / this.ppm).toFixed(1)}×${(rh / this.ppm).toFixed(1)}m`;
      const tag = this.makePillSprite(
        isInvRoom && preview.invalidReason
          ? `⛔ ${preview.invalidReason}`
          : openedSegs.length > 0
            ? `${dims} · ↔ ${locale === 'fa' ? 'باز شدن دیوار' : 'Open wall'}`
            : dims,
        locale,
        {
          bg: isInvRoom
            ? 'rgba(153, 27, 27, 0.95)'
            : openedSegs.length > 0
              ? 'rgba(6, 95, 70, 0.94)'
              : 'rgba(28, 25, 23, 0.92)',
          fg: isInvRoom ? '#FEF2F2' : '#FFFCF7',
          border: isInvRoom ? '#FCA5A5' : openedSegs.length > 0 ? '#34D399' : '#D97757',
          scale: 0.46,
        },
      );
      tag.position.set(cx, lvlY + (preview.wallHeightM ?? 2.75) + 0.3, cz);
      this.previewGroup.add(tag);
    }
  }

  private addOpenedWallBars(
    group: THREE.Group,
    segments: OpenedWallHighlight[],
    barH = 3.04,
  ) {
    const fillMat = new THREE.MeshBasicMaterial({
      color: '#10B981',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: '#6EE7B7' });
    const floorStripMat = new THREE.MeshBasicMaterial({
      color: '#34D399',
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    for (const seg of segments) {
      const len = Math.max(0.25, Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1) * this.s);
      const midX = ((seg.x1 + seg.x2) / 2) * this.s;
      const midZ = ((seg.y1 + seg.y2) / 2) * this.s;
      const rotY = -Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1);
      const y0 = this.getStoryY(seg.level);

      const geo = new THREE.BoxGeometry(len + 0.08, barH, 0.56);
      const mesh = new THREE.Mesh(geo, fillMat);
      mesh.position.set(midX, y0 + barH / 2, midZ);
      mesh.rotation.y = rotY;
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
      wire.position.set(midX, y0 + barH / 2, midZ);
      wire.rotation.y = rotY;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(len + 0.12, 0.11, 0.72), floorStripMat);
      strip.position.set(midX, y0 + 0.07, midZ);
      strip.rotation.y = rotY;
      group.add(mesh, wire, strip);
    }
  }

  /** Renders 4 crisp interactive 3D corner resize handles on the selected room / floor / zone */
  private updateCornerHandles(
    map: MapDefinition,
    bounds: { rect: RoomRect; kind: 'room' | 'floor' | 'zone' } | null,
    hoveredCorner: RectCorner | null,
    activeCorner: RectCorner | null,
    openHighlights: OpenedWallHighlight[] | undefined,
    camDistance: number,
    locale: Locale,
    timeSec: number,
  ) {
    if (!bounds) {
      this.cornerHandleRect = null;
      this.cornerHandlesGroup.visible = false;
      if (this.lastCornerKey !== 'none') {
        this.lastCornerKey = 'none';
        this.clearGroup(this.cornerHandlesGroup);
      }
      return;
    }

    const r = bounds.rect;
    const isRoom = bounds.kind === 'room';
    const scaleBucket = Math.round(Math.max(0.75, Math.min(2.3, camDistance / 22)) * 8) / 8;
    const openKey = openHighlights && openHighlights.length > 0
      ? openHighlights.map((s) => `${s.x1},${s.y1},${s.x2},${s.y2}`).join('|')
      : '';
    const rLvl = (r.level === 2 ? 2 : r.level === 1 ? 1 : 0) as StoryLevel;
    let slabElevM = getFloorSlabBaseElevation(map, r.x + r.w / 2, r.y + r.h / 2, rLvl, 0);
    // If the resizable rectangle matches a placed `free_stage`, `stone_dais`, or `roof_slab`, lift corner spheres cleanly to its top!
    for (let fi = 0; fi < map.furniture.length; fi++) {
      const f = map.furniture[fi];
      if ((f.level ?? 0) !== rLvl) continue;
      if (Math.abs(f.x - r.x) < 2 && Math.abs(f.y - r.y) < 2 && Math.abs(f.w - r.w) < 2 && Math.abs(f.h - r.h) < 2) {
        if (isDaisOrStageKind(f.kind)) {
          slabElevM += getDaisHeightM(f);
          break;
        }
        if (f.kind === 'roof_slab') {
          slabElevM =
            typeof f.heightM === 'number' && Number.isFinite(f.heightM) && f.heightM >= 1.5
              ? f.heightM
              : rLvl === 1
                ? Math.max(2.98, this.storyBaseY[2] - this.storyBaseY[1])
                : Math.max(2.98, this.storyBaseY[1]);
          break;
        }
        if (f.kind === 'platform') {
          slabElevM += (typeof f.baseElevM === 'number' ? f.baseElevM : 0) + STAIR_FLIGHT_RISE_M + 0.02;
          break;
        }
        if (f.kind === 'brick_balcony') {
          const bInfo = getBalconyWorldBaseY(map, f);
          slabElevM = bInfo.deckY - this.getStoryY(r.level) + 0.04;
          break;
        }
      }
    }
    const key = `${bounds.kind}:${r.x},${r.y},${r.w},${r.h},${r.level},${slabElevM.toFixed(2)}:${hoveredCorner ?? ''}:${activeCorner ?? ''}:${scaleBucket}:${openKey}:${locale}`;

    this.cornerHandleRect = r;
    this.cornerHandleKind = bounds.kind;
    this.cornerHandlesGroup.visible = true;

    if (key !== this.lastCornerKey) {
      this.lastCornerKey = key;
      this.clearGroup(this.cornerHandlesGroup);

      const baseY = this.getStoryY(r.level) + slabElevM;
      let maxWallH = 2.92;
      if (isRoom) {
        let foundH = 0;
        const tol = 20;
        for (let i = 0; i < map.walls.length; i++) {
          const w = map.walls[i];
          if ((w.level ?? 0) !== r.level) continue;
          const nearN = Math.abs((w.y1 + w.y2) / 2 - r.y) <= tol;
          const nearS = Math.abs((w.y1 + w.y2) / 2 - (r.y + r.h)) <= tol;
          const nearW = Math.abs((w.x1 + w.x2) / 2 - r.x) <= tol;
          const nearE = Math.abs((w.x1 + w.x2) / 2 - (r.x + r.w)) <= tol;
          if (nearN || nearS || nearW || nearE) {
            const wh =
              typeof w.heightM === 'number'
                ? w.heightM
                : w.material === 'half'
                  ? 1.04
                  : w.material === 'hedge'
                    ? 1.55
                    : 2.92;
            if (wh > foundH) foundH = wh;
          }
        }
        if (foundH > 0) maxWallH = foundH;
      }
      this.cornerHandleTopY = maxWallH;

      const hasOpens = Boolean(openHighlights && openHighlights.length > 0);
      const borderColor = hasOpens ? '#10B981' : '#F97316';

      // Crisp room footprint perimeter line right above floor
      const x0 = r.x * this.s;
      const x1 = (r.x + r.w) * this.s;
      const z0 = r.y * this.s;
      const z1 = (r.y + r.h) * this.s;
      const yLine = baseY + 0.085;
      const perimPts = [
        new THREE.Vector3(x0, yLine, z0),
        new THREE.Vector3(x1, yLine, z0),
        new THREE.Vector3(x1, yLine, z1),
        new THREE.Vector3(x0, yLine, z1),
        new THREE.Vector3(x0, yLine, z0),
      ];
      const perimLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(perimPts),
        new THREE.LineBasicMaterial({ color: borderColor }),
      );
      this.cornerHandlesGroup.add(perimLine);

      // Top rim wire when actively resizing a full room for clear 3D volume feedback
      if (isRoom && activeCorner) {
        const yTop = baseY + maxWallH + 0.12;
        const topPts = [
          new THREE.Vector3(x0, yTop, z0),
          new THREE.Vector3(x1, yTop, z0),
          new THREE.Vector3(x1, yTop, z1),
          new THREE.Vector3(x0, yTop, z1),
          new THREE.Vector3(x0, yTop, z0),
        ];
        this.cornerHandlesGroup.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(topPts),
            new THREE.LineBasicMaterial({ color: hasOpens ? '#34D399' : '#FDBA74' }),
          ),
        );
      }

      const corners: RectCorner[] = ['nw', 'ne', 'sw', 'se'];
      for (const corner of corners) {
        const isActive = activeCorner === corner;
        const isHover = hoveredCorner === corner || isActive;
        const cp = getRoomCornerPos(r, corner);
        const cx = cp.x * this.s;
        const cz = cp.y * this.s;
        const sc = scaleBucket * (isHover ? 1.28 : 1.0);

        const coreColor = isActive ? '#10B981' : isHover ? '#FBBF24' : '#EA580C';
        const ringColor = isHover ? '#1C1917' : '#FFFFFF';

        const cg = new THREE.Group();
        cg.userData.roomCorner = corner;
        cg.position.set(cx, baseY, cz);

        // Ground-level grab disc + crisp outer ring
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28 * sc, 0.31 * sc, 0.14, 18),
          new THREE.MeshBasicMaterial({ color: coreColor }),
        );
        pad.position.y = 0.09;
        pad.userData.roomCorner = corner;

        const halo = new THREE.Mesh(
          new THREE.RingGeometry(0.31 * sc, 0.46 * sc, 24),
          new THREE.MeshBasicMaterial({
            color: ringColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.94,
            depthWrite: false,
          }),
        );
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = 0.105;
        halo.userData.roomCorner = corner;

        // L-shaped architectural corner bracket hugging the room edges inward
        const dirX = corner === 'nw' || corner === 'sw' ? 1 : -1;
        const dirZ = corner === 'nw' || corner === 'ne' ? 1 : -1;
        const armLen = Math.min(0.95 * scaleBucket, Math.max(0.32, Math.min(r.w, r.h) * this.s * 0.24));
        const armMat = new THREE.MeshBasicMaterial({ color: isHover ? '#FEF08A' : '#FFFFFF' });
        const armX = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.08, 0.11 * scaleBucket), armMat);
        armX.position.set(dirX * (armLen / 2), 0.075, 0);
        const armZ = new THREE.Mesh(new THREE.BoxGeometry(0.11 * scaleBucket, 0.08, armLen), armMat);
        armZ.position.set(0, 0.075, dirZ * (armLen / 2));

        cg.add(pad, halo, armX, armZ);

        if (isRoom) {
          // Luminous corner beacon pillar + elevated grab knob right above the wall corner
          const shaftH = maxWallH + 0.18;
          const shaft = new THREE.Mesh(
            new THREE.CylinderGeometry(0.085 * sc, 0.085 * sc, shaftH, 12),
            new THREE.MeshBasicMaterial({
              color: coreColor,
              transparent: true,
              opacity: isHover ? 0.96 : 0.78,
            }),
          );
          shaft.position.y = shaftH / 2;
          shaft.userData.roomCorner = corner;

          const topRim = new THREE.Mesh(
            new THREE.CylinderGeometry(0.38 * sc, 0.38 * sc, 0.1, 20),
            new THREE.MeshBasicMaterial({ color: ringColor }),
          );
          topRim.position.y = shaftH + 0.04;
          topRim.userData.roomCorner = corner;

          const topKnob = new THREE.Mesh(
            new THREE.SphereGeometry(0.28 * sc, 16, 12),
            new THREE.MeshBasicMaterial({ color: coreColor }),
          );
          topKnob.position.y = shaftH + 0.14;
          topKnob.userData.roomCorner = corner;
          topKnob.userData.pulseKnob = true;

          // Generous invisible raycast cylinder covering full corner height
          const hitCyl = new THREE.Mesh(
            new THREE.CylinderGeometry(0.48 * sc, 0.48 * sc, shaftH + 0.65, 10),
            new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
          );
          hitCyl.position.y = (shaftH + 0.3) / 2;
          hitCyl.userData.roomCorner = corner;

          cg.add(shaft, topRim, topKnob, hitCyl);
        } else {
          // Generous flat invisible hit cylinder for floors & zones
          const hitDisc = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55 * sc, 0.55 * sc, 0.55, 10),
            new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
          );
          hitDisc.position.y = 0.25;
          hitDisc.userData.roomCorner = corner;
          cg.add(hitDisc);
        }

        this.cornerHandlesGroup.add(cg);
      }

      if (openHighlights && openHighlights.length > 0) {
        this.addOpenedWallBars(this.cornerHandlesGroup, openHighlights, maxWallH + 0.14);
      }

      // Live dimension pill while actively dragging a corner handle (or hovering one!)
      if (activeCorner || hoveredCorner) {
        const dims = `${(r.w / this.ppm).toFixed(1)}×${(r.h / this.ppm).toFixed(1)}m`;
        const text = hasOpens
          ? `${dims} · ↔ ${locale === 'fa' ? 'باز شدن دیوار' : 'Open wall'}`
          : activeCorner
            ? `⤢ ${dims}`
            : `⤢ ${dims}`;
        const pill = this.makePillSprite(text, locale, {
          bg: hasOpens ? 'rgba(6, 95, 70, 0.94)' : 'rgba(28, 25, 23, 0.92)',
          fg: '#FFFCF7',
          border: hasOpens ? '#34D399' : activeCorner ? '#FBBF24' : '#F97316',
          scale: 0.46,
        });
        pill.position.set(
          (r.x + r.w / 2) * this.s,
          baseY + (isRoom ? maxWallH + 0.65 : 0.85),
          (r.y + r.h / 2) * this.s,
        );
        this.cornerHandlesGroup.add(pill);
      }
    }

    // Gentle breathing pulse on top corner knobs
    const bob = 1 + 0.08 * Math.sin(timeSec * 5.2);
    for (const ch of this.cornerHandlesGroup.children) {
      if (ch.userData?.roomCorner) {
        for (const sub of ch.children) {
          if (sub.userData?.pulseKnob) {
            sub.scale.setScalar(bob);
          }
        }
      }
    }
  }

  private updateSelectionHighlight(
    map: MapDefinition,
    selected: HitTarget | null,
    eraseHover: HitTarget | null,
    timeSec: number,
  ) {
    const active = eraseHover ?? selected;
    const isErase = Boolean(eraseHover);
    const key = active ? `${isErase ? 'e' : 's'}:${JSON.stringify(active)}` : 'none';
    if (key !== this.lastSelectKey) {
      this.lastSelectKey = key;
      this.clearGroup(this.selectionGroup);
      const dragMatchesActive =
        active && this.liveDragState && this.liveDragState.key === this.hitTargetKey(active);
      if (dragMatchesActive && this.liveDragState) {
        this.selectionGroup.position.set(
          this.liveDragState.dxM,
          this.liveDragState.dyM,
          this.liveDragState.dzM,
        );
      } else {
        this.selectionGroup.position.set(0, 0, 0);
      }
      if (!active) return;

      const col = isErase ? '#DC2626' : '#E86B43';
      const edgeCol = isErase ? '#FF3B30' : '#FF8243';
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: isErase ? 0.34 : 0.26,
        depthWrite: false,
      });
      const addOutlinedBox = (
        bw: number,
        bh: number,
        bd: number,
        cx: number,
        cy: number,
        cz: number,
        rotY = 0,
      ) => {
        const geo = new THREE.BoxGeometry(bw, bh, bd);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(cx, cy, cz);
        mesh.rotation.y = rotY;
        const wire = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo),
          new THREE.LineBasicMaterial({ color: edgeCol }),
        );
        wire.position.set(cx, cy, cz);
        wire.rotation.y = rotY;
        this.selectionGroup.add(mesh, wire);
      };

      if (active.kind === 'wall') {
        const w = map.walls.find((it) => it.id === active.id);
        if (!w) return;
        const len = Math.max(0.2, Math.hypot(w.x2 - w.x1, w.y2 - w.y1) * this.s);
        const defaultWh = w.material === 'half' ? 1.12 : w.material === 'hedge' ? 1.55 : 2.98;
        const wh = typeof w.heightM === 'number' ? w.heightM + 0.08 : defaultWh;
        const wy = getWallWorldBaseY(map, w);
        addOutlinedBox(
          len + 0.14,
          wh,
          w.thickness * this.s + 0.2,
          ((w.x1 + w.x2) / 2) * this.s,
          wy + wh / 2,
          ((w.y1 + w.y2) / 2) * this.s,
          -Math.atan2(w.y2 - w.y1, w.x2 - w.x1),
        );
      } else if (active.kind === 'zone') {
        const z = map.zones.find((it) => it.id === active.id);
        if (!z) return;
        addOutlinedBox(z.w * this.s, 0.26, z.h * this.s, (z.x + z.w / 2) * this.s, 0.14, (z.y + z.h / 2) * this.s);
      } else if (active.kind === 'floor') {
        const fl = map.floors[active.index];
        if (!fl) return;
        const fy = this.getStoryY(fl.level) + (fl.elevM ?? 0);
        addOutlinedBox(fl.w * this.s, 0.22, fl.h * this.s, (fl.x + fl.w / 2) * this.s, fy + 0.08, (fl.y + fl.h / 2) * this.s);
      } else {
        // Compute tight real 3D silhouette box from the actual rendered mesh!
        const activeKey = this.hitTargetKey(active);
        const obj = this.targetObjectMap.get(activeKey);
        if (obj) {
          obj.updateWorldMatrix(true, true);
          const b = new THREE.Box3().setFromObject(obj);
          if (this.liveDragState && this.liveDragState.key === activeKey) {
            b.translate(
              new THREE.Vector3(
                -this.liveDragState.dxM,
                -this.liveDragState.dyM,
                -this.liveDragState.dzM,
              ),
            );
          }
          if (!b.isEmpty()) {
            const sz = new THREE.Vector3();
            const ctr = new THREE.Vector3();
            b.getSize(sz);
            b.getCenter(ctr);
            addOutlinedBox(
              Math.max(0.35, sz.x + 0.14),
              Math.max(0.18, sz.y + 0.12),
              Math.max(0.35, sz.z + 0.14),
              ctr.x,
              Math.max(0.1, ctr.y),
              ctr.z,
            );
          }
        } else if (active.kind === 'furniture') {
          const f = map.furniture.find((it) => it.id === active.id);
          if (!f) return;
          const isCirc = isCircularFurniture(f);
          const cx = (isCirc ? f.x : f.x + f.w / 2) * this.s;
          const cz = (isCirc ? f.y : f.y + f.h / 2) * this.s;
          addOutlinedBox(f.w * this.s + 0.18, 0.9, f.h * this.s + 0.18, cx, 0.45, cz, -(f.rotation ?? 0));
        } else if (active.kind === 'seat') {
          const s = map.seats.find((it) => it.id === active.id);
          if (!s) return;
          const lift = getFloorElevation(map, s.x, s.y);
          addOutlinedBox(0.76, 0.9, 0.76, s.x * this.s, lift + 0.45, s.y * this.s);
        }
      }
    }

    if (this.selectionGroup.children.length > 0) {
      const pulse = 0.24 + 0.16 * (0.5 + 0.5 * Math.sin(timeSec * 6.5));
      for (const ch of this.selectionGroup.children) {
        if ((ch as THREE.Mesh).isMesh) {
          const m = (ch as THREE.Mesh).material as THREE.MeshBasicMaterial;
          if (m.transparent) m.opacity = pulse;
        }
      }
    }
  }

  private getFloorPBR(surface: FloorSurfaceType, color: string, accent: string): PBRTextureSet {
    const key = `floor:${surface}:${color}:${accent}`;
    let cached = this.pbrCache.get(key);
    if (!cached) {
      cached = buildFloorPBR(surface, color, accent, this.maxAniso);
      this.pbrCache.set(key, cached);
    }
    return cached;
  }

  private getWoodPBR(color: string): PBRTextureSet {
    const key = `wood:${color}`;
    let cached = this.pbrCache.get(key);
    if (!cached) {
      cached = buildWoodGrainPBR(color, this.maxAniso);
      this.pbrCache.set(key, cached);
    }
    return cached;
  }

  private makeStoneMaterial(color: string, ghost = false, roughness = 0.76): THREE.MeshStandardMaterial {
    if (ghost) {
      return new THREE.MeshStandardMaterial({ color, roughness, transparent: true, opacity: 0.56 });
    }
    const accent =
      '#' + new THREE.Color(color).lerp(new THREE.Color('#4B4843'), 0.24).getHexString();
    const key = `stone:${color}`;
    let pbr = this.pbrCache.get(key);
    if (!pbr) {
      pbr = buildFloorPBR('stone', color, accent, this.maxAniso);
      this.pbrCache.set(key, pbr);
    }
    return new THREE.MeshStandardMaterial({
      map: pbr.map,
      bumpMap: pbr.bumpMap,
      bumpScale: 0.018,
      roughnessMap: pbr.roughnessMap,
      roughness,
      metalness: 0.04,
      envMapIntensity: 0.55,
    });
  }

  private getSharedStdMat(
    color: string,
    roughness = 0.72,
    metalness = 0.04,
  ): THREE.MeshStandardMaterial {
    const key = `std:${color.toLowerCase()}:${roughness.toFixed(2)}:${metalness.toFixed(2)}`;
    let mat = this.sharedMaterialPool.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.sharedMaterialPool.set(key, mat);
      this.sharedMaterialSet.add(mat);
    }
    return mat;
  }

  private getSharedFabricMat(color: string): THREE.MeshStandardMaterial {
    const key = `fab:${color.toLowerCase()}`;
    let mat = this.sharedMaterialPool.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        bumpMap: this.getFabricBump(),
        bumpScale: 0.008,
        roughness: 0.78,
      });
      this.sharedMaterialPool.set(key, mat);
      this.sharedMaterialSet.add(mat);
    }
    return mat;
  }

  private getSharedGlassMat(
    color: string,
    opacity = 0.36,
    roughness = 0.08,
  ): THREE.MeshStandardMaterial {
    const key = `gls:${color.toLowerCase()}:${opacity.toFixed(2)}:${roughness.toFixed(2)}`;
    let mat = this.sharedMaterialPool.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        transparent: true,
        opacity,
        roughness,
        metalness: 0.14,
        envMapIntensity: 1.45,
      });
      this.sharedMaterialPool.set(key, mat);
      this.sharedMaterialSet.add(mat);
    }
    return mat;
  }

  private makeWoodMaterial(color: string, ghost = false, roughness = 0.54): THREE.MeshStandardMaterial {
    if (ghost) {
      return new THREE.MeshStandardMaterial({ color, roughness, transparent: true, opacity: 0.56 });
    }
    const key = `wood:${color.toLowerCase()}:${roughness.toFixed(2)}`;
    let mat = this.sharedMaterialPool.get(key);
    if (!mat) {
      const pbr = this.getWoodPBR(color);
      mat = new THREE.MeshStandardMaterial({
        map: pbr.map,
        bumpMap: pbr.bumpMap,
        bumpScale: 0.012,
        roughnessMap: pbr.roughnessMap,
        roughness,
        metalness: 0.02,
        envMapIntensity: 0.85,
      });
      this.sharedMaterialPool.set(key, mat);
      this.sharedMaterialSet.add(mat);
    }
    return mat;
  }

  private makePlasterMaterial(color: string, wallLenMeters: number): THREE.MeshStandardMaterial {
    const key = `plaster:${color}`;
    let pbr = this.pbrCache.get(key);
    if (!pbr) {
      pbr = buildPlasterPBR(color, this.maxAniso);
      this.pbrCache.set(key, pbr);
    }
    const repX = Math.max(1, wallLenMeters / 3.4);
    const map = pbr.map.clone();
    map.needsUpdate = true;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.repeat.set(repX, 1);
    const bump = pbr.bumpMap?.clone();
    if (bump) {
      bump.needsUpdate = true;
      bump.wrapS = THREE.RepeatWrapping;
      bump.wrapT = THREE.RepeatWrapping;
      bump.repeat.set(repX, 1.2);
    }
    return new THREE.MeshStandardMaterial({
      map,
      bumpMap: bump,
      bumpScale: 0.014,
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.45,
    });
  }

  private makeBrickMaterial(
    color: string,
    repX: number,
    repY: number,
  ): THREE.MeshStandardMaterial {
    const qx = Math.max(0.15, Math.round(repX * 8) / 8);
    const qy = Math.max(0.15, Math.round(repY * 8) / 8);
    const scaledKey = `brick:${color}:${qx}:${qy}`;
    let scaled = this.scaledBrickPbrCache.get(scaledKey);
    if (!scaled) {
      const key = `brick:${color}`;
      let pbr = this.pbrCache.get(key);
      if (!pbr) {
        pbr = buildBrickWallPBR(color, this.maxAniso);
        if (pbr.bumpMap && !pbr.normalMap) {
          pbr.normalMap = buildNormalMapFromBumpTexture(pbr.bumpMap, 2.8);
        }
        this.pbrCache.set(key, pbr);
      }
      const map = pbr.map.clone();
      map.needsUpdate = true;
      map.repeat.set(qx, qy);
      const normal = pbr.normalMap?.clone();
      if (normal) {
        normal.needsUpdate = true;
        normal.repeat.set(qx, qy);
      }
      const rough = pbr.roughnessMap?.clone();
      if (rough) {
        rough.needsUpdate = true;
        rough.repeat.set(qx, qy);
      }
      scaled = { map, normalMap: normal, roughnessMap: rough };
      if (this.scaledBrickPbrCache.size < 220) {
        this.scaledBrickPbrCache.set(scaledKey, scaled);
      }
    }
    return new THREE.MeshStandardMaterial({
      map: scaled.map,
      ...(scaled.normalMap
        ? { normalMap: scaled.normalMap, normalScale: new THREE.Vector2(0.82, 0.82) }
        : {}),
      roughnessMap: scaled.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.42,
    });
  }

  private makeCementMaterial(
    color: string,
    repX: number,
    repY: number,
  ): THREE.MeshStandardMaterial {
    const qx = Math.max(0.15, Math.round(repX * 8) / 8);
    const qy = Math.max(0.15, Math.round(repY * 8) / 8);
    const scaledKey = `cement:${color}:${qx}:${qy}`;
    let scaled = this.scaledBrickPbrCache.get(scaledKey);
    if (!scaled) {
      const key = `cement:${color}`;
      let pbr = this.pbrCache.get(key);
      if (!pbr) {
        pbr = buildCementWallPBR(color, this.maxAniso);
        if (pbr.bumpMap && !pbr.normalMap) {
          pbr.normalMap = buildNormalMapFromBumpTexture(pbr.bumpMap, 2.1);
        }
        this.pbrCache.set(key, pbr);
      }
      const map = pbr.map.clone();
      map.needsUpdate = true;
      map.repeat.set(qx, qy);
      const normal = pbr.normalMap?.clone();
      if (normal) {
        normal.needsUpdate = true;
        normal.repeat.set(qx, qy);
      }
      const rough = pbr.roughnessMap?.clone();
      if (rough) {
        rough.needsUpdate = true;
        rough.repeat.set(qx, qy);
      }
      scaled = { map, normalMap: normal, roughnessMap: rough };
      if (this.scaledBrickPbrCache.size < 260) {
        this.scaledBrickPbrCache.set(scaledKey, scaled);
      }
    }
    return new THREE.MeshStandardMaterial({
      map: scaled.map,
      ...(scaled.normalMap
        ? { normalMap: scaled.normalMap, normalScale: new THREE.Vector2(0.6, 0.6) }
        : {}),
      roughnessMap: scaled.roughnessMap,
      roughness: 0.95,
      metalness: 0.01,
      envMapIntensity: 0.36,
    });
  }

  private getBarkPBR(color: string): PBRTextureSet {
    const key = `bark:${color}`;
    let cached = this.pbrCache.get(key);
    if (!cached) {
      cached = buildBarkPBR(color, this.maxAniso);
      this.pbrCache.set(key, cached);
    }
    return cached;
  }

  private getFabricBump(): THREE.CanvasTexture {
    const key = 'fabric:bump';
    let cached = this.textureCache.get(key);
    if (!cached) {
      cached = buildFabricBumpTexture(this.maxAniso);
      this.textureCache.set(key, cached);
    }
    return cached;
  }

  private getCorkTex(color: string): THREE.CanvasTexture {
    const key = `cork:${color}`;
    let cached = this.textureCache.get(key);
    if (!cached) {
      cached = buildCorkTexture(color, this.maxAniso);
      this.textureCache.set(key, cached);
    }
    return cached;
  }

  private getRuledPaperTex(): THREE.CanvasTexture {
    const key = 'prop:ruled-paper';
    let cached = this.textureCache.get(key);
    if (!cached) {
      cached = buildRuledPaperTexture(this.maxAniso);
      this.textureCache.set(key, cached);
    }
    return cached;
  }

  private getGlobeTex(): THREE.CanvasTexture {
    const key = 'prop:globe';
    let cached = this.textureCache.get(key);
    if (!cached) {
      cached = buildGlobeTexture(this.maxAniso);
      this.textureCache.set(key, cached);
    }
    return cached;
  }

  private getPahlaviFlagTex(): THREE.CanvasTexture {
    const key = 'prop:pahlavi_flag_official';
    let cached = this.textureCache.get(key);
    if (!cached) {
      const W = 960;
      const H = 549; // exact official 7:4 State Flag of Iran (1964–1980) asset ratio
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d');
      if (ctx) {
        // Temporary tricolor bands shown only for the few ms before the real PNG finishes decoding
        const bandH = H / 3;
        ctx.fillStyle = '#239F40';
        ctx.fillRect(0, 0, W, bandH + 1);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, bandH, W, bandH + 1);
        ctx.fillStyle = '#DA0000';
        ctx.fillRect(0, bandH * 2, W, bandH + 1);
      }

      cached = new THREE.CanvasTexture(c);
      cached.colorSpace = THREE.SRGBColorSpace;
      cached.wrapS = THREE.ClampToEdgeWrapping;
      cached.wrapT = THREE.ClampToEdgeWrapping;
      cached.minFilter = THREE.LinearMipmapLinearFilter;
      cached.magFilter = THREE.LinearFilter;
      cached.generateMipmaps = true;
      cached.anisotropy = this.maxAniso;
      cached.userData.shared = true;
      cached.needsUpdate = true;
      this.textureCache.set(key, cached);

      if (typeof Image !== 'undefined') {
        const tex = cached;
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          if (this.disposed) return;
          const nw = Math.max(1, img.naturalWidth || W);
          const nh = Math.max(1, img.naturalHeight || H);
          if (c.width !== nw || c.height !== nh) {
            c.width = nw;
            c.height = nh;
          }
          const c2 = c.getContext('2d');
          if (c2) {
            c2.clearRect(0, 0, nw, nh);
            c2.imageSmoothingEnabled = true;
            c2.imageSmoothingQuality = 'high';
            c2.drawImage(img, 0, 0, nw, nh);
          }
          tex.needsUpdate = true;
        };
        img.src = iranLionSunFlagUrl;
      }
    }
    return cached;
  }

  private getClockTex(): THREE.CanvasTexture {
    const key = 'prop:clock';
    let cached = this.textureCache.get(key);
    if (!cached) {
      cached = buildClockFaceTexture(this.maxAniso);
      this.textureCache.set(key, cached);
    }
    return cached;
  }

  private getSunbeamTex(): THREE.CanvasTexture {
    const key = 'fx:sunbeam';
    let cached = this.textureCache.get(key);
    if (!cached) {
      cached = buildSunbeamTexture();
      this.textureCache.set(key, cached);
    }
    return cached;
  }

  private makePillSprite(
    text: string,
    locale: Locale,
    style: { bg: string; fg: string; border: string; scale: number },
  ): THREE.Sprite {
    const cacheKey = `pill:${text}:${locale}:${style.bg}:${style.fg}:${style.border}`;
    let tex = this.labelTexCache.get(cacheKey);
    if (!tex) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      const font = `600 28px ${
        locale === 'fa' ? '"Vazirmatn", "Inter", sans-serif' : '"Inter", "Vazirmatn", sans-serif'
      }`;
      ctx.font = font;
      ctx.direction = locale === 'fa' ? 'rtl' : 'ltr';
      const tw = ctx.measureText(text).width;
      const w = Math.max(64, Math.ceil(tw + 40));
      const h = 54;
      canvas.width = w;
      canvas.height = h;

      ctx.font = font;
      ctx.direction = locale === 'fa' ? 'rtl' : 'ltr';
      roundRect(ctx, 3, 3, w - 6, h - 6, (h - 6) / 2);
      ctx.fillStyle = style.bg;
      ctx.fill();
      ctx.strokeStyle = style.border;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = style.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 1);

      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.userData.aspect = w / h;
      this.labelTexCache.set(cacheKey, tex);
    }

    const spr = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    const aspect = (tex.userData.aspect as number) || 3;
    spr.scale.set(style.scale * aspect, style.scale, 1);
    return spr;
  }

  private makeNameplateTexture(opts: {
    name: string;
    isSelf: boolean;
    isDemo: boolean;
    micOn: boolean;
    handRaised: boolean;
    status: PeerState['status'];
    locale: Locale;
  }): THREE.CanvasTexture {
    const suffix = `${opts.handRaised ? ' ✋' : ''}${!opts.micOn && !opts.isDemo ? ' 🔇' : ''}`;
    const label = `${opts.name}${suffix}`;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const font = `600 28px ${
      opts.locale === 'fa' ? '"Vazirmatn", "Inter", sans-serif' : '"Inter", "Vazirmatn", sans-serif'
    }`;
    ctx.font = font;
    ctx.direction = opts.locale === 'fa' ? 'rtl' : 'ltr';
    const tw = ctx.measureText(label).width;
    const dotPad = opts.isDemo ? 0 : 22;
    const w = Math.max(96, Math.ceil(tw + 44 + dotPad));
    const h = 56;
    canvas.width = w;
    canvas.height = h;

    ctx.font = font;
    ctx.direction = opts.locale === 'fa' ? 'rtl' : 'ltr';
    roundRect(ctx, 3, 3, w - 6, h - 6, (h - 6) / 2);
    ctx.fillStyle = opts.isSelf ? 'rgba(28, 25, 23, 0.92)' : 'rgba(255, 252, 247, 0.94)';
    ctx.fill();
    ctx.strokeStyle = opts.isSelf ? 'rgba(255,255,255,0.28)' : 'rgba(28,25,23,0.16)';
    ctx.lineWidth = 3;
    ctx.stroke();

    if (!opts.isDemo) {
      const dotColor =
        opts.status === 'available' ? '#3FA46B' : opts.status === 'busy' ? '#D95B50' : '#D49A3A';
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(opts.locale === 'fa' ? w - 24 : 24, h / 2, 7.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = opts.isSelf ? '#FFFCF7' : '#1C1917';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textOffset = opts.isDemo ? 0 : opts.locale === 'fa' ? -10 : 10;
    ctx.fillText(label, w / 2 + textOffset, h / 2 + 1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.aspect = w / h;
    return tex;
  }

  private makeEmojiTexture(emoji: string): THREE.CanvasTexture {
    const key = `em:${emoji}`;
    const existing = this.labelTexCache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '68px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 48, 52);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.labelTexCache.set(key, tex);
    return tex;
  }

  private disposeAvatarRig(rig: AvatarRig) {
    rig.videoTex?.dispose();
    const lsm = rig.labelSprite.material as THREE.SpriteMaterial;
    lsm.map?.dispose();
    rig.root.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (mat && !Array.isArray(mat)) mat.dispose();
    });
  }

  /**
   * Normalizes and merges static single-material child meshes sharing the exact same
   * `(material, castShadow, receiveShadow)` tuple inside `root` into one BufferGeometry each.
   * Dramatically cuts WebGL draw calls (e.g. a 140-mesh bookcase -> ~7 meshes, a 30-mesh chair -> 3).
   */
  private getTextureImageId(tex: THREE.Texture | null | undefined): number {
    if (!tex || !tex.image || typeof tex.image !== 'object') return 0;
    const imgObj = tex.image as object;
    let id = this.texImageIds.get(imgObj);
    if (!id) {
      id = this.nextTexImageId++;
      this.texImageIds.set(imgObj, id);
    }
    return id;
  }

  private getUnitRepeatTexture(src: THREE.Texture): THREE.Texture {
    if (
      src.repeat.x === 1 &&
      src.repeat.y === 1 &&
      src.offset.x === 0 &&
      src.offset.y === 0
    ) {
      src.userData = { ...(src.userData || {}), shared: true };
      return src;
    }
    const imgId = this.getTextureImageId(src);
    const key = `${imgId}:${src.colorSpace}:${src.wrapS}:${src.wrapT}:${src.anisotropy}`;
    const cached = this.canonicalTexCache.get(key);
    if (cached) return cached;
    const clone = src.clone();
    clone.repeat.set(1, 1);
    clone.offset.set(0, 0);
    clone.rotation = 0;
    clone.center.set(0, 0);
    clone.needsUpdate = true;
    clone.userData = { shared: true };
    this.canonicalTexCache.set(key, clone);
    return clone;
  }

  /**
   * Deduplicates opaque MeshStandardMaterials that share the same underlying canvas/image textures
   * and PBR properties (differing only in texture repeat/offset), returning a shared unit-repeat
   * canonical material plus the UV transform to bake straight into merged vertex UVs.
   * Zero visual quality loss — mathematically identical to Three.js UV matrix transform!
   */
  private resolveCanonicalMergeMaterial(mat: THREE.Material): {
    material: THREE.Material;
    uvRepX: number;
    uvRepY: number;
    uvOffX: number;
    uvOffY: number;
  } {
    if (
      !(mat instanceof THREE.MeshStandardMaterial) ||
      mat.transparent ||
      mat.alphaMap ||
      mat.aoMap ||
      mat.metalnessMap ||
      mat.emissiveMap ||
      mat.displacementMap ||
      mat.lightMap ||
      mat.vertexColors
    ) {
      return { material: mat, uvRepX: 1, uvRepY: 1, uvOffX: 0, uvOffY: 0 };
    }

    const activeTex: THREE.Texture[] = [];
    if (mat.map) activeTex.push(mat.map);
    if (mat.normalMap) activeTex.push(mat.normalMap);
    if (mat.bumpMap) activeTex.push(mat.bumpMap);
    if (mat.roughnessMap) activeTex.push(mat.roughnessMap);

    let uvRepX = 1;
    let uvRepY = 1;
    let uvOffX = 0;
    let uvOffY = 0;

    if (activeTex.length > 0) {
      const first = activeTex[0];
      uvRepX = first.repeat.x;
      uvRepY = first.repeat.y;
      uvOffX = first.offset.x;
      uvOffY = first.offset.y;
      for (let i = 0; i < activeTex.length; i++) {
        const t = activeTex[i];
        if (
          t.wrapS !== THREE.RepeatWrapping ||
          t.wrapT !== THREE.RepeatWrapping ||
          t.rotation !== 0 ||
          t.center.x !== 0 ||
          t.center.y !== 0 ||
          !t.flipY ||
          Math.abs(t.repeat.x - uvRepX) > 1e-4 ||
          Math.abs(t.repeat.y - uvRepY) > 1e-4 ||
          Math.abs(t.offset.x - uvOffX) > 1e-4 ||
          Math.abs(t.offset.y - uvOffY) > 1e-4
        ) {
          return { material: mat, uvRepX: 1, uvRepY: 1, uvOffX: 0, uvOffY: 0 };
        }
      }
    }

    const mapId = this.getTextureImageId(mat.map);
    const normId = this.getTextureImageId(mat.normalMap);
    const bumpId = this.getTextureImageId(mat.bumpMap);
    const roughId = this.getTextureImageId(mat.roughnessMap);
    const key = [
      'canon',
      mat.color.getHexString(),
      mat.emissive.getHexString(),
      mat.emissiveIntensity.toFixed(3),
      mat.roughness.toFixed(3),
      mat.metalness.toFixed(3),
      mat.envMapIntensity.toFixed(3),
      mat.side,
      mat.alphaTest.toFixed(3),
      mat.bumpScale.toFixed(4),
      mat.normalScale.x.toFixed(3),
      mat.normalScale.y.toFixed(3),
      mat.polygonOffset ? `${mat.polygonOffsetFactor}:${mat.polygonOffsetUnits}` : '0',
      mat.flatShading ? '1' : '0',
      mapId,
      normId,
      bumpId,
      roughId,
    ].join('|');

    let canon = this.sharedMaterialPool.get(key) as THREE.MeshStandardMaterial | undefined;
    if (!canon) {
      canon = new THREE.MeshStandardMaterial({
        color: mat.color.clone(),
        emissive: mat.emissive.clone(),
        emissiveIntensity: mat.emissiveIntensity,
        roughness: mat.roughness,
        metalness: mat.metalness,
        envMapIntensity: mat.envMapIntensity,
        side: mat.side,
        alphaTest: mat.alphaTest,
        polygonOffset: mat.polygonOffset,
        polygonOffsetFactor: mat.polygonOffsetFactor,
        polygonOffsetUnits: mat.polygonOffsetUnits,
        flatShading: mat.flatShading,
        ...(mat.map ? { map: this.getUnitRepeatTexture(mat.map) } : {}),
        ...(mat.normalMap
          ? {
              normalMap: this.getUnitRepeatTexture(mat.normalMap),
              normalScale: mat.normalScale.clone(),
            }
          : {}),
        ...(mat.bumpMap
          ? { bumpMap: this.getUnitRepeatTexture(mat.bumpMap), bumpScale: mat.bumpScale }
          : {}),
        ...(mat.roughnessMap ? { roughnessMap: this.getUnitRepeatTexture(mat.roughnessMap) } : {}),
      });
      this.sharedMaterialPool.set(key, canon);
      this.sharedMaterialSet.add(canon);
    }
    return { material: canon, uvRepX, uvRepY, uvOffX, uvOffY };
  }

  private hasStripBottomFlag(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData?.stripBottomFace) return true;
      if (cur === stopAt) break;
      cur = cur.parent;
    }
    return false;
  }

  private stripHiddenBottomTriangles(g: THREE.BufferGeometry, meshMinY: number): THREE.BufferGeometry {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute | undefined;
    const uv = g.attributes.uv as THREE.BufferAttribute | undefined;
    if (!pos || !norm) return g;
    const triCount = Math.floor(pos.count / 3);
    if (triCount === 0) return g;
    let keepTris = 0;
    const keepMask = new Uint8Array(triCount);
    const yTol = 0.025;
    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const ny = (norm.getY(i0) + norm.getY(i1) + norm.getY(i2)) * (1 / 3);
      const y0 = pos.getY(i0);
      const y1 = pos.getY(i1);
      const y2 = pos.getY(i2);
      const isGroundBottom =
        ny < -0.96 &&
        Math.abs(y0 - meshMinY) < yTol &&
        Math.abs(y1 - meshMinY) < yTol &&
        Math.abs(y2 - meshMinY) < yTol;
      if (!isGroundBottom) {
        keepMask[t] = 1;
        keepTris++;
      }
    }
    if (keepTris === triCount || keepTris === 0) return g;
    const outPos = new Float32Array(keepTris * 9);
    const outNorm = new Float32Array(keepTris * 9);
    const outUv = uv ? new Float32Array(keepTris * 6) : null;
    let wi = 0;
    for (let t = 0; t < triCount; t++) {
      if (!keepMask[t]) continue;
      const srcBase = t * 3;
      for (let k = 0; k < 3; k++) {
        const si = srcBase + k;
        const di = wi * 3;
        outPos[di] = pos.getX(si);
        outPos[di + 1] = pos.getY(si);
        outPos[di + 2] = pos.getZ(si);
        outNorm[di] = norm.getX(si);
        outNorm[di + 1] = norm.getY(si);
        outNorm[di + 2] = norm.getZ(si);
        if (outUv && uv) {
          const ui = wi * 2;
          outUv[ui] = uv.getX(si);
          outUv[ui + 1] = uv.getY(si);
        }
        wi++;
      }
    }
    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    next.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
    if (outUv) next.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
    g.dispose();
    return next;
  }

  private sliceNonIndexedGroup(
    nonIdx: THREE.BufferGeometry,
    start: number,
    count: number,
  ): THREE.BufferGeometry {
    const pos = nonIdx.attributes.position as THREE.BufferAttribute;
    const safeStart = Math.max(0, start);
    const safeEnd = Math.min(pos.count, safeStart + count);
    const vCount = Math.max(0, safeEnd - safeStart);
    const out = new THREE.BufferGeometry();
    const copyAttr = (name: 'position' | 'normal' | 'uv', itemSize: number) => {
      const a = nonIdx.attributes[name] as THREE.BufferAttribute | undefined;
      if (!a) return;
      const arr = new Float32Array(vCount * itemSize);
      const srcArr = a.array as ArrayLike<number>;
      const base = safeStart * itemSize;
      for (let i = 0; i < arr.length; i++) arr[i] = srcArr[base + i];
      out.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
    };
    copyAttr('position', 3);
    copyAttr('normal', 3);
    copyAttr('uv', 2);
    return out;
  }

  private mergeStaticMeshesInRoot(
    root: THREE.Object3D,
    pruneTinyShadows: boolean,
    dedupeRepeatMaterials = false,
  ) {
    root.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const relMat = new THREE.Matrix4();
    const tmpBox = new THREE.Box3();
    const tmpSize = new THREE.Vector3();

    interface MergeItem {
      mesh: THREE.Mesh;
      relMatrix: THREE.Matrix4;
      groupStart: number; // -1 means full geometry
      groupCount: number;
      uvRepX: number;
      uvRepY: number;
      uvOffX: number;
      uvOffY: number;
      stripBottom: boolean;
      meshMinY: number;
    }

    const buckets = new Map<
      string,
      {
        material: THREE.Material;
        castShadow: boolean;
        receiveShadow: boolean;
        renderOrder: number;
        items: MergeItem[];
      }
    >();

    const roofSet = this.roofMaterials.length > 0 ? new Set<THREE.Material>(this.roofMaterials) : null;
    const multiMatMeshes = new Set<THREE.Mesh>();

    const pushBucket = (
      rawMat: THREE.Material,
      obj: THREE.Mesh,
      clonedMat4: THREE.Matrix4,
      groupStart: number,
      groupCount: number,
      stripBottom: boolean,
      meshMinY: number,
    ) => {
      const resolved = dedupeRepeatMaterials
        ? this.resolveCanonicalMergeMaterial(rawMat)
        : { material: rawMat, uvRepX: 1, uvRepY: 1, uvOffX: 0, uvOffY: 0 };
      const key = `${resolved.material.id}:${obj.castShadow ? 1 : 0}:${obj.receiveShadow ? 1 : 0}:${obj.renderOrder}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          material: resolved.material,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          renderOrder: obj.renderOrder,
          items: [],
        };
        buckets.set(key, b);
      }
      b.items.push({
        mesh: obj,
        relMatrix: clonedMat4,
        groupStart,
        groupCount,
        uvRepX: resolved.uvRepX,
        uvRepY: resolved.uvRepY,
        uvOffX: resolved.uvOffX,
        uvOffY: resolved.uvOffY,
        stripBottom: stripBottom && resolved.material.side !== THREE.DoubleSide,
        meshMinY,
      });
    };

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
      if (obj instanceof THREE.InstancedMesh) return;
      const mat = obj.material;
      if (!mat) return;
      const geom = obj.geometry;
      if (!geom || !geom.attributes.position) return;
      if ((geom.attributes.position as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
        return;
      }

      relMat.multiplyMatrices(invRoot, obj.matrixWorld);
      // Skip mirrored (negative-determinant) transforms to keep triangle winding intact
      if (relMat.determinant() <= 1e-8) return;

      if (!geom.boundingBox) geom.computeBoundingBox();
      let meshMinY = 0;
      if (geom.boundingBox) {
        tmpBox.copy(geom.boundingBox).applyMatrix4(relMat);
        meshMinY = tmpBox.min.y;
        if (pruneTinyShadows && obj.castShadow) {
          tmpBox.getSize(tmpSize);
          if (Math.max(tmpSize.x, tmpSize.y, tmpSize.z) < 0.28) {
            obj.castShadow = false;
          }
        }
      }

      const stripBottom = dedupeRepeatMaterials && this.hasStripBottomFlag(obj, root);

      if (Array.isArray(mat)) {
        if (!dedupeRepeatMaterials || geom.groups.length === 0) return;
        for (let mi = 0; mi < mat.length; mi++) {
          if (!mat[mi] || (roofSet && roofSet.has(mat[mi]))) return;
        }
        const clonedM = relMat.clone();
        multiMatMeshes.add(obj);
        for (let gi = 0; gi < geom.groups.length; gi++) {
          const grp = geom.groups[gi];
          const mIdx = grp.materialIndex ?? 0;
          if (mIdx < 0 || mIdx >= mat.length || grp.count <= 0) continue;
          pushBucket(mat[mIdx], obj, clonedM, grp.start, grp.count, stripBottom, meshMinY);
        }
        return;
      }

      if (roofSet && roofSet.has(mat)) return;
      pushBucket(mat, obj, relMat.clone(), -1, -1, stripBottom, meshMinY);
    });

    // Only decompose a multi-material mesh if at least one of its sub-groups merges with another face
    const activeMultiMeshes = new Set<THREE.Mesh>();
    for (const b of buckets.values()) {
      if (b.items.length < 2) continue;
      for (let i = 0; i < b.items.length; i++) {
        if (multiMatMeshes.has(b.items[i].mesh)) {
          activeMultiMeshes.add(b.items[i].mesh);
        }
      }
    }

    const nonIdxCache = new Map<THREE.Mesh, THREE.BufferGeometry>();
    const getNonIdx = (mesh: THREE.Mesh): THREE.BufferGeometry => {
      let cached = nonIdxCache.get(mesh);
      if (!cached) {
        cached = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        if (!cached.attributes.normal) cached.computeVertexNormals();
        nonIdxCache.set(mesh, cached);
      }
      return cached;
    };

    const consumedMeshes = new Set<THREE.Mesh>();

    for (const b of buckets.values()) {
      const eligible = b.items.filter(
        (it) => !multiMatMeshes.has(it.mesh) || activeMultiMeshes.has(it.mesh),
      );
      const hasActiveMulti = eligible.some((it) => activeMultiMeshes.has(it.mesh));
      if (eligible.length < 2 && !hasActiveMulti) continue;

      const prepared: THREE.BufferGeometry[] = [];
      let anyHasUv = false;
      for (let i = 0; i < eligible.length; i++) {
        if (eligible[i].mesh.geometry.attributes.uv) {
          anyHasUv = true;
          break;
        }
      }

      for (let i = 0; i < eligible.length; i++) {
        const it = eligible[i];
        let g: THREE.BufferGeometry;
        if (it.groupStart >= 0) {
          g = this.sliceNonIndexedGroup(getNonIdx(it.mesh), it.groupStart, it.groupCount);
        } else {
          const src = it.mesh.geometry;
          g = src.index ? src.toNonIndexed() : src.clone();
        }
        if (g.attributes.position.count === 0) {
          g.dispose();
          continue;
        }
        g.applyMatrix4(it.relMatrix);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (it.stripBottom) {
          g = this.stripHiddenBottomTriangles(g, it.meshMinY);
        }
        const vCount = g.attributes.position.count;
        if (anyHasUv && !g.attributes.uv) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
        }
        if (
          g.attributes.uv &&
          (Math.abs(it.uvRepX - 1) > 1e-4 ||
            Math.abs(it.uvRepY - 1) > 1e-4 ||
            Math.abs(it.uvOffX) > 1e-4 ||
            Math.abs(it.uvOffY) > 1e-4)
        ) {
          const uv = g.attributes.uv as THREE.BufferAttribute;
          for (let vi = 0; vi < uv.count; vi++) {
            uv.setXY(
              vi,
              uv.getX(vi) * it.uvRepX + it.uvOffX,
              uv.getY(vi) * it.uvRepY + it.uvOffY,
            );
          }
          uv.needsUpdate = true;
        }
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
            g.deleteAttribute(attrName);
          }
        }
        g.clearGroups();
        prepared.push(g);
      }

      if (prepared.length === 0) continue;
      const merged = prepared.length === 1 ? prepared[0] : mergeGeometries(prepared, false);
      if (prepared.length > 1) {
        for (const pg of prepared) pg.dispose();
      }
      if (!merged) continue;

      for (let i = 0; i < eligible.length; i++) {
        consumedMeshes.add(eligible[i].mesh);
      }
      const out = new THREE.Mesh(merged, b.material);
      out.castShadow = b.castShadow;
      out.receiveShadow = b.receiveShadow;
      out.renderOrder = b.renderOrder;
      root.add(out);
    }

    for (const g of nonIdxCache.values()) g.dispose();
    nonIdxCache.clear();

    for (const m of consumedMeshes) {
      m.parent?.remove(m);
      m.geometry.dispose();
    }
  }

  /**
   * Losslessly merges opaque static architecture (walls, corner posts & non-base floor slabs)
   * into 24m × 24m spatial chunks with baked UV repeats, canonical shared PBR materials,
   * hidden -Y bottom wall face removal, and Early-Z renderOrder (-2 walls / -1 floors).
   * Unlike furniture `staticChunks`, architecture chunks are NEVER distance-culled so buildings
   * never pop out on the horizon — they stay frustum-culled with ~70–85% fewer draw calls!
   */
  private bakeArchitectureLayerBatch(layerGroup: THREE.Group, level: StoryLevel) {
    const targets: THREE.Object3D[] = [];
    for (let i = 0; i < layerGroup.children.length; i++) {
      const ch = layerGroup.children[i];
      if (ch.userData?.archBatch) targets.push(ch);
    }
    if (targets.length < 2) return;

    const CHUNK_M = 24;
    const chunks = new Map<string, THREE.Object3D[]>();
    const tmpBox = new THREE.Box3();
    const tmpCenter = new THREE.Vector3();

    layerGroup.updateMatrixWorld(true);
    for (const t of targets) {
      tmpBox.setFromObject(t);
      if (tmpBox.isEmpty()) {
        tmpCenter.copy(t.position);
      } else {
        tmpBox.getCenter(tmpCenter);
      }
      const cx = Math.floor(tmpCenter.x / CHUNK_M);
      const cz = Math.floor(tmpCenter.z / CHUNK_M);
      const key = `${cx}:${cz}`;
      let list = chunks.get(key);
      if (!list) {
        list = [];
        chunks.set(key, list);
      }
      list.push(t);
    }

    for (const [key, items] of chunks.entries()) {
      const container = new THREE.Group();
      container.name = `static_arch_chunk_${key}`;
      for (const t of items) {
        layerGroup.remove(t);
        container.add(t);
      }
      layerGroup.add(container);
      this.mergeStaticMeshesInRoot(container, false, true);
      for (let i = container.children.length - 1; i >= 0; i--) {
        const ch = container.children[i];
        if (ch instanceof THREE.Group && ch.children.length === 0) {
          container.remove(ch);
        }
      }
      container.updateMatrixWorld(true);
      tmpBox.setFromObject(container);
      if (!tmpBox.isEmpty()) {
        this.archChunks.push({
          group: container,
          minX: tmpBox.min.x,
          minY: tmpBox.min.y,
          minZ: tmpBox.min.z,
          maxX: tmpBox.max.x,
          maxY: tmpBox.max.y,
          maxZ: tmpBox.max.z,
          level,
        });
      }
    }
  }

  /**
   * In non-build walk mode, groups `userData.batchStatic` props & seats into 16m × 16m spatial chunks
   * and merges meshes per shared material inside each chunk. This keeps draw calls very low while
   * allowing Three.js frustum culling to skip ~65-75% of triangles behind/outside the camera!
   */
  private bakeStaticLayerBatch(layerGroup: THREE.Group, level: StoryLevel, registerForDistanceCull = true) {
    const batchTargets: THREE.Object3D[] = [];
    for (let i = 0; i < layerGroup.children.length; i++) {
      const ch = layerGroup.children[i];
      if (ch.userData?.batchStatic) batchTargets.push(ch);
    }
    if (batchTargets.length < 2) return;

    const CHUNK_M = 16;
    const chunks = new Map<string, THREE.Object3D[]>();
    for (const t of batchTargets) {
      const cx = Math.floor(t.position.x / CHUNK_M);
      const cz = Math.floor(t.position.z / CHUNK_M);
      const key = `${cx}:${cz}`;
      let list = chunks.get(key);
      if (!list) {
        list = [];
        chunks.set(key, list);
      }
      list.push(t);
    }

    for (const [key, items] of chunks.entries()) {
      const [gxStr, gzStr] = key.split(':');
      const gx = Number(gxStr) || 0;
      const gz = Number(gzStr) || 0;
      const batchContainer = new THREE.Group();
      batchContainer.name = `static_furniture_chunk_${key}`;
      for (const t of items) {
        layerGroup.remove(t);
        batchContainer.add(t);
      }
      layerGroup.add(batchContainer);
      if (items.length >= 2) {
        this.mergeStaticMeshesInRoot(batchContainer, false, true);
      }

      // Prune now-empty item wrapper groups to minimize scene-graph traversal cost
      for (let i = batchContainer.children.length - 1; i >= 0; i--) {
        const ch = batchContainer.children[i];
        if (ch instanceof THREE.Group && ch.children.length === 0) {
          batchContainer.remove(ch);
        }
      }
      if (registerForDistanceCull) {
        batchContainer.updateMatrixWorld(true);
        this.tmpCullBox.setFromObject(batchContainer);
        const baseY = this.storyBaseY[level] ?? 0;
        const hasBox = !this.tmpCullBox.isEmpty();
        this.staticChunks.push({
          group: batchContainer,
          cx: hasBox ? (this.tmpCullBox.min.x + this.tmpCullBox.max.x) * 0.5 : (gx + 0.5) * CHUNK_M,
          cz: hasBox ? (this.tmpCullBox.min.z + this.tmpCullBox.max.z) * 0.5 : (gz + 0.5) * CHUNK_M,
          minX: hasBox ? this.tmpCullBox.min.x : gx * CHUNK_M,
          minY: hasBox ? this.tmpCullBox.min.y : baseY,
          minZ: hasBox ? this.tmpCullBox.min.z : gz * CHUNK_M,
          maxX: hasBox ? this.tmpCullBox.max.x : (gx + 1) * CHUNK_M,
          maxY: hasBox ? this.tmpCullBox.max.y : baseY + 3.5,
          maxZ: hasBox ? this.tmpCullBox.max.z : (gz + 1) * CHUNK_M,
          level,
        });
      }
    }
  }

  /** Strips `castShadow` from tiny static props (< 0.52m) while keeping walls, roofs, cars, doors & large furniture intact. */
  private pruneSmallShadowCasters(layerGroup: THREE.Group) {
    layerGroup.updateMatrixWorld(true);
    const carRoots = new Set<THREE.Object3D>();
    for (const rig of this.carRigMap.values()) carRoots.add(rig.root);

    const walk = (node: THREE.Object3D, inDynamicProp: boolean) => {
      const isCar = carRoots.has(node);
      if (node instanceof THREE.Mesh && node.castShadow && !inDynamicProp && !isCar) {
        if (node.geometry) {
          if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
          const bb = node.geometry.boundingBox;
          if (bb) {
            this.tmpCullBox.copy(bb).applyMatrix4(node.matrixWorld);
            this.tmpCullBox.getSize(this.tmpCullSize);
            const maxDim = Math.max(this.tmpCullSize.x, this.tmpCullSize.y, this.tmpCullSize.z);
            const minArea =
              this.tmpCullSize.x * this.tmpCullSize.y +
              this.tmpCullSize.y * this.tmpCullSize.z +
              this.tmpCullSize.x * this.tmpCullSize.z;
            if (maxDim < 0.52 || (maxDim < 0.85 && minArea < 0.14)) {
              node.castShadow = false;
            }
          }
        }
      }
      for (let i = 0; i < node.children.length; i++) {
        walk(node.children[i], inDynamicProp || isCar);
      }
    };
    walk(layerGroup, false);
  }

  /** Builds or fetches a cached procedural soft-gradient CanvasTexture for zero-cost baked indoor lighting/AO. */
  private getSoftFxTexture(kind: 'ao_strip' | 'window_pool' | 'contact_blob' | 'ceiling_halo'): THREE.CanvasTexture | null {
    const key = `fx:${kind}`;
    const existing = this.textureCache.get(key);
    if (existing) return existing;
    if (typeof document === 'undefined') return null;

    const canvas = document.createElement('canvas');
    const size = kind === 'ao_strip' ? 64 : 128;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (kind === 'ao_strip') {
      // Dark contact shadow right against the wall base (v=0) fading smoothly to transparent into the floor (v=1)
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0, 'rgba(14, 16, 20, 0.72)');
      g.addColorStop(0.28, 'rgba(14, 16, 20, 0.34)');
      g.addColorStop(0.68, 'rgba(14, 16, 20, 0.09)');
      g.addColorStop(1, 'rgba(14, 16, 20, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    } else if (kind === 'window_pool') {
      // Soft trapezoidal daylight falloff projecting inward across classroom/hallway floor from glass window
      const g = ctx.createLinearGradient(0, 0, 0, size);
      g.addColorStop(0, 'rgba(255, 248, 232, 0.88)');
      g.addColorStop(0.35, 'rgba(244, 244, 236, 0.48)');
      g.addColorStop(0.75, 'rgba(225, 234, 242, 0.14)');
      g.addColorStop(1, 'rgba(225, 234, 242, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      // Soft left/right feathered edges
      ctx.globalCompositeOperation = 'destination-in';
      const gx = ctx.createLinearGradient(0, 0, size, 0);
      gx.addColorStop(0, 'rgba(0,0,0,0)');
      gx.addColorStop(0.16, 'rgba(0,0,0,1)');
      gx.addColorStop(0.84, 'rgba(0,0,0,1)');
      gx.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gx;
      ctx.fillRect(0, 0, size, size);
    } else if (kind === 'contact_blob') {
      const r = size / 2;
      const g = ctx.createRadialGradient(r, r, r * 0.12, r, r, r);
      g.addColorStop(0, 'rgba(12, 14, 18, 0.56)');
      g.addColorStop(0.55, 'rgba(12, 14, 18, 0.24)');
      g.addColorStop(1, 'rgba(12, 14, 18, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    } else {
      const r = size / 2;
      const g = ctx.createRadialGradient(r, r, r * 0.06, r, r, r);
      g.addColorStop(0, 'rgba(255, 249, 235, 0.85)');
      g.addColorStop(0.38, 'rgba(246, 240, 224, 0.34)');
      g.addColorStop(0.76, 'rgba(235, 230, 218, 0.08)');
      g.addColorStop(1, 'rgba(235, 230, 218, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData = { shared: true };
    tex.needsUpdate = true;
    this.textureCache.set(key, tex);
    return tex;
  }

  /**
   * Builds batched InstancedMesh architectural lighting & depth cues (~5 draw calls for the whole school!):
   * 1) Fluorescent ceiling troffers + soft emissive glow halos under roof_slabs
   * 2) Soft daylight floor pools inward from glass windows
   * 3) Baked wall-base Ambient Occlusion shadow strips along interior walls
   * 4) Soft contact shadow blobs under chairs/desks (keeps objects grounded even in dim rooms & eco shadow-off mode!)
   */
  private buildIndoorLightingFx(map: MapDefinition) {
    const idx = buildIndoorLightingIndex(map, this.roomCullingIndex);
    this.indoorIndex = idx;
    const dummy = this.fxDummy;

    // 1. Ceiling fluorescent light troffers & soft downward glow halos (only 3 InstancedMeshes total!)
    if (idx.ceilingLights.length > 0 && map.id !== 'classroom') {
      const count = idx.ceilingLights.length;
      const frameMat = new THREE.MeshLambertMaterial({ color: '#8A8F96' });
      const ledMat = new THREE.MeshStandardMaterial({
        color: '#F7F4EA',
        emissive: '#FFF4DC',
        emissiveIntensity: this.currentMood === 'night' ? 1.35 : 0.72,
        roughness: 0.35,
      });
      this.trofferLedMat = ledMat;

      const frameInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.026, 1), frameMat, count);
      const ledInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.018, 1), ledMat, count);
      frameInst.castShadow = false;
      frameInst.receiveShadow = false;
      ledInst.castShadow = false;
      ledInst.receiveShadow = false;

      const haloTex = this.getSoftFxTexture('ceiling_halo');
      let haloInst: THREE.InstancedMesh | null = null;
      if (haloTex) {
        this.trofferGlowMat = new THREE.MeshBasicMaterial({
          map: haloTex,
          transparent: true,
          opacity: this.currentMood === 'night' ? 0.42 : 0.26,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const haloGeo = new THREE.PlaneGeometry(1, 1);
        haloGeo.rotateX(Math.PI / 2); // Faces downward (-Y) right below ceiling
        haloInst = new THREE.InstancedMesh(haloGeo, this.trofferGlowMat, count);
      }

      for (let i = 0; i < count; i++) {
        const a = idx.ceilingLights[i];
        const wm = Math.max(0.32, a.wPx * this.s);
        const dm = Math.max(0.32, a.dPx * this.s);
        const xm = a.xPx * this.s;
        const zm = a.yPx * this.s;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(xm, a.ceilYM, zm);
        dummy.scale.set(wm + 0.08, 1, dm + 0.08);
        dummy.updateMatrix();
        frameInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(xm, a.ceilYM - 0.01, zm);
        dummy.scale.set(wm, 1, dm);
        dummy.updateMatrix();
        ledInst.setMatrixAt(i, dummy.matrix);

        if (haloInst) {
          dummy.position.set(xm, a.ceilYM - 0.024, zm);
          dummy.scale.set(Math.max(2.6, wm * 2.8), 1, Math.max(2.6, dm * 2.8));
          dummy.updateMatrix();
          haloInst.setMatrixAt(i, dummy.matrix);
        }
      }
      frameInst.instanceMatrix.needsUpdate = true;
      ledInst.instanceMatrix.needsUpdate = true;
      frameInst.frustumCulled = false;
      ledInst.frustumCulled = false;
      this.indoorFxGroup.add(frameInst, ledInst);
      if (haloInst) {
        haloInst.instanceMatrix.needsUpdate = true;
        haloInst.frustumCulled = false;
        this.indoorFxGroup.add(haloInst);
      }
    }

    // 2. Soft daylight floor pools projecting inward from glass windows (1 InstancedMesh)
    const winTex = this.getSoftFxTexture('window_pool');
    if (winTex && idx.windowPools.length > 0) {
      this.windowPoolMat = new THREE.MeshBasicMaterial({
        map: winTex,
        color: this.currentMood === 'sunset' ? '#FFD7AA' : this.currentMood === 'night' ? '#8CA8D4' : '#FFFDF4',
        transparent: true,
        opacity: this.currentMood === 'night' ? 0.08 : 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const poolGeo = new THREE.PlaneGeometry(1, 1);
      poolGeo.rotateX(-Math.PI / 2);
      const poolInst = new THREE.InstancedMesh(poolGeo, this.windowPoolMat, idx.windowPools.length);
      for (let i = 0; i < idx.windowPools.length; i++) {
        const wp = idx.windowPools[i];
        dummy.position.set(wp.xPx * this.s, wp.floorYM, wp.yPx * this.s);
        // Plane +Z aligns with gradient 0->1; rotate Y so local +Z points along (cos(angle), sin(angle))
        dummy.rotation.set(0, Math.PI / 2 - wp.angleRad, 0);
        dummy.scale.set(wp.widthPx * this.s, 1, wp.depthPx * this.s);
        dummy.updateMatrix();
        poolInst.setMatrixAt(i, dummy.matrix);
      }
      poolInst.instanceMatrix.needsUpdate = true;
      poolInst.frustumCulled = false;
      this.indoorFxGroup.add(poolInst);
    }

    // 3. Soft baked wall-base Ambient Occlusion strips inside buildings (1 InstancedMesh = instant depth!)
    const aoTex = this.getSoftFxTexture('ao_strip');
    if (aoTex && idx.interiorFloorRects.length > 0) {
      const stripMatrices: THREE.Matrix4[] = [];
      const aoDepthM = 0.42;
      for (const w of map.walls) {
        if (w.material === 'glass' || w.material === 'hedge' || w.material === 'half') {
          continue;
        }
        const dx = w.x2 - w.x1;
        const dy = w.y2 - w.y1;
        const lenPx = Math.hypot(dx, dy);
        if (lenPx < 24) continue;
        const lvl: StoryLevel = w.level === 2 ? 2 : w.level === 1 ? 1 : 0;
        const cx = (w.x1 + w.x2) * 0.5;
        const cy = (w.y1 + w.y2) * 0.5;
        const nx = -dy / lenPx;
        const ny = dx / lenPx;
        const thickM = Math.max(this.isCompactScale ? 0.08 : 0.14, w.thickness * this.s);
        const lenM = lenPx * this.s;
        const angle = Math.atan2(dy, dx);
        const wallBaseY =
          typeof w.baseElevM === 'number' && Number.isFinite(w.baseElevM)
            ? w.baseElevM
            : this.storyBaseY[lvl];

        for (const side of [-1, 1]) {
          const tx = cx + nx * side * 26;
          const ty = cy + ny * side * 26;
          const isInside = idx.interiorFloorRects.some(
            (r) => r.level === lvl && tx >= r.x1 && tx <= r.x2 && ty >= r.y1 && ty <= r.y2,
          );
          if (!isInside) continue;
          const offM = thickM * 0.5 + aoDepthM * 0.5 - 0.01;
          dummy.position.set(
            cx * this.s + nx * side * offM,
            wallBaseY + 0.014,
            cy * this.s + ny * side * offM,
          );
          dummy.rotation.set(0, side > 0 ? -angle : -angle + Math.PI, 0);
          dummy.scale.set(lenM, 1, aoDepthM);
          dummy.updateMatrix();
          stripMatrices.push(dummy.matrix.clone());
        }
      }
      if (stripMatrices.length > 0) {
        const aoMat = new THREE.MeshBasicMaterial({
          map: aoTex,
          transparent: true,
          opacity: 0.44,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        const aoGeo = new THREE.PlaneGeometry(1, 1);
        aoGeo.rotateX(-Math.PI / 2);
        const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, stripMatrices.length);
        for (let i = 0; i < stripMatrices.length; i++) {
          aoInst.setMatrixAt(i, stripMatrices[i]);
        }
        aoInst.instanceMatrix.needsUpdate = true;
        aoInst.frustumCulled = false;
        this.indoorFxGroup.add(aoInst);
      }
    }

    // 4. Baked soft contact shadow blobs under outdoor/hallway furniture & desks (1 InstancedMesh)
    const blobTex = this.getSoftFxTexture('contact_blob');
    if (blobTex) {
      const blobMatrices: THREE.Matrix4[] = [];
      for (const f of map.furniture) {
        if (
          f.kind === 'roof_slab' ||
          f.kind === 'stairs' ||
          f.kind === 'step_stairs' ||
          f.kind === 'platform' ||
          f.kind === 'stone_dais' ||
          f.kind === 'brick_balcony' ||
          f.kind === 'wall_flag' ||
          f.kind === 'photo_frame' ||
          f.kind === 'noticeboard' ||
          f.kind === 'free_whiteboard' ||
          isDoorKind(f.kind)
        ) {
          continue;
        }
        const fLvl: StoryLevel = f.level === 2 ? 2 : f.level === 1 ? 1 : 0;
        const cx = f.x + f.w * 0.5;
        const cy = f.y + f.h * 0.5;
        // Skip blobs inside currently lazy/culled enclosed rooms so shadows don't float if a room is hidden
        if (this.roomCullingIndex && findRoomForFurniture(this.roomCullingIndex, f)) continue;
        const wm = Math.max(0.45, f.w * this.s * 1.18);
        const dm = Math.max(0.45, f.h * this.s * 1.18);
        const fy = getFloorElevation(map, cx, cy, undefined, fLvl);
        dummy.position.set(cx * this.s, fy + 0.011, cy * this.s);
        dummy.rotation.set(0, -((f.rotation ?? 0) * Math.PI) / 180, 0);
        dummy.scale.set(wm, 1, dm);
        dummy.updateMatrix();
        blobMatrices.push(dummy.matrix.clone());
      }
      if (blobMatrices.length > 0) {
        const blobMat = new THREE.MeshBasicMaterial({
          map: blobTex,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        const blobGeo = new THREE.PlaneGeometry(1, 1);
        blobGeo.rotateX(-Math.PI / 2);
        const blobInst = new THREE.InstancedMesh(blobGeo, blobMat, blobMatrices.length);
        for (let i = 0; i < blobMatrices.length; i++) {
          blobInst.setMatrixAt(i, blobMatrices[i]);
        }
        blobInst.instanceMatrix.needsUpdate = true;
        blobInst.frustumCulled = false;
        this.indoorFxGroup.add(blobInst);
      }
    }
  }

  /** Converts/restores matte non-metallic PBR materials to fast MeshLambertMaterial in eco tier (2–3x lighter shader!). */
  private applyEcoLambertMode(enable: boolean) {
    if (this.ecoLambertActive === enable) return;
    this.ecoLambertActive = enable;
    this.applyEcoLambertToSubtree(this.mapGroup, enable);
    this.applyEcoLambertToSubtree(this.upperFloorGroup, enable);
    this.applyEcoLambertToSubtree(this.rooftopGroup, enable);
    this.applyEcoLambertToSubtree(this.fpCeilingGroup, enable);
  }

  private getOrCreateEcoLambert(src: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
    const key = [
      src.color.getHexString(),
      src.map?.uuid ?? '',
      src.emissive.getHexString(),
      src.emissiveIntensity.toFixed(2),
      src.transparent ? src.opacity.toFixed(2) : '1',
      src.side,
    ].join('|');
    let cached = this.ecoLambertCache.get(key);
    if (!cached) {
      const params: THREE.MeshLambertMaterialParameters = {
        color: src.color.clone(),
        side: src.side,
        transparent: src.transparent,
        opacity: src.opacity,
        depthWrite: src.depthWrite,
      };
      if (src.map) params.map = src.map;
      if (src.emissiveIntensity > 0.001) {
        params.emissive = src.emissive.clone();
        params.emissiveIntensity = src.emissiveIntensity;
      }
      cached = new THREE.MeshLambertMaterial(params);
      this.sharedMaterialSet.add(cached);
      this.ecoLambertCache.set(key, cached);
    }
    return cached;
  }

  private applyEcoLambertToSubtree(root: THREE.Object3D, enable: boolean) {
    const dynamicMats = new Set<THREE.Material>();
    for (const rig of this.carRigMap.values()) {
      dynamicMats.add(rig.brakeLightMat);
      dynamicMats.add(rig.reverseLightMat);
    }
    for (const rm of this.roofMaterials) dynamicMats.add(rm);
    if (this.trofferLedMat) dynamicMats.add(this.trofferLedMat);

    const canConvert = (m: THREE.Material): m is THREE.MeshStandardMaterial =>
      m instanceof THREE.MeshStandardMaterial &&
      !dynamicMats.has(m) &&
      m.metalness < 0.35 &&
      m.roughness >= 0.45 &&
      !m.transparent &&
      !m.onBeforeCompile.toString().includes('uTime');

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.material) return;
      if (enable) {
        if (this.originalPbrMats.has(obj)) return;
        if (Array.isArray(obj.material)) {
          let changed = false;
          const next = obj.material.map((m) => {
            if (canConvert(m)) {
              changed = true;
              return this.getOrCreateEcoLambert(m);
            }
            return m;
          });
          if (changed) {
            this.originalPbrMats.set(obj, obj.material);
            obj.material = next;
          }
        } else if (canConvert(obj.material)) {
          this.originalPbrMats.set(obj, obj.material);
          obj.material = this.getOrCreateEcoLambert(obj.material);
        }
      } else {
        const orig = this.originalPbrMats.get(obj);
        if (orig) {
          obj.material = orig;
          this.originalPbrMats.delete(obj);
        }
      }
    });
  }

  /** Disables per-frame matrix recomputation on static architectural subtrees. */
  private freezeStaticSubtree(root: THREE.Object3D, dynamicNodes: Set<THREE.Object3D>) {
    root.updateMatrixWorld(true);
    const hasDynamicDescendant = (node: THREE.Object3D): boolean => {
      if (dynamicNodes.has(node)) return true;
      for (let i = 0; i < node.children.length; i++) {
        if (hasDynamicDescendant(node.children[i])) return true;
      }
      return false;
    };
    root.traverse((obj) => {
      if (obj === root) return;
      if (dynamicNodes.has(obj)) {
        obj.matrixAutoUpdate = true;
        return;
      }
      if (!hasDynamicDescendant(obj)) {
        obj.updateMatrix();
        obj.matrixAutoUpdate = false;
      }
    });
  }

  private clearGroup(group: THREE.Group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        const disposeOneMat = (m: THREE.Material) => {
          // Never dispose shared pooled materials during rebuildMap (freed only on engine dispose())
          if (this.sharedMaterialSet.has(m)) return;
          // Dispose cloned per-mesh PBR textures while preserving shared cache textures
          const sm = m as THREE.MeshStandardMaterial;
          for (const t of [sm.map, sm.bumpMap, sm.roughnessMap]) {
            if (t && !t.userData?.shared && !this.isCachedTexture(t)) {
              t.dispose();
            }
          }
          m.dispose();
        };
        if (Array.isArray(mat)) {
          const seen = new Set<THREE.Material>();
          for (const m of mat) {
            if (!m || seen.has(m)) continue;
            seen.add(m);
            disposeOneMat(m);
          }
        } else if (mat) {
          disposeOneMat(mat);
        }
      });
    }
  }

  private getBoardTexture(boardColor: string, locale: Locale): THREE.CanvasTexture {
    const key = `board:${boardColor}:${locale}`;
    const existing = this.textureCache.get(key);
    if (existing) return existing;
    const tex = buildHighResBoardTexture(boardColor, locale, this.maxAniso);
    // Shared across every classroom whiteboard: opening a second room must NOT re-upload
    // another multi-megapixel canvas texture to the GPU mid-swing.
    tex.userData = { ...(tex.userData ?? {}), shared: true };
    this.textureCache.set(key, tex);
    return tex;
  }

  private buildClassroomCeiling(mood: LightingMood) {
    const ceilY = 2.92;
    const isNight = mood === 'night';
    const isSunset = mood === 'sunset';
    const ceilHex = isNight ? '#CFC7BB' : isSunset ? '#F7EAD9' : '#FAF6EE';
    const ck = `ceil:${ceilHex}`;
    let cPbr = this.pbrCache.get(ck);
    if (!cPbr) {
      cPbr = buildCeilingTilePBR(ceilHex, this.maxAniso);
      this.pbrCache.set(ck, cPbr);
    }

    const beamMat = this.makeWoodMaterial('#C2A078', false, 0.56);
    const crownMat = new THREE.MeshStandardMaterial({ color: '#EBE3D6', roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#D5CFC5',
      roughness: 0.28,
      metalness: 0.58,
    });
    const ledMat = new THREE.MeshStandardMaterial({
      color: '#FFFDF8',
      emissive: isNight ? '#FFE5B4' : '#FFF8E8',
      emissiveIntensity: isNight ? 1.55 : isSunset ? 1.0 : 0.92,
      roughness: 0.16,
    });

    const addSpan = (x1: number, y1: number, x2: number, y2: number) => {
      const w = (x2 - x1) * this.s;
      const d = (y2 - y1) * this.s;
      const cx = ((x1 + x2) / 2) * this.s;
      const cz = ((y1 + y2) / 2) * this.s;
      const repX = Math.max(1, w / 1.9);
      const repY = Math.max(1, d / 1.9);
      const map = cPbr.map.clone();
      map.needsUpdate = true;
      map.repeat.set(repX, repY);
      const bump = cPbr.bumpMap?.clone();
      if (bump) {
        bump.needsUpdate = true;
        bump.repeat.set(repX, repY);
      }
      const slabMat = new THREE.MeshStandardMaterial({
        map,
        bumpMap: bump,
        bumpScale: 0.012,
        roughness: 0.92,
        metalness: 0,
        side: THREE.FrontSide,
      });
      const slab = new THREE.Mesh(new THREE.PlaneGeometry(w, d), slabMat);
      slab.rotation.x = Math.PI / 2; // Normal faces downward (-Y) for interior 1st-person view
      slab.position.set(cx, ceilY, cz);
      slab.receiveShadow = false;
      this.fpCeilingGroup.add(slab);
    };

    // Main classroom + south school hallway acoustic tile ceilings
    addSpan(512, 328, 1536, 952);
    addSpan(512, 952, 1536, 1284);

    // Subtle perimeter crown cove molding inside the classroom
    const rw = (1524 - 524) * this.s;
    const rd = (940 - 340) * this.s;
    const rcx = ((524 + 1524) / 2) * this.s;
    const rcz = ((340 + 940) / 2) * this.s;
    const mN = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.075, 0.075), crownMat);
    mN.position.set(rcx, ceilY - 0.036, 340 * this.s + 0.035);
    const mS = mN.clone();
    mS.position.z = 940 * this.s - 0.035;
    const mW = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, rd), crownMat);
    mW.position.set(524 * this.s + 0.035, ceilY - 0.036, rcz);
    const mE = mW.clone();
    mE.position.x = 1524 * this.s - 0.035;
    this.fpCeilingGroup.add(mN, mS, mW, mE);

    // Warm satin oak acoustic beams spanning North→South for architectural depth
    for (const bxPx of [680, 880, 1080, 1274]) {
      const beam = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.095, rd, 1, 0.012), beamMat);
      beam.position.set(bxPx * this.s, ceilY - 0.045, rcz);
      this.fpCeilingGroup.add(beam);
    }

    // Recessed architectural LED light troffers in classroom (3×2) + hallway (3×1)
    const addLightPanel = (px: number, py: number, pw = 1.72, pd = 0.58) => {
      const lx = px * this.s;
      const lz = py * this.s;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.09, 0.028, pd + 0.09), trimMat);
      frame.position.set(lx, ceilY - 0.012, lz);
      const diffuser = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.022, pd), ledMat);
      diffuser.position.set(lx, ceilY - 0.02, lz);
      this.fpCeilingGroup.add(frame, diffuser);
    };
    for (const lx of [780, 1080, 1385]) {
      addLightPanel(lx, 510);
      addLightPanel(lx, 770);
    }
    for (const lx of [760, 1040, 1320]) {
      addLightPanel(lx, 1110, 1.55, 0.44);
    }

    // Dim, atmospheric interior ceiling bounce lights (active only in 1st-person)
    const fillIntensity = isNight ? 6.2 : isSunset ? 3.4 : 3.2;
    const fillColor = isNight ? '#FFE2B0' : isSunset ? '#FFE6C4' : '#F4EFE4';
    const roomLight1 = new THREE.PointLight(fillColor, fillIntensity, 18, 1.55);
    roomLight1.position.set(820 * this.s, ceilY - 0.3, 640 * this.s);
    const roomLight2 = new THREE.PointLight(fillColor, fillIntensity * 0.95, 18, 1.55);
    roomLight2.position.set(1310 * this.s, ceilY - 0.3, 640 * this.s);
    const hallLight = new THREE.PointLight(fillColor, fillIntensity * 0.58, 15, 1.65);
    hallLight.position.set(1024 * this.s, ceilY - 0.3, 1110 * this.s);
    this.fpCeilingGroup.add(roomLight1, roomLight2, hallLight);
  }

  private addDimensionBracket(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    label: string,
    locale: Locale,
    axis: 'x' | 'z',
  ) {
    const lineMat = new THREE.MeshBasicMaterial({ color: '#4A3F35', transparent: true, opacity: 0.72 });
    const y = 0.05;
    const len = Math.hypot(x2 - x1, z2 - z1);
    const bar = new THREE.Mesh(
      axis === 'x' ? new THREE.BoxGeometry(len, 0.02, 0.055) : new THREE.BoxGeometry(0.055, 0.02, len),
      lineMat,
    );
    bar.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    this.dimBracketGroup.add(bar);

    const tickGeo =
      axis === 'x' ? new THREE.BoxGeometry(0.055, 0.02, 0.42) : new THREE.BoxGeometry(0.42, 0.02, 0.055);
    const t1 = new THREE.Mesh(tickGeo, lineMat);
    t1.position.set(x1, y, z1);
    const t2 = new THREE.Mesh(tickGeo, lineMat);
    t2.position.set(x2, y, z2);
    this.dimBracketGroup.add(t1, t2);

    const pill = this.makePillSprite(label, locale, {
      bg: 'rgba(255, 252, 247, 0.94)',
      fg: '#2B2520',
      border: '#8A6541',
      scale: 0.44,
    });
    pill.position.set((x1 + x2) / 2, 0.55, (z1 + z2) / 2);
    this.dimBracketGroup.add(pill);
  }

  private getIdleCinemaTexture(locale: Locale): THREE.CanvasTexture | undefined {
    if (this.idleCinemaTex) return this.idleCinemaTex;
    if (typeof document === 'undefined') return undefined;
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const grad = ctx.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, '#141923');
    grad.addColorStop(0.55, '#1D2230');
    grad.addColorStop(1, '#261C19');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 720);

    // Subtle warm spotlight vignette
    const glow = ctx.createRadialGradient(640, 325, 50, 640, 325, 575);
    glow.addColorStop(0, 'rgba(217, 119, 87, 0.24)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1280, 720);

    // Subtle decorative frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 3;
    ctx.strokeRect(44, 44, 1192, 632);

    // LIVE READY badge
    ctx.fillStyle = 'rgba(217, 119, 87, 0.22)';
    ctx.strokeStyle = 'rgba(244, 162, 97, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(480, 166, 320, 52, 26);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FCD9B6';
    ctx.font = '600 24px Vazirmatn, Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(locale === 'fa' ? '☕ کافه و سینمای زنده' : '☕ LIVE SCREEN CAFÉ', 640, 192);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 54px Vazirmatn, Inter, system-ui, sans-serif';
    ctx.fillText(
      locale === 'fa' ? 'صفحه نمایش آماده پخش زنده است' : 'Big Screen Ready to Cast',
      640,
      340,
    );

    ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
    ctx.font = '400 28px Vazirmatn, Inter, system-ui, sans-serif';
    ctx.fillText(
      locale === 'fa'
        ? 'کلیک کنید یا کلید [E] را بزنید تا سایت، ویدیو یا تب مرورگر پخش شود'
        : 'Click screen or press [E] to cast any website, video, or browser tab live',
      640,
      428,
    );

    ctx.fillStyle = 'rgba(74, 222, 128, 0.9)';
    ctx.beginPath();
    ctx.arc(462, 526, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.font = '500 21px Vazirmatn, Inter, system-ui, sans-serif';
    ctx.fillText(
      locale === 'fa'
        ? '16:9 Full HD (1920×1080 / 1280×720) — هم‌زمان برای همه'
        : '16:9 Full HD (1920×1080 / 1280×720) — Live for everyone',
      656,
      526,
    );

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, this.maxAniso);
    tex.userData = { shared: true };
    tex.needsUpdate = true;
    this.idleCinemaTex = tex;
    return tex;
  }

  private registerBoardScreen(
    item: FurnitureItem,
    mesh: THREE.Mesh,
    widthM: number,
    heightM: number,
    defaultMat: THREE.MeshStandardMaterial,
  ) {
    const level: StoryLevel = item.level === 2 ? 2 : item.level === 1 ? 1 : 0;
    this.boardScreens.set(item.id, {
      id: item.id,
      kind: item.kind,
      mesh,
      widthM,
      heightM,
      defaultMat,
      activeMat: null,
      activeTex: null,
      activeKey: '',
      videoEl: null,
      audioEl: null,
      canvasEl: null,
      canvasCtx: null,
      lastFrameUrl: '',
      worldX: item.x + item.w * 0.5,
      worldY: item.y + item.h * 0.5,
      level,
    });
  }

  private releaseBoardActiveMedia(entry: {
    mesh: THREE.Mesh;
    defaultMat: THREE.MeshStandardMaterial;
    activeMat: THREE.MeshBasicMaterial | null;
    activeTex: THREE.Texture | null;
    activeKey: string;
    videoEl: HTMLVideoElement | null;
    audioEl: HTMLAudioElement | null;
    lastFrameUrl: string;
  }) {
    if (entry.videoEl) {
      try {
        entry.videoEl.pause();
        entry.videoEl.srcObject = null;
        entry.videoEl.removeAttribute('src');
        entry.videoEl.load();
      } catch {
        // ignore cleanup error
      }
      entry.videoEl = null;
    }
    if (entry.audioEl) {
      try {
        entry.audioEl.pause();
        entry.audioEl.removeAttribute('src');
        entry.audioEl.load();
      } catch {
        // ignore cleanup error
      }
      entry.audioEl = null;
    }
    if (entry.activeTex) {
      entry.activeTex.dispose();
      entry.activeTex = null;
    }
    if (entry.activeMat) {
      entry.activeMat.dispose();
      entry.activeMat = null;
    }
    entry.activeKey = '';
    entry.lastFrameUrl = '';
    entry.mesh.material = entry.defaultMat;
  }

  private clearBoardScreens() {
    for (const entry of this.boardScreens.values()) {
      this.releaseBoardActiveMedia(entry);
    }
    this.boardScreens.clear();
  }

  private drawBoardCardCanvas(
    entry: {
      canvasEl: HTMLCanvasElement | null;
      canvasCtx: CanvasRenderingContext2D | null;
    },
    title: string,
    subtitle: string,
    badge: string,
    accentHex: string,
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    if (!entry.canvasEl) {
      entry.canvasEl = document.createElement('canvas');
      entry.canvasEl.width = 1280;
      entry.canvasEl.height = 720;
      entry.canvasCtx = entry.canvasEl.getContext('2d');
    }
    const ctx = entry.canvasCtx;
    if (!ctx || !entry.canvasEl) return null;

    const grad = ctx.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(1, '#1E293B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 720);

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, 1208, 648);

    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.roundRect(515, 175, 250, 50, 25);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px Vazirmatn, Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, 640, 200);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 48px Vazirmatn, Inter, system-ui, sans-serif';
    ctx.fillText(title.slice(0, 44), 640, 345);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
    ctx.font = '400 26px Vazirmatn, Inter, system-ui, sans-serif';
    ctx.fillText(subtitle.slice(0, 72), 640, 434);

    return entry.canvasEl;
  }

  /**
   * Synchronizes all live 3D displays (`screen`, `free_whiteboard`, `chalkboard`) with room state:
   * - `mode: 'screen'`: attaches live WebRTC `MediaStream` as a crisp `THREE.VideoTexture` directly on
   *   the 3D screen mesh (falling back smoothly to relayed JPEG/WebP `fallbackFrames` when NAT blocks P2P).
   * - `mode: 'url'`: direct MP4/WebM -> `VideoTexture`; direct image -> `CanvasTexture`; web pages /
   *   YouTube / Aparat / Figma / Slides -> crisp placeholder card paired with a live CSS3D iframe overlay.
   */
  public syncLiveBoards(
    boards: Record<string, LiveBoardState>,
    opts: {
      selfId: string;
      localScreenStream: MediaStream | null;
      remoteScreenStreams: Map<string, MediaStream>;
      fallbackFrames: Record<string, string>;
      locale: Locale;
    },
  ) {
    if (this.disposed || this.boardScreens.size === 0) return;

    for (const [boardId, entry] of this.boardScreens.entries()) {
      const state = boards[boardId];
      if (!state) {
        if (entry.activeKey !== '') {
          this.releaseBoardActiveMedia(entry);
        }
        continue;
      }

      // Skip loading/decoding heavy video textures & screen frames for boards behind the camera
      // or hidden inside closed rooms (audio continues cleanly through SpatialAudioEngine / persistent iframe!).
      if (this.viewFrustumCulling && this.viewFrustum.isReady) {
        if (!this.isAncestryVisible(entry.mesh) || !this.isObjectInView(entry.mesh, 3.2, 68)) {
          continue;
        }
      }

      if (state.mode === 'screen') {
        const stream =
          state.presenterId === opts.selfId
            ? opts.localScreenStream
            : opts.remoteScreenStreams.get(state.presenterId) ?? null;
        const liveTrack = stream
          ?.getVideoTracks()
          .find((t) => t.readyState === 'live');

        if (stream && liveTrack) {
          const key = `stream:${state.presenterId}:${liveTrack.id}`;
          if (entry.activeKey !== key && typeof document !== 'undefined') {
            this.releaseBoardActiveMedia(entry);
            const video = document.createElement('video');
            video.muted = true;
            video.playsInline = true;
            video.autoplay = true;
            video.srcObject = stream;
            void video.play().catch(() => undefined);

            const vTex = new THREE.VideoTexture(video);
            vTex.colorSpace = THREE.SRGBColorSpace;
            vTex.minFilter = THREE.LinearFilter;
            vTex.magFilter = THREE.LinearFilter;
            vTex.anisotropy = Math.min(4, this.maxAniso);
            vTex.generateMipmaps = false;

            const mat = new THREE.MeshBasicMaterial({
              map: vTex,
              toneMapped: false,
            });
            entry.videoEl = video;
            entry.activeTex = vTex;
            entry.activeMat = mat;
            entry.activeKey = key;
            entry.mesh.material = mat;
          }
          continue;
        }

        // Fallback: relayed JPEG/WebP snapshot frame from presenter
        const frameUrl = opts.fallbackFrames[boardId];
        if (frameUrl) {
          const key = `frame:${state.presenterId}`;
          if (entry.activeKey !== key && typeof document !== 'undefined') {
            this.releaseBoardActiveMedia(entry);
            if (!entry.canvasEl) {
              entry.canvasEl = document.createElement('canvas');
              entry.canvasEl.width = 1280;
              entry.canvasEl.height = 720;
              entry.canvasCtx = entry.canvasEl.getContext('2d');
            }
            const cTex = new THREE.CanvasTexture(entry.canvasEl);
            cTex.colorSpace = THREE.SRGBColorSpace;
            cTex.minFilter = THREE.LinearFilter;
            cTex.magFilter = THREE.LinearFilter;
            cTex.anisotropy = Math.min(4, this.maxAniso);
            cTex.generateMipmaps = false;
            const mat = new THREE.MeshBasicMaterial({ map: cTex, toneMapped: false });
            entry.activeTex = cTex;
            entry.activeMat = mat;
            entry.activeKey = key;
            entry.mesh.material = mat;
          }
          if (entry.lastFrameUrl !== frameUrl && entry.canvasCtx && entry.canvasEl) {
            entry.lastFrameUrl = frameUrl;
            const img = new Image();
            const targetKey = entry.activeKey;
            img.onload = () => {
              if (this.disposed || entry.activeKey !== targetKey || !entry.canvasCtx || !entry.canvasEl) return;
              const cw = entry.canvasEl.width;
              const ch = entry.canvasEl.height;
              entry.canvasCtx.fillStyle = '#090B10';
              entry.canvasCtx.fillRect(0, 0, cw, ch);
              const scale = Math.min(cw / (img.width || cw), ch / (img.height || ch));
              const dw = img.width * scale;
              const dh = img.height * scale;
              entry.canvasCtx.drawImage(img, (cw - dw) * 0.5, (ch - dh) * 0.5, dw, dh);
              if (entry.activeTex) entry.activeTex.needsUpdate = true;
            };
            img.src = frameUrl;
          }
          continue;
        }

        // Waiting for stream handshake
        const waitKey = `wait:${state.presenterId}:${state.updatedAt}`;
        if (entry.activeKey !== waitKey) {
          this.releaseBoardActiveMedia(entry);
          const canvas = this.drawBoardCardCanvas(
            entry,
            state.presenterName,
            opts.locale === 'fa'
              ? 'در حال اتصال به پخش زنده صفحه...'
              : 'Connecting to live screen cast...',
            '● LIVE STREAM',
            '#DC2626',
          );
          if (canvas) {
            const cTex = new THREE.CanvasTexture(canvas);
            cTex.colorSpace = THREE.SRGBColorSpace;
            cTex.generateMipmaps = false;
            const mat = new THREE.MeshBasicMaterial({ map: cTex, toneMapped: false });
            entry.activeTex = cTex;
            entry.activeMat = mat;
            entry.activeKey = waitKey;
            entry.mesh.material = mat;
          }
        }
        continue;
      }

      // mode === 'url'
      const parsed = state.url ? parseLiveBoardUrl(state.url) : null;
      if (!parsed) {
        if (entry.activeKey !== '') this.releaseBoardActiveMedia(entry);
        continue;
      }

      const urlKey = `url:${parsed.mediaKind}:${parsed.embedUrl}:${state.label ?? ''}:${opts.locale}`;
      if (entry.activeKey === urlKey) continue;
      this.releaseBoardActiveMedia(entry);

      if (parsed.mediaKind === 'audio' && typeof document !== 'undefined') {
        const audio = document.createElement('audio');
        audio.loop = true;
        audio.muted = true;
        audio.autoplay = true;
        audio.preload = 'auto';
        audio.src = parsed.embedUrl;
        void audio.play().catch(() => undefined);
        const canvas = this.drawBoardCardCanvas(
          entry,
          state.label || parsed.host,
          opts.locale === 'fa'
            ? `🔊 در حال پخش روی بلندگوها — ${state.presenterName}`
            : `🔊 Playing on PA speakers — ${state.presenterName}`,
          '● LIVE AUDIO',
          '#10B981',
        );
        if (canvas) {
          const cTex = new THREE.CanvasTexture(canvas);
          cTex.colorSpace = THREE.SRGBColorSpace;
          cTex.minFilter = THREE.LinearFilter;
          cTex.magFilter = THREE.LinearFilter;
          cTex.generateMipmaps = false;
          const mat = new THREE.MeshBasicMaterial({ map: cTex, toneMapped: false });
          entry.activeTex = cTex;
          entry.activeMat = mat;
          entry.mesh.material = mat;
        }
        entry.audioEl = audio;
        entry.activeKey = urlKey;
      } else if (parsed.mediaKind === 'video' && typeof document !== 'undefined') {
        const video = document.createElement('video');
        video.crossOrigin = 'anonymous';
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.autoplay = true;
        video.src = parsed.embedUrl;
        void video.play().catch(() => undefined);
        const vTex = new THREE.VideoTexture(video);
        vTex.colorSpace = THREE.SRGBColorSpace;
        vTex.minFilter = THREE.LinearFilter;
        vTex.magFilter = THREE.LinearFilter;
        vTex.generateMipmaps = false;
        const mat = new THREE.MeshBasicMaterial({ map: vTex, toneMapped: false });
        entry.videoEl = video;
        entry.activeTex = vTex;
        entry.activeMat = mat;
        entry.activeKey = urlKey;
        entry.mesh.material = mat;
      } else if (parsed.mediaKind === 'image' && typeof document !== 'undefined') {
        const canvas = this.drawBoardCardCanvas(
          entry,
          state.label || parsed.host,
          opts.locale === 'fa' ? 'در حال بارگذاری تصویر...' : 'Loading image...',
          'IMAGE',
          '#2563EB',
        );
        if (canvas) {
          const cTex = new THREE.CanvasTexture(canvas);
          cTex.colorSpace = THREE.SRGBColorSpace;
          cTex.generateMipmaps = false;
          const mat = new THREE.MeshBasicMaterial({ map: cTex, toneMapped: false });
          entry.activeTex = cTex;
          entry.activeMat = mat;
          entry.activeKey = urlKey;
          entry.mesh.material = mat;
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            if (this.disposed || entry.activeKey !== urlKey || !entry.canvasCtx || !entry.canvasEl) return;
            const cw = entry.canvasEl.width;
            const ch = entry.canvasEl.height;
            entry.canvasCtx.fillStyle = '#0B0F17';
            entry.canvasCtx.fillRect(0, 0, cw, ch);
            const scale = Math.min(cw / (img.width || cw), ch / (img.height || ch));
            const dw = img.width * scale;
            const dh = img.height * scale;
            entry.canvasCtx.drawImage(img, (cw - dw) * 0.5, (ch - dh) * 0.5, dw, dh);
            cTex.needsUpdate = true;
          };
          img.src = parsed.embedUrl;
        }
      } else {
        // Website / YouTube / Aparat / Figma / Google Slides — crisp 3D card backed by live CSS3D iframe
        const canvas = this.drawBoardCardCanvas(
          entry,
          state.label || parsed.host,
          opts.locale === 'fa'
            ? `ارائه توسط ${state.presenterName} — کلیک / [E] برای بزرگ‌نمایی`
            : `Cast by ${state.presenterName} — Click / [E] to expand`,
          '● LIVE WEB',
          '#D97757',
        );
        if (canvas) {
          const cTex = new THREE.CanvasTexture(canvas);
          cTex.colorSpace = THREE.SRGBColorSpace;
          cTex.generateMipmaps = false;
          const mat = new THREE.MeshBasicMaterial({ map: cTex, toneMapped: false });
          entry.activeTex = cTex;
          entry.activeMat = mat;
          entry.activeKey = urlKey;
          entry.mesh.material = mat;
        }
      }
    }
  }

  /** Toggles live glowing LEDs & subtle woofer pulse across all placed PA speakers. */
  public setSpeakersActive(active: boolean, level = 0.5) {
    this.speakersActive = active;
    this.speakersLevel = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0.5));
  }

  /**
   * Updates in-world audio gain/mute for direct-URL HTML5 videos (`mp4/webm/ogg`) or audio streams
   * (`mp3/wav/m4a/aac/flac/opus`) playing on a 3D board or `media_laptop`.
   * Screen-cast `<video>` textures always stay muted here because their audio track is routed through
   * `SpatialAudioEngine` (preventing double audio and keeping the presenter's own board silent in-game).
   */
  public setBoardVideoAudio(boardId: string, opts: { muted: boolean; volume: number }) {
    const entry = this.boardScreens.get(boardId);
    if (!entry) return;
    const media: HTMLMediaElement | null = entry.audioEl ?? entry.videoEl;
    if (!media) return;
    if (!entry.activeKey.startsWith('url:video:') && !entry.activeKey.startsWith('url:audio:')) {
      if (!media.muted) media.muted = true;
      return;
    }
    const clampedVol = Math.max(0, Math.min(1, Number.isFinite(opts.volume) ? opts.volume : 0));
    const shouldMute = opts.muted || clampedVol <= 0.005;
    if (shouldMute) {
      if (!media.muted) media.muted = true;
      return;
    }
    media.volume = clampedVol;
    if (media.muted) {
      media.muted = false;
      if (media.paused) {
        void media.play().catch(() => {
          // Autoplay with sound blocked prior to user gesture — stay muted until next tap
          media.muted = true;
          void media.play().catch(() => undefined);
        });
      }
    }
  }

  /**
   * Projects a 3D board screen plane into a CSS `matrix3d(...)` homography matching the live camera,
   * returning `null` whenever the board is hidden, behind a wall/closed door, facing away, clipped, or too far.
   * Used for zero-React-rerender 60fps DOM iframe alignment inside the 3D screen bezel!
   */
  public projectBoardOverlay(
    boardId: string,
    map: MapDefinition,
    srcW: number,
    srcH: number,
  ): { transform: string; distanceM: number } | null {
    if (this.disposed || this.lastWidth <= 0 || this.lastHeight <= 0) return null;
    const entry = this.boardScreens.get(boardId);
    if (!entry) return null;

    // Ensure mesh & every ancestor group is currently visible (respects lazyRooms & story culling!)
    let cur: THREE.Object3D | null = entry.mesh;
    while (cur) {
      if (!cur.visible) return null;
      cur = cur.parent;
    }

    entry.mesh.updateWorldMatrix(true, false);
    entry.mesh.getWorldPosition(this.tmpBoardCenter);
    entry.mesh.getWorldQuaternion(this.tmpBoardQuat);
    this.tmpBoardNormal.set(0, 0, 1).applyQuaternion(this.tmpBoardQuat).normalize();

    const camPos = this.camera.position;
    const toCamX = camPos.x - this.tmpBoardCenter.x;
    const toCamY = camPos.y - this.tmpBoardCenter.y;
    const toCamZ = camPos.z - this.tmpBoardCenter.z;
    const distM = Math.hypot(toCamX, toCamY, toCamZ);
    if (distM < 0.45 || distM > 28) return null;

    // Front-face check: hide when viewing back side or extreme grazing angle (< ~10°)
    const facingDot =
      (toCamX * this.tmpBoardNormal.x +
        toCamY * this.tmpBoardNormal.y +
        toCamZ * this.tmpBoardNormal.z) /
      distM;
    if (facingDot < 0.16) return null;

    // Wall & closed-door occlusion check so CSS iframe NEVER bleeds through walls/closed rooms!
    const invS = 1 / this.s;
    const cam2X = camPos.x * invS;
    const cam2Y = camPos.z * invS;
    // Step slightly in front of board plane along its normal so mounting wall behind board doesn't self-occlude
    const b2X = (this.tmpBoardCenter.x + this.tmpBoardNormal.x * 0.45) * invS;
    const b2Y = (this.tmpBoardCenter.z + this.tmpBoardNormal.z * 0.45) * invS;
    if (hasWallOrClosedDoorBetween(map, cam2X, cam2Y, b2X, b2Y, entry.level)) {
      return null;
    }

    const hw = entry.widthM * 0.5;
    const hh = entry.heightM * 0.5;
    const c = this.tmpBoardCorners;
    c[0].set(-hw, hh, 0).applyMatrix4(entry.mesh.matrixWorld); // TL
    c[1].set(hw, hh, 0).applyMatrix4(entry.mesh.matrixWorld); // TR
    c[2].set(hw, -hh, 0).applyMatrix4(entry.mesh.matrixWorld); // BR
    c[3].set(-hw, -hh, 0).applyMatrix4(entry.mesh.matrixWorld); // BL

    // Verify all 4 corners lie cleanly in front of the camera near plane to prevent projective blow-up
    this.camera.getWorldDirection(this.tmpCamFwd);
    for (let i = 0; i < 4; i++) {
      const dx = c[i].x - camPos.x;
      const dy = c[i].y - camPos.y;
      const dz = c[i].z - camPos.z;
      if (dx * this.tmpCamFwd.x + dy * this.tmpCamFwd.y + dz * this.tmpCamFwd.z < 0.35) {
        return null;
      }
      c[i].project(this.camera);
      if (c[i].z < -1 || c[i].z > 1) return null;
    }

    const vw = this.lastWidth;
    const vh = this.lastHeight;
    const sx = (nx: number) => (nx * 0.5 + 0.5) * vw;
    const sy = (ny: number) => (-ny * 0.5 + 0.5) * vh;

    const tl = { x: sx(c[0].x), y: sy(c[0].y) };
    const tr = { x: sx(c[1].x), y: sy(c[1].y) };
    const br = { x: sx(c[2].x), y: sy(c[2].y) };
    const bl = { x: sx(c[3].x), y: sy(c[3].y) };

    // Quick viewport overlap test
    const minX = Math.min(tl.x, tr.x, br.x, bl.x);
    const maxX = Math.max(tl.x, tr.x, br.x, bl.x);
    const minY = Math.min(tl.y, tr.y, br.y, bl.y);
    const maxY = Math.max(tl.y, tr.y, br.y, bl.y);
    if (maxX < 0 || minX > vw || maxY < 0 || minY > vh) return null;
    if (maxX - minX > vw * 2.4 || maxY - minY > vh * 2.4) return null;

    const transform = computeQuadCssMatrix3d(srcW, srcH, tl, tr, br, bl);
    if (!transform) return null;
    return { transform, distanceM: distM };
  }

  private applyCoverUv(geo: THREE.PlaneGeometry, imgAspect: number, boxAspect: number) {
    if (!Number.isFinite(imgAspect) || !Number.isFinite(boxAspect) || imgAspect <= 0 || boxAspect <= 0) return;
    let u0 = 0;
    let u1 = 1;
    let v0 = 0;
    let v1 = 1;
    if (imgAspect > boxAspect * 1.005) {
      const keep = boxAspect / imgAspect;
      u0 = (1 - keep) * 0.5;
      u1 = 1 - u0;
    } else if (imgAspect < boxAspect * 0.995) {
      const keep = imgAspect / boxAspect;
      v0 = (1 - keep) * 0.5;
      v1 = 1 - v0;
    }
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    // Standard PlaneGeometry(w, h, 1, 1) vertex order: TL(0,1), TR(1,1), BL(0,0), BR(1,0)
    uv.setXY(0, u0, v1);
    uv.setXY(1, u1, v1);
    uv.setXY(2, u0, v0);
    uv.setXY(3, u1, v0);
    uv.needsUpdate = true;
  }

  private getPhotoFramePlaceholderTexture(): THREE.CanvasTexture {
    if (this.photoFramePlaceholderTex) return this.photoFramePlaceholderTex;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 384;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Soft gallery landscape illustration (warm sky, sun, layered hills)
      const sky = ctx.createLinearGradient(0, 0, 0, 260);
      sky.addColorStop(0, '#D7E3EC');
      sky.addColorStop(0.65, '#ECE5D6');
      sky.addColorStop(1, '#F3DEC3');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 512, 384);

      // Sun
      ctx.fillStyle = '#EBB866';
      ctx.beginPath();
      ctx.arc(366, 118, 38, 0, Math.PI * 2);
      ctx.fill();

      // Distant mountains
      ctx.fillStyle = '#9BAEB8';
      ctx.beginPath();
      ctx.moveTo(0, 255);
      ctx.lineTo(118, 165);
      ctx.lineTo(222, 232);
      ctx.lineTo(318, 180);
      ctx.lineTo(432, 238);
      ctx.lineTo(512, 205);
      ctx.lineTo(512, 384);
      ctx.lineTo(0, 384);
      ctx.closePath();
      ctx.fill();

      // Midground rolling hills
      ctx.fillStyle = '#6D8C7A';
      ctx.beginPath();
      ctx.moveTo(0, 275);
      ctx.quadraticCurveTo(145, 224, 285, 278);
      ctx.quadraticCurveTo(400, 315, 512, 258);
      ctx.lineTo(512, 384);
      ctx.lineTo(0, 384);
      ctx.closePath();
      ctx.fill();

      // Foreground warm hill
      ctx.fillStyle = '#4B6B5A';
      ctx.beginPath();
      ctx.moveTo(0, 326);
      ctx.quadraticCurveTo(210, 286, 512, 336);
      ctx.lineTo(512, 384);
      ctx.lineTo(0, 384);
      ctx.closePath();
      ctx.fill();

      // Subtle dashed inner hint frame
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.strokeRect(22, 22, 468, 340);
      ctx.setLineDash([]);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    tex.userData.shared = true;
    tex.needsUpdate = true;
    this.photoFramePlaceholderTex = tex;
    return tex;
  }

  private getPhotoFrameTexture(safeUrl: string | undefined): {
    tex: THREE.CanvasTexture;
    loaded: boolean;
    failed: boolean;
    aspect: number;
    listeners: Set<() => void>;
  } {
    if (!safeUrl) {
      return {
        tex: this.getPhotoFramePlaceholderTexture(),
        loaded: true,
        failed: false,
        aspect: 4 / 3,
        listeners: new Set(),
      };
    }
    const existing = this.photoFrameTexCache.get(safeUrl);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#EAE4D8';
      ctx.fillRect(0, 0, 256, 192);
      ctx.fillStyle = '#9C9282';
      ctx.font = '600 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Loading photo...', 128, 96);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    tex.userData.shared = true;
    tex.needsUpdate = true;

    const entry = {
      tex,
      loaded: false,
      failed: false,
      aspect: 4 / 3,
      listeners: new Set<() => void>(),
    };
    this.photoFrameTexCache.set(safeUrl, entry);

    const img = new Image();
    if (/^https?:/i.test(safeUrl)) {
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
    }
    img.onload = () => {
      if (this.disposed) return;
      const natW = Math.max(1, img.naturalWidth || img.width);
      const natH = Math.max(1, img.naturalHeight || img.height);
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const tw = Math.max(16, Math.round(natW * scale));
      const th = Math.max(16, Math.round(natH * scale));
      canvas.width = tw;
      canvas.height = th;
      const c2 = canvas.getContext('2d');
      if (c2) {
        c2.fillStyle = '#F6F3EC';
        c2.fillRect(0, 0, tw, th);
        c2.imageSmoothingEnabled = true;
        c2.imageSmoothingQuality = 'high';
        c2.drawImage(img, 0, 0, tw, th);
      }
      entry.aspect = natW / natH;
      entry.loaded = true;
      entry.failed = false;
      tex.needsUpdate = true;
      for (const fn of entry.listeners) {
        try {
          fn();
        } catch {
          // ignore callback errors on already-removed preview geometries
        }
      }
      entry.listeners.clear();
    };
    img.onerror = () => {
      if (this.disposed) return;
      entry.loaded = true;
      entry.failed = true;
      const c2 = canvas.getContext('2d');
      if (c2) {
        canvas.width = 384;
        canvas.height = 288;
        c2.fillStyle = '#EDE6DC';
        c2.fillRect(0, 0, 384, 288);
        c2.strokeStyle = '#C4B7A6';
        c2.lineWidth = 4;
        c2.strokeRect(18, 18, 348, 252);
        c2.fillStyle = '#6E6254';
        c2.font = 'bold 20px sans-serif';
        c2.textAlign = 'center';
        c2.textBaseline = 'middle';
        c2.fillText('Image unavailable', 192, 132);
        c2.font = '14px sans-serif';
        c2.fillStyle = '#8C7E6E';
        c2.fillText('Upload photo file directly', 192, 162);
      }
      tex.needsUpdate = true;
      entry.listeners.clear();
    };
    img.src = safeUrl;

    return entry;
  }

  private isCachedTexture(tex: THREE.Texture): boolean {
    if (tex.userData?.shared) return true;
    if (this.photoFramePlaceholderTex && this.photoFramePlaceholderTex === tex) return true;
    for (const v of this.photoFrameTexCache.values()) if (v.tex === tex) return true;
    for (const v of this.textureCache.values()) if (v === tex) return true;
    for (const v of this.labelTexCache.values()) if (v === tex) return true;
    for (const v of this.canonicalTexCache.values()) if (v === tex) return true;
    for (const s of this.pbrCache.values()) {
      if (s.map === tex || s.bumpMap === tex || s.normalMap === tex || s.roughnessMap === tex) {
        return true;
      }
    }
    for (const s of this.scaledBrickPbrCache.values()) {
      if (s.map === tex || s.bumpMap === tex || s.normalMap === tex || s.roughnessMap === tex) {
        return true;
      }
    }
    return false;
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.clearGroup(this.mapGroup);
    this.clearGroup(this.upperFloorGroup);
    this.clearGroup(this.rooftopGroup);
    this.wallFaceRecords.clear();
    this.clearGroup(this.cloudGroup);
    this.clearGroup(this.horizonHillsGroup);
    this.clearGroup(this.fpCeilingGroup);
    this.clearGroup(this.indoorFxGroup);
    this.roofMaterials.length = 0;
    this.clearGroup(this.dimBracketGroup);
    this.clearGroup(this.zoneHighlightGroup);
    this.clearGroup(this.gridGroup);
    this.clearGroup(this.previewGroup);
    this.clearGroup(this.selectionGroup);
    this.clearGroup(this.cornerHandlesGroup);
    this.clearGroup(this.beaconGroup);
    for (const rig of this.avatarRigs.values()) this.disposeAvatarRig(rig);
    this.avatarRigs.clear();
    for (const r of this.reactionSprites.values()) (r.sprite.material as THREE.Material).dispose();
    this.reactionSprites.clear();
    for (const t of this.textureCache.values()) t.dispose();
    this.textureCache.clear();
    for (const entry of this.photoFrameTexCache.values()) {
      entry.listeners.clear();
      entry.tex.dispose();
    }
    this.photoFrameTexCache.clear();
    if (this.photoFramePlaceholderTex) {
      this.photoFramePlaceholderTex.dispose();
      this.photoFramePlaceholderTex = null;
    }
    for (const s of this.pbrCache.values()) {
      s.map.dispose();
      s.bumpMap?.dispose();
      s.normalMap?.dispose();
      s.roughnessMap?.dispose();
    }
    this.pbrCache.clear();
    for (const s of this.scaledBrickPbrCache.values()) {
      s.map.dispose();
      s.bumpMap?.dispose();
      s.normalMap?.dispose();
      s.roughnessMap?.dispose();
    }
    this.scaledBrickPbrCache.clear();
    for (const ct of this.canonicalTexCache.values()) ct.dispose();
    this.canonicalTexCache.clear();
    for (const t of this.labelTexCache.values()) t.dispose();
    this.labelTexCache.clear();
    for (const m of this.sharedMaterialPool.values()) m.dispose();
    this.sharedMaterialPool.clear();
    for (const lm of this.ecoLambertCache.values()) lm.dispose();
    this.ecoLambertCache.clear();
    this.sharedMaterialSet.clear();
    if (this.pathLine) {
      this.pathLine.geometry.dispose();
      this.pathLine = null;
      this.pathLinePosAttr = null;
    }
    this.pathLineMat.dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.smokeMesh.geometry.dispose();
    (this.smokeMesh.material as THREE.Material).dispose();
    this.envRT?.dispose();
    this.clearBoardScreens();
    this.idleCinemaTex?.dispose();
    this.idleCinemaTex = null;
    this.skyBaker?.dispose();
    this.skyBaker = null;
    this.timewarpFg.dispose();
    this.skyDomeMesh.geometry.dispose();
    (this.skyDomeMesh.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function extractBorderHex(rgba: string, fallback: string): string {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(rgba);
  if (!m) return rgba.startsWith('#') ? rgba : fallback;
  const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
  return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
}

function normalizeAngleDelta(delta: number): number {
  let d = (delta + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return false;
  return r * 0.299 + g * 0.587 + b * 0.114 > 175;
}
