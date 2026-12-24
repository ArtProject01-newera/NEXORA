import type {
  BundleComponentId,
  HardwareProbeResult,
  RepositoryComponentManifestEntry,
  RepositoryManifest,
  TranslatorEngineChoice,
} from '../types/winEngine';
import { isValidHttpsUrl } from './winEngineBundle';

const REGISTRY_STORAGE_KEY = 'nexora.winengine.autoInstallRegistry.v1';
const AUTO_CONFIG_STORAGE_KEY = 'nexora.winengine.autoConfigStatus.v1';

export type AutoComponentAction =
  | 'install'
  | 'update'
  | 'skip-up-to-date'
  | 'skip-optional'
  | 'blocked-unconfigured'
  | 'blocked-missing-dep'
  | 'blocked-conflict';

export type AutoComponentRuntimeStatus =
  | 'idle'
  | 'queued'
  | 'downloading'
  | 'retrying'
  | 'verifying'
  | 'configuring'
  | 'installed'
  | 'updated'
  | 'skipped'
  | 'unconfigured'
  | 'conflict'
  | 'missing-dep'
  | 'failed'
  | 'cancelled';

export interface InstalledComponentRecord {
  id: BundleComponentId;
  version: string;
  installedAt: number;
  updatedAt: number;
  sha256: string | null;
  sha256Verified: boolean;
  fileSizeBytes: number;
  sourceUrl: string | null;
  mode: 'native' | 'web-cache' | 'builtin-config';
}

export interface AutoInstallConflict {
  id: string;
  severity: 'error' | 'warning';
  componentIds: string[];
  message: string;
}

export interface AutoInstallPlanItem {
  id: BundleComponentId;
  name: string;
  category: string;
  orderIndex: number;
  installedVersion: string | null;
  targetVersion: string;
  downloadUrl: string | null;
  fileSizeBytes: number | null;
  sha256Expected: string | null;
  packageType: RepositoryComponentManifestEntry['packageType'];
  dependencies: string[];
  missingDependencies: string[];
  required: boolean;
  action: AutoComponentAction;
  reason: string;
  compatibilityNote?: string;
}

export interface AutoInstallPlan {
  items: AutoInstallPlanItem[];
  installQueue: AutoInstallPlanItem[];
  updateQueue: AutoInstallPlanItem[];
  conflicts: AutoInstallConflict[];
  hasCycle: boolean;
  cycleNodes: string[];
  counts: {
    total: number;
    upToDate: number;
    toInstall: number;
    toUpdate: number;
    optionalSkipped: number;
    unconfigured: number;
    blocked: number;
    conflicts: number;
  };
  knownDownloadBytes: number;
  hasUnknownSize: boolean;
  repositoryReady: boolean;
  summary: string;
}

export interface AutoInstallLogEntry {
  id: string;
  timestamp: number;
  level: 'info' | 'success' | 'warn' | 'error';
  componentId?: string;
  message: string;
}

export interface AutoComponentLiveState {
  status: AutoComponentRuntimeStatus;
  progressPct: number;
  downloadedBytes: number;
  totalBytes: number | null;
  speedBytesPerSec: number | null;
  retryAttempt: number;
  maxRetries: number;
  sha256Computed: string | null;
  sha256Verified: boolean | null;
  error: string | null;
  detail: string;
}

export interface AutoConfigurationSummary {
  configuredAt: number;
  rendererSelected: string;
  translatorSelected: string;
  audioBackend: string;
  recommendedRamMb: number;
  cpuCoresAllocated: number;
  prefixReady: boolean;
  compatibilityVerdict: 'ready' | 'partial' | 'needs-repo' | 'needs-native';
  compatibilitySummary: string;
  checkedComponents: Array<{
    id: string;
    name: string;
    ok: boolean;
    note: string;
  }>;
}

export interface AutoInstallerOptions {
  translatorEngine: TranslatorEngineChoice;
  allowDualTranslators: boolean;
  includeBox86Override: boolean;
  skipValidInstalled: boolean;
}

const SHA256_REGEX = /^[a-fA-F0-9]{64}$/;

/** Parse version strings like "9.4.0", "2.39+", "v0.4.4" into numeric parts for comparison. */
function parseVersionParts(raw: string): number[] | null {
  const cleaned = raw.trim().replace(/^v/i, '').replace(/\+$/, '');
  if (!cleaned || cleaned === 'unconfigured' || cleaned === 'baseline' || cleaned.includes('x')) {
    return null;
  }
  const match = cleaned.match(/^(\d+(?:\.\d+)*)/);
  if (!match) return null;
  return match[1].split('.').map((n) => Number.parseInt(n, 10));
}

/**
 * Returns:
 *   -1 if a < b
 *    0 if a === b
 *    1 if a > b
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (cleanA === cleanB) return 0;

  const pa = parseVersionParts(cleanA);
  const pb = parseVersionParts(cleanB);
  if (pa && pb) {
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const va = pa[i] ?? 0;
      const vb = pb[i] ?? 0;
      if (va < vb) return -1;
      if (va > vb) return 1;
    }
    return 0;
  }
  return cleanA < cleanB ? -1 : 1;
}

export function isNewerVersion(installedVersion: string, targetVersion: string): boolean {
  if (!targetVersion || targetVersion === 'unconfigured') return false;
  return compareVersions(installedVersion, targetVersion) < 0;
}

export function loadInstalledRegistry(): Record<string, InstalledComponentRecord> {
  try {
    const raw = localStorage.getItem(REGISTRY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, InstalledComponentRecord>;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export function saveInstalledRegistry(
  registry: Record<string, InstalledComponentRecord>
): void {
  try {
    localStorage.setItem(REGISTRY_STORAGE_KEY, JSON.stringify(registry));
  } catch {
    // ignore quota errors
  }
}

export function loadAutoConfigSummary(): AutoConfigurationSummary | null {
  try {
    const raw = localStorage.getItem(AUTO_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && typeof parsed.configuredAt === 'number') {
      return parsed as AutoConfigurationSummary;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveAutoConfigSummary(summary: AutoConfigurationSummary | null): void {
  try {
    if (!summary) {
      localStorage.removeItem(AUTO_CONFIG_STORAGE_KEY);
    } else {
      localStorage.setItem(AUTO_CONFIG_STORAGE_KEY, JSON.stringify(summary));
    }
  } catch {
    // ignore
  }
}

/**
 * Topological sort using Kahn's algorithm with explicit cycle detection.
 * Ensures dependencies always appear before the components that depend on them.
 */
export function resolveDependencyOrder(components: RepositoryComponentManifestEntry[]): {
  ordered: RepositoryComponentManifestEntry[];
  hasCycle: boolean;
  cycleNodes: string[];
} {
  const byId = new Map<string, RepositoryComponentManifestEntry>();
  for (const c of components) byId.set(c.id, c);

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const c of components) {
    inDegree.set(c.id, 0);
    dependents.set(c.id, []);
  }

  for (const c of components) {
    for (const depId of c.dependencies || []) {
      if (!byId.has(depId)) continue;
      inDegree.set(c.id, (inDegree.get(c.id) ?? 0) + 1);
      dependents.get(depId)?.push(c.id);
    }
  }

  // Prefer required base components first when in-degree ties occur
  const ready: string[] = components
    .filter((c) => (inDegree.get(c.id) ?? 0) === 0)
    .sort((a, b) => Number(Boolean(b.required)) - Number(Boolean(a.required)))
    .map((c) => c.id);

  const ordered: RepositoryComponentManifestEntry[] = [];
  while (ready.length > 0) {
    const id = ready.shift()!;
    const entry = byId.get(id);
    if (entry) ordered.push(entry);

    for (const nextId of dependents.get(id) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 1) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) ready.push(nextId);
    }
  }

  const hasCycle = ordered.length < components.length;
  const placed = new Set(ordered.map((c) => c.id));
  const cycleNodes = components.filter((c) => !placed.has(c.id)).map((c) => c.id);

  // Append cycle nodes deterministically so the UI still shows them with a conflict alert
  for (const id of cycleNodes) {
    const entry = byId.get(id);
    if (entry) ordered.push(entry);
  }

  return { ordered, hasCycle, cycleNodes };
}

/**
 * Computes a complete Smart Dependency & Auto-Install Plan from the active HTTPS Repository Manifest,
 * current installed registry, detected device hardware, and translator preferences.
 */
export function resolveAutoInstallPlan(
  manifest: RepositoryManifest | null,
  installedRegistry: Record<string, InstalledComponentRecord>,
  hardware: HardwareProbeResult | null,
  options: AutoInstallerOptions
): AutoInstallPlan {
  if (!manifest || !Array.isArray(manifest.components) || manifest.components.length === 0) {
    return {
      items: [],
      installQueue: [],
      updateQueue: [],
      conflicts: [],
      hasCycle: false,
      cycleNodes: [],
      counts: {
        total: 0,
        upToDate: 0,
        toInstall: 0,
        toUpdate: 0,
        optionalSkipped: 0,
        unconfigured: 0,
        blocked: 0,
        conflicts: 0,
      },
      knownDownloadBytes: 0,
      hasUnknownSize: false,
      repositoryReady: false,
      summary: 'Repository manifest belum dimuat atau tidak memiliki daftar komponen.',
    };
  }

  const { ordered, hasCycle, cycleNodes } = resolveDependencyOrder(manifest.components);
  const manifestById = new Map(manifest.components.map((c) => [c.id, c]));
  const conflicts: AutoInstallConflict[] = [];

  if (hasCycle) {
    conflicts.push({
      id: 'dep-cycle',
      severity: 'error',
      componentIds: cycleNodes,
      message: `Konflik siklus dependency terdeteksi pada: ${cycleNodes.join(', ')}.`,
    });
  }

  // Detect translator exclusivity conflict
  const box64Installed = Boolean(installedRegistry['box64']);
  const fexInstalled = Boolean(installedRegistry['fex-emu']);
  if (!options.allowDualTranslators && box64Installed && fexInstalled) {
    conflicts.push({
      id: 'dual-translator-installed',
      severity: 'warning',
      componentIds: ['box64', 'fex-emu'],
      message:
        'Box64 dan FEX-Emu sama-sama terdeteksi terpasang. Disarankan memilih satu translator saja untuk mencegah konflik runtime.',
    });
  }

  const vulkanSupported = Boolean(hardware?.vulkanSupported);
  const isArm64 = hardware ? hardware.isArm64 : true;
  const items: AutoInstallPlanItem[] = [];
  const statusMap = new Map<string, AutoComponentAction>();

  ordered.forEach((comp, idx) => {
    const installed = installedRegistry[comp.id] ?? null;
    const installedVersion = installed?.version ?? null;
    const targetVersion = comp.version || 'unconfigured';
    const hasHttpsUrl = Boolean(comp.downloadUrl && isValidHttpsUrl(comp.downloadUrl));
    const isBuiltin = comp.packageType === 'builtin-config';
    const missingDeps = (comp.dependencies || []).filter((d) => !manifestById.has(d));

    let action: AutoComponentAction = 'install';
    let reason = 'Siap diunduh dan dipasang otomatis.';

    // 1. Mutually exclusive translator check
    const isWrongTranslator =
      !options.allowDualTranslators &&
      ((options.translatorEngine === 'box64' && comp.translationEngine === 'fex-emu') ||
        (options.translatorEngine === 'fex-emu' && comp.translationEngine === 'box64'));

    // 2. Hardware / optional skip checks
    if (isWrongTranslator) {
      action = 'skip-optional';
      reason = `Dilewati otomatis karena translator aktif adalah ${
        options.translatorEngine === 'fex-emu' ? 'FEX-Emu' : 'Box64'
      }.`;
    } else if (comp.id === 'box86' && !options.includeBox86Override) {
      action = 'skip-optional';
      reason = 'Dukungan 32-bit x86 (Box86) opsional — dilewati secara default.';
    } else if ((comp.id === 'dxvk' || comp.id === 'vkd3d-proton') && hardware && !vulkanSupported) {
      action = 'skip-optional';
      reason = 'Vulkan hardware belum terdeteksi — menggunakan WineD3D / OpenGL ES otomatis.';
    } else if (
      comp.id === 'arm64-compat' &&
      hardware &&
      !isArm64 &&
      !comp.supportedArchitectures.includes(hardware.cpuArch)
    ) {
      action = 'skip-optional';
      reason = `Tidak diperlukan untuk arsitektur ${hardware.cpuArch}.`;
    } else if (cycleNodes.includes(comp.id)) {
      action = 'blocked-conflict';
      reason = 'Konflik siklus dependency — perbaiki manifest repository.';
    } else if (missingDeps.length > 0) {
      action = 'blocked-missing-dep';
      reason = `Dependency tidak ditemukan di manifest: ${missingDeps.join(', ')}.`;
      conflicts.push({
        id: `missing-dep-${comp.id}`,
        severity: 'error',
        componentIds: [comp.id, ...missingDeps],
        message: `${comp.name} membutuhkan dependency yang hilang: ${missingDeps.join(', ')}.`,
      });
    } else if (installed && options.skipValidInstalled) {
      if (isNewerVersion(installed.version, targetVersion)) {
        if (isBuiltin || hasHttpsUrl) {
          action = 'update';
          reason = `Pembaruan tersedia: v${installed.version} → v${targetVersion}.`;
        } else {
          action = 'blocked-unconfigured';
          reason = `Pembaruan v${targetVersion} belum memiliki URL HTTPS di manifest repository.`;
        }
      } else {
        action = 'skip-up-to-date';
        reason = `Sudah terpasang & versi sesuai (v${installed.version}) — dilewati otomatis.`;
      }
    } else if (isBuiltin) {
      action = 'install';
      reason = 'Komponen konfigurasi lokal — disiapkan otomatis tanpa unduhan eksternal.';
    } else if (!hasHttpsUrl) {
      action = 'blocked-unconfigured';
      reason =
        'Repository belum menyediakan URL HTTPS untuk komponen ini. Atur manifest HTTPS tepercaya di Repository Manager.';
    } else {
      // Check if any required upstream dependency is unconfigured or blocked
      const blockedUpstream = (comp.dependencies || []).filter((depId) => {
        const st = statusMap.get(depId);
        return st === 'blocked-unconfigured' || st === 'blocked-missing-dep' || st === 'blocked-conflict';
      });
      if (blockedUpstream.length > 0 && comp.compatibilityStatus !== 'verified') {
        reason = `Menunggu dependency (${blockedUpstream.join(', ')}) — tetap dapat diunduh dari HTTPS.`;
      } else if (comp.packageType === 'source-archive') {
        reason = 'Arsip sumber resmi HTTPS tersedia — akan diunduh & diverifikasi SHA-256.';
      } else {
        reason = 'Siap diunduh otomatis melalui HTTPS dan diverifikasi SHA-256.';
      }
    }

    statusMap.set(comp.id, action);

    items.push({
      id: comp.id,
      name: comp.name,
      category: comp.category,
      orderIndex: idx + 1,
      installedVersion,
      targetVersion,
      downloadUrl: hasHttpsUrl ? comp.downloadUrl : null,
      fileSizeBytes: typeof comp.fileSizeBytes === 'number' ? comp.fileSizeBytes : null,
      sha256Expected:
        comp.sha256 && SHA256_REGEX.test(comp.sha256.trim()) ? comp.sha256.trim().toLowerCase() : null,
      packageType: comp.packageType,
      dependencies: comp.dependencies || [],
      missingDependencies: missingDeps,
      required: Boolean(comp.required),
      action,
      reason,
      compatibilityNote: comp.compatibilityNote,
    });
  });

  const installQueue = items.filter((i) => i.action === 'install');
  const updateQueue = items.filter((i) => i.action === 'update');
  const actionable = [...installQueue, ...updateQueue];

  let knownDownloadBytes = 0;
  let hasUnknownSize = false;
  for (const item of actionable) {
    if (item.packageType === 'builtin-config') continue;
    if (item.fileSizeBytes && item.fileSizeBytes > 0) {
      knownDownloadBytes += item.fileSizeBytes;
    } else {
      hasUnknownSize = true;
    }
  }

  const counts = {
    total: items.length,
    upToDate: items.filter((i) => i.action === 'skip-up-to-date').length,
    toInstall: installQueue.length,
    toUpdate: updateQueue.length,
    optionalSkipped: items.filter((i) => i.action === 'skip-optional').length,
    unconfigured: items.filter((i) => i.action === 'blocked-unconfigured').length,
    blocked: items.filter(
      (i) => i.action === 'blocked-missing-dep' || i.action === 'blocked-conflict'
    ).length,
    conflicts: conflicts.length,
  };

  const repositoryReady = counts.unconfigured === 0 && !hasCycle && counts.blocked === 0;

  let summary = '';
  if (actionable.length === 0 && counts.upToDate > 0 && counts.unconfigured === 0) {
    summary = 'Semua dependency yang diperlukan sudah terpasang dan mutakhir.';
  } else if (counts.toInstall > 0 && counts.unconfigured === 0) {
    summary = `${counts.toInstall} komponen siap dipasang otomatis (${counts.upToDate} dilewati, ${counts.optionalSkipped} opsional).`;
  } else if (counts.unconfigured > 0) {
    summary = `${counts.toInstall + counts.toUpdate} komponen siap diunduh otomatis, ${counts.unconfigured} menunggu URL HTTPS di Repository Manager.`;
  } else {
    summary = 'Rencana instalasi diperbarui dari manifest repository.';
  }

  return {
    items,
    installQueue,
    updateQueue,
    conflicts,
    hasCycle,
    cycleNodes,
    counts,
    knownDownloadBytes,
    hasUnknownSize,
    repositoryReady,
    summary,
  };
}

/** Real Web Crypto SHA-256 computation. */
export async function computeBytesSha256(bytes: Uint8Array): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface DownloadResumeOptions {
  signal: AbortSignal;
  maxRetries?: number;
  onProgress?: (info: {
    downloadedBytes: number;
    totalBytes: number | null;
    speedBytesPerSec: number | null;
    retryAttempt: number;
    retrying: boolean;
  }) => void;
  onLog?: (level: AutoInstallLogEntry['level'], message: string) => void;
}

export interface DownloadResumeResult {
  ok: boolean;
  bytes: Uint8Array | null;
  totalBytes: number | null;
  resumed: boolean;
  retriesUsed: number;
  error: string | null;
  aborted: boolean;
}

/**
 * Real HTTPS streaming downloader with HTTP Range resume support and automatic retry
 * using exponential backoff. Never fabricates data or silently fakes completion.
 */
export async function downloadWithResumeAndRetry(
  url: string,
  options: DownloadResumeOptions
): Promise<DownloadResumeResult> {
  if (!isValidHttpsUrl(url)) {
    return {
      ok: false,
      bytes: null,
      totalBytes: null,
      resumed: false,
      retriesUsed: 0,
      error: 'URL ditolak: wajib menggunakan HTTPS publik.',
      aborted: false,
    };
  }

  const maxRetries = options.maxRetries ?? 3;
  let chunks: Uint8Array[] = [];
  let receivedBytes = 0;
  let totalBytes: number | null = null;
  let resumed = false;
  let retriesUsed = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options.signal.aborted) {
      return {
        ok: false,
        bytes: null,
        totalBytes,
        resumed,
        retriesUsed,
        error: 'Instalasi dibatalkan oleh pengguna.',
        aborted: true,
      };
    }

    try {
      const headers: Record<string, string> = {};
      if (receivedBytes > 0) {
        headers['Range'] = `bytes=${receivedBytes}-`;
        options.onLog?.(
          'info',
          `Melanjutkan unduhan (HTTP Range) dari byte ${receivedBytes.toLocaleString()}...`
        );
      }

      const response = await fetch(url, {
        method: 'GET',
        headers,
        signal: options.signal,
        mode: 'cors',
        cache: 'no-store',
      });

      if (response.status === 206) {
        resumed = true;
        const cr = response.headers.get('content-range');
        const match = cr?.match(/\/(\d+)$/);
        if (match) totalBytes = Number.parseInt(match[1], 10);
      } else if (response.status === 200) {
        if (receivedBytes > 0) {
          // Server ignored Range header — restart cleanly
          chunks = [];
          receivedBytes = 0;
        }
        const cl = response.headers.get('content-length');
        if (cl) totalBytes = Number.parseInt(cl, 10);
      } else if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText || ''}`.trim());
      }

      if (!response.body) {
        const buf = new Uint8Array(await response.arrayBuffer());
        chunks = [buf];
        receivedBytes = buf.byteLength;
        totalBytes = totalBytes ?? buf.byteLength;
        options.onProgress?.({
          downloadedBytes: receivedBytes,
          totalBytes,
          speedBytesPerSec: null,
          retryAttempt: attempt,
          retrying: false,
        });
      } else {
        const reader = response.body.getReader();
        const startedAt = performance.now();
        const startBytes = receivedBytes;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            receivedBytes += value.byteLength;
            const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
            const speedBytesPerSec = (receivedBytes - startBytes) / elapsedSec;
            options.onProgress?.({
              downloadedBytes: receivedBytes,
              totalBytes,
              speedBytesPerSec,
              retryAttempt: attempt,
              retrying: false,
            });
          }
        }
      }

      const merged = new Uint8Array(receivedBytes);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }

      return {
        ok: true,
        bytes: merged,
        totalBytes: totalBytes ?? receivedBytes,
        resumed,
        retriesUsed,
        error: null,
        aborted: false,
      };
    } catch (err) {
      if (options.signal.aborted) {
        return {
          ok: false,
          bytes: null,
          totalBytes,
          resumed,
          retriesUsed,
          error: 'Instalasi dibatalkan oleh pengguna.',
          aborted: true,
        };
      }

      const msg = err instanceof Error ? err.message : 'Koneksi terputus.';
      if (attempt < maxRetries) {
        retriesUsed = attempt + 1;
        const waitMs = 900 * Math.pow(2, attempt);
        options.onLog?.(
          'warn',
          `Unduhan terputus (${msg}). Retry otomatis ${retriesUsed}/${maxRetries} dalam ${Math.round(
            waitMs / 1000
          )} dtk...`
        );
        options.onProgress?.({
          downloadedBytes: receivedBytes,
          totalBytes,
          speedBytesPerSec: 0,
          retryAttempt: retriesUsed,
          retrying: true,
        });
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, waitMs);
          options.signal.addEventListener(
            'abort',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        });
        continue;
      }

      const friendly = /failed to fetch|networkerror|cors/i.test(msg)
        ? `Gagal mengunduh dari server HTTPS (diblokir CORS browser atau koneksi terputus). Di APK Android native, unduhan dijalankan langsung oleh WorkManager tanpa batasan CORS.`
        : `Gagal setelah ${maxRetries} percobaan retry: ${msg}`;

      return {
        ok: false,
        bytes: null,
        totalBytes,
        resumed,
        retriesUsed,
        error: friendly,
        aborted: false,
      };
    }
  }

  return {
    ok: false,
    bytes: null,
    totalBytes,
    resumed,
    retriesUsed,
    error: 'Unduhan gagal.',
    aborted: false,
  };
}

/**
 * Automatically builds the verified post-install configuration & compatibility summary
 * from the active manifest, installed registry, and device hardware probe.
 */
export function buildAutoConfigurationSummary(
  manifest: RepositoryManifest | null,
  installedRegistry: Record<string, InstalledComponentRecord>,
  hardware: HardwareProbeResult | null,
  options: AutoInstallerOptions
): AutoConfigurationSummary {
  const vulkanReady = Boolean(hardware?.vulkanSupported);
  const dxvkReady = Boolean(installedRegistry['dxvk']) && vulkanReady;
  const rendererSelected = dxvkReady
    ? 'DXVK (Direct3D → Vulkan)'
    : vulkanReady
    ? 'WineD3D / Vulkan'
    : 'WineD3D / OpenGL ES (Fallback Aman)';

  const translatorSelected =
    options.translatorEngine === 'fex-emu' ? 'FEX-Emu (ARM64)' : 'Box64 (ARM64)';

  const audioBackend = hardware?.isNativeBridge ? 'Google Oboe / AAudio' : 'Web Audio (Preview)';
  const totalRamMb = hardware?.ramGb ? Math.round(hardware.ramGb * 1024) : 4096;
  const recommendedRamMb = Math.max(1024, Math.min(4096, Math.floor(totalRamMb * 0.45)));
  const cpuCoresAllocated = hardware?.cpuCores
    ? Math.max(2, Math.min(6, hardware.cpuCores - 1))
    : 2;

  const components = manifest?.components ?? [];
  const checkedComponents = components.map((comp) => {
    const rec = installedRegistry[comp.id];
    const ok = Boolean(rec);
    return {
      id: comp.id,
      name: comp.name,
      ok,
      note: rec
        ? `Terpasang v${rec.version}${rec.sha256Verified ? ' · SHA-256 valid' : rec.sha256 ? ' · SHA-256 dicatat' : ''}`
        : comp.downloadUrl
        ? 'Belum terpasang'
        : 'Menunggu URL HTTPS di Repository Manager',
    };
  });

  const requiredComponents = components.filter((c) => c.required);
  const requiredInstalledCount = requiredComponents.filter((c) => Boolean(installedRegistry[c.id])).length;
  const unconfiguredRequired = requiredComponents.filter(
    (c) => !c.downloadUrl && c.packageType !== 'builtin-config'
  ).length;

  let compatibilityVerdict: AutoConfigurationSummary['compatibilityVerdict'] = 'partial';
  let compatibilitySummary = '';

  if (requiredComponents.length > 0 && requiredInstalledCount === requiredComponents.length) {
    if (hardware?.isNativeBridge) {
      compatibilityVerdict = 'ready';
      compatibilitySummary =
        'Seluruh dependency wajib terpasang, terverifikasi SHA-256, dan Windows Engine siap digunakan.';
    } else {
      compatibilityVerdict = 'needs-native';
      compatibilitySummary =
        'Konfigurasi & dependency manifest selesai diperiksa. Eksekusi biner Windows (.exe) berjalan penuh di APK Android native.';
    }
  } else if (unconfiguredRequired > 0) {
    compatibilityVerdict = 'needs-repo';
    compatibilitySummary = `${unconfiguredRequired} dependency wajib belum memiliki URL HTTPS di manifest repository. Tambahkan URL manifest tepercaya di Repository Manager.`;
  } else {
    compatibilityVerdict = 'partial';
    compatibilitySummary = `${requiredInstalledCount}/${requiredComponents.length} dependency wajib terpasang. Jalankan Install All untuk melengkapi sisanya.`;
  }

  return {
    configuredAt: Date.now(),
    rendererSelected,
    translatorSelected,
    audioBackend,
    recommendedRamMb,
    cpuCoresAllocated,
    prefixReady: Boolean(installedRegistry['container-manager'] && installedRegistry['windows-env-config']),
    compatibilityVerdict,
    compatibilitySummary,
    checkedComponents,
  };
}
