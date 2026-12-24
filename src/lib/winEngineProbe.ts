import { isNativeAndroid } from './androidBridge';
import type {
  ComponentSelfTestResult,
  CompatibilityCheckItem,
  CompatibilityCheckReport,
  DataSourceKind,
  DeviceCompatibilityLevel,
  HardwareProbeResult,
  HostOs,
  InstallerDiagnosticEntry,
  InstallerDiagnosticsSummary,
  RuntimeEnvironmentKind,
} from '../types/winEngine';

export interface NativeWinEngineBridge {
  wineEngineAvailable?: boolean;
  runtimeVerified?: boolean;
  box64Available?: boolean;
  box86Available?: boolean;
  fexAvailable?: boolean;
  vulkanSupported?: boolean;
  vulkanVersion?: string;
  virglSupported?: boolean;
  dxvkSupported?: boolean;
  vkd3dSupported?: boolean;
  cpuAbi?: string;
  getCpuAbi?: () => string;
  getSupportedAbis?: () => string[] | string;
  getAndroidVersion?: () => string;
  getTotalRamMb?: () => number;
  getAvailableRamMb?: () => number;
  getTotalStorageBytes?: () => number;
  getAvailableStorageBytes?: () => number;
  getGpuInfo?: () => { vendor?: string; renderer?: string; vulkanVersion?: string } | string;
  hasStoragePermission?: () => boolean;
  requestStoragePermission?: () => Promise<boolean> | boolean;
  installRuntimePackage?: (packageId: string) => Promise<{ ok: boolean; error?: string }>;
  uninstallRuntimePackage?: (packageId: string) => Promise<{ ok: boolean; error?: string }>;
  verifyRuntime?: () => Promise<{ ok: boolean; message?: string; verifiedAt?: number }>;
  getRuntimeLogs?: () => string[] | string;
  runWindowsExecutable?: (containerId: string, path: string) => { ok: boolean; error?: string };
  stopWindowsExecutable?: (containerId: string) => void;
  runWindowsInstaller?: (
    containerId: string,
    installerPath: string,
    options: { appName: string; installLocation: string; kind?: 'exe' | 'msi' | 'zip' }
  ) => Promise<{
    ok: boolean;
    executablePath?: string;
    version?: string;
    error?: string;
  }>;
  scanInstalledApps?: (
    containerId: string
  ) => Promise<Array<{ name: string; executablePath: string; version?: string; sizeBytes?: number }>>;
  uninstallWindowsApp?: (containerId: string, installLocation: string) => Promise<{ ok: boolean; error?: string }>;
  /* All-in-One Bundle Installer & Automatic Dependency Manager hooks */
  hasInternetConnection?: () => boolean;
  startBundleInstall?: (options: {
    mode: 'online' | 'offline';
    componentIds: string[];
    manifestUrl?: string | null;
    includeBox86?: boolean;
    offlinePackagePath?: string;
    storageDir: string;
    cacheDir: string;
    consentGranted: boolean;
  }) => Promise<{ ok: boolean; snapshotId?: string; error?: string }>;
  pauseBundleInstall?: () => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  resumeBundleInstall?: () => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  cancelBundleInstall?: () => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  retryBundleInstall?: () => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  rollbackBundleInstall?: (snapshotId: string) => Promise<{ ok: boolean; error?: string }>;
  repairRuntimePackage?: (packageId: string) => Promise<{ ok: boolean; error?: string }>;
  clearPackageCache?: () => Promise<{ ok: boolean; freedBytes?: number; error?: string }>;
  getBundleInstallState?: () => {
    phase?: string;
    statusLabel?: string;
    downloadPct?: number | null;
    installPct?: number;
    currentComponentId?: string | null;
    currentComponentName?: string | null;
    downloadSpeedBytesPerSec?: number | null;
    etaSeconds?: number | null;
    downloadedBytes?: number;
    totalBytes?: number | null;
    downloadedMb?: number;
    supportsRange?: boolean;
    message?: string;
    errorDetail?: string | null;
    activeRepositoryUrl?: string | null;
    diagnostics?: InstallerDiagnosticEntry[];
    componentStatuses?: Record<string, { status: string; progressPct?: number; downloadedBytes?: number; totalBytes?: number | null; checksumVerified?: boolean; cached?: boolean; error?: string }>;
  } | null;
  runPostInstallDiagnostics?: () => Promise<{
    ok: boolean;
    summary?: string;
    items: Array<{
      id: 'dependencies' | 'wine' | 'box64' | 'box86' | 'integration' | 'graphics' | 'audio' | 'container';
      label: string;
      required: boolean;
      status: 'pass' | 'fail' | 'skipped' | 'unavailable' | 'pending';
      detail: string;
      durationMs: number | null;
    }>;
  }>;
  runComponentSelfTest?: (componentId: string) => Promise<ComponentSelfTestResult>;
  getInstallerDiagnostics?: () => InstallerDiagnosticsSummary | null;
  /* Runtime Engine 2.0 */
  getHardwareProfile?: () => Record<string, unknown> | null;
  getPerformanceRecommendation?: () => Record<string, unknown> | null;
  getRepositoryConfig?: () => { repositoryUrl: string; configured: boolean } | null;
  setRepositoryUrl?: (url: string) => { ok: boolean; repositoryUrl?: string; error?: string };
  clearRepositoryUrl?: () => { ok: boolean; error?: string };
  fetchRepositoryManifest?: (url?: string) => { ok: boolean; schema?: string; repositoryName?: string; manifest?: unknown; error?: string };
  runHealthCheck?: () => Promise<Record<string, unknown> | null>;
  repairRuntimePreserveData?: () => Promise<{ ok: boolean; message?: string; userDataPreserved?: boolean; error?: string }>;
  provisionNamedPrefix?: (prefixId: string, config?: Record<string, unknown>) => { ok: boolean; prefixPath?: string; error?: string };
  checkRobloxCompatibility?: () => Record<string, unknown> | null;
  getInstalledApks?: (includeSystem?: boolean) => Array<{ packageName: string; name: string; versionName?: string; isSystemApp?: boolean }>;
  launchApk?: (packageName: string) => { ok: boolean; error?: string };
  openApkInfo?: (packageName: string) => { ok: boolean; error?: string };
  uninstallApk?: (packageName: string) => { ok: boolean; error?: string };
  installLocalApk?: (path: string) => { ok: boolean; error?: string };
  /* Real engine lifecycle hooks */
  startEngine?: (options: {
    mode?: 'winlator' | 'native';
    renderer?: string;
    box64Preset?: 'compatibility' | 'intermediate' | 'performance';
    exePath?: string;
    lowResourceMode: boolean;
    translator: string;
    adaptiveMode?: 'low' | 'balanced' | 'performance' | 'ultra';
    cpuLimit?: number;
    powerSaver?: boolean;
  }) => Promise<{
    ok: boolean;
    status?: string;
    pid?: string | null;
    startedAt?: number | null;
    version?: string;
    translator?: string;
    lowResourceMode?: boolean;
    errorCode?: string;
    missingComponents?: string[];
    invalidComponents?: string[];
    message?: string;
    error?: string;
  }>;
  stopEngine?: () => Promise<{
    ok: boolean;
    status?: string;
    stoppedAt?: number;
    message?: string;
    error?: string;
  }>;
  getEngineProcessStatus?: () => {
    running: boolean;
    status: string;
    pid?: string | null;
    startedAt?: number | null;
    uptimeSeconds?: number;
    version?: string;
    translator?: string;
    lowResourceMode?: boolean;
    storageUsedBytes?: number;
    cacheSizeBytes?: number;
    totalRamMb?: number;
    availableRamMb?: number;
    lowMemory?: boolean;
  } | null;
  getEngineVersion?: () => string;
}

interface RawJavaWinEngineBridge {
  getCpuAbi?: () => string;
  getSupportedAbis?: () => string;
  getAndroidVersion?: () => string;
  getTotalRamMb?: () => number;
  getAvailableRamMb?: () => number;
  getTotalStorageBytes?: () => number;
  getAvailableStorageBytes?: () => number;
  supportsVulkan?: () => boolean;
  hasInternetConnection?: () => boolean;
  hasStoragePermission?: () => boolean;
  isWineInstalled?: () => boolean;
  isBox64Installed?: () => boolean;
  isBox86Installed?: () => boolean;
  isFexInstalled?: () => boolean;
  isDxvkInstalled?: () => boolean;
  startBundleInstallJson?: (optionsJson: string) => string;
  startUnifiedInstallJson?: (optionsJson: string) => string;
  pauseBundleInstallJson?: () => string;
  resumeBundleInstallJson?: () => string;
  cancelBundleInstallJson?: () => string;
  retryBundleInstallJson?: () => string;
  rollbackBundleInstallJson?: (snapshotId: string) => string;
  repairSingleComponentJson?: (componentId: string) => string;
  runComponentSelfTestJson?: (componentId: string) => string;
  getInstallerDiagnosticsJson?: () => string;
  clearPackageCacheJson?: () => string;
  cleanTempCacheJson?: () => string;
  getBundleInstallStateJson?: () => string;
  runPostInstallDiagnosticsJson?: () => string;
  runHealthCheckJson?: () => string;
  repairRuntimePreserveDataJson?: () => string;
  getHardwareProfileJson?: () => string;
  getPerformanceRecommendationJson?: () => string;
  getRepositoryConfigJson?: () => string;
  setRepositoryUrlJson?: (url: string) => string;
  clearRepositoryUrlJson?: () => string;
  fetchRepositoryManifestJson?: (url: string) => string;
  provisionNamedPrefixJson?: (prefixId: string, configJson: string) => string;
  checkRobloxCompatibilityJson?: () => string;
  getInstalledApksJson?: (includeSystem: boolean) => string;
  launchApkJson?: (packageName: string) => string;
  openApkInfoJson?: (packageName: string) => string;
  uninstallApkJson?: (packageName: string) => string;
  installLocalApkJson?: (path: string) => string;
  startEngineJson?: (optionsJson: string) => string;
  stopEngineJson?: () => string;
  getEngineProcessStatusJson?: () => string;
  getEngineVersionJson?: () => string;
  getRuntimeLogsJson?: () => string;
}

function parseJsonSafe<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw || raw === 'null') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function wrapRawJavaBridge(raw: RawJavaWinEngineBridge): NativeWinEngineBridge {
  const wineInstalled = Boolean(raw.isWineInstalled?.());
  const box64Installed = Boolean(raw.isBox64Installed?.());
  const box86Installed = Boolean(raw.isBox86Installed?.());
  const dxvkInstalled = Boolean(raw.isDxvkInstalled?.());
  const vulkanOk = Boolean(raw.supportsVulkan?.());

  return {
    wineEngineAvailable: wineInstalled,
    runtimeVerified: wineInstalled && (box64Installed || Boolean(raw.isFexInstalled?.())),
    box64Available: box64Installed,
    box86Available: box86Installed,
    fexAvailable: Boolean(raw.isFexInstalled?.()),
    vulkanSupported: vulkanOk,
    dxvkSupported: dxvkInstalled,
    vkd3dSupported: false,
    virglSupported: false,
    getCpuAbi: raw.getCpuAbi ? () => raw.getCpuAbi!() : undefined,
    getSupportedAbis: raw.getSupportedAbis ? () => parseJsonSafe<string[]>(raw.getSupportedAbis!(), []) : undefined,
    getAndroidVersion: raw.getAndroidVersion ? () => raw.getAndroidVersion!() : undefined,
    getTotalRamMb: raw.getTotalRamMb ? () => raw.getTotalRamMb!() : undefined,
    getAvailableRamMb: raw.getAvailableRamMb ? () => raw.getAvailableRamMb!() : undefined,
    getTotalStorageBytes: raw.getTotalStorageBytes ? () => raw.getTotalStorageBytes!() : undefined,
    getAvailableStorageBytes: raw.getAvailableStorageBytes ? () => raw.getAvailableStorageBytes!() : undefined,
    hasInternetConnection: raw.hasInternetConnection ? () => Boolean(raw.hasInternetConnection!()) : undefined,
    hasStoragePermission: raw.hasStoragePermission ? () => Boolean(raw.hasStoragePermission!()) : undefined,
    startBundleInstall: async (options) =>
      parseJsonSafe(
        (raw.startUnifiedInstallJson ?? raw.startBundleInstallJson)?.(JSON.stringify(options)),
        { ok: false, error: 'Bridge returned invalid JSON.' }
      ),
    pauseBundleInstall: async () =>
      parseJsonSafe(raw.pauseBundleInstallJson?.(), { ok: false, error: 'Failed to pause download.' }),
    resumeBundleInstall: async () =>
      parseJsonSafe(raw.resumeBundleInstallJson?.(), { ok: false, error: 'Failed to resume download.' }),
    cancelBundleInstall: async () =>
      parseJsonSafe(raw.cancelBundleInstallJson?.(), { ok: false, error: 'Failed to cancel download.' }),
    retryBundleInstall: async () =>
      parseJsonSafe(raw.retryBundleInstallJson?.(), { ok: false, error: 'Failed to retry download.' }),
    rollbackBundleInstall: async (snapshotId) =>
      parseJsonSafe(raw.rollbackBundleInstallJson?.(snapshotId), { ok: false, error: 'Failed to rollback snapshot.' }),
    repairRuntimePackage: raw.repairSingleComponentJson
      ? async (packageId) =>
          parseJsonSafe(raw.repairSingleComponentJson!(packageId), {
            ok: false,
            error: 'Native repair returned invalid JSON.',
          })
      : undefined,
    clearPackageCache: async () =>
      parseJsonSafe((raw.cleanTempCacheJson ?? raw.clearPackageCacheJson)?.(), { ok: false, error: 'Failed to clear cache.' }),
    getBundleInstallState: () =>
      parseJsonSafe(raw.getBundleInstallStateJson?.(), null),
    runPostInstallDiagnostics: async () =>
      parseJsonSafe(raw.runPostInstallDiagnosticsJson?.(), { ok: false, summary: 'Diagnostics failed.', items: [] }),
    runComponentSelfTest: raw.runComponentSelfTestJson
      ? async (componentId) =>
          parseJsonSafe<ComponentSelfTestResult>(raw.runComponentSelfTestJson!(componentId), {
            label: componentId,
            passed: false,
            errorCategory: 'exec',
            reason: 'Native self-test returned invalid JSON.',
          })
      : undefined,
    getInstallerDiagnostics: raw.getInstallerDiagnosticsJson
      ? () => parseJsonSafe<InstallerDiagnosticsSummary | null>(raw.getInstallerDiagnosticsJson!(), null)
      : undefined,
    verifyRuntime: async () => {
      const diag = parseJsonSafe<{ ok: boolean; summary?: string }>(raw.runPostInstallDiagnosticsJson?.(), { ok: false, summary: 'Verification failed.' });
      return { ok: Boolean(diag.ok), message: diag.summary };
    },
    getHardwareProfile: raw.getHardwareProfileJson ? () => parseJsonSafe(raw.getHardwareProfileJson!(), null) : undefined,
    getPerformanceRecommendation: raw.getPerformanceRecommendationJson ? () => parseJsonSafe(raw.getPerformanceRecommendationJson!(), null) : undefined,
    getRepositoryConfig: raw.getRepositoryConfigJson ? () => parseJsonSafe(raw.getRepositoryConfigJson!(), null) : undefined,
    setRepositoryUrl: raw.setRepositoryUrlJson ? (url) => parseJsonSafe(raw.setRepositoryUrlJson!(url), { ok: false, error: 'Failed to save repository URL.' }) : undefined,
    clearRepositoryUrl: raw.clearRepositoryUrlJson ? () => parseJsonSafe(raw.clearRepositoryUrlJson!(), { ok: false, error: 'Failed to clear repository URL.' }) : undefined,
    fetchRepositoryManifest: raw.fetchRepositoryManifestJson ? (url) => parseJsonSafe(raw.fetchRepositoryManifestJson!(url || ''), { ok: false, error: 'Failed to fetch manifest.' }) : undefined,
    runHealthCheck: raw.runHealthCheckJson ? async () => parseJsonSafe(raw.runHealthCheckJson!(), null) : undefined,
    repairRuntimePreserveData: raw.repairRuntimePreserveDataJson ? async () => parseJsonSafe(raw.repairRuntimePreserveDataJson!(), { ok: false, error: 'Repair failed.' }) : undefined,
    provisionNamedPrefix: raw.provisionNamedPrefixJson ? (id, cfg) => parseJsonSafe(raw.provisionNamedPrefixJson!(id, JSON.stringify(cfg || {})), { ok: false, error: 'Prefix creation failed.' }) : undefined,
    checkRobloxCompatibility: raw.checkRobloxCompatibilityJson ? () => parseJsonSafe(raw.checkRobloxCompatibilityJson!(), null) : undefined,
    getInstalledApks: raw.getInstalledApksJson ? (inc) => parseJsonSafe(raw.getInstalledApksJson!(Boolean(inc)), []) : undefined,
    launchApk: raw.launchApkJson ? (pkg) => parseJsonSafe(raw.launchApkJson!(pkg), { ok: false, error: 'Launch failed.' }) : undefined,
    openApkInfo: raw.openApkInfoJson ? (pkg) => parseJsonSafe(raw.openApkInfoJson!(pkg), { ok: false, error: 'Open app info failed.' }) : undefined,
    uninstallApk: raw.uninstallApkJson ? (pkg) => parseJsonSafe(raw.uninstallApkJson!(pkg), { ok: false, error: 'Uninstall failed.' }) : undefined,
    installLocalApk: raw.installLocalApkJson ? (path) => parseJsonSafe(raw.installLocalApkJson!(path), { ok: false, error: 'APK install failed.' }) : undefined,
    startEngine: raw.startEngineJson
      ? async (options) =>
          parseJsonSafe(raw.startEngineJson!(JSON.stringify(options)), {
            ok: false,
            status: 'error',
            error: 'Bridge returned invalid JSON from startEngine.',
          })
      : undefined,
    stopEngine: raw.stopEngineJson
      ? async () =>
          parseJsonSafe(raw.stopEngineJson!(), {
            ok: false,
            status: 'error',
            error: 'Bridge returned invalid JSON from stopEngine.',
          })
      : undefined,
    getEngineProcessStatus: raw.getEngineProcessStatusJson
      ? () => parseJsonSafe(raw.getEngineProcessStatusJson!(), null)
      : undefined,
    getEngineVersion: raw.getEngineVersionJson
      ? () => parseJsonSafe<{ version?: string }>(raw.getEngineVersionJson!(), {}).version || 'uninstalled'
      : undefined,
    getRuntimeLogs: () => parseJsonSafe<string[]>(raw.getRuntimeLogsJson?.(), []),
  };
}

export function getRawWinBridge(): RawJavaWinEngineBridge | NativeWinEngineBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  const win = window as unknown as {
    ArtDeskWinEngineNative?: RawJavaWinEngineBridge;
    ArtDeskWinEngine?: NativeWinEngineBridge;
  };
  return win.ArtDeskWinEngineNative || win.ArtDeskWinEngine;
}

export function getSysBridge() {
  if (typeof window === 'undefined') return undefined;
  return window.ArtDeskBridge;
}

export function getWinBridge(): NativeWinEngineBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  const win = window as unknown as {
    ArtDeskWinEngineNative?: RawJavaWinEngineBridge;
    ArtDeskWinEngine?: NativeWinEngineBridge;
  };
  const winBridge = win.ArtDeskWinEngineNative || win.ArtDeskWinEngine;
  if (!winBridge) return undefined;
  if (win.ArtDeskWinEngineNative) return wrapRawJavaBridge(win.ArtDeskWinEngineNative);
  return win.ArtDeskWinEngine;
}

export function hasAnyNativeBridge(): boolean {
  if (typeof window === 'undefined') return false;
  const winBridge = getRawWinBridge();
  const sysBridge = getSysBridge();
  return Boolean(winBridge || sysBridge || isNativeAndroid());
}

function safeCallNumber(fn?: () => number): number | null {
  if (typeof fn !== 'function') return null;
  try {
    const val = fn();
    return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

function safeCallString(fn?: () => string): string | null {
  if (typeof fn !== 'function') return null;
  try {
    const val = fn();
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

function safeCallAbis(fn?: () => string[] | string): string[] {
  if (typeof fn !== 'function') return [];
  try {
    const raw = fn();
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0);
  } catch {
    return [];
  }
}

function isRunningInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function detectHostOs(
  ua: string,
  nativeShell: boolean,
  bridge?: NativeWinEngineBridge
): { hostOs: HostOs; isAndroid: boolean; androidVersion: string } {
  const androidMatch = ua.match(/Android\s+([0-9.]+)/i);
  const nativeVer =
    safeCallString(bridge?.getAndroidVersion) ||
    (typeof window !== 'undefined' ? safeCallString(window.ArtDeskBridge?.getAndroidVersion) : null);

  if (nativeShell || Boolean(androidMatch) || /Android/i.test(ua)) {
    return {
      hostOs: 'Android',
      isAndroid: true,
      androidVersion: nativeVer || (androidMatch ? `Android ${androidMatch[1]}` : 'Android (Versi Unknown)'),
    };
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return { hostOs: 'iOS', isAndroid: false, androidVersion: 'Not Available (iOS)' };
  }
  if (/Windows NT/i.test(ua)) {
    return { hostOs: 'Windows', isAndroid: false, androidVersion: 'Not Available (Windows Host)' };
  }
  if (/Mac OS X|Macintosh/i.test(ua)) {
    return { hostOs: 'macOS', isAndroid: false, androidVersion: 'Not Available (macOS Host)' };
  }
  if (/Linux/i.test(ua)) {
    return { hostOs: 'Linux', isAndroid: false, androidVersion: 'Not Available (Linux Host)' };
  }
  return { hostOs: 'Unknown', isAndroid: false, androidVersion: 'Unknown' };
}

function classifyEnvironment(params: {
  hostOs: HostOs;
  isAndroid: boolean;
  isNativeAndroidShell: boolean;
  isNativeBridge: boolean;
  wineRuntimeAvailable: boolean;
  isArm64: boolean;
  cpuAbiKnown: boolean;
}): {
  environmentKind: RuntimeEnvironmentKind;
  environmentLabel: string;
  environmentReason: string;
} {
  const {
    hostOs,
    isAndroid,
    isNativeAndroidShell,
    isNativeBridge,
    wineRuntimeAvailable,
    isArm64,
    cpuAbiKnown,
  } = params;

  if (hostOs === 'iOS') {
    return {
      environmentKind: 'unsupported-environment',
      environmentLabel: 'Unsupported Environment',
      environmentReason:
        'Perangkat iOS tidak mendukung eksekusi Wine/Box64 native maupun jembatan Android APK.',
    };
  }

  // Real Android Native Runtime when WinEngine bridge is connected and Wine is installed
  if (isNativeBridge && wineRuntimeAvailable) {
    return {
      environmentKind: 'android-native-runtime',
      environmentLabel: 'Android Native Runtime',
      environmentReason:
        'Berjalan di APK ArtDesk / NEXORA dengan bridge native dan modul Wine terpasang.',
    };
  }

  // Android APK shell installed, but unsupported non-ARM64 ABI explicitly reported
  if (isNativeAndroidShell && cpuAbiKnown && !isArm64 && !isAndroid) {
    return {
      environmentKind: 'unsupported-environment',
      environmentLabel: 'Unsupported Environment',
      environmentReason: 'Arsitektur CPU perangkat ini belum didukung oleh runtime ARM64.',
    };
  }

  // Real Android APK shell, but Wine/Windows compatibility runtime NOT installed yet
  if (isNativeAndroidShell) {
    return {
      environmentKind: 'android-native-shell',
      environmentLabel: 'Android APK Shell (Engine Not Installed)',
      environmentReason: isNativeBridge
        ? 'APK Android dan bridge terdeteksi, tetapi modul runtime Wine / Box64 belum terpasang di perangkat.'
        : 'APK ArtDesk / NEXORA terdeteksi, tetapi jembatan window.ArtDeskWinEngineNative belum disertakan dalam build APK ini.',
    };
  }

  // Never treat Browser Sandbox or Web Preview as Android Native Runtime!
  const inIframe = isRunningInIframe();
  const isCloudPreview =
    typeof window !== 'undefined' &&
    /\.(run\.app|web\.app|stackblitz|codesandbox|localhost)/i.test(window.location.hostname);

  if (inIframe || isCloudPreview) {
    return {
      environmentKind: 'web-preview',
      environmentLabel: 'Web Preview',
      environmentReason: isAndroid
        ? 'Halaman sedang dibuka dalam pratinjau web di perangkat Android — Browser Sandbox tidak dapat mengakses runtime native Wine/Box64.'
        : 'Aplikasi berjalan pada lingkungan Web Preview. Untuk menggunakan Android Native Runtime, pasang dan jalankan APK ArtDesk / NEXORA.',
    };
  }

  return {
    environmentKind: 'browser-sandbox',
    environmentLabel: 'Browser Sandbox',
    environmentReason: isAndroid
      ? 'Aplikasi dibuka di browser Android biasa (bukan APK native NEXORA). Browser membatasi akses ke API perangkat dan tidak bisa menjalankan biner Windows.'
      : 'Aplikasi berjalan dalam Browser Sandbox. Eksekusi biner Windows membutuhkan APK ArtDesk / NEXORA dengan runtime Wine/Box64 terpasang.',
  };
}

export async function probeDeviceHardware(): Promise<HardwareProbeResult> {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & {
          deviceMemory?: number;
          userAgentData?: { architecture?: string; bitness?: string; platform?: string };
          gpu?: unknown;
        })
      : undefined;

  const ua = nav?.userAgent || '';
  const bridge = getWinBridge();
  const sysBridge = getSysBridge();
  const isNativeBridge = Boolean(bridge);
  const isNativeAndroidShell = Boolean(isNativeBridge || sysBridge || isNativeAndroid());

  const { hostOs, isAndroid, androidVersion } = detectHostOs(ua, isNativeAndroidShell, bridge);

  // CPU Architecture — prefer Android Native API, fall back honestly to Web API or Unknown
  const nativeAbi = bridge?.cpuAbi?.trim() || safeCallString(bridge?.getCpuAbi);
  const supportedAbis = safeCallAbis(bridge?.getSupportedAbis);
  let cpuArch = 'Unknown';
  let isArm64 = false;
  let cpuSource: DataSourceKind = 'unavailable';

  if (nativeAbi) {
    cpuArch = nativeAbi;
    isArm64 = /arm64|aarch64/i.test(nativeAbi) || supportedAbis.some((a) => /arm64|aarch64/i.test(a));
    cpuSource = 'android-native-api';
  } else {
    const uaArch = nav?.userAgentData?.architecture?.toLowerCase() || '';
    const uaBitness = nav?.userAgentData?.bitness || '';
    if (uaArch === 'arm') {
      isArm64 = uaBitness === '64';
      cpuArch = uaBitness === '64' ? 'ARM64 (aarch64)' : uaBitness === '32' ? 'ARM32 (armeabi-v7a)' : 'ARM (bitness unknown)';
      cpuSource = 'web-api';
    } else if (/arm64|aarch64/i.test(ua)) {
      cpuArch = 'ARM64 (aarch64)';
      isArm64 = true;
      cpuSource = 'web-api';
    } else if (/armv7|armeabi/i.test(ua)) {
      cpuArch = 'ARM32 (armeabi-v7a)';
      cpuSource = 'web-api';
    } else if (uaArch === 'x86' && uaBitness === '64') {
      cpuArch = 'x86-64';
      cpuSource = 'web-api';
    } else if (/x86_64|win64|wow64|amd64/i.test(ua)) {
      cpuArch = 'x86-64';
      cpuSource = 'web-api';
    } else if (/i686|i386/i.test(ua)) {
      cpuArch = 'x86';
      cpuSource = 'web-api';
    } else if (isAndroid) {
      cpuArch = 'Unknown (ABI masked by Android browser)';
      cpuSource = 'unavailable';
    } else {
      cpuArch = 'Unknown';
      cpuSource = 'unavailable';
    }
  }

  // CPU cores — NEVER fabricate default cores
  const cpuCores =
    typeof nav?.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
      ? Math.round(nav.hardwareConcurrency)
      : null;

  // RAM — prefer Android Native API (Total & Available), then navigator.deviceMemory; NEVER fabricate!
  let ramGb: number | null = null;
  let availableRamGb: number | null = null;
  let ramSource: DataSourceKind = 'unavailable';

  const nativeTotalRamMb =
    safeCallNumber(bridge?.getTotalRamMb) ??
    (typeof window !== 'undefined' ? safeCallNumber(window.ArtDeskBridge?.getDeviceRamMb) : null);
  const nativeAvailRamMb = safeCallNumber(bridge?.getAvailableRamMb);

  if (nativeTotalRamMb != null) {
    ramGb = Math.round((nativeTotalRamMb / 1024) * 10) / 10;
    ramSource = 'android-native-api';
  } else if (typeof nav?.deviceMemory === 'number' && nav.deviceMemory > 0) {
    ramGb = nav.deviceMemory;
    ramSource = 'web-api';
  }

  if (nativeAvailRamMb != null) {
    availableRamGb = Math.round((nativeAvailRamMb / 1024) * 10) / 10;
    ramSource = 'android-native-api';
  }

  // Storage — prefer Android Native API, fall back to StorageManager quota estimate; NEVER fabricate!
  let storageTotalGb: number | null = null;
  let storageFreeGb: number | null = null;
  let storageSource: DataSourceKind = 'unavailable';

  const nativeTotalBytes = safeCallNumber(bridge?.getTotalStorageBytes);
  const nativeFreeBytes = safeCallNumber(bridge?.getAvailableStorageBytes);

  if (nativeTotalBytes != null || nativeFreeBytes != null) {
    if (nativeTotalBytes != null) {
      storageTotalGb = Math.round((nativeTotalBytes / 1024 ** 3) * 10) / 10;
    }
    if (nativeFreeBytes != null) {
      storageFreeGb = Math.round((nativeFreeBytes / 1024 ** 3) * 10) / 10;
    }
    storageSource = 'android-native-api';
  } else if (nav?.storage?.estimate) {
    try {
      const est = await nav.storage.estimate();
      if (typeof est.quota === 'number' && est.quota > 0) {
        storageTotalGb = Math.round((est.quota / 1024 ** 3) * 10) / 10;
        storageFreeGb =
          Math.round((Math.max(0, est.quota - (est.usage || 0)) / 1024 ** 3) * 10) / 10;
        storageSource = 'web-api';
      }
    } catch {
      // Leave null honestly
    }
  }

  // GPU — prefer Android Native API if exposed, else real WebGL probe
  let gpuVendor = 'Not Available';
  let gpuRenderer = 'Not Available';
  let gpuSource: DataSourceKind = 'unavailable';
  let vulkanVersion: string | null = bridge?.vulkanVersion || null;
  let webgl2Supported = false;

  if (typeof bridge?.getGpuInfo === 'function') {
    try {
      const raw = bridge.getGpuInfo();
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.vendor === 'string' && parsed.vendor.trim()) {
          gpuVendor = parsed.vendor.trim();
          gpuSource = 'android-native-api';
        }
        if (typeof parsed.renderer === 'string' && parsed.renderer.trim()) {
          gpuRenderer = parsed.renderer.trim();
          gpuSource = 'android-native-api';
        }
        if (typeof parsed.vulkanVersion === 'string' && parsed.vulkanVersion.trim()) {
          vulkanVersion = parsed.vulkanVersion.trim();
        }
      }
    } catch {
      // Fall through to WebGL probe
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const gl2 = canvas.getContext('webgl2');
      webgl2Supported = Boolean(gl2);
      if (gpuSource === 'unavailable') {
        const gl = gl2 || canvas.getContext('webgl');
        if (gl) {
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          if (ext) {
            gpuVendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || 'Unknown');
            gpuRenderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || 'Unknown');
            gpuSource = 'web-api';
          } else {
            gpuVendor = String(gl.getParameter(gl.VENDOR) || 'WebGL');
            gpuRenderer = String(gl.getParameter(gl.RENDERER) || 'Generic WebGL');
            gpuSource = 'web-api';
          }
        }
      }
    } catch {
      // Leave defaults honestly
    }
  }

  const webgpuSupported = Boolean(nav && 'gpu' in nav);
  const audioInputSupported = Boolean(
    nav?.mediaDevices && typeof nav.mediaDevices.enumerateDevices === 'function'
  );

  const wineRuntimeAvailable = Boolean(isNativeBridge && bridge?.wineEngineAvailable);
  const box64Available = Boolean(isNativeBridge && bridge?.box64Available);
  const box86Available = Boolean(isNativeBridge && bridge?.box86Available);
  const fexAvailable = Boolean(isNativeBridge && bridge?.fexAvailable);
  const vulkanSupported = Boolean(bridge?.vulkanSupported);
  const dxvkSupported = Boolean(bridge?.dxvkSupported);
  const vkd3dSupported = Boolean(bridge?.vkd3dSupported);
  const virglSupported = Boolean(bridge?.virglSupported);

  let storagePermissionGranted: boolean | null = null;
  if (typeof bridge?.hasStoragePermission === 'function') {
    try {
      storagePermissionGranted = Boolean(bridge.hasStoragePermission());
    } catch {
      storagePermissionGranted = null;
    }
  }

  const runtimeInstallSupported = Boolean(
    isNativeAndroidShell && typeof bridge?.installRuntimePackage === 'function'
  );
  const runtimeVerifySupported = Boolean(
    isNativeAndroidShell && typeof bridge?.verifyRuntime === 'function'
  );
  const runtimeVerified = Boolean(wineRuntimeAvailable && bridge?.runtimeVerified);
  const runtimeLogsSupported = Boolean(
    isNativeBridge && typeof bridge?.getRuntimeLogs === 'function'
  );

  const { environmentKind, environmentLabel, environmentReason } = classifyEnvironment({
    hostOs,
    isAndroid,
    isNativeAndroidShell,
    isNativeBridge,
    wineRuntimeAvailable,
    isArm64,
    cpuAbiKnown: cpuSource === 'android-native-api',
  });

  // Translation requirements
  const translationRequired = isAndroid || isArm64;
  const translationNote = translationRequired
    ? box64Available || fexAvailable
      ? `Translasi aktif: ${[box64Available && 'Box64', box86Available && 'Box86', fexAvailable && 'FEX-Emu']
          .filter(Boolean)
          .join(', ')}`
      : 'Aplikasi Windows x86/x64 pada Android ARM64 memerlukan translasi CPU (Box64/FEX-Emu untuk 64-bit, Box86 untuk 32-bit).'
    : hostOs === 'Windows'
    ? 'Host Windows terdeteksi, tetapi lingkungan browser tidak dapat mengeksekusi file EXE/MSI.'
    : 'Membutuhkan Android Native Runtime (Wine + translasi CPU) untuk menjalankan biner Windows.';

  // Real missing dependencies list
  const missingDependencies: string[] = [];
  if (!isNativeAndroidShell) {
    missingDependencies.push('ArtDesk / NEXORA Android APK Shell (window.ArtDeskBridge)');
  }
  if (!isNativeBridge) {
    missingDependencies.push('Native WinEngine Bridge (window.ArtDeskWinEngineNative)');
  }
  if (!wineRuntimeAvailable) {
    missingDependencies.push('Wine Compatibility Layer (ARM64/WoW64)');
  }
  const isArm32 =
    !isArm64 &&
    (cpuArch.toLowerCase().includes('armeabi') ||
      cpuArch.toLowerCase().includes('armv7') ||
      cpuArch.toLowerCase().includes('arm32') ||
      cpuArch.toLowerCase().includes('v7a'));
  if (translationRequired && isArm64 && !box64Available && !fexAvailable) {
    missingDependencies.push('Box64 atau FEX-Emu (translasi x86-64 → ARM64)');
  } else if (translationRequired && isArm32 && !box86Available) {
    missingDependencies.push('Box86 (translasi x86 32-bit → ARM32)');
  }
  if (storagePermissionGranted === false) {
    missingDependencies.push('Izin Akses Penyimpanan Android');
  }

  // Honest device compatibility summary
  let deviceCompatibility: DeviceCompatibilityLevel = 'unknown';
  let deviceCompatibilityNote = 'Belum cukup data untuk menentukan kompatibilitas.';

  if (environmentKind === 'unsupported-environment') {
    deviceCompatibility = 'unsupported';
    deviceCompatibilityNote = environmentReason;
  } else if (environmentKind === 'android-native-runtime') {
    if (ramGb != null && ramGb < 4) {
      deviceCompatibility = 'limited';
      deviceCompatibilityNote = `RAM terbatas (${ramGb} GB). Hanya cocok untuk aplikasi Windows ringan.`;
    } else if (translationRequired && !box64Available && !fexAvailable) {
      deviceCompatibility = 'limited';
      deviceCompatibilityNote = 'Wine aktif, tetapi Box64/FEX-Emu belum terpasang untuk biner x86/x64.';
    } else {
      deviceCompatibility = 'compatible';
      deviceCompatibilityNote = 'Runtime native Android dan dependensi utama siap.';
    }
  } else if (environmentKind === 'android-native-shell') {
    deviceCompatibility = 'requires-runtime';
    deviceCompatibilityNote =
      'Perangkat Android terdeteksi, tetapi modul runtime Wine/Box64 belum terpasang.';
  } else {
    deviceCompatibility = 'requires-runtime';
    deviceCompatibilityNote =
      'Berjalan di Browser/Web Preview. Pasang APK ArtDesk / NEXORA untuk menjalankan runtime native.';
  }

  return {
    hostOs,
    environmentKind,
    environmentLabel,
    environmentReason,
    isAndroid,
    isNativeAndroidShell,
    isArm64,
    cpuArch,
    supportedAbis,
    cpuCores,
    cpuSource,
    ramGb,
    availableRamGb,
    ramSource,
    storageTotalGb,
    storageFreeGb,
    storageSource,
    gpuVendor,
    gpuRenderer,
    gpuSource,
    vulkanVersion,
    webgl2Supported,
    webgpuSupported,
    audioInputSupported,
    androidVersion,
    isNativeBridge,
    wineRuntimeAvailable,
    box64Available,
    box86Available,
    fexAvailable,
    vulkanSupported,
    dxvkSupported,
    vkd3dSupported,
    virglSupported,
    storagePermissionGranted,
    runtimeInstallSupported,
    runtimeVerifySupported,
    runtimeVerified,
    runtimeLogsSupported,
    translationRequired,
    translationNote,
    missingDependencies,
    deviceCompatibility,
    deviceCompatibilityNote,
    engineStorageUsedBytes: (() => {
      try {
        const proc = bridge?.getEngineProcessStatus?.();
        if (proc && typeof proc.storageUsedBytes === 'number' && Number.isFinite(proc.storageUsedBytes)) {
          return proc.storageUsedBytes;
        }
      } catch {
        // ignore
      }
      return null;
    })(),
    engineCacheBytes: (() => {
      try {
        const prof = bridge?.getHardwareProfile?.();
        if (prof && typeof prof.cacheSizeBytes === 'number' && Number.isFinite(prof.cacheSizeBytes)) {
          return prof.cacheSizeBytes;
        }
      } catch {
        // ignore
      }
      return null;
    })(),
    deviceModel: (() => {
      try {
        const prof = bridge?.getHardwareProfile?.();
        if (prof && typeof prof.deviceModel === 'string' && prof.deviceModel.trim()) {
          return prof.deviceModel.trim();
        }
      } catch {
        // ignore
      }
      return null;
    })(),
    thermalStatus: (() => {
      try {
        const prof = bridge?.getHardwareProfile?.();
        if (prof && typeof prof.thermalStatus === 'string' && prof.thermalStatus.trim()) {
          return prof.thermalStatus.trim();
        }
      } catch {
        // ignore
      }
      return null;
    })(),
    androidSdk: (() => {
      try {
        const prof = bridge?.getHardwareProfile?.();
        if (prof && typeof prof.androidSdk === 'number' && Number.isFinite(prof.androidSdk)) {
          return prof.androidSdk;
        }
      } catch {
        // ignore
      }
      return null;
    })(),
    checkedAt: Date.now(),
  };
}

export function evaluateDeviceCompatibility(
  hw: HardwareProbeResult,
  appFormat?: 'exe' | 'msi' | 'zip'
): CompatibilityCheckReport {
  const items: CompatibilityCheckItem[] = [];

  // 1. Device & Host Environment
  items.push({
    id: 'env',
    label: 'Lingkungan & Perangkat',
    status:
      hw.environmentKind === 'android-native-runtime'
        ? 'pass'
        : hw.environmentKind === 'unsupported-environment'
        ? 'fail'
        : 'warn',
    value: hw.environmentLabel,
    detail: `${hw.hostOs} · ${hw.androidVersion}. ${hw.environmentReason}`,
  });

  // 2. Native Runtime
  items.push({
    id: 'runtime',
    label: 'Android Native Runtime (Wine)',
    status: hw.wineRuntimeAvailable ? (hw.runtimeVerified ? 'pass' : 'warn') : 'fail',
    value: hw.wineRuntimeAvailable
      ? hw.runtimeVerified
        ? 'Terpasang & Terverifikasi'
        : 'Terpasang (Belum Diuji)'
      : hw.isNativeAndroidShell
      ? 'Engine Not Installed'
      : 'Runtime Required',
    detail: hw.wineRuntimeAvailable
      ? 'Bridge native Windows Engine dan modul Wine aktif.'
      : 'Belum ada runtime Wine native yang terhubung.',
  });

  // 3. CPU Architecture & Translation
  const isArm32Cpu =
    !hw.isArm64 &&
    (hw.cpuArch.toLowerCase().includes('armeabi') ||
      hw.cpuArch.toLowerCase().includes('armv7') ||
      hw.cpuArch.toLowerCase().includes('arm32') ||
      hw.cpuArch.toLowerCase().includes('v7a'));
  const cpuOk =
    !hw.translationRequired ||
    (hw.isArm64
      ? Boolean(hw.box64Available || hw.fexAvailable)
      : isArm32Cpu
      ? Boolean(hw.box86Available)
      : true);
  items.push({
    id: 'cpu',
    label: 'Arsitektur CPU & Translasi x86/x64',
    status:
      hw.environmentKind === 'unsupported-environment'
        ? 'fail'
        : cpuOk && hw.isArm64
        ? 'pass'
        : 'warn',
    value: hw.cpuArch,
    detail: hw.translationNote,
  });

  // 4. Dependencies
  items.push({
    id: 'deps',
    label: 'Dependensi Kompatibilitas',
    status: hw.missingDependencies.length === 0 ? 'pass' : 'warn',
    value:
      hw.missingDependencies.length === 0
        ? 'Lengkap'
        : `${hw.missingDependencies.length} belum tersedia`,
    detail:
      hw.missingDependencies.length === 0
        ? 'Semua dependensi utama telah terdeteksi.'
        : hw.missingDependencies.join('; '),
  });

  // 5. Memory (RAM)
  items.push({
    id: 'ram',
    label: 'Memori (RAM)',
    status:
      hw.ramGb == null
        ? 'warn'
        : hw.ramGb >= 4
        ? 'pass'
        : 'warn',
    value:
      hw.ramGb == null
        ? 'Not Available'
        : hw.availableRamGb != null
        ? `${hw.availableRamGb} / ${hw.ramGb} GB`
        : `~${hw.ramGb} GB (${hw.ramSource === 'android-native-api' ? 'Native' : 'Web Est.'})`,
    detail:
      hw.ramGb == null
        ? 'Browser atau API perangkat tidak mengekspos kapasitas RAM sebenarnya.'
        : hw.ramGb < 4
        ? 'RAM di bawah 4 GB — risiko crash tinggi pada aplikasi Windows berat.'
        : 'Kapasitas RAM memenuhi batas minimum container.',
  });

  // 6. Storage
  items.push({
    id: 'storage',
    label: 'Penyimpanan Tersedia',
    status:
      hw.storageFreeGb == null
        ? 'warn'
        : hw.storageFreeGb >= 4
        ? 'pass'
        : hw.storageFreeGb >= 1
        ? 'warn'
        : 'fail',
    value:
      hw.storageFreeGb == null
        ? 'Not Available'
        : hw.storageTotalGb != null
        ? `${hw.storageFreeGb} / ${hw.storageTotalGb} GB`
        : `${hw.storageFreeGb} GB bebas`,
    detail:
      hw.storageFreeGb == null
        ? 'Kapasitas penyimpanan perangkat tidak dibuka oleh browser.'
        : hw.storageFreeGb < 4
        ? 'Disarankan minimal 4 GB ruang kosong untuk Wine prefix & dependensi.'
        : 'Ruang penyimpanan memadai.',
  });

  // 7. Permissions
  items.push({
    id: 'permissions',
    label: 'Izin Akses Penyimpanan',
    status:
      hw.storagePermissionGranted === true
        ? 'pass'
        : hw.storagePermissionGranted === false
        ? 'fail'
        : 'warn',
    value:
      hw.storagePermissionGranted === true
        ? 'Diizinkan'
        : hw.storagePermissionGranted === false
        ? 'Ditolak / Belum Diberikan'
        : 'Not Available',
    detail:
      hw.storagePermissionGranted === null
        ? 'Pemeriksaan izin penyimpanan hanya tersedia pada APK Android native.'
        : hw.storagePermissionGranted
        ? 'Akses penyimpanan untuk membaca installer diizinkan.'
        : 'Berikan izin penyimpanan Android sebelum menjalankan installer.',
  });

  // 8. App Format Support
  items.push({
    id: 'format',
    label: 'Validasi Format Aplikasi',
    status: 'pass',
    value: appFormat ? appFormat.toUpperCase() : 'EXE / MSI / ZIP',
    detail: 'Pemeriksaan signature magic-bytes PE/MZ (EXE), OLE (MSI), dan PK (ZIP) siap digunakan secara lokal.',
  });

  let overallStatus: CompatibilityCheckReport['overallStatus'] = 'runtime-required';
  if (hw.environmentKind === 'unsupported-environment') {
    overallStatus = 'unsupported';
  } else if (hw.environmentKind === 'android-native-runtime') {
    const anyFail = items.some((i) => i.status === 'fail');
    overallStatus = anyFail ? 'failed' : 'ready';
  } else if (hw.environmentKind === 'android-native-shell') {
    overallStatus = 'engine-not-installed';
  } else {
    overallStatus = 'runtime-required';
  }

  const ok = overallStatus === 'ready';
  const summary =
    overallStatus === 'ready'
      ? `Perangkat siap menjalankan runtime Wine/Box64 pada ${hw.hostOs} (${hw.cpuArch}).`
      : overallStatus === 'unsupported'
      ? `Perangkat tidak didukung: ${hw.environmentReason}`
      : overallStatus === 'engine-not-installed'
      ? 'APK Android terdeteksi, tetapi modul runtime Wine / Box64 belum terpasang di perangkat.'
      : overallStatus === 'failed'
      ? `Pemeriksaan kompatibilitas gagal pada beberapa prasyarat (${hw.missingDependencies.join(', ') || 'cek detail item'}).`
      : `Berjalan pada ${hw.environmentLabel}. Native Windows Runtime belum tersedia di lingkungan ini.`;

  return {
    ok,
    overallStatus,
    summary,
    checkedAt: Date.now(),
    items,
  };
}

export async function verifyNativeRuntime(): Promise<{ ok: boolean; message: string }> {
  const bridge = getWinBridge();
  if (!hasAnyNativeBridge() || !bridge) {
    return {
      ok: false,
      message:
        'Verifikasi tidak dapat dilakukan karena aplikasi tidak berjalan di Android Native Runtime.',
    };
  }
  if (!bridge.wineEngineAvailable) {
    return {
      ok: false,
      message: 'Modul Wine belum terpasang pada APK Android ini.',
    };
  }
  if (typeof bridge.verifyRuntime !== 'function') {
    return {
      ok: false,
      message: 'Bridge native tidak menyediakan fungsi verifyRuntime() untuk pengujian otomatis.',
    };
  }
  try {
    const res = await bridge.verifyRuntime();
    return {
      ok: Boolean(res?.ok),
      message:
        res?.message ||
        (res?.ok ? 'Runtime native berhasil diverifikasi.' : 'Verifikasi runtime native gagal.'),
    };
  } catch (err) {
    return {
      ok: false,
      message: `Gagal menjalankan verifikasi runtime: ${(err as Error).message}`,
    };
  }
}

export async function installNativeRuntimePackage(
  packageId: string
): Promise<{ ok: boolean; message: string }> {
  const bridge = getWinBridge();
  if (!hasAnyNativeBridge() || !bridge || typeof bridge.installRuntimePackage !== 'function') {
    return {
      ok: false,
      message:
        'Instalasi paket runtime hanya tersedia pada APK ArtDesk / NEXORA yang menyertakan downloader native window.ArtDeskWinEngineNative.',
    };
  }
  try {
    const res = await bridge.installRuntimePackage(packageId);
    return {
      ok: Boolean(res?.ok),
      message: res?.ok
        ? `Paket "${packageId}" berhasil dipasang melalui Runtime Manager native.`
        : res?.error || `Gagal memasang paket "${packageId}".`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Error saat memasang "${packageId}": ${(err as Error).message}`,
    };
  }
}

export async function requestNativeStoragePermission(): Promise<{
  ok: boolean;
  message: string;
}> {
  const bridge = getWinBridge();
  if (!hasAnyNativeBridge() || !bridge || typeof bridge.requestStoragePermission !== 'function') {
    return {
      ok: false,
      message: 'Permintaan izin penyimpanan hanya tersedia di dalam APK Android native.',
    };
  }
  try {
    const granted = await bridge.requestStoragePermission();
    return {
      ok: Boolean(granted),
      message: granted
        ? 'Izin penyimpanan Android diberikan.'
        : 'Izin penyimpanan ditolak oleh pengguna.',
    };
  } catch (err) {
    return {
      ok: false,
      message: `Gagal meminta izin penyimpanan: ${(err as Error).message}`,
    };
  }
}

export function fetchNativeRuntimeLogs(): string[] {
  const bridge = getWinBridge();
  if (!bridge || typeof bridge.getRuntimeLogs !== 'function') return [];
  try {
    const raw = bridge.getRuntimeLogs();
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((line): line is string => typeof line === 'string' && line.trim().length > 0);
  } catch {
    return [];
  }
}

/**
 * Validates an imported Windows executable (.exe), installer (.msi), or archive (.zip)
 * by reading its real binary magic header bytes:
 * - EXE: 4D 5A ("MZ")
 * - MSI: D0 CF 11 E0 (OLE Compound File)
 * - ZIP: 50 4B 03 04 / 05 06 / 07 08 ("PK")
 */
export async function validateWindowsBinary(file: File): Promise<{
  kind: 'exe' | 'msi' | 'zip' | 'file';
  headerValid: boolean;
  headerNote: string;
}> {
  const lower = file.name.toLowerCase();
  const isExe = lower.endsWith('.exe');
  const isMsi = lower.endsWith('.msi');
  const isZip = lower.endsWith('.zip');

  if (!isExe && !isMsi && !isZip) {
    return {
      kind: 'file',
      headerValid: false,
      headerNote: 'Format tidak didukung. Pilih file .exe, .msi, atau .zip.',
    };
  }

  if (file.size === 0) {
    return {
      kind: isExe ? 'exe' : isMsi ? 'msi' : 'zip',
      headerValid: false,
      headerNote: 'File kosong (0 byte) — file rusak atau tidak terbaca.',
    };
  }

  try {
    const slice = await file.slice(0, 8).arrayBuffer();
    const bytes = new Uint8Array(slice);
    if (isExe) {
      const validMZ = bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a;
      return {
        kind: 'exe',
        headerValid: validMZ,
        headerNote: validMZ
          ? 'Header PE/MZ valid terdeteksi'
          : 'Header EXE tidak valid (tanda tangan MZ tidak ditemukan — file mungkin rusak atau salah ekstensi)',
      };
    }
    if (isMsi) {
      const validOle =
        bytes.length >= 4 &&
        bytes[0] === 0xd0 &&
        bytes[1] === 0xcf &&
        bytes[2] === 0x11 &&
        bytes[3] === 0xe0;
      return {
        kind: 'msi',
        headerValid: validOle,
        headerNote: validOle
          ? 'Header installer MSI/OLE valid terdeteksi'
          : 'Header MSI tidak valid (tanda tangan OLE tidak ditemukan)',
      };
    }
    const validZip =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
    return {
      kind: 'zip',
      headerValid: validZip,
      headerNote: validZip
        ? 'Header arsip ZIP (PK) valid terdeteksi'
        : 'Header ZIP tidak valid (tanda tangan PK tidak ditemukan)',
    };
  } catch {
    return {
      kind: isExe ? 'exe' : isMsi ? 'msi' : 'zip',
      headerValid: false,
      headerNote: 'Gagal membaca byte header file.',
    };
  }
}

export function attemptNativeExeLaunch(
  containerId: string,
  path: string
): { launched: boolean; reason: string } {
  const bridge = getWinBridge();
  if (hasAnyNativeBridge() && bridge?.wineEngineAvailable && bridge.startEngine && !bridge.runWindowsExecutable) {
    void bridge.startEngine({
      mode: 'winlator',
      renderer: 'wined3d',
      box64Preset: 'compatibility',
      exePath: path || '',
      lowResourceMode: false,
      translator: 'box64',
    });
    return {
      launched: true,
      reason: 'Perintah Winlator (WineD3D / Box64 Compatibility) dikirim ke bridge native.',
    };
  }
  if (hasAnyNativeBridge() && bridge?.wineEngineAvailable && bridge.runWindowsExecutable) {
    const res = bridge.runWindowsExecutable(containerId, path);
    if (res.ok) {
      return {
        launched: true,
        reason: 'Berhasil dijalankan melalui Android Native Runtime (Wine/Box64).',
      };
    }
    return { launched: false, reason: res.error || 'Engine native gagal menjalankan executable.' };
  }
  if (hasAnyNativeBridge()) {
    return {
      launched: false,
      reason:
        'APK Android terdeteksi, tetapi modul native Wine/Box64 belum terpasang. Aplikasi tidak dapat dijalankan.',
    };
  }
  return {
    launched: false,
    reason:
      'Lingkungan ini adalah Browser/Web Preview, bukan Android Native Runtime. Pasang APK ArtDesk / NEXORA dengan modul Wine/Box64 untuk menjalankan biner Windows.',
  };
}
