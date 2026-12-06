import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, MicOff, Monitor } from 'lucide-react';
import type { Translations } from '../i18n/translations';

export interface VideoTileItem {
  id: string;
  name: string;
  color: string;
  stream: MediaStream;
  isSelf: boolean;
  micOn: boolean;
  speaking: boolean;
  muffled?: boolean;
}

export interface ScreenShareItem {
  id: string;
  name: string;
  stream: MediaStream;
}

interface VideoStageProps {
  t: Translations;
  tiles: VideoTileItem[];
  screenShare: ScreenShareItem | null;
}

const StreamVideo: React.FC<{
  stream: MediaStream;
  mirror?: boolean;
  className?: string;
}> = ({ stream, mirror, className }) => {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => {});
  }, [stream]);

  return (
    <video
      ref={ref}
      muted
      autoPlay
      playsInline
      className={`${className ?? ''} ${mirror ? '-scale-x-100' : ''}`}
    />
  );
};

export const VideoStage: React.FC<VideoStageProps> = ({ t, tiles, screenShare }) => {
  const [expanded, setExpanded] = useState(false);

  if (tiles.length === 0 && !screenShare) return null;

  return (
    <>
      {/* Nearby webcam strip right below TopBar */}
      {tiles.length > 0 && !expanded && (
        <div className="pointer-events-none fixed top-16 inset-x-4 z-20 flex justify-center">
          <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto max-w-full py-1 px-1">
            {tiles.map((tile) => (
              <div
                key={tile.id}
                className={`relative w-32 h-24 sm:w-36 sm:h-26 rounded-2xl overflow-hidden bg-[#1c1917] shadow-lg shrink-0 transition-all ring-2 ${
                  tile.speaking
                    ? tile.muffled
                      ? 'ring-[#c47a2a]'
                      : 'ring-[#3fa46b]'
                    : 'ring-[#fffcf7]/90'
                }`}
              >
                <StreamVideo
                  stream={tile.stream}
                  mirror={tile.isSelf}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent px-2 py-1 flex items-center justify-between gap-1">
                  <span className="text-[10.5px] font-semibold text-white truncate">
                    {tile.name}
                  </span>
                  {!tile.micOn && <MicOff className="w-3 h-3 text-[#f28b7d] shrink-0" />}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Screen Share floating/expanded card */}
      {screenShare && (
        <div
          className={
            expanded
              ? 'fixed inset-4 z-40 glass-strong rounded-3xl p-3 flex flex-col gap-2'
              : 'fixed top-16 start-4 z-25 w-72 sm:w-96 glass-strong rounded-2xl p-2 flex flex-col gap-1.5'
          }
        >
          <div className="flex items-center justify-between px-1.5 py-0.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1c1917] truncate">
              <Monitor className="w-3.5 h-3.5 text-[#d97757] shrink-0" />
              <span className="truncate">{t.video.sharingScreen(screenShare.name)}</span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? t.video.minimize : t.video.expand}
              className="w-7 h-7 rounded-lg hover:bg-[#1c1917]/8 flex items-center justify-center text-[#3a342e] cursor-pointer"
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div
            className={`relative rounded-xl overflow-hidden bg-[#161412] ${
              expanded ? 'flex-1 min-h-0' : 'aspect-video'
            }`}
          >
            <StreamVideo
              stream={screenShare.stream}
              className="w-full h-full object-contain"
            />
          </div>
        </div>
      )}
    </>
  );
};
