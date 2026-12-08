import React, { useEffect, useState } from 'react';
import { Building2, Globe, GraduationCap, Hammer, Keyboard, Radio, Trees, X } from 'lucide-react';
import type { MapId } from '../../shared/protocol';
import { MAP_LIST } from '../maps';
import { PX_PER_METER } from '../engine/geometry';
import {
  detectRecommendedDeviceQuality,
  type IndoorLightingMode,
} from '../engine/indoorLighting';
import type { VoiceTransportInfo } from '../engine/webrtc';
import { toFaDigits, type Locale, type Translations } from '../i18n/translations';

export function formatVoiceTransportBadge(
  info: VoiceTransportInfo | undefined,
  locale: Locale,
): { label: string; tooltip: string; dotClass: string; textClass: string; showCompact: boolean } {
  const fa = locale === 'fa';
  if (!info) {
    return {
      label: 'UDP',
      tooltip: fa ? 'آماده اتصال صوتی' : 'Voice ready',
      dotClass: 'bg-white/45',
      textClass: 'text-white/75',
      showCompact: false,
    };
  }
  const rttPart = info.rttMs !== null ? ` · ${info.rttMs}ms` : '';
  if (info.mode === 'livekit') {
    return {
      label: `SFU HD${rttPart}`,
      tooltip: fa
        ? `LiveKit SFU فعال (Opus 48kHz + RED/DTX · ${info.connectedPeers} نفر هم‌محدوده${rttPart})`
        : `LiveKit SFU active (Opus 48kHz + RED/DTX · ${info.connectedPeers} nearby${rttPart})`,
      dotClass: 'bg-emerald-400',
      textClass: 'text-emerald-300',
      showCompact: true,
    };
  }
  if (info.mode === 'turn') {
    return {
      label: `TURN HD${rttPart}`,
      tooltip: fa
        ? `اتصال WebRTC با TURN (Opus 48kHz + FEC/DTX · ${info.connectedPeers} نفر${rttPart})`
        : `WebRTC TURN relay (Opus 48kHz + FEC/DTX · ${info.connectedPeers} peer${rttPart})`,
      dotClass: 'bg-emerald-400',
      textClass: 'text-emerald-300',
      showCompact: true,
    };
  }
  if (info.mode === 'p2p') {
    return {
      label: `UDP HD${rttPart}`,
      tooltip: fa
        ? `اتصال مستقیم P2P UDP (Opus 48kHz + FEC/DTX · ${info.connectedPeers} نفر${rttPart})`
        : `Direct P2P UDP (Opus 48kHz + FEC/DTX · ${info.connectedPeers} peer${rttPart})`,
      dotClass: 'bg-emerald-400',
      textClass: 'text-emerald-300',
      showCompact: true,
    };
  }
  if (info.mode === 'relay') {
    return {
      label: 'Relay 16k',
      tooltip: fa
        ? `حالت پشتیبان باینری 16kHz (AudioWorklet · ${info.relayPeers} نفر). برای کیفیت Google Meet متغیرهای LIVEKIT یا TURN را روی سرور ست کنید.`
        : `Binary 16kHz WS fallback (AudioWorklet · ${info.relayPeers} peer). Configure LIVEKIT or TURN env vars for Meet-grade audio.`,
      dotClass: 'bg-amber-400',
      textClass: 'text-amber-300',
      showCompact: true,
    };
  }
  if (info.hasLiveKit) {
    return {
      label: 'SFU',
      tooltip: fa
        ? 'سرور LiveKit SFU آماده است (Opus 48kHz + RED/DTX)'
        : 'LiveKit SFU ready (Opus 48kHz + RED/DTX)',
      dotClass: 'bg-emerald-400/85',
      textClass: 'text-emerald-200/90',
      showCompact: true,
    };
  }
  if (info.hasTurn) {
    return {
      label: 'TURN',
      tooltip: fa
        ? 'سرور TURN آماده است (Opus 48kHz + FEC/DTX)'
        : 'TURN server ready (Opus 48kHz + FEC/DTX)',
      dotClass: 'bg-emerald-400/85',
      textClass: 'text-emerald-200/90',
      showCompact: false,
    };
  }
  return {
    label: 'P2P',
    tooltip: fa
      ? 'حالت P2P UDP (Opus 48kHz + FEC/DTX) + پشتیبان باینری 16kHz (بدون LiveKit/TURN)'
      : 'P2P UDP (Opus 48kHz + FEC/DTX) + 16kHz binary fallback (no LiveKit/TURN)',
    dotClass: 'bg-sky-300/80',
    textClass: 'text-white/75',
    showCompact: false,
  };
}

export type GraphicsQuality = 'eco' | 'balanced' | 'high';

export type ResolutionScale = 0.7 | 0.85 | 1 | 1.25 | 1.5;

export type FpsCapOption = 0 | 30 | 60;

export interface GraphicsOptions {
  graphicsQuality: GraphicsQuality;
  shadowsEnabled: boolean;
  resolutionScale: ResolutionScale;
  showFps: boolean;
  adaptiveDpr: boolean;
  fpsCap: FpsCapOption;
  indoorLightingMode: IndoorLightingMode;
  frameGeneration: boolean;
  /** True view-only lazy streaming & behind-camera frustum occlusion culling (default: true). */
  viewFrustumCulling: boolean;
}

const GRAPHICS_STORAGE_KEY = 'openfloor:graphics_v1';

export function getPresetGraphics(
  quality: GraphicsQuality,
): Pick<GraphicsOptions, 'graphicsQuality' | 'shadowsEnabled' | 'resolutionScale'> {
  if (quality === 'eco') {
    return { graphicsQuality: 'eco', shadowsEnabled: false, resolutionScale: 0.85 };
  }
  if (quality === 'high') {
    return { graphicsQuality: 'high', shadowsEnabled: true, resolutionScale: 1.5 };
  }
  return { graphicsQuality: 'balanced', shadowsEnabled: true, resolutionScale: 1 };
}

export function loadSavedGraphics(): GraphicsOptions {
  const auto = detectRecommendedDeviceQuality();
  const autoPreset = getPresetGraphics(auto.quality);
  const fallback: GraphicsOptions = {
    ...autoPreset,
    showFps: false,
    adaptiveDpr: true,
    fpsCap: auto.recommendedFpsCap,
    indoorLightingMode: 'dim',
    frameGeneration: false,
    viewFrustumCulling: true,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<GraphicsOptions>;
    const q: GraphicsQuality =
      p.graphicsQuality === 'eco' || p.graphicsQuality === 'high' || p.graphicsQuality === 'balanced'
        ? p.graphicsQuality
        : auto.quality;
    const preset = getPresetGraphics(q);
    const validRes = [0.7, 0.85, 1, 1.25, 1.5] as const;
    const res = validRes.includes(p.resolutionScale as ResolutionScale)
      ? (p.resolutionScale as ResolutionScale)
      : preset.resolutionScale;
    const fpsCap: FpsCapOption = p.fpsCap === 30 || p.fpsCap === 60 || p.fpsCap === 0 ? p.fpsCap : auto.recommendedFpsCap;
    const indoorLightingMode: IndoorLightingMode =
      p.indoorLightingMode === 'dim' ||
      p.indoorLightingMode === 'moody' ||
      p.indoorLightingMode === 'bright'
        ? p.indoorLightingMode
        : 'dim';
    return {
      graphicsQuality: q,
      shadowsEnabled: typeof p.shadowsEnabled === 'boolean' ? p.shadowsEnabled : preset.shadowsEnabled,
      resolutionScale: res,
      showFps: Boolean(p.showFps),
      adaptiveDpr: typeof p.adaptiveDpr === 'boolean' ? p.adaptiveDpr : true,
      fpsCap,
      indoorLightingMode,
      frameGeneration: Boolean(p.frameGeneration),
      viewFrustumCulling:
        typeof p.viewFrustumCulling === 'boolean' ? p.viewFrustumCulling : true,
    };
  } catch {
    return fallback;
  }
}

export function saveGraphicsOptions(opts: GraphicsOptions): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(opts));
  } catch {
    // ignore storage errors
  }
}

export function computeEffectiveDpr(
  rawDpr: number,
  quality: GraphicsQuality,
  resolutionScale?: number,
): number {
  const safeRaw = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
  if (typeof resolutionScale === 'number' && Number.isFinite(resolutionScale)) {
    const clampedScale = Math.max(0.55, Math.min(2, resolutionScale));
    const maxCap = quality === 'high' ? Math.min(safeRaw, 2) : Math.min(safeRaw, 1.5);
    return Number(Math.max(0.6, Math.min(2, clampedScale <= 1 ? clampedScale : Math.min(maxCap, clampedScale))).toFixed(2));
  }
  return quality === 'eco' ? 1 : quality === 'high' ? Math.min(safeRaw, 2) : Math.min(safeRaw, 1.5);
}

export interface SpaceSettings extends GraphicsOptions {
  masterVolume: number;
  sfxVolume: number;
  hearingRadius: number;
  headTracked: boolean;
  wallOcclusion: boolean;
  showHearingRing: boolean;
  showAcousticRays: boolean;
  showMiniMap: boolean;
  selectedMicId: string;
}

interface SettingsModalProps {
  locale: Locale;
  t: Translations;
  open: boolean;
  settings: SpaceSettings;
  currentMapId: MapId;
  hasTurn: boolean;
  voiceTransport?: VoiceTransportInfo;
  thirdPerson?: boolean;
  onToggleThirdPerson?: () => void;
  onChange: (patch: Partial<SpaceSettings>) => void;
  onSelectMic: (deviceId: string) => void;
  onSwitchMap: (mapId: MapId) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  locale,
  t,
  open,
  settings,
  currentMapId,
  hasTurn,
  voiceTransport,
  thirdPerson,
  onToggleThirdPerson,
  onChange,
  onSelectMic,
  onSwitchMap,
  onClose,
}) => {
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    if (!open || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => setMics(list.filter((d) => d.kind === 'audioinput')))
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const meters = Math.round((settings.hearingRadius / PX_PER_METER) * 10) / 10;
  const volPct = Math.round(settings.masterVolume * 100);

  return (
    <div
      dir={t.dir}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#1c1917]/35 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[86vh] glass-strong rounded-3xl flex flex-col overflow-hidden animate-toast-in"
      >
        <div className="px-5 py-4 border-b border-[#1c1917]/10 flex items-center justify-between">
          <h2 className="text-base font-bold text-[#1c1917]">{t.settings.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-[#1c1917]/8 flex items-center justify-center text-[#5c554c] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto soft-scroll p-5 flex flex-col gap-5">
          {/* Audio section */}
          <section className="flex flex-col gap-3">
            <h3 className="text-xs font-bold text-[#6b655d] flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-[#d97757]" />
              <span>{t.settings.audioSection}</span>
            </h3>

            {mics.length > 0 && (
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-[#3a342e]">{t.settings.micDevice}</label>
                <select
                  value={settings.selectedMicId}
                  onChange={(e) => onSelectMic(e.target.value)}
                  className="rounded-xl bg-white border border-[#1c1917]/14 px-3 py-2 text-xs text-[#1c1917] focus:outline-none focus:border-[#d97757]"
                >
                  <option value="">{t.settings.defaultDevice}</option>
                  {mics.map((m, idx) => (
                    <option key={m.deviceId || idx} value={m.deviceId}>
                      {m.label || `Microphone ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs font-medium text-[#3a342e]">
                <span>{t.settings.speakerVolume}</span>
                <span className="font-semibold text-[#1c1917]">
                  {locale === 'fa' ? `${toFaDigits(volPct)}٪` : `${volPct}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.4}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => onChange({ masterVolume: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs font-medium text-[#3a342e]">
                <span>{locale === 'fa' ? 'صدای بازی (رانندگی، قدم، درها)' : 'Game SFX (driving, footsteps, doors)'}</span>
                <span className="font-semibold text-[#1c1917]">
                  {locale === 'fa'
                    ? `${toFaDigits(Math.round((settings.sfxVolume ?? 0.48) * 100))}٪`
                    : `${Math.round((settings.sfxVolume ?? 0.48) * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume ?? 0.48}
                onChange={(e) => onChange({ sfxVolume: Number(e.target.value) })}
                className="studio-slider w-full"
              />
              <span className="text-[10.5px] text-[#7a7268]">
                {locale === 'fa'
                  ? 'ملایم طراحی شده و هنگام صحبت بازیکنان به‌صورت خودکار کمتر می‌شود.'
                  : 'Kept soft and auto-ducks whenever someone speaks.'}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-xs font-medium text-[#3a342e]">
                <span>{t.settings.hearingRadius}</span>
                <span className="font-semibold text-[#1c1917]">
                  {locale === 'fa' ? `${toFaDigits(meters)} متر` : `${meters}m`}
                </span>
              </div>
              <input
                type="range"
                min={440}
                max={2200}
                step={44}
                value={settings.hearingRadius}
                onChange={(e) => onChange({ hearingRadius: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            <ToggleRow
              label={t.settings.wallOcclusion}
              desc={t.settings.wallOcclusionDesc}
              checked={settings.wallOcclusion}
              onChange={(v) => onChange({ wallOcclusion: v })}
            />
            <ToggleRow
              label={t.settings.headTracking}
              desc={t.settings.headTrackingDesc}
              checked={settings.headTracked}
              onChange={(v) => onChange({ headTracked: v })}
            />
          </section>

          <hr className="border-[#1c1917]/8" />

          {/* Visual overlays */}
          <section className="flex flex-col gap-3">
            <h3 className="text-xs font-bold text-[#6b655d]">{t.settings.visualSection}</h3>
            {onToggleThirdPerson && (
              <ToggleRow
                label={locale === 'fa' ? 'دوربین سوم‌شخص' : 'Third-person camera'}
                desc={
                  locale === 'fa'
                    ? 'نمایش از پشت کاراکتر (زیر سقف و کنار دیوارها خودکار نزدیک می‌شود)'
                    : 'View behind your avatar (stays inside walls & beneath ceilings)'
                }
                checked={Boolean(thirdPerson)}
                onChange={() => onToggleThirdPerson()}
              />
            )}
            <ToggleRow
              label={t.settings.showHearingRing}
              checked={settings.showHearingRing}
              onChange={(v) => onChange({ showHearingRing: v })}
            />
            <ToggleRow
              label={t.settings.showAcousticRays}
              desc={t.settings.showAcousticRaysDesc}
              checked={settings.showAcousticRays}
              onChange={(v) => onChange({ showAcousticRays: v })}
            />
            <ToggleRow
              label={t.settings.showMiniMap}
              checked={settings.showMiniMap}
              onChange={(v) => onChange({ showMiniMap: v })}
            />
            <div className="pt-1.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1c1917]">
                  {locale === 'fa' ? 'کیفیت گرافیک سه‌بعدی (FPS)' : '3D Graphics Quality (FPS)'}
                </span>
                <span className="text-[10.5px] text-[#7a7268]">
                  {settings.graphicsQuality === 'eco'
                    ? locale === 'fa'
                      ? 'حداکثر سرعت (بدون سایه)'
                      : 'Max FPS (no shadows)'
                    : settings.graphicsQuality === 'high'
                      ? locale === 'fa'
                        ? 'جزئیات و سایه بالا'
                        : 'Sharp shadows & DPR'
                      : locale === 'fa'
                        ? 'پیشنهادی (روان + سایه)'
                        : 'Recommended (smooth)'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'eco', fa: '⚡ سبک', en: '⚡ Fast' },
                    { id: 'balanced', fa: '✨ متعادل', en: '✨ Balanced' },
                    { id: 'high', fa: '💎 بالا', en: '💎 High' },
                  ] as const
                ).map((q) => {
                  const active = settings.graphicsQuality === q.id;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onChange(getPresetGraphics(q.id))}
                      className={`rounded-xl px-2.5 py-2 text-[11px] font-semibold border transition cursor-pointer ${
                        active
                          ? 'bg-[#1c1917] text-[#fffcf7] border-[#1c1917]'
                          : 'bg-white/80 text-[#1c1917] border-[#1c1917]/10 hover:bg-white'
                      }`}
                    >
                      {locale === 'fa' ? q.fa : q.en}
                    </button>
                  );
                })}
              </div>
              <div className="pt-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#57514a]">
                  {locale === 'fa' ? 'وضوح تصویر' : 'Resolution'}
                </span>
                <div dir="ltr" className="flex items-center gap-1">
                  {([0.7, 0.85, 1, 1.25, 1.5] as const).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => onChange({ resolutionScale: sc })}
                      className={`rounded-lg px-2 py-1 text-[10px] font-bold border transition cursor-pointer ${
                        settings.resolutionScale === sc
                          ? 'bg-[#1c1917] text-white border-[#1c1917]'
                          : 'bg-white/75 text-[#3a342e] border-[#1c1917]/10 hover:bg-white'
                      }`}
                    >
                      {sc === 1.5 ? 'HD' : `${Math.round(sc * 100)}%`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pt-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#57514a]">
                  {locale === 'fa' ? 'نور راهرو و کلاس‌ها' : 'Indoor lighting'}
                </span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'moody', fa: 'تاریک‌تر', en: 'Moody' },
                      { id: 'dim', fa: 'کم‌نور طبیعی', en: 'Dim' },
                      { id: 'bright', fa: 'روشن', en: 'Bright' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChange({ indoorLightingMode: m.id })}
                      className={`rounded-lg px-2 py-1 text-[10px] font-bold border transition cursor-pointer ${
                        settings.indoorLightingMode === m.id
                          ? 'bg-[#1c1917] text-white border-[#1c1917]'
                          : 'bg-white/75 text-[#3a342e] border-[#1c1917]/10 hover:bg-white'
                      }`}
                    >
                      {locale === 'fa' ? m.fa : m.en}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pt-0.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#57514a]">
                  {locale === 'fa' ? 'سقف FPS (باتری/دما)' : 'FPS cap'}
                </span>
                <div dir="ltr" className="flex items-center gap-1">
                  {(
                    [
                      { v: 0, label: locale === 'fa' ? 'آزاد' : 'Max' },
                      { v: 60, label: '60' },
                      { v: 30, label: '30' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => onChange({ fpsCap: opt.v })}
                      className={`rounded-lg px-2 py-1 text-[10px] font-bold border transition cursor-pointer ${
                        settings.fpsCap === opt.v
                          ? 'bg-[#1c1917] text-white border-[#1c1917]'
                          : 'bg-white/75 text-[#3a342e] border-[#1c1917]/10 hover:bg-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <ToggleRow
                label={
                  locale === 'fa'
                    ? 'تنظیم خودکار وضوح برای حفظ FPS'
                    : 'Auto adaptive resolution (FPS guard)'
                }
                checked={settings.adaptiveDpr}
                onChange={(v) => onChange({ adaptiveDpr: v })}
              />
              <ToggleRow
                label={
                  locale === 'fa'
                    ? 'لود هوشمند فقط محدوده دید (مخفی‌سازی پشت سر)'
                    : 'Smart view-only loading (hide behind camera)'
                }
                checked={settings.viewFrustumCulling}
                onChange={(v) => onChange({ viewFrustumCulling: v })}
              />
              <ToggleRow
                label={
                  locale === 'fa'
                    ? 'فریم جنریشن ۲× (Timewarp آزمایشی — بدون تأخیر)'
                    : 'Frame Generation 2× (Beta Timewarp)'
                }
                checked={settings.frameGeneration}
                onChange={(v) => onChange({ frameGeneration: v })}
              />
              <ToggleRow
                label={locale === 'fa' ? 'سایه‌های زنده خورشید' : 'Live sun shadows'}
                checked={settings.shadowsEnabled}
                onChange={(v) => onChange({ shadowsEnabled: v })}
              />
              <ToggleRow
                label={locale === 'fa' ? 'نمایش شمارنده FPS' : 'Show FPS counter'}
                checked={settings.showFps}
                onChange={(v) => onChange({ showFps: v })}
              />
            </div>
          </section>

          <hr className="border-[#1c1917]/8" />

          {/* Map switcher */}
          <section className="flex flex-col gap-2.5">
            <div>
              <h3 className="text-xs font-bold text-[#6b655d]">{t.settings.spaceSection}</h3>
              <p className="text-[11px] text-[#7a7268] mt-0.5">{t.settings.switchMapDesc}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MAP_LIST.map((m) => {
                const active = m.id === currentMapId;
                const Icon =
                  m.id === 'classroom'
                    ? GraduationCap
                    : m.id === 'studio'
                      ? Building2
                      : m.id === 'garden'
                        ? Trees
                        : Hammer;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSwitchMap(m.id)}
                    className={`rounded-2xl p-3 border text-start flex items-center gap-2.5 transition cursor-pointer ${
                      active
                        ? 'bg-[#1c1917] text-[#fffcf7] border-[#1c1917]'
                        : 'bg-white/80 text-[#1c1917] border-[#1c1917]/10 hover:bg-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#d97757]' : 'text-[#6b655d]'}`} />
                    <span className="text-xs font-semibold truncate">{t.maps[m.id].name}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-[#1c1917]/8" />

          {/* Shortcuts */}
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-bold text-[#6b655d] flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5" />
              <span>{t.settings.shortcutsTitle}</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
              <ShortcutRow k="WASD / ↑↓←→" label={t.settings.shortcutMove} />
              <ShortcutRow k="M" label={t.settings.shortcutMic} />
              <ShortcutRow k="Space" label={t.settings.shortcutJump} />
              <ShortcutRow k="Y" label={t.settings.shortcutPtt} />
              <ShortcutRow k="V" label={t.settings.shortcutCam} />
              <ShortcutRow k="H" label={t.settings.shortcutHand} />
              <ShortcutRow k="E" label={t.settings.shortcutSit} />
              <ShortcutRow k="1 – 6" label={t.settings.shortcutReact} />
              <ShortcutRow k="Click" label={t.settings.shortcutClick} />
            </div>
          </section>

          {/* Network info (3-tier voice transport) */}
          <div className="rounded-2xl bg-[#f3ede2] border border-[#1c1917]/8 p-3 flex items-start gap-2.5 text-[11px] text-[#524b43]">
            <Globe
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                voiceTransport?.hasLiveKit || voiceTransport?.mode === 'livekit' || hasTurn
                  ? 'text-[#2e8b7a]'
                  : voiceTransport?.mode === 'relay'
                    ? 'text-[#c48b3f]'
                    : 'text-[#4a7c59]'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#1c1917]">{t.settings.networkTitle}</span>
                {voiceTransport && (
                  <span
                    dir="ltr"
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      voiceTransport.mode === 'relay'
                        ? 'bg-amber-500/15 text-amber-800'
                        : voiceTransport.mode === 'livekit' || voiceTransport.hasLiveKit
                          ? 'bg-emerald-600/15 text-emerald-800'
                          : 'bg-[#1c1917]/8 text-[#1c1917]'
                    }`}
                  >
                    {formatVoiceTransportBadge(voiceTransport, locale).label}
                  </span>
                )}
              </div>
              <div className="mt-0.5 leading-snug">
                {voiceTransport?.hasLiveKit
                  ? locale === 'fa'
                    ? 'لایه ۱ (LiveKit SFU) فعال — تک‌آپلود با Opus 48kHz + RED/DTX و صدای فضایی ۳بعدی.'
                    : 'Layer 1 (LiveKit SFU) active — single-upload Opus 48kHz + RED/DTX with 3D spatial audio.'
                  : hasTurn
                    ? `${t.settings.turnReady} · Opus 48kHz FEC/DTX`
                    : `${t.settings.stunOnly} · ${
                        locale === 'fa'
                          ? 'پشتیبان باینری 16kHz روی AudioWorklet (برای کیفیت Meet، متغیرهای LIVEKIT را ست کنید).'
                          : '16kHz binary AudioWorklet fallback (set LIVEKIT env vars for Meet-grade group audio).'
                      }`}
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#1c1917]/10 flex justify-end bg-[#faf6f0]/70">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#1c1917] hover:bg-[#2f2a27] text-[#fffcf7] text-xs font-semibold transition cursor-pointer"
          >
            {t.settings.close}
          </button>
        </div>
      </div>
    </div>
  );
};

const ToggleRow: React.FC<{
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ label, desc, checked, onChange }) => (
  <label className="flex items-start justify-between gap-3 cursor-pointer">
    <div className="min-w-0">
      <div className="text-xs font-medium text-[#1c1917]">{label}</div>
      {desc && <div className="text-[10.5px] text-[#6b655d] mt-0.5 leading-snug">{desc}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-10 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
        checked ? 'bg-[#d97757]' : 'bg-[#1c1917]/18'
      }`}
    >
      <span
        className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  </label>
);

const ShortcutRow: React.FC<{ k: string; label: string }> = ({ k, label }) => (
  <div className="flex items-center justify-between gap-2 rounded-xl bg-white/75 border border-[#1c1917]/8 px-2.5 py-1.5">
    <span className="text-[#4a443c] truncate">{label}</span>
    <kbd
      dir="ltr"
      className="px-1.5 py-0.5 rounded-md bg-[#efe9de] text-[#1c1917] font-mono text-[10px] font-semibold shrink-0"
    >
      {k}
    </kbd>
  </div>
);
