import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Dices,
  Headphones,
  Languages,
  Lock,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Trees,
  Building2,
  GraduationCap,
  Hammer,
  FolderOpen,
  Upload,
  Users,
  Volume2,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import {
  AVATAR_COLORS,
  AVATAR_EMOJIS,
  type CustomMapPatch,
  type MapId,
} from '../../shared/protocol';
import {
  listSavedWorlds,
  MAP_LIST,
  parseMapFile,
  type SavedLocalWorld,
  type ScratchMapOptions,
} from '../maps';
import type { Locale, Translations } from '../i18n/translations';
import { ScratchMapModal } from './ScratchMapModal';

export interface JoinConfig {
  name: string;
  roomId: string;
  mapId: MapId;
  color: string;
  emoji: string;
  micOn: boolean;
  camOn: boolean;
  demoEnabled: boolean;
  previewStream: MediaStream | null;
  startInBuildMode?: boolean;
  initialScratch?: ScratchMapOptions;
  initialCustomPatch?: CustomMapPatch;
  initialMapTitle?: string;
  /** Ultra-minimal online play-only mode: no world builder, locked custom map, mobile joystick & landscape guard. */
  playOnly?: boolean;
}

interface LobbyProps {
  locale: Locale;
  t: Translations;
  onToggleLocale: () => void;
  onEnterPlayMode?: () => void;
  initialRoomId: string;
  joining: boolean;
  errorMsg: string | null;
  onJoin: (cfg: JoinConfig) => void;
}

const ROOM_WORDS = ['saffron', 'cypress', 'terrace', 'atelier', 'courtyard', 'olive', 'amber', 'cedar', 'breeze'];

function randomRoomSlug() {
  const w = ROOM_WORDS[Math.floor(Math.random() * ROOM_WORDS.length)];
  const n = Math.floor(100 + Math.random() * 900);
  return `${w}-${n}`;
}

export const Lobby: React.FC<LobbyProps> = ({
  locale,
  t,
  onToggleLocale,
  onEnterPlayMode,
  initialRoomId,
  joining,
  errorMsg,
  onJoin,
}) => {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('openfloor:name') || '';
    } catch {
      return '';
    }
  });
  const [roomId, setRoomId] = useState(initialRoomId || 'main-studio');
  const [mapId, setMapId] = useState<MapId>('classroom');
  const [color, setColor] = useState<string>(() => {
    try {
      return localStorage.getItem('openfloor:color') || AVATAR_COLORS[0];
    } catch {
      return AVATAR_COLORS[0];
    }
  });
  const [emoji, setEmoji] = useState<string>(() => {
    try {
      return localStorage.getItem('openfloor:emoji') || '';
    } catch {
      return '';
    }
  });

  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(true);
  const [demoTouched, setDemoTouched] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [roomInfo, setRoomInfo] = useState<{ count: number; mapId: MapId; exists: boolean } | null>(null);
  const [scratchOpen, setScratchOpen] = useState(false);
  const [savedWorlds] = useState<SavedLocalWorld[]>(() =>
    typeof window !== 'undefined' ? listSavedWorlds() : [],
  );
  const [importError, setImportError] = useState<string | null>(null);
  const mapFileInputRef = useRef<HTMLInputElement | null>(null);

  const previewStreamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handedOffRef = useRef(false);

  // Query live room occupancy when room code changes
  useEffect(() => {
    const clean = roomId.trim();
    if (!clean || import.meta.env.VITE_STATIC_PAGES === 'true') {
      setRoomInfo(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/rooms/${encodeURIComponent(clean)}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return;
          setRoomInfo(data);
          if (data.exists && data.count > 0) {
            setMapId(data.mapId);
            if (!demoTouched) setDemoEnabled(false);
          } else if (!demoTouched) {
            setDemoEnabled(true);
          }
        })
        .catch(() => {});
    }, 260);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [roomId, demoTouched]);

  // Clean up preview stream if unmounted without joining
  useEffect(() => {
    return () => {
      if (!handedOffRef.current && previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  const syncVideoElement = () => {
    const vid = videoRef.current;
    const stream = previewStreamRef.current;
    if (!vid) return;
    if (stream && stream.getVideoTracks().some((tr) => tr.enabled && tr.readyState === 'live')) {
      vid.srcObject = new MediaStream(stream.getVideoTracks());
      void vid.play().catch(() => {});
    } else {
      vid.srcObject = null;
    }
  };

  const toggleMic = async () => {
    setMediaNotice(null);
    if (micOn) {
      previewStreamRef.current?.getAudioTracks().forEach((tr) => {
        tr.enabled = false;
      });
      setMicOn(false);
      return;
    }

    const existing = previewStreamRef.current?.getAudioTracks().find((tr) => tr.readyState === 'live');
    if (existing) {
      existing.enabled = true;
      setMicOn(true);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice(t.toasts.micDenied);
      return;
    }

    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: { ideal: 48000 },
          sampleSize: { ideal: 16 },
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!previewStreamRef.current) previewStreamRef.current = new MediaStream();
      s.getAudioTracks().forEach((tr) => previewStreamRef.current!.addTrack(tr));
      setMicOn(true);
    } catch {
      setMediaNotice(t.toasts.micDenied);
    }
  };

  const toggleCam = async () => {
    setMediaNotice(null);
    if (camOn) {
      previewStreamRef.current?.getVideoTracks().forEach((tr) => {
        tr.stop();
        previewStreamRef.current?.removeTrack(tr);
      });
      setCamOn(false);
      syncVideoElement();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice(t.toasts.camDenied);
      return;
    }

    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24 } },
      });
      if (!previewStreamRef.current) previewStreamRef.current = new MediaStream();
      s.getVideoTracks().forEach((tr) => previewStreamRef.current!.addTrack(tr));
      setCamOn(true);
      window.setTimeout(syncVideoElement, 20);
    } catch {
      setMediaNotice(t.toasts.camDenied);
    }
  };

  const persistProfile = (finalName: string) => {
    try {
      localStorage.setItem('openfloor:name', finalName);
      localStorage.setItem('openfloor:color', color);
      localStorage.setItem('openfloor:emoji', emoji);
    } catch {
      // ignore storage errors
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = name.trim() || (locale === 'fa' ? 'مهمان' : 'Guest');
    const finalRoom = roomId.trim() || 'main-studio';
    persistProfile(finalName);
    handedOffRef.current = true;
    onJoin({
      name: finalName,
      roomId: finalRoom,
      mapId,
      color,
      emoji,
      micOn,
      camOn,
      demoEnabled,
      previewStream: previewStreamRef.current,
    });
  };

  const handleJoinScratch = (opts: ScratchMapOptions) => {
    const finalName = name.trim() || (locale === 'fa' ? 'مهمان' : 'Guest');
    const freshRoom =
      roomInfo && roomInfo.exists && roomInfo.count > 0
        ? `school-${Math.floor(100 + Math.random() * 900)}`
        : roomId.trim() === 'main-studio'
          ? `school-${Math.floor(100 + Math.random() * 900)}`
          : roomId.trim() || `school-${Math.floor(100 + Math.random() * 900)}`;
    persistProfile(finalName);
    setScratchOpen(false);
    handedOffRef.current = true;
    onJoin({
      name: finalName,
      roomId: freshRoom,
      mapId: 'blank',
      color,
      emoji,
      micOn,
      camOn,
      demoEnabled: Boolean(opts.includeTestBot),
      previewStream: previewStreamRef.current,
      startInBuildMode: true,
      initialScratch: opts,
    });
  };

  const handleJoinSavedWorld = (entry: SavedLocalWorld) => {
    const finalName = name.trim() || (locale === 'fa' ? 'مهمان' : 'Guest');
    const finalRoom =
      roomId.trim() === 'main-studio'
        ? `my-school-${Math.floor(100 + Math.random() * 900)}`
        : roomId.trim() || `my-school-${Math.floor(100 + Math.random() * 900)}`;
    persistProfile(finalName);
    handedOffRef.current = true;
    onJoin({
      name: finalName,
      roomId: finalRoom,
      mapId: entry.patch.baseMapId,
      color,
      emoji,
      micOn,
      camOn,
      demoEnabled: false,
      previewStream: previewStreamRef.current,
      startInBuildMode: true,
      initialCustomPatch: entry.patch,
      initialMapTitle: entry.title,
    });
  };

  const handleImportMapText = (rawText: string) => {
    setImportError(null);
    const parsed = parseMapFile(rawText);
    if (!parsed) {
      setImportError(t.toasts.worldImportFailed);
      return;
    }
    const finalName = name.trim() || (locale === 'fa' ? 'مهمان' : 'Guest');
    const finalRoom =
      roomId.trim() === 'main-studio'
        ? `map-${Math.floor(100 + Math.random() * 900)}`
        : roomId.trim() || `map-${Math.floor(100 + Math.random() * 900)}`;
    persistProfile(finalName);
    setScratchOpen(false);
    handedOffRef.current = true;
    onJoin({
      name: finalName,
      roomId: finalRoom,
      mapId: parsed.patch.baseMapId,
      color,
      emoji,
      micOn,
      camOn,
      demoEnabled: false,
      previewStream: previewStreamRef.current,
      startInBuildMode: false,
      initialCustomPatch: parsed.patch,
      initialMapTitle: parsed.title,
    });
  };

  const initialChar = Array.from(name.trim() || (locale === 'fa' ? 'م' : 'G'))[0]?.toUpperCase() || '?';
  const JoinArrow = locale === 'fa' ? ArrowLeft : ArrowRight;

  return (
    <div
      dir={t.dir}
      className="relative h-full w-full overflow-y-auto soft-scroll bg-[#ece6dc] flex flex-col"
    >
      {/* Subtle architectural floorplan backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-60"
        style={{
          backgroundImage:
            'radial-gradient(rgba(28, 25, 23, 0.08) 1px, transparent 1px), radial-gradient(circle at 18% 20%, rgba(217, 119, 87, 0.14), transparent 44%), radial-gradient(circle at 82% 78%, rgba(74, 124, 89, 0.14), transparent 46%)',
          backgroundSize: '28px 28px, 100% 100%, 100% 100%',
        }}
      />

      {/* Minimal top header */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-5 pt-5 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#1c1917] flex items-center justify-center shadow-sm">
            <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none">
              <circle cx="16" cy="16" r="11" stroke="#d97757" strokeWidth="1.8" strokeDasharray="3 3" opacity="0.8" />
              <circle cx="16" cy="16" r="6" stroke="#f5efe6" strokeWidth="1.6" />
              <circle cx="16" cy="16" r="2.8" fill="#d97757" />
            </svg>
          </div>
          <div>
            <div className="font-bold text-[15px] tracking-tight text-[#1c1917] leading-tight">
              {t.brand}
            </div>
            <div className="text-[11px] text-[#6b655d] leading-tight">{t.tagline}</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onEnterPlayMode && (
            <button
              type="button"
              onClick={onEnterPlayMode}
              className="rounded-full bg-[#1c1917] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#2f2a26] transition flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-[#e88a68]" />
              <span>{locale === 'fa' ? 'نسخه آنلاین (فقط بازی)' : 'Play Online (Locked)'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleLocale}
            className="glass-panel rounded-full px-3 py-1.5 text-xs font-medium text-[#1c1917] hover:bg-white/95 transition flex items-center gap-1.5 cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5 text-[#6b655d]" />
            <span>{locale === 'fa' ? 'English' : 'فارسی'}</span>
          </button>
        </div>
      </header>

      {/* Main centered content */}
      <main className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-5 py-6 flex items-center justify-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
          {/* Left/Intro column */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="inline-flex items-center gap-2 self-start rounded-full bg-[#fffcf7]/85 border border-[#1c1917]/10 px-3 py-1 text-[11px] font-medium text-[#5c554c] shadow-xs">
              <span className="w-2 h-2 rounded-full bg-[#3fa46b]" />
              <span>{t.lobby.badge}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-bold text-[#1c1917] leading-[1.28] tracking-tight">
              {t.lobby.heroTitle}
            </h1>

            <p className="text-sm sm:text-[15px] text-[#575047] leading-relaxed">
              {t.lobby.heroSubtitle}
            </p>

            {/* Interactive SVG floorplan preview badge */}
            <div className="glass-panel rounded-2xl p-4 hidden sm:block">
              <svg viewBox="0 0 360 148" className="w-full h-auto rounded-xl bg-[#f1e6d6] border border-[#1c1917]/10">
                {/* Rooms */}
                <rect x="8" y="8" width="108" height="62" rx="4" fill="#e2ebe3" stroke="#4a7c59" strokeWidth="1" strokeDasharray="3 3" />
                <rect x="122" y="8" width="52" height="44" rx="4" fill="#efe7da" stroke="#c48b3f" strokeWidth="1" strokeDasharray="3 3" />
                <rect x="242" y="8" width="110" height="62" rx="4" fill="#e1e9ef" stroke="#3b6e8c" strokeWidth="1" strokeDasharray="3 3" />
                <rect x="8" y="96" width="112" height="44" rx="4" fill="#f5ebdf" />
                <rect x="288" y="96" width="64" height="44" rx="8" fill="#d9ad82" stroke="#b85430" strokeWidth="1" strokeDasharray="3 3" />
                {/* Central acoustic wall */}
                <line x1="158" y1="68" x2="158" y2="122" stroke="#3c352e" strokeWidth="5" strokeLinecap="round" />
                {/* Hearing ring */}
                <circle cx="212" cy="96" r="46" fill="rgba(74,124,89,0.06)" stroke="rgba(74,124,89,0.35)" strokeWidth="1.2" strokeDasharray="4 4" />
                {/* Acoustic ray crossing wall */}
                <line x1="130" y1="96" x2="212" y2="96" stroke="#c47a2a" strokeWidth="1.6" strokeDasharray="3 3" />
                <circle cx="158" cy="96" r="4" fill="#fffdf9" stroke="#c47a2a" strokeWidth="1.5" />
                {/* Clear ray */}
                <line x1="252" y1="112" x2="212" y2="96" stroke="#2e8b7a" strokeWidth="1.6" strokeDasharray="5 3" />
                {/* Avatars */}
                <circle cx="130" cy="96" r="9" fill="#3b6e8c" stroke="#fffcf7" strokeWidth="2" />
                <circle cx="58" cy="40" r="8" fill="#4a7c59" stroke="#fffcf7" strokeWidth="2" opacity="0.6" />
                <circle cx="252" cy="112" r="8.5" fill="#d97757" stroke="#fffcf7" strokeWidth="2" />
                <circle cx="212" cy="96" r="10" fill={color} stroke="#1c1917" strokeWidth="2.5" />
              </svg>

              <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] font-medium text-[#4a443c]">
                <div className="flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-[#2e8b7a] shrink-0" />
                  <span className="truncate">{t.lobby.featureSpatial}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-[#c47a2a] shrink-0" />
                  <span className="truncate">{t.lobby.featureWalls}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#4a7c59] shrink-0" />
                  <span className="truncate">{t.lobby.featureFree}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#6b655d]">
              <Headphones className="w-4 h-4 text-[#d97757] shrink-0" />
              <span>{t.lobby.headphoneTip}</span>
            </div>
          </div>

          {/* Right/Join Form Card */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 glass-strong rounded-3xl p-5 sm:p-7 flex flex-col gap-5"
          >
            {/* Preview bar + Mic/Cam */}
            <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-[#f4eee4]/90 border border-[#1c1917]/8">
              <div className="relative w-24 h-24 rounded-full shrink-0 overflow-hidden shadow-md ring-3 ring-[#1c1917] ring-offset-2 ring-offset-[#f4eee4] flex items-center justify-center" style={{ backgroundColor: color }}>
                {camOn ? (
                  <video
                    ref={videoRef}
                    muted
                    autoPlay
                    playsInline
                    className="w-full h-full object-cover -scale-x-100"
                  />
                ) : (
                  <span className={emoji ? 'text-4xl select-none' : 'text-3xl font-bold text-[#fffcf7] select-none'}>
                    {emoji || initialChar}
                  </span>
                )}
              </div>

              <div className="flex-1 flex flex-col items-center sm:items-start gap-2.5 min-w-0">
                <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                  <button
                    type="button"
                    onClick={toggleMic}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      micOn
                        ? 'bg-[#1c1917] text-[#fffcf7] shadow-xs'
                        : 'bg-white/90 text-[#4a443c] border border-[#1c1917]/12 hover:bg-white'
                    }`}
                  >
                    {micOn ? <Mic className="w-3.5 h-3.5 text-[#4ec98f]" /> : <MicOff className="w-3.5 h-3.5 text-[#b85450]" />}
                    <span>{micOn ? t.lobby.micReady : t.lobby.micOff}</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleCam}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      camOn
                        ? 'bg-[#1c1917] text-[#fffcf7] shadow-xs'
                        : 'bg-white/90 text-[#4a443c] border border-[#1c1917]/12 hover:bg-white'
                    }`}
                  >
                    {camOn ? <Camera className="w-3.5 h-3.5 text-[#4ec98f]" /> : <CameraOff className="w-3.5 h-3.5 text-[#6b655d]" />}
                    <span>{camOn ? t.lobby.camReady : t.lobby.camOff}</span>
                  </button>
                </div>

                <p className="text-[11.5px] text-[#6b655d] text-center sm:text-start">
                  {mediaNotice ? (
                    <span className="text-[#b85450] font-medium">{mediaNotice}</span>
                  ) : (
                    t.lobby.permissionHint
                  )}
                </p>
              </div>
            </div>

            {/* Name & Room Code */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-[#3f3a34]" htmlFor="of-name">
                  {t.lobby.nameLabel}
                </label>
                <input
                  id="of-name"
                  type="text"
                  maxLength={28}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.lobby.namePlaceholder}
                  autoFocus
                  className="w-full rounded-xl bg-white/90 border border-[#1c1917]/14 px-3.5 py-2.5 text-sm text-[#1c1917] placeholder:text-[#9c9489] focus:outline-none focus:border-[#d97757] focus:ring-2 focus:ring-[#d97757]/18 transition"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#3f3a34]" htmlFor="of-room">
                    {t.lobby.roomLabel}
                  </label>
                  <button
                    type="button"
                    onClick={() => setRoomId(randomRoomSlug())}
                    className="text-[11px] font-medium text-[#d97757] hover:text-[#b95d40] flex items-center gap-1 cursor-pointer"
                  >
                    <Dices className="w-3 h-3" />
                    <span>{t.lobby.randomRoom}</span>
                  </button>
                </div>
                <input
                  id="of-room"
                  type="text"
                  maxLength={48}
                  dir="ltr"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  placeholder={t.lobby.roomPlaceholder}
                  className="w-full rounded-xl bg-white/90 border border-[#1c1917]/14 px-3.5 py-2.5 text-sm font-medium text-[#1c1917] placeholder:text-[#9c9489] focus:outline-none focus:border-[#d97757] focus:ring-2 focus:ring-[#d97757]/18 transition"
                />
                {roomInfo && (
                  <div className="flex items-center gap-1.5 text-[11px] text-[#5c554c]">
                    <Users className="w-3 h-3 text-[#4a7c59]" />
                    <span>
                      {roomInfo.count > 0
                        ? t.lobby.onlineInRoom(roomInfo.count)
                        : t.lobby.newRoomHint}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Avatar Color + Emoji */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-[#3f3a34]">{t.lobby.avatarLabel}</span>
              <div className="flex flex-wrap items-center gap-2">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={c}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                      color === c ? 'ring-2 ring-[#1c1917] ring-offset-2 ring-offset-[#fffcf7] scale-105' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: c }}
                  >
                    {color === c && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                  </button>
                ))}

                <span className="w-px h-5 bg-[#1c1917]/12 mx-1" />

                <div className="flex flex-wrap items-center gap-1">
                  {AVATAR_EMOJIS.map((em) => (
                    <button
                      key={em || 'none'}
                      type="button"
                      onClick={() => setEmoji(em)}
                      className={`w-7 h-7 rounded-lg text-xs flex items-center justify-center transition cursor-pointer ${
                        emoji === em
                          ? 'bg-[#1c1917] text-[#fffcf7] font-bold'
                          : 'bg-[#f2ece2] text-[#4a443c] hover:bg-[#e8dfd1]'
                      }`}
                    >
                      {em || initialChar}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Map selector */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-[#3f3a34]">{t.lobby.mapLabel}</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {MAP_LIST.map((m) => {
                  const selected = mapId === m.id;
                  const meta = t.maps[m.id];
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
                      onClick={() => setMapId(m.id)}
                      className={`text-start rounded-2xl p-2.5 border transition cursor-pointer flex items-start gap-2.5 ${
                        selected
                          ? 'bg-[#1c1917] text-[#fffcf7] border-[#1c1917] shadow-sm'
                          : 'bg-white/75 text-[#1c1917] border-[#1c1917]/10 hover:bg-white'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          selected ? 'bg-[#d97757] text-white' : 'bg-[#f1e8dc] text-[#5b5248]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-bold leading-snug">{meta.name}</div>
                        <div
                          className={`text-[10px] leading-snug mt-0.5 line-clamp-2 ${
                            selected ? 'text-[#e3dbd0]' : 'text-[#6b655d]'
                          }`}
                        >
                          {meta.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Demo audio toggle */}
            <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#f7f1e7] border border-[#d97757]/25 cursor-pointer hover:bg-[#f5ecdf] transition">
              <input
                type="checkbox"
                checked={demoEnabled}
                onChange={(e) => {
                  setDemoTouched(true);
                  setDemoEnabled(e.target.checked);
                }}
                className="mt-0.5 w-4 h-4 accent-[#d97757] rounded cursor-pointer"
              />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-[#1c1917] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#d97757]" />
                  <span>{t.lobby.demoToggleTitle}</span>
                </div>
                <p className="text-[11px] text-[#6b655d] mt-0.5 leading-relaxed">
                  {t.lobby.demoToggleDesc}
                </p>
              </div>
            </label>

            {errorMsg && (
              <div className="rounded-xl bg-[#b85450]/10 border border-[#b85450]/25 px-3.5 py-2 text-xs font-medium text-[#943835]">
                {errorMsg}
              </div>
            )}

            {/* Join CTA + Dedicated Build-from-Scratch CTA */}
            <div className="flex flex-col gap-2">
              <button
                type="submit"
                disabled={joining}
                className="w-full py-3.5 px-5 rounded-2xl bg-[#d97757] hover:bg-[#c56545] active:scale-[0.99] disabled:opacity-60 text-[#fffcf7] font-bold text-sm shadow-md shadow-[#d97757]/25 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{joining ? t.lobby.joining : t.lobby.joinBtn}</span>
                <JoinArrow className="w-4 h-4" />
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={joining}
                  onClick={() => setScratchOpen(true)}
                  className="w-full py-2.5 px-3.5 rounded-2xl bg-[#1c1917] hover:bg-[#2f2a27] active:scale-[0.99] disabled:opacity-60 text-[#fffcf7] font-semibold text-xs shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Hammer className="w-3.5 h-3.5 text-[#f0a583] shrink-0" />
                  <span className="truncate">{t.builder.lobbyScratchBtn}</span>
                </button>

                <button
                  type="button"
                  disabled={joining}
                  onClick={() => mapFileInputRef.current?.click()}
                  className="w-full py-2.5 px-3.5 rounded-2xl bg-white/90 hover:bg-white border border-[#1c1917]/18 hover:border-[#d97757] active:scale-[0.99] disabled:opacity-60 text-[#1c1917] font-semibold text-xs shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#d97757] shrink-0" />
                  <span className="truncate">{t.builder.lobbyImportFileBtn}</span>
                </button>
                <input
                  ref={mapFileInputRef}
                  type="file"
                  accept="application/json,.json,.openfloor.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    file
                      .text()
                      .then((txt) => handleImportMapText(txt))
                      .catch(() => setImportError(t.toasts.worldImportFailed));
                    e.target.value = '';
                  }}
                />
              </div>

              {importError && (
                <div className="rounded-xl bg-[#b85450]/10 border border-[#b85450]/25 px-3 py-1.5 text-[11px] font-medium text-[#943835]">
                  {importError}
                </div>
              )}

              {savedWorlds.length > 0 && (
                <div className="pt-1 flex flex-col gap-1.5">
                  <span className="text-[10.5px] font-medium text-[#6b655d] flex items-center gap-1">
                    <FolderOpen className="w-3 h-3 text-[#d97757]" />
                    {t.builder.lobbySavedHint}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {savedWorlds.slice(0, 4).map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        onClick={() => handleJoinSavedWorld(sw)}
                        className="rounded-xl border border-[#1c1917]/12 bg-white/85 hover:bg-white hover:border-[#d97757] px-2.5 py-1 text-[11px] font-semibold text-[#1c1917] transition cursor-pointer truncate max-w-[180px]"
                      >
                        {sw.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </form>
        </div>
      </main>

      <ScratchMapModal
        open={scratchOpen}
        locale={locale}
        t={t}
        onClose={() => setScratchOpen(false)}
        onConfirm={handleJoinScratch}
        onImportFile={handleImportMapText}
      />
    </div>
  );
};
