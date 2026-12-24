import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, ShieldAlert, Sun, Volume2, VolumeX } from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import {
  applySystemBrightness,
  applySystemVolume,
  hasWriteSettingsPermission,
  isNativeAndroid,
  requestWriteSettingsPermission,
} from '../lib/androidBridge';

export const MiniQuickControl: React.FC = () => {
  const {
    miniControlOpen,
    setMiniControlOpen,
    quickSettings,
    updateQuickSettings,
    settings,
    openAndroidPanel,
  } = useLauncher();

  const panelRef = useRef<HTMLDivElement>(null);
  const [brightnessStatus, setBrightnessStatus] = useState<'ok' | 'permission-required' | 'unavailable'>(() =>
    isNativeAndroid() ? (hasWriteSettingsPermission() ? 'ok' : 'permission-required') : 'unavailable'
  );
  const [volumeBridgeOk, setVolumeBridgeOk] = useState<boolean>(() => isNativeAndroid());

  useEffect(() => {
    if (!miniControlOpen) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (!target.closest('footer')) {
          setMiniControlOpen(false);
        }
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMiniControlOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [miniControlOpen, setMiniControlOpen]);

  if (!miniControlOpen) return null;

  const useGlass = settings.transparency;
  const bottomOffset =
    settings.taskbarSize === 'compact'
      ? 'bottom-13'
      : settings.taskbarSize === 'large'
      ? 'bottom-17'
      : 'bottom-15';

  const handleVolumeChange = (val: number) => {
    const muted = val === 0;
    updateQuickSettings({ volume: val, muted });
    setVolumeBridgeOk(applySystemVolume(val, muted));
  };

  const handleToggleMute = () => {
    const nextMuted = !quickSettings.muted;
    updateQuickSettings({ muted: nextMuted });
    setVolumeBridgeOk(applySystemVolume(quickSettings.volume, nextMuted));
  };

  const handleBrightnessChange = (val: number) => {
    updateQuickSettings({ brightness: val });
    setBrightnessStatus(applySystemBrightness(val));
  };

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Volume and Brightness quick control"
      className={`fixed right-3 ${bottomOffset} z-[92] w-[min(19.5rem,calc(100vw-1.5rem))] rounded-[1.375rem] p-3.5 text-slate-900 dark:text-slate-100 animate-artdesk-pop ${
        useGlass
          ? 'hd-glass-panel hd-iridescent-rim hd-iridescent-rim-active'
          : 'border border-slate-300 bg-white/95 shadow-2xl dark:border-white/15 dark:bg-[#080b1c]/95'
      }`}
    >
      {/* Volume Row */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={quickSettings.muted ? 'Bunyikan suara' : 'Bisukan suara'}
          title={quickSettings.muted ? 'Unmute' : 'Mute'}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
            quickSettings.muted || quickSettings.volume === 0
              ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
              : 'bg-white/30 text-slate-800 hover:bg-white/50 dark:bg-white/12 dark:text-white dark:hover:bg-white/20'
          }`}
        >
          {quickSettings.muted || quickSettings.volume === 0 ? (
            <VolumeX className="h-4 w-4" />
          ) : (
            <Volume2 className="h-4 w-4" />
          )}
        </button>

        <input
          type="range"
          min={0}
          max={100}
          aria-label="Volume"
          value={quickSettings.muted ? 0 : quickSettings.volume}
          onChange={(e) => handleVolumeChange(Number(e.target.value))}
          className="hd-glass-slider flex-1 cursor-pointer"
        />

        <span className="font-mono-tabular w-9 shrink-0 text-right text-[0.6875rem] font-semibold">
          {quickSettings.muted ? '0%' : `${quickSettings.volume}%`}
        </span>
      </div>

      {/* Brightness Row */}
      <div className="mt-3 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => openAndroidPanel('display')}
          aria-label="Pengaturan layar Android"
          title="Display Settings"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/30 text-amber-500 hover:bg-white/50 dark:bg-white/12 dark:text-amber-300 dark:hover:bg-white/20"
        >
          <Sun className="h-4 w-4" />
        </button>

        <input
          type="range"
          min={20}
          max={100}
          aria-label="Kecerahan layar"
          value={quickSettings.brightness}
          onChange={(e) => handleBrightnessChange(Number(e.target.value))}
          className="hd-glass-slider flex-1 cursor-pointer"
        />

        <span className="font-mono-tabular w-9 shrink-0 text-right text-[0.6875rem] font-semibold">
          {quickSettings.brightness}%
        </span>
      </div>

      {/* Honest Android Permission / System Link Footer */}
      {isNativeAndroid() && brightnessStatus === 'permission-required' ? (
        <button
          type="button"
          onClick={requestWriteSettingsPermission}
          className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-left text-[0.6875rem] font-medium text-amber-900 dark:text-amber-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            Izinkan ubah kecerahan sistem
          </span>
          <ExternalLink className="h-3 w-3 shrink-0" />
        </button>
      ) : (
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/20 pt-2 text-[0.625rem] text-slate-600 dark:border-white/10 dark:text-slate-300/80">
          <span className="truncate">
            {volumeBridgeOk
              ? 'Terhubung ke AudioManager Android'
              : 'Mode preview — kontrol layar & suara lokal NEXORA'}
          </span>
          <button
            type="button"
            onClick={() => openAndroidPanel('sound')}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-sky-600 hover:underline dark:text-sky-300"
          >
            Sistem
            <ExternalLink className="h-2.5 w-2.5" />
          </button>
        </div>
      )}
    </div>
  );
};
