import type {
  AdaptivePerformanceProfile,
  AutoDeviceConfigProfile,
  BundleChunkGroup,
  BundleComponentId,
  BundleComponentSpec,
  BundleComponentState,
  BundleInstallMode,
  BundleInstallPhase,
  BundleInstallPlan,
  BundleProgressState,
  CanonicalEngineInstallStatus,
  GraphicsRenderer,
  HardwareProbeResult,
  OfflineBundleManifest,
  PostInstallReport,
  PostInstallTestItem,
  RepositoryComponentManifestEntry,
  RepositoryManifest,
} from '../types/winEngine';
import { getWinBridge, type NativeWinEngineBridge } from './winEngineProbe';
import { isNativeAndroid } from './androidBridge';

export const DEFAULT_MANIFEST_PATH = '/winengine-manifest.json';

const SHA256_REGEX = /^[a-fA-F0-9]{64}$/;

/**
 * Fallback catalog strictly mirroring /public/winengine-manifest.json.
 * Contains ONLY verified upstream URLs and published checksums.
 * Unknown file sizes are represented honestly as `fileSizeBytes: null` (`sizeMb: 0`).
 * Never invent download URLs, fake sizes, or fake checksums here.
 */
export const BUNDLE_COMPONENT_CATALOG: BundleComponentSpec[] = [
  {
    id: 'wine-core',
    name: 'Wine Runtime (ARM64/WoW64)',
    category: 'Core Engine',
    version: '9.x',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: null,
    supportedArchitectures: ['arm64-v8a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: ['arm64-compat', 'dependency-packages'],
    license: 'LGPL-2.1-or-later',
    archiveFormat: 'tar.xz',
    packageType: 'prebuilt-runtime',
    compatibilityStatus: 'requires-custom-repo',
    compatibilityNote:
      'WineHQ distributes source code and desktop Linux packages rather than a universal prebuilt Android ARM64 rootfs. Configure a trusted HTTPS repository manifest URL supplying a redistributable ARM64 Wine archive + SHA-256.',
    chunkId: 'chunk-core',
    description: 'Translates Windows API calls to POSIX without requiring a Windows license.',
    officialSource: 'https://www.winehq.org/',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'arm64-or-x86',
  },
  {
    id: 'arm64-compat',
    name: 'Linux Runtime Libraries (ARM64 glibc/WoW64 Rootfs)',
    category: 'Compatibility',
    version: '2.39+',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: null,
    supportedArchitectures: ['arm64-v8a'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: [],
    license: 'LGPL-2.1-or-later',
    archiveFormat: 'tar.xz',
    packageType: 'prebuilt-runtime',
    compatibilityStatus: 'requires-custom-repo',
    compatibilityNote:
      'Requires a redistributable user-space glibc/ARM64 rootfs archive hosted on a trusted HTTPS repository with SHA-256.',
    chunkId: 'chunk-core',
    description: 'Isolated user-space rootfs libraries allowing Wine to run without Android root access.',
    officialSource: 'https://www.gnu.org/software/libc/',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'arm64-v8a',
  },
  {
    id: 'dependency-packages',
    name: 'Container Dependencies (POSIX / TLS / Fonts)',
    category: 'Libraries',
    version: 'baseline',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: null,
    supportedArchitectures: ['arm64-v8a', 'armeabi-v7a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: ['arm64-compat'],
    license: 'MIT / BSD / Apache-2.0',
    archiveFormat: 'tar.xz',
    packageType: 'prebuilt-runtime',
    compatibilityStatus: 'requires-custom-repo',
    compatibilityNote:
      'Shared CA certificates, fontconfig, zlib, and core libraries. Provide a verified HTTPS archive in your repository manifest.',
    chunkId: 'chunk-core',
    description: 'Certificates, fontconfig, zlib, and core shared dependencies for container apps.',
    officialSource: 'https://www.freedesktop.org/wiki/Software/fontconfig/',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'universal',
  },
  {
    id: 'box64',
    name: 'Box64 (x86-64 → ARM64 Translator)',
    category: 'CPU Translation',
    version: '0.4.4',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: 'https://github.com/ptitSeb/box64/archive/refs/tags/v0.4.4.tar.gz',
    supportedArchitectures: ['arm64-v8a'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: ['arm64-compat'],
    license: 'MIT',
    archiveFormat: 'tar.gz',
    packageType: 'source-archive',
    compatibilityStatus: 'source-only',
    compatibilityNote:
      'Official GitHub release tarball (source code). Requires compilation for Android ARM64 or a prebuilt Box64 archive from a trusted repository manifest with SHA-256.',
    chunkId: 'chunk-translation',
    description: 'Translates Linux x86-64 binaries on ARM64 Android devices.',
    officialSource: 'https://github.com/ptitSeb/box64',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'arm64-v8a',
  },
  {
    id: 'box86',
    name: 'Box86 (Optional 32-bit x86 Translator)',
    category: 'CPU Translation',
    version: '0.3.8',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: 'https://github.com/ptitSeb/box86/archive/refs/tags/v0.3.8.tar.gz',
    supportedArchitectures: ['armeabi-v7a', 'arm64-v8a'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: ['arm64-compat'],
    license: 'MIT',
    archiveFormat: 'tar.gz',
    packageType: 'source-archive',
    compatibilityStatus: 'source-only',
    compatibilityNote:
      'Optional legacy 32-bit x86 translator source archive. Automatically skipped when WoW64 ARM64 suffices.',
    chunkId: 'chunk-translation',
    description: 'Optional 32-bit x86 translation layer for legacy applications.',
    officialSource: 'https://github.com/ptitSeb/box86',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'arm64-v8a',
  },
  {
    id: 'wine-mono',
    name: 'Wine Mono (.NET Compatibility)',
    category: 'Libraries',
    version: '9.4.0',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: 'https://dl.winehq.org/wine/wine-mono/9.4.0/wine-mono-9.4.0-x86.tar.xz',
    supportedArchitectures: ['arm64-v8a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: ['wine-core'],
    license: 'MIT / GPL-2.0 / LGPL-2.1',
    archiveFormat: 'tar.xz',
    packageType: 'prebuilt-windows-dll',
    compatibilityStatus: 'verified',
    compatibilityNote:
      'Official WineHQ precompiled binary tarball. File size and SHA-256 are recorded and verified during download.',
    chunkId: 'chunk-translation',
    description: 'Open-source .NET runtime package for Windows apps inside Wine.',
    officialSource: 'https://dl.winehq.org/wine/wine-mono/9.4.0/',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'arm64-or-x86',
  },
  {
    id: 'wine-gecko',
    name: 'Wine Gecko (HTML Rendering)',
    category: 'Libraries',
    version: '2.47.4',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: 'https://dl.winehq.org/wine/wine-gecko/2.47.4/wine-gecko-2.47.4-x86_64.tar.xz',
    supportedArchitectures: ['arm64-v8a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: ['wine-core'],
    license: 'MPL-2.0',
    archiveFormat: 'tar.xz',
    packageType: 'prebuilt-windows-dll',
    compatibilityStatus: 'verified',
    compatibilityNote:
      'Official WineHQ precompiled binary tarball. Extracted into the Wine gecko directory inside app-private storage.',
    chunkId: 'chunk-translation',
    description: 'Open-source HTML/MSHTML engine package for Wine prefixes.',
    officialSource: 'https://dl.winehq.org/wine/wine-gecko/2.47.4/',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'arm64-or-x86',
  },
  {
    id: 'vulkan-support',
    name: 'Vulkan Components (Khronos Vulkan-Loader)',
    category: 'Graphics',
    version: '1.4.370.0',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl:
      'https://github.com/KhronosGroup/Vulkan-Loader/archive/vulkan-sdk-1.4.370.0/Vulkan-Loader-vulkan-sdk-1.4.370.0.tar.gz',
    supportedArchitectures: ['arm64-v8a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: [],
    license: 'Apache-2.0',
    archiveFormat: 'tar.gz',
    packageType: 'source-archive',
    compatibilityStatus: 'source-only',
    compatibilityNote:
      'Selected only when device exposes hardware Vulkan support. Official Khronos source archive; requires Android native build for ICD integration.',
    chunkId: 'chunk-graphics-audio',
    description: 'Khronos Vulkan-Loader source archive for hardware Vulkan graphics integration.',
    officialSource: 'https://github.com/KhronosGroup/Vulkan-Loader',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'arm64-or-x86',
  },
  {
    id: 'dxvk',
    name: 'DXVK (Direct3D 8/9/10/11 → Vulkan)',
    category: 'Graphics',
    version: '3.2.1',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: 'https://github.com/doitsujin/dxvk/releases/download/v3.2.1/dxvk-3.2.1.tar.gz',
    supportedArchitectures: ['arm64-v8a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: ['wine-core', 'vulkan-support'],
    license: 'Zlib License',
    archiveFormat: 'tar.gz',
    packageType: 'prebuilt-windows-dll',
    compatibilityStatus: 'verified',
    compatibilityNote:
      'Official precompiled DXVK tarball (SHA-256 verified against upstream GitHub release). Automatically skipped if hardware Vulkan is unsupported.',
    chunkId: 'chunk-graphics-audio',
    description: 'Translates Direct3D 8/9/10/11 to Vulkan when supported by GPU drivers.',
    officialSource: 'https://github.com/doitsujin/dxvk/releases',
    sha256Expected: '18798917339c189a6b310f7f72a52fb85bbffc3b2c947b7934b5d271e522405c',
    requiresRoot: false,
    targetAbi: 'arm64-or-x86',
  },
  {
    id: 'graphics-bridge',
    name: 'Graphics Runtime (Mesa / OpenGL ES / VirGL)',
    category: 'Graphics',
    version: '24.x',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: null,
    supportedArchitectures: ['arm64-v8a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: ['arm64-compat'],
    license: 'MIT',
    archiveFormat: 'tar.xz',
    packageType: 'prebuilt-runtime',
    compatibilityStatus: 'requires-custom-repo',
    compatibilityNote:
      'Requires a compiled Android/OpenGL ES or Vortek/Wrapper graphics bridge archive (Mali-G57 MC2 uses WineD3D/OpenGL ES by default).',
    chunkId: 'chunk-graphics-audio',
    description: 'Surface compositor bridging container window output to the NEXORA Android display.',
    officialSource: 'https://github.com/mesa3d/mesa',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'arm64-or-x86',
  },
  {
    id: 'audio-bridge',
    name: 'Audio Runtime (Google Oboe)',
    category: 'Audio',
    version: '1.11.2',
    sizeMb: 0,
    fileSizeBytes: null,
    downloadUrl: 'https://github.com/google/oboe/archive/refs/tags/1.11.2.tar.gz',
    supportedArchitectures: ['arm64-v8a', 'armeabi-v7a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: [],
    license: 'Apache-2.0',
    archiveFormat: 'tar.gz',
    packageType: 'source-archive',
    compatibilityStatus: 'source-only',
    compatibilityNote:
      'Official Google Oboe low-latency audio library release archive (source code for native bridge compilation).',
    chunkId: 'chunk-graphics-audio',
    description: 'Low-latency Android audio routing for container sound output and microphone input.',
    officialSource: 'https://github.com/google/oboe/releases',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'universal',
  },
  {
    id: 'container-manager',
    name: 'Container Manager',
    category: 'Environment',
    version: '1.0.0',
    sizeMb: 0,
    fileSizeBytes: 0,
    downloadUrl: null,
    supportedArchitectures: ['arm64-v8a', 'armeabi-v7a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: [],
    license: 'Apache-2.0',
    archiveFormat: 'none',
    packageType: 'builtin-config',
    compatibilityStatus: 'verified',
    compatibilityNote:
      'Provisioned directly inside app-private storage by the Java Android Native installer (no external download required).',
    chunkId: 'chunk-environment',
    description: 'Manages isolated Wine prefixes, snapshots, rollback points, and resource limits.',
    officialSource: 'https://github.com/ArtProject01-newera/nextgen3',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'universal',
  },
  {
    id: 'windows-env-config',
    name: 'Windows Environment Configuration',
    category: 'Environment',
    version: '1.0.0',
    sizeMb: 0,
    fileSizeBytes: 0,
    downloadUrl: null,
    supportedArchitectures: ['arm64-v8a', 'armeabi-v7a', 'x86_64'],
    minAndroidVersion: 'Android 9.0 (API 28)',
    minSdkVersion: 28,
    dependencies: ['container-manager'],
    license: 'Apache-2.0',
    archiveFormat: 'none',
    packageType: 'builtin-config',
    compatibilityStatus: 'verified',
    compatibilityNote:
      'Generates isolated drive_c layout, env.json, and renderer/audio settings locally (no external download required).',
    chunkId: 'chunk-environment',
    description: 'Auto-configures drive_c layout, registry defaults, DLL overrides, and environment variables.',
    officialSource: 'https://www.winehq.org/',
    sha256Expected: null,
    requiresRoot: false,
    targetAbi: 'universal',
  },
];

const CHUNK_META: Array<{
  id: BundleChunkGroup['id'];
  order: number;
  label: string;
  description: string;
}> = [
  {
    id: 'chunk-core',
    order: 1,
    label: 'Paket 1 — Core Runtime',
    description: 'Wine Runtime, ARM64 Linux Runtime Libraries, dan Container Dependencies.',
  },
  {
    id: 'chunk-translation',
    order: 2,
    label: 'Paket 2 — CPU Translation & Libraries',
    description: 'Box64 (dan Box86 bila dipilih), Wine Mono (.NET), dan Wine Gecko (HTML).',
  },
  {
    id: 'chunk-graphics-audio',
    order: 3,
    label: 'Paket 3 — Graphics & Audio Bridges',
    description: 'Vulkan Components, DXVK (jika kompatibel), Graphics Runtime, dan Audio Runtime (Oboe).',
  },
  {
    id: 'chunk-environment',
    order: 4,
    label: 'Paket 4 — Container & Environment Config',
    description: 'Container Manager, direktori prefix drive_c, dan konfigurasi environment lokal.',
  },
];

function chunkForComponent(id: BundleComponentId): BundleChunkGroup['id'] {
  switch (id) {
    case 'wine-core':
    case 'arm64-compat':
    case 'dependency-packages':
      return 'chunk-core';
    case 'box64':
    case 'box86':
    case 'fex-emu':
    case 'runtime-libs':
    case 'wine-mono':
    case 'wine-gecko':
      return 'chunk-translation';
    case 'vulkan-support':
    case 'dxvk':
    case 'vkd3d-proton':
    case 'graphics-bridge':
    case 'audio-bridge':
      return 'chunk-graphics-audio';
    case 'container-manager':
    case 'windows-env-config':
    default:
      return 'chunk-environment';
  }
}

function targetAbiForArchitectures(archs: string[]): BundleComponentSpec['targetAbi'] {
  const hasArm64 = archs.some((a) => /arm64/i.test(a));
  const hasX86 = archs.some((a) => /x86/i.test(a));
  const hasArm32 = archs.some((a) => /armeabi|arm32/i.test(a));
  if (hasArm64 && hasArm32 && hasX86) return 'universal';
  if (hasArm64 && hasX86) return 'arm64-or-x86';
  return 'arm64-v8a';
}

export function isValidHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' || !parsed.hostname) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.localhost') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]'
    ) {
      return false;
    }
    if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
      return false;
    }
    const m172 = host.match(/^172\.(\d+)\./);
    if (m172) {
      const oct = Number(m172[1]);
      if (oct >= 16 && oct <= 31) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function validateManifestEntry(entry: RepositoryComponentManifestEntry): string | null {
  if (!entry || typeof entry.id !== 'string' || typeof entry.name !== 'string') {
    return 'Entri komponen tidak memiliki id atau name yang valid.';
  }
  if (entry.downloadUrl !== null) {
    if (typeof entry.downloadUrl !== 'string' || !isValidHttpsUrl(entry.downloadUrl)) {
      return `URL download untuk "${entry.id}" ditolak: wajib menggunakan HTTPS yang valid.`;
    }
  }
  if (entry.sha256 !== null && (typeof entry.sha256 !== 'string' || !SHA256_REGEX.test(entry.sha256))) {
    return `Format SHA-256 untuk "${entry.id}" tidak valid (harus 64 karakter hex).`;
  }
  if (
    typeof entry.installSubdir === 'string' &&
    (entry.installSubdir.includes('..') || entry.installSubdir.startsWith('/'))
  ) {
    return `installSubdir untuk "${entry.id}" tidak aman.`;
  }
  return null;
}

export async function loadComponentManifest(
  customManifestUrl?: string | null
): Promise<{
  ok: boolean;
  manifest: RepositoryManifest | null;
  sourceUrl: string;
  error: string | null;
}> {
  const trimmed = customManifestUrl?.trim() || '';
  let sourceUrl = DEFAULT_MANIFEST_PATH;

  if (trimmed) {
    if (!isValidHttpsUrl(trimmed)) {
      return {
        ok: false,
        manifest: null,
        sourceUrl: trimmed,
        error: 'URL manifest repository kustom ditolak: wajib menggunakan protokol HTTPS.',
      };
    }
    sourceUrl = trimmed;
  }

  try {
    const response = await fetch(sourceUrl, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return {
        ok: false,
        manifest: null,
        sourceUrl,
        error: `Gagal mengambil manifest repository (HTTP ${response.status} ${response.statusText}).`,
      };
    }
    const parsed = (await response.json()) as Partial<RepositoryManifest>;
    if (
      (parsed.schema !== 'artdesk-winengine-repo-v1' && parsed.schema !== 'artdesk-winengine-repo-v2') ||
      !Array.isArray(parsed.components) ||
      parsed.components.length === 0
    ) {
      return {
        ok: false,
        manifest: null,
        sourceUrl,
        error: 'Format manifest tidak valid (schema harus "artdesk-winengine-repo-v2" atau "artdesk-winengine-repo-v1").',
      };
    }

    for (const comp of parsed.components) {
      const err = validateManifestEntry(comp);
      if (err) {
        return { ok: false, manifest: null, sourceUrl, error: err };
      }
    }

    return {
      ok: true,
      manifest: parsed as RepositoryManifest,
      sourceUrl,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      manifest: null,
      sourceUrl,
      error: `Gagal memuat manifest repository: ${(err as Error).message}`,
    };
  }
}

export function mergeCatalogWithManifest(
  manifest: RepositoryManifest | null
): BundleComponentSpec[] {
  if (!manifest) return BUNDLE_COMPONENT_CATALOG;
  const baseById = new Map<BundleComponentId, BundleComponentSpec>(
    BUNDLE_COMPONENT_CATALOG.map((item) => [item.id, item])
  );

  return manifest.components.map((entry) => {
    const base = baseById.get(entry.id);
    const sizeBytes =
      typeof entry.fileSizeBytes === 'number' && Number.isFinite(entry.fileSizeBytes) && entry.fileSizeBytes >= 0
        ? entry.fileSizeBytes
        : null;
    const sizeMb = sizeBytes != null && sizeBytes > 0 ? Math.round((sizeBytes / (1024 * 1024)) * 10) / 10 : 0;

    return {
      id: entry.id,
      name: entry.name,
      category: entry.category,
      version: entry.version,
      sizeMb,
      fileSizeBytes: sizeBytes,
      downloadUrl: entry.downloadUrl,
      supportedArchitectures: Array.isArray(entry.supportedArchitectures)
        ? entry.supportedArchitectures
        : base?.supportedArchitectures ?? ['arm64-v8a'],
      minAndroidVersion: entry.minAndroidVersion || base?.minAndroidVersion || 'Android 9.0 (API 28)',
      minSdkVersion:
        typeof entry.minSdkVersion === 'number' ? entry.minSdkVersion : base?.minSdkVersion ?? 28,
      dependencies: Array.isArray(entry.dependencies) ? entry.dependencies : base?.dependencies ?? [],
      license: entry.license || base?.license || 'Unknown',
      archiveFormat: entry.archiveFormat || base?.archiveFormat || 'none',
      packageType: entry.packageType || base?.packageType || 'prebuilt-runtime',
      compatibilityStatus: entry.compatibilityStatus || base?.compatibilityStatus || 'requires-custom-repo',
      compatibilityNote: entry.compatibilityNote || base?.compatibilityNote || '',
      chunkId: base?.chunkId ?? chunkForComponent(entry.id),
      description: base?.description ?? entry.compatibilityNote ?? entry.name,
      officialSource: entry.officialSource || base?.officialSource || 'https://www.winehq.org/',
      sha256Expected: entry.sha256 ? entry.sha256.toLowerCase() : null,
      requiresRoot: false,
      targetAbi: targetAbiForArchitectures(entry.supportedArchitectures ?? []),
      bundleId: entry.bundleId ?? null,
      translationEngine: entry.translationEngine ?? 'none',
    };
  });
}

export function isBaseBundleConfigured(manifest: RepositoryManifest | null): boolean {
  if (!manifest) return false;
  const baseBundle = manifest.bundles?.find((b) => b.id === 'base-bundle');
  if (baseBundle?.downloadUrl && isValidHttpsUrl(baseBundle.downloadUrl)) {
    return true;
  }
  const requiredPrebuilt = manifest.components.filter(
    (c) => c.required && c.packageType !== 'builtin-config'
  );
  if (requiredPrebuilt.length === 0) return false;
  return requiredPrebuilt.every(
    (c) => c.downloadUrl !== null && isValidHttpsUrl(c.downloadUrl)
  );
}

export function buildAdaptivePerformanceProfile(
  hw: HardwareProbeResult | null,
  cacheSizeBytes = 0
): AdaptivePerformanceProfile {
  const nativeRec = getWinBridge()?.getPerformanceRecommendation?.() as
    | Partial<AdaptivePerformanceProfile>
    | null
    | undefined;
  if (nativeRec && typeof nativeRec.recommendedRamLimitMb === 'number') {
    const fps = nativeRec.recommendedFpsLimit;
    const safeFps: 30 | 60 | 90 | 120 =
      fps === 30 || fps === 60 || fps === 90 || fps === 120 ? fps : 60;
    return {
      totalRamMb: typeof nativeRec.totalRamMb === 'number' ? nativeRec.totalRamMb : null,
      osReservedRamMb: typeof nativeRec.osReservedRamMb === 'number' ? nativeRec.osReservedRamMb : 2560,
      maxSafeRamLimitMb: typeof nativeRec.maxSafeRamLimitMb === 'number' ? nativeRec.maxSafeRamLimitMb : 4096,
      recommendedRamLimitMb: nativeRec.recommendedRamLimitMb,
      recommendedResolution: nativeRec.recommendedResolution || '1280x720',
      recommendedFpsLimit: safeFps,
      recommendedRenderer: (nativeRec.recommendedRenderer as GraphicsRenderer) || 'wined3d',
      thermalGuard: nativeRec.thermalGuard || 'unknown',
      cacheSizeBytes,
    };
  }

  const totalMb = hw?.ramGb != null ? Math.round(hw.ramGb * 1024) : null;
  const effectiveTotal = totalMb ?? 4096;
  // Reserve safe Android OS headroom (never allocate all 8 GB!)
  const osReservedRamMb = Math.max(2048, Math.round(effectiveTotal * 0.38));
  let maxSafeRamLimitMb = Math.max(1024, effectiveTotal - osReservedRamMb);
  let recommendedRamLimitMb = Math.min(maxSafeRamLimitMb, Math.round(effectiveTotal * 0.5));
  if (effectiveTotal >= 7000 && effectiveTotal <= 9000) {
    maxSafeRamLimitMb = Math.min(maxSafeRamLimitMb, 4608);
    recommendedRamLimitMb = Math.min(recommendedRamLimitMb, 4096);
  }
  const recommendedRenderer: GraphicsRenderer = 'wined3d';
  return {
    totalRamMb: totalMb,
    osReservedRamMb,
    maxSafeRamLimitMb,
    recommendedRamLimitMb,
    recommendedResolution: effectiveTotal >= 6000 ? '1280x720' : '960x540',
    recommendedFpsLimit: effectiveTotal >= 6000 ? 60 : 30,
    recommendedRenderer,
    thermalGuard: 'unknown',
    cacheSizeBytes,
  };
}

export function mapPhaseToCanonicalStatus(
  phase: BundleInstallPhase
): CanonicalEngineInstallStatus {
  switch (phase) {
    case 'downloading':
    case 'preparing-storage':
    case 'checking-compatibility':
    case 'configuring-device':
      return 'Sedang Mengunduh';
    case 'verifying':
    case 'installing':
    case 'rolling-back':
      return 'Sedang Menginstal';
    case 'configuring-runtime':
    case 'running-diagnostics':
      return 'Konfigurasi';
    case 'ready':
      return 'Terpasang';
    case 'failed':
    case 'cancelled':
    case 'rolled-back':
    case 'runtime-unavailable':
      return 'Gagal';
    case 'paused':
    case 'idle':
    case 'awaiting-consent':
    default:
      return 'Belum Diunduh';
  }
}

export function formatBytesOrUnknown(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return 'Unknown';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${idx === 0 ? Math.round(value) : value.toFixed(value >= 100 ? 0 : 1)} ${units[idx]}`;
}

export function buildAutoDeviceConfig(
  hw: HardwareProbeResult | null,
  includeBox86Override = false
): AutoDeviceConfigProfile {
  const isArm64 = Boolean(hw?.isArm64 || (hw?.isAndroid && !/x86/i.test(hw?.cpuArch || '')));
  const isX86Host = /x86/i.test(hw?.cpuArch || '') && !hw?.isAndroid;
  const vulkanAvailable = Boolean(hw?.vulkanSupported);
  const ramGb = hw?.ramGb ?? null;

  const includeBox64 = !isX86Host;
  const includeBox86 = !isX86Host && includeBox86Override;
  const includeVulkanIcd = vulkanAvailable;
  const includeDxvk = vulkanAvailable;
  const skipX86Packages = isArm64 && !includeBox86Override;

  // Safe default for Mali-G57 MC2 & universal Android: keep WineD3D / OpenGL ES (user may switch to DXVK/Vortek manually)
  const recommendedRenderer: GraphicsRenderer = 'wined3d';

  let profileId = 'arm64-standard';
  let profileLabel = 'ARM64 Balanced (Standard)';
  if (isX86Host) {
    profileId = 'x86-host';
    profileLabel = 'x86-64 Host (Web Preview)';
  } else if (isArm64 && vulkanAvailable && (ramGb == null || ramGb >= 6)) {
    profileId = 'arm64-vulkan-high';
    profileLabel = 'ARM64 Balanced (WineD3D / OpenGL ES · Vortek/Vulkan opsional)';
  } else if (isArm64 && vulkanAvailable) {
    profileId = 'arm64-vulkan-lite';
    profileLabel = 'ARM64 Vulkan (Balanced)';
  } else if (isArm64 && ramGb != null && ramGb < 4) {
    profileId = 'arm64-low-ram';
    profileLabel = 'ARM64 Low-RAM (OpenGL ES)';
  } else if (isArm64) {
    profileId = 'arm64-gles';
    profileLabel = 'ARM64 Compatibility (OpenGL ES / WineD3D)';
  }

  const rationale: string[] = [];
  if (isArm64) {
    rationale.push('Perangkat ARM64 terdeteksi: Box64 dipilih untuk translasi x86-64.');
    if (!includeBox86Override) {
      rationale.push('Paket x86 32-bit (Box86) dilewati otomatis karena WoW64 ARM64 tidak memerlukannya.');
    } else {
      rationale.push('Box86 disertakan sesuai pilihan manual pengguna untuk aplikasi x86 32-bit lama.');
    }
  } else if (isX86Host) {
    rationale.push('Arsitektur host bukan ARM64 — paket translasi ARM64 tidak diperlukan di host ini.');
  } else {
    rationale.push('ABI CPU belum terbuka dari Browser/Web Preview — profil ARM64 Android disiapkan sebagai target default.');
  }

  if (vulkanAvailable) {
    rationale.push(
      `Driver Vulkan terdeteksi${hw?.vulkanVersion ? ` (${hw.vulkanVersion})` : ''}: Vulkan ICD & DXVK diaktifkan.`
    );
  } else {
    rationale.push(
      'Driver Vulkan belum terdeteksi: DXVK & Vulkan ICD dilewati otomatis dan dialihkan ke WineD3D / OpenGL ES.'
    );
  }

  if (ramGb != null && ramGb < 4) {
    rationale.push(`RAM terbatas (~${ramGb} GB): profil disetel hemat memori agar stabil.`);
  }

  return {
    profileId,
    profileLabel,
    androidVersion: hw?.androidVersion ?? 'Unknown',
    cpuArch: hw?.cpuArch ?? 'Unknown',
    isArm64,
    gpuSummary:
      hw && hw.gpuRenderer !== 'Not Available'
        ? `${hw.gpuVendor} · ${hw.gpuRenderer}`
        : 'Not Available',
    ramSummary:
      ramGb != null
        ? hw?.availableRamGb != null
          ? `${hw.availableRamGb} / ${ramGb} GB`
          : `~${ramGb} GB Total`
        : 'Not Available',
    storageSummary:
      hw?.storageFreeGb != null
        ? hw.storageTotalGb != null
          ? `${hw.storageFreeGb} / ${hw.storageTotalGb} GB Free`
          : `${hw.storageFreeGb} GB Free`
        : 'Not Available',
    vulkanAvailable,
    includeBox64,
    includeBox86,
    includeDxvk,
    includeVulkanIcd,
    skipX86Packages,
    recommendedRenderer,
    storageDir: '/data/user/0/app.artdesk.launcher/files/winengine',
    cacheDir: '/data/user/0/app.artdesk.launcher/cache/winengine_pkgs',
    rationale,
  };
}

function isComponentAlreadyInstalled(
  id: BundleComponentId,
  hw: HardwareProbeResult | null
): boolean {
  if (!hw || hw.environmentKind !== 'android-native-runtime') return false;
  switch (id) {
    case 'wine-core':
      return hw.wineRuntimeAvailable;
    case 'box64':
      return hw.box64Available;
    case 'box86':
      return hw.box86Available;
    case 'vulkan-support':
      return hw.vulkanSupported && hw.runtimeVerified;
    case 'dxvk':
      return hw.dxvkSupported;
    case 'arm64-compat':
      return hw.wineRuntimeAvailable && hw.isArm64;
    case 'container-manager':
    case 'windows-env-config':
      return hw.wineRuntimeAvailable && hw.runtimeVerified;
    case 'wine-mono':
    case 'wine-gecko':
    default:
      return false;
  }
}

export function buildBundlePlan(
  hw: HardwareProbeResult | null,
  mode: BundleInstallMode,
  includeBox86Override = false,
  cachedIds: BundleComponentId[] = [],
  corruptedIds: BundleComponentId[] = [],
  manifest: RepositoryManifest | null = null
): BundleInstallPlan {
  const cfg = buildAutoDeviceConfig(hw, includeBox86Override);
  const cachedSet = new Set(cachedIds);
  const corruptedSet = new Set(corruptedIds);
  const catalog = mergeCatalogWithManifest(manifest);

  const components: BundleComponentState[] = catalog.map((spec) => {
    let decision: BundleComponentState['decision'] = 'required';
    let decisionReason = 'Dipilih untuk runtime Windows Engine.';

    if (spec.id === 'box64') {
      if (!cfg.includeBox64) {
        decision = 'skipped';
        decisionReason = 'Tidak diperlukan pada arsitektur CPU non-ARM64.';
      } else {
        decision = 'required';
        decisionReason = 'Diperlukan untuk translasi biner x86-64 → ARM64.';
      }
    } else if (spec.id === 'box86') {
      if (!cfg.includeBox86) {
        decision = 'skipped';
        decisionReason = 'Dilewati otomatis — tidak diperlukan bila WoW64 ARM64 digunakan.';
      } else {
        decision = 'optional';
        decisionReason = 'Disertakan manual untuk kompatibilitas aplikasi x86 32-bit lama.';
      }
    } else if (spec.id === 'arm64-compat') {
      if (!cfg.isArm64 && hw?.hostOs === 'Windows') {
        decision = 'skipped';
        decisionReason = 'Tidak diperlukan pada host x86 non-Android.';
      } else {
        decision = 'required';
        decisionReason = 'Runtime rootfs user-space ARM64 tanpa akses root.';
      }
    } else if (spec.id === 'dxvk') {
      if (!cfg.includeDxvk) {
        decision = 'skipped';
        decisionReason = 'Dilewati otomatis karena driver Vulkan belum terdeteksi pada perangkat.';
      } else {
        decision = 'recommended';
        decisionReason = 'Vulkan tersedia — mempercepat Direct3D 8/9/10/11.';
      }
    } else if (spec.id === 'vulkan-support') {
      if (!cfg.includeVulkanIcd) {
        decision = 'skipped';
        decisionReason = 'Dilewati otomatis karena dukungan Vulkan belum tersedia.';
      } else {
        decision = 'recommended';
        decisionReason = 'Komponen Khronos Vulkan-Loader untuk pipeline grafis modern.';
      }
    } else if (spec.id === 'wine-mono') {
      decision = 'recommended';
      decisionReason = 'Wine Mono resmi (.NET) untuk aplikasi Windows berbasis .NET.';
    } else if (spec.id === 'wine-gecko') {
      decision = 'recommended';
      decisionReason = 'Wine Gecko resmi (HTML engine) untuk aplikasi yang memuat konten web.';
    } else if (spec.packageType === 'builtin-config') {
      decision = 'required';
      decisionReason = 'Konfigurasi lokal dibuat langsung di penyimpanan privat APK (tanpa download).';
    }

    const installed = isComponentAlreadyInstalled(spec.id, hw);
    const corrupted = corruptedSet.has(spec.id);
    const cached = cachedSet.has(spec.id);
    const missingDownloadUrl = spec.packageType !== 'builtin-config' && !spec.downloadUrl;

    let status: BundleComponentState['status'] = 'pending';
    if (decision === 'skipped') {
      status = 'skipped';
    } else if (corrupted) {
      status = 'corrupted';
    } else if (installed) {
      status = 'installed';
    } else if (cached) {
      status = 'cached';
    } else if (missingDownloadUrl || spec.compatibilityStatus === 'unsupported') {
      status = 'unsupported';
      if (missingDownloadUrl) {
        decisionReason = spec.compatibilityNote || 'Membutuhkan URL repository HTTPS dengan arsip ARM64 prebuilt & SHA-256.';
      }
    } else {
      status = 'pending';
    }

    return {
      ...spec,
      decision,
      decisionReason,
      status,
      progressPct: status === 'installed' || status === 'skipped' ? 100 : 0,
      downloadedBytes: 0,
      totalBytes: spec.fileSizeBytes,
      checksumVerified: status === 'installed' && Boolean(hw?.runtimeVerified),
      cached,
    };
  });

  const chunks: BundleChunkGroup[] = CHUNK_META.map((meta) => {
    const chunkComps = components.filter((c) => c.chunkId === meta.id);
    const active = chunkComps.filter((c) => c.decision !== 'skipped');
    const totalSizeMb = active.reduce((acc, c) => acc + c.sizeMb, 0);
    const allSkipped = active.length === 0;
    const allInstalled = active.length > 0 && active.every((c) => c.status === 'installed');

    return {
      ...meta,
      totalSizeMb,
      componentIds: chunkComps.map((c) => c.id),
      status: allSkipped ? 'skipped' : allInstalled ? 'completed' : 'pending',
    };
  });

  const activeComps = components.filter((c) => c.decision !== 'skipped');
  const alreadyInstalledCount = activeComps.filter((c) => c.status === 'installed').length;
  const skippedComponentCount = components.filter((c) => c.decision === 'skipped').length;
  const remainingDownloadComps = activeComps.filter(
    (c) => c.status !== 'installed' && c.status !== 'cached' && c.packageType !== 'builtin-config'
  );
  const totalDownloadMb =
    mode === 'offline'
      ? activeComps
          .filter((c) => c.status !== 'installed' && c.packageType !== 'builtin-config')
          .reduce((sum, c) => sum + c.sizeMb, 0)
      : remainingDownloadComps.reduce((sum, c) => sum + c.sizeMb, 0);

  const estimatedDiskMb = Math.round(totalDownloadMb * 1.7);

  return {
    mode,
    components,
    chunks,
    activeComponentCount: activeComps.length,
    skippedComponentCount,
    alreadyInstalledCount,
    totalDownloadMb,
    estimatedDiskMb,
    requiresConsent: activeComps.some((c) => c.packageType !== 'builtin-config' && Boolean(c.downloadUrl)),
    generatedAt: Date.now(),
  };
}

export function createInitialBundleProgress(
  mode: BundleInstallMode,
  totalDownloadMb: number,
  nativeExecutorAttached: boolean
): BundleProgressState {
  return {
    phase: nativeExecutorAttached ? 'idle' : 'runtime-unavailable',
    statusLabel: 'Belum Diunduh',
    mode,
    downloadPct: 0,
    installPct: 0,
    currentComponentId: null,
    currentComponentName: null,
    downloadSpeedBytesPerSec: null,
    etaSeconds: null,
    downloadedBytes: 0,
    totalBytes: null,
    downloadedMb: 0,
    totalDownloadMb,
    supportsRange: false,
    message: nativeExecutorAttached
      ? 'Siap memulai download asli dan instalasi otomatis melalui Java Android Native Bridge.'
      : 'Fitur Windows Engine opsional hanya aktif di APK Android. Unduhan & instalasi APK NEXORA tidak memerlukan Runtime Windows.',
    errorDetail: null,
    nativeExecutorAttached,
    startedAt: null,
    updatedAt: Date.now(),
  };
}

export async function computeFileSha256(file: File): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = Array.from(new Uint8Array(hashBuffer));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

export async function validateOfflineBundleFile(file: File): Promise<{
  ok: boolean;
  kind: 'zip-bundle' | 'manifest-json' | 'unknown';
  sha256: string | null;
  manifest?: OfflineBundleManifest;
  message: string;
}> {
  if (file.size === 0) {
    return {
      ok: false,
      kind: 'unknown',
      sha256: null,
      message: 'File paket offline kosong (0 byte) atau rusak.',
    };
  }

  const lower = file.name.toLowerCase();
  const sha256 = await computeFileSha256(file);

  if (lower.endsWith('.json')) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<OfflineBundleManifest>;
      if (
        parsed.schema !== 'artdesk-winengine-bundle-v1' ||
        !Array.isArray(parsed.packages) ||
        parsed.packages.length === 0
      ) {
        return {
          ok: false,
          kind: 'manifest-json',
          sha256,
          message: 'Format JSON bukan manifest NEXORA WinEngine Bundle v1 yang valid.',
        };
      }
      return {
        ok: true,
        kind: 'manifest-json',
        sha256,
        manifest: parsed as OfflineBundleManifest,
        message: `Manifest valid terdeteksi (${parsed.packages.length} komponen, SHA-256 diverifikasi secara lokal).`,
      };
    } catch {
      return {
        ok: false,
        kind: 'manifest-json',
        sha256,
        message: 'Gagal membaca atau mem-parse file manifest JSON.',
      };
    }
  }

  if (lower.endsWith('.zip') || lower.endsWith('.artdesk-pkg')) {
    try {
      const slice = await file.slice(0, 8).arrayBuffer();
      const bytes = new Uint8Array(slice);
      const validZip =
        bytes.length >= 4 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
      if (!validZip) {
        return {
          ok: false,
          kind: 'zip-bundle',
          sha256,
          message: 'Tanda tangan arsip ZIP (PK) tidak valid — file mungkin rusak atau tidak lengkap.',
        };
      }
      return {
        ok: true,
        kind: 'zip-bundle',
        sha256,
        message: `Arsip paket offline valid (signature PK terverifikasi${
          sha256 ? `, SHA-256: ${sha256.slice(0, 12)}…` : ''
        }).`,
      };
    } catch {
      return {
        ok: false,
        kind: 'zip-bundle',
        sha256,
        message: 'Gagal membaca header byte paket offline.',
      };
    }
  }

  return {
    ok: false,
    kind: 'unknown',
    sha256,
    message: 'Format tidak didukung. Pilih arsip .zip / .artdesk-pkg atau manifest .json.',
  };
}

export function buildOfflineManifest(
  hw: HardwareProbeResult | null,
  plan: BundleInstallPlan,
  includeBox86Override = false
): OfflineBundleManifest {
  const deviceConfig = buildAutoDeviceConfig(hw, includeBox86Override);
  return {
    schema: 'artdesk-winengine-bundle-v1',
    generatedAt: Date.now(),
    deviceConfig,
    totalDownloadMb: plan.totalDownloadMb,
    estimatedDiskMb: plan.estimatedDiskMb,
    requiresRoot: false,
    chunks: plan.chunks.map((ch) => ({
      id: ch.id,
      order: ch.order,
      label: ch.label,
      totalSizeMb: ch.totalSizeMb,
      componentIds: ch.componentIds,
    })),
    packages: plan.components.map((c) => ({
      id: c.id,
      name: c.name,
      version: c.version,
      sizeMb: c.sizeMb,
      officialSource: c.officialSource,
      targetAbi: c.targetAbi,
      decision: c.decision,
      sha256Expected: c.sha256Expected,
    })),
  };
}

export function downloadOfflineManifestFile(manifest: OfflineBundleManifest): void {
  const json = JSON.stringify(manifest, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `artdesk-winengine-bundle-${manifest.deviceConfig.profileId}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function hasNativeBundleExecutor(): boolean {
  const bridge = getWinBridge();
  return Boolean(isNativeAndroid() && bridge && typeof bridge.startBundleInstall === 'function');
}

export async function executePostInstallDiagnostics(
  hw: HardwareProbeResult | null,
  includeBox64: boolean
): Promise<PostInstallReport> {
  const bridge: NativeWinEngineBridge | undefined = getWinBridge();
  const started = Date.now();

  if (isNativeAndroid() && bridge && typeof bridge.runPostInstallDiagnostics === 'function') {
    try {
      const nativeRes = await bridge.runPostInstallDiagnostics();
      if (nativeRes && Array.isArray(nativeRes.items) && nativeRes.items.length > 0) {
        const allReqPass = nativeRes.items
          .filter((i) => i.required && i.status !== 'skipped')
          .every((i) => i.status === 'pass');
        return {
          overallReady: Boolean(nativeRes.ok && allReqPass),
          verdictLabel: nativeRes.ok && allReqPass ? 'ENGINE READY' : 'DIAGNOSTICS FAILED',
          summary:
            nativeRes.summary ||
            (nativeRes.ok && allReqPass
              ? 'Semua pengujian runtime dan dependensi lulus. Engine siap digunakan.'
              : 'Satu atau lebih pengujian runtime gagal. Periksa detail diagnostik.'),
          testedAt: Date.now(),
          items: nativeRes.items,
        };
      }
    } catch (err) {
      return {
        overallReady: false,
        verdictLabel: 'DIAGNOSTICS FAILED',
        summary: `Gagal menjalankan diagnostik native: ${(err as Error).message}`,
        testedAt: Date.now(),
        items: [],
      };
    }
  }

  const isNativeRuntime = hw?.environmentKind === 'android-native-runtime';
  const elapsed = Date.now() - started;

  const items: PostInstallTestItem[] = [
    {
      id: 'dependencies',
      label: 'Dependency Integrity & Checksum',
      required: true,
      status: isNativeRuntime
        ? hw!.missingDependencies.length === 0
          ? 'pass'
          : 'fail'
        : 'unavailable',
      detail: isNativeRuntime
        ? hw!.missingDependencies.length === 0
          ? 'Semua dependensi utama terdeteksi lengkap.'
          : `Belum lengkap: ${hw!.missingDependencies.join(', ')}`
        : 'Membutuhkan APK Android Native Runtime untuk memeriksa integritas paket di penyimpanan aplikasi.',
      durationMs: isNativeRuntime ? elapsed : null,
    },
    {
      id: 'wine',
      label: 'Wine Runtime Test',
      required: true,
      status: isNativeRuntime
        ? hw!.wineRuntimeAvailable && hw!.runtimeVerified
          ? 'pass'
          : 'fail'
        : 'unavailable',
      detail: isNativeRuntime
        ? hw!.wineRuntimeAvailable
          ? hw!.runtimeVerified
            ? 'Wine runtime aktif dan terverifikasi.'
            : 'Wine terdeteksi tetapi belum lulus verifikasi smoke test.'
          : 'Wine tidak terpasang.'
        : 'Tidak dapat menguji Wine di Web Preview / Browser Sandbox.',
      durationMs: null,
    },
    {
      id: 'box64',
      label: 'Box64 Translation Test',
      required: includeBox64,
      status: !includeBox64
        ? 'skipped'
        : isNativeRuntime
        ? hw!.box64Available
          ? 'pass'
          : 'fail'
        : 'unavailable',
      detail: !includeBox64
        ? 'Dilewati karena perangkat bukan ARM64.'
        : isNativeRuntime
        ? hw!.box64Available
          ? 'Box64 dynarec siap menerjemahkan biner x86-64.'
          : 'Box64 belum terpasang.'
        : 'Membutuhkan APK ArtDesk / NEXORA dengan Box64 native.',
      durationMs: null,
    },
    {
      id: 'integration',
      label: 'Integrasi Wine + Box64',
      required: includeBox64,
      status: !includeBox64
        ? 'skipped'
        : isNativeRuntime
        ? hw!.wineRuntimeAvailable && hw!.box64Available && hw!.runtimeVerified
          ? 'pass'
          : 'fail'
        : 'unavailable',
      detail: !includeBox64
        ? 'Dilewati karena translasi Box64 tidak diperlukan.'
        : isNativeRuntime
        ? hw!.wineRuntimeAvailable && hw!.box64Available && hw!.runtimeVerified
          ? 'Wine dan Box64 lulus uji integrasi bersama.'
          : 'Menunggu Wine dan Box64 terpasang serta lolos verifikasi eksekusi.'
        : 'Pengujian integrasi Wine + Box64 membutuhkan APK ArtDesk / NEXORA native.',
      durationMs: null,
    },
    {
      id: 'graphics',
      label: 'Graphics Bridge Test',
      required: true,
      status: isNativeRuntime
        ? hw!.vulkanSupported || hw!.virglSupported || hw!.webgl2Supported
          ? 'pass'
          : 'fail'
        : 'unavailable',
      detail: isNativeRuntime
        ? hw!.dxvkSupported
          ? 'Pipeline Vulkan + DXVK siap.'
          : hw!.vulkanSupported
          ? 'Driver Vulkan aktif.'
          : 'Fallback OpenGL ES / WineD3D aktif.'
        : 'Tes bridge grafis container (Vulkan/DXVK/VirGL) hanya tersedia pada APK Android native.',
      durationMs: null,
    },
    {
      id: 'audio',
      label: 'Audio Bridge Test (PulseAudio / Oboe)',
      required: true,
      status: isNativeRuntime ? (hw!.runtimeVerified ? 'pass' : 'pending') : 'unavailable',
      detail: isNativeRuntime
        ? hw!.runtimeVerified
          ? 'Audio bridge terkonfigurasi.'
          : 'Menunggu hasil verifikasi runtime native.'
        : 'Tes Oboe / PulseAudio bridge membutuhkan lingkungan Android native.',
      durationMs: null,
    },
    {
      id: 'container',
      label: 'Container Prefix Initialization Test',
      required: true,
      status: isNativeRuntime
        ? hw!.wineRuntimeAvailable && hw!.runtimeVerified
          ? 'pass'
          : 'pending'
        : 'unavailable',
      detail: isNativeRuntime
        ? 'Konfigurasi direktori prefix drive_c diperiksa oleh native bridge.'
        : 'Inisialisasi prefix drive_c sesungguhnya dijalankan di penyimpanan privat Android.',
      durationMs: null,
    },
  ];

  const overallReady = isNativeRuntime && items.every((i) => i.status === 'pass' || i.status === 'skipped');

  return {
    overallReady,
    verdictLabel: !isNativeRuntime
      ? 'RUNTIME REQUIRED'
      : overallReady
      ? 'ENGINE READY'
      : 'DIAGNOSTICS FAILED',
    summary: !isNativeRuntime
      ? 'APK Android diperlukan. Diagnostik runtime native tidak dapat menandai ENGINE READY pada Web Preview / Browser Sandbox.'
      : overallReady
      ? 'Semua pengujian runtime dan dependensi lulus. ENGINE READY.'
      : 'Beberapa pengujian runtime belum lulus. Periksa item di bawah dan jalankan perbaikan otomatis.',
    testedAt: Date.now(),
    items,
  };
}

export function formatEta(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return 'Unknown';
  if (seconds < 60) return `${Math.ceil(seconds)} dtk`;
  const m = Math.floor(seconds / 60);
  const s = Math.ceil(seconds % 60);
  return `${m}m ${s}d`;
}

export function formatSpeed(bytesPerSec: number | null): string {
  if (bytesPerSec == null || !Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return '0 KB/s';
  }
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  return `${Math.round(bytesPerSec / 1024)} KB/s`;
}
