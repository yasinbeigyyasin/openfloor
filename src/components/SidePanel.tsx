import React, { useEffect, useRef, useState } from 'react';
import {
  Footprints,
  Hand,
  Headphones,
  Lock,
  Megaphone,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ChatMessage, ChatScope, PeerState, UserStatus } from '../../shared/protocol';
import type { AcousticLink } from '../engine/geometry';
import type { DemoSourceDef, MapZone } from '../maps/types';
import { toFaDigits, type Locale, type Translations } from '../i18n/translations';

export interface PeerListItem {
  peer: PeerState;
  link: AcousticLink;
  volume: number;
  zoneName: string | null;
}

export interface DemoListItem {
  def: DemoSourceDef;
  link: AcousticLink;
  speaking: boolean;
  volume: number;
}

interface SidePanelProps {
  locale: Locale;
  t: Translations;
  tab: 'people' | 'chat';
  onTabChange: (tab: 'people' | 'chat') => void;
  onClose: () => void;
  self: {
    id: string;
    name: string;
    color: string;
    emoji: string;
    status: UserStatus;
    micOn: boolean;
  };
  currentZone: MapZone | null;
  peers: PeerListItem[];
  demoEnabled: boolean;
  demoItems: DemoListItem[];
  messages: ChatMessage[];
  chatScope: ChatScope;
  onChatScopeChange: (scope: ChatScope) => void;
  onSendChat: (text: string, scope: ChatScope) => void;
  onStatusChange: (status: UserStatus) => void;
  onWalkTo: (x: number, y: number) => void;
  onWave: (peerId: string) => void;
  onPeerVolume: (id: string, vol: number) => void;
  onDemoVolume: (id: string, vol: number) => void;
  onEnableDemo: () => void;
  chatInputRef: React.RefObject<HTMLInputElement | null>;
}

export const SidePanel: React.FC<SidePanelProps> = ({
  locale,
  t,
  tab,
  onTabChange,
  onClose,
  self,
  currentZone,
  peers,
  demoEnabled,
  demoItems,
  messages,
  chatScope,
  onChatScopeChange,
  onSendChat,
  onStatusChange,
  onWalkTo,
  onWave,
  onPeerVolume,
  onDemoVolume,
  onEnableDemo,
  chatInputRef,
}) => {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tab === 'chat') {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, tab]);

  const effectiveScope: ChatScope =
    chatScope === 'zone' && currentZone?.kind !== 'private' ? 'nearby' : chatScope;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onSendChat(clean, effectiveScope);
    setDraft('');
  };

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    return locale === 'fa' ? toFaDigits(`${h}:${m}`) : `${h}:${m}`;
  };

  return (
    <aside
      dir={t.dir}
      className="fixed top-16 bottom-22 end-3.5 z-30 w-[calc(100vw-28px)] sm:w-88 glass-strong rounded-3xl flex flex-col overflow-hidden animate-toast-in"
    >
      {/* Header tabs */}
      <div className="p-2.5 border-b border-[#1c1917]/8 flex items-center justify-between gap-2">
        <div className="flex-1 grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#efe9de]">
          <button
            type="button"
            onClick={() => onTabChange('people')}
            className={`py-1.5 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              tab === 'people'
                ? 'bg-[#fffcf7] text-[#1c1917] shadow-xs'
                : 'text-[#6b655d] hover:text-[#1c1917]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{t.panel.peopleTab}</span>
            <span className="text-[10px] opacity-70">
              ({locale === 'fa' ? toFaDigits(peers.length + 1) : peers.length + 1})
            </span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('chat')}
            className={`py-1.5 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              tab === 'chat'
                ? 'bg-[#fffcf7] text-[#1c1917] shadow-xs'
                : 'text-[#6b655d] hover:text-[#1c1917]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{t.panel.chatTab}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-xl hover:bg-[#1c1917]/8 flex items-center justify-center text-[#5c554c] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      {tab === 'people' ? (
        <div className="flex-1 overflow-y-auto soft-scroll p-3 flex flex-col gap-3">
          {/* Self Card */}
          <div className="rounded-2xl bg-[#f5efe5] border border-[#1c1917]/8 p-3 flex flex-col gap-2.5">
            <div className="flex items-center gap-2.5">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0 ring-2 ring-[#1c1917]"
                style={{ backgroundColor: self.color }}
              >
                {self.emoji || Array.from(self.name)[0]?.toUpperCase() || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-bold text-[#1c1917] flex items-center gap-1.5 truncate">
                  <span className="truncate">{self.name}</span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#1c1917] text-[#fffcf7]">
                    {t.panel.you}
                  </span>
                </div>
                <div className="text-[11px] text-[#6b655d] truncate">
                  {currentZone
                    ? locale === 'fa'
                      ? currentZone.nameFa
                      : currentZone.nameEn
                    : t.panel.emptyZoneTag}
                </div>
              </div>
              {self.micOn ? (
                <Mic className="w-4 h-4 text-[#3fa46b] shrink-0" />
              ) : (
                <MicOff className="w-4 h-4 text-[#b85450] shrink-0" />
              )}
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['available', '#3fa46b', t.panel.statusAvailable],
                  ['busy', '#d95b50', t.panel.statusBusy],
                  ['away', '#d49a3a', t.panel.statusAway],
                ] as const
              ).map(([key, dot, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onStatusChange(key)}
                  className={`py-1 px-1.5 rounded-lg text-[10.5px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                    self.status === key
                      ? 'bg-[#fffcf7] text-[#1c1917] shadow-xs border border-[#1c1917]/10'
                      : 'text-[#6b655d] hover:bg-white/50'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dot }} />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Connected Real Peers */}
          {peers.length > 0 ? (
            <div className="flex flex-col gap-2">
              {peers.map(({ peer, link, volume, zoneName }) => (
                <div
                  key={peer.id}
                  className="rounded-2xl bg-white/80 border border-[#1c1917]/8 p-2.5 flex flex-col gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0 ring-2 ${
                        peer.speaking ? 'ring-[#3fa46b]' : 'ring-white'
                      }`}
                      style={{ backgroundColor: peer.color }}
                    >
                      {peer.emoji || Array.from(peer.name)[0]?.toUpperCase() || '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-[#1c1917] flex items-center gap-1 truncate">
                        <span className="truncate">{peer.name}</span>
                        {peer.handRaised && <span title="Hand raised">✋</span>}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10.5px] text-[#6b655d] mt-0.5 flex-wrap">
                        <RelationPill link={link} t={t} />
                        <span>·</span>
                        <span>
                          {t.panel.metersAway(
                            link.distanceMeters < 10
                              ? Math.round(link.distanceMeters * 10) / 10
                              : Math.round(link.distanceMeters),
                          )}
                        </span>
                        {zoneName && (
                          <>
                            <span>·</span>
                            <span className="truncate max-w-[90px]">{zoneName}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onWalkTo(peer.x, peer.y)}
                        title={t.panel.walkTo}
                        className="w-7 h-7 rounded-lg bg-[#f2ece2] hover:bg-[#e7dfd1] text-[#3a342e] flex items-center justify-center transition cursor-pointer"
                      >
                        <Footprints className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onWave(peer.id)}
                        title={t.panel.wave}
                        className="w-7 h-7 rounded-lg bg-[#f2ece2] hover:bg-[#e7dfd1] text-[#3a342e] flex items-center justify-center transition cursor-pointer"
                      >
                        <Hand className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Pan telemetry & individual volume slider */}
                  <div className="flex items-center gap-2 pt-0.5">
                    {volume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#9c9489] shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#6b655d] shrink-0" />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={volume}
                      onChange={(e) => onPeerVolume(peer.id, Number(e.target.value))}
                      className="studio-slider flex-1"
                    />
                    <EarMeter link={link} t={t} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#1c1917]/15 bg-white/45 p-4 text-center flex flex-col items-center gap-2">
              <Users className="w-6 h-6 text-[#9c9489]" />
              <div className="text-xs font-semibold text-[#3a342e]">{t.panel.noOthersTitle}</div>
              <p className="text-[11px] text-[#6b655d] leading-relaxed">{t.panel.noOthersDesc}</p>
              {!demoEnabled && (
                <button
                  type="button"
                  onClick={onEnableDemo}
                  className="mt-1 px-3 py-1.5 rounded-xl bg-[#d97757] hover:bg-[#c56545] text-white text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t.panel.enableDemoCta}</span>
                </button>
              )}
            </div>
          )}

          {/* Demo Spatial Audio Beacons section */}
          {demoEnabled && demoItems.length > 0 && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[#8c4b32]">
                <Headphones className="w-3.5 h-3.5 text-[#d97757]" />
                <span>{t.topbar.demoActive}</span>
              </div>

              {demoItems.map(({ def, link, speaking, volume }) => (
                <div
                  key={def.id}
                  className="rounded-2xl bg-[#fbf5ec] border border-[#d97757]/20 p-2.5 flex flex-col gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-sm shrink-0 ring-2 ${
                        speaking && link.audible
                          ? link.occludedCount > 0
                            ? 'ring-[#c47a2a]'
                            : 'ring-[#3fa46b]'
                          : 'ring-white'
                      }`}
                      style={{ backgroundColor: def.color }}
                    >
                      {def.emoji}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-[#1c1917] truncate">
                        {locale === 'fa' ? def.nameFa : def.nameEn}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] text-[#6b655d] mt-0.5 flex-wrap">
                        <RelationPill link={link} t={t} />
                        <span>·</span>
                        <span>
                          {t.panel.metersAway(
                            link.distanceMeters < 10
                              ? Math.round(link.distanceMeters * 10) / 10
                              : Math.round(link.distanceMeters),
                          )}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onWalkTo(def.x, def.y)}
                      title={t.panel.walkTo}
                      className="px-2 py-1 rounded-lg bg-white hover:bg-[#f2e8da] border border-[#1c1917]/10 text-[10.5px] font-semibold text-[#3a342e] flex items-center gap-1 transition cursor-pointer shrink-0"
                    >
                      <Footprints className="w-3 h-3 text-[#d97757]" />
                      <span>{t.toasts.walkToPerson}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <Volume2 className="w-3.5 h-3.5 text-[#8c7e6e] shrink-0" />
                    <input
                      type="range"
                      min={0}
                      max={1.8}
                      step={0.05}
                      value={volume}
                      onChange={(e) => onDemoVolume(def.id, Number(e.target.value))}
                      className="studio-slider flex-1"
                    />
                    <EarMeter link={link} t={t} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Scoped Chat Tab */
        <div className="flex-1 flex flex-col min-h-0">
          {/* Scope segmented bar */}
          <div className="px-3 pt-2.5 pb-2 border-b border-[#1c1917]/6 flex flex-col gap-1.5">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#efe9de]">
              {(
                [
                  ['nearby', t.panel.scopeNearby, false],
                  ['zone', t.panel.scopeZone, currentZone?.kind !== 'private'],
                  ['all', t.panel.scopeAll, false],
                ] as const
              ).map(([scope, label, disabled]) => (
                <button
                  key={scope}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChatScopeChange(scope)}
                  className={`py-1 px-1.5 rounded-lg text-[11px] font-semibold transition ${
                    disabled
                      ? 'opacity-40 cursor-not-allowed text-[#6b655d]'
                      : effectiveScope === scope
                        ? 'bg-[#1c1917] text-[#fffcf7] shadow-xs cursor-pointer'
                        : 'text-[#5c554c] hover:text-[#1c1917] cursor-pointer'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="text-[10.5px] text-[#6b655d] px-1">
              {effectiveScope === 'zone'
                ? t.panel.zoneOnlyTip
                : effectiveScope === 'all'
                  ? t.panel.everyoneTip
                  : t.panel.nearbyOnlyTip}
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto soft-scroll p-3 flex flex-col gap-2.5">
            {messages.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-[#8a8277]">
                {t.panel.noMessages}
              </div>
            ) : (
              messages.map((m) => {
                const mine = m.senderId === self.id;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col gap-0.5 max-w-[88%] ${
                      mine ? 'self-end items-end' : 'self-start items-start'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 px-1 text-[10px] text-[#6b655d]">
                      {!mine && (
                        <span className="font-semibold text-[#3a342e]">{m.senderName}</span>
                      )}
                      <span className="px-1.5 py-0.5 rounded-full bg-[#efe9de] text-[9.5px] font-medium leading-none">
                        {m.scope === 'zone'
                          ? t.panel.scopeZone
                          : m.scope === 'all'
                            ? t.panel.scopeAll
                            : t.panel.scopeNearby}
                      </span>
                      <span>{formatTime(m.timestamp)}</span>
                    </div>
                    <div
                      className={`rounded-2xl px-3 py-2 text-xs leading-relaxed break-words ${
                        mine
                          ? 'bg-[#1c1917] text-[#fffcf7] rounded-ee-md'
                          : 'bg-white/95 border border-[#1c1917]/8 text-[#1c1917] rounded-es-md'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 border-t border-[#1c1917]/8 flex items-center gap-2 bg-[#faf6f0]/70"
          >
            <input
              ref={chatInputRef}
              type="text"
              maxLength={500}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                effectiveScope === 'zone'
                  ? t.panel.chatPlaceholderZone
                  : effectiveScope === 'all'
                    ? t.panel.chatPlaceholderAll
                    : t.panel.chatPlaceholderNearby
              }
              className="flex-1 min-w-0 rounded-xl bg-white border border-[#1c1917]/12 px-3 py-2 text-xs text-[#1c1917] placeholder:text-[#9c9489] focus:outline-none focus:border-[#d97757]"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              title={t.panel.send}
              className="w-9 h-9 rounded-xl bg-[#d97757] hover:bg-[#c56545] disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </aside>
  );
};

const RelationPill: React.FC<{ link: AcousticLink; t: Translations }> = ({ link, t }) => {
  if (link.relation === 'same_private') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[#2c6b43] font-semibold">
        <Lock className="w-2.5 h-2.5" />
        {t.panel.sameRoom}
      </span>
    );
  }
  if (link.relation === 'stage_broadcast') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[#b54d2b] font-semibold">
        <Megaphone className="w-2.5 h-2.5" />
        {t.panel.broadcast}
      </span>
    );
  }
  if (link.relation === 'open_muffled') {
    return (
      <span className="text-[#b06a1d] font-semibold">
        {t.panel.muffled} ({Math.round(link.filterHz)}Hz)
      </span>
    );
  }
  if (link.relation === 'open_clear') {
    return <span className="text-[#2e8b7a] font-semibold">{t.panel.audible}</span>;
  }
  return <span className="text-[#8f877c]">{t.panel.silent}</span>;
};

const EarMeter: React.FC<{ link: AcousticLink; t: Translations }> = ({ link, t }) => {
  if (!link.audible) {
    return (
      <span className="text-[10px] font-medium text-[#9c9489] w-12 text-center shrink-0">
        —
      </span>
    );
  }
  const label =
    link.panHint < -0.25
      ? `◀ ${t.telemetry.left}`
      : link.panHint > 0.25
        ? `${t.telemetry.right} ▶`
        : t.telemetry.center;
  const pct = Math.round(link.gain * 100);
  return (
    <span
      dir="ltr"
      title={`Gain: ${pct}%`}
      className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-[#efe9de] text-[#474139] shrink-0 min-w-[46px] text-center"
    >
      {label}
    </span>
  );
};
