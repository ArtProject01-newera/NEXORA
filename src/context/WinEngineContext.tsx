import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { loadStored, saveStored } from '../lib/storage';
import {
  attemptNativeExeLaunch,
  evaluateDeviceCompatibility,
  fetchNativeRuntimeLogs,
  getWinBridge,
  installNativeRuntimePackage,
  probeDeviceHardware,
  requestNativeStoragePermission,
  verifyNativeRuntime,
} from '../lib/winEngineProbe';
import {
  buildAdaptivePerformanceProfile,
  buildAutoDeviceConfig,
  buildBundlePlan,
  buildOfflineManifest,
  createInitialBundleProgress,
  DEFAULT_MANIFEST_PATH,
  downloadOfflineManifestFile,
  executePostInstallDiagnostics,
  hasNativeBundleExecutor,
  isBaseBundleConfigured,
  isValidHttpsUrl,
  loadComponentManifest,
  mapPhaseToCanonicalStatus,
  validateOfflineBundleFile,
} from '../lib/winEngineBundle';
import {
  buildConfigForMode,
  classifyUniversalDevice,
  decideStartEngineOutcome,
  type EngineStartAction,
} from '../lib/winEngineAdaptive';
import type {
  AdaptiveEngineMode,
  AdaptivePerformanceProfile,
  AutoDeviceConfigProfile,
  BundleComponentId,
  BundleComponentStatus,
  BundleInstallMode,
  BundleInstallPhase,
  BundleInstallPlan,
  BundleProgressState,
  CanonicalEngineInstallStatus,
  CloudPcProfile,
  CompatibilityCheckReport,
  ComponentSelfTestResult,
  EngineLogEntry,
  EngineProcessState,
  EngineStatus,
  EngineUpdateCheckResult,
  GraphicsRenderer,
  HardwareProbeResult,
  InstallerDiagnosticsSummary,
  PerformanceProfile,
  PostInstallReport,
  RepositoryManifest,
  RollbackSnapshot,
  TranslatorEngineChoice,
  UnifiedPipelineStep,
  UniversalDeviceProfile,
  VirtualFileEntry,
  WinContainer,
  WindowsProfileVersion,
} from '../types/winEngine';

export type { EngineStatus };

export type WinEngineTab =
  | 'dashboard'
  | 'containers'
  | 'environment'
  | 'graphics'
  | 'runner'
  | 'dependencies'
  | 'roblox'
  | 'logs';

interface PendingLaunch {
  containerId: string;
  file: VirtualFileEntry;
}

interface WinEngineContextValue {
  engineEnabled: boolean;
  isEngineActive: boolean;
  setEngineEnabled: (enabled: boolean) => { ok: boolean; message: string };
  engineStatus: EngineStatus;
  hardware: HardwareProbeResult | null;
  isProbing: boolean;
  isInstallingRuntime: boolean;
  isVerifyingRuntime: boolean;
  lastCompatReport: CompatibilityCheckReport | null;
  maxSafeRamMb: number;
  runHardwareProbe: () => Promise<HardwareProbeResult>;
  runCompatibilityCheck: (appFormat?: 'exe' | 'msi' | 'zip') => Promise<CompatibilityCheckReport>;
  verifyRuntime: () => Promise<{ ok: boolean; message: string }>;
  installRuntimePackage: (packageId: string) => Promise<{ ok: boolean; message: string }>;
  requestStoragePermission: () => Promise<{ ok: boolean; message: string }>;
  syncNativeLogs: () => number;

  /* All-in-One Installer & Automatic Dependency Manager */
  bundleMode: BundleInstallMode;
  setBundleMode: (mode: BundleInstallMode) => void;
  includeBox86Override: boolean;
  setIncludeBox86Override: (include: boolean) => void;
  repositoryManifest: RepositoryManifest | null;
  repositoryManifestUrl: string;
  manifestSourceUrl: string;
  manifestLoading: boolean;
  manifestError: string | null;
  setRepositoryManifestUrl: (url: string) => void;
  reloadRepositoryManifest: (overrideUrl?: string) => Promise<{ ok: boolean; error: string | null }>;
  autoConfig: AutoDeviceConfigProfile;
  bundlePlan: BundleInstallPlan;
  bundleState: BundleProgressState;
  postInstallReport: PostInstallReport | null;
  installerDiagnostics: InstallerDiagnosticsSummary | null;
  componentTestResults: Partial<Record<string, ComponentSelfTestResult>>;
  testingComponentId: string | null;
  runSingleComponentTest: (id: 'wine' | 'box64' | 'box86' | 'fex-emu' | 'integration') => Promise<ComponentSelfTestResult>;
  refreshInstallerDiagnostics: () => InstallerDiagnosticsSummary | null;
  rollbackSnapshot: RollbackSnapshot | null;
  offlinePackageInfo: { name: string; sizeBytes: number; sha256: string | null; kind: string; valid: boolean; note: string } | null;
  startCompleteInstall: (consentGranted: boolean) => Promise<{ ok: boolean; message: string }>;
  pauseCompleteInstall: () => Promise<{ ok: boolean; message: string }>;
  resumeCompleteInstall: () => Promise<{ ok: boolean; message: string }>;
  retryCompleteInstall: () => Promise<{ ok: boolean; message: string }>;
  cancelCompleteInstall: () => Promise<{ ok: boolean; message: string }>;
  rollbackCompleteInstall: () => Promise<{ ok: boolean; message: string }>;
  repairComponent: (id: BundleComponentId) => Promise<{ ok: boolean; message: string }>;
  clearBundleCache: () => Promise<{ ok: boolean; message: string }>;
  importOfflineBundleFile: (file: File) => Promise<{ ok: boolean; message: string }>;
  exportOfflineBundleManifest: () => void;
  runPostInstallTests: () => Promise<PostInstallReport>;

  /* Universal Runtime Engine 2.0 */
  translatorEngine: TranslatorEngineChoice;
  setTranslatorEngine: (engine: TranslatorEngineChoice) => void;
  skipValidInstalled: boolean;
  setSkipValidInstalled: (skip: boolean) => void;
  allowDualTranslators: boolean;
  setAllowDualTranslators: (allow: boolean) => void;
  baseBundleConfigured: boolean;
  adaptivePerformance: AdaptivePerformanceProfile;
  repairRuntimePreserveData: () => Promise<{ ok: boolean; message: string }>;

  containers: WinContainer[];
  activeContainerId: string;
  setActiveContainerId: (id: string) => void;
  activeContainer: WinContainer | undefined;
  createContainer: (name: string, windowsVersion?: WindowsProfileVersion) => WinContainer;
  renameContainer: (id: string, name: string) => void;
  duplicateContainer: (id: string) => WinContainer | null;
  cloneContainer: (id: string) => WinContainer | null;
  deleteContainer: (id: string) => boolean;
  updateContainer: (id: string, patch: Partial<WinContainer>) => void;
  applyPerformanceProfile: (id: string, profile: PerformanceProfile) => void;
  exportContainerBackup: (id: string) => void;
  importContainerBackup: (file: File) => Promise<{ ok: boolean; message: string }>;

  addVirtualFileToContainer: (containerId: string, entry: VirtualFileEntry) => void;
  removeVirtualFile: (containerId: string, fileId: string) => void;

  pendingLaunch: PendingLaunch | null;
  requestExeLaunch: (containerId: string, file: VirtualFileEntry) => void;
  cancelExeLaunch: () => void;
  confirmExeLaunch: () => { launched: boolean; reason: string };
  stopContainer: (containerId: string) => void;
  restartContainer: (containerId: string) => void;

  logs: EngineLogEntry[];
  addLog: (level: EngineLogEntry['level'], source: string, message: string) => void;
  clearLogs: () => void;

  cloudPcProfiles: CloudPcProfile[];
  addCloudPcProfile: (profile: CloudPcProfile) => void;
  removeCloudPcProfile: (index: number) => void;

  restartEngine: () => Promise<void>;
  resetEngine: () => Promise<void>;
  /* Unified Redesigned Engine Lifecycle API */
  engineProcessState: EngineProcessState;
  enginePid: string | null;
  engineStartedAt: number | null;
  engineVersion: string;
  engineError: string | null;
  setupNotice: string | null;
  clearEngineNotice: () => void;
  lowResourceMode: boolean;
  setLowResourceMode: (enabled: boolean) => void;
  adaptiveMode: AdaptiveEngineMode;
  adaptiveModeAuto: boolean;
  setAdaptiveMode: (mode: AdaptiveEngineMode, isAuto?: boolean) => void;
  universalProfile: UniversalDeviceProfile;
  isStartingEngine: boolean;
  isStoppingEngine: boolean;
  isRepairingEngine: boolean;
  isCheckingUpdates: boolean;
  isRunningHealthCheck: boolean;
  updateCheckResult: EngineUpdateCheckResult | null;
  startEngine: (options?: {
    mode?: 'winlator' | 'native';
    renderer?: GraphicsRenderer;
    box64Preset?: 'compatibility' | 'intermediate' | 'performance';
    exePath?: string;
  }) => Promise<{ ok: boolean; action?: EngineStartAction; message: string }>;
  stopEngine: () => Promise<{ ok: boolean; message: string }>;
  runAutoSetup: () => Promise<{ ok: boolean; action: 'activated' | 'installing' | 'missing-runtime' | 'unsupported'; message: string }>;
  repairEngine: () => Promise<{ ok: boolean; message: string }>;
  checkAndUpdateEngine: () => Promise<EngineUpdateCheckResult>;
  runEngineHealthCheck: () => Promise<PostInstallReport>;
}

const WinEngineContext = createContext<WinEngineContextValue | null>(null);

const STORAGE_KEYS = {
  enabled: 'winengine_enabled',
  containers: 'winengine_containers',
  activeId: 'winengine_active_container',
  logs: 'winengine_logs',
  cloudPc: 'winengine_cloud_pc',
  bundleMode: 'winengine_bundle_mode',
  bundleBox86: 'winengine_bundle_box86',
  bundleCacheIds: 'winengine_bundle_cache_ids',
  bundleRollback: 'winengine_bundle_rollback',
  manifestUrl: 'winengine_manifest_url',
  translatorEngine: 'winengine_translator_engine',
  skipValidInstalled: 'winengine_skip_valid',
  allowDualTranslators: 'winengine_allow_dual_translators',
  lowResourceMode: 'winengine_low_resource_mode',
  adaptiveMode: 'winengine_adaptive_mode',
  adaptiveModeAuto: 'winengine_adaptive_mode_auto',
} as const;

const MAX_LOGS = 150;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function buildDefaultContainer(
  name: string,
  windowsVersion: WindowsProfileVersion = 'win10',
  hw?: HardwareProbeResult | null
): WinContainer {
  const maxCores = Math.max(1, hw?.cpuCores ?? 2);
  const ramSourceGb = hw?.ramGb ?? 4;
  const safeRam = Math.max(1024, Math.floor(ramSourceGb * 1024 * 0.5));
  const clampedRam = Math.min(4096, safeRam);
  const recommendedCores = Math.max(1, Math.min(4, Math.ceil(maxCores / 2)));
  const renderer: GraphicsRenderer = 'wined3d';

  const now = Date.now();
  return {
    id: makeId('ctr'),
    name: name.trim() || 'Default Win10 Prefix',
    createdAt: now,
    updatedAt: now,
    status: 'stopped',
    windowsVersion,
    renderer,
    resolution: '1280x720',
    graphicsQuality: 'medium',
    vsync: true,
    fpsLimit: 60,
    cpuCores: recommendedCores,
    ramLimitMb: clampedRam,
    performanceProfile: 'balanced',
    audioEnabled: true,
    micEnabled: false,
    volumePercent: 80,
    audioDevice: 'System Default Output',
    driveMappings: [
      { id: makeId('drv'), key: 'C:', value: 'prefix/drive_c' },
      { id: makeId('drv'), key: 'D:', value: '/storage/emulated/0/Download' },
      { id: makeId('drv'), key: 'Z:', value: '/' },
    ],
    registry: [
      { id: makeId('reg'), key: 'HKCU\\Software\\Wine\\Version', value: windowsVersion },
      { id: makeId('reg'), key: 'HKCU\\Software\\Wine\\Direct3D\\renderer', value: renderer },
      { id: makeId('reg'), key: 'HKCU\\Control Panel\\Desktop\\LogPixels', value: '96' },
    ],
    envVars: [
      { id: makeId('env'), key: 'WINEDEBUG', value: '-all' },
      { id: makeId('env'), key: 'WINEPREFIX', value: '/data/artdesk/wineprefix/default' },
      { id: makeId('env'), key: 'BOX64_DYNAREC', value: '1' },
    ],
    dllOverrides: [
      { id: makeId('dll'), key: 'd3d11', value: 'builtin' },
      { id: makeId('dll'), key: 'dxgi', value: 'builtin' },
      { id: makeId('dll'), key: 'mscoree', value: 'disabled' },
    ],
    virtualFiles: [],
  };
}

function clampContainerLimits(c: WinContainer, hw: HardwareProbeResult | null): WinContainer {
  const maxCores = Math.max(1, hw?.cpuCores ?? 4);
  const maxSafeRamMb = Math.max(1024, Math.floor((hw?.ramGb ?? 4) * 1024 * 0.75));
  return {
    ...c,
    cpuCores: Math.max(1, Math.min(maxCores, Math.round(c.cpuCores))),
    ramLimitMb: Math.max(512, Math.min(maxSafeRamMb, Math.round(c.ramLimitMb))),
  };
}

function isRendererSupported(renderer: GraphicsRenderer, hw: HardwareProbeResult | null): boolean {
  if (renderer === 'wined3d') return true;
  if (renderer === 'opengles') return Boolean(hw?.webgl2Supported);
  if (renderer === 'vulkan') return Boolean(hw?.vulkanSupported);
  if (renderer === 'dxvk') return Boolean(hw?.dxvkSupported);
  if (renderer === 'vkd3d-proton') return Boolean(hw?.vkd3dSupported);
  if (renderer === 'virgl') return Boolean(hw?.virglSupported);
  return false;
}

export const WinEngineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [engineEnabled, setEngineEnabledState] = useState<boolean>(() =>
    loadStored(STORAGE_KEYS.enabled, false)
  );
  const [hardware, setHardware] = useState<HardwareProbeResult | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [isInstallingRuntime, setIsInstallingRuntime] = useState(false);
  const [isVerifyingRuntime, setIsVerifyingRuntime] = useState(false);
  const [compatFailed, setCompatFailed] = useState(false);
  const [lastCompatReport, setLastCompatReport] = useState<CompatibilityCheckReport | null>(null);

  const [containers, setContainers] = useState<WinContainer[]>(() => {
    const saved = loadStored<WinContainer[]>(STORAGE_KEYS.containers, []);
    if (Array.isArray(saved) && saved.length > 0) return saved;
    return [buildDefaultContainer('Default Win10 Prefix', 'win10', null)];
  });

  const [activeContainerId, setActiveContainerIdState] = useState<string>(() => {
    const savedId = loadStored<string>(STORAGE_KEYS.activeId, '');
    return savedId;
  });

  const [logs, setLogs] = useState<EngineLogEntry[]>(() => {
    const saved = loadStored<EngineLogEntry[]>(STORAGE_KEYS.logs, []);
    if (Array.isArray(saved) && saved.length > 0) return saved.slice(-MAX_LOGS);
    return [
      {
        id: makeId('log'),
        level: 'info',
        source: 'Engine',
        message: 'Windows Compatibility Engine manager initialized.',
        timestamp: Date.now(),
      },
    ];
  });

  const [cloudPcProfiles, setCloudPcProfiles] = useState<CloudPcProfile[]>(() =>
    loadStored<CloudPcProfile[]>(STORAGE_KEYS.cloudPc, [])
  );

  const [pendingLaunch, setPendingLaunch] = useState<PendingLaunch | null>(null);
  const [engineProcessState, setEngineProcessState] = useState<EngineProcessState>('stopped');
  const [enginePid, setEnginePid] = useState<string | null>(null);
  const [engineStartedAt, setEngineStartedAt] = useState<number | null>(null);
  const [engineVersion, setEngineVersion] = useState<string>('uninstalled');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [setupNotice, setSetupNotice] = useState<string | null>(null);
  const clearEngineNotice = useCallback(() => {
    setEngineError(null);
    setSetupNotice(null);
    setEngineProcessState((prev) => (prev === 'error' ? 'stopped' : prev));
  }, []);
  const [lowResourceMode, setLowResourceModeState] = useState<boolean>(() =>
    loadStored<boolean>(STORAGE_KEYS.lowResourceMode, false)
  );
  const [adaptiveMode, setAdaptiveModeState] = useState<AdaptiveEngineMode>(() =>
    loadStored<AdaptiveEngineMode>(STORAGE_KEYS.adaptiveMode, 'balanced')
  );
  const [adaptiveModeAuto, setAdaptiveModeAutoState] = useState<boolean>(() =>
    loadStored<boolean>(STORAGE_KEYS.adaptiveModeAuto, true)
  );
  const [isStartingEngine, setIsStartingEngine] = useState(false);
  const [isStoppingEngine, setIsStoppingEngine] = useState(false);
  const [isRepairingEngine, setIsRepairingEngine] = useState(false);
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [isRunningHealthCheck, setIsRunningHealthCheck] = useState(false);
  const [updateCheckResult, setUpdateCheckResult] = useState<EngineUpdateCheckResult | null>(null);

  /* All-in-One Installer state */
  const [bundleMode, setBundleModeState] = useState<BundleInstallMode>(() =>
    loadStored<BundleInstallMode>(STORAGE_KEYS.bundleMode, 'online')
  );
  const [includeBox86Override, setIncludeBox86OverrideState] = useState<boolean>(() =>
    loadStored<boolean>(STORAGE_KEYS.bundleBox86, false)
  );
  const [cachedComponentIds, setCachedComponentIds] = useState<BundleComponentId[]>(() =>
    loadStored<BundleComponentId[]>(STORAGE_KEYS.bundleCacheIds, [])
  );
  const [corruptedComponentIds, setCorruptedComponentIds] = useState<BundleComponentId[]>([]);
  const [repositoryManifestUrl, setRepositoryManifestUrlState] = useState<string>(() =>
    loadStored<string>(STORAGE_KEYS.manifestUrl, '')
  );
  const [translatorEngine, setTranslatorEngineState] = useState<TranslatorEngineChoice>(() =>
    loadStored<TranslatorEngineChoice>(STORAGE_KEYS.translatorEngine, 'box64')
  );
  const [skipValidInstalled, setSkipValidInstalledState] = useState<boolean>(() =>
    loadStored<boolean>(STORAGE_KEYS.skipValidInstalled, true)
  );
  const [allowDualTranslators, setAllowDualTranslatorsState] = useState<boolean>(() =>
    loadStored<boolean>(STORAGE_KEYS.allowDualTranslators, false)
  );
  const [repositoryManifest, setRepositoryManifest] = useState<RepositoryManifest | null>(null);
  const [manifestSourceUrl, setManifestSourceUrl] = useState<string>(DEFAULT_MANIFEST_PATH);
  const [manifestLoading, setManifestLoading] = useState<boolean>(false);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [componentOverrides, setComponentOverrides] = useState<
    Partial<
      Record<
        BundleComponentId,
        {
          status: BundleComponentStatus;
          progressPct?: number;
          downloadedBytes?: number;
          totalBytes?: number | null;
          checksumVerified?: boolean;
          cached?: boolean;
          error?: string;
        }
      >
    >
  >({});
  const [rollbackSnapshot, setRollbackSnapshot] = useState<RollbackSnapshot | null>(() =>
    loadStored<RollbackSnapshot | null>(STORAGE_KEYS.bundleRollback, null)
  );
  const [postInstallReport, setPostInstallReport] = useState<PostInstallReport | null>(null);
  const [offlinePackageInfo, setOfflinePackageInfo] = useState<{
    name: string;
    sizeBytes: number;
    sha256: string | null;
    kind: string;
    valid: boolean;
    note: string;
  } | null>(null);

  const autoConfig = useMemo(
    () => buildAutoDeviceConfig(hardware, includeBox86Override),
    [hardware, includeBox86Override]
  );

  const bundlePlan = useMemo<BundleInstallPlan>(() => {
    const base = buildBundlePlan(
      hardware,
      bundleMode,
      includeBox86Override,
      cachedComponentIds,
      corruptedComponentIds,
      repositoryManifest
    );
    if (Object.keys(componentOverrides).length === 0) return base;
    return {
      ...base,
      components: base.components.map((c) => {
        const ov = componentOverrides[c.id];
        if (!ov) return c;
        return {
          ...c,
          status: ov.status,
          progressPct: ov.progressPct ?? c.progressPct,
          downloadedBytes: ov.downloadedBytes ?? c.downloadedBytes,
          totalBytes: ov.totalBytes !== undefined ? ov.totalBytes : c.totalBytes,
          checksumVerified: ov.checksumVerified ?? c.checksumVerified,
          cached: ov.cached ?? c.cached,
          error: ov.error,
        };
      }),
    };
  }, [
    hardware,
    bundleMode,
    includeBox86Override,
    cachedComponentIds,
    corruptedComponentIds,
    repositoryManifest,
    componentOverrides,
  ]);

  const [bundleState, setBundleState] = useState<BundleProgressState>(() =>
    createInitialBundleProgress('online', 0, hasNativeBundleExecutor())
  );
  const [installerDiagnostics, setInstallerDiagnostics] =
    useState<InstallerDiagnosticsSummary | null>(null);
  const [componentTestResults, setComponentTestResults] = useState<
    Partial<Record<string, ComponentSelfTestResult>>
  >({});
  const [testingComponentId, setTestingComponentId] = useState<string | null>(null);

  const addLog = useCallback((level: EngineLogEntry['level'], source: string, message: string) => {
    setLogs((prev) => {
      const next = [
        ...prev,
        { id: makeId('log'), level, source, message, timestamp: Date.now() },
      ];
      return next.slice(-MAX_LOGS);
    });
  }, []);

  const resolvedActiveId = useMemo(() => {
    if (containers.some((c) => c.id === activeContainerId)) return activeContainerId;
    return containers[0]?.id ?? '';
  }, [containers, activeContainerId]);

  const activeContainer = useMemo(
    () => containers.find((c) => c.id === resolvedActiveId),
    [containers, resolvedActiveId]
  );

  const maxSafeRamMb = useMemo(() => {
    return Math.max(1024, Math.floor((hardware?.ramGb ?? 4) * 1024 * 0.75));
  }, [hardware]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.enabled, engineEnabled);
  }, [engineEnabled]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.containers, containers);
  }, [containers]);

  useEffect(() => {
    if (resolvedActiveId) saveStored(STORAGE_KEYS.activeId, resolvedActiveId);
  }, [resolvedActiveId]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.logs, logs);
  }, [logs]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.cloudPc, cloudPcProfiles);
  }, [cloudPcProfiles]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.bundleMode, bundleMode);
  }, [bundleMode]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.bundleBox86, includeBox86Override);
  }, [includeBox86Override]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.bundleCacheIds, cachedComponentIds);
  }, [cachedComponentIds]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.bundleRollback, rollbackSnapshot);
  }, [rollbackSnapshot]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.manifestUrl, repositoryManifestUrl);
  }, [repositoryManifestUrl]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.translatorEngine, translatorEngine);
  }, [translatorEngine]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.skipValidInstalled, skipValidInstalled);
  }, [skipValidInstalled]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.allowDualTranslators, allowDualTranslators);
  }, [allowDualTranslators]);

  const baseBundleConfigured = useMemo(
    () => isBaseBundleConfigured(repositoryManifest),
    [repositoryManifest]
  );

  const adaptivePerformance = useMemo(
    () => buildAdaptivePerformanceProfile(hardware),
    [hardware]
  );

  const reloadRepositoryManifest = useCallback(
    async (overrideUrl?: string): Promise<{ ok: boolean; error: string | null }> => {
      const targetUrl = overrideUrl !== undefined ? overrideUrl : repositoryManifestUrl;
      setManifestLoading(true);
      setManifestError(null);
      try {
        const res = await loadComponentManifest(targetUrl);
        setManifestSourceUrl(res.sourceUrl);
        if (res.ok && res.manifest) {
          setRepositoryManifest(res.manifest);
          addLog(
            'info',
            'Repository',
            `Manifest dimuat (${res.manifest.components.length} komponen) dari ${res.sourceUrl}.`
          );
          return { ok: true, error: null };
        }
        setManifestError(res.error || 'Gagal memuat manifest repository.');
        addLog('warn', 'Repository', res.error || 'Gagal memuat manifest repository.');
        return { ok: false, error: res.error || 'Gagal memuat manifest repository.' };
      } finally {
        setManifestLoading(false);
      }
    },
    [repositoryManifestUrl, addLog]
  );

  useEffect(() => {
    void reloadRepositoryManifest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setRepositoryManifestUrl = useCallback((url: string) => {
    setRepositoryManifestUrlState(url.trim());
  }, []);

  // Keep bundleState metadata synced when hardware/mode/plan updates while idle or unsupported
  useEffect(() => {
    const nativeAttached = hasNativeBundleExecutor();
    setBundleState((prev) => {
      if (prev.phase !== 'idle' && prev.phase !== 'runtime-unavailable') return prev;
      return {
        ...prev,
        phase: nativeAttached ? 'idle' : 'runtime-unavailable',
        statusLabel: 'Belum Diunduh',
        mode: bundleMode,
        totalDownloadMb: bundlePlan.totalDownloadMb,
        nativeExecutorAttached: nativeAttached,
        message: nativeAttached
          ? 'Siap memulai download asli dan instalasi otomatis melalui Java Android Native Bridge.'
          : 'Fitur Windows Engine opsional hanya aktif di APK Android. Unduhan APK NEXORA tidak memerlukan Runtime Windows.',
      };
    });
  }, [bundleMode, bundlePlan.totalDownloadMb, hardware]);

  // Poll real native bundle progress only when the APK bridge actively executes an installation
  useEffect(() => {
    const activePhases: BundleInstallPhase[] = [
      'preparing-storage',
      'downloading',
      'verifying',
      'installing',
      'configuring-runtime',
      'running-diagnostics',
      'rolling-back',
    ];
    if (!activePhases.includes(bundleState.phase)) return;
    const bridge = getWinBridge();
    if (!bridge || typeof bridge.getBundleInstallState !== 'function') return;

    const timer = window.setInterval(() => {
      const snap = bridge.getBundleInstallState?.();
      if (!snap) return;
      const nextPhase = (snap.phase as BundleInstallPhase) || bundleState.phase;
      const nextStatusLabel: CanonicalEngineInstallStatus =
        (snap.statusLabel as CanonicalEngineInstallStatus) || mapPhaseToCanonicalStatus(nextPhase);
      const downloadedBytes =
        typeof snap.downloadedBytes === 'number' && Number.isFinite(snap.downloadedBytes)
          ? snap.downloadedBytes
          : undefined;
      const totalBytes =
        snap.totalBytes === null
          ? null
          : typeof snap.totalBytes === 'number' && Number.isFinite(snap.totalBytes)
          ? snap.totalBytes
          : undefined;

      setBundleState((prev) => ({
        ...prev,
        phase: nextPhase,
        statusLabel: nextStatusLabel,
        downloadPct:
          snap.downloadPct === null
            ? null
            : typeof snap.downloadPct === 'number' && Number.isFinite(snap.downloadPct)
            ? snap.downloadPct
            : prev.downloadPct,
        installPct:
          typeof snap.installPct === 'number' && Number.isFinite(snap.installPct)
            ? snap.installPct
            : prev.installPct,
        currentComponentId:
          (snap.currentComponentId as BundleComponentId | null) ?? prev.currentComponentId,
        currentComponentName: snap.currentComponentName ?? prev.currentComponentName,
        downloadSpeedBytesPerSec:
          snap.downloadSpeedBytesPerSec !== undefined
            ? snap.downloadSpeedBytesPerSec
            : prev.downloadSpeedBytesPerSec,
        etaSeconds: snap.etaSeconds !== undefined ? snap.etaSeconds : prev.etaSeconds,
        downloadedBytes: downloadedBytes !== undefined ? downloadedBytes : prev.downloadedBytes,
        totalBytes: totalBytes !== undefined ? totalBytes : prev.totalBytes,
        downloadedMb:
          typeof snap.downloadedMb === 'number'
            ? snap.downloadedMb
            : downloadedBytes !== undefined
            ? Math.round((downloadedBytes / (1024 * 1024)) * 10) / 10
            : prev.downloadedMb,
        supportsRange:
          typeof snap.supportsRange === 'boolean' ? snap.supportsRange : prev.supportsRange,
        message: snap.message || prev.message,
        errorDetail: snap.errorDetail !== undefined ? snap.errorDetail : prev.errorDetail,
        activeRepositoryUrl:
          snap.activeRepositoryUrl !== undefined
            ? snap.activeRepositoryUrl
            : prev.activeRepositoryUrl,
        diagnostics: Array.isArray(snap.diagnostics) ? snap.diagnostics : prev.diagnostics,
        steps: Array.isArray((snap as { steps?: UnifiedPipelineStep[] }).steps)
          ? (snap as { steps?: UnifiedPipelineStep[] }).steps
          : prev.steps,
        updatedAt: Date.now(),
      }));
      if (snap.componentStatuses) {
        const mapped: Partial<
          Record<
            BundleComponentId,
            {
              status: BundleComponentStatus;
              progressPct?: number;
              downloadedBytes?: number;
              totalBytes?: number | null;
              checksumVerified?: boolean;
              cached?: boolean;
              error?: string;
            }
          >
        > = {};
        for (const [key, val] of Object.entries(snap.componentStatuses)) {
          mapped[key as BundleComponentId] = {
            status: val.status as BundleComponentStatus,
            progressPct: val.progressPct,
            downloadedBytes: val.downloadedBytes,
            totalBytes: val.totalBytes,
            checksumVerified: val.checksumVerified,
            cached: val.cached,
            error: val.error,
          };
        }
        setComponentOverrides((prev) => ({ ...prev, ...mapped }));
      }
      if (
        nextPhase === 'ready' ||
        nextPhase === 'failed' ||
        nextPhase === 'rolled-back' ||
        nextPhase === 'cancelled' ||
        nextPhase === 'paused'
      ) {
        window.clearInterval(timer);
        if (nextPhase === 'ready') {
          void runHardwareProbe();
        }
      }
    }, 800);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundleState.phase]);

  const runHardwareProbe = useCallback(async () => {
    setIsProbing(true);
    try {
      const result = await probeDeviceHardware();
      setHardware(result);
      setContainers((prev) => prev.map((c) => clampContainerLimits(c, result)));
      const report = evaluateDeviceCompatibility(result);
      setLastCompatReport(report);
      const profile = classifyUniversalDevice(result);
      setCompatFailed(report.overallStatus === 'failed' || !profile.androidSupported || !profile.cpuCompatible);
      // Automatically clear stale notices/errors once runtime dependencies pass verification
      if (profile.meetsMinimumRequirements && profile.androidSupported && profile.cpuCompatible) {
        setSetupNotice(null);
        setEngineError((prev) =>
          prev &&
          (prev.includes('belum terpasang') ||
            prev.includes('belum lengkap') ||
            prev.includes('RUNTIME_MISSING') ||
            prev.includes('missing'))
            ? null
            : prev
        );
      }

      const ramText =
        result.ramGb != null
          ? result.availableRamGb != null
            ? `${result.availableRamGb}/${result.ramGb} GB RAM`
            : `~${result.ramGb} GB RAM`
          : 'RAM Not Available';
      addLog(
        result.environmentKind === 'android-native-runtime' ? 'info' : 'warn',
        'Probe',
        `[${result.environmentLabel}] ${result.hostOs} (${result.androidVersion}) · CPU: ${result.cpuArch} · ${ramText} · GPU: ${result.gpuRenderer}.`
      );
      return result;
    } finally {
      setIsProbing(false);
    }
  }, [addLog]);

  useEffect(() => {
    void runHardwareProbe();
  }, [runHardwareProbe]);

  // Honest Engine Status — NEVER claim engine-ready unless Android Native Runtime + Wine exist!
  const engineStatus: EngineStatus = useMemo(() => {
    if (isProbing && !hardware) return 'checking';
    if (!hardware) return 'checking';
    if (hardware.environmentKind === 'unsupported-environment') return 'unsupported-device';
    if (hardware.environmentKind === 'android-native-shell') return 'engine-not-installed';
    if (
      hardware.environmentKind === 'web-preview' ||
      hardware.environmentKind === 'browser-sandbox'
    ) {
      return 'runtime-required';
    }
    if (compatFailed) return 'compatibility-failed';
    if (!engineEnabled) return 'disabled';
    if (hardware.isNativeBridge && hardware.wineRuntimeAvailable) return 'engine-ready';
    return 'runtime-required';
  }, [engineEnabled, isProbing, hardware, compatFailed]);

  const isEngineActive = engineStatus === 'engine-ready' && engineEnabled;

  // Engine toggle cannot falsely activate when runtime is absent
  const setEngineEnabled = useCallback(
    (enabled: boolean): { ok: boolean; message: string } => {
      if (enabled && (!hardware || hardware.environmentKind !== 'android-native-runtime')) {
        const msg =
          hardware?.environmentKind === 'android-native-shell'
            ? 'Engine tidak dapat diaktifkan karena modul runtime Wine/Box64 belum terpasang di APK ini.'
            : hardware?.environmentKind === 'unsupported-environment'
            ? 'Engine tidak dapat diaktifkan pada perangkat yang tidak didukung.'
            : 'Engine tidak dapat diaktifkan di Web Preview / Browser Sandbox karena Android Native Runtime belum tersedia.';
        setEngineEnabledState(false);
        addLog('warn', 'Engine', msg);
        return { ok: false, message: msg };
      }
      setEngineEnabledState(enabled);
      const msg = enabled
        ? 'Windows Compatibility Engine diaktifkan pada Android Native Runtime.'
        : 'Windows Compatibility Engine dinonaktifkan.';
      addLog('info', 'Engine', msg);
      return { ok: true, message: msg };
    },
    [hardware, addLog]
  );

  const setActiveContainerId = useCallback((id: string) => {
    setActiveContainerIdState(id);
  }, []);

  const runCompatibilityCheck = useCallback(
    async (appFormat?: 'exe' | 'msi' | 'zip'): Promise<CompatibilityCheckReport> => {
      const hw = await runHardwareProbe();
      const report = evaluateDeviceCompatibility(hw, appFormat);
      setLastCompatReport(report);
      setCompatFailed(report.overallStatus === 'failed');
      addLog(report.ok ? 'info' : 'warn', 'Check', report.summary);
      return report;
    },
    [runHardwareProbe, addLog]
  );

  const verifyRuntime = useCallback(async () => {
    setIsVerifyingRuntime(true);
    try {
      const res = await verifyNativeRuntime();
      addLog(res.ok ? 'info' : 'warn', 'Runtime', res.message);
      if (!res.ok && hardware?.environmentKind === 'android-native-runtime') {
        setCompatFailed(true);
      } else if (res.ok) {
        setCompatFailed(false);
        await runHardwareProbe();
      }
      return res;
    } finally {
      setIsVerifyingRuntime(false);
    }
  }, [addLog, hardware?.environmentKind, runHardwareProbe]);

  const installRuntimePackage = useCallback(
    async (packageId: string) => {
      setIsInstallingRuntime(true);
      try {
        const res = await installNativeRuntimePackage(packageId);
        addLog(res.ok ? 'info' : 'warn', 'RuntimeMgr', res.message);
        if (res.ok) {
          await runHardwareProbe();
        }
        return res;
      } finally {
        setIsInstallingRuntime(false);
      }
    },
    [addLog, runHardwareProbe]
  );

  const requestStoragePermission = useCallback(async () => {
    const res = await requestNativeStoragePermission();
    addLog(res.ok ? 'info' : 'warn', 'Permission', res.message);
    await runHardwareProbe();
    return res;
  }, [addLog, runHardwareProbe]);

  const syncNativeLogs = useCallback(() => {
    const lines = fetchNativeRuntimeLogs();
    if (lines.length === 0) return 0;
    const now = Date.now();
    setLogs((prev) => {
      const appended: EngineLogEntry[] = lines.map((line, idx) => ({
        id: `${makeId('nlog')}-${idx}`,
        level: /error|fail|fatal/i.test(line)
          ? 'error'
          : /warn/i.test(line)
          ? 'warn'
          : 'info',
        source: 'Native',
        message: line,
        timestamp: now + idx,
      }));
      return [...prev, ...appended].slice(-MAX_LOGS);
    });
    return lines.length;
  }, []);

  /* ---------------- All-in-One Installer & Dependency Manager ---------------- */
  const setBundleMode = useCallback((mode: BundleInstallMode) => {
    setBundleModeState(mode);
  }, []);

  const setIncludeBox86Override = useCallback((include: boolean) => {
    setIncludeBox86OverrideState(include);
  }, []);

  const setTranslatorEngine = useCallback((engine: TranslatorEngineChoice) => {
    setTranslatorEngineState(engine);
    addLog('info', 'SmartDeps', `Translator engine dipilih: ${engine === 'fex-emu' ? 'FEX-Emu' : 'Box64'}.`);
  }, [addLog]);

  const setSkipValidInstalled = useCallback((skip: boolean) => {
    setSkipValidInstalledState(skip);
  }, []);

  const setAllowDualTranslators = useCallback((allow: boolean) => {
    setAllowDualTranslatorsState(allow);
  }, []);

  const repairRuntimePreserveData = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const bridge = getWinBridge();
    if (!bridge || typeof bridge.repairRuntimePreserveData !== 'function') {
      return {
        ok: false,
        message: 'Fitur Repair native memerlukan APK Android dengan Java Android Native Bridge. Data pengguna tidak diubah.',
      };
    }
    const res = await bridge.repairRuntimePreserveData();
    const msg = res?.ok
      ? res.message || 'Struktur prefix berhasil diperbaiki. Seluruh data pengguna tetap aman.'
      : res?.error || 'Repair gagal dijalankan.';
    addLog(res?.ok ? 'info' : 'error', 'Repair', msg);
    return { ok: Boolean(res?.ok), message: msg };
  }, [addLog]);

  const refreshInstallerDiagnostics = useCallback((): InstallerDiagnosticsSummary | null => {
    const bridge = getWinBridge();
    if (!bridge || typeof bridge.getInstallerDiagnostics !== 'function') return null;
    const summary = bridge.getInstallerDiagnostics();
    if (summary) {
      setInstallerDiagnostics(summary);
      if (summary.detailedTests && typeof summary.detailedTests === 'object') {
        setComponentTestResults((prev) => ({ ...prev, ...summary.detailedTests }));
      }
    }
    return summary;
  }, []);

  const runSingleComponentTest = useCallback(
    async (
      id: 'wine' | 'box64' | 'box86' | 'fex-emu' | 'integration'
    ): Promise<ComponentSelfTestResult> => {
      setTestingComponentId(id);
      const labelMap: Record<string, string> = {
        wine: 'Wine Runtime',
        box64: 'Box64 (ARM64)',
        box86: 'Box86 (ARM32)',
        'fex-emu': 'FEX-Emu (ARM64)',
        integration: 'Integrasi Wine + Box64',
      };
      try {
        const bridge = getWinBridge();
        if (bridge && typeof bridge.runComponentSelfTest === 'function') {
          const res = await bridge.runComponentSelfTest(id);
          const normalized: ComponentSelfTestResult = {
            ...res,
            componentId: id,
            label: res.label || labelMap[id] || id,
            passed: Boolean(res.passed),
          };
          setComponentTestResults((prev) => ({ ...prev, [id]: normalized }));
          addLog(
            normalized.passed ? 'info' : 'warn',
            'SelfTest',
            `[${normalized.label}] ${normalized.passed ? 'LULUS' : 'GAGAL'}: ${normalized.reason || normalized.output || '-'}`
          );
          refreshInstallerDiagnostics();
          return normalized;
        }
        const fallback: ComponentSelfTestResult = {
          componentId: id,
          label: labelMap[id] || id,
          passed: false,
          errorCategory: 'exec',
          reason:
            'Uji eksekusi biner hanya dapat dijalankan pada APK Android native (bukan Web Preview).',
        };
        setComponentTestResults((prev) => ({ ...prev, [id]: fallback }));
        return fallback;
      } finally {
        setTestingComponentId(null);
      }
    },
    [addLog, refreshInstallerDiagnostics]
  );

  const runPostInstallTests = useCallback(async (): Promise<PostInstallReport> => {
    const hw = await runHardwareProbe();
    const report = await executePostInstallDiagnostics(hw, autoConfig.includeBox64);
    setPostInstallReport(report);
    refreshInstallerDiagnostics();
    addLog(
      report.overallReady ? 'info' : 'warn',
      'Diagnostics',
      `[${report.verdictLabel}] ${report.summary}`
    );
    return report;
  }, [runHardwareProbe, autoConfig.includeBox64, addLog, refreshInstallerDiagnostics]);

  const startCompleteInstall = useCallback(
    async (consentGranted: boolean): Promise<{ ok: boolean; message: string }> => {
      if (!consentGranted) {
        return {
          ok: false,
          message: 'Persetujuan pengguna diperlukan sebelum mengunduh atau memasang paket runtime.',
        };
      }

      const bridge = getWinBridge();

      // Step 0: Enforce APK Android detection — never simulate native installation in Web Preview!
      if (!hasNativeBundleExecutor() || !bridge?.startBundleInstall) {
        const msg =
          'Fitur Windows Engine opsional hanya aktif di APK Android. Gunakan halaman Download APK untuk mengunduh APK NEXORA secara langsung.';
        setBundleState((prev) => ({
          ...prev,
          phase: 'runtime-unavailable',
          statusLabel: 'Gagal',
          downloadPct: 0,
          installPct: 0,
          downloadedBytes: 0,
          totalBytes: null,
          downloadedMb: 0,
          downloadSpeedBytesPerSec: null,
          etaSeconds: null,
          nativeExecutorAttached: false,
          currentComponentId: null,
          currentComponentName: null,
          errorDetail: msg,
          message: msg,
          updatedAt: Date.now(),
        }));
        addLog('warn', 'BundleInstaller', msg);
        return { ok: false, message: msg };
      }

      // Step 1: Check internet connection (for online mode)
      if (bundleMode === 'online') {
        const online =
          typeof bridge.hasInternetConnection === 'function'
            ? bridge.hasInternetConnection()
            : typeof navigator !== 'undefined'
            ? navigator.onLine
            : true;
        if (!online) {
          const msg = 'Tidak ada koneksi internet aktif. Periksa Wi-Fi atau data seluler sebelum mengunduh.';
          setBundleState((prev) => ({
            ...prev,
            phase: 'failed',
            statusLabel: 'Gagal',
            errorDetail: msg,
            message: msg,
            updatedAt: Date.now(),
          }));
          addLog('error', 'BundleInstaller', msg);
          return { ok: false, message: msg };
        }
      }

      // Step 2 & 3: Check storage & device compatibility
      setBundleState((prev) => ({
        ...prev,
        phase: 'checking-compatibility',
        statusLabel: 'Sedang Mengunduh',
        downloadPct: 0,
        installPct: 0,
        downloadedBytes: 0,
        totalBytes: null,
        downloadedMb: 0,
        downloadSpeedBytesPerSec: null,
        etaSeconds: null,
        errorDetail: null,
        diagnostics: [],
        message: 'Memeriksa koneksi, ruang penyimpanan, dan kompatibilitas perangkat...',
        startedAt: Date.now(),
        updatedAt: Date.now(),
      }));

      const hw = await runHardwareProbe();
      const compat = evaluateDeviceCompatibility(hw);
      setLastCompatReport(compat);

      if (hw.storageFreeGb != null && hw.storageFreeGb < 0.5) {
        const msg = `Ruang penyimpanan tidak cukup (${hw.storageFreeGb} GB bebas). Minimal 500 MB diperlukan untuk mulai mengunduh komponen.`;
        setBundleState((prev) => ({
          ...prev,
          phase: 'failed',
          statusLabel: 'Gagal',
          errorDetail: msg,
          message: msg,
          updatedAt: Date.now(),
        }));
        addLog('error', 'BundleInstaller', msg);
        return { ok: false, message: msg };
      }

      if (hw.environmentKind === 'unsupported-environment') {
        const msg = `Perangkat tidak didukung: ${hw.environmentReason}`;
        setBundleState((prev) => ({
          ...prev,
          phase: 'runtime-unavailable',
          statusLabel: 'Gagal',
          errorDetail: msg,
          message: msg,
          updatedAt: Date.now(),
        }));
        addLog('error', 'BundleInstaller', msg);
        return { ok: false, message: msg };
      }

      // Step 4: Fetch & validate component repository manifest
      setBundleState((prev) => ({
        ...prev,
        phase: 'configuring-device',
        statusLabel: 'Konfigurasi',
        message: 'Mengambil manifest repository komponen dan memilih paket kompatibel...',
        updatedAt: Date.now(),
      }));

      const customUrl = repositoryManifestUrl.trim();
      if (customUrl && !isValidHttpsUrl(customUrl)) {
        const msg = 'URL manifest kustom ditolak: wajib menggunakan protokol HTTPS.';
        setBundleState((prev) => ({
          ...prev,
          phase: 'failed',
          statusLabel: 'Gagal',
          errorDetail: msg,
          activeRepositoryUrl: customUrl,
          message: msg,
          updatedAt: Date.now(),
        }));
        addLog('error', 'BundleInstaller', msg);
        return { ok: false, message: msg };
      }

      const manifestRes = await loadComponentManifest(customUrl || null);
      if (manifestRes.ok && manifestRes.manifest) {
        setRepositoryManifest(manifestRes.manifest);
        setManifestSourceUrl(manifestRes.sourceUrl);
        setManifestError(null);
      } else if (customUrl) {
        const msg = manifestRes.error || 'Gagal mengambil manifest dari URL HTTPS yang ditentukan.';
        setManifestError(msg);
        setBundleState((prev) => ({
          ...prev,
          phase: 'failed',
          statusLabel: 'Gagal',
          errorDetail: msg,
          activeRepositoryUrl: customUrl,
          message: msg,
          updatedAt: Date.now(),
        }));
        addLog('error', 'BundleInstaller', msg);
        return { ok: false, message: msg };
      }

      const activeManifest = manifestRes.manifest ?? repositoryManifest;
      const plan = buildBundlePlan(
        hw,
        bundleMode,
        includeBox86Override,
        cachedComponentIds,
        corruptedComponentIds,
        activeManifest
      );

      if (bundleMode === 'offline' && !offlinePackageInfo?.valid) {
        const msg =
          'Mode Offline dipilih tetapi belum ada paket/manifest offline valid yang diimpor. Impor file paket (.zip/.artdesk-pkg) atau beralih ke Online Complete Installer.';
        setBundleState((prev) => ({
          ...prev,
          phase: 'failed',
          statusLabel: 'Gagal',
          errorDetail: msg,
          message: msg,
          updatedAt: Date.now(),
        }));
        addLog('warn', 'BundleInstaller', msg);
        return { ok: false, message: msg };
      }

      // Steps 5–9: Hand off to Java Android Native WorkManager Download & Installer
      const snapshot: RollbackSnapshot = {
        id: makeId('rb'),
        createdAt: Date.now(),
        previousEngineEnabled: engineEnabled,
        previousComponentIds: plan.components
          .filter((c) => c.status === 'installed')
          .map((c) => c.id),
        note: 'Snapshot otomatis sebelum instalasi All-in-One.',
      };
      setRollbackSnapshot(snapshot);

      const targetIds = plan.components
        .filter((c) => c.decision !== 'skipped' && c.status !== 'installed')
        .map((c) => c.id);

      setBundleState((prev) => ({
        ...prev,
        phase: 'preparing-storage',
        statusLabel: 'Konfigurasi',
        nativeExecutorAttached: true,
        activeRepositoryUrl: customUrl || manifestRes.sourceUrl || DEFAULT_MANIFEST_PATH,
        totalDownloadMb: plan.totalDownloadMb,
        message: 'Menyiapkan direktori penyimpanan privat Android dan memulai WorkManager download asli...',
        updatedAt: Date.now(),
      }));

      try {
        const res = await bridge.startBundleInstall({
          mode: bundleMode,
          componentIds: targetIds,
          manifestUrl: customUrl || null,
          includeBox86: includeBox86Override,
          translatorEngine,
          skipValidInstalled,
          allowDualTranslators,
          offlinePackagePath: offlinePackageInfo?.name,
          storageDir: autoConfig.storageDir,
          cacheDir: autoConfig.cacheDir,
          consentGranted: true,
        } as Parameters<typeof bridge.startBundleInstall>[0]);
        if (!res?.ok) {
          const errMsg = res?.error || 'Installer native gagal memulai unduhan.';
          setBundleState((prev) => ({
            ...prev,
            phase: 'failed',
            statusLabel: 'Gagal',
            errorDetail: errMsg,
            message: errMsg,
            updatedAt: Date.now(),
          }));
          addLog('error', 'BundleInstaller', errMsg);
          return { ok: false, message: errMsg };
        }
        setBundleState((prev) => ({
          ...prev,
          phase: bundleMode === 'offline' ? 'installing' : 'downloading',
          statusLabel: bundleMode === 'offline' ? 'Sedang Menginstal' : 'Sedang Mengunduh',
          message:
            bundleMode === 'offline'
              ? 'Memverifikasi & mengekstrak paket offline melalui Java Android Native Installer...'
              : 'Mengunduh komponen asli melalui WorkManager (mendukung HTTP Range resume)...',
          updatedAt: Date.now(),
        }));
        addLog('info', 'BundleInstaller', `All-in-One (${bundleMode}) dimulai untuk ${targetIds.length} komponen.`);
        return { ok: true, message: 'Download & instalasi asli dimulai melalui Java Android Native Bridge.' };
      } catch (err) {
        const errMsg = `Error dari Android Native Installer: ${(err as Error).message}`;
        setBundleState((prev) => ({
          ...prev,
          phase: 'failed',
          statusLabel: 'Gagal',
          errorDetail: errMsg,
          message: errMsg,
          updatedAt: Date.now(),
        }));
        addLog('error', 'BundleInstaller', errMsg);
        return { ok: false, message: errMsg };
      }
    },
    [
      runHardwareProbe,
      bundleMode,
      includeBox86Override,
      translatorEngine,
      skipValidInstalled,
      allowDualTranslators,
      cachedComponentIds,
      corruptedComponentIds,
      repositoryManifest,
      repositoryManifestUrl,
      offlinePackageInfo,
      engineEnabled,
      autoConfig,
      addLog,
    ]
  );

  const pauseCompleteInstall = useCallback(async () => {
    const bridge = getWinBridge();
    if (!bridge || typeof bridge.pauseBundleInstall !== 'function') {
      return { ok: false, message: 'Tidak ada proses unduhan native yang aktif untuk dijeda.' };
    }
    const res = await bridge.pauseBundleInstall();
    if (res?.ok) {
      setBundleState((prev) => ({
        ...prev,
        phase: 'paused',
        statusLabel: 'Belum Diunduh',
        downloadSpeedBytesPerSec: 0,
        message: 'Download dijeda oleh pengguna. Progress tersimpan untuk dilanjutkan (HTTP Range).',
        updatedAt: Date.now(),
      }));
      addLog('info', 'BundleInstaller', 'Download Windows Engine dijeda.');
      return { ok: true, message: 'Download dijeda.' };
    }
    return { ok: false, message: res?.error || 'Gagal menjeda download.' };
  }, [addLog]);

  const resumeCompleteInstall = useCallback(async () => {
    const bridge = getWinBridge();
    if (!bridge || typeof bridge.resumeBundleInstall !== 'function') {
      return { ok: false, message: 'Tidak ada proses unduhan native yang dapat dilanjutkan.' };
    }
    const res = await bridge.resumeBundleInstall();
    if (res?.ok) {
      setBundleState((prev) => ({
        ...prev,
        phase: bundleMode === 'offline' ? 'installing' : 'downloading',
        statusLabel: bundleMode === 'offline' ? 'Sedang Menginstal' : 'Sedang Mengunduh',
        message: 'Melanjutkan download dari byte terakhir yang tersimpan...',
        updatedAt: Date.now(),
      }));
      addLog('info', 'BundleInstaller', 'Download Windows Engine dilanjutkan.');
      return { ok: true, message: 'Download dilanjutkan.' };
    }
    return { ok: false, message: res?.error || 'Gagal melanjutkan download.' };
  }, [addLog, bundleMode]);

  const retryCompleteInstall = useCallback(async () => {
    const bridge = getWinBridge();
    if (bridge && typeof bridge.retryBundleInstall === 'function') {
      const res = await bridge.retryBundleInstall();
      if (res?.ok) {
        setBundleState((prev) => ({
          ...prev,
          phase: 'downloading',
          statusLabel: 'Sedang Mengunduh',
          errorDetail: null,
          message: 'Mencoba ulang download & verifikasi komponen melalui WorkManager...',
          updatedAt: Date.now(),
        }));
        addLog('info', 'BundleInstaller', 'Download Windows Engine dicoba ulang.');
        return { ok: true, message: 'Download dicoba ulang.' };
      }
      return { ok: false, message: res?.error || 'Gagal mencoba ulang download.' };
    }
    return resumeCompleteInstall();
  }, [addLog, resumeCompleteInstall]);

  const cancelCompleteInstall = useCallback(async () => {
    const bridge = getWinBridge();
    if (bridge && typeof bridge.cancelBundleInstall === 'function') {
      await bridge.cancelBundleInstall();
    }
    setBundleState((prev) => ({
      ...prev,
      phase: 'cancelled',
      statusLabel: 'Gagal',
      downloadSpeedBytesPerSec: null,
      etaSeconds: null,
      message: 'Download dibatalkan. Data pengguna tidak dihapus.',
      updatedAt: Date.now(),
    }));
    addLog('warn', 'BundleInstaller', 'Download dibatalkan oleh pengguna.');
    return { ok: true, message: 'Download dibatalkan.' };
  }, [addLog]);

  const rollbackCompleteInstall = useCallback(async () => {
    if (!rollbackSnapshot) {
      return { ok: false, message: 'Tidak ada snapshot rollback yang tersedia.' };
    }
    const bridge = getWinBridge();
    if (!bridge || typeof bridge.rollbackBundleInstall !== 'function') {
      return {
        ok: false,
        message: 'Rollback native membutuhkan APK Android native dengan rollbackBundleInstall().',
      };
    }
    setBundleState((prev) => ({
      ...prev,
      phase: 'rolling-back',
      statusLabel: 'Sedang Menginstal',
      message: 'Mengembalikan sistem ke snapshot sebelum instalasi (data pengguna aman)...',
      updatedAt: Date.now(),
    }));
    const res = await bridge.rollbackBundleInstall(rollbackSnapshot.id);
    if (res?.ok) {
      setEngineEnabledState(rollbackSnapshot.previousEngineEnabled);
      setComponentOverrides({});
      setBundleState((prev) => ({
        ...prev,
        phase: 'rolled-back',
        statusLabel: 'Gagal',
        downloadPct: 0,
        installPct: 0,
        downloadedBytes: 0,
        message: 'Rollback selesai. Data pengguna tetap utuh.',
        updatedAt: Date.now(),
      }));
      await runHardwareProbe();
      addLog('info', 'BundleInstaller', `Rollback snapshot ${rollbackSnapshot.id} berhasil.`);
      return { ok: true, message: 'Rollback berhasil. Data pengguna tetap aman.' };
    }
    return { ok: false, message: res?.error || 'Rollback gagal dijalankan.' };
  }, [rollbackSnapshot, runHardwareProbe, addLog]);

  const repairComponent = useCallback(
    async (id: BundleComponentId) => {
      const bridge = getWinBridge();
      if (!bridge || typeof bridge.repairRuntimePackage !== 'function') {
        const msg =
          'Perbaikan paket otomatis membutuhkan APK ArtDesk / NEXORA dengan window.ArtDeskWinEngineNative.';
        addLog('warn', 'DepManager', msg);
        return { ok: false, message: msg };
      }
      const res = await bridge.repairRuntimePackage(id);
      if (res?.ok) {
        setCorruptedComponentIds((prev) => prev.filter((x) => x !== id));
        setComponentOverrides((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        await runHardwareProbe();
        addLog('info', 'DepManager', `Komponen "${id}" berhasil diperbaiki.`);
        return { ok: true, message: `Komponen "${id}" berhasil diperbaiki.` };
      }
      return { ok: false, message: res?.error || `Gagal memperbaiki komponen "${id}".` };
    },
    [addLog, runHardwareProbe]
  );

  const clearBundleCache = useCallback(async () => {
    const bridge = getWinBridge();
    if (bridge && typeof bridge.clearPackageCache === 'function') {
      const res = await bridge.clearPackageCache();
      if (!res?.ok) {
        return { ok: false, message: res?.error || 'Gagal membersihkan cache paket native.' };
      }
    }
    setCachedComponentIds([]);
    addLog('info', 'DepManager', 'Cache paket dibersihkan. Data container & installer pengguna tidak dihapus.');
    return { ok: true, message: 'Cache paket dibersihkan. Data pengguna tetap aman.' };
  }, [addLog]);

  const importOfflineBundleFile = useCallback(
    async (file: File) => {
      const result = await validateOfflineBundleFile(file);
      setOfflinePackageInfo({
        name: file.name,
        sizeBytes: file.size,
        sha256: result.sha256,
        kind: result.kind,
        valid: result.ok,
        note: result.message,
      });
      if (result.ok) {
        setBundleModeState('offline');
        if (result.manifest) {
          const ids = result.manifest.packages
            .filter((p) => p.decision !== 'skipped')
            .map((p) => p.id);
          setCachedComponentIds(ids);
        }
        addLog('info', 'OfflinePkg', `${file.name}: ${result.message}`);
      } else {
        addLog('warn', 'OfflinePkg', `${file.name}: ${result.message}`);
      }
      return { ok: result.ok, message: result.message };
    },
    [addLog]
  );

  const exportOfflineBundleManifest = useCallback(() => {
    const manifest = buildOfflineManifest(hardware, bundlePlan, includeBox86Override);
    downloadOfflineManifestFile(manifest);
    addLog(
      'info',
      'OfflinePkg',
      `Manifest offline (${manifest.deviceConfig.profileId}, ${manifest.totalDownloadMb} MB) diekspor.`
    );
  }, [hardware, bundlePlan, includeBox86Override, addLog]);

  const createContainer = useCallback(
    (name: string, windowsVersion: WindowsProfileVersion = 'win10') => {
      const created = buildDefaultContainer(name, windowsVersion, hardware);
      setContainers((prev) => [...prev, created]);
      setActiveContainerIdState(created.id);
      addLog('info', 'Container', `Created container "${created.name}" (${windowsVersion.toUpperCase()} profile).`);
      return created;
    },
    [hardware, addLog]
  );

  const renameContainer = useCallback(
    (id: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setContainers((prev) =>
        prev.map((c) => (c.id === id ? { ...c, name: clean, updatedAt: Date.now() } : c))
      );
      addLog('info', 'Container', `Renamed container ${id} to "${clean}".`);
    },
    [addLog]
  );

  const duplicateOrClone = useCallback(
    (id: string, suffix: string): WinContainer | null => {
      const source = containers.find((c) => c.id === id);
      if (!source) return null;
      const now = Date.now();
      const copy: WinContainer = {
        ...source,
        id: makeId('ctr'),
        name: `${source.name} (${suffix})`,
        createdAt: now,
        updatedAt: now,
        status: 'stopped',
        driveMappings: source.driveMappings.map((d) => ({ ...d, id: makeId('drv') })),
        registry: source.registry.map((r) => ({ ...r, id: makeId('reg') })),
        envVars: source.envVars.map((e) => ({ ...e, id: makeId('env') })),
        dllOverrides: source.dllOverrides.map((d) => ({ ...d, id: makeId('dll') })),
        virtualFiles: source.virtualFiles.map((f) => ({ ...f, id: makeId('vf') })),
      };
      setContainers((prev) => [...prev, copy]);
      setActiveContainerIdState(copy.id);
      addLog('info', 'Container', `${suffix}d "${source.name}" as "${copy.name}".`);
      return copy;
    },
    [containers, addLog]
  );

  const duplicateContainer = useCallback((id: string) => duplicateOrClone(id, 'Copy'), [duplicateOrClone]);
  const cloneContainer = useCallback((id: string) => duplicateOrClone(id, 'Clone'), [duplicateOrClone]);

  const deleteContainer = useCallback(
    (id: string) => {
      if (containers.length <= 1) {
        addLog('warn', 'Container', 'At least one container prefix must remain.');
        return false;
      }
      const target = containers.find((c) => c.id === id);
      setContainers((prev) => prev.filter((c) => c.id !== id));
      if (activeContainerId === id) {
        const remaining = containers.find((c) => c.id !== id);
        if (remaining) setActiveContainerIdState(remaining.id);
      }
      if (target) addLog('info', 'Container', `Deleted container "${target.name}".`);
      return true;
    },
    [containers, activeContainerId, addLog]
  );

  const updateContainer = useCallback(
    (id: string, patch: Partial<WinContainer>) => {
      setContainers((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          const nextRenderer =
            patch.renderer && isRendererSupported(patch.renderer, hardware)
              ? patch.renderer
              : c.renderer;
          const merged: WinContainer = {
            ...c,
            ...patch,
            renderer: nextRenderer,
            updatedAt: Date.now(),
          };
          return clampContainerLimits(merged, hardware);
        })
      );
    },
    [hardware]
  );

  const applyPerformanceProfile = useCallback(
    (id: string, profile: PerformanceProfile) => {
      const maxCores = Math.max(1, hardware?.cpuCores ?? 4);
      const maxRam = Math.max(1024, Math.floor((hardware?.ramGb ?? 4) * 1024 * 0.75));
      let preset: Partial<WinContainer>;
      switch (profile) {
        case 'performance':
          preset = {
            performanceProfile: 'performance',
            cpuCores: maxCores,
            ramLimitMb: maxRam,
            graphicsQuality: 'high',
            fpsLimit: 120,
            vsync: false,
            resolution: '1920x1080',
          };
          break;
        case 'battery-saver':
          preset = {
            performanceProfile: 'battery-saver',
            cpuCores: Math.max(1, Math.floor(maxCores / 2)),
            ramLimitMb: Math.max(1024, Math.floor(maxRam * 0.5)),
            graphicsQuality: 'low',
            fpsLimit: 30,
            vsync: true,
            resolution: '1024x576',
          };
          break;
        case 'low-end':
          preset = {
            performanceProfile: 'low-end',
            cpuCores: Math.max(1, Math.min(2, maxCores)),
            ramLimitMb: Math.max(512, Math.min(2048, maxRam)),
            graphicsQuality: 'low',
            fpsLimit: 30,
            vsync: true,
            resolution: '800x600',
          };
          break;
        case 'balanced':
        default:
          preset = {
            performanceProfile: 'balanced',
            cpuCores: Math.max(1, Math.ceil(maxCores * 0.5)),
            ramLimitMb: Math.max(1024, Math.floor(maxRam * 0.65)),
            graphicsQuality: 'medium',
            fpsLimit: 60,
            vsync: true,
            resolution: '1280x720',
          };
          break;
      }
      updateContainer(id, preset);
      addLog('info', 'Performance', `Applied "${profile}" profile to container.`);
    },
    [hardware, updateContainer, addLog]
  );

  const exportContainerBackup = useCallback(
    (id: string) => {
      const target = containers.find((c) => c.id === id);
      if (!target) return;
      const payload = JSON.stringify(
        { schema: 'artdesk-win-container-v1', exportedAt: Date.now(), container: target },
        null,
        2
      );
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = target.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      a.download = `artdesk-container-${safeName || 'backup'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      addLog('info', 'Backup', `Exported backup JSON for "${target.name}".`);
    },
    [containers, addLog]
  );

  const importContainerBackup = useCallback(
    async (file: File): Promise<{ ok: boolean; message: string }> => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as { schema?: string; container?: Partial<WinContainer> };
        const raw = parsed?.container;
        if (!raw || typeof raw.name !== 'string' || !raw.windowsVersion) {
          return { ok: false, message: 'Invalid container backup JSON structure.' };
        }
        const now = Date.now();
        const base = buildDefaultContainer(`${raw.name} (Restored)`, raw.windowsVersion, hardware);
        const restored: WinContainer = clampContainerLimits(
          {
            ...base,
            ...raw,
            id: makeId('ctr'),
            name: `${raw.name} (Restored)`,
            createdAt: now,
            updatedAt: now,
            status: 'stopped',
            renderer:
              raw.renderer && isRendererSupported(raw.renderer, hardware)
                ? raw.renderer
                : base.renderer,
            driveMappings: Array.isArray(raw.driveMappings) ? raw.driveMappings : base.driveMappings,
            registry: Array.isArray(raw.registry) ? raw.registry : base.registry,
            envVars: Array.isArray(raw.envVars) ? raw.envVars : base.envVars,
            dllOverrides: Array.isArray(raw.dllOverrides) ? raw.dllOverrides : base.dllOverrides,
            virtualFiles: Array.isArray(raw.virtualFiles) ? raw.virtualFiles : [],
          },
          hardware
        );
        setContainers((prev) => [...prev, restored]);
        setActiveContainerIdState(restored.id);
        addLog('info', 'Backup', `Restored container backup "${restored.name}".`);
        return { ok: true, message: `Restored "${restored.name}".` };
      } catch {
        addLog('error', 'Backup', 'Failed to parse container backup file.');
        return { ok: false, message: 'Could not read or parse the backup JSON file.' };
      }
    },
    [hardware, addLog]
  );

  const addVirtualFileToContainer = useCallback(
    (containerId: string, entry: VirtualFileEntry) => {
      setContainers((prev) =>
        prev.map((c) => {
          if (c.id !== containerId) return c;
          const exists = c.virtualFiles.some(
            (f) => f.path.toLowerCase() === entry.path.toLowerCase()
          );
          const nextFiles = exists
            ? c.virtualFiles.map((f) =>
                f.path.toLowerCase() === entry.path.toLowerCase() ? entry : f
              )
            : [entry, ...c.virtualFiles];
          return { ...c, virtualFiles: nextFiles, updatedAt: Date.now() };
        })
      );
      addLog('info', 'Prefix', `Added "${entry.name}" to ${entry.path}.`);
    },
    [addLog]
  );

  const removeVirtualFile = useCallback((containerId: string, fileId: string) => {
    setContainers((prev) =>
      prev.map((c) =>
        c.id === containerId
          ? {
              ...c,
              virtualFiles: c.virtualFiles.filter((f) => f.id !== fileId),
              updatedAt: Date.now(),
            }
          : c
      )
    );
  }, []);

  const requestExeLaunch = useCallback((containerId: string, file: VirtualFileEntry) => {
    setPendingLaunch({ containerId, file });
  }, []);

  const cancelExeLaunch = useCallback(() => {
    setPendingLaunch(null);
  }, []);

  const confirmExeLaunch = useCallback(() => {
    if (!pendingLaunch) {
      return { launched: false, reason: 'Tidak ada executable yang dipilih.' };
    }
    const { containerId, file } = pendingLaunch;
    setPendingLaunch(null);
    if (!isEngineActive) {
      const reason =
        hardware?.environmentReason ||
        'Windows Compatibility Engine belum aktif atau runtime belum tersedia.';
      addLog('warn', 'Runner', reason);
      return { launched: false, reason };
    }
    const result = attemptNativeExeLaunch(containerId, file.path);
    if (result.launched) {
      updateContainer(containerId, { status: 'running' });
      addLog('info', 'Runner', `Launched "${file.name}" (${file.path}).`);
    } else {
      addLog('warn', 'Runner', `Blocked launch of "${file.name}": ${result.reason}`);
    }
    return result;
  }, [pendingLaunch, isEngineActive, hardware, updateContainer, addLog]);

  const stopContainer = useCallback(
    (containerId: string) => {
      const bridge =
        typeof window !== 'undefined'
          ? (window as unknown as { ArtDeskWinEngine?: { stopWindowsExecutable?: (id: string) => void } })
              .ArtDeskWinEngine
          : undefined;
      bridge?.stopWindowsExecutable?.(containerId);
      updateContainer(containerId, { status: 'stopped' });
      addLog('info', 'Runner', `Stopped container ${containerId}.`);
    },
    [updateContainer, addLog]
  );

  const restartContainer = useCallback(
    (containerId: string) => {
      const bridge =
        typeof window !== 'undefined'
          ? (window as unknown as { ArtDeskWinEngine?: { stopWindowsExecutable?: (id: string) => void } })
              .ArtDeskWinEngine
          : undefined;
      bridge?.stopWindowsExecutable?.(containerId);
      updateContainer(containerId, { status: isEngineActive ? 'ready' : 'stopped' });
      addLog('info', 'Runner', `Reset container ${containerId}.`);
    },
    [updateContainer, isEngineActive, addLog]
  );

  const clearLogs = useCallback(() => {
    setLogs([
      {
        id: makeId('log'),
        level: 'info',
        source: 'Engine',
        message: 'Logs cleared.',
        timestamp: Date.now(),
      },
    ]);
  }, []);

  const addCloudPcProfile = useCallback(
    (profile: CloudPcProfile) => {
      setCloudPcProfiles((prev) => [...prev, profile]);
      addLog('info', 'Remote', `Saved remote Windows host profile "${profile.label}" (${profile.protocol}).`);
    },
    [addLog]
  );

  const removeCloudPcProfile = useCallback((index: number) => {
    setCloudPcProfiles((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const universalProfile = useMemo(() => classifyUniversalDevice(hardware), [hardware]);

  const setAdaptiveMode = useCallback(
    (mode: AdaptiveEngineMode, isAuto = false) => {
      setAdaptiveModeState(mode);
      setAdaptiveModeAutoState(isAuto);
      saveStored(STORAGE_KEYS.adaptiveMode, mode);
      saveStored(STORAGE_KEYS.adaptiveModeAuto, isAuto);
      const isLow = mode === 'low';
      setLowResourceModeState(isLow);
      saveStored(STORAGE_KEYS.lowResourceMode, isLow);
      const cfg = buildConfigForMode(mode, hardware);
      if (resolvedActiveId) {
        setContainers((prev) =>
          prev.map((c) =>
            c.id === resolvedActiveId
              ? {
                  ...c,
                  renderer: cfg.renderer,
                  resolution: cfg.resolution,
                  fpsLimit: cfg.fpsLimit,
                  ramLimitMb: cfg.ramLimitMb,
                  cpuCores: cfg.cpuCores,
                  graphicsQuality: cfg.graphicsQuality,
                  performanceProfile:
                    mode === 'low'
                      ? 'low-end'
                      : mode === 'balanced'
                      ? 'balanced'
                      : 'performance',
                  updatedAt: Date.now(),
                }
              : c
          )
        );
      }
      addLog(
        'info',
        'Adaptive',
        `Mode diatur ke ${mode.toUpperCase()} (${isAuto ? 'Otomatis' : 'Manual'}) · RAM ${cfg.ramLimitMb} MB · ${cfg.cpuCores} core · ${cfg.resolution} @ ${cfg.fpsLimit} FPS.`
      );
    },
    [hardware, resolvedActiveId, addLog]
  );

  const setLowResourceMode = useCallback(
    (enabled: boolean) => {
      setAdaptiveMode(enabled ? 'low' : universalProfile.recommendedMode === 'low' ? 'balanced' : universalProfile.recommendedMode, false);
    },
    [setAdaptiveMode, universalProfile.recommendedMode]
  );

  // Sync live native engine process snapshot + auto-apply recommended adaptive mode (zero idle polling)
  useEffect(() => {
    const syncStatus = () => {
      const bridge = getWinBridge();
      if (!bridge) return;
      try {
        if (typeof bridge.getEngineVersion === 'function') {
          const v = bridge.getEngineVersion();
          if (v) setEngineVersion(v);
        }
        if (typeof bridge.getEngineProcessStatus === 'function') {
          const snap = bridge.getEngineProcessStatus();
          if (snap) {
            setEngineProcessState(snap.running ? 'running' : 'stopped');
            setEnginePid(snap.running ? snap.pid ?? null : null);
            setEngineStartedAt(snap.running ? snap.startedAt ?? null : null);
            if (snap.version) setEngineVersion(snap.version);
          }
        }
      } catch {
        // ignore bridge read errors
      }
    };
    syncStatus();
    if (hardware && adaptiveModeAuto && adaptiveMode !== universalProfile.recommendedMode) {
      setAdaptiveModeState(universalProfile.recommendedMode);
      setLowResourceModeState(universalProfile.recommendedMode === 'low');
    }
  }, [hardware, adaptiveModeAuto, adaptiveMode, universalProfile.recommendedMode]);

  const startEngine = useCallback(async (launchOpts?: {
    mode?: 'winlator' | 'native';
    renderer?: GraphicsRenderer;
    box64Preset?: 'compatibility' | 'intermediate' | 'performance';
    exePath?: string;
  }): Promise<{
    ok: boolean;
    action?: EngineStartAction;
    message: string;
  }> => {
    if (isStartingEngine) {
      return { ok: false, action: 'failed', message: 'Engine sedang dalam proses startup.' };
    }
    setIsStartingEngine(true);
    setEngineError(null);
    setSetupNotice(null);
    setEngineProcessState('starting');
    addLog('info', 'Engine', 'Memulai pemeriksaan dependency & pra-startup Windows Engine...');

    try {
      const hw = await runHardwareProbe();
      const profile = classifyUniversalDevice(hw);
      const compat = evaluateDeviceCompatibility(hw);
      setLastCompatReport(compat);

      const bridge = getWinBridge();
      const hasBundledRuntime = Boolean(
        bridge &&
          hw.wineRuntimeAvailable &&
          (hw.box64Available || hw.fexAvailable || hw.box86Available || !hw.translationRequired)
      );
      const decision = hasBundledRuntime
        ? {
            proceedToNativeStart: true,
            triggerAutoSetup: false,
            severity: 'ready' as const,
            action: 'started' as EngineStartAction,
            message: 'Runtime native terdeteksi. Membuka Windows Engine (Winlator)...',
          }
        : decideStartEngineOutcome({
            profile,
            hasNativeBridge: Boolean(bridge),
            canAutoInstallFromRepo: Boolean(hasNativeBundleExecutor() && baseBundleConfigured),
          });

      if (decision.action === 'unsupported') {
        setCompatFailed(true);
        setEngineProcessState('error');
        setEngineError(decision.message);
        setEngineEnabledState(false);
        addLog('error', 'Engine', decision.message);
        return { ok: false, action: 'unsupported', message: decision.message };
      }

      if (!decision.proceedToNativeStart) {
        // Missing dependencies -> amber Setup state, NEVER a permanent red runtime error!
        setEngineProcessState('stopped');
        setEngineError(null);
        setEngineEnabledState(false);
        if (decision.triggerAutoSetup) {
          setSetupNotice(decision.message);
          addLog('info', 'AutoSetup', decision.message);
          const installRes = await startCompleteInstall(true);
          if (!installRes.ok) {
            setSetupNotice(null);
            setEngineProcessState('error');
            setEngineError(installRes.message);
            addLog('error', 'AutoSetup', installRes.message);
            return { ok: false, action: 'failed', message: installRes.message };
          }
          setSetupNotice(installRes.message);
          return { ok: false, action: 'setup-started', message: installRes.message };
        }
        setSetupNotice(decision.message);
        addLog('warn', 'Engine', decision.message);
        return { ok: false, action: 'setup-required', message: decision.message };
      }

      const activeMode = adaptiveModeAuto ? profile.recommendedMode : adaptiveMode;
      const modeCfg = buildConfigForMode(activeMode, hw);

      if (bridge && typeof bridge.startEngine === 'function') {
        const res = await bridge.startEngine({
          mode: launchOpts?.mode ?? 'winlator',
          renderer: launchOpts?.renderer ?? 'wined3d',
          box64Preset: launchOpts?.box64Preset ?? 'compatibility',
          exePath: launchOpts?.exePath ?? '',
          lowResourceMode: activeMode === 'low' || modeCfg.powerSaver,
          translator: profile.cpuTier === 'arm32' ? 'box86' : translatorEngine,
          adaptiveMode: activeMode,
          cpuLimit: modeCfg.cpuCores,
          powerSaver: modeCfg.powerSaver,
        });
        if (!res.ok || res.status !== 'running') {
          const msg = res.error || res.message || 'Gagal menjalankan proses Windows Engine.';
          if (res.errorCode === 'RUNTIME_MISSING') {
            setEngineProcessState('stopped');
            setEngineError(null);
            setEngineEnabledState(false);
            if (hasNativeBundleExecutor() && baseBundleConfigured) {
              const autoMsg = `${msg} Memulai Setup Engine otomatis...`;
              setSetupNotice(autoMsg);
              addLog('info', 'AutoSetup', autoMsg);
              const installRes = await startCompleteInstall(true);
              if (!installRes.ok) {
                setSetupNotice(null);
                setEngineProcessState('error');
                setEngineError(installRes.message);
                return { ok: false, action: 'failed', message: installRes.message };
              }
              return { ok: false, action: 'setup-started', message: installRes.message };
            }
            setSetupNotice(msg);
            addLog('warn', 'Engine', msg);
            return { ok: false, action: 'setup-required', message: msg };
          }
          setEngineProcessState('error');
          setSetupNotice(null);
          setEngineError(msg);
          setEngineEnabledState(false);
          addLog('error', 'Engine', msg);
          return { ok: false, action: 'failed', message: msg };
        }
        setEngineProcessState('running');
        setEnginePid(res.pid ?? null);
        setEngineStartedAt(res.startedAt ?? Date.now());
        if (res.version) setEngineVersion(res.version);
        setEngineEnabledState(true);
        setEngineError(null);
        setSetupNotice(null);
        setCompatFailed(false);
        const okMsg =
          res.message || `Windows Engine aktif dalam ${activeMode.toUpperCase()} Mode.`;
        addLog('info', 'Engine', `${okMsg}${res.pid ? ` (PID ${res.pid})` : ''}`);
        return { ok: true, action: 'started', message: okMsg };
      }

      // Fallback when older native bridge doesn't implement startEngineJson yet
      const verify = await verifyNativeRuntime();
      if (!verify.ok) {
        const msg = verify.message || 'Verifikasi runtime gagal.';
        setEngineProcessState('error');
        setEngineError(msg);
        setEngineEnabledState(false);
        addLog('error', 'Engine', msg);
        return { ok: false, action: 'failed', message: msg };
      }
      setEngineProcessState('running');
      setEngineStartedAt(Date.now());
      setEngineEnabledState(true);
      setEngineError(null);
      setSetupNotice(null);
      setCompatFailed(false);
      addLog('info', 'Engine', `Runtime native terverifikasi (${activeMode.toUpperCase()} Mode).`);
      return { ok: true, action: 'started', message: 'Windows Engine aktif.' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat memulai engine.';
      setEngineProcessState('error');
      setEngineError(msg);
      setEngineEnabledState(false);
      addLog('error', 'Engine', msg);
      return { ok: false, action: 'failed', message: msg };
    } finally {
      setIsStartingEngine(false);
    }
  }, [
    isStartingEngine,
    addLog,
    runHardwareProbe,
    adaptiveModeAuto,
    adaptiveMode,
    translatorEngine,
    baseBundleConfigured,
    startCompleteInstall,
  ]);

  const stopEngine = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    setIsStoppingEngine(true);
    setEngineProcessState('stopping');
    addLog('info', 'Engine', 'Menghentikan Windows Engine...');
    try {
      const bridge = getWinBridge();
      if (bridge && typeof bridge.stopEngine === 'function') {
        const res = await bridge.stopEngine();
        if (!res.ok) {
          const msg = res.error || 'Gagal menghentikan proses engine.';
          setEngineProcessState('error');
          setEngineError(msg);
          addLog('error', 'Engine', msg);
          return { ok: false, message: msg };
        }
      } else if (bridge && typeof bridge.stopWindowsExecutable === 'function') {
        for (const c of containers) {
          if (c.status === 'running') {
            try {
              bridge.stopWindowsExecutable(c.id);
            } catch {
              // ignore
            }
          }
        }
      }
      setContainers((prev) =>
        prev.map((c) => (c.status === 'running' ? { ...c, status: 'stopped', updatedAt: Date.now() } : c))
      );
      setPendingLaunch(null);
      setEngineProcessState('stopped');
      setEnginePid(null);
      setEngineStartedAt(null);
      setEngineError(null);
      setEngineEnabledState(false);
      addLog('info', 'Engine', 'Windows Engine dihentikan dengan aman.');
      return { ok: true, message: 'Windows Engine dihentikan.' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghentikan engine.';
      setEngineProcessState('error');
      setEngineError(msg);
      addLog('error', 'Engine', msg);
      return { ok: false, message: msg };
    } finally {
      setIsStoppingEngine(false);
    }
  }, [addLog, containers]);

  const runEngineHealthCheck = useCallback(async (): Promise<PostInstallReport> => {
    setIsRunningHealthCheck(true);
    try {
      const report = await runPostInstallTests();
      return report;
    } finally {
      setIsRunningHealthCheck(false);
    }
  }, [runPostInstallTests]);

  const repairEngine = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    setIsRepairingEngine(true);
    addLog('info', 'Repair', 'Memulai perbaikan struktur runtime & pembersihan cache...');
    try {
      await clearBundleCache();
      const repairRes = await repairRuntimePreserveData();
      const hw = await runHardwareProbe();
      await executePostInstallDiagnostics(hw, autoConfig.includeBox64).then(setPostInstallReport);
      if (repairRes.ok) {
        setEngineError(null);
        setSetupNotice(null);
        setEngineProcessState((prev) => (prev === 'error' ? 'stopped' : prev));
        setCompatFailed(false);
      }
      return repairRes;
    } finally {
      setIsRepairingEngine(false);
    }
  }, [addLog, clearBundleCache, repairRuntimePreserveData, runHardwareProbe, autoConfig.includeBox64]);

  const checkAndUpdateEngine = useCallback(async (): Promise<EngineUpdateCheckResult> => {
    setIsCheckingUpdates(true);
    addLog('info', 'Update', 'Memeriksa manifest repositori resmi Windows Engine...');
    try {
      const reload = await reloadRepositoryManifest();
      const bridge = getWinBridge();
      const installedVer =
        typeof bridge?.getEngineVersion === 'function' ? bridge.getEngineVersion() : engineVersion;
      if (!reload.ok) {
        const res: EngineUpdateCheckResult = {
          status: 'error',
          installedVersion: installedVer,
          latestVersion: null,
          repositoryName: repositoryManifest?.repositoryName ?? null,
          message: reload.error || 'Gagal memuat manifest repositori.',
          checkedAt: Date.now(),
        };
        setUpdateCheckResult(res);
        addLog('error', 'Update', res.message);
        return res;
      }

      const wineComp = repositoryManifest?.components?.find((c) => c.id === 'wine-core');
      const hasConfiguredUrl = Boolean(wineComp?.downloadUrl && isValidHttpsUrl(wineComp.downloadUrl));
      const latestVer = wineComp?.version && wineComp.version !== 'unconfigured' ? wineComp.version : null;

      let res: EngineUpdateCheckResult;
      if (!hasConfiguredUrl) {
        res = {
          status: 'repository-unconfigured',
          installedVersion: installedVer,
          latestVersion: latestVer,
          repositoryName: repositoryManifest?.repositoryName ?? null,
          message:
            'Repositori resmi belum menyediakan paket biner HTTPS aktif untuk pembaruan otomatis. Tambahkan URL manifest HTTPS tepercaya di Engine Settings.',
          checkedAt: Date.now(),
        };
      } else if (installedVer === 'uninstalled') {
        res = {
          status: 'not-installed',
          installedVersion: installedVer,
          latestVersion: latestVer,
          repositoryName: repositoryManifest?.repositoryName ?? null,
          message: `Engine belum terpasang. Versi tersedia di repositori: ${latestVer || 'tersedia'}.`,
          checkedAt: Date.now(),
        };
      } else if (latestVer && latestVer !== installedVer) {
        res = {
          status: 'update-available',
          installedVersion: installedVer,
          latestVersion: latestVer,
          repositoryName: repositoryManifest?.repositoryName ?? null,
          message: `Pembaruan tersedia: ${installedVer} → ${latestVer}.`,
          checkedAt: Date.now(),
        };
      } else {
        res = {
          status: 'up-to-date',
          installedVersion: installedVer,
          latestVersion: latestVer,
          repositoryName: repositoryManifest?.repositoryName ?? null,
          message: `Engine sudah menggunakan versi terbaru (${installedVer}).`,
          checkedAt: Date.now(),
        };
      }
      setUpdateCheckResult(res);
      addLog(res.status === 'error' ? 'error' : 'info', 'Update', res.message);
      return res;
    } finally {
      setIsCheckingUpdates(false);
    }
  }, [addLog, reloadRepositoryManifest, engineVersion, repositoryManifest]);

  const runAutoSetup = useCallback(async (): Promise<{
    ok: boolean;
    action: 'activated' | 'installing' | 'missing-runtime' | 'unsupported';
    message: string;
  }> => {
    addLog('info', 'AutoSetup', 'Mendeteksi perangkat, arsitektur CPU, RAM, penyimpanan, dan dependency...');
    const hw = await runHardwareProbe();
    const compat = evaluateDeviceCompatibility(hw);
    setLastCompatReport(compat);

    if (hw.environmentKind === 'unsupported-environment') {
      const msg = `Perangkat (${hw.cpuArch}) tidak didukung untuk Windows Engine.`;
      setEngineError(msg);
      addLog('error', 'AutoSetup', msg);
      return { ok: false, action: 'unsupported', message: msg };
    }

    // Apply safe adaptive configuration to default container automatically
    if (resolvedActiveId) {
      const useLow = lowResourceMode || (hw.ramGb != null && hw.ramGb <= 4);
      if (useLow) setLowResourceModeState(true);
      setContainers((prev) =>
        prev.map((c) =>
          c.id === resolvedActiveId
            ? {
                ...c,
                renderer: 'wined3d',
                ramLimitMb: useLow
                  ? Math.min(2048, Math.max(1024, Math.floor(maxSafeRamMb * 0.7)))
                  : Math.min(maxSafeRamMb, adaptivePerformance.recommendedRamLimitMb ?? 2048),
                resolution: useLow ? '960x540' : adaptivePerformance.recommendedResolution ?? '1280x720',
                fpsLimit: useLow ? 30 : adaptivePerformance.recommendedFpsLimit === 60 ? 60 : 30,
                performanceProfile: useLow ? 'low-end' : 'balanced',
                updatedAt: Date.now(),
              }
            : c
        )
      );
    }

    // If Wine + Box64/FEX/Box86 are already installed via native bridge, activate directly without requiring HTTPS repo URL!
    if (hw.isNativeBridge && hw.wineRuntimeAvailable && (hw.box64Available || hw.fexAvailable || hw.box86Available || !hw.translationRequired)) {
      const startRes = await startEngine();
      if (startRes.ok) {
        addLog('info', 'AutoSetup', 'Seluruh komponen kompatibel sudah tersedia. Engine langsung diaktifkan tanpa mengunduh ulang.');
        return {
          ok: true,
          action: 'activated',
          message: 'Komponen sudah tersedia & terverifikasi. Windows Engine langsung diaktifkan.',
        };
      }
      return { ok: false, action: 'missing-runtime', message: startRes.message };
    }

    // Always delegate to the real native WorkManager pipeline when the bridge exists,
    // so per-component diagnostics (missing repo URL, HTTP status, extraction/permission/arch error) are truthfully recorded.
    if (hasNativeBundleExecutor()) {
      const installRes = await startCompleteInstall(true);
      refreshInstallerDiagnostics();
      return {
        ok: installRes.ok,
        action: installRes.ok ? 'installing' : 'missing-runtime',
        message: installRes.message,
      };
    }

    // Honest missing runtime / repository notice (never fakes installation!)
    const missingList = hw.missingDependencies.length > 0
      ? hw.missingDependencies.join(', ')
      : 'Runtime Wine & Box64/FEX-Emu';
    const hasBridgeNow = Boolean(hw.isNativeBridge || hw.isNativeAndroidShell);
    const msg = hasBridgeNow
      ? `Bridge native terdeteksi, tetapi komponen runtime berikut belum lengkap: ${missingList}.`
      : `Konfigurasi perangkat selesai. Di mode Browser/Web Preview, runtime native tidak tersedia (${missingList}). Instal APK ArtDesk / NEXORA untuk aktivasi penuh.`;
    setEngineError(null);
    setSetupNotice(msg);
    setEngineProcessState('stopped');
    addLog('warn', 'AutoSetup', msg);
    return { ok: false, action: 'missing-runtime', message: msg };
  }, [
    addLog,
    runHardwareProbe,
    resolvedActiveId,
    lowResourceMode,
    maxSafeRamMb,
    adaptivePerformance,
    startEngine,
    refreshInstallerDiagnostics,
    startCompleteInstall,
  ]);

  const restartEngine = useCallback(async () => {
    addLog('info', 'Engine', 'Memulai ulang Windows Engine...');
    setPendingLaunch(null);
    setCompatFailed(false);
    setEngineError(null);
    if (engineProcessState === 'running') {
      await stopEngine();
      await startEngine();
    } else {
      await runHardwareProbe();
    }
  }, [addLog, engineProcessState, stopEngine, startEngine, runHardwareProbe]);

  const resetEngine = useCallback(async () => {
    await stopEngine();
    const hw = await runHardwareProbe();
    const fresh = buildDefaultContainer('Default Win10 Prefix', 'win10', hw);
    setContainers([fresh]);
    setActiveContainerIdState(fresh.id);
    setCloudPcProfiles([]);
    setPendingLaunch(null);
    setCompatFailed(false);
    setEngineError(null);
    setEngineEnabledState(false);
    setUpdateCheckResult(null);
    setLogs([
      {
        id: makeId('log'),
        level: 'info',
        source: 'Engine',
        message: 'Konfigurasi Windows Engine direset ke pengaturan awal.',
        timestamp: Date.now(),
      },
    ]);
  }, [stopEngine, runHardwareProbe]);

  const value: WinEngineContextValue = {
    engineEnabled,
    isEngineActive,
    setEngineEnabled,
    engineStatus,
    hardware,
    isProbing,
    isInstallingRuntime,
    isVerifyingRuntime,
    lastCompatReport,
    maxSafeRamMb,
    runHardwareProbe,
    runCompatibilityCheck,
    verifyRuntime,
    installRuntimePackage,
    requestStoragePermission,
    syncNativeLogs,
    bundleMode,
    setBundleMode,
    includeBox86Override,
    setIncludeBox86Override,
    repositoryManifest,
    repositoryManifestUrl,
    manifestSourceUrl,
    manifestLoading,
    manifestError,
    setRepositoryManifestUrl,
    reloadRepositoryManifest,
    autoConfig,
    bundlePlan,
    bundleState,
    postInstallReport,
    installerDiagnostics,
    componentTestResults,
    testingComponentId,
    runSingleComponentTest,
    refreshInstallerDiagnostics,
    rollbackSnapshot,
    offlinePackageInfo,
    startCompleteInstall,
    pauseCompleteInstall,
    resumeCompleteInstall,
    retryCompleteInstall,
    cancelCompleteInstall,
    rollbackCompleteInstall,
    repairComponent,
    clearBundleCache,
    importOfflineBundleFile,
    exportOfflineBundleManifest,
    runPostInstallTests,
    translatorEngine,
    setTranslatorEngine,
    skipValidInstalled,
    setSkipValidInstalled,
    allowDualTranslators,
    setAllowDualTranslators,
    baseBundleConfigured,
    adaptivePerformance,
    repairRuntimePreserveData,
    containers,
    activeContainerId: resolvedActiveId,
    setActiveContainerId,
    activeContainer,
    createContainer,
    renameContainer,
    duplicateContainer,
    cloneContainer,
    deleteContainer,
    updateContainer,
    applyPerformanceProfile,
    exportContainerBackup,
    importContainerBackup,
    addVirtualFileToContainer,
    removeVirtualFile,
    pendingLaunch,
    requestExeLaunch,
    cancelExeLaunch,
    confirmExeLaunch,
    stopContainer,
    restartContainer,
    logs,
    addLog,
    clearLogs,
    cloudPcProfiles,
    addCloudPcProfile,
    removeCloudPcProfile,
    restartEngine,
    resetEngine,
    engineProcessState,
    enginePid,
    engineStartedAt,
    engineVersion,
    engineError,
    setupNotice,
    clearEngineNotice,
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
  };

  return <WinEngineContext.Provider value={value}>{children}</WinEngineContext.Provider>;
};

export function useWinEngine(): WinEngineContextValue {
  const ctx = useContext(WinEngineContext);
  if (!ctx) throw new Error('useWinEngine must be used inside WinEngineProvider');
  return ctx;
}
