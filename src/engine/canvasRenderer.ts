import type { PeerState, ReactionEvent } from '../../shared/protocol';
import type { Locale } from '../i18n/translations';
import type {
  DemoSourceDef,
  FloorRegion,
  FurnitureItem,
  MapDefinition,
  MapZone,
  SeatPoint,
  WallSegment,
} from '../maps/types';
import { AVATAR_RADIUS, getBalconyOpenSide, type AcousticLink } from './geometry';
import type { Waypoint } from './pathfinding';
import { computeWallCornerJoins, type WallEndJoin } from './builderCatalog';
import { getDriftTrackSpec, hasDriftTrack } from './driftTrack';

export interface RenderPeer extends PeerState {
  renderX: number;
  renderY: number;
  renderElevM?: number;
  renderFacing: number;
  audioLevel: number;
  link?: AcousticLink;
  videoEl?: HTMLVideoElement | null;
}

export interface RenderDemoSource {
  def: DemoSourceDef;
  speaking: boolean;
  audioLevel: number;
  link: AcousticLink;
}

export interface RenderOptions {
  map: MapDefinition;
  locale: Locale;
  timeSec: number;
  camera: { x: number; y: number; zoom: number };
  self: RenderPeer;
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
}

export class FloorRenderer {
  private staticCanvas: HTMLCanvasElement | null = null;
  private cachedKey = '';

  public invalidateCache() {
    this.cachedKey = '';
  }

  private ensureStaticLayer(map: MapDefinition, locale: Locale): HTMLCanvasElement {
    const key = `${map.id}:${locale}`;
    if (this.staticCanvas && this.cachedKey === key) {
      return this.staticCanvas;
    }

    const canvas = this.staticCanvas ?? document.createElement('canvas');
    // Render static floor at 1.25x for super crisp zoom-in detail without huge memory
    const scale = 1.25;
    canvas.width = Math.round(map.width * scale);
    canvas.height = Math.round(map.height * scale);

    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.direction = locale === 'fa' ? 'rtl' : 'ltr';

    // Outer architectural paper surround
    ctx.fillStyle = map.background;
    ctx.fillRect(0, 0, map.width, map.height);

    // Subtle architectural dot grid outside the floorplan
    ctx.fillStyle = 'rgba(28, 25, 23, 0.055)';
    for (let y = 24; y < map.height; y += 32) {
      for (let x = 24; x < map.width; x += 32) {
        if (
          x > map.outerBounds.x &&
          x < map.outerBounds.x + map.outerBounds.w &&
          y > map.outerBounds.y &&
          y < map.outerBounds.y + map.outerBounds.h
        ) {
          continue;
        }
        ctx.beginPath();
        ctx.arc(x, y, 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft drop shadow beneath whole building footprint
    ctx.save();
    ctx.shadowColor = 'rgba(42, 33, 24, 0.16)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#F2EBE0';
    roundRectPath(
      ctx,
      map.outerBounds.x,
      map.outerBounds.y,
      map.outerBounds.w,
      map.outerBounds.h,
      10,
    );
    ctx.fill();
    ctx.restore();

    // Floor regions
    for (const region of map.floors) {
      drawFloorRegion(ctx, region);
    }
    if (hasDriftTrack(map)) {
      drawDriftTrack2D(ctx, locale);
    }

    // Subtle non-solid rugs & poufs underneath chairs
    for (const item of map.furniture) {
      if (item.kind === 'rug') {
        drawFurniture(ctx, item);
      }
    }

    // Zone fills & architectural outlines (base state)
    for (const zone of map.zones) {
      drawZoneBase(ctx, zone, locale);
    }

    // Soft area hint typography
    ctx.save();
    ctx.font = `500 12px ${fontFamily(locale)}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(72, 62, 52, 0.44)';
    for (const h of map.hints) {
      ctx.fillText(locale === 'fa' ? h.textFa : h.textEn, h.x, h.y);
    }
    ctx.restore();

    // Chairs & seats
    for (const seat of map.seats) {
      drawSeat(ctx, seat);
    }

    // Furniture (everything except rugs & animated fountain/firepit tops & tall trees)
    for (const item of map.furniture) {
      if (item.kind === 'rug' || item.kind === 'tree') continue;
      drawFurniture(ctx, item);
    }

    // Walls (with architectural shadow & seamless corner extensions)
    const { joins: wallJoins } = computeWallCornerJoins(map.walls);
    for (let wi = 0; wi < map.walls.length; wi++) {
      drawWall(ctx, map.walls[wi], wallJoins[wi]);
    }

    // Garden trees rendered slightly above walls/shadows for organic canopy feel
    for (const item of map.furniture) {
      if (item.kind === 'tree') {
        drawFurniture(ctx, item);
      }
    }

    // Soft window sunlight glow (static gradient wash)
    for (const win of map.windows) {
      drawWindowLight(ctx, win);
    }

    this.staticCanvas = canvas;
    this.cachedKey = key;
    return canvas;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    dpr: number,
    opts: RenderOptions,
  ) {
    const {
      map,
      locale,
      timeSec,
      camera,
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
    } = opts;

    const isOpenWorld = map.width > 4096 || map.height > 4096;
    const staticLayer = isOpenWorld ? null : this.ensureStaticLayer(map, locale);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = isOpenWorld ? (map.floors[0]?.color ?? map.background) : map.background;
    ctx.fillRect(0, 0, viewportW, viewportH);

    ctx.save();
    ctx.translate(viewportW / 2, viewportH / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    ctx.direction = locale === 'fa' ? 'rtl' : 'ltr';

    // 1. Blit pre-rendered architectural floorplan (or render viewport-culled direct layer on huge open worlds!)
    if (staticLayer) {
      ctx.drawImage(staticLayer, 0, 0, map.width, map.height);
    } else {
      const halfW = viewportW / (2 * Math.max(0.15, camera.zoom)) + 160;
      const halfH = viewportH / (2 * Math.max(0.15, camera.zoom)) + 160;
      const gx0 = Math.floor((camera.x - halfW) / 128) * 128;
      const gx1 = Math.ceil((camera.x + halfW) / 128) * 128;
      const gy0 = Math.floor((camera.y - halfH) / 128) * 128;
      const gy1 = Math.ceil((camera.y + halfH) / 128) * 128;
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = gx0; x <= gx1; x += 128) {
        ctx.moveTo(x, gy0);
        ctx.lineTo(x, gy1);
      }
      for (let y = gy0; y <= gy1; y += 128) {
        ctx.moveTo(gx0, y);
        ctx.lineTo(gx1, y);
      }
      ctx.stroke();

      for (let i = 1; i < map.floors.length; i++) {
        drawFloorRegion(ctx, map.floors[i]);
      }
      if (hasDriftTrack(map)) {
        drawDriftTrack2D(ctx, locale);
      }
      for (const item of map.furniture) {
        if (item.kind === 'rug' || item.kind === 'platform') drawFurniture(ctx, item);
      }
      for (const zone of map.zones) drawZoneBase(ctx, zone, locale);
      for (const seat of map.seats) drawSeat(ctx, seat);
      for (const item of map.furniture) {
        if (item.kind === 'rug' || item.kind === 'platform' || item.kind === 'tree') continue;
        drawFurniture(ctx, item);
      }
      const { joins: wallJoins } = computeWallCornerJoins(map.walls);
      for (let wi = 0; wi < map.walls.length; wi++) drawWall(ctx, map.walls[wi], wallJoins[wi]);
      for (const item of map.furniture) {
        if (item.kind === 'tree') drawFurniture(ctx, item);
      }
    }

    // 2. Animated water fountain ripples, firepit embers, spinning vinyl
    drawAnimatedProps(ctx, map, timeSec, demoEnabled);

    // 3. Highlight active zone when local user stands inside a private room or stage
    if (self.zoneId) {
      const z = map.zones.find((item) => item.id === self.zoneId);
      if (z) {
        drawActiveZoneHighlight(ctx, z, timeSec);
      }
    }

    // 4. Hearing radius ring around local user (only meaningful on open floor)
    const selfZone = self.zoneId ? map.zones.find((z) => z.id === self.zoneId) : null;
    if (showHearingRing && selfZone?.kind !== 'private') {
      drawHearingRing(ctx, self.renderX, self.renderY, hearingRadius, selfZone?.kind === 'stage', timeSec);
    }

    // 5. Nearest empty seat indicator
    if (nearestSeat && !self.sittingSeatId) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.5);
      ctx.save();
      ctx.strokeStyle = `rgba(217, 119, 87, ${0.45 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(nearestSeat.x, nearestSeat.y, 18 + pulse * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Click-to-walk target ripple & A* breadcrumb path
    if (path.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 119, 87, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([6, 8]);
      ctx.lineDashOffset = -timeSec * 28;
      ctx.beginPath();
      ctx.moveTo(self.renderX, self.renderY);
      for (const wp of path) {
        ctx.lineTo(wp.x, wp.y);
      }
      ctx.stroke();

      const last = path[path.length - 1];
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(217, 119, 87, 0.25)';
      ctx.beginPath();
      ctx.arc(last.x, last.y, 9 + Math.sin(timeSec * 6) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#D97757';
      ctx.beginPath();
      ctx.arc(last.x, last.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (clickRipple) {
      const age = (performance.now() - clickRipple.startedAt) / 550;
      if (age >= 0 && age < 1) {
        ctx.save();
        ctx.strokeStyle = `rgba(217, 119, 87, ${(1 - age) * 0.7})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(clickRipple.x, clickRipple.y, 6 + age * 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7. Live acoustic rays showing HRTF link & exact wall occlusion hits!
    if (showAcousticRays) {
      if (demoEnabled) {
        for (const ds of demoSources) {
          if (ds.link.audible && (ds.speaking || ds.audioLevel > 0.03)) {
            drawAcousticRay(ctx, self.renderX, self.renderY, ds.def.x, ds.def.y, ds.link, timeSec, locale);
          }
        }
      }
      for (const p of peers) {
        if (p.link?.audible && (p.speaking || p.audioLevel > 0.04 || hoveredPeerId === p.id)) {
          drawAcousticRay(ctx, self.renderX, self.renderY, p.renderX, p.renderY, p.link, timeSec, locale);
        }
      }
    }

    // 8. Demo ambient beacons (non-person items like vinyl, fountain, firepit)
    if (demoEnabled) {
      for (const ds of demoSources) {
        if (!ds.def.isPerson) {
          drawDemoBeacon(ctx, ds, timeSec, locale);
        }
      }
    }

    // 9. Depth-sorted people (demo bots + remote peers + self)
    const peopleDrawList: Array<{ y: number; draw: () => void }> = [];

    if (demoEnabled) {
      for (const ds of demoSources) {
        if (!ds.def.isPerson) continue;
        peopleDrawList.push({
          y: ds.def.y,
          draw: () =>
            drawAvatar(ctx, {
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
              sitting: ds.def.id === 'demo-sara',
              link: ds.link,
              videoEl: null,
              hovered: hoveredPeerId === ds.def.id,
              locale,
              timeSec,
            }),
        });
      }
    }

    for (const p of peers) {
      peopleDrawList.push({
        y: p.renderY,
        draw: () =>
          drawAvatar(ctx, {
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
            videoEl: p.camOn ? p.videoEl : null,
            hovered: hoveredPeerId === p.id,
            locale,
            timeSec,
          }),
      });
    }

    peopleDrawList.push({
      y: self.renderY,
      draw: () =>
        drawAvatar(ctx, {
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
          videoEl: self.camOn ? self.videoEl : null,
          hovered: false,
          locale,
          timeSec,
        }),
    });

    peopleDrawList.sort((a, b) => a.y - b.y);
    for (const item of peopleDrawList) {
      item.draw();
    }

    // 10. Floating emoji reactions
    const now = Date.now();
    for (const r of reactions) {
      const age = (now - r.timestamp) / 2400;
      if (age < 0 || age > 1) continue;
      // Track live peer position if available
      let rx = r.x;
      let ry = r.y;
      if (r.peerId === self.id) {
        rx = self.renderX;
        ry = self.renderY;
      } else {
        const peer = peers.find((p) => p.id === r.peerId);
        if (peer) {
          rx = peer.renderX;
          ry = peer.renderY;
        }
      }

      const rise = age * 64;
      const sway = Math.sin(age * Math.PI * 3) * 8;
      const alpha = age < 0.15 ? age / 0.15 : age > 0.72 ? (1 - age) / 0.28 : 1;
      const scale = age < 0.16 ? 0.5 + (age / 0.16) * 0.7 : 1.15 - age * 0.15;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(rx + sway, ry - 38 - rise);
      ctx.scale(scale, scale);
      ctx.font = '24px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.emoji, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }
}

function fontFamily(locale: Locale): string {
  return locale === 'fa'
    ? '"Vazirmatn", "Inter", system-ui, sans-serif'
    : '"Inter", "Vazirmatn", system-ui, sans-serif';
}

function roundRectPath(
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

function drawFloorRegion(ctx: CanvasRenderingContext2D, region: FloorRegion) {
  const isRaisedPlinth =
    typeof region.elevM === 'number' &&
    Number.isFinite(region.elevM) &&
    region.elevM > 0.01 &&
    region.surface !== 'water' &&
    !region.level;

  if (isRaisedPlinth) {
    // Grounded architectural drop-shadow showing the raised school plinth hovering cleanly above the yard
    ctx.save();
    const shadowOff = Math.max(4, Math.min(18, Math.round((region.elevM ?? 0) * 16)));
    ctx.shadowColor = 'rgba(28, 25, 23, 0.28)';
    ctx.shadowBlur = shadowOff * 1.3;
    ctx.shadowOffsetX = shadowOff * 0.55;
    ctx.shadowOffsetY = shadowOff * 0.7;
    ctx.fillStyle = '#9E978C';
    if (region.rounded) {
      roundRectPath(ctx, region.x, region.y, region.w, region.h, region.rounded);
      ctx.fill();
    } else {
      ctx.fillRect(region.x, region.y, region.w, region.h);
    }
    ctx.restore();
  }

  ctx.save();
  if (region.rounded) {
    roundRectPath(ctx, region.x, region.y, region.w, region.h, region.rounded);
    ctx.clip();
  } else {
    ctx.beginPath();
    ctx.rect(region.x, region.y, region.w, region.h);
    ctx.clip();
  }

  ctx.fillStyle = region.color;
  ctx.fillRect(region.x, region.y, region.w, region.h);

  const accent = region.accentColor ?? 'rgba(0,0,0,0.06)';

  switch (region.surface) {
    case 'oak':
    case 'stage_wood': {
      const plankH = region.surface === 'stage_wood' ? 18 : 22;
      const plankW = region.surface === 'stage_wood' ? 96 : 136;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      for (let y = region.y; y < region.y + region.h; y += plankH) {
        const row = Math.floor((y - region.y) / plankH);
        // Subtle tonal variation per plank
        if (row % 3 === 0) {
          ctx.fillStyle = 'rgba(130, 96, 62, 0.028)';
          ctx.fillRect(region.x, y, region.w, plankH);
        }
        ctx.beginPath();
        ctx.moveTo(region.x, y);
        ctx.lineTo(region.x + region.w, y);
        ctx.stroke();

        const offset = (row % 2) * (plankW * 0.5) + ((row * 37) % 40);
        for (let x = region.x - offset; x < region.x + region.w; x += plankW) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + plankH);
          ctx.stroke();
        }
      }
      if (region.surface === 'stage_wood') {
        // Subtle step-up drop bevel + dashed architectural step nosing highlight
        ctx.strokeStyle = 'rgba(84, 52, 26, 0.42)';
        ctx.lineWidth = 4;
        roundRectPath(ctx, region.x + 2, region.y + 2, region.w - 4, region.h - 4, region.rounded ?? 0);
        ctx.stroke();

        ctx.save();
        ctx.strokeStyle = 'rgba(255, 246, 228, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(region.x + 5, region.y + 6);
        ctx.lineTo(region.x + 5, region.y + region.h - 6);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case 'cafe_tile': {
      const tile = 32;
      ctx.fillStyle = accent;
      for (let y = region.y; y < region.y + region.h; y += tile) {
        const row = Math.floor((y - region.y) / tile);
        for (let x = region.x; x < region.x + region.w; x += tile) {
          const col = Math.floor((x - region.x) / tile);
          if ((row + col) % 2 === 0) {
            ctx.fillRect(x, y, tile, tile);
          }
        }
      }
      break;
    }

    case 'stone': {
      const tile = 56;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      for (let y = region.y; y < region.y + region.h; y += tile) {
        ctx.beginPath();
        ctx.moveTo(region.x, y);
        ctx.lineTo(region.x + region.w, y);
        ctx.stroke();
      }
      for (let x = region.x; x < region.x + region.w; x += tile) {
        ctx.beginPath();
        ctx.moveTo(x, region.y);
        ctx.lineTo(x, region.y + region.h);
        ctx.stroke();
      }
      break;
    }

    case 'terrazzo':
    case 'gravel': {
      // Deterministic decorative flecks (use unsigned >>> shifts so radii are never negative!)
      const step = region.surface === 'gravel' ? 22 : 34;
      for (let y = region.y + 8; y < region.y + region.h; y += step) {
        for (let x = region.x + 8; x < region.x + region.w; x += step) {
          const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
          const ox = (hash % 18) - 9;
          const oy = ((hash >>> 5) % 18) - 9;
          const r = 1 + ((hash >>> 10) % 3) * 0.6;
          ctx.fillStyle =
            hash % 3 === 0 ? accent : hash % 3 === 1 ? 'rgba(180, 145, 110, 0.22)' : 'rgba(255,255,255,0.4)';
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, Math.max(0.8, r), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'carpet': {
      // Soft woven noise lines
      ctx.strokeStyle = accent;
      ctx.lineWidth = 0.75;
      ctx.globalAlpha = 0.55;
      for (let y = region.y; y < region.y + region.h; y += 10) {
        ctx.beginPath();
        ctx.moveTo(region.x, y);
        ctx.lineTo(region.x + region.w, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'grass': {
      // Vibrant sunlit lawn mowing bands & layered grass tufts
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.48;
      for (let x = region.x; x < region.x + region.w; x += 88) {
        ctx.fillRect(x, region.y, 44, region.h);
      }
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = 'rgba(22, 68, 22, 0.55)';
      for (let y = region.y + 18; y < region.y + region.h; y += 38) {
        for (let x = region.x + 18; x < region.x + region.w; x += 38) {
          const h = ((x * 31) ^ (y * 97)) >>> 0;
          ctx.beginPath();
          ctx.arc(x + (h % 19) - 9, y + ((h >>> 4) % 19) - 9, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'football_turf': {
      // Stadium football turf with mowed bands + crisp white pitch lines
      const portrait = region.h > region.w * 1.05;
      ctx.save();
      const cx = region.x + region.w / 2;
      const cy = region.y + region.h / 2;
      const W = portrait ? region.h : region.w;
      const H = portrait ? region.w : region.h;
      ctx.translate(cx, cy);
      if (portrait) ctx.rotate(Math.PI / 2);
      ctx.translate(-W / 2, -H / 2);

      const stripes = 10;
      const sw = W / stripes;
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.52;
      for (let i = 0; i < stripes; i += 2) {
        ctx.fillRect(i * sw, 0, sw, H);
      }
      ctx.globalAlpha = 1;

      const padX = Math.max(6, W * 0.05);
      const padY = Math.max(6, H * 0.07);
      const fx = padX;
      const fy = padY;
      const fw = Math.max(8, W - padX * 2);
      const fh = Math.max(8, H - padY * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = Math.max(1.5, Math.min(3.5, Math.min(fw, fh) * 0.018));
      ctx.strokeRect(fx, fy, fw, fh);
      ctx.beginPath();
      ctx.moveTo(W / 2, fy);
      ctx.lineTo(W / 2, fy + fh);
      ctx.stroke();
      const cr = Math.min(fw * 0.11, fh * 0.21);
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, cr, 0, Math.PI * 2);
      ctx.stroke();
      const penW = fw * 0.155;
      const penH = fh * 0.54;
      ctx.strokeRect(fx, H / 2 - penH / 2, penW, penH);
      ctx.strokeRect(fx + fw - penW, H / 2 - penH / 2, penW, penH);
      ctx.restore();
      break;
    }

    case 'sport_court': {
      // Two-tone acrylic basketball / volleyball court with crisp white lines
      const portrait = region.h > region.w * 1.05;
      ctx.save();
      const cx = region.x + region.w / 2;
      const cy = region.y + region.h / 2;
      const W = portrait ? region.h : region.w;
      const H = portrait ? region.w : region.h;
      ctx.translate(cx, cy);
      if (portrait) ctx.rotate(Math.PI / 2);
      ctx.translate(-W / 2, -H / 2);

      const padX = Math.max(6, W * 0.055);
      const padY = Math.max(6, H * 0.075);
      const fw = Math.max(8, W - padX * 2);
      const fh = Math.max(8, H - padY * 2);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = region.color;
      ctx.fillRect(padX, padY, fw, fh);

      const keyW = fw * 0.18;
      const keyH = fh * 0.34;
      const cr = Math.min(fw * 0.095, fh * 0.19);
      ctx.fillStyle = accent;
      ctx.fillRect(padX, H / 2 - keyH / 2, keyW, keyH);
      ctx.fillRect(padX + fw - keyW, H / 2 - keyH / 2, keyW, keyH);
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, cr, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = Math.max(1.5, Math.min(3.2, Math.min(fw, fh) * 0.017));
      ctx.strokeRect(padX, padY, fw, fh);
      ctx.beginPath();
      ctx.moveTo(W / 2, padY);
      ctx.lineTo(W / 2, padY + fh);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, cr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(padX, H / 2 - keyH / 2, keyW, keyH);
      ctx.strokeRect(padX + fw - keyW, H / 2 - keyH / 2, keyW, keyH);
      ctx.restore();
      break;
    }

    case 'asphalt': {
      // Schoolyard dark asphalt mineral flecks + faint seams
      ctx.fillStyle = accent;
      for (let y = region.y + 6; y < region.y + region.h; y += 16) {
        for (let x = region.x + 6; x < region.x + region.w; x += 16) {
          const hash = ((x * 2654435761) ^ (y * 1597334677)) >>> 0;
          ctx.fillStyle = hash % 5 === 0 ? 'rgba(220,226,232,0.16)' : 'rgba(15,18,22,0.22)';
          ctx.fillRect(x + (hash % 11) - 5, y + ((hash >>> 4) % 11) - 5, 2, 2);
        }
      }
      break;
    }

    case 'cement_tile': {
      // Uniform single-color pressed cement paving tiles with crisp dark mortar joints & 2x2 anti-slip grooves
      const tile = 26;
      for (let y = region.y; y < region.y + region.h; y += tile) {
        for (let x = region.x; x < region.x + region.w; x += tile) {
          // Subtle inner 2x2 anti-slip cross groove (identical tone across every tile)
          ctx.globalAlpha = 0.3;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(x + tile / 2, y + 2);
          ctx.lineTo(x + tile / 2, y + tile - 2);
          ctx.moveTo(x + 2, y + tile / 2);
          ctx.lineTo(x + tile - 2, y + tile / 2);
          ctx.stroke();
          // Crisp outer mortar joint
          ctx.globalAlpha = 0.82;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.25;
          ctx.strokeRect(x, y, tile, tile);
        }
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'brick_paver': {
      // Interlocking running-bond courtyard brick / cobble paver
      const bw = 24;
      const bh = 12;
      ctx.strokeStyle = 'rgba(224, 214, 198, 0.52)';
      ctx.lineWidth = 1;
      for (let y = region.y; y < region.y + region.h; y += bh) {
        const row = Math.floor((y - region.y) / bh);
        const off = (row % 2) * (bw / 2);
        for (let x = region.x - off; x < region.x + region.w; x += bw) {
          if (((row * 7 + Math.floor(x / bw)) & 3) === 0) {
            ctx.fillStyle = accent;
            ctx.globalAlpha = 0.35;
            ctx.fillRect(x, y, bw, bh);
            ctx.globalAlpha = 1;
          }
          ctx.strokeRect(x, y, bw, bh);
        }
      }
      break;
    }

    case 'ceramic':
    case 'marble':
    case 'concrete': {
      const tile = region.surface === 'ceramic' ? 36 : 64;
      ctx.strokeStyle = accent;
      ctx.globalAlpha = region.surface === 'ceramic' ? 0.55 : 0.42;
      ctx.lineWidth = region.surface === 'concrete' ? 1.4 : 1;
      for (let y = region.y; y < region.y + region.h; y += tile) {
        ctx.beginPath();
        ctx.moveTo(region.x, y);
        ctx.lineTo(region.x + region.w, y);
        ctx.stroke();
      }
      for (let x = region.x; x < region.x + region.w; x += tile) {
        ctx.beginPath();
        ctx.moveTo(x, region.y);
        ctx.lineTo(x, region.y + region.h);
        ctx.stroke();
      }
      if (region.surface === 'marble') {
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 1.6;
        for (let y = region.y + 18; y < region.y + region.h; y += tile) {
          ctx.beginPath();
          ctx.moveTo(region.x, y);
          ctx.lineTo(region.x + region.w, y + 18);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'water': {
      // Turquoise reflecting pool curb + inner depth gradient
      const grad = ctx.createRadialGradient(
        region.x + region.w / 2,
        region.y + region.h / 2,
        16,
        region.x + region.w / 2,
        region.y + region.h / 2,
        Math.max(region.w, region.h) * 0.65,
      );
      grad.addColorStop(0, '#8AD0D4');
      grad.addColorStop(1, '#4E98A0');
      ctx.fillStyle = grad;
      ctx.fillRect(region.x, region.y, region.w, region.h);

      ctx.strokeStyle = '#E8DFD1';
      ctx.lineWidth = 10;
      roundRectPath(ctx, region.x, region.y, region.w, region.h, region.rounded ?? 16);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();

  if (isRaisedPlinth) {
    // Crisp honed-stone coping rim & subtle highlight on raised 2D school slabs
    ctx.save();
    ctx.strokeStyle = '#7E786E';
    ctx.lineWidth = 3;
    if (region.rounded) {
      roundRectPath(ctx, region.x, region.y, region.w, region.h, region.rounded);
      ctx.stroke();
    } else {
      ctx.strokeRect(region.x, region.y, region.w, region.h);
    }
    ctx.strokeStyle = 'rgba(255, 252, 247, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(region.x + 2, region.y + 2, Math.max(0, region.w - 4), Math.max(0, region.h - 4));
    ctx.restore();
  }
}

function drawZoneBase(ctx: CanvasRenderingContext2D, zone: MapZone, locale: Locale) {
  ctx.save();
  const r = zone.rounded ?? 8;
  roundRectPath(ctx, zone.x, zone.y, zone.w, zone.h, r);
  ctx.fillStyle = zone.color;
  ctx.fill();

  ctx.strokeStyle = zone.borderColor;
  ctx.lineWidth = zone.kind === 'stage' ? 2 : 1.5;
  ctx.setLineDash(zone.kind === 'stage' ? [8, 5] : [5, 5]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp architectural room pill label
  const lx = zone.labelPos?.x ?? zone.x + zone.w / 2;
  const ly = zone.labelPos?.y ?? zone.y + 24;
  const icon = zone.kind === 'stage' ? '🎙 ' : '🔒 ';
  const label = icon + (locale === 'fa' ? zone.nameFa : zone.nameEn);

  ctx.font = `600 11.5px ${fontFamily(locale)}`;
  const textW = ctx.measureText(label).width;
  const pillW = textW + 18;
  const pillH = 22;

  ctx.fillStyle = 'rgba(255, 252, 247, 0.84)';
  roundRectPath(ctx, lx - pillW / 2, ly - pillH / 2, pillW, pillH, 11);
  ctx.fill();
  ctx.strokeStyle = zone.borderColor;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#332E2A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx, ly + 0.5);
  ctx.restore();
}

function drawActiveZoneHighlight(ctx: CanvasRenderingContext2D, zone: MapZone, timeSec: number) {
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.2);
  ctx.save();
  roundRectPath(ctx, zone.x, zone.y, zone.w, zone.h, zone.rounded ?? 8);
  ctx.fillStyle =
    zone.kind === 'stage'
      ? `rgba(217, 119, 87, ${0.09 + pulse * 0.06})`
      : `rgba(74, 124, 89, ${0.07 + pulse * 0.04})`;
  ctx.fill();
  ctx.strokeStyle = zone.kind === 'stage' ? '#D97757' : zone.borderColor;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function drawSeat(ctx: CanvasRenderingContext2D, seat: SeatPoint) {
  if (seat.style === 'lounge' || seat.style === 'cushion') return; // Drawn by sofa/pouf
  ctx.save();
  ctx.translate(seat.x, seat.y);
  ctx.rotate(seat.facing);

  ctx.fillStyle = 'rgba(28, 25, 23, 0.1)';
  ctx.beginPath();
  ctx.arc(0, 2, 13, 0, Math.PI * 2);
  ctx.fill();

  const color = seat.color ?? '#544E47';
  if (seat.style === 'stool') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    // Office / wood chair seat + curved backrest behind facing direction (-x)
    ctx.fillStyle = color;
    roundRectPath(ctx, -10, -11, 20, 22, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 252, 247, 0.16)';
    roundRectPath(ctx, -6, -8, 13, 16, 4);
    ctx.fill();
    // Backrest bar
    ctx.fillStyle = '#2A2623';
    roundRectPath(ctx, -13, -10, 4.5, 20, 2.5);
    ctx.fill();
  }

  ctx.restore();
}

function drawFurniture(ctx: CanvasRenderingContext2D, item: FurnitureItem) {
  ctx.save();

  switch (item.kind) {
    case 'rug': {
      roundRectPath(ctx, item.x, item.y, item.w, item.h, 16);
      ctx.fillStyle = item.color ?? '#E4D8C6';
      ctx.fill();
      ctx.strokeStyle = item.accent ?? '#CFC0AA';
      ctx.lineWidth = 2;
      roundRectPath(ctx, item.x + 8, item.y + 8, item.w - 16, item.h - 16, 10);
      ctx.stroke();
      break;
    }

    case 'rect_table': {
      ctx.shadowColor = 'rgba(38, 28, 18, 0.18)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 5;
      roundRectPath(ctx, item.x, item.y, item.w, item.h, 16);
      ctx.fillStyle = item.color ?? '#B98C62';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = item.accent ?? '#8D6642';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Subtle center cable tray & notepad props
      ctx.fillStyle = 'rgba(255, 252, 247, 0.25)';
      roundRectPath(ctx, item.x + item.w * 0.26, item.y + item.h / 2 - 5, item.w * 0.48, 10, 5);
      ctx.fill();

      // Tiny notebook & coffee cup
      ctx.fillStyle = '#FAF6EF';
      ctx.fillRect(item.x + 42, item.y + 18, 24, 17);
      ctx.fillStyle = '#EFE8DC';
      ctx.beginPath();
      ctx.arc(item.x + item.w - 48, item.y + item.h - 24, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#593A28';
      ctx.beginPath();
      ctx.arc(item.x + item.w - 48, item.y + item.h - 24, 3.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'round_table': {
      const r = item.w / 2;
      ctx.shadowColor = 'rgba(38, 28, 18, 0.16)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = item.color ?? '#C49A6C';
      ctx.beginPath();
      ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = item.accent ?? '#9A744C';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Center ceramic centerpiece vase / leaf
      if (r >= 48) {
        ctx.fillStyle = '#FAF5EC';
        ctx.beginPath();
        ctx.arc(item.x, item.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4B7D55';
        ctx.beginPath();
        ctx.arc(item.x - 3, item.y - 2, 5, 0, Math.PI * 2);
        ctx.arc(item.x + 4, item.y + 2, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.beginPath();
        ctx.arc(item.x + 6, item.y - 5, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'umbrella_table': {
      const r = item.w / 2;
      ctx.shadowColor = 'rgba(38, 28, 18, 0.22)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = item.color ?? '#D97757';
      ctx.beginPath();
      ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'transparent';

      // Alternating umbrella ribs
      const slices = 8;
      for (let i = 0; i < slices; i++) {
        if (i % 2 === 0) {
          ctx.fillStyle = item.accent ?? '#F6EDE1';
          ctx.beginPath();
          ctx.moveTo(item.x, item.y);
          ctx.arc(item.x, item.y, r - 1, (i * Math.PI * 2) / slices, ((i + 1) * Math.PI * 2) / slices);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#5E422E';
      ctx.beginPath();
      ctx.arc(item.x, item.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'desk': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.shadowColor = 'rgba(38, 28, 18, 0.12)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      roundRectPath(ctx, -item.w / 2, -item.h / 2, item.w, item.h, 7);
      ctx.fillStyle = item.color ?? '#DFC7A7';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = item.accent ?? '#BEA17C';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Laptop / monitor & keyboard facing seated side (-y)
      ctx.fillStyle = '#2B2825';
      roundRectPath(ctx, -20, 4, 40, 14, 2.5);
      ctx.fill();
      ctx.fillStyle = '#8AA8B8';
      ctx.fillRect(-17, 6, 34, 8);
      ctx.fillStyle = '#E8E3DB';
      roundRectPath(ctx, -14, -10, 28, 9, 2);
      ctx.fill();
      // Tiny ceramic coffee mug
      ctx.fillStyle = '#FAF6EF';
      ctx.beginPath();
      ctx.arc(34, -4, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5B3A26';
      ctx.beginPath();
      ctx.arc(34, -4, 2.7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'sofa': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.shadowColor = 'rgba(38, 28, 18, 0.16)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      roundRectPath(ctx, -item.w / 2, -item.h / 2, item.w, item.h, 14);
      ctx.fillStyle = item.color ?? '#D97757';
      ctx.fill();
      ctx.shadowColor = 'transparent';

      ctx.strokeStyle = item.accent ?? '#A65439';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(28, 25, 23, 0.14)';
      roundRectPath(ctx, -item.w / 2 + 6, -item.h / 2 + 4, Math.max(8, item.w - 12), 13, 6);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -item.h / 2 + 18);
      ctx.lineTo(0, item.h / 2 - 4);
      ctx.stroke();
      break;
    }

    case 'pouf': {
      const r = item.w / 2;
      ctx.fillStyle = 'rgba(38, 28, 18, 0.12)';
      ctx.beginPath();
      ctx.arc(item.x, item.y + 3, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = item.color ?? '#D97757';
      ctx.beginPath();
      ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 252, 247, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(item.x, item.y, r * 0.58, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'plant': {
      const r = item.w / 2;
      ctx.fillStyle = 'rgba(38, 28, 18, 0.14)';
      ctx.beginPath();
      ctx.arc(item.x, item.y + 4, r * 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Terracotta pot rim
      ctx.fillStyle = '#C98A68';
      ctx.beginPath();
      ctx.arc(item.x, item.y, r * 0.62, 0, Math.PI * 2);
      ctx.fill();

      // Layered botanical leaves
      const base = item.color ?? '#4B7D55';
      const leaves = 6;
      for (let i = 0; i < leaves; i++) {
        const a = (i * Math.PI * 2) / leaves + 0.3;
        ctx.save();
        ctx.translate(item.x + Math.cos(a) * r * 0.36, item.y + Math.sin(a) * r * 0.36);
        ctx.rotate(a);
        ctx.fillStyle = i % 2 === 0 ? base : '#64986B';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.56, r * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#7FB285';
      ctx.beginPath();
      ctx.arc(item.x, item.y, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'tree': {
      const r = item.w / 2;
      ctx.fillStyle = 'rgba(34, 48, 30, 0.16)';
      ctx.beginPath();
      ctx.arc(item.x + 8, item.y + 10, r * 0.95, 0, Math.PI * 2);
      ctx.fill();

      const lobes = 7;
      for (let i = 0; i < lobes; i++) {
        const a = (i * Math.PI * 2) / lobes;
        ctx.fillStyle = i % 2 === 0 ? (item.color ?? '#4E7B4E') : '#618E5C';
        ctx.beginPath();
        ctx.arc(item.x + Math.cos(a) * r * 0.38, item.y + Math.sin(a) * r * 0.38, r * 0.54, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#76A26D';
      ctx.beginPath();
      ctx.arc(item.x - 5, item.y - 5, r * 0.42, 0, Math.PI * 2);
      ctx.fill();

      // Tiny citrus / pomegranate fruits if accented
      if (item.accent) {
        ctx.fillStyle = item.accent;
        for (let i = 0; i < 4; i++) {
          const a = i * 1.55 + 0.4;
          ctx.beginPath();
          ctx.arc(item.x + Math.cos(a) * r * 0.48, item.y + Math.sin(a) * r * 0.48, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'planter': {
      ctx.shadowColor = 'rgba(38, 28, 18, 0.12)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      roundRectPath(ctx, item.x, item.y, item.w, item.h, 8);
      ctx.fillStyle = item.color ?? '#8A6F55';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      const count = Math.max(2, Math.floor(item.w / 24));
      for (let i = 0; i < count; i++) {
        const px = item.x + 14 + (i * (item.w - 28)) / Math.max(1, count - 1);
        const py = item.y + item.h / 2;
        ctx.fillStyle = i % 2 === 0 ? '#4B7D55' : '#65986D';
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bookshelf':
    case 'library_shelf':
    case 'library_wall_shelf': {
      const isDouble = item.kind === 'library_shelf';
      const isWall = item.kind === 'library_wall_shelf';
      ctx.shadowColor = 'rgba(28, 22, 16, 0.16)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 3;
      roundRectPath(ctx, item.x, item.y, item.w, item.h, isDouble ? 5 : 4);
      ctx.fillStyle = item.color ?? (isDouble ? '#7C5A3C' : isWall ? '#8B6542' : '#8F6A49');
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // Crisp frame outline & metal end-caps on double-sided library shelf
      ctx.strokeStyle = isDouble ? (item.accent ?? '#363E47') : 'rgba(35, 24, 15, 0.35)';
      ctx.lineWidth = isDouble ? 2.2 : 1.3;
      ctx.stroke();

      const palette = ['#8E3B36', '#2C4E6C', '#3E6B52', '#C4923A', '#E7DCC8', '#6A4D73', '#336B7A', '#D97757'];
      if (isDouble) {
        // Two-sided book rows divided by a central spine rib
        const midY = item.y + item.h / 2;
        const rowH = Math.max(4, item.h / 2 - 6);
        for (let bx = item.x + 6, i = 0; bx < item.x + item.w - 10; bx += 10, i++) {
          ctx.fillStyle = palette[i % palette.length];
          ctx.fillRect(bx, item.y + 4, 7, rowH);
          ctx.fillStyle = palette[(i * 3 + 2) % palette.length];
          ctx.fillRect(bx, midY + 2, 7, rowH);
        }
        ctx.fillStyle = item.accent ?? '#363E47';
        ctx.fillRect(item.x + 3, midY - 1.5, item.w - 6, 3);
        if (item.w >= 96) {
          ctx.fillRect(item.x + item.w / 2 - 2, item.y + 2, 4, item.h - 4);
        }
      } else {
        // Back panel strip on -Y edge and colorful book spines facing +Y
        if (isWall) {
          ctx.fillStyle = item.accent ?? '#E7DFD2';
          ctx.fillRect(item.x + 3, item.y + 2, item.w - 6, 4);
        }
        const topPad = isWall ? 7 : 5;
        for (let bx = item.x + 6, i = 0; bx < item.x + item.w - 10; bx += 10, i++) {
          const bw = 6 + (i % 3);
          ctx.fillStyle = palette[i % palette.length];
          ctx.fillRect(bx, item.y + topPad, bw, Math.max(4, item.h - topPad - 4));
        }
        if (isWall && item.w >= 110) {
          ctx.fillStyle = item.color ?? '#8B6542';
          ctx.fillRect(item.x + item.w / 2 - 2, item.y + 2, 4, item.h - 4);
        }
      }
      break;
    }

    case 'counter': {
      ctx.shadowColor = 'rgba(38, 28, 18, 0.16)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      roundRectPath(ctx, item.x, item.y, item.w, item.h, 12);
      ctx.fillStyle = item.color ?? '#7D5A44';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // Marble countertop inlay
      roundRectPath(ctx, item.x + 6, item.y + 6, item.w - 12, item.h - 12, 8);
      ctx.fillStyle = item.accent ?? '#EFE6D9';
      ctx.fill();
      // Espresso machine chrome block
      ctx.fillStyle = '#332F2C';
      roundRectPath(ctx, item.x + 14, item.y + 30, 34, 52, 5);
      ctx.fill();
      ctx.fillStyle = '#C9C2B8';
      ctx.fillRect(item.x + 36, item.y + 36, 8, 40);
      // Pastry display glass box
      ctx.fillStyle = 'rgba(130, 178, 188, 0.25)';
      ctx.strokeStyle = 'rgba(90, 130, 140, 0.45)';
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, item.x + 14, item.y + item.h - 86, 38, 56, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C9894C';
      ctx.beginPath();
      ctx.arc(item.x + 28, item.y + item.h - 68, 6, 0, Math.PI * 2);
      ctx.arc(item.x + 38, item.y + item.h - 48, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'vinyl': {
      ctx.shadowColor = 'rgba(38, 28, 18, 0.15)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      roundRectPath(ctx, item.x, item.y, item.w, item.h, 6);
      ctx.fillStyle = item.color ?? '#5E4332';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // Base platter (spinning disc groove drawn in animated layer)
      ctx.fillStyle = '#1F1C1A';
      ctx.beginPath();
      ctx.arc(item.x + 22, item.y + item.h / 2, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#D97757';
      ctx.beginPath();
      ctx.arc(item.x + 22, item.y + item.h / 2, 4.5, 0, Math.PI * 2);
      ctx.fill();
      // Speaker grille
      ctx.fillStyle = '#C8B69E';
      roundRectPath(ctx, item.x + 41, item.y + 8, 13, item.h - 16, 3);
      ctx.fill();
      break;
    }

    case 'fountain': {
      const r = item.w / 2;
      ctx.shadowColor = 'rgba(38, 28, 18, 0.14)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = '#E6DFD3';
      ctx.beginPath();
      ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'transparent';

      const grad = ctx.createRadialGradient(item.x, item.y, 4, item.x, item.y, r - 9);
      grad.addColorStop(0, '#A7DFE2');
      grad.addColorStop(1, '#589EA4');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(item.x, item.y, r - 9, 0, Math.PI * 2);
      ctx.fill();

      // Center stone spout
      ctx.fillStyle = '#EFE9DE';
      ctx.beginPath();
      ctx.arc(item.x, item.y, 11, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'firepit': {
      const r = item.w / 2;
      ctx.fillStyle = '#7C746B';
      ctx.beginPath();
      ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
      ctx.fill();
      // Stone ring blocks
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI * 2) / 10;
        ctx.fillStyle = i % 2 === 0 ? '#A1988D' : '#8D847A';
        ctx.beginPath();
        ctx.arc(item.x + Math.cos(a) * (r - 6), item.y + Math.sin(a) * (r - 6), 8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#2B231E';
      ctx.beginPath();
      ctx.arc(item.x, item.y, r - 12, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'screen': {
      roundRectPath(ctx, item.x, item.y, item.w, item.h, 3);
      ctx.fillStyle = item.color ?? '#272422';
      ctx.fill();
      ctx.strokeStyle = item.accent ?? '#5A7F68';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      break;
    }

    case 'podium': {
      ctx.shadowColor = 'rgba(38, 28, 18, 0.2)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      roundRectPath(ctx, item.x, item.y, item.w, item.h, 6);
      ctx.fillStyle = item.color ?? '#5E422E';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = item.accent ?? '#E8D5BC';
      ctx.fillRect(item.x + 8, item.y + 10, 14, 32);
      break;
    }

    case 'bench': {
      ctx.shadowColor = 'rgba(38, 28, 18, 0.14)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      roundRectPath(ctx, item.x, item.y, item.w, item.h, 6);
      ctx.fillStyle = item.color ?? '#A67C52';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(65, 42, 20, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      break;
    }

    case 'lamp': {
      const r = Math.max(10, item.w / 2);
      const glow = ctx.createRadialGradient(item.x, item.y, 2, item.x, item.y, r * 2.4);
      glow.addColorStop(0, 'rgba(255, 224, 150, 0.45)');
      glow.addColorStop(1, 'rgba(255, 224, 150, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(item.x, item.y, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = item.accent ?? '#FFF1CC';
      ctx.beginPath();
      ctx.arc(item.x, item.y, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = item.color ?? '#C8A464';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      break;
    }

    case 'school_desk':
    case 'single_desk': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      roundRectPath(ctx, -item.w / 2, -item.h / 2, item.w, item.h, 6);
      ctx.fillStyle = item.color ?? '#D8B68A';
      ctx.fill();
      ctx.strokeStyle = item.accent ?? '#5C646D';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Mini notebooks
      ctx.fillStyle = '#FAF6EE';
      if (item.kind === 'school_desk') {
        ctx.fillRect(-item.w * 0.34, -8, 22, 16);
        ctx.fillRect(item.w * 0.14, -8, 22, 16);
      } else {
        ctx.fillRect(-11, -8, 22, 16);
      }
      break;
    }

    case 'teacher_desk_sm':
    case 'teacher_desk_lg':
    case 'teacher_desk_lectern': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const hw = item.w / 2;
      const hh = item.h / 2;
      ctx.fillStyle = item.color ?? '#9C714A';
      roundRectPath(ctx, -hw, -hh, item.w, item.h, 5);
      ctx.fill();
      ctx.strokeStyle = '#4B3A2A';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (item.kind === 'teacher_desk_lg') {
        ctx.fillStyle = '#27292D';
        ctx.fillRect(-hw * 0.34, -hh * 0.55, item.w * 0.34, item.h * 0.52);
        ctx.fillStyle = item.accent ?? '#2E5A88';
        ctx.beginPath();
        ctx.arc(hw * 0.68, hh * 0.25, 8, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'teacher_desk_lectern') {
        ctx.fillStyle = '#FAF7F0';
        ctx.fillRect(-16, -10, 32, 20);
        ctx.strokeStyle = '#6B5540';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-16, -10, 32, 20);
      } else {
        ctx.fillStyle = '#2E5A88';
        ctx.fillRect(-hw * 0.65, -8, 16, 20);
      }
      break;
    }

    case 'teacher_desk_l': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const hw = item.w / 2;
      const hh = item.h / 2;
      const mainD = item.h * 0.48;
      const retW = item.w * 0.34;
      ctx.fillStyle = item.color ?? '#6B4E34';
      ctx.beginPath();
      ctx.moveTo(-hw, hh - mainD);
      ctx.lineTo(hw - retW, hh - mainD);
      ctx.lineTo(hw - retW, -hh);
      ctx.lineTo(hw, -hh);
      ctx.lineTo(hw, hh);
      ctx.lineTo(-hw, hh);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#38414B';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Monitor icon on main span
      ctx.fillStyle = '#1F2328';
      ctx.fillRect(-hw * 0.52, hh - mainD * 0.45, 36, 7);
      break;
    }

    case 'single_chair':
    case 'armchair': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const cw = item.w * 0.72;
      const ch = item.h * 0.72;
      ctx.fillStyle = item.color ?? (item.kind === 'armchair' ? '#3B424A' : '#A97F56');
      roundRectPath(ctx, -cw / 2, -ch / 2, cw, ch, item.kind === 'armchair' ? 8 : 5);
      ctx.fill();
      ctx.strokeStyle = '#2A2E33';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Backrest bar along -Y edge
      ctx.fillStyle = item.accent ?? '#2F343A';
      roundRectPath(ctx, -cw / 2, -ch / 2 - 4, cw, 7, 3);
      ctx.fill();
      if (item.kind === 'armchair') {
        ctx.fillRect(-cw / 2 - 4, -ch * 0.32, 5, ch * 0.68);
        ctx.fillRect(cw / 2 - 1, -ch * 0.32, 5, ch * 0.68);
      }
      break;
    }

    case 'tufted_chair': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const cw = item.w * 0.7;
      const ch = item.h * 0.68;
      // Arched chrome side tubes + exposed rear pegs
      ctx.strokeStyle = item.accent ?? '#DCE2E8';
      ctx.lineWidth = 4;
      for (const sx of [-cw / 2 - 3, cw / 2 + 3]) {
        ctx.beginPath();
        ctx.moveTo(sx, -ch / 2 - 6);
        ctx.lineTo(sx, ch / 2 + 3);
        ctx.stroke();
        // Padded black leather armrest sleeve
        ctx.fillStyle = item.color ?? '#1E2023';
        roundRectPath(ctx, sx - 3.5, -ch * 0.34, 7, ch * 0.62, 3);
        ctx.fill();
      }
      // Plush black leather seat + 3 vertical seam lines
      ctx.fillStyle = item.color ?? '#1E2023';
      roundRectPath(ctx, -cw / 2, -ch / 2, cw, ch, 7);
      ctx.fill();
      ctx.strokeStyle = '#4B5057';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.strokeStyle = '#0D0E10';
      for (const f of [-0.25, 0, 0.25]) {
        ctx.beginPath();
        ctx.moveTo(f * cw, -ch / 2 + 2);
        ctx.lineTo(f * cw, ch / 2 - 2);
        ctx.stroke();
      }
      // Tall tufted backrest ridge with 3 chrome button dots
      ctx.fillStyle = item.color ?? '#1E2023';
      roundRectPath(ctx, -cw / 2, -ch / 2 - 6, cw, 9, 3);
      ctx.fill();
      ctx.fillStyle = '#E2E8EE';
      for (const f of [-0.25, 0, 0.25]) {
        ctx.beginPath();
        ctx.arc(f * cw, -ch / 2 - 1.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'tablet_chair': {
      // Full-size student tablet-arm chair (wood seat/backrest + blue tubular steel frame + right-hand paddle tablet)
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const isLegacyTablet = Math.abs(item.w - 36) <= 1 && Math.abs(item.h - 38) <= 1;
      const drawW = isLegacyTablet ? 50 : item.w;
      const drawH = isLegacyTablet ? 54 : item.h;
      const sw = drawW * 0.64;
      const sh = drawH * 0.58;
      const frameHex = item.color ?? '#1648A0';
      const woodHex = item.accent ?? '#BE7F4C';
      // Wooden seat
      ctx.fillStyle = woodHex;
      roundRectPath(ctx, -sw / 2, -sh / 2, sw, sh, 6);
      ctx.fill();
      ctx.strokeStyle = frameHex;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      // Curved wooden backrest along -Y edge
      ctx.fillStyle = woodHex;
      roundRectPath(ctx, -sw / 2, -sh / 2 - 7, sw, 8, 3.5);
      ctx.fill();
      ctx.strokeStyle = frameHex;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      // Right-hand (sitter's right = -X facing +Y) curved paddle writing tablet
      ctx.fillStyle = woodHex;
      ctx.strokeStyle = frameHex;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-sw / 2 - 6, -sh * 0.44);
      ctx.lineTo(-sw / 2 - 8, sh * 0.66);
      ctx.quadraticCurveTo(-sw / 2 - 6, sh * 0.98, 4, sh * 0.9);
      ctx.quadraticCurveTo(sw * 0.18, sh * 0.84, sw * 0.13, sh * 0.56);
      ctx.quadraticCurveTo(-sw * 0.34, sh * 0.36, -sw / 2, -sh * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'rooftop_deck': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? '#666E76';
      ctx.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
      // Isogam roll stripes
      ctx.strokeStyle = 'rgba(30, 36, 42, 0.35)';
      ctx.lineWidth = 1.5;
      for (let sx = -item.w / 2 + 44; sx < item.w / 2; sx += 44) {
        ctx.beginPath();
        ctx.moveTo(sx, -item.h / 2 + 8);
        ctx.lineTo(sx, item.h / 2 - 8);
        ctx.stroke();
      }
      // Perimeter parapet wall border with bottom stair gap
      ctx.strokeStyle = item.accent ?? '#D2CCC2';
      ctx.lineWidth = 9;
      const gap = Math.min(72, item.w * 0.4);
      ctx.beginPath();
      ctx.moveTo(-gap / 2, item.h / 2 - 4);
      ctx.lineTo(-item.w / 2 + 4, item.h / 2 - 4);
      ctx.lineTo(-item.w / 2 + 4, -item.h / 2 + 4);
      ctx.lineTo(item.w / 2 - 4, -item.h / 2 + 4);
      ctx.lineTo(item.w / 2 - 4, item.h / 2 - 4);
      ctx.lineTo(gap / 2, item.h / 2 - 4);
      ctx.stroke();
      break;
    }

    case 'water_tank': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      const r = Math.min(item.w, item.h) * 0.42;
      ctx.fillStyle = item.color ?? '#DCE2E8';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = item.accent ?? '#46525E';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = item.accent ?? '#46525E';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'brick_balcony': {
      // Axis-aligned cantilevered brick balcony with uniform semi-dark cement tile deck & 3-sided brick parapet!
      const bx = item.x;
      const by = item.y;
      const bw = item.w;
      const bh = item.h;
      const openSide = getBalconyOpenSide(item.rotation);
      const brickCol =
        item.color && /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : '#A84E3A';
      const deckCol =
        item.accent && /^#[0-9a-fA-F]{6}$/.test(item.accent) ? item.accent : '#6E747A';
      const pW = Math.max(6, Math.min(11, Math.min(bw, bh) * 0.14));

      // Subtle cantilever drop shadow
      ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = deckCol;
      ctx.fillRect(bx, by, bw, bh);
      ctx.shadowColor = 'transparent';

      // Uniform tile grid on balcony deck
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, bw, bh);
      ctx.clip();
      const step = 22;
      ctx.strokeStyle = 'rgba(22, 26, 30, 0.34)';
      ctx.lineWidth = 1;
      for (let gx = bx + step; gx < bx + bw; gx += step) {
        ctx.beginPath();
        ctx.moveTo(gx, by);
        ctx.lineTo(gx, by + bh);
        ctx.stroke();
      }
      for (let gy = by + step; gy < by + bh; gy += step) {
        ctx.beginPath();
        ctx.moveTo(bx, gy);
        ctx.lineTo(bx + bw, gy);
        ctx.stroke();
      }
      ctx.restore();

      // Three-sided brick parapet walls with stone coping border
      const drawBar = (rx: number, ry: number, rw: number, rh: number) => {
        ctx.fillStyle = brickCol;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#6B3426';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.strokeStyle = 'rgba(232, 222, 208, 0.6)';
        ctx.lineWidth = 1;
        ctx.setLineDash([8, 3]);
        ctx.beginPath();
        if (rw >= rh) {
          ctx.moveTo(rx + 2, ry + rh / 2);
          ctx.lineTo(rx + rw - 2, ry + rh / 2);
        } else {
          ctx.moveTo(rx + rw / 2, ry + 2);
          ctx.lineTo(rx + rw / 2, ry + rh - 2);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      };
      if (openSide !== 'north') drawBar(bx, by, bw, pW);
      if (openSide !== 'south') drawBar(bx, by + bh - pW, bw, pW);
      if (openSide !== 'west') drawBar(bx, by, pW, bh);
      if (openSide !== 'east') drawBar(bx + bw - pW, by, pW, bh);

      // Dashed emerald threshold indicator on the open entry side
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.82)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      if (openSide === 'north') {
        ctx.moveTo(bx + pW, by + 1.5);
        ctx.lineTo(bx + bw - pW, by + 1.5);
      } else if (openSide === 'south') {
        ctx.moveTo(bx + pW, by + bh - 1.5);
        ctx.lineTo(bx + bw - pW, by + bh - 1.5);
      } else if (openSide === 'west') {
        ctx.moveTo(bx + 1.5, by + pW);
        ctx.lineTo(bx + 1.5, by + bh - pW);
      } else {
        ctx.moveTo(bx + bw - 1.5, by + pW);
        ctx.lineTo(bx + bw - 1.5, by + bh - pW);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    }

    case 'ac_unit': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const bw = item.w * 0.72;
      const bh = item.h * 0.72;
      ctx.fillStyle = item.color ?? '#E2E5E8';
      roundRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 5);
      ctx.fill();
      ctx.strokeStyle = item.accent ?? '#6A7A86';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Duct stub on +Y
      ctx.fillStyle = '#B8C0C8';
      ctx.fillRect(-bw * 0.25, bh / 2 - 1, bw * 0.5, 11);
      ctx.strokeRect(-bw * 0.25, bh / 2 - 1, bw * 0.5, 11);
      // Center top cap
      ctx.fillStyle = item.accent ?? '#6A7A86';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'kitchen_counter':
    case 'kitchen_sink':
    case 'upper_cabinet': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.kind === 'upper_cabinet' ? 'rgba(242, 237, 228, 0.78)' : (item.accent ?? '#524B44');
      roundRectPath(ctx, -item.w / 2, -item.h / 2, item.w, item.h, 4);
      ctx.fill();
      ctx.strokeStyle = item.kind === 'upper_cabinet' ? '#8C7A68' : '#2C2824';
      ctx.lineWidth = 2;
      if (item.kind === 'upper_cabinet') ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (item.kind === 'kitchen_sink') {
        ctx.fillStyle = '#C8D0D8';
        roundRectPath(ctx, -item.w * 0.4, -item.h * 0.36, item.w * 0.8, item.h * 0.72, 4);
        ctx.fill();
        ctx.fillStyle = '#6E7780';
        roundRectPath(ctx, -item.w * 0.34, -item.h * 0.28, item.w * 0.36, item.h * 0.56, 3);
        ctx.fill();
      } else if (item.kind === 'kitchen_counter') {
        ctx.fillStyle = '#C89B6A';
        ctx.fillRect(-item.w * 0.34, -item.h * 0.25, item.w * 0.24, item.h * 0.5);
        ctx.fillStyle = '#FAF9F5';
        ctx.beginPath();
        ctx.arc(item.w * 0.25, 0, Math.min(item.w, item.h) * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'fridge': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? '#D6DCE2';
      roundRectPath(ctx, -item.w * 0.44, -item.h * 0.44, item.w * 0.88, item.h * 0.88, 6);
      ctx.fill();
      ctx.strokeStyle = '#4A525A';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#7DD3FC';
      ctx.fillRect(-8, item.h * 0.36, 16, 4);
      break;
    }

    case 'stove': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? '#F0EEE9';
      roundRectPath(ctx, -item.w * 0.44, -item.h * 0.44, item.w * 0.88, item.h * 0.88, 4);
      ctx.fill();
      ctx.strokeStyle = '#2A2E33';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#24282D';
      for (const bx of [-item.w * 0.2, item.w * 0.2]) {
        for (const by of [-item.h * 0.18, item.h * 0.18]) {
          ctx.beginPath();
          ctx.arc(bx, by, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'samovar':
    case 'microwave':
    case 'coffee_machine': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? '#B8956A';
      roundRectPath(ctx, -item.w * 0.46, -item.h * 0.44, item.w * 0.92, item.h * 0.88, 4);
      ctx.fill();
      ctx.strokeStyle = '#3B342C';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      if (item.kind === 'samovar') {
        ctx.fillStyle = item.accent ?? '#D8B25C';
        ctx.beginPath();
        ctx.arc(-item.w * 0.18, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FBF9F4';
        ctx.beginPath();
        ctx.arc(-item.w * 0.18, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#CFD5DC';
        ctx.fillRect(item.w * 0.04, -10, item.w * 0.32, 20);
      } else if (item.kind === 'microwave') {
        ctx.fillStyle = '#2B3036';
        ctx.fillRect(-item.w * 0.36, -item.h * 0.28, item.w * 0.48, item.h * 0.56);
        ctx.fillStyle = '#D4DBE2';
        ctx.beginPath();
        ctx.arc(item.w * 0.25, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#262B31';
        ctx.fillRect(-item.w * 0.34, -item.h * 0.3, item.w * 0.46, item.h * 0.6);
        ctx.fillStyle = '#FAF8F2';
        ctx.beginPath();
        ctx.arc(item.w * 0.26, 0, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'dining_table': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? '#C9A47A';
      roundRectPath(ctx, -item.w / 2, -item.h / 2, item.w, item.h, 8);
      ctx.fill();
      ctx.strokeStyle = '#52402C';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#EAE2D3';
      ctx.fillRect(-item.w * 0.16, -item.h / 2 + 2, item.w * 0.32, item.h - 4);
      break;
    }

    case 'teacher_desk': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      // Slim stone semi-round D-front teacher desk
      const hw = item.w / 2;
      const hh = item.h / 2;
      const rawCol = item.color ?? '#CEC8BD';
      const stoneFill = rawCol.toUpperCase() === '#9C714A' ? '#CEC8BD' : rawCol;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(hw, -hh);
      ctx.lineTo(hw, hh * 0.24);
      ctx.quadraticCurveTo(0, hh * 1.18, -hw, hh * 0.24);
      ctx.closePath();
      ctx.fillStyle = stoneFill;
      ctx.fill();
      ctx.strokeStyle = '#5D5850';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Subtle inner stone bevel seam + proportional globe & laptop
      const pr = Math.max(4, Math.min(7, item.w * 0.08));
      ctx.fillStyle = '#3B7EA1';
      ctx.beginPath();
      ctx.arc(item.w * 0.3, 1, pr, 0, Math.PI * 2);
      ctx.fill();
      const lw = Math.max(10, Math.min(20, item.w * 0.22));
      const lh = Math.max(7, Math.min(13, item.h * 0.32));
      ctx.fillStyle = '#2B2E33';
      ctx.fillRect(-lw / 2, -lh / 2 - 2, lw, lh);
      break;
    }

    case 'free_whiteboard': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? '#F7F9FB';
      roundRectPath(ctx, -item.w / 2, -Math.max(3, item.h / 2), item.w, Math.max(6, item.h), 2);
      ctx.fill();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(-item.w * 0.16, Math.max(1.5, item.h / 2 - 1.5), item.w * 0.32, 2);
      break;
    }

    case 'radiator_sm':
    case 'radiator_md':
    case 'radiator_lg': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const rh = Math.max(7, item.h);
      ctx.fillStyle = item.color ?? '#F1F2F4';
      roundRectPath(ctx, -item.w / 2, -rh / 2, item.w, rh, 2.5);
      ctx.fill();
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      const fins = Math.max(4, Math.round(item.w / 5));
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.48)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let i = 1; i < fins; i++) {
        const fx = -item.w / 2 + (i / fins) * item.w;
        ctx.moveTo(fx, -rh / 2 + 1);
        ctx.lineTo(fx, rh / 2 - 1);
      }
      ctx.stroke();
      // Left brass/chrome radiator valve nub
      ctx.fillStyle = '#CFA85A';
      ctx.fillRect(-item.w / 2 - 2.5, -2, 2.5, 4);
      break;
    }

    case 'wall_window': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      ctx.strokeRect(-item.w / 2, -item.h / 2, item.w, item.h);
      break;
    }

    case 'photo_frame': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const fw = item.w;
      const fh = Math.max(7, item.h);
      // Outer molded frame bar sitting flush against wall
      ctx.fillStyle = item.color ?? '#4B3222';
      ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
      // Inner mat / photo strip indicating outward front face (+Y in 2D top-down)
      ctx.fillStyle = item.imageUrl ? '#62A8D8' : '#E7DEC9';
      ctx.fillRect(-fw / 2 + 3, -fh / 2 + 2.2, Math.max(4, fw - 6), Math.max(2.5, fh - 3.2));
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
      break;
    }

    case 'wall_flag': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const fw = item.w;
      const fh = Math.max(8, item.h);
      // Gold horizontal wall mounting rod with finials
      ctx.fillStyle = item.color ?? '#D4A017';
      ctx.fillRect(-fw / 2 - 4, -fh / 2, fw + 8, 3);
      ctx.beginPath();
      ctx.arc(-fw / 2 - 4, -fh / 2 + 1.5, 2.6, 0, Math.PI * 2);
      ctx.arc(fw / 2 + 4, -fh / 2 + 1.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
      // Tricolor green-white-red banner strip with central gold emblem dot
      ctx.fillStyle = '#1E963B';
      ctx.fillRect(-fw / 2, -fh / 2 + 3, fw, (fh - 3) / 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-fw / 2, -fh / 2 + 3 + (fh - 3) / 3, fw, (fh - 3) / 3);
      ctx.fillStyle = '#D11920';
      ctx.fillRect(-fw / 2, -fh / 2 + 3 + ((fh - 3) * 2) / 3, fw, (fh - 3) / 3);
      ctx.fillStyle = '#D4A017';
      ctx.beginPath();
      ctx.arc(0, 1.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'flag_pole': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const sz = Math.max(24, Math.min(item.w, item.h));
      // Stepped stone courtyard pedestal
      ctx.fillStyle = '#BEB6A9';
      ctx.strokeStyle = '#6E675E';
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, -sz / 2, -sz / 2, sz, sz, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#D8D1C5';
      roundRectPath(ctx, -sz * 0.34, -sz * 0.34, sz * 0.68, sz * 0.68, 3);
      ctx.fill();
      // Top-down waving tricolor Lion & Sun flag fluttering toward +X
      ctx.fillStyle = '#1E963B';
      ctx.fillRect(0, -10, 44, 6.5);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, -3.5, 44, 7);
      ctx.fillStyle = '#D11920';
      ctx.fillRect(0, 3.5, 44, 6.5);
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(0, -10, 44, 20);
      ctx.fillStyle = '#D4A017';
      ctx.beginPath();
      ctx.arc(22, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
      // Center mast pole & gold finial dot
      ctx.fillStyle = item.color ?? '#E8ECEF';
      ctx.strokeStyle = '#2B3036';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = item.accent ?? '#D4A017';
      ctx.beginPath();
      ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'chalkboard':
    case 'noticeboard': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? (item.kind === 'chalkboard' ? '#264E3B' : '#C69D72');
      roundRectPath(ctx, -item.w / 2, -item.h / 2, item.w, item.h, 3);
      ctx.fill();
      ctx.strokeStyle = item.accent ?? '#B88D61';
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    }

    case 'locker':
    case 'lab_table': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      roundRectPath(ctx, -item.w / 2, -item.h / 2, item.w, item.h, 4);
      ctx.fillStyle = item.color ?? (item.kind === 'locker' ? '#48657C' : '#2F343A');
      ctx.fill();
      ctx.strokeStyle = item.accent ?? '#CBD4DC';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (item.kind === 'locker') {
        const third = item.w / 3;
        ctx.beginPath();
        ctx.moveTo(-item.w / 2 + third, -item.h / 2);
        ctx.lineTo(-item.w / 2 + third, item.h / 2);
        ctx.moveTo(-item.w / 2 + third * 2, -item.h / 2);
        ctx.lineTo(-item.w / 2 + third * 2, item.h / 2);
        ctx.stroke();
      }
      break;
    }

    case 'water_cooler':
    case 'trash_bin': {
      const r = Math.max(10, item.w / 2);
      ctx.fillStyle = item.color ?? (item.kind === 'water_cooler' ? '#F2F4F6' : '#4E6B82');
      ctx.beginPath();
      ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = item.accent ?? '#282C30';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (item.kind === 'water_cooler') {
        ctx.fillStyle = item.accent ?? '#62B6DC';
        ctx.beginPath();
        ctx.arc(item.x, item.y, Math.max(4, r * 0.56), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'doorway':
    case 'single_door':
    case 'iron_door':
    case 'iron_glass_door': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const isIron = item.kind === 'iron_door' || item.kind === 'iron_glass_door';
      const isGlazed = item.kind === 'iron_glass_door';
      const isOpen = item.doorOpen !== false;
      const dCol =
        item.color ??
        (isGlazed ? '#34495E' : isIron ? '#3B424A' : item.kind === 'single_door' ? '#EFECE6' : '#8A6340');
      ctx.fillStyle = isIron ? '#1E2328' : '#3C352E';
      ctx.fillRect(-item.w / 2, -6, 9, 12);
      ctx.fillRect(item.w / 2 - 9, -6, 9, 12);
      ctx.strokeStyle = dCol;
      ctx.lineWidth = isIron ? 5.5 : 4;
      ctx.beginPath();
      if (isOpen) {
        ctx.moveTo(-item.w / 2 + 7, 0);
        ctx.lineTo(-item.w / 2 + 22, -item.w * 0.48);
        ctx.stroke();
        if (isGlazed) {
          ctx.strokeStyle = item.accent ?? '#C6E2EE';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-item.w / 2 + 10, -item.w * 0.09);
          ctx.lineTo(-item.w / 2 + 19, -item.w * 0.39);
          ctx.stroke();
        }
        // Subtle architectural swing arc
        ctx.strokeStyle = isIron ? 'rgba(46,90,136,0.4)' : 'rgba(60,53,46,0.28)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(-item.w / 2 + 7, 0, item.w * 0.52, -Math.PI * 0.42, 0);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Closed hinged door leaf spanning tightly between both jambs
        ctx.moveTo(-item.w / 2 + 7, 0);
        ctx.lineTo(item.w / 2 - 7, 0);
        ctx.stroke();
        if (isGlazed) {
          ctx.strokeStyle = item.accent ?? '#C6E2EE';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-item.w / 2 + 15, 0);
          ctx.lineTo(item.w / 2 - 15, 0);
          ctx.stroke();
        }
      }
      break;
    }

    case 'double_door':
    case 'iron_double_door': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const isIron = item.kind === 'iron_double_door';
      const isOpen = item.doorOpen !== false;
      const dCol = item.color ?? (isIron ? '#2E5A88' : '#7A5434');
      ctx.fillStyle = isIron ? '#181C20' : dCol;
      ctx.fillRect(-item.w / 2, -7, 10, 14);
      ctx.fillRect(item.w / 2 - 10, -7, 10, 14);
      ctx.strokeStyle = dCol;
      ctx.lineWidth = isIron ? 5.5 : 4;
      ctx.beginPath();
      if (isOpen) {
        ctx.moveTo(-item.w / 2 + 8, 0);
        ctx.lineTo(-item.w * 0.22, -item.w * 0.3);
        ctx.moveTo(item.w / 2 - 8, 0);
        ctx.lineTo(item.w * 0.22, -item.w * 0.3);
      } else {
        ctx.moveTo(-item.w / 2 + 8, 0);
        ctx.lineTo(-1.5, 0);
        ctx.moveTo(item.w / 2 - 8, 0);
        ctx.lineTo(1.5, 0);
      }
      ctx.stroke();
      break;
    }

    case 'window_frame': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? '#F3EFE7';
      ctx.fillRect(-item.w / 2, -6, item.w, 12);
      ctx.fillStyle = item.accent ?? '#8BBAC7';
      ctx.fillRect(-item.w / 2 + 6, -3, item.w - 12, 6);
      break;
    }

    case 'stairs':
    case 'tall_stairs':
    case 'step_stairs': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const stepStairCount =
        typeof item.heightM === 'number' && Number.isFinite(item.heightM) && item.heightM > 0.08
          ? Math.max(1, Math.min(12, Math.round(item.heightM / 0.15)))
          : 3;
      const count = item.kind === 'tall_stairs' ? 16 : item.kind === 'stairs' ? 6 : stepStairCount;
      const rawSt = item.color ?? '#C2BCB2';
      ctx.fillStyle =
        rawSt.toUpperCase() === '#DFC7A5' || rawSt.toUpperCase() === '#D6BE99' ? '#C2BCB2' : rawSt;
      ctx.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
      ctx.strokeStyle = item.accent ?? '#30363C';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-item.w / 2, -item.h / 2, item.w, item.h);
      const stepH = item.h / count;
      for (let i = 1; i < count; i++) {
        const yy = -item.h / 2 + i * stepH;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(30,28,25,0.1)' : 'rgba(255,255,255,0.14)';
        ctx.fillRect(-item.w / 2, yy, item.w, stepH);
        ctx.beginPath();
        ctx.moveTo(-item.w / 2, yy);
        ctx.lineTo(item.w / 2, yy);
        ctx.strokeStyle = 'rgba(48,54,60,0.55)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      // Upward direction arrow
      ctx.strokeStyle = 'rgba(40,34,28,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -item.h * 0.34);
      ctx.lineTo(0, item.h * 0.32);
      if (item.kind === 'stairs' && typeof item.baseElevM === 'number' && item.baseElevM > 0.05) {
        const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 0.04 ? v.toFixed(0) : v.toFixed(1));
        ctx.stroke();
        ctx.fillStyle = '#0F766E';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`+${fmt(item.baseElevM)}→${fmt(item.baseElevM + 1)}m`, 0, 4);
        ctx.beginPath();
      }
      ctx.lineTo(-8, item.h * 0.2);
      ctx.moveTo(0, item.h * 0.32);
      ctx.lineTo(8, item.h * 0.2);
      ctx.stroke();
      break;
    }

    case 'wall_speaker': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const sw = item.w;
      const sh = item.h;
      // Flush steel wall bracket against -sh/2
      ctx.fillStyle = '#4B5563';
      ctx.fillRect(-sw * 0.36, -sh / 2, sw * 0.72, Math.max(2, sh * 0.24));
      // Trapezoidal wall-mounted speaker enclosure projecting toward +sh/2
      ctx.fillStyle = item.color ?? '#252930';
      ctx.beginPath();
      ctx.moveTo(-sw * 0.38, -sh / 2 + sh * 0.22);
      ctx.lineTo(sw * 0.38, -sh / 2 + sh * 0.22);
      ctx.lineTo(sw * 0.5, sh / 2);
      ctx.lineTo(-sw * 0.5, sh / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Active status LED dot
      ctx.fillStyle = item.accent ?? '#10B981';
      ctx.beginPath();
      ctx.arc(0, sh * 0.18, Math.max(1.8, Math.min(sw, sh) * 0.16), 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'pa_speaker': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const sw = item.w;
      const sh = item.h;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.roundRect(-sw / 2 + 2, -sh / 2 + 3, sw, sh, 5);
      ctx.fill();
      ctx.fillStyle = item.color ?? '#1E2126';
      ctx.beginPath();
      ctx.roundRect(-sw / 2, -sh / 2, sw, sh, 5);
      ctx.fill();
      ctx.strokeStyle = '#3B424D';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Front acoustic grille + subtle indicator LED
      ctx.fillStyle = '#0F1115';
      ctx.fillRect(-sw * 0.4, sh * 0.14, sw * 0.8, sh * 0.3);
      ctx.fillStyle = item.accent ?? '#10B981';
      ctx.beginPath();
      ctx.arc(0, -sh * 0.12, Math.max(2.5, Math.min(sw, sh) * 0.14), 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'media_laptop': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const lw = item.w;
      const lh = item.h;
      // Stand shadow
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.roundRect(-lw / 2 + 2, -lh / 2 + 3, lw, lh, 4);
      ctx.fill();
      // Brushed aluminum base deck
      ctx.fillStyle = item.color ?? '#CBD2D9';
      ctx.beginPath();
      ctx.roundRect(-lw / 2, -lh / 2, lw, lh, 4);
      ctx.fill();
      ctx.strokeStyle = '#6B7280';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Keyboard deck
      ctx.fillStyle = item.accent ?? '#1F242C';
      ctx.fillRect(-lw * 0.38, -lh * 0.18, lw * 0.76, lh * 0.42);
      // Trackpad
      ctx.fillStyle = '#9AA3AE';
      ctx.fillRect(-lw * 0.16, lh * 0.28, lw * 0.32, lh * 0.14);
      // Open glowing lid strip on back edge (-Y)
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(-lw * 0.42, -lh * 0.46, lw * 0.84, Math.max(3, lh * 0.16));
      break;
    }

    case 'roof_slab':
    case 'canopy': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.kind === 'roof_slab' ? 'rgba(230,224,214,0.45)' : 'rgba(217,119,87,0.28)';
      ctx.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
      ctx.strokeStyle = item.accent ?? '#474F58';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(-item.w / 2 + 2, -item.h / 2 + 2, item.w - 4, item.h - 4);
      ctx.setLineDash([]);
      break;
    }

    case 'pride_car': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const cw = item.w;
      const ch = item.h;
      const bodyCol = item.color ?? '#F2F4F7';
      const trimCol = item.accent ?? '#1F2328';
      // Ground drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      roundRectPath(ctx, -cw / 2 + 3, -ch / 2 + 4, cw, ch, 10);
      ctx.fill();
      // 4 subtle protruding tire edges
      ctx.fillStyle = '#181A1D';
      ctx.fillRect(cw * 0.2, -ch / 2 - 2.5, cw * 0.16, 4);
      ctx.fillRect(cw * 0.2, ch / 2 - 1.5, cw * 0.16, 4);
      ctx.fillRect(-cw * 0.34, -ch / 2 - 2.5, cw * 0.16, 4);
      ctx.fillRect(-cw * 0.34, ch / 2 - 1.5, cw * 0.16, 4);
      // Black front & rear bumpers
      ctx.fillStyle = trimCol;
      roundRectPath(ctx, -cw / 2, -ch / 2 + 2, 10, ch - 4, 4);
      ctx.fill();
      roundRectPath(ctx, cw / 2 - 10, -ch / 2 + 2, 10, ch - 4, 4);
      ctx.fill();
      // Boxy three-box Pride 131 sedan body (+X = front)
      ctx.fillStyle = bodyCol;
      ctx.strokeStyle = 'rgba(20,24,30,0.45)';
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, -cw / 2 + 4, -ch / 2 + 1, cw - 8, ch - 2, 7);
      ctx.fill();
      ctx.stroke();
      // Subtle twin hood creases
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cw * 0.15, -ch * 0.25);
      ctx.lineTo(cw * 0.44, -ch * 0.23);
      ctx.moveTo(cw * 0.15, ch * 0.25);
      ctx.lineTo(cw * 0.44, ch * 0.23);
      ctx.stroke();
      // Windshield & rear window glass
      ctx.fillStyle = '#395569';
      roundRectPath(ctx, cw * 0.04, -ch * 0.39, cw * 0.14, ch * 0.78, 3);
      ctx.fill();
      roundRectPath(ctx, -cw * 0.32, -ch * 0.38, cw * 0.12, ch * 0.76, 3);
      ctx.fill();
      // Cabin roof panel
      ctx.fillStyle = bodyCol;
      ctx.strokeStyle = 'rgba(20,24,30,0.28)';
      ctx.lineWidth = 1.2;
      roundRectPath(ctx, -cw * 0.22, -ch * 0.37, cw * 0.28, ch * 0.74, 4);
      ctx.fill();
      ctx.stroke();
      // Side mirrors
      ctx.fillStyle = trimCol;
      ctx.fillRect(cw * 0.1, -ch / 2 - 5, 7, 5);
      ctx.fillRect(cw * 0.1, ch / 2, 7, 5);
      // Front headlights + amber corner indicators
      ctx.fillStyle = '#FFF7D1';
      ctx.fillRect(cw / 2 - 6, -ch * 0.36, 4.5, ch * 0.2);
      ctx.fillRect(cw / 2 - 6, ch * 0.16, 4.5, ch * 0.2);
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(cw / 2 - 6, -ch * 0.45, 4, ch * 0.09);
      ctx.fillRect(cw / 2 - 6, ch * 0.36, 4, ch * 0.09);
      // Classic rectangular red taillights
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-cw / 2 + 2, -ch * 0.42, 4, ch * 0.22);
      ctx.fillRect(-cw / 2 + 2, ch * 0.2, 4, ch * 0.22);
      break;
    }

    case 'peugeot_pars':
    case 'samand':
    case 'tiba2':
    case 'l90': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      const cw = item.w;
      const ch = item.h;
      const isHatch = item.kind === 'tiba2';
      const isPars = item.kind === 'peugeot_pars';
      const isSamand = item.kind === 'samand';
      const isL90 = item.kind === 'l90';
      const defaultBody = isSamand ? '#C6CCD2' : '#F3F4F1';
      const bodyCol = item.color ?? defaultBody;
      const trimCol = item.accent ?? '#1F2328';

      // Ground drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      roundRectPath(ctx, -cw / 2 + 3, -ch / 2 + 4, cw, ch, isPars ? 13 : isL90 ? 9 : 11);
      ctx.fill();

      // 4 subtle protruding tire edges
      ctx.fillStyle = '#181A1D';
      const tireW = cw * 0.155;
      ctx.fillRect(cw * 0.21, -ch / 2 - 2.5, tireW, 4);
      ctx.fillRect(cw * 0.21, ch / 2 - 1.5, tireW, 4);
      ctx.fillRect(-cw * 0.35, -ch / 2 - 2.5, tireW, 4);
      ctx.fillRect(-cw * 0.35, ch / 2 - 1.5, tireW, 4);

      // Sculpted body outline (+X = front)
      const bodyRadius = isPars ? 12 : isHatch ? 11 : isSamand ? 10 : 8;
      ctx.fillStyle = bodyCol;
      ctx.strokeStyle = 'rgba(20,24,30,0.48)';
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, -cw / 2 + 2, -ch / 2 + 1, cw - 4, ch - 2, bodyRadius);
      ctx.fill();
      ctx.stroke();

      // Protective bumper rub strips matching real photos:
      // - L90: wide black matte upper bumper bands front & rear
      // - Peugeot Pars: slim black strip + subtle chrome edge front & rear
      // - Samand LX: split front strip around deep black V-grille + rear full black strip
      // - Tiba 2: smooth all-body-colored bumpers!
      if (isL90) {
        ctx.fillStyle = trimCol;
        roundRectPath(ctx, cw / 2 - 8, -ch * 0.47, 7, ch * 0.94, 3);
        ctx.fill();
        roundRectPath(ctx, -cw / 2 + 1, -ch * 0.47, 7, ch * 0.94, 3);
        ctx.fill();
      } else if (isPars) {
        ctx.fillStyle = trimCol;
        ctx.fillRect(cw / 2 - 5, -ch * 0.46, 3.5, ch * 0.92);
        ctx.fillRect(-cw / 2 + 1.5, -ch * 0.46, 3.5, ch * 0.92);
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(cw / 2 - 6, -ch * 0.43, 1.1, ch * 0.86);
        ctx.fillRect(-cw / 2 + 5, -ch * 0.43, 1.1, ch * 0.86);
      } else if (isSamand) {
        ctx.fillStyle = trimCol;
        ctx.fillRect(cw / 2 - 5, -ch * 0.46, 3.5, ch * 0.28);
        ctx.fillRect(cw / 2 - 5, ch * 0.18, 3.5, ch * 0.28);
        ctx.fillRect(-cw / 2 + 1.5, -ch * 0.46, 3.8, ch * 0.92);
      }

      // Hood sculpting creases (bold V-ribs on Samand & Tiba 2)
      ctx.strokeStyle = isSamand || isHatch ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.12)';
      ctx.lineWidth = isSamand ? 1.5 : 1.1;
      ctx.beginPath();
      ctx.moveTo(cw * 0.16, -ch * (isSamand ? 0.27 : 0.23));
      ctx.lineTo(cw * 0.44, -ch * (isSamand || isHatch ? 0.16 : 0.21));
      ctx.moveTo(cw * 0.16, ch * (isSamand ? 0.27 : 0.23));
      ctx.lineTo(cw * 0.44, ch * (isSamand || isHatch ? 0.16 : 0.21));
      ctx.stroke();

      // Windshield & rear window glass (hatchback Tiba 2 stretches roof almost to the rear!)
      ctx.fillStyle = '#2F4A5E';
      const wsStart = isL90 ? 0.06 : isPars ? 0.03 : 0.04;
      const wsLen = isPars ? 0.16 : 0.14;
      roundRectPath(ctx, cw * wsStart, -ch * 0.4, cw * wsLen, ch * 0.8, 4);
      ctx.fill();

      const rwStart = isHatch ? -0.45 : isPars ? -0.35 : -0.34;
      const rwLen = isHatch ? 0.13 : isPars ? 0.14 : 0.13;
      roundRectPath(ctx, cw * rwStart, -ch * 0.39, cw * rwLen, ch * 0.78, 3);
      ctx.fill();

      // Cabin roof panel
      ctx.fillStyle = bodyCol;
      ctx.strokeStyle = 'rgba(20,24,30,0.3)';
      ctx.lineWidth = 1.2;
      const roofX = isHatch ? -0.34 : isL90 ? -0.24 : -0.23;
      const roofW = isHatch ? 0.39 : isL90 ? 0.32 : 0.28;
      roundRectPath(ctx, cw * roofX, -ch * (isL90 ? 0.39 : 0.36), cw * roofW, ch * (isL90 ? 0.78 : 0.72), 5);
      ctx.fill();
      ctx.stroke();

      // Hatchback integrated roof spoiler + centered 3rd brake light + rear wiper on Tiba 2
      if (isHatch) {
        ctx.fillStyle = bodyCol;
        ctx.strokeStyle = 'rgba(0,0,0,0.32)';
        roundRectPath(ctx, -cw * 0.38, -ch * 0.36, cw * 0.06, ch * 0.72, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(-cw * 0.385, -ch * 0.12, 2.2, ch * 0.24);
        ctx.strokeStyle = trimCol;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-cw * 0.44, -ch * 0.04);
        ctx.lineTo(-cw * 0.41, ch * 0.22);
        ctx.stroke();
      }

      // Slanted front-center roof radio antenna (all 4 real Iranian cars!)
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const ax = cw * (isL90 ? 0.04 : 0.01);
      ctx.moveTo(ax, 0);
      ctx.lineTo(ax - (isL90 ? 11 : isHatch ? 10 : 7.5), 0);
      ctx.stroke();

      // Wing mirrors (body-colored on Pars & Samand; matte black on Tiba 2 & L90!)
      ctx.fillStyle = isPars || isSamand ? bodyCol : trimCol;
      ctx.strokeStyle = 'rgba(0,0,0,0.38)';
      ctx.lineWidth = 0.9;
      ctx.fillRect(cw * 0.09, -ch / 2 - 5.5, 8, 5.5);
      ctx.strokeRect(cw * 0.09, -ch / 2 - 5.5, 8, 5.5);
      ctx.fillRect(cw * 0.09, ch / 2, 8, 5.5);
      ctx.strokeRect(cw * 0.09, ch / 2, 8, 5.5);

      // Front headlights + authentic grille accents
      ctx.fillStyle = isSamand ? '#E5E7EB' : '#FFF7D1';
      const hlLen = isPars ? 0.23 : isHatch ? 0.18 : 0.22;
      ctx.fillRect(cw / 2 - 7, -ch * 0.41, 4.8, ch * hlLen);
      ctx.fillRect(cw / 2 - 7, ch * (0.41 - hlLen), 4.8, ch * hlLen);
      if (isSamand) {
        // Bold deep black V-grille
        ctx.fillStyle = '#111827';
        ctx.fillRect(cw / 2 - 6.5, -ch * 0.18, 5.5, ch * 0.36);
      } else if (isHatch) {
        // Compact centered black SAIPA nose grille
        ctx.fillStyle = '#111827';
        ctx.fillRect(cw / 2 - 7, -ch * 0.13, 4.5, ch * 0.26);
      } else if (isL90) {
        // Chrome brow bar + Renault grille
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(cw / 2 - 9.5, -ch * 0.19, 2.5, ch * 0.38);
      } else {
        // Pars body-colored grille w/ tiny center black lion shield
        ctx.fillStyle = '#111827';
        ctx.fillRect(cw / 2 - 6.5, -ch * 0.06, 3.5, ch * 0.12);
      }

      // Rear taillights (exact real-photo shapes & colors!)
      if (isPars) {
        // Smoked-top + ruby-red two-tone Pars ELX lamps
        ctx.fillStyle = '#1F2937';
        ctx.fillRect(-cw / 2 + 2.5, -ch * 0.43, 2.2, ch * 0.24);
        ctx.fillRect(-cw / 2 + 2.5, ch * 0.19, 2.2, ch * 0.24);
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(-cw / 2 + 4.5, -ch * 0.43, 2.4, ch * 0.24);
        ctx.fillRect(-cw / 2 + 4.5, ch * 0.19, 2.4, ch * 0.24);
      } else if (isSamand) {
        // Wide arched Samand LX lamps flanking center plate
        ctx.fillStyle = '#B91C1C';
        ctx.fillRect(-cw / 2 + 2.5, -ch * 0.44, 4.6, ch * 0.31);
        ctx.fillRect(-cw / 2 + 2.5, ch * 0.13, 4.6, ch * 0.31);
      } else if (isHatch) {
        // Compact corner teardrop Tiba 2 lamps + signature SINGLE CENTER RED REAR FOG!
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(-cw / 2 + 3, -ch * 0.44, 5, ch * 0.15);
        ctx.fillRect(-cw / 2 + 3, ch * 0.29, 5, ch * 0.15);
        ctx.fillRect(-cw / 2 + 1.5, -ch * 0.08, 2.4, ch * 0.16);
      } else {
        // Tall vertical corner 3-color L90 lamps (red + amber hint)
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(-cw / 2 + 2.5, -ch * 0.44, 5, ch * 0.16);
        ctx.fillRect(-cw / 2 + 2.5, ch * 0.28, 5, ch * 0.16);
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(-cw / 2 + 2.5, -ch * 0.34, 3, ch * 0.06);
        ctx.fillRect(-cw / 2 + 2.5, ch * 0.28, 3, ch * 0.06);
      }
      break;
    }

    case 'soccer_goal': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
      ctx.strokeStyle = 'rgba(180,190,200,0.7)';
      ctx.lineWidth = 1;
      for (let x = -item.w / 2 + 16; x < item.w / 2; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, -item.h / 2);
        ctx.lineTo(x, item.h / 2);
        ctx.stroke();
      }
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-item.w / 2, item.h / 2);
      ctx.lineTo(-item.w / 2, -item.h / 2);
      ctx.lineTo(item.w / 2, -item.h / 2);
      ctx.lineTo(item.w / 2, item.h / 2);
      ctx.stroke();
      break;
    }

    case 'volleyball_net': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-item.w / 2, 0);
      ctx.lineTo(item.w / 2, 0);
      ctx.stroke();
      ctx.fillStyle = item.color ?? '#2B4257';
      ctx.beginPath();
      ctx.arc(-item.w / 2, 0, 7, 0, Math.PI * 2);
      ctx.arc(item.w / 2, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'stone_dais':
    case 'free_stage': {
      const dh =
        typeof item.heightM === 'number' && Number.isFinite(item.heightM) && item.heightM > 0.05
          ? item.heightM
          : item.kind === 'free_stage'
            ? 0.45
            : 0.22;
      const topHex = item.color ?? '#C9C3B8';
      const isWood = topHex.toUpperCase() === '#B68A5C' || topHex.toUpperCase() === '#8E623D';
      const shOff = Math.max(4, Math.min(14, Math.round(dh * 18)));
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      // Proportional drop shadow showing step height above ground
      ctx.fillStyle = 'rgba(28, 25, 23, 0.24)';
      ctx.fillRect(-item.w / 2 + shOff * 0.75, -item.h / 2 + shOff, item.w, item.h);
      // Stone or wood stage surface
      ctx.fillStyle = topHex;
      roundRectPath(ctx, -item.w / 2, -item.h / 2, item.w, item.h, 4);
      ctx.fill();
      if (isWood) {
        ctx.strokeStyle = 'rgba(68, 42, 20, 0.22)';
        ctx.lineWidth = 1;
        for (let py = -item.h / 2 + 12; py < item.h / 2 - 4; py += 12) {
          ctx.beginPath();
          ctx.moveTo(-item.w / 2 + 2, py);
          ctx.lineTo(item.w / 2 - 2, py);
          ctx.stroke();
        }
      } else {
        // Stone tile grid joints
        ctx.strokeStyle = 'rgba(72, 66, 58, 0.24)';
        ctx.lineWidth = 1;
        const tileCols = Math.max(2, Math.round(item.w / 40));
        for (let i = 1; i < tileCols; i++) {
          const tx = -item.w / 2 + (i / tileCols) * item.w;
          ctx.beginPath();
          ctx.moveTo(tx, -item.h / 2 + 2);
          ctx.lineTo(tx, item.h / 2 - 2);
          ctx.stroke();
        }
        if (item.h >= 72) {
          ctx.beginPath();
          ctx.moveTo(-item.w / 2 + 2, 0);
          ctx.lineTo(item.w / 2 - 2, 0);
          ctx.stroke();
        }
      }
      // Crisp chiseled stone edge frame + front anti-slip step nosing (+Y)
      ctx.strokeStyle = item.accent ?? '#5C574F';
      ctx.lineWidth = item.kind === 'free_stage' ? 3 : 2.5;
      roundRectPath(ctx, -item.w / 2 + 1, -item.h / 2 + 1, item.w - 2, item.h - 2, 4);
      ctx.stroke();
      ctx.fillStyle = isWood ? 'rgba(201, 168, 106, 0.75)' : 'rgba(60, 55, 48, 0.45)';
      ctx.fillRect(-item.w / 2 + 5, item.h / 2 - 8, item.w - 10, 3);
      if ((item.kind === 'free_stage' || Math.abs(dh - 0.22) > 0.02) && item.w >= 54 && item.h >= 34) {
        ctx.fillStyle = 'rgba(28, 25, 23, 0.68)';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`+${Math.round(dh * 100)}cm`, 0, 0);
      }
      break;
    }

    case 'platform': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? '#CEC8BE';
      ctx.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
      ctx.strokeStyle = item.accent ?? '#7C7468';
      ctx.lineWidth = 4;
      ctx.strokeRect(-item.w / 2 + 2, -item.h / 2 + 2, item.w - 4, item.h - 4);
      // Subtle stone seam cross + top elevation label for multi-flight turning landings
      ctx.strokeStyle = 'rgba(80, 74, 66, 0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-item.w / 2 + 10, -item.h / 2 + 10, Math.max(0, item.w - 20), Math.max(0, item.h - 20));
      const topElev = (typeof item.baseElevM === 'number' ? item.baseElevM : 0) + 1;
      const fmtTop = Math.abs(topElev - Math.round(topElev)) < 0.04 ? topElev.toFixed(0) : topElev.toFixed(1);
      ctx.fillStyle = topElev > 1.05 ? '#0F766E' : '#57534E';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`+${fmtTop}m`, 0, 4);
      break;
    }

    case 'pillar': {
      const legacyCol = !item.color || item.color.toUpperCase() === '#EAE4D8';
      const brickCol = legacyCol ? '#B46248' : item.color!;
      const isLegacy34 = Math.abs(item.w - 34) <= 1 && Math.abs(item.h - 34) <= 1;
      const pw = isLegacy34 ? 20 : item.w;
      const ph = isLegacy34 ? 20 : item.h;
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      // Stone coping cap rim
      ctx.fillStyle = item.accent && item.accent.toUpperCase() !== '#8C6C4D' ? item.accent : '#CFC7BA';
      ctx.fillRect(-pw / 2 - 1.5, -ph / 2 - 1.5, pw + 3, ph + 3);
      // Terracotta running-bond brick shaft core
      ctx.fillStyle = brickCol;
      ctx.fillRect(-pw / 2 + 1, -ph / 2 + 1, Math.max(4, pw - 2), Math.max(4, ph - 2));
      // Subtle mortar line accents
      ctx.strokeStyle = 'rgba(235, 224, 208, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-pw / 2 + 1, 0);
      ctx.lineTo(pw / 2 - 1, 0);
      ctx.moveTo(0, -ph / 2 + 1);
      ctx.lineTo(0, 0);
      ctx.stroke();
      break;
    }

    case 'railing': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = item.color ?? '#4E565F';
      ctx.fillRect(-item.w / 2, -3, item.w, 6);
      ctx.fillStyle = item.accent ?? '#B68A5C';
      const posts = Math.max(2, Math.round(item.w / 32) + 1);
      for (let i = 0; i < posts; i++) {
        const px = -item.w / 2 + (i / (posts - 1)) * item.w;
        ctx.fillRect(px - 3, -5, 6, 10);
      }
      break;
    }

    case 'basketball_hoop': {
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation ?? 0);
      ctx.fillStyle = '#F5F4F0';
      ctx.strokeStyle = item.color ?? '#3E4348';
      ctx.lineWidth = 2;
      ctx.fillRect(-26, -6, 52, 10);
      ctx.strokeRect(-26, -6, 52, 10);
      ctx.strokeStyle = item.accent ?? '#E0642E';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 14, 11, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function drawWall(ctx: CanvasRenderingContext2D, rawW: WallSegment, join?: WallEndJoin) {
  let w = rawW;
  if (join && (join.extStartPx !== 0 || join.extEndPx !== 0)) {
    const rdx = rawW.x2 - rawW.x1;
    const rdy = rawW.y2 - rawW.y1;
    const rl = Math.hypot(rdx, rdy);
    if (rl > 1e-4) {
      const ux = rdx / rl;
      const uy = rdy / rl;
      w = {
        ...rawW,
        x1: rawW.x1 - ux * join.extStartPx,
        y1: rawW.y1 - uy * join.extStartPx,
        x2: rawW.x2 + ux * join.extEndPx,
        y2: rawW.y2 + uy * join.extEndPx,
      };
    }
  }
  ctx.save();
  ctx.lineCap = 'round';

  if (w.material === 'solid') {
    ctx.shadowColor = 'rgba(28, 22, 16, 0.24)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    ctx.strokeStyle = '#3C352E';
    ctx.lineWidth = w.thickness;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();

    // Warm architectural walnut/plaster highlight cap (or custom wall color)
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle =
      w.color && /^#[0-9a-fA-F]{6}$/.test(w.color) ? w.color : '#5B5046';
    ctx.lineWidth = Math.max(2, w.thickness - 6);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    if (w.level === 1) {
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(217,119,87,0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (w.material === 'brick') {
    const brickCol =
      w.color && /^#[0-9a-fA-F]{6}$/.test(w.color) ? w.color : '#A84E3A';
    ctx.shadowColor = 'rgba(38, 18, 12, 0.28)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#6B3426';
    ctx.lineWidth = w.thickness + 2;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();

    // Inner fired-brick strip
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = brickCol;
    ctx.lineWidth = Math.max(4, w.thickness - 3);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();

    // Crisp running-bond mortar tick lines along the wall
    ctx.setLineDash([14, 3]);
    ctx.strokeStyle = 'rgba(232, 222, 208, 0.55)';
    ctx.lineWidth = Math.max(2, w.thickness * 0.28);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (w.level === 1) {
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(255, 224, 178, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (w.material === 'cement') {
    const cementCol =
      w.color && /^#[0-9a-fA-F]{6}$/.test(w.color) ? w.color : '#8B9094';
    ctx.shadowColor = 'rgba(18, 22, 26, 0.28)';
    ctx.shadowBlur = 11;
    ctx.shadowOffsetY = 4;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#53585D';
    ctx.lineWidth = w.thickness + 2;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();

    // Inner rendered cement body
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = cementCol;
    ctx.lineWidth = Math.max(4, w.thickness - 3);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();

    // Subtle control-joint tick marks along cement wall
    ctx.setLineDash([28, 2.5]);
    ctx.strokeStyle = 'rgba(55, 60, 66, 0.35)';
    ctx.lineWidth = Math.max(1.5, w.thickness * 0.22);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (w.level === 1) {
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (w.material === 'glass') {
    const isFramedWin = w.id.startsWith('win_');
    if (isFramedWin) {
      // Protruding warm architectural classroom windowsill
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#C9B59B';
      ctx.lineWidth = w.thickness + 8;
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();
    }
    // Sleek framed acoustic glass partition / window pane
    ctx.strokeStyle = isFramedWin ? 'rgba(130, 198, 224, 0.72)' : 'rgba(72, 118, 134, 0.38)';
    ctx.lineWidth = isFramedWin ? Math.max(8, w.thickness - 2) : w.thickness;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(240, 250, 255, 0.92)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();

    // Aluminum end caps
    ctx.fillStyle = '#4A4642';
    ctx.beginPath();
    ctx.arc(w.x1, w.y1, w.thickness * 0.5, 0, Math.PI * 2);
    ctx.arc(w.x2, w.y2, w.thickness * 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (w.material === 'hedge') {
    ctx.shadowColor = 'rgba(26, 42, 22, 0.22)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.strokeStyle = '#3A623C';
    ctx.lineWidth = w.thickness;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.shadowColor = 'transparent';

    const dist = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const steps = Math.max(2, Math.floor(dist / 20));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = w.x1 + (w.x2 - w.x1) * t;
      const py = w.y1 + (w.y2 - w.y1) * t;
      ctx.fillStyle = i % 2 === 0 ? '#4D7C4E' : '#5D8E5A';
      ctx.beginPath();
      ctx.arc(px, py, w.thickness * 0.56, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Low half-wall oak planter partition
    ctx.shadowColor = 'rgba(38, 28, 18, 0.14)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.strokeStyle = '#8F6E52';
    ctx.lineWidth = w.thickness;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#C9AC8E';
    ctx.lineWidth = Math.max(2, w.thickness - 5);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }

  // One-sided partial plaster coats drawn cleanly as crisp offset bands along the plastered face
  if (
    rawW.plasters &&
    rawW.plasters.length > 0 &&
    (w.material === 'brick' || w.material === 'cement' || w.material === 'solid' || w.material === 'half')
  ) {
    const edx = w.x2 - w.x1;
    const edy = w.y2 - w.y1;
    const eLen = Math.hypot(edx, edy);
    if (eLen > 1e-3) {
      const ux = edx / eLen;
      const uy = edy / eLen;
      const frontNx = -uy;
      const frontNy = ux;
      const bandW = Math.max(4, Math.min(7, w.thickness * 0.34));
      const offset = w.thickness * 0.5 + bandW * 0.35;
      ctx.shadowColor = 'transparent';
      ctx.lineCap = 'butt';
      for (const p of rawW.plasters) {
        const sSign = p.side === 'back' ? -1 : 1;
        const ox = frontNx * offset * sSign;
        const oy = frontNy * offset * sSign;
        const u1 = Math.max(0, Math.min(1, Math.min(p.u1, p.u2)));
        const u2 = Math.max(0, Math.min(1, Math.max(p.u1, p.u2)));
        if (u2 - u1 < 0.008) continue;
        const px1 = w.x1 + edx * u1 + ox;
        const py1 = w.y1 + edy * u1 + oy;
        const px2 = w.x1 + edx * u2 + ox;
        const py2 = w.y1 + edy * u2 + oy;
        ctx.strokeStyle = 'rgba(28, 25, 23, 0.45)';
        ctx.lineWidth = bandW + 2;
        ctx.beginPath();
        ctx.moveTo(px1, py1);
        ctx.lineTo(px2, py2);
        ctx.stroke();
        ctx.strokeStyle = /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : '#F4EFE6';
        ctx.lineWidth = bandW;
        ctx.beginPath();
        ctx.moveTo(px1, py1);
        ctx.lineTo(px2, py2);
        ctx.stroke();
        if (p.finish === 'brick') {
          // Crisp dashed mortar joints so one-sided brick coats read immediately in 2D blueprint view
          ctx.save();
          ctx.strokeStyle = 'rgba(232, 224, 210, 0.62)';
          ctx.lineWidth = Math.max(1.2, bandW * 0.48);
          ctx.setLineDash([2, 8]);
          ctx.beginPath();
          ctx.moveTo(px1, py1);
          ctx.lineTo(px2, py2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  ctx.restore();
}

function drawWindowLight(
  ctx: CanvasRenderingContext2D,
  win: { x: number; y: number; w: number; h: number; side: 'north' | 'south' | 'east' | 'west' },
) {
  ctx.save();
  if (win.side === 'south') {
    // Golden afternoon rays washing gently northward into the studio
    const grad = ctx.createLinearGradient(win.x, win.y, win.x - 45, win.y - win.h);
    grad.addColorStop(0, 'rgba(255, 241, 206, 0.34)');
    grad.addColorStop(1, 'rgba(255, 241, 206, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(win.x, win.y - 8);
    ctx.lineTo(win.x + win.w, win.y - 8);
    ctx.lineTo(win.x + win.w - 48, win.y - win.h);
    ctx.lineTo(win.x - 48, win.y - win.h);
    ctx.closePath();
    ctx.fill();

    // Window pane highlight on wall
    ctx.fillStyle = '#D9ECF2';
    ctx.fillRect(win.x, win.y - 6, win.w, 12);
  } else if (win.side === 'north') {
    const grad = ctx.createLinearGradient(win.x, win.y, win.x, win.y + win.h);
    grad.addColorStop(0, 'rgba(232, 246, 255, 0.25)');
    grad.addColorStop(1, 'rgba(232, 246, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(win.x, win.y + 8, win.w, win.h);

    ctx.fillStyle = '#D9ECF2';
    ctx.fillRect(win.x, win.y - 6, win.w, 12);
  }
  ctx.restore();
}

function drawAnimatedProps(
  ctx: CanvasRenderingContext2D,
  map: MapDefinition,
  timeSec: number,
  demoEnabled: boolean,
) {
  for (const item of map.furniture) {
    if (item.kind === 'fountain') {
      const r = item.w / 2 - 11;
      for (let i = 0; i < 2; i++) {
        const phase = (timeSec * 0.55 + i * 0.5) % 1;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - phase) * 0.55})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(item.x, item.y, 9 + phase * (r - 10), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (item.kind === 'firepit') {
      const flick = Math.sin(timeSec * 12) * 2.5 + Math.cos(timeSec * 7.3) * 1.8;
      ctx.save();
      const glow = ctx.createRadialGradient(item.x, item.y, 4, item.x, item.y, 72 + flick * 3);
      glow.addColorStop(0, 'rgba(255, 162, 66, 0.36)');
      glow.addColorStop(1, 'rgba(255, 130, 40, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(item.x, item.y, 72 + flick * 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#E86A2B';
      ctx.beginPath();
      ctx.arc(item.x, item.y, 13 + flick * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFBE4F';
      ctx.beginPath();
      ctx.arc(item.x + flick * 0.3, item.y - flick * 0.2, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (item.kind === 'vinyl' && demoEnabled) {
      const cx = item.x + 22;
      const cy = item.y + item.h / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(timeSec * 2.6);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 0.7);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawHearingRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  onStage: boolean,
  timeSec: number,
) {
  ctx.save();
  if (onStage) {
    const phase = (timeSec * 0.6) % 1;
    ctx.strokeStyle = `rgba(217, 119, 87, ${(1 - phase) * 0.45})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 40 + phase * 320, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const grad = ctx.createRadialGradient(x, y, radius * 0.65, x, y, radius);
  grad.addColorStop(0, 'rgba(74, 124, 89, 0)');
  grad.addColorStop(1, 'rgba(74, 124, 89, 0.055)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(74, 124, 89, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawAcousticRay(
  ctx: CanvasRenderingContext2D,
  lx: number,
  ly: number,
  sx: number,
  sy: number,
  link: AcousticLink,
  timeSec: number,
  locale: Locale,
) {
  ctx.save();
  const occluded = link.occludedCount > 0;
  const alpha = Math.max(0.18, Math.min(0.72, link.gain * 0.85 + 0.15));

  if (link.relation === 'stage_broadcast') {
    ctx.strokeStyle = `rgba(217, 119, 87, ${alpha * 0.7})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
  } else if (occluded) {
    ctx.strokeStyle = `rgba(196, 122, 42, ${alpha * 0.85})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]);
  } else if (link.relation === 'same_private') {
    ctx.strokeStyle = `rgba(74, 124, 89, ${alpha * 0.55})`;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([2, 0]);
  } else {
    ctx.strokeStyle = `rgba(46, 139, 122, ${alpha * 0.65})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 6]);
  }

  ctx.lineDashOffset = timeSec * 36;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(lx, ly);
  ctx.stroke();
  ctx.setLineDash([]);

  // Mark exact wall occlusion intersection point(s)
  for (const hit of link.wallHits) {
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#C47A2A';
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (occluded && link.wallHits.length > 0) {
    const first = link.wallHits[0];
    const tag = `${Math.round(link.filterHz)}Hz`;
    ctx.font = `600 9.5px ${fontFamily(locale)}`;
    const tw = ctx.measureText(tag).width + 10;
    ctx.fillStyle = 'rgba(28, 25, 23, 0.78)';
    roundRectPath(ctx, first.x - tw / 2, first.y - 24, tw, 15, 7);
    ctx.fill();
    ctx.fillStyle = '#FDE6C4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, first.x, first.y - 16.5);
  }

  ctx.restore();
}

function drawDemoBeacon(
  ctx: CanvasRenderingContext2D,
  ds: RenderDemoSource,
  timeSec: number,
  locale: Locale,
) {
  const { def, link } = ds;
  ctx.save();

  if (link.audible) {
    for (let i = 0; i < 2; i++) {
      const p = (timeSec * 0.8 + i * 0.5) % 1;
      ctx.strokeStyle =
        link.occludedCount > 0
          ? `rgba(196, 122, 42, ${(1 - p) * 0.45})`
          : `rgba(217, 119, 87, ${(1 - p) * 0.42})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(def.x, def.y, 18 + p * 34, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Tiny floating badge
  const label = `${def.emoji} ${locale === 'fa' ? def.nameFa : def.nameEn}`;
  ctx.font = `600 10.5px ${fontFamily(locale)}`;
  const tw = ctx.measureText(label).width;
  const pw = tw + 14;
  const py = def.y + 32;

  ctx.fillStyle = link.audible ? 'rgba(255, 252, 247, 0.94)' : 'rgba(255, 252, 247, 0.62)';
  roundRectPath(ctx, def.x - pw / 2, py - 10, pw, 20, 10);
  ctx.fill();
  ctx.strokeStyle = link.audible ? 'rgba(217, 119, 87, 0.45)' : 'rgba(28, 25, 23, 0.1)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#2B2622';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, def.x, py + 0.5);
  ctx.restore();
}

function drawAvatar(
  ctx: CanvasRenderingContext2D,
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
    videoEl?: HTMLVideoElement | null;
    hovered: boolean;
    locale: Locale;
    timeSec: number;
  },
) {
  const {
    x,
    y,
    facing,
    name,
    color,
    emoji,
    isSelf,
    isDemo,
    micOn,
    speaking,
    audioLevel,
    handRaised,
    status,
    sitting,
    link,
    videoEl,
    hovered,
    locale,
    timeSec,
  } = opts;

  const hasVideo = Boolean(videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0);
  const radius = hasVideo ? 27 : AVATAR_RADIUS + (isSelf ? 2 : 0);
  const isolated = !isSelf && link?.relation === 'isolated_private';
  const outOfRange = !isSelf && link?.relation === 'out_of_range';
  const muffled = !isSelf && link?.relation === 'open_muffled';

  ctx.save();
  ctx.globalAlpha = isolated ? 0.52 : outOfRange ? 0.72 : 1;

  // Expanding voice ripples when speaking
  if (speaking && (!link || link.audible)) {
    const waveColor = muffled ? '196, 122, 42' : isSelf ? '217, 119, 87' : '46, 139, 122';
    const intensity = Math.max(0.3, Math.min(1, audioLevel + 0.25));
    for (let i = 0; i < 2; i++) {
      const phase = (timeSec * 1.4 + i * 0.5) % 1;
      ctx.save();
      if (muffled) ctx.setLineDash([4, 4]);
      ctx.strokeStyle = `rgba(${waveColor}, ${(1 - phase) * 0.65 * intensity})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x, y, radius + 3 + phase * (24 + intensity * 14), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Hover highlight
  if (hovered) {
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, radius + 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Soft ground contact shadow
  ctx.fillStyle = 'rgba(28, 22, 16, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.85, radius * 0.88, radius * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle facing pointer triangle on rim
  const fx = x + Math.cos(facing) * (radius + 5);
  const fy = y + Math.sin(facing) * (radius + 5);
  ctx.fillStyle = isSelf ? '#1C1917' : color;
  ctx.beginPath();
  ctx.arc(fx, fy, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFCF7';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Avatar circular body (or live circular webcam video!)
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.clip();

  if (hasVideo && videoEl) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const scale = Math.max((radius * 2) / vw, (radius * 2) / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    if (isSelf) {
      ctx.translate(x, y);
      ctx.scale(-1, 1);
      ctx.drawImage(videoEl, -dw / 2, -dh / 2, dw, dh);
    } else {
      ctx.drawImage(videoEl, x - dw / 2, y - dh / 2, dw, dh);
    }
  } else {
    // Rich gradient disc
    const grad = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
    grad.addColorStop(0, lightenHex(color, 18));
    grad.addColorStop(1, color);
    ctx.fillStyle = grad;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);

    // Subtle specular sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.ellipse(x - radius * 0.2, y - radius * 0.35, radius * 0.55, radius * 0.32, -0.35, 0, Math.PI * 2);
    ctx.fill();

    // Initial or chosen emoji
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (emoji) {
      ctx.font = `${Math.round(radius * 0.85)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.fillText(emoji, x, y + 1);
    } else {
      const initial = getInitials(name);
      ctx.fillStyle = '#FFFCF7';
      ctx.font = `700 ${Math.round(radius * 0.72)}px ${fontFamily(locale)}`;
      ctx.fillText(initial, x, y + 1);
    }
  }
  ctx.restore();

  // Crisp ring border around avatar
  ctx.strokeStyle = speaking
    ? muffled
      ? '#C47A2A'
      : '#2E8B7A'
    : isSelf
      ? '#1C1917'
      : '#FFFCF7';
  ctx.lineWidth = isSelf || speaking ? 3.2 : 2.6;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (isSelf) {
    // Inner crisp white halo for unmistakable self recognition
    ctx.strokeStyle = '#FFFCF7';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, radius - 2.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Presence status dot (bottom-right)
  if (!isDemo) {
    const statusColor =
      status === 'available' ? '#3FA46B' : status === 'busy' ? '#D95B50' : '#D49A3A';
    const sx = x + radius * 0.72;
    const sy = y + radius * 0.7;
    ctx.fillStyle = statusColor;
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFCF7';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  // Muted mic badge (bottom-left)
  if (!micOn && !isDemo) {
    const mx = x - radius * 0.72;
    const my = y + radius * 0.7;
    ctx.fillStyle = '#1C1917';
    ctx.beginPath();
    ctx.arc(mx, my, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFCF7';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Minimalist crossed mic slash
    ctx.strokeStyle = '#F28B7D';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mx - 3.2, my - 3.2);
    ctx.lineTo(mx + 3.2, my + 3.2);
    ctx.stroke();
  }

  // Raised hand bobbing badge
  if (handRaised) {
    const bob = Math.sin(timeSec * 5.5) * 3;
    ctx.fillStyle = '#FFF7E6';
    ctx.strokeStyle = '#E09F3E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x + radius * 0.78, y - radius * 0.78 + bob, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = '13px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✋', x + radius * 0.78, y - radius * 0.78 + bob + 0.5);
  }

  // Nameplate pill underneath
  ctx.globalAlpha = isolated ? 0.75 : 1;
  const tagParts = [name];
  if (sitting) tagParts.push('· 🪑');
  const label = tagParts.join(' ');

  ctx.font = `600 11.5px ${fontFamily(locale)}`;
  const tw = ctx.measureText(label).width;
  const pw = tw + 16;
  const ph = 20;
  const py = y + radius + 16;

  ctx.fillStyle = isSelf ? 'rgba(28, 25, 23, 0.9)' : 'rgba(255, 252, 247, 0.93)';
  roundRectPath(ctx, x - pw / 2, py - ph / 2, pw, ph, 10);
  ctx.fill();
  ctx.strokeStyle = isSelf ? 'rgba(255,255,255,0.18)' : 'rgba(28, 25, 23, 0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = isSelf ? '#FFFCF7' : '#1C1917';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, py + 0.5);

  ctx.restore();
}

function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const chars = Array.from(trimmed);
  return chars[0].toUpperCase();
}

function lightenHex(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  const r = Math.min(255, parseInt(m[1], 16) + amount);
  const g = Math.min(255, parseInt(m[2], 16) + amount);
  const b = Math.min(255, parseInt(m[3], 16) + amount);
  return `rgb(${r}, ${g}, ${b})`;
}

/** Draws the outdoor curved Drift & Race Circuit + Donut Drift Arena on the 2D canvas view. */
function drawDriftTrack2D(ctx: CanvasRenderingContext2D, locale: Locale): void {
  const spec = getDriftTrackSpec();
  const { samples, halfWidthPx, curbWidthPx, skidpad, accessRoad, infieldBridge, southBridge } = spec;
  if (samples.length < 3) return;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const traceLoop = () => {
    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y);
    for (let i = 1; i < samples.length; i++) ctx.lineTo(samples[i].x, samples[i].y);
    ctx.closePath();
  };

  // Perimeter guardrail frame
  const fb = spec.fenceBounds;
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(fb.minX, 6272);
  ctx.lineTo(fb.minX, fb.minY);
  ctx.lineTo(fb.maxX, fb.minY);
  ctx.lineTo(fb.maxX, fb.maxY);
  ctx.lineTo(fb.minX, fb.maxY);
  ctx.lineTo(fb.minX, 9984);
  ctx.stroke();

  // Gravel runoff shoulder
  traceLoop();
  ctx.strokeStyle = '#A8A090';
  ctx.lineWidth = (halfWidthPx + curbWidthPx + 82) * 2;
  ctx.stroke();

  // Paved connector bridges (school access road + infield donut bridges)
  ctx.fillStyle = '#2F343C';
  ctx.fillRect(
    accessRoad.x1,
    accessRoad.cy - accessRoad.halfWidthPx,
    accessRoad.x2 - accessRoad.x1,
    accessRoad.halfWidthPx * 2,
  );
  ctx.fillRect(
    infieldBridge.x1,
    infieldBridge.cy - infieldBridge.halfWidthPx,
    infieldBridge.x2 - infieldBridge.x1,
    infieldBridge.halfWidthPx * 2,
  );
  ctx.fillRect(
    southBridge.cx - southBridge.halfWidthPx,
    southBridge.y1,
    southBridge.halfWidthPx * 2,
    southBridge.y2 - southBridge.y1,
  );

  // Circular Donut Drift Arena
  ctx.beginPath();
  ctx.arc(skidpad.cx, skidpad.cy, skidpad.radiusPx + 24, 0, Math.PI * 2);
  ctx.fillStyle = '#CBD5E1';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(skidpad.cx, skidpad.cy, skidpad.radiusPx, 0, Math.PI * 2);
  ctx.fillStyle = '#2B3038';
  ctx.fill();
  ctx.save();
  ctx.setLineDash([42, 32]);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(skidpad.cx, skidpad.cy, skidpad.radiusPx * 0.82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(skidpad.cx, skidpad.cy, skidpad.centerIslandRadiusPx, 0, Math.PI * 2);
  ctx.fillStyle = '#DC2626';
  ctx.fill();
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 10;
  ctx.stroke();

  // FIA red/white striped curbs
  traceLoop();
  ctx.strokeStyle = '#F3F4F6';
  ctx.lineWidth = (halfWidthPx + curbWidthPx) * 2;
  ctx.stroke();
  ctx.save();
  ctx.setLineDash([66, 66]);
  traceLoop();
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = (halfWidthPx + curbWidthPx) * 2;
  ctx.stroke();
  ctx.restore();

  // Main asphalt road
  traceLoop();
  ctx.strokeStyle = '#2B2F36';
  ctx.lineWidth = halfWidthPx * 2;
  ctx.stroke();

  // Dashed center line
  ctx.save();
  ctx.setLineDash([76, 76]);
  traceLoop();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.32)';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.restore();

  // Checkered Start/Finish line
  const sl = spec.startLine;
  ctx.save();
  ctx.translate(sl.x, sl.y);
  ctx.rotate(sl.heading);
  const cols = 12;
  const rows = 2;
  const sqY = (halfWidthPx * 2) / cols;
  const sqX = 46;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#F8FAFC' : '#0F172A';
      ctx.fillRect((r - 1) * sqX, -halfWidthPx + c * sqY, sqX, sqY);
    }
  }
  ctx.restore();

  // Subtle labels for easy orientation in 2D / Builder view
  ctx.fillStyle = 'rgba(248, 250, 252, 0.52)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 84px ${fontFamily(locale)}`;
  ctx.fillText(
    locale === 'fa' ? 'میدان دریفت و دونات' : 'DRIFT ARENA',
    skidpad.cx,
    skidpad.cy - 280,
  );
  ctx.font = `700 58px ${fontFamily(locale)}`;
  ctx.fillStyle = 'rgba(253, 224, 71, 0.82)';
  ctx.fillText(
    locale === 'fa' ? 'پیست مسابقه →' : 'RACE CIRCUIT →',
    10980,
    spec.schoolGate.cy - 320,
  );

  ctx.restore();
}
