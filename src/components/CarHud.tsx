import React, { useMemo } from 'react';
import {
  Camera,
  Flag,
  Flame,
  Lightbulb,
  LogOut,
  RotateCcw,
  School,
  Timer,
  Trophy,
  Volume2,
} from 'lucide-react';
import { CAR_SPECS, getCarDisplayName, type DrivableCarKind } from '../../shared/carKinds';
import {
  formatLapTime,
  getDriftTrackSpec,
  projectToTrackMinimap,
  type DriftTrackZone,
} from '../engine/driftTrack';
import type { Locale } from '../i18n/translations';

export type CarCamPreset = 'cockpit' | 'hood' | 'chase_near' | 'chase_far';

export interface DrivingCarHudData {
  carKind: DrivableCarKind;
  speedKmh: number;
  rpmNorm: number;
  gearLabel: string;
  driftIntensity: number;
  driftScore: number;
  driftCooldownNorm: number;
  slipAngleDeg: number;
  reversing: boolean;
  braking: boolean;
  handbrake: boolean;
  throttle: number;
  steer: number;
  headlightsOn: boolean;
  camPreset: CarCamPreset;
  hasTrack: boolean;
  inPark: boolean;
  zone: DriftTrackZone;
  lapActive: boolean;
  lapNumber: number;
  currentLapMs: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  lastLapDeltaMs: number | null;
  checkpointsHit: number;
  totalCheckpoints: number;
  lapDriftScore: number;
  bestDriftCombo: number;
  totalDriftScore: number;
  lastBankedDrift: number;
  showBankedPopup: boolean;
  showLapPopup: boolean;
  lastLapWasBest: boolean;
  countdownPhase: 'idle' | '3' | '2' | '1' | 'go';
  selfX: number;
  selfY: number;
  heading: number;
  otherCars: Array<{ id: string; x: number; y: number }>;
}

/** Computes realistic arcade tachometer RPM (0..1) and 5-speed gear indicator for the HUD dial. */
export function computeCarGaugeTelemetry(
  speedMps: number,
  forwardSpeedMps: number,
  maxFwdMps: number,
  reversing: boolean,
  throttle: number,
  handbrake: boolean,
): { rpmNorm: number; gearLabel: string } {
  const absSpd = Math.abs(speedMps);
  if (reversing || forwardSpeedMps < -0.35) {
    const revRpm = Math.min(0.95, 0.2 + (absSpd / 6.5) * 0.68 + throttle * 0.08);
    return { rpmNorm: revRpm, gearLabel: 'R' };
  }
  if (absSpd < 0.22 && throttle < 0.08) {
    return { rpmNorm: 0.14, gearLabel: 'N' };
  }
  const ratio = Math.min(1.22, absSpd / Math.max(10, maxFwdMps));
  const cuts = [0, 0.22, 0.44, 0.68, 0.92, 1.25];
  let gear = 1;
  for (let g = 1; g <= 5; g++) {
    if (ratio >= cuts[g - 1]) gear = g;
  }
  const gMin = cuts[gear - 1];
  const gMax = cuts[gear];
  const inGear = Math.max(0, Math.min(1, (ratio - gMin) / Math.max(0.08, gMax - gMin)));
  const floorRpm = gear === 1 ? 0.2 : 0.34;
  let rpm = floorRpm + inGear * (0.94 - floorRpm);
  if (throttle > 0.2) rpm += 0.06 * throttle;
  if (handbrake && throttle > 0.25 && absSpd > 2.2) rpm = Math.max(rpm, 0.78);
  return { rpmNorm: Math.max(0.12, Math.min(1, rpm)), gearLabel: String(gear) };
}

export function getCamPresetLabel(preset: CarCamPreset, locale: Locale): string {
  const fa = locale === 'fa';
  switch (preset) {
    case 'cockpit':
      return fa ? 'کابین 1P' : 'Cockpit';
    case 'hood':
      return fa ? 'کاپوت' : 'Hood';
    case 'chase_near':
      return fa ? 'تعقیب 3P' : 'Chase';
    case 'chase_far':
      return fa ? 'نمای دور' : 'Far 3P';
  }
}

interface CarHudProps {
  data: DrivingCarHudData;
  locale: Locale;
  is3D: boolean;
  onCycleCamera: () => void;
  onToggleHeadlights: () => void;
  onHornChange: (on: boolean) => void;
  onTeleportToTrack: () => void;
  onStartRaceCountdown: () => void;
  onResetCar: () => void;
  onReturnToSchool: () => void;
  onExitCar: () => void;
}

function getDriftMultiplier(score: number): number {
  if (score >= 1600) return 5;
  if (score >= 950) return 4;
  if (score >= 500) return 3;
  if (score >= 220) return 2;
  return 1;
}

function formatDeltaMs(deltaMs: number): string {
  const sign = deltaMs <= 0 ? '-' : '+';
  return `${sign}${(Math.abs(deltaMs) / 1000).toFixed(2)}s`;
}

/** Lightweight SVG Track Radar Minimap rendered inside the Drift & Race Park. */
const TrackMinimap: React.FC<{
  selfX: number;
  selfY: number;
  heading: number;
  checkpointsHit: number;
  lapActive: boolean;
  otherCars: Array<{ id: string; x: number; y: number }>;
  locale: Locale;
}> = ({ selfX, selfY, heading, checkpointsHit, lapActive, otherCars, locale }) => {
  const { loopPath, padU, padV, padRx, padRy, startPt, gatePt, cpPts } = useMemo(() => {
    const spec = getDriftTrackSpec();
    const w = 132;
    const h = 148;
    const padX = 10;
    const padY = 10;
    const mapU = (u: number) => padX + u * (w - padX * 2);
    const mapV = (v: number) => padY + v * (h - padY * 2);
    const d =
      spec.minimapPoints
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${mapU(p.u).toFixed(1)},${mapV(p.v).toFixed(1)}`)
        .join(' ') + ' Z';
    const sp = projectToTrackMinimap(spec.skidpad.cx, spec.skidpad.cy);
    const st = projectToTrackMinimap(spec.startLine.x, spec.startLine.y);
    const gt = projectToTrackMinimap(spec.schoolGate.x, spec.schoolGate.cy);
    return {
      loopPath: d,
      padU: mapU(sp.u),
      padV: mapV(sp.v),
      padRx: (spec.skidpad.radiusPx / spec.minimapBounds.spanX) * (w - padX * 2),
      padRy: (spec.skidpad.radiusPx / spec.minimapBounds.spanY) * (h - padY * 2),
      startPt: { x: mapU(st.u), y: mapV(st.v) },
      gatePt: { x: mapU(gt.u), y: mapV(gt.v) },
      cpPts: spec.checkpoints.map((cp) => {
        const p = projectToTrackMinimap(cp.x, cp.y);
        return { x: mapU(p.u), y: mapV(p.v), idx: cp.index };
      }),
    };
  }, []);

  const w = 132;
  const h = 148;
  const padX = 10;
  const padY = 10;
  const me = projectToTrackMinimap(selfX, selfY);
  const meX = padX + me.u * (w - padX * 2);
  const meY = padY + me.v * (h - padY * 2);
  const deg = (heading * 180) / Math.PI;

  return (
    <div className="pointer-events-none fixed bottom-20 left-4 z-30 hidden flex-col items-center gap-1 rounded-2xl border border-white/15 bg-slate-950/76 p-2 shadow-2xl backdrop-blur-xl sm:flex">
      <div className="flex w-full items-center justify-between px-1 text-[9.5px] font-bold tracking-wide text-white/65">
        <span>{locale === 'fa' ? 'نقشه پیست' : 'TRACK'}</span>
        <span dir="ltr" className="text-amber-300/90">
          384m
        </span>
      </div>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
        {/* Access bridge line from school gate to circuit & skidpad */}
        <line
          x1={gatePt.x}
          y1={gatePt.y}
          x2={padU}
          y2={padV}
          stroke="rgba(148,163,184,0.45)"
          strokeWidth={5.5}
          strokeLinecap="round"
        />
        {/* South skidpad bridge */}
        <line
          x1={padU}
          y1={padV}
          x2={padU}
          y2={h - 24}
          stroke="rgba(148,163,184,0.35)"
          strokeWidth={4.5}
        />
        {/* Circular Donut Drift Arena */}
        <ellipse
          cx={padU}
          cy={padV}
          rx={padRx}
          ry={padRy}
          fill="rgba(51,65,85,0.85)"
          stroke="rgba(251,191,36,0.55)"
          strokeWidth={1.2}
        />
        <circle cx={padU} cy={padV} r={2.2} fill="#EF4444" />

        {/* Main circuit outline + asphalt fill */}
        <path
          d={loopPath}
          fill="none"
          stroke="rgba(239,68,68,0.55)"
          strokeWidth={10.5}
          strokeLinejoin="round"
        />
        <path
          d={loopPath}
          fill="none"
          stroke="#475569"
          strokeWidth={7.5}
          strokeLinejoin="round"
        />
        <path
          d={loopPath}
          fill="none"
          stroke="rgba(248,250,252,0.28)"
          strokeWidth={1}
          strokeDasharray="3 4"
        />

        {/* School gate marker */}
        <rect x={gatePt.x - 3} y={gatePt.y - 5} width={4} height={10} rx={1} fill="#F59E0B" />

        {/* Checkpoints */}
        {cpPts.map((cp) => {
          const cleared = lapActive && cp.idx < checkpointsHit;
          const isNext = lapActive && cp.idx === checkpointsHit;
          return (
            <circle
              key={cp.idx}
              cx={cp.x}
              cy={cp.y}
              r={isNext ? 3.2 : 2}
              fill={cleared ? '#22C55E' : isNext ? '#38BDF8' : 'rgba(255,255,255,0.35)'}
              stroke={isNext ? '#FFFFFF' : 'none'}
              strokeWidth={1}
            />
          );
        })}

        {/* Start/Finish bar */}
        <rect
          x={startPt.x - 5.5}
          y={startPt.y - 1.8}
          width={11}
          height={3.6}
          rx={1}
          fill="#FFFFFF"
          stroke="#0F172A"
          strokeWidth={0.8}
        />

        {/* Other vehicles */}
        {otherCars.map((oc) => {
          const op = projectToTrackMinimap(oc.x, oc.y);
          if (op.u < -0.04 || op.u > 1.04 || op.v < -0.04 || op.v > 1.04) return null;
          return (
            <circle
              key={oc.id}
              cx={padX + op.u * (w - padX * 2)}
              cy={padY + op.v * (h - padY * 2)}
              r={3}
              fill="#38BDF8"
              stroke="#0F172A"
              strokeWidth={1}
            />
          );
        })}

        {/* Local player directional arrow */}
        <g transform={`translate(${meX.toFixed(1)}, ${meY.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
          <circle r={6.5} fill="rgba(251,191,36,0.22)" />
          <polygon points="6.2,0 -4.2,-4 -2.2,0 -4.2,4" fill="#FACC15" stroke="#0F172A" strokeWidth={0.9} />
        </g>
      </svg>
    </div>
  );
};

/** Circular arc path helper for the SVG tachometer ring (degrees clockwise from 12 o'clock). */
function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const rad = (d: number) => ((d - 90) * Math.PI) / 180;
  const sx = cx + r * Math.cos(rad(startDeg));
  const sy = cy + r * Math.sin(rad(startDeg));
  const ex = cx + r * Math.cos(rad(endDeg));
  const ey = cy + r * Math.sin(rad(endDeg));
  const large = endDeg - startDeg <= 180 ? 0 : 1;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

export const CarHud: React.FC<CarHudProps> = ({
  data,
  locale,
  is3D,
  onCycleCamera,
  onToggleHeadlights,
  onHornChange,
  onTeleportToTrack,
  onStartRaceCountdown,
  onResetCar,
  onReturnToSchool,
  onExitCar,
}) => {
  const fa = locale === 'fa';
  const spec = CAR_SPECS[data.carKind];
  const carTitle = getCarDisplayName(data.carKind, locale);

  // Tachometer arc: -125° to +125° (250° sweep)
  const arcStart = -125;
  const arcEnd = 125;
  const arcSpan = arcEnd - arcStart;
  const activeEnd = arcStart + Math.max(0.02, Math.min(1, data.rpmNorm)) * arcSpan;
  const isRedline = data.rpmNorm >= 0.86;
  const isDrifting = data.driftIntensity > 0.22;
  const showDriftBadge = isDrifting || data.driftScore > 0;
  const driftMult = getDriftMultiplier(data.driftScore);

  const zoneLabel =
    data.zone === 'circuit'
      ? fa
        ? 'پیست مسابقه'
        : 'RACE CIRCUIT'
      : data.zone === 'skidpad'
        ? fa
          ? 'میدان دریفت و دونات'
          : 'DRIFT ARENA'
        : data.zone === 'access'
          ? fa
            ? 'ورودی پیست'
            : 'PIT LANE'
          : fa
            ? 'حاشیه چمن'
            : 'OFF TRACK';

  const zoneColor =
    data.zone === 'circuit'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
      : data.zone === 'skidpad'
        ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
        : data.zone === 'access'
          ? 'bg-sky-500/20 text-sky-300 border-sky-400/35'
          : 'bg-white/10 text-white/70 border-white/15';

  return (
    <>
      {/* 1. F1-style 3-2-1-GO Race Start Countdown Overlay */}
      {data.countdownPhase !== 'idle' && (
        <div className="pointer-events-none fixed inset-0 z-40 flex flex-col items-center justify-center gap-4">
          <div className="flex items-center gap-3 rounded-2xl border border-white/20 bg-slate-950/88 px-6 py-3.5 shadow-2xl backdrop-blur-xl">
            {[0, 1, 2, 3, 4].map((idx) => {
              const isGo = data.countdownPhase === 'go';
              const litRed =
                (data.countdownPhase === '3' && idx < 2) ||
                (data.countdownPhase === '2' && idx < 4) ||
                data.countdownPhase === '1';
              return (
                <div
                  key={idx}
                  className={`h-7 w-7 rounded-full border transition-all duration-150 ${
                    isGo
                      ? 'scale-110 border-emerald-300 bg-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.95)]'
                      : litRed
                        ? 'scale-105 border-red-300 bg-red-500 shadow-[0_0_22px_rgba(239,68,68,0.95)]'
                        : 'border-white/15 bg-slate-800'
                  }`}
                />
              );
            })}
          </div>
          <div
            dir="ltr"
            className={`text-7xl font-black tracking-tight drop-shadow-[0_6px_28px_rgba(0,0,0,0.8)] transition-transform duration-150 ${
              data.countdownPhase === 'go' ? 'scale-110 text-emerald-400' : 'text-white'
            }`}
          >
            {data.countdownPhase === 'go' ? (fa ? 'برو! GO!' : 'GO!') : data.countdownPhase}
          </div>
        </div>
      )}

      {/* 2. Top-Center Dynamic Drift Combo & Lap Completion Banner */}
      <div className="pointer-events-none fixed top-16 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2">
        {showDriftBadge && (
          <div
            className={`flex min-w-[205px] flex-col items-center gap-1 rounded-2xl border px-4 py-2 shadow-2xl backdrop-blur-xl transition-transform duration-150 ${
              isDrifting
                ? 'scale-105 border-orange-300/60 bg-gradient-to-br from-orange-600/88 via-red-600/85 to-rose-700/88 text-white'
                : 'border-amber-300/45 bg-slate-950/82 text-amber-200'
            }`}
          >
            <div className="flex w-full items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1 text-[11px] font-black tracking-wider uppercase">
                <Flame className={`h-3.5 w-3.5 ${isDrifting ? 'animate-pulse text-yellow-200' : 'text-amber-400'}`} />
                {fa ? 'دریفت' : 'DRIFT'}
              </span>
              <div className="flex items-center gap-1.5" dir="ltr">
                {data.slipAngleDeg >= 8 && (
                  <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white/90">
                    {data.slipAngleDeg}°
                  </span>
                )}
                <span className="rounded-md bg-amber-300 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                  ×{driftMult}
                </span>
              </div>
            </div>
            <div dir="ltr" className="text-2xl font-black leading-none tabular-nums tracking-tight text-white">
              +{data.driftScore.toLocaleString('en-US')}
            </div>
            {/* Combo hold decay bar */}
            <div className="h-1 w-full overflow-hidden rounded-full bg-black/35">
              <div
                className={`h-full rounded-full transition-all duration-75 ${
                  isDrifting ? 'bg-yellow-200' : 'bg-amber-400'
                }`}
                style={{ width: `${Math.round((isDrifting ? 1 : data.driftCooldownNorm) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {!showDriftBadge && data.showBankedPopup && data.lastBankedDrift > 0 && (
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/50 bg-emerald-950/86 px-4 py-1.5 text-xs font-extrabold text-emerald-200 shadow-xl backdrop-blur-md">
            <Trophy className="h-3.5 w-3.5 text-amber-300" />
            <span dir="ltr" className="tabular-nums text-white">
              +{data.lastBankedDrift.toLocaleString('en-US')}
            </span>
            <span>{fa ? 'امتیاز دریفت ثبت شد!' : 'DRIFT BANKED!'}</span>
          </div>
        )}

        {data.showLapPopup && data.lastLapMs !== null && (
          <div
            className={`inline-flex items-center gap-2.5 rounded-full border px-4 py-1.5 text-xs font-black shadow-2xl backdrop-blur-xl ${
              data.lastLapWasBest
                ? 'border-amber-300/65 bg-gradient-to-r from-amber-500/90 to-yellow-500/90 text-slate-950'
                : 'border-white/25 bg-slate-950/88 text-white'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            <span>
              {data.lastLapWasBest
                ? fa
                  ? 'رکورد جدید دور!'
                  : 'NEW BEST LAP!'
                : fa
                  ? `پایان دور ${Math.max(1, data.lapNumber - 1)}`
                  : `LAP ${Math.max(1, data.lapNumber - 1)}`}
            </span>
            <span dir="ltr" className="font-mono text-sm tabular-nums">
              {formatLapTime(data.lastLapMs)}
            </span>
            {data.lastLapDeltaMs !== null && (
              <span
                dir="ltr"
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                  data.lastLapDeltaMs <= 0
                    ? 'bg-emerald-900/80 text-emerald-200'
                    : 'bg-rose-900/80 text-rose-200'
                }`}
              >
                {formatDeltaMs(data.lastLapDeltaMs)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 3. Top-Left Motorsport Lap & Drift Telemetry Panel (visible inside Drift & Race Park) */}
      {data.inPark && (
        <div className="pointer-events-none fixed top-18 left-4 z-30 flex w-56 flex-col gap-2 rounded-2xl border border-white/15 bg-slate-950/78 p-3 text-white shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${zoneColor}`}>
              <Flag className="h-2.5 w-2.5" />
              {zoneLabel}
            </span>
            <span dir="ltr" className="text-[11px] font-black tracking-wide text-white/80">
              {data.lapActive ? `LAP ${data.lapNumber}` : fa ? 'آزاد' : 'FREE'}
            </span>
          </div>

          {/* Live stopwatch */}
          <div className="flex items-center justify-between rounded-xl bg-white/[0.06] px-2.5 py-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-white/60">
              <Timer className="h-3 w-3 text-sky-400" />
              {fa ? 'زمان دور' : 'LAP TIME'}
            </span>
            <span
              dir="ltr"
              className={`font-mono text-base font-black tabular-nums ${
                data.lapActive ? 'text-white' : 'text-white/45'
              }`}
            >
              {data.lapActive ? formatLapTime(data.currentLapMs) : '00:00.00'}
            </span>
          </div>

          {/* 6-sector checkpoint progress pips */}
          {data.lapActive && (
            <div className="flex items-center gap-1" dir="ltr">
              {Array.from({ length: data.totalCheckpoints }).map((_, i) => (
                <div
                  key={i}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    i < data.checkpointsHit
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]'
                      : i === data.checkpointsHit
                        ? 'bg-sky-400/75'
                        : 'bg-white/12'
                  }`}
                />
              ))}
              <span className="ms-1 text-[9.5px] font-bold tabular-nums text-white/60">
                {data.checkpointsHit}/{data.totalCheckpoints}
              </span>
            </div>
          )}

          {/* Best Lap & Best Drift stats */}
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="rounded-lg bg-white/[0.04] px-2 py-1">
              <div className="text-white/50">{fa ? 'بهترین دور' : 'BEST LAP'}</div>
              <div dir="ltr" className="font-mono font-extrabold tabular-nums text-amber-300">
                {formatLapTime(data.bestLapMs)}
              </div>
            </div>
            <div className="rounded-lg bg-white/[0.04] px-2 py-1">
              <div className="text-white/50">{fa ? 'رکورد دریفت' : 'BEST DRIFT'}</div>
              <div dir="ltr" className="font-mono font-extrabold tabular-nums text-orange-300">
                {data.bestDriftCombo > 0 ? data.bestDriftCombo.toLocaleString('en-US') : '--'}
              </div>
            </div>
          </div>

          {!data.lapActive && data.zone === 'circuit' && (
            <div className="text-center text-[10px] text-white/55">
              {fa ? 'از خط استارت رد شوید تا تایمر شروع شود' : 'Cross START/FINISH to begin lap timer'}
            </div>
          )}
        </div>
      )}

      {/* 4. Bottom-Left Live SVG Track Radar Minimap */}
      {data.inPark && (
        <TrackMinimap
          selfX={data.selfX}
          selfY={data.selfY}
          heading={data.heading}
          checkpointsHit={data.checkpointsHit}
          lapActive={data.lapActive}
          otherCars={data.otherCars}
          locale={locale}
        />
      )}

      {/* 5. Bottom-Right Sporty Tachometer + Digital Speedometer Dial */}
      <div
        dir="ltr"
        className="pointer-events-none fixed right-4 bottom-20 z-30 flex flex-col items-end gap-1.5"
      >
        <div className="relative flex h-[156px] w-[164px] flex-col items-center justify-center rounded-3xl border border-white/16 bg-slate-950/82 shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur-xl">
          {/* Subtle top badge with vehicle model name */}
          <div className="absolute top-2.5 flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[9.5px] font-extrabold tracking-wide text-white/85">
            <span>{spec.icon}</span>
            <span dir={fa ? 'rtl' : 'ltr'}>{carTitle}</span>
          </div>

          {/* SVG RPM Gauge Arc */}
          <svg width="144" height="122" viewBox="0 0 144 122" className="mt-2">
            <defs>
              <linearGradient id="carRpmGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="55%" stopColor="#34D399" />
                <stop offset="80%" stopColor="#FBBF24" />
                <stop offset="100%" stopColor="#EF4444" />
              </linearGradient>
            </defs>
            {/* Track arc background */}
            <path
              d={describeArc(72, 72, 54, arcStart, arcEnd)}
              fill="none"
              stroke="rgba(255,255,255,0.11)"
              strokeWidth={9}
              strokeLinecap="round"
            />
            {/* Redline accent zone */}
            <path
              d={describeArc(72, 72, 54, arcStart + arcSpan * 0.84, arcEnd)}
              fill="none"
              stroke="rgba(239,68,68,0.34)"
              strokeWidth={9}
              strokeLinecap="round"
            />
            {/* Live active RPM arc */}
            <path
              d={describeArc(72, 72, 54, arcStart, activeEnd)}
              fill="none"
              stroke={isRedline ? '#EF4444' : 'url(#carRpmGrad)'}
              strokeWidth={9}
              strokeLinecap="round"
              style={{
                filter: isRedline
                  ? 'drop-shadow(0 0 8px rgba(239,68,68,0.85))'
                  : 'drop-shadow(0 0 5px rgba(56,189,248,0.45))',
              }}
            />
            {/* Major RPM tick marks */}
            {[0, 0.2, 0.4, 0.6, 0.8, 1].map((t, i) => {
              const deg = arcStart + t * arcSpan;
              const rRad = ((deg - 90) * Math.PI) / 180;
              const x1 = 72 + 44 * Math.cos(rRad);
              const y1 = 72 + 44 * Math.sin(rRad);
              const x2 = 72 + 49 * Math.cos(rRad);
              const y2 = 72 + 49 * Math.sin(rRad);
              return (
                <line
                  key={i}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={t >= 0.8 ? '#F87171' : 'rgba(255,255,255,0.42)'}
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
              );
            })}
          </svg>

          {/* Center speed + gear readout */}
          <div className="pointer-events-none absolute top-[47px] flex flex-col items-center">
            <span
              className={`text-[36px] font-black leading-none tabular-nums tracking-tight ${
                isDrifting ? 'text-amber-300' : isRedline ? 'text-rose-300' : 'text-white'
              }`}
            >
              {data.speedKmh}
            </span>
            <span className="mt-0.5 text-[9px] font-bold tracking-[0.18em] text-white/55 uppercase">
              km/h
            </span>
          </div>

          {/* Bottom indicator strip: Brake / Gear pill / Handbrake / Headlights */}
          <div className="absolute bottom-2.5 flex w-[134px] items-center justify-between">
            {/* Throttle / Brake micro-bars */}
            <div className="flex items-center gap-1">
              <div className="h-3.5 w-1.5 overflow-hidden rounded-full bg-white/12">
                <div
                  className="w-full rounded-full bg-rose-500 transition-all duration-75"
                  style={{
                    height: `${data.braking ? 100 : 0}%`,
                    marginTop: `${data.braking ? 0 : 100}%`,
                  }}
                />
              </div>
              <div className="h-3.5 w-1.5 overflow-hidden rounded-full bg-white/12">
                <div
                  className="w-full rounded-full bg-emerald-400 transition-all duration-75"
                  style={{
                    height: `${Math.round(data.throttle * 100)}%`,
                    marginTop: `${Math.round((1 - data.throttle) * 100)}%`,
                  }}
                />
              </div>
            </div>

            {/* Crisp Gear Pill */}
            <div
              className={`flex h-6 min-w-[28px] items-center justify-center rounded-lg border px-1.5 text-xs font-black tabular-nums ${
                data.gearLabel === 'R'
                  ? 'border-rose-400/60 bg-rose-500/25 text-rose-200'
                  : data.gearLabel === 'N'
                    ? 'border-white/20 bg-white/10 text-white/75'
                    : isRedline
                      ? 'border-red-400/70 bg-red-500/35 text-red-100'
                      : 'border-amber-300/50 bg-amber-400/20 text-amber-200'
              }`}
            >
              {data.gearLabel}
            </div>

            {/* Handbrake (P) + Headlight status icons */}
            <div className="flex items-center gap-1">
              <span
                className={`flex h-4.5 w-4.5 items-center justify-center rounded text-[9px] font-black transition ${
                  data.handbrake
                    ? 'bg-orange-500 text-white shadow-[0_0_8px_rgba(249,115,22,0.85)]'
                    : 'bg-white/[0.07] text-white/30'
                }`}
              >
                P
              </span>
              <span
                className={`flex h-4.5 w-4.5 items-center justify-center rounded transition ${
                  data.headlightsOn
                    ? 'bg-amber-400/25 text-amber-300'
                    : 'bg-white/[0.07] text-white/30'
                }`}
              >
                <Lightbulb className="h-3 w-3" />
              </span>
            </div>
          </div>

          {/* Subtle bottom steering angle bar */}
          <div className="absolute bottom-0.5 h-[2.5px] w-20 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full w-4 rounded-full bg-sky-400/90 transition-transform duration-50"
              style={{ transform: `translateX(${32 + data.steer * 32}px)` }}
            />
          </div>
        </div>
      </div>

      {/* 6. Bottom-Center Compact Action Dock + Minimal Keybind Legend */}
      <div className="pointer-events-none fixed bottom-20 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-full border border-white/16 bg-slate-950/82 px-2 py-1.5 text-white shadow-2xl backdrop-blur-xl">
          {/* Camera view switcher (Cockpit 1P -> Hood -> Chase -> Far) */}
          {is3D && (
            <button
              type="button"
              onClick={onCycleCamera}
              title={fa ? 'تغییر زاویه دوربین (C)' : 'Switch camera view (C)'}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                data.camPreset === 'cockpit' || data.camPreset === 'hood'
                  ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/35'
                  : 'bg-white/10 text-white/90 hover:bg-white/20'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>{getCamPresetLabel(data.camPreset, locale)}</span>
              <kbd dir="ltr" className="hidden rounded bg-black/35 px-1 py-0.2 text-[9px] text-white/70 md:inline">
                C
              </kbd>
            </button>
          )}

          {/* Headlights toggle */}
          {is3D && (
            <button
              type="button"
              onClick={onToggleHeadlights}
              title={fa ? 'چراغ‌های جلو (L)' : 'Headlights (L)'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                data.headlightsOn
                  ? 'bg-amber-400/25 text-amber-200 ring-1 ring-amber-300/45 hover:bg-amber-400/35'
                  : 'bg-white/10 text-white/75 hover:bg-white/20'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <kbd dir="ltr" className="hidden rounded bg-black/35 px-1 text-[9px] text-white/70 md:inline">
                L
              </kbd>
            </button>
          )}

          {/* Horn press-and-hold */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              onHornChange(true);
            }}
            onPointerUp={() => onHornChange(false)}
            onPointerCancel={() => onHornChange(false)}
            title={fa ? 'بوق (H)' : 'Horn (H)'}
            className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white/85 transition hover:bg-white/20 active:scale-95 active:bg-amber-500/75 cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <kbd dir="ltr" className="hidden rounded bg-black/35 px-1 text-[9px] text-white/70 md:inline">
              H
            </kbd>
          </button>

          {/* Drift & Race Circuit Quick Actions */}
          {data.hasTrack && (
            <>
              <div className="mx-0.5 h-5 w-px bg-white/15" />
              {!data.inPark ? (
                <button
                  type="button"
                  onClick={onTeleportToTrack}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 shadow-md transition hover:brightness-110 active:scale-95 cursor-pointer"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{fa ? 'پیست دریفت' : 'Drift Track'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onStartRaceCountdown}
                    title={fa ? 'استارت مسابقه روی خط شروع (3-2-1-GO)' : 'Race start countdown (3-2-1-GO)'}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 shadow-md transition hover:brightness-110 active:scale-95 cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{fa ? 'شروع مسابقه' : 'Start Race'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onResetCar}
                    title={fa ? 'بازگشت به خط استارت (R)' : 'Reset to start line (R)'}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white/85 transition hover:bg-white/20 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <kbd dir="ltr" className="hidden rounded bg-black/35 px-1 text-[9px] text-white/70 lg:inline">
                      R
                    </kbd>
                  </button>
                  <button
                    type="button"
                    onClick={onReturnToSchool}
                    title={fa ? 'بازگشت به حیاط مدرسه' : 'Return to school courtyard'}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white/85 transition hover:bg-white/20 cursor-pointer"
                  >
                    <School className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">{fa ? 'مدرسه' : 'School'}</span>
                  </button>
                </>
              )}
            </>
          )}

          <div className="mx-0.5 h-5 w-px bg-white/15" />

          {/* Exit Car */}
          <button
            type="button"
            onClick={onExitCar}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1.5 text-[11px] font-bold text-rose-200 ring-1 ring-rose-400/35 transition hover:bg-rose-500/35 active:scale-95 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{fa ? 'پیاده شدن' : 'Exit'}</span>
            <kbd dir="ltr" className="hidden rounded bg-black/35 px-1 text-[9px] text-rose-100/80 md:inline">
              E
            </kbd>
          </button>
        </div>

        {/* Subtle non-intrusive keybind strip */}
        <div className="hidden items-center gap-2.5 rounded-full bg-black/45 px-3 py-0.5 text-[10px] font-medium text-white/65 backdrop-blur-sm md:flex">
          <span>
            <kbd dir="ltr" className="font-bold text-white/90">WASD</kbd> {fa ? 'رانندگی' : 'Drive'}
          </span>
          <span className="text-white/25">·</span>
          <span>
            <kbd dir="ltr" className="font-bold text-amber-300">Space</kbd> {fa ? 'دریفت / ترمز دستی' : 'Drift'}
          </span>
          <span className="text-white/25">·</span>
          <span>
            {fa ? 'کشیدن ماوس: نگاه به اطراف' : 'Drag mouse: look around'}
          </span>
        </div>
      </div>
    </>
  );
};
