import React, { useEffect, useMemo, useRef, useState } from 'react';
import { translations, type Locale } from './i18n/translations';
import { SpatialAudioEngine } from './engine/spatialAudio';
import { Lobby, type JoinConfig } from './components/Lobby';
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

function readInitialRoom(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const r = params.get('room');
    if (r && r.trim()) return r.trim();
    const match = /^\/r\/([^/]+)/.exec(window.location.pathname);
    if (match?.[1]) return decodeURIComponent(match[1]);
  } catch {
    // ignore
  }
  return 'main-studio';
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
  const audioEngineRef = useRef<SpatialAudioEngine | null>(null);
  const initialRoom = useMemo(() => readInitialRoom(), []);

  const t = translations[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = t.dir;
    document.title =
      locale === 'fa'
        ? 'OpenFloor — فضای میتینگ با صدای سه‌بعدی'
        : 'OpenFloor — Spatial Audio Meeting Space';
    try {
      localStorage.setItem('openfloor:locale', locale);
    } catch {
      // ignore
    }
  }, [locale, t.dir]);

  useEffect(() => {
    return () => {
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  const handleToggleLocale = () => {
    setLocale((prev) => (prev === 'fa' ? 'en' : 'fa'));
  };

  const handleJoin = (cfg: JoinConfig) => {
    // Create & unlock Web Audio directly inside the user click gesture!
    if (!audioEngineRef.current) {
      audioEngineRef.current = new SpatialAudioEngine();
    }
    void audioEngineRef.current.resume();
    setSession(cfg);
  };

  const handleLeave = () => {
    audioEngineRef.current?.dispose();
    audioEngineRef.current = null;
    setSession(null);
  };

  return (
    <AppErrorBoundary locale={locale} onReset={handleLeave}>
      {!session || !audioEngineRef.current ? (
        <Lobby
          locale={locale}
          t={t}
          onToggleLocale={handleToggleLocale}
          initialRoomId={initialRoom}
          joining={false}
          errorMsg={null}
          onJoin={handleJoin}
        />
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
