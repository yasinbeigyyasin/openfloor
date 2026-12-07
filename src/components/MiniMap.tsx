import React from 'react';
import type { MapDefinition } from '../maps/types';

interface MiniMapProps {
  map: MapDefinition;
  self: { x: number; y: number; color: string };
  peers: Array<{ id: string; x: number; y: number; color: string; speaking: boolean }>;
  demoEnabled: boolean;
  onJumpTo: (x: number, y: number) => void;
}

export const MiniMap: React.FC<MiniMapProps> = ({
  map,
  self,
  peers,
  demoEnabled,
  onJumpTo,
}) => {
  const isHugeOpen = map.width > 4096 || map.height > 4096;
  let vx = 0;
  let vy = 0;
  let vw = map.width;
  let vh = map.height;

  if (isHugeOpen) {
    let minX = self.x;
    let maxX = self.x;
    let minY = self.y;
    let maxY = self.y;
    const expand = (x: number, y: number) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    };
    for (const w of map.walls) {
      expand(w.x1, w.y1);
      expand(w.x2, w.y2);
    }
    for (const f of map.furniture) {
      expand(f.x, f.y);
      expand(f.x + f.w, f.y + f.h);
    }
    for (let i = 1; i < map.floors.length; i++) {
      const fl = map.floors[i];
      expand(fl.x, fl.y);
      expand(fl.x + fl.w, fl.y + fl.h);
    }
    for (const p of peers) expand(p.x, p.y);

    const pad = 360;
    const rawW = Math.max(1800, maxX - minX + pad * 2);
    const rawH = Math.max(1188, maxY - minY + pad * 2);
    const aspect = 176 / 116;
    if (rawW / rawH > aspect) {
      vw = rawW;
      vh = rawW / aspect;
    } else {
      vh = rawH;
      vw = rawH * aspect;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    vx = Math.max(0, Math.min(map.width - vw, cx - vw / 2));
    vy = Math.max(0, Math.min(map.height - vh, cy - vh / 2));
  }

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    onJumpTo(vx + rx * vw, vy + ry * vh);
  };

  return (
    <div className="hidden md:block fixed bottom-4 start-4 z-25 glass-panel rounded-2xl p-1.5 shadow-lg">
      <svg
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        onClick={handleClick}
        className="w-44 h-[116px] rounded-xl cursor-crosshair block"
        style={{ background: map.floors[0]?.color ?? map.background }}
      >
        {/* Base footprint */}
        <rect
          x={map.outerBounds.x}
          y={map.outerBounds.y}
          width={map.outerBounds.w}
          height={map.outerBounds.h}
          rx={isHugeOpen ? 0 : 24}
          fill={map.id === 'blank' ? (map.floors[0]?.color ?? '#D8E3C6') : map.id === 'garden' ? '#dce5cc' : '#f1e6d6'}
        />

        {/* Floor accents */}
        {map.floors
          .filter((f, idx) =>
            idx > 0 &&
            (isHugeOpen || f.surface === 'water' || f.surface === 'stage_wood' || f.surface === 'cafe_tile'),
          )
          .map((f, i) => (
            <rect
              key={i}
              x={f.x}
              y={f.y}
              width={f.w}
              height={f.h}
              rx={f.rounded ?? 0}
              fill={f.color}
              opacity={0.9}
            />
          ))}

        {/* Private & Stage Zones */}
        {map.zones.map((z) => (
          <rect
            key={z.id}
            x={z.x}
            y={z.y}
            width={z.w}
            height={z.h}
            rx={z.rounded ?? 12}
            fill={z.kind === 'stage' ? 'rgba(217,119,87,0.28)' : 'rgba(74,124,89,0.16)'}
            stroke={z.borderColor}
            strokeWidth={14}
          />
        ))}

        {/* Walls */}
        {map.walls.map((w) => (
          <line
            key={w.id}
            x1={w.x1}
            y1={w.y1}
            x2={w.x2}
            y2={w.y2}
            stroke={
              w.material === 'brick'
                ? '#a84e3a'
                : w.material === 'cement'
                  ? '#73797f'
                  : w.material === 'glass'
                    ? '#6a96a6'
                    : w.material === 'hedge'
                      ? '#3a623c'
                      : '#3c352e'
            }
            strokeWidth={Math.max(18, w.thickness * 1.4)}
            strokeLinecap="round"
          />
        ))}

        {/* Demo beacons */}
        {demoEnabled &&
          map.demoSources.map((ds) => (
            <circle
              key={ds.id}
              cx={ds.x}
              cy={ds.y}
              r={ds.isPerson ? 36 : 26}
              fill={ds.color}
              stroke="#fffcf7"
              strokeWidth={12}
              opacity={0.85}
            />
          ))}

        {/* Real peers */}
        {peers.map((p) => (
          <circle
            key={p.id}
            cx={p.x}
            cy={p.y}
            r={p.speaking ? 46 : 38}
            fill={p.color}
            stroke={p.speaking ? '#3fa46b' : '#fffcf7'}
            strokeWidth={14}
          />
        ))}

        {/* Self dot */}
        <circle
          cx={self.x}
          cy={self.y}
          r={52}
          fill={self.color}
          stroke="#1c1917"
          strokeWidth={22}
        />
      </svg>
    </div>
  );
};
