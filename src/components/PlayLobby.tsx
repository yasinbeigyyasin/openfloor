import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Mic,
  MicOff,
  Smartphone,
  Users,
} from 'lucide-react';
import { AVATAR_COLORS, type CustomMapPatch } from '../../shared/protocol';
import { parseMapFile } from '../maps';
import type { Locale, Translations } from '../i18n/translations';
import type { JoinConfig } from './Lobby';
import { detectTouchMobile, tryLockLandscape } from './MobilePlayControls';

export interface PlayLobbyProps {
  locale: Locale;
  t: Translations;
  roomId: string;
  mapTitle: string;
  mapUrl: string;
  onJoin: (cfg: JoinConfig) => void;
}

export const PlayLobby: React.FC<PlayLobbyProps> = ({
  locale,
  t,
  roomId,
  mapTitle,
  mapUrl,
  onJoin,
}) => {
  const fa = locale === 'fa';
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('openfloor:name') || '';
    } catch {
      return '';
    }
  });
  const [color, setColor] = useState<string>(() => {
    try {
      return localStorage.getItem('openfloor:color') || AVATAR_COLORS[0];
    } catch {
      return AVATAR_COLORS[0];
    }
  });
  const [micOn, setMicOn] = useState(false);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [mapPatch, setMapPatch] = useState<CustomMapPatch | null>(null);
  const [resolvedTitle, setResolvedTitle] = useState(mapTitle);
  const [loadingMap, setLoadingMap] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setResolvedTitle(mapTitle);
  }, [mapTitle]);

  // Preload the locked custom school map automatically
  useEffect(() => {
    let active = true;
    setLoadingMap(true);
    setMapError(null);

    const load = async () => {
      const candidates = Array.from(
        new Set([
          mapUrl,
          `${import.meta.env.BASE_URL}online-map.openfloor.json`,
          '/online-map.openfloor.json',
        ]),
      ).filter(Boolean);

      for (const url of candidates) {
        try {
          const res = await fetch(url, { cache: 'no-cache' });
          if (!res.ok) continue;
          const text = await res.text();
          const parsed = parseMapFile(text);
          if (!parsed) continue;
          if (!active) return;
          setMapPatch(parsed.patch);
          if (parsed.title) setResolvedTitle(parsed.title);
          setLoadingMap(false);
          return;
        } catch {
          // try next url
        }
      }
      if (!active) return;
      setMapError(
        fa ? 'فایل نقشه پیدا نشد — اتصال اینترنت را بررسی کنید.' : 'Could not load map file.',
      );
      setLoadingMap(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [mapUrl, fa]);

  // Fetch live player count quietly
  useEffect(() => {
    if (import.meta.env.VITE_STATIC_PAGES === 'true') return;
    const controller = new AbortController();
    fetch(`/api/rooms/${encodeURIComponent(roomId)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.count === 'number') {
          setOnlineCount(data.count);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [roomId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || loadingMap || !mapPatch) return;
    const cleanName = name.trim() || (fa ? 'بازیکن' : 'Player');

    try {
      localStorage.setItem('openfloor:name', cleanName);
      localStorage.setItem('openfloor:color', color);
    } catch {
      // ignore
    }

    setSubmitting(true);
    let previewStream: MediaStream | null = null;
    if (micOn) {
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setMapError(
          fa
            ? '🔒 برای میکروفون باید با لینک HTTPS وارد شوی — بدون میکروفون وارد می‌شوی.'
            : '🔒 HTTPS is required for microphone access.',
        );
      } else if (navigator.mediaDevices?.getUserMedia) {
        try {
          previewStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              sampleRate: { ideal: 48000 },
              sampleSize: { ideal: 16 },
              channelCount: 1,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
        } catch {
          try {
            previewStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          } catch {
            previewStream = null;
          }
        }
      }
    }

    // Request fullscreen + landscape lock AFTER any mic permission prompt so browsers don't auto-dismiss it!
    if (detectTouchMobile()) {
      tryLockLandscape();
    }

    onJoin({
      name: cleanName,
      roomId,
      mapId: mapPatch.baseMapId,
      color,
      emoji: '',
      micOn: Boolean(previewStream),
      camOn: false,
      demoEnabled: false,
      previewStream,
      initialCustomPatch: mapPatch,
      initialMapTitle: resolvedTitle,
      playOnly: true,
    });
  };

  const initialChar = Array.from(name.trim() || (fa ? 'ب' : 'P'))[0]?.toUpperCase() || '?';
  const JoinArrow = fa ? ArrowLeft : ArrowRight;

  return (
    <div
      dir={t.dir}
      className="relative flex h-full w-full items-center justify-center overflow-y-auto bg-[#ebe4d8] px-4 py-6"
      style={{
        paddingTop: 'max(20px, env(safe-area-inset-top))',
        paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
      }}
    >
      {/* Subtle warm radial background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 18%, rgba(217, 119, 87, 0.16), transparent 46%), radial-gradient(circle at 80% 82%, rgba(74, 124, 89, 0.14), transparent 48%)',
        }}
      />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="relative z-10 w-full max-w-sm rounded-3xl border border-[#1c1917]/10 bg-[#fffdf9]/94 p-6 shadow-2xl shadow-[#1c1917]/10 backdrop-blur-xl"
      >
        {/* Avatar preview + title */}
        <div className="flex flex-col items-center text-center">
          <div
            className="flex h-16 w-16 items-center justify-center rounded-full text-2xl font-extrabold text-white shadow-lg ring-4 ring-white transition-colors"
            style={{ backgroundColor: color }}
          >
            {initialChar}
          </div>
          <h1 className="mt-3 text-lg font-extrabold tracking-tight text-[#1c1917]">
            {resolvedTitle || (fa ? 'مدرسه سفارشی من' : 'My School World')}
          </h1>
          {onlineCount !== null && (
            <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <Users className="h-3 w-3" />
              <span>
                {onlineCount === 0
                  ? fa
                    ? 'آنلاین — آماده ورود'
                    : 'Online — Ready'
                  : fa
                    ? `${onlineCount} نفر داخل بازی`
                    : `${onlineCount} playing now`}
              </span>
            </div>
          )}
        </div>

        {/* Name input */}
        <div className="mt-5">
          <label
            htmlFor="play-name-input"
            className="mb-1.5 block text-xs font-semibold text-[#57514a]"
          >
            {fa ? 'اسمت رو بنویس' : 'Your name'}
          </label>
          <input
            id="play-name-input"
            type="text"
            maxLength={28}
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={fa ? 'مثلاً یاسین...' : 'e.g. Alex...'}
            className="w-full rounded-2xl border border-[#1c1917]/14 bg-white px-4 py-3 text-sm font-medium text-[#1c1917] placeholder:text-[#a0988d] focus:border-[#d97757] focus:outline-none focus:ring-3 focus:ring-[#d97757]/18 transition"
          />
        </div>

        {/* Minimal color picker */}
        <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
          {AVATAR_COLORS.slice(0, 8).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={c}
              className={`h-7 w-7 rounded-full transition cursor-pointer ${
                color === c
                  ? 'scale-112 ring-2 ring-[#1c1917] ring-offset-2 ring-offset-[#fffdf9]'
                  : 'opacity-80 hover:opacity-100'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        {/* Simple mic pre-toggle */}
        <button
          type="button"
          onClick={() => setMicOn((v) => !v)}
          className={`mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border py-2.5 text-xs font-semibold transition cursor-pointer ${
            micOn
              ? 'border-emerald-500/40 bg-emerald-50 text-emerald-800'
              : 'border-[#1c1917]/12 bg-[#f6f1e9] text-[#57514a]'
          }`}
        >
          {micOn ? <Mic className="h-4 w-4 text-emerald-600" /> : <MicOff className="h-4 w-4" />}
          <span>
            {micOn
              ? fa
                ? 'ورود با میکروفون روشن'
                : 'Join with mic on'
              : fa
                ? 'ورود با میکروفون خاموش'
                : 'Join muted'}
          </span>
        </button>

        {mapError && (
          <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-center text-xs font-medium text-rose-700">
            {mapError}
          </p>
        )}

        {/* Primary Enter button */}
        <button
          type="submit"
          disabled={loadingMap || submitting || !mapPatch}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1c1917] py-3.5 text-sm font-bold text-white shadow-lg shadow-[#1c1917]/18 hover:bg-[#2c2724] active:scale-[0.98] disabled:opacity-55 transition cursor-pointer"
        >
          {loadingMap || submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{fa ? 'در حال آماده‌سازی...' : 'Loading world...'}</span>
            </>
          ) : (
            <>
              <span>{fa ? 'ورود به بازی' : 'Enter World'}</span>
              <JoinArrow className="h-4 w-4" />
            </>
          )}
        </button>

        <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-[#7c746a]">
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
          <span>
            {fa
              ? 'در موبایل پس از ورود، گوشی را افقی بگیرید'
              : 'On mobile, hold your phone sideways after entering'}
          </span>
        </p>
      </form>
    </div>
  );
};
