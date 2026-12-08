import React, { useState, useRef, useEffect } from 'react';
import {
  Camera,
  CameraOff,
  Hammer,
  Hand,
  Headphones,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  MonitorOff,
  Settings,
  Smile,
  Users,
  Armchair,
} from 'lucide-react';
import { QUICK_REACTIONS } from '../../shared/protocol';
import type { VoiceTransportInfo } from '../engine/webrtc';
import type { Locale, Translations } from '../i18n/translations';
import { formatVoiceTransportBadge } from './SettingsModal';

interface BottomDockProps {
  t: Translations;
  locale?: Locale;
  voiceTransport?: VoiceTransportInfo;
  micOn: boolean;
  pttActive: boolean;
  micLevel: number;
  camOn: boolean;
  screenOn: boolean;
  handRaised: boolean;
  demoEnabled: boolean;
  buildMode: boolean;
  panelTab: 'people' | 'chat' | null;
  unreadChat: number;
  peerCount: number;
  canSit: boolean;
  isSitting: boolean;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleScreen: () => void;
  onReaction: (emoji: string) => void;
  onToggleHand: () => void;
  onToggleDemo: () => void;
  onToggleBuildMode: () => void;
  onTogglePanel: (tab: 'people' | 'chat') => void;
  onOpenSettings: () => void;
  onSit: () => void;
  onLeave: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  t,
  locale = 'fa',
  voiceTransport,
  micOn,
  pttActive,
  micLevel,
  camOn,
  screenOn,
  handRaised,
  demoEnabled,
  buildMode,
  panelTab,
  unreadChat,
  peerCount,
  canSit,
  isSitting,
  onToggleMic,
  onToggleCam,
  onToggleScreen,
  onReaction,
  onToggleHand,
  onToggleDemo,
  onToggleBuildMode,
  onTogglePanel,
  onOpenSettings,
  onSit,
  onLeave,
}) => {
  const [reactOpen, setReactOpen] = useState(false);
  const reactRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!reactOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (reactRef.current && !reactRef.current.contains(e.target as Node)) {
        setReactOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [reactOpen]);

  const effectiveMic = micOn || pttActive;
  const badge = formatVoiceTransportBadge(voiceTransport, locale);

  return (
    <div className="pointer-events-none fixed bottom-4 inset-x-3 z-30 flex flex-col items-center gap-2">
      {/* Contextual crisp hint above the dock */}
      {pttActive ? (
        <div className="rounded-full bg-[#2e8b7a] text-white px-3 py-1 text-[11px] font-semibold shadow-md">
          {t.dock.pttActive}
        </div>
      ) : canSit && !isSitting ? (
        <button
          type="button"
          onClick={onSit}
          className="pointer-events-auto glass-panel rounded-full px-3 py-1 text-[11px] font-semibold text-[#1c1917] hover:bg-white flex items-center gap-1.5 transition cursor-pointer"
        >
          <Armchair className="w-3.5 h-3.5 text-[#d97757]" />
          <span>{t.dock.sitHint}</span>
        </button>
      ) : isSitting ? (
        <div className="glass-panel rounded-full px-3 py-1 text-[11px] font-medium text-[#5c554c]">
          {t.dock.standHint}
        </div>
      ) : null}

      {/* Main Dock */}
      <div className="pointer-events-auto glass-strong rounded-2xl p-1.5 flex items-center gap-1 sm:gap-1.5 max-w-full">
        {/* Mic button with live audio level fill & voice transport indicator dot */}
        <DockButton
          onClick={onToggleMic}
          title={`${effectiveMic ? t.dock.micOn : t.dock.micOff} — ${badge.tooltip}`}
          active={effectiveMic}
          tone={effectiveMic ? 'dark' : 'muted'}
        >
          <div className="relative flex items-center justify-center">
            {effectiveMic ? (
              <Mic className="w-[18px] h-[18px] text-[#5ce0a0]" />
            ) : (
              <MicOff className="w-[18px] h-[18px] text-[#b85450]" />
            )}
            {badge.showCompact && (
              <span
                className={`absolute -top-1.5 -right-1.5 h-2 w-2 rounded-full ring-2 ring-[#1c1917]/80 ${badge.dotClass}`}
              />
            )}
            {effectiveMic && (
              <span
                className="absolute -bottom-1.5 inset-x-0.5 h-[3px] rounded-full bg-[#5ce0a0] transition-transform duration-75 origin-center"
                style={{ transform: `scaleX(${Math.max(0.18, Math.min(1, micLevel * 1.4))})` }}
              />
            )}
          </div>
        </DockButton>
        {badge.showCompact && (
          <button
            type="button"
            onClick={onOpenSettings}
            title={badge.tooltip}
            dir="ltr"
            className="hidden md:inline-flex items-center gap-1 rounded-xl px-2 py-1 font-mono text-[10px] font-bold bg-[#1c1917]/8 hover:bg-[#1c1917]/14 text-[#1c1917] transition cursor-pointer shrink-0"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`} />
            <span>{badge.label}</span>
          </button>
        )}

        {/* Camera */}
        <DockButton
          onClick={onToggleCam}
          title={camOn ? t.dock.camOn : t.dock.camOff}
          active={camOn}
          tone={camOn ? 'dark' : 'neutral'}
        >
          {camOn ? <Camera className="w-[18px] h-[18px]" /> : <CameraOff className="w-[18px] h-[18px]" />}
        </DockButton>

        {/* Screen share (desktop) */}
        <div className="hidden sm:block">
          <DockButton
            onClick={onToggleScreen}
            title={screenOn ? t.dock.stopShare : t.dock.shareScreen}
            active={screenOn}
            tone={screenOn ? 'accent' : 'neutral'}
          >
            {screenOn ? <MonitorOff className="w-[18px] h-[18px]" /> : <MonitorUp className="w-[18px] h-[18px]" />}
          </DockButton>
        </div>

        <span className="w-px h-6 bg-[#1c1917]/10 mx-0.5" />

        {/* Reactions popover */}
        <div className="relative" ref={reactRef}>
          {reactOpen && (
            <div className="absolute bottom-13 left-1/2 -translate-x-1/2 glass-strong rounded-2xl p-1.5 flex items-center gap-1 animate-toast-in">
              {QUICK_REACTIONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    onReaction(em);
                    setReactOpen(false);
                  }}
                  className="w-9 h-9 rounded-xl hover:bg-[#1c1917]/8 active:scale-90 text-lg flex items-center justify-center transition cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          )}
          <DockButton
            onClick={() => setReactOpen((v) => !v)}
            title={t.dock.react}
            active={reactOpen}
            tone="neutral"
          >
            <Smile className="w-[18px] h-[18px]" />
          </DockButton>
        </div>

        {/* Raise hand */}
        <DockButton
          onClick={onToggleHand}
          title={handRaised ? t.dock.lowerHand : t.dock.raiseHand}
          active={handRaised}
          tone={handRaised ? 'amber' : 'neutral'}
        >
          <Hand className="w-[18px] h-[18px]" />
        </DockButton>

        {/* Spatial audio demo toggle */}
        <DockButton
          onClick={onToggleDemo}
          title={t.dock.demoAudio}
          active={demoEnabled}
          tone={demoEnabled ? 'accent' : 'neutral'}
        >
          <Headphones className="w-[18px] h-[18px]" />
        </DockButton>

        {/* World Builder toggle */}
        <DockButton
          onClick={onToggleBuildMode}
          title={`${t.builder.toggleBtn} (B)`}
          active={buildMode}
          tone={buildMode ? 'accent' : 'neutral'}
        >
          <Hammer className="w-[18px] h-[18px]" />
        </DockButton>

        <span className="w-px h-6 bg-[#1c1917]/10 mx-0.5" />

        {/* Chat */}
        <DockButton
          onClick={() => onTogglePanel('chat')}
          title={t.dock.chat}
          active={panelTab === 'chat'}
          tone={panelTab === 'chat' ? 'dark' : 'neutral'}
          badge={unreadChat > 0 ? Math.min(99, unreadChat) : undefined}
        >
          <MessageSquare className="w-[18px] h-[18px]" />
        </DockButton>

        {/* People */}
        <DockButton
          onClick={() => onTogglePanel('people')}
          title={t.dock.people}
          active={panelTab === 'people'}
          tone={panelTab === 'people' ? 'dark' : 'neutral'}
          subtleBadge={peerCount > 0 ? peerCount + 1 : undefined}
        >
          <Users className="w-[18px] h-[18px]" />
        </DockButton>

        {/* Settings */}
        <DockButton
          onClick={onOpenSettings}
          title={t.dock.settings}
          active={false}
          tone="neutral"
        >
          <Settings className="w-[18px] h-[18px]" />
        </DockButton>

        <span className="w-px h-6 bg-[#1c1917]/10 mx-0.5" />

        {/* Leave */}
        <DockButton
          onClick={onLeave}
          title={t.dock.leave}
          active={false}
          tone="danger"
        >
          <LogOut className="w-[18px] h-[18px]" />
        </DockButton>
      </div>
    </div>
  );
};

interface DockButtonProps {
  onClick: () => void;
  title: string;
  active: boolean;
  tone: 'dark' | 'neutral' | 'muted' | 'accent' | 'amber' | 'danger';
  badge?: number;
  subtleBadge?: number;
  children: React.ReactNode;
}

const DockButton: React.FC<DockButtonProps> = ({
  onClick,
  title,
  tone,
  badge,
  subtleBadge,
  children,
}) => {
  const styles: Record<DockButtonProps['tone'], string> = {
    dark: 'bg-[#1c1917] text-[#fffcf7] hover:bg-[#2f2a27] shadow-xs',
    neutral: 'bg-transparent text-[#3a342e] hover:bg-[#1c1917]/8',
    muted: 'bg-[#b85450]/12 text-[#b85450] hover:bg-[#b85450]/20',
    accent: 'bg-[#d97757] text-white hover:bg-[#c56545] shadow-xs',
    amber: 'bg-[#f4c96b] text-[#3d2905] hover:bg-[#ecc05d] shadow-xs',
    danger: 'bg-[#b85450]/12 text-[#a8423e] hover:bg-[#b85450] hover:text-white',
  };

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center transition active:scale-95 cursor-pointer ${styles[tone]}`}
    >
      {children}
      {badge !== undefined && (
        <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#d97757] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#fffcf7]">
          {badge}
        </span>
      )}
      {badge === undefined && subtleBadge !== undefined && (
        <span className="absolute -top-0.5 -end-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#4a7c59] text-white text-[9px] font-bold flex items-center justify-center ring-1 ring-[#fffcf7]">
          {subtleBadge}
        </span>
      )}
    </button>
  );
};
