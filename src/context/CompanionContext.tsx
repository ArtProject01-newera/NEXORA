import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  COMPANION_EXPRESSIONS,
  COMPANION_PORTRAITS,
  DEFAULT_COMPANION_SETTINGS,
  getBatteryExpressionForLevel,
  getCompanionExpression,
} from '../data/companionExpressions';
import { readDeviceTelemetry, type DeviceTelemetry } from '../lib/androidBridge';
import { loadStored, saveStored } from '../lib/storage';
import type {
  CompanionEventDetail,
  CompanionExpressionId,
  CompanionExpressionMeta,
  CompanionPriorityLevel,
  CompanionSettings,
} from '../types/companion';
import { useLauncher } from './LauncherContext';

const SETTINGS_STORAGE_KEY = 'artdesk_companion_settings_v1';
const CUSTOM_PNG_STORAGE_KEY = 'artdesk_companion_custom_pngs_v1';
const IDLE_THRESHOLD_MS = 90_000;
const DWELL_COOLDOWN_MS = 3_800;

interface TransientMood {
  id: CompanionExpressionId;
  reason: string;
  priority: CompanionPriorityLevel;
  expiresAt: number;
}

interface CompanionContextValue {
  settings: CompanionSettings;
  updateSettings: (patch: Partial<CompanionSettings>) => void;
  resetSettings: () => void;
  setManualExpression: (id: CompanionExpressionId | null) => void;
  triggerTapReaction: () => void;
  dispatchEvent: (detail: CompanionEventDetail) => void;
  activeExpression: CompanionExpressionMeta;
  activeReason: string;
  activePriority: CompanionPriorityLevel;
  telemetry: DeviceTelemetry;
  customPngs: Partial<Record<CompanionExpressionId, string>>;
  setCustomPng: (id: CompanionExpressionId, dataUrl: string) => { ok: boolean; error?: string };
  clearCustomPng: (id: CompanionExpressionId) => void;
  resolveImageSrc: (meta: CompanionExpressionMeta) => { src: string; isCustomPng: boolean };
}

const DEFAULT_TELEMETRY: DeviceTelemetry = {
  source: 'partial',
  batterySupported: false,
  batteryLevel: null,
  charging: false,
  full: false,
  pluggedType: 'none',
  fastCharging: false,
  temperatureC: null,
  overheating: false,
  batterySaver: null,
  ramUsedPercent: null,
  lowMemory: false,
  storageUsedPercent: null,
  storageFreeMb: null,
  online: true,
  wifiConnected: null,
  cellularConnected: null,
  airplaneMode: null,
  slowNetwork: false,
  downstreamMbps: null,
  bluetoothEnabled: null,
};

const CompanionContext = createContext<CompanionContextValue | null>(null);

export function emitCompanionEvent(detail: CompanionEventDetail): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent<CompanionEventDetail>('artdesk:companion-event', { detail }));
  } catch {
    // Ignore custom event dispatch errors
  }
}

export const CompanionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    battery,
    online,
    quickSettings,
    notifications,
    settings: launcherSettings,
    sessionMode,
    miniControlOpen,
    windows,
    activeWindowId,
  } = useLauncher();

  const [settings, setSettings] = useState<CompanionSettings>(() => {
    const saved = loadStored<Partial<CompanionSettings>>(SETTINGS_STORAGE_KEY, {});
    return { ...DEFAULT_COMPANION_SETTINGS, ...saved };
  });

  const [customPngs, setCustomPngs] = useState<Partial<Record<CompanionExpressionId, string>>>(() =>
    loadStored<Partial<Record<CompanionExpressionId, string>>>(CUSTOM_PNG_STORAGE_KEY, {})
  );

  // Track which public/assets/anime/<filename> files exist so custom PNG drops work automatically
  const [publicAssetsAvailable, setPublicAssetsAvailable] = useState<Set<string>>(() => new Set());
  const probedFilesRef = useRef<Set<string>>(new Set());

  const [telemetry, setTelemetry] = useState<DeviceTelemetry>(DEFAULT_TELEMETRY);
  const [isIdle, setIsIdle] = useState(false);
  const [transient, setTransient] = useState<TransientMood | null>(null);
  const [tapIndex, setTapIndex] = useState(0);

  // Track previous hardware states for edge-triggered reactions
  const prevChargingRef = useRef<boolean | null>(null);
  const prevOnlineRef = useRef<boolean | null>(null);
  const prevBluetoothRef = useRef<boolean | null>(null);
  const prevSessionModeRef = useRef<string | null>(null);
  const prevNotifCountRef = useRef<number>(notifications.length);
  const prevLowPerfRef = useRef<boolean>(false);
  const mountedWelcomeRef = useRef(false);

  // Smooth transition cooldown state
  const [displayState, setDisplayState] = useState<{
    id: CompanionExpressionId;
    reason: string;
    priority: CompanionPriorityLevel;
  }>({
    id: 'welcome',
    reason: 'NEXORA baru dibuka',
    priority: 7,
  });
  const lastSwitchAtRef = useRef<number>(0);

  useEffect(() => {
    saveStored(SETTINGS_STORAGE_KEY, settings);
  }, [settings]);

  useEffect(() => {
    saveStored(CUSTOM_PNG_STORAGE_KEY, customPngs);
  }, [customPngs]);

  const setTransientMood = useCallback(
    (id: CompanionExpressionId, reason: string, priority: CompanionPriorityLevel, durationMs = 5200) => {
      setTransient({ id, reason, priority, expiresAt: Date.now() + durationMs });
    },
    []
  );

  // Expire transient mood cleanly
  useEffect(() => {
    if (!transient) return;
    const wait = Math.max(200, transient.expiresAt - Date.now());
    const timer = window.setTimeout(() => {
      setTransient((prev) => (prev && prev.expiresAt <= Date.now() ? null : prev));
    }, wait);
    return () => window.clearTimeout(timer);
  }, [transient]);

  // Welcome smile on first launch
  useEffect(() => {
    if (mountedWelcomeRef.current) return;
    mountedWelcomeRef.current = true;
    setTransientMood('welcome', 'NEXORA baru dibuka', 7, 5500);
  }, [setTransientMood]);

  // Poll real device telemetry + instant native Android push events (pauses while tab is hidden)
  useEffect(() => {
    let active = true;
    const poll = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const next = await readDeviceTelemetry();
      if (active) setTelemetry(next);
    };
    const onNativeStatus = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void poll();
    };
    void poll();
    window.addEventListener('artdesk:system-status', onNativeStatus);
    const interval = window.setInterval(() => {
      void poll();
    }, 6000);
    const onVis = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      window.removeEventListener('artdesk:system-status', onNativeStatus);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Preload canonical 6 portraits once so switching expressions never flickers
  useEffect(() => {
    if (typeof Image === 'undefined') return;
    Object.values(COMPANION_PORTRAITS).forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

  // Probe active expression's optional /assets/anime/<file>.png once if present in public/
  const probePublicAsset = useCallback((fileName: string) => {
    if (typeof window === 'undefined' || probedFilesRef.current.has(fileName)) return;
    probedFilesRef.current.add(fileName);
    const url = `./assets/anime/${fileName}`;
    fetch(url, { method: 'HEAD' })
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.startsWith('image/')) {
          setPublicAssetsAvailable((prev) => {
            const next = new Set(prev);
            next.add(fileName);
            return next;
          });
        }
      })
      .catch(() => {
        // Asset not present in public/assets/anime/ — safely use built-in generated portrait
      });
  }, []);

  // Idle detector (90s without user interaction -> idle_sleeping; returning -> user_returned)
  useEffect(() => {
    let idleTimer: number | null = null;
    let lastEvent = 0;

    const resetIdle = () => {
      const now = Date.now();
      if (now - lastEvent < 600) return;
      lastEvent = now;
      setIsIdle((prev) => {
        if (prev) {
          setTransientMood('user_returned', 'Pengguna kembali aktif', 7, 4500);
        }
        return false;
      });
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => setIsIdle(true), IDLE_THRESHOLD_MS);
    };

    resetIdle();
    const events = ['pointerdown', 'mousemove', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));
    return () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      events.forEach((ev) => window.removeEventListener(ev, resetIdle));
    };
  }, [setTransientMood]);

  // Listen to custom app events (download success/fail, install success, update complete, app error)
  const dispatchEvent = useCallback(
    (detail: CompanionEventDetail) => {
      const dur = detail.durationMs ?? 6000;
      switch (detail.kind) {
        case 'download_success':
          setTransientMood('download_success', detail.reason || 'Unduhan selesai', 5, dur);
          break;
        case 'download_failed':
          setTransientMood('download_failed', detail.reason || 'Unduhan gagal', 5, dur);
          break;
        case 'install_success':
          setTransientMood('install_success', detail.reason || 'Instalasi berhasil', 5, dur);
          break;
        case 'update_complete':
          setTransientMood('update_complete', detail.reason || 'Pemeriksaan update selesai', 5, dur);
          break;
        case 'app_error':
          if (settings.enablePerformanceExpressions) {
            setTransientMood('app_error', detail.reason || 'Terjadi error aplikasi', 4, dur);
          }
          break;
        case 'device_slow':
          if (settings.enablePerformanceExpressions) {
            setTransientMood('device_slow', detail.reason || 'Perangkat terasa lambat', 4, dur);
          }
          break;
        case 'device_relieved':
          if (settings.enablePerformanceExpressions) {
            setTransientMood('device_relieved', detail.reason || 'Performa kembali normal', 4, dur);
          }
          break;
        case 'charger_disconnected':
          if (settings.enableBatteryExpressions) {
            setTransientMood('charger_disconnected', detail.reason || 'Charger dilepas', 3, dur);
          }
          break;
        case 'charging_interrupted':
          if (settings.enableBatteryExpressions) {
            setTransientMood('charging_interrupted', detail.reason || 'Pengisian daya terhenti', 3, dur);
          }
          break;
        case 'wifi_disconnected':
          if (settings.enableNetworkExpressions) {
            setTransientMood('wifi_disconnected', detail.reason || 'Koneksi terputus', 6, dur);
          }
          break;
        case 'internet_restored':
          if (settings.enableNetworkExpressions) {
            setTransientMood('internet_restored', detail.reason || 'Internet kembali terhubung', 6, dur);
          }
          break;
        case 'bluetooth_active':
          if (settings.enableNetworkExpressions) {
            setTransientMood('bluetooth_active', detail.reason || 'Bluetooth aktif', 6, dur);
          }
          break;
        case 'bluetooth_disconnected':
          if (settings.enableNetworkExpressions) {
            setTransientMood('bluetooth_disconnected', detail.reason || 'Bluetooth terputus', 6, dur);
          }
          break;
        case 'notification':
          if (settings.enableNotificationExpressions && !quickSettings.dnd) {
            setTransientMood('notification', detail.reason || 'Notifikasi masuk', 7, 4500);
          }
          break;
        case 'user_returned':
          setTransientMood('user_returned', detail.reason || 'Selamat datang kembali', 7, 4500);
          break;
      }
    },
    [
      quickSettings.dnd,
      settings.enableBatteryExpressions,
      settings.enableNetworkExpressions,
      settings.enableNotificationExpressions,
      settings.enablePerformanceExpressions,
      setTransientMood,
    ]
  );

  useEffect(() => {
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<CompanionEventDetail>;
      if (custom.detail?.kind) {
        dispatchEvent(custom.detail);
      }
    };
    window.addEventListener('artdesk:companion-event', handler);
    return () => window.removeEventListener('artdesk:companion-event', handler);
  }, [dispatchEvent]);

  // Unified real battery readings (prefer native bridge telemetry when supported)
  const effectiveBattery = useMemo(() => {
    if (telemetry.batterySupported && telemetry.batteryLevel !== null) {
      return {
        supported: true,
        level: telemetry.batteryLevel,
        charging: telemetry.charging,
        full: telemetry.full,
        fastCharging: telemetry.fastCharging,
        overheating: telemetry.overheating,
        temperatureC: telemetry.temperatureC,
        batterySaver: telemetry.batterySaver ?? quickSettings.batterySaver,
      };
    }
    return {
      supported: battery.supported,
      level: battery.level,
      charging: battery.charging,
      full: battery.charging && battery.level >= 100,
      fastCharging: false,
      overheating: false,
      temperatureC: null,
      batterySaver: quickSettings.batterySaver,
    };
  }, [battery.charging, battery.level, battery.supported, quickSettings.batterySaver, telemetry]);

  // Edge detection: charger disconnected / interrupted
  useEffect(() => {
    if (!effectiveBattery.supported) return;
    if (prevChargingRef.current === true && !effectiveBattery.charging) {
      if (effectiveBattery.level < 85) {
        dispatchEvent({
          kind: 'charging_interrupted',
          reason: `Pengisian berhenti di ${effectiveBattery.level}%`,
        });
      } else {
        dispatchEvent({
          kind: 'charger_disconnected',
          reason: `Charger dilepas (${effectiveBattery.level}%)`,
        });
      }
    }
    prevChargingRef.current = effectiveBattery.charging;
  }, [dispatchEvent, effectiveBattery.charging, effectiveBattery.level, effectiveBattery.supported]);

  // Edge detection: online / offline
  const effectiveOnline = telemetry.source === 'android-bridge' ? telemetry.online : online;
  useEffect(() => {
    if (prevOnlineRef.current === true && !effectiveOnline) {
      dispatchEvent({ kind: 'wifi_disconnected', reason: 'Koneksi internet terputus' });
    } else if (prevOnlineRef.current === false && effectiveOnline) {
      dispatchEvent({ kind: 'internet_restored', reason: 'Internet kembali terhubung' });
    }
    prevOnlineRef.current = effectiveOnline;
  }, [dispatchEvent, effectiveOnline]);

  // Edge detection: Bluetooth toggle
  const effectiveBt = telemetry.bluetoothEnabled ?? quickSettings.bluetooth;
  useEffect(() => {
    if (prevBluetoothRef.current === false && effectiveBt) {
      dispatchEvent({ kind: 'bluetooth_active', reason: 'Bluetooth dinyalakan' });
    } else if (prevBluetoothRef.current === true && !effectiveBt) {
      dispatchEvent({ kind: 'bluetooth_disconnected', reason: 'Bluetooth dimatikan' });
    }
    prevBluetoothRef.current = effectiveBt;
  }, [dispatchEvent, effectiveBt]);

  // Edge detection: lock screen unlocked
  useEffect(() => {
    if (prevSessionModeRef.current === 'locked' && sessionMode === 'active') {
      setTransientMood('unlock_happy', 'Layar kunci dibuka', 7, 4500);
    }
    prevSessionModeRef.current = sessionMode;
  }, [sessionMode, setTransientMood]);

  // Edge detection: incoming notification
  useEffect(() => {
    if (notifications.length > prevNotifCountRef.current) {
      const unread = notifications.filter((n) => !n.read).length;
      if (settings.enableNotificationExpressions && !quickSettings.dnd) {
        if (unread >= 5) {
          setTransientMood('many_notifications', `${unread} notifikasi belum dibaca`, 7, 5000);
        } else {
          setTransientMood('notification', 'Notifikasi baru masuk', 7, 4200);
        }
      }
    }
    prevNotifCountRef.current = notifications.length;
  }, [notifications, quickSettings.dnd, setTransientMood, settings.enableNotificationExpressions]);

  // Edge detection: RAM recovery
  useEffect(() => {
    const highRam =
      telemetry.lowMemory || (telemetry.ramUsedPercent !== null && telemetry.ramUsedPercent >= 80);
    if (prevLowPerfRef.current && !highRam && settings.enablePerformanceExpressions) {
      setTransientMood('device_relieved', 'Penggunaan RAM kembali normal', 4, 4800);
    }
    prevLowPerfRef.current = highRam;
  }, [setTransientMood, settings.enablePerformanceExpressions, telemetry.lowMemory, telemetry.ramUsedPercent]);

  // Priority evaluation engine (1 highest .. 8 lowest)
  const desired = useMemo((): {
    id: CompanionExpressionId;
    reason: string;
    priority: CompanionPriorityLevel;
  } => {
    // Manual override beats auto evaluation
    if (settings.manualExpression && !settings.autoExpressions) {
      const m = getCompanionExpression(settings.manualExpression);
      return { id: m.id, reason: 'Dipilih manual', priority: m.priority };
    }
    if (settings.manualExpression) {
      const m = getCompanionExpression(settings.manualExpression);
      return { id: m.id, reason: 'Dipilih manual', priority: 1 };
    }

    const candidates: Array<{
      id: CompanionExpressionId;
      reason: string;
      priority: CompanionPriorityLevel;
    }> = [];

    if (transient && transient.expiresAt > Date.now()) {
      candidates.push({ id: transient.id, reason: transient.reason, priority: transient.priority });
    }

    // Priority 1: Critical battery (real hardware reading only — never pretend 0% when active/unsupported)
    if (settings.enableBatteryExpressions && effectiveBattery.supported && !effectiveBattery.charging) {
      if (effectiveBattery.level <= 9) {
        const b = getBatteryExpressionForLevel(effectiveBattery.level);
        candidates.push({ id: b.id, reason: b.reason, priority: 1 });
      }
    }

    // Priority 2: Device overheating (real Android temperature sensor)
    if (settings.enableBatteryExpressions && effectiveBattery.overheating) {
      const tempLabel =
        effectiveBattery.temperatureC !== null ? `${effectiveBattery.temperatureC}°C` : 'tinggi';
      candidates.push({
        id: 'battery_overheating',
        reason: `Suhu baterai ${tempLabel}`,
        priority: 2,
      });
    }

    // Priority 3: Battery Low / Charging / Battery Saver
    if (settings.enableBatteryExpressions) {
      if (effectiveBattery.supported && effectiveBattery.charging) {
        if (effectiveBattery.full || effectiveBattery.level >= 100) {
          candidates.push({ id: 'fully_charged', reason: 'Baterai terisi penuh 100%', priority: 3 });
        } else if (effectiveBattery.fastCharging) {
          candidates.push({
            id: 'fast_charging',
            reason: `Fast charging (${effectiveBattery.level}%)`,
            priority: 3,
          });
        } else {
          candidates.push({
            id: 'charging',
            reason: `Mengisi daya (${effectiveBattery.level}%)`,
            priority: 3,
          });
        }
      } else if (effectiveBattery.batterySaver) {
        candidates.push({ id: 'battery_saver', reason: 'Penghemat baterai aktif', priority: 3 });
      } else if (effectiveBattery.supported && effectiveBattery.level <= 29) {
        const b = getBatteryExpressionForLevel(effectiveBattery.level);
        candidates.push({ id: b.id, reason: b.reason, priority: 3 });
      }
    }

    // Priority 4: RAM & Performance
    if (settings.enablePerformanceExpressions) {
      if (telemetry.lowMemory || (telemetry.ramUsedPercent !== null && telemetry.ramUsedPercent >= 90)) {
        candidates.push({
          id: 'ram_full',
          reason: telemetry.ramUsedPercent !== null ? `RAM terpakai ${telemetry.ramUsedPercent}%` : 'Memori sistem rendah',
          priority: 4,
        });
      } else if (telemetry.ramUsedPercent !== null && telemetry.ramUsedPercent >= 78) {
        candidates.push({
          id: 'ram_warning',
          reason: `RAM terpakai ${telemetry.ramUsedPercent}%`,
          priority: 4,
        });
      }
    }

    // Priority 5: Storage status
    if (telemetry.storageUsedPercent !== null) {
      if (telemetry.storageUsedPercent >= 95) {
        candidates.push({
          id: 'storage_full',
          reason: `Penyimpanan terpakai ${telemetry.storageUsedPercent}%`,
          priority: 5,
        });
      } else if (telemetry.storageUsedPercent >= 85) {
        candidates.push({
          id: 'storage_warning',
          reason: `Penyimpanan terpakai ${telemetry.storageUsedPercent}%`,
          priority: 5,
        });
      }
    }

    // Priority 6: Network status
    if (settings.enableNetworkExpressions) {
      if (telemetry.airplaneMode || quickSettings.airplaneMode) {
        candidates.push({ id: 'airplane_mode', reason: 'Mode pesawat aktif', priority: 6 });
      } else if (!effectiveOnline) {
        candidates.push({ id: 'wifi_disconnected', reason: 'Tidak ada koneksi internet', priority: 6 });
      } else if (telemetry.slowNetwork) {
        candidates.push({
          id: 'internet_slow',
          reason: telemetry.downstreamMbps ? `Koneksi lambat (${telemetry.downstreamMbps} Mbps)` : 'Koneksi lambat',
          priority: 6,
        });
      }
    }

    // Priority 7: User Activity
    if (sessionMode === 'locked') {
      candidates.push({ id: 'lock_sleepy', reason: 'Layar kunci aktif', priority: 7 });
    } else if (quickSettings.dnd) {
      candidates.push({ id: 'dnd_quiet', reason: 'Mode Jangan Ganggu aktif', priority: 7 });
    } else if (miniControlOpen) {
      candidates.push({ id: 'quick_settings_curious', reason: 'Membuka Quick Control', priority: 7 });
    } else {
      const activeWin = windows.find((w) => w.id === activeWindowId && !w.minimized);
      if (activeWin?.appId === 'settings') {
        candidates.push({ id: 'settings_thinking', reason: 'Membuka Pengaturan', priority: 7 });
      }
    }

    // Priority 8: Idle / Night / Battery Mood / Default Happy
    const hour = new Date().getHours();
    if (isIdle) {
      candidates.push({ id: 'idle_sleeping', reason: 'Tidak ada aktivitas', priority: 8 });
    } else if (launcherSettings.nightLight || hour >= 22 || hour < 5) {
      candidates.push({
        id: 'night_mode_sleepy',
        reason: launcherSettings.nightLight ? 'Cahaya malam aktif' : 'Waktu istirahat malam',
        priority: 8,
      });
    } else if (settings.enableBatteryExpressions && effectiveBattery.supported) {
      const b = getBatteryExpressionForLevel(effectiveBattery.level);
      candidates.push({ id: b.id, reason: b.reason, priority: 8 });
    } else if (settings.enableNetworkExpressions && effectiveOnline && telemetry.wifiConnected) {
      candidates.push({ id: 'wifi_connected', reason: 'WiFi terhubung', priority: 8 });
    } else {
      candidates.push({ id: 'happy', reason: 'Siap menemanimu di NEXORA', priority: 8 });
    }

    // Sort by priority asc (1 is highest); preserve order on tie
    candidates.sort((a, b) => a.priority - b.priority);
    return candidates[0];
  }, [
    activeWindowId,
    effectiveBattery,
    effectiveOnline,
    isIdle,
    launcherSettings.nightLight,
    miniControlOpen,
    quickSettings.airplaneMode,
    quickSettings.dnd,
    sessionMode,
    settings.autoExpressions,
    settings.enableBatteryExpressions,
    settings.enableNetworkExpressions,
    settings.enablePerformanceExpressions,
    settings.manualExpression,
    telemetry.airplaneMode,
    telemetry.downstreamMbps,
    telemetry.lowMemory,
    telemetry.ramUsedPercent,
    telemetry.slowNetwork,
    telemetry.storageUsedPercent,
    telemetry.wifiConnected,
    transient,
    windows,
  ]);

  // Hysteresis / cooldown so character doesn't rapidly flicker between states
  useEffect(() => {
    if (desired.id === displayState.id) {
      if (desired.reason !== displayState.reason || desired.priority !== displayState.priority) {
        setDisplayState(desired);
      }
      return;
    }

    const now = Date.now();
    const isUrgent = desired.priority <= 3 || settings.manualExpression !== null;
    const elapsed = now - lastSwitchAtRef.current;

    if (isUrgent || elapsed >= DWELL_COOLDOWN_MS) {
      lastSwitchAtRef.current = now;
      setDisplayState(desired);
      return;
    }

    const wait = Math.max(250, DWELL_COOLDOWN_MS - elapsed);
    const timer = window.setTimeout(() => {
      lastSwitchAtRef.current = Date.now();
      setDisplayState(desired);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [desired, displayState.id, displayState.priority, displayState.reason, settings.manualExpression]);

  const activeExpression = getCompanionExpression(displayState.id);

  // Opportunistically check if a user-placed PNG exists in /assets/anime/
  useEffect(() => {
    probePublicAsset(activeExpression.assetFileName);
  }, [activeExpression.assetFileName, probePublicAsset]);

  const triggerTapReaction = useCallback(() => {
    const reactions: Array<{ id: CompanionExpressionId; reason: string }> = [
      { id: 'blushing', reason: 'Disentuh pengguna' },
      { id: 'wink', reason: 'Disapa pengguna' },
      { id: 'love', reason: 'Sayang NEXORA' },
      { id: 'yandere_smile', reason: 'Sedang memperhatikanmu...' },
      { id: 'shy', reason: 'Tersipu malu' },
    ];
    const pick = reactions[tapIndex % reactions.length];
    setTapIndex((n) => n + 1);
    setTransientMood(pick.id, pick.reason, 2, 3600);
  }, [setTransientMood, tapIndex]);

  const updateSettings = useCallback((patch: Partial<CompanionSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_COMPANION_SETTINGS);
    setTransientMood('welcome', 'Pengaturan direset ke bawaan', 7, 4000);
  }, [setTransientMood]);

  const setManualExpression = useCallback((id: CompanionExpressionId | null) => {
    setSettings((prev) => ({ ...prev, manualExpression: id }));
    if (id) {
      lastSwitchAtRef.current = Date.now();
      const meta = getCompanionExpression(id);
      setDisplayState({ id: meta.id, reason: 'Dipilih manual', priority: meta.priority });
    }
  }, []);

  const setCustomPng = useCallback(
    (id: CompanionExpressionId, dataUrl: string): { ok: boolean; error?: string } => {
      if (!dataUrl.startsWith('data:image/')) {
        return { ok: false, error: 'File harus berupa gambar PNG/WebP.' };
      }
      if (dataUrl.length > 750_000) {
        return { ok: false, error: 'Ukuran gambar terlalu besar (maks ~500 KB untuk penyimpanan lokal).' };
      }
      try {
        setCustomPngs((prev) => ({ ...prev, [id]: dataUrl }));
        return { ok: true };
      } catch {
        return { ok: false, error: 'Penyimpanan lokal penuh.' };
      }
    },
    []
  );

  const clearCustomPng = useCallback((id: CompanionExpressionId) => {
    setCustomPngs((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const resolveImageSrc = useCallback(
    (meta: CompanionExpressionMeta): { src: string; isCustomPng: boolean } => {
      const uploaded = customPngs[meta.id];
      if (uploaded) {
        return { src: uploaded, isCustomPng: true };
      }
      if (publicAssetsAvailable.has(meta.assetFileName)) {
        return { src: `./assets/anime/${meta.assetFileName}`, isCustomPng: true };
      }
      return { src: COMPANION_PORTRAITS[meta.basePortrait], isCustomPng: false };
    },
    [customPngs, publicAssetsAvailable]
  );

  const value = useMemo<CompanionContextValue>(
    () => ({
      settings,
      updateSettings,
      resetSettings,
      setManualExpression,
      triggerTapReaction,
      dispatchEvent,
      activeExpression,
      activeReason: displayState.reason,
      activePriority: displayState.priority,
      telemetry,
      customPngs,
      setCustomPng,
      clearCustomPng,
      resolveImageSrc,
    }),
    [
      activeExpression,
      clearCustomPng,
      customPngs,
      dispatchEvent,
      displayState.priority,
      displayState.reason,
      resetSettings,
      resolveImageSrc,
      setCustomPng,
      setManualExpression,
      settings,
      telemetry,
      triggerTapReaction,
      updateSettings,
    ]
  );

  return <CompanionContext.Provider value={value}>{children}</CompanionContext.Provider>;
};

export function useCompanion(): CompanionContextValue {
  const ctx = useContext(CompanionContext);
  if (!ctx) {
    throw new Error('useCompanion must be used inside CompanionProvider');
  }
  return ctx;
}

export { COMPANION_EXPRESSIONS };
