import React, { useEffect, useState } from 'react';
import { Home, Volume2, X } from 'lucide-react';
import { useLauncher } from '../../../context/LauncherContext';

export const GamingOverlay: React.FC<{
  visible: boolean;
  gameName: string;
  controlProfile: string;
  volumePercent: number;
  onVolumeChange: (val: number) => void;
  onClose: () => void;
}> = ({ visible, gameName, controlProfile, volumePercent, onVolumeChange, onClose }) => {
  const { showDesktop, showToast } = useLauncher();
  const [fps, setFps] = useState<number>(0);
  const [heapMb, setHeapMb] = useState<number | null>(null);

  useEffect(() => {
    if (!visible) return;
    let frameCount = 0;
    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      frameCount += 1;
      const elapsed = now - lastTime;
      if (elapsed >= 800) {
        setFps(Math.round((frameCount * 1000) / elapsed));
        frameCount = 0;
        lastTime = now;
        const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
        if (mem?.usedJSHeapSize) {
          setHeapMb(Math.round(mem.usedJSHeapSize / (1024 * 1024)));
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="NEXORA Gaming Overlay"
      className="fixed top-14 right-4 z-[170] w-64 rounded-2xl border border-white/15 bg-slate-950/90 p-3.5 text-xs text-white shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{gameName}</p>
          <p className="text-[0.625rem] text-slate-400">Internal NEXORA Overlay</p>
        </div>
        <button
          type="button"
          aria-label="Close overlay"
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-white/10"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2 text-[0.6875rem]">
        <div className="rounded-lg bg-white/6 px-2.5 py-1.5">
          <span className="block text-[0.625rem] text-slate-400">UI FPS</span>
          <span className="font-mono-tabular font-semibold text-sky-300">{fps || '—'}</span>
        </div>
        <div className="rounded-lg bg-white/6 px-2.5 py-1.5">
          <span className="block text-[0.625rem] text-slate-400">JS Heap</span>
          <span className="font-mono-tabular font-semibold text-slate-100">
            {heapMb != null ? `${heapMb} MB` : 'N/A'}
          </span>
        </div>
      </div>

      <label className="mt-3 block space-y-1">
        <div className="flex items-center justify-between text-[0.6875rem]">
          <span className="inline-flex items-center gap-1 text-slate-300">
            <Volume2 className="h-3 w-3" />
            Volume
          </span>
          <span className="font-mono-tabular">{volumePercent}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={volumePercent}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          className="w-full accent-sky-500"
        />
      </label>

      <p className="mt-2 text-[0.625rem] text-slate-400">
        Controls: <span className="text-slate-200">{controlProfile}</span>
      </p>

      <div className="mt-3 flex gap-1.5">
        <button
          type="button"
          onClick={() => {
            showDesktop();
            showToast('Returned to NEXORA Desktop');
          }}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-sky-600 py-1.5 text-[0.6875rem] font-medium hover:bg-sky-500"
        >
          <Home className="h-3 w-3" />
          Desktop
        </button>
        <button
          type="button"
          onClick={() => showToast('External app screenshots require native Android MediaProjection permission')}
          className="flex-1 rounded-lg border border-white/15 bg-white/6 py-1.5 text-[0.6875rem] font-medium hover:bg-white/12"
        >
          Capture
        </button>
      </div>

      <p className="mt-2 text-[0.5625rem] leading-snug text-slate-400">
        Shown inside NEXORA only. Drawing over external Android apps requires OS overlay permission not active in web preview.
      </p>
    </div>
  );
};
