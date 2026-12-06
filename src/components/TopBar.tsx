import React, { useState } from 'react';
import {
  Box,
  Check,
  Hammer,
  Headphones,
  Languages,
  Link2,
  Lock,
  Map as MapIcon,
  Megaphone,
  Users,
  Wifi,
  WifiOff,
  Compass,
} from 'lucide-react';
import type { MapZone } from '../maps/types';
import type { Locale, Translations } from '../i18n/translations';

interface TopBarProps {
  locale: Locale;
  t: Translations;
  roomId: string;
  currentZone: MapZone | null;
  totalOnline: number;
  connectionStatus: 'connected' | 'reconnecting' | 'offline';
  demoEnabled: boolean;
  buildMode: boolean;
  is3D: boolean;
  webglSupported: boolean;
  onToggleBuildMode: () => void;
  onToggle3D: () => void;
  onCopyInvite: () => void;
  onToggleLocale: () => void;
  onOpenPeople: () => void;
  onToggleDemo: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  locale,
  t,
  roomId,
  currentZone,
  totalOnline,
  connectionStatus,
  demoEnabled,
  buildMode,
  is3D,
  webglSupported,
  onToggleBuildMode,
  onToggle3D,
  onCopyInvite,
  onToggleLocale,
  onOpenPeople,
  onToggleDemo,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    onCopyInvite();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const zoneName = currentZone
    ? locale === 'fa'
      ? currentZone.nameFa
      : currentZone.nameEn
    : t.topbar.openFloor;

  return (
    <div className="pointer-events-none fixed top-3.5 inset-x-3.5 z-30 flex items-center justify-between gap-2 flex-wrap">
      {/* Start: Brand + Room + Invite */}
      <div className="pointer-events-auto glass-panel rounded-2xl px-2.5 py-1.5 flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-[#1c1917] flex items-center justify-center shrink-0">
          <svg viewBox="0 0 32 32" className="w-4 h-4" fill="none">
            <circle cx="16" cy="16" r="10.5" stroke="#d97757" strokeWidth="2" strokeDasharray="3 3" opacity="0.85" />
            <circle cx="16" cy="16" r="5.5" stroke="#f5efe6" strokeWidth="1.8" />
            <circle cx="16" cy="16" r="2.6" fill="#d97757" />
          </svg>
        </div>
        <div className="hidden sm:flex flex-col leading-tight pe-1">
          <span className="text-xs font-bold text-[#1c1917]">{t.brand}</span>
          <span className="text-[10.5px] text-[#6b655d] font-medium" dir="ltr">
            /{roomId}
          </span>
        </div>

        <span className="hidden sm:block w-px h-5 bg-[#1c1917]/10" />

        <button
          type="button"
          onClick={handleCopy}
          className={`px-2.5 py-1.5 rounded-xl text-[11.5px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
            copied
              ? 'bg-[#3fa46b] text-white'
              : 'bg-[#f2ece2] hover:bg-[#e7dfd1] text-[#1c1917]'
          }`}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5 text-[#d97757]" />}
          <span className={copied ? 'inline' : 'hidden sm:inline'}>
            {copied ? t.topbar.copied : t.topbar.copyInvite}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleBuildMode}
          title={`${t.builder.toggleBtn} (B)`}
          className={`px-2.5 py-1.5 rounded-xl text-[11.5px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
            buildMode
              ? 'bg-[#d97757] text-white shadow-xs'
              : 'bg-[#1c1917] text-[#fffcf7] hover:bg-[#322d29]'
          }`}
        >
          <Hammer className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {buildMode ? t.builder.doneBtn : t.builder.toggleBtn}
          </span>
        </button>

        {webglSupported && (
          <button
            type="button"
            onClick={onToggle3D}
            title={is3D ? t.telemetry.view2D : t.telemetry.view3D}
            className="px-2 py-1.5 rounded-xl text-[11px] font-bold bg-[#f2ece2] hover:bg-[#e7dfd1] text-[#3f3933] flex items-center gap-1 transition cursor-pointer"
          >
            {is3D ? <Box className="w-3.5 h-3.5 text-[#4a7c59]" /> : <MapIcon className="w-3.5 h-3.5 text-[#6b655d]" />}
            <span>{is3D ? '3D' : '2D'}</span>
          </button>
        )}
      </div>

      {/* Center: Live Acoustic Zone Indicator */}
      <div
        className={`pointer-events-auto rounded-full px-3.5 py-1.5 text-xs font-semibold flex items-center gap-2 border shadow-sm backdrop-blur-md transition-all ${
          currentZone?.kind === 'private'
            ? 'bg-[#e7f2ea]/95 border-[#4a7c59]/40 text-[#284d34]'
            : currentZone?.kind === 'stage'
              ? 'bg-[#fcece6]/95 border-[#d97757]/50 text-[#8c3a20]'
              : 'glass-panel text-[#3c362f]'
        }`}
      >
        {currentZone?.kind === 'private' ? (
          <Lock className="w-3.5 h-3.5 text-[#4a7c59]" />
        ) : currentZone?.kind === 'stage' ? (
          <Megaphone className="w-3.5 h-3.5 text-[#d97757]" />
        ) : (
          <Compass className="w-3.5 h-3.5 text-[#6b655d]" />
        )}
        <span>{zoneName}</span>
        {currentZone?.kind === 'private' && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#4a7c59] text-white">
            {t.topbar.privateBadge}
          </span>
        )}
        {currentZone?.kind === 'stage' && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#d97757] text-white">
            {t.topbar.stageBadge}
          </span>
        )}
      </div>

      {/* End: Demo chip, People count, Connection, Locale */}
      <div className="pointer-events-auto flex items-center gap-1.5">
        {demoEnabled && (
          <button
            type="button"
            onClick={onToggleDemo}
            title={t.telemetry.demoStop}
            className="hidden md:flex items-center gap-1.5 rounded-full bg-[#fdf1e8]/95 border border-[#d97757]/35 px-3 py-1.5 text-[11px] font-semibold text-[#9a4629] hover:bg-[#fae5d6] transition cursor-pointer shadow-xs"
          >
            <Headphones className="w-3.5 h-3.5 text-[#d97757]" />
            <span>{t.topbar.demoActive}</span>
          </button>
        )}

        <div className="glass-panel rounded-2xl px-2 py-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenPeople}
            className="px-2 py-1 rounded-xl hover:bg-[#1c1917]/6 text-xs font-semibold text-[#1c1917] flex items-center gap-1.5 transition cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#4a7c59]" />
            <span>{t.topbar.peopleCount(totalOnline)}</span>
          </button>

          <span
            title={
              connectionStatus === 'connected'
                ? t.topbar.connected
                : connectionStatus === 'reconnecting'
                  ? t.topbar.reconnecting
                  : t.topbar.offline
            }
            className={`w-6 h-6 rounded-lg flex items-center justify-center ${
              connectionStatus === 'connected'
                ? 'text-[#3fa46b]'
                : connectionStatus === 'reconnecting'
                  ? 'text-[#d49a3a] animate-pulse'
                  : 'text-[#b85450]'
            }`}
          >
            {connectionStatus === 'offline' ? (
              <WifiOff className="w-3.5 h-3.5" />
            ) : (
              <Wifi className="w-3.5 h-3.5" />
            )}
          </span>

          <span className="w-px h-4 bg-[#1c1917]/10" />

          <button
            type="button"
            onClick={onToggleLocale}
            className="px-2 py-1 rounded-xl hover:bg-[#1c1917]/6 text-[11px] font-semibold text-[#4a443c] flex items-center gap-1 transition cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{locale === 'fa' ? 'EN' : 'FA'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
