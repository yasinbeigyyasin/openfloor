import { describe, expect, it } from 'vitest';
import { studioMap } from '../../maps/studioMap';
import { gardenMap } from '../../maps/gardenMap';
import {
  computeAcousticLink,
  DEFAULT_FREE_STAGE_HEIGHT_M,
  DEFAULT_PILLAR_BRICK_COLOR,
  DEFAULT_PILLAR_HEIGHT_M,
  elevationToStoryLevel,
  findSupportingLowerWallTopY,
  findZoneAt,
  getBalconyOpenSide,
  getBalconyParapetHeightM,
  getBalconyWorldBaseY,
  getDaisHeightM,
  getDominantWallHeightM,
  getFloorElevation,
  getFloorSlabBaseElevation,
  getPillarHeightM,
  getStairTopElevOffsetForStory,
  getStoryBaseY,
  getStoryBuildPlaneY,
  getStoryFloorElevOffset,
  getWallBaseElevation,
  getWallMountBaseElevation,
  getWallWorldBaseY,
  hasStackedUpperWall,
  isDoorClosed,
  isOutdoorGroundSurface,
  isPointWalkable,
  LEVEL_HEIGHT_M,
  raycastWalls,
  resolveCollisions,
  STAIR_FLIGHT_RISE_M,
  STONE_DAIS_HEIGHT_M,
} from '../geometry';
import { NavGrid } from '../pathfinding';
import { FloorRenderer } from '../canvasRenderer';
import { SpatialAudioEngine } from '../spatialAudio';
import { DemoAudioController } from '../demoAudio';
import {
  applyCustomMapPatch,
  buildMapFileName,
  cloneMap,
  createScratchMap,
  getMap,
  MAP_LIST,
  parseMapFile,
  serializeMapFile,
  toCustomMapPatch,
} from '../../maps';
import {
  applyWallPlaster,
  BRICK_FACE_COLORS,
  buildAutoSeatsForFurniture,
  buildRoomElements,
  captureRoomResizeSnapshot,
  computeResizedRect,
  computeResizedRoomFromSnapshot,
  computeWallCornerJoins,
  computeWallMountedBoardItem,
  describeHitTarget,
  DOOR_COLORS,
  findAdjacentRaisedFloorElev,
  findBalconyPillarSpanAt,
  findDoorFlankingWallLintel,
  FLOOR_ELEV_PRESETS,
  FLOOR_PRESETS,
  FURNITURE_CATALOG,
  getDoorHeaderBottomM,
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
  isWallPlasterable,
  isWallWindowTarget,
  WALL_PRESETS,
  hasUpperLevelStructureAt,
  hasUpperLevelSurfaceAt,
  mergeRoomWalls,
  pickWallFace2D,
  RADIATOR_COLORS,
  removeWallPlaster,
  resizeWindowWallWidth,
  resolvePlasterBandV,
  setAllWallsBaseElevation,
  setSchoolBuildingElevation,
  resolveResizableBounds,
  STONE_COLORS,
  snapCoord,
  snapOpeningToWall,
  snapPointToPillarEdges,
  snapPointToWallLines,
  snapStairChain,
  snapToWallAnchor,
  snapToWallEndpoint,
  snapWallMountToWall,
  splitWallsForDoorway,
  splitWallsForWindow,
  WALL_COLORS,
  WALL_HEIGHT_PRESETS,
  WHITEBOARD_COLORS,
  WINDOW_FRAME_COLORS,
} from '../builderCatalog';
import { RoomManager, sanitizeRoomId } from '../../../server/rooms';
import type { WebSocket } from 'ws';

describe('Spatial acoustics & wall occlusion', () => {
  it('applies strong low-pass muffling and attenuation behind the central solid acoustic wall', () => {
    // Wall sits at x = 816, y = 512..796
    const muffled = computeAcousticLink({
      map: studioMap,
      listenerX: 930,
      listenerY: 660,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 706,
      sourceY: 660,
      sourceZoneId: null,
      maxDistance: 500,
      wallOcclusionEnabled: true,
      headTracked: false,
    });

    const clear = computeAcousticLink({
      map: studioMap,
      listenerX: 930,
      listenerY: 470,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 706,
      sourceY: 470,
      sourceZoneId: null,
      maxDistance: 500,
      wallOcclusionEnabled: true,
      headTracked: false,
    });

    expect(muffled.audible).toBe(true);
    expect(muffled.relation).toBe('open_muffled');
    expect(muffled.occludedCount).toBe(1);
    expect(muffled.filterHz).toBeLessThanOrEqual(600);
    expect(muffled.gain).toBeLessThan(clear.gain * 0.5);

    expect(clear.relation).toBe('open_clear');
    expect(clear.occludedCount).toBe(0);
    expect(clear.filterHz).toBe(20000);
  });

  it('completely isolates private meeting rooms from the open floor', () => {
    const insideZone = findZoneAt(studioMap, 340, 340);
    expect(insideZone?.id).toBe('cypress-room');

    const outsideToInside = computeAcousticLink({
      map: studioMap,
      listenerX: 480,
      listenerY: 490,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 340,
      sourceY: 340,
      sourceZoneId: 'cypress-room',
      maxDistance: 600,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(outsideToInside.audible).toBe(false);
    expect(outsideToInside.gain).toBe(0);
    expect(outsideToInside.relation).toBe('isolated_private');

    const sameRoom = computeAcousticLink({
      map: studioMap,
      listenerX: 210,
      listenerY: 160,
      listenerFacing: 0,
      listenerZoneId: 'cypress-room',
      sourceX: 420,
      sourceY: 340,
      sourceZoneId: 'cypress-room',
      maxDistance: 200, // Even with tiny open-floor radius, same room stays crisp
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(sameRoom.audible).toBe(true);
    expect(sameRoom.relation).toBe('same_private');
    expect(sameRoom.gain).toBeGreaterThan(0.75);
  });

  it('broadcasts from the Town Hall stage across the entire open floor with reverb', () => {
    const stageZone = findZoneAt(studioMap, 1820, 1080);
    expect(stageZone?.kind).toBe('stage');

    const link = computeAcousticLink({
      map: studioMap,
      listenerX: 220,
      listenerY: 660,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 1820,
      sourceY: 1080,
      sourceZoneId: 'townhall-stage',
      maxDistance: 350,
      wallOcclusionEnabled: true,
      headTracked: false,
    });

    expect(link.audible).toBe(true);
    expect(link.relation).toBe('stage_broadcast');
    expect(link.stageReverb).toBe(true);
    expect(link.gain).toBeGreaterThan(0.5);
  });

  it('drops gain cleanly to zero at or beyond maxDistance', () => {
    const far = computeAcousticLink({
      map: studioMap,
      listenerX: 900,
      listenerY: 500,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 1450,
      sourceY: 500,
      sourceZoneId: null,
      maxDistance: 460,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(far.audible).toBe(false);
    expect(far.gain).toBe(0);
    expect(far.relation).toBe('out_of_range');
  });

  it('computes intuitive left/right pan hints for screen-aligned and head-tracked modes', () => {
    const leftScreen = computeAcousticLink({
      map: studioMap,
      listenerX: 1000,
      listenerY: 500,
      listenerFacing: Math.PI / 2, // facing south
      listenerZoneId: null,
      sourceX: 850,
      sourceY: 500,
      sourceZoneId: null,
      maxDistance: 500,
      wallOcclusionEnabled: false,
      headTracked: false,
    });
    expect(leftScreen.panHint).toBeLessThan(-0.5);

    // Facing south (down), a source to the west (x < listenerX) is to the listener's RIGHT ear!
    const rightHeadTracked = computeAcousticLink({
      map: studioMap,
      listenerX: 1000,
      listenerY: 500,
      listenerFacing: Math.PI / 2,
      listenerZoneId: null,
      sourceX: 850,
      sourceY: 500,
      sourceZoneId: null,
      maxDistance: 500,
      wallOcclusionEnabled: false,
      headTracked: true,
    });
    expect(rightHeadTracked.panHint).toBeGreaterThan(0.5);
  });
});

describe('Map geometry, spawns, collisions & A* pathfinding', () => {
  it('ensures default spawns are walkable on both maps', () => {
    expect(isPointWalkable(studioMap, studioMap.defaultSpawn.x, studioMap.defaultSpawn.y)).toBe(true);
    expect(isPointWalkable(gardenMap, gardenMap.defaultSpawn.x, gardenMap.defaultSpawn.y)).toBe(true);
  });

  it('prevents walking straight through a solid wall', () => {
    // Attempt to place avatar right inside central acoustic wall (x = 816, thickness = 20)
    const pushed = resolveCollisions(studioMap, 818, 650, 20);
    expect(Math.abs(pushed.x - 816)).toBeGreaterThanOrEqual(29.5);
  });

  it('routes A* click-to-walk cleanly through the Cypress Boardroom door without crossing walls', () => {
    const nav = new NavGrid(studioMap);
    const start = { x: 960, y: 540 };
    const goal = { x: 320, y: 390 }; // inside Cypress room
    const path = nav.findPath(start.x, start.y, goal.x, goal.y);

    expect(path.length).toBeGreaterThan(1);
    let prev = start;
    for (const wp of path) {
      const hits = raycastWalls(studioMap.walls, prev.x, prev.y, wp.x, wp.y);
      expect(hits.length).toBe(0);
      prev = wp;
    }
  });
});

describe('Server RoomManager', () => {
  function mockSocket() {
    const sent: unknown[] = [];
    const ws = {
      readyState: 1,
      send(data: string) {
        sent.push(JSON.parse(data));
      },
    } as unknown as WebSocket;
    return { ws, sent };
  }

  it('sanitizes Persian and Latin room slugs safely', () => {
    expect(sanitizeRoomId('  My Team Room!  ')).toBe('my-team-room');
    expect(sanitizeRoomId('اتاق تیم ۱')).toBe('اتاق-تیم-۱');
    expect(sanitizeRoomId('$$$')).toBe('main-studio');
  });

  it('routes nearby, zone, and global chat scopes accurately', () => {
    const mgr = new RoomManager();
    const a = mockSocket();
    const b = mockSocket();
    const c = mockSocket();

    mgr.handleMessage(a.ws, JSON.stringify({
      type: 'join', roomId: 'alpha', mapId: 'studio', name: 'Ali', color: '#D97757', emoji: '', x: 200, y: 200, micOn: true, camOn: false,
    }));
    mgr.handleMessage(b.ws, JSON.stringify({
      type: 'join', roomId: 'alpha', mapId: 'studio', name: 'Sara', color: '#4A7C59', emoji: '', x: 300, y: 200, micOn: true, camOn: false,
    }));
    mgr.handleMessage(c.ws, JSON.stringify({
      type: 'join', roomId: 'alpha', mapId: 'studio', name: 'Reza', color: '#3B6E8C', emoji: '', x: 1500, y: 900, micOn: false, camOn: false,
    }));

    a.sent.length = 0;
    b.sent.length = 0;
    c.sent.length = 0;

    // Nearby chat from Ali (200,200) -> reaches Ali & Sara (100px away), NOT Reza (>1400px away)
    mgr.handleMessage(a.ws, JSON.stringify({ type: 'chat', text: 'سلام نزدیک‌ها', scope: 'nearby' }));
    expect(a.sent.some((m) => (m as { type: string }).type === 'chat')).toBe(true);
    expect(b.sent.some((m) => (m as { type: string }).type === 'chat')).toBe(true);
    expect(c.sent.some((m) => (m as { type: string }).type === 'chat')).toBe(false);

    // Disconnect cleanup
    mgr.handleDisconnect(a.ws);
    mgr.handleDisconnect(b.ws);
    mgr.handleDisconnect(c.ws);
    expect(mgr.getStats()).toEqual({ rooms: 0, peers: 0 });
  });
});

describe('Strict Canvas2D renderer & Web Audio runtime invariants', () => {
  function makeStrictCtx() {
    const checkNum = (name: string, ...vals: number[]) => {
      for (const v of vals) {
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          throw new Error(`Invalid number in ${name}: ${v}`);
        }
      }
    };
    return {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      lineDashOffset: 0,
      globalAlpha: 1,
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      font: '12px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      direction: 'ltr',
      save() {},
      restore() {},
      setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
        checkNum('setTransform', a, b, c, d, e, f);
      },
      translate(x: number, y: number) {
        checkNum('translate', x, y);
      },
      scale(x: number, y: number) {
        checkNum('scale', x, y);
      },
      rotate(a: number) {
        checkNum('rotate', a);
      },
      beginPath() {},
      closePath() {},
      clip() {},
      fill() {},
      stroke() {},
      fillRect(x: number, y: number, w: number, h: number) {
        checkNum('fillRect', x, y, w, h);
      },
      strokeRect(x: number, y: number, w: number, h: number) {
        checkNum('strokeRect', x, y, w, h);
      },
      rect(x: number, y: number, w: number, h: number) {
        checkNum('rect', x, y, w, h);
      },
      moveTo(x: number, y: number) {
        checkNum('moveTo', x, y);
      },
      lineTo(x: number, y: number) {
        checkNum('lineTo', x, y);
      },
      quadraticCurveTo(a: number, b: number, c: number, d: number) {
        checkNum('quadraticCurveTo', a, b, c, d);
      },
      arc(x: number, y: number, r: number, sa: number, ea: number) {
        checkNum('arc', x, y, r, sa, ea);
        if (r < 0) throw new Error(`Negative arc radius: ${r}`);
      },
      ellipse(x: number, y: number, rx: number, ry: number, rot: number, sa: number, ea: number) {
        checkNum('ellipse', x, y, rx, ry, rot, sa, ea);
        if (rx < 0 || ry < 0) throw new Error(`Negative ellipse radius: ${rx}, ${ry}`);
      },
      setLineDash(arr: number[]) {
        arr.forEach((v) => checkNum('setLineDash', v));
      },
      measureText(s: string) {
        return { width: String(s).length * 7 };
      },
      fillText(_s: string, x: number, y: number) {
        checkNum('fillText', x, y);
      },
      drawImage(_img: unknown, x: number, y: number, w: number, h: number) {
        checkNum('drawImage', x, y, w, h);
      },
      createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
        checkNum('createLinearGradient', x0, y0, x1, y1);
        return {
          addColorStop(o: number) {
            if (o < 0 || o > 1) throw new Error(`Invalid gradient stop: ${o}`);
          },
        };
      },
      createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
        checkNum('createRadialGradient', x0, y0, r0, x1, y1, r1);
        if (r0 < 0 || r1 < 0) throw new Error(`Negative radial gradient radius: ${r0}, ${r1}`);
        return {
          addColorStop(o: number) {
            if (o < 0 || o > 1) throw new Error(`Invalid gradient stop: ${o}`);
          },
        };
      },
    } as unknown as CanvasRenderingContext2D;
  }

  it('renders both maps in FA and EN with zero negative radii, NaN, or invalid Canvas2D calls', () => {
    const prevDoc = (globalThis as Record<string, unknown>).document;
    (globalThis as Record<string, unknown>).document = {
      createElement(tag: string) {
        if (tag === 'canvas') {
          return { width: 0, height: 0, getContext: () => makeStrictCtx() };
        }
        return {};
      },
    };

    try {
      const renderer = new FloorRenderer();
      const ctx = makeStrictCtx();

      for (const map of MAP_LIST) {
        for (const locale of ['fa', 'en'] as const) {
          const self = {
            id: 'self',
            name: 'یاسین',
            color: '#D97757',
            emoji: '🎧',
            x: map.defaultSpawn.x,
            y: map.defaultSpawn.y,
            renderX: map.defaultSpawn.x,
            renderY: map.defaultSpawn.y,
            facing: 1.5,
            renderFacing: 1.5,
            zoneId: map.zones[0]?.id ?? null,
            status: 'available' as const,
            micOn: false,
            camOn: false,
            screenOn: false,
            speaking: true,
            handRaised: true,
            sittingSeatId: null,
            audioLevel: 0.4,
            videoEl: null,
          };

          const remotePeer = {
            id: 'peer-1',
            name: 'سارا',
            color: '#4A7C59',
            emoji: '',
            x: 706,
            y: 660,
            renderX: 706,
            renderY: 660,
            facing: 0,
            renderFacing: 0,
            zoneId: null,
            status: 'busy' as const,
            micOn: true,
            camOn: false,
            screenOn: false,
            speaking: true,
            handRaised: false,
            sittingSeatId: map.seats[0]?.id ?? null,
            audioLevel: 0.6,
            videoEl: null,
            link: computeAcousticLink({
              map,
              listenerX: 930,
              listenerY: 660,
              listenerFacing: 0,
              listenerZoneId: null,
              sourceX: 706,
              sourceY: 660,
              sourceZoneId: null,
              maxDistance: 520,
              wallOcclusionEnabled: true,
              headTracked: false,
            }),
          };

          const demoSources = map.demoSources.map((def) => ({
            def,
            speaking: true,
            audioLevel: 0.5,
            link: computeAcousticLink({
              map,
              listenerX: 930,
              listenerY: 660,
              listenerFacing: 0,
              listenerZoneId: null,
              sourceX: def.x,
              sourceY: def.y,
              sourceZoneId: def.zoneId,
              maxDistance: 600,
              wallOcclusionEnabled: true,
              headTracked: false,
            }),
          }));

          expect(() =>
            renderer.render(ctx, 1280, 720, 2, {
              map,
              locale,
              timeSec: 2.5,
              camera: { x: self.x, y: self.y, zoom: 0.94 },
              self,
              peers: [remotePeer],
              demoEnabled: true,
              demoSources,
              path: [{ x: self.x + 80, y: self.y + 40 }],
              clickRipple: { x: self.x + 80, y: self.y + 40, startedAt: performance.now() - 100 },
              reactions: [
                { id: 'r1', peerId: 'self', emoji: '👋', x: self.x, y: self.y, timestamp: Date.now() - 250 },
              ],
              nearestSeat: map.seats[0],
              hearingRadius: 460,
              showHearingRing: true,
              showAcousticRays: true,
              hoveredPeerId: 'peer-1',
            }),
          ).not.toThrow();
        }
      }
    } finally {
      (globalThis as Record<string, unknown>).document = prevDoc;
    }
  });

  it('runs SpatialAudioEngine and every DemoAudioController beacon with valid AudioParams', async () => {
    const makeParam = (name: string, init = 0) => {
      const check = (op: string, v: number, t?: number) => {
        if (!Number.isFinite(v)) throw new Error(`${name}.${op} bad value: ${v}`);
        if (t !== undefined && (!Number.isFinite(t) || t < 0)) throw new Error(`${name}.${op} bad time: ${t}`);
        if (op === 'exponentialRampToValueAtTime' && v <= 0) throw new Error(`${name}.expRamp <= 0: ${v}`);
      };
      return {
        value: init,
        setValueAtTime: (v: number, t: number) => check('setValueAtTime', v, t),
        linearRampToValueAtTime: (v: number, t: number) => check('linearRampToValueAtTime', v, t),
        exponentialRampToValueAtTime: (v: number, t: number) => check('exponentialRampToValueAtTime', v, t),
        setTargetAtTime: (v: number, t: number, tc: number) => {
          check('setTargetAtTime', v, t);
          if (!Number.isFinite(tc) || tc < 0) throw new Error(`${name} bad tc: ${tc}`);
        },
      };
    };

    class MockAudioContext {
      state: AudioContextState = 'running';
      sampleRate = 48000;
      currentTime = 1.0;
      destination = { connect() {}, disconnect() {} };
      listener = {
        positionX: makeParam('l.px'),
        positionY: makeParam('l.py'),
        positionZ: makeParam('l.pz'),
        forwardX: makeParam('l.fx'),
        forwardY: makeParam('l.fy'),
        forwardZ: makeParam('l.fz', -1),
        upX: makeParam('l.ux'),
        upY: makeParam('l.uy', 1),
        upZ: makeParam('l.uz'),
      };
      async resume() {
        this.state = 'running';
      }
      async close() {
        this.state = 'closed';
      }
      createGain() {
        return { gain: makeParam('gain', 1), connect() {}, disconnect() {} };
      }
      createDynamicsCompressor() {
        return {
          threshold: makeParam('c.th'),
          knee: makeParam('c.kn'),
          ratio: makeParam('c.ra'),
          attack: makeParam('c.at'),
          release: makeParam('c.re'),
          connect() {},
          disconnect() {},
        };
      }
      createBiquadFilter() {
        return {
          type: 'lowpass',
          frequency: makeParam('f.hz', 350),
          Q: makeParam('f.q', 1),
          gain: makeParam('f.gain', 0),
          connect() {},
          disconnect() {},
        };
      }
      createPanner() {
        return {
          panningModel: 'equalpower',
          distanceModel: 'inverse',
          refDistance: 1,
          maxDistance: 10000,
          rolloffFactor: 1,
          coneInnerAngle: 360,
          coneOuterAngle: 360,
          positionX: makeParam('p.px'),
          positionY: makeParam('p.py'),
          positionZ: makeParam('p.pz'),
          connect() {},
          disconnect() {},
        };
      }
      createAnalyser() {
        return {
          fftSize: 256,
          smoothingTimeConstant: 0.8,
          getFloatTimeDomainData(arr: Float32Array) {
            arr.fill(0.05);
          },
          getByteTimeDomainData(arr: Uint8Array) {
            arr.fill(134);
          },
          connect() {},
          disconnect() {},
        };
      }
      createConvolver() {
        return { buffer: null, connect() {}, disconnect() {} };
      }
      createBuffer(ch: number, len: number) {
        const bufs = Array.from({ length: ch }, () => new Float32Array(len));
        return { getChannelData: (i: number) => bufs[i] };
      }
      createBufferSource() {
        return { buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {} };
      }
      createOscillator() {
        return { type: 'sine', frequency: makeParam('o.hz', 440), detune: makeParam('o.dt', 0), connect() {}, disconnect() {}, start() {}, stop() {} };
      }
    }

    const scheduled: Array<() => void> = [];
    const prevWin = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      AudioContext: MockAudioContext,
      setInterval: (fn: () => void) => {
        scheduled.push(fn);
        return scheduled.length;
      },
      clearInterval: () => {},
      setTimeout: (fn: () => void) => {
        scheduled.push(fn);
        return scheduled.length;
      },
      clearTimeout: () => {},
    };

    try {
      const engine = new SpatialAudioEngine();
      expect(await engine.resume()).toBe(true);
      const demo = new DemoAudioController(engine);

      for (const map of MAP_LIST) {
        scheduled.length = 0;
        demo.start(map.demoSources);
        // Trigger first tick of each phrase/crackle/chord scheduler without recursing forever
        const initialCallbacks = scheduled.splice(0, scheduled.length);
        for (const cb of initialCallbacks) cb();

        engine.updateListener(map.defaultSpawn.x, map.defaultSpawn.y, 0.5, false);
        engine.updateListener(map.defaultSpawn.x, map.defaultSpawn.y, 0.5, true);

        for (const ds of map.demoSources) {
          const link = computeAcousticLink({
            map,
            listenerX: map.defaultSpawn.x,
            listenerY: map.defaultSpawn.y,
            listenerFacing: 0,
            listenerZoneId: null,
            sourceX: ds.x,
            sourceY: ds.y,
            sourceZoneId: ds.zoneId,
            maxDistance: 560,
            wallOcclusionEnabled: true,
            headTracked: false,
          });
          demo.updateSpatial(ds.id, link);
          expect(demo.getLevel(ds.id)).toBeGreaterThanOrEqual(0);
        }
        demo.stop();
      }

      engine.playUiCue('enter_private');
      engine.playUiCue('leave_private');
      engine.playUiCue('enter_stage');
      engine.playUiCue('wave');
      engine.dispose();
    } finally {
      (globalThis as Record<string, unknown>).window = prevWin;
    }
  });
});

describe('3D World Builder, custom map patches & multiplayer sync', () => {
  it('registers classroom & blank templates, keeps all preset spawns walkable, and reaches all seats & demos', () => {
    expect(MAP_LIST.map((m) => m.id)).toEqual(['classroom', 'studio', 'garden', 'blank']);
    for (const m of MAP_LIST) {
      expect(isPointWalkable(m, m.defaultSpawn.x, m.defaultSpawn.y)).toBe(true);
      const grid = new NavGrid(m);
      for (const ds of m.demoSources) {
        const path = grid.findPath(m.defaultSpawn.x, m.defaultSpawn.y, ds.x, ds.y);
        expect(path.length).toBeGreaterThan(0);
      }
      for (const s of m.seats) {
        const path = grid.findPath(m.defaultSpawn.x, m.defaultSpawn.y, s.x, s.y);
        expect(path.length).toBeGreaterThan(0);
      }
    }
  });

  it('models exact 5m x 3m classroom dimensions, acoustics (raised east teacher step, glass window & corridor muffling, yard privacy) and auto-paired desk seats', () => {
    const cls = getMap('classroom');
    const ppm = cls.pxPerMeter ?? 44;
    expect(ppm).toBe(200);
    const mainFloor = cls.floors.find((f) => f.id === 'fl_class_main')!;
    expect(mainFloor.w / ppm).toBeCloseTo(5.0, 5);
    expect(mainFloor.h / ppm).toBeCloseTo(3.0, 5);
    const stepFloor = cls.floors.find((f) => f.id === 'fl_teacher_step')!;
    expect(stepFloor.w / ppm).toBeCloseTo(1.25, 5);
    expect(stepFloor.h / ppm).toBeCloseTo(3.0, 5);

    // Teacher on raised East step-up platform broadcasts to West-wall student (~4.6m away)
    const teacherLink = computeAcousticLink({
      map: cls,
      listenerX: 572,
      listenerY: 859,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 1446,
      sourceY: 656,
      sourceZoneId: 'zone_board',
      maxDistance: 3000,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(teacherLink.audible).toBe(true);
    expect(teacherLink.relation).toBe('stage_broadcast');
    expect(teacherLink.distanceMeters).toBeGreaterThan(4.0);
    expect(teacherLink.distanceMeters).toBeLessThan(5.0);

    // Standing by the teacher desk OR class door MUST clearly hear seated students across the 5x3m room!
    const studentFromTeacherDesk = computeAcousticLink({
      map: cls,
      listenerX: 1390,
      listenerY: 468,
      listenerFacing: Math.PI,
      listenerZoneId: 'zone_board',
      sourceX: 572,
      sourceY: 713,
      sourceZoneId: null,
      maxDistance: 3000,
      wallOcclusionEnabled: true,
      headTracked: true,
    });
    expect(studentFromTeacherDesk.audible).toBe(true);
    expect(studentFromTeacherDesk.relation).toBe('open_clear');
    expect(studentFromTeacherDesk.gain).toBeGreaterThan(0.62);
    expect(studentFromTeacherDesk.roomReverb).toBeGreaterThan(0.18);

    const studentFromDoorInside = computeAcousticLink({
      map: cls,
      listenerX: 1169,
      listenerY: 912,
      listenerFacing: -Math.PI / 2,
      listenerZoneId: null,
      sourceX: 714,
      sourceY: 421,
      sourceZoneId: null,
      maxDistance: 3000,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(studentFromDoorInside.audible).toBe(true);
    expect(studentFromDoorInside.relation).toBe('open_clear');
    expect(studentFromDoorInside.gain).toBeGreaterThan(0.68);

    // Standing just outside the OPEN class door diffracts student audio smoothly around the doorway!
    const studentFromOutsideOpenDoor = computeAcousticLink({
      map: cls,
      listenerX: 1169,
      listenerY: 1080,
      listenerFacing: -Math.PI / 2,
      listenerZoneId: null,
      sourceX: 714,
      sourceY: 421,
      sourceZoneId: null,
      maxDistance: 3000,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(studentFromOutsideOpenDoor.audible).toBe(true);
    expect(studentFromOutsideOpenDoor.diffracted).toBe(true);
    expect(studentFromOutsideOpenDoor.filterHz).toBeGreaterThan(2800);
    expect(studentFromOutsideOpenDoor.gain).toBeGreaterThan(0.42);
    expect(studentFromOutsideOpenDoor.virtualSourceX).toBeGreaterThan(714);

    // Teacher voice spills warmly down the open hallway, and is strongly muffled behind the solid East wall
    const teacherFromHall = computeAcousticLink({
      map: cls,
      listenerX: 680,
      listenerY: 1140,
      listenerFacing: -Math.PI / 2,
      listenerZoneId: null,
      sourceX: 1446,
      sourceY: 656,
      sourceZoneId: 'zone_board',
      maxDistance: 3000,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(teacherFromHall.relation).toBe('open_muffled');
    expect(teacherFromHall.diffracted).toBe(true);
    expect(teacherFromHall.filterHz).toBeLessThan(5500);

    const teacherFromEastYard = computeAcousticLink({
      map: cls,
      listenerX: 1680,
      listenerY: 656,
      listenerFacing: Math.PI,
      listenerZoneId: null,
      sourceX: 1446,
      sourceY: 656,
      sourceZoneId: 'zone_board',
      maxDistance: 3000,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(teacherFromEastYard.relation).toBe('open_muffled');
    expect(teacherFromEastYard.diffracted).toBe(false);
    expect(teacherFromEastYard.filterHz).toBeCloseTo(520, 0);

    // Voice coming through the north framed glass window is lightly muffled (1150 Hz)
    const winLink = computeAcousticLink({
      map: cls,
      listenerX: 700,
      listenerY: 420,
      listenerFacing: -Math.PI / 2,
      listenerZoneId: null,
      sourceX: 700,
      sourceY: 250,
      sourceZoneId: null,
      maxDistance: 1200,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(winLink.occludedCount).toBe(1);
    expect(winLink.filterHz).toBeCloseTo(1150, 0);

    // Voice from south hallway behind solid classroom wall is strongly muffled (520 Hz)
    const hallLink = computeAcousticLink({
      map: cls,
      listenerX: 760,
      listenerY: 860,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 760,
      sourceY: 1120,
      sourceZoneId: null,
      maxDistance: 1200,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(hallLink.occludedCount).toBe(1);
    expect(hallLink.filterHz).toBeCloseTo(520, 0);

    // Outdoor courtyard study nook is acoustically isolated from the open floor
    const yardLink = computeAcousticLink({
      map: cls,
      listenerX: 1420,
      listenerY: 420,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 1772,
      sourceY: 240,
      sourceZoneId: 'zone_yard_group',
      maxDistance: 1200,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(yardLink.audible).toBe(false);
    expect(yardLink.relation).toBe('isolated_private');

    // Auto-paired seats rotate accurately around school_desk center
    const seats = buildAutoSeatsForFurniture({
      id: 'd1',
      kind: 'school_desk',
      x: 500,
      y: 400,
      w: 128,
      h: 48,
      rotation: Math.PI / 2,
      solid: true,
    });
    expect(seats).toHaveLength(2);
    // Rotated +90 deg: seats move to west (-x) side of center (564, 424), facing east (0 rad)
    expect(seats[0].x).toBeLessThan(564);
    expect(seats[0].facing).toBeCloseTo(0, 4);

    // Preserves school furniture kinds, pxPerMeter & window wall ids across CustomMapPatch round-trip
    const patched = applyCustomMapPatch(toCustomMapPatch(cls));
    expect(patched.pxPerMeter).toBe(200);
    expect(patched.furniture.some((f) => f.kind === 'chalkboard')).toBe(true);
    expect(patched.furniture.some((f) => f.kind === 'single_desk')).toBe(true);
    expect(patched.furniture.some((f) => f.kind === 'teacher_desk')).toBe(true);
    expect(patched.furniture.some((f) => f.kind === 'basketball_hoop')).toBe(true);
    expect(patched.walls.filter((w) => w.id.startsWith('win_'))).toHaveLength(2);
  });

  it('round-trips CustomMapPatch with lighting mood, clamps out-of-range fields, and refreshes demo zoneIds', () => {
    const base = cloneMap(getMap('studio'));
    base.zones = [];
    const bot = base.demoSources[0];
    base.lighting = 'night';
    base.walls.push({
      id: 'custom_wall_1',
      x1: 600,
      y1: 500,
      x2: 800,
      y2: 500,
      thickness: 16,
      material: 'glass',
      occlusionHz: 1150,
      attenuation: 0.52,
    });
    base.zones.push({
      id: 'z_custom',
      nameFa: 'اتاق فکر',
      nameEn: 'Think Tank',
      kind: 'private',
      x: bot.x - 100,
      y: bot.y - 100,
      w: 200,
      h: 200,
      color: 'rgba(74, 124, 89, 0.08)',
      borderColor: 'rgba(74, 124, 89, 0.5)',
    });

    const patch = toCustomMapPatch(base);
    const applied = applyCustomMapPatch(patch);
    expect(applied.lighting).toBe('night');
    expect(applied.walls.some((w) => w.id === 'custom_wall_1' && w.material === 'glass')).toBe(true);
    expect(applied.demoSources[0].zoneId).toBe('z_custom');

    // Drawing a custom wall immediately triggers acoustic wall occlusion
    const link = computeAcousticLink({
      map: applied,
      listenerX: 700,
      listenerY: 440,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 700,
      sourceY: 560,
      sourceZoneId: null,
      maxDistance: 480,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(link.occludedCount).toBe(1);
    expect(link.filterHz).toBeCloseTo(1150, 0);
  });

  it('handles hitTestMapElement priority and protects outer perimeter walls and base floor', () => {
    const m = cloneMap(getMap('blank'));
    // Outer wall must not be erasable
    const outerHit = hitTestMapElement(m, 64, 500);
    expect(outerHit?.kind === 'wall' && outerHit.id.includes('outer_')).toBe(false);

    // Base floor (index 0) must not be hit
    expect(hitTestMapElement(m, 1700, 1100)).toBeNull();

    // Custom furniture and grid snapping
    expect(snapCoord(100, true)).toBe(96);
    expect(snapCoord(100, false)).toBe(100);
    m.furniture.push({
      id: 'lamp_test',
      kind: 'lamp',
      x: 1500,
      y: 900,
      w: 28,
      h: 28,
      solid: true,
    });
    expect(hitTestMapElement(m, 1505, 902)).toEqual({ kind: 'furniture', id: 'lamp_test' });
  });

  it('respects 90-degree rotation for rectangular furniture collisions', () => {
    const m = cloneMap(getMap('blank'));
    m.furniture = [
      {
        id: 'rot_sofa',
        kind: 'sofa',
        x: 930,
        y: 673,
        w: 140,
        h: 54,
        rotation: Math.PI / 2,
        solid: true,
      },
    ];
    // Rotated 90° around center (1000, 700) -> spans x: 973..1027, y: 630..770
    // Point at (945, 700) would collide if unrotated, but is free when rotated!
    const freePos = resolveCollisions(m, 945, 700);
    expect(freePos.x).toBeCloseTo(945, 1);
    // Point at (1000, 760) IS inside rotated span -> pushed south beyond 770!
    const pushed = resolveCollisions(m, 1000, 760);
    expect(pushed.y).toBeGreaterThan(775);
  });

  it('syncs update_map live over RoomManager, sends customMap in welcome, clears on change_map, and preserves screenTrackId', () => {
    const makeFakeWs = () => {
      const sent: Array<Record<string, unknown>> = [];
      const ws = {
        readyState: 1,
        send(data: string) {
          sent.push(JSON.parse(data) as Record<string, unknown>);
        },
      } as unknown as WebSocket;
      return { ws, sent };
    };

    const rm = new RoomManager();
    const a = makeFakeWs();
    const b = makeFakeWs();
    const c = makeFakeWs();

    rm.handleMessage(
      a.ws,
      JSON.stringify({
        type: 'join',
        roomId: 'builder-room',
        mapId: 'blank',
        name: 'یاسین',
        color: '#D97757',
        emoji: '',
        x: 1000,
        y: 650,
        micOn: false,
        camOn: false,
      }),
    );
    rm.handleMessage(
      b.ws,
      JSON.stringify({
        type: 'join',
        roomId: 'builder-room',
        mapId: 'studio',
        name: 'سارا',
        color: '#4A7C59',
        emoji: '',
        x: 1050,
        y: 650,
        micOn: false,
        camOn: false,
      }),
    );

    const bWelcome = b.sent.find((m) => m.type === 'welcome');
    expect(bWelcome?.mapId).toBe('blank');
    expect(bWelcome?.customMap).toBeNull();

    // Update map from A with sunset mood + 650 bogus walls (must clamp to 600!)
    const patch = toCustomMapPatch(getMap('blank'));
    patch.lighting = 'sunset';
    patch.walls = Array.from({ length: 650 }, (_, i) => ({
      id: `w_${i}`,
      x1: 100,
      y1: 100,
      x2: 200,
      y2: 100,
      thickness: 14,
      material: 'solid' as const,
      occlusionHz: 520,
      attenuation: 0.34,
    }));

    rm.handleMessage(a.ws, JSON.stringify({ type: 'update_map', customMap: patch }));
    const bUpdated = b.sent.find((m) => m.type === 'map_updated') as
      | { customMap: { lighting: string; walls: unknown[] }; byName: string }
      | undefined;
    expect(bUpdated).toBeDefined();
    expect(bUpdated?.customMap.lighting).toBe('sunset');
    expect(bUpdated?.customMap.walls.length).toBe(600);

    // Late joiner C receives customMap directly inside welcome
    rm.handleMessage(
      c.ws,
      JSON.stringify({
        type: 'join',
        roomId: 'builder-room',
        mapId: 'studio',
        name: 'علی',
        color: '#3B6E8C',
        emoji: '',
        x: 960,
        y: 650,
        micOn: false,
        camOn: false,
      }),
    );
    const cWelcome = c.sent.find((m) => m.type === 'welcome') as
      | { customMap?: { lighting: string } | null }
      | undefined;
    expect(cWelcome?.customMap?.lighting).toBe('sunset');

    // Signal relay preserves screenTrackId
    const bId = bWelcome?.selfId as string;
    rm.handleMessage(
      a.ws,
      JSON.stringify({
        type: 'signal',
        targetId: bId,
        payload: { description: { type: 'offer', sdp: 'v=0' }, screenTrackId: 'scr-track-42' },
      }),
    );
    const bSig = b.sent.find((m) => m.type === 'signal') as
      | { payload?: { screenTrackId?: string } }
      | undefined;
    expect(bSig?.payload?.screenTrackId).toBe('scr-track-42');

    // Switching map clears customMap
    rm.handleMessage(a.ws, JSON.stringify({ type: 'change_map', mapId: 'garden' }));
    const d = makeFakeWs();
    rm.handleMessage(
      d.ws,
      JSON.stringify({
        type: 'join',
        roomId: 'builder-room',
        mapId: 'studio',
        name: 'نازنین',
        color: '#7A5C8E',
        emoji: '',
        x: 900,
        y: 650,
        micOn: false,
        camOn: false,
      }),
    );
    const dWelcome = d.sent.find((m) => m.type === 'welcome');
    expect(dWelcome?.mapId).toBe('garden');
    expect(dWelcome?.customMap).toBeNull();
  });

  it('creates clean scratch maps, builds full rooms, and auto-cuts walls on doorway placement', () => {
    const empty = createScratchMap({
      title: 'مدرسه من',
      layout: 'empty',
      ground: 'grass',
      lighting: 'day',
      includeTestBot: false,
    });
    expect(empty.id).toBe('blank');
    expect(empty.walls).toHaveLength(0);
    expect(empty.furniture).toHaveLength(0);
    expect(empty.seats).toHaveLength(0);
    expect(empty.zones).toHaveLength(0);
    expect(empty.demoSources).toHaveLength(0);
    expect(empty.floors).toHaveLength(1);

    const lot = createScratchMap({ layout: 'fenced_lot', ground: 'stone', lighting: 'sunset' });
    expect(lot.walls.length).toBe(5); // 4 sides w/ south gate opening
    expect(lot.lighting).toBe('sunset');

    const shell = createScratchMap({ layout: 'single_shell', ground: 'grass', lighting: 'day', includeTestBot: true });
    expect(shell.walls.some((w) => w.id.startsWith('win_'))).toBe(true);
    expect(shell.furniture.some((f) => f.kind === 'doorway')).toBe(true);
    expect(shell.demoSources).toHaveLength(1);

    // Build a full classroom with south open doorway & north framed windows
    const built = buildRoomElements({
      x: 400,
      y: 300,
      w: 560,
      h: 360,
      wallMaterial: 'solid',
      floorPresetIdx: 0,
      doorSide: 'south',
      withDoorFrame: true,
      withWindows: true,
      withPrivateZone: true,
      roomName: 'کلاس ۱۰۱',
    });
    expect(built.doorway?.kind).toBe('doorway');
    expect(built.walls.filter((w) => w.id.startsWith('win_')).length).toBe(2);
    expect(built.zone?.kind).toBe('private');
    expect(built.zone?.nameFa).toBe('کلاس ۱۰۱');

    // South door gap should allow a clear acoustic ray straight through the middle
    const roomMap = cloneMap(empty);
    roomMap.floors.push(built.floor);
    roomMap.walls.push(...built.walls);
    const doorRay = raycastWalls(roomMap.walls, 680, 560, 680, 760);
    expect(doorRay.length).toBe(0);

    // Placing an open doorway onto a solid west wall auto-cuts a walkable opening
    const cutRes = splitWallsForDoorway(roomMap.walls, {
      id: 'd_cut',
      kind: 'doorway',
      x: 400 - 52,
      y: 480 - 10,
      w: 104,
      h: 20,
      rotation: 0,
      solid: false,
    });
    expect(cutRes.didCut).toBe(true);
    expect(Math.abs(Math.abs(cutRes.door.rotation ?? 0) - Math.PI / 2)).toBeLessThan(0.01);
    roomMap.walls = cutRes.walls;
    expect(raycastWalls(roomMap.walls, 320, 480, 480, 480).length).toBe(0);
    // Solid portion above the doorway still blocks sound
    expect(raycastWalls(roomMap.walls, 320, 340, 480, 340).length).toBe(1);

    // Blank map allows selecting/erasing any wall (no locked outer walls)
    const wallHit = hitTestMapElement(roomMap, 400, 340);
    expect(wallHit?.kind).toBe('wall');

    // Patch round-trip keeps empty arrays clean
    const roundTripped = applyCustomMapPatch(toCustomMapPatch(empty));
    expect(roundTripped.walls).toHaveLength(0);
    expect(roundTripped.furniture).toHaveLength(0);
  });

  it('supports limitless open world coords, fast windowed NavGrid, auto-cut windows, stairs/platforms & erase filters', () => {
    const open = createScratchMap({ layout: 'empty', ground: 'grass', lighting: 'day' });
    expect(open.width).toBeGreaterThanOrEqual(16000);
    expect(open.height).toBeGreaterThanOrEqual(16000);
    expect(open.defaultSpawn.x).toBe(open.width / 2);
    expect(open.defaultSpawn.y).toBe(open.height / 2);

    // Build a solid wall far away from origin (at x=12000, y=11000) & verify windowed A* routes around it fast
    open.walls.push({
      id: 'far_w1',
      x1: 12000,
      y1: 10800,
      x2: 12000,
      y2: 11200,
      thickness: 16,
      material: 'solid',
      occlusionHz: 520,
      attenuation: 0.34,
    });
    const t0 = performance.now();
    const nav = new NavGrid(open);
    const path = nav.findPath(11880, 11000, 12120, 11000);
    const elapsed = performance.now() - t0;
    expect(path.length).toBeGreaterThan(1);
    expect(elapsed).toBeLessThan(250);

    // Corner magnet snapping
    const mag = snapToWallEndpoint(open.walls, 12012, 10808, 22);
    expect(mag.snapped).toBe(true);
    expect(mag.x).toBe(12000);
    expect(mag.y).toBe(10800);

    // Preview-align a double door directly onto the vertical wall
    const alignedDoor = snapOpeningToWall(open.walls, {
      id: 'dd1',
      kind: 'double_door',
      x: 12016 - 78,
      y: 11000 - 11,
      w: 156,
      h: 22,
      rotation: 0,
      solid: false,
    });
    expect(alignedDoor.snapped).toBe(true);
    expect(Math.abs(Math.abs(alignedDoor.item.rotation ?? 0) - Math.PI / 2)).toBeLessThan(0.01);

    // Auto-cut a framed glass window right into a solid wall
    const winCut = splitWallsForWindow(open.walls, {
      id: 'wf1',
      kind: 'window_frame',
      x: 12000 - 84,
      y: 11000 - 8,
      w: 168,
      h: 16,
      rotation: 0,
      solid: false,
    });
    expect(winCut.didCut).toBe(true);
    expect(winCut.windowWall.id.startsWith('win_u')).toBe(true);
    expect(winCut.walls.length).toBe(3);

    // Standalone window in open grass creates a framed win_u_* wall
    const winFree = splitWallsForWindow(winCut.walls, {
      id: 'wf2',
      kind: 'window_frame',
      x: 9000,
      y: 9000,
      w: 168,
      h: 16,
      rotation: 0,
      solid: false,
    });
    expect(winFree.didCut).toBe(false);
    expect(winFree.walls.length).toBe(4);

    // Add all 7 new architectural elements & verify desk on top of raised platform picks desk FIRST
    open.walls = winFree.walls;
    open.furniture.push(
      { id: 'plat1', kind: 'platform', x: 8000, y: 8000, w: 224, h: 192, solid: false },
      { id: 'st1', kind: 'stairs', x: 8040, y: 7824, w: 112, h: 176, solid: false },
      { id: 'ss1', kind: 'step_stairs', x: 8300, y: 8000, w: 144, h: 72, solid: false },
      { id: 'pil1', kind: 'pillar', x: 8200, y: 8160, w: 34, h: 34, solid: true },
      { id: 'rail1', kind: 'railing', x: 8000, y: 8184, w: 128, h: 14, solid: true },
      { id: 'dd2', kind: 'double_door', x: 8500, y: 8000, w: 156, h: 22, solid: false },
      { id: 'desk_top', kind: 'single_desk', x: 8060, y: 8060, w: 68, h: 46, solid: true },
    );
    open.floors.push({ id: 'fl_custom', x: 7900, y: 7900, w: 500, h: 400, surface: 'oak', color: '#E8D5BC' });

    const topHit = hitTestMapElement(open, 8094, 8083, 'all');
    expect(topHit).toEqual({ kind: 'furniture', id: 'desk_top' });
    expect(describeHitTarget(open, topHit, 'fa')).toContain('میز تک‌نفره');

    // Erase filter 'floor' skips the desk & platform to target ONLY the custom floor patch
    const floorOnlyHit = hitTestMapElement(open, 8094, 8083, 'floor');
    expect(floorOnlyHit).toEqual({ kind: 'floor', index: 1 });

    // Erase filter 'wall' ignores furniture & picks far window wall
    const wallOnlyHit = hitTestMapElement(open, 12000, 11000, 'wall');
    expect(wallOnlyHit?.kind).toBe('wall');
    expect(describeHitTarget(open, wallOnlyHit, 'fa')).toBe('پنجره قاب‌دار');

    // Round-trip all new architectural kinds & far coordinates through applyCustomMapPatch
    const rt = applyCustomMapPatch(toCustomMapPatch(open));
    expect(rt.furniture.map((f) => f.kind)).toContain('stairs');
    expect(rt.furniture.map((f) => f.kind)).toContain('step_stairs');
    expect(rt.furniture.map((f) => f.kind)).toContain('platform');
    expect(rt.furniture.map((f) => f.kind)).toContain('double_door');
    expect(rt.furniture.map((f) => f.kind)).toContain('pillar');
    expect(rt.furniture.map((f) => f.kind)).toContain('railing');
    expect(rt.walls.some((w) => w.x1 === 12000)).toBe(true);
  });

  it('supports walkable 2nd floor, tall stairs, roofs, sports props, custom wall colors/heights & v2 map download/reload', () => {
    const campus = createScratchMap({
      title: 'مدرسه دو طبقه',
      layout: 'empty',
      ground: 'grass',
      lighting: 'sunset',
      includeTestBot: false,
    });

    // Build a 1st-floor room & a 2nd-floor room with custom terracotta wall color and 3.6m height
    const f1Room = buildRoomElements({
      x: 8000,
      y: 8000,
      w: 400,
      h: 320,
      wallMaterial: 'solid',
      wallColor: '#F4EFE6',
      wallHeightM: 2.92,
      floorPresetIdx: 0,
      doorSide: 'south',
      withDoorFrame: true,
      withWindows: false,
      withPrivateZone: false,
      roomName: 'F1',
      level: 0,
    });
    const f2Room = buildRoomElements({
      x: 8000,
      y: 8000,
      w: 400,
      h: 320,
      wallMaterial: 'solid',
      wallColor: '#C8785A',
      wallHeightM: 3.6,
      floorPresetIdx: 1,
      doorSide: 'south',
      withDoorFrame: true,
      withWindows: true,
      withPrivateZone: false,
      roomName: 'F2',
      level: 1,
    });
    campus.floors.push(f1Room.floor, f2Room.floor);
    campus.walls.push(...f1Room.walls, ...f2Room.walls);

    // Add a full interior partition ONLY on Floor 2 & a desk ONLY on Floor 2
    campus.walls.push({
      id: 'w_f2_mid',
      x1: 8200,
      y1: 8010,
      x2: 8200,
      y2: 8310,
      thickness: 16,
      material: 'solid',
      color: '#4E6B82',
      heightM: 4.8,
      level: 1,
      occlusionHz: 520,
      attenuation: 0.34,
    });
    campus.furniture.push(
      { id: 'desk_f2', kind: 'single_desk', x: 8060, y: 8100, w: 68, h: 46, solid: true, level: 1 },
      { id: 'ts_1', kind: 'tall_stairs', x: 8420, y: 8000, w: 120, h: 320, solid: false },
      { id: 'roof_1', kind: 'roof_slab', x: 8000, y: 8000, w: 400, h: 320, solid: false, level: 1 },
      { id: 'can_1', kind: 'canopy', x: 7600, y: 8000, w: 256, h: 192, solid: false },
      { id: 'goal_1', kind: 'soccer_goal', x: 7500, y: 8500, w: 192, h: 72, solid: false },
      { id: 'vb_1', kind: 'volleyball_net', x: 8000, y: 8600, w: 288, h: 22, solid: true },
    );

    // 1. Elevation logic: standing under the 2nd-floor slab on ground floor stays at 0m!
    expect(getFloorElevation(campus, 8150, 8150, 0)).toBe(0);
    // Climbing tall_stairs linearly ascends from 0 -> LEVEL_HEIGHT_M (3.0m)
    const stairMid = getFloorElevation(campus, 8480, 8160, 1.0);
    expect(stairMid).toBeCloseTo(LEVEL_HEIGHT_M * 0.5, 1);
    const stairTop = getFloorElevation(campus, 8480, 8310, 2.5);
    expect(stairTop).toBeGreaterThan(2.8);
    // Once elevated near top of stairs (>= 1.85m), stepping onto the 2nd-floor slab lands at 3.0m!
    expect(getFloorElevation(campus, 8150, 8150, 2.9)).toBe(LEVEL_HEIGHT_M);
    // Walking back down tall_stairs descends from 3.0m smoothly
    expect(getFloorElevation(campus, 8480, 8080, 2.8)).toBeLessThan(1.2);

    // 2. Multi-level collision isolation: Floor-2 wall/desk does NOT block Floor-1 avatars!
    expect(isPointWalkable(campus, 8200, 8160, 20, 0)).toBe(true);
    expect(isPointWalkable(campus, 8200, 8160, 20, 1)).toBe(false);
    expect(isPointWalkable(campus, 8094, 8123, 20, 0)).toBe(true);
    expect(isPointWalkable(campus, 8094, 8123, 20, 1)).toBe(false);
    const resF1 = resolveCollisions(campus, 8200, 8160, 20, 0);
    expect(resF1.x).toBe(8200);
    const resF2 = resolveCollisions(campus, 8200, 8160, 20, 1);
    expect(Math.abs(resF2.x - 8200)).toBeGreaterThan(10);

    // 3. Window auto-cut on Floor 2 preserves wall color, heightM & level without touching Floor 1!
    const cut = splitWallsForWindow(campus.walls, {
      id: 'wf_f2',
      kind: 'window_frame',
      x: 8200 - 84,
      y: 8160 - 8,
      w: 168,
      h: 16,
      rotation: Math.PI / 2,
      solid: false,
      level: 1,
    });
    expect(cut.didCut).toBe(true);
    expect(cut.windowWall.level).toBe(1);
    expect(cut.windowWall.color).toBe('#4E6B82');
    expect(cut.windowWall.heightM).toBe(4.8);
    campus.walls = cut.walls;

    // 4. Preferred-level hit test picks Floor-2 item on Floor 2
    expect(hitTestMapElement(campus, 8094, 8123, 'furniture', 1)).toEqual({
      kind: 'furniture',
      id: 'desk_f2',
    });

    // 5. Catalog exports & presets sanity
    expect(FURNITURE_CATALOG.length).toBeGreaterThanOrEqual(42);
    expect(WALL_COLORS.length).toBe(12);
    expect(WALL_HEIGHT_PRESETS.length).toBe(4);

    // 6. Portable v2 .openfloor.json serialize / parse + legacy raw patch compatibility
    const fileName = buildMapFileName('My School 2F');
    expect(fileName).toMatch(/^my-school-2f-.*\.openfloor\.json$/i);

    const exported = serializeMapFile(campus, 'My School 2F');
    const parsedV2 = parseMapFile(exported);
    expect(parsedV2).not.toBeNull();
    expect(parsedV2!.title).toBe('My School 2F');
    expect(parsedV2!.stats.hasSecondFloor).toBe(true);
    const reloaded = applyCustomMapPatch(parsedV2!.patch);
    expect(reloaded.lighting).toBe('sunset');
    expect(reloaded.floors.some((fl) => fl.level === 1)).toBe(true);
    expect(reloaded.walls.some((w) => w.level === 1 && w.color === '#4E6B82' && w.heightM === 4.8)).toBe(true);
    for (const kind of ['tall_stairs', 'roof_slab', 'canopy', 'soccer_goal', 'volleyball_net'] as const) {
      expect(reloaded.furniture.some((f) => f.kind === kind)).toBe(true);
    }

    // Legacy raw CustomMapPatch still imports seamlessly
    const legacyRaw = JSON.stringify(toCustomMapPatch(campus));
    const parsedLegacy = parseMapFile(legacyRaw);
    expect(parsedLegacy).not.toBeNull();
    expect(parsedLegacy!.stats.hasSecondFloor).toBe(true);

    // Invalid JSON rejected cleanly
    expect(parseMapFile('{broken json')).toBeNull();
    expect(parseMapFile(JSON.stringify({ hello: 'world' }))).toBeNull();

    // 7. Server RoomManager sanitizes wall level, color & clamps heightM
    const rm = new RoomManager();
    const fakeWs = { readyState: 1, send: () => {} } as unknown as WebSocket;
    rm.handleMessage(
      fakeWs,
      JSON.stringify({
        type: 'join',
        roomId: 'school-2f',
        name: 'Yasin',
        color: '#D97757',
        emoji: '',
        mapId: 'blank',
        micOn: false,
        camOn: false,
      }),
    );
    const dirtyPatch = toCustomMapPatch(campus);
    dirtyPatch.walls.push({
      id: 'w_bad',
      x1: 8100,
      y1: 8100,
      x2: 8200,
      y2: 8100,
      thickness: 16,
      material: 'solid',
      color: 'javascript:alert(1)',
      heightM: 99,
      level: 1,
      occlusionHz: 520,
      attenuation: 0.34,
    });
    rm.handleMessage(fakeWs, JSON.stringify({ type: 'update_map', customMap: dirtyPatch }));
    const roomWs2 = {
      readyState: 1,
      sent: [] as string[],
      send(s: string) {
        this.sent.push(s);
      },
    };
    rm.handleMessage(
      roomWs2 as unknown as WebSocket,
      JSON.stringify({
        type: 'join',
        roomId: 'school-2f',
        name: 'Guest',
        color: '#4A7C59',
        emoji: '',
        mapId: 'blank',
        micOn: false,
        camOn: false,
      }),
    );
    const welcome = JSON.parse(roomWs2.sent[0]);
    const sanitizedBad = welcome.customMap.walls.find((w: { id: string }) => w.id === 'w_bad');
    expect(sanitizedBad.color).toBeUndefined();
    expect(sanitizedBad.heightM).toBe(6.5);
    expect(sanitizedBad.level).toBe(1);
    const sanitizedGood = welcome.customMap.walls.find((w: { color?: string }) => w.color === '#4E6B82');
    expect(sanitizedGood).toBeTruthy();
    expect(sanitizedGood.heightM).toBe(4.8);
  });

  it('supports heavy acoustic brick walls with strong sound blocking, room/cut preservation, sync & file export', () => {
    const base = createScratchMap({
      title: 'مدرسه آجری',
      layout: 'empty',
      ground: 'grass',
      lighting: 'day',
    });

    // Compare direct vs solid plaster vs single brick vs double brick wall at 2.5m (110px)
    const linkParams = {
      listenerX: 8000,
      listenerY: 8000,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 8110,
      sourceY: 8000,
      sourceZoneId: null,
      maxDistance: 560,
      wallOcclusionEnabled: true,
      headTracked: false,
    };

    const openLink = computeAcousticLink({ map: base, ...linkParams });

    const withSolid = cloneMap(base);
    withSolid.walls.push({
      id: 'ws',
      x1: 8055,
      y1: 7800,
      x2: 8055,
      y2: 8200,
      thickness: 16,
      material: 'solid',
      occlusionHz: 520,
      attenuation: 0.34,
    });
    const solidLink = computeAcousticLink({ map: withSolid, ...linkParams });

    const withBrick = cloneMap(base);
    withBrick.walls.push({
      id: 'wb1',
      x1: 8055,
      y1: 7800,
      x2: 8055,
      y2: 8200,
      thickness: 20,
      material: 'brick',
      color: '#D8A47F',
      heightM: 3.2,
      occlusionHz: 280,
      attenuation: 0.1,
    });
    const brickLink = computeAcousticLink({ map: withBrick, ...linkParams });

    expect(brickLink.filterHz).toBe(280);
    expect(brickLink.filterHz).toBeLessThan(solidLink.filterHz);
    expect(brickLink.gain).toBeLessThan(solidLink.gain * 0.4);
    expect(brickLink.gain).toBeCloseTo(openLink.gain * 0.1, 3);
    expect(describeHitTarget(withBrick, { kind: 'wall', id: 'wb1' }, 'fa')).toContain('آجری');

    // Two brick walls reduce volume to ~1% -> completely silent!
    const withTwoBricks = cloneMap(withBrick);
    withTwoBricks.walls.push({
      id: 'wb2',
      x1: 8075,
      y1: 7800,
      x2: 8075,
      y2: 8200,
      thickness: 20,
      material: 'brick',
      occlusionHz: 280,
      attenuation: 0.1,
    });
    const doubleBrickLink = computeAcousticLink({ map: withTwoBricks, ...linkParams });
    expect(doubleBrickLink.audible).toBe(false);

    // Room builder + doorway & window auto-cut preserve flanking brick walls
    const room = buildRoomElements({
      x: 8200,
      y: 8000,
      w: 360,
      h: 280,
      wallMaterial: 'brick',
      wallColor: '#A84E3A',
      wallHeightM: 3.0,
      floorPresetIdx: 0,
      doorSide: 'south',
      withDoorFrame: true,
      withWindows: true,
      withPrivateZone: false,
      roomName: 'Brick Class',
    });
    expect(room.walls.some((w) => w.material === 'brick' && w.attenuation === 0.1)).toBe(true);
    const afterCut = splitWallsForDoorway(room.walls, {
      id: 'd_cut',
      kind: 'doorway',
      x: 8200 - 52,
      y: 8140 - 10,
      w: 104,
      h: 20,
      rotation: Math.PI / 2,
      solid: false,
    });
    expect(afterCut.walls.filter((w) => w.material === 'brick').length).toBeGreaterThanOrEqual(5);

    // File export/import + server RoomManager round-trip keep material === 'brick'
    withBrick.walls.push(...afterCut.walls);
    const parsed = parseMapFile(serializeMapFile(withBrick, 'Brick School'));
    expect(parsed).not.toBeNull();
    const restored = applyCustomMapPatch(parsed!.patch);
    const wb = restored.walls.find((w) => w.id === 'wb1');
    expect(wb?.material).toBe('brick');
    expect(wb?.color).toBe('#D8A47F');
    expect(wb?.occlusionHz).toBe(280);
    expect(wb?.attenuation).toBe(0.1);

    const rm = new RoomManager();
    const ws1 = { readyState: 1, send: () => {} } as unknown as WebSocket;
    rm.handleMessage(
      ws1,
      JSON.stringify({
        type: 'join',
        roomId: 'brick-school',
        name: 'Yasin',
        color: '#D97757',
        emoji: '',
        mapId: 'blank',
        micOn: false,
        camOn: false,
      }),
    );
    rm.handleMessage(ws1, JSON.stringify({ type: 'update_map', customMap: toCustomMapPatch(withBrick) }));
    const ws2 = { readyState: 1, sent: [] as string[], send(s: string) { this.sent.push(s); } };
    rm.handleMessage(
      ws2 as unknown as WebSocket,
      JSON.stringify({
        type: 'join',
        roomId: 'brick-school',
        name: 'Ali',
        color: '#4A7C59',
        emoji: '',
        mapId: 'blank',
        micOn: false,
        camOn: false,
      }),
    );
    const welcome = JSON.parse(ws2.sent[0]);
    const syncedBrick = welcome.customMap.walls.find((w: { id: string }) => w.id === 'wb1');
    expect(syncedBrick?.material).toBe('brick');
    expect(syncedBrick?.occlusionHz).toBe(280);
    expect(syncedBrick?.attenuation).toBe(0.1);
  });

  it('resizes a complete room by dragging any corner while preserving doors, brick windows, wall mounts & zone', () => {
    const map = createScratchMap({
      title: 'Corner Resize Test',
      layout: 'empty',
      ground: 'grass',
      lighting: 'day',
    });
    const built = buildRoomElements({
      x: 8000,
      y: 8000,
      w: 400,
      h: 320,
      wallMaterial: 'brick',
      wallColor: '#A84E3A',
      wallHeightM: 3.1,
      floorPresetIdx: 0,
      doorSide: 'south',
      withDoorFrame: true,
      withWindows: true,
      withPrivateZone: true,
      roomName: 'کلاس ۱۰۱',
    });
    map.floors.push(built.floor);
    map.walls.push(...built.walls);
    if (built.doorway) map.furniture.push(built.doorway);
    if (built.zone) map.zones.push(built.zone);

    // Mount a chalkboard on the east wall (x = 8400)
    map.furniture.push({
      id: 'board_e',
      kind: 'chalkboard',
      x: 8400 - 12 - 60,
      y: 8160 - 6,
      w: 120,
      h: 12,
      rotation: Math.PI / 2,
      solid: false,
    });

    // Brick room with withWindows enabled should generate a framed glass window opposite the door
    const origWin = built.walls.find((w) => w.id.startsWith('win_'));
    expect(origWin).toBeTruthy();
    const origWinLen = Math.hypot(origWin!.x2 - origWin!.x1, origWin!.y2 - origWin!.y1);
    const origDoorW = built.doorway!.w;

    // Resizable room resolves whether selecting floor, zone, OR any perimeter wall
    const byFloor = resolveResizableBounds(map, { kind: 'floor', index: 1 });
    const byZone = resolveResizableBounds(map, { kind: 'zone', id: built.zone!.id });
    const byWall = resolveResizableBounds(map, { kind: 'wall', id: built.walls[0].id });
    expect(byFloor?.kind).toBe('room');
    expect(byZone?.floorIndex).toBe(1);
    expect(byWall?.floorIndex).toBe(1);

    // Corner hit-testing picks exact corner
    expect(hitTestRoomCorner2D(byFloor!.rect, 8405, 8315, 24)).toBe('se');
    expect(hitTestRoomCorner2D(byFloor!.rect, 7996, 8004, 24)).toBe('nw');
    expect(hitTestRoomCorner2D(byFloor!.rect, 8200, 8160, 24)).toBeNull();

    const snap = captureRoomResizeSnapshot(map, byFloor!);
    expect(snap).not.toBeNull();

    // Drag SE corner from (8400, 8320) -> (8720, 8480): NW corner stays strictly pinned at (8000, 8000)
    const biggerRect = computeResizedRect(snap!.origRect, 'se', 8720, 8480);
    expect(biggerRect).toEqual({ x: 8000, y: 8000, w: 720, h: 480, level: 0 });
    const bigRes = computeResizedRoomFromSnapshot(snap!, biggerRect);
    expect(bigRes.floor?.w).toBe(720);
    expect(bigRes.floor?.h).toBe(480);
    expect(bigRes.zone?.w).toBe(704);
    expect(bigRes.zone?.h).toBe(464);

    // Door preserves its realistic walkable width & centers cleanly along expanded South wall (y = 8480)
    const movedDoor = bigRes.furniture.find((f) => f.id === built.doorway!.id)!;
    expect(movedDoor.w).toBe(origDoorW);
    expect(Math.round(movedDoor.x + movedDoor.w / 2)).toBe(8360);
    expect(Math.round(movedDoor.y + movedDoor.h / 2)).toBe(8480);

    // Brick window preserves realistic width along expanded North wall (y = 8000)
    const movedWin = bigRes.roomWalls.find((w) => w.id === origWin!.id)!;
    expect(Math.hypot(movedWin.x2 - movedWin.x1, movedWin.y2 - movedWin.y1)).toBeCloseTo(origWinLen, 0);
    expect(movedWin.y1).toBe(8000);

    // East wall reaches x = 8720 from y = 8000 to y = 8480 with zero gap
    const eastWall = bigRes.roomWalls.find((w) => w.x1 === 8720 && w.x2 === 8720);
    expect(eastWall).toBeTruthy();
    expect(Math.min(eastWall!.y1, eastWall!.y2)).toBe(8000);
    expect(Math.max(eastWall!.y1, eastWall!.y2)).toBe(8480);

    // Chalkboard mounted on east wall tracks east wall shift (8400 -> 8720)
    const movedBoard = bigRes.furniture.find((f) => f.id === 'board_e')!;
    expect(Math.round(movedBoard.x + movedBoard.w / 2)).toBe(8720 - 12);

    // Lossless drag: shrink small then expand back to original restores exact door & window width
    const tinyRect = computeResizedRect(snap!.origRect, 'nw', 8380, 8300, { minW: 96, minH: 96 });
    expect(tinyRect).toEqual({ x: 8304, y: 8224, w: 96, h: 96, level: 0 });
    const restored = computeResizedRoomFromSnapshot(snap!, snap!.origRect);
    expect(restored.furniture.find((f) => f.id === built.doorway!.id)!.w).toBe(origDoorW);
    const restoredWin = restored.roomWalls.find((w) => w.id === origWin!.id)!;
    expect(Math.hypot(restoredWin.x2 - restoredWin.x1, restoredWin.y2 - restoredWin.y1)).toBeCloseTo(origWinLen, 0);
  });

  it('automatically opens dividing walls when drawing rooms edge-to-edge, overlapping, or across standalone walls while keeping co-exterior walls closed', () => {
    const map = createScratchMap({
      title: 'Merged Rooms Test',
      layout: 'empty',
      ground: 'grass',
      lighting: 'day',
    });

    // Room A: (8000..8300, 8000..8300) brick with door on West (x = 8000)
    const roomA = buildRoomElements({
      x: 8000,
      y: 8000,
      w: 300,
      h: 300,
      wallMaterial: 'brick',
      floorPresetIdx: 0,
      doorSide: 'west',
      withDoorFrame: true,
      withWindows: false,
      withPrivateZone: false,
    });
    map.floors.push(roomA.floor);
    map.walls.push(...roomA.walls);
    if (roomA.doorway) map.furniture.push(roomA.doorway);

    // 1. Touching edge-to-edge Room B: (8300..8600, 8050..8250) on Room A's East wall (x = 8300)
    const roomB = buildRoomElements({
      x: 8300,
      y: 8050,
      w: 300,
      h: 200,
      wallMaterial: 'brick',
      floorPresetIdx: 0,
      doorSide: 'west', // door sits on the opened wall -> must NOT spawn floating door frame!
      withDoorFrame: true,
      withWindows: false,
      withPrivateZone: false,
    });
    const mergeAB = mergeRoomWalls({
      existingWalls: map.walls,
      existingFloors: map.floors,
      existingFurniture: map.furniture,
      newRoomRect: { x: 8300, y: 8050, w: 300, h: 200, level: 0 },
      newRoomWalls: roomB.walls,
      newRoomDoorway: roomB.doorway,
    });
    expect(mergeAB.openedCount).toBeGreaterThanOrEqual(1);
    expect(mergeAB.keepNewDoorway).toBe(false);
    map.walls = [...mergeAB.existingWalls, ...mergeAB.newRoomWalls];
    map.furniture = mergeAB.existingFurniture;
    map.floors.push(roomB.floor);

    // Center passage between A (8150, 8150) and B (8450, 8150) is now completely unobstructed!
    expect(raycastWalls(map.walls, 8150, 8150, 8450, 8150).length).toBe(0);
    // Flanking stubs at (8300, 8000..8050) and (8300, 8250..8300) remain intact!
    expect(raycastWalls(map.walls, 8150, 8025, 8450, 8025).length).toBe(1);
    expect(raycastWalls(map.walls, 8150, 8275, 8450, 8275).length).toBe(1);
    // Room B's outer East wall (x = 8600) remains intact!
    expect(raycastWalls(map.walls, 8450, 8150, 8700, 8150).length).toBe(1);

    // 2. Same-height overlapping extension: Room C (8500..8800, 8050..8250) overlaps Room B by 100px
    const roomC = buildRoomElements({
      x: 8500,
      y: 8050,
      w: 300,
      h: 200,
      wallMaterial: 'brick',
      floorPresetIdx: 0,
      doorSide: 'east',
      withDoorFrame: true,
      withWindows: false,
      withPrivateZone: false,
    });
    const mergeC = mergeRoomWalls({
      existingWalls: map.walls,
      existingFloors: map.floors,
      existingFurniture: map.furniture,
      newRoomRect: { x: 8500, y: 8050, w: 300, h: 200, level: 0 },
      newRoomWalls: roomC.walls,
      newRoomDoorway: roomC.doorway,
    });
    expect(mergeC.openedCount).toBeGreaterThanOrEqual(1);
    expect(mergeC.keepNewDoorway).toBe(true); // East exterior door preserved!
    map.walls = [...mergeC.existingWalls, ...mergeC.newRoomWalls];
    map.floors.push(roomC.floor);

    // Passage straight from Room A -> Room B -> Room C is totally open!
    expect(raycastWalls(map.walls, 8150, 8150, 8720, 8150).length).toBe(0);
    // Co-exterior North wall (y = 8050) at overlap x = 8550 stays CLOSED with exactly 1 wall (no hole, no duplicate)!
    expect(raycastWalls(map.walls, 8550, 8000, 8550, 8120).length).toBe(1);
    // Co-exterior South wall (y = 8250) at overlap x = 8550 stays CLOSED with exactly 1 wall!
    expect(raycastWalls(map.walls, 8550, 8200, 8550, 8320).length).toBe(1);

    // 3. Floor 2 room directly above Room A NEVER opens Floor 1 walls
    const f2Room = buildRoomElements({
      x: 8000,
      y: 8000,
      w: 300,
      h: 300,
      wallMaterial: 'solid',
      level: 1,
      floorPresetIdx: 0,
      doorSide: 'none',
      withDoorFrame: false,
      withWindows: false,
      withPrivateZone: false,
    });
    const mergeF2 = mergeRoomWalls({
      existingWalls: map.walls,
      existingFloors: map.floors,
      existingFurniture: map.furniture,
      newRoomRect: { x: 8000, y: 8000, w: 300, h: 300, level: 1 },
      newRoomWalls: f2Room.walls,
    });
    expect(mergeF2.openedCount).toBe(0);
    expect(mergeF2.newRoomWalls.length).toBe(4);

    // 4. Standalone courtyard wall touched by a room opens cleanly at the contact span
    const soloWall = {
      id: 'solo_brick',
      x1: 7000,
      y1: 7000,
      x2: 7800,
      y2: 7000,
      thickness: 20,
      material: 'brick' as const,
      occlusionHz: 280,
      attenuation: 0.1,
    };
    const alcove = buildRoomElements({
      x: 7200,
      y: 7000,
      w: 300,
      h: 220,
      wallMaterial: 'brick',
      floorPresetIdx: 0,
      doorSide: 'none',
      withDoorFrame: false,
      withWindows: false,
      withPrivateZone: false,
    });
    const mergeSolo = mergeRoomWalls({
      existingWalls: [soloWall],
      existingFloors: [map.floors[0]],
      existingFurniture: [],
      newRoomRect: { x: 7200, y: 7000, w: 300, h: 220, level: 0 },
      newRoomWalls: alcove.walls,
    });
    const soloAll = [...mergeSolo.existingWalls, ...mergeSolo.newRoomWalls];
    expect(mergeSolo.openedCount).toBe(1);
    expect(raycastWalls(soloAll, 7350, 6950, 7350, 7100).length).toBe(0); // opened into alcove!
    expect(raycastWalls(soloAll, 7100, 6950, 7100, 7100).length).toBe(1); // left stub kept!
    expect(raycastWalls(soloAll, 7650, 6950, 7650, 7100).length).toBe(1); // right stub kept!

    // 5. Large decorative stone patio (no wall touched) keeps all 4 walls of a room drawn inside it
    const patioFloor = {
      id: 'fl_patio',
      x: 9000,
      y: 9000,
      w: 1200,
      h: 1200,
      surface: 'stone' as const,
      color: '#C7C1B8',
    };
    const booth = buildRoomElements({
      x: 9300,
      y: 9300,
      w: 240,
      h: 200,
      wallMaterial: 'brick',
      floorPresetIdx: 0,
      doorSide: 'none',
      withDoorFrame: false,
      withWindows: false,
      withPrivateZone: false,
    });
    const mergePatio = mergeRoomWalls({
      existingWalls: [],
      existingFloors: [map.floors[0], patioFloor],
      existingFurniture: [],
      newRoomRect: { x: 9300, y: 9300, w: 240, h: 200, level: 0 },
      newRoomWalls: booth.walls,
    });
    expect(mergePatio.openedCount).toBe(0);
    expect(mergePatio.newRoomWalls.length).toBe(4);
  });

  it('keeps merged open passage aligned when resizing, closes newly exposed corner stub, and opens walls when dragged onto another room', () => {
    const map = createScratchMap({
      title: 'Resize + Merge',
      layout: 'empty',
      ground: 'grass',
      lighting: 'day',
    });

    // Build Room 1 (8000..8300, 8000..8300) and adjacent merged Room 2 (8300..8600, 8000..8300)
    const r1 = buildRoomElements({
      x: 8000, y: 8000, w: 300, h: 300,
      wallMaterial: 'brick', floorPresetIdx: 0,
      doorSide: 'none', withDoorFrame: false, withWindows: false, withPrivateZone: false,
    });
    const r2 = buildRoomElements({
      x: 8300, y: 8000, w: 300, h: 300,
      wallMaterial: 'brick', floorPresetIdx: 0,
      doorSide: 'none', withDoorFrame: false, withWindows: false, withPrivateZone: false,
    });
    map.floors.push(r1.floor);
    map.walls.push(...r1.walls);
    const m12 = mergeRoomWalls({
      existingWalls: map.walls,
      existingFloors: map.floors,
      existingFurniture: [],
      newRoomRect: { x: 8300, y: 8000, w: 300, h: 300, level: 0 },
      newRoomWalls: r2.walls,
    });
    map.walls = [...m12.existingWalls, ...m12.newRoomWalls];
    map.floors.push(r2.floor);

    // Separate Room 3 to the east: (8720..9000, 8000..8300)
    const r3 = buildRoomElements({
      x: 8720, y: 8000, w: 280, h: 300,
      wallMaterial: 'brick', floorPresetIdx: 0,
      doorSide: 'none', withDoorFrame: false, withWindows: false, withPrivateZone: false,
    });
    map.floors.push(r3.floor);
    map.walls.push(...r3.walls);

    // Wall-line magnet snap pulls cursor near x = 8720 right onto Room 3's west wall
    const snapped = snapPointToWallLines(map.walls, 8710, 8450, 18, 0);
    expect(snapped.snappedX).toBe(true);
    expect(snapped.x).toBe(8720);

    // Drag Room 2's SE corner from (8600, 8300) -> (8720, 8460):
    //   1) Touches Room 3's west wall at x = 8720 -> opens between Room 2 & Room 3!
    //   2) Extends south past Room 1 (y = 8300..8460) -> seals exposed west stub (8300, 8300..8460)!
    //   3) Passage between Room 1 & Room 2 (x = 8300, y = 8000..8300) remains WIDE OPEN!
    const info2 = resolveResizableBounds(map, { kind: 'floor', index: 2 })!;
    const snap2 = captureRoomResizeSnapshot(map, info2)!;
    const resizedRect = computeResizedRect(snap2.origRect, 'se', 8720, 8460);
    const resized = computeResizedRoomFromSnapshot(snap2, resizedRect);
    const mergedFinal = mergeRoomWalls({
      existingWalls: resized.foreignWalls,
      existingFloors: map.floors,
      existingFurniture: resized.furniture,
      newRoomRect: resizedRect,
      newRoomWalls: resized.roomWalls,
      ignoreFloorIndex: snap2.floorIndex,
      ignoreCollinearWallIds: snap2.preExistingTouchedWallIds,
    });
    const allWalls = [...mergedFinal.existingWalls, ...mergedFinal.newRoomWalls];

    expect(mergedFinal.openedCount).toBeGreaterThanOrEqual(1);
    expect(raycastWalls(allWalls, 8150, 8150, 8860, 8150).length).toBe(0); // R1 -> R2 -> R3 all open!
    expect(raycastWalls(allWalls, 8200, 8380, 8400, 8380).length).toBe(1); // exposed west corner stub sealed!
    expect(raycastWalls(allWalls, 8650, 8380, 8800, 8380).length).toBe(1); // Room 2 east lower stub sealed!
  });

  it('joins wall corners cleanly with zero exterior notch, zero Z-fighting overlap, T-junctions, 45° posts & anchor snap', () => {
    const mkBrick = (id: string, x1: number, y1: number, x2: number, y2: number, extra: Record<string, unknown> = {}) => ({
      id,
      x1,
      y1,
      x2,
      y2,
      thickness: 20,
      material: 'brick' as const,
      occlusionHz: 280,
      attenuation: 0.1,
      ...extra,
    });

    // 1. Exact 90° L-corner of two 20px brick walls meeting at (100, 100)
    const lWalls = [
      mkBrick('h', 100, 100, 400, 100),
      mkBrick('v', 100, 100, 100, 400),
    ];
    const { joins: lj, angledPosts: lp } = computeWallCornerJoins(lWalls);
    expect(lp.length).toBe(0);
    // Horizontal wins outer corner (+10px to x=90); vertical butts strictly flush (-10px to y=110)
    expect(lj[0].extStartPx).toBe(10);
    expect(lj[0].buttStart).toBe(false);
    expect(lj[0].extEndPx).toBe(0); // free end untouched!
    expect(lj[1].extStartPx).toBe(-10);
    expect(lj[1].buttStart).toBe(true);
    expect(lj[1].extEndPx).toBe(0);

    // 2. Hand-drawn L-corner stopped visually against the outer face (y=110 instead of y=100) -> STILL flush!
    const faceWalls = [
      mkBrick('h', 100, 100, 400, 100),
      mkBrick('v', 100, 110, 100, 400),
    ];
    const { joins: fj } = computeWallCornerJoins(faceWalls);
    expect(fj[0].extStartPx).toBe(10); // extends to x=90
    expect(fj[1].extStartPx).toBe(0); // stays right at y=110 (wall h's exact south face!)
    expect(fj[1].buttStart).toBe(true);

    // 3. T-junction: vertical stem meets midpoint of continuous horizontal wall
    const tWalls = [
      mkBrick('top', 0, 100, 600, 100),
      mkBrick('stem', 300, 100, 300, 400),
    ];
    const { joins: tj } = computeWallCornerJoins(tWalls);
    expect(tj[0].extStartPx).toBe(0);
    expect(tj[0].extEndPx).toBe(0);
    expect(tj[1].extStartPx).toBe(-10);
    expect(tj[1].buttStart).toBe(true);

    // 4. Taller vertical wall beats shorter horizontal half-wall at corner
    const diffH = [
      { id: 'low', x1: 100, y1: 100, x2: 400, y2: 100, thickness: 16, material: 'half' as const, occlusionHz: 2400, attenuation: 0.78 },
      mkBrick('tall', 100, 100, 100, 400, { heightM: 3.6 }),
    ];
    const { joins: hj } = computeWallCornerJoins(diffH);
    expect(hj[1].extStartPx).toBe(8); // tall vertical wins (+16/2)
    expect(hj[0].extStartPx).toBe(-10); // short horizontal butts (-20/2)
    expect(hj[0].buttStart).toBe(true);

    // 5. Collinear continuation closes small 4px micro-gap & suppresses seam bump
    const colWalls = [
      mkBrick('c1', 0, 100, 200, 100),
      mkBrick('c2', 204, 100, 400, 100),
    ];
    const { joins: cj } = computeWallCornerJoins(colWalls);
    expect(cj[0].collinearEnd).toBe(true);
    expect(cj[1].collinearStart).toBe(true);
    expect(cj[0].extEndPx).toBeCloseTo(2, 3);
    expect(cj[1].extStartPx).toBeCloseTo(2, 3);

    // 6. 45° oblique corner spawns 1 matching cylindrical pier post
    const diagWalls = [
      mkBrick('d1', 100, 100, 300, 100),
      mkBrick('d2', 300, 100, 440, 240),
    ];
    const { angledPosts: dp } = computeWallCornerJoins(diagWalls);
    expect(dp.length).toBe(1);
    expect(dp[0].x).toBe(300);
    expect(dp[0].y).toBe(100);
    expect(dp[0].material).toBe('brick');

    // 7. Story isolation: Floor 2 wall at identical corner never joins Floor 1 wall
    const lvlWalls = [
      mkBrick('f1', 100, 100, 400, 100, { level: 0 }),
      mkBrick('f2', 100, 100, 100, 400, { level: 1 }),
    ];
    const { joins: sj } = computeWallCornerJoins(lvlWalls);
    expect(sj[0].extStartPx).toBe(0);
    expect(sj[1].extStartPx).toBe(0);

    // 8. Enhanced snapToWallAnchor snaps to exact endpoint AND T-junction segment centerline
    const epSnap = snapToWallAnchor(tWalls, 14, 110, 28, 20, 0);
    expect(epSnap.snapped).toBe(true);
    expect(epSnap.kind).toBe('endpoint');
    expect(epSnap.x).toBe(0);
    expect(epSnap.y).toBe(100);

    const segSnap = snapToWallAnchor(tWalls, 450, 114, 28, 20, 0);
    expect(segSnap.snapped).toBe(true);
    expect(segSnap.kind).toBe('segment');
    expect(segSnap.x).toBe(450);
    expect(segSnap.y).toBe(100);
  });

  it('supports partial one-sided wall plastering: merge, multi-color trim, scrape, doorway split, corner wrap & 2D face pick', () => {
    // 1. One-sided plastering keeps front & back strictly independent
    let plasters = applyWallPlaster(undefined, {
      side: 'front',
      u1: 0.1,
      u2: 0.5,
      color: '#F4EFE6',
    });
    plasters = applyWallPlaster(plasters, {
      side: 'back',
      u1: 0.0,
      u2: 1.0,
      color: '#CBD8E0',
    });
    expect(plasters.length).toBe(2);
    expect(plasters.find((p) => p.side === 'front')).toMatchObject({ u1: 0.1, u2: 0.5, color: '#F4EFE6' });
    expect(plasters.find((p) => p.side === 'back')).toMatchObject({ u1: 0, u2: 1, color: '#CBD8E0' });

    // 2. Adjacent / overlapping same-color stroke on front merges cleanly into ONE seamless coat
    plasters = applyWallPlaster(plasters, {
      side: 'front',
      u1: 0.48,
      u2: 0.85,
      color: '#f4efe6',
    });
    const frontAfterMerge = plasters.filter((p) => p.side === 'front');
    expect(frontAfterMerge.length).toBe(1);
    expect(frontAfterMerge[0].u1).toBeCloseTo(0.1, 3);
    expect(frontAfterMerge[0].u2).toBeCloseTo(0.85, 3);

    // 3. Overpainting a different color right in the middle trims without overlap (zero Z-fighting!)
    plasters = applyWallPlaster(plasters, {
      side: 'front',
      u1: 0.3,
      u2: 0.6,
      color: '#D4DFD1',
    });
    const frontTri = plasters.filter((p) => p.side === 'front').sort((a, b) => a.u1 - b.u1);
    expect(frontTri.length).toBe(3);
    expect(frontTri[0]).toMatchObject({ u1: 0.1, u2: 0.3, color: '#F4EFE6' });
    expect(frontTri[1]).toMatchObject({ u1: 0.3, u2: 0.6, color: '#D4DFD1' });
    expect(frontTri[2]).toMatchObject({ u1: 0.6, u2: 0.85, color: '#F4EFE6' });

    // 4. Scraping center back band leaves back split into 2 strips and front untouched
    const scraped = removeWallPlaster(plasters, 'back', 0.25, 0.75, 0, 1)!;
    const backStrips = scraped.filter((p) => p.side === 'back').sort((a, b) => a.u1 - b.u1);
    expect(backStrips.length).toBe(2);
    expect(backStrips[0]).toMatchObject({ u1: 0, u2: 0.25 });
    expect(backStrips[1]).toMatchObject({ u1: 0.75, u2: 1 });
    expect(scraped.filter((p) => p.side === 'front').length).toBe(3);

    // 5. Scraping a custom inner box leaves 4 non-overlapping strips framing bare brick
    const full = applyWallPlaster(undefined, { side: 'front', u1: 0, u2: 1, color: '#FAF8F4' });
    const framed = removeWallPlaster(full, 'front', 0.3, 0.7, 0.25, 0.75)!;
    expect(framed.length).toBe(4);
    const totalArea = framed.reduce((s, p) => s + (p.u2 - p.u1) * ((p.v2 ?? 1) - (p.v1 ?? 0)), 0);
    expect(totalArea).toBeCloseTo(1 - 0.4 * 0.5, 3);

    // 6. Cutting a doorway into a plastered brick wall preserves plaster on both remaining halves
    const wall = {
      id: 'w_brick',
      x1: 0,
      y1: 200,
      x2: 400,
      y2: 200,
      thickness: 20,
      material: 'brick' as const,
      occlusionHz: 280,
      attenuation: 0.1,
      plasters: [{ side: 'front' as const, u1: 0, u2: 1, color: '#F4EFE6' }],
    };
    const cut = splitWallsForDoorway([wall], {
      id: 'd1',
      kind: 'doorway',
      x: 150,
      y: 190,
      w: 100,
      h: 20,
      solid: false,
    });
    expect(cut.didCut).toBe(true);
    expect(cut.walls.length).toBe(2);
    expect(cut.walls[0].plasters?.[0]).toMatchObject({ side: 'front', u1: 0, u2: 1, color: '#F4EFE6' });
    expect(cut.walls[1].plasters?.[0]).toMatchObject({ side: 'front', u1: 0, u2: 1, color: '#F4EFE6' });

    // 7. Equal-height 90° L-corner exposes vertical wall's outer ('front' = West) wrap over winner's end cap
    const lWalls = [
      { ...wall, id: 'h', x1: 100, y1: 100, x2: 400, y2: 100, plasters: undefined },
      { ...wall, id: 'v', x1: 100, y1: 100, x2: 100, y2: 400, plasters: undefined },
    ];
    const { joins } = computeWallCornerJoins(lWalls);
    expect(joins[1].outerWrapStartSide).toBe('front');
    expect(joins[1].outerWrapStartPx).toBe(20);

    // 8. 2D face picker distinguishes front (+Y for East wall) vs back (-Y) and resolves vertical bands
    const hitFront = pickWallFace2D([wall], computeWallCornerJoins([wall]).joins, 200, 218, 0);
    const hitBack = pickWallFace2D([wall], computeWallCornerJoins([wall]).joins, 200, 182, 0);
    expect(hitFront?.side).toBe('front');
    expect(hitFront?.u).toBeCloseTo(0.5, 2);
    expect(hitBack?.side).toBe('back');
    expect(resolvePlasterBandV('lower', 0.2, 0.8)).toEqual({ v1: 0, v2: 0.45 });
    expect(resolvePlasterBandV('upper', 0.2, 0.8)).toEqual({ v1: 0.45, v2: 1 });

    // 9. Portable .openfloor.json round-trip + deep clone + hex color sanitization
    const m = cloneMap(studioMap);
    m.walls = [
      {
        ...wall,
        plasters: [
          { side: 'front', u1: 0.15, u2: 0.65, v1: 0, v2: 0.45, color: '#E8DDC9' },
          { side: 'back', u1: 0, u2: 1, color: 'javascript:alert(1)' },
        ],
      },
    ];
    const parsed = parseMapFile(serializeMapFile(m));
    expect(parsed).not.toBeNull();
    const restored = applyCustomMapPatch(parsed!.patch);
    expect(restored.walls[0].plasters?.length).toBe(2);
    expect(restored.walls[0].plasters?.[0]).toMatchObject({
      side: 'front',
      u1: 0.15,
      u2: 0.65,
      v1: 0,
      v2: 0.45,
      color: '#E8DDC9',
    });
    expect(restored.walls[0].plasters?.[1].color).toBe('#F4EFE6');
  });

  it('provides steeper stone stairs, iron & single multi-color doors, single chairs, and multi-size teacher desks', () => {
    const byKind = (k: string) => FURNITURE_CATALOG.find((p) => p.kind === k);

    // 1. Steeper stone stairs with shorter runs & stone defaults
    const halfSt = byKind('stairs')!;
    const tallSt = byKind('tall_stairs')!;
    const stepSt = byKind('step_stairs')!;
    expect(halfSt.h).toBeLessThanOrEqual(112);
    expect(tallSt.h).toBeLessThanOrEqual(200);
    expect(stepSt.h).toBeLessThanOrEqual(52);
    expect(STONE_COLORS.length).toBeGreaterThanOrEqual(5);

    // 2. Iron & single doors auto-cut walls, pass isDoorKind, and ship curated colors
    for (const dk of ['single_door', 'iron_door', 'iron_double_door'] as const) {
      const p = byKind(dk)!;
      expect(p).toBeTruthy();
      expect(p.autoCutWall).toBe('door');
      expect(p.solid).toBe(false);
      expect(isDoorKind(dk)).toBe(true);
    }
    expect(DOOR_COLORS.length).toBeGreaterThanOrEqual(10);

    // Verify iron_door splits a brick wall cleanly
    const wall = {
      id: 'w_front',
      x1: 0,
      y1: 200,
      x2: 400,
      y2: 200,
      thickness: 20,
      material: 'brick' as const,
      occlusionHz: 280,
      attenuation: 0.1,
    };
    const cut = splitWallsForDoorway([wall], {
      id: 'ir1',
      kind: 'iron_door',
      x: 152,
      y: 189,
      w: 96,
      h: 22,
      color: '#2E5A88',
      solid: false,
    });
    expect(cut.didCut).toBe(true);
    expect(cut.walls.length).toBe(2);

    // 3. Standalone single chairs auto-spawn a sittable seat at their center
    for (const ck of ['single_chair', 'armchair'] as const) {
      const p = byKind(ck)!;
      expect(p).toBeTruthy();
      expect(p.solid).toBe(false);
      const seats = buildAutoSeatsForFurniture({
        id: 'c1',
        kind: ck,
        x: 100,
        y: 100,
        w: p.w,
        h: p.h,
        color: p.defaultColor,
        solid: false,
      });
      expect(seats.length).toBe(1);
      expect(seats[0].x).toBe(Math.round(100 + p.w / 2));
      expect(seats[0].y).toBe(Math.round(100 + p.h / 2));
    }

    // 4. Five distinct teacher desk presets (incl. slim stone semi-round teacher_desk) all with auto-seat & valid round-trip
    const sm = byKind('teacher_desk_sm')!;
    const md = byKind('teacher_desk')!;
    const lg = byKind('teacher_desk_lg')!;
    const lDesk = byKind('teacher_desk_l')!;
    const lec = byKind('teacher_desk_lectern')!;
    expect(md.w).toBeLessThan(sm.w);
    expect(sm.w).toBeLessThan(lg.w);
    expect(lDesk.h).toBeGreaterThan(lg.h);
    expect(lec.w).toBeGreaterThan(sm.w);

    const m = cloneMap(studioMap);
    m.furniture = [
      { id: 'f1', kind: 'iron_door', x: 100, y: 100, w: 96, h: 22, color: '#8B2E2E', solid: false },
      { id: 'f2', kind: 'iron_double_door', x: 250, y: 100, w: 168, h: 24, color: '#2E5A88', solid: false },
      { id: 'f3', kind: 'single_door', x: 450, y: 100, w: 92, h: 20, color: '#2E5E4E', solid: false },
      { id: 'f4', kind: 'single_chair', x: 120, y: 240, w: 44, h: 44, color: '#A97F56', solid: false },
      { id: 'f5', kind: 'armchair', x: 200, y: 240, w: 52, h: 52, color: '#3B424A', solid: false },
      { id: 'f6', kind: 'teacher_desk_sm', x: 300, y: 240, w: sm.w, h: sm.h, solid: true },
      { id: 'f7', kind: 'teacher_desk_lg', x: 480, y: 240, w: lg.w, h: lg.h, solid: true },
      { id: 'f8', kind: 'teacher_desk_l', x: 720, y: 240, w: lDesk.w, h: lDesk.h, solid: true },
      { id: 'f9', kind: 'teacher_desk_lectern', x: 980, y: 240, w: lec.w, h: lec.h, solid: true },
    ];
    for (const f of m.furniture.slice(5)) {
      expect(buildAutoSeatsForFurniture(f).length).toBe(1);
    }
    const restored = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    expect(restored.furniture.map((f) => f.kind)).toEqual(m.furniture.map((f) => f.kind));
  });

  it('supports independent one-sided brick colors, single painted door wall cuts, 3-flight chained stairs to Floor 2, walkable Rooftop (+6m), pantry items & tufted chrome chair', () => {
    // 1. Independent per-side brick color (`finish: 'brick'`) + non-merging across finishes + door cut preservation
    expect(BRICK_FACE_COLORS.length).toBeGreaterThanOrEqual(8);
    let coats = applyWallPlaster(undefined, {
      side: 'front',
      u1: 0,
      u2: 1,
      color: '#C9A462',
      finish: 'brick',
    });
    coats = applyWallPlaster(coats, {
      side: 'back',
      u1: 0,
      u2: 1,
      color: '#8F3E32',
      finish: 'brick',
    });
    expect(coats.length).toBe(2);
    expect(coats.find((c) => c.side === 'front')).toMatchObject({ color: '#C9A462', finish: 'brick' });
    expect(coats.find((c) => c.side === 'back')).toMatchObject({ color: '#8F3E32', finish: 'brick' });

    // Adjacent same-color plaster next to brick must stay separate finishes
    let mixed = applyWallPlaster(undefined, {
      side: 'front',
      u1: 0,
      u2: 0.5,
      color: '#E5DED2',
      finish: 'brick',
    });
    mixed = applyWallPlaster(mixed, {
      side: 'front',
      u1: 0.5,
      u2: 1,
      color: '#E5DED2',
      finish: 'plaster',
    });
    expect(mixed.length).toBe(2);

    // 2. Cutting a two-tone brick wall with single_door / iron_door / iron_double_door leaves a clean walkable gap & keeps both faces' brick finishes
    for (const doorKind of ['single_door', 'iron_door', 'iron_double_door'] as const) {
      expect(isDoorKind(doorKind)).toBe(true);
      const wall = {
        id: 'w_two_tone',
        x1: 100,
        y1: 400,
        x2: 600,
        y2: 400,
        thickness: 20,
        material: 'brick' as const,
        occlusionHz: 280,
        attenuation: 0.1,
        plasters: coats,
      };
      const wPx = doorKind === 'iron_double_door' ? 168 : 92;
      const cut = splitWallsForDoorway([wall], {
        id: `d_${doorKind}`,
        kind: doorKind,
        x: 350 - wPx / 2,
        y: 390,
        w: wPx,
        h: 20,
        rotation: 0,
        color: '#2E5A88',
        solid: false,
      });
      expect(cut.didCut).toBe(true);
      expect(cut.walls.length).toBe(2);
      expect(cut.walls[0].plasters?.find((p) => p.side === 'front')?.finish).toBe('brick');
      expect(cut.walls[1].plasters?.find((p) => p.side === 'back')?.color).toBe('#8F3E32');
    }

    // 3. Chainable 3-flight back-to-back stone stairs climb 0 -> 1.0 -> 2.0 -> 3.0m straight to Floor 2!
    expect(STAIR_FLIGHT_RISE_M).toBe(1.0);
    const flight1 = {
      id: 'st_1',
      kind: 'stairs' as const,
      x: 400,
      y: 200,
      w: 112,
      h: 96,
      rotation: 0,
      solid: false,
    };
    // Place flight 2 slightly near flight 1's top edge (+Y = 296 -> center ~344)
    const snap2 = snapStairChain([flight1], {
      id: 'st_2',
      kind: 'stairs',
      x: 406,
      y: 282,
      w: 112,
      h: 96,
      rotation: 0,
      solid: false,
    });
    expect(snap2.snapped).toBe(true);
    expect(snap2.item.y).toBe(296); // flush 0px seam right after flight 1!
    expect(snap2.item.baseElevM).toBeCloseTo(1.0, 2);
    expect(snap2.flightNumber).toBe(2);

    const snap3 = snapStairChain([flight1, snap2.item], {
      id: 'st_3',
      kind: 'stairs',
      x: 395,
      y: 380,
      w: 112,
      h: 96,
      rotation: 0,
      solid: false,
    });
    expect(snap3.snapped).toBe(true);
    expect(snap3.item.y).toBe(392); // flush 0px seam right after flight 2!
    expect(snap3.item.baseElevM).toBeCloseTo(2.0, 2);
    expect(snap3.topElevM).toBeCloseTo(LEVEL_HEIGHT_M, 2);
    expect(snap3.flightNumber).toBe(3);

    // Smooth walking elevation up all 3 chained flights & stepping onto Floor 2 (+3.0m) + Rooftop (+6.0m)
    const multi = cloneMap(studioMap);
    multi.floors = [
      { x: 0, y: 0, w: 1200, h: 1200, surface: 'stone', color: '#E3DCD0' },
      { x: 350, y: 488, w: 400, h: 300, surface: 'terrazzo', color: '#F4F0E6', level: 1 },
      { x: 350, y: 488, w: 400, h: 300, surface: 'stone', color: '#5C646D', level: 2 },
    ];
    multi.walls = [
      {
        id: 'w_f1',
        x1: 500,
        y1: 550,
        x2: 500,
        y2: 750,
        thickness: 16,
        material: 'solid',
        occlusionHz: 520,
        attenuation: 0.3,
      },
      {
        id: 'w_roof',
        x1: 620,
        y1: 550,
        x2: 620,
        y2: 750,
        thickness: 16,
        material: 'brick',
        occlusionHz: 280,
        attenuation: 0.1,
        level: 2,
        plasters: coats,
      },
    ];
    multi.furniture = [
      flight1,
      snap2.item,
      snap3.item,
      // Floor 2 -> Rooftop tall stairs (+3m -> +6m)
      { id: 'st_roof', kind: 'tall_stairs', x: 660, y: 500, w: 120, h: 192, rotation: 0, solid: false, level: 1 },
      { id: 'rt_deck', kind: 'rooftop_deck', x: 100, y: 800, w: 384, h: 288, solid: false, level: 2 },
      { id: 'rt_tank', kind: 'water_tank', x: 140, y: 840, w: 72, h: 72, solid: true, level: 2 },
      { id: 'rt_ac', kind: 'ac_unit', x: 240, y: 840, w: 78, h: 78, solid: true, level: 2 },
      // Tufted chrome chair (image-2.png) & complete Pantry (آبدارخانه) suite
      { id: 'ch_tuft', kind: 'tufted_chair', x: 160, y: 160, w: 54, h: 56, color: '#1E2023', solid: false },
      { id: 'p_cnt', kind: 'kitchen_counter', x: 100, y: 300, w: 128, h: 54, solid: true },
      { id: 'p_snk', kind: 'kitchen_sink', x: 230, y: 300, w: 120, h: 54, solid: true },
      { id: 'p_frg', kind: 'fridge', x: 355, y: 300, w: 66, h: 64, solid: true },
      { id: 'p_stv', kind: 'stove', x: 100, y: 380, w: 68, h: 56, solid: true },
      { id: 'p_sam', kind: 'samovar', x: 180, y: 380, w: 80, h: 50, solid: true },
      { id: 'p_mw', kind: 'microwave', x: 270, y: 380, w: 72, h: 48, solid: true },
      { id: 'p_cof', kind: 'coffee_machine', x: 350, y: 380, w: 76, h: 48, solid: true },
      { id: 'p_uc', kind: 'upper_cabinet', x: 100, y: 280, w: 128, h: 32, solid: false },
      { id: 'p_dt', kind: 'dining_table', x: 180, y: 480, w: 112, h: 68, solid: true },
    ];

    expect(getFloorElevation(multi, 456, 248, 0.2)).toBeCloseTo(0.5, 1);
    expect(getFloorElevation(multi, 456, 344, 1.2)).toBeCloseTo(1.5, 1);
    expect(getFloorElevation(multi, 456, 440, 2.2)).toBeCloseTo(2.5, 1);
    expect(getFloorElevation(multi, 456, 520, 2.95)).toBeCloseTo(3.0, 2);
    // Floor 2 -> Rooftop climb
    expect(getFloorElevation(multi, 720, 596, 4.2)).toBeCloseTo(4.5, 1);
    expect(getFloorElevation(multi, 456, 520, 5.9)).toBeCloseTo(6.0, 2);
    expect(getFloorElevation(multi, 250, 920, 5.8)).toBeCloseTo(6.0, 2); // rooftop_deck
    expect(elevationToStoryLevel(0.2)).toBe(0);
    expect(elevationToStoryLevel(3.0)).toBe(1);
    expect(elevationToStoryLevel(6.0)).toBe(2);

    // Rooftop collision isolation: Floor-1 wall at x=500 does not block on rooftop (level 2), while roof wall at x=620 does!
    expect(isPointWalkable(multi, 500, 620, 14, 2)).toBe(true);
    expect(isPointWalkable(multi, 620, 620, 14, 2)).toBe(false);
    expect(isPointWalkable(multi, 620, 620, 14, 0)).toBe(true);

    // Auto-seats for tufted_chair (1 centered) & pantry dining_table (2)
    expect(buildAutoSeatsForFurniture(multi.furniture.find((f) => f.id === 'ch_tuft')!).length).toBe(1);
    expect(buildAutoSeatsForFurniture(multi.furniture.find((f) => f.id === 'p_dt')!).length).toBe(2);
    expect(FURNITURE_CATALOG.filter((p) => p.category === 'pantry').length).toBe(9);

    // Full v2 `.openfloor.json` serialization round-trip preserves level: 2, finish: 'brick', baseElevM & all 13 new kinds!
    const json = serializeMapFile(multi);
    const parsed = parseMapFile(json);
    expect(parsed).not.toBeNull();
    const rt = applyCustomMapPatch(parsed!.patch);
    expect(rt.floors[2].level).toBe(2);
    expect(rt.walls.find((w) => w.id === 'w_roof')?.level).toBe(2);
    expect(rt.walls.find((w) => w.id === 'w_roof')?.plasters?.[0].finish).toBe('brick');
    expect(rt.furniture.find((f) => f.id === 'st_3')?.baseElevM).toBeCloseTo(2.0, 2);
    expect(rt.furniture.map((f) => f.kind)).toEqual(multi.furniture.map((f) => f.kind));
  });

  it('provides a walkable 1-step stone teacher dais (stone_dais) at +0.22m across all story levels with desk-on-top priority', () => {
    const preset = FURNITURE_CATALOG.find((p) => p.kind === 'stone_dais');
    expect(preset).toBeDefined();
    expect(preset!.category).toBe('school');
    expect(preset!.solid).toBe(false);
    expect(STONE_DAIS_HEIGHT_M).toBeCloseTo(0.22, 3);

    const m = cloneMap(studioMap);
    m.floors = [
      { x: 0, y: 0, w: 1200, h: 1200, surface: 'terrazzo', color: '#F4F0E6' },
      { x: 100, y: 100, w: 600, h: 600, surface: 'terrazzo', color: '#F4F0E6', level: 1 },
      { x: 100, y: 100, w: 600, h: 600, surface: 'stone', color: '#5C646D', level: 2 },
    ];
    m.furniture = [
      { id: 'dais_f1', kind: 'stone_dais', x: 200, y: 200, w: 224, h: 112, color: '#C9C3B8', solid: false },
      { id: 'desk_on_dais', kind: 'teacher_desk', x: 238, y: 226, w: 148, h: 60, solid: true },
      { id: 'dais_f2', kind: 'stone_dais', x: 200, y: 400, w: 224, h: 112, color: '#9E9A93', solid: false, level: 1 },
      { id: 'dais_rf', kind: 'stone_dais', x: 460, y: 400, w: 224, h: 112, color: '#C9C3B8', solid: false, level: 2 },
    ];
    m.seats = [];

    // Ground floor single-step rise (0 -> 0.22m), outside stays 0m
    expect(getFloorElevation(m, 312, 256, 0)).toBeCloseTo(0.22, 3);
    expect(getFloorElevation(m, 312, 256, undefined, 0)).toBeCloseTo(0.22, 3);
    expect(getFloorElevation(m, 150, 150, 0)).toBe(0);
    // Floor 2 & Rooftop single-step rise without teleporting ground-floor avatar
    expect(getFloorElevation(m, 312, 456, 0)).toBe(0);
    expect(getFloorElevation(m, 312, 456, 3.0)).toBeCloseTo(3.22, 3);
    expect(getFloorElevation(m, 572, 456, 6.0)).toBeCloseTo(6.22, 3);
    // Teacher desk sitting on top of the stone dais gets hit-test priority over the low dais surface
    expect(hitTestMapElement(m, 312, 256, 'all', 0)).toEqual({ kind: 'furniture', id: 'desk_on_dais' });
    expect(hitTestMapElement(m, 210, 210, 'all', 0)).toEqual({ kind: 'furniture', id: 'dais_f1' });

    // Round-trip through v2 `.openfloor.json`
    const rt = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    expect(rt.furniture.find((f) => f.id === 'dais_f1')?.kind).toBe('stone_dais');
    expect(rt.furniture.find((f) => f.id === 'dais_f2')?.level).toBe(1);
    expect(rt.furniture.find((f) => f.id === 'dais_rf')?.level).toBe(2);

    // 4-corner free resizing via resolveResizableBounds + captureRoomResizeSnapshot + computeResizedRoomFromSnapshot
    const bounds = resolveResizableBounds(m, { kind: 'furniture', id: 'dais_f1' });
    expect(bounds).not.toBeNull();
    expect(bounds!.furnitureId).toBe('dais_f1');
    const snap = captureRoomResizeSnapshot(m, bounds!);
    expect(snap).not.toBeNull();
    const resizedRect = computeResizedRect(snap!.origRect, 'se', 560, 380, {
      minW: 28,
      minH: 28,
      maxW: 2400,
      maxH: 2400,
      mapW: m.width,
      mapH: m.height,
    });
    const out = computeResizedRoomFromSnapshot(snap!, resizedRect);
    const updatedDais = out.furniture.find((f) => f.id === 'dais_f1')!;
    expect(updatedDais.x).toBe(200);
    expect(updatedDais.y).toBe(200);
    expect(updatedDais.w).toBe(360);
    expect(updatedDais.h).toBe(180);
    // Walkable elevation tracks the newly resized custom bounds
    const mResized = { ...m, furniture: out.furniture };
    expect(getFloorElevation(mResized, 520, 350, 0)).toBeCloseTo(0.22, 3);
  });

  it('provides full-size student tablet-arm chair (tablet_chair), slimmed single chairs, and narrower yet walkable single doors', () => {
    const tablet = FURNITURE_CATALOG.find((p) => p.kind === 'tablet_chair');
    expect(tablet).toBeDefined();
    expect(tablet!.category).toBe('school');
    expect(tablet!.solid).toBe(false);
    expect(tablet!.autoSeats).toBe(1);
    expect(tablet!.w).toBeGreaterThanOrEqual(48);
    expect(tablet!.h).toBeGreaterThanOrEqual(52);
    expect(buildAutoSeatsForFurniture({
      id: 'c_tablet_chair',
      kind: 'tablet_chair',
      x: 200,
      y: 200,
      w: tablet!.w,
      h: tablet!.h,
      solid: false,
    }).length).toBe(1);

    // Other standalone chairs stay compact & proportional
    for (const ck of ['single_chair', 'armchair', 'tufted_chair'] as const) {
      const p = FURNITURE_CATALOG.find((it) => it.kind === ck)!;
      expect(p.w).toBeLessThanOrEqual(42);
      expect(p.h).toBeLessThanOrEqual(42);
      const auto = buildAutoSeatsForFurniture({
        id: `c_${ck}`,
        kind: ck,
        x: 200,
        y: 200,
        w: p.w,
        h: p.h,
        solid: false,
      });
      expect(auto.length).toBe(1);
    }

    // Single doors are noticeably slimmer while remaining smoothly walkable through a 20px brick wall
    const singleDoor = FURNITURE_CATALOG.find((p) => p.kind === 'single_door')!;
    const ironDoor = FURNITURE_CATALOG.find((p) => p.kind === 'iron_door')!;
    const doorway = FURNITURE_CATALOG.find((p) => p.kind === 'doorway')!;
    expect(singleDoor.w).toBeLessThan(72);
    expect(ironDoor.w).toBeLessThan(75);
    expect(doorway.w).toBeLessThan(82);

    const wall = {
      id: 'w_brick',
      x1: 100,
      y1: 300,
      x2: 500,
      y2: 300,
      thickness: 20,
      material: 'brick' as const,
      occlusionHz: 280,
      attenuation: 0.1,
    };
    const cut = splitWallsForDoorway([wall], {
      id: 'd_slim',
      kind: 'single_door',
      x: 300 - singleDoor.w / 2,
      y: 290,
      w: singleDoor.w,
      h: singleDoor.h,
      solid: false,
    });
    expect(cut.didCut).toBe(true);
    const m = cloneMap(studioMap);
    m.walls = cut.walls;
    m.furniture = [
      cut.door,
      { id: 'tc_1', kind: 'tablet_chair', x: 180, y: 180, w: tablet!.w, h: tablet!.h, color: '#1648A0', accent: '#BE7F4C', solid: false },
    ];
    // Avatar (default AVATAR_RADIUS = 20) walks cleanly right through the center of the slim single_door!
    const pos = resolveCollisions(m, 300, 300);
    expect(Math.hypot(pos.x - 300, pos.y - 300)).toBeLessThan(0.5);

    // Round-trip tablet_chair in `.openfloor.json`
    const rt = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    expect(rt.furniture.find((f) => f.id === 'tc_1')?.kind).toBe('tablet_chair');
  });

  it('supports 3 radiator sizes, slimmer stone teacher_desk, free-size whiteboard, and strictly wall-only free-size window', () => {
    // 1. Three ascending radiator sizes + wall/under-window snapping on front & back faces
    const radSm = FURNITURE_CATALOG.find((p) => p.kind === 'radiator_sm')!;
    const radMd = FURNITURE_CATALOG.find((p) => p.kind === 'radiator_md')!;
    const radLg = FURNITURE_CATALOG.find((p) => p.kind === 'radiator_lg')!;
    expect(radSm && radMd && radLg).toBeTruthy();
    expect(isRadiatorKind(radSm.kind)).toBe(true);
    expect(isRadiatorKind(radMd.kind)).toBe(true);
    expect(isRadiatorKind(radLg.kind)).toBe(true);
    expect(radSm.w).toBeLessThan(radMd.w);
    expect(radMd.w).toBeLessThan(radLg.w);
    expect(RADIATOR_COLORS.length).toBeGreaterThanOrEqual(4);

    const winWall = {
      id: 'win_u_test',
      x1: 100,
      y1: 200,
      x2: 360,
      y2: 200,
      thickness: 20,
      material: 'glass' as const,
      occlusionHz: 1150,
      attenuation: 0.52,
    };
    const radFront = snapWallMountToWall(
      [winWall],
      { id: 'r1', kind: 'radiator_md', x: 200, y: 218, w: radMd.w, h: radMd.h, solid: false },
      { allowWindowWalls: true },
    );
    expect(radFront.snapped).toBe(true);
    expect(radFront.side).toBe('front');
    expect(radFront.item.y + radFront.item.h / 2).toBeGreaterThan(200);

    const radBack = snapWallMountToWall(
      [winWall],
      { id: 'r2', kind: 'radiator_sm', x: 200, y: 176, w: radSm.w, h: radSm.h, solid: false },
      { allowWindowWalls: true },
    );
    expect(radBack.snapped).toBe(true);
    expect(radBack.side).toBe('back');
    expect(radBack.item.y + radBack.item.h / 2).toBeLessThan(200);

    // 2. Slimmer stone semi-round teacher_desk
    const tDesk = FURNITURE_CATALOG.find((p) => p.kind === 'teacher_desk')!;
    expect(tDesk.w).toBeLessThanOrEqual(80);
    expect(tDesk.h).toBeLessThanOrEqual(42);
    expect(STONE_COLORS.some((c) => c.hex.toUpperCase() === tDesk.defaultColor.toUpperCase())).toBe(true);
    const cls = getMap('classroom');
    const clsDesk = cls.furniture.find((f) => f.id === 'cls_teacher_desk')!;
    expect(clsDesk.w).toBeLessThan(130);
    expect(clsDesk.color?.toUpperCase()).toBe('#CEC8BD');

    // 3. Free-size magnetic whiteboard flush on wall with exact custom width, height & mountY
    expect(WHITEBOARD_COLORS.length).toBeGreaterThanOrEqual(4);
    const brickWall = {
      id: 'w_brick_main',
      x1: 100,
      y1: 400,
      x2: 500,
      y2: 400,
      thickness: 20,
      material: 'brick' as const,
      occlusionHz: 280,
      attenuation: 0.1,
      color: '#A84E3A',
      heightM: 3.1,
      plasters: [{ side: 'front' as const, u1: 0, u2: 1, color: '#F4EFE6' }],
    };
    const board = computeWallMountedBoardItem({
      id: 'wb_custom',
      wall: brickWall,
      side: 'front',
      u1: 0.2,
      u2: 0.7,
      heightM: 1.45,
      mountY: 0.85,
      color: '#F7F9FB',
    });
    expect(board.kind).toBe('free_whiteboard');
    expect(board.w).toBeCloseTo(200, 0);
    expect(board.heightM).toBe(1.45);
    expect(board.mountY).toBe(0.85);
    expect(board.y + board.h / 2).toBeGreaterThan(400 + 10);

    // 4. Strictly wall-only free-size window cutter & in-place width resizing
    expect(WINDOW_FRAME_COLORS.length).toBeGreaterThanOrEqual(5);
    expect(isWallWindowTarget(brickWall)).toBe(true);
    expect(isWallWindowTarget(winWall)).toBe(false);
    const rejectedMissing = insertFreeWallWindow([brickWall], 'missing_wall', 50, 150);
    expect(rejectedMissing.ok).toBe(false);
    expect(rejectedMissing.windowWall).toBeNull();
    expect(rejectedMissing.walls).toHaveLength(1);

    const hedgeWall = {
      id: 'w_hedge',
      x1: 0,
      y1: 0,
      x2: 300,
      y2: 0,
      thickness: 20,
      material: 'hedge' as const,
      occlusionHz: 780,
      attenuation: 0.42,
    };
    const rejectedHedge = insertFreeWallWindow([hedgeWall], 'w_hedge', 40, 180);
    expect(rejectedHedge.ok).toBe(false);
    expect(rejectedHedge.walls).toHaveLength(1);

    const cut = insertFreeWallWindow([brickWall], 'w_brick_main', 120, 260, {
      winSillM: 0.95,
      winHeightM: 1.35,
      winFrameColor: '#24272B',
    });
    expect(cut.ok).toBe(true);
    expect(cut.walls).toHaveLength(3);
    const created = cut.windowWall!;
    expect(created.id.startsWith('win_u_')).toBe(true);
    expect(created.thickness).toBe(20);
    expect(created.winBaseMaterial).toBe('brick');
    expect(created.winSillM).toBe(0.95);
    expect(created.winHeightM).toBe(1.35);
    expect(created.winFrameColor).toBe('#24272B');
    expect(Math.hypot(created.x2 - created.x1, created.y2 - created.y1)).toBe(140);
    // Remapped one-sided plaster preserved across left stub, window knee/header, and right stub
    expect(cut.walls[0].plasters?.length).toBe(1);
    expect(cut.walls[1].plasters?.length).toBe(1);
    expect(cut.walls[2].plasters?.length).toBe(1);

    // Resize window wider from 140px -> 220px seamlessly shrinking collinear brick neighbor stubs
    const widened = resizeWindowWallWidth(cut.walls, created.id, 220);
    const wWin = widened.find((w) => w.id === created.id)!;
    expect(Math.hypot(wWin.x2 - wWin.x1, wWin.y2 - wWin.y1)).toBe(220);
    const totalLen = widened.reduce((acc, w) => acc + Math.hypot(w.x2 - w.x1, w.y2 - w.y1), 0);
    expect(totalLen).toBe(400);

    // Full `.openfloor.json` serialization round-trip preserves all new properties
    const m = cloneMap(studioMap);
    m.walls = widened;
    m.furniture = [radFront.item, board];
    const rt = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    const rtWin = rt.walls.find((w) => w.id === created.id)!;
    expect(rtWin.winSillM).toBe(0.95);
    expect(rtWin.winHeightM).toBe(1.35);
    expect(rtWin.winBaseMaterial).toBe('brick');
    expect(rtWin.winFrameColor).toBe('#24272B');
    const rtBoard = rt.furniture.find((f) => f.id === 'wb_custom')!;
    expect(rtBoard.kind).toBe('free_whiteboard');
    expect(rtBoard.heightM).toBe(1.45);
    expect(rtBoard.mountY).toBe(0.85);
    expect(rt.furniture.find((f) => f.id === 'r1')?.kind).toBe('radiator_md');
  });

  it('supports raised school floor plinths (elevM), wall footings, stacked dais/stairs, auto-matched step_stairs & round-trip persistence', () => {
    expect(FLOOR_ELEV_PRESETS.some((p) => Math.abs(p.value - 0.3) < 0.01)).toBe(true);
    expect(FLOOR_ELEV_PRESETS.some((p) => Math.abs(p.value - 0.45) < 0.01)).toBe(true);

    const m = cloneMap(studioMap);
    // Keep index 0 yard at 0m, add a raised 3-step (+0.45m) school room, lawn, pool, F2 & rooftop slabs
    const room = buildRoomElements({
      x: 400,
      y: 400,
      w: 500,
      h: 360,
      wallMaterial: 'brick',
      floorPresetIdx: 0,
      doorSide: 'south',
      withDoorFrame: true,
      withWindows: false,
      withPrivateZone: false,
      roomName: 'School Hall',
      level: 0,
      elevM: 0.45,
    });
    expect(room.floor.elevM).toBe(0.45);
    m.floors = [
      m.floors[0],
      room.floor,
      { id: 'fl_lawn', x: 100, y: 100, w: 200, h: 200, surface: 'grass', color: '#789A56' },
      { id: 'fl_pool', x: 100, y: 360, w: 120, h: 120, surface: 'water', color: '#4E98A0' },
      { id: 'fl_f2', x: 400, y: 400, w: 500, h: 360, surface: 'terrazzo', color: '#E2DDD4', level: 1, elevM: 0.45 },
      { id: 'fl_roof', x: 400, y: 400, w: 500, h: 360, surface: 'stone', color: '#C8C3B8', level: 2, elevM: 0.45 },
    ];
    m.walls = [...room.walls];

    // Yard stays at 0m; ground school floor rises to 0.45m; F2 & rooftop sit flush above the 0.45 + 2.92 = 3.37m ground walls
    const s1 = getStoryBaseY(m, 1);
    const s2 = getStoryBaseY(m, 2);
    expect(s1).toBeCloseTo(3.37, 3);
    expect(s2).toBeCloseTo(6.37, 3);
    expect(getFloorElevation(m, 200, 200, 0)).toBeCloseTo(0, 3);
    expect(getFloorElevation(m, 650, 580, 0)).toBeCloseTo(0.45, 3);
    expect(getFloorElevation(m, 650, 580, s1)).toBeCloseTo(s1 + 0.45, 3);
    expect(getFloorElevation(m, 650, 580, s2)).toBeCloseTo(s2 + 0.45, 3);
    expect(elevationToStoryLevel(0.45)).toBe(0);
    expect(elevationToStoryLevel(3.45)).toBe(1);
    expect(elevationToStoryLevel(6.45)).toBe(2);

    // Perimeter & interior walls of raised school rise to 0.45m; perpendicular yard fence stays at 0m
    expect(getFloorSlabBaseElevation(m, 400, 580, 0, 12)).toBeCloseTo(0.45, 3);
    for (const w of room.walls) {
      expect(getWallBaseElevation(m, w)).toBeCloseTo(0.45, 3);
    }
    expect(
      getWallBaseElevation(m, { x1: 400, y1: 400, x2: 200, y2: 400, level: 0 }),
    ).toBeCloseTo(0, 3);

    // Stone dais & interior flight stairs stack cleanly on top of the +0.45m classroom floor
    m.furniture = [
      { id: 'dais_1', kind: 'stone_dais', x: 460, y: 440, w: 180, h: 90, solid: false, level: 0 },
      { id: 'st_in', kind: 'stairs', x: 740, y: 440, w: 80, h: 120, solid: false, level: 0, baseElevM: 0 },
      // Entrance 3-step stairs placed right at north yard edge (slightly overlapping top edge of slab)
      { id: 'entry_steps', kind: 'step_stairs', x: 580, y: 350, w: 140, h: 60, solid: false, level: 0, heightM: 0.45 },
    ];
    expect(getFloorElevation(m, 550, 485, 0.45)).toBeCloseTo(0.45 + STONE_DAIS_HEIGHT_M, 3);
    expect(getFloorElevation(m, 780, 500, 0.8)).toBeCloseTo(0.45 + STAIR_FLIGHT_RISE_M * 0.5, 2);

    // Smooth entry stair ramp from yard (y=350 -> 0m) up through midpoint (y=380 -> 0.225m) to raised floor (y=410 -> 0.45m)
    expect(getFloorElevation(m, 650, 350, 0)).toBeCloseTo(0, 2);
    expect(getFloorElevation(m, 650, 380, 0.2)).toBeCloseTo(0.225, 2);
    expect(getFloorElevation(m, 650, 404, 0.38)).toBeCloseTo(0.405, 2);
    expect(getFloorElevation(m, 650, 430, 0.45)).toBeCloseTo(0.45, 2);

    // Auto-match detects adjacent raised floor elevation (and returns null far away in the yard)
    expect(
      findAdjacentRaisedFloorElev(m.floors, { x: 580, y: 330, w: 140, h: 56, level: 0 }),
    ).toBeCloseTo(0.45, 2);
    expect(
      findAdjacentRaisedFloorElev(m.floors, { x: 100, y: 800, w: 140, h: 56, level: 0 }),
    ).toBeNull();

    // Bulk helper raises all non-grass/non-water building slabs uniformly across levels 0/1/2
    const raised2 = setSchoolBuildingElevation(m.floors, 0.3);
    expect(raised2.count).toBe(3); // room.floor, fl_f2, fl_roof (excludes base yard, lawn, pool)
    expect(raised2.floors[0].elevM).toBeUndefined();
    expect(raised2.floors[1].elevM).toBe(0.3);
    expect(raised2.floors[2].elevM).toBeUndefined(); // grass
    expect(raised2.floors[3].elevM).toBeUndefined(); // water
    expect(raised2.floors[4].elevM).toBe(0.3);
    expect(raised2.floors[5].elevM).toBe(0.3);

    const reset = setSchoolBuildingElevation(raised2.floors, 0);
    expect(reset.floors[1].elevM).toBeUndefined();

    // `.openfloor.json` serialization & patch round-trip preserves `FloorRegion.elevM` & `step_stairs.heightM`
    const rt = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    expect(rt.floors[1].elevM).toBe(0.45);
    expect(rt.floors[4].elevM).toBe(0.45);
    expect(rt.floors[5].elevM).toBe(0.45);
    expect(rt.floors[2].elevM).toBeUndefined();
    expect(rt.furniture.find((f) => f.id === 'entry_steps')?.heightM).toBe(0.45);
  });

  it('levels all walls uniformly via WallSegment.baseElevM and renders continuous overhead door lintel walls', () => {
    const m = cloneMap(studioMap);
    m.floors = [m.floors[0]]; // NO raised FloorRegion slabs at all!
    m.walls = [
      {
        id: 'w_brick',
        x1: 400,
        y1: 200,
        x2: 400,
        y2: 600,
        thickness: 20,
        material: 'brick',
        heightM: 3.6,
        occlusionHz: 280,
        attenuation: 0.1,
        plasters: [{ side: 'front', u1: 0, u2: 1, v1: 0, v2: 1, color: '#F4EFE6' }],
      },
      {
        id: 'w_hedge',
        x1: 100,
        y1: 100,
        x2: 260,
        y2: 100,
        thickness: 18,
        material: 'hedge',
        occlusionHz: 1800,
        attenuation: 0.72,
      },
    ];

    // Raise all building walls uniformly by 3 steps (+0.45m), leaving yard hedge at 0m by default
    const leveled = setAllWallsBaseElevation(m.walls, 0.45);
    expect(leveled.count).toBe(1);
    expect(leveled.walls[0].baseElevM).toBe(0.45);
    expect(leveled.walls[1].baseElevM).toBeUndefined();
    m.walls = leveled.walls;

    expect(getWallBaseElevation(m, m.walls[0])).toBeCloseTo(0.45, 3);
    expect(getWallMountBaseElevation(m, 408, 400, 0, 22)).toBeCloseTo(0.45, 3);
    expect(getWallMountBaseElevation(m, 180, 100, 0, 22)).toBeCloseTo(0, 3);

    // Cut a single_door into the raised 3.6m brick wall -> preserves baseElevM on both stubs
    const rawDoor = {
      id: 'd1',
      kind: 'single_door' as const,
      x: 367,
      y: 390,
      w: 66,
      h: 20,
      rotation: Math.PI / 2,
      solid: false,
    };
    const cut = splitWallsForDoorway(m.walls, rawDoor);
    expect(cut.didCut).toBe(true);
    const brickStubs = cut.walls.filter((w) => w.material === 'brick');
    expect(brickStubs.length).toBe(2);
    expect(brickStubs[0].baseElevM).toBe(0.45);
    expect(brickStubs[1].baseElevM).toBe(0.45);

    // Door lintel helper restores the continuous brick header + one-sided interior plaster ABOVE the door!
    const doorBase = getWallMountBaseElevation({ floors: m.floors, walls: cut.walls }, 400, 400, 0, 56);
    expect(doorBase).toBeCloseTo(0.45, 3);
    const lintel = findDoorFlankingWallLintel(cut.walls, cut.door, doorBase, (wl) =>
      getWallBaseElevation(m, wl),
    );
    expect(lintel).not.toBeNull();
    expect(lintel!.material).toBe('brick');
    expect(lintel!.spanPx).toBeCloseTo(66, 0);
    expect(lintel!.botYRelM).toBeCloseTo(getDoorHeaderBottomM('single_door'), 3);
    expect(lintel!.topYRelM).toBeCloseTo(3.6, 2);
    expect(lintel!.coats.length).toBe(1);
    expect(lintel!.coats[0].color).toBe('#F4EFE6');

    // Iron double door keeps forged transom grille unobstructed (lintel starts at 2.96m -> 3.60m)
    const gateStubs = [
      { id: 'g1', x1: 8736, y1: 8544, x2: 8736, y2: 8259, thickness: 20, material: 'brick' as const, heightM: 3.6, baseElevM: 0.45, occlusionHz: 280, attenuation: 0.1 },
      { id: 'g2', x1: 8736, y1: 8725, x2: 8736, y2: 9763, thickness: 20, material: 'brick' as const, heightM: 3.6, baseElevM: 0.45, occlusionHz: 280, attenuation: 0.1 },
    ];
    const gateLintel = findDoorFlankingWallLintel(
      gateStubs,
      { kind: 'iron_double_door', x: 8652, y: 8629, w: 168, h: 24, rotation: Math.PI / 2 },
      0.45,
      (wl) => wl.baseElevM ?? 0,
    );
    expect(gateLintel).not.toBeNull();
    expect(gateLintel!.spanPx).toBe(181); // seamlessly bridges 8544..8725!
    expect(gateLintel!.botYRelM).toBeCloseTo(2.96, 2);
    expect(gateLintel!.topYRelM).toBeCloseTo(3.6, 2);

    // Opposite door rotation flips plaster coat side cleanly
    const flippedLintel = findDoorFlankingWallLintel(
      cut.walls,
      { ...cut.door, rotation: -Math.PI / 2 },
      doorBase,
      (wl) => getWallBaseElevation(m, wl),
    );
    expect(flippedLintel!.coats[0].side).toBe('back');

    // Freestanding door with no flanking wall gets no lintel
    expect(
      findDoorFlankingWallLintel(
        cut.walls,
        { kind: 'single_door', x: 1200, y: 1200, w: 66, h: 20, rotation: 0 },
        0,
        () => 0,
      ),
    ).toBeNull();

    // `.openfloor.json` round-trip preserves WallSegment.baseElevM
    m.walls = cut.walls;
    const rt = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    expect(rt.walls.find((w) => w.material === 'brick')?.baseElevM).toBe(0.45);
    expect(setAllWallsBaseElevation(rt.walls, 0).walls.every((w) => w.baseElevM === undefined)).toBe(true);
  });

  it('provides free-size adjustable-height stage (free_stage, default 3 steps = 0.45m) & adjustable stone_dais with 4-corner resize & step_stairs auto-match', () => {
    const preset = FURNITURE_CATALOG.find((p) => p.kind === 'free_stage');
    expect(preset).toBeDefined();
    expect(preset!.solid).toBe(false);
    expect(DEFAULT_FREE_STAGE_HEIGHT_M).toBeCloseTo(0.45, 3);
    expect(isDaisOrStageKind('free_stage')).toBe(true);
    expect(isDaisOrStageKind('stone_dais')).toBe(true);
    expect(isDaisOrStageKind('table')).toBe(false);

    // Defaults & custom heights (including 1-step 0.15m!)
    expect(getDaisHeightM({ kind: 'free_stage' })).toBeCloseTo(0.45, 3);
    expect(getDaisHeightM({ kind: 'stone_dais' })).toBeCloseTo(0.22, 3);
    expect(getDaisHeightM({ kind: 'free_stage', heightM: 0.6 })).toBeCloseTo(0.6, 3);
    expect(getDaisHeightM({ kind: 'stone_dais', heightM: 0.15 })).toBeCloseTo(0.15, 3);

    const m = cloneMap(studioMap);
    m.floors = [
      m.floors[0],
      { id: 'fl_hall', x: 600, y: 200, w: 300, h: 300, surface: 'terrazzo', color: '#E2DDD4', elevM: 0.45 },
    ];
    m.furniture = [
      { id: 'st_yard', kind: 'free_stage', x: 180, y: 200, w: 140, h: 90, color: '#C9C3B8', solid: false, heightM: 0.45 },
      { id: 'st_low', kind: 'free_stage', x: 180, y: 360, w: 96, h: 72, color: '#B68A5C', solid: false, heightM: 0.15 },
      { id: 'st_inside', kind: 'free_stage', x: 650, y: 260, w: 120, h: 80, color: '#C9C3B8', solid: false, heightM: 0.3 },
      { id: 'lect_on_stage', kind: 'teacher_desk_lectern', x: 220, y: 220, w: 60, h: 40, solid: true },
    ];

    // Walkable elevations match yard 0.45m (3 steps), 0.15m (1 step), and stacked 0.45 + 0.30 = 0.75m
    expect(getFloorElevation(m, 250, 245, 0)).toBeCloseTo(0.45, 3);
    expect(getFloorElevation(m, 228, 396, 0)).toBeCloseTo(0.15, 3);
    expect(getFloorElevation(m, 710, 300, 0.45)).toBeCloseTo(0.75, 3);

    // 4-corner resize support works on free_stage; furniture sitting on top wins hit-testing
    const bounds = resolveResizableBounds(m, { kind: 'furniture', id: 'st_yard' });
    expect(bounds).not.toBeNull();
    expect(bounds!.furnitureId).toBe('st_yard');
    expect(hitTestMapElement(m, 250, 240, 'all', 0)).toEqual({ kind: 'furniture', id: 'lect_on_stage' });
    expect(hitTestMapElement(m, 190, 210, 'all', 0)).toEqual({ kind: 'furniture', id: 'st_yard' });

    // step_stairs placed next to a yard free_stage auto-matches its exact 0.45m (3-step) height
    expect(
      findAdjacentRaisedFloorElev(
        m.floors,
        { x: 200, y: 298, w: 100, h: 44, level: 0 },
        56,
        m.furniture,
      ),
    ).toBeCloseTo(0.45, 2);

    // `.openfloor.json` round-trip preserves free_stage & 1-step 0.15m height without clamping to 0.25!
    const rt = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    expect(rt.furniture.find((f) => f.id === 'st_yard')?.kind).toBe('free_stage');
    expect(rt.furniture.find((f) => f.id === 'st_yard')?.heightM).toBe(0.45);
    expect(rt.furniture.find((f) => f.id === 'st_low')?.heightM).toBe(0.15);
  });

  it('supports slim adjustable-height brick pillars and rich outdoor/indoor floor surfaces incl. football_turf', () => {
    const pillarPreset = FURNITURE_CATALOG.find((p) => p.kind === 'pillar');
    expect(pillarPreset).toBeDefined();
    expect(pillarPreset!.w).toBe(20);
    expect(pillarPreset!.h).toBe(20);
    expect(pillarPreset!.defaultColor).toBe(DEFAULT_PILLAR_BRICK_COLOR);

    expect(getPillarHeightM({})).toBe(DEFAULT_PILLAR_HEIGHT_M);
    expect(getPillarHeightM({ heightM: 3.6 })).toBe(3.6);
    expect(getPillarHeightM({ heightM: 6.2 })).toBe(6.2);
    expect(getPillarHeightM({ heightM: 9.0 })).toBe(6.5);
    expect(getPillarHeightM({ heightM: 0.45 })).toBe(0.8);

    // Rich floor preset catalog includes vivid football pitch, sport courts, asphalt, brick pavers, ceramic, marble, concrete
    expect(FLOOR_PRESETS.length).toBeGreaterThanOrEqual(24);
    const pitchPreset = FLOOR_PRESETS.find((fp) => fp.surface === 'football_turf');
    expect(pitchPreset).toBeDefined();
    expect(isOutdoorGroundSurface('football_turf')).toBe(true);
    expect(isOutdoorGroundSurface('sport_court')).toBe(true);
    expect(isOutdoorGroundSurface('asphalt')).toBe(true);
    expect(isOutdoorGroundSurface('cement_tile')).toBe(true);
    expect(isOutdoorGroundSurface('ceramic')).toBe(false);
    expect(isOutdoorGroundSurface('marble')).toBe(false);

    const m = cloneMap(getMap('blank'));
    m.walls = [
      {
        id: 'w1',
        x1: 200,
        y1: 200,
        x2: 900,
        y2: 200,
        thickness: 20,
        material: 'brick',
        heightM: 3.6,
        occlusionHz: 320,
        attenuation: 0.48,
      },
      {
        id: 'w2',
        x1: 200,
        y1: 200,
        x2: 200,
        y2: 320,
        thickness: 20,
        material: 'half',
        heightM: 1.2,
        occlusionHz: 1800,
        attenuation: 0.14,
      },
    ];
    // Dominant height ignores low half-wall dividers and snaps right to the 3.6m school brick wall
    expect(getDominantWallHeightM(m.walls, 0)).toBe(3.6);

    const newSurfaces = [
      'football_turf',
      'sport_court',
      'asphalt',
      'cement_tile',
      'brick_paver',
      'ceramic',
      'marble',
      'concrete',
    ] as const;
    m.floors = [
      m.floors[0],
      ...newSurfaces.map((surface, i) => ({
        id: `fl_${surface}`,
        x: 100 + i * 240,
        y: 120,
        w: 200,
        h: 140,
        surface,
        color: '#2B8C45',
        accentColor: '#217036',
      })),
    ];

    // Raising the school building keeps outdoor football turf, sport court, and asphalt at yard level (0m)
    const lifted = setSchoolBuildingElevation(m.floors, 0.45);
    expect(lifted.floors.find((f) => f.surface === 'football_turf')?.elevM).toBeUndefined();
    expect(lifted.floors.find((f) => f.surface === 'sport_court')?.elevM).toBeUndefined();
    expect(lifted.floors.find((f) => f.surface === 'asphalt')?.elevM).toBeUndefined();
    expect(lifted.floors.find((f) => f.surface === 'cement_tile')?.elevM).toBeUndefined();
    expect(lifted.floors.find((f) => f.surface === 'ceramic')?.elevM).toBe(0.45);
    expect(lifted.floors.find((f) => f.surface === 'marble')?.elevM).toBe(0.45);
    expect(lifted.floors.find((f) => f.surface === 'brick_paver')?.elevM).toBe(0.45);
    expect(lifted.floors.find((f) => f.surface === 'concrete')?.elevM).toBe(0.45);
    expect(lifted.count).toBe(4);

    // Tall brick pillar (5.4m) + all new floor surfaces round-trip cleanly through `.openfloor.json`
    m.furniture = [
      {
        id: 'pil_tall',
        kind: 'pillar',
        x: 400,
        y: 400,
        w: 20,
        h: 20,
        color: '#8F3E32',
        heightM: 5.4,
        solid: true,
      },
    ];
    const rt = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    for (const surface of newSurfaces) {
      expect(rt.floors.some((f) => f.surface === surface)).toBe(true);
    }
    expect(rt.furniture.find((f) => f.id === 'pil_tall')?.heightM).toBe(5.4);
  });

  it('stacks upper-story walls flush onto tall/elevated lower walls with zero clipping and snaps magnetically', () => {
    const m = cloneMap(getMap('blank'));
    // Empty map keeps standard 3.0m / 6.0m story heights for backward compatibility
    expect(getStoryBaseY(m, 0)).toBe(0);
    expect(getStoryBaseY(m, 1)).toBe(3.0);
    expect(getStoryBaseY(m, 2)).toBe(6.0);

    // School-style ground floor: 0.45m raised terrazzo slab + 3.60m brick walls (top = 4.05m)
    m.floors.push({
      id: 'fl_school',
      x: 200,
      y: 200,
      w: 600,
      h: 400,
      surface: 'terrazzo',
      color: '#D9D3C7',
      elevM: 0.45,
    });
    const lowerNorth = {
      id: 'w_n',
      x1: 200,
      y1: 200,
      x2: 800,
      y2: 200,
      thickness: 20,
      material: 'brick' as const,
      baseElevM: 0.45,
      heightM: 3.6,
      occlusionHz: 500,
      attenuation: 0.08,
    };
    const lowerShort = {
      id: 'w_short',
      x1: 200,
      y1: 720,
      x2: 500,
      y2: 720,
      thickness: 20,
      material: 'brick' as const,
      heightM: 2.92,
      occlusionHz: 500,
      attenuation: 0.08,
    };
    m.walls.push(
      lowerNorth,
      { ...lowerNorth, id: 'w_s', y1: 600, y2: 600 },
      { ...lowerNorth, id: 'w_w', x1: 200, y1: 200, x2: 200, y2: 600 },
      { ...lowerNorth, id: 'w_e', x1: 800, y1: 200, x2: 800, y2: 600 },
      lowerShort,
    );

    // Dominant story 1 base adapts cleanly to 0.45 + 3.60 = 4.05m (NOT hardcoded 3.0m!)
    expect(getStoryBaseY(m, 1)).toBeCloseTo(4.05, 3);
    expect(getStoryBaseY(m, 2)).toBeCloseTo(7.05, 3);
    expect(elevationToStoryLevel(2.5)).toBe(1); // default 3.0m threshold = 1.85m
    expect(elevationToStoryLevel(2.5, m)).toBe(0); // dynamic 4.05m threshold = 2.90m
    expect(elevationToStoryLevel(4.05, m)).toBe(1);

    // Stacked upper wall on the 4.05m school wall sits flush at Y = 4.05m (zero sink/clip)
    const upperNorth = {
      id: 'w_u_n',
      x1: 200,
      y1: 200,
      x2: 800,
      y2: 200,
      thickness: 20,
      material: 'brick' as const,
      heightM: 3.2,
      level: 1 as const,
      occlusionHz: 500,
      attenuation: 0.08,
    };
    // Stacked upper wall on the shorter 2.92m garden wall sits directly on its 2.92m top (no floating gap!)
    const upperShort = {
      id: 'w_u_short',
      x1: 200,
      y1: 720,
      x2: 500,
      y2: 720,
      thickness: 20,
      material: 'brick' as const,
      heightM: 2.8,
      level: 1 as const,
      occlusionHz: 500,
      attenuation: 0.08,
    };
    m.walls.push(upperNorth, upperShort);

    expect(findSupportingLowerWallTopY(m, upperNorth)).toBeCloseTo(4.05, 3);
    expect(getWallWorldBaseY(m, upperNorth)).toBeCloseTo(4.05, 3);
    expect(findSupportingLowerWallTopY(m, upperShort)).toBeCloseTo(2.92, 3);
    expect(getWallWorldBaseY(m, upperShort)).toBeCloseTo(2.92, 3);

    // Seamless vertical stacking flag detects lower walls that hold an upper wall
    expect(hasStackedUpperWall(m, lowerNorth)).toBe(true);
    expect(hasStackedUpperWall(m, lowerShort)).toBe(true);
    expect(hasStackedUpperWall(m, m.walls.find((w) => w.id === 'w_s')!)).toBe(false);

    // Upper-story story 2 base now adapts to 4.05 + 3.20 = 7.25m!
    expect(getStoryBaseY(m, 2)).toBeCloseTo(7.25, 3);

    // Floor 2 slab elevation tracks dynamic 4.05m story height
    m.floors.push({
      id: 'fl_2',
      x: 200,
      y: 200,
      w: 600,
      h: 400,
      surface: 'ceramic',
      color: '#E5E7EB',
      level: 1,
    });
    expect(getFloorElevation(m, 500, 400, undefined, 1)).toBeCloseTo(4.05, 3);

    // Magnetic snapping on Floor 2 reaches down to Floor 1 walls when includeLowerLevel = true
    const noLower = snapToWallAnchor(m.walls, 505, 608, 28, 20, 1, false);
    expect(noLower.snapped).toBe(false);
    const withLower = snapToWallAnchor(m.walls, 505, 608, 28, 20, 1, true);
    expect(withLower.snapped).toBe(true);
    expect(withLower.y).toBe(600);
    expect(withLower.fromLowerLevel).toBe(true);

    const lineSnap = snapPointToWallLines(m.walls, 792, 591, 20, 1, undefined, true);
    expect(lineSnap.snappedX).toBe(true);
    expect(lineSnap.x).toBe(800);
    expect(lineSnap.snappedY).toBe(true);
    expect(lineSnap.y).toBe(600);
  });

  it('blocks mid-air placement on upper floors while allowing placement on lower walls, doors, pillars, and upper slabs', () => {
    const m = cloneMap(getMap('blank'));
    // Ground-floor walled room at (200,200) -> (600,500) with a doorway gap on south wall and a standalone pillar
    m.floors.push({
      id: 'fl_g',
      x: 200,
      y: 200,
      w: 400,
      h: 300,
      surface: 'terrazzo',
      color: '#D8D2C6',
      elevM: 0.45,
    });
    m.walls.push(
      { id: 'gn', x1: 200, y1: 200, x2: 600, y2: 200, thickness: 20, material: 'brick', heightM: 3.6, baseElevM: 0.45, occlusionHz: 500, attenuation: 0.08 },
      { id: 'gw', x1: 200, y1: 200, x2: 200, y2: 500, thickness: 20, material: 'brick', heightM: 3.6, baseElevM: 0.45, occlusionHz: 500, attenuation: 0.08 },
      { id: 'ge', x1: 600, y1: 200, x2: 600, y2: 500, thickness: 20, material: 'brick', heightM: 3.6, baseElevM: 0.45, occlusionHz: 500, attenuation: 0.08 },
      { id: 'gs1', x1: 200, y1: 500, x2: 360, y2: 500, thickness: 20, material: 'brick', heightM: 3.6, baseElevM: 0.45, occlusionHz: 500, attenuation: 0.08 },
      { id: 'gs2', x1: 440, y1: 500, x2: 600, y2: 500, thickness: 20, material: 'brick', heightM: 3.6, baseElevM: 0.45, occlusionHz: 500, attenuation: 0.08 },
      // Non-load-bearing hedge should NOT support Floor 2 walls
      { id: 'ghedge', x1: 900, y1: 200, x2: 1200, y2: 200, thickness: 20, material: 'hedge', heightM: 1.5, occlusionHz: 2000, attenuation: 0.7 },
    );
    m.furniture.push(
      { id: 'gdoor', kind: 'doorway', x: 360, y: 490, w: 80, h: 20, color: '#78350F', solid: false },
      { id: 'gpillar', kind: 'pillar', x: 740, y: 290, w: 20, h: 20, color: '#B46248', solid: true, heightM: 3.6 },
    );

    // Walls on Floor 2: valid over lower brick wall & across doorway lintel, rejected in mid-air or over hedge
    expect(isUpperLevelWallSupported(m, 200, 200, 600, 200, 1)).toBe(true);
    expect(isUpperLevelWallSupported(m, 200, 500, 600, 500, 1)).toBe(true);
    expect(isUpperLevelWallSupported(m, 900, 900, 1200, 900, 1)).toBe(false);
    expect(isUpperLevelWallSupported(m, 900, 200, 1200, 200, 1)).toBe(false);
    // Partially cantilevered wall (starts on brick wall, extends into open yard) is blocked
    expect(isUpperLevelWallSupported(m, 500, 200, 900, 200, 1)).toBe(false);

    // Floor slab & room on Floor 2: allowed spanning lower walled room, blocked floating in open air
    expect(isUpperLevelFloorSupported(m, 200, 200, 400, 300, 1)).toBe(true);
    expect(isUpperLevelFloorSupported(m, 1000, 1000, 300, 300, 1)).toBe(false);
    expect(isUpperLevelRoomSupported(m, 200, 200, 400, 300, 1)).toBe(true);
    expect(isUpperLevelRoomSupported(m, 1000, 1000, 300, 300, 1)).toBe(false);

    // Before placing a Floor 2 slab, interior furniture/seats/zones CANNOT float inside the hollow room!
    expect(hasUpperLevelSurfaceAt(m, 400, 350, 1)).toBe(false);
    expect(hasUpperLevelStructureAt(m, 750, 300, 1)).toBe(true);
    expect(
      isUpperLevelItemSupported(m, { kind: 'desk', x: 360, y: 320, w: 80, h: 50, level: 1 }, 1),
    ).toBe(false);
    expect(isUpperLevelPointSupported(m, 400, 350, 1)).toBe(false);
    expect(isUpperLevelZoneSupported(m, 260, 260, 240, 180, 1)).toBe(false);

    // Pillar & railing CAN rest directly on a lower-story pillar/wall even before a slab is poured
    expect(
      isUpperLevelItemSupported(m, { kind: 'pillar', x: 740, y: 290, w: 20, h: 20, level: 1 }, 1),
    ).toBe(true);
    expect(
      isUpperLevelItemSupported(m, { kind: 'pillar', x: 1100, y: 1100, w: 20, h: 20, level: 1 }, 1),
    ).toBe(false);
    expect(
      isUpperLevelItemSupported(m, { kind: 'railing', x: 250, y: 194, w: 120, h: 12, level: 1 }, 1),
    ).toBe(true);

    // Door on Floor 2 requires a Floor 2 wall (cannot float even above a Floor 1 wall!)
    expect(
      isUpperLevelItemSupported(m, { kind: 'doorway', x: 360, y: 190, w: 80, h: 20, level: 1 }, 1),
    ).toBe(false);

    // Now add the Floor 2 slab + a Floor 2 wall → interior partition walls, desks, seats, zones, and doors become valid!
    m.floors.push({ id: 'fl_2', x: 200, y: 200, w: 400, h: 300, surface: 'ceramic', color: '#E2E8F0', level: 1 });
    m.walls.push({ id: 'un', x1: 200, y1: 200, x2: 600, y2: 200, thickness: 20, material: 'brick', heightM: 3.0, level: 1, occlusionHz: 500, attenuation: 0.08 });

    expect(isUpperLevelWallSupported(m, 400, 200, 400, 500, 1)).toBe(true);
    expect(
      isUpperLevelItemSupported(m, { kind: 'desk', x: 360, y: 320, w: 80, h: 50, level: 1 }, 1),
    ).toBe(true);
    expect(
      isUpperLevelItemSupported(m, { kind: 'doorway', x: 360, y: 190, w: 80, h: 20, level: 1 }, 1),
    ).toBe(true);
    expect(isUpperLevelPointSupported(m, 400, 350, 1)).toBe(true);
    expect(isUpperLevelZoneSupported(m, 260, 260, 240, 180, 1)).toBe(true);
    // Open yard outside the Floor 2 slab stays blocked!
    expect(isUpperLevelPointSupported(m, 950, 350, 1)).toBe(false);
    // Ground floor (level 0) is always unrestricted
    expect(isUpperLevelWallSupported(m, 1200, 1200, 1500, 1200, 0)).toBe(true);
    expect(isUpperLevelPointSupported(m, 1200, 1200, 0)).toBe(true);
  });

  it('supports rendered cement walls (doors, windows, plaster, lintels, stacking, round-trip) and uniform semi-dark cement_tile presets', () => {
    const cementPreset = WALL_PRESETS.find((w) => w.material === 'cement');
    expect(cementPreset).toBeDefined();
    expect(cementPreset?.thickness).toBe(19);
    expect(cementPreset?.occlusionHz).toBe(310);
    expect(cementPreset?.attenuation).toBe(0.14);

    // Build a full cement-walled room & cut doorway + free window
    const room = buildRoomElements({
      x: 200,
      y: 200,
      w: 440,
      h: 320,
      wallMaterial: 'cement',
      wallHeightM: 3.4,
      floorPresetIdx: 0,
      doorSide: 'south',
      withDoorFrame: true,
      withWindows: false,
      withPrivateZone: false,
      roomName: 'Cement Hall',
      level: 0,
    });
    expect(room.walls.length).toBeGreaterThanOrEqual(4);
    expect(room.walls.every((w) => w.material === 'cement')).toBe(true);
    expect(isWallWindowTarget(room.walls[0])).toBe(true);
    expect(isWallPlasterable(room.walls[0])).toBe(true);

    // Door lintel preserves 'cement' material from flanking walls
    const m = cloneMap(getMap('blank'));
    m.walls = [...room.walls];
    const door = room.doorway!;
    const lintel = findDoorFlankingWallLintel(m.walls, door, 0, (wl) => getWallBaseElevation(m, wl));
    expect(lintel?.material).toBe('cement');

    // Free window cut into north cement wall preserves winBaseMaterial: 'cement' & resizes with cement filler stubs
    const north = m.walls.find((w) => w.y1 === 200 && w.y2 === 200)!;
    const winCut = insertFreeWallWindow(m.walls, north.id, 120, 240, { winSillM: 0.9, winHeightM: 1.35 });
    const winSeg = winCut.walls.find((w) => w.id.startsWith('win_u_'))!;
    expect(winSeg).toBeDefined();
    expect(winSeg.winBaseMaterial).toBe('cement');
    const shrunk = resizeWindowWallWidth(winCut.walls, winSeg.id, 80, 120);
    expect(shrunk.some((w) => w.material === 'cement' && w.id !== north.id)).toBe(true);

    // Dynamic Floor 2 base adapts to 3.40m cement walls & allows stacking Floor 2 walls atop
    m.walls = winCut.walls;
    expect(getStoryBaseY(m, 1)).toBeCloseTo(3.4, 3);
    expect(isUpperLevelWallSupported(m, 200, 200, 640, 200, 1)).toBe(true);

    // File export/import round-trip keeps both material: 'cement' and winBaseMaterial: 'cement'
    const rt = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    expect(rt.walls.some((w) => w.material === 'cement')).toBe(true);
    expect(rt.walls.find((w) => w.id.startsWith('win_u_'))?.winBaseMaterial).toBe('cement');

    // Uniform semi-dark cement_tile presets are registered & default primary preset is semi-dark gray
    const cementTiles = FLOOR_PRESETS.filter((f) => f.surface === 'cement_tile');
    expect(cementTiles.length).toBeGreaterThanOrEqual(3);
    expect(cementTiles[0].color).toBe('#6E747A');
    expect(cementTiles[0].accentColor).toBe('#484E54');
    expect(isOutdoorGroundSurface('cement_tile')).toBe(true);
  });

  it('supports free-size cantilevered brick balconies (4-corner resize, walkable, all 4 open sides) and walkable top-flush roof_slab overlays', () => {
    const preset = FURNITURE_CATALOG.find((f) => f.kind === 'brick_balcony');
    expect(preset).toBeDefined();
    expect(preset?.defaultColor).toBe('#A84E3A');
    expect(preset?.defaultAccent).toBe('#6E747A');

    expect(getBalconyOpenSide(0)).toBe('north');
    expect(getBalconyOpenSide(Math.PI / 2)).toBe('east');
    expect(getBalconyOpenSide(Math.PI)).toBe('south');
    expect(getBalconyOpenSide((3 * Math.PI) / 2)).toBe('west');
    expect(getBalconyParapetHeightM({})).toBeCloseTo(1.05, 3);
    expect(getBalconyParapetHeightM({ heightM: 1.35 })).toBeCloseTo(1.35, 3);

    // School map with 0.45m slab + 3.60m brick walls (story 1 = 4.05m)
    const m = cloneMap(getMap('blank'));
    m.walls.push(
      { id: 'sn', x1: 200, y1: 200, x2: 600, y2: 200, thickness: 20, material: 'brick', baseElevM: 0.45, heightM: 3.6, occlusionHz: 280, attenuation: 0.1 },
      { id: 'ss', x1: 200, y1: 500, x2: 600, y2: 500, thickness: 20, material: 'brick', baseElevM: 0.45, heightM: 3.6, occlusionHz: 280, attenuation: 0.1 },
    );
    expect(getStoryBaseY(m, 1)).toBeCloseTo(4.05, 3);

    // 1) A roof_slab placed on Floor 1 becomes walkable on Floor 2 at 4.05m AND supports Floor 2 flooring directly atop it
    const roof = {
      id: 'rf_cls',
      kind: 'roof_slab' as const,
      x: 200,
      y: 200,
      w: 400,
      h: 300,
      color: '#E7E2D8',
      accent: '#474F58',
      solid: false,
    };
    m.furniture.push(roof);
    expect(getFloorElevation(m, 400, 350, 4.05)).toBeCloseTo(4.05, 3);
    expect(hasUpperLevelSurfaceAt(m, 400, 350, 1)).toBe(true);
    expect(isUpperLevelFloorSupported(m, 220, 220, 360, 260, 1)).toBe(true);
    // roof_slab itself is also 4-corner resizable!
    expect(resolveResizableBounds(m, { kind: 'furniture', id: 'rf_cls' })?.rect).toMatchObject({
      x: 200,
      y: 200,
      w: 400,
      h: 300,
    });

    // 2) Cantilevered brick_balcony is ALWAYS allowed freely on Floor 2 even extending over open yard (mid-air)!
    const balcony = {
      id: 'bal_1',
      kind: 'brick_balcony' as const,
      x: 240,
      y: 500,
      w: 280,
      h: 110,
      rotation: Math.PI / 2, // open east — bounding box stays axis-aligned!
      color: '#B46248',
      accent: '#575D63',
      heightM: 1.15,
      solid: false,
      level: 1 as const,
    };
    expect(isUpperLevelItemSupported(m, balcony, 1)).toBe(true);
    expect(
      isUpperLevelItemSupported(m, { kind: 'brick_balcony', x: 1800, y: 1800, w: 220, h: 120, level: 2 }, 2),
    ).toBe(true);

    m.furniture.push(balcony);
    // Walkable at exact 4.05m dynamic story 1 level even far along the non-square x-axis (east openSide)
    expect(getFloorElevation(m, 490, 555, 4.05)).toBeCloseTo(4.05, 3);
    // Acts as a valid upper-story deck supporting seats, tables & extra floor overlays inside it
    expect(hasUpperLevelSurfaceAt(m, 490, 555, 1)).toBe(true);
    expect(isUpperLevelPointSupported(m, 490, 555, 1)).toBe(true);
    expect(hitTestMapElement(m, 490, 555, 'furniture', 1)).toEqual({ kind: 'furniture', id: 'bal_1' });

    // 4-corner resize works even when rotation = PI/2 (east open side)!
    const bounds = resolveResizableBounds(m, { kind: 'furniture', id: 'bal_1' });
    expect(bounds?.furnitureId).toBe('bal_1');
    const snap = captureRoomResizeSnapshot(m, bounds!)!;
    const grown = computeResizedRect(snap.origRect, 'se', 620, 680, { minW: 40, minH: 40 });
    const resized = computeResizedRoomFromSnapshot(snap, grown);
    const updatedBal = resized.furniture.find((f) => f.id === 'bal_1')!;
    expect(updatedBal.w).toBe(380);
    expect(updatedBal.h).toBe(180);

    // Round-trip through `.openfloor.json` preserves kind, parapet height, brick/deck colors & level
    const rt = applyCustomMapPatch(parseMapFile(serializeMapFile(m))!.patch);
    const rtBal = rt.furniture.find((f) => f.id === 'bal_1');
    expect(rtBal?.kind).toBe('brick_balcony');
    expect(rtBal?.heightM).toBe(1.15);
    expect(rtBal?.color).toBe('#B46248');
    expect(rtBal?.accent).toBe('#575D63');
    expect(rtBal?.level).toBe(1);
  });

  it('steeper chainable stone stairs & resizable turning landing support 2-3 flight L/U-turn switchbacks', () => {
    const stairPreset = FURNITURE_CATALOG.find((p) => p.kind === 'stairs')!;
    const platPreset = FURNITURE_CATALOG.find((p) => p.kind === 'platform')!;
    // Steeper default run: 64px (~1.45m) for 1.0m rise (~34.5° slope)
    expect(stairPreset.w).toBe(112);
    expect(stairPreset.h).toBe(64);
    const slopeDeg = (Math.atan2(STAIR_FLIGHT_RISE_M, stairPreset.h / 44) * 180) / Math.PI;
    expect(slopeDeg).toBeGreaterThan(33);
    expect(slopeDeg).toBeLessThan(37);
    // Double-wide default landing fits two parallel 112px flights side-by-side (U-turn)
    expect(platPreset.w).toBe(224);
    expect(platPreset.h).toBe(112);

    // 1. Chain 2 steep flights straight up (+Y): 0 -> 1.0m -> 2.0m
    const f1 = {
      id: 'st_1',
      kind: 'stairs' as const,
      x: 400,
      y: 200,
      w: 112,
      h: 64,
      rotation: 0,
      solid: false,
    };
    const s2 = snapStairChain([f1], {
      id: 'st_2',
      kind: 'stairs',
      x: 404,
      y: 260,
      w: 112,
      h: 64,
      rotation: 0,
      solid: false,
    });
    expect(s2.snapped).toBe(true);
    expect(s2.snapMode).toBe('straight');
    expect(s2.item.y).toBe(264);
    expect(s2.item.baseElevM).toBeCloseTo(1.0, 2);

    // 2. Snap a turning landing flush-left at top of flight 2 (leaving x=[512..624] free for U-turn return!)
    const platSnap = snapStairChain([f1, s2.item], {
      id: 'plat_mid',
      kind: 'platform',
      x: 408,
      y: 325,
      w: 224,
      h: 112,
      rotation: 0,
      solid: false,
    });
    expect(platSnap.snapped).toBe(true);
    expect(platSnap.snapMode).toBe('landing');
    expect(platSnap.item.x).toBe(400);
    expect(platSnap.item.y).toBe(328);
    expect(platSnap.item.rotation).toBe(0);
    expect(platSnap.item.baseElevM).toBeCloseTo(1.0, 2);
    expect(platSnap.topElevM).toBeCloseTo(2.0, 2);

    // 3. Snap a second landing edge-to-edge alongside the first at the EXACT same height
    const platExt = snapStairChain([f1, s2.item, platSnap.item], {
      id: 'plat_ext',
      kind: 'platform',
      x: 618,
      y: 332,
      w: 224,
      h: 112,
      rotation: 0,
      solid: false,
    });
    expect(platExt.snapped).toBe(true);
    expect(platExt.snapMode).toBe('landing_extend');
    expect(platExt.item.x).toBe(624);
    expect(platExt.item.y).toBe(328);
    expect(platExt.item.baseElevM).toBeCloseTo(1.0, 2);

    // 4. Snap flight 3 as a 180° U-turn switchback right beside flight 2 (explicit rotation = PI)
    const uTurnExplicit = snapStairChain([f1, s2.item, platSnap.item], {
      id: 'st_3',
      kind: 'stairs',
      x: 510,
      y: 270,
      w: 112,
      h: 64,
      rotation: Math.PI,
      solid: false,
    });
    expect(uTurnExplicit.snapped).toBe(true);
    expect(uTurnExplicit.snapMode).toBe('u_turn');
    expect(uTurnExplicit.item.x).toBe(512); // flush beside f2 [400..512] with 0 overlap!
    expect(uTurnExplicit.item.y).toBe(264);
    expect(uTurnExplicit.item.baseElevM).toBeCloseTo(2.0, 2);
    expect(uTurnExplicit.topElevM).toBeCloseTo(3.0, 2);

    // 4b. Auto-orient U-turn even when user hasn't pressed R yet (rotation = 0, cursor beside incoming flight)
    const uTurnAuto = snapStairChain([f1, s2.item, platSnap.item], {
      id: 'st_3_auto',
      kind: 'stairs',
      x: 515,
      y: 266,
      w: 112,
      h: 64,
      rotation: 0,
      solid: false,
    });
    expect(uTurnAuto.snapped).toBe(true);
    expect(uTurnAuto.snapMode).toBe('u_turn');
    expect(uTurnAuto.item.x).toBe(512);
    expect(uTurnAuto.item.y).toBe(264);
    expect(Math.abs(Math.abs(uTurnAuto.item.rotation ?? 0) - Math.PI)).toBeLessThan(0.01);
    expect(uTurnAuto.item.baseElevM).toBeCloseTo(2.0, 2);

    // 5. Chain flight 4 (3.0 -> 4.0m) straight off the U-turn flight 3 heading -Y
    const s4 = snapStairChain([f1, s2.item, platSnap.item, uTurnExplicit.item], {
      id: 'st_4',
      kind: 'stairs',
      x: 514,
      y: 205,
      w: 112,
      h: 64,
      rotation: Math.PI,
      solid: false,
    });
    expect(s4.snapped).toBe(true);
    expect(s4.snapMode).toBe('straight');
    expect(s4.item.x).toBe(512);
    expect(s4.item.y).toBe(200);
    expect(s4.item.baseElevM).toBeCloseTo(3.0, 2);
    expect(s4.topElevM).toBeCloseTo(4.0, 2);

    // 6. Also verify 90° L-turn departing East (+X) off the right edge of the landing
    const lTurn = snapStairChain([f1, s2.item, platSnap.item], {
      id: 'st_l',
      kind: 'stairs',
      x: 622,
      y: 350,
      w: 112,
      h: 64,
      rotation: -Math.PI / 2,
      solid: false,
    });
    expect(lTurn.snapped).toBe(true);
    expect(lTurn.snapMode).toBe('l_turn');
    expect(lTurn.item.baseElevM).toBeCloseTo(2.0, 2);

    // 7. Also verify 3-flight straight chain -> landing at +3.0m -> U-turn flight 4 (3->4m)
    const s3Straight = snapStairChain([f1, s2.item], {
      id: 'st_3s',
      kind: 'stairs',
      x: 400,
      y: 330,
      w: 112,
      h: 64,
      rotation: 0,
      solid: false,
    });
    expect(s3Straight.item.baseElevM).toBeCloseTo(2.0, 2);
    const plat3 = snapStairChain([f1, s2.item, s3Straight.item], {
      id: 'plat_3',
      kind: 'platform',
      x: 400,
      y: 392,
      w: 224,
      h: 112,
      rotation: 0,
      solid: false,
    });
    expect(plat3.snapped).toBe(true);
    expect(plat3.topElevM).toBeCloseTo(3.0, 2);

    // 8. East-West stair snaps an axis-aligned (rotation = 0, swapped w/h) landing so 4-corner resize works!
    const ewStair = {
      id: 'st_ew',
      kind: 'stairs' as const,
      x: 800,
      y: 500,
      w: 112,
      h: 64,
      rotation: -Math.PI / 2, // climbs +X
      solid: false,
    };
    const ewPlat = snapStairChain([ewStair], {
      id: 'plat_ew',
      kind: 'platform',
      x: 880,
      y: 495,
      w: 224,
      h: 112,
      rotation: 0,
      solid: false,
    });
    expect(ewPlat.snapped).toBe(true);
    expect(ewPlat.item.rotation).toBe(0);
    expect(ewPlat.item.w).toBe(112);
    expect(ewPlat.item.h).toBe(224);

    // 9. Smooth walkability across 2 flights -> landing (+2.0m) -> U-turn flight 3 -> flight 4 (+4.0m) + 4-corner resize
    const m = cloneMap(getMap('blank'));
    m.furniture = [f1, s2.item, platSnap.item, uTurnExplicit.item, s4.item, ewPlat.item];
    expect(getFloorElevation(m, 456, 232, 0.4)).toBeCloseTo(0.5, 2); // mid flight 1
    expect(getFloorElevation(m, 456, 296, 1.3)).toBeCloseTo(1.5, 2); // mid flight 2
    expect(getFloorElevation(m, 456, 384, 1.95)).toBeCloseTo(2.0, 2); // on turning landing (left)
    expect(getFloorElevation(m, 568, 384, 2.0)).toBeCloseTo(2.0, 2); // turning right across landing
    expect(getFloorElevation(m, 568, 296, 2.3)).toBeCloseTo(2.5, 2); // mid U-turn flight 3
    expect(getFloorElevation(m, 568, 232, 3.3)).toBeCloseTo(3.5, 2); // mid flight 4

    // 4-corner free resize works on both North-South and East-West snapped landings
    const pBounds = resolveResizableBounds(m, { kind: 'furniture', id: 'plat_mid' });
    expect(pBounds?.furnitureId).toBe('plat_mid');
    const ewBounds = resolveResizableBounds(m, { kind: 'furniture', id: 'plat_ew' });
    expect(ewBounds?.furnitureId).toBe('plat_ew');
  });

  it('keeps Floor 1 ceiling at raised building wall height despite longer yard walls and aligns Floor 2 deck to top stair step', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'public/school-stairs-f2-fixed.openfloor.json'),
      'utf8',
    );
    const parsed = parseMapFile(raw);
    expect(parsed).toBeTruthy();
    const m = applyCustomMapPatch(parsed!.patch);

    // 1. Long 3.60m yard perimeter fences at y=0 MUST NOT drag Floor 1 ceiling down below building walls (0.45 + 3.60 = 4.05m)!
    expect(getStoryBaseY(m, 1)).toBeCloseTo(4.05, 2);
    // Floor 2 exterior brick walls finish cleanly at 8.05m — including North stairwell wall (4.05 + 4.0 = 8.05m)
    const northF2 = m.walls.find((w) => w.id === 'wall_mxcgtv4u_rjh0')!;
    expect(getWallWorldBaseY(m, northF2)).toBeCloseTo(4.05, 2);
    expect(northF2.heightM).toBeCloseTo(4.0, 2);
    expect(getStoryBaseY(m, 2)).toBeCloseTo(8.05, 2);
    // Overhead door lintel of North rear door detects the stacked Floor 2 wall so its coping cap is suppressed
    expect(
      hasStackedUpperWall(m, {
        id: 'item_mxcfno0y_g0yc_lintel',
        x1: 8083,
        y1: 7744,
        x2: 8149,
        y2: 7744,
        thickness: 19,
        level: 0,
        material: 'brick',
      }),
    ).toBe(true);

    // 2. Top of final U-turn stair flight (0.45 + 3.0 + 1.0 = 4.45m) yields exact +0.40m offset above 4.05m ceiling
    expect(getStairTopElevOffsetForStory(m, 1)).toBeCloseTo(0.4, 2);

    // 3. Kitchen interior walls seal inside the flat dropped kitchen ceiling (3.10..3.16m, right under 3.17m landing soffit)
    const kwHoriz = m.walls.find((w) => w.id === 'wall_mxcbs131_g1dh')!;
    const kwVertN = m.walls.find((w) => w.id === 'wall_mxcbr9tb_izvc')!;
    const kwVertS = m.walls.find((w) => w.id === 'wall_mxcbr9tb_izvc_s')!;
    expect(kwHoriz.heightM).toBeCloseTo(2.68, 2);
    expect(kwVertN.heightM).toBeCloseTo(2.68, 2);
    expect(kwVertS.heightM).toBeCloseTo(3.6, 2);
    const kitchenCeilings = m.furniture.filter(
      (it) => it.kind === 'roof_slab' && typeof it.heightM === 'number' && it.heightM < 3.5,
    );
    expect(kitchenCeilings.length).toBe(2);
    expect(kitchenCeilings[0].heightM).toBeCloseTo(3.16, 2);

    // 4. Landing seals flush against North wall (7744), East wall (8320) & West apron skirt (8000..8088)
    const landing = m.furniture.find((it) => it.id === 'item_mxd5a1bg_mhjr')!;
    expect(landing).toMatchObject({ x: 8080, y: 7744, w: 240, h: 160, baseElevM: 2 });
    const skirt = m.furniture.find((it) => it.id === 'plat_f2_west_skirt')!;
    expect(skirt).toMatchObject({ x: 8000, y: 7744, w: 88, h: 225, baseElevM: 2.6, heightM: 0.88 });
    expect(getFloorElevation(m, 8160, 7760, 3.45)).toBeCloseTo(3.45, 2); // walkable all the way to North window wall
    expect(getFloorElevation(m, 8044, 7850, 0.45)).toBeCloseTo(0.45, 2); // kitchen floor under apron unaffected
    expect(getFloorElevation(m, 8044, 7850, 4.45)).toBeCloseTo(4.45, 2); // Floor 2 west strip above apron unaffected

    // 5. All 4 chained stair flights + turning landing climb smoothly 0.45 -> 4.45m -> Floor 2 deck!
    expect(getFloorElevation(m, 8100, 7850, 0.45)).toBeCloseTo(0.45, 2); // clear kitchen floor under dropped ceiling
    expect(getFloorElevation(m, 8256, 8064, 0.9)).toBeCloseTo(0.95, 2); // mid flight 1 (rot PI: climbs -Y)
    expect(getFloorElevation(m, 8256, 8000, 1.9)).toBeCloseTo(1.95, 2); // mid flight 2
    expect(getFloorElevation(m, 8256, 7936, 2.9)).toBeCloseTo(2.95, 2); // mid flight 3
    expect(getFloorElevation(m, 8256, 7848, 3.4)).toBeCloseTo(3.45, 2); // landing east (turning)
    expect(getFloorElevation(m, 8144, 7848, 3.45)).toBeCloseTo(3.45, 2); // landing west (turning)
    expect(getFloorElevation(m, 8144, 7936, 3.85)).toBeCloseTo(3.95, 2); // mid final U-turn flight 4 (rot 0: climbs +Y)
    // Stepping right off the top edge of flight 4 (y = 7968) onto Floor 2 slab at exact 4.45m!
    expect(getFloorElevation(m, 8144, 7980, 4.42)).toBeCloseTo(4.45, 2);
    expect(getFloorElevation(m, 7800, 8500, 4.45)).toBeCloseTo(4.45, 2); // Floor 2 west wing
    expect(getFloorElevation(m, 8500, 8900, 4.45)).toBeCloseTo(4.45, 2); // Floor 2 east wing
    // Stairwell opening directly above landing & North window wall has NO Floor 2 slab blocking headroom/windows
    const f2Slabs = m.floors.filter((fl) => fl.level === 1);
    expect(f2Slabs.length).toBe(5);
    for (const fl of f2Slabs) {
      const overlapsStairwell =
        Math.min(fl.x + fl.w, 8320) > Math.max(fl.x, 8088) &&
        Math.min(fl.y + fl.h, 7968) > Math.max(fl.y, 7744);
      expect(overlapsStairwell).toBe(false);
    }
    // 12 wall-top classroom/hall ceilings (4.05m) + 2 flat dropped kitchen ceilings (3.16m) = 14
    const roofs = m.furniture.filter((it) => it.kind === 'roof_slab' && (it.level ?? 0) === 0);
    expect(roofs.length).toBe(14);
  });

  it('43. upper-story wall building: build-plane Y, stairwell rims, grid-snapped edges, and rooftop support', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    // Standard blank map keeps exact 0 / 3 / 6m build planes with 0m raised offset
    const blank = cloneMap(getMap('blank'));
    expect(getStoryFloorElevOffset(blank, 0)).toBe(0);
    expect(getStoryFloorElevOffset(blank, 1)).toBe(0);
    expect(getStoryBuildPlaneY(blank, 0)).toBe(0);
    expect(getStoryBuildPlaneY(blank, 1)).toBe(3);
    expect(getStoryBuildPlaneY(blank, 2)).toBe(6);

    // Real 2-story school map with 4.05m structural ceiling + 0.40m raised Floor 2 slabs (4.45m top)
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'public/school-stairs-f2-fixed.openfloor.json'),
      'utf8',
    );
    const parsed = parseMapFile(raw);
    expect(parsed).toBeTruthy();
    const m = applyCustomMapPatch(parsed!.patch);

    expect(getStoryBaseY(m, 1)).toBeCloseTo(4.05, 2);
    expect(getStoryFloorElevOffset(m, 1)).toBeCloseTo(0.4, 2);
    expect(getStoryBuildPlaneY(m, 1)).toBeCloseTo(4.45, 2);
    expect(getStoryBaseY(m, 2)).toBeCloseTo(8.05, 2);
    expect(getStoryFloorElevOffset(m, 2)).toBe(0);
    expect(getStoryBuildPlaneY(m, 2)).toBeCloseTo(8.05, 2);

    // Avatar standing on Floor 2 / Rooftop maps directly to matching buildLevel
    expect(elevationToStoryLevel(0.45, m)).toBe(0);
    expect(elevationToStoryLevel(4.45, m)).toBe(1);
    expect(elevationToStoryLevel(8.05, m)).toBe(2);

    // Floor 2 interior partitions across west wing, east wing, and main corridor are all supported
    expect(isUpperLevelWallSupported(m, 7616, 8400, 7968, 8400, 1)).toBe(true);
    expect(isUpperLevelWallSupported(m, 8352, 8600, 8704, 8600, 1)).toBe(true);
    expect(isUpperLevelWallSupported(m, 8000, 8800, 8320, 8800, 1)).toBe(true);
    // Corridor walls directly above ground-floor corridor walls
    expect(isUpperLevelWallSupported(m, 8000, 8096, 8000, 9600, 1)).toBe(true);
    expect(isUpperLevelWallSupported(m, 8320, 7744, 8320, 9600, 1)).toBe(true);

    // Stairwell-edge walls (including 32px grid-snapped coordinates near slab boundaries!) are allowed
    expect(isUpperLevelWallPointSupported(m, 8096, 7840, 1)).toBe(true); // 8px past fl_f2_kitchen_w (8088)
    expect(isUpperLevelWallPointSupported(m, 8224, 8032, 1)).toBe(true); // 24px past fl_f2_stair_exit (8200)
    expect(isUpperLevelWallSupported(m, 8088, 7744, 8088, 7968, 1)).toBe(true); // west rim of stairwell
    expect(isUpperLevelWallSupported(m, 8096, 7744, 8096, 7968, 1)).toBe(true); // 32px snapped west rim
    expect(isUpperLevelWallSupported(m, 8200, 7968, 8200, 8096, 1)).toBe(true); // exit divider rim
    expect(isUpperLevelWallSupported(m, 8224, 7968, 8224, 8096, 1)).toBe(true); // 32px snapped exit rim
    expect(isUpperLevelWallSupported(m, 8088, 7968, 8320, 7968, 1)).toBe(true); // across top of flights 3 & 4

    // Newly drawn Floor 2 interior wall (without leaked ground floorElevM) sits flush at 4.45m
    const newInterior = {
      id: 'wall_f2_partition_test',
      x1: 7584,
      y1: 8600,
      x2: 8000,
      y2: 8600,
      thickness: 16,
      material: 'brick' as const,
      heightM: 3.6,
      level: 1 as const,
    };
    expect(getWallWorldBaseY(m, newInterior)).toBeCloseTo(4.45, 2);

    // Existing stacked north exterior wall stays flush at 4.05m -> 8.05m (no regression)
    const northF2 = m.walls.find((w) => w.id === 'wall_mxcgtv4u_rjh0');
    expect(northF2).toBeDefined();
    expect(getWallWorldBaseY(m, northF2!)).toBeCloseTo(4.05, 2);

    // Rooftop (level = 2) wall stacked on Floor 2 north perimeter wall is supported & seated at 8.05m
    expect(isUpperLevelWallSupported(m, 7584, 7744, 8736, 7744, 2)).toBe(true);
    expect(
      getWallWorldBaseY(m, {
        id: 'wall_roof_test',
        x1: 7584,
        y1: 7744,
        x2: 8736,
        y2: 7744,
        thickness: 20,
        level: 2,
      }),
    ).toBeCloseTo(8.05, 2);

    // Mid-air walls out in open yard remain rejected on both Floor 2 and Rooftop
    expect(isUpperLevelWallPointSupported(m, 6200, 8500, 1)).toBe(false);
    expect(isUpperLevelWallSupported(m, 6000, 8500, 6400, 8500, 1)).toBe(false);
    expect(isUpperLevelWallSupported(m, 6000, 8500, 6400, 8500, 2)).toBe(false);

    // Low garden step platform (baseElevM = 0, heightM = 0.4) must NOT falsely support Floor 2 walls
    blank.furniture.push({
      id: 'low_step',
      kind: 'platform',
      x: 1000,
      y: 1000,
      w: 200,
      h: 200,
      color: '#CBD5E1',
      solid: false,
      baseElevM: 0,
      heightM: 0.4,
    });
    expect(isUpperLevelWallSupported(blank, 1020, 1100, 1180, 1100, 1)).toBe(false);
  });

  it('44. seamless exterior stacked facade (no white band) & pillar-supported entrance brick_balcony', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'public/school-stairs-f2-fixed.openfloor.json'),
      'utf8',
    );
    const parsed = parseMapFile(raw);
    expect(parsed).toBeTruthy();
    const m = applyCustomMapPatch(parsed!.patch);

    // 1. All 4 Floor 2 exterior perimeter walls stack directly on top of 4.05m Floor 1 masonry;
    //    E/S/W drop a 0.40m seamless masonry skirt from 4.45m down to 4.05m (total span 4.05 -> 8.05m)
    for (const id of [
      'wall_mxcgtv4u_rjh0', // North (4.05 -> 8.05, h=4.0)
      'wall_mxcguifl_l6nl', // East  (skirt 0.40 + h=3.6 -> 4.05 -> 8.05)
      'wall_mxcguooo_73fd', // South (skirt 0.40 + h=3.6 -> 4.05 -> 8.05)
      'wall_mxcguw1f_4nes', // West  (skirt 0.40 + h=3.6 -> 4.05 -> 8.05)
    ]) {
      const w = m.walls.find((x) => x.id === id)!;
      expect(w).toBeDefined();
      const lowerTop = findSupportingLowerWallTopY(m, w);
      expect(lowerTop).toBeCloseTo(4.05, 2);
      const worldY = getWallWorldBaseY(m, w);
      const skirt = Math.max(0, worldY - lowerTop!);
      expect(lowerTop! + skirt + (w.heightM ?? 0)).toBeCloseTo(8.05, 2);
    }

    // Every ground-floor perimeter window beneath Floor 2 walls suppresses its protruding stone cap
    const lowerEastWestWins = m.walls.filter(
      (w) =>
        (w.level ?? 0) === 0 &&
        w.id.startsWith('win_u_') &&
        ((w.x1 === 8736 && w.x2 === 8736) || (w.x1 === 7584 && w.x2 === 7584)),
    );
    expect(lowerEastWestWins.length).toBeGreaterThanOrEqual(6);
    for (const win of lowerEastWestWins) {
      expect(hasStackedUpperWall(m, win)).toBe(true);
    }

    // 2. Auto-snap brick_balcony directly from Floor 2 East wall (x=8736) to the 2 front porch pillars!
    const span = findBalconyPillarSpanAt(m, 8845, 8640, 1);
    expect(span).not.toBeNull();
    expect(span!.x).toBe(8736);
    expect(span!.x + span!.w).toBe(8958); // flush with outer face of northern & southern porch pillars
    expect(span!.y).toBe(8545);
    expect(span!.y + span!.h).toBe(8737);
    expect(span!.openSide).toBe('west'); // open against Floor 2 east wall!
    expect(getBalconyOpenSide(span!.rotation)).toBe('west');

    // Pillar edge magnetic snap & automatic open-side inference for manual drag drawing
    // Southern porch pillar sits at x=8937..8957, y=8717..8737
    const pSnap = snapPointToPillarEdges(m.furniture, 8950, 8730, 28, 1, true);
    expect(pSnap.snappedX).toBe(true);
    expect(pSnap.x).toBe(8957);
    expect(pSnap.snappedY).toBe(true);
    expect(pSnap.y).toBe(8737);
    expect(
      getBalconyOpenSide(inferBalconyOpenRotation(m, 8736, 8545, 222, 192, 1, 0)),
    ).toBe('west');

    // 3. Committed entrance brick balcony rests flush on Floor 2 deck (4.45m) while slab underside meets
    //    the top of both 3.60m porch pillars on the 0.45m entry stage (4.05m -> slabT = 0.40m)!
    const balcony = m.furniture.find((it) => it.id === 'balc_f2_east_entry')!;
    expect(balcony).toBeDefined();
    expect(balcony.kind).toBe('brick_balcony');
    expect(balcony.x).toBe(span!.x);
    expect(balcony.y).toBe(span!.y);
    expect(balcony.w).toBe(span!.w);
    expect(balcony.h).toBe(span!.h);
    expect(getBalconyOpenSide(balcony.rotation)).toBe('west');
    expect(isUpperLevelItemSupported(m, balcony, 1)).toBe(true);
    expect(isUpperLevelFloorSupported(m, 8736, 8544, 224, 192, 1)).toBe(true);

    const bInfo = getBalconyWorldBaseY(m, balcony);
    expect(bInfo.deckY).toBeCloseTo(4.45, 2);
    expect(bInfo.supportedByPillars).toBe(true);
    expect(bInfo.pillarTopY).toBeCloseTo(4.05, 2);
    expect(bInfo.slabT).toBeCloseTo(0.4, 2);

    // Avatar walks seamlessly from Floor 2 east wing (4.45m) out onto the balcony deck (4.45m)
    expect(getFloorElevation(m, 8848, 8641, 4.45)).toBeCloseTo(4.45, 2);

    // 4. User's new ground-floor east window has explicit baseElevM=0.45 and all 12 new Floor 2
    //    interior partition walls are perfectly orthogonal and reach exact 8.05m ceiling height
    const newEastWin = m.walls.find((w) => w.id === 'win_u_mxd7ropc_wokp')!;
    expect(newEastWin).toBeDefined();
    expect(newEastWin.baseElevM).toBeCloseTo(0.45, 2);
    expect(hasStackedUpperWall(m, newEastWin)).toBe(true);
    const f2Partitions = m.walls.filter((w) => w.level === 1 && w.id.startsWith('wall_mxd7'));
    expect(f2Partitions.length).toBe(12);
    for (const pw of f2Partitions) {
      expect(pw.x1 === pw.x2 || pw.y1 === pw.y2).toBe(true);
      expect(getWallWorldBaseY(m, pw)).toBeCloseTo(4.45, 2);
      expect(getWallWorldBaseY(m, pw) + (pw.heightM ?? 0)).toBeCloseTo(8.05, 2);
    }
  });

  it('45. provides library_shelf (double-sided) & library_wall_shelf (cabinet bookcase) in catalog with round-trip & upper-floor support', () => {
    const doublePreset = FURNITURE_CATALOG.find((p) => p.kind === 'library_shelf');
    const wallPreset = FURNITURE_CATALOG.find((p) => p.kind === 'library_wall_shelf');
    expect(doublePreset).toBeDefined();
    expect(wallPreset).toBeDefined();
    expect(doublePreset!.category).toBe('school');
    expect(wallPreset!.category).toBe('school');
    expect(doublePreset!.solid).toBe(true);
    expect(wallPreset!.solid).toBe(true);

    const m = cloneMap(getMap('blank'));
    m.floors.push({
      id: 'fl_lib_f2',
      x: 400,
      y: 400,
      w: 500,
      h: 400,
      surface: 'ceramic',
      color: '#C7A074',
      level: 1,
    });
    const shelfA = {
      id: 'lib_a',
      kind: 'library_shelf' as const,
      x: 520,
      y: 520,
      w: doublePreset!.w,
      h: doublePreset!.h,
      color: doublePreset!.defaultColor,
      accent: doublePreset!.defaultAccent,
      solid: true,
      level: 1 as const,
    };
    const shelfB = {
      id: 'lib_b',
      kind: 'library_wall_shelf' as const,
      x: 460,
      y: 416,
      w: wallPreset!.w,
      h: wallPreset!.h,
      color: wallPreset!.defaultColor,
      accent: wallPreset!.defaultAccent,
      solid: true,
      level: 1 as const,
    };
    expect(isUpperLevelItemSupported(m, shelfA, 1)).toBe(true);
    expect(isUpperLevelItemSupported(m, shelfB, 1)).toBe(true);
    expect(isUpperLevelItemSupported(m, { ...shelfA, x: 1400, y: 1400 }, 1)).toBe(false);

    m.furniture.push(shelfA, shelfB);
    const roundTripped = applyCustomMapPatch(toCustomMapPatch(m));
    expect(roundTripped.furniture.some((f) => f.id === 'lib_a' && f.kind === 'library_shelf')).toBe(true);
    expect(roundTripped.furniture.some((f) => f.id === 'lib_b' && f.kind === 'library_wall_shelf')).toBe(true);
  });

  it('46. registers iron_glass_door and supports opening/closing all hinged doors with physics, acoustics & patch persistence', async () => {
    const { getDoorHeaderBottomM, isDoorKind } = await import('../builderCatalog');
    const ironGlass = FURNITURE_CATALOG.find((c) => c.kind === 'iron_glass_door');
    expect(ironGlass).toBeDefined();
    expect(ironGlass!.category).toBe('arch');
    expect(ironGlass!.autoCutWall).toBe('door');
    expect(ironGlass!.solid).toBe(false);
    expect(isDoorKind('iron_glass_door')).toBe(true);
    expect(getDoorHeaderBottomM('iron_glass_door')).toBeCloseTo(2.31, 2);

    const allDoorKinds = [
      'doorway',
      'single_door',
      'double_door',
      'iron_door',
      'iron_glass_door',
      'iron_double_door',
    ] as const;

    for (const kind of allDoorKinds) {
      expect(isDoorKind(kind)).toBe(true);
      expect(isDoorClosed({ kind })).toBe(false);
      expect(isDoorClosed({ kind, doorOpen: true })).toBe(false);
      expect(isDoorClosed({ kind, doorOpen: false })).toBe(true);
    }

    const m = cloneMap(getMap('blank'));
    const door = {
      id: 'door_glass_1',
      kind: 'iron_glass_door' as const,
      x: 500,
      y: 500,
      w: 74,
      h: 22,
      solid: false,
      color: '#34495E',
      accent: '#C6E2EE',
      doorOpen: undefined as boolean | undefined,
    };
    const closedDouble = {
      id: 'door_dbl_1',
      kind: 'iron_double_door' as const,
      x: 700,
      y: 500,
      w: 168,
      h: 24,
      solid: false,
      doorOpen: false,
    };
    m.furniture.push(door, closedDouble);

    // Open iron_glass_door is walkable and does not block collision or attenuate direct sound
    expect(isPointWalkable(m, 537, 511, 14)).toBe(true);
    const openPos = resolveCollisions(m, 537, 511, 14);
    expect(Math.hypot(openPos.x - 537, openPos.y - 511)).toBeLessThan(0.5);
    const acousticArgs = {
      map: m,
      listenerX: 537,
      listenerY: 450,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 537,
      sourceY: 570,
      sourceZoneId: null,
      maxDistance: 660,
      wallOcclusionEnabled: true,
      headTracked: false,
    };
    const openAudio = computeAcousticLink(acousticArgs);

    // Closing the door blocks walkability, pushes avatars out in collision, and muffles sound
    door.doorOpen = false;
    expect(isPointWalkable(m, 537, 511, 14)).toBe(false);
    const blockedPos = resolveCollisions(m, 537, 511, 14);
    expect(Math.abs(blockedPos.y - 511)).toBeGreaterThan(10);
    const closedAudio = computeAcousticLink(acousticArgs);
    expect(closedAudio.gain).toBeLessThan(openAudio.gain * 0.5);
    expect(closedAudio.filterHz).toBeLessThan(openAudio.filterHz);

    // Closed double door blocks as well; reopening allows free pass-through again
    expect(isPointWalkable(m, 784, 512, 14)).toBe(false);
    closedDouble.doorOpen = true;
    expect(isPointWalkable(m, 784, 512, 14)).toBe(true);

    // Closed doorway stops open-door acoustic diffraction around a flanking wall
    const diffMap = cloneMap(getMap('blank'));
    diffMap.walls.push(
      { id: 'w_left', x1: 200, y1: 500, x2: 496, y2: 500, thickness: 14, material: 'solid', occlusionHz: 480, attenuation: 0.16 },
      { id: 'w_right', x1: 578, y1: 500, x2: 900, y2: 500, thickness: 14, material: 'solid', occlusionHz: 480, attenuation: 0.16 },
    );
    const diffDoor = {
      id: 'door_diff',
      kind: 'iron_glass_door' as const,
      x: 500,
      y: 489,
      w: 74,
      h: 22,
      solid: false,
      doorOpen: true as boolean,
    };
    diffMap.furniture.push(diffDoor);
    const diffArgs = {
      map: diffMap,
      listenerX: 465,
      listenerY: 460,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 465,
      sourceY: 540,
      sourceZoneId: null,
      maxDistance: 660,
      wallOcclusionEnabled: true,
      headTracked: false,
    };
    const diffOpen = computeAcousticLink(diffArgs);
    diffDoor.doorOpen = false;
    const diffClosed = computeAcousticLink(diffArgs);
    expect(diffOpen.gain).toBeGreaterThan(diffClosed.gain);

    // Patch round-trip keeps iron_glass_door and persists doorOpen: false (omits when open)
    const patch = toCustomMapPatch(m);
    const restored = applyCustomMapPatch(patch);
    const rGlass = restored.furniture.find((f) => f.id === 'door_glass_1');
    const rDouble = restored.furniture.find((f) => f.id === 'door_dbl_1');
    expect(rGlass?.kind).toBe('iron_glass_door');
    expect(rGlass?.doorOpen).toBe(false);
    expect(rDouble?.doorOpen).toBeUndefined();
  });

  it('47. detects door-only map patches so toggling doors locally or online skips full 3D rebuilds', async () => {
    const { areMapsIdenticalExceptDoors } = await import('../../maps');
    const a = cloneMap(getMap('studio'));
    a.furniture.push(
      {
        id: 'd_opt_1',
        kind: 'iron_glass_door',
        x: 320,
        y: 320,
        w: 74,
        h: 22,
        solid: false,
      },
      {
        id: 'd_opt_2',
        kind: 'single_door',
        x: 480,
        y: 320,
        w: 66,
        h: 20,
        solid: false,
        doorOpen: false,
      },
    );
    const b = cloneMap(a);
    // Flipping doorOpen flags on one or multiple doors must still be classified as door-only
    b.furniture.find((f) => f.id === 'd_opt_1')!.doorOpen = false;
    delete b.furniture.find((f) => f.id === 'd_opt_2')!.doorOpen;
    expect(areMapsIdenticalExceptDoors(a, b)).toBe(true);

    // Round-trip through CustomMapPatch should also detect as door-only
    const aRestored = applyCustomMapPatch(toCustomMapPatch(a));
    const bRestored = applyCustomMapPatch(toCustomMapPatch(b));
    expect(areMapsIdenticalExceptDoors(aRestored, bRestored)).toBe(true);

    // Structural edits (moving a door, painting a wall, adding furniture, changing lighting) must force rebuild
    const moved = cloneMap(b);
    moved.furniture.find((f) => f.id === 'd_opt_1')!.x += 8;
    expect(areMapsIdenticalExceptDoors(a, moved)).toBe(false);

    const recolored = cloneMap(b);
    recolored.furniture.find((f) => f.id === 'd_opt_1')!.color = '#112233';
    expect(areMapsIdenticalExceptDoors(a, recolored)).toBe(false);

    const relit = cloneMap(b);
    relit.lighting = 'night';
    expect(areMapsIdenticalExceptDoors(a, relit)).toBe(false);
  });

  it('48. registers drivable pride_car in builder catalog with round-trip persistence & responsive arcade drift physics', async () => {
    const { areMapsIdenticalExceptRuntime } = await import('../../maps');
    const { computeCarExitPoint, createCarDriveState, isDrivableCarKind, stepCarPhysics } =
      await import('../carPhysics');

    const preset = FURNITURE_CATALOG.find((c) => c.kind === 'pride_car');
    expect(preset).toBeDefined();
    expect(preset!.category).toBe('vehicles');
    expect(preset!.w).toBe(174);
    expect(preset!.h).toBe(72);
    expect(preset!.solid).toBe(true);
    expect(isDrivableCarKind('pride_car')).toBe(true);
    expect(isDrivableCarKind('single_door')).toBe(false);

    const m = cloneMap(getMap('blank'));
    const carItem = {
      id: 'pride_1',
      kind: 'pride_car' as const,
      x: 2000,
      y: 2000,
      w: 174,
      h: 72,
      rotation: 0,
      solid: true,
      color: '#F2F4F7',
      accent: '#1F2328',
    };
    m.furniture.push(carItem);

    // Patch round-trip keeps pride_car and runtime-pose comparison skips 3D rebuild on parking moves
    const restored = applyCustomMapPatch(toCustomMapPatch(m));
    expect(restored.furniture.some((f) => f.id === 'pride_1' && f.kind === 'pride_car')).toBe(true);
    const parked = cloneMap(restored);
    parked.furniture[0].x += 340;
    parked.furniture[0].y -= 120;
    parked.furniture[0].rotation = 1.25;
    expect(areMapsIdenticalExceptRuntime(restored, parked, true)).toBe(true);

    // Accelerate straight ahead (+X)
    const st = createCarDriveState(carItem);
    for (let i = 0; i < 90; i++) {
      stepCarPhysics(st, { throttle: 1, brake: 0, steer: 0, handbrake: false }, m, 1 / 60);
    }
    expect(st.x).toBeGreaterThan(2250);
    expect(st.speedMps).toBeGreaterThan(10);
    expect(st.wheelSpin).not.toBe(0);

    // Pull handbrake + hard right turn -> genuine sideways drift with high slip angle & drift score!
    let peakDrift = 0;
    let peakSlip = 0;
    for (let i = 0; i < 45; i++) {
      stepCarPhysics(st, { throttle: 0.85, brake: 0, steer: 1, handbrake: true }, m, 1 / 60);
      peakDrift = Math.max(peakDrift, st.driftIntensity);
      peakSlip = Math.max(peakSlip, Math.abs(st.slipAngle));
    }
    expect(peakDrift).toBeGreaterThan(0.35);
    expect(peakSlip).toBeGreaterThan(0.2);
    expect(st.driftScore).toBeGreaterThan(0);
    expect(st.braking).toBe(true);

    // Safe exit point lies outside the car body
    carItem.x = st.x - carItem.w / 2;
    carItem.y = st.y - carItem.h / 2;
    carItem.rotation = st.heading;
    const exitPt = computeCarExitPoint(m, st);
    expect(Math.hypot(exitPt.x - st.x, exitPt.y - st.y)).toBeGreaterThan(45);

    // Wall collision prevents the Pride from driving straight through a solid wall
    const wallMap = cloneMap(getMap('blank'));
    wallMap.walls.push({
      id: 'w_block',
      x1: 2300,
      y1: 1800,
      x2: 2300,
      y2: 2300,
      thickness: 20,
      material: 'brick',
      occlusionHz: 420,
      attenuation: 0.14,
    });
    const wallCar = { ...carItem, id: 'pride_wall', x: 2000, y: 2000, rotation: 0 };
    wallMap.furniture.push(wallCar);
    const wst = createCarDriveState(wallCar);
    for (let i = 0; i < 120; i++) {
      stepCarPhysics(wst, { throttle: 1, brake: 0, steer: 0, handbrake: false }, wallMap, 1 / 60);
    }
    // Front bumper stays on the west side of x = 2300
    expect(wst.x + wst.w * 0.42).toBeLessThan(2305);
  });

  it('49. provides courtyard flag_pole & wall-mounted wall_flag (Lion & Sun) with wall support & patch round-trip', async () => {
    const { isUpperLevelItemSupported } = await import('../builderCatalog');
    const polePreset = FURNITURE_CATALOG.find((c) => c.kind === 'flag_pole');
    const wallPreset = FURNITURE_CATALOG.find((c) => c.kind === 'wall_flag');
    expect(polePreset).toBeDefined();
    expect(polePreset!.category).toBe('school');
    expect(polePreset!.solid).toBe(true);
    expect(wallPreset).toBeDefined();
    expect(wallPreset!.category).toBe('school');
    expect(wallPreset!.solid).toBe(false);

    const m = cloneMap(getMap('blank'));
    m.floors.push({
      x: 400,
      y: 400,
      w: 400,
      h: 400,
      surface: 'ceramic',
      color: '#DCD6CB',
      level: 1,
    });
    m.walls.push({
      id: 'w_f2_flag',
      x1: 420,
      y1: 420,
      x2: 760,
      y2: 420,
      thickness: 14,
      material: 'solid',
      occlusionHz: 500,
      attenuation: 0.2,
      level: 1,
    });

    const pole = {
      id: 'fp_yard_1',
      kind: 'flag_pole' as const,
      x: 200,
      y: 200,
      w: 34,
      h: 34,
      solid: true,
      color: '#E8ECEF',
      accent: '#D4A017',
    };
    const wFlagOnWall = {
      id: 'wf_wall_1',
      kind: 'wall_flag' as const,
      x: 520,
      y: 418,
      w: 96,
      h: 4,
      solid: false,
      level: 1 as const,
      color: '#D4A017',
    };
    const wFlagFloating = { ...wFlagOnWall, id: 'wf_float', x: 520, y: 650 };

    // Verify flush wall snap aligns back edge (local -h/2) right onto the wall face (y = 420 + 7 = 427)
    const { snapWallMountToWall } = await import('../builderCatalog');
    const snappedFlag = snapWallMountToWall(
      m.walls,
      { ...wFlagOnWall, y: 446 },
      { tolerance: 76, allowWindowWalls: false, faceGapPx: 0.25 },
    );
    expect(snappedFlag.snapped).toBe(true);
    expect(snappedFlag.item.y).toBeCloseTo(427.3, 1);

    expect(isUpperLevelItemSupported(m, wFlagOnWall, 1)).toBe(true);
    expect(isUpperLevelItemSupported(m, wFlagFloating, 1)).toBe(false);

    m.furniture.push(pole, wFlagOnWall);
    const restored = applyCustomMapPatch(toCustomMapPatch(m));
    expect(restored.furniture.some((f) => f.id === 'fp_yard_1' && f.kind === 'flag_pole')).toBe(true);
    expect(restored.furniture.some((f) => f.id === 'wf_wall_1' && f.kind === 'wall_flag')).toBe(true);

    // Both wall_flag and flag_pole must render the authentic bundled PNG image asset (never hand-drawn canvas emblem)
    const fs = await import('node:fs');
    const path = await import('node:path');
    const pngBuf = fs.readFileSync(
      path.resolve(process.cwd(), 'src/assets/iran-lion-sun-flag.png'),
    );
    expect(pngBuf[0]).toBe(0x89);
    expect(pngBuf.toString('ascii', 1, 4)).toBe('PNG');
    const pngW = pngBuf.readUInt32BE(16);
    const pngH = pngBuf.readUInt32BE(20);
    expect(pngW).toBeGreaterThanOrEqual(640);
    expect(pngW / pngH).toBeCloseTo(7 / 4, 2);
    const world3dSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/engine/world3d.ts'),
      'utf8',
    );
    expect(world3dSrc).toContain("import iranLionSunFlagUrl from '../assets/iran-lion-sun-flag.png'");
    expect(world3dSrc).toContain('img.src = iranLionSunFlagUrl');
    expect(world3dSrc).not.toContain('Lion head profile facing left');
  });

  it('50. locks server rooms in playOnly mode: blocks map changes/edits while syncing doors & pride_car', async () => {
    const { applyRuntimeOnlyPatch } = await import('../../../server/rooms');
    const base = cloneMap(getMap('blank'));
    base.nameFa = 'مدرسه من';
    base.nameEn = 'My School';
    base.walls.push({
      id: 'w_orig',
      x1: 300,
      y1: 300,
      x2: 600,
      y2: 300,
      thickness: 14,
      material: 'brick',
      occlusionHz: 500,
      attenuation: 0.72,
    });
    base.furniture.push(
      {
        id: 'door_main',
        kind: 'single_door',
        x: 420,
        y: 289,
        w: 58,
        h: 20,
        solid: false,
        doorOpen: false,
      },
      {
        id: 'door_yard',
        kind: 'iron_double_door',
        x: 320,
        y: 289,
        w: 112,
        h: 22,
        solid: false,
        doorOpen: true,
      },
      {
        id: 'car_131',
        kind: 'pride_car',
        x: 500,
        y: 520,
        w: 174,
        h: 72,
        rotation: 0,
        solid: true,
        color: '#F4F4F0',
      },
    );
    const lockedPatch = toCustomMapPatch(base);

    // Direct helper check: structural vandalism returns null
    const vandalized = JSON.parse(JSON.stringify(lockedPatch)) as typeof lockedPatch;
    vandalized.walls.push({ ...vandalized.walls[0], id: 'w_hack', y1: 500, y2: 500 });
    vandalized.furniture.push({
      id: 'desk_hack',
      kind: 'desk',
      x: 100,
      y: 100,
      w: 80,
      h: 40,
      solid: true,
      level: 0,
    });
    expect(applyRuntimeOnlyPatch(lockedPatch, vandalized)).toBeNull();

    // Server RoomManager check with two peers
    const rm = new RoomManager({ playOnly: true, lockedMap: lockedPatch });
    const makeMockWs = () => {
      const sent: Array<Record<string, unknown>> = [];
      const ws = {
        readyState: 1,
        send: (data: string) => sent.push(JSON.parse(data) as Record<string, unknown>),
      } as unknown as import('ws').WebSocket;
      return { ws, sent };
    };

    const a = makeMockWs();
    const b = makeMockWs();
    rm.handleMessage(a.ws, JSON.stringify({ type: 'join', roomId: 'school', mapId: 'studio', name: 'Ali', color: '#d97757', emoji: '', x: 400, y: 400, micOn: false, camOn: false }));
    rm.handleMessage(b.ws, JSON.stringify({ type: 'join', roomId: 'school', mapId: 'garden', name: 'Sara', color: '#4a7c59', emoji: '', x: 420, y: 420, micOn: false, camOn: false }));

    const welcomeA = a.sent.find((m) => m.type === 'welcome') as { customMap?: typeof lockedPatch } | undefined;
    expect(welcomeA?.customMap?.nameFa).toBe('مدرسه من');
    expect(welcomeA?.customMap?.walls.length).toBe(lockedPatch.walls.length);

    // Attempted change_map is silently rejected
    b.sent.length = 0;
    rm.handleMessage(a.ws, JSON.stringify({ type: 'change_map', mapId: 'garden' }));
    expect(b.sent.some((m) => m.type === 'map_changed')).toBe(false);

    // Attempted add-wall + add-furniture update_map is silently rejected
    rm.handleMessage(a.ws, JSON.stringify({ type: 'update_map', customMap: vandalized }));
    expect(b.sent.some((m) => m.type === 'map_updated')).toBe(false);

    // Mixed payload containing vandalism + real door toggle & Pride drive strips vandalism and broadcasts ONLY runtime changes!
    const runtimePayload = JSON.parse(JSON.stringify(vandalized)) as typeof lockedPatch;
    const dItem = runtimePayload.furniture.find((f) => f.id === 'door_main');
    const dyItem = runtimePayload.furniture.find((f) => f.id === 'door_yard');
    const cItem = runtimePayload.furniture.find((f) => f.id === 'car_131');
    if (dItem) dItem.doorOpen = true;
    if (dyItem) dyItem.doorOpen = false;
    if (cItem) {
      cItem.x = 610;
      cItem.y = 540;
      cItem.rotation = 0.45;
    }
    rm.handleMessage(a.ws, JSON.stringify({ type: 'update_map', customMap: runtimePayload }));
    const updateMsg = b.sent.find((m) => m.type === 'map_updated') as { customMap?: typeof lockedPatch } | undefined;
    expect(updateMsg?.customMap).toBeDefined();
    expect(updateMsg?.customMap?.walls.some((w) => w.id === 'w_hack')).toBe(false);
    expect(updateMsg?.customMap?.furniture.some((f) => f.id === 'desk_hack')).toBe(false);
    expect(updateMsg?.customMap?.furniture.find((f) => f.id === 'door_main')?.doorOpen).toBe(true);
    expect(updateMsg?.customMap?.furniture.find((f) => f.id === 'door_yard')?.doorOpen).toBe(false);
    expect(updateMsg?.customMap?.furniture.find((f) => f.id === 'car_131')?.x).toBe(610);
    expect(updateMsg?.customMap?.furniture.find((f) => f.id === 'car_131')?.rotation).toBeCloseTo(0.45, 3);
  });

  it('51. encodes/decodes G.711 mu-law voice frames accurately and relays voice_chunk strictly to targeted peers', async () => {
    const { encodeMuLaw, decodeMuLaw, bytesToBase64, base64ToBytes, downsampleToRate } = await import(
      '../voiceRelay'
    );

    // Sine wave round-trip through downsample + G.711 mu-law + base64
    const input = new Float32Array(512);
    for (let i = 0; i < input.length; i++) {
      input[i] = Math.sin((i / 8000) * Math.PI * 2 * 440) * 0.6;
    }
    const encoded = encodeMuLaw(input);
    expect(encoded.length).toBe(512);
    const b64 = bytesToBase64(encoded);
    const decoded = decodeMuLaw(base64ToBytes(b64));
    expect(decoded.length).toBe(512);
    let maxErr = 0;
    for (let i = 0; i < input.length; i++) {
      maxErr = Math.max(maxErr, Math.abs(input[i] - decoded[i]));
    }
    expect(maxErr).toBeLessThan(0.05);

    const ds = downsampleToRate(new Float32Array(480), 48000, 8000);
    expect(ds.length).toBe(80);

    // RoomManager forwards voice_chunk ONLY to targeted peers in the same room (never self, never untargeted)
    const rm = new RoomManager();
    const makeMockWs = () => {
      const sent: Array<Record<string, unknown>> = [];
      const ws = {
        readyState: 1,
        send: (data: string) => sent.push(JSON.parse(data) as Record<string, unknown>),
      } as unknown as import('ws').WebSocket;
      return { ws, sent };
    };
    const a = makeMockWs();
    const b = makeMockWs();
    const c = makeMockWs();
    rm.handleMessage(a.ws, JSON.stringify({ type: 'join', roomId: 'school', mapId: 'studio', name: 'A', color: '#d97757', emoji: '', x: 500, y: 500, micOn: true, camOn: false }));
    rm.handleMessage(b.ws, JSON.stringify({ type: 'join', roomId: 'school', mapId: 'studio', name: 'B', color: '#4a7c59', emoji: '', x: 520, y: 500, micOn: false, camOn: false }));
    rm.handleMessage(c.ws, JSON.stringify({ type: 'join', roomId: 'school', mapId: 'studio', name: 'C', color: '#4a7c59', emoji: '', x: 900, y: 900, micOn: false, camOn: false }));

    const idA = (a.sent.find((m) => m.type === 'welcome') as { selfId: string }).selfId;
    const idB = (b.sent.find((m) => m.type === 'welcome') as { selfId: string }).selfId;
    a.sent.length = 0;
    b.sent.length = 0;
    c.sent.length = 0;

    rm.handleMessage(
      a.ws,
      JSON.stringify({ type: 'voice_chunk', targets: [idA, idB, idB], sr: 8000, data: b64 }),
    );
    expect(a.sent.filter((m) => m.type === 'voice_chunk').length).toBe(0);
    expect(c.sent.filter((m) => m.type === 'voice_chunk').length).toBe(0);
    const gotB = b.sent.filter((m) => m.type === 'voice_chunk');
    expect(gotB.length).toBe(1);
    expect(gotB[0].fromId).toBe(idA);
    expect(gotB[0].data).toBe(b64);

    // Oversized packet rejected
    b.sent.length = 0;
    rm.handleMessage(
      a.ws,
      JSON.stringify({ type: 'voice_chunk', targets: [idB], sr: 12000, seq: 9, data: 'A'.repeat(4500) }),
    );
    expect(b.sent.length).toBe(0);

    // TCP burst of 5 consecutive voice chunks in the same millisecond MUST ALL pass token bucket without drops!
    for (let s = 10; s < 15; s++) {
      rm.handleMessage(
        a.ws,
        JSON.stringify({ type: 'voice_chunk', targets: [idB], sr: 12000, seq: s, data: b64 }),
      );
    }
    const burstGot = b.sent.filter((m) => m.type === 'voice_chunk');
    expect(burstGot.length).toBe(5);
    expect(burstGot.map((m) => m.seq)).toEqual([10, 11, 12, 13, 14]);
  });

  it('52. broadcasts lightweight car_pose & door_toggle and persists them into locked playOnly room map', () => {
    const base = cloneMap(getMap('blank'));
    base.furniture.push(
      {
        id: 'door_1',
        kind: 'single_door',
        x: 300,
        y: 300,
        w: 58,
        h: 20,
        solid: false,
        doorOpen: true,
      },
      {
        id: 'car_1',
        kind: 'pride_car',
        x: 400,
        y: 500,
        w: 174,
        h: 72,
        rotation: 0,
        solid: true,
      },
    );
    const rm = new RoomManager({ playOnly: true, lockedMap: toCustomMapPatch(base) });
    const makeMockWs = () => {
      const sent: Array<Record<string, unknown>> = [];
      const ws = {
        readyState: 1,
        send: (data: string) => sent.push(JSON.parse(data) as Record<string, unknown>),
      } as unknown as import('ws').WebSocket;
      return { ws, sent };
    };
    const driver = makeMockWs();
    const watcher = makeMockWs();
    rm.handleMessage(driver.ws, JSON.stringify({ type: 'join', roomId: 'school', mapId: 'blank', name: 'D', color: '#d97757', emoji: '', x: 450, y: 520, micOn: false, camOn: false }));
    rm.handleMessage(watcher.ws, JSON.stringify({ type: 'join', roomId: 'school', mapId: 'blank', name: 'W', color: '#4a7c59', emoji: '', x: 500, y: 520, micOn: false, camOn: false }));
    const driverId = (driver.sent.find((m) => m.type === 'welcome') as { selfId: string }).selfId;
    watcher.sent.length = 0;

    // Tiny car_pose broadcast carries driverId, velocity, steerAngle & driftIntensity
    rm.handleMessage(
      driver.ws,
      JSON.stringify({
        type: 'car_pose',
        carId: 'car_1',
        x: 720,
        y: 640,
        rotation: 0.72,
        vx: 180,
        vy: 140,
        steerAngle: -0.35,
        speedMps: 9.4,
        driftIntensity: 0.85,
        driving: true,
      }),
    );
    const carMsg = watcher.sent.find((m) => m.type === 'car_pose');
    expect(carMsg).toBeDefined();
    expect(carMsg?.driverId).toBe(driverId);
    expect(carMsg?.x).toBe(720);
    expect(carMsg?.driftIntensity).toBeCloseTo(0.85, 2);

    // Tiny door_toggle updates room state and broadcasts immediately
    rm.handleMessage(driver.ws, JSON.stringify({ type: 'door_toggle', doorId: 'door_1', open: false }));
    const doorMsg = watcher.sent.find((m) => m.type === 'door_toggle');
    expect(doorMsg).toMatchObject({ type: 'door_toggle', doorId: 'door_1', open: false, byId: driverId });

    // Unknown car/door IDs are rejected in playOnly mode
    watcher.sent.length = 0;
    rm.handleMessage(driver.ws, JSON.stringify({ type: 'door_toggle', doorId: 'fake_door', open: false }));
    expect(watcher.sent.length).toBe(0);

    // Late joiner receives persisted car & door position in welcome.customMap
    const late = makeMockWs();
    rm.handleMessage(late.ws, JSON.stringify({ type: 'join', roomId: 'school', mapId: 'blank', name: 'L', color: '#3b82f6', emoji: '', x: 400, y: 400, micOn: false, camOn: false }));
    const lateWelcome = late.sent.find((m) => m.type === 'welcome') as { customMap: ReturnType<typeof toCustomMapPatch> };
    const lateCar = lateWelcome.customMap.furniture.find((f) => f.id === 'car_1')!;
    const lateDoor = lateWelcome.customMap.furniture.find((f) => f.id === 'door_1')!;
    expect(lateCar.x + lateCar.w * 0.5).toBeCloseTo(720, 1);
    expect(lateCar.y + lateCar.h * 0.5).toBeCloseTo(640, 1);
    expect(lateDoor.doorOpen).toBe(false);
  });

  it('53. Graphics settings presets and DPR scaling clamp cleanly across devices', async () => {
    const { computeEffectiveDpr, getPresetGraphics } = await import('../../components/SettingsModal');
    expect(getPresetGraphics('eco')).toEqual({
      graphicsQuality: 'eco',
      shadowsEnabled: false,
      resolutionScale: 0.85,
    });
    expect(getPresetGraphics('balanced')).toEqual({
      graphicsQuality: 'balanced',
      shadowsEnabled: true,
      resolutionScale: 1,
    });
    expect(getPresetGraphics('high')).toEqual({
      graphicsQuality: 'high',
      shadowsEnabled: true,
      resolutionScale: 1.5,
    });
    // Downscaling works even on 1x screens; upscaling respects device DPR cap
    expect(computeEffectiveDpr(1, 'balanced', 0.7)).toBe(0.7);
    expect(computeEffectiveDpr(2, 'balanced', 0.85)).toBe(0.85);
    expect(computeEffectiveDpr(3, 'balanced', 1.5)).toBe(1.5);
    expect(computeEffectiveDpr(1, 'high', 1.5)).toBe(1);
    expect(computeEffectiveDpr(3, 'high', 2.5)).toBe(2);
    expect(computeEffectiveDpr(NaN, 'eco', 0.1)).toBe(0.6);
  });

  it('54. Online school map starts with all doors closed, floor gaps sealed, and accurate room culling', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { detectEnclosedRooms, findEnclosedRoomAt, findRoomForFurniture } = await import(
      '../roomCulling'
    );
    const { hasWallOrClosedDoorBetween, isDoorItemKind } = await import('../geometry');

    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/online-map.openfloor.json'), 'utf8'),
    );
    const map = applyCustomMapPatch(raw.patch);

    // 1. Every single hinged door starts closed (`doorOpen === false`) — 21 school + 1 rooftop penthouse door
    const doors = map.furniture.filter((f) => isDoorItemKind(f.kind));
    expect(doors.length).toBe(22);
    for (const d of doors) {
      expect(d.doorOpen).toBe(false);
    }

    // 1b. Main online map carries all 5 drivable Iranian cars, 15 custom photo frames (incl. above every classroom board),
    // user's office media_laptop, and 2 flags (all surviving server sanitize)
    const { DRIVABLE_CAR_KINDS } = await import('../../../shared/carKinds');
    const { sanitizeCustomMap } = await import('../../../server/rooms');
    const clean = sanitizeCustomMap(raw.patch);
    expect(clean).not.toBeNull();
    expect(clean!.furniture.length).toBe(raw.patch.furniture.length);
    for (const carKind of DRIVABLE_CAR_KINDS) {
      expect(clean!.furniture.some((f) => f.kind === carKind), `missing ${carKind}`).toBe(true);
    }
    expect(clean!.furniture.filter((f) => f.kind === 'photo_frame' && Boolean(f.imageUrl)).length).toBe(15);
    expect(clean!.furniture.filter((f) => f.kind === 'wall_speaker').length).toBe(10);
    expect(clean!.furniture.filter((f) => f.kind === 'media_laptop').length).toBeGreaterThanOrEqual(1);
    expect(clean!.furniture.filter((f) => f.kind === 'radiator_lg').length).toBe(25);
    expect(clean!.furniture.filter((f) => f.kind === 'free_whiteboard').length).toBe(13);
    expect(clean!.furniture.filter((f) => f.kind === 'flag_pole' || f.kind === 'wall_flag').length).toBe(2);

    // 2. Sealed north west-wing floor gap (3 lockers in NW F1 classroom stay on 0.45m plinth)
    expect(getFloorElevation(map, 7810, 7774, 0.45)).toBeCloseTo(0.45, 2);

    // 3. Stepping off F2 stair edge (4.45m) onto landing (3.45m) never drops to 0.00m underground
    expect(getFloorElevation(map, 8200, 7820, 4.45)).toBeCloseTo(3.45, 2);
    expect(getFloorElevation(map, 8256, 7936, 4.45)).toBeGreaterThanOrEqual(2.9);

    // 4. East stoop free_stage edge never double-lifts to 0.90m when touching fl_east_stoop
    expect(getFloorElevation(map, 8767, 8640, 0.45)).toBeCloseTo(0.45, 2);
    // East & north entry step_stairs bridge seamlessly without a 0.00m gap
    expect(getFloorElevation(map, 8960, 8600, 0.25)).toBeGreaterThan(0.35);
    expect(getFloorElevation(map, 8116, 7740, 0.25)).toBeGreaterThan(0.35);

    // 5. Wall/closed-door check blocks sitting through classroom walls and closed doors
    expect(hasWallOrClosedDoorBetween(map, 8025, 8420, 7970, 8420, 0)).toBe(true); // across closed door
    expect(hasWallOrClosedDoorBetween(map, 8025, 8600, 7970, 8600, 0)).toBe(true); // across brick wall
    expect(hasWallOrClosedDoorBetween(map, 8150, 8500, 8180, 8520, 0)).toBe(false); // open hallway

    // 6. Enclosed room culling detects all gated classrooms, leaves hallway noticeboard & open balcony visible
    const idx = detectEnclosedRooms(map);
    expect(idx.rooms.length).toBeGreaterThanOrEqual(16);
    // Every single-door classroom should only bind to its own door (no false corner-door bleed!)
    const l1EastMid = findEnclosedRoomAt(idx, 1, 8500, 8950, 0);
    expect(l1EastMid).not.toBeNull();
    expect(l1EastMid!.doorIds.length).toBe(1);
    // Courtyard flagpole stays visible outside closed classrooms
    const yardFlag = map.furniture.find((f) => f.kind === 'flag_pole')!;
    expect(yardFlag).toBeDefined();
    expect(findRoomForFurniture(idx, yardFlag)).toBeNull();
    // Majority of classroom seats & furniture are culled while doors stay closed
    const culledSeats = map.seats.filter(
      (s) => findEnclosedRoomAt(idx, s.level === 2 ? 2 : s.level === 1 ? 1 : 0, s.x, s.y, 1) !== null,
    );
    expect(culledSeats.length).toBeGreaterThanOrEqual(130);
    // Open F2 balcony tablet chairs remain visible outside enclosed rooms
    const balconyChair = map.furniture.find((f) => f.id === 'item_mxdjarlb_kq50')!;
    expect(findRoomForFurniture(idx, balconyChair)).toBeNull();
  });

  it('55. RoomManager syncs continuous elevM across join, move, peer_moved, and late-joiner welcome', () => {
    const mkWs = () => {
      const sent: Array<Record<string, unknown>> = [];
      const ws = {
        readyState: 1,
        send: (data: string) => sent.push(JSON.parse(data) as Record<string, unknown>),
      } as unknown as import('ws').WebSocket;
      return { ws, sent };
    };
    const rm = new RoomManager();
    const climber = mkWs();
    const watcher = mkWs();

    rm.handleMessage(
      climber.ws,
      JSON.stringify({
        type: 'join',
        roomId: 'elev-room',
        mapId: 'blank',
        name: 'Climber',
        color: '#2563eb',
        emoji: '',
        x: 8256,
        y: 8080,
        elevM: 0.45,
        micOn: false,
        camOn: false,
      }),
    );
    rm.handleMessage(
      watcher.ws,
      JSON.stringify({
        type: 'join',
        roomId: 'elev-room',
        mapId: 'blank',
        name: 'Watcher',
        color: '#16a34a',
        emoji: '',
        x: 8200,
        y: 8200,
        elevM: 0.45,
        micOn: false,
        camOn: false,
      }),
    );

    const wWelcome = watcher.sent.find((m) => m.type === 'welcome') as {
      peers: Array<{ name: string; elevM?: number }>;
    };
    expect(wWelcome.peers[0]?.elevM).toBeCloseTo(0.45, 2);

    // Climber walks up stairs to 2nd floor (+4.45m)
    watcher.sent.length = 0;
    rm.handleMessage(
      climber.ws,
      JSON.stringify({
        type: 'move',
        x: 8144,
        y: 8040,
        elevM: 4.45,
        facing: 1.57,
        zoneId: null,
        sittingSeatId: null,
      }),
    );
    const movedMsg = watcher.sent.find((m) => m.type === 'peer_moved') as {
      elevM?: number;
      x: number;
      y: number;
    };
    expect(movedMsg).toBeDefined();
    expect(movedMsg.elevM).toBeCloseTo(4.45, 2);

    // Out-of-range elevation is safely clamped to [0, 20]
    watcher.sent.length = 0;
    rm.handleMessage(
      climber.ws,
      JSON.stringify({
        type: 'move',
        x: 8144,
        y: 8042,
        elevM: 999,
        facing: 1.57,
        zoneId: null,
        sittingSeatId: null,
      }),
    );
    const clampedMsg = watcher.sent.find((m) => m.type === 'peer_moved') as { elevM?: number };
    expect(clampedMsg.elevM).toBe(20);
  });

  it('56. Saipa Pride 131 SE 3D model is lightweight, grounded at y=0, and exposes full animated CarRig3D handles', async () => {
    const THREE = await import('three');
    const { buildPride131Model } = await import('../pride131Model');

    const rig = buildPride131Model({
      lengthM: 3.95,
      widthM: 1.61,
      color: '#F4F6F9',
      mood: 'day',
    });
    rig.group.updateMatrixWorld(true);

    // Full animated rig contract
    expect(rig.frontSteerPivots).toHaveLength(2);
    expect(rig.wheelSpinGroups).toHaveLength(4);
    expect(rig.steeringWheelPivot).toBeDefined();
    expect(rig.steeringWheelPivot.parent).not.toBe(rig.bodyGroup); // nested inside column tilt holder
    expect(rig.brakeLightMat).not.toBe(rig.reverseLightMat);
    expect(rig.wheelRadius).toBeCloseTo(0.278, 3);
    expect(rig.rearAxleX).toBeLessThan(-1.0);
    expect(rig.halfTrackZ).toBeGreaterThan(0.6);

    // Lightweight triangle & draw-call budget + finite vertex positions/normals
    let tris = 0;
    let meshes = 0;
    let bodyMeshes = 0;
    rig.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      meshes++;
      if (obj.parent === rig.bodyGroup) bodyMeshes++;
      const g = obj.geometry;
      const pos = g.attributes.position;
      for (let i = 0; i < pos.array.length; i++) {
        expect(Number.isFinite(pos.array[i])).toBe(true);
      }
      tris += (g.index ? g.index.count : pos.count) / 3;
    });
    expect(tris).toBeGreaterThan(2500);
    expect(tris).toBeLessThan(7500);
    expect(bodyMeshes).toBeLessThan(40); // static body meshes batched by material
    expect(meshes).toBeLessThan(95);

    // Grounded flush at y=0 (no wheel-well backing poking underground) & realistic Pride 131 dimensions
    const box = new THREE.Box3().setFromObject(rig.group);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.002);
    expect(box.min.y).toBeLessThanOrEqual(0.002);
    const size = box.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(3.85);
    expect(size.x).toBeLessThan(4.15);
    expect(size.y).toBeGreaterThan(1.42);
    expect(size.y).toBeLessThan(1.65);
    expect(size.z).toBeGreaterThan(1.6);
    expect(size.z).toBeLessThan(1.98);

    // Night mood boosts idle tail lamp glow; ghost mode enables translucent materials
    const nightRig = buildPride131Model({ lengthM: 3.95, widthM: 1.61, mood: 'night' });
    expect(nightRig.brakeLightMat.emissiveIntensity).toBeGreaterThan(rig.brakeLightMat.emissiveIntensity);
    const ghostRig = buildPride131Model({ lengthM: 3.95, widthM: 1.61, ghost: true });
    expect(ghostRig.brakeLightMat.transparent).toBe(true);
  });

  it('57. Indoor lighting dims hallways & classrooms on L0 and L1 while keeping school courtyard sunny', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { detectEnclosedRooms } = await import('../roomCulling');
    const {
      buildIndoorLightingIndex,
      computeLightingRigTargets,
      sampleIndoorLighting,
    } = await import('../indoorLighting');

    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/online-map.openfloor.json'), 'utf8'),
    );
    const map = applyCustomMapPatch(raw.patch);
    const roomIndex = detectEnclosedRooms(map);
    const idx = buildIndoorLightingIndex(map, roomIndex);

    // Procedural fluorescent ceiling fixtures & glass window floor pools generated automatically
    expect(idx.ceilingLights.length).toBeGreaterThanOrEqual(12);
    expect(idx.roofRects.length).toBe(26); // F1, F2 & rooftop penthouse roof slabs
    expect(idx.glassWindows.length).toBeGreaterThan(0);

    // 1. Outdoor east courtyard & west soccer grass stay bright (indoor === 0)
    const yard = sampleIndoorLighting(idx, 9400, 8800, 0);
    expect(yard.roomKind).toBe('outdoor');
    expect(yard.indoor).toBe(0);
    expect(yard.isCovered).toBe(false);

    const grass = sampleIndoorLighting(idx, 6600, 8900, 0);
    expect(grass.roomKind).toBe('outdoor');
    expect(grass.indoor).toBe(0);

    // 2. Ground-floor central hallway (covered by roof_f1_hall_main + upper deck) is dim
    const hallL0 = sampleIndoorLighting(idx, 8160, 8800, 0);
    expect(hallL0.roomKind).toBe('hallway');
    expect(hallL0.isCovered).toBe(true);
    expect(hallL0.indoor).toBeGreaterThanOrEqual(0.65);

    // 3. Enclosed L0 classroom is dimmer with door closed than with door opened
    const l0Room = roomIndex.rooms.find((r) => r.level === 0 && r.doorIds.length > 0)!;
    expect(l0Room).toBeDefined();
    const rx = (l0Room.minX + l0Room.maxX) * 0.5;
    const ry = (l0Room.minY + l0Room.maxY) * 0.5;
    const closedSample = sampleIndoorLighting(idx, rx, ry, 0, () => false);
    const openSample = sampleIndoorLighting(idx, rx, ry, 0, () => true);
    expect(closedSample.roomKind).toBe('classroom');
    expect(closedSample.inClosedRoom).toBe(true);
    expect(closedSample.indoor).toBeGreaterThan(openSample.indoor);
    expect(closedSample.indoor).toBeGreaterThanOrEqual(0.75);

    // 4. Upper-story (L1) classroom & hallway also dim cleanly even without L1 roof_slabs
    const l1Room = roomIndex.rooms.find((r) => r.level === 1)!;
    const l1RoomSample = sampleIndoorLighting(
      idx,
      (l1Room.minX + l1Room.maxX) * 0.5,
      (l1Room.minY + l1Room.maxY) * 0.5,
      1,
      () => false,
    );
    expect(l1RoomSample.roomKind).toBe('classroom');
    expect(l1RoomSample.indoor).toBeGreaterThanOrEqual(0.65);

    const hallL1 = sampleIndoorLighting(idx, 8160, 8800, 1);
    expect(hallL1.roomKind).toBe('hallway');
    expect(hallL1.indoor).toBeGreaterThanOrEqual(0.55);

    // 5. Rig targets clearly lower ambient/IBL/exposure indoors, drop IBL/fill to 0 in eco, and keep buildMode bright
    const baseOpts = {
      mood: 'day' as const,
      nearWindow: 0,
      inClosedRoom: true,
      isCovered: true,
      isOpenWorld: true,
      isGarden: false,
      isClassroom: false,
      shadowsEnabled: true,
      quality: 'balanced' as const,
      mode: 'dim' as const,
      buildMode: false,
    };
    const outRig = computeLightingRigTargets({ ...baseOpts, indoor: 0, inClosedRoom: false, isCovered: false });
    const inRig = computeLightingRigTargets({ ...baseOpts, indoor: 0.92 });
    const moodyRig = computeLightingRigTargets({ ...baseOpts, indoor: 0.92, mode: 'moody' });
    const buildRig = computeLightingRigTargets({ ...baseOpts, indoor: 0.92, buildMode: true });
    const ecoNoShadow = computeLightingRigTargets({
      ...baseOpts,
      indoor: 0.92,
      shadowsEnabled: false,
      quality: 'eco',
    });

    expect(inRig.hemiIntensity).toBeLessThan(outRig.hemiIntensity * 0.55);
    expect(inRig.envIntensity).toBeLessThan(outRig.envIntensity * 0.4);
    expect(inRig.exposure).toBeLessThan(outRig.exposure - 0.14);
    expect(inRig.cameraFar).toBeLessThan(outRig.cameraFar * 0.3); // tight frustum clipping in closed room
    expect(inRig.playerFillIntensity).toBeGreaterThan(0.5);
    expect(outRig.playerFillIntensity).toBe(0);
    expect(moodyRig.exposure).toBeLessThan(inRig.exposure);
    expect(buildRig.hemiIntensity).toBeCloseTo(outRig.hemiIntensity, 4);
    expect(ecoNoShadow.envIntensity).toBe(0);
    expect(ecoNoShadow.fillIntensity).toBe(0);
    expect(ecoNoShadow.sunIntensity).toBeLessThan(outRig.sunIntensity * 0.38);
  });

  it('58. Device quality auto-detection & hysteresis adaptive DPR controller protect FPS across devices', async () => {
    const {
      createAdaptiveDprState,
      detectRecommendedDeviceQuality,
      stepAdaptiveDpr,
    } = await import('../indoorLighting');

    // Low-end mobile & software GPUs pick eco + no MSAA
    const weakPhone = detectRecommendedDeviceQuality({
      hardwareConcurrency: 4,
      deviceMemory: 3,
      devicePixelRatio: 3,
      isCoarsePointer: true,
    });
    expect(weakPhone.quality).toBe('eco');
    expect(weakPhone.preferAntialias).toBe(false);
    expect(weakPhone.recommendedFpsCap).toBe(60);

    const swiftShader = detectRecommendedDeviceQuality({
      hardwareConcurrency: 8,
      deviceMemory: 16,
      devicePixelRatio: 1,
      isCoarsePointer: false,
      rendererName: 'Google SwiftShader',
    });
    expect(swiftShader.quality).toBe('eco');
    expect(swiftShader.preferAntialias).toBe(false);

    // Midrange high-DPI phone disables MSAA for tile-memory speed
    const midPhone = detectRecommendedDeviceQuality({
      hardwareConcurrency: 8,
      deviceMemory: 6,
      devicePixelRatio: 3,
      isCoarsePointer: true,
    });
    expect(midPhone.quality).toBe('balanced');
    expect(midPhone.preferAntialias).toBe(false);

    // Strong desktop selects high + MSAA + uncapped FPS
    const desktop = detectRecommendedDeviceQuality({
      hardwareConcurrency: 12,
      deviceMemory: 16,
      devicePixelRatio: 1.5,
      isCoarsePointer: false,
    });
    expect(desktop.quality).toBe('high');
    expect(desktop.preferAntialias).toBe(true);
    expect(desktop.recommendedFpsCap).toBe(0);

    // Adaptive DPR steps down smoothly during sustained 28 FPS (~11s) and recovers during sustained 60 FPS
    const st = createAdaptiveDprState(1.25);
    let dropped = false;
    for (let i = 0; i < 320; i++) {
      const next = stepAdaptiveDpr(st, 1 / 28, 1.25, 0.62, true);
      if (next !== null) dropped = true;
    }
    expect(dropped).toBe(true);
    expect(st.currentDpr).toBeLessThan(1.1);
    expect(st.currentDpr).toBeGreaterThanOrEqual(0.62);

    const lowDpr = st.currentDpr;
    for (let i = 0; i < 600; i++) {
      stepAdaptiveDpr(st, 1 / 60, 1.25, 0.62, true);
    }
    expect(st.currentDpr).toBeGreaterThan(lowDpr);
    expect(st.currentDpr).toBeLessThanOrEqual(1.25);

    // Disabling adaptive DPR restores baseDpr cleanly
    st.currentDpr = 0.75;
    const restored = stepAdaptiveDpr(st, 1 / 30, 1.25, 0.62, false);
    expect(restored).toBe(1.25);
  });

  it('59. spatial hash grid matches brute-force collision/LOS/floors & auto-invalidates on door/car mutations', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const {
      getMapSpatialHash,
      queryWallsAABB,
      queryFurnitureAABB,
      queryDoorsAABB,
      queryFloorsAtPoint,
      invalidateSpatialHash,
    } = await import('../spatialHash');

    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/online-map.openfloor.json'), 'utf8'),
    );
    const p = raw.patch ?? raw;
    const school = cloneMap(getMap('blank'));
    school.walls = structuredClone(p.walls);
    school.floors = structuredClone(p.floors);
    school.furniture = structuredClone(p.furniture);
    school.seats = structuredClone(p.seats);
    school.zones = structuredClone(p.zones ?? []);

    const h1 = getMapSpatialHash(school);
    expect(getMapSpatialHash(school)).toBe(h1); // WeakMap cached hit with zero rebuild

    // Every wall in query region is strictly included vs brute-force filter
    const minX = 7650;
    const minY = 7900;
    const maxX = 8550;
    const maxY = 8900;
    const hashedWalls = queryWallsAABB(h1, 0, minX, minY, maxX, maxY);
    const hashedIds = new Set(hashedWalls.map((w) => w.id));
    for (const w of school.walls) {
      if ((w.level ?? 0) !== 0) continue;
      const wMinX = Math.min(w.x1, w.x2) - w.thickness * 0.5;
      const wMaxX = Math.max(w.x1, w.x2) + w.thickness * 0.5;
      const wMinY = Math.min(w.y1, w.y2) - w.thickness * 0.5;
      const wMaxY = Math.max(w.y1, w.y2) + w.thickness * 0.5;
      if (wMaxX >= minX && wMinX <= maxX && wMaxY >= minY && wMinY <= maxY) {
        expect(hashedIds.has(w.id)).toBe(true);
      }
    }
    expect(hashedWalls.length).toBeLessThan(school.walls.length);

    // Sample points across indoor classrooms, hallways, walls & courtyard must resolve cleanly & consistently
    const probePts = [
      [8192, 8192],
      [7800, 8200],
      [8580, 8720],
      [7600, 8000],
      [8736, 9100],
      [9200, 8500],
      [6600, 8400],
    ] as const;
    for (const [px, py] of probePts) {
      const r = resolveCollisions(school, px, py, 20, 0);
      expect(Number.isFinite(r.x) && Number.isFinite(r.y)).toBe(true);
      // Querying furniture around resolved point works without throwing
      const furnNear = queryFurnitureAABB(h1, 0, r.x - 40, r.y - 40, r.x + 40, r.y + 40);
      expect(Array.isArray(furnNear)).toBe(true);
      const floorsHere = queryFloorsAtPoint(h1, px, py);
      const bruteFloors = school.floors.filter(
        (fl) => px >= fl.x && px <= fl.x + fl.w && py >= fl.y && py <= fl.y + fl.h,
      );
      expect(floorsHere.length).toBeGreaterThanOrEqual(bruteFloors.length);
    }

    const { isDoorClosed, hasWallOrClosedDoorBetween } = await import('../geometry');
    // Mutating a closed door to open must auto-invalidate signature & unblock LOS across that door!
    const door = school.furniture.find((f) => (f.level ?? 0) === 0 && isDoorClosed(f));
    expect(door).toBeDefined();
    if (door) {
      const dCx = door.x + door.w * 0.5;
      const dCy = door.y + door.h * 0.5;
      const dRot = door.rotation ?? 0;
      const nx = -Math.sin(dRot) * 28;
      const ny = Math.cos(dRot) * 28;
      const doorsBefore = queryDoorsAABB(h1, 0, dCx - 40, dCy - 40, dCx + 40, dCy + 40);
      expect(doorsBefore.some((d) => d.id === door.id)).toBe(true);
      expect(hasWallOrClosedDoorBetween(school, dCx - nx, dCy - ny, dCx + nx, dCy + ny, 0)).toBe(
        true,
      );

      door.doorOpen = true;
      const h2 = getMapSpatialHash(school);
      expect(h2).not.toBe(h1); // auto-invalidated on doorOpen mutation
      expect(hasWallOrClosedDoorBetween(school, dCx - nx, dCy - ny, dCx + nx, dCy + ny, 0)).toBe(
        false,
      );

      invalidateSpatialHash(school);
      const h3 = getMapSpatialHash(school);
      expect(h3).not.toBe(h2);
    }

    // Moving a drivable car must also auto-invalidate hash signature
    const car = school.furniture.find((f) => f.kind === 'pride_car');
    if (car) {
      const beforeCar = getMapSpatialHash(school);
      car.x += 180;
      const afterCar = getMapSpatialHash(school);
      expect(afterCar).not.toBe(beforeCar);
    }
  });

  it('60. Camera Timewarp 2x frame generation policy guards cadence, flick-turns, teleports & defaults off', async () => {
    const { shouldReprojectFrame } = await import('../timewarpFG');
    const { loadSavedGraphics, getPresetGraphics } = await import(
      '../../components/SettingsModal'
    );

    const base = {
      enabled: true,
      hasValidHistory: true,
      lastWasGenerated: false,
      buildMode: false,
      angleDeltaRad: 0.04,
      posDeltaM: 0.08,
      fovChanged: false,
      sizeChanged: false,
    };

    // Valid odd frame after full frame -> reproject!
    expect(shouldReprojectFrame(base)).toBe(true);
    // Strict 2x cadence -> never two generated frames in a row
    expect(shouldReprojectFrame({ ...base, lastWasGenerated: true })).toBe(false);
    // Disabled / no history / build mode -> always full render
    expect(shouldReprojectFrame({ ...base, enabled: false })).toBe(false);
    expect(shouldReprojectFrame({ ...base, hasValidHistory: false })).toBe(false);
    expect(shouldReprojectFrame({ ...base, buildMode: true })).toBe(false);
    // Discontinuity guards: sudden flick (> 13° = 0.227 rad), teleport (> 0.45m), FOV/resize
    expect(shouldReprojectFrame({ ...base, angleDeltaRad: 0.35 })).toBe(false);
    expect(shouldReprojectFrame({ ...base, posDeltaM: 0.8 })).toBe(false);
    expect(shouldReprojectFrame({ ...base, fovChanged: true })).toBe(false);
    expect(shouldReprojectFrame({ ...base, sizeChanged: true })).toBe(false);

    // Defaults off in saved graphics & getPresetGraphics keeps exact 3-key contract
    expect(loadSavedGraphics().frameGeneration).toBe(false);
    expect(Object.keys(getPresetGraphics('balanced')).sort()).toEqual([
      'graphicsQuality',
      'resolutionScale',
      'shadowsEnabled',
    ]);
  });

  it('61. Football-side Live Screen Café encloses cleanly, fits >= 13 seated guests with clear screen sightlines & dim cozy lighting', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { detectEnclosedRooms, findEnclosedRoomAt } = await import('../roomCulling');
    const { buildIndoorLightingIndex, sampleIndoorLighting } = await import('../indoorLighting');
    const { hasWallOrClosedDoorBetween } = await import('../geometry');

    const raw = JSON.parse(
      fs.readFileSync(
        path.resolve(process.cwd(), 'src/engine/__tests__/fixtures/school-cafe-map.openfloor.json'),
        'utf8',
      ),
    );
    const map = applyCustomMapPatch(raw.patch);

    // Football pitch exists and café sits right beside its north touchline with zero turf overlap
    const turf = map.floors.find((f) => f.id === 'fl_mxcfl4sg_auyr')!;
    const lounge = map.floors.find((f) => f.id === 'fl_cafe_lounge')!;
    expect(turf).toBeDefined();
    expect(lounge).toBeDefined();
    expect(lounge.y + lounge.h).toBeLessThanOrEqual(turf.y);
    expect(turf.y - (lounge.y + lounge.h)).toBeLessThan(220); // right next to pitch!

    // Enclosed room detection binds both café doors (south double door & east iron glass door)
    const rIdx = detectEnclosedRooms(map);
    const cafeRoom = findEnclosedRoomAt(rIdx, 0, 6500, 7900, 0);
    expect(cafeRoom).not.toBeNull();
    expect(cafeRoom!.doorIds.sort()).toEqual(['cafe_door_east', 'cafe_door_south']);

    // Café floor plinth is 0.30m and entry steps bridge cleanly from yard
    expect(getFloorElevation(map, 6500, 7900, 0.3)).toBeCloseTo(0.3, 2);
    expect(getFloorElevation(map, 6602, 8216, 0.15)).toBeGreaterThan(0.1);
    expect(getFloorElevation(map, 7116, 7973, 0.15)).toBeGreaterThan(0.05);

    // Cozy covered indoor lighting inside café so the big live screen pops vividly
    const lIdx = buildIndoorLightingIndex(map, rIdx);
    const lSample = sampleIndoorLighting(lIdx, 6500, 7900, 0, () => false);
    expect(lSample.isCovered).toBe(true);
    expect(lSample.inClosedRoom).toBe(true);
    expect(lSample.indoor).toBeGreaterThan(0.6);

    // Giant 16:9 live cinema screen exists on north wall (inner active area strictly 16:9 for 1920×1080 / 1280×720!)
    const screen = map.furniture.find((f) => f.id === 'cafe_live_screen')!;
    expect(screen).toBeDefined();
    expect(screen.kind).toBe('screen');
    expect(screen.w).toBeGreaterThanOrEqual(220);
    const bezelM = 0.085;
    const innerW = screen.w / 44 - bezelM * 2;
    const innerH = (screen.heightM ?? 2.95) - bezelM * 2;
    expect(innerW / innerH).toBeCloseTo(16 / 9, 3);
    expect((screen.mountY ?? 0) + (screen.heightM ?? 0)).toBeLessThan(3.6); // fits under café ceiling

    // At least 15 lounge seats + 20 total indoor seats (well above 13!), non-overlapping, clear sightline to big screen!
    const indoorCafeSeats = map.seats.filter(
      (s) => s.id.startsWith('cafe_') && !s.id.startsWith('cafe_patio_'),
    );
    const loungeSeats = indoorCafeSeats.filter(
      (s) => s.style === 'lounge' || s.style === 'cushion',
    );
    expect(loungeSeats.length).toBeGreaterThanOrEqual(15);
    expect(indoorCafeSeats.length).toBeGreaterThanOrEqual(20);

    const screenFrontX = screen.x + screen.w * 0.5;
    const screenFrontY = screen.y + screen.h + 14;
    for (const s of indoorCafeSeats) {
      expect(s.x).toBeGreaterThan(6154);
      expect(s.x).toBeLessThan(7094);
      expect(s.y).toBeGreaterThan(7594);
      expect(s.y).toBeLessThan(8182);
      expect(hasWallOrClosedDoorBetween(map, s.x, s.y, screenFrontX, screenFrontY, 0)).toBe(false);
    }
    for (let i = 0; i < indoorCafeSeats.length; i++) {
      for (let j = i + 1; j < indoorCafeSeats.length; j++) {
        const d = Math.hypot(
          indoorCafeSeats[i].x - indoorCafeSeats[j].x,
          indoorCafeSeats[i].y - indoorCafeSeats[j].y,
        );
        expect(d).toBeGreaterThanOrEqual(36);
      }
    }

    // Café private acoustic zone covers interior seating
    const cafeZone = map.zones.find((z) => z.id === 'zone_cafe_main');
    expect(cafeZone).toBeDefined();
    expect(cafeZone!.kind).toBe('private');
  });

  it('62. Live board URL parser, CSS3D homography & RoomManager playOnly live screen sync work cleanly', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { parseLiveBoardUrl, computeQuadCssMatrix3d, LIVE_BOARD_RESOLUTIONS } = await import(
      '../liveBoard'
    );
    expect(LIVE_BOARD_RESOLUTIONS['1080p']).toMatchObject({ width: 1920, height: 1080 });
    expect(LIVE_BOARD_RESOLUTIONS['720p']).toMatchObject({ width: 1280, height: 720 });
    expect(LIVE_BOARD_RESOLUTIONS['1080p'].width / LIVE_BOARD_RESOLUTIONS['1080p'].height).toBeCloseTo(16 / 9, 5);
    expect(LIVE_BOARD_RESOLUTIONS['720p'].width / LIVE_BOARD_RESOLUTIONS['720p'].height).toBeCloseTo(16 / 9, 5);

    // Safe URL validation & auto-embed conversions
    expect(parseLiveBoardUrl('javascript:alert(1)')).toBeNull();
    expect(parseLiveBoardUrl('data:text/html,<h1>x</h1>')).toBeNull();
    expect(parseLiveBoardUrl('file:///etc/passwd')).toBeNull();
    expect(parseLiveBoardUrl('not a url')).toBeNull();

    const yt = parseLiveBoardUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(yt?.embedUrl).toContain('youtube.com/embed/dQw4w9WgXcQ');
    expect(yt?.mediaKind).toBe('iframe');
    expect(yt?.convertedEmbed).toBe(true);

    const ap = parseLiveBoardUrl('https://www.aparat.com/v/abc1234');
    expect(ap?.embedUrl).toBe('https://www.aparat.com/video/video/embed/videohash/abc1234/vt/frame');

    const bare = parseLiveBoardUrl('wikipedia.org');
    expect(bare?.originalUrl).toBe('https://wikipedia.org/');

    expect(parseLiveBoardUrl('https://cdn.example.com/demo.mp4')?.mediaKind).toBe('video');
    expect(parseLiveBoardUrl('https://cdn.example.com/slide.webp')?.mediaKind).toBe('image');

    // CSS3D homography produces valid matrix3d for proper quad and rejects inverted/tiny quads
    const mat = computeQuadCssMatrix3d(
      1280,
      720,
      { x: 120, y: 80 },
      { x: 640, y: 110 },
      { x: 620, y: 410 },
      { x: 100, y: 420 },
    );
    expect(mat).toMatch(/^matrix3d\(/);
    expect(
      computeQuadCssMatrix3d(
        1280,
        720,
        { x: 640, y: 80 },
        { x: 120, y: 80 },
        { x: 120, y: 400 },
        { x: 640, y: 400 },
      ),
    ).toBeNull();

    // RoomManager in locked playOnly mode syncs live board URL, screen cast, fallback frame & late-joiner welcome!
    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/online-map.openfloor.json'), 'utf8'),
    );
    const boards = raw.patch.furniture.filter((f: { kind: string }) => f.kind === 'free_whiteboard');
    expect(boards.length).toBeGreaterThanOrEqual(2);
    const urlBoardId = boards[0].id as string;
    const wbId = boards[1].id as string;
    const rm = new RoomManager({ playOnly: true, lockedMap: raw.patch });
    const makeSock = () => {
      const sent: import('../../../shared/protocol').ServerMessage[] = [];
      const ws = {
        readyState: 1,
        send: (d: string) => sent.push(JSON.parse(d) as import('../../../shared/protocol').ServerMessage),
      } as unknown as import('ws').WebSocket;
      return { ws, sent };
    };

    const host = makeSock();
    rm.handleMessage(host.ws, JSON.stringify({ type: 'join', roomId: 'school', name: 'Host', mapId: 'blank' }));

    // Reject unknown boardId in playOnly and reject dangerous javascript: URL
    rm.handleMessage(
      host.ws,
      JSON.stringify({ type: 'board_set', boardId: 'nonexistent_board', mode: 'url', url: 'https://example.com' }),
    );
    rm.handleMessage(
      host.ws,
      JSON.stringify({ type: 'board_set', boardId: urlBoardId, mode: 'url', url: 'javascript:alert(1)' }),
    );
    expect(host.sent.filter((m) => m.type === 'board_updated').length).toBe(0);

    // Valid URL cast on a school board persists for late joiners even after host disconnects!
    rm.handleMessage(
      host.ws,
      JSON.stringify({
        type: 'board_set',
        boardId: urlBoardId,
        mode: 'url',
        url: 'https://example.com/match',
        label: 'Live Match',
      }),
    );
    const upd1 = host.sent.find((m) => m.type === 'board_updated');
    expect(upd1 && upd1.type === 'board_updated' && upd1.state?.url).toBe('https://example.com/match');

    // Host also starts screen share on a second classroom whiteboard + pushes a JPEG fallback frame
    rm.handleMessage(host.ws, JSON.stringify({ type: 'board_set', boardId: wbId, mode: 'screen', label: 'My Tab' }));
    const fakeFrame = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2w==';
    rm.handleMessage(host.ws, JSON.stringify({ type: 'board_frame', boardId: wbId, dataUrl: fakeFrame }));

    // Late-joining guest (e.g., friend #13) immediately gets both liveBoards + snapshot frame in welcome!
    const guest = makeSock();
    rm.handleMessage(guest.ws, JSON.stringify({ type: 'join', roomId: 'school', name: 'Friend13', mapId: 'blank' }));
    const welcome = guest.sent.find((m) => m.type === 'welcome');
    expect(welcome && welcome.type === 'welcome' && welcome.liveBoards?.[urlBoardId]?.url).toBe(
      'https://example.com/match',
    );
    expect(welcome && welcome.type === 'welcome' && welcome.liveBoards?.[wbId]?.mode).toBe('screen');
    expect(guest.sent.some((m) => m.type === 'board_frame' && m.boardId === wbId && m.dataUrl === fakeFrame)).toBe(
      true,
    );

    // When host leaves, live screen share auto-clears while URL board remains visible for everyone!
    rm.handleDisconnect(host.ws);
    expect(guest.sent.some((m) => m.type === 'board_updated' && m.boardId === wbId && m.state === null)).toBe(true);
    expect(
      guest.sent.some((m) => m.type === 'board_updated' && m.boardId === urlBoardId && m.state === null),
    ).toBe(false);
  });

  it('63. tunes Opus SDP with FEC/DTX/mono/48kbps/20ms ptime and scales video bitrates for crowded rooms', async () => {
    const { mungeOpusSdp, computeVideoBitrateCap } = await import('../webrtc');

    const sampleSdp = [
      'v=0',
      'o=- 123 2 IN IP4 127.0.0.1',
      's=-',
      't=0 0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 0 8 111 103',
      'c=IN IP4 0.0.0.0',
      'a=rtpmap:0 PCMU/8000',
      'a=rtpmap:111 opus/48000/2',
      'a=fmtp:111 minptime=10;useinbandfec=0;stereo=1',
      'm=video 9 UDP/TLS/RTP/SAVPF 96',
      'a=rtpmap:96 VP8/90000',
    ].join('\r\n');

    const tuned = mungeOpusSdp(sampleSdp);
    // Opus promoted to first payload type
    expect(tuned).toContain('m=audio 9 UDP/TLS/RTP/SAVPF 111 0 8 103');
    // Required Meet-grade Opus fmtp parameters
    expect(tuned).toContain('useinbandfec=1');
    expect(tuned).toContain('usedtx=1');
    expect(tuned).toContain('stereo=0');
    expect(tuned).toContain('sprop-stereo=0');
    expect(tuned).toContain('maxaveragebitrate=48000');
    expect(tuned).toContain('maxplaybackrate=48000');
    expect(tuned).toContain('minptime=10');
    expect(tuned).toContain('cbr=0');
    expect(tuned).toContain('a=ptime:20');
    expect(tuned).toContain('a=maxptime:40');
    // Video section left intact
    expect(tuned).toContain('m=video 9 UDP/TLS/RTP/SAVPF 96');

    // Also inserts fmtp line cleanly when missing
    const noFmtpSdp = [
      'v=0',
      'm=audio 9 UDP/TLS/RTP/SAVPF 111',
      'a=rtpmap:111 opus/48000/2',
    ].join('\n');
    const tunedNoFmtp = mungeOpusSdp(noFmtpSdp, { maxAverageBitrate: 64000 });
    expect(tunedNoFmtp).toContain('a=fmtp:111 ');
    expect(tunedNoFmtp).toContain('maxaveragebitrate=64000');
    expect(tunedNoFmtp).toContain('useinbandfec=1');

    // Non-Opus SDP returned untouched
    const pcmuOnly = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 0\r\na=rtpmap:0 PCMU/8000';
    expect(mungeOpusSdp(pcmuOnly)).toBe(pcmuOnly);

    // Adaptive bitrate caps drop as group size grows (1-on-1 vs 13-seat Café)
    expect(computeVideoBitrateCap('cam', 1)).toBeGreaterThan(computeVideoBitrateCap('cam', 6));
    expect(computeVideoBitrateCap('cam', 6)).toBeGreaterThan(computeVideoBitrateCap('cam', 13));
    expect(computeVideoBitrateCap('screen', 1)).toBeGreaterThan(computeVideoBitrateCap('screen', 6));
    expect(computeVideoBitrateCap('screen', 6)).toBeGreaterThan(computeVideoBitrateCap('screen', 13));
  });

  it('64. encodes/decodes compact 16kHz binary voice relay frames and forwards strictly to targeted peers', async () => {
    const {
      encodeClientVoiceFrame,
      decodeClientVoiceFrame,
      encodeServerVoiceFrame,
      decodeServerVoiceFrame,
    } = await import('../../../shared/voiceBinary');
    const { RELAY_SAMPLE_RATE, RELAY_FRAME_SAMPLES, encodeMuLaw, bytesToBase64 } = await import(
      '../voiceRelay'
    );
    const { RoomManager } = await import('../../../server/rooms');

    // Wideband 16 kHz / 40 ms frame geometry
    expect(RELAY_SAMPLE_RATE).toBe(16000);
    expect(RELAY_FRAME_SAMPLES).toBe(640);

    const pcm = new Float32Array(RELAY_FRAME_SAMPLES);
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin((i / pcm.length) * Math.PI * 12) * 0.4;
    const ulaw = encodeMuLaw(pcm);

    // Round-trip C2S binary frame (deduplicates repeated targets)
    const c2s = encodeClientVoiceFrame(['peer_b', 'peer_c', 'peer_b'], 16000, 42, ulaw);
    expect(c2s).not.toBeNull();
    const decodedC2s = decodeClientVoiceFrame(c2s!);
    expect(decodedC2s).not.toBeNull();
    expect(decodedC2s!.sampleRate).toBe(16000);
    expect(decodedC2s!.seq).toBe(42);
    expect(decodedC2s!.targets).toEqual(['peer_b', 'peer_c']);
    expect(decodedC2s!.audio.byteLength).toBe(640);
    expect(decodedC2s!.audio[17]).toBe(ulaw[17]);

    // Significant wire savings vs Base64 JSON framing (>= 30% smaller for 640B payload)
    const legacyJsonBytes = Buffer.byteLength(
      JSON.stringify({
        type: 'voice_chunk',
        targets: ['peer_b', 'peer_c'],
        sr: 16000,
        seq: 42,
        data: bytesToBase64(ulaw),
      }),
      'utf8',
    );
    expect(c2s!.byteLength).toBeLessThan(legacyJsonBytes * 0.72);

    // Round-trip S2C binary frame
    const s2c = encodeServerVoiceFrame('peer_a', 16000, 42, ulaw);
    expect(s2c).not.toBeNull();
    const decodedS2c = decodeServerVoiceFrame(s2c!);
    expect(decodedS2c!.fromId).toBe('peer_a');
    expect(decodedS2c!.seq).toBe(42);
    expect(decodedS2c!.audio.byteLength).toBe(640);

    // Rejects malformed / oversized / invalid-rate frames
    expect(decodeClientVoiceFrame(new Uint8Array([0x00, 0x01, 0x3e, 0x80]))).toBeNull();
    expect(encodeClientVoiceFrame(['peer_b'], 16000, 1, new Uint8Array(3000))).toBeNull();
    expect(encodeClientVoiceFrame([], 16000, 1, ulaw)).toBeNull();

    // RoomManager.handleBinaryMessage forwards strictly to targeted peers in the same room
    const rm = new RoomManager();
    const makeBinSock = () => {
      const jsonSent: Array<Record<string, unknown>> = [];
      const binSent: Uint8Array[] = [];
      const ws = {
        readyState: 1,
        bufferedAmount: 0,
        send: (payload: string | Buffer | Uint8Array) => {
          if (typeof payload === 'string') {
            jsonSent.push(JSON.parse(payload) as Record<string, unknown>);
          } else {
            binSent.push(new Uint8Array(payload));
          }
        },
      } as unknown as import('ws').WebSocket;
      return { ws, jsonSent, binSent };
    };

    const a = makeBinSock();
    const b = makeBinSock();
    const c = makeBinSock();
    rm.handleMessage(a.ws, JSON.stringify({ type: 'join', roomId: 'cafe', name: 'A', mapId: 'blank' }));
    rm.handleMessage(b.ws, JSON.stringify({ type: 'join', roomId: 'cafe', name: 'B', mapId: 'blank' }));
    rm.handleMessage(c.ws, JSON.stringify({ type: 'join', roomId: 'cafe', name: 'C', mapId: 'blank' }));

    const idA = String(a.jsonSent.find((m) => m.type === 'welcome')?.selfId);
    const idB = String(b.jsonSent.find((m) => m.type === 'welcome')?.selfId);

    const frame = encodeClientVoiceFrame([idA, idB, idB], 16000, 100, ulaw)!;
    rm.handleBinaryMessage(a.ws, frame);

    expect(a.binSent.length).toBe(0); // never echoed back to sender
    expect(c.binSent.length).toBe(0); // never sent to untargeted peer
    expect(b.binSent.length).toBe(1); // deduplicated to single delivery
    const got = decodeServerVoiceFrame(b.binSent[0])!;
    expect(got.fromId).toBe(idA);
    expect(got.sampleRate).toBe(16000);
    expect(got.seq).toBe(100);
    expect(got.audio.byteLength).toBe(640);

    // Burst of 12 consecutive 40ms frames passes token bucket cleanly without drops
    b.binSent.length = 0;
    for (let s = 101; s <= 112; s++) {
      rm.handleBinaryMessage(a.ws, encodeClientVoiceFrame([idB], 16000, s, ulaw)!);
    }
    expect(b.binSent.length).toBe(12);
    expect(b.binSent.map((buf) => decodeServerVoiceFrame(buf)!.seq)).toEqual([
      101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112,
    ]);
  });

  it('65. generates & verifies official LiveKit HS256 JWT tokens and validates active room membership', async () => {
    const {
      normalizeLiveKitUrl,
      readLiveKitConfig,
      buildLiveKitRoomName,
      createLiveKitToken,
      verifyLiveKitToken,
    } = await import('../../../server/livekit');
    const { RoomManager } = await import('../../../server/rooms');

    // URL normalization (supports https -> wss copy-paste from dashboards; rejects unsafe schemes)
    expect(normalizeLiveKitUrl('https://demo.livekit.cloud/')).toBe('wss://demo.livekit.cloud');
    expect(normalizeLiveKitUrl('http://localhost:7880/')).toBe('ws://localhost:7880');
    expect(normalizeLiveKitUrl('wss://sfu.example.com')).toBe('wss://sfu.example.com');
    expect(normalizeLiveKitUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeLiveKitUrl('')).toBeNull();

    // Config returns null unless all 3 env vars are populated
    expect(readLiveKitConfig({ LIVEKIT_URL: 'wss://demo.livekit.cloud' })).toBeNull();
    const cfg = readLiveKitConfig({
      LIVEKIT_URL: 'https://demo.livekit.cloud/',
      LIVEKIT_API_KEY: 'APItestkey123',
      LIVEKIT_API_SECRET: 'super-secret-value-for-hs256-signing',
      LIVEKIT_ROOM_PREFIX: 'MySchool!',
    });
    expect(cfg).not.toBeNull();
    expect(cfg!.url).toBe('wss://demo.livekit.cloud');
    expect(cfg!.roomPrefix).toBe('myschool');
    expect(buildLiveKitRoomName('School_01', cfg!.roomPrefix)).toBe('myschool-school_01');

    // HS256 token creation & verification
    const nowSec = 1_800_000_000;
    const token = createLiveKitToken({
      apiKey: cfg!.apiKey,
      apiSecret: cfg!.apiSecret,
      roomName: 'myschool-school',
      identity: 'peer_42',
      name: 'Yasin',
      ttlSec: 3600,
      nowSec,
    });
    expect(token.split('.').length).toBe(3);

    const claims = verifyLiveKitToken(token, cfg!.apiSecret, nowSec + 10);
    expect(claims).not.toBeNull();
    expect(claims!.iss).toBe('APItestkey123');
    expect(claims!.sub).toBe('peer_42');
    expect(claims!.name).toBe('Yasin');
    expect(claims!.video.roomJoin).toBe(true);
    expect(claims!.video.room).toBe('myschool-school');
    expect(claims!.video.canPublish).toBe(true);
    expect(claims!.video.canSubscribe).toBe(true);

    // Rejects wrong secret, tampered payload, and expired tokens
    expect(verifyLiveKitToken(token, 'wrong-secret', nowSec + 10)).toBeNull();
    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1].slice(0, -2)}AA.${parts[2]}`;
    expect(verifyLiveKitToken(tampered, cfg!.apiSecret, nowSec + 10)).toBeNull();
    expect(verifyLiveKitToken(token, cfg!.apiSecret, nowSec + 3601)).toBeNull();

    // RoomManager membership check gates /api/livekit-token strictly to connected peers
    const rm = new RoomManager();
    const sent: Array<Record<string, unknown>> = [];
    const ws = {
      readyState: 1,
      send: (s: string) => sent.push(JSON.parse(s) as Record<string, unknown>),
    } as unknown as import('ws').WebSocket;
    rm.handleMessage(ws, JSON.stringify({ type: 'join', roomId: 'school', name: 'Ali', mapId: 'blank' }));
    const peerId = String(sent.find((m) => m.type === 'welcome')?.selfId);
    expect(rm.hasClient('school', peerId)).toBe(true);
    expect(rm.getClientName('school', peerId)).toBe('Ali');
    expect(rm.hasClient('school', 'impostor')).toBe(false);
    expect(rm.hasClient('other_room', peerId)).toBe(false);
    rm.handleDisconnect(ws);
    expect(rm.hasClient('school', peerId)).toBe(false);
  });

  it('66. builds presenter-muted / viewer-audible iframe embed URLs and relays screenAudioTrackId signaling', async () => {
    const { buildBoardIframeUrl, parseLiveBoardUrl } = await import('../liveBoard');
    const { RoomManager } = await import('../../../server/rooms');

    // YouTube: viewer gets autoplay with audio; presenter gets mute=1 (zero local echo!)
    const yt = parseLiveBoardUrl('https://youtu.be/dQw4w9WgXcQ')!;
    const ytViewer = new URL(buildBoardIframeUrl(yt.embedUrl, { muted: false, autoplay: true }));
    expect(ytViewer.searchParams.get('autoplay')).toBe('1');
    expect(ytViewer.searchParams.get('mute')).toBeNull();
    expect(ytViewer.searchParams.get('playsinline')).toBe('1');

    const ytPresenter = new URL(buildBoardIframeUrl(yt.embedUrl, { muted: true, autoplay: true }));
    expect(ytPresenter.searchParams.get('autoplay')).toBe('1');
    expect(ytPresenter.searchParams.get('mute')).toBe('1');

    // Vimeo
    const vm = parseLiveBoardUrl('https://vimeo.com/123456789')!;
    expect(buildBoardIframeUrl(vm.embedUrl, { muted: true, autoplay: true })).toContain('muted=1');
    expect(buildBoardIframeUrl(vm.embedUrl, { muted: false, autoplay: true })).not.toContain('muted=1');

    // Aparat
    const ap = parseLiveBoardUrl('https://www.aparat.com/v/abc1234')!;
    expect(buildBoardIframeUrl(ap.embedUrl, { muted: true, autoplay: true })).toContain('muted=true');
    expect(buildBoardIframeUrl(ap.embedUrl, { muted: false, autoplay: true })).not.toContain('muted=true');

    // Generic website & invalid input remain untouched
    expect(buildBoardIframeUrl('https://example.com/page', { muted: true, autoplay: true })).toBe(
      'https://example.com/page',
    );
    expect(buildBoardIframeUrl('not-a-url', { muted: true })).toBe('not-a-url');

    // WebRTC signaling preserves screenAudioTrackId so P2P peers separate tab audio from mic audio
    const rm = new RoomManager();
    const makeSock = () => {
      const sent: Array<Record<string, unknown>> = [];
      const ws = {
        readyState: 1,
        send: (s: string) => sent.push(JSON.parse(s) as Record<string, unknown>),
      } as unknown as import('ws').WebSocket;
      return { ws, sent };
    };
    const host = makeSock();
    const viewer = makeSock();
    rm.handleMessage(host.ws, JSON.stringify({ type: 'join', roomId: 'cafe', name: 'Host', mapId: 'blank' }));
    rm.handleMessage(viewer.ws, JSON.stringify({ type: 'join', roomId: 'cafe', name: 'Viewer', mapId: 'blank' }));
    const viewerId = String(viewer.sent.find((m) => m.type === 'welcome')?.selfId);

    rm.handleMessage(
      host.ws,
      JSON.stringify({
        type: 'signal',
        targetId: viewerId,
        payload: { screenTrackId: 'vid-tab-1', screenAudioTrackId: 'aud-tab-1' },
      }),
    );
    const sig = viewer.sent.find((m) => m.type === 'signal') as
      | { payload?: { screenTrackId?: string; screenAudioTrackId?: string } }
      | undefined;
    expect(sig?.payload?.screenTrackId).toBe('vid-tab-1');
    expect(sig?.payload?.screenAudioTrackId).toBe('aud-tab-1');
  });

  it('#67 custom wall photo_frame: XSS-safe URL sanitization, aspect sizing, map patch round-trip, wall snap & RoomManager sync', async () => {
    const {
      sanitizePhotoImageUrl,
      computeFrameDimensionsForAspect,
      MAX_PHOTO_DATA_URL_CHARS,
      PHOTO_MAT_NONE,
    } = await import('../../../shared/photoFrame');
    const {
      applyCustomMapPatch,
      areMapsIdenticalExceptDoors,
      cloneMap,
      getMap,
      parseMapFile,
      toCustomMapPatch,
    } = await import('../../maps');
    const { FURNITURE_CATALOG, isUpperLevelItemSupported, snapWallMountToWall } = await import(
      '../builderCatalog'
    );
    const { RoomManager } = await import('../../../server/rooms');

    // Catalog registration
    const preset = FURNITURE_CATALOG.find((p) => p.kind === 'photo_frame');
    expect(preset).toBeTruthy();
    expect(preset?.solid).toBe(false);

    // Safe raster data URLs & HTTPS URLs allowed; SVG / JS / oversized / malformed rejected
    const sampleWebp =
      'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const sampleJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';
    expect(sanitizePhotoImageUrl(sampleWebp)).toBe(sampleWebp);
    expect(sanitizePhotoImageUrl(`  ${sampleJpeg}\n `)).toBe(sampleJpeg);
    expect(sanitizePhotoImageUrl('https://cdn.example.com/gallery/art.jpg')).toBe(
      'https://cdn.example.com/gallery/art.jpg',
    );
    expect(sanitizePhotoImageUrl('data:image/svg+xml;base64,PHN2Zy8+')).toBeUndefined();
    expect(sanitizePhotoImageUrl('data:text/html;base64,PHNjcmlwdD4=')).toBeUndefined();
    expect(sanitizePhotoImageUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizePhotoImageUrl('file:///etc/passwd')).toBeUndefined();
    expect(sanitizePhotoImageUrl('blob:https://example.com/1234')).toBeUndefined();
    expect(
      sanitizePhotoImageUrl(`data:image/png;base64,${'A'.repeat(MAX_PHOTO_DATA_URL_CHARS)}`),
    ).toBeUndefined();

    // Aspect-preserving sizing clamps gracefully inside wall-friendly bounds
    const wide = computeFrameDimensionsForAspect(1.6, 16 / 9);
    expect(wide.widthM).toBe(1.6);
    expect(wide.heightM).toBeCloseTo(0.9, 2);
    const tall = computeFrameDimensionsForAspect(2.0, 9 / 16);
    expect(tall.heightM).toBeLessThanOrEqual(2.8);
    expect(tall.widthM / tall.heightM).toBeCloseTo(9 / 16, 1);

    // Wall snap aligns photo_frame flush against wall face + upper-level support check works
    const map = cloneMap(getMap('blank'));
    map.walls.push({
      id: 'w_art',
      x1: 200,
      y1: 300,
      x2: 500,
      y2: 300,
      thickness: 12,
      material: 'solid',
      occlusionHz: 1800,
      attenuation: 0.6,
    });
    map.walls.push({
      id: 'w_art_f2',
      x1: 200,
      y1: 300,
      x2: 500,
      y2: 300,
      thickness: 12,
      material: 'solid',
      occlusionHz: 1800,
      attenuation: 0.6,
      level: 1,
    });
    const snapped = snapWallMountToWall(
      map.walls,
      {
        id: 'pf_1',
        kind: 'photo_frame',
        x: 310,
        y: 316,
        w: 60,
        h: 4,
        rotation: 0,
        color: '#C8A241',
        accent: PHOTO_MAT_NONE,
        solid: false,
        heightM: 0.9,
        mountY: 1.35,
        imageUrl: sampleWebp,
      },
      { tolerance: 76, allowWindowWalls: false, faceGapPx: 0.25 },
    );
    expect(snapped.snapped).toBe(true);
    expect(snapped.item.imageUrl).toBe(sampleWebp);
    expect(
      isUpperLevelItemSupported(map, { ...snapped.item, level: 1 }, 1),
    ).toBe(true);
    expect(
      isUpperLevelItemSupported(map, { ...snapped.item, x: 900, y: 900, level: 1 }, 1),
    ).toBe(false);

    // Export / import / patch round-trip keeps valid imageUrl & drops unsafe imageUrl
    map.furniture.push(snapped.item);
    map.furniture.push({
      id: 'pf_bad',
      kind: 'photo_frame',
      x: 240,
      y: 308,
      w: 50,
      h: 4,
      color: '#1E2024',
      solid: false,
      imageUrl: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSkvPg==',
    });
    const patch = toCustomMapPatch(map);
    const envelope = JSON.stringify({
      format: 'openfloor-map',
      version: 2,
      title: 'Gallery Test',
      exportedAt: new Date().toISOString(),
      patch,
    });
    const parsed = parseMapFile(envelope);
    expect(parsed).toBeTruthy();
    const restored = applyCustomMapPatch(parsed!.patch);
    const restoredGood = restored.furniture.find((f) => f.id === 'pf_1');
    const restoredBad = restored.furniture.find((f) => f.id === 'pf_bad');
    expect(restoredGood?.kind).toBe('photo_frame');
    expect(restoredGood?.imageUrl).toBe(sampleWebp);
    expect(restoredGood?.accent).toBe(PHOTO_MAT_NONE);
    expect(restoredGood?.heightM).toBe(0.9);
    expect(restoredGood?.mountY).toBe(1.35);
    expect(restoredBad?.imageUrl).toBeUndefined();

    // Diff comparator detects imageUrl replacement so 3D map rebuilds cleanly
    const modified = cloneMap(restored);
    const modFrame = modified.furniture.find((f) => f.id === 'pf_1')!;
    modFrame.imageUrl = sampleJpeg;
    expect(areMapsIdenticalExceptDoors(restored, modified)).toBe(false);

    // Server RoomManager.handleMessage('update_map') preserves valid photo_frame imageUrl,
    // strips unsafe URLs, and rejects imageUrl attached to non-photo_frame furniture
    const rm = new RoomManager();
    const makeSock = () => {
      const sent: Array<Record<string, unknown>> = [];
      const ws = {
        readyState: 1,
        send: (s: string) => sent.push(JSON.parse(s) as Record<string, unknown>),
      } as unknown as import('ws').WebSocket;
      return { ws, sent };
    };
    const p1 = makeSock();
    const p2 = makeSock();
    rm.handleMessage(p1.ws, JSON.stringify({ type: 'join', roomId: 'gallery', name: 'A', mapId: 'blank' }));
    rm.handleMessage(p2.ws, JSON.stringify({ type: 'join', roomId: 'gallery', name: 'B', mapId: 'blank' }));
    const rawPatch = {
      ...patch,
      furniture: [
        ...patch.furniture,
        {
          id: 'table_spoof',
          kind: 'round_table',
          x: 400,
          y: 400,
          w: 80,
          h: 80,
          solid: true,
          imageUrl: sampleWebp,
        },
        {
          id: 'pf_xss',
          kind: 'photo_frame',
          x: 260,
          y: 308,
          w: 50,
          h: 4,
          solid: false,
          imageUrl: 'javascript:alert(1)',
        },
      ],
    };
    rm.handleMessage(p1.ws, JSON.stringify({ type: 'update_map', customMap: rawPatch }));
    const mapMsg = p2.sent.find((m) => m.type === 'map_updated') as
      | { customMap?: { furniture?: Array<{ id: string; imageUrl?: string }> } }
      | undefined;
    expect(mapMsg?.customMap?.furniture?.find((f) => f.id === 'pf_1')?.imageUrl).toBe(sampleWebp);
    expect(mapMsg?.customMap?.furniture?.find((f) => f.id === 'table_spoof')?.imageUrl).toBeUndefined();
    expect(mapMsg?.customMap?.furniture?.find((f) => f.id === 'pf_xss')?.imageUrl).toBeUndefined();
  });

  it('#68 rooftop school map (school-rooftop-2026-12-08): aligned stories, continuous F1->F2->Rooftop stair walk, brick penthouse & door, culling & lighting', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { applyCustomMapPatch, parseMapFile } = await import('../../maps');
    const {
      elevationToStoryLevel,
      getFloorElevation,
      getStoryBaseY,
      getWallEffectiveHeightM,
      getWallWorldBaseY,
      resolveCollisions,
    } = await import('../geometry');
    const { detectEnclosedRooms } = await import('../roomCulling');
    const { buildIndoorLightingIndex, sampleIndoorLighting } = await import('../indoorLighting');
    const { RoomManager } = await import('../../../server/rooms');

    const rawText = fs.readFileSync(
      path.resolve(process.cwd(), 'public/school-rooftop-2026-12-08.openfloor.json'),
      'utf8',
    );
    const parsed = parseMapFile(rawText);
    expect(parsed).toBeTruthy();
    const map = applyCustomMapPatch(parsed!.patch);

    // Preserves all 8 custom photo_frames and 141 seats
    const frames = map.furniture.filter((f) => f.kind === 'photo_frame');
    expect(frames.length).toBe(8);
    for (const pf of frames) {
      expect(pf.imageUrl?.startsWith('data:image/webp;base64,')).toBe(true);
    }
    expect(map.seats.length).toBe(141);

    // Story elevations: F1=0, F2=4.05m (walkable 4.45m), Roof=8.05m (walkable 8.45m)
    expect(getStoryBaseY(map, 0)).toBe(0);
    expect(getStoryBaseY(map, 1)).toBeCloseTo(4.05, 2);
    expect(getStoryBaseY(map, 2)).toBeCloseTo(8.05, 2);

    // Bug fix check: fl_west_wing aligns strictly with 7744..9856 building footprint
    const westFl = map.floors.find((f) => f.id === 'fl_west_wing');
    expect(westFl).toMatchObject({ x: 7584, y: 7744, w: 416, h: 2112, elevM: 0.45 });

    // Every L1 building wall tops flush at 8.05m (including north wall & stairwell window!)
    for (const w of map.walls) {
      if (w.level !== 1) continue;
      if (w.x1 < 7580 || w.x2 < 7580) continue; // skip outer double-height yard fence
      const topY = getWallWorldBaseY(map, w) + getWallEffectiveHeightM(w);
      expect(topY, `L1 wall ${w.id} topY`).toBeCloseTo(8.05, 2);
    }

    // Every L2 parapet tops at 9.40m (8.45 + 0.95) and every penthouse wall tops at 11.15m (8.45 + 2.70)
    for (const w of map.walls) {
      if (w.level !== 2) continue;
      const topY = getWallWorldBaseY(map, w) + getWallEffectiveHeightM(w);
      if (w.id.startsWith('wall_roof_parapet_')) {
        expect(topY, `parapet ${w.id}`).toBeCloseTo(9.4, 2);
      } else if (w.id.startsWith('wall_roof_pent_') || w.id === 'win_u_roof_pent_n') {
        expect(topY, `penthouse ${w.id}`).toBeCloseTo(11.15, 2);
      }
    }

    // Second-floor stairs sit directly stacked over first-floor stairs
    const f1Stair1 = map.furniture.find((f) => f.id === 'item_mxd593do_dws8')!;
    const f2Stair1 = map.furniture.find((f) => f.id === 'stair_roof_1')!;
    expect(f2Stair1.x).toBe(f1Stair1.x);
    expect(f2Stair1.y).toBe(f1Stair1.y);
    expect(f2Stair1.level).toBe(1);

    // Step-by-step continuous player walk simulation: F1 -> F2 -> F2 stairs -> Penthouse -> Roof -> Back down!
    const walkSegment = (
      state: { x: number; y: number; elev: number },
      tx: number,
      ty: number,
      steps = 24,
    ) => {
      const stepX = (tx - state.x) / steps;
      const stepY = (ty - state.y) / steps;
      for (let i = 1; i <= steps; i++) {
        const nx = state.x + stepX;
        const ny = state.y + stepY;
        const lvl = elevationToStoryLevel(state.elev, map);
        const res = resolveCollisions(map, nx, ny, 14, lvl);
        const nextElev = getFloorElevation(map, res.x, res.y, state.elev);
        expect(
          Math.abs(nextElev - state.elev),
          `smooth step near (${res.x.toFixed(0)},${res.y.toFixed(0)}) from ${state.elev.toFixed(2)} to ${nextElev.toFixed(2)}`,
        ).toBeLessThanOrEqual(0.35);
        state.x = res.x;
        state.y = res.y;
        state.elev = nextElev;
      }
    };

    const player = { x: 8256, y: 8130, elev: 0.45 };
    expect(getFloorElevation(map, player.x, player.y, 0.45)).toBeCloseTo(0.45, 2);

    // Climb F1 -> F2
    walkSegment(player, 8256, 7840, 40);
    expect(player.elev).toBeCloseTo(3.45, 2);
    walkSegment(player, 8144, 7840, 20);
    expect(player.elev).toBeCloseTo(3.45, 2);
    walkSegment(player, 8144, 8040, 30);
    expect(player.elev).toBeCloseTo(4.45, 2);

    // Move across F2 hall to the base of the rooftop stairs
    walkSegment(player, 8144, 8120, 16);
    walkSegment(player, 8256, 8120, 20);
    expect(player.elev).toBeCloseTo(4.45, 2);

    // Climb F2 -> Rooftop inside brick penthouse
    walkSegment(player, 8256, 7840, 48);
    expect(player.elev).toBeCloseTo(7.45, 2);
    walkSegment(player, 8144, 7840, 20);
    expect(player.elev).toBeCloseTo(7.45, 2);
    walkSegment(player, 8144, 8040, 32);
    expect(player.elev).toBeCloseTo(8.45, 2);
    expect(elevationToStoryLevel(player.elev, map)).toBe(2);

    // Closed penthouse door blocks exiting onto open roof
    const pentDoor = map.furniture.find((f) => f.id === 'door_roof_penthouse')!;
    expect(pentDoor.doorOpen).toBe(false);
    const blocked = { ...player };
    walkSegment(blocked, 8144, 8240, 25);
    expect(blocked.y).toBeLessThan(8152);

    // Safety guard wall inside penthouse blocks stepping sideways into the stairwell drop
    const guardTry = { ...player };
    walkSegment(guardTry, 8260, 8040, 20);
    expect(guardTry.x).toBeLessThan(8196);

    // Open penthouse door -> walk straight out onto open rooftop deck (all wings at 8.45m!)
    pentDoor.doorOpen = true;
    walkSegment(player, 8144, 8260, 28);
    expect(player.y).toBeGreaterThan(8240);
    expect(player.elev).toBeCloseTo(8.45, 2);

    walkSegment(player, 7800, 8600, 30);
    expect(player.elev).toBeCloseTo(8.45, 2);
    walkSegment(player, 8520, 8600, 40);
    expect(player.elev).toBeCloseTo(8.45, 2);
    walkSegment(player, 8144, 9600, 40);
    expect(player.elev).toBeCloseTo(8.45, 2);

    // Parapet keeps player safely inside rooftop bounds
    const edgeTry = { ...player };
    walkSegment(edgeTry, 8144, 9960, 24);
    expect(edgeTry.y).toBeLessThan(9850);

    // Walk back down Rooftop -> Penthouse -> F2
    walkSegment(player, 8144, 8220, 40);
    walkSegment(player, 8144, 8040, 24);
    walkSegment(player, 8144, 7840, 32);
    expect(player.elev).toBeCloseTo(7.45, 2);
    walkSegment(player, 8256, 7840, 20);
    walkSegment(player, 8256, 8120, 48);
    expect(player.elev).toBeCloseTo(4.45, 2);
    expect(elevationToStoryLevel(player.elev, map)).toBe(1);

    // Re-close door for culling/lighting checks
    pentDoor.doorOpen = false;
    const rIdx = detectEnclosedRooms(map);
    expect(rIdx.rooms.length).toBeGreaterThanOrEqual(16);
    const lIdx = buildIndoorLightingIndex(map, rIdx);
    // F2 classroom (west wing #2) is now properly covered by the new F2 ceiling + rooftop
    const f2Sample = sampleIndoorLighting(lIdx, 7800, 8550, 1, () => false);
    expect(f2Sample.isCovered).toBe(true);
    // Open rooftop deck is outdoors (uncovered)
    const roofOpenSample = sampleIndoorLighting(lIdx, 7800, 8600, 2, () => false);
    expect(roofOpenSample.isCovered).toBe(false);
    // Inside brick penthouse IS covered by roof_penthouse
    const pentSample = sampleIndoorLighting(lIdx, 8144, 8040, 2, () => false);
    expect(pentSample.isCovered).toBe(true);

    // Fits comfortably inside online multiplayer update_map broadcast
    const rm = new RoomManager();
    const sent: Array<Record<string, unknown>> = [];
    const s1 = { readyState: 1, send: () => {} } as unknown as import('ws').WebSocket;
    const s2 = {
      readyState: 1,
      send: (s: string) => sent.push(JSON.parse(s) as Record<string, unknown>),
    } as unknown as import('ws').WebSocket;
    rm.handleMessage(s1, JSON.stringify({ type: 'join', roomId: 'r_roof', name: 'A', mapId: 'blank' }));
    rm.handleMessage(s2, JSON.stringify({ type: 'join', roomId: 'r_roof', name: 'B', mapId: 'blank' }));
    rm.handleMessage(s1, JSON.stringify({ type: 'update_map', customMap: parsed!.patch }));
    const synced = sent.find((m) => m.type === 'map_updated') as
      | { customMap?: { furniture?: Array<{ kind: string; imageUrl?: string }> } }
      | undefined;
    expect(
      synced?.customMap?.furniture?.filter((f) => f.kind === 'photo_frame' && Boolean(f.imageUrl))
        .length,
    ).toBe(8);
  });

  it('69. Iranian drivable car lineup (Peugeot Pars, Samand LX, Tiba 2 Hatchback, Tondar L90) — catalog, 3D grounding, physics, patch & playOnly multiplayer sync', async () => {
    const THREE = await import('three');
    const {
      CAR_SPECS,
      DRIVABLE_CAR_KINDS,
      getCarDisplayName,
      isDrivableCarKind,
    } = await import('../../../shared/carKinds');
    const { buildIranCarModel } = await import('../iranCarsModel');
    const { FURNITURE_CATALOG } = await import('../builderCatalog');
    const {
      computeCarExitPoint,
      createCarDriveState,
      stepCarPhysics,
    } = await import('../carPhysics');
    const { isAlwaysVisibleInRoom } = await import('../roomCulling');
    const { areMapsIdenticalExceptRuntime } = await import('../../maps');

    const newKinds = ['peugeot_pars', 'samand', 'tiba2', 'l90'] as const;
    expect(DRIVABLE_CAR_KINDS).toEqual(['pride_car', ...newKinds]);

    for (const kind of DRIVABLE_CAR_KINDS) {
      expect(isDrivableCarKind(kind)).toBe(true);
      expect(isAlwaysVisibleInRoom({ kind })).toBe(true);
      const cat = FURNITURE_CATALOG.find((c) => c.kind === kind);
      expect(cat, `catalog entry for ${kind}`).toBeDefined();
      expect(cat!.category).toBe('vehicles');
      expect(cat!.solid).toBe(true);
      expect(getCarDisplayName(kind, 'fa').length).toBeGreaterThan(2);
      expect(getCarDisplayName(kind, 'en').length).toBeGreaterThan(2);
    }
    expect(isDrivableCarKind('sofa')).toBe(false);

    // 3D models: grounded at y = 0, full CarRig3D handles, lightweight mesh count, night & ghost modes
    const heights: Record<string, number> = {};
    const lengths: Record<string, number> = {};
    for (const kind of newKinds) {
      const spec = CAR_SPECS[kind];
      const dayRig = buildIranCarModel(kind, {
        lengthM: spec.lengthM,
        widthM: spec.widthM,
        color: spec.defaultColor,
        accent: spec.defaultAccent,
        mood: 'day',
      });
      expect(dayRig.frontSteerPivots.length).toBe(2);
      expect(dayRig.wheelSpinGroups.length).toBe(4);
      expect(dayRig.steeringWheelPivot).toBeDefined();
      expect(dayRig.steeringWheelPivot.position.z).toBeLessThan(0); // left-hand driver side
      expect(dayRig.rearAxleX).toBeLessThan(0);
      expect(dayRig.halfTrackZ).toBeGreaterThan(0.5);
      expect(dayRig.wheelRadius).toBeGreaterThan(0.25);

      let meshCount = 0;
      dayRig.group.traverse((obj) => {
        if ((obj as import('three').Mesh).isMesh) meshCount++;
      });
      expect(meshCount).toBeGreaterThan(25);
      expect(meshCount).toBeLessThan(220);

      dayRig.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(dayRig.group);
      expect(Number.isFinite(box.min.y) && Number.isFinite(box.max.y)).toBe(true);
      expect(Math.abs(box.min.y)).toBeLessThan(0.02); // tires touch ground y=0
      heights[kind] = box.max.y - box.min.y;
      lengths[kind] = box.max.x - box.min.x;
      expect(lengths[kind]).toBeGreaterThan(spec.lengthM * 0.92);
      expect(lengths[kind]).toBeLessThan(spec.lengthM * 1.12);

      // Raycast exterior visibility check: ensure zero plates, badges, grilles or lamps are buried inside bumper/body!
      const ray = new THREE.Raycaster();
      const checkFrontVisible = (name: string) => {
        const target = dayRig.group.getObjectByName(name);
        expect(target, `${kind} missing ${name}`).toBeDefined();
        const tb = new THREE.Box3().setFromObject(target!);
        const tc = tb.getCenter(new THREE.Vector3());
        // Offset grille probe off-center so we don't hit front_emblem right in the middle
        const probeZ = name === 'front_grille' ? tc.z + (tb.max.z - tb.min.z) * 0.28 : tc.z;
        ray.set(new THREE.Vector3(box.max.x + 2, tc.y, probeZ), new THREE.Vector3(-1, 0, 0));
        const hits = ray.intersectObject(dayRig.group, true);
        expect(hits.length, `${kind} ${name} ray hit`).toBeGreaterThan(0);
        expect(hits[0].object.name, `${kind} ${name} occluded by "${hits[0].object.name}"`).toBe(name);
      };
      const checkRearVisible = (name: string, allowSiblingGlow = false) => {
        const target = dayRig.group.getObjectByName(name);
        expect(target, `${kind} missing ${name}`).toBeDefined();
        const tb = new THREE.Box3().setFromObject(target!);
        const tc = tb.getCenter(new THREE.Vector3());
        ray.set(new THREE.Vector3(box.min.x - 2, tc.y, tc.z), new THREE.Vector3(1, 0, 0));
        const hits = ray.intersectObject(dayRig.group, true);
        expect(hits.length, `${kind} ${name} ray hit`).toBeGreaterThan(0);
        const firstHit = hits[0].object.name;
        const ok =
          firstHit === name ||
          (allowSiblingGlow && (firstHit === '' && hits.slice(0, 2).some((h) => h.object.name === name)));
        expect(ok, `${kind} ${name} occluded by "${firstHit}" (top2: ${hits.slice(0, 2).map((h) => h.object.name).join(',')})`).toBe(true);
      };

      for (const fn of ['front_plate', 'front_emblem', 'front_grille', 'headlight_L', 'headlight_R', 'front_fog_L', 'front_fog_R']) {
        checkFrontVisible(fn);
      }
      for (const rn of ['rear_plate', 'rear_emblem']) {
        checkRearVisible(rn);
      }
      checkRearVisible('taillight_L', true);
      checkRearVisible('taillight_R', true);
      if (kind === 'tiba2') checkRearVisible('rear_center_fog');

      // Night lighting raises taillight emissive intensity; ghost makes materials translucent
      const nightRig = buildIranCarModel(kind, {
        lengthM: spec.lengthM,
        widthM: spec.widthM,
        mood: 'night',
      });
      expect(nightRig.brakeLightMat.emissiveIntensity).toBeGreaterThan(
        dayRig.brakeLightMat.emissiveIntensity,
      );

      const ghostRig = buildIranCarModel(kind, {
        lengthM: spec.lengthM,
        widthM: spec.widthM,
        ghost: true,
      });
      expect(ghostRig.brakeLightMat.transparent).toBe(true);
      expect(ghostRig.brakeLightMat.opacity).toBeLessThan(0.8);
    }

    // Silhouette differentiation: Pars is longer than Tiba 2 hatchback; L90 is taller than Pars
    expect(lengths.peugeot_pars).toBeGreaterThan(lengths.tiba2 + 0.4);
    expect(heights.l90).toBeGreaterThan(heights.peugeot_pars + 0.08);

    // Per-model arcade physics tuning & exit point computation
    const testMap = cloneMap(getMap('blank'));
    testMap.walls = [];
    testMap.furniture = DRIVABLE_CAR_KINDS.map((kind, idx) => ({
      id: `car_${kind}`,
      kind,
      x: 400,
      y: 350 + idx * 200,
      w: CAR_SPECS[kind].wPx,
      h: CAR_SPECS[kind].hPx,
      rotation: 0,
      solid: true,
      color: CAR_SPECS[kind].defaultColor,
      accent: CAR_SPECS[kind].defaultAccent,
    }));

    const simulateLaunch = (kind: (typeof DRIVABLE_CAR_KINDS)[number]) => {
      const item = testMap.furniture.find((f) => f.kind === kind)!;
      const st = createCarDriveState(item);
      for (let i = 0; i < 90; i++) {
        stepCarPhysics(
          st,
          { throttle: 1, brake: 0, steer: 0, handbrake: false },
          testMap,
          1 / 60,
        );
      }
      return st;
    };
    const prideAfter = simulateLaunch('pride_car');
    const parsAfter = simulateLaunch('peugeot_pars');
    expect(parsAfter.forwardSpeedMps).toBeGreaterThan(prideAfter.forwardSpeedMps + 1.0);

    // Tiba 2 turns more sharply than heavier Samand LX
    const tibaItem = testMap.furniture.find((f) => f.kind === 'tiba2')!;
    const samandItem = testMap.furniture.find((f) => f.kind === 'samand')!;
    const tibaSt = createCarDriveState(tibaItem);
    const samandSt = createCarDriveState(samandItem);
    for (let i = 0; i < 45; i++) {
      stepCarPhysics(tibaSt, { throttle: 0.7, brake: 0, steer: 1, handbrake: false }, testMap, 1 / 60);
      stepCarPhysics(samandSt, { throttle: 0.7, brake: 0, steer: 1, handbrake: false }, testMap, 1 / 60);
    }
    expect(Math.abs(tibaSt.steerAngle)).toBeGreaterThan(Math.abs(samandSt.steerAngle));
    const exitPt = computeCarExitPoint(testMap, tibaSt);
    expect(Number.isFinite(exitPt.x) && Number.isFinite(exitPt.y)).toBe(true);

    // Map patch round-trip & runtime-only pose diff
    const patch = toCustomMapPatch(testMap);
    const restored = applyCustomMapPatch(patch);
    expect(restored.furniture.map((f) => f.kind)).toEqual([...DRIVABLE_CAR_KINDS]);
    const moved = cloneMap(restored);
    moved.furniture.find((f) => f.id === 'car_peugeot_pars')!.x += 120;
    moved.furniture.find((f) => f.id === 'car_l90')!.rotation = 0.75;
    expect(areMapsIdenticalExceptRuntime(restored, moved)).toBe(true);

    // RoomManager playOnly car_pose broadcast + persistence for late joiners on new car kinds
    const rm = new RoomManager({ playOnly: true, lockedMap: patch });
    const peerBMessages: Array<Record<string, unknown>> = [];
    const peerCMessages: Array<Record<string, unknown>> = [];
    const sA = { readyState: 1, send: () => {} } as unknown as import('ws').WebSocket;
    const sB = {
      readyState: 1,
      send: (s: string) => peerBMessages.push(JSON.parse(s) as Record<string, unknown>),
    } as unknown as import('ws').WebSocket;
    const sC = {
      readyState: 1,
      send: (s: string) => peerCMessages.push(JSON.parse(s) as Record<string, unknown>),
    } as unknown as import('ws').WebSocket;

    rm.handleMessage(sA, JSON.stringify({ type: 'join', roomId: 'r_cars', name: 'Driver', mapId: 'blank' }));
    rm.handleMessage(sB, JSON.stringify({ type: 'join', roomId: 'r_cars', name: 'Viewer', mapId: 'blank' }));
    rm.handleMessage(
      sA,
      JSON.stringify({
        type: 'car_pose',
        carId: 'car_peugeot_pars',
        x: 780,
        y: 620,
        rotation: 1.12,
        vx: 150,
        vy: 40,
        steerAngle: -0.25,
        speedMps: 11.4,
        driftIntensity: 0.65,
        driving: true,
      }),
    );

    const rel = peerBMessages.find((m) => m.type === 'car_pose' && m.carId === 'car_peugeot_pars');
    expect(rel).toBeDefined();
    expect(rel!.x).toBe(780);
    expect(rel!.y).toBe(620);

    // Late joiner sees Peugeot Pars parked at its newly driven position
    rm.handleMessage(sC, JSON.stringify({ type: 'join', roomId: 'r_cars', name: 'Late', mapId: 'blank' }));
    const welcomeC = peerCMessages.find((m) => m.type === 'welcome') as
      | { customMap?: { furniture?: Array<{ id: string; kind: string; x: number; y: number; w: number; h: number }> } }
      | undefined;
    const parsPersisted = welcomeC?.customMap?.furniture?.find((f) => f.id === 'car_peugeot_pars');
    expect(parsPersisted).toBeDefined();
    expect(parsPersisted!.x + parsPersisted!.w * 0.5).toBeCloseTo(780, 0);
    expect(parsPersisted!.y + parsPersisted!.h * 0.5).toBeCloseTo(620, 0);
  });

  it('70. gentle voice-ducked driving SFX, expanded hearing range, third-person wall/ceiling camera collision & PA speaker + media laptop broadcast', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { computeCarEngineParams, computeVoiceDuckGain } = await import('../gameAudio');
    const { resolveThirdPersonCamera } = await import('../cameraCollision');
    const { computeSpeakerBroadcastLink, isLiveBoardKind, parseLiveBoardUrl } = await import('../liveBoard');
    const { FURNITURE_CATALOG } = await import('../builderCatalog');
    const { DRIVABLE_CAR_KINDS } = await import('../../../shared/carKinds');
    const { sanitizeCustomMap } = await import('../../../server/rooms');

    // 1. Driving engine SFX stays subtle (< 0.1 gain before sfxVolume & ducking) across all 5 cars & shifts 1..4
    for (const kind of DRIVABLE_CAR_KINDS) {
      const idle = computeCarEngineParams({
        kind,
        speedMps: 0,
        throttle: 0,
        brake: 0,
        handbrake: false,
        lateralSpeedMps: 0,
      });
      const fast = computeCarEngineParams({
        kind,
        speedMps: 16,
        throttle: 1,
        brake: 0,
        handbrake: false,
        lateralSpeedMps: 0,
      });
      const drift = computeCarEngineParams({
        kind,
        speedMps: 10,
        throttle: 0.6,
        brake: 0,
        handbrake: true,
        lateralSpeedMps: 3.2,
      });
      expect(idle.engineGain).toBeGreaterThan(0.01);
      expect(idle.engineGain).toBeLessThan(0.04);
      expect(fast.engineGain).toBeGreaterThan(idle.engineGain);
      expect(fast.engineGain).toBeLessThan(0.095); // polite ceiling so voices stay clear
      expect(fast.gear).toBe(4);
      expect(idle.gear).toBe(1);
      expect(drift.skidGain).toBeGreaterThan(0.01);
      expect(drift.skidGain).toBeLessThanOrEqual(0.05);
    }
    // Voice auto-ducking drops SFX smoothly when peers or self speak
    expect(computeVoiceDuckGain(0, 0)).toBe(1);
    expect(computeVoiceDuckGain(0.18, 0)).toBeLessThan(0.6);
    expect(computeVoiceDuckGain(0, 0.22)).toBeLessThan(0.6);

    // 2. Expanded hearing range keeps voices clearly audible across wide courtyard (~25m..35m)
    const blank = cloneMap(getMap('blank'));
    const midYard = computeAcousticLink({
      map: blank,
      listenerX: 1000,
      listenerY: 1000,
      listenerFacing: 0,
      listenerZoneId: null,
      sourceX: 1000 + 25 * 44, // 25m away
      sourceY: 1000,
      sourceZoneId: null,
      maxDistance: 1540, // 35m online default
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(midYard.audible).toBe(true);
    expect(midYard.gain).toBeGreaterThan(0.22);

    // 3. Third-person camera collision against walls, closed doors & overhead ceilings on the live online school map
    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/online-map.openfloor.json'), 'utf8'),
    );
    const school = applyCustomMapPatch(raw.patch);
    const scale = 1 / 44;

    // 3a. Open courtyard: unoccluded camera stays at ideal position
    const yardCam = resolveThirdPersonCamera({
      map: school,
      scale,
      pivotX: 9400 * scale,
      pivotY: 1.48,
      pivotZ: 8800 * scale,
      baseElevY: 0,
      idealX: 9400 * scale + 3.8,
      idealY: 3.1,
      idealZ: 8800 * scale + 2.0,
    });
    expect(yardCam.hitWall).toBe(false);
    expect(yardCam.hitCeiling).toBe(false);
    expect(yardCam.overheadCeilingY).toBeNull();
    expect(yardCam.y).toBeCloseTo(3.1, 2);

    // 3b. Inside ground-floor hallway beneath roof/upper floor: camera MUST drop underneath the ceiling!
    const hallElev = getFloorElevation(school, 8160, 8800, 0.45);
    const indoorCam = resolveThirdPersonCamera({
      map: school,
      scale,
      pivotX: 8160 * scale,
      pivotY: hallElev + 1.48,
      pivotZ: 8800 * scale,
      baseElevY: hallElev,
      idealX: 8160 * scale,
      idealY: hallElev + 6.8, // would poke way outside roof without clamping!
      idealZ: 8800 * scale - 4.5,
    });
    expect(indoorCam.hitCeiling).toBe(true);
    expect(indoorCam.overheadCeilingY).not.toBeNull();
    expect(indoorCam.y).toBeLessThan(indoorCam.overheadCeilingY! - 0.15);

    // 3c. Inside enclosed classroom attempting to pull camera through brick wall: strictly clamped in front of wall!
    const testWallMap = cloneMap(getMap('blank'));
    testWallMap.walls.push({
      id: 'w_cam_test',
      x1: 500,
      y1: 200,
      x2: 500,
      y2: 800,
      thickness: 14,
      material: 'brick',
      occlusionHz: 420,
      attenuation: 0.72,
      level: 0,
      heightM: 3.2,
    });
    const wallX = 500 * scale;
    const blockedCam = resolveThirdPersonCamera({
      map: testWallMap,
      scale,
      pivotX: 460 * scale, // left of wall
      pivotY: 1.48,
      pivotZ: 500 * scale,
      baseElevY: 0,
      idealX: 660 * scale, // tries to pass behind the wall to the right!
      idealY: 2.0,
      idealZ: 500 * scale,
    });
    expect(blockedCam.hitWall).toBe(true);
    expect(blockedCam.x).toBeLessThan(wallX - 0.05);

    // 3d. Closed hinged door blocks third-person camera; opening it frees the camera
    const doorMap = cloneMap(getMap('blank'));
    doorMap.furniture.push({
      id: 'd_cam_test',
      kind: 'single_door',
      x: 490,
      y: 460,
      w: 20,
      h: 80,
      rotation: 0,
      solid: false,
      doorOpen: false,
      level: 0,
    });
    const closedDoorCam = resolveThirdPersonCamera({
      map: doorMap,
      scale,
      pivotX: 450 * scale,
      pivotY: 1.48,
      pivotZ: 500 * scale,
      baseElevY: 0,
      idealX: 650 * scale,
      idealY: 1.8,
      idealZ: 500 * scale,
    });
    expect(closedDoorCam.hitWall).toBe(true);
    expect(closedDoorCam.x).toBeLessThan(500 * scale);
    doorMap.furniture[0].doorOpen = true;
    const openDoorCam = resolveThirdPersonCamera({
      map: doorMap,
      scale,
      pivotX: 450 * scale,
      pivotY: 1.48,
      pivotZ: 500 * scale,
      baseElevY: 0,
      idealX: 650 * scale,
      idealY: 1.8,
      idealZ: 500 * scale,
    });
    expect(openDoorCam.hitWall).toBe(false);
    expect(openDoorCam.x).toBeCloseTo(650 * scale, 2);

    // 4. Wall PA Speaker (`wall_speaker`), Stand PA Speaker (`pa_speaker`) & Media Laptop (`media_laptop`) catalog, URLs, broadcast routing & playOnly sync
    const { isSpeakerKind } = await import('../liveBoard');
    expect(FURNITURE_CATALOG.some((p) => p.kind === 'wall_speaker')).toBe(true);
    expect(FURNITURE_CATALOG.some((p) => p.kind === 'pa_speaker')).toBe(true);
    expect(FURNITURE_CATALOG.some((p) => p.kind === 'media_laptop')).toBe(true);
    expect(isSpeakerKind('wall_speaker')).toBe(true);
    expect(isSpeakerKind('pa_speaker')).toBe(true);
    expect(isLiveBoardKind('media_laptop')).toBe(true);

    expect(parseLiveBoardUrl('https://cdn.example.com/track.mp3')?.mediaKind).toBe('audio');
    expect(parseLiveBoardUrl('https://soundcloud.com/artist/song')?.embedUrl).toContain('w.soundcloud.com/player');
    expect(parseLiveBoardUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT')?.embedUrl).toContain(
      'open.spotify.com/embed/track/',
    );
    expect(parseLiveBoardUrl('https://www.youtube.com/watch?v=jfKfPfyJRdk')?.embedUrl).toContain('enablejsapi=1');
    expect(parseLiveBoardUrl('javascript:alert(1)')).toBeNull();

    const paMap = cloneMap(getMap('blank'));
    paMap.furniture.push(
      { id: 'lap_dj', kind: 'media_laptop', x: 400, y: 400, w: 38, h: 28, rotation: 0, solid: false, level: 0 },
      { id: 'spk_wall', kind: 'wall_speaker', x: 2400, y: 400, w: 16, h: 10, rotation: 0, solid: false, mountY: 2.35, level: 0 },
      { id: 'spk_far_2', kind: 'pa_speaker', x: 2560, y: 400, w: 30, h: 26, rotation: 0, solid: true, level: 0 },
    );
    const patch = toCustomMapPatch(paMap);
    const srvClean = sanitizeCustomMap(patch);
    expect(srvClean?.furniture.map((f) => f.kind)).toEqual(['media_laptop', 'wall_speaker', 'pa_speaker']);
    expect(srvClean?.furniture[1].mountY).toBeCloseTo(2.35, 2);
    const reloaded = applyCustomMapPatch(srvClean!);
    expect(reloaded.furniture.map((f) => f.kind)).toEqual(['media_laptop', 'wall_speaker', 'pa_speaker']);

    // Listener stands 2050px away from the laptop (out of laptop's own reach) but right next to `spk_wall`!
    const bcast = computeSpeakerBroadcastLink({
      map: reloaded,
      laptopX: 419,
      laptopY: 414,
      laptopZoneId: null,
      listenerX: 2450,
      listenerY: 420,
      listenerFacing: 0,
      listenerZoneId: null,
      laptopMaxDistPx: 800,
      speakerMaxDistPx: 2150,
      wallOcclusionEnabled: true,
      headTracked: false,
    });
    expect(bcast.speakerCount).toBe(2);
    expect(bcast.nearestSpeakerId).toBe('spk_wall');
    expect(bcast.link.audible).toBe(true);
    expect(bcast.link.gain).toBeGreaterThan(0.85);
    expect(bcast.sourceX).toBeCloseTo(2408, 0);

    // RoomManager in locked playOnly mode allows casting websites/apps from `media_laptop` to all online peers!
    const rm = new RoomManager({ playOnly: true, lockedMap: srvClean! });
    const received: Array<Record<string, unknown>> = [];
    const djSock = { readyState: 1, send: () => {} } as unknown as import('ws').WebSocket;
    const listenerSock = {
      readyState: 1,
      send: (s: string) => received.push(JSON.parse(s) as Record<string, unknown>),
    } as unknown as import('ws').WebSocket;
    rm.handleMessage(djSock, JSON.stringify({ type: 'join', roomId: 'pa_room', name: 'DJ', mapId: 'blank' }));
    rm.handleMessage(listenerSock, JSON.stringify({ type: 'join', roomId: 'pa_room', name: 'Guest', mapId: 'blank' }));
    rm.handleMessage(
      djSock,
      JSON.stringify({
        type: 'board_set',
        boardId: 'lap_dj',
        mode: 'url',
        url: 'https://www.aparat.com/v/abc123',
        label: 'موزیک حیاط',
      }),
    );
    const upd = received.find((m) => m.type === 'board_updated' && m.boardId === 'lap_dj') as
      | { state?: { url?: string; label?: string } }
      | undefined;
    expect(upd?.state?.url).toBe('https://www.aparat.com/v/abc123');
    expect(upd?.state?.label).toBe('موزیک حیاط');
  });

  it('71. WebRTCMesh keeps remote tab/screen audio track even before metadata arrives or while initially muted, and drops it only on explicit null', async () => {
    const { WebRTCMesh } = await import('../webrtc');

    class FakeMediaStream {
      tracks: MediaStreamTrack[];
      constructor(tracks: MediaStreamTrack[] = []) {
        this.tracks = tracks;
      }
      getAudioTracks() {
        return this.tracks.filter((t) => t.kind === 'audio');
      }
    }
    const prevMS = (globalThis as Record<string, unknown>).MediaStream;
    (globalThis as Record<string, unknown>).MediaStream = FakeMediaStream;

    try {
      const bundles: Array<{ audio: number; screenAudio: number }> = [];
      const mesh = new WebRTCMesh({
        sendSignal: () => {},
        onRemoteMedia: (_pid, b) => {
          bundles.push({
            audio: b.audioStream ? b.audioStream.getAudioTracks().length : 0,
            screenAudio: b.screenAudioStream ? b.screenAudioStream.getAudioTracks().length : 0,
          });
        },
        onPeerClosed: () => {},
      });

      const micTrack = { id: 'mic_rx_1', kind: 'audio', readyState: 'live', muted: false } as unknown as MediaStreamTrack;
      // Chromium often marks a newly negotiated screenAudio receiver track `muted: true` before `<audio>` attaches
      const tabTrack = { id: 'tab_rx_2', kind: 'audio', readyState: 'live', muted: true } as unknown as MediaStreamTrack;

      const fakeEntry = {
        peerId: 'peer_b',
        pc: { connectionState: 'connected' },
        audioTransceiver: { receiver: { track: micTrack } },
        remoteAudioTracks: new Map<string, MediaStreamTrack>([
          [micTrack.id, micTrack],
          [tabTrack.id, tabTrack],
        ]),
        remoteAudioTrackId: null,
        remoteAudioStream: null,
        remoteScreenAudioTrackId: undefined as string | null | undefined,
        remoteScreenAudioStreamTrackId: null,
        remoteScreenAudioStream: null,
        remoteVideoTracks: new Map(),
        remoteScreenTrackId: null,
      };

      const emit = (mesh as unknown as { emitBundle: (e: typeof fakeEntry) => void }).emitBundle.bind(mesh);
      // 1. Before any `screenAudioTrackId` signaling message arrives, secondary audio track MUST emit!
      emit(fakeEntry);
      expect(bundles.at(-1)).toEqual({ audio: 1, screenAudio: 1 });

      // 2. Even if sender's track.id differs from receiver's local track.id (e.g. after replaceTrack / Safari), still emits!
      fakeEntry.remoteScreenAudioTrackId = 'sender_uuid_different';
      emit(fakeEntry);
      expect(bundles.at(-1)).toEqual({ audio: 1, screenAudio: 1 });

      // 3. Only when presenter explicitly sends `screenAudioTrackId: null` does secondary audio track clear
      fakeEntry.remoteScreenAudioTrackId = null;
      emit(fakeEntry);
      expect(bundles.at(-1)).toEqual({ audio: 1, screenAudio: 0 });
    } finally {
      (globalThis as Record<string, unknown>).MediaStream = prevMS;
    }
  });

  it('72. Outdoor Drift & Race Circuit (map gate, fold-free spline, lap timer, 3D mesh) + 1st-person cockpit rigs & HUD gauges for all 5 cars', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const THREE = await import('three');
    const {
      createDriftRaceState,
      formatLapTime,
      getDriftTrackSpec,
      hasDriftTrack,
      queryDriftTrackSurface,
      resolveDriftParkCollision,
      startDriftRaceCountdown,
      stepDriftRaceState,
    } = await import('../driftTrack');
    const { buildDriftTrack3D } = await import('../driftTrack3d');
    const { hasWallOrClosedDoorBetween } = await import('../geometry');
    const { buildPride131Model } = await import('../pride131Model');
    const { buildIranCarModel } = await import('../iranCarsModel');
    const { CAR_SPECS, DRIVABLE_CAR_KINDS } = await import('../../../shared/carKinds');
    const { computeCarGaugeTelemetry } = await import('../../components/CarHud');

    // 1. Main online school map carries the drift park lawn + access road and an OPEN 12m+ east courtyard gate
    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/online-map.openfloor.json'), 'utf8'),
    );
    const map = applyCustomMapPatch(raw.patch);
    expect(hasDriftTrack(map)).toBe(true);
    expect(hasWallOrClosedDoorBetween(map, 10450, 7460, 10900, 7460, 0)).toBe(false);
    // Flanking sections of east wall still enclose the yard cleanly
    expect(hasWallOrClosedDoorBetween(map, 10450, 6800, 10900, 6800, 0)).toBe(true);
    expect(hasWallOrClosedDoorBetween(map, 10450, 8200, 10900, 8200, 0)).toBe(true);

    // 2. Smooth fold-free circuit geometry, clear Donut Drift Arena separation & safe gate/barrier collision
    const spec = getDriftTrackSpec();
    expect(spec.samples.length).toBe(240);
    expect(spec.totalLengthM).toBeGreaterThan(350);
    expect(spec.totalLengthM).toBeLessThan(430);
    const outerHalf = spec.halfWidthPx + spec.curbWidthPx;
    for (let i = 0; i < spec.samples.length; i++) {
      const absK = Math.abs(spec.samples[i].curvature);
      if (absK > 1e-6) {
        expect(1 / absK).toBeGreaterThan(outerHalf + 60);
      }
      const padEdge =
        Math.hypot(spec.samples[i].x - spec.skidpad.cx, spec.samples[i].y - spec.skidpad.cy) -
        spec.skidpad.radiusPx -
        outerHalf;
      expect(padEdge).toBeGreaterThan(300);
    }
    expect(queryDriftTrackSurface(spec.startLine.x, spec.startLine.y).zone).toBe('circuit');
    expect(queryDriftTrackSurface(spec.skidpad.cx + 250, spec.skidpad.cy).zone).toBe('skidpad');
    expect(queryDriftTrackSurface(10820, spec.schoolGate.cy).zone).toBe('access');
    expect(queryDriftTrackSurface(8200, 8400).zone).toBe('outside');

    // School gate opening stays drive-through; east perimeter guardrail & central donut island bounce softly
    const gatePass = resolveDriftParkCollision(spec.schoolGate.x, spec.schoolGate.cy, 40, 300, 0);
    expect(gatePass.hit).toBe(false);
    const eastHit = resolveDriftParkCollision(spec.fenceBounds.maxX + 20, 7460, 40, 400, 0);
    expect(eastHit.hit).toBe(true);
    expect(eastHit.x).toBeLessThanOrEqual(spec.fenceBounds.maxX - 40);
    const islandHit = resolveDriftParkCollision(spec.skidpad.cx + 20, spec.skidpad.cy, 40, -200, 0);
    expect(islandHit.hit).toBe(true);

    // 3. Race countdown (3-2-1-GO), ordered checkpoints, anti-shortcut lap timing & drift banking
    const race = createDriftRaceState();
    startDriftRaceCountdown(race, 1000);
    expect(race.countdownPhase).toBe('3');
    expect(stepDriftRaceState(race, spec.startPose.x, spec.startPose.y, 0, 1950).countdownTick).toBe('2');
    expect(stepDriftRaceState(race, spec.startPose.x, spec.startPose.y, 0, 2850).countdownTick).toBe('1');
    const goEv = stepDriftRaceState(race, spec.startPose.x, spec.startPose.y, 0, 3800);
    expect(goEv.countdownTick).toBe('go');
    expect(race.lapActive).toBe(true);
    // Crossing Start/Finish early without checkpoints must NOT count as a completed lap
    const sl = spec.startLine;
    stepDriftRaceState(race, sl.x - sl.tx * 80, sl.y - sl.ty * 80, 0, 6000);
    const fakeLap = stepDriftRaceState(race, sl.x + sl.tx * 80, sl.y + sl.ty * 80, 0, 6500);
    expect(fakeLap.lapCompleted).toBeUndefined();
    // Hit all 6 ordered checkpoints + earn & bank a drift combo
    stepDriftRaceState(race, spec.checkpoints[0].x, spec.checkpoints[0].y, 480, 9000);
    for (let i = 1; i < spec.checkpoints.length; i++) {
      stepDriftRaceState(race, spec.checkpoints[i].x, spec.checkpoints[i].y, 480, 9000 + i * 3500);
    }
    const bankEv = stepDriftRaceState(race, sl.x - sl.tx * 80, sl.y - sl.ty * 80, 0, 29000);
    expect(bankEv.driftBanked?.points).toBe(480);
    expect(race.bestDriftCombo).toBe(480);
    const realLap = stepDriftRaceState(race, sl.x + sl.tx * 80, sl.y + sl.ty * 80, 0, 30500);
    expect(realLap.lapCompleted?.isBest).toBe(true);
    expect(realLap.lapCompleted?.lapMs).toBe(30500 - 3800);
    expect(formatLapTime(realLap.lapCompleted?.lapMs)).toBe('00:26.70');

    // 4. 3D Drift Track builds cleanly with finite vertices & live gantry start lights
    const track3d = buildDriftTrack3D(1 / 44, 'day');
    let trackMeshCount = 0;
    track3d.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      trackMeshCount++;
      const pos = obj.geometry.attributes.position;
      for (let i = 0; i < pos.array.length; i++) {
        expect(Number.isFinite(pos.array[i])).toBe(true);
      }
    });
    expect(trackMeshCount).toBeGreaterThan(15);
    expect(trackMeshCount).toBeLessThan(120);
    for (const ph of ['idle', '3', '2', '1', 'go'] as const) {
      expect(() => track3d.setStartLightPhase(ph, 1.5)).not.toThrow();
    }

    // 5. All 5 drivable cars expose crisp 1st-person cockpit handles (glass, headlights, headrest, eye/hood anchor)
    for (const kind of DRIVABLE_CAR_KINDS) {
      const s = CAR_SPECS[kind];
      const rig =
        kind === 'pride_car'
          ? buildPride131Model({ lengthM: s.lengthM, widthM: s.widthM, mood: 'day' })
          : buildIranCarModel(kind, { lengthM: s.lengthM, widthM: s.widthM, mood: 'day' });
      expect(rig.glassMat, `${kind} glassMat`).toBeDefined();
      expect(rig.rearGlassMat, `${kind} rearGlassMat`).toBeDefined();
      expect(rig.headlightMats?.length, `${kind} headlightMats`).toBeGreaterThanOrEqual(2);
      expect(rig.driverHeadrest, `${kind} driverHeadrest`).toBeDefined();
      expect(rig.driverEyeLocal, `${kind} driverEyeLocal`).toBeDefined();
      expect(rig.hoodCamLocal, `${kind} hoodCamLocal`).toBeDefined();
      // Left-hand driver eye aligned strictly inside the greenhouse (between beltline and roof)
      expect(rig.driverEyeLocal!.z).toBeLessThan(-0.2);
      expect(rig.driverEyeLocal!.y).toBeGreaterThan(1.1);
      expect(rig.driverEyeLocal!.y).toBeLessThan(s.heightM - 0.14);
      expect(rig.hoodCamLocal!.x).toBeGreaterThan(rig.driverEyeLocal!.x + 0.5);
    }

    // 6. Sporty HUD tachometer telemetry yields accurate N / R / 1..5 gears & normalized RPM
    expect(computeCarGaugeTelemetry(0, 0, 18, false, 0, false).gearLabel).toBe('N');
    expect(computeCarGaugeTelemetry(4, -4, 18, true, 0, false).gearLabel).toBe('R');
    const g1 = computeCarGaugeTelemetry(2.5, 2.5, 18, false, 1, false);
    const g5 = computeCarGaugeTelemetry(19, 19, 18, false, 1, false);
    expect(g1.gearLabel).toBe('1');
    expect(g5.gearLabel).toBe('5');
    expect(g5.rpmNorm).toBeGreaterThanOrEqual(0.5);
    expect(g5.rpmNorm).toBeLessThanOrEqual(1);
  });

  it('73. View-only frustum streaming & behind-camera culling skips rear objects, prioritizes ahead & defaults ON', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const THREE = await import('three');
    const { ViewFrustumTester, selectLazyStreamBatch, buildViewCullingStats } = await import('../viewCulling');
    const { getDriftTrackSpec } = await import('../driftTrack');
    const { detectEnclosedRooms } = await import('../roomCulling');
    const { loadSavedGraphics } = await import('../../components/SettingsModal');

    // 1. Default graphics preference keeps view-only loading enabled automatically
    expect(loadSavedGraphics().viewFrustumCulling).toBe(true);

    // 2. Camera at origin looking toward -Z (north)
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 300);
    cam.position.set(0, 1.6, 0);
    cam.lookAt(0, 1.6, -20);
    const tester = new ViewFrustumTester();
    tester.updateFromCamera(cam);
    expect(tester.isReady).toBe(true);

    // Ahead vs behind vs far off-axis vs maxDist vs nearKeep
    expect(tester.isSphereInView(0, 1.2, -18, 1.5)).toBe(true);
    expect(tester.isSphereInView(0, 1.2, 18, 1.5, { padM: 2.2, nearKeepM: 3.2 })).toBe(false);
    expect(tester.isSphereInView(45, 1.2, -5, 1.5, { padM: 2.0 })).toBe(false);
    expect(tester.isSphereInView(0, 1.2, -90, 1.5, { maxDistM: 60 })).toBe(false);
    expect(tester.isSphereInView(0, 1.2, 2.0, 0.8, { nearKeepM: 3.2 })).toBe(true);
    expect(tester.isBehindCameraXZ(0, 15, 1)).toBe(true);
    expect(tester.isBehindCameraXZ(0, -15, 1)).toBe(false);

    // AABB checks: ahead visible, strictly behind culled
    expect(tester.isBoxInView(-4, 0, -25, 4, 3, -15, { padM: 2.5 })).toBe(true);
    expect(tester.isBoxInView(-4, 0, 18, 4, 3, 28, { padM: 2.5, nearKeepM: 5 })).toBe(false);

    // Priority favors objects close & directly ahead over peripheral or distant ones
    const pCenter = tester.computeStreamPriority(0, -15);
    const pSide = tester.computeStreamPriority(14, -5);
    const pFar = tester.computeStreamPriority(0, -45);
    expect(pCenter).toBeLessThan(pSide);
    expect(pCenter).toBeLessThan(pFar);

    // 3. Budgeted lazy streaming prevents frame spikes & never starves heavy items
    const batch = selectLazyStreamBatch(
      [
        { item: 'far_room', priority: 40, cost: 1 },
        { item: 'near_car', priority: 6, cost: 2 },
        { item: 'mid_photo', priority: 14, cost: 1 },
        { item: 'second_car', priority: 18, cost: 2 },
      ],
      3,
    );
    expect(batch).toEqual(['near_car', 'mid_photo']);
    // Even if budget=1 and only item costs 2, at least 1 candidate streams (no starvation)
    expect(selectLazyStreamBatch([{ item: 'drift_track', priority: 5, cost: 2 }], 1)).toEqual([
      'drift_track',
    ]);

    // 4. Stats summary computes skippedPct accurately
    const st = buildViewCullingStats(12, 18, 10);
    expect(st.total).toBe(40);
    expect(st.skippedPct).toBe(70);

    // 5. Real online school + drift map: facing WEST hides east drift circuit; facing EAST reveals it & hides west rooms
    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/online-map.openfloor.json'), 'utf8'),
    );
    const map = applyCustomMapPatch(raw.patch);
    const s = 1 / 44;
    const fb = getDriftTrackSpec().fenceBounds;
    const tMinX = (fb.minX - 240) * s;
    const tMaxX = (fb.maxX + 120) * s;
    const tMinZ = (fb.minY - 120) * s;
    const tMaxZ = (fb.maxY + 120) * s;

    // Stand in courtyard (x=8800, y=7600) facing WEST (-X)
    const yardX = 8800 * s;
    const yardZ = 7600 * s;
    cam.position.set(yardX, 1.6, yardZ);
    cam.lookAt(yardX - 30, 1.6, yardZ);
    tester.updateFromCamera(cam);
    expect(
      tester.isBoxInView(tMinX, -0.5, tMinZ, tMaxX, 11.5, tMaxZ, { padM: 7.0, nearKeepM: 18.0 }),
    ).toBe(false);

    // Rotate camera EAST (+X) toward the gate & drift circuit
    cam.lookAt(yardX + 40, 1.6, yardZ);
    tester.updateFromCamera(cam);
    expect(
      tester.isBoxInView(tMinX, -0.5, tMinZ, tMaxX, 11.5, tMaxZ, { padM: 7.0, nearKeepM: 18.0 }),
    ).toBe(true);

    // Verify a substantial portion of enclosed rooms behind the camera are culled when facing EAST
    const rIdx = detectEnclosedRooms(map);
    let hiddenRooms = 0;
    for (const r of rIdx.rooms) {
      const inView = tester.isBoxInView(
        r.minX * s,
        r.level * 3,
        r.minY * s,
        r.maxX * s,
        r.level * 3 + 3.4,
        r.maxY * s,
        { maxDistM: 62, padM: 2.8, nearKeepM: 4.5 },
      );
      if (!inView) hiddenRooms++;
    }
    expect(hiddenRooms).toBeGreaterThan(Math.floor(rIdx.rooms.length * 0.5));
  });

  it('74. Responsive adaptive pixel-ratio controller ignores single hitches, scales fast under 12-48 FPS & respects 30 FPS cap', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { createAdaptiveDprState, stepAdaptiveDpr } = await import('../indoorLighting');

    // 1. Single GC/shader hitch must NOT drop resolution
    const hitchState = createAdaptiveDprState(1.5);
    hitchState.cooldownSec = 0;
    expect(stepAdaptiveDpr(hitchState, 0.14, 1.5, 0.52, true, 60)).toBeNull();
    expect(hitchState.currentDpr).toBe(1.5);

    // 2. Potato-laptop fill-rate simulation: starts at 1.5x (~21 FPS, equivalent to 12 FPS at 2x)
    //    Within ~4.5s simulated time, adaptive DPR drops down to rescue framerate without resizing every frame
    const potato = createAdaptiveDprState(1.5);
    let simSec = 0;
    let resizeCount = 0;
    while (simSec < 4.5) {
      // Frame time scales ~proportionally to pixel count (dpr^2): 12 FPS at dpr=2 => baseDt = (1/12)*(dpr/2)^2
      const fillDt = Math.max(1 / 60, (1 / 12) * Math.pow(potato.currentDpr / 2, 2));
      const changed = stepAdaptiveDpr(potato, fillDt, 1.5, 0.52, true, 60);
      if (changed !== null) resizeCount++;
      simSec += fillDt;
    }
    expect(potato.currentDpr).toBeLessThan(1.0);
    expect(potato.currentDpr).toBeGreaterThanOrEqual(0.52);
    // Quantized stepping: only a handful of canvas resizes (NOT every single frame!)
    expect(resizeCount).toBeGreaterThanOrEqual(3);
    expect(resizeCount).toBeLessThan(14);

    // 3. Respects 30 FPS cap: running steady at 30 FPS must NOT needlessly downscale resolution
    const capped = createAdaptiveDprState(1.25);
    capped.emaFps = 30;
    capped.cooldownSec = 0;
    for (let i = 0; i < 180; i++) {
      expect(stepAdaptiveDpr(capped, 1 / 30, 1.25, 0.52, true, 30)).toBeNull();
    }
    expect(capped.currentDpr).toBe(1.25);

    // 4. Gentle recovery when sustained 60 FPS headroom returns
    const recovery = createAdaptiveDprState(0.68);
    recovery.cooldownSec = 0;
    for (let i = 0; i < 240; i++) {
      stepAdaptiveDpr(recovery, 1 / 60, 1.25, 0.52, true, 60);
    }
    expect(recovery.currentDpr).toBeGreaterThan(0.68);
    expect(recovery.currentDpr).toBeLessThanOrEqual(1.25);

    // 5. Regression guard: World3DEngine.resize() must preserve adaptiveDprState.currentDpr (never overwrite back to baseDpr!)
    const w3dSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/world3d.ts'), 'utf8');
    const resizeMatch = w3dSrc.match(/public resize\(width: number, height: number\)[\s\S]{0,600}/);
    expect(resizeMatch?.[0]).toContain('this.adaptiveDprState.currentDpr');
  });

  it('75. Opening a door streams the classroom in over multiple frames instead of building 50+ meshes in one frame', async () => {
    const fs75 = await import('node:fs');
    const path75 = await import('node:path');
    const w3dSrc = fs75.readFileSync(path75.resolve(process.cwd(), 'src/engine/world3d.ts'), 'utf8');

    // 1. Lazy rooms expose an incremental builder with a strict per-frame millisecond budget
    expect(w3dSrc).toContain('materializeStep: (budgetMs: number): boolean =>');
    expect(w3dSrc).toContain('const buildBudgetMs = this.graphicsQuality');

    // 2. The door-open path must never call the one-shot materialize() for an outside-the-room door
    const lazyRoomBlock = w3dSrc.slice(
      w3dSrc.indexOf('// 1. Enclosed rooms (`lazyRooms`)'),
      w3dSrc.indexOf('// 2. Deferred 16m×16m hallway/outdoor furniture chunks'),
    );
    expect(lazyRoomBlock).toContain('this.roomsBuilding.add(i)');
    expect(lazyRoomBlock).not.toContain('streamCandidates.push');
    // Only "player already inside the room" keeps the instant build
    expect(lazyRoomBlock).toContain('if (playerInside) {');

    // 3. Door-portal line-of-sight culling exists and uses the O(1) portal centre map
    expect(w3dSrc).toContain('private doorPortalCenters = new Map');
    expect(lazyRoomBlock).toContain('hasWallOrClosedDoorBetween(');
    expect(lazyRoomBlock).toContain('doorVisibleThrough');

    // 4. Rooms are shadow-pruned right after finishing their batch (indoor furniture must not cast sun shadows)
    expect(w3dSrc).toContain('this.pruneSmallShadowCasters(roomGroup);');

    // 5. A swinging door must NOT re-render the shadow map every frame anymore
    const doorAnimBlock = w3dSrc.slice(
      w3dSrc.indexOf('const doorAlpha = 1 - Math.exp(-11 * rDt);'),
      w3dSrc.indexOf('// 4a. Continue time-sliced classroom construction'),
    );
    // Inside the swing loop only the SETTLED pose may invalidate shadows (exactly one occurrence),
    // instead of flagging the shadow map dirty on every single interpolation frame.
    const swingBlock = doorAnimBlock.slice(0, doorAnimBlock.indexOf('this.activeDoorAnims = stillMoving;'));
    expect(swingBlock.split('this.shadowDirty = true;').length - 1).toBe(1);
    expect(doorAnimBlock).toContain('if (stillMoving === 0)');

    // 6. Whiteboard canvas textures are shared so a second room never re-uploads them
    expect(w3dSrc).toContain('tex.userData = { ...(tex.userData ?? {}), shared: true };');

    // 7. Real map sanity: several classrooms carry enough furniture that one-shot building was visible
    const raw = JSON.parse(
      fs75.readFileSync(path75.resolve(process.cwd(), 'public/online-map.openfloor.json'), 'utf8'),
    );
    const { detectEnclosedRooms, findRoomForFurniture } = await import('../roomCulling');
    const map = applyCustomMapPatch(raw.patch);
    const idx = detectEnclosedRooms(map);
    const perRoom = new Map<string, number>();
    for (const f of map.furniture) {
      if (!f.kind) continue;
      const room = findRoomForFurniture(idx, f);
      if (!room) continue;
      perRoom.set(room.id, (perRoom.get(room.id) ?? 0) + 1);
    }
    const biggest = Math.max(...Array.from(perRoom.values()));
    expect(biggest).toBeGreaterThan(20);
  });

  it('76. Jump physics: frame-rate independent arc, coyote time, buffered landing press & safe network sync', async () => {
    const {
      createJumpState,
      requestJump,
      resetJumpState,
      stepJumpPhysics,
      sanitizeJumpY,
      JUMP_VELOCITY_MPS,
      JUMP_GRAVITY_MPS2,
      MAX_SYNCED_JUMP_Y_M,
    } = await import('../jumpPhysics');

    // 1. Takeoff: buffered request launches with the configured velocity
    const s = createJumpState();
    requestJump(s);
    const first = stepJumpPhysics(s, 1 / 60, true);
    expect(first.jumped).toBe(true);
    expect(s.y).toBeGreaterThan(0);
    expect(s.grounded).toBe(false);

    // 2. Peak height matches v^2 / 2g and is stable across 30 / 60 / 120 FPS integrations
    const peakAt = (fps: number) => {
      const st = createJumpState();
      requestJump(st);
      let peak = 0;
      for (let i = 0; i < fps * 3; i++) {
        stepJumpPhysics(st, 1 / fps, true);
        peak = Math.max(peak, st.y);
        if (st.grounded && i > 2) break;
      }
      return peak;
    };
    const expectedPeak = (JUMP_VELOCITY_MPS * JUMP_VELOCITY_MPS) / (2 * JUMP_GRAVITY_MPS2);
    const p30 = peakAt(30);
    const p60 = peakAt(60);
    const p120 = peakAt(120);
    expect(p30).toBeGreaterThan(expectedPeak * 0.94);
    expect(p60).toBeLessThanOrEqual(expectedPeak * 1.02);
    expect(Math.abs(p30 - p120)).toBeLessThan(0.05);
    expect(Math.abs(p60 - p120)).toBeLessThan(0.05);
    expect(expectedPeak).toBeGreaterThan(0.8);
    expect(expectedPeak).toBeLessThan(1.0);

    // 3. Always returns to exactly y = 0 (never sinks below the floor) and reports landing
    const land = createJumpState();
    requestJump(land);
    stepJumpPhysics(land, 1 / 60, true);
    let landedResult = null as ReturnType<typeof stepJumpPhysics> | null;
    for (let i = 0; i < 240; i++) {
      const r = stepJumpPhysics(land, 1 / 60, true);
      if (r.landed) landedResult = r;
    }
    expect(landedResult).not.toBeNull();
    expect(landedResult!.impactSpeed).toBeGreaterThan(4);
    expect(land.y).toBe(0);
    expect(land.grounded).toBe(true);
    expect(land.landDipM).toBeGreaterThanOrEqual(0);

    // 4. Buffered press just before landing fires instantly on touchdown (responsive feel)
    const buffered = createJumpState();
    requestJump(buffered);
    stepJumpPhysics(buffered, 1 / 60, true);
    // fall until almost grounded
    while (buffered.y > 0.05) stepJumpPhysics(buffered, 1 / 60, true);
    requestJump(buffered);
    let jumpedAgain = false;
    for (let i = 0; i < 30; i++) {
      const r = stepJumpPhysics(buffered, 1 / 60, true);
      if (r.jumped) jumpedAgain = true;
    }
    expect(jumpedAgain).toBe(true);

    // 5. Cannot jump in build mode / while driving / while seated
    const blocked = createJumpState();
    requestJump(blocked);
    for (let i = 0; i < 20; i++) stepJumpPhysics(blocked, 1 / 60, false);
    expect(blocked.y).toBe(0);

    // 6. Coyote time: stepping off a ledge still allows a short late jump
    const coyote = createJumpState();
    stepJumpPhysics(coyote, 1 / 60, true, -0.6); // dropped off a 0.6m balcony
    expect(coyote.grounded).toBe(false);
    requestJump(coyote);
    let coyoteJump = false;
    for (let i = 0; i < 4; i++) {
      const r = stepJumpPhysics(coyote, 1 / 60, true);
      if (r.jumped) coyoteJump = true;
    }
    expect(coyoteJump).toBe(true);

    // 7. Walking upstairs mid-air keeps altitude continuous (no teleport)
    const stairs = createJumpState();
    requestJump(stairs);
    stepJumpPhysics(stairs, 1 / 60, true);
    const beforeStairs = stairs.y;
    stepJumpPhysics(stairs, 1 / 60, true, 0.3);
    expect(stairs.y).toBeLessThan(beforeStairs + 0.2);

    // 8. resetJumpState cancels everything cleanly
    resetJumpState(stairs);
    expect(stairs.y).toBe(0);
    expect(stairs.vy).toBe(0);
    expect(stairs.grounded).toBe(true);

    // 9. Network sanitizer clamps hostile / huge / negative values
    expect(sanitizeJumpY(undefined)).toBe(0);
    expect(sanitizeJumpY('3')).toBe(0);
    expect(sanitizeJumpY(-4)).toBe(0);
    expect(sanitizeJumpY(Number.POSITIVE_INFINITY)).toBe(0);
    expect(sanitizeJumpY(0.42)).toBe(0.42);
    expect(sanitizeJumpY(999)).toBe(MAX_SYNCED_JUMP_Y_M);

    // 10. Protocol + server relay the transient jumpY so peers see each other jump
    const fs76 = await import('node:fs');
    const path76 = await import('node:path');
    const proto = fs76.readFileSync(path76.resolve(process.cwd(), 'shared/protocol.ts'), 'utf8');
    const rooms = fs76.readFileSync(path76.resolve(process.cwd(), 'server/rooms.ts'), 'utf8');
    expect(proto).toContain('jumpY?: number;');
    expect(rooms).toContain('clampFinite(msg.jumpY, 0, 1.8, 0)');
    const svmV = fs76.readFileSync(path76.resolve(process.cwd(), 'src/components/SpaceView.tsx'), 'utf8');
    expect(svmV).toContain("case 'Space': {");
    expect(svmV).toContain('triggerJumpRef.current();');
    expect(svmV).toContain("case 'KeyY': {");
    // Space must remain the drift handbrake inside a car
    expect(svmV).toContain("td.handbrake || keys.has('Space')");
    // Mobile jump button exists for touch players
    const mobile = fs76.readFileSync(
      path76.resolve(process.cwd(), 'src/components/MobilePlayControls.tsx'),
      'utf8',
    );
    expect(mobile).toContain('onJump: () => void;');
    expect(mobile).toContain('onJump();');
  });
});
