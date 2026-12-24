export type WindowsProfileVersion = 'win7' | 'win8' | 'win10' | 'win11';

export type GraphicsRenderer =
  | 'wined3d'
  | 'opengles'
  | 'vulkan'
  | 'virgl'
  | 'dxvk'
  | 'vkd3d-proton';

export type PerformanceProfile =
  | 'performance'
  | 'balanced'
  | 'battery-saver'
  | 'low-end';

export type HostOs = 'Android' | 'Windows' | 'Linux' | 'macOS' | 'iOS' | 'Unknown';

export type RuntimeEnvironmentKind =
  | 'android-native-runtime'
  | 'android-native-shell'
  | 'browser-sandbox'
  | 'web-preview'
  | 'unsupported-environment';

export type EngineStatus =
  | 'engine-ready'
  | 'runtime-required'
  | 'engine-not-installed'
  | 'compatibility-failed'
  | 'unsupported-device'
  | 'checking'
  | 'disabled';

export type DataSourceKind = 'android-native-api' | 'web-api' | 'unavailable';

export type DeviceCompatibilityLevel =
  | 'compatible'
  | 'limited'
  | 'requires-runtime'
  | 'unsupported'
  | 'unknown';

export interface CompatibilityCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  value: string;
  detail: string;
}

export interface CompatibilityCheckReport {
  ok: boolean;
  overallStatus: 'ready' | 'runtime-required' | 'engine-not-installed' | 'failed' | 'unsupported';
  summary: string;
  checkedAt: number;
  items: CompatibilityCheckItem[];
}

export interface VirtualFileEntry {
  id: string;
  name: string;
  path: string; // e.g., C:\Downloads\setup.exe
  size: number;
  kind: 'exe' | 'msi' | 'zip' | 'dll' | 'file' | 'folder';
  headerValid?: boolean;
  headerNote?: string;
  addedAt: number;
}

export interface KeyValueEntry {
  id: string;
  key: string;
  value: string;
}

export interface WinContainer {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  status: 'stopped' | 'ready' | 'running' | 'error';
  windowsVersion: WindowsProfileVersion;
  renderer: GraphicsRenderer;
  resolution: string; // e.g., '1280x720'
  graphicsQuality: 'low' | 'medium' | 'high';
  vsync: boolean;
  fpsLimit: 30 | 60 | 90 | 120;
  cpuCores: number;
  ramLimitMb: number;
  performanceProfile: PerformanceProfile;
  audioEnabled: boolean;
  micEnabled: boolean;
  volumePercent: number;
  audioDevice: string;
  driveMappings: KeyValueEntry[];
  registry: KeyValueEntry[];
  envVars: KeyValueEntry[];
  dllOverrides: KeyValueEntry[];
  virtualFiles: VirtualFileEntry[];
}

export interface EngineLogEntry {
  id: string;
  level: 'info' | 'warn' | 'error';
  source: string;
  message: string;
  timestamp: number;
}

export interface EngineDependencyItem {
  id: string;
  name: string;
  category: 'Wine' | 'Translation' | 'Graphics' | 'Audio' | 'Runtime';
  version: string;
  description: string;
  officialSource: string;
  installed: boolean; // Reflects real native bridge detection only
  availability: 'native-only' | 'coming-soon';
}

export interface HardwareProbeResult {
  hostOs: HostOs;
  environmentKind: RuntimeEnvironmentKind;
  environmentLabel: string;
  environmentReason: string;
  isAndroid: boolean;
  isNativeAndroidShell: boolean;
  isArm64: boolean;
  cpuArch: string;
  supportedAbis: string[];
  cpuCores: number | null;
  cpuSource: DataSourceKind;
  ramGb: number | null; // Total RAM (null if unavailable — never fabricated)
  availableRamGb: number | null; // Available RAM from Android Native API only
  ramSource: DataSourceKind;
  storageTotalGb: number | null;
  storageFreeGb: number | null;
  storageSource: DataSourceKind;
  gpuVendor: string;
  gpuRenderer: string;
  gpuSource: DataSourceKind;
  vulkanVersion: string | null;
  webgl2Supported: boolean;
  webgpuSupported: boolean;
  audioInputSupported: boolean;
  androidVersion: string;
  isNativeBridge: boolean;
  wineRuntimeAvailable: boolean;
  box64Available: boolean;
  box86Available: boolean;
  fexAvailable: boolean;
  vulkanSupported: boolean;
  dxvkSupported: boolean;
  vkd3dSupported: boolean;
  virglSupported: boolean;
  storagePermissionGranted: boolean | null;
  runtimeInstallSupported: boolean;
  runtimeVerifySupported: boolean;
  runtimeVerified: boolean;
  runtimeLogsSupported: boolean;
  translationRequired: boolean;
  translationNote: string;
  missingDependencies: string[];
  deviceCompatibility: DeviceCompatibilityLevel;
  deviceCompatibilityNote: string;
  engineStorageUsedBytes?: number | null;
  engineCacheBytes?: number | null;
  deviceModel?: string | null;
  thermalStatus?: string | null;
  androidSdk?: number | null;
  checkedAt: number;
}

export type EngineProcessState =
  | 'stopped'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'error';

export interface EngineProcessSnapshot {
  running: boolean;
  status: EngineProcessState;
  pid: string | null;
  startedAt: number | null;
  uptimeSeconds: number;
  version: string;
  translator: string;
  lowResourceMode: boolean;
  storageUsedBytes: number | null;
  cacheSizeBytes: number | null;
  totalRamMb: number | null;
  availableRamMb: number | null;
  lowMemory: boolean;
}

export interface EngineUpdateCheckResult {
  status: 'idle' | 'up-to-date' | 'update-available' | 'repository-unconfigured' | 'not-installed' | 'error';
  installedVersion: string;
  latestVersion: string | null;
  repositoryName: string | null;
  message: string;
  checkedAt: number;
}

export type AdaptiveEngineMode = 'low' | 'balanced' | 'performance' | 'ultra';

export interface AdaptiveModeSpec {
  id: AdaptiveEngineMode;
  label: string;
  ramRangeLabel: string;
  summary: string;
  resolution: string;
  fpsLimit: 30 | 60 | 90 | 120;
  graphicsQuality: 'low' | 'medium' | 'high';
  preferredRenderer: GraphicsRenderer;
  maxRamRatio: number;
  maxRamCapMb: number;
  cpuCoreCap: number;
  powerSaver: boolean;
  minimizeBackground: boolean;
  wineDebugLevel: string;
  safeFreeRamMinMb: number;
}

export interface FeatureAvailabilityItem {
  id: string;
  label: string;
  status: 'supported' | 'limited' | 'disabled';
  reason: string;
}

export interface CompatibleAppCategory {
  id: string;
  name: string;
  examples: string;
  status: 'compatible' | 'limited' | 'unsupported';
  minRamGb: number;
  note: string;
}

export interface UniversalDeviceProfile {
  androidApiLevel: number | null;
  androidSupported: boolean;
  androidSupportNote: string;
  cpuTier: 'arm64' | 'arm32' | 'x86_64' | 'x86' | 'unknown';
  cpuCompatible: boolean;
  cpuNote: string;
  gpuTier: 'vulkan-modern' | 'vulkan-basic' | 'gles-only' | 'unknown';
  gpuSupportLabel: string;
  recommendedMode: AdaptiveEngineMode;
  modeReason: string;
  meetsMinimumRequirements: boolean;
  blockers: string[];
  solutions: string[];
  recommendedConfig: {
    resolution: string;
    fpsLimit: 30 | 60 | 90 | 120;
    ramLimitMb: number;
    osReservedRamMb: number;
    cpuCores: number;
    renderer: GraphicsRenderer;
    powerSaver: boolean;
    minimizeBackground: boolean;
    graphicsQuality: 'low' | 'medium' | 'high';
    safeFreeRamMinMb: number;
  };
  features: FeatureAvailabilityItem[];
  appCategories: CompatibleAppCategory[];
}

export interface CloudPcProfile {
  label: string;
  host: string;
  protocol: 'RDP' | 'Moonlight' | 'Parsec' | 'Cloud PC URL';
}

export const PREFIX_DIRECTORIES = [
  'C:\\',
  'C:\\Program Files',
  'C:\\Program Files (x86)',
  'C:\\Users\\ArtDesk',
  'C:\\Windows',
  'C:\\Windows\\System32',
  'C:\\Temp',
  'C:\\Downloads',
] as const;

export const ENGINE_DEPENDENCIES: EngineDependencyItem[] = [
  {
    id: 'dep-wine',
    name: 'Wine Compatibility Layer',
    category: 'Wine',
    version: '9.x (ARM64/x86_64)',
    description: 'Translates Windows API calls into POSIX calls without a Windows license.',
    officialSource: 'https://www.winehq.org/',
    installed: false,
    availability: 'native-only',
  },
  {
    id: 'dep-box64',
    name: 'Box64',
    category: 'Translation',
    version: '0.3.x',
    description: 'Executes Linux x86-64 binaries on ARM64 Android devices.',
    officialSource: 'https://github.com/ptitSeb/box64',
    installed: false,
    availability: 'native-only',
  },
  {
    id: 'dep-box86',
    name: 'Box86',
    category: 'Translation',
    version: '0.3.x',
    description: 'Optional 32-bit x86 translation layer for legacy applications.',
    officialSource: 'https://github.com/ptitSeb/box86',
    installed: false,
    availability: 'coming-soon',
  },
  {
    id: 'dep-fex',
    name: 'FEX-Emu',
    category: 'Translation',
    version: 'Experimental',
    description: 'Alternative x86/x86-64 emulator for modern ARM64 chips.',
    officialSource: 'https://fex-emu.com/',
    installed: false,
    availability: 'coming-soon',
  },
  {
    id: 'dep-dxvk',
    name: 'DXVK',
    category: 'Graphics',
    version: '2.x',
    description: 'Translates Direct3D 9/10/11 to Vulkan when supported by GPU drivers.',
    officialSource: 'https://github.com/doitsujin/dxvk',
    installed: false,
    availability: 'native-only',
  },
  {
    id: 'dep-vkd3d',
    name: 'VKD3D-Proton',
    category: 'Graphics',
    version: '2.x',
    description: 'Translates Direct3D 12 to Vulkan (requires modern Vulkan 1.3 drivers).',
    officialSource: 'https://github.com/HansKristian-Work/vkd3d-proton',
    installed: false,
    availability: 'coming-soon',
  },
  {
    id: 'dep-audio',
    name: 'PulseAudio / Oboe Bridge',
    category: 'Audio',
    version: 'Android native',
    description: 'Routes container audio output and optional microphone capture.',
    officialSource: 'https://github.com/google/oboe',
    installed: false,
    availability: 'native-only',
  },
  {
    id: 'dep-runtime',
    name: 'Visual C++ & .NET Mono Runtime',
    category: 'Runtime',
    version: 'Wine Mono / Gecko',
    description: 'Open-source compatibility runtimes for Windows apps inside Wine.',
    officialSource: 'https://github.com/wine-mono/wine-mono',
    installed: false,
    availability: 'native-only',
  },
];

/* -------------------------------------------------------------------------- */
/*  ALL-IN-ONE WINDOWS ENGINE INSTALLER & AUTOMATIC DEPENDENCY MANAGER TYPES  */
/* -------------------------------------------------------------------------- */

export type BundleInstallMode = 'online' | 'offline';

export type BundleComponentId =
  | 'wine-core'
  | 'box64'
  | 'box86'
  | 'fex-emu'
  | 'arm64-compat'
  | 'graphics-bridge'
  | 'audio-bridge'
  | 'dxvk'
  | 'vkd3d-proton'
  | 'vulkan-support'
  | 'runtime-libs'
  | 'wine-mono'
  | 'wine-gecko'
  | 'dependency-packages'
  | 'container-manager'
  | 'windows-env-config';

export type TranslatorEngineChoice = 'box64' | 'fex-emu';

export type RuntimeBundleId =
  | 'base-bundle'
  | 'graphics-extension'
  | 'compat-32bit'
  | 'alt-engine-fex';

export interface ManifestBundleEntry {
  id: RuntimeBundleId;
  name: string;
  version: string;
  kind: 'base' | 'graphics' | 'compat32' | 'alt-engine';
  description: string;
  downloadUrl: string | null;
  fileSizeBytes: number | null;
  sha256: string | null;
  archiveFormat: 'tar.gz' | 'tar.xz' | 'zip' | 'none';
  includes: BundleComponentId[];
  supportedArchitectures: string[];
  optional: boolean;
  mutuallyExclusiveWith: string | null;
  compatibilityNote: string;
}

export interface UnifiedPipelineStep {
  index: number;
  label: string;
  status: 'pending' | 'running' | 'pass' | 'fail' | 'skipped' | 'paused';
  detail: string;
}

export interface AdaptivePerformanceProfile {
  totalRamMb: number | null;
  osReservedRamMb: number;
  maxSafeRamLimitMb: number;
  recommendedRamLimitMb: number;
  recommendedResolution: string;
  recommendedFpsLimit: 30 | 60 | 90 | 120;
  recommendedRenderer: GraphicsRenderer;
  thermalGuard: 'normal' | 'light' | 'moderate' | 'throttled' | 'unknown';
  cacheSizeBytes: number;
}

export type CanonicalEngineInstallStatus =
  | 'Belum Diunduh'
  | 'Sedang Mengunduh'
  | 'Sedang Menginstal'
  | 'Konfigurasi'
  | 'Terpasang'
  | 'Gagal';

export type InstallerDiagnosticCategory =
  | 'network'
  | 'http'
  | 'checksum'
  | 'extraction'
  | 'permission'
  | 'architecture'
  | 'exec'
  | 'timeout'
  | 'missing'
  | 'repo-missing';

export interface InstallerDiagnosticEntry {
  componentId: string;
  componentName: string;
  repositoryUrl: string | null;
  httpStatus: number | null;
  errorCategory: InstallerDiagnosticCategory | string;
  message: string;
  retryCount: number;
  timestamp: number;
}

export interface ComponentSelfTestResult {
  componentId?: string;
  label: string;
  passed: boolean;
  errorCategory?: string | null;
  reason?: string;
  output?: string;
  exitCode?: number | null;
  binaryPath?: string | null;
  elfMachine?: string | null;
  libraryPath?: string | null;
  command?: string | null;
  durationMs?: number | null;
}

export interface InstallerDiagnosticsSummary {
  activeRepositoryUrl?: string | null;
  abi?: string | null;
  storageDir?: string | null;
  targetSdkVersion?: number | null;
  filesDirExecRestricted?: boolean;
  diagnostics?: InstallerDiagnosticEntry[];
  detailedTests?: Record<string, ComponentSelfTestResult>;
}

export type ComponentCompatibilityStatus =
  | 'verified'
  | 'source-only'
  | 'requires-custom-repo'
  | 'unsupported';

export type ComponentPackageType =
  | 'prebuilt-runtime'
  | 'prebuilt-windows-dll'
  | 'source-archive'
  | 'builtin-config';

export interface RepositoryComponentManifestEntry {
  id: BundleComponentId;
  name: string;
  version: string;
  category:
    | 'Core Engine'
    | 'CPU Translation'
    | 'Compatibility'
    | 'Graphics'
    | 'Audio'
    | 'Libraries'
    | 'Environment';
  downloadUrl: string | null;
  officialSource: string;
  supportedArchitectures: string[];
  fileSizeBytes: number | null; // null = Unknown until server responds with Content-Length
  sha256: string | null; // null = not published by upstream
  minAndroidVersion: string;
  minSdkVersion: number;
  dependencies: BundleComponentId[];
  license: string;
  archiveFormat: 'tar.gz' | 'tar.xz' | 'zip' | 'none';
  packageType: ComponentPackageType;
  installSubdir: string;
  required: boolean;
  compatibilityStatus: ComponentCompatibilityStatus;
  compatibilityNote: string;
  bundleId?: RuntimeBundleId | null;
  translationEngine?: 'box64' | 'fex-emu' | 'box86' | 'none';
}

export interface RepositoryManifest {
  schema: 'artdesk-winengine-repo-v1' | 'artdesk-winengine-repo-v2';
  repositoryName: string;
  updatedAt: string;
  notes?: string;
  bundles?: ManifestBundleEntry[];
  components: RepositoryComponentManifestEntry[];
}

export type BundleComponentDecision = 'required' | 'recommended' | 'optional' | 'skipped';

export type BundleComponentStatus =
  | 'pending'
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'verifying'
  | 'installing'
  | 'configuring'
  | 'installed'
  | 'cached'
  | 'skipped'
  | 'unsupported'
  | 'corrupted'
  | 'failed'
  | 'rolled-back';

export interface BundleComponentSpec {
  id: BundleComponentId;
  name: string;
  category:
    | 'Core Engine'
    | 'CPU Translation'
    | 'Compatibility'
    | 'Graphics'
    | 'Audio'
    | 'Libraries'
    | 'Environment';
  version: string;
  sizeMb: number; // 0 when fileSizeBytes is null/unknown
  fileSizeBytes: number | null;
  downloadUrl: string | null;
  supportedArchitectures: string[];
  minAndroidVersion: string;
  minSdkVersion: number;
  dependencies: BundleComponentId[];
  license: string;
  archiveFormat: 'tar.gz' | 'tar.xz' | 'zip' | 'none';
  packageType: ComponentPackageType;
  compatibilityStatus: ComponentCompatibilityStatus;
  compatibilityNote: string;
  chunkId: 'chunk-core' | 'chunk-translation' | 'chunk-graphics-audio' | 'chunk-environment';
  description: string;
  officialSource: string;
  sha256Expected: string | null;
  requiresRoot: false;
  targetAbi: 'arm64-v8a' | 'universal' | 'arm64-or-x86';
  bundleId?: RuntimeBundleId | null;
  translationEngine?: 'box64' | 'fex-emu' | 'box86' | 'none';
}

export interface BundleComponentState extends BundleComponentSpec {
  decision: BundleComponentDecision;
  decisionReason: string;
  status: BundleComponentStatus;
  progressPct: number;
  downloadedBytes?: number;
  totalBytes?: number | null;
  checksumVerified: boolean;
  cached: boolean;
  error?: string;
}

export interface BundleChunkGroup {
  id: 'chunk-core' | 'chunk-translation' | 'chunk-graphics-audio' | 'chunk-environment';
  order: number;
  label: string;
  description: string;
  totalSizeMb: number;
  componentIds: BundleComponentId[];
  status: 'pending' | 'downloading' | 'installing' | 'completed' | 'skipped' | 'failed';
}

export interface AutoDeviceConfigProfile {
  profileId: string;
  profileLabel: string;
  androidVersion: string;
  cpuArch: string;
  isArm64: boolean;
  gpuSummary: string;
  ramSummary: string;
  storageSummary: string;
  vulkanAvailable: boolean;
  includeBox64: boolean;
  includeBox86: boolean;
  includeDxvk: boolean;
  includeVulkanIcd: boolean;
  skipX86Packages: boolean;
  recommendedRenderer: GraphicsRenderer;
  storageDir: string;
  cacheDir: string;
  rationale: string[];
}

export interface BundleInstallPlan {
  mode: BundleInstallMode;
  components: BundleComponentState[];
  chunks: BundleChunkGroup[];
  activeComponentCount: number;
  skippedComponentCount: number;
  alreadyInstalledCount: number;
  totalDownloadMb: number;
  estimatedDiskMb: number;
  requiresConsent: boolean;
  generatedAt: number;
}

export type BundleInstallPhase =
  | 'idle'
  | 'checking-compatibility'
  | 'configuring-device'
  | 'awaiting-consent'
  | 'preparing-storage'
  | 'downloading'
  | 'verifying'
  | 'installing'
  | 'configuring-runtime'
  | 'running-diagnostics'
  | 'paused'
  | 'cancelled'
  | 'rolling-back'
  | 'rolled-back'
  | 'runtime-unavailable'
  | 'failed'
  | 'ready';

export interface BundleProgressState {
  phase: BundleInstallPhase;
  statusLabel: CanonicalEngineInstallStatus;
  mode: BundleInstallMode;
  downloadPct: number | null; // null when total file size is Unknown
  installPct: number;
  currentComponentId: BundleComponentId | null;
  currentComponentName: string | null;
  downloadSpeedBytesPerSec: number | null;
  etaSeconds: number | null;
  downloadedBytes: number;
  totalBytes: number | null; // null = Unknown (server omitted Content-Length)
  downloadedMb: number;
  totalDownloadMb: number;
  supportsRange: boolean;
  message: string;
  errorDetail: string | null;
  activeRepositoryUrl?: string | null;
  diagnostics?: InstallerDiagnosticEntry[];
  nativeExecutorAttached: boolean;
  startedAt: number | null;
  updatedAt: number;
  steps?: UnifiedPipelineStep[];
}

export interface RollbackSnapshot {
  id: string;
  createdAt: number;
  previousEngineEnabled: boolean;
  previousComponentIds: BundleComponentId[];
  note: string;
}

export interface PostInstallTestItem {
  id: 'dependencies' | 'wine' | 'box64' | 'box86' | 'integration' | 'graphics' | 'audio' | 'container';
  label: string;
  required: boolean;
  status: 'pass' | 'fail' | 'skipped' | 'unavailable' | 'pending';
  detail: string;
  durationMs: number | null;
}

export interface PostInstallReport {
  overallReady: boolean;
  verdictLabel: 'ENGINE READY' | 'RUNTIME REQUIRED' | 'DIAGNOSTICS FAILED' | 'NOT TESTED';
  summary: string;
  testedAt: number;
  items: PostInstallTestItem[];
}

export interface OfflineBundleManifest {
  schema: 'artdesk-winengine-bundle-v1';
  generatedAt: number;
  deviceConfig: AutoDeviceConfigProfile;
  totalDownloadMb: number;
  estimatedDiskMb: number;
  requiresRoot: false;
  chunks: Array<{
    id: string;
    order: number;
    label: string;
    totalSizeMb: number;
    componentIds: BundleComponentId[];
  }>;
  packages: Array<{
    id: BundleComponentId;
    name: string;
    version: string;
    sizeMb: number;
    officialSource: string;
    targetAbi: string;
    decision: BundleComponentDecision;
    sha256Expected: string | null;
  }>;
}
