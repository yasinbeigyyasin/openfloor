import React, { useRef, useState } from 'react';

interface TouchJoystickProps {
  onVector: (vx: number, vy: number) => void;
}

export const TouchJoystick: React.FC<TouchJoystickProps> = ({ onVector }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const maxR = 34;

  const updateFromClient = (cx: number, cy: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = cx - (rect.left + rect.width / 2);
    const dy = cy - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnob({ x: kx, y: ky });
    if (clamped < 5) {
      onVector(0, 0);
    } else {
      onVector(kx / maxR, ky / maxR);
    }
  };

  return (
    <div
      ref={baseRef}
      onPointerDown={(e) => {
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        setKnob({ x: 0, y: 0 });
        onVector(0, 0);
      }}
      onPointerCancel={() => {
        pointerIdRef.current = null;
        setKnob({ x: 0, y: 0 });
        onVector(0, 0);
      }}
      className="md:hidden fixed bottom-22 start-4 z-25 w-24 h-24 rounded-full glass-panel flex items-center justify-center touch-none select-none opacity-85"
    >
      <div
        className="w-10 h-10 rounded-full bg-[#1c1917]/85 border-2 border-[#fffcf7] shadow-md transition-transform duration-75"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
    </div>
  );
};
