import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  Bell,
  ChevronUp,
  Delete,
  LayoutGrid,
  Moon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLauncher } from '../context/LauncherContext';
import {
  getVideoWallpaperObjectUrl,
  resolveVideoWallpaperPlayback,
} from '../lib/videoWallpaper';
import nexoraLogoUrl from '../assets/images/nexora_logo.png';

/**
 * Isolated minimalist Frame 04 clock & date display.
 * Tall vertically elongated frosted glassmorphic digits with minimal dot date above.
 */
const LockClockDisplay = memo(() => {
  const [tick, setTick] = useState(() => new Date());

  useEffect(() => {
    let timerId: number | null = null;
    let active = true;

    const scheduleNextMinute = () => {
      if (!active) return;
      const current = new Date();
      const msUntilNextMinute =
        (60 - current.getSeconds()) * 1000 - current.getMilliseconds() + 40;
      timerId = window.setTimeout(() => {
        if (!active) return;
        setTick(new Date());
        scheduleNextMinute();
      }, Math.max(250, msUntilNextMinute));
    };

    const onVisibility = () => {
      if (!document.hidden && active) {
        setTick(new Date());
        if (timerId !== null) window.clearTimeout(timerId);
        scheduleNextMinute();
      }
    };

    scheduleNextMinute();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const hours = String(tick.getHours()).padStart(2, '0');
  const minutes = String(tick.getMinutes()).padStart(2, '0');
  const dd = String(tick.getDate()).padStart(2, '0');
  const mm = String(tick.getMonth() + 1).padStart(2, '0');
  const yy = String(tick.getFullYear()).slice(-2);
  const dateText = `${dd}.${mm}.${yy}`;

  return (
    <div className="hd-lock-clock-group relative flex w-full flex-col items-center justify-center px-3 text-center">
      {/* Bold dot-formatted date positioned tightly above the clock digits */}
      <div className="relative z-10 mb-2 text-[1rem] font-bold tracking-[0.12em] text-white/95 drop-shadow-[0_2px_10px_rgba(8,30,68,0.34)] sm:mb-2.5 sm:text-xl md:text-2xl lg:text-[1.75rem]">
        {dateText}
      </div>

      {/* Exact-height stage wrapper eliminates empty layout gaps and bottom clipping */}
      <div className="hd-lock-clock-stage relative z-10 flex items-center justify-center">
        <div
          className="hd-lock-clock-tall select-none"
          aria-label={`${hours}:${minutes}`}
        >
          {hours}
          <span className="relative -top-[0.04em] mx-[0.02em] opacity-90">:</span>
          {minutes}
        </div>
      </div>
    </div>
  );
});
LockClockDisplay.displayName = 'LockClockDisplay';

export const LockScreen: React.FC = () => {
  const { firebaseUser, cloudProfile } = useAuth();
  const {
    sessionMode,
    setSessionMode,
    battery,
    quickSettings,
    updateQuickSettings,
    notifications,
    userProfile,
    settings,
    activeWallpaper,
  } = useLauncher();

  const displayName = cloudProfile?.username || firebaseUser?.displayName || userProfile.name;
  const displayAvatar = firebaseUser?.photoURL || cloudProfile?.avatarUrl || userProfile.avatarUrl;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const [step, setStep] = useState<'clock' | 'pin'>('clock');
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState('');
  const [unlockingAnim, setUnlockingAnim] = useState(false);
  const [wallpaperFailed, setWallpaperFailed] = useState(false);
  const [lockVideoUrl, setLockVideoUrl] = useState<string | null>(null);
  const lockVideoRef = useRef<HTMLVideoElement | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const swipeStartY = useRef<number | null>(null);
  const swipeStartTime = useRef<number>(0);
  const lastDragY = useRef<number>(0);
  const isDraggingRef = useRef<boolean>(false);
  const justDraggedRef = useRef<boolean>(false);
  const dragRafRef = useRef<number | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const unlockingRef = useRef(false);
  const unlockTimerRef = useRef<number | null>(null);

  const applyRootTransform = useCallback((dy: number, withTransition: boolean, isUnlocking = false) => {
    const el = rootRef.current;
    if (!el) return;
    el.style.transition = withTransition
      ? 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease-out, filter 300ms ease-out'
      : 'none';
    if (isUnlocking) {
      el.style.transform = 'translate3d(0, -100%, 0)';
      el.style.opacity = '0';
      el.style.filter = 'blur(22px)';
      return;
    }
    const progress = Math.min(1, Math.max(0, -dy / 220));
    el.style.transform = `translate3d(0, ${dy}px, 0)`;
    el.style.opacity = String(Math.max(0.22, 1 - progress * 0.68));
    const blurPx = progress > 0.08 ? Math.round(progress * 18) : 0;
    el.style.filter = blurPx > 0 ? `blur(${blurPx}px)` : 'none';
  }, []);

  const lockVideoId = settings.wallpaper.lockScreenVideoId || null;
  const effectiveLockVideoSrc = lockVideoUrl || (activeWallpaper.type === 'video' ? activeWallpaper.src : null);

  useEffect(() => {
    let alive = true;
    if (!lockVideoId) {
      setLockVideoUrl(null);
      return;
    }
    getVideoWallpaperObjectUrl(lockVideoId).then((url) => {
      if (alive) setLockVideoUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [lockVideoId]);

  useEffect(() => {
    setWallpaperFailed(false);
  }, [activeWallpaper.src, effectiveLockVideoSrc]);

  // Single-player guarantee: Lock Screen video plays ONLY while locked and screen visible
  useEffect(() => {
    const vid = lockVideoRef.current;
    if (!vid) return;
    const muted = settings.wallpaper.lockScreenMuted !== false;
    const volume = Math.max(0, Math.min(1, (settings.wallpaper.lockScreenVolume ?? 0) / 100));
    vid.muted = muted;
    vid.volume = muted ? 0 : volume;

    const syncPlayback = () => {
      const policy = resolveVideoWallpaperPlayback({
        sessionMode,
        documentHidden: document.hidden,
        hasDesktopVideo: Boolean(settings.wallpaper.desktopVideoId),
        hasLockScreenVideo: Boolean(effectiveLockVideoSrc),
        pauseOnBatterySaver: settings.wallpaper.pauseVideoOnBatterySaver,
        batterySaverActive: quickSettings.batterySaver,
      });
      if (policy.shouldPlayLockScreen) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    };
    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      document.removeEventListener('visibilitychange', syncPlayback);
      vid.pause();
    };
  }, [
    effectiveLockVideoSrc,
    sessionMode,
    settings.wallpaper.lockScreenMuted,
    settings.wallpaper.lockScreenVolume,
    settings.wallpaper.desktopVideoId,
    settings.wallpaper.pauseVideoOnBatterySaver,
    quickSettings.batterySaver,
  ]);

  useEffect(() => {
    return () => {
      if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
      if (dragRafRef.current !== null) window.cancelAnimationFrame(dragRafRef.current);
    };
  }, []);

  const triggerUnlockWithBlur = useCallback(() => {
    if (unlockingRef.current) return;
    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    isDraggingRef.current = false;
    swipeStartY.current = null;
    lastDragY.current = 0;

    if (settings.lockPinEnabled) {
      applyRootTransform(0, true, false);
      setStep('pin');
      return;
    }
    unlockingRef.current = true;
    setUnlockingAnim(true);
    applyRootTransform(0, true, true);
    if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
    unlockTimerRef.current = window.setTimeout(() => {
      setSessionMode('active');
      setUnlockingAnim(false);
    }, 330);
  }, [settings.lockPinEnabled, setSessionMode, applyRootTransform]);

  useEffect(() => {
    if (sessionMode === 'locked') {
      unlockingRef.current = false;
      isDraggingRef.current = false;
      justDraggedRef.current = false;
      swipeStartY.current = null;
      lastDragY.current = 0;
      setUnlockingAnim(false);
      setStep('clock');
      setPinInput('');
      setError('');
      applyRootTransform(0, false, false);
    }
  }, [sessionMode, applyRootTransform]);

  const submitPinDigit = useCallback(
    (digit: string) => {
      setPinInput((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        setError('');
        if (next.length === 4) {
          if (next === settings.lockPin) {
            unlockingRef.current = true;
            setUnlockingAnim(true);
            unlockTimerRef.current = window.setTimeout(() => {
              setSessionMode('active');
              setUnlockingAnim(false);
            }, 300);
          } else {
            setError('PIN salah. Coba lagi.');
            return '';
          }
        }
        return next;
      });
    },
    [settings.lockPin, setSessionMode]
  );

  useEffect(() => {
    if (sessionMode !== 'locked') return;
    const onKey = (e: KeyboardEvent) => {
      if (step === 'clock' && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp')) {
        e.preventDefault();
        triggerUnlockWithBlur();
        return;
      }
      if (step === 'pin') {
        if (/^\d$/.test(e.key)) {
          submitPinDigit(e.key);
        } else if (e.key === 'Backspace') {
          setPinInput((p) => p.slice(0, -1));
        } else if (e.key === 'Escape') {
          setStep('clock');
          setPinInput('');
          setError('');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sessionMode, step, triggerUnlockWithBlur, submitPinDigit]);

  if (sessionMode !== 'locked' && sessionMode !== 'loading') return null;

  const isVisible = sessionMode === 'locked';

  const wallpaperFitStyle: React.CSSProperties = {
    objectFit: settings.wallpaper.fit === 'center' ? 'none' : settings.wallpaper.fit,
    objectPosition: `${settings.wallpaper.focalX}% ${settings.wallpaper.focalY}%`,
  };

  const finishSwipe = (finalY: number, pointerId?: number) => {
    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    if (pointerId !== undefined && rootRef.current) {
      try {
        if (rootRef.current.hasPointerCapture(pointerId)) {
          rootRef.current.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore capture release errors on older WebViews
      }
    }
    pointerIdRef.current = null;

    const startY = swipeStartY.current;
    const elapsed = Math.max(16, performance.now() - swipeStartTime.current);
    swipeStartY.current = null;
    isDraggingRef.current = false;

    if (startY === null) return;
    const dy = finalY - startY;
    const upwardVelocity = -dy / elapsed; // px per ms

    if (Math.abs(dy) > 10) {
      justDraggedRef.current = true;
      window.setTimeout(() => {
        justDraggedRef.current = false;
      }, 220);
    }

    if (dy < -52 || (dy < -24 && upwardVelocity > 0.42)) {
      triggerUnlockWithBlur();
    } else {
      lastDragY.current = 0;
      applyRootTransform(0, true, false);
    }
  };

  return (
    <div
      ref={rootRef}
      aria-hidden={!isVisible}
      className={`hd-gpu-layer fixed inset-0 z-[300] flex flex-col items-center justify-between overflow-hidden select-none overscroll-none ${
        step === 'clock' ? 'touch-none' : 'touch-manipulation'
      } ${isVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      style={{
        backgroundColor: '#0b2548',
        willChange: isVisible ? 'transform, opacity' : undefined,
        transform: unlockingAnim ? 'translate3d(0, -100%, 0)' : 'translate3d(0, 0, 0)',
        opacity: isVisible ? (unlockingAnim ? 0 : 1) : 0,
      }}
      onPointerDown={(e) => {
        if (!isVisible || step !== 'clock' || unlockingRef.current) return;
        const target = e.target as HTMLElement;
        // Allow swiping from anywhere including the Swipe up button; only exclude the compact capsule icons
        if (target.closest('[data-lock-capsule="true"] button')) return;
        swipeStartY.current = e.clientY;
        swipeStartTime.current = performance.now();
        lastDragY.current = 0;
        isDraggingRef.current = true;
        pointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore on WebViews without full pointer capture support
        }
      }}
      onPointerMove={(e) => {
        if (!isDraggingRef.current || swipeStartY.current === null || step !== 'clock') return;
        if (pointerIdRef.current !== null && e.pointerId !== pointerIdRef.current) return;
        const dy = e.clientY - swipeStartY.current;
        const clamped = dy < 0 ? Math.max(-window.innerHeight * 0.65, dy) : 0;
        lastDragY.current = clamped;
        if (dragRafRef.current === null) {
          dragRafRef.current = window.requestAnimationFrame(() => {
            dragRafRef.current = null;
            if (isDraggingRef.current) {
              applyRootTransform(lastDragY.current, false, false);
            }
          });
        }
      }}
      onPointerUp={(e) => {
        if (!isVisible || step !== 'clock' || !isDraggingRef.current) return;
        finishSwipe(e.clientY, e.pointerId);
      }}
      onPointerCancel={(e) => {
        if (!isVisible || step !== 'clock' || !isDraggingRef.current) return;
        finishSwipe((swipeStartY.current ?? e.clientY) + lastDragY.current, e.pointerId);
      }}
    >
      {/* Fully opaque active wallpaper layer so desktop icons/windows/Dynamic Island NEVER bleed through */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#0b2548]"
        style={{
          backgroundImage:
            'linear-gradient(160deg, #9ed2fa 0%, #3b93e6 48%, #0a469c 100%)',
        }}
      >
        {!wallpaperFailed && effectiveLockVideoSrc ? (
          <video
            ref={lockVideoRef}
            src={effectiveLockVideoSrc}
            autoPlay={sessionMode === 'locked'}
            loop
            muted={settings.wallpaper.lockScreenMuted !== false}
            playsInline
            preload={sessionMode === 'locked' ? 'auto' : 'none'}
            style={wallpaperFitStyle}
            onError={() => setWallpaperFailed(true)}
            className="h-full w-full"
          />
        ) : !wallpaperFailed ? (
          <img
            src={activeWallpaper.src}
            alt=""
            referrerPolicy="no-referrer"
            style={wallpaperFitStyle}
            onError={() => setWallpaperFailed(true)}
            className="h-full w-full"
          />
        ) : null}
        {/* Gentle cool-blue atmospheric vignette for crisp white digit legibility */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(12,42,88,0.18) 0%, rgba(12,42,88,0.06) 45%, rgba(8,28,62,0.28) 100%)',
          }}
        />
      </div>

      {step === 'clock' ? (
        <>
          {/* Subtle official NEXORA identity badge */}
          <div className="relative z-10 flex shrink-0 items-center justify-center gap-2 pt-3 sm:pt-4">
            <img
              src={nexoraLogoUrl}
              alt="NEXORA"
              className="h-5 w-5 object-contain opacity-95 drop-shadow-[0_2px_8px_rgba(67,56,202,0.55)]"
            />
            <span className="text-[0.6875rem] font-semibold tracking-[0.26em] text-white/85 drop-shadow-[0_1px_6px_rgba(8,30,68,0.45)]">
              NEXORA
            </span>
          </div>

          {/* Center huge tall glassmorphic clock */}
          <main className="relative z-10 flex w-full flex-1 flex-col items-center justify-center px-3">
            <LockClockDisplay />
          </main>

          {/* Bottom swipe-up indicator & Frame 04 capsule */}
          <footer className="relative z-10 flex w-full flex-col items-center gap-2 px-4 pb-3 sm:gap-2.5 sm:pb-4">
            <button
              type="button"
              onClick={() => {
                if (!justDraggedRef.current) triggerUnlockWithBlur();
              }}
              className="group flex flex-col items-center gap-0.5 rounded-2xl px-6 py-1.5 text-white/95 transition-transform duration-150 hover:-translate-y-0.5 active:scale-95"
              aria-label="Geser ke atas atau ketuk untuk membuka layar"
            >
              <ChevronUp className="h-4.5 w-4.5 text-white/95 drop-shadow-sm transition-transform group-hover:-translate-y-0.5" />
              <span className="text-xs font-medium tracking-wide text-white/95 drop-shadow-[0_1px_6px_rgba(8,30,68,0.4)]">
                Swipe up
              </span>
            </button>

            {/* Frame 04 compact frosted glass capsule: [ ⊞  ☾  🔔  🔋 % ] */}
            <div
              data-lock-capsule="true"
              className="hd-glass-dock hd-iridescent-rim flex h-10 items-center gap-3.5 rounded-full px-4 text-slate-900 dark:text-slate-100"
            >
              <button
                type="button"
                onClick={triggerUnlockWithBlur}
                title="Buka Desktop"
                aria-label="Buka Desktop"
                className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white/45 dark:hover:bg-white/15"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => updateQuickSettings({ dnd: !quickSettings.dnd })}
                title={quickSettings.dnd ? 'Jangan Ganggu aktif' : 'Aktifkan Jangan Ganggu'}
                aria-label="Toggle Jangan Ganggu"
                aria-pressed={quickSettings.dnd}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                  quickSettings.dnd
                    ? 'bg-indigo-500 text-white'
                    : 'hover:bg-white/45 dark:hover:bg-white/15'
                }`}
              >
                <Moon className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={triggerUnlockWithBlur}
                title={unreadCount > 0 ? `${unreadCount} notifikasi belum dibaca` : 'Notifikasi'}
                aria-label="Notifikasi"
                className="relative flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white/45 dark:hover:bg-white/15"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#1677ff] ring-2 ring-white/90" />
                )}
              </button>

              <span className="flex items-center gap-1.5 text-xs font-semibold tabular-nums whitespace-nowrap">
                {battery.charging ? (
                  <BatteryCharging className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Battery className={`h-4 w-4 ${battery.supported && battery.level <= 20 ? 'text-rose-500' : ''}`} />
                )}
                <span>{battery.supported ? `${battery.level}%` : '--'}</span>
              </span>
            </div>
          </footer>
        </>
      ) : (
        <div className="artdesk-scroll relative z-10 my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-[19.5rem] overflow-y-auto px-4 py-3">
          <div className="hd-glass-panel hd-iridescent-rim rounded-[1.875rem] p-5 text-center text-slate-900 dark:text-white [@media(max-height:480px)]:p-4">
            <img
              src={displayAvatar}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="mx-auto h-13 w-13 rounded-full object-cover ring-2 ring-white/80 shadow-md dark:ring-white/25 [@media(max-height:480px)]:h-10 [@media(max-height:480px)]:w-10"
            />
            <div className="mt-2.5 text-sm font-semibold">{displayName}</div>
            <div className="mt-0.5 text-xs text-slate-600 dark:text-white/70">Masukkan PIN 4 digit</div>

            <div className="mt-3.5 flex justify-center gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className={`h-3 w-3 rounded-full border transition-colors ${
                    i < pinInput.length
                      ? 'border-[#1677ff] bg-[#1677ff] shadow-[0_0_8px_rgba(22,119,255,0.45)]'
                      : 'border-slate-500/50 bg-transparent dark:border-white/45'
                  }`}
                />
              ))}
            </div>

            {error && <div className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-300">{error}</div>}

            <div className="mt-4 grid grid-cols-3 gap-2 [@media(max-height:480px)]:mt-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => submitPinDigit(digit)}
                  className="font-mono-tabular h-11 rounded-2xl border border-white/60 bg-white/55 text-base font-semibold transition-colors hover:bg-white/80 active:bg-white dark:border-white/15 dark:bg-white/12 dark:hover:bg-white/22 [@media(max-height:480px)]:h-9"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setStep('clock');
                  setPinInput('');
                  setError('');
                }}
                className="h-11 rounded-2xl text-xs font-medium text-slate-700 transition-colors hover:bg-white/45 dark:text-white/80 dark:hover:bg-white/12 [@media(max-height:480px)]:h-9"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => submitPinDigit('0')}
                className="font-mono-tabular h-11 rounded-2xl border border-white/60 bg-white/55 text-base font-semibold transition-colors hover:bg-white/80 active:bg-white dark:border-white/15 dark:bg-white/12 dark:hover:bg-white/22 [@media(max-height:480px)]:h-9"
              >
                0
              </button>
              <button
                type="button"
                aria-label="Hapus digit"
                onClick={() => setPinInput((p) => p.slice(0, -1))}
                className="flex h-11 items-center justify-center rounded-2xl text-slate-700 transition-colors hover:bg-white/45 dark:text-white/80 dark:hover:bg-white/12 [@media(max-height:480px)]:h-9"
              >
                <Delete className="h-4.5 w-4.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
