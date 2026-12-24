import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  Battery,
  BatteryCharging,
  BatteryFull,
  BatteryWarning,
  Bell,
  BellOff,
  Bluetooth,
  Brain,
  Camera,
  Cpu,
  Droplets,
  Flame,
  Heart,
  Lock,
  Moon,
  Music,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Settings,
  Signal,
  SkipBack,
  SkipForward,
  Sparkles,
  Sun,
  Usb,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { useCompanion } from '../context/CompanionContext';
import { useLauncher, type IslandMood } from '../context/LauncherContext';
import { isNativeAndroid } from '../lib/androidBridge';
import {
  ISLAND_EXPRESSIONS,
  getIslandExpression,
  mapCompanionToIslandKey,
  type IslandExpressionKey,
  type IslandExpressionPreset,
} from '../lib/dynamicIslandAssets';

const AMBIENT_TRACKS = [
  {
    title: 'Lost in Dreams',
    artist: 'NEXORA Ambient',
    freq: 220,
    accent: 'from-fuchsia-500 via-purple-600 to-indigo-700',
  },
  {
    title: 'Azure Horizon',
    artist: 'Focus Studio',
    freq: 196,
    accent: 'from-cyan-500 via-sky-600 to-indigo-700',
  },
  {
    title: 'Evening Tide',
    artist: 'Calm Sessions',
    freq: 174.6,
    accent: 'from-pink-500 via-rose-600 to-purple-800',
  },
];

const AUTO_COLLAPSE_MS = 20_000;

interface ExternalMusicState {
  playing: boolean;
  title: string;
  artist: string;
}

interface VerticalSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  icon: React.ReactNode;
  accentGradient: string;
  onChange: (next: number) => void;
  onIconClick?: () => void;
}

const VerticalSlider: React.FC<VerticalSliderProps> = ({
  label,
  value,
  min,
  max,
  icon,
  accentGradient,
  onChange,
  onIconClick,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      onChange(Math.round(min + ratio * (max - min)));
    },
    [min, max, onChange]
  );

  const iconOverFill = pct >= 28;

  return (
    <div className="relative flex h-full min-h-[6.25rem] w-full flex-col items-center justify-end overflow-hidden rounded-[1.15rem] border border-white/14 bg-[#0b0618]/75 shadow-[inset_0_2px_10px_rgba(0,0,0,0.45)]">
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(Math.min(max, value + 5));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(Math.max(min, value - 5));
          }
        }}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientY(e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromClientY(e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        className="absolute inset-0 cursor-ns-resize touch-none"
      >
        <div
          className={`absolute inset-x-0 bottom-0 bg-gradient-to-t ${accentGradient} transition-[height] duration-75`}
          style={{ height: `${pct}%` }}
        />
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onIconClick?.();
        }}
        aria-label={label}
        className={`relative z-10 mb-2 flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white/15 ${
          iconOverFill ? 'text-white' : 'text-slate-300'
        }`}
      >
        {icon}
      </button>
    </div>
  );
};

function renderPresetBadgeIcon(preset: IslandExpressionPreset, className = 'h-3.5 w-3.5') {
  switch (preset.badgeIcon) {
    case 'charging':
      return <Zap className={`${className} di-anim-charge-zap fill-emerald-400 text-emerald-300`} />;
    case 'low_battery':
      return <BatteryWarning className={`${className} di-anim-lowbat text-red-400`} />;
    case 'music':
      return <Music className={`${className} text-fuchsia-300`} />;
    case 'silent':
      return <Moon className={`${className} di-anim-moon fill-purple-300/80 text-purple-200`} />;
    case 'alarm':
      return <AlarmClock className={`${className} hd-bell-ring text-orange-300`} />;
    case 'flame':
      return <Flame className={`${className} text-rose-400`} />;
    case 'droplet':
      return <Droplets className={`${className} text-sky-300`} />;
    case 'brain':
      return <Brain className={`${className} text-indigo-300`} />;
    case 'sparkles':
      return <Sparkles className={`${className} text-sky-300`} />;
    case 'blush':
      return <Heart className={`${className} fill-pink-400 text-pink-200`} />;
    case 'moon':
      return <Moon className={`${className} text-violet-300`} />;
    default:
      return <Heart className={`${className} fill-pink-300 text-pink-200`} />;
  }
}

function getMotionClass(motion: IslandExpressionPreset['motion'], enabled: boolean): string {
  if (!enabled) return '';
  switch (motion) {
    case 'music':
      return 'di-anim-music';
    case 'bounce':
      return 'yd-anim-bounce';
    case 'shake':
      return 'yd-anim-shake';
    case 'alarm':
      return 'hd-anim-alarm';
    case 'drowsy':
      return 'yd-anim-drowsy';
    case 'tilt':
      return 'yd-anim-tilt';
    case 'pulse':
      return 'di-anim-lowbat';
    default:
      return 'yd-anim-bob';
  }
}

export const DynamicIsland: React.FC = () => {
  const {
    windows,
    settings,
    quickSettings,
    updateQuickSettings,
    battery,
    online,
    systemStatus,
    openAndroidPanel,
    requestSystemPermissions,
    notifications,
    dynamicIslandExpanded,
    setDynamicIslandExpanded,
    setNotificationCenterOpen,
    setStartMenuOpen,
    setWindowManagerOpen,
    setSessionMode,
    restartLauncher,
    shutdownLauncher,
    openApp,
    islandActivity,
    triggerIslandMood,
    dismissIslandAlarm,
    snoozeIslandAlarm,
  } = useLauncher();

  const {
    settings: companionSettings,
    activeExpression,
    activeReason,
    telemetry,
    customPngs,
    setManualExpression,
    triggerTapReaction,
  } = useCompanion();

  const wrapperRef = useRef<HTMLDivElement>(null);
  const swipeStartY = useRef<number | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const autoCollapseTimer = useRef<number | null>(null);
  const didLongPress = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);

  // Edge detection refs so device alerts fire ONLY on real transitions (never duplicated)
  const initializedEdgesRef = useRef(false);
  const prevWifiRef = useRef<boolean>(false);
  const prevBtRef = useRef<boolean>(false);
  const prevDndRef = useRef<boolean>(false);
  const prevChargingRef = useRef<boolean>(false);
  const prevFullRef = useRef<boolean>(false);

  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlayingAmbient, setIsPlayingAmbient] = useState(false);
  const [externalMusic, setExternalMusic] = useState<ExternalMusicState>({
    playing: false,
    title: '',
    artist: '',
  });
  const [manualIslandKey, setManualIslandKey] = useState<IslandExpressionKey | null>(null);
  const [powerMenuOpen, setPowerMenuOpen] = useState(false);
  const [squishing, setSquishing] = useState(false);

  const ambientTrack = AMBIENT_TRACKS[trackIndex];
  const anyMusicPlaying = externalMusic.playing || isPlayingAmbient;
  const displayTrackTitle = externalMusic.playing ? externalMusic.title : ambientTrack.title;
  const displayTrackArtist = externalMusic.playing ? externalMusic.artist : ambientTrack.artist;

  const isNative = systemStatus.source === 'android-native' || isNativeAndroid();
  const effectiveBatterySupported =
    (isNative && systemStatus.batterySupported) || telemetry.batterySupported || battery.supported;
  const effectiveBatteryPct =
    isNative && systemStatus.batterySupported && systemStatus.batteryLevel !== null
      ? systemStatus.batteryLevel
      : telemetry.batterySupported && telemetry.batteryLevel !== null
        ? telemetry.batteryLevel
        : battery.level;
  const effectiveCharging =
    isNative && systemStatus.batterySupported
      ? systemStatus.charging
      : telemetry.batterySupported
        ? telemetry.charging
        : battery.charging;
  const effectiveBatterySaver = Boolean(
    isNative ? systemStatus.batterySaver : telemetry.batterySaver ?? quickSettings.batterySaver
  );
  const effectiveAirplaneMode = isNative ? systemStatus.airplaneMode : quickSettings.airplaneMode;
  const effectiveOnline = isNative ? systemStatus.internetValidated : online;

  const wifiEnabled = isNative ? Boolean(systemStatus.wifiEnabled) : quickSettings.wifi && !effectiveAirplaneMode;
  const wifiConnected = isNative
    ? Boolean(systemStatus.wifiConnected)
    : wifiEnabled && effectiveOnline;
  const wifiValidated = isNative ? Boolean(systemStatus.wifiInternetValidated) : wifiConnected;
  const wifiActive = wifiValidated && !effectiveAirplaneMode;

  const btEnabled = isNative ? Boolean(systemStatus.bluetoothEnabled) : quickSettings.bluetooth && !effectiveAirplaneMode;
  const btConnected = isNative ? Boolean(systemStatus.bluetoothConnected) : false;
  const btActive = btEnabled && !effectiveAirplaneMode;

  const cellEnabled = isNative
    ? Boolean(systemStatus.mobileDataEnabled || systemStatus.cellularConnected)
    : quickSettings.cellular && !effectiveAirplaneMode;
  const cellConnected = isNative ? Boolean(systemStatus.cellularInternetValidated) : false;
  const cellActive = isNative
    ? Boolean(systemStatus.cellularInternetValidated || systemStatus.cellularConnected || systemStatus.mobileDataEnabled) &&
      !effectiveAirplaneMode &&
      systemStatus.mobileDataState !== 'no_sim' &&
      systemStatus.mobileDataState !== 'no_signal'
    : cellEnabled;

  const wifiSubLabel = (() => {
    if (!isNative) return wifiActive ? 'Online' : 'Offline';
    if (systemStatus.wifiStatus === 'connected') {
      return systemStatus.wifiSsid || (systemStatus.wifiSignalLevel !== null ? `Sinyal ${systemStatus.wifiSignalLevel}/4` : 'Terhubung');
    }
    if (systemStatus.wifiStatus === 'connected_no_internet') return 'Tanpa Inet';
    if (systemStatus.wifiStatus === 'enabled_disconnected') return 'Terputus';
    if (systemStatus.wifiStatus === 'airplane') return 'Pesawat';
    return 'Mati';
  })();

  const cellSubLabel = (() => {
    if (!isNative) return cellEnabled ? 'Data' : 'Mati';
    if (systemStatus.mobileDataState === 'airplane') return 'Pesawat';
    if (systemStatus.mobileDataState === 'no_sim') return 'No SIM';
    if (systemStatus.mobileDataState === 'no_signal') return 'No Signal';
    if (systemStatus.mobileDataState === 'connected') {
      return systemStatus.cellularNetworkType !== 'Unknown' ? systemStatus.cellularNetworkType : 'Terhubung';
    }
    if (systemStatus.mobileDataState === 'connected_no_internet') return 'Tanpa Inet';
    if (systemStatus.mobileDataState === 'enabled_standby') return systemStatus.cellularNetworkType || 'Siaga';
    if (systemStatus.mobileDataState === 'off') return 'Mati';
    return 'Data';
  })();

  const btSubLabel = (() => {
    if (!isNative) return btActive ? 'BT' : 'Mati';
    if (!btEnabled) return 'Mati';
    if (btConnected) {
      return systemStatus.bluetoothConnectedCount > 0 ? `${systemStatus.bluetoothConnectedCount} Aktif` : 'Terhubung';
    }
    return 'Aktif';
  })();

  const networkCardTitle = (() => {
    if (effectiveAirplaneMode) return 'Pesawat';
    if (effectiveOnline) {
      if (isNative && systemStatus.activeTransport === 'cellular') {
        return systemStatus.cellularNetworkType !== 'Unknown' ? systemStatus.cellularNetworkType : 'Seluler';
      }
      return 'Online';
    }
    if (isNative && (wifiConnected || systemStatus.cellularConnected)) return 'No Internet';
    return 'Offline';
  })();

  const networkCardSub = (() => {
    if (isNative) {
      if (systemStatus.activeTransport === 'wifi') {
        if (systemStatus.wifiSsid) return systemStatus.wifiSsid;
        if (systemStatus.wifiSignalLevel !== null) return `Wi-Fi ${systemStatus.wifiSignalLevel}/4`;
        return 'Wi-Fi';
      }
      if (systemStatus.activeTransport === 'cellular') {
        return systemStatus.operatorName || systemStatus.cellularNetworkType || 'Seluler';
      }
      if (systemStatus.wifiStatus === 'enabled_disconnected') return 'Wi-Fi terputus';
      if (systemStatus.mobileDataState === 'no_signal') return 'No Signal';
      if (systemStatus.mobileDataState === 'no_sim') return 'No SIM';
    }
    return telemetry.downstreamMbps ? `${telemetry.downstreamMbps} Mbps` : 'Jaringan';
  })();

  const missingNativePerms = isNative ? systemStatus.permissions?.missingRuntime ?? [] : [];
  const silentActive = quickSettings.dnd || (quickSettings.muted && quickSettings.volume === 0);

  // Listen to real MusicApp playback broadcasts
  useEffect(() => {
    const onMusicState = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<ExternalMusicState>>).detail;
      if (!detail) return;
      setExternalMusic({
        playing: Boolean(detail.playing),
        title: detail.title || '',
        artist: detail.artist || '',
      });
      if (detail.playing) {
        setIsPlayingAmbient(false);
      }
    };
    window.addEventListener('artdesk:music-state', onMusicState);
    return () => window.removeEventListener('artdesk:music-state', onMusicState);
  }, []);

  // Real edge-triggered device notifications (deduplicated, never fires on first mount)
  useEffect(() => {
    const isFull = effectiveBatterySupported && effectiveCharging && effectiveBatteryPct >= 100;
    if (!initializedEdgesRef.current) {
      initializedEdgesRef.current = true;
      prevWifiRef.current = wifiActive;
      prevBtRef.current = btActive;
      prevDndRef.current = silentActive;
      prevChargingRef.current = effectiveCharging;
      prevFullRef.current = isFull;
      return;
    }

    if (prevChargingRef.current === false && effectiveCharging) {
      triggerIslandMood(isFull ? 'battery-full' : 'charging', {
        title: isFull ? 'Baterai Penuh' : 'Mengisi Daya',
        body: isFull ? '100% · Siap dilepas' : `${effectiveBatteryPct}% · Mengisi`,
        durationMs: 4200,
      });
    } else if (prevFullRef.current === false && isFull) {
      triggerIslandMood('battery-full', {
        title: 'Baterai Penuh',
        body: '100% · Pengisian selesai',
        durationMs: 4500,
      });
    } else if (prevDndRef.current === false && silentActive) {
      triggerIslandMood('silent', {
        title: 'Mode Senyap',
        body: 'Notifikasi akan dibisukan',
        durationMs: 3600,
      });
    } else if (prevBtRef.current === false && btActive) {
      triggerIslandMood('bluetooth', {
        title: 'Bluetooth Aktif',
        body: 'Siap terhubung ke perangkat',
        durationMs: 3400,
      });
    } else if (prevWifiRef.current === false && wifiActive) {
      triggerIslandMood('wifi', {
        title: 'Wi-Fi Terhubung',
        body: telemetry.downstreamMbps ? `${telemetry.downstreamMbps} Mbps` : 'Koneksi aktif',
        durationMs: 3200,
      });
    }

    prevWifiRef.current = wifiActive;
    prevBtRef.current = btActive;
    prevDndRef.current = silentActive;
    prevChargingRef.current = effectiveCharging;
    prevFullRef.current = isFull;
  }, [
    wifiActive,
    btActive,
    silentActive,
    effectiveCharging,
    effectiveBatteryPct,
    effectiveBatterySupported,
    telemetry.downstreamMbps,
    triggerIslandMood,
  ]);

  // Auto-collapse timer when expanded panel is left idle
  const bumpAutoCollapse = useCallback(() => {
    if (autoCollapseTimer.current !== null) {
      window.clearTimeout(autoCollapseTimer.current);
      autoCollapseTimer.current = null;
    }
    if (!dynamicIslandExpanded) return;
    autoCollapseTimer.current = window.setTimeout(() => {
      setDynamicIslandExpanded(false);
    }, AUTO_COLLAPSE_MS);
  }, [dynamicIslandExpanded, setDynamicIslandExpanded]);

  useEffect(() => {
    if (!dynamicIslandExpanded) {
      if (autoCollapseTimer.current !== null) {
        window.clearTimeout(autoCollapseTimer.current);
        autoCollapseTimer.current = null;
      }
      setPowerMenuOpen(false);
      return;
    }
    bumpAutoCollapse();
    const onDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setDynamicIslandExpanded(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDynamicIslandExpanded(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      if (autoCollapseTimer.current !== null) {
        window.clearTimeout(autoCollapseTimer.current);
        autoCollapseTimer.current = null;
      }
    };
  }, [bumpAutoCollapse, dynamicIslandExpanded, setDynamicIslandExpanded]);

  // Built-in ambient Web Audio playback
  const stopAmbientAudio = useCallback(() => {
    try {
      oscRef.current?.stop();
    } catch {
      // already stopped
    }
    oscRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    gainNodeRef.current = null;
  }, []);

  const startAmbientAudio = useCallback(
    (freq: number) => {
      stopAmbientAudio();
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        osc.type = 'sine';
        osc.frequency.value = freq;
        filter.type = 'lowpass';
        filter.frequency.value = 460;
        gain.gain.value = quickSettings.muted ? 0 : (quickSettings.volume / 100) * 0.06;
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        audioCtxRef.current = ctx;
        gainNodeRef.current = gain;
        oscRef.current = osc;
      } catch {
        // Web Audio unavailable
      }
    },
    [quickSettings.muted, quickSettings.volume, stopAmbientAudio]
  );

  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      const vol = quickSettings.muted ? 0 : (quickSettings.volume / 100) * 0.06;
      gainNodeRef.current.gain.setTargetAtTime(vol, audioCtxRef.current.currentTime, 0.05);
    }
  }, [quickSettings.volume, quickSettings.muted]);

  useEffect(() => {
    if (isPlayingAmbient) {
      startAmbientAudio(ambientTrack.freq);
    } else {
      stopAmbientAudio();
    }
    return stopAmbientAudio;
  }, [isPlayingAmbient, ambientTrack.freq, startAmbientAudio, stopAmbientAudio]);

  useEffect(() => {
    return () => {
      if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    };
  }, []);

  // Derive live compact pill mood with strict priority (never flickers)
  const activeMood: IslandMood = useMemo(() => {
    if (islandActivity.mood !== 'idle') return islandActivity.mood;
    if (effectiveBatterySupported && !effectiveCharging && effectiveBatteryPct <= 20) {
      return 'low-battery';
    }
    if (anyMusicPlaying) return 'music';
    if (silentActive) return 'silent';
    if (effectiveBatterySupported && effectiveCharging) {
      return effectiveBatteryPct >= 100 ? 'battery-full' : 'charging';
    }
    return 'idle';
  }, [
    islandActivity.mood,
    effectiveBatterySupported,
    effectiveCharging,
    effectiveBatteryPct,
    anyMusicPlaying,
    silentActive,
  ]);

  // Select the exact 3D anime expression preset matching live device state (or manual pick)
  const resolvedExpressionKey: IslandExpressionKey = useMemo(() => {
    if (manualIslandKey) return manualIslandKey;
    switch (activeMood) {
      case 'alarm':
        return 'surprised';
      case 'low-battery':
        return 'battery_low';
      case 'charging':
      case 'battery-full':
        return 'charging';
      case 'music':
        return 'music';
      case 'silent':
        return 'silent';
      case 'angry':
        return 'angry';
      case 'screenshot':
        return 'wink';
      case 'device':
      case 'wifi':
      case 'bluetooth':
        return 'happy';
      case 'notif':
        return 'surprised';
      case 'relieved':
        return 'wink';
      default:
        return mapCompanionToIslandKey(activeExpression.id);
    }
  }, [manualIslandKey, activeMood, activeExpression.id]);

  const activePreset = getIslandExpression(resolvedExpressionKey);
  const characterImageSrc = customPngs[activePreset.companionId] || activePreset.image;
  const animate = settings.animations && !settings.lowRamMode;
  const motionClass = getMotionClass(activePreset.motion, animate);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read),
    [notifications]
  );
  const recentNotifications = useMemo(() => notifications.slice(0, 3), [notifications]);

  if (!settings.showDynamicIsland) return null;

  const isLiveBanner = !dynamicIslandExpanded && activeMood !== 'idle';
  const islandOnTop = dynamicIslandExpanded || isLiveBanner;

  const openControlCenter = () => {
    setStartMenuOpen(false);
    setNotificationCenterOpen(false);
    setWindowManagerOpen(false);
    setDynamicIslandExpanded(true);
    try {
      navigator.vibrate?.(12);
    } catch {
      // Haptics unavailable
    }
  };

  const closePanelCleanly = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (autoCollapseTimer.current !== null) {
      window.clearTimeout(autoCollapseTimer.current);
      autoCollapseTimer.current = null;
    }
    setPowerMenuOpen(false);
    setDynamicIslandExpanded(false);
  };

  const triggerSquish = () => {
    setSquishing(true);
    window.setTimeout(() => setSquishing(false), 360);
  };

  const handleHeaderPointerDown = (e: React.PointerEvent) => {
    swipeStartY.current = e.clientY;
    didLongPress.current = false;
    if (!dynamicIslandExpanded) {
      longPressTimer.current = window.setTimeout(() => {
        didLongPress.current = true;
        openControlCenter();
      }, 420);
    }
  };

  const handleHeaderPointerUp = (e: React.PointerEvent) => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (swipeStartY.current === null) return;
    const dy = e.clientY - swipeStartY.current;
    swipeStartY.current = null;
    if (!dynamicIslandExpanded && dy > 18) {
      didLongPress.current = true;
      openControlCenter();
    } else if (dynamicIslandExpanded && dy < -18) {
      didLongPress.current = true;
      closePanelCleanly();
    }
  };

  const handleHeaderClick = () => {
    if (didLongPress.current) {
      didLongPress.current = false;
      return;
    }
    if (activeMood === 'alarm' && !dynamicIslandExpanded) return;
    triggerSquish();
    if (dynamicIslandExpanded) {
      closePanelCleanly();
    } else {
      triggerTapReaction();
      openControlCenter();
    }
  };

  const handleMusicAction = (action: 'toggle' | 'prev' | 'next', e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (externalMusic.playing) {
      window.dispatchEvent(new CustomEvent('artdesk:music-control', { detail: { action } }));
      return;
    }
    if (action === 'toggle') setIsPlayingAmbient((p) => !p);
    else if (action === 'prev') {
      setTrackIndex((i) => (i - 1 + AMBIENT_TRACKS.length) % AMBIENT_TRACKS.length);
    } else {
      setTrackIndex((i) => (i + 1) % AMBIENT_TRACKS.length);
    }
  };

  const handleSelectExpression = (preset: IslandExpressionPreset) => {
    setManualIslandKey(preset.key);
    setManualExpression(preset.companionId);
  };

  const handleResetAuto = () => {
    setManualIslandKey(null);
    setManualExpression(null);
  };

  const liveSubtitle = (() => {
    if (manualIslandKey) return activePreset.moodLine;
    switch (activeMood) {
      case 'alarm':
        return islandActivity.body || 'Pengingat berbunyi';
      case 'low-battery':
        return `${effectiveBatteryPct}% · Segera isi daya`;
      case 'charging':
        return `${effectiveBatteryPct}% · Mengisi daya`;
      case 'battery-full':
        return '100% · Baterai penuh';
      case 'music':
        return displayTrackTitle;
      case 'silent':
        return 'Notifikasi akan dibisukan';
      case 'screenshot':
        return islandActivity.body || 'Tersimpan di galeri';
      case 'wifi':
        return islandActivity.body || 'Koneksi aktif';
      case 'bluetooth':
        return islandActivity.body || 'Terhubung dengan perangkat';
      case 'device':
        return islandActivity.body || 'Perangkat terhubung';
      case 'angry':
        return islandActivity.title || 'Peringatan sistem';
      case 'notif':
        return islandActivity.title || 'Notifikasi masuk';
      default:
        return activeReason || activePreset.moodLine;
    }
  })();

  // Determine exact compact pill styling per active condition (matching reference image!)
  const pillBorder =
    activeMood === 'music'
      ? '#a855f7'
      : activeMood === 'charging' || activeMood === 'battery-full'
        ? '#22c55e'
        : activeMood === 'low-battery'
          ? '#ef4444'
          : activeMood === 'silent'
            ? '#9333ea'
            : activeMood === 'wifi' || activeMood === 'bluetooth' || activeMood === 'device'
              ? '#38bdf8'
              : activeMood === 'screenshot'
                ? '#c084fc'
                : activeMood === 'alarm'
                  ? '#fb923c'
                  : activePreset.borderColor;

  const pillWidthClass = dynamicIslandExpanded
    ? 'w-[min(23.5rem,calc(100vw-1rem))] max-h-[calc(100dvh-5rem)] rounded-[1.85rem]'
    : activeMood === 'alarm'
      ? 'h-[3.35rem] w-[min(23rem,calc(100vw-1rem))] rounded-full'
      : activeMood === 'music'
        ? 'h-[3.35rem] w-[min(22.5rem,calc(100vw-1rem))] rounded-full'
        : activeMood === 'charging' ||
            activeMood === 'battery-full' ||
            activeMood === 'low-battery' ||
            activeMood === 'silent' ||
            activeMood === 'screenshot' ||
            activeMood === 'wifi' ||
            activeMood === 'bluetooth' ||
            activeMood === 'device' ||
            activeMood === 'notif' ||
            activeMood === 'angry'
          ? 'h-[3.2rem] w-[min(20.5rem,calc(100vw-1rem))] rounded-full'
          : 'h-[2.65rem] w-[min(15.5rem,calc(100vw-1.5rem))] rounded-full';

  const pillGlowStyle: React.CSSProperties = {
    borderColor: `${pillBorder}cc`,
    background: activePreset.pillGradient,
    boxShadow: dynamicIslandExpanded
      ? `0 24px 56px rgba(5, 2, 16, 0.72), 0 0 32px ${activePreset.glowColor}, 0 0 60px ${activePreset.secondaryGlow}, inset 0 1px 0 rgba(255,255,255,0.22)`
      : `0 12px 30px rgba(5, 2, 16, 0.62), 0 0 22px ${activePreset.glowColor}, 0 0 42px ${activePreset.secondaryGlow}, inset 0 1px 0 rgba(255,255,255,0.24)`,
  };

  const renderConditionLeadIcon = () => {
    switch (activeMood) {
      case 'music':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 via-violet-600 to-fuchsia-500 text-white shadow-[0_0_14px_rgba(168,85,247,0.75)]">
            <Music className="h-4 w-4" />
          </div>
        );
      case 'charging':
      case 'battery-full':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-green-600 text-white shadow-[0_0_16px_rgba(34,197,94,0.85)]">
            {activeMood === 'battery-full' ? (
              <BatteryFull className="h-4 w-4" />
            ) : (
              <BatteryCharging className="h-4 w-4 di-anim-charge-zap" />
            )}
          </div>
        );
      case 'low-battery':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-red-500 to-rose-700 text-white shadow-[0_0_16px_rgba(239,68,68,0.9)]">
            <BatteryWarning className="h-4 w-4 di-anim-lowbat" />
          </div>
        );
      case 'silent':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 to-indigo-700 text-white shadow-[0_0_14px_rgba(147,51,234,0.78)]">
            <Moon className="h-4 w-4 di-anim-moon fill-purple-100/80" />
          </div>
        );
      case 'alarm':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-rose-600 text-white shadow-[0_0_16px_rgba(251,146,60,0.88)]">
            <AlarmClock className="h-4 w-4 hd-bell-ring" />
          </div>
        );
      case 'screenshot':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-violet-600 text-white shadow-[0_0_14px_rgba(236,72,153,0.8)]">
            <Camera className="h-4 w-4" />
          </div>
        );
      case 'device':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-[0_0_14px_rgba(56,189,248,0.8)]">
            <Usb className="h-4 w-4" />
          </div>
        );
      case 'wifi':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 text-white shadow-[0_0_14px_rgba(56,189,248,0.8)]">
            <Wifi className="h-4 w-4" />
          </div>
        );
      case 'bluetooth':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-[0_0_14px_rgba(99,102,241,0.8)]">
            <Bluetooth className="h-4 w-4" />
          </div>
        );
      case 'angry':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-pink-700 text-white shadow-[0_0_14px_rgba(244,63,94,0.85)]">
            <Flame className="h-4 w-4" />
          </div>
        );
      case 'notif':
        return (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-purple-600 text-white shadow-[0_0_14px_rgba(56,189,248,0.75)]">
            <Bell className="h-4 w-4" />
          </div>
        );
      default:
        return null;
    }
  };

  const hasFullscreenWindow = windows.some(
    (w) => !w.isClosing && !w.minimized && (w.fullscreen || w.snapMode === 'fullscreen')
  );
  if (hasFullscreenWindow && !dynamicIslandExpanded) return null;

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 top-1.5 flex justify-center px-2 ${
        islandOnTop ? 'z-[220]' : 'z-[25]'
      }`}
    >
      <div
        ref={wrapperRef}
        onPointerDown={dynamicIslandExpanded ? bumpAutoCollapse : undefined}
        onMouseMove={dynamicIslandExpanded ? bumpAutoCollapse : undefined}
        className="relative flex flex-col items-center"
      >
        <div
          id="hd-dynamic-island"
          style={pillGlowStyle}
          className={`pointer-events-auto relative overflow-hidden border-[1.5px] text-white backdrop-blur-2xl transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] di-anim-enter ${
            squishing ? 'hd-anim-squish' : ''
          } ${pillWidthClass}`}
        >
          {/* Ambient neon corner sheen inside glass pill */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-6 -top-8 h-16 opacity-35 blur-2xl"
            style={{
              background: `linear-gradient(90deg, ${activePreset.secondaryGlow}, ${activePreset.glowColor}, transparent)`,
            }}
          />

          {/* ===== COMPACT / LIVE CONDITION STATES ===== */}
          {!dynamicIslandExpanded ? (
            activeMood === 'alarm' ? (
              <div className="relative flex h-full items-center justify-between gap-2 pl-2.5 pr-2">
                <div className="flex min-w-0 items-center gap-2">
                  {renderConditionLeadIcon()}
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-[0.72rem] font-bold text-white">
                      {islandActivity.title || 'Alarm Aktif'}
                    </div>
                    <div className="truncate text-[0.625rem] text-orange-200/90">
                      {islandActivity.body || 'Waktunya bangun!'}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => snoozeIslandAlarm(5)}
                    className="rounded-full bg-white/16 px-2.5 py-1 text-[0.625rem] font-semibold text-white transition hover:bg-white/25 whitespace-nowrap"
                  >
                    Tunda
                  </button>
                  <button
                    type="button"
                    onClick={dismissIslandAlarm}
                    className="rounded-full bg-gradient-to-r from-rose-500 to-orange-500 px-2.5 py-1 text-[0.625rem] font-semibold text-white shadow hover:brightness-110 whitespace-nowrap"
                  >
                    Matikan
                  </button>
                  <div className={`h-9 w-9 shrink-0 overflow-hidden rounded-full border border-orange-300/60 bg-[#0b0616] ${motionClass}`}>
                    <img
                      src={characterImageSrc}
                      alt={activePreset.label}
                      className="h-full w-full object-cover"
                      draggable={false}
                    />
                  </div>
                </div>
              </div>
            ) : activeMood === 'music' ? (
              <div
                onClick={handleHeaderClick}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleHeaderClick();
                }}
                className="relative flex h-full cursor-pointer items-center justify-between gap-2 pl-2.5 pr-1.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {renderConditionLeadIcon()}
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex items-center gap-1.5 text-[0.58rem] font-medium text-fuchsia-200/85">
                      <span>Now Playing</span>
                      {animate && (
                        <span className="inline-flex h-2.5 items-end gap-[2px]" aria-hidden="true">
                          <span className="di-eq-bar h-full w-[2px] rounded-full bg-pink-400" />
                          <span className="di-eq-bar di-eq-bar-2 h-full w-[2px] rounded-full bg-violet-400" />
                          <span className="di-eq-bar di-eq-bar-3 h-full w-[2px] rounded-full bg-sky-400" />
                          <span className="di-eq-bar di-eq-bar-4 h-full w-[2px] rounded-full bg-fuchsia-300" />
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[0.74rem] font-bold text-white">
                      {displayTrackTitle}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label="Track sebelumnya"
                    onClick={(e) => handleMusicAction('prev', e)}
                    className="flex h-6.5 w-6.5 items-center justify-center rounded-full text-white/85 hover:bg-white/15"
                  >
                    <SkipBack className="h-3.5 w-3.5 fill-current" />
                  </button>
                  <button
                    type="button"
                    aria-label="Jeda musik"
                    onClick={(e) => handleMusicAction('toggle', e)}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-fuchsia-300/70 bg-purple-600/80 text-white shadow-[0_0_12px_rgba(168,85,247,0.75)] hover:brightness-110"
                  >
                    {anyMusicPlaying ? (
                      <Pause className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Track berikutnya"
                    onClick={(e) => handleMusicAction('next', e)}
                    className="flex h-6.5 w-6.5 items-center justify-center rounded-full text-white/85 hover:bg-white/15"
                  >
                    <SkipForward className="h-3.5 w-3.5 fill-current" />
                  </button>
                  <div className={`ml-0.5 h-10 w-10 shrink-0 overflow-hidden rounded-full border border-purple-300/70 bg-[#0b0616] shadow-[0_0_12px_rgba(168,85,247,0.6)] ${motionClass}`}>
                    <img
                      src={characterImageSrc}
                      alt={activePreset.label}
                      className="h-full w-full object-cover"
                      draggable={false}
                    />
                  </div>
                </div>
              </div>
            ) : activeMood !== 'idle' ? (
              <button
                type="button"
                onClick={handleHeaderClick}
                onPointerDown={handleHeaderPointerDown}
                onPointerUp={handleHeaderPointerUp}
                aria-expanded={false}
                aria-label="Buka Dynamic Island"
                className="relative flex h-full w-full touch-none items-center justify-between gap-2.5 pl-2.5 pr-1.5 text-left"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {renderConditionLeadIcon()}
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="truncate text-[0.75rem] font-bold text-white">
                      {activeMood === 'charging'
                        ? 'Mengisi Daya'
                        : activeMood === 'battery-full'
                          ? 'Baterai Penuh'
                          : activeMood === 'low-battery'
                            ? 'Baterai Lemah'
                            : activeMood === 'silent'
                              ? 'Mode Senyap'
                              : islandActivity.title || activePreset.label}
                    </div>
                    <div className={`truncate text-[0.635rem] font-medium ${activePreset.textAccent}`}>
                      {liveSubtitle}
                    </div>
                  </div>
                </div>

                {/* Right visual anchor: Screenshot thumbnail OR Silent bell-off OR 3D anime character */}
                <div className="relative flex shrink-0 items-center gap-1.5">
                  {activeMood === 'silent' && (
                    <BellOff className="h-4.5 w-4.5 text-purple-200/90" aria-hidden="true" />
                  )}
                  {activeMood === 'screenshot' && islandActivity.thumbnailUrl ? (
                    <img
                      src={islandActivity.thumbnailUrl}
                      alt="Pratinjau screenshot"
                      className="h-9 w-12 rounded-lg border border-pink-300/60 object-cover shadow"
                    />
                  ) : null}
                  <div
                    className={`relative h-10 w-10 shrink-0 overflow-hidden rounded-full border bg-[#0b0616] ${motionClass}`}
                    style={{
                      borderColor: `${pillBorder}cc`,
                      boxShadow: `0 0 12px ${activePreset.glowColor}`,
                    }}
                  >
                    <img
                      src={characterImageSrc}
                      alt={activePreset.label}
                      className="h-full w-full object-cover"
                      draggable={false}
                    />
                  </div>
                </div>
              </button>
            ) : (
              /* Idle Compact Futuristic Capsule */
              <button
                type="button"
                onClick={handleHeaderClick}
                onPointerDown={handleHeaderPointerDown}
                onPointerUp={handleHeaderPointerUp}
                aria-expanded={false}
                aria-label="Buka Dynamic Island"
                className="relative flex h-full w-full touch-none items-center justify-between gap-2 pl-1.5 pr-3 text-white"
              >
                {/* Integrated 3D Anime Companion Avatar */}
                <div className="flex shrink-0 items-center gap-2">
                  <div
                    className={`relative h-8 w-8 overflow-hidden rounded-full border bg-[#0b0616] ${motionClass}`}
                    style={{
                      borderColor: `${activePreset.borderColor}bb`,
                      boxShadow: `0 0 10px ${activePreset.glowColor}`,
                    }}
                  >
                    <img
                      src={characterImageSrc}
                      alt={activePreset.label}
                      className="h-full w-full object-cover"
                      draggable={false}
                    />
                  </div>
                  {renderPresetBadgeIcon(activePreset, 'h-3.5 w-3.5')}
                </div>

                {/* Right compact telemetry */}
                <div className="flex shrink-0 items-center gap-1.5">
                  {wifiActive ? (
                    <Wifi className="h-3.5 w-3.5 text-sky-300" />
                  ) : (
                    <WifiOff className="h-3.5 w-3.5 text-rose-300" />
                  )}
                  <span className="font-mono-tabular inline-flex items-center gap-0.5 rounded-md border border-white/25 bg-white/8 px-1.5 py-[1px] text-[10px] font-bold text-white">
                    {effectiveCharging && (
                      <Zap className="h-2.5 w-2.5 fill-emerald-400 text-emerald-300" />
                    )}
                    {effectiveBatteryPct}%
                  </span>
                </div>
              </button>
            )
          ) : (
            /* ===== EXPANDED PREMIUM CONTROL PANEL ===== */
            <div className="flex max-h-[calc(100dvh-5rem)] flex-col">
              {/* Top Header Bar with 3D Anime Character + Explicit Close X */}
              <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-white/10 px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl border-[1.5px] bg-[#0b0616] ${motionClass}`}
                    style={{
                      borderColor: `${activePreset.borderColor}dd`,
                      boxShadow: `0 0 16px ${activePreset.glowColor}`,
                    }}
                  >
                    <img
                      src={characterImageSrc}
                      alt={activePreset.label}
                      className="h-full w-full object-cover"
                      draggable={false}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {renderPresetBadgeIcon(activePreset, 'h-3.5 w-3.5')}
                      <span className="truncate text-sm font-bold text-white">
                        {activePreset.label}
                      </span>
                      {manualIslandKey && (
                        <button
                          type="button"
                          onClick={handleResetAuto}
                          className="inline-flex items-center gap-0.5 rounded-md bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200 hover:bg-sky-500/35"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          Auto
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-300/90">
                      {liveSubtitle}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closePanelCleanly}
                  aria-label="Tutup Dynamic Island"
                  title="Tutup panel"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/8 text-slate-200 transition hover:bg-rose-500/25 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Panel Body */}
              <div className="artdesk-scroll space-y-2.5 overflow-y-auto p-3">
                {/* Real-Time Device Telemetry Strip */}
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <button
                    type="button"
                    onClick={() => openAndroidPanel('battery_saver')}
                    className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2 text-left transition hover:bg-white/[0.11]"
                  >
                    {effectiveCharging ? (
                      <BatteryCharging className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : effectiveBatterySupported && effectiveBatteryPct <= 20 ? (
                      <BatteryWarning className="h-4 w-4 shrink-0 text-red-400" />
                    ) : (
                      <Battery className="h-4 w-4 shrink-0 text-pink-300" />
                    )}
                    <div className="min-w-0 leading-tight">
                      <div className="font-mono-tabular text-xs font-bold text-white">
                        {effectiveBatterySupported ? `${effectiveBatteryPct}%` : '--'}
                      </div>
                      <div className="truncate text-[9px] text-slate-300">
                        {effectiveCharging
                          ? effectiveBatteryPct >= 100
                            ? 'Penuh'
                            : 'Mengisi'
                          : effectiveBatterySaver
                            ? 'Hemat'
                            : (systemStatus.temperatureC ?? telemetry.temperatureC) !== null
                              ? `${systemStatus.temperatureC ?? telemetry.temperatureC}°C`
                              : effectiveBatterySupported
                                ? 'Baterai'
                                : 'N/A'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openAndroidPanel('internet')}
                    className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2 text-left transition hover:bg-white/[0.11]"
                  >
                    {effectiveOnline && (!isNative || systemStatus.activeTransport === 'wifi') ? (
                      <Wifi className="h-4 w-4 shrink-0 text-sky-400" />
                    ) : effectiveOnline && isNative && systemStatus.activeTransport === 'cellular' ? (
                      <Signal className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <WifiOff className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-xs font-bold text-white">
                        {networkCardTitle}
                      </div>
                      <div className="truncate text-[9px] text-slate-300">
                        {networkCardSub}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2">
                    <Cpu className="h-4 w-4 shrink-0 text-purple-300" />
                    <div className="min-w-0 leading-tight">
                      <div className="font-mono-tabular text-xs font-bold text-white">
                        {(systemStatus.ramUsedPercent ?? telemetry.ramUsedPercent) !== null
                          ? `${systemStatus.ramUsedPercent ?? telemetry.ramUsedPercent}%`
                          : 'Normal'}
                      </div>
                      <div className="truncate text-[9px] text-slate-300">Memori</div>
                    </div>
                  </div>
                </div>

                {missingNativePerms.length > 0 && (
                  <button
                    type="button"
                    onClick={() => requestSystemPermissions()}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-left text-[10px] font-medium text-amber-100 transition hover:bg-amber-500/25"
                  >
                    <span className="truncate">
                      Izinkan Lokasi/Telepon/BT untuk SSID, tipe 4G/5G & perangkat
                    </span>
                    <span className="shrink-0 font-bold text-amber-200">Izinkan</span>
                  </button>
                )}

                {/* Connectivity Controls + Volume / Brightness Sliders */}
                <div className="grid grid-cols-2 items-stretch gap-2.5">
                  <div className="grid grid-cols-2 grid-rows-2 gap-2 rounded-2xl border border-white/10 bg-white/[0.05] p-2">
                    <button
                      type="button"
                      title={`Wi-Fi: ${wifiSubLabel}${isNative ? ' (buka Pengaturan Android)' : ''}`}
                      aria-label="Pengaturan Wi-Fi"
                      aria-pressed={wifiActive || wifiEnabled}
                      onClick={() => openAndroidPanel('internet')}
                      className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-2 text-[10px] font-semibold transition ${
                        wifiActive
                          ? 'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-[0_4px_14px_rgba(14,165,233,0.4)]'
                          : wifiConnected || wifiEnabled
                            ? 'border border-sky-400/40 bg-sky-500/25 text-sky-100'
                            : 'bg-white/8 text-slate-300 hover:bg-white/14'
                      }`}
                    >
                      {wifiConnected || wifiEnabled ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
                      <span className="max-w-full truncate">Wi-Fi</span>
                      <span className="max-w-full truncate text-[8px] font-normal opacity-85">{wifiSubLabel}</span>
                    </button>

                    <button
                      type="button"
                      title={`Bluetooth: ${btSubLabel}${isNative ? ' (buka Pengaturan Android)' : ''}`}
                      aria-label="Pengaturan Bluetooth"
                      aria-pressed={btActive}
                      onClick={() => openAndroidPanel('bluetooth')}
                      className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-2 text-[10px] font-semibold transition ${
                        btConnected
                          ? 'bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-[0_4px_14px_rgba(99,102,241,0.4)]'
                          : btActive
                            ? 'border border-indigo-400/40 bg-indigo-500/25 text-indigo-100'
                            : 'bg-white/8 text-slate-300 hover:bg-white/14'
                      }`}
                    >
                      <Bluetooth className="h-4 w-4" />
                      <span className="max-w-full truncate">BT</span>
                      <span className="max-w-full truncate text-[8px] font-normal opacity-85">{btSubLabel}</span>
                    </button>

                    <button
                      type="button"
                      title={`Data Seluler: ${cellSubLabel}${isNative ? ' (buka Pengaturan Android)' : ''}`}
                      aria-label="Pengaturan Data Seluler"
                      aria-pressed={cellActive}
                      onClick={() => openAndroidPanel('mobile_data')}
                      className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-2 text-[10px] font-semibold transition ${
                        cellConnected
                          ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-[0_4px_14px_rgba(16,185,129,0.4)]'
                          : cellActive
                            ? 'border border-emerald-400/40 bg-emerald-500/25 text-emerald-100'
                            : 'bg-white/8 text-slate-300 hover:bg-white/14'
                      }`}
                    >
                      <Signal className="h-4 w-4" />
                      <span className="max-w-full truncate">Data</span>
                      <span className="max-w-full truncate text-[8px] font-normal opacity-85">{cellSubLabel}</span>
                    </button>

                    <button
                      type="button"
                      title="Mode Senyap"
                      aria-label="Toggle Mode Senyap"
                      aria-pressed={silentActive}
                      onClick={() => updateQuickSettings({ dnd: !quickSettings.dnd })}
                      className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-2 text-[10px] font-semibold transition ${
                        silentActive
                          ? 'bg-gradient-to-br from-purple-500 to-fuchsia-600 text-white shadow-[0_4px_14px_rgba(168,85,247,0.45)]'
                          : 'bg-white/8 text-slate-300 hover:bg-white/14'
                      }`}
                    >
                      <Moon className="h-4 w-4" />
                      <span className="max-w-full truncate">Senyap</span>
                      <span className="max-w-full truncate text-[8px] font-normal opacity-85">
                        {silentActive ? 'Aktif' : 'Mati'}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 items-stretch gap-2">
                    <VerticalSlider
                      label="Volume Audio"
                      value={quickSettings.muted ? 0 : quickSettings.volume}
                      min={0}
                      max={100}
                      accentGradient="from-purple-600 via-fuchsia-500 to-pink-400"
                      onChange={(v) => updateQuickSettings({ volume: v, muted: v === 0 })}
                      onIconClick={() => updateQuickSettings({ muted: !quickSettings.muted })}
                      icon={
                        quickSettings.muted || quickSettings.volume === 0 ? (
                          <VolumeX className="h-4 w-4" />
                        ) : (
                          <Volume2 className="h-4 w-4" />
                        )
                      }
                    />
                    <VerticalSlider
                      label="Kecerahan Layar"
                      value={quickSettings.brightness}
                      min={30}
                      max={100}
                      accentGradient="from-blue-600 via-sky-500 to-cyan-300"
                      onChange={(v) => updateQuickSettings({ brightness: v })}
                      icon={<Sun className="h-4 w-4" />}
                    />
                  </div>
                </div>

                {/* Music Player Bar */}
                <div className="flex items-center gap-2.5 rounded-2xl border border-purple-400/25 bg-gradient-to-r from-indigo-950/70 via-purple-950/65 to-fuchsia-950/55 px-3 py-2">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-purple-300/35 bg-[#0b0616]">
                    <img
                      src={getIslandExpression('music').image}
                      alt="Music"
                      className={`h-full w-full object-cover ${anyMusicPlaying && animate ? 'di-anim-music' : ''}`}
                      draggable={false}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-white">{displayTrackTitle}</div>
                    <div className="truncate text-[10px] text-fuchsia-200/80">
                      {anyMusicPlaying ? `Sedang diputar · ${displayTrackArtist}` : displayTrackArtist}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      aria-label="Track sebelumnya"
                      onClick={(e) => handleMusicAction('prev', e)}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-slate-200 hover:bg-white/12"
                    >
                      <SkipBack className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={anyMusicPlaying ? 'Jeda musik' : 'Putar musik'}
                      onClick={(e) => handleMusicAction('toggle', e)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 via-purple-500 to-pink-500 text-white shadow-[0_0_12px_rgba(168,85,247,0.65)] hover:brightness-110"
                    >
                      {anyMusicPlaying ? (
                        <Pause className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="Track berikutnya"
                      onClick={(e) => handleMusicAction('next', e)}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-slate-200 hover:bg-white/12"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 12 Distinct 3D Anime Expression Selector */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-2.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-white">
                      Ekspresi Karakter (12)
                    </span>
                    {manualIslandKey && (
                      <button
                        type="button"
                        onClick={handleResetAuto}
                        className="text-[10px] font-semibold text-sky-300 hover:text-sky-200"
                      >
                        Kembali Auto
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {ISLAND_EXPRESSIONS.map((item) => {
                      const selected = resolvedExpressionKey === item.key;
                      const thumbSrc = customPngs[item.companionId] || item.image;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => handleSelectExpression(item)}
                          style={
                            selected
                              ? {
                                  borderColor: item.borderColor,
                                  boxShadow: `0 0 12px ${item.glowColor}`,
                                }
                              : undefined
                          }
                          className={`group flex flex-col items-center gap-1 rounded-xl border p-1.5 transition ${
                            selected
                              ? 'bg-white/14 text-white'
                              : 'border-white/10 bg-[#0c071b]/70 text-slate-300 hover:border-white/25 hover:bg-white/10'
                          }`}
                        >
                          <div className="h-9 w-9 overflow-hidden rounded-lg bg-[#0b0616]">
                            <img
                              src={thumbSrc}
                              alt={item.label}
                              className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                              draggable={false}
                            />
                          </div>
                          <span className="w-full truncate text-center text-[9.5px] font-semibold">
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Recent Notifications */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white">
                      <Bell className="h-3.5 w-3.5 text-pink-300" />
                      Notifikasi
                      {unreadNotifications.length > 0 && (
                        <span className="font-mono-tabular text-[10px] font-semibold text-pink-300">
                          · {unreadNotifications.length}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        closePanelCleanly();
                        setNotificationCenterOpen(true);
                      }}
                      className="text-[10px] font-semibold text-sky-300 hover:text-sky-200"
                    >
                      Lihat semua
                    </button>
                  </div>
                  {recentNotifications.length === 0 ? (
                    <div className="text-[10px] text-slate-400">Tidak ada notifikasi baru.</div>
                  ) : (
                    <div className="space-y-1">
                      {recentNotifications.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-xl bg-black/30 px-2.5 py-1.5 text-[10px]"
                        >
                          <div className="truncate font-semibold text-slate-100">{n.title}</div>
                          <div className="truncate text-slate-400">{n.body}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Bottom Action & Power Bar */}
                <div className="relative grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-label="Menu Daya"
                    title="Menu Daya"
                    onClick={() => setPowerMenuOpen((prev) => !prev)}
                    className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-white/14 px-3 text-xs font-semibold transition ${
                      powerMenuOpen
                        ? 'bg-white text-slate-900'
                        : 'bg-white/10 text-slate-100 hover:bg-white/18'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>Power</span>
                  </button>

                  <button
                    type="button"
                    aria-label="Buka Setelan"
                    title="Setelan"
                    onClick={() => {
                      closePanelCleanly();
                      openApp('settings');
                    }}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-white/14 bg-white/10 px-3 text-xs font-semibold text-slate-100 transition hover:bg-white/18"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    <span>Settings</span>
                  </button>

                  {powerMenuOpen && (
                    <div className="absolute right-0 bottom-12 z-30 w-44 rounded-2xl border border-white/15 bg-[#120824]/98 p-1.5 text-slate-100 shadow-2xl backdrop-blur-xl animate-artdesk-pop">
                      <button
                        type="button"
                        onClick={() => {
                          closePanelCleanly();
                          setSessionMode('locked');
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-white/10"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Kunci Layar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          closePanelCleanly();
                          restartLauncher();
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-white/10"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restart
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          closePanelCleanly();
                          shutdownLauncher();
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-rose-400 hover:bg-rose-500/15"
                      >
                        <Power className="h-3.5 w-3.5" />
                        Shut down
                      </button>
                    </div>
                  )}
                </div>

                {/* Companion visibility quick toggle footer */}
                {!companionSettings.enabled && (
                  <p className="text-center text-[10px] text-slate-400">
                    Pendamping anime dinonaktifkan di Setelan Karakter.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
