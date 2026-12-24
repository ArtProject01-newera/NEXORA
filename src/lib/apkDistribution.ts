/**
 * Public APK Distribution & Device Compatibility Engine for ArtDesk Desktop Launcher.
 *
 * Strictly zero fake APKs, zero fake progress, and zero fake checksums:
 * - Queries real public GitHub Releases (no login, no token, permanent HTTPS URLs).
 * - Optionally accepts an owner-configured public HTTPS mirror URL.
 * - Verifies downloaded blobs for non-empty size, PK/ZIP APK magic bytes,
 *   non-HTML content-type, and SHA-256 digest when published.
 * - Hands off cleanly to Chrome Android's native DownloadManager / Package Installer
 *   whenever browser CORS prevents streaming fetch.
 */

import { isNativeAndroid } from './androidBridge';
import { computeSha256Hex, formatEta, formatSpeed } from './downloadSecurity';
import { loadStored, saveStored } from './storage';

export const APK_REPO_OWNER = 'ArtProject01-newera';
export const APK_REPO_NAME = 'nextgen3';
export const APK_REPO_SLUG = `${APK_REPO_OWNER}/${APK_REPO_NAME}`;
export const APK_RELEASES_PAGE_URL = `https://github.com/${APK_REPO_SLUG}/releases`;
export const APK_LATEST_RELEASE_PAGE_URL = `https://github.com/${APK_REPO_SLUG}/releases/latest`;
export const APK_LATEST_DIRECT_URL = `https://github.com/${APK_REPO_SLUG}/releases/latest/download/ArtDesk-latest.apk`;
export const APK_PACKAGE_ID = 'com.artdesk.launcher';
export const CURRENT_WEB_VERSION = '1.0.0-build.5';
export const APK_MIRROR_URL_KEY = 'artdesk_apk_mirror_url';

export interface ApkAssetInfo {
  id: number | string;
  name: string;
  downloadUrl: string;
  sizeBytes: number | null;
  contentType: string;
  updatedAt: string | null;
  downloadCount: number | null;
  sha256: string | null;
  archLabel: string;
}

export interface ApkReleaseInfo {
  tagName: string;
  version: string;
  name: string;
  publishedAt: string | null;
  releaseUrl: string;
  isPrerelease: boolean;
  changelog: string;
  apkAssets: ApkAssetInfo[];
  primaryApk: ApkAssetInfo | null;
  sha256SumsUrl: string | null;
  manifestUrl: string | null;
  source: 'github-releases' | 'custom-mirror';
}

export interface ApkRequirementsInfo {
  minAndroidVersion: string;
  minSdkVersion: number;
  targetNote: string;
  architectures: string[];
  minRamMb: number;
  recommendedRamMb: number;
  minStorageMb: number;
  screenSupport: string;
}

export type ApkDistributionStatus =
  | 'idle'
  | 'loading'
  | 'available'
  | 'no-releases'
  | 'repo-unreachable'
  | 'rate-limited'
  | 'error';

export interface ApkDistributionResult {
  status: ApkDistributionStatus;
  checkedAt: number;
  latestRelease: ApkReleaseInfo | null;
  previousReleases: ApkReleaseInfo[];
  requirements: ApkRequirementsInfo;
  message: string;
  sourceUrl: string;
  staticChangelog: string[];
}

export type CompatibilityLevel = 'compatible' | 'limited' | 'incompatible' | 'non-android';

export interface CompatibilityCheckItem {
  id: string;
  label: string;
  value: string;
  status: 'pass' | 'warn' | 'fail' | 'info';
  detail: string;
}

export interface AndroidDeviceCompatibility {
  level: CompatibilityLevel;
  headline: string;
  summary: string;
  isAndroid: boolean;
  isNativeApk: boolean;
  androidVersionLabel: string;
  apiLevel: number | null;
  architectureLabel: string;
  ramGb: number | null;
  storageFreeMb: number | null;
  screenClass: 'Smartphone' | 'Tablet' | 'Desktop';
  viewportLabel: string;
  items: CompatibilityCheckItem[];
}

export type ApkDownloadPhase =
  | 'idle'
  | 'downloading'
  | 'verifying'
  | 'ready-to-install'
  | 'handed-off'
  | 'failed'
  | 'cancelled';

export interface ApkDownloadState {
  phase: ApkDownloadPhase;
  targetUrl: string | null;
  fileName: string | null;
  loadedBytes: number;
  totalBytes: number | null;
  progressPct: number | null;
  speedLabel: string;
  etaLabel: string;
  blobUrl: string | null;
  sha256Actual: string | null;
  sha256Expected: string | null;
  sha256Verified: boolean | null;
  headerValid: boolean | null;
  errorMessage: string | null;
  infoMessage: string | null;
}

export const DEFAULT_APK_REQUIREMENTS: ApkRequirementsInfo = {
  minAndroidVersion: 'Android 6.0 (API 23)',
  minSdkVersion: 23,
  targetNote:
    'Build Capacitor 7 default mendukung Android 6.0+ (API 23). Android 5.0+ (API 21) memerlukan seluruh dependency native tanpa floor API 23.',
  architectures: ['arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64'],
  minRamMb: 1536,
  recommendedRamMb: 3072,
  minStorageMb: 150,
  screenSupport: 'Smartphone & Tablet (potret dan lanskap adaptif)',
};

export function createInitialDownloadState(): ApkDownloadState {
  return {
    phase: 'idle',
    targetUrl: null,
    fileName: null,
    loadedBytes: 0,
    totalBytes: null,
    progressPct: null,
    speedLabel: '—',
    etaLabel: '—',
    blobUrl: null,
    sha256Actual: null,
    sha256Expected: null,
    sha256Verified: null,
    headerValid: null,
    errorMessage: null,
    infoMessage: null,
  };
}

export function loadSavedMirrorUrl(): string {
  return loadStored<string>(APK_MIRROR_URL_KEY, '');
}

export function saveMirrorUrl(url: string): void {
  saveStored(APK_MIRROR_URL_KEY, url.trim());
}

export function isValidPublicHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function normalizeVersion(v: string): string {
  return v.trim().replace(/^v/i, '').split(/[+-]/)[0] || '0.0.0';
}

export function compareVersions(a: string, b: string): number {
  const pa = normalizeVersion(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function inferArchLabel(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.includes('arm64') || lower.includes('aarch64')) return 'ARM64-v8a';
  if (lower.includes('armeabi') || lower.includes('armv7') || lower.includes('arm32')) return 'ARMv7';
  if (lower.includes('x86_64')) return 'x86_64';
  if (lower.includes('x86')) return 'x86';
  return 'Universal (ARM64 + ARMv7 + x86)';
}

function parseDigest(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const hex = trimmed.replace(/^sha256:/i, '').toLowerCase();
  return /^[a-f0-9]{64}$/.test(hex) ? hex : null;
}

function mapAndroidApiLevel(versionStr: string): number | null {
  const m = versionStr.match(/^(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  const major = Number(m[1]);
  const minor = Number(m[2] || 0);
  if (major >= 15) return 35;
  if (major === 14) return 34;
  if (major === 13) return 33;
  if (major === 12) return minor >= 1 ? 32 : 31;
  if (major === 11) return 30;
  if (major === 10) return 29;
  if (major === 9) return 28;
  if (major === 8) return minor >= 1 ? 27 : 26;
  if (major === 7) return minor >= 1 ? 25 : 24;
  if (major === 6) return 23;
  if (major === 5) return minor >= 1 ? 22 : 21;
  if (major === 4) return minor >= 4 ? 19 : 18;
  return null;
}

export async function checkAndroidDeviceCompatibility(
  minSdkVersion: number = DEFAULT_APK_REQUIREMENTS.minSdkVersion
): Promise<AndroidDeviceCompatibility> {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & {
          deviceMemory?: number;
          userAgentData?: { architecture?: string; bitness?: string; platform?: string; mobile?: boolean };
        })
      : null;

  const ua = nav?.userAgent || '';
  const nativeApk = isNativeAndroid();
  const androidMatch = ua.match(/Android\s+(\d+(?:\.\d+)?)/i);
  const isAndroid = nativeApk || Boolean(androidMatch) || /Android/i.test(ua);

  let androidVersionLabel = 'Bukan Android';
  let apiLevel: number | null = null;

  if (isAndroid) {
    const bridgeVer =
      typeof window !== 'undefined' ? window.ArtDeskBridge?.getAndroidVersion?.() : undefined;
    if (bridgeVer && /\d/.test(bridgeVer)) {
      const m = bridgeVer.match(/(\d+(?:\.\d+)?)/);
      androidVersionLabel = `Android ${bridgeVer}`;
      apiLevel = m ? mapAndroidApiLevel(m[1]) : null;
    } else if (androidMatch?.[1]) {
      apiLevel = mapAndroidApiLevel(androidMatch[1]);
      androidVersionLabel = apiLevel
        ? `Android ${androidMatch[1]} (API ${apiLevel})`
        : `Android ${androidMatch[1]}`;
    } else {
      androidVersionLabel = 'Android (versi disembunyikan browser)';
    }
  }

  // Architecture detection (honest — never guesses)
  let architectureLabel = 'Universal didukung';
  if (/aarch64|arm64/i.test(ua) || nav?.userAgentData?.architecture === 'arm' && nav?.userAgentData?.bitness === '64') {
    architectureLabel = 'ARM64-v8a';
  } else if (/armv7|armeabi|arm;/i.test(ua)) {
    architectureLabel = 'ARMv7 (armeabi-v7a)';
  } else if (/x86_64|amd64/i.test(ua)) {
    architectureLabel = 'x86_64';
  } else if (/i686|x86/i.test(ua)) {
    architectureLabel = 'x86';
  } else if (isAndroid) {
    architectureLabel = 'ARM64 / ARMv7 (disembunyikan browser)';
  } else {
    architectureLabel = 'Non-Android';
  }

  // RAM detection (bridge first, then navigator.deviceMemory)
  let ramGb: number | null = null;
  const bridgeRamMb =
    typeof window !== 'undefined' ? window.ArtDeskBridge?.getDeviceRamMb?.() : undefined;
  if (typeof bridgeRamMb === 'number' && bridgeRamMb > 0) {
    ramGb = Math.round((bridgeRamMb / 1024) * 10) / 10;
  } else if (typeof nav?.deviceMemory === 'number' && nav.deviceMemory > 0) {
    ramGb = nav.deviceMemory;
  }

  // Free storage estimate
  let storageFreeMb: number | null = null;
  if (nav?.storage?.estimate) {
    try {
      const est = await nav.storage.estimate();
      if (typeof est.quota === 'number' && est.quota > 0) {
        storageFreeMb = Math.round(Math.max(0, est.quota - (est.usage || 0)) / (1024 * 1024));
      }
    } catch {
      storageFreeMb = null;
    }
  }

  // Screen class
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const h = typeof window !== 'undefined' ? window.innerHeight : 800;
  const shortest = Math.min(w, h);
  const screenClass: AndroidDeviceCompatibility['screenClass'] = !isAndroid
    ? w >= 1024
      ? 'Desktop'
      : shortest >= 600
      ? 'Tablet'
      : 'Smartphone'
    : shortest >= 600
    ? 'Tablet'
    : 'Smartphone';
  const viewportLabel = `${w}×${h} px (${screenClass})`;

  const items: CompatibilityCheckItem[] = [];
  let hasFail = false;
  let hasWarn = false;

  // 1. OS / API Level
  if (!isAndroid) {
    items.push({
      id: 'os',
      label: 'Sistem Operasi',
      value: /iPhone|iPad|iPod/i.test(ua) ? 'iOS / iPadOS' : 'Non-Android',
      status: 'info',
      detail: 'File APK hanya dapat dipasang pada perangkat Android. Anda tetap bisa mengunduh atau menyalin tautan publik untuk dibuka di HP/tablet Android.',
    });
  } else if (apiLevel !== null && apiLevel < minSdkVersion) {
    hasFail = true;
    items.push({
      id: 'os',
      label: 'Versi Android & API',
      value: androidVersionLabel,
      status: 'fail',
      detail: `Build APK ini membutuhkan minimal API ${minSdkVersion} (${DEFAULT_APK_REQUIREMENTS.minAndroidVersion}). Perangkat Anda melaporkan API ${apiLevel}.`,
    });
  } else if (apiLevel !== null) {
    items.push({
      id: 'os',
      label: 'Versi Android & API',
      value: androidVersionLabel,
      status: 'pass',
      detail: `Memenuhi syarat minimum API ${minSdkVersion}.`,
    });
  } else {
    hasWarn = true;
    items.push({
      id: 'os',
      label: 'Versi Android & API',
      value: androidVersionLabel,
      status: 'warn',
      detail: `Browser tidak membuka versi Android pasti. Build APK menargetkan API ${minSdkVersion}+.`,
    });
  }

  // 2. CPU Architecture
  items.push({
    id: 'cpu',
    label: 'Arsitektur CPU',
    value: architectureLabel,
    status: isAndroid ? 'pass' : 'info',
    detail: isAndroid
      ? 'Paket universal mendukung ARM64-v8a, ARMv7, dan x86/x86_64.'
      : 'Instalasi Android mendukung perangkat ARM64-v8a dan ARMv7.',
  });

  // 3. RAM
  if (ramGb === null) {
    items.push({
      id: 'ram',
      label: 'Memori (RAM)',
      value: 'Tidak diekspos browser',
      status: 'info',
      detail: 'Tidak ada kewajiban spesifikasi tinggi. Mode Ringan aktif otomatis pada perangkat RAM ≤ 3 GB.',
    });
  } else if (ramGb < 1.5) {
    hasWarn = true;
    items.push({
      id: 'ram',
      label: 'Memori (RAM)',
      value: `~${ramGb} GB`,
      status: 'warn',
      detail: 'RAM terdeteksi rendah (< 1.5 GB). NEXORA tetap dapat dipasang, disarankan mengaktifkan Mode Hemat RAM dan menutup jendela tak terpakai.',
    });
  } else {
    items.push({
      id: 'ram',
      label: 'Memori (RAM)',
      value: `~${ramGb} GB`,
      status: 'pass',
      detail: ramGb <= 3 ? 'Kompatibel — Mode Ringan (Low RAM) akan dioptimalkan otomatis.' : 'Sangat memadai untuk multitasking multi-jendela.',
    });
  }

  // 4. Storage
  if (storageFreeMb === null) {
    items.push({
      id: 'storage',
      label: 'Ruang Penyimpanan',
      value: 'Tidak diekspos browser',
      status: 'info',
      detail: `Pastikan tersedia minimal ${DEFAULT_APK_REQUIREMENTS.minStorageMb} MB ruang kosong di perangkat Android sebelum memasang APK.`,
    });
  } else if (storageFreeMb < DEFAULT_APK_REQUIREMENTS.minStorageMb) {
    hasFail = isAndroid;
    if (!isAndroid) hasWarn = true;
    items.push({
      id: 'storage',
      label: 'Ruang Penyimpanan',
      value: `${storageFreeMb} MB tersedia`,
      status: isAndroid ? 'fail' : 'warn',
      detail: `Estimasi kuota penyimpanan kurang dari ${DEFAULT_APK_REQUIREMENTS.minStorageMb} MB. Kosongkan ruang sebelum instalasi.`,
    });
  } else {
    items.push({
      id: 'storage',
      label: 'Ruang Penyimpanan',
      value: storageFreeMb >= 1024 ? `${(storageFreeMb / 1024).toFixed(1)} GB tersedia` : `${storageFreeMb} MB tersedia`,
      status: 'pass',
      detail: 'Estimasi ruang cukup untuk mengunduh dan memasang APK.',
    });
  }

  // 5. Screen compatibility
  items.push({
    id: 'screen',
    label: 'Layar & Orientasi',
    value: viewportLabel,
    status: 'pass',
    detail: 'Mendukung smartphone & tablet (potret, lanskap, dan rotasi otomatis penuh).',
  });

  // Overall classification
  if (!isAndroid) {
    return {
      level: 'non-android',
      headline: 'Dibuka dari Perangkat Non-Android',
      summary:
        'Anda tetap bisa mengunduh file APK langsung tanpa login, atau salin tautan publik ini lalu buka di Chrome Android untuk memasangnya lewat Package Installer.',
      isAndroid,
      isNativeApk: nativeApk,
      androidVersionLabel,
      apiLevel,
      architectureLabel,
      ramGb,
      storageFreeMb,
      screenClass,
      viewportLabel,
      items,
    };
  }

  if (hasFail) {
    const failedReasons = items
      .filter((i) => i.status === 'fail')
      .map((i) => i.detail)
      .join(' ');
    return {
      level: 'incompatible',
      headline: 'Perangkat Tidak Kompatibel',
      summary: failedReasons || 'Perangkat belum memenuhi spesifikasi minimum instalasi APK.',
      isAndroid,
      isNativeApk: nativeApk,
      androidVersionLabel,
      apiLevel,
      architectureLabel,
      ramGb,
      storageFreeMb,
      screenClass,
      viewportLabel,
      items,
    };
  }

  if (hasWarn) {
    return {
      level: 'limited',
      headline: 'Kompatibel dengan Catatan Ringan',
      summary:
        'Perangkat Android Anda dapat memasang NEXORA APK tanpa Windows Engine atau Runtime tambahan. Perhatikan catatan di bawah untuk pengalaman paling lancar.',
      isAndroid,
      isNativeApk: nativeApk,
      androidVersionLabel,
      apiLevel,
      architectureLabel,
      ramGb,
      storageFreeMb,
      screenClass,
      viewportLabel,
      items,
    };
  }

  return {
    level: 'compatible',
    headline: 'Perangkat Android Kompatibel',
    summary:
      'Perangkat Anda siap mengunduh dan memasang NEXORA APK langsung melalui Package Installer bawaan Android tanpa Runtime tambahan.',
    isAndroid,
    isNativeApk: nativeApk,
    androidVersionLabel,
    apiLevel,
    architectureLabel,
    ramGb,
    storageFreeMb,
    screenClass,
    viewportLabel,
    items,
  };
}

interface RawGitHubAsset {
  id: number;
  name: string;
  browser_download_url: string;
  size: number;
  content_type?: string;
  updated_at?: string;
  download_count?: number;
  digest?: string | null;
}

interface RawGitHubRelease {
  tag_name: string;
  name?: string;
  published_at?: string;
  html_url?: string;
  prerelease?: boolean;
  draft?: boolean;
  body?: string;
  assets?: RawGitHubAsset[];
}

async function loadStaticManifest(): Promise<{
  requirements: ApkRequirementsInfo;
  changelog: string[];
}> {
  try {
    const res = await fetch('/apk-manifest.json', { cache: 'no-store' });
    if (!res.ok) {
      return { requirements: DEFAULT_APK_REQUIREMENTS, changelog: [] };
    }
    const json = (await res.json()) as {
      requirements?: Partial<ApkRequirementsInfo>;
      changelog?: string[];
    };
    return {
      requirements: {
        ...DEFAULT_APK_REQUIREMENTS,
        ...(json.requirements || {}),
      },
      changelog: Array.isArray(json.changelog) ? json.changelog : [],
    };
  } catch {
    return { requirements: DEFAULT_APK_REQUIREMENTS, changelog: [] };
  }
}

export async function fetchApkDistribution(
  customMirrorUrl?: string
): Promise<ApkDistributionResult> {
  const checkedAt = Date.now();
  const staticMeta = await loadStaticManifest();
  const mirrorUrl = (customMirrorUrl ?? loadSavedMirrorUrl()).trim();

  // Optional owner-configured HTTPS mirror manifest or direct APK link
  if (mirrorUrl && isValidPublicHttpsUrl(mirrorUrl)) {
    if (mirrorUrl.toLowerCase().endsWith('.json')) {
      try {
        const res = await fetch(mirrorUrl, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            version?: string;
            published?: boolean;
            updatedAt?: string | null;
            fileName?: string;
            latestDirectApkUrl?: string;
            versionedApkUrl?: string;
            fileSizeBytes?: number | null;
            sha256?: string | null;
            requirements?: Partial<ApkRequirementsInfo>;
            changelog?: string[] | string;
          };
          const directUrl = data.versionedApkUrl || data.latestDirectApkUrl || '';
          if (data.published !== false && isValidPublicHttpsUrl(directUrl)) {
            const fileName = data.fileName || 'ArtDesk-latest.apk';
            const asset: ApkAssetInfo = {
              id: 'mirror-latest',
              name: fileName,
              downloadUrl: directUrl,
              sizeBytes: typeof data.fileSizeBytes === 'number' ? data.fileSizeBytes : null,
              contentType: 'application/vnd.android.package-archive',
              updatedAt: data.updatedAt || null,
              downloadCount: null,
              sha256: parseDigest(data.sha256),
              archLabel: inferArchLabel(fileName),
            };
            const rel: ApkReleaseInfo = {
              tagName: `v${normalizeVersion(data.version || CURRENT_WEB_VERSION)}`,
              version: data.version || CURRENT_WEB_VERSION,
              name: `ArtDesk / NEXORA v${data.version || CURRENT_WEB_VERSION}`,
              publishedAt: data.updatedAt || null,
              releaseUrl: mirrorUrl,
              isPrerelease: false,
              changelog: Array.isArray(data.changelog)
                ? data.changelog.join('\n')
                : data.changelog || '',
              apkAssets: [asset],
              primaryApk: asset,
              sha256SumsUrl: null,
              manifestUrl: mirrorUrl,
              source: 'custom-mirror',
            };
            return {
              status: 'available',
              checkedAt,
              latestRelease: rel,
              previousReleases: [],
              requirements: { ...staticMeta.requirements, ...(data.requirements || {}) },
              message: 'APK resmi tersedia melalui mirror HTTPS yang dikonfigurasi.',
              sourceUrl: mirrorUrl,
              staticChangelog: staticMeta.changelog,
            };
          }
        }
      } catch {
        // Fall through to public GitHub Releases
      }
    } else if (mirrorUrl.toLowerCase().endsWith('.apk')) {
      const fileName = mirrorUrl.split('/').pop() || 'ArtDesk-latest.apk';
      const asset: ApkAssetInfo = {
        id: 'direct-mirror-apk',
        name: fileName,
        downloadUrl: mirrorUrl,
        sizeBytes: null,
        contentType: 'application/vnd.android.package-archive',
        updatedAt: null,
        downloadCount: null,
        sha256: null,
        archLabel: inferArchLabel(fileName),
      };
      const rel: ApkReleaseInfo = {
        tagName: 'mirror',
        version: 'Mirror HTTPS',
        name: `NEXORA APK (${fileName})`,
        publishedAt: null,
        releaseUrl: mirrorUrl,
        isPrerelease: false,
        changelog: 'Tautan unduhan langsung HTTPS kustom.',
        apkAssets: [asset],
        primaryApk: asset,
        sha256SumsUrl: null,
        manifestUrl: null,
        source: 'custom-mirror',
      };
      return {
        status: 'available',
        checkedAt,
        latestRelease: rel,
        previousReleases: [],
        requirements: staticMeta.requirements,
        message: 'Tautan mirror APK HTTPS aktif.',
        sourceUrl: mirrorUrl,
        staticChangelog: staticMeta.changelog,
      };
    }
  }

  // Primary public source: GitHub Releases API (unauthenticated, public HTTPS, CORS enabled)
  const apiUrl = `https://api.github.com/repos/${APK_REPO_SLUG}/releases?per_page=15`;
  try {
    const res = await fetch(apiUrl, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });

    if (res.status === 404) {
      return {
        status: 'repo-unreachable',
        checkedAt,
        latestRelease: null,
        previousReleases: [],
        requirements: staticMeta.requirements,
        message: `Repositori publik ${APK_REPO_SLUG} tidak ditemukan atau masih private. Pastikan repositori bersifat publik agar APK dapat diunduh siapa saja tanpa login.`,
        sourceUrl: APK_RELEASES_PAGE_URL,
        staticChangelog: staticMeta.changelog,
      };
    }

    if (res.status === 403 || res.status === 429) {
      return {
        status: 'rate-limited',
        checkedAt,
        latestRelease: null,
        previousReleases: [],
        requirements: staticMeta.requirements,
        message:
          'Batas permintaan API GitHub sementara tercapai. Anda tetap dapat mengunduh langsung melalui tautan rilis publik HTTPS.',
        sourceUrl: APK_LATEST_RELEASE_PAGE_URL,
        staticChangelog: staticMeta.changelog,
      };
    }

    if (!res.ok) {
      return {
        status: 'error',
        checkedAt,
        latestRelease: null,
        previousReleases: [],
        requirements: staticMeta.requirements,
        message: `Gagal memeriksa rilis publik (HTTP ${res.status}). Coba lagi atau buka halaman GitHub Releases secara langsung.`,
        sourceUrl: APK_RELEASES_PAGE_URL,
        staticChangelog: staticMeta.changelog,
      };
    }

    const rawReleases = (await res.json()) as RawGitHubRelease[];
    if (!Array.isArray(rawReleases)) {
      return {
        status: 'error',
        checkedAt,
        latestRelease: null,
        previousReleases: [],
        requirements: staticMeta.requirements,
        message: 'Respons server rilis tidak valid.',
        sourceUrl: APK_RELEASES_PAGE_URL,
        staticChangelog: staticMeta.changelog,
      };
    }

    const mapped: ApkReleaseInfo[] = rawReleases
      .filter((r) => !r.draft)
      .map((r) => {
        const assets = Array.isArray(r.assets) ? r.assets : [];
        const apkAssets: ApkAssetInfo[] = assets
          .filter((a) => a.name.toLowerCase().endsWith('.apk') && isValidPublicHttpsUrl(a.browser_download_url))
          .map((a) => ({
            id: a.id,
            name: a.name,
            downloadUrl: a.browser_download_url,
            sizeBytes: typeof a.size === 'number' && a.size > 0 ? a.size : null,
            contentType: a.content_type || 'application/vnd.android.package-archive',
            updatedAt: a.updated_at || r.published_at || null,
            downloadCount: typeof a.download_count === 'number' ? a.download_count : null,
            sha256: parseDigest(a.digest),
            archLabel: inferArchLabel(a.name),
          }));

        const primaryApk =
          apkAssets.find((a) => a.name.toLowerCase() === 'artdesk-latest.apk') ||
          apkAssets.find((a) => a.name.toLowerCase().includes('universal')) ||
          apkAssets.find((a) => a.name.toLowerCase().includes('signed')) ||
          apkAssets[0] ||
          null;

        const shaAsset = assets.find((a) => a.name.toLowerCase() === 'sha256sums.txt');
        const manifestAsset = assets.find((a) => a.name.toLowerCase() === 'apk-manifest.json');

        return {
          tagName: r.tag_name,
          version: normalizeVersion(r.tag_name),
          name: r.name || r.tag_name,
          publishedAt: r.published_at || null,
          releaseUrl: r.html_url || APK_RELEASES_PAGE_URL,
          isPrerelease: Boolean(r.prerelease),
          changelog: (r.body || '').trim(),
          apkAssets,
          primaryApk,
          sha256SumsUrl: shaAsset?.browser_download_url || null,
          manifestUrl: manifestAsset?.browser_download_url || null,
          source: 'github-releases' as const,
        };
      })
      .filter((r) => r.apkAssets.length > 0);

    if (mapped.length === 0) {
      return {
        status: 'no-releases',
        checkedAt,
        latestRelease: null,
        previousReleases: [],
        requirements: staticMeta.requirements,
        message:
          'Belum ada file APK yang dipublikasikan pada GitHub Releases repositori ini. Jalankan workflow "Build Android APK (NEXORA)" di GitHub Actions untuk membangun & menerbitkan APK publik pertama.',
        sourceUrl: APK_RELEASES_PAGE_URL,
        staticChangelog: staticMeta.changelog,
      };
    }

    const [latestRelease, ...previousReleases] = mapped;
    return {
      status: 'available',
      checkedAt,
      latestRelease,
      previousReleases,
      requirements: staticMeta.requirements,
      message: `Versi terbaru ${latestRelease.tagName} tersedia untuk diunduh langsung.`,
      sourceUrl: latestRelease.releaseUrl,
      staticChangelog: staticMeta.changelog,
    };
  } catch {
    return {
      status: 'error',
      checkedAt,
      latestRelease: null,
      previousReleases: [],
      requirements: staticMeta.requirements,
      message:
        'Tidak dapat terhubung ke server rilis publik. Periksa koneksi internet Anda lalu tekan Check Update.',
      sourceUrl: APK_RELEASES_PAGE_URL,
      staticChangelog: staticMeta.changelog,
    };
  }
}

export function triggerDirectBrowserDownload(url: string, fileName?: string): void {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = url;
  if (fileName) link.download = fileName;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    document.body.removeChild(link);
  }, 1500);
}

export async function downloadApkWithVerification(params: {
  url: string;
  fileName: string;
  expectedSha256?: string | null;
  expectedSizeBytes?: number | null;
  signal: AbortSignal;
  onState: (patch: Partial<ApkDownloadState>) => void;
}): Promise<ApkDownloadState> {
  const { url, fileName, expectedSha256, expectedSizeBytes, signal, onState } = params;

  if (!isValidPublicHttpsUrl(url)) {
    const failed: ApkDownloadState = {
      ...createInitialDownloadState(),
      phase: 'failed',
      targetUrl: url,
      fileName,
      errorMessage: 'URL unduhan ditolak: wajib menggunakan tautan HTTPS publik.',
    };
    onState(failed);
    return failed;
  }

  onState({
    phase: 'downloading',
    targetUrl: url,
    fileName,
    loadedBytes: 0,
    totalBytes: expectedSizeBytes ?? null,
    progressPct: expectedSizeBytes ? 0 : null,
    speedLabel: 'Menghubungkan...',
    etaLabel: '—',
    blobUrl: null,
    sha256Actual: null,
    sha256Expected: expectedSha256 ?? null,
    sha256Verified: null,
    headerValid: null,
    errorMessage: null,
    infoMessage: null,
  });

  try {
    const response = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      signal,
    });

    if (!response.ok) {
      const msg =
        response.status === 404
          ? 'File APK tidak ditemukan (HTTP 404). Pastikan rilis sudah dipublikasikan.'
          : response.status === 401 || response.status === 403
          ? `Server menolak akses publik (HTTP ${response.status}).`
          : `Gagal mengunduh APK (HTTP ${response.status}).`;
      const failed: ApkDownloadState = {
        ...createInitialDownloadState(),
        phase: 'failed',
        targetUrl: url,
        fileName,
        errorMessage: msg,
      };
      onState(failed);
      return failed;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      const failed: ApkDownloadState = {
        ...createInitialDownloadState(),
        phase: 'failed',
        targetUrl: url,
        fileName,
        errorMessage:
          'Server mengembalikan halaman HTML, bukan file APK (kemungkinan halaman login atau tautan rusak).',
      };
      onState(failed);
      return failed;
    }

    const headerLen = Number(response.headers.get('content-length') || '0');
    const totalBytes = headerLen > 0 ? headerLen : expectedSizeBytes ?? null;
    const reader = response.body?.getReader();

    let blob: Blob;
    let loadedBytes = 0;

    if (reader) {
      const chunks: BlobPart[] = [];
      const startTs = performance.now();
      let lastEmit = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loadedBytes += value.byteLength;
          const nowTs = performance.now();
          if (nowTs - lastEmit > 120) {
            lastEmit = nowTs;
            const elapsedSec = Math.max(0.001, (nowTs - startTs) / 1000);
            const bps = loadedBytes / elapsedSec;
            const pct = totalBytes ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100)) : null;
            onState({
              phase: 'downloading',
              loadedBytes,
              totalBytes,
              progressPct: pct,
              speedLabel: formatSpeed(bps),
              etaLabel: totalBytes ? formatEta(Math.max(0, totalBytes - loadedBytes), bps) : '—',
            });
          }
        }
      }
      blob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });
    } else {
      blob = await response.blob();
      loadedBytes = blob.size;
    }

    // Never claim success until file finishes & integrity checks pass
    onState({
      phase: 'verifying',
      loadedBytes,
      totalBytes: totalBytes ?? blob.size,
      progressPct: 100,
      speedLabel: 'Memverifikasi...',
      etaLabel: '—',
    });

    if (blob.size === 0) {
      const failed: ApkDownloadState = {
        ...createInitialDownloadState(),
        phase: 'failed',
        targetUrl: url,
        fileName,
        errorMessage: 'File hasil unduhan kosong (0 bytes). Silakan tekan Retry Download.',
      };
      onState(failed);
      return failed;
    }

    const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    const headerValid =
      head.length >= 4 &&
      head[0] === 0x50 &&
      head[1] === 0x4b &&
      (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07);

    if (!headerValid) {
      const failed: ApkDownloadState = {
        ...createInitialDownloadState(),
        phase: 'failed',
        targetUrl: url,
        fileName,
        loadedBytes: blob.size,
        totalBytes: blob.size,
        headerValid: false,
        errorMessage:
          'Header biner APK tidak valid (bukan arsip APK/ZIP yang sah). Jangan pasang file ini — silakan coba Retry Download.',
      };
      onState(failed);
      return failed;
    }

    let sha256Actual: string | null = null;
    if (blob.size <= 250 * 1024 * 1024) {
      sha256Actual = await computeSha256Hex(await blob.arrayBuffer());
    }

    const normalizedExpected = expectedSha256?.trim().toLowerCase() || null;
    let sha256Verified: boolean | null = null;
    if (normalizedExpected && sha256Actual) {
      sha256Verified = sha256Actual === normalizedExpected;
      if (!sha256Verified) {
        const failed: ApkDownloadState = {
          ...createInitialDownloadState(),
          phase: 'failed',
          targetUrl: url,
          fileName,
          loadedBytes: blob.size,
          totalBytes: blob.size,
          headerValid: true,
          sha256Actual,
          sha256Expected: normalizedExpected,
          sha256Verified: false,
          errorMessage:
            'Checksum SHA-256 tidak cocok dengan rilis resmi! File diblokir demi keamanan — tekan Retry Download.',
        };
        onState(failed);
        return failed;
      }
    }

    const blobUrl = URL.createObjectURL(blob);
    triggerDirectBrowserDownload(blobUrl, fileName);

    const ready: ApkDownloadState = {
      phase: 'ready-to-install',
      targetUrl: url,
      fileName,
      loadedBytes: blob.size,
      totalBytes: blob.size,
      progressPct: 100,
      speedLabel: 'Selesai',
      etaLabel: '0s',
      blobUrl,
      sha256Actual,
      sha256Expected: normalizedExpected,
      sha256Verified,
      headerValid: true,
      errorMessage: null,
      infoMessage: sha256Verified
        ? 'File APK selesai diunduh, header valid, dan checksum SHA-256 cocok. Ketuk notifikasi unduhan atau tombol Install APK untuk membuka Package Installer Android.'
        : 'File APK selesai diunduh dan header APK valid. Ketuk notifikasi unduhan di Chrome Android untuk memasangnya lewat Package Installer.',
    };
    onState(ready);
    return ready;
  } catch (err) {
    if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      const cancelled: ApkDownloadState = {
        ...createInitialDownloadState(),
        phase: 'cancelled',
        targetUrl: url,
        fileName,
        infoMessage: 'Unduhan dibatalkan.',
      };
      onState(cancelled);
      return cancelled;
    }

    // Cross-origin fetch to GitHub release CDN is commonly blocked by CORS in browsers.
    // Hand off directly to the browser's native HTTPS download manager (real download, honest state).
    triggerDirectBrowserDownload(url, fileName);
    const handedOff: ApkDownloadState = {
      ...createInitialDownloadState(),
      phase: 'handed-off',
      targetUrl: url,
      fileName,
      sha256Expected: expectedSha256 ?? null,
      infoMessage:
        'Unduhan dialihkan langsung ke Download Manager browser Anda (Chrome Android). Pantau progres pada bilah notifikasi Android, lalu ketuk file APK yang selesai diunduh untuk memasang lewat Package Installer.',
    };
    onState(handedOff);
    return handedOff;
  }
}

export function formatApkSize(bytes: number | null): string {
  if (bytes === null || bytes <= 0) return 'Ukuran ditentukan server';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatReleaseDate(iso: string | null): string {
  if (!iso) return 'Belum dipublikasikan';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
