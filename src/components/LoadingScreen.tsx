import React, { useEffect, useRef, useState } from 'react';
import { useLauncher } from '../context/LauncherContext';
import nexoraLogoUrl from '../assets/images/nexora_logo.png';

/**
 * Official NEXORA startup Loading Screen:
 * Dark black backdrop with subtle blue-purple ambient glow, smooth logo fade+scale,
 * minimalist loading indicator, "NEXORA" & "Initializing System", smooth fade-out transition.
 */
export const LoadingScreen: React.FC = () => {
  const { sessionMode, finishBootLoading } = useLauncher();
  const [mounted, setMounted] = useState(() => sessionMode === 'loading');
  const [fadingOut, setFadingOut] = useState(false);
  const [progress, setProgress] = useState(0.18);
  const startedRef = useRef(false);
  const finishedRef = useRef(false);

  useEffect(() => {
    if (sessionMode !== 'loading') {
      if (mounted && !fadingOut) {
        setFadingOut(true);
        const unmountTimer = window.setTimeout(() => setMounted(false), 520);
        return () => window.clearTimeout(unmountTimer);
      }
      return;
    }

    if (startedRef.current) return;
    startedRef.current = true;
    setMounted(true);
    setFadingOut(false);

    const t1 = window.setTimeout(() => setProgress(0.48), 280);
    const t2 = window.setTimeout(() => setProgress(0.82), 680);
    const t3 = window.setTimeout(() => setProgress(1), 1080);
    const t4 = window.setTimeout(() => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      setFadingOut(true);
      finishBootLoading();
    }, 1360);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [sessionMode, finishBootLoading, mounted, fadingOut]);

  if (!mounted) return null;

  return (
    <div
      className={`hd-gpu-layer fixed inset-0 z-[360] flex flex-col items-center justify-center overflow-hidden bg-[#05040d] select-none transition-opacity duration-500 ease-out ${
        fadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Subtle blue-purple ambient aura matching the NEXORA logo */}
      <div
        aria-hidden="true"
        className="nexora-glow-pulse pointer-events-none absolute h-[26rem] w-[26rem] rounded-full blur-[96px]"
        style={{
          background:
            'radial-gradient(circle, rgba(99,70,255,0.34) 0%, rgba(37,99,235,0.22) 45%, rgba(5,4,13,0) 74%)',
        }}
      />

      <div className="relative flex flex-col items-center px-6 text-center">
        <div className="nexora-logo-enter relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-4 rounded-[2.4rem] opacity-55 blur-2xl"
            style={{
              background:
                'linear-gradient(135deg, rgba(139,92,246,0.42), rgba(59,130,246,0.32))',
            }}
          />
          <img
            src={nexoraLogoUrl}
            alt="NEXORA"
            className="relative h-28 w-28 object-contain drop-shadow-[0_18px_42px_rgba(67,56,202,0.48)] sm:h-32 sm:w-32"
          />
        </div>

        <div className="nexora-text-enter mt-7 flex flex-col items-center">
          <h1 className="text-3xl font-bold tracking-[0.26em] text-white sm:text-[2.125rem]">
            NEXORA
          </h1>
          <p className="mt-2.5 text-xs font-medium tracking-[0.16em] text-indigo-200/70 uppercase">
            Initializing System
          </p>

          {/* Minimalist thin blue-purple progress bar */}
          <div className="relative mt-7 h-[3px] w-44 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#7c3aed] via-[#4f46e5] to-[#38bdf8] transition-transform duration-300 ease-out"
              style={{ transform: `scaleX(${progress})` }}
            />
            <div className="nexora-bar-sweep pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-white/70 to-transparent" />
          </div>
        </div>
      </div>
    </div>
  );
};
