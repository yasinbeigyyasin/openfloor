import React, { useEffect, useMemo, useRef, useState } from 'react';
import { translations, type Locale } from './i18n/translations';
import { SpatialAudioEngine } from './engine/spatialAudio';
import { Lobby, type JoinConfig } from './components/Lobby';
import { PlayLobby } from './components/PlayLobby';
import { unlockLandscape } from './components/MobilePlayControls';
import { SpaceView } from './components/SpaceView';

class AppErrorBoundary extends React.Component<
  { locale: Locale; onReset: () => void; children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { locale: Locale; onReset: () => void; children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('OpenFloor UI error:', error);
  }

  render() {
    if (this.state.error) {
      const fa = this.props.locale === 'fa';
      return (
        <div
          dir={fa ? 'rtl' : 'ltr'}
          className="h-full w-full bg-[#ece6dc] flex items-center justify-center p-6"
        >
          <div className="glass-strong rounded-3xl p-6 max-w-md w-full flex flex-col gap-3 text-center">
            <h2 className="text-base font-bold text-[#1c1917]">
              {fa ? 'خطایی هنگام بارگذاری فضا رخ داد' : 'Something went wrong loading the space'}
            </h2>
            <p
              dir="ltr"
              className="text-xs font-mono text-[#943835] bg-[#b85450]/10 rounded-xl p-3 break-words"
            >
              {this.state.error.message || 'Unknown error'}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  this.setState({ error: null });
                  this.props.onReset();
                }}
                className="px-4 py-2 rounded-xl bg-[#d97757] text-white text-xs font-semibold cursor-pointer"
              >
                {fa ? 'بازگشت به صفحه ورود' : 'Back to lobby'}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-[#1c1917] text-white text-xs font-semibold cursor-pointer"
              >
                {fa ? 'بارگذاری مجدد' : 'Reload'}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function readUrlRoom(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const r = params.get('room');
    if (r && r.trim()) return r.trim();
    const match = /^\/r\/([^/]+)/.exec(window.location.pathname);
    if (match?.[1]) return decodeURIComponent(match[1]);
    const playMatch = /^\/play\/([^/]+)/.exec(window.location.pathname);
    if (playMatch?.[1]) return decodeURIComponent(playMatch[1]);
  } catch {
    // ignore
  }
  return null;
}

function readUrlPlayOnly(): boolean {
  if (import.meta.env.VITE_PLAY_ONLY === 'true') return true;
  try {
    const p = window.location.pathname;
    if (p === '/play' || p.startsWith('/play/')) return true;
    const params = new URLSearchParams(window.location.search);
    const play = params.get('play');
    const mode = params.get('mode');
    if (play === '1' || play === 'true' || mode === 'play') return true;
  } catch {
    // ignore
  }
  return false;
}

interface ServerAppConfig {
  playOnly: boolean;
  defaultRoomId: string;
  mapTitle: string;
  mapUrl: string;
  hasLockedMap: boolean;
}

export const App: React.FC = () => {
  const [locale, setLocale] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem('openfloor:locale');
      if (saved === 'fa' || saved === 'en') return saved;
    } catch {
      // ignore
    }
    return 'fa';
  });

  const [session, setSession] = useState<JoinConfig | null>(null);
  const [playOnlyMode, setPlayOnlyMode] = useState<boolean>(() => readUrlPlayOnly());
  const [appCfg, setAppCfg] = useState<ServerAppConfig>({
    playOnly: readUrlPlayOnly(),
    defaultRoomId: 'school',
    mapTitle: 'مدرسه سفارشی من',
    mapUrl: '/api/default-map',
    hasLockedMap: true,
  });
  const [cfgChecked, setCfgChecked] = useState<boolean>(
    () => readUrlPlayOnly() || import.meta.env.VITE_STATIC_PAGES === 'true',
  );
  const audioEngineRef = useRef<SpatialAudioEngine | null>(null);
  const urlRoom = useMemo(() => readUrlRoom(), []);

  const t = translations[locale];

  // Check server runtime config (PLAY_ONLY=true locks the entire site into minimal play-only mode)
  useEffect(() => {
    if (import.meta.env.VITE_STATIC_PAGES === 'true') {
      setCfgChecked(true);
      return;
    }
    const controller = new AbortController();
    fetch('/api/app-config', { signal: controller.signal, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Partial<ServerAppConfig> | null) => {
        if (!data) return;
        const locked = Boolean(data.playOnly);
        setAppCfg((prev) => ({
          playOnly: locked,
          defaultRoomId:
            typeof data.defaultRoomId === 'string' && data.defaultRoomId.trim()
              ? data.defaultRoomId.trim()
              : prev.defaultRoomId,
          mapTitle:
            typeof data.mapTitle === 'string' && data.mapTitle.trim()
              ? data.mapTitle.trim()
              : prev.mapTitle,
          mapUrl:
            typeof data.mapUrl === 'string' && data.mapUrl.trim() ? data.mapUrl.trim() : prev.mapUrl,
          hasLockedMap: Boolean(data.hasLockedMap ?? prev.hasLockedMap),
        }));
        if (locked) {
          setPlayOnlyMode(true);
        }
      })
      .catch(() => {})
      .finally(() => setCfgChecked(true));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = t.dir;
    document.title = playOnlyMode
      ? appCfg.mapTitle || (locale === 'fa' ? 'مدرسه سفارشی من' : 'OpenFloor Play')
      : locale === 'fa'
        ? 'OpenFloor — فضای میتینگ با صدای سه‌بعدی'
        : 'OpenFloor — Spatial Audio Meeting Space';
    try {
      localStorage.setItem('openfloor:locale', locale);
    } catch {
      // ignore
    }
  }, [locale, t.dir, playOnlyMode, appCfg.mapTitle]);

  useEffect(() => {
    return () => {
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  const handleToggleLocale = () => {
    setLocale((prev) => (prev === 'fa' ? 'en' : 'fa'));
  };

  const handleSwitchToPlayMode = () => {
    setPlayOnlyMode(true);
    try {
      const u = new URL(window.location.href);
      u.pathname = '/play';
      if (!u.searchParams.get('room')) {
        u.searchParams.set('room', appCfg.defaultRoomId || 'school');
      }
      window.history.pushState({}, '', u.toString());
    } catch {
      // ignore
    }
  };

  const handleJoin = (cfg: JoinConfig) => {
    // Create & unlock Web Audio directly inside the user click gesture!
    if (!audioEngineRef.current) {
      audioEngineRef.current = new SpatialAudioEngine();
    }
    void audioEngineRef.current.resume();
    setSession(playOnlyMode || appCfg.playOnly ? { ...cfg, playOnly: true } : cfg);
  };

  const handleLeave = () => {
    unlockLandscape();
    audioEngineRef.current?.dispose();
    audioEngineRef.current = null;
    setSession(null);
  };

  const activePlayOnly = playOnlyMode || appCfg.playOnly;
  const playRoomId = urlRoom || appCfg.defaultRoomId || 'school';
  const builderRoomId = urlRoom || 'main-studio';

  return (
    <AppErrorBoundary locale={locale} onReset={handleLeave}>
      {!session || !audioEngineRef.current ? (
        !cfgChecked ? (
          <div className="h-full w-full bg-[#ebe4d8]" />
        ) : activePlayOnly ? (
          <PlayLobby
            locale={locale}
            t={t}
            roomId={playRoomId}
            mapTitle={appCfg.mapTitle}
            mapUrl={appCfg.mapUrl}
            onJoin={handleJoin}
          />
        ) : (
          <Lobby
            locale={locale}
            t={t}
            onToggleLocale={handleToggleLocale}
            onEnterPlayMode={handleSwitchToPlayMode}
            initialRoomId={builderRoomId}
            joining={false}
            errorMsg={null}
            onJoin={handleJoin}
          />
        )
      ) : (
        <SpaceView
          config={session}
          locale={locale}
          t={t}
          audioEngine={audioEngineRef.current}
          onToggleLocale={handleToggleLocale}
          onLeave={handleLeave}
        />
      )}
    </AppErrorBoundary>
  );
};

export default App;
