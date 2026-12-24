import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Settings2,
  ShieldAlert,
  Square,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { useWinEngine } from '../../context/WinEngineContext';
import { formatBytes } from '../../lib/androidBridge';
import {
  ADAPTIVE_MODE_ORDER,
  ADAPTIVE_MODE_SPECS,
  evaluateEngineNotice,
} from '../../lib/winEngineAdaptive';
import type {
  AdaptiveEngineMode,
  EngineLogEntry,
  GraphicsRenderer,
  TranslatorEngineChoice,
  WindowsProfileVersion,
} from '../../types/winEngine';

export interface WindowsEnginePanelProps {
  /** True when embedded directly inside SettingsApp */
  embedded?: boolean;
  /** Optional toast callback from LauncherContext */
  onNotify?: (message: string) => void;
}

type LogFilter = 'all' | EngineLogEntry['level'];

function formatUptime(startedAt: number | null, nowTs: number): string {
  if (!startedAt) return '—';
  const totalSec = Math.max(0, Math.floor((nowTs - startedAt) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}j ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}d`;
  return `${secs}d`;
}

function formatMemoryMb(mb: number | null | undefined): string {
  if (mb == null || !Number.isFinite(mb) || mb <= 0) return 'Tidak tersedia';
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

const MODE_RANK: Record<AdaptiveEngineMode, number> = {
  low: 0,
  balanced: 1,
  performance: 2,
  ultra: 3,
};

export const WindowsEnginePanel: React.FC<WindowsEnginePanelProps> = ({
  embedded = false,
  onNotify,
}) => {
  const {
    hardware,
    isProbing,
    runHardwareProbe,
    engineProcessState,
    enginePid,
    engineStartedAt,
    engineVersion,
    engineError,
    setupNotice,
    clearEngineNotice,
    engineStatus,
    lowResourceMode,
    setLowResourceMode,
    adaptiveMode,
    adaptiveModeAuto,
    setAdaptiveMode,
    universalProfile,
    isStartingEngine,
    isStoppingEngine,
    isRepairingEngine,
    isCheckingUpdates,
    isRunningHealthCheck,
    updateCheckResult,
    startEngine,
    stopEngine,
    runAutoSetup,
    repairEngine,
    checkAndUpdateEngine,
    runEngineHealthCheck,
    postInstallReport,
    installerDiagnostics,
    componentTestResults,
    testingComponentId,
    runSingleComponentTest,
    refreshInstallerDiagnostics,
    repairComponent,
    maxSafeRamMb,
    adaptivePerformance,
    translatorEngine,
    setTranslatorEngine,
    skipValidInstalled,
    setSkipValidInstalled,
    repositoryManifest,
    repositoryManifestUrl,
    setRepositoryManifestUrl,
    reloadRepositoryManifest,
    manifestLoading,
    manifestError,
    baseBundleConfigured,
    bundleState,
    pauseCompleteInstall,
    resumeCompleteInstall,
    cancelCompleteInstall,
    retryCompleteInstall,
    containers,
    activeContainer,
    setActiveContainerId,
    createContainer,
    updateContainer,
    stopContainer,
    deleteContainer,
    logs,
    clearLogs,
    syncNativeLogs,
    resetEngine,
    pendingLaunch,
    cancelExeLaunch,
    confirmExeLaunch,
  } = useWinEngine();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [repoDraft, setRepoDraft] = useState(repositoryManifestUrl);
  const [repoFeedback, setRepoFeedback] = useState<string | null>(null);
  const [setupFeedback, setSetupFeedback] = useState<{
    tone: 'ok' | 'warn' | 'error';
    text: string;
  } | null>(null);
  const [newContainerName, setNewContainerName] = useState('');
  const [selectedExePath, setSelectedExePath] = useState('');
  const [box64Preset, setBox64Preset] = useState<'compatibility' | 'intermediate' | 'performance'>('compatibility');
  const [confirmReset, setConfirmReset] = useState(false);
  const [nowTs, setNowTs] = useState(() => Date.now());

  // Unified native bridge detection (single source of truth for Winlator Jalur 1)
  const nativeBridges = useMemo(() => {
    if (typeof window === 'undefined') {
      return { winBridge: undefined, sysBridge: undefined, bridgeLabel: '' };
    }
    const w = window as unknown as {
      ArtDeskWinEngineNative?: Record<string, unknown>;
      ArtDeskWinEngine?: Record<string, unknown>;
    };
    const winBridge = w.ArtDeskWinEngineNative || w.ArtDeskWinEngine;
    const sysBridge = window.ArtDeskBridge;
    const bridgeLabel = w.ArtDeskWinEngineNative
      ? 'window.ArtDeskWinEngineNative'
      : w.ArtDeskWinEngine
      ? 'window.ArtDeskWinEngine'
      : sysBridge
      ? 'window.ArtDeskBridge'
      : '';
    return { winBridge, sysBridge, bridgeLabel };
  }, [hardware]);
  const hasAnyBridge = Boolean(
    nativeBridges.winBridge ||
      nativeBridges.sysBridge ||
      hardware?.isNativeBridge ||
      hardware?.isNativeAndroidShell
  );
  const isBundledRuntimeReady = Boolean(
    hardware?.wineRuntimeAvailable &&
      (hardware?.box64Available || hardware?.fexAvailable || hardware?.box86Available || !hardware?.translationRequired)
  );

  useEffect(() => {
    setRepoDraft(repositoryManifestUrl);
  }, [repositoryManifestUrl]);

  useEffect(() => {
    refreshInstallerDiagnostics();
  }, [refreshInstallerDiagnostics]);

  // Automatic compatibility scan once when opening Windows Engine
  useEffect(() => {
    if (!hardware && !isProbing) {
      void runHardwareProbe();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tick uptime ONLY when the engine is genuinely running and tab is visible
  useEffect(() => {
    if (engineProcessState !== 'running' || !engineStartedAt) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setNowTs(Date.now());
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [engineProcessState, engineStartedAt]);

  const notify = (msg: string) => {
    onNotify?.(msg);
  };

  const isRuntimeVerified = Boolean(universalProfile.meetsMinimumRequirements || (hasAnyBridge && isBundledRuntimeReady));

  const isPartiallyInstalled = Boolean(
    hardware &&
      !isRuntimeVerified &&
      (hardware.wineRuntimeAvailable ||
        hardware.box64Available ||
        hardware.box86Available ||
        hardware.fexAvailable ||
        hardware.dxvkSupported)
  );

  const recommendedSpec = ADAPTIVE_MODE_SPECS[universalProfile.recommendedMode];
  const activeSpec = ADAPTIVE_MODE_SPECS[adaptiveMode];
  const isOverRecommendedMode = MODE_RANK[adaptiveMode] > MODE_RANK[universalProfile.recommendedMode];

  const engineStatusMeta = useMemo(() => {
    if (isStartingEngine || engineProcessState === 'starting') {
      return {
        label: 'Memulai...',
        toneClass: 'text-sky-700 dark:text-sky-300',
        Icon: Loader2,
        spin: true,
      };
    }
    if (isStoppingEngine || engineProcessState === 'stopping') {
      return {
        label: 'Menghentikan...',
        toneClass: 'text-amber-700 dark:text-amber-400',
        Icon: Loader2,
        spin: true,
      };
    }
    if (engineProcessState === 'running') {
      return {
        label: 'Berjalan',
        toneClass: 'text-emerald-700 dark:text-emerald-400',
        Icon: CheckCircle2,
        spin: false,
      };
    }
    if (engineProcessState === 'error') {
      return {
        label: 'Error',
        toneClass: 'text-rose-700 dark:text-rose-400',
        Icon: AlertCircle,
        spin: false,
      };
    }
    if (!universalProfile.androidSupported || !universalProfile.cpuCompatible) {
      return {
        label: 'Tidak Didukung',
        toneClass: 'text-rose-700 dark:text-rose-400',
        Icon: XCircle,
        spin: false,
      };
    }
    if (isRuntimeVerified) {
      return {
        label: 'Siap Dijalankan',
        toneClass: 'text-emerald-700 dark:text-emerald-400',
        Icon: CheckCircle2,
        spin: false,
      };
    }
    if (hardware && !isRuntimeVerified) {
      return {
        label: 'Setup Belum Lengkap',
        toneClass: 'text-amber-700 dark:text-amber-400',
        Icon: AlertTriangle,
        spin: false,
      };
    }
    if (engineStatus === 'compatibility-failed') {
      return {
        label: 'Error Kompatibilitas',
        toneClass: 'text-rose-700 dark:text-rose-400',
        Icon: AlertCircle,
        spin: false,
      };
    }
    return {
      label: 'Memeriksa...',
      toneClass: 'text-slate-700 dark:text-slate-300',
      Icon: Square,
      spin: false,
    };
  }, [
    isStartingEngine,
    isStoppingEngine,
    engineProcessState,
    engineStatus,
    hardware,
    universalProfile.androidSupported,
    universalProfile.cpuCompatible,
    isRuntimeVerified,
  ]);

  const deviceCompatMeta = useMemo(() => {
    if (!hardware) {
      return {
        label: 'Memeriksa...',
        sub: 'Memindai perangkat',
        toneClass: 'text-slate-600 dark:text-slate-300',
      };
    }
    if (!universalProfile.androidSupported || !universalProfile.cpuCompatible) {
      return {
        label: 'Tidak Kompatibel',
        sub: !universalProfile.androidSupported
          ? 'Android di bawah 5.0 (API 21)'
          : 'Arsitektur CPU tidak didukung',
        toneClass: 'text-rose-700 dark:text-rose-400',
      };
    }
    if (universalProfile.cpuTier === 'arm32' || (hardware.ramGb != null && hardware.ramGb <= 3.5)) {
      return {
        label: 'Kompatibel (Terbatas)',
        sub: 'Low Mode direkomendasikan untuk stabilitas',
        toneClass: 'text-amber-700 dark:text-amber-400',
      };
    }
    return {
      label: 'Kompatibel',
      sub: universalProfile.androidSupportNote,
      toneClass: 'text-emerald-700 dark:text-emerald-400',
    };
  }, [hardware, universalProfile]);

  const ramSummary = useMemo(() => {
    if (!hardware) return { value: 'Memeriksa...', sub: '' };
    if (hardware.availableRamGb != null && hardware.ramGb != null) {
      return {
        value: `${hardware.availableRamGb.toFixed(1)} GB bebas`,
        sub: `Total ${hardware.ramGb} GB · Batas aman ${formatMemoryMb(
          universalProfile.recommendedConfig.ramLimitMb
        )}`,
      };
    }
    if (hardware.ramGb != null) {
      return {
        value: `${hardware.ramGb} GB total`,
        sub: `Batas aman ${formatMemoryMb(universalProfile.recommendedConfig.ramLimitMb)} (${
          hardware.ramSource === 'android-native-api' ? 'Android API' : 'Estimasi Web'
        })`,
      };
    }
    return {
      value: 'Tidak tersedia',
      sub: 'Browser tidak mengekspos kapasitas RAM',
    };
  }, [hardware, universalProfile.recommendedConfig.ramLimitMb]);

  const storageSummary = useMemo(() => {
    if (!hardware) return 'Memeriksa...';
    if (hardware.engineStorageUsedBytes != null && hardware.engineStorageUsedBytes >= 0) {
      const free = hardware.storageFreeGb != null ? ` · Sisa ${hardware.storageFreeGb.toFixed(1)} GB` : '';
      return `${formatBytes(hardware.engineStorageUsedBytes)}${free}`;
    }
    if (hardware.storageFreeGb != null) {
      return `Sisa ${hardware.storageFreeGb.toFixed(1)} GB`;
    }
    return 'Tidak tersedia';
  }, [hardware]);

  const displayVersion = useMemo(() => {
    if (engineVersion && engineVersion !== 'uninstalled' && engineVersion !== 'detected-local') {
      return engineVersion;
    }
    if (engineVersion === 'detected-local') return 'Terdeteksi (lokal)';
    return 'Belum terpasang';
  }, [engineVersion]);

  const dependencyRows = useMemo(() => {
    const hw = hardware;
    const isArm32 = universalProfile.cpuTier === 'arm32';
    const translatorId: 'box64' | 'box86' | 'fex-emu' = isArm32
      ? 'box86'
      : translatorEngine === 'fex-emu'
      ? 'fex-emu'
      : 'box64';
    const wineTest = componentTestResults['wine'];
    const translatorTest = componentTestResults[translatorId];
    const phase = bundleState.phase;
    const activeComp = bundleState.currentComponentId;
    const getLivePhaseStatus = (matchesComp: boolean): string | null => {
      if (!matchesComp) return null;
      if (phase === 'downloading' || phase === 'preparing-storage') return 'Sedang Mengunduh';
      if (phase === 'installing' || phase === 'verifying') return 'Sedang Menginstal';
      if (phase === 'configuring-runtime' || phase === 'running-diagnostics') return 'Konfigurasi';
      if (phase === 'failed') return 'Gagal';
      return null;
    };

    const wineLive = getLivePhaseStatus(activeComp === 'wine-core');
    const wineVerified = Boolean(
      hw?.wineRuntimeAvailable && (wineTest ? wineTest.passed : hw?.runtimeVerified)
    );
    const wineStatusLabel =
      wineLive ||
      (wineTest && !wineTest.passed
        ? 'Gagal'
        : wineVerified
        ? 'Terpasang'
        : hw?.wineRuntimeAvailable
        ? 'Konfigurasi'
        : 'Belum Diunduh');

    const translatorPresent = isArm32
      ? Boolean(hw?.box86Available)
      : Boolean(hw?.box64Available || hw?.fexAvailable);
    const translatorLive = getLivePhaseStatus(activeComp === translatorId);
    const translatorVerified = Boolean(
      translatorPresent && (translatorTest ? translatorTest.passed : hw?.runtimeVerified)
    );
    const translatorStatusLabel =
      translatorLive ||
      (translatorTest && !translatorTest.passed
        ? 'Gagal'
        : translatorVerified
        ? 'Terpasang'
        : translatorPresent
        ? 'Konfigurasi'
        : isArm32 || hw?.translationRequired
        ? 'Belum Diunduh'
        : 'Tidak diperlukan');

    return [
      {
        id: 'bridge',
        name: 'Android Native Bridge',
        role: 'Komunikasi runtime & manajemen proses',
        required: true,
        installed: hasAnyBridge,
        statusLabel: hasAnyBridge ? 'Tersedia' : 'Tidak tersedia',
        detail: hasAnyBridge
          ? `${nativeBridges.bridgeLabel || 'Native Bridge'} terhubung`
          : 'Hanya aktif pada APK ArtDesk / NEXORA',
      },
      {
        id: 'wine',
        name: 'Wine Compatibility Layer',
        role: 'Lapisan eksekusi API Windows',
        required: true,
        installed: wineVerified,
        statusLabel: wineStatusLabel,
        detail: wineVerified
          ? 'Biner Wine terdeteksi & lolos verifikasi eksekusi'
          : wineTest && !wineTest.passed
          ? wineTest.reason || 'Uji eksekusi Wine gagal'
          : hw?.wineRuntimeAvailable
          ? 'File Wine ditemukan — jalankan uji verifikasi'
          : 'Membutuhkan paket Wine ARM64/x86_64 dari repositori HTTPS yang valid',
      },
      {
        id: 'translator',
        name: isArm32
          ? 'Box86 (Translasi ARM32)'
          : translatorEngine === 'fex-emu'
          ? 'FEX-Emu (Translasi ARM64)'
          : 'Box64 (Translasi ARM64)',
        role: isArm32 ? 'Translasi x86 32-bit ke ARM32' : 'Translasi x86-64 ke ARM64',
        required: isArm32 || Boolean(hw?.translationRequired),
        installed: translatorVerified,
        statusLabel: translatorStatusLabel,
        detail: translatorVerified
          ? `${translatorId.toUpperCase()} terpasang & lolos uji eksekusi`
          : translatorTest && !translatorTest.passed
          ? translatorTest.reason || `Uji eksekusi ${translatorId} gagal`
          : translatorPresent
          ? 'File ditemukan — belum terverifikasi eksekusi'
          : isArm32
          ? 'Memerlukan paket biner Box86 ARM32 yang cocok'
          : 'Memerlukan paket biner ARM64 dari repositori HTTPS kustom (upstream resmi hanya merilis source)',
      },
      {
        id: 'graphics',
        name: 'WineD3D / OpenGL ES (Default Aman)',
        role: 'Lapisan grafis Direct3D · opsi Vortek/Wrapper untuk Mali',
        required: false,
        installed: Boolean(isBundledRuntimeReady || hw?.dxvkSupported || hw?.vulkanSupported),
        statusLabel: hw?.dxvkSupported
          ? 'WineD3D / DXVK'
          : hw?.vulkanSupported
          ? 'WineD3D (Vulkan OK)'
          : 'WineD3D / GLES',
        detail: universalProfile.gpuSupportLabel,
      },
    ];
  }, [
    hardware,
    universalProfile.cpuTier,
    universalProfile.gpuSupportLabel,
    translatorEngine,
    componentTestResults,
    bundleState.phase,
    bundleState.currentComponentId,
  ]);

  const diagnosticEntries = useMemo(() => {
    const live = Array.isArray(bundleState.diagnostics) ? bundleState.diagnostics : [];
    if (live.length > 0) return live;
    return Array.isArray(installerDiagnostics?.diagnostics)
      ? installerDiagnostics!.diagnostics!
      : [];
  }, [bundleState.diagnostics, installerDiagnostics]);

  const hasPermissionExecError = useMemo(
    () =>
      Boolean(installerDiagnostics?.filesDirExecRestricted) ||
      diagnosticEntries.some((d) => d.errorCategory === 'permission') ||
      Object.values(componentTestResults).some((t) => t?.errorCategory === 'permission'),
    [installerDiagnostics?.filesDirExecRestricted, diagnosticEntries, componentTestResults]
  );

  const errorCategoryLabel = (cat: string): string => {
    switch (cat) {
      case 'network':
        return 'Error Jaringan';
      case 'http':
        return 'Error HTTP';
      case 'checksum':
        return 'Checksum Tidak Cocok';
      case 'extraction':
        return 'Error Ekstraksi';
      case 'permission':
        return 'Error Permission';
      case 'architecture':
        return 'Error Arsitektur';
      case 'exec':
      case 'timeout':
        return 'Gagal Eksekusi';
      case 'repo-missing':
        return 'URL Repository Kosong';
      case 'missing':
        return 'File Belum Ada';
      default:
        return cat;
    }
  };

  const filteredLogs = useMemo(() => {
    const ordered = logs.slice().reverse();
    if (logFilter === 'all') return ordered.slice(0, 60);
    return ordered.filter((l) => l.level === logFilter).slice(0, 60);
  }, [logs, logFilter]);

  const isBundleBusy =
    bundleState.phase === 'checking-compatibility' ||
    bundleState.phase === 'configuring-device' ||
    bundleState.phase === 'preparing-storage' ||
    bundleState.phase === 'downloading' ||
    bundleState.phase === 'verifying' ||
    bundleState.phase === 'installing' ||
    bundleState.phase === 'configuring-runtime' ||
    bundleState.phase === 'running-diagnostics';

  const bundleProgressPct =
    bundleState.phase === 'downloading'
      ? bundleState.downloadPct ?? bundleState.installPct
      : bundleState.installPct;

  const liveNotice = useMemo(
    () =>
      evaluateEngineNotice({
        hardware,
        profile: universalProfile,
        processState: engineProcessState,
        engineError,
        setupNotice,
        isInstalling: isBundleBusy,
      }),
    [hardware, universalProfile, engineProcessState, engineError, setupNotice, isBundleBusy]
  );

  // Auto-clear stale warning/error feedback once all required components pass verification
  useEffect(() => {
    if (isRuntimeVerified && setupFeedback && setupFeedback.tone !== 'ok') {
      setSetupFeedback(null);
    }
  }, [isRuntimeVerified, setupFeedback]);

  const buildWinlatorPayload = (exePath: string) => ({
    mode: 'winlator' as const,
    renderer: (activeContainer?.renderer || 'wined3d') as GraphicsRenderer,
    box64Preset,
    exePath: exePath.trim(),
  });

  const handleStart = async (exePathOverride = '') => {
    setSetupFeedback(null);
    const res = await startEngine(buildWinlatorPayload(exePathOverride));
    const tone: 'ok' | 'warn' | 'error' = res.ok
      ? 'ok'
      : res.action === 'setup-started' || res.action === 'setup-required'
      ? 'warn'
      : 'error';
    setSetupFeedback({ tone, text: res.message });
    // Suppress false Browser/Web Preview toast whenever a native bridge is present
    if (!(hasAnyBridge && /Browser\/Web Preview/i.test(res.message))) {
      notify(res.message);
    }
  };

  const handleStop = async () => {
    const res = await stopEngine();
    setSetupFeedback({ tone: res.ok ? 'ok' : 'error', text: res.message });
    notify(res.message);
  };

  const handleAutoSetup = async () => {
    setSetupFeedback(null);
    const res = await runAutoSetup();
    const suppressPreviewMsg = hasAnyBridge && /Browser\/Web Preview/i.test(res.message);
    if (!suppressPreviewMsg) {
      setSetupFeedback({
        tone: res.ok ? 'ok' : res.action === 'unsupported' ? 'error' : 'warn',
        text: res.message,
      });
      notify(res.message);
    }
  };

  const handleRepair = async () => {
    const res = await repairEngine();
    setSetupFeedback({ tone: res.ok ? 'ok' : 'warn', text: res.message });
    notify(res.message);
  };

  const handleUpdate = async () => {
    const res = await checkAndUpdateEngine();
    setSetupFeedback({
      tone:
        res.status === 'error'
          ? 'error'
          : res.status === 'up-to-date' || res.status === 'update-available'
          ? 'ok'
          : 'warn',
      text: res.message,
    });
    notify(res.message);
  };

  const handleSaveRepoUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = repoDraft.trim();
    if (cleaned && !/^https:\/\//i.test(cleaned)) {
      setRepoFeedback('URL repositori harus menggunakan HTTPS.');
      return;
    }
    setRepositoryManifestUrl(cleaned);
    setRepoFeedback('Memuat ulang manifest repositori...');
    const res = await reloadRepositoryManifest(cleaned || undefined);
    setRepoFeedback(
      res.ok
        ? cleaned
          ? 'Manifest repositori HTTPS berhasil dimuat.'
          : 'Kembali menggunakan manifest bawaan.'
        : res.error || 'Gagal memuat manifest.'
    );
  };

  const handleCreateContainer = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newContainerName.trim();
    if (!name) return;
    createContainer(name, 'win10');
    setNewContainerName('');
    notify(`Container "${name}" dibuat.`);
  };

  const cardSurface = embedded
    ? 'border border-slate-200/80 bg-white/75 dark:border-white/10 dark:bg-slate-900/60'
    : 'border border-slate-200/80 bg-white/80 dark:border-white/10 dark:bg-slate-900/70';

  const StatusIcon = engineStatusMeta.Icon;

  return (
    <div
      className={`artdesk-scroll flex h-full w-full flex-col overflow-y-auto ${
        embedded ? 'p-0' : 'bg-slate-50/90 p-4 sm:p-6 dark:bg-[#070b14]/90'
      }`}
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 pb-6">
        {/* Header & Primary Controls */}
        <section className={`${cardSurface} rounded-2xl p-5`}>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Windows Engine
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span className={`inline-flex items-center gap-1.5 font-medium ${engineStatusMeta.toneClass}`}>
                  <StatusIcon className={`h-3.5 w-3.5 ${engineStatusMeta.spin ? 'animate-spin' : ''}`} />
                  {engineStatusMeta.label}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Versi: {displayVersion}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Penyimpanan: {storageSummary}</span>
                {engineProcessState === 'running' && engineStartedAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      Aktif {formatUptime(engineStartedAt, nowTs)}
                      {enginePid ? ` (PID ${enginePid})` : ''}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => void runHardwareProbe()}
                disabled={isProbing}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
                Scan Perangkat
              </button>
              <button
                type="button"
                onClick={() => setAdaptiveMode(universalProfile.recommendedMode, true)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 font-medium transition-colors whitespace-nowrap shrink-0 ${
                  adaptiveModeAuto
                    ? 'border-sky-500/40 bg-sky-500/12 text-sky-800 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                Mode Otomatis: {adaptiveModeAuto ? 'Aktif' : 'Manual'}
              </button>
            </div>
          </div>

          {/* 6 Action Buttons */}
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-200/75 pt-4 dark:border-white/10">
            <button
              type="button"
              onClick={() => void handleStart('')}
              disabled={isStartingEngine || engineProcessState === 'running'}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isStartingEngine ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Buka Windows Engine
            </button>

            <button
              type="button"
              onClick={() => void handleStart(selectedExePath)}
              disabled={isStartingEngine}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-500/45 bg-sky-500/12 px-3.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200 dark:hover:bg-sky-400/25"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Jalankan File .exe
            </button>

            <button
              type="button"
              onClick={() => void handleStop()}
              disabled={isStoppingEngine || engineProcessState !== 'running'}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-white/8 dark:text-slate-100 dark:hover:bg-white/14"
            >
              {isStoppingEngine ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Square className="h-3.5 w-3.5" />
              )}
              Stop Engine
            </button>

            <button
              type="button"
              onClick={() => void handleAutoSetup()}
              disabled={isProbing || isBundleBusy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-white/8 dark:text-slate-100 dark:hover:bg-white/14"
            >
              <Download className="h-3.5 w-3.5" />
              Install All
            </button>

            <button
              type="button"
              onClick={() => void handleRepair()}
              disabled={isRepairingEngine}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-white/8 dark:text-slate-100 dark:hover:bg-white/14"
            >
              {isRepairingEngine ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wrench className="h-3.5 w-3.5" />
              )}
              Repair Runtime
            </button>

            <button
              type="button"
              onClick={() => void handleUpdate()}
              disabled={isCheckingUpdates || manifestLoading}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-white/8 dark:text-slate-100 dark:hover:bg-white/14"
            >
              {isCheckingUpdates || manifestLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Update Engine
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                settingsOpen
                  ? 'border-sky-500/50 bg-sky-500/12 text-sky-800 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-white/8 dark:text-slate-100 dark:hover:bg-white/14'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Engine Settings
            </button>
          </div>

          {/* Winlator Jalur 1 Launcher Path & Mali-G57 MC2 Safe Preset */}
          <div className="mt-3 flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs sm:flex-row sm:items-center dark:border-white/10 dark:bg-white/5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
              <input
                type="text"
                value={selectedExePath}
                onChange={(e) => setSelectedExePath(e.target.value)}
                placeholder="Path file .exe opsional (contoh: C:\\Downloads\\app.exe)"
                aria-label="Path file .exe opsional"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-tabular text-[0.6875rem] outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-950/70"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[0.6875rem] text-slate-600 dark:text-slate-300">
                <span>Box64:</span>
                <select
                  value={box64Preset}
                  onChange={(e) =>
                    setBox64Preset(
                      e.target.value as 'compatibility' | 'intermediate' | 'performance'
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[0.6875rem] font-medium outline-none dark:border-white/15 dark:bg-slate-950"
                >
                  <option value="compatibility">Compatibility (Default)</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="performance">Performance</option>
                </select>
              </label>
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[0.625rem] font-medium text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300">
                Mali-G57 MC2: WineD3D / OpenGL ES
              </span>
            </div>
          </div>

          {/* Live status banner: Green (ready/running) · Amber (setup incomplete) · Red (real error only) */}
          {(() => {
            const activeTone: 'ok' | 'warn' | 'error' | null =
              engineError || setupFeedback?.tone === 'error'
                ? 'error'
                : setupFeedback?.tone === 'ok' && isRuntimeVerified
                ? 'ok'
                : setupFeedback?.tone === 'warn'
                ? 'warn'
                : liveNotice
                ? liveNotice.severity === 'ready'
                  ? 'ok'
                  : liveNotice.severity === 'error'
                  ? 'error'
                  : 'warn'
                : null;
            const activeText =
              engineError ||
              setupFeedback?.text ||
              liveNotice?.message ||
              null;
            const activeTitle =
              activeTone === 'error'
                ? liveNotice?.title || 'Error Runtime'
                : activeTone === 'ok'
                ? liveNotice?.title || 'Semua Komponen Siap'
                : liveNotice?.title || 'Setup Belum Lengkap';
            if (!activeTone || !activeText) return null;
            // Hide false "Setup Belum Lengkap / Browser/Web Preview" banner when native bridge is connected & runtime ready
            if (
              activeTone === 'warn' &&
              ((hasAnyBridge && isBundledRuntimeReady) ||
                (hasAnyBridge && /Browser\/Web Preview/i.test(activeText)))
            ) {
              return null;
            }
            const toneStyles =
              activeTone === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/8 text-emerald-900 dark:text-emerald-200'
                : activeTone === 'error'
                ? 'border-rose-500/30 bg-rose-500/8 text-rose-900 dark:text-rose-200'
                : 'border-amber-500/35 bg-amber-500/8 text-amber-900 dark:text-amber-200';
            const canDismiss = Boolean(setupFeedback || engineError || setupNotice);
            return (
              <div
                role="status"
                className={`mt-4 flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${toneStyles}`}
              >
                <div className="flex items-start gap-2.5">
                  {activeTone === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : activeTone === 'error' ? (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{activeTitle}</div>
                    <div className="mt-0.5">{activeText}</div>
                    {activeTone === 'warn' &&
                      liveNotice &&
                      liveNotice.missingComponents.length > 0 && (
                        <div className="mt-1.5 text-[0.6875rem] opacity-90">
                          Komponen diperlukan: {liveNotice.missingComponents.join(', ')}.
                        </div>
                      )}
                  </div>
                  {canDismiss && (
                    <button
                      type="button"
                      onClick={() => {
                        setSetupFeedback(null);
                        clearEngineNotice();
                      }}
                      aria-label="Tutup notifikasi"
                      className="rounded-md p-1 opacity-70 transition-opacity hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {activeTone === 'warn' && !isBundleBusy && (
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <button
                      type="button"
                      onClick={() => void handleAutoSetup()}
                      disabled={isProbing || isBundleBusy}
                      className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-amber-600/35 bg-white/80 px-2.5 text-[0.6875rem] font-semibold text-amber-900 transition-colors hover:bg-white disabled:opacity-50 dark:border-amber-400/30 dark:bg-amber-950/50 dark:text-amber-100 dark:hover:bg-amber-900/50"
                    >
                      <Download className="h-3 w-3" />
                      Setup Engine Otomatis
                    </button>
                    {!baseBundleConfigured && !isBundledRuntimeReady && (
                      <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-amber-600/25 px-2.5 text-[0.6875rem] font-medium text-amber-900 transition-colors hover:bg-amber-500/10 dark:border-amber-400/25 dark:text-amber-200"
                      >
                        <Settings2 className="h-3 w-3" />
                        Konfigurasi Repositori HTTPS
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Active Automatic Download / Install Progress */}
          {(isBundleBusy || bundleState.phase === 'paused' || bundleState.phase === 'failed') && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-slate-950/60">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {bundleState.statusLabel || 'Memproses instalasi runtime'}
                </span>
                <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                  {bundleProgressPct}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                <div
                  className="h-full origin-left bg-sky-600 transition-transform duration-200"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, bundleProgressPct / 100))})` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-slate-600 dark:text-slate-400">
                <span className="truncate">{bundleState.message}</span>
                <div className="flex items-center gap-1.5">
                  {isBundleBusy && (
                    <button
                      type="button"
                      onClick={() => void pauseCompleteInstall()}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-[0.6875rem] font-medium hover:bg-slate-200/70 dark:border-white/15 dark:hover:bg-white/10"
                    >
                      <Pause className="h-3 w-3" />
                      Jeda
                    </button>
                  )}
                  {bundleState.phase === 'paused' && (
                    <button
                      type="button"
                      onClick={() => void resumeCompleteInstall()}
                      className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-1 text-[0.6875rem] font-medium text-white hover:bg-sky-500"
                    >
                      <Play className="h-3 w-3" />
                      Lanjut
                    </button>
                  )}
                  {bundleState.phase === 'failed' && (
                    <button
                      type="button"
                      onClick={() => void retryCompleteInstall()}
                      className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-1 text-[0.6875rem] font-medium text-white hover:bg-sky-500"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Coba Lagi
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void cancelCompleteInstall()}
                    className="rounded-md border border-slate-300 px-2 py-1 text-[0.6875rem] font-medium hover:bg-slate-200/70 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    Batal
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Structured Failure Diagnostics Panel */}
          {(diagnosticEntries.length > 0 || hasPermissionExecError) && (
            <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3.5 text-xs dark:border-rose-400/25 dark:bg-rose-950/25">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-rose-900 dark:text-rose-200">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>Detail Diagnostik Instalasi</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleRepair()}
                    disabled={isRepairingEngine}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-rose-500/30 bg-white/80 px-2.5 text-[0.6875rem] font-medium text-rose-900 hover:bg-white disabled:opacity-50 dark:border-rose-400/30 dark:bg-rose-950/50 dark:text-rose-100"
                  >
                    <Wrench className="h-3 w-3" />
                    Repair
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAutoSetup()}
                    disabled={isProbing || isBundleBusy}
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-rose-600 px-2.5 text-[0.6875rem] font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    <Download className="h-3 w-3" />
                    Install All
                  </button>
                </div>
              </div>

              {hasPermissionExecError && (
                <div className="mt-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[0.6875rem] leading-relaxed text-amber-900 dark:text-amber-200">
                  Android 10+ (API 29+) menerapkan kebijakan SELinux / W^X yang dapat memblokir eksekusi biner langsung dari direktori <span className="font-mono-tabular">filesDir</span> ({installerDiagnostics?.targetSdkVersion ? `targetSdk ${installerDiagnostics.targetSdkVersion}` : 'EACCES / Permission denied'}). Jika biner tidak diizinkan dieksekusi di direktori aplikasi, runtime perlu dikemas di <span className="font-mono-tabular">nativeLibraryDir</span> atau dijalankan via lingkungan PRoot/Termux yang kompatibel.
                </div>
              )}

              {diagnosticEntries.length > 0 && (
                <div className="mt-2.5 divide-y divide-rose-500/15 dark:divide-rose-400/15">
                  {diagnosticEntries.slice(-8).map((entry, idx) => (
                    <div key={`${entry.componentId}-${idx}`} className="py-2 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {entry.componentName || entry.componentId}
                        </span>
                        <span className="font-mono-tabular text-[0.6875rem] font-medium text-rose-700 dark:text-rose-300">
                          {errorCategoryLabel(entry.errorCategory)}
                          {entry.httpStatus ? ` · HTTP ${entry.httpStatus}` : ''}
                          {entry.retryCount > 0 ? ` · Retry ${entry.retryCount}x` : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[0.6875rem] leading-relaxed text-slate-700 dark:text-slate-300">
                        {entry.message}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                        <span className="font-mono-tabular truncate max-w-full">
                          Repo: {entry.repositoryUrl || bundleState.activeRepositoryUrl || 'Belum dikonfigurasi'}
                        </span>
                        {entry.componentId !== 'manifest' && entry.componentId !== 'selftest' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await repairComponent(entry.componentId as never);
                              setSetupFeedback({ tone: r.ok ? 'ok' : 'warn', text: r.message });
                              notify(r.message);
                            }}
                            className="shrink-0 font-medium text-sky-700 hover:underline dark:text-sky-400"
                          >
                            Repair komponen
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 7 Required Universal Status Fields (hairline-divided flat grid) */}
        <section className={`${cardSurface} overflow-hidden rounded-2xl`}>
          <div className="grid grid-cols-1 divide-y divide-slate-200/80 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 dark:divide-white/10">
            <div className="border-b border-slate-200/80 p-4 sm:border-r dark:border-white/10">
              <div className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                Device Compatibility
              </div>
              <div className={`mt-1.5 text-sm font-semibold ${deviceCompatMeta.toneClass}`}>
                {deviceCompatMeta.label}
              </div>
              <div className="mt-1 truncate text-[0.6875rem] text-slate-500 dark:text-slate-400">
                {deviceCompatMeta.sub}
              </div>
            </div>

            <div className="border-b border-slate-200/80 p-4 lg:border-r dark:border-white/10">
              <div className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                CPU Architecture
              </div>
              <div className="font-mono-tabular mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {hardware ? hardware.cpuArch : 'Memeriksa...'}
              </div>
              <div className="mt-1 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                {hardware?.cpuCores ? `${hardware.cpuCores} core` : 'Core tidak diketahui'} ·{' '}
                {universalProfile.cpuTier.toUpperCase()}
              </div>
            </div>

            <div className="border-b border-slate-200/80 p-4 sm:border-r dark:border-white/10">
              <div className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                Available RAM
              </div>
              <div className="font-mono-tabular mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {ramSummary.value}
              </div>
              <div className="mt-1 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                {ramSummary.sub}
              </div>
            </div>

            <div className="border-b border-slate-200/80 p-4 dark:border-white/10">
              <div className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                GPU Support
              </div>
              <div className="mt-1.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {'WineD3D / OpenGL ES'}
              </div>
              <div className="mt-1 truncate text-[0.6875rem] text-slate-500 dark:text-slate-400">
                {universalProfile.gpuSupportLabel}
              </div>
            </div>

            <div className="border-b border-slate-200/80 p-4 sm:border-r sm:border-b-0 lg:border-b-0 dark:border-white/10">
              <div className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                Runtime Status
              </div>
              <div
                className={`mt-1.5 text-sm font-semibold ${
                  isRuntimeVerified
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : isPartiallyInstalled
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {isRuntimeVerified
                  ? 'Terpasang & Siap'
                  : isPartiallyInstalled
                  ? 'Sebagian Terpasang'
                  : 'Belum Terpasang'}
              </div>
              <div className="mt-1 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                {hardware?.wineRuntimeAvailable ? 'Wine OK' : 'Wine belum ada'} ·{' '}
                {hardware?.box64Available
                  ? 'Box64'
                  : hardware?.box86Available
                  ? 'Box86'
                  : hardware?.fexAvailable
                  ? 'FEX-Emu'
                  : 'Translasi belum ada'}
              </div>
            </div>

            <div className="border-b border-slate-200/80 p-4 lg:border-r lg:border-b-0 dark:border-white/10">
              <div className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                Recommended Mode
              </div>
              <div className="mt-1.5 text-sm font-semibold text-sky-700 dark:text-sky-300">
                {recommendedSpec.label}
              </div>
              <div className="mt-1 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                {recommendedSpec.ramRangeLabel} · {universalProfile.recommendedConfig.resolution}
              </div>
            </div>

            <div className="p-4 sm:col-span-2 lg:col-span-2">
              <div className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                Engine Status
              </div>
              <div className={`mt-1.5 flex items-center gap-1.5 text-sm font-semibold ${engineStatusMeta.toneClass}`}>
                <StatusIcon className={`h-4 w-4 shrink-0 ${engineStatusMeta.spin ? 'animate-spin' : ''}`} />
                <span>{engineStatusMeta.label}</span>
                <span className="font-normal text-slate-400">·</span>
                <span className="font-mono-tabular font-medium text-slate-700 dark:text-slate-300">
                  {activeSpec.label}
                </span>
              </div>
              <div className="mt-1 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                {updateCheckResult?.status === 'update-available' && updateCheckResult.latestVersion
                  ? `Pembaruan tersedia: ${updateCheckResult.latestVersion}`
                  : universalProfile.modeReason}
              </div>
            </div>
          </div>
        </section>

        {/* 4 Adaptive Engine Modes */}
        <section className={`${cardSurface} rounded-2xl p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Adaptive Engine Mode
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Otomatis menyesuaikan RAM, CPU, resolusi, dan grafis tanpa membatasi merek atau model HP.
              </p>
            </div>
            {!adaptiveModeAuto && (
              <button
                type="button"
                onClick={() => setAdaptiveMode(universalProfile.recommendedMode, true)}
                className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-300"
              >
                Kembali ke Rekomendasi ({recommendedSpec.label})
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {ADAPTIVE_MODE_ORDER.map((modeId) => {
              const spec = ADAPTIVE_MODE_SPECS[modeId];
              const isSelected = adaptiveMode === modeId;
              const isRecommended = universalProfile.recommendedMode === modeId;
              return (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => setAdaptiveMode(modeId, false)}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-sky-500 bg-sky-500/8 dark:border-sky-400/70 dark:bg-sky-400/12'
                      : 'border-slate-200/80 bg-white/60 hover:border-slate-300 hover:bg-slate-50 dark:border-white/10 dark:bg-white/3 dark:hover:border-white/20 dark:hover:bg-white/6'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {spec.label}
                      </span>
                      {isRecommended && (
                        <span className="text-[0.625rem] font-medium text-sky-700 dark:text-sky-300">
                          Rekomendasi
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      {spec.ramRangeLabel}
                    </div>
                    <p className="mt-2 text-[0.6875rem] leading-relaxed text-slate-600 dark:text-slate-300">
                      {spec.summary}
                    </p>
                  </div>
                  <div className="font-mono-tabular mt-3 border-t border-slate-200/70 pt-2 text-[0.625rem] text-slate-500 dark:border-white/8 dark:text-slate-400">
                    {spec.resolution} · {spec.fpsLimit} FPS · Maks {spec.cpuCoreCap} core
                  </div>
                </button>
              );
            })}
          </div>

          {isOverRecommendedMode && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-2 text-[0.6875rem] text-amber-900 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Anda memilih <strong>{activeSpec.label}</strong> di atas rekomendasi perangkat (
                <strong>{recommendedSpec.label}</strong>). Batas RAM tetap dikunci aman untuk mencegah
                launcher crash.
              </span>
            </div>
          )}
        </section>

        {/* Expandable Engine Settings Drawer */}
        {settingsOpen && (
          <section className={`${cardSurface} rounded-2xl p-5`}>
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-white/10">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Engine Settings
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Pengaturan lanjutan hemat daya, translasi CPU, repositori resmi, dan container prefix.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/10"
              >
                Tutup
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Mode Hemat Daya &amp; Low Resource
                    </div>
                    <div className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      Mengurangi proses latar belakang, resolusi rendering, dan log debug Wine.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={lowResourceMode}
                    onClick={() => setLowResourceMode(!lowResourceMode)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                      lowResourceMode ? 'bg-sky-600' : 'bg-slate-300 dark:bg-white/20'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                        lowResourceMode ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Mesin Translasi CPU (ARM64)
                  </label>
                  <div className="mt-1.5 flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-white/8">
                    {(['box64', 'fex-emu'] as TranslatorEngineChoice[]).map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => setTranslatorEngine(choice)}
                        className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          translatorEngine === choice
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-600 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {choice === 'box64' ? 'Box64 (Stabil)' : 'FEX-Emu (Alternatif)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Gunakan Ulang Komponen Valid
                    </div>
                    <div className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      Tidak mengunduh ulang komponen yang sudah kompatibel dan terverifikasi.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={skipValidInstalled}
                    onClick={() => setSkipValidInstalled(!skipValidInstalled)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                      skipValidInstalled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-white/20'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                        skipValidInstalled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {activeContainer && (
                  <div className="space-y-3 border-t border-slate-200/75 pt-3 dark:border-white/10">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Container Aktif ({activeContainer.name})
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="text-[0.6875rem] text-slate-600 dark:text-slate-300">
                        Profil Windows
                        <select
                          value={activeContainer.windowsVersion}
                          onChange={(e) =>
                            updateContainer(activeContainer.id, {
                              windowsVersion: e.target.value as WindowsProfileVersion,
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-white/15 dark:bg-slate-950"
                        >
                          <option value="win11">Windows 11</option>
                          <option value="win10">Windows 10</option>
                          <option value="win8">Windows 8.1</option>
                          <option value="win7">Windows 7</option>
                        </select>
                      </label>
                      <label className="text-[0.6875rem] text-slate-600 dark:text-slate-300">
                        Renderer Grafis
                        <select
                          value={activeContainer.renderer}
                          onChange={(e) =>
                            updateContainer(activeContainer.id, {
                              renderer: e.target.value as GraphicsRenderer,
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-white/15 dark:bg-slate-950"
                        >
                          <option value="wined3d">WineD3D / OpenGL ES (Default Mali-G57 MC2)</option>
                          <option value="dxvk" disabled={!hardware?.vulkanSupported}>
                            DXVK {hardware?.vulkanSupported ? '(Vulkan)' : '(Butuh Vulkan)'}
                          </option>
                          <option value="opengles">OpenGL ES (Vortek / Wrapper jika tersedia)</option>
                          <option value="vulkan" disabled={!hardware?.vulkanSupported}>
                            Vulkan Native
                          </option>
                        </select>
                      </label>
                    </div>
                    <label className="block text-[0.6875rem] text-slate-600 dark:text-slate-300">
                      <div className="flex justify-between">
                        <span>Batas RAM Container</span>
                        <span className="font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                          {activeContainer.ramLimitMb} MB / maks {maxSafeRamMb} MB
                        </span>
                      </div>
                      <input
                        type="range"
                        min={512}
                        max={Math.max(512, maxSafeRamMb)}
                        step={256}
                        value={Math.min(activeContainer.ramLimitMb, Math.max(512, maxSafeRamMb))}
                        onChange={(e) =>
                          updateContainer(activeContainer.id, { ramLimitMb: Number(e.target.value) })
                        }
                        className="mt-1.5 h-1.5 w-full accent-sky-600"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <form onSubmit={(e) => void handleSaveRepoUrl(e)} className="space-y-2">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    URL Manifest Repositori Resmi (HTTPS)
                  </label>
                  <p className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                    {baseBundleConfigured
                      ? `Manifest aktif: ${repositoryManifest?.repositoryName || 'Terhubung'}`
                      : isBundledRuntimeReady ? 'Opsional: runtime native (Wine & Box64) sudah tersedia melalui bridge.' : 'Opsional jika runtime belum terpasang: isi URL manifest HTTPS untuk unduhan otomatis.'}
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={repoDraft}
                      onChange={(e) => setRepoDraft(e.target.value)}
                      placeholder="https://example.com/winengine-manifest.json"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={manifestLoading}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-sky-600 dark:hover:bg-sky-500"
                    >
                      Simpan
                    </button>
                  </div>
                  {(repoFeedback || manifestError) && (
                    <div className="text-[0.6875rem] text-slate-600 dark:text-slate-300">
                      {repoFeedback || manifestError}
                    </div>
                  )}
                </form>

                <div className="space-y-2 border-t border-slate-200/75 pt-3 dark:border-white/10">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Prefix Container ({containers.length})
                  </div>
                  <div className="divide-y divide-slate-200/70 rounded-lg border border-slate-200/80 dark:divide-white/8 dark:border-white/10">
                    {containers.map((c) => {
                      const isActive = activeContainer?.id === c.id;
                      return (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => setActiveContainerId(c.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <span
                              className={`block truncate font-medium ${
                                isActive
                                  ? 'text-sky-700 dark:text-sky-300'
                                  : 'text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {c.name} {isActive ? '· Aktif' : ''}
                            </span>
                            <span className="font-mono-tabular text-[0.625rem] text-slate-500 dark:text-slate-400">
                              {c.windowsVersion.toUpperCase()} · {c.renderer} · {c.ramLimitMb} MB · {c.cpuCores} core
                            </span>
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            {c.status === 'running' && (
                              <button
                                type="button"
                                onClick={() => stopContainer(c.id)}
                                className="rounded px-2 py-1 text-[0.625rem] font-medium text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                              >
                                Hentikan
                              </button>
                            )}
                            {containers.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Hapus container ${c.name}`}
                                onClick={() => deleteContainer(c.id)}
                                className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <form onSubmit={handleCreateContainer} className="flex gap-2">
                    <input
                      type="text"
                      value={newContainerName}
                      onChange={(e) => setNewContainerName(e.target.value)}
                      placeholder="Nama container baru..."
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-white/8 dark:text-slate-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah
                    </button>
                  </form>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-slate-200/75 pt-3 dark:border-white/10">
                  <div className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                    Reset konfigurasi ke pengaturan otomatis awal.
                  </div>
                  {confirmReset ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmReset(false);
                          void resetEngine();
                          notify('Konfigurasi Windows Engine direset.');
                        }}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-500 whitespace-nowrap"
                      >
                        Konfirmasi
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="rounded-lg px-2 py-1 text-xs text-slate-600 hover:bg-slate-200/60 dark:text-slate-300"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-500/10 whitespace-nowrap shrink-0 dark:text-rose-300"
                    >
                      Reset Engine
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Compatible App Categories & Feature Support */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className={`${cardSurface} rounded-2xl p-5`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Kategori Aplikasi Windows yang Kompatibel
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Estimasi jujur berdasarkan kemampuan perangkat dan runtime — tidak semua aplikasi Windows didukung di semua HP.
            </p>
            <div className="mt-4 divide-y divide-slate-200/75 dark:divide-white/8">
              {universalProfile.appCategories.map((cat) => (
                <div key={cat.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {cat.name}
                    </div>
                    <div className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      {cat.examples}
                    </div>
                    <div className="mt-0.5 text-[0.625rem] text-slate-500 dark:text-slate-400">
                      {cat.note}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-medium whitespace-nowrap ${
                      cat.status === 'compatible'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : cat.status === 'limited'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {cat.status === 'compatible'
                      ? 'Didukung'
                      : cat.status === 'limited'
                      ? 'Terbatas'
                      : 'Tidak disarankan'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className={`${cardSurface} rounded-2xl p-5`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ketersediaan Fitur Perangkat
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Hanya fitur yang tidak didukung perangkat yang dinonaktifkan; fitur ringan tetap terbuka.
            </p>
            <div className="mt-4 divide-y divide-slate-200/75 dark:divide-white/8">
              {universalProfile.features.map((feat) => (
                <div key={feat.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {feat.label}
                    </div>
                    <div className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      {feat.reason}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-medium whitespace-nowrap ${
                      feat.status === 'supported'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : feat.status === 'limited'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {feat.status === 'supported'
                      ? 'Aktif'
                      : feat.status === 'limited'
                      ? 'Terbatas'
                      : 'Nonaktif'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Automatic Dependency Check & Hardware Specs */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-5">
          <div className={`${cardSurface} rounded-2xl p-5 lg:col-span-2`}>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Spesifikasi Terdeteksi
            </h2>
            <dl className="mt-3 divide-y divide-slate-200/70 text-xs dark:divide-white/8">
              {[
                ['OS', hardware?.androidVersion || '—'],
                ['Perangkat', hardware?.deviceModel || hardware?.hostOs || '—'],
                [
                  'CPU',
                  hardware
                    ? `${hardware.cpuArch}${hardware.cpuCores ? ` (${hardware.cpuCores} core)` : ''}`
                    : '—',
                ],
                ['RAM Bebas', ramSummary.value],
                ['Penyimpanan', storageSummary],
                ['GPU', hardware?.gpuRenderer || '—'],
                [
                  'Suhu',
                  hardware?.thermalStatus ||
                    (adaptivePerformance.thermalGuard !== 'unknown'
                      ? adaptivePerformance.thermalGuard
                      : 'Normal / Tidak diekspos'),
                ],
              ].map(([label, val]) => (
                <div key={label} className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="shrink-0 text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="font-mono-tabular truncate text-right font-medium text-slate-900 dark:text-slate-100">
                    {val}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className={`${cardSurface} rounded-2xl p-5 lg:col-span-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Dependency &amp; Runtime
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Komponen yang tersedia otomatis digunakan tanpa instalasi manual satu per satu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void runEngineHealthCheck()}
                disabled={isRunningHealthCheck}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-white/15 dark:bg-white/6 dark:text-slate-200 dark:hover:bg-white/12"
              >
                {isRunningHealthCheck ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Activity className="h-3.5 w-3.5" />
                )}
                Cek Kesehatan
              </button>
            </div>

            <div className="mt-3 divide-y divide-slate-200/75 dark:divide-white/8">
              {dependencyRows.map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {row.name}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        · {row.required ? 'Wajib' : 'Opsional'}
                      </span>
                    </div>
                    <div className="truncate text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      {row.detail}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-medium whitespace-nowrap ${
                      row.installed
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : row.statusLabel === 'Gagal'
                        ? 'text-rose-700 dark:text-rose-400'
                        : row.statusLabel === 'Sedang Mengunduh' ||
                          row.statusLabel === 'Sedang Menginstal' ||
                          row.statusLabel === 'Konfigurasi'
                        ? 'text-sky-700 dark:text-sky-400'
                        : row.required
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {row.statusLabel}
                  </span>
                </div>
              ))}
            </div>

            {/* Individual Real Execution Tests: Wine, Box64/Box86/FEX, and Integration */}
            <div className="mt-4 border-t border-slate-200/75 pt-3.5 dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Pengujian Eksekusi Runtime (Wine · Box64 · Integrasi)
                </h3>
                <span className="font-mono-tabular text-[0.6875rem] text-slate-500 dark:text-slate-400">
                  ABI: {installerDiagnostics?.abi || hardware?.cpuArch || '—'}
                </span>
              </div>
              <div className="mt-2 divide-y divide-slate-200/60 dark:divide-white/8">
                {(
                  [
                    ['wine', 'Wine Runtime'],
                    [
                      universalProfile.cpuTier === 'arm32'
                        ? 'box86'
                        : translatorEngine === 'fex-emu'
                        ? 'fex-emu'
                        : 'box64',
                      universalProfile.cpuTier === 'arm32'
                        ? 'Box86 (ARM32)'
                        : translatorEngine === 'fex-emu'
                        ? 'FEX-Emu (ARM64)'
                        : 'Box64 (ARM64)',
                    ],
                    ['integration', 'Integrasi Wine + Box64'],
                  ] as Array<['wine' | 'box64' | 'box86' | 'fex-emu' | 'integration', string]>
                ).map(([testId, label]) => {
                  const res = componentTestResults[testId];
                  const running = testingComponentId === testId;
                  return (
                    <div key={testId} className="flex items-start justify-between gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                          <span>{label}</span>
                          {res && (
                            <span
                              className={`text-[0.6875rem] font-semibold ${
                                res.passed
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {res.passed ? 'Terpasang (Lulus)' : 'Gagal'}
                            </span>
                          )}
                          {res?.elfMachine && (
                            <span className="font-mono-tabular text-[0.6875rem] text-slate-500 dark:text-slate-400">
                              ELF: {res.elfMachine}
                            </span>
                          )}
                          {typeof res?.exitCode === 'number' && (
                            <span className="font-mono-tabular text-[0.6875rem] text-slate-500 dark:text-slate-400">
                              exit={res.exitCode}
                            </span>
                          )}
                        </div>
                        {res && (
                          <p className="mt-0.5 text-[0.6875rem] leading-snug text-slate-600 dark:text-slate-400">
                            {res.errorCategory ? `[${errorCategoryLabel(res.errorCategory)}] ` : ''}
                            {res.reason || res.output || 'Selesai tanpa output.'}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => void runSingleComponentTest(testId)}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[0.6875rem] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/6 dark:text-slate-200 dark:hover:bg-white/12"
                      >
                        {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                        Uji
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {universalProfile.blockers.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-100/80 p-3 text-xs leading-relaxed text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                  <HardDrive className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                  <span>Alasan &amp; Solusi</span>
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[0.6875rem]">
                  {universalProfile.blockers.map((b, idx) => (
                    <li key={idx}>
                      {b}
                      {universalProfile.solutions[idx] ? ` — ${universalProfile.solutions[idx]}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {postInstallReport && (
              <div className="mt-4 border-t border-slate-200/75 pt-3 dark:border-white/10">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    Hasil Pemeriksaan Kesehatan
                  </span>
                  <span className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                    {postInstallReport.verdictLabel}
                  </span>
                </div>
                <p className="mt-1 text-[0.6875rem] text-slate-600 dark:text-slate-300">
                  {postInstallReport.summary}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Logs */}
        <section className={`${cardSurface} rounded-2xl p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ScrollText className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Log Engine
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-white/8">
                {(
                  [
                    ['all', 'Semua'],
                    ['info', 'Info'],
                    ['warn', 'Peringatan'],
                    ['error', 'Error'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setLogFilter(id)}
                    className={`rounded-md px-2.5 py-1 text-[0.6875rem] font-medium transition-colors whitespace-nowrap ${
                      logFilter === id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {hardware?.runtimeLogsSupported && (
                <button
                  type="button"
                  onClick={() => {
                    const count = syncNativeLogs();
                    notify(count > 0 ? `${count} baris log native disinkronkan.` : 'Tidak ada log baru.');
                  }}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-[0.6875rem] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  Sync Native
                </button>
              )}
              <button
                type="button"
                onClick={clearLogs}
                className="rounded-lg px-2.5 py-1 text-[0.6875rem] font-medium text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 whitespace-nowrap dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
              >
                Bersihkan
              </button>
            </div>
          </div>

          <div className="artdesk-scroll mt-3 max-h-56 divide-y divide-slate-200/60 overflow-y-auto rounded-xl border border-slate-200/75 bg-slate-50/70 dark:divide-white/8 dark:border-white/10 dark:bg-slate-950/60">
            {filteredLogs.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada catatan log pada filter ini.
              </div>
            ) : (
              filteredLogs.map((entry) => (
                <div key={entry.id} className="flex items-start gap-3 px-3.5 py-2 text-[0.6875rem]">
                  <span className="font-mono-tabular shrink-0 text-slate-400">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                  <span
                    className={`w-14 shrink-0 font-semibold ${
                      entry.level === 'error'
                        ? 'text-rose-600 dark:text-rose-400'
                        : entry.level === 'warn'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {entry.source}
                  </span>
                  <span className="min-w-0 flex-1 break-words text-slate-700 dark:text-slate-200">
                    {entry.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Security confirmation modal before any EXE/MSI/ZIP launch */}
      {pendingLaunch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-white/15 dark:bg-slate-900 dark:text-slate-100">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              <div>
                <h3 className="text-sm font-semibold">Konfirmasi peluncuran file Windows</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Hanya jalankan file dari sumber tepercaya di dalam prefix terisolasi tanpa root.
                </p>
              </div>
            </div>
            <dl className="mt-4 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-slate-950/60">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">File</dt>
                <dd className="truncate font-medium">{pendingLaunch.file.name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Path prefix</dt>
                <dd className="font-mono-tabular truncate">{pendingLaunch.file.path}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Validasi header</dt>
                <dd
                  className={
                    pendingLaunch.file.headerValid
                      ? 'font-medium text-emerald-600 dark:text-emerald-400'
                      : 'font-medium text-amber-600 dark:text-amber-400'
                  }
                >
                  {pendingLaunch.file.headerValid ? 'Signature valid' : 'Peringatan / tidak valid'}
                </dd>
              </div>
            </dl>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={cancelExeLaunch}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = confirmExeLaunch();
                  notify(res.reason);
                }}
                className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                Coba Jalankan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
