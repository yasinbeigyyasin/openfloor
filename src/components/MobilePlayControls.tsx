import React, { useEffect, useRef, useState } from 'react';
import {
  Armchair,
  Camera,
  Car,
  ChevronLeft,
  ChevronRight,
  DoorClosed,
  DoorOpen,
  Flag,
  Lightbulb,
  Link2,
  LogOut,
  Maximize2,
  Mic,
  MicOff,
  School,
  SlidersHorizontal,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { getCarDisplayName } from '../../shared/carKinds';
import { formatLapTime } from '../engine/driftTrack';
import type { VoiceTransportInfo } from '../engine/webrtc';
import type { Locale } from '../i18n/translations';
import { getCamPresetLabel, type DrivingCarHudData } from './CarHud';
import {
  formatVoiceTransportBadge,
  getPresetGraphics,
  type GraphicsOptions,
  type ResolutionScale,
} from './SettingsModal';

export interface TouchDriveState {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
}

export function detectTouchMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const anyCoarse = window.matchMedia?.('(any-pointer: coarse)').matches ?? false;
  const hasTouch = (navigator.maxTouchPoints ?? 0) > 0 || 'ontouchstart' in window;
  const shortSide = Math.min(window.innerWidth, window.innerHeight);
  // Treat phones & tablets in both portrait AND landscape as mobile touch devices
  return (coarse || (anyCoarse && hasTouch)) && shortSide <= 950;
}

export function useTouchAndOrientation(): { isTouch: boolean; isPortrait: boolean } {
  const [state, setState] = useState(() => {
    if (typeof window === 'undefined') return { isTouch: false, isPortrait: false };
    return {
      isTouch: detectTouchMobile(),
      isPortrait: window.innerHeight > window.innerWidth + 10,
    };
  });

  useEffect(() => {
    const update = () => {
      const nextTouch = detectTouchMobile();
      const nextPortrait = window.innerHeight > window.innerWidth + 10;
      setState((prev) =>
        prev.isTouch === nextTouch && prev.isPortrait === nextPortrait
          ? prev
          : { isTouch: nextTouch, isPortrait: nextPortrait },
      );
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', update);
    update();
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      mq?.removeEventListener?.('change', update);
    };
  }, []);

  return state;
}

/**
 * Best-effort fullscreen + landscape orientation lock.
 * Must be triggered directly inside a user tap/click gesture on Android Chrome/Edge/Firefox.
 * Silently degrades on iOS Safari where `LandscapeGuard` enforces horizontal holding visually.
 */
export function tryLockLandscape(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (!document.fullscreenElement) {
      if (typeof el.requestFullscreen === 'function') {
        void Promise.resolve(el.requestFullscreen()).catch(() => {});
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        void Promise.resolve(el.webkitRequestFullscreen()).catch(() => {});
      }
    }
  } catch {
    // Ignore sandboxed / unsupported fullscreen
  }

  try {
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (o: string) => Promise<void> })
      | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      void Promise.resolve(orientation.lock('landscape')).catch(() => {});
    }
  } catch {
    // Ignore unsupported orientation lock
  }
}

export function unlockLandscape(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    const orientation = window.screen?.orientation;
    if (orientation && typeof orientation.unlock === 'function') {
      orientation.unlock();
    }
  } catch {
    // ignore
  }
  try {
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => {});
    }
  } catch {
    // ignore
  }
}

interface LandscapeGuardProps {
  locale: Locale;
  onLeave: () => void;
}

/**
 * Fullscreen blocker shown on mobile after entering when the phone is still held vertically.
 */
export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({ locale, onLeave }) => {
  const fa = locale === 'fa';
  return (
    <div
      dir={fa ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-[#151210]/96 px-6 text-center text-[#faf6f0] backdrop-blur-xl select-none touch-none"
      style={{
        paddingTop: 'max(24px, env(safe-area-inset-top))',
        paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
      }}
    >
      <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-white/12 bg-white/6 shadow-2xl">
        <Smartphone className="h-12 w-12 text-[#e88a68] animate-rotate-phone" strokeWidth={1.7} />
      </div>
      <h2 className="text-xl font-bold tracking-tight">
        {fa ? 'گوشی را افقی بگیرید' : 'Rotate your phone'}
      </h2>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-white/70">
        {fa
          ? 'برای راه رفتن، باز کردن درها و رانندگی روان، بازی در حالت افقی (Landscape) نمایش داده می‌شود.'
          : 'Hold your phone sideways in landscape mode to walk, open doors, and drive comfortably.'}
      </p>
      <button
        type="button"
        onClick={() => tryLockLandscape()}
        className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-[#d97757] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-[#d97757]/25 active:scale-95 transition cursor-pointer"
      >
        <Maximize2 className="h-4 w-4" />
        <span>{fa ? 'تمام‌صفحه و چرخش افقی' : 'Fullscreen & Landscape'}</span>
      </button>
      <button
        type="button"
        onClick={onLeave}
        className="mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-white/60 hover:text-white active:scale-95 transition cursor-pointer"
      >
        <LogOut className="h-3.5 w-3.5" />
        <span>{fa ? 'خروج' : 'Leave'}</span>
      </button>
    </div>
  );
};

interface MinimalPlayHudProps {
  locale: Locale;
  isTouch: boolean;
  micOn: boolean;
  pttActive: boolean;
  micLevel: number;
  totalOnline: number;
  connectionStatus: 'connecting' | 'connected' | 'reconnecting' | 'offline';
  voiceTransport?: VoiceTransportInfo;
  graphics: GraphicsOptions;
  fps: number;
  /** Percentage (0..100) of world chunks/cars/rooms/photos/peers skipped outside camera view. */
  culledPct?: number;
  /** Current live WebGL pixel ratio (reflects real-time adaptive DPR scaling). */
  effectiveDpr?: number;
  thirdPerson: boolean;
  sfxEnabled: boolean;
  onToggleThirdPerson: () => void;
  onToggleSfx: () => void;
  onChangeGraphics: (patch: Partial<GraphicsOptions>) => void;
  onToggleMic: () => void;
  onCopyInvite: () => void;
  onLeave: () => void;
}

const RES_CHOICES: readonly ResolutionScale[] = [0.7, 0.85, 1, 1.25, 1.5];

const GraphicsPopoverCard: React.FC<{
  locale: Locale;
  graphics: GraphicsOptions;
  fps: number;
  thirdPerson: boolean;
  sfxEnabled: boolean;
  onToggleThirdPerson: () => void;
  onToggleSfx: () => void;
  onChange: (patch: Partial<GraphicsOptions>) => void;
  onClose: () => void;
}> = ({
  locale,
  graphics,
  fps,
  thirdPerson,
  sfxEnabled,
  onToggleThirdPerson,
  onToggleSfx,
  onChange,
  onClose,
}) => {
  const fa = locale === 'fa';
  const fpsTone =
    fps >= 50 ? 'text-emerald-300' : fps >= 32 ? 'text-amber-300' : 'text-rose-300';

  return (
    <div
      dir={fa ? 'rtl' : 'ltr'}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto max-h-[calc(100dvh-80px)] w-[276px] overflow-y-auto rounded-2xl border border-white/18 bg-[#181512]/92 p-3 text-white shadow-2xl backdrop-blur-xl select-none"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#f0a58a]" />
          <span className="text-xs font-bold tracking-tight">
            {fa ? 'تنظیمات بازی' : 'Game Settings'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            dir="ltr"
            className={`rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] font-bold ${fpsTone}`}
          >
            {fps > 0 ? `${fps} FPS` : '-- FPS'}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={fa ? 'بستن' : 'Close'}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white/75 hover:bg-white/20 hover:text-white transition cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Quality presets */}
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            { id: 'eco', fa: '⚡ سبک', en: '⚡ Fast' },
            { id: 'balanced', fa: '✨ متعادل', en: '✨ Balanced' },
            { id: 'high', fa: '💎 بالا', en: '💎 High' },
          ] as const
        ).map((q) => {
          const active = graphics.graphicsQuality === q.id;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onChange(getPresetGraphics(q.id))}
              className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition active:scale-95 cursor-pointer ${
                active
                  ? 'border-[#d97757] bg-[#d97757] text-white shadow-sm'
                  : 'border-white/12 bg-white/8 text-white/85 hover:bg-white/15'
              }`}
            >
              {fa ? q.fa : q.en}
            </button>
          );
        })}
      </div>

      {/* Resolution scale */}
      <div className="mt-2.5 flex flex-col gap-1">
        <div className="flex items-center justify-between text-[10.5px] text-white/70">
          <span>{fa ? 'وضوح تصویر (کیفیت رندر)' : 'Render resolution'}</span>
          <span dir="ltr" className="font-mono font-bold text-white/95">
            {graphics.resolutionScale === 1.5
              ? 'HD (150%)'
              : `${Math.round(graphics.resolutionScale * 100)}%`}
          </span>
        </div>
        <div dir="ltr" className="grid grid-cols-5 gap-1">
          {RES_CHOICES.map((sc) => {
            const active = graphics.resolutionScale === sc;
            return (
              <button
                key={sc}
                type="button"
                onClick={() => onChange({ resolutionScale: sc })}
                className={`rounded-lg border py-1 text-[10px] font-bold transition active:scale-95 cursor-pointer ${
                  active
                    ? 'border-white bg-white text-[#181512]'
                    : 'border-white/12 bg-white/8 text-white/80 hover:bg-white/15'
                }`}
              >
                {sc === 1.5 ? 'HD' : `${Math.round(sc * 100)}%`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Indoor lighting mode + FPS cap */}
      <div className="mt-2.5 flex flex-col gap-2 border-t border-white/10 pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] text-white/75">
            {fa ? 'نور راهرو/کلاس' : 'Indoor light'}
          </span>
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'moody', fa: 'تاریک‌تر', en: 'Moody' },
                { id: 'dim', fa: 'کم‌نور', en: 'Dim' },
                { id: 'bright', fa: 'روشن', en: 'Bright' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChange({ indoorLightingMode: m.id })}
                className={`rounded-lg border px-1.5 py-0.5 text-[9.5px] font-bold transition active:scale-95 cursor-pointer ${
                  graphics.indoorLightingMode === m.id
                    ? 'border-white bg-white text-[#181512]'
                    : 'border-white/12 bg-white/8 text-white/80 hover:bg-white/15'
                }`}
              >
                {fa ? m.fa : m.en}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] text-white/75">{fa ? 'سقف FPS' : 'FPS cap'}</span>
          <div dir="ltr" className="flex items-center gap-1">
            {(
              [
                { v: 0, label: fa ? 'آزاد' : 'Max' },
                { v: 60, label: '60' },
                { v: 30, label: '30' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.v}
                type="button"
                onClick={() => onChange({ fpsCap: opt.v })}
                className={`rounded-lg border px-2 py-0.5 text-[9.5px] font-bold transition active:scale-95 cursor-pointer ${
                  graphics.fpsCap === opt.v
                    ? 'border-white bg-white text-[#181512]'
                    : 'border-white/12 bg-white/8 text-white/80 hover:bg-white/15'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Camera & Game Sound quick toggles */}
      <div className="mt-2.5 flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
        <button
          type="button"
          onClick={onToggleThirdPerson}
          className="flex items-center justify-between rounded-xl px-1.5 py-1 hover:bg-white/8 transition cursor-pointer"
        >
          <span className="text-[11px] font-semibold text-white">
            {fa ? '🎥 نمای سوم‌شخص' : '🎥 Third-person view'}
          </span>
          <span
            className={`relative h-5 w-9 rounded-full transition-colors ${
              thirdPerson ? 'bg-[#d97757]' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                thirdPerson ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleSfx}
          className="flex items-center justify-between rounded-xl px-1.5 py-1 hover:bg-white/8 transition cursor-pointer"
        >
          <span className="text-[11px] font-medium text-white/90">
            {fa ? '🔊 صدای بازی (رانندگی و درها)' : '🔊 Game SFX (driving & doors)'}
          </span>
          <span
            className={`relative h-5 w-9 rounded-full transition-colors ${
              sfxEnabled ? 'bg-emerald-500' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                sfxEnabled ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
        </button>
      </div>

      {/* Shadows + Adaptive DPR + FPS toggles */}
      <div className="mt-2.5 flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
        <button
          type="button"
          onClick={() => onChange({ adaptiveDpr: !graphics.adaptiveDpr })}
          className="flex items-center justify-between rounded-xl px-1.5 py-1 hover:bg-white/8 transition cursor-pointer"
        >
          <span className="text-[11px] font-medium text-white/90">
            {fa ? 'وضوح خودکار (حفظ FPS)' : 'Auto adaptive DPR'}
          </span>
          <span
            className={`relative h-5 w-9 rounded-full transition-colors ${
              graphics.adaptiveDpr ? 'bg-[#d97757]' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                graphics.adaptiveDpr ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onChange({ viewFrustumCulling: !graphics.viewFrustumCulling })}
          className="flex items-center justify-between rounded-xl px-1.5 py-1 hover:bg-white/8 transition cursor-pointer"
          title={
            fa
              ? 'فقط اشیا، ماشین‌ها، عکس‌ها، پیست و بازیکنان جلوی دید لود و رندر می‌شوند (صدا قطع نمی‌شود)'
              : 'Only load & render objects, cars, photos, track & peers inside camera view (audio unaffected)'
          }
        >
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/90">
            <span>{fa ? 'لود فقط محدوده دید' : 'View-only loading'}</span>
            <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-semibold text-emerald-200">
              {fa ? 'بهینه' : 'FAST'}
            </span>
          </span>
          <span
            className={`relative h-5 w-9 rounded-full transition-colors ${
              graphics.viewFrustumCulling ? 'bg-emerald-500' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                graphics.viewFrustumCulling ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onChange({ frameGeneration: !graphics.frameGeneration })}
          className="flex items-center justify-between rounded-xl px-1.5 py-1 hover:bg-white/8 transition cursor-pointer"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-white/90">
            <span>{fa ? 'فریم جنریشن ۲×' : 'Frame Gen 2×'}</span>
            <span className="rounded bg-white/12 px-1 py-0.5 text-[9px] font-semibold text-amber-200">
              {fa ? 'آزمایشی' : 'BETA'}
            </span>
          </span>
          <span
            className={`relative h-5 w-9 rounded-full transition-colors ${
              graphics.frameGeneration ? 'bg-[#d97757]' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                graphics.frameGeneration ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onChange({ shadowsEnabled: !graphics.shadowsEnabled })}
          className="flex items-center justify-between rounded-xl px-1.5 py-1 hover:bg-white/8 transition cursor-pointer"
        >
          <span className="text-[11px] font-medium text-white/90">
            {fa ? 'سایه‌های خورشید' : 'Sun shadows'}
          </span>
          <span
            className={`relative h-5 w-9 rounded-full transition-colors ${
              graphics.shadowsEnabled ? 'bg-[#d97757]' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                graphics.shadowsEnabled ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onChange({ showFps: !graphics.showFps })}
          className="flex items-center justify-between rounded-xl px-1.5 py-1 hover:bg-white/8 transition cursor-pointer"
        >
          <span className="text-[11px] font-medium text-white/90">
            {fa ? 'نمایش FPS روی صفحه' : 'Show FPS badge'}
          </span>
          <span
            className={`relative h-5 w-9 rounded-full transition-colors ${
              graphics.showFps ? 'bg-emerald-500' : 'bg-white/20'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                graphics.showFps ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
        </button>
      </div>
    </div>
  );
};

/**
 * Ultra-minimal online play HUD: mic button, compact graphics settings popover, leave button, and online count pill.
 */
export const MinimalPlayHud: React.FC<MinimalPlayHudProps> = ({
  locale,
  isTouch,
  micOn,
  pttActive,
  micLevel,
  totalOnline,
  connectionStatus,
  voiceTransport,
  graphics,
  fps,
  culledPct = 0,
  effectiveDpr = 0,
  thirdPerson,
  sfxEnabled,
  onToggleThirdPerson,
  onToggleSfx,
  onChangeGraphics,
  onToggleMic,
  onCopyInvite,
  onLeave,
}) => {
  const [gfxOpen, setGfxOpen] = useState(false);
  const fa = locale === 'fa';
  const liveMic = micOn || pttActive;
  const ringScale = liveMic ? 1 + Math.min(0.32, micLevel * 0.6) : 1;
  const fpsTone =
    fps >= 50 ? 'text-emerald-300' : fps >= 32 ? 'text-amber-300' : 'text-rose-300';
  const statusDot =
    connectionStatus === 'connected'
      ? 'bg-emerald-400'
      : connectionStatus === 'offline'
        ? 'bg-rose-400'
        : 'bg-amber-400 animate-pulse';
  const voiceBadge = formatVoiceTransportBadge(voiceTransport, locale);

  if (isTouch) {
    // Mobile landscape: keep the entire bottom half 100% clear for joystick & thumb action buttons
    return (
      <>
        <div
          dir="ltr"
          className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between px-3 pt-2.5"
          style={{
            paddingTop: 'max(10px, env(safe-area-inset-top))',
            paddingLeft: 'max(14px, env(safe-area-inset-left))',
            paddingRight: 'max(14px, env(safe-area-inset-right))',
          }}
        >
          {/* Tiny online pill (tap to copy invite link) + optional live FPS badge */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onCopyInvite}
              onPointerDown={(e) => e.stopPropagation()}
              title={fa ? 'کپی لینک دعوت آنلاین' : 'Copy invite link'}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/18 bg-[#181512]/65 px-3 py-1.5 text-xs font-semibold text-white/95 backdrop-blur-md active:scale-95 transition cursor-pointer shadow-md"
            >
              <span className={`h-2 w-2 rounded-full ${statusDot}`} />
              <Users className="h-3.5 w-3.5 text-white/75" />
              <span>{totalOnline}</span>
              <Link2 className="h-3 w-3 text-white/55 ms-0.5" />
            </button>
            {voiceBadge.showCompact && (
              <span
                title={voiceBadge.tooltip}
                className={`inline-flex items-center gap-1 rounded-full border border-white/14 bg-[#181512]/65 px-2.5 py-1 font-mono text-[10px] font-bold backdrop-blur-md shadow-md ${voiceBadge.textClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${voiceBadge.dotClass}`} />
                {voiceBadge.label}
              </span>
            )}
            {graphics.showFps && fps > 0 && (
              <span
                className={`rounded-full border border-white/14 bg-[#181512]/65 px-2.5 py-1 font-mono text-[10.5px] font-bold backdrop-blur-md shadow-md ${fpsTone}`}
              >
                {fps} FPS
                {graphics.viewFrustumCulling && culledPct > 0 ? ` · ${culledPct}%` : ''}
              </span>
            )}
          </div>

          {/* Minimal Graphics + Mic + Leave buttons */}
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGfxOpen((v) => !v)}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={fa ? 'تنظیمات گرافیک' : 'Graphics settings'}
              className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-lg backdrop-blur-md active:scale-92 transition cursor-pointer ${
                gfxOpen
                  ? 'border-[#d97757]/80 bg-[#d97757]/90 text-white'
                  : 'border-white/18 bg-[#181512]/72 text-white/90'
              }`}
            >
              <SlidersHorizontal className="h-4.5 w-4.5" />
            </button>

            <button
              type="button"
              onClick={onToggleMic}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={liveMic ? (fa ? 'بستن میکروفون' : 'Mute mic') : fa ? 'باز کردن میکروفون' : 'Unmute mic'}
              className={`relative flex h-11 w-11 items-center justify-center rounded-full border shadow-lg backdrop-blur-md active:scale-92 transition cursor-pointer ${
                liveMic
                  ? 'border-emerald-300/60 bg-emerald-600/90 text-white'
                  : 'border-white/18 bg-[#181512]/72 text-white/90'
              }`}
            >
              {liveMic && (
                <span
                  className="pointer-events-none absolute inset-0 rounded-full border-2 border-emerald-300/70 transition-transform duration-75"
                  style={{ transform: `scale(${ringScale})` }}
                />
              )}
              {liveMic ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={onLeave}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={fa ? 'خروج' : 'Leave'}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-rose-300/35 bg-rose-600/85 text-white shadow-lg backdrop-blur-md active:scale-92 transition cursor-pointer"
            >
              <LogOut className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {gfxOpen && (
          <div
            className="fixed inset-0 z-40"
            onPointerDown={(e) => {
              e.stopPropagation();
              setGfxOpen(false);
            }}
          >
            <div
              className="fixed top-16 right-3"
              style={{
                top: 'calc(max(10px, env(safe-area-inset-top)) + 52px)',
                right: 'max(14px, env(safe-area-inset-right))',
              }}
            >
              <GraphicsPopoverCard
                locale={locale}
                graphics={graphics}
                fps={fps}
                thirdPerson={thirdPerson}
                sfxEnabled={sfxEnabled}
                onToggleThirdPerson={onToggleThirdPerson}
                onToggleSfx={onToggleSfx}
                onChange={onChangeGraphics}
                onClose={() => setGfxOpen(false)}
              />
            </div>
          </div>
        )}
      </>
    );
  }

  // Desktop minimal play-only HUD
  return (
    <>
      <div
        dir={fa ? 'rtl' : 'ltr'}
        className="pointer-events-none fixed top-4 inset-x-4 z-30 flex items-center justify-end gap-2"
      >
        {voiceBadge.showCompact && (
          <span
            dir="ltr"
            title={voiceBadge.tooltip}
            className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/14 bg-[#181512]/68 px-3 py-1.5 font-mono text-[10.5px] font-bold shadow-lg backdrop-blur-md ${voiceBadge.textClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${voiceBadge.dotClass}`} />
            {voiceBadge.label}
          </span>
        )}
        {graphics.showFps && fps > 0 && (
          <span
            dir="ltr"
            className={`pointer-events-none rounded-full border border-white/14 bg-[#181512]/68 px-3 py-1.5 font-mono text-[11px] font-bold shadow-lg backdrop-blur-md ${fpsTone}`}
          >
            {fps} FPS
            {effectiveDpr > 0 ? ` · ${effectiveDpr.toFixed(2)}x` : ''}
            {graphics.viewFrustumCulling && culledPct > 0 ? ` · ${culledPct}% culled` : ''}
          </span>
        )}
        <button
          type="button"
          onClick={onCopyInvite}
          title={fa ? 'کپی لینک دعوت آنلاین' : 'Copy invite link'}
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/18 bg-[#181512]/68 px-3.5 py-1.5 text-xs font-medium text-white/95 shadow-lg backdrop-blur-md hover:bg-[#181512]/82 transition cursor-pointer"
        >
          <span className={`h-2 w-2 rounded-full ${statusDot}`} />
          <Users className="h-3.5 w-3.5 text-white/75" />
          <span>{fa ? `${totalOnline} آنلاین` : `${totalOnline} online`}</span>
          <Link2 className="h-3.5 w-3.5 text-white/60" />
        </button>
      </div>

      {gfxOpen && (
        <div
          className="fixed inset-0 z-30"
          onPointerDown={() => setGfxOpen(false)}
        />
      )}

      <div
        dir={fa ? 'rtl' : 'ltr'}
        className="pointer-events-none fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-2.5"
      >
        {gfxOpen && (
          <GraphicsPopoverCard
            locale={locale}
            graphics={graphics}
            fps={fps}
            thirdPerson={thirdPerson}
            sfxEnabled={sfxEnabled}
            onToggleThirdPerson={onToggleThirdPerson}
            onToggleSfx={onToggleSfx}
            onChange={onChangeGraphics}
            onClose={() => setGfxOpen(false)}
          />
        )}
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/16 bg-[#181512]/74 p-1.5 shadow-2xl backdrop-blur-xl">
          <button
            type="button"
            onClick={onToggleMic}
            className={`relative inline-flex h-11 items-center gap-2 rounded-full px-4 text-xs font-semibold transition active:scale-95 cursor-pointer ${
              liveMic
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/30'
                : 'bg-white/10 text-white hover:bg-white/18'
            }`}
          >
            {liveMic && (
              <span
                className="pointer-events-none absolute inset-0 rounded-full border-2 border-emerald-300/65 transition-transform duration-75"
                style={{ transform: `scale(${ringScale})` }}
              />
            )}
            {liveMic ? <Mic className="h-4.5 w-4.5" /> : <MicOff className="h-4.5 w-4.5" />}
            <span>
              {liveMic
                ? fa
                  ? 'میکروفون روشن'
                  : 'Mic On'
                : fa
                  ? 'میکروفون خاموش'
                  : 'Muted'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setGfxOpen((v) => !v)}
            title={fa ? 'تنظیمات گرافیک' : 'Graphics settings'}
            className={`inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition active:scale-95 cursor-pointer ${
              gfxOpen
                ? 'bg-[#d97757] text-white shadow-md'
                : 'bg-white/10 text-white/95 hover:bg-white/18'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>{fa ? 'گرافیک' : 'Graphics'}</span>
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="inline-flex h-11 items-center gap-1.5 rounded-full bg-rose-600/90 px-4 text-xs font-semibold text-white hover:bg-rose-600 transition active:scale-95 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>{fa ? 'خروج' : 'Leave'}</span>
          </button>
        </div>
      </div>
    </>
  );
};

interface MobileTouchHudProps {
  locale: Locale;
  canSit: boolean;
  isSitting: boolean;
  nearDoor: { id: string; isOpen: boolean } | null;
  nearCarId: string | null;
  drivingCar: DrivingCarHudData | null;
  playOnly: boolean;
  onWalkVector: (vx: number, vy: number, sprint: boolean) => void;
  onDriveChange: (patch: Partial<TouchDriveState>) => void;
  onToggleDoor: (doorId: string) => void;
  onSitToggle: () => void;
  onJump: () => void;
  onEnterCar: (carId: string) => void;
  onExitCar: () => void;
  onHornChange?: (on: boolean) => void;
  onCycleCarCamera?: () => void;
  onToggleHeadlights?: () => void;
  onTeleportToTrack?: () => void;
  onStartRaceCountdown?: () => void;
  onReturnToSchool?: () => void;
}

/**
 * Landscape-ready multi-touch virtual joystick + context action buttons (door / sit / drive)
 * and dedicated touch driving cockpit. Always anchored physically left/right (`dir="ltr"`).
 */
export const MobileTouchHud: React.FC<MobileTouchHudProps> = ({
  locale,
  canSit,
  isSitting,
  nearDoor,
  nearCarId,
  drivingCar,
  playOnly,
  onWalkVector,
  onDriveChange,
  onToggleDoor,
  onSitToggle,
  onJump,
  onEnterCar,
  onExitCar,
  onHornChange,
  onCycleCarCamera,
  onToggleHeadlights,
  onTeleportToTrack,
  onStartRaceCountdown,
  onReturnToSchool,
}) => {
  const fa = locale === 'fa';
  const baseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, sprint: false, active: false });
  const maxR = 40;

  // Steering pad pointer tracking (allows smoothly sliding thumb between left & right!)
  const steerRef = useRef<HTMLDivElement | null>(null);
  const steerPointerIdRef = useRef<number | null>(null);
  const [steerUi, setSteerUi] = useState(0);
  const [gasActive, setGasActive] = useState(false);
  const [brakeActive, setBrakeActive] = useState(false);
  const [driftActive, setDriftActive] = useState(false);

  // Reset movement/driving inputs if mode switches or unmounts
  useEffect(() => {
    if (drivingCar) {
      joyPointerIdRef.current = null;
      setKnob({ x: 0, y: 0, sprint: false, active: false });
      onWalkVector(0, 0, false);
    } else {
      steerPointerIdRef.current = null;
      setSteerUi(0);
      setGasActive(false);
      setBrakeActive(false);
      setDriftActive(false);
      onDriveChange({ throttle: 0, brake: 0, steer: 0, handbrake: false });
    }
  }, [Boolean(drivingCar)]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      onWalkVector(0, 0, false);
      onDriveChange({ throttle: 0, brake: 0, steer: 0, handbrake: false });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const updateJoystick = (cx: number, cy: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = cx - (rect.left + rect.width / 2);
    const dy = cy - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    const norm = clamped / maxR;
    const sprint = norm > 0.88;
    setKnob({ x: kx, y: ky, sprint, active: true });
    if (clamped < 6) {
      onWalkVector(0, 0, false);
    } else {
      onWalkVector(kx / maxR, ky / maxR, sprint);
    }
  };

  const resetJoystick = () => {
    joyPointerIdRef.current = null;
    setKnob({ x: 0, y: 0, sprint: false, active: false });
    onWalkVector(0, 0, false);
  };

  const updateSteerFromClient = (cx: number) => {
    const el = steerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rel = ((cx - rect.left) / Math.max(1, rect.width)) * 2 - 1; // -1 left .. +1 right
    const val = Math.abs(rel) < 0.08 ? 0 : Math.max(-1, Math.min(1, rel * 1.15));
    setSteerUi(val);
    onDriveChange({ steer: val });
  };

  const bottomOffset = playOnly
    ? 'max(18px, env(safe-area-inset-bottom))'
    : 'max(76px, calc(env(safe-area-inset-bottom) + 64px))';

  if (drivingCar) {
    const rpmPct = Math.round(Math.max(0.05, Math.min(1, drivingCar.rpmNorm)) * 100);
    const isRedline = drivingCar.rpmNorm >= 0.86;
    const isDrifting = drivingCar.driftIntensity > 0.22;
    const carTitle = getCarDisplayName(drivingCar.carKind, locale);
    return (
      <div dir="ltr" className="pointer-events-none fixed inset-0 z-30 select-none">
        {/* 3-2-1-GO mobile race countdown */}
        {drivingCar.countdownPhase !== 'idle' && (
          <div className="fixed inset-0 flex flex-col items-center justify-center gap-2">
            <div className="flex items-center gap-2 rounded-full border border-white/20 bg-slate-950/88 px-4 py-2 shadow-2xl backdrop-blur-xl">
              {[0, 1, 2, 3, 4].map((idx) => {
                const isGo = drivingCar.countdownPhase === 'go';
                const litRed =
                  (drivingCar.countdownPhase === '3' && idx < 2) ||
                  (drivingCar.countdownPhase === '2' && idx < 4) ||
                  drivingCar.countdownPhase === '1';
                return (
                  <div
                    key={idx}
                    className={`h-4 w-4 rounded-full ${
                      isGo ? 'bg-emerald-400 shadow-[0_0_12px_#34d399]' : litRed ? 'bg-red-500 shadow-[0_0_12px_#ef4444]' : 'bg-slate-700'
                    }`}
                  />
                );
              })}
            </div>
            <div
              className={`text-5xl font-black drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] ${
                drivingCar.countdownPhase === 'go' ? 'text-emerald-400' : 'text-white'
              }`}
            >
              {drivingCar.countdownPhase === 'go' ? 'GO!' : drivingCar.countdownPhase}
            </div>
          </div>
        )}

        {/* Sleek top-center digital cockpit cluster (speed + gear + RPM bar + lap/drift badges) */}
        <div
          className="fixed left-1/2 -translate-x-1/2 flex flex-col items-center gap-1"
          style={{ top: 'max(8px, env(safe-area-inset-top))' }}
        >
          <div className="flex min-w-[186px] flex-col gap-1 rounded-2xl border border-white/18 bg-slate-950/82 px-3.5 py-1.5 text-white shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between gap-2.5">
              <span
                className={`flex h-6 min-w-[24px] items-center justify-center rounded-md border px-1 text-[11px] font-black tabular-nums ${
                  drivingCar.gearLabel === 'R'
                    ? 'border-rose-400/60 bg-rose-500/25 text-rose-200'
                    : isRedline
                      ? 'border-red-400/70 bg-red-500/35 text-red-100'
                      : 'border-amber-300/45 bg-amber-400/20 text-amber-200'
                }`}
              >
                {drivingCar.gearLabel}
              </span>
              <div className="flex items-baseline gap-1">
                <span
                  className={`text-xl font-black leading-none tabular-nums ${
                    isDrifting ? 'text-amber-300' : 'text-white'
                  }`}
                >
                  {drivingCar.speedKmh}
                </span>
                <span className="text-[9px] font-bold uppercase tracking-wider text-white/55">
                  km/h
                </span>
              </div>
              <span dir={fa ? 'rtl' : 'ltr'} className="max-w-[74px] truncate text-[9.5px] font-bold text-white/65">
                {carTitle}
              </span>
            </div>
            {/* Live gradient RPM bar */}
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className={`h-full rounded-full transition-all duration-75 ${
                  isRedline
                    ? 'bg-red-500'
                    : 'bg-gradient-to-r from-sky-400 via-emerald-400 to-amber-400'
                }`}
                style={{ width: `${rpmPct}%` }}
              />
            </div>
            {drivingCar.inPark && (
              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-0.5 text-[9.5px] font-bold">
                <span className="text-emerald-300">
                  {drivingCar.lapActive
                    ? `LAP ${drivingCar.lapNumber} · ${drivingCar.checkpointsHit}/${drivingCar.totalCheckpoints}`
                    : drivingCar.zone === 'skidpad'
                      ? fa
                        ? 'میدان دونات'
                        : 'DRIFT PAD'
                      : fa
                        ? 'پیست'
                        : 'TRACK'}
                </span>
                <span className="font-mono text-white tabular-nums">
                  {drivingCar.lapActive
                    ? formatLapTime(drivingCar.currentLapMs)
                    : drivingCar.bestLapMs !== null
                      ? `🏆 ${formatLapTime(drivingCar.bestLapMs)}`
                      : '00:00.00'}
                </span>
              </div>
            )}
          </div>

          {(isDrifting || drivingCar.driftScore > 15) && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[10.5px] font-black shadow-lg backdrop-blur-md ${
                isDrifting
                  ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white'
                  : 'bg-amber-400/90 text-slate-950'
              }`}
            >
              <span>🔥</span>
              <span>{fa ? 'دریفت' : 'DRIFT'}</span>
              <span className="tabular-nums">+{Math.round(drivingCar.driftScore)}</span>
              {drivingCar.slipAngleDeg >= 10 && (
                <span className="rounded bg-black/25 px-1 text-[9px] tabular-nums">
                  {drivingCar.slipAngleDeg}°
                </span>
              )}
            </div>
          )}
        </div>

        {/* Left thumb: quick camera/track pills + continuous Left / Right steering pad */}
        <div
          style={{
            left: 'max(16px, env(safe-area-inset-left))',
            bottom: bottomOffset,
          }}
          className="pointer-events-auto fixed flex flex-col items-start gap-2 touch-none"
        >
          <div className="flex items-center gap-1.5">
            {onCycleCarCamera && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onCycleCarCamera}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-white/22 bg-slate-950/78 px-2.5 text-[10.5px] font-bold text-white shadow-lg backdrop-blur-md active:scale-95 transition cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5 text-sky-300" />
                <span>{getCamPresetLabel(drivingCar.camPreset, locale)}</span>
              </button>
            )}
            {onToggleHeadlights && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onToggleHeadlights}
                aria-label={fa ? 'چراغ' : 'Lights'}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-full border shadow-lg backdrop-blur-md active:scale-95 transition cursor-pointer ${
                  drivingCar.headlightsOn
                    ? 'border-amber-300/60 bg-amber-400/25 text-amber-200'
                    : 'border-white/22 bg-slate-950/78 text-white/75'
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" />
              </button>
            )}
            {drivingCar.hasTrack && !drivingCar.inPark && onTeleportToTrack && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onTeleportToTrack}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-2.5 text-[10.5px] font-extrabold text-slate-950 shadow-lg active:scale-95 transition cursor-pointer"
              >
                <Flag className="h-3 w-3" />
                <span>{fa ? 'پیست' : 'Track'}</span>
              </button>
            )}
            {drivingCar.hasTrack && drivingCar.inPark && onStartRaceCountdown && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onStartRaceCountdown}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-emerald-500 px-2.5 text-[10.5px] font-extrabold text-slate-950 shadow-lg active:scale-95 transition cursor-pointer"
              >
                <Flag className="h-3 w-3" />
                <span>{fa ? 'استارت' : 'Race'}</span>
              </button>
            )}
            {drivingCar.hasTrack && drivingCar.inPark && onReturnToSchool && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onReturnToSchool}
                aria-label={fa ? 'مدرسه' : 'School'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/22 bg-slate-950/78 text-white/85 shadow-lg backdrop-blur-md active:scale-95 transition cursor-pointer"
              >
                <School className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div
            ref={steerRef}
            onPointerDown={(e) => {
              e.stopPropagation();
              steerPointerIdRef.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              updateSteerFromClient(e.clientX);
            }}
            onPointerMove={(e) => {
              if (steerPointerIdRef.current !== e.pointerId) return;
              e.stopPropagation();
              updateSteerFromClient(e.clientX);
            }}
            onPointerUp={(e) => {
              if (steerPointerIdRef.current !== e.pointerId) return;
              steerPointerIdRef.current = null;
              setSteerUi(0);
              onDriveChange({ steer: 0 });
            }}
            onPointerCancel={() => {
              steerPointerIdRef.current = null;
              setSteerUi(0);
              onDriveChange({ steer: 0 });
            }}
            className="flex h-18 w-42 items-center gap-2 touch-none"
          >
            <div
              className={`flex h-full flex-1 items-center justify-center rounded-2xl border backdrop-blur-md shadow-xl transition ${
                steerUi < -0.15
                  ? 'border-sky-300 bg-sky-500/35 text-white scale-95'
                  : 'border-white/22 bg-slate-950/68 text-white/90'
              }`}
            >
              <ChevronLeft className="h-8 w-8" />
            </div>
            <div
              className={`flex h-full flex-1 items-center justify-center rounded-2xl border backdrop-blur-md shadow-xl transition ${
                steerUi > 0.15
                  ? 'border-sky-300 bg-sky-500/35 text-white scale-95'
                  : 'border-white/22 bg-slate-950/68 text-white/90'
              }`}
            >
              <ChevronRight className="h-8 w-8" />
            </div>
          </div>
        </div>

        {/* Right thumb: Exit car + Drift + Brake + Gas pedals */}
        <div
          style={{
            right: 'max(18px, env(safe-area-inset-right))',
            bottom: bottomOffset,
          }}
          className="pointer-events-auto fixed flex flex-col items-end gap-2.5 touch-none"
        >
          <div className="flex items-center gap-2">
            {onHornChange && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onHornChange(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onHornChange(false);
                }}
                onPointerCancel={() => onHornChange(false)}
                aria-label={fa ? 'بوق' : 'Horn'}
                className="inline-flex h-9 items-center gap-1 rounded-full border border-white/25 bg-[#181512]/76 px-3 text-xs font-bold text-white shadow-lg backdrop-blur-md active:scale-95 active:bg-amber-500/80 transition touch-none cursor-pointer"
              >
                <span>📯</span>
                <span>{fa ? 'بوق' : 'Horn'}</span>
              </button>
            )}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onExitCar}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-[#181512]/76 px-3.5 py-2 text-xs font-bold text-white shadow-lg backdrop-blur-md active:scale-95 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{fa ? 'پیاده شدن' : 'Exit'}</span>
            </button>
          </div>

          <div className="flex items-end gap-2">
            {/* Handbrake / Drift */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDriftActive(true);
                onDriveChange({ handbrake: true });
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                setDriftActive(false);
                onDriveChange({ handbrake: false });
              }}
              onPointerCancel={() => {
                setDriftActive(false);
                onDriveChange({ handbrake: false });
              }}
              className={`flex h-14 w-14 flex-col items-center justify-center rounded-2xl border text-[10px] font-bold backdrop-blur-md shadow-xl transition touch-none ${
                driftActive
                  ? 'border-amber-300 bg-amber-500/85 text-white scale-95'
                  : 'border-amber-300/35 bg-[#181512]/66 text-amber-200'
              }`}
            >
              <span>{fa ? 'دریفت' : 'DRIFT'}</span>
            </button>

            {/* Brake / Reverse */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setBrakeActive(true);
                onDriveChange({ brake: 1 });
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                setBrakeActive(false);
                onDriveChange({ brake: 0 });
              }}
              onPointerCancel={() => {
                setBrakeActive(false);
                onDriveChange({ brake: 0 });
              }}
              className={`flex h-16 w-16 flex-col items-center justify-center rounded-2xl border text-[11px] font-bold backdrop-blur-md shadow-xl transition touch-none ${
                brakeActive
                  ? 'border-rose-300 bg-rose-600/90 text-white scale-95'
                  : 'border-rose-300/35 bg-[#181512]/66 text-rose-200'
              }`}
            >
              <span>{fa ? 'ترمز' : 'BRAKE'}</span>
            </button>

            {/* Gas / Throttle */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setGasActive(true);
                onDriveChange({ throttle: 1 });
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                setGasActive(false);
                onDriveChange({ throttle: 0 });
              }}
              onPointerCancel={() => {
                setGasActive(false);
                onDriveChange({ throttle: 0 });
              }}
              className={`flex h-22 w-16 flex-col items-center justify-center rounded-2xl border text-xs font-extrabold backdrop-blur-md shadow-xl transition touch-none ${
                gasActive
                  ? 'border-emerald-300 bg-emerald-600/90 text-white scale-95'
                  : 'border-emerald-300/40 bg-emerald-950/62 text-emerald-200'
              }`}
            >
              <span>{fa ? 'گاز' : 'GAS'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // On-foot mobile controls: left joystick + right context action buttons (Enter Car / Open-Close Door / Sit-Stand)
  return (
    <div dir="ltr" className="pointer-events-none fixed inset-0 z-30 select-none">
      {/* Left thumb virtual walking joystick */}
      <div
        ref={baseRef}
        onPointerDown={(e) => {
          e.stopPropagation();
          joyPointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateJoystick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (joyPointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          updateJoystick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (joyPointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          resetJoystick();
        }}
        onPointerCancel={resetJoystick}
        style={{
          left: 'max(20px, env(safe-area-inset-left))',
          bottom: bottomOffset,
        }}
        className={`pointer-events-auto fixed flex h-29 w-29 items-center justify-center rounded-full border backdrop-blur-md touch-none transition-opacity ${
          knob.active
            ? 'border-white/45 bg-[#181512]/48 opacity-100'
            : 'border-white/24 bg-[#181512]/34 opacity-80'
        }`}
      >
        <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/16" />
        <div
          className={`h-12 w-12 rounded-full border-2 shadow-xl transition-colors duration-100 ${
            knob.sprint
              ? 'border-amber-200 bg-[#d97757]/92'
              : 'border-white/90 bg-white/80'
          }`}
          style={{
            transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
          }}
        />
      </div>

      {/* Right thumb contextual interaction buttons */}
      <div
        dir={fa ? 'rtl' : 'ltr'}
        style={{
          right: 'max(20px, env(safe-area-inset-right))',
          bottom: bottomOffset,
        }}
        className={`pointer-events-auto fixed flex flex-col items-end gap-2.5 touch-none ${
          nearCarId || nearDoor || canSit || isSitting ? 'hidden' : ''
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onJump();
          }}
          aria-label={fa ? 'پرش' : 'Jump'}
          className="inline-flex h-16 w-16 items-center justify-center rounded-full border border-white/45 bg-[#181512]/58 text-white shadow-xl backdrop-blur-md active:scale-92 active:bg-white/24 transition cursor-pointer"
        >
          <span className="text-2xl leading-none">⤒</span>
        </button>
      </div>

      {(nearCarId || nearDoor || canSit || isSitting) && (
        <div
          dir={fa ? 'rtl' : 'ltr'}
          style={{
            right: 'max(20px, env(safe-area-inset-right))',
            bottom: bottomOffset,
          }}
          className="pointer-events-auto fixed flex flex-col items-end gap-2.5 touch-none"
        >
          {!drivingCar && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onJump();
              }}
              aria-label={fa ? 'پرش' : 'Jump'}
              className="inline-flex h-13 w-13 items-center justify-center rounded-full border border-white/45 bg-[#181512]/58 text-white shadow-xl backdrop-blur-md active:scale-92 active:bg-white/24 transition cursor-pointer"
            >
              <span className="text-xl leading-none">⤒</span>
            </button>
          )}
          {nearCarId && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onEnterCar(nearCarId)}
              className="inline-flex h-13 items-center gap-2 rounded-2xl border border-amber-300/60 bg-amber-600/92 px-4 text-xs font-bold text-white shadow-xl backdrop-blur-md active:scale-94 transition cursor-pointer"
            >
              <Car className="h-5 w-5 shrink-0" />
              <span>{fa ? 'سوار شدن' : 'Drive'}</span>
            </button>
          )}

          {nearDoor && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onToggleDoor(nearDoor.id)}
              className={`inline-flex h-13 items-center gap-2 rounded-2xl border px-4 text-xs font-bold text-white shadow-xl backdrop-blur-md active:scale-94 transition cursor-pointer ${
                nearDoor.isOpen
                  ? 'border-white/30 bg-[#181512]/78'
                  : 'border-emerald-300/55 bg-emerald-600/90'
              }`}
            >
              {nearDoor.isOpen ? (
                <DoorClosed className="h-5 w-5 shrink-0" />
              ) : (
                <DoorOpen className="h-5 w-5 shrink-0" />
              )}
              <span>
                {nearDoor.isOpen
                  ? fa
                    ? 'بستن در'
                    : 'Close door'
                  : fa
                    ? 'باز کردن در'
                    : 'Open door'}
              </span>
            </button>
          )}

          {(canSit || isSitting) && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onSitToggle}
              className={`inline-flex h-13 items-center gap-2 rounded-2xl border px-4 text-xs font-bold text-white shadow-xl backdrop-blur-md active:scale-94 transition cursor-pointer ${
                isSitting
                  ? 'border-sky-300/55 bg-sky-600/90'
                  : 'border-white/30 bg-[#181512]/78'
              }`}
            >
              <Armchair className="h-5 w-5 shrink-0" />
              <span>
                {isSitting
                  ? fa
                    ? 'بلند شدن'
                    : 'Stand up'
                  : fa
                    ? 'نشستن'
                    : 'Sit'}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
