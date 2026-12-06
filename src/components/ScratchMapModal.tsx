import React, { useRef, useState } from 'react';
import {
  Check,
  Fence,
  Hammer,
  Moon,
  Sparkles,
  Square,
  SquareDashed,
  Sun,
  Sunrise,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type { LightingMood } from '../../shared/protocol';
import type { Locale, Translations } from '../i18n/translations';
import type { ScratchGround, ScratchLayout, ScratchMapOptions } from '../maps';

interface ScratchMapModalProps {
  open: boolean;
  locale: Locale;
  t: Translations;
  onClose: () => void;
  onConfirm: (opts: ScratchMapOptions) => void;
  onImportFile?: (rawText: string, fileName?: string) => void;
}

const GROUNDS: Array<{
  id: ScratchGround;
  color: string;
  accent: string;
}> = [
  { id: 'grass', color: '#D8E3C6', accent: '#B8CA9B' },
  { id: 'terrazzo', color: '#F3EFE5', accent: '#DCD2C0' },
  { id: 'stone', color: '#E2DBD0', accent: '#C6BCAE' },
  { id: 'oak', color: '#F1E6D6', accent: '#DBC8AC' },
];

export const ScratchMapModal: React.FC<ScratchMapModalProps> = ({
  open,
  locale,
  t,
  onClose,
  onConfirm,
  onImportFile,
}) => {
  const [title, setTitle] = useState('');
  const [layout, setLayout] = useState<ScratchLayout>('empty');
  const [ground, setGround] = useState<ScratchGround>('grass');
  const [lighting, setLighting] = useState<LightingMood>('day');
  const [includeTestBot, setIncludeTestBot] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const layouts: Array<{
    id: ScratchLayout;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'empty',
      title: t.builder.scratchLayoutEmpty,
      desc: t.builder.scratchLayoutEmptyDesc,
      icon: <SquareDashed className="w-4 h-4" />,
    },
    {
      id: 'fenced_lot',
      title: t.builder.scratchLayoutLot,
      desc: t.builder.scratchLayoutLotDesc,
      icon: <Fence className="w-4 h-4" />,
    },
    {
      id: 'single_shell',
      title: t.builder.scratchLayoutShell,
      desc: t.builder.scratchLayoutShellDesc,
      icon: <Square className="w-4 h-4" />,
    },
  ];

  const groundLabel = (id: ScratchGround) =>
    id === 'grass'
      ? t.builder.scratchGroundGrass
      : id === 'terrazzo'
        ? t.builder.scratchGroundTerrazzo
        : id === 'stone'
          ? t.builder.scratchGroundStone
          : t.builder.scratchGroundOak;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({
      title: title.trim() || (locale === 'fa' ? 'مدرسه سفارشی من' : 'My Custom School'),
      layout,
      ground,
      lighting,
      includeTestBot,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <form
        dir={t.dir}
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="glass-strong w-full max-w-md rounded-3xl shadow-2xl border border-black/10 overflow-hidden animate-toast-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#d97757] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Hammer className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#1c1917] truncate">
                {t.builder.scratchModalTitle}
              </h3>
              <p className="text-[11px] text-[#6b655d] truncate">
                {t.builder.scratchModalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-xl flex items-center justify-center text-[#6b655d] hover:bg-black/5 hover:text-[#1c1917] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75dvh] overflow-y-auto soft-scroll">
          {/* Custom title */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#3f3a34]" htmlFor="of-scratch-name">
              {t.builder.scratchNameLabel}
            </label>
            <input
              id="of-scratch-name"
              type="text"
              maxLength={32}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.builder.scratchNamePlaceholder}
              autoFocus
              className="w-full rounded-xl bg-white/90 border border-[#1c1917]/14 px-3.5 py-2 text-xs text-[#1c1917] placeholder:text-[#9c9489] focus:outline-none focus:border-[#d97757] focus:ring-2 focus:ring-[#d97757]/18"
            />
          </div>

          {/* Starter layout choice */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#3f3a34]">
              {t.builder.scratchLayoutLabel}
            </span>
            <div className="grid grid-cols-1 gap-1.5">
              {layouts.map((item) => {
                const active = layout === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLayout(item.id)}
                    className={`flex items-start gap-2.5 rounded-2xl border p-2.5 text-start transition cursor-pointer ${
                      active
                        ? 'border-[#1c1917] bg-[#1c1917] text-[#fffcf7] shadow-xs'
                        : 'border-[#1c1917]/12 bg-white/80 text-[#1c1917] hover:bg-white'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        active ? 'bg-[#d97757] text-white' : 'bg-[#f1e8dc] text-[#5b5248]'
                      }`}
                    >
                      {item.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold leading-snug">{item.title}</div>
                      <div
                        className={`text-[10.5px] leading-snug mt-0.5 ${
                          active ? 'text-[#e3dbd0]' : 'text-[#6b655d]'
                        }`}
                      >
                        {item.desc}
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 shrink-0 mt-1 text-[#d97757]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Base ground surface */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#3f3a34]">
              {t.builder.scratchGroundLabel}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {GROUNDS.map((g) => {
                const active = ground === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGround(g.id)}
                    className={`flex items-center gap-2 rounded-xl border p-2 text-start transition cursor-pointer ${
                      active
                        ? 'border-[#d97757] bg-[#d97757]/12 font-bold text-[#1c1917]'
                        : 'border-[#1c1917]/12 bg-white/80 text-[#3f3a34] hover:bg-white'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-lg border border-black/15 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${g.color} 55%, ${g.accent} 55%)`,
                      }}
                    />
                    <span className="text-[11px] truncate">{groundLabel(g.id)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lighting mood */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#3f3a34]">
              {t.builder.lightingLabel}
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['day', t.builder.lightDay, <Sun key="d" className="w-3.5 h-3.5" />],
                  ['sunset', t.builder.lightSunset, <Sunrise key="s" className="w-3.5 h-3.5" />],
                  ['night', t.builder.lightNight, <Moon key="n" className="w-3.5 h-3.5" />],
                ] as const
              ).map(([m, label, icon]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLighting(m)}
                  className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition cursor-pointer ${
                    lighting === m
                      ? 'border-[#1c1917] bg-[#1c1917] text-white'
                      : 'border-[#1c1917]/12 bg-white/80 text-[#1c1917] hover:bg-white'
                  }`}
                >
                  {icon}
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Optional acoustic test bot */}
          <label className="flex items-center gap-2.5 rounded-2xl bg-[#f7f1e7] border border-[#1c1917]/10 px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeTestBot}
              onChange={(e) => setIncludeTestBot(e.target.checked)}
              className="w-4 h-4 accent-[#d97757] rounded cursor-pointer"
            />
            <Volume2 className="w-3.5 h-3.5 text-[#d97757] shrink-0" />
            <span className="text-[11px] text-[#3f3a34] leading-snug">
              {t.builder.scratchIncludeBot}
            </span>
          </label>

          {onImportFile && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#d97757]/55 bg-white/80 hover:bg-white hover:border-[#d97757] px-3 py-2 text-[11px] font-semibold text-[#1c1917] transition cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#d97757]" />
                <span>{t.builder.scratchImportFileBtn}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json,.openfloor.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  f.text().then((txt) => onImportFile(txt, f.name)).catch(() => {});
                  e.target.value = '';
                }}
              />
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="flex items-center gap-2 border-t border-[var(--color-border)] bg-black/[0.02] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#1c1917]/14 bg-white/85 px-4 py-2.5 text-xs font-semibold text-[#3f3a34] hover:bg-white cursor-pointer"
          >
            {t.builder.scratchCancel}
          </button>
          <button
            type="submit"
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#d97757] hover:bg-[#c56545] px-4 py-2.5 text-xs font-bold text-white shadow-sm cursor-pointer transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t.builder.scratchCreateBtn}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
