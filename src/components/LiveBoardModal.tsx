import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Globe,
  Maximize2,
  Minimize2,
  MonitorUp,
  Radio,
  StopCircle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LiveBoardState } from '../../shared/protocol';
import {
  LIVE_BOARD_RESOLUTIONS,
  buildBoardIframeUrl,
  parseLiveBoardUrl,
  type LiveBoardResolution,
} from '../engine/liveBoard';
import type { Locale } from '../i18n/translations';

interface LiveBoardModalProps {
  locale: Locale;
  boardId: string;
  boardTitle: string;
  state: LiveBoardState | null;
  selfId: string;
  resolution: LiveBoardResolution;
  onChangeResolution: (res: LiveBoardResolution) => void;
  localScreenStream: MediaStream | null;
  remoteScreenStreams: Map<string, MediaStream>;
  fallbackFrameUrl?: string;
  /** Controlled per-board mute flag shared with the 3D spatial audio engine. */
  boardMuted?: boolean;
  onToggleBoardMute?: () => void;
  /** True when the remote screen share includes a live tab/system audio track. */
  hasScreenAudio?: boolean;
  /** True when opened from a placeable `media_laptop` controlling map PA speakers. */
  isLaptop?: boolean;
  /** Count of placed speakers (`wall_speaker` / `pa_speaker`) currently linked on the map. */
  speakerCount?: number;
  /** For the local screen-cast presenter: whether the shared browser tab actually yielded an audio track. */
  localScreenHasAudio?: boolean;
  /** For the local screen-cast presenter: whether their own shared tab audio is playing spatially inside the game. */
  localMonitorAudio?: boolean;
  /** Toggle routing the presenter's own captured tab audio through the in-game spatial speakers/board. */
  onToggleLocalMonitorAudio?: () => void;
  /** When true (3D mode), SpaceView keeps a single persistent iframe alive across Theater & in-world playback so audio NEVER restarts/stops on close. */
  externalIframeHost?: boolean;
  /** Ref callback receiving the Theater viewport slot rect when `externalIframeHost` is active. */
  onTheaterSlotEl?: (el: HTMLDivElement | null) => void;
  /** Notifies parent when the user switches between `controls` and `theater` views. */
  onViewChange?: (view: 'controls' | 'theater') => void;
  initialView: 'controls' | 'theater';
  onCastUrl: (boardId: string, url: string, label?: string) => void;
  onStartScreenCast: (boardId: string, resolution: LiveBoardResolution) => Promise<void> | void;
  onStopCast: (boardId: string) => void;
  onClose: () => void;
}

const QUICK_SITES = [
  { labelFa: 'ویکی‌پدیا فارسی', labelEn: 'Wikipedia', url: 'https://fa.wikipedia.org/wiki/%D8%B5%D9%81%D8%AD%D9%87%D9%94_%D8%A7%D8%B5%D9%84%DB%8C' },
  { labelFa: 'آپارات', labelEn: 'Aparat', url: 'https://www.aparat.com' },
  { labelFa: 'نقشه آزاد', labelEn: 'OpenStreetMap', url: 'https://www.openstreetmap.org/export/embed.html?bbox=51.20%2C35.60%2C51.55%2C35.82&layer=mapnik' },
  { labelFa: 'ماشین‌حساب Desmos', labelEn: 'Desmos', url: 'https://www.desmos.com/calculator' },
];

const LAPTOP_QUICK_SITES = [
  { labelFa: 'آپارات', labelEn: 'Aparat', url: 'https://www.aparat.com' },
  { labelFa: 'تخته رسم Excalidraw', labelEn: 'Excalidraw', url: 'https://excalidraw.com' },
  { labelFa: 'ویکی‌پدیا فارسی', labelEn: 'Wikipedia', url: 'https://fa.wikipedia.org/wiki/%D8%B5%D9%81%D8%AD%D9%87%D9%94_%D8%A7%D8%B5%D9%84%DB%8C' },
  { labelFa: 'رادیو Lofi (YouTube)', labelEn: 'Lofi Radio', url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk' },
  { labelFa: 'ماشین‌حساب Desmos', labelEn: 'Desmos', url: 'https://www.desmos.com/calculator' },
];

export const LiveBoardModal: React.FC<LiveBoardModalProps> = ({
  locale,
  boardId,
  boardTitle,
  state,
  selfId,
  resolution,
  onChangeResolution,
  localScreenStream,
  remoteScreenStreams,
  fallbackFrameUrl,
  boardMuted,
  onToggleBoardMute,
  hasScreenAudio,
  isLaptop = false,
  speakerCount = 0,
  localScreenHasAudio,
  localMonitorAudio = false,
  onToggleLocalMonitorAudio,
  externalIframeHost = false,
  onTheaterSlotEl,
  onViewChange,
  initialView,
  onCastUrl,
  onStartScreenCast,
  onStopCast,
  onClose,
}) => {
  const fa = locale === 'fa';
  const isPresenter = Boolean(state && state.presenterId === selfId);
  const [view, setView] = useState<'controls' | 'theater'>(
    initialView === 'theater' && state ? 'theater' : 'controls',
  );
  const [urlInput, setUrlInput] = useState(state?.mode === 'url' ? state.url ?? '' : '');
  const [labelInput, setLabelInput] = useState(state?.label ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busyScreen, setBusyScreen] = useState(false);
  const [localMuted, setLocalMuted] = useState(false);
  const muted = boardMuted !== undefined ? boardMuted : localMuted;
  const toggleMute = onToggleBoardMute ?? (() => setLocalMuted((m) => !m));
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const onViewChangeRef = useRef(onViewChange);
  onViewChangeRef.current = onViewChange;
  const onTheaterSlotElRef = useRef(onTheaterSlotEl);
  onTheaterSlotElRef.current = onTheaterSlotEl;

  const handleSlotRef = useCallback((el: HTMLDivElement | null) => {
    onTheaterSlotElRef.current?.(el);
  }, []);

  useEffect(() => {
    onViewChangeRef.current?.(view);
  }, [view]);

  useEffect(() => {
    return () => {
      onTheaterSlotElRef.current?.(null);
    };
  }, []);

  const canShareTab =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);

  const parsedActive = useMemo(
    () => (state?.mode === 'url' && state.url ? parseLiveBoardUrl(state.url) : null),
    [state],
  );

  const activeStream = useMemo(() => {
    if (!state || state.mode !== 'screen') return null;
    if (state.presenterId === selfId) return localScreenStream;
    return remoteScreenStreams.get(state.presenterId) ?? null;
  }, [state, selfId, localScreenStream, remoteScreenStreams]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (state?.mode === 'screen' && activeStream) {
      v.srcObject = activeStream;
      // Presenter's own cast stays strictly silent inside the game (zero echo);
      // viewers hear remote screen audio through SpatialAudioEngine (zero double audio).
      v.muted = true;
      void v.play().catch(() => undefined);
    } else {
      v.srcObject = null;
    }
  }, [state, activeStream, view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLiveBoardUrl(urlInput);
    if (!parsed) {
      setError(
        fa
          ? 'لطفاً یک آدرس معتبر سایت یا ویدیو با https:// یا دامنه صحیح وارد کنید.'
          : 'Please enter a valid http/https website, video, or image URL.',
      );
      return;
    }
    setError(null);
    onCastUrl(boardId, parsed.originalUrl, labelInput.trim() || parsed.host);
    // Open the interactive theater view immediately so the user can click Play / browse directly inside
    // the persistent iframe — closing afterward keeps audio playing seamlessly on the board & wall speakers!
    setView('theater');
  };

  const handleShareScreen = async () => {
    if (!canShareTab || busyScreen) return;
    setError(null);
    setBusyScreen(true);
    try {
      await onStartScreenCast(boardId, resolution);
      onClose();
    } catch {
      setError(
        fa
          ? 'اشتراک صفحه لغو شد یا مرورگر اجازه دسترسی نداد.'
          : 'Screen share was cancelled or blocked by the browser.',
      );
    } finally {
      setBusyScreen(false);
    }
  };

  if (view === 'theater' && state) {
    return (
      <div
        dir={fa ? 'rtl' : 'ltr'}
        className="fixed inset-0 z-[120] flex flex-col bg-black/92 backdrop-blur-md"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* Theater Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#12141a]/95 px-4 py-2.5 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600/90 px-2.5 py-0.5 text-[11px] font-bold">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
              {fa ? 'زنده' : 'LIVE'}
            </span>
            <span className="truncate text-sm font-semibold">
              {state.label || parsedActive?.host || boardTitle}
            </span>
            <span className="hidden text-xs text-white/55 sm:inline">
              • {fa ? `توسط ${state.presenterName}` : `by ${state.presenterName}`}
            </span>
            <span
              dir="ltr"
              className="hidden rounded border border-white/15 bg-white/8 px-1.5 py-0.5 font-mono text-[10px] text-white/75 md:inline"
            >
              16:9 · {LIVE_BOARD_RESOLUTIONS[resolution].shortLabel}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {isPresenter && state.mode === 'screen' ? (
              localScreenHasAudio ? (
                <button
                  type="button"
                  onClick={onToggleLocalMonitorAudio}
                  className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer ${
                    localMonitorAudio
                      ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                      : 'border-white/15 bg-white/8 text-white/80 hover:bg-white/15'
                  }`}
                  title={
                    fa
                      ? 'پخش یا قطع صدای تب شیرشده از بلندگوها/تخته برای خودتان'
                      : 'Toggle hearing your own shared tab through in-game speakers/board'
                  }
                >
                  {localMonitorAudio ? (
                    <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 text-amber-300" />
                  )}
                  <span className="hidden sm:inline">
                    {localMonitorAudio
                      ? fa
                        ? 'صدای بازی روشن'
                        : 'In-game audio ON'
                      : fa
                        ? 'شنیدن از بلندگوها'
                        : 'Hear in-game'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setView('controls')}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/30 cursor-pointer"
                  title={
                    fa
                      ? 'تیک «Share tab audio» روشن نشده بود — برای صدا دوباره یک Chrome Tab با صدا شیر کنید.'
                      : 'No tab audio captured — re-share a browser Tab with Share tab audio checked.'
                  }
                >
                  <VolumeX className="h-3.5 w-3.5 text-amber-300" />
                  <span>{fa ? 'بدون صدا! (تیک صدا را بزنید)' : 'No tab audio!'}</span>
                </button>
              )
            ) : (
              (state.mode === 'screen' ||
                parsedActive?.mediaKind === 'video' ||
                parsedActive?.mediaKind === 'audio' ||
                parsedActive?.mediaKind === 'iframe') && (
                <button
                  type="button"
                  onClick={toggleMute}
                  className="flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-white/8 px-2.5 text-xs hover:bg-white/15 cursor-pointer"
                  title={
                    state.mode === 'screen' && hasScreenAudio === false
                      ? fa
                        ? 'ارائه‌دهنده صدای تب را شیر نکرده است'
                        : 'Presenter did not share tab audio'
                      : muted
                        ? fa
                          ? 'وصل صدای تخته'
                          : 'Unmute board audio'
                        : fa
                          ? 'بی‌صدا کردن تخته'
                          : 'Mute board audio'
                  }
                >
                  {muted || (state.mode === 'screen' && hasScreenAudio === false) ? (
                    <VolumeX className="h-3.5 w-3.5 text-white/65" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
                  )}
                </button>
              )
            )}
            {parsedActive && (
              <a
                href={parsedActive.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-8 items-center gap-1 rounded-lg border border-white/15 bg-white/8 px-2.5 text-xs text-white/90 hover:bg-white/15"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{fa ? 'بازکردن در تب جدید' : 'Open tab'}</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setView('controls')}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-2.5 text-xs hover:bg-white/15 cursor-pointer"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span>{fa ? 'تغییر پخش' : 'Controls'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Theater Viewport */}
        <div className="relative flex flex-1 items-center justify-center p-2 sm:p-4">
          {state.mode === 'screen' ? (
            activeStream ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                controls
                muted
                className="max-h-full max-w-full rounded-xl border border-white/10 bg-black shadow-2xl"
              />
            ) : fallbackFrameUrl ? (
              <img
                src={fallbackFrameUrl}
                alt={boardTitle}
                className="max-h-full max-w-full rounded-xl border border-white/10 bg-black object-contain shadow-2xl"
              />
            ) : (
              <div className="text-center text-white/75">
                <Radio className="mx-auto mb-2 h-8 w-8 animate-pulse text-[#d97757]" />
                <p className="text-sm font-medium">
                  {fa
                    ? `در حال اتصال به پخش زندهٔ ${state.presenterName}...`
                    : `Connecting to ${state.presenterName}'s live screen...`}
                </p>
              </div>
            )
          ) : parsedActive?.mediaKind === 'audio' ? (
            <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-emerald-400/25 bg-gradient-to-b from-emerald-950/70 to-[#11151d] p-7 text-center shadow-2xl">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/20 text-3xl text-emerald-300">
                🔊
              </div>
              <div>
                <h4 className="text-base font-bold text-white">{state.label || parsedActive.host}</h4>
                <p className="mt-1 text-xs text-emerald-200/80">
                  {speakerCount > 0
                    ? fa
                      ? `در حال پخش هم‌زمان روی ${speakerCount} بلندگو در نقشه`
                      : `Broadcasting live across ${speakerCount} PA speaker(s) on the map`
                    : fa
                      ? 'در حال پخش از بلندگوی لپ‌تاپ'
                      : 'Playing from laptop speakers'}
                </p>
              </div>
              <audio
                src={parsedActive.embedUrl}
                autoPlay
                loop
                controls
                muted={muted}
                className="w-full"
              />
              <p className="text-[11px] text-white/55">
                {fa
                  ? 'می‌توانید این پنجره را ببندید؛ صدا به‌صورت خودکار در حیاط و از بلندگوها ادامه دارد.'
                  : 'You can close this window; audio keeps playing spatially from the PA speakers.'}
              </p>
            </div>
          ) : parsedActive?.mediaKind === 'video' ? (
            <video
              src={parsedActive.embedUrl}
              autoPlay
              loop
              controls
              playsInline
              muted={muted}
              className="max-h-full max-w-full rounded-xl border border-white/10 bg-black shadow-2xl"
            />
          ) : parsedActive?.mediaKind === 'image' ? (
            <img
              src={parsedActive.embedUrl}
              alt={state.label || boardTitle}
              className="max-h-full max-w-full rounded-xl border border-white/10 bg-black object-contain shadow-2xl"
            />
          ) : parsedActive ? (
            <div className="relative flex aspect-video max-h-full w-full max-w-[min(100%,calc((100vh-88px)*16/9))] flex-col">
              <div
                ref={externalIframeHost ? handleSlotRef : undefined}
                className={`relative h-full w-full overflow-hidden rounded-xl border border-white/15 shadow-2xl ${
                  externalIframeHost ? 'bg-black/20' : 'bg-white'
                }`}
              >
                {!externalIframeHost && (
                  <iframe
                    src={buildBoardIframeUrl(parsedActive.embedUrl, {
                      muted,
                      autoplay: true,
                    })}
                    title={state.label || parsedActive.host}
                    className="h-full w-full border-0"
                    allow="autoplay; fullscreen; picture-in-picture; encrypted-media; speaker-selection"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                )}
              </div>
              <div className="pointer-events-none mt-1.5 flex justify-center">
                <span className="pointer-events-auto rounded-full bg-black/75 px-3 py-1 text-[11px] text-white/85 backdrop-blur">
                  {fa
                    ? 'پس از زدن Play می‌توانید پنجره را ببندید؛ صدا بدون قطع شدن در بازی و بلندگوها ادامه دارد. (اگر سایت باز نشد، از «تغییر پخش → اشتراک تب با صدا» بروید.)'
                    : 'Hit Play and close anytime — audio keeps playing seamlessly on the board & speakers!'}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      dir={fa ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/15 bg-[#171920] text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#d97757]/20 text-[#f4a261]">
              <MonitorUp className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">{boardTitle}</h3>
              <p className="text-[11px] text-white/60">
                {isLaptop
                  ? speakerCount > 0
                    ? fa
                      ? `متصل به ${speakerCount} بلندگو — سایت، اپلیکیشن یا تب مرورگر باز کنید تا همه بشنوند`
                      : `Linked to ${speakerCount} PA speaker(s) — open a site, app, or browser tab for everyone`
                    : fa
                      ? 'سایت، اپلیکیشن یا تب مرورگر باز کنید (برای پخش در کل فضا، بلندگو در ساخت مپ بگذارید)'
                      : 'Open a website, app, or tab (place PA Speakers in Build Mode to project further)'
                  : fa
                    ? 'پخش هم‌زمان و زنده برای همهٔ حاضران در کافه و اتاق'
                    : 'Live synced display visible to everyone in the room'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/8 text-white/75 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 max-h-[calc(100dvh-100px)] overflow-y-auto">
          {isPresenter && state?.mode === 'screen' && localScreenHasAudio === false && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-100">
              {fa
                ? '⚠️ تب فعلی بدون صدا شیر شده است! برای پخش صدا، دوباره روی «اشتراک تب مرورگر» بزنید، از بالای پنجره گزینه Chrome Tab را انتخاب کنید و تیک «Also share tab audio / اشتراک صدای تب» را روشن بگذارید.'
                : '⚠️ Your active screen share has no audio track! Re-click Share Browser Tab, pick a Browser Tab, and make sure "Also share tab audio" is checked.'}
            </div>
          )}
          {isPresenter && state?.mode === 'screen' && localScreenHasAudio === true && onToggleLocalMonitorAudio && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/12 px-3.5 py-2 text-[11px] text-emerald-100">
              <span>
                {localMonitorAudio
                  ? fa
                    ? '🔊 صدای تب برای خودتان از بلندگوها/تخته داخل بازی پخش می‌شود.'
                    : '🔊 Routing your tab audio spatially through in-game speakers.'
                  : fa
                    ? '🔊 صدای تب برای بقیه فعال است (در حال شنیدن از خود تب مرورگر).'
                    : '🔊 Tab audio active for others (playing from original browser tab).'}
              </span>
              <button
                type="button"
                onClick={onToggleLocalMonitorAudio}
                className="shrink-0 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/20 cursor-pointer"
              >
                {localMonitorAudio
                  ? fa
                    ? 'قطع برای من'
                    : 'Mute local'
                  : fa
                    ? 'پخش از بلندگوها'
                    : 'Play in-game'}
              </button>
            </div>
          )}
          {isLaptop && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-[11px] font-medium ${
                speakerCount > 0
                  ? 'border-emerald-400/30 bg-emerald-500/12 text-emerald-200'
                  : 'border-amber-400/25 bg-amber-500/10 text-amber-200'
              }`}
            >
              <span>
                {speakerCount > 0
                  ? fa
                    ? `🔊 ${speakerCount} بلندگوی فعال متصل — صدای تب و لینک‌ها از نزدیک‌ترین بلندگوها پخش می‌شود`
                    : `🔊 ${speakerCount} active PA speaker(s) linked — tab & media audio radiates from them`
                  : fa
                    ? '💡 هنوز بلندگویی روی نقشه نگذاشته‌اید (از ساخت نقشه ← بلندگو 🔊 اضافه کنید)'
                    : '💡 No PA speakers placed yet (add PA Speaker 🔊 in Build Mode for wide coverage)'}
              </span>
            </div>
          )}
          {/* 16:9 Resolution selector (1920×1080 Full HD / 1280×720 HD) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2">
            <span className="text-[11px] font-semibold text-white/80">
              {fa ? 'رزولوشن و نسبت صفحه (16:9)' : 'Display resolution (16:9)'}
            </span>
            <div dir="ltr" className="flex items-center gap-1 rounded-lg bg-black/40 p-0.5">
              {(['1080p', '720p'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onChangeResolution(r)}
                  className={`rounded-md px-2.5 py-1 font-mono text-[10px] font-bold transition cursor-pointer ${
                    resolution === r
                      ? 'bg-[#d97757] text-white shadow'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {LIVE_BOARD_RESOLUTIONS[r].shortLabel}
                </button>
              ))}
            </div>
          </div>

          {/* Current active cast banner */}
          {state && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  {state.mode === 'screen'
                    ? fa
                      ? `پخش زندهٔ صفحه توسط ${state.presenterName}`
                      : `Live screen cast by ${state.presenterName}`
                    : fa
                      ? `سایت فعال: ${state.label || parsedActive?.host}`
                      : `Live site: ${state.label || parsedActive?.host}`}
                </div>
                {state.mode === 'url' && state.url && (
                  <p className="mt-0.5 truncate text-[11px] text-white/60" dir="ltr">
                    {state.url}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setView('theater')}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25 cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  {fa ? 'تمام‌صفحه' : 'Expand'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onStopCast(boardId);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-red-500/35 cursor-pointer"
                >
                  <StopCircle className="h-3.5 w-3.5" />
                  {fa ? 'توقف' : 'Stop'}
                </button>
              </div>
            </div>
          )}

          {/* Option 1: Live Browser Tab / Screen Share (works for 100% of websites!) */}
          <div className="rounded-xl border border-[#d97757]/35 bg-gradient-to-br from-[#d97757]/18 to-[#d97757]/5 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#fcd9b6]">
                  <Radio className="h-3.5 w-3.5" />
                  {fa
                    ? 'روش ۱: پخش زنده تب مرورگر / صفحه (همهٔ سایت‌ها!)'
                    : 'Option 1: Cast Live Browser Tab / Screen (Any site!)'}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-white/70">
                  {fa
                    ? 'برای گوگل، یوتیوب، آپارات، فیلم، PDF یا هر سایتی با اسکرول، موس و صدا ۱۰۰٪ زنده روی صفحهٔ ۳بعدی. موقع انتخاب تب تیک «اشتراک صدای تب / Share tab audio» را روشن بگذارید (صدای داخل بازی برای خودتان بی‌صداست تا اکو نشود).'
                    : 'Streams any tab, app, or site directly onto the 3D big screen with real-time scroll, mouse & spatial audio. Keep "Share tab audio" checked so others hear it (muted in-game for you to prevent echo).'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!canShareTab || busyScreen}
              onClick={handleShareScreen}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#d97757] px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-[#d97757]/20 transition hover:bg-[#e18464] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <MonitorUp className="h-4 w-4" />
              {!canShareTab
                ? fa
                  ? 'پخش تب فقط روی مرورگر دسکتاپ فعال است (از لینک سایت زیر استفاده کنید)'
                  : 'Tab share requires desktop browser (use Website Link below)'
                : busyScreen
                  ? fa
                    ? 'در حال انتخاب تب...'
                    : 'Choose tab...'
                  : fa
                    ? 'انتخاب تب / صفحه و پخش زنده روی نمایشگر'
                    : 'Pick Browser Tab / Screen & Go Live'}
            </button>
          </div>

          {/* Option 2: Direct Website / Video / Image URL */}
          <form onSubmit={handleSubmitUrl} className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white/90">
              <Globe className="h-3.5 w-3.5 text-sky-300" />
              {isLaptop
                ? fa
                  ? 'روش ۲: باز کردن سایت / اپلیکیشن / یوتیوب / آپارات / ساندکلود / اسپاتیفای / لینک MP3'
                  : 'Option 2: Open Website / Web App / YouTube / SoundCloud / Spotify / MP3'
                : fa
                  ? 'روش ۲: گذاشتن لینک سایت / یوتیوب / آپارات / ویدیو MP4'
                  : 'Option 2: Put Live Website / YouTube / Video / Image Link'}
            </div>
            <input
              type="text"
              dir="ltr"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={
                isLaptop
                  ? 'https://youtube.com/... | soundcloud.com/... | aparat.com/... | .mp3 | any app'
                  : 'https://aparat.com/v/... or https://youtube.com/watch?v=... or any site'
              }
              className="w-full rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-[#d97757] focus:outline-none"
            />
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder={
                isLaptop
                  ? fa
                    ? 'عنوان اختیاری (مثلاً: موزیک حیاط / رادیو / اپلیکیشن)'
                    : 'Optional label (e.g. Courtyard music / App)'
                  : fa
                    ? 'عنوان اختیاری (مثلاً: پخش مسابقه / سایت کلاس)'
                    : 'Optional label (e.g. Match stream / Demo site)'
              }
              className="w-full rounded-xl border border-white/12 bg-black/25 px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:border-white/30 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {(isLaptop ? LAPTOP_QUICK_SITES : QUICK_SITES).map((s) => (
                <button
                  key={s.url}
                  type="button"
                  onClick={() => {
                    setUrlInput(s.url);
                    setLabelInput(fa ? s.labelFa : s.labelEn);
                  }}
                  className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-white/75 hover:bg-white/12 hover:text-white cursor-pointer"
                >
                  {fa ? s.labelFa : s.labelEn}
                </button>
              ))}
            </div>
            {error && <p className="text-[11px] text-red-300">{error}</p>}
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/35 bg-sky-500/20 px-4 py-2 text-xs font-bold text-sky-100 transition hover:bg-sky-500/30 cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5" />
              {fa ? 'نمایش سایت روی صفحه برای همه' : 'Show Website on Screen for Everyone'}
            </button>
            <p className="text-[10px] leading-relaxed text-white/45">
              {fa
                ? 'روی موبایل هم کار می‌کند. لینک‌های یوتیوب، آپارات، گوگل‌اسلاید و فیگما خودکار تبدیل به پخش‌کننده می‌شوند. اگر سایتی اجازه embed ندهد، روش ۱ را بزنید.'
                : 'Works on mobile too. YouTube, Aparat, Google Slides & Figma auto-convert to embeds. For sites blocking iframes, use Option 1.'}
            </p>
          </form>
        </div>
      </div>
    </div>
  );
};
