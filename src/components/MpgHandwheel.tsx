import React, { useRef, useState } from 'react';

interface MpgHandwheelProps {
  axis: 'X' | 'Y' | 'Z' | 'B' | 'C';
  step: number;
  onPulse: (deltaSteps: number) => void;
}

/**
 * Interactive electronic MPG (Manual Pulse Generator) handwheel replicating real CNC shop-floor operation.
 */
export const MpgHandwheel: React.FC<MpgHandwheelProps> = ({ axis, step, onPulse }) => {
  const [angle, setAngle] = useState(0);
  const draggingRef = useRef(false);
  const lastAngleRef = useRef(0);
  const wheelRef = useRef<HTMLDivElement | null>(null);

  const getPointerAngle = (e: React.PointerEvent) => {
    const rect = wheelRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return Math.atan2(e.clientY - cy, e.clientX - cx);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    draggingRef.current = true;
    lastAngleRef.current = getPointerAngle(e);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    const a = getPointerAngle(e);
    let diff = a - lastAngleRef.current;
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    const tickRad = Math.PI / 16;
    if (Math.abs(diff) >= tickRad) {
      const clicks = Math.trunc(diff / tickRad);
      lastAngleRef.current += clicks * tickRad;
      setAngle((prev) => prev + clicks * 11.25);
      onPulse(clicks);
    }
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const bump = (dir: -1 | 1) => {
    setAngle((prev) => prev + dir * 22.5);
    onPulse(dir * 2);
  };

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => bump(-1)}
        aria-label={`Quay ngược tay quay MPG trục ${axis}`}
        className="w-8 h-8 rounded bg-[#1e2633] hover:bg-[#2a3647] border border-slate-600 text-slate-200 font-mono text-sm cursor-pointer"
      >
        −
      </button>
      <div
        ref={wheelRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        role="slider"
        aria-label={`Tay quay MPG trục ${axis}, bước ${step}`}
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(angle % 360)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') bump(1);
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') bump(-1);
        }}
        className="relative w-20 h-20 rounded-full bg-gradient-to-br from-[#2d3644] to-[#12171e] border-2 border-slate-500 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0 shadow-inner"
      >
        <div
          className="absolute inset-1 rounded-full border border-dashed border-slate-400/50"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <span className="absolute top-1.5 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#249ed4] border border-white/80" />
          <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-slate-400" />
        </div>
        <div className="text-center pointer-events-none">
          <div className="text-[11px] font-mono font-semibold text-sky-300 leading-none">{axis}</div>
          <div className="text-[9px] font-mono text-slate-400 leading-tight mt-0.5">×{step}</div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => bump(1)}
        aria-label={`Quay tới tay quay MPG trục ${axis}`}
        className="w-8 h-8 rounded bg-[#1e2633] hover:bg-[#2a3647] border border-slate-600 text-slate-200 font-mono text-sm cursor-pointer"
      >
        +
      </button>
    </div>
  );
};
