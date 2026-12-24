import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  History,
  Info,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import {
  APK_LATEST_DIRECT_URL,
  APK_LATEST_RELEASE_PAGE_URL,
  APK_PACKAGE_ID,
  APK_RELEASES_PAGE_URL,
  APK_REPO_SLUG,
  CURRENT_WEB_VERSION,
  checkAndroidDeviceCompatibility,
  compareVersions,
  createInitialDownloadState,
  downloadApkWithVerification,
  fetchApkDistribution,
  formatApkSize,
  formatReleaseDate,
  isValidPublicHttpsUrl,
  loadSavedMirrorUrl,
  saveMirrorUrl,
  triggerDirectBrowserDownload,
  type AndroidDeviceCompatibility,
  type ApkAssetInfo,
  type ApkDistributionResult,
  type ApkDownloadState,
  type ApkReleaseInfo,
} from '../../lib/apkDistribution';
import { formatBytes } from '../../lib/androidBridge';
import { emitCompanionEvent } from '../../context/CompanionContext';

interface ApkDownloadAppProps {
  /** When true, renders full-viewport standalone public download page (e.g. ?download=apk) */
  standalone?: boolean;
  /** Callback to enter the ArtDesk web desktop when in standalone mode */
  onOpenWebDesktop?: () => void;
  /** Optional toast callback when mounted inside LauncherContext */
  onNotify?: (message: string) => void;
}

export const ApkDownloadApp: React.FC<ApkDownloadAppProps> = ({
  standalone = false,
  onOpenWebDesktop,
  onNotify,
}) => {
  const [distribution, setDistribution] = useState<ApkDistributionResult | null>(null);
  const [checking, setChecking] = useState(true);
  const [compat, setCompat] = useState<AndroidDeviceCompatibility | null>(null);
  const [downloadState, setDownloadState] = useState<ApkDownloadState>(() =>
    createInitialDownloadState()
  );
  const [selectedAsset, setSelectedAsset] = useState<ApkAssetInfo | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [mirrorOpen, setMirrorOpen] = useState(false);
  const [mirrorInput, setMirrorInput] = useState(() => loadSavedMirrorUrl());
  const [mirrorError, setMirrorError] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const notify = useCallback(
    (msg: string) => {
      if (onNotify) {
        onNotify(msg);
      } else {
        setLocalNotice(msg);
        window.setTimeout(() => {
          setLocalNotice((prev) => (prev === msg ? null : prev));
        }, 3200);
      }
    },
    [onNotify]
  );

  const refreshDistribution = useCallback(
    async (overrideMirror?: string, showToastMsg = false) => {
      setChecking(true);
      try {
        const res = await fetchApkDistribution(overrideMirror);
        setDistribution(res);
        setSelectedAsset(res.latestRelease?.primaryApk ?? null);
        const device = await checkAndroidDeviceCompatibility(res.requirements.minSdkVersion);
        setCompat(device);
        if (showToastMsg) {
          if (res.status === 'available' && res.latestRelease) {
            const cmp = compareVersions(res.latestRelease.version, CURRENT_WEB_VERSION);
            notify(
              cmp > 0
                ? `Pembaruan tersedia: ${res.latestRelease.tagName}`
                : `Rilis publik ditemukan: ${res.latestRelease.tagName}`
            );
            emitCompanionEvent({
              kind: 'update_complete',
              reason: `Cek update selesai (${res.latestRelease.tagName})`,
            });
          } else {
            notify(res.message);
          }
        }
      } finally {
        setChecking(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    void refreshDistribution(undefined, false);
    return () => {
      abortRef.current?.abort();
    };
  }, [refreshDistribution]);

  // Revoke previous object URL when replaced or unmounted
  const prevBlobRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevBlobRef.current && prevBlobRef.current !== downloadState.blobUrl) {
      URL.revokeObjectURL(prevBlobRef.current);
    }
    prevBlobRef.current = downloadState.blobUrl;
  }, [downloadState.blobUrl]);

  useEffect(() => {
    return () => {
      if (prevBlobRef.current) {
        URL.revokeObjectURL(prevBlobRef.current);
      }
    };
  }, []);

  const latestRelease = distribution?.latestRelease ?? null;
  const activeAsset = selectedAsset ?? latestRelease?.primaryApk ?? null;

  const updateComparison = useMemo(() => {
    if (!latestRelease) return null;
    if (latestRelease.source === 'custom-mirror' && latestRelease.tagName === 'mirror') {
      return { label: 'Mirror Aktif', isNewer: false };
    }
    const cmp = compareVersions(latestRelease.version, CURRENT_WEB_VERSION);
    if (cmp > 0) return { label: `Update Tersedia (${latestRelease.tagName})`, isNewer: true };
    if (cmp === 0) return { label: `Versi Terbaru (${latestRelease.tagName})`, isNewer: false };
    return { label: `Rilis ${latestRelease.tagName}`, isNewer: false };
  }, [latestRelease]);

  const startDownloadAsset = async (asset: ApkAssetInfo) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSelectedAsset(asset);

    await downloadApkWithVerification({
      url: asset.downloadUrl,
      fileName: asset.name,
      expectedSha256: asset.sha256,
      expectedSizeBytes: asset.sizeBytes,
      signal: controller.signal,
      onState: (patch) => {
        setDownloadState((prev) => ({ ...prev, ...patch }));
        if (patch.phase === 'ready-to-install') {
          emitCompanionEvent({
            kind: 'download_success',
            reason: `${asset.name} selesai diunduh`,
          });
        } else if (patch.phase === 'failed') {
          emitCompanionEvent({
            kind: 'download_failed',
            reason: patch.errorMessage || 'Unduhan APK gagal',
          });
        }
      },
    });
  };

  const handleDownloadLatest = () => {
    const asset = latestRelease?.primaryApk;
    if (!asset) {
      notify('Belum ada file APK yang dipublikasikan di GitHub Releases.');
      return;
    }
    void startDownloadAsset(asset);
  };

  const handleInstallApk = () => {
    if (downloadState.phase === 'ready-to-install' && downloadState.blobUrl && downloadState.fileName) {
      triggerDirectBrowserDownload(downloadState.blobUrl, downloadState.fileName);
      setInstallGuideOpen(true);
      notify('Ketuk file APK di notifikasi Chrome untuk membuka Package Installer Android.');
      return;
    }
    if (downloadState.phase === 'handed-off' && downloadState.targetUrl && downloadState.fileName) {
      setInstallGuideOpen(true);
      notify('Tunggu unduhan browser selesai, lalu ketuk APK untuk memasang lewat Package Installer.');
      return;
    }
    notify('Unduh file APK terlebih dahulu sampai selesai sebelum memasang.');
  };

  const handleRetryDownload = () => {
    const targetUrl = downloadState.targetUrl || activeAsset?.downloadUrl;
    const targetName = downloadState.fileName || activeAsset?.name || 'ArtDesk-latest.apk';
    if (!targetUrl) {
      void refreshDistribution(undefined, true);
      return;
    }
    const matchingAsset: ApkAssetInfo = activeAsset && activeAsset.downloadUrl === targetUrl
      ? activeAsset
      : {
          id: 'retry',
          name: targetName,
          downloadUrl: targetUrl,
          sizeBytes: downloadState.totalBytes,
          contentType: 'application/vnd.android.package-archive',
          updatedAt: null,
          downloadCount: null,
          sha256: downloadState.sha256Expected,
          archLabel: 'Universal',
        };
    void startDownloadAsset(matchingAsset);
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify('Disalin ke papan klip.');
      window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1800);
    } catch {
      notify('Tidak dapat menyalin otomatis.');
    }
  };

  const handleSaveMirror = async (e: React.FormEvent) => {
    e.preventDefault();
    setMirrorError(null);
    const trimmed = mirrorInput.trim();
    if (trimmed && !isValidPublicHttpsUrl(trimmed)) {
      setMirrorError('Masukkan URL HTTPS publik yang valid (contoh: https://domainanda.com/apk-manifest.json atau .apk).');
      return;
    }
    saveMirrorUrl(trimmed);
    setMirrorOpen(false);
    await refreshDistribution(trimmed, true);
  };

  const publicShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?download=apk`
      : APK_LATEST_RELEASE_PAGE_URL;

  const isBusyDownloading =
    downloadState.phase === 'downloading' || downloadState.phase === 'verifying';
  const canInstall =
    downloadState.phase === 'ready-to-install' || downloadState.phase === 'handed-off';
  const statusAvailable = distribution?.status === 'available' && Boolean(latestRelease?.primaryApk);

  const fileStatusMeta = (() => {
    if (checking) {
      return {
        label: 'Memeriksa server rilis...',
        cls: 'border-sky-400/45 bg-sky-500/15 text-sky-800 dark:text-sky-200',
      };
    }
    if (statusAvailable) {
      return {
        label: 'Tersedia untuk Unduhan Publik',
        cls: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200',
      };
    }
    if (distribution?.status === 'no-releases') {
      return {
        label: 'Menunggu Publikasi Rilis Pertama',
        cls: 'border-amber-500/45 bg-amber-500/15 text-amber-900 dark:text-amber-200',
      };
    }
    return {
      label: 'Server Rilis Tidak Terjangkau',
      cls: 'border-rose-500/45 bg-rose-500/15 text-rose-800 dark:text-rose-200',
    };
  })();

  const compatMeta = (() => {
    if (!compat) return null;
    if (compat.level === 'compatible') {
      return {
        cls: 'border-emerald-500/40 bg-emerald-500/12 text-emerald-900 dark:text-emerald-100',
        icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />,
      };
    }
    if (compat.level === 'incompatible') {
      return {
        cls: 'border-rose-500/45 bg-rose-500/12 text-rose-900 dark:text-rose-100',
        icon: <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />,
      };
    }
    if (compat.level === 'limited') {
      return {
        cls: 'border-amber-500/45 bg-amber-500/12 text-amber-950 dark:text-amber-100',
        icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />,
      };
    }
    return {
      cls: 'border-sky-500/40 bg-sky-500/12 text-sky-950 dark:text-sky-100',
      icon: <Info className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />,
    };
  })();

  const req = distribution?.requirements;

  const content = (
    <div className="mx-auto w-full max-w-4xl space-y-4">
      {/* Standalone Header */}
      {standalone && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-3 dark:border-white/10">
          <div className="flex items-center gap-3">
            <img
              src="./nexora-icon-192.png"
              alt="NEXORA"
              className="h-11 w-11 object-contain drop-shadow-md"
            />
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                NEXORA Launcher
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Halaman Unduhan APK Publik — Tanpa Login · Tanpa Runtime Tambahan
              </p>
            </div>
          </div>
          {onOpenWebDesktop && (
            <button
              type="button"
              onClick={onOpenWebDesktop}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/70 px-3.5 text-xs font-semibold text-slate-800 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Buka Desktop Web
            </button>
          )}
        </header>
      )}

      {/* Hero APK Distribution Card */}
      <section className="hd-settings-card relative overflow-hidden rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <img
              src="./nexora-icon-192.png"
              alt="NEXORA"
              className="h-14 w-14 shrink-0 object-contain drop-shadow-[0_8px_20px_rgba(67,56,202,0.4)]"
            />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  Download NEXORA APK
                </h2>
                <span
                  className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[0.6875rem] font-semibold ${fileStatusMeta.cls}`}
                >
                  {fileStatusMeta.label}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Pasang langsung melalui <strong>Package Installer</strong> bawaan Android. Tidak
                memerlukan akun, login developer, Windows Engine, maupun instalasi Android Runtime
                tambahan.
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] text-slate-600 dark:text-slate-300">
                <span className="font-mono-tabular">Package: {APK_PACKAGE_ID}</span>
                <span>•</span>
                <span>{updateComparison?.label ?? `Versi web: v${CURRENT_WEB_VERSION}`}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checking}
              onClick={() => void refreshDistribution(undefined, true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/60 px-3 text-xs font-semibold text-slate-800 hover:bg-white disabled:opacity-50 dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/18"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              Check Update
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('share', publicShareUrl)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/60 px-3 text-xs font-semibold text-slate-800 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/18"
            >
              {copiedKey === 'share' ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Salin Link Publik
            </button>
          </div>
        </div>

        {/* File Metadata Grid */}
        <dl className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200/70 bg-white/45 p-3 text-xs sm:grid-cols-4 dark:border-white/10 dark:bg-slate-950/35">
          <div>
            <dt className="text-[0.6875rem] text-slate-500 dark:text-slate-400">Versi Aplikasi</dt>
            <dd className="font-mono-tabular mt-0.5 font-semibold text-slate-900 dark:text-white">
              {latestRelease ? latestRelease.tagName : 'Belum ada rilis'}
            </dd>
          </div>
          <div>
            <dt className="text-[0.6875rem] text-slate-500 dark:text-slate-400">Ukuran File</dt>
            <dd className="font-mono-tabular mt-0.5 font-semibold text-slate-900 dark:text-white">
              {activeAsset ? formatApkSize(activeAsset.sizeBytes) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[0.6875rem] text-slate-500 dark:text-slate-400">Tanggal Update</dt>
            <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
              {latestRelease ? formatReleaseDate(latestRelease.publishedAt) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[0.6875rem] text-slate-500 dark:text-slate-400">Status File</dt>
            <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
              {statusAvailable ? 'Siap Diunduh (HTTPS)' : 'Belum Tersedia'}
            </dd>
          </div>
        </dl>

        {/* Primary Action Buttons */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!statusAvailable || isBusyDownloading}
            onClick={() => {
              if (activeAsset) void startDownloadAsset(activeAsset);
            }}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#1677ff] to-[#0ea5e9] px-4 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(22,119,255,0.32)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-4 w-4" />
            Download APK
          </button>

          <button
            type="button"
            disabled={!statusAvailable || isBusyDownloading}
            onClick={handleDownloadLatest}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-900 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-45 dark:text-sky-100"
          >
            <Download className="h-3.5 w-3.5" />
            Download Latest Version
          </button>

          <button
            type="button"
            disabled={!canInstall}
            onClick={handleInstallApk}
            title={
              canInstall
                ? 'Buka panduan / file APK di Package Installer Android'
                : 'Selesaikan unduhan APK terlebih dahulu'
            }
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40 dark:text-emerald-200"
          >
            <Smartphone className="h-3.5 w-3.5" />
            Install APK
          </button>

          {(downloadState.phase === 'failed' ||
            downloadState.phase === 'cancelled' ||
            downloadState.phase === 'handed-off') && (
            <button
              type="button"
              onClick={handleRetryDownload}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/15 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-500/25 dark:text-amber-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Download
            </button>
          )}

          {statusAvailable && activeAsset && (
            <a
              href={activeAsset.downloadUrl}
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/50 px-3 text-xs font-medium text-slate-700 hover:bg-white dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Tautan Langsung
            </a>
          )}
        </div>

        {/* Live Download Progress & Verification Status (zero fake completion) */}
        {downloadState.phase !== 'idle' && (
          <div
            className={`mt-4 space-y-2 rounded-xl border p-3.5 text-xs ${
              downloadState.phase === 'failed'
                ? 'border-rose-500/45 bg-rose-500/10 text-rose-950 dark:text-rose-100'
                : downloadState.phase === 'ready-to-install'
                ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100'
                : downloadState.phase === 'handed-off'
                ? 'border-sky-500/45 bg-sky-500/10 text-sky-950 dark:text-sky-100'
                : 'border-slate-300/70 bg-white/60 text-slate-900 dark:border-white/15 dark:bg-slate-950/45 dark:text-slate-100'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {downloadState.phase === 'downloading' && `Mengunduh ${downloadState.fileName}...`}
                {downloadState.phase === 'verifying' && 'Memverifikasi integritas & header APK...'}
                {downloadState.phase === 'ready-to-install' &&
                  'Unduhan Selesai & Terverifikasi'}
                {downloadState.phase === 'handed-off' &&
                  'Unduhan Dialihkan ke Browser Download Manager'}
                {downloadState.phase === 'failed' && 'Unduhan Gagal'}
                {downloadState.phase === 'cancelled' && 'Unduhan Dibatalkan'}
              </span>
              <div className="flex items-center gap-2">
                {isBusyDownloading && (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-400/40 px-2 py-0.5 text-[0.6875rem] font-medium hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <X className="h-3 w-3" />
                    Batal
                  </button>
                )}
                {downloadState.progressPct !== null && (
                  <span className="font-mono-tabular font-semibold">
                    {downloadState.progressPct}%
                  </span>
                )}
              </div>
            </div>

            {(isBusyDownloading || downloadState.phase === 'ready-to-install') && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900/12 dark:bg-white/12">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    downloadState.phase === 'ready-to-install'
                      ? 'bg-emerald-500'
                      : downloadState.progressPct === null
                      ? 'w-1/3 animate-pulse bg-sky-500'
                      : 'bg-gradient-to-r from-[#1677ff] to-[#38bdf8]'
                  }`}
                  style={
                    downloadState.progressPct === null
                      ? undefined
                      : { width: `${Math.max(2, Math.min(100, downloadState.progressPct))}%` }
                  }
                />
              </div>
            )}

            <div className="font-mono-tabular flex flex-wrap gap-x-4 gap-y-1 text-[0.6875rem] opacity-85">
              {downloadState.loadedBytes > 0 && (
                <span>
                  {formatBytes(downloadState.loadedBytes)}
                  {downloadState.totalBytes ? ` / ${formatBytes(downloadState.totalBytes)}` : ''}
                </span>
              )}
              {isBusyDownloading && <span>Kecepatan: {downloadState.speedLabel}</span>}
              {isBusyDownloading && downloadState.etaLabel !== '—' && (
                <span>ETA: {downloadState.etaLabel}</span>
              )}
              {downloadState.headerValid === true && <span>Header PK/APK: Valid</span>}
              {downloadState.sha256Verified === true && <span>SHA-256: Cocok</span>}
            </div>

            {downloadState.errorMessage && (
              <p className="text-[0.6875rem] leading-relaxed">{downloadState.errorMessage}</p>
            )}
            {downloadState.infoMessage && (
              <p className="text-[0.6875rem] leading-relaxed">{downloadState.infoMessage}</p>
            )}
          </div>
        )}

        {/* Honest notice when no APK has been published yet */}
        {!checking && !statusAvailable && distribution && (
          <div className="mt-4 space-y-2.5 rounded-xl border border-amber-400/50 bg-amber-500/12 p-3.5 text-xs text-amber-950 dark:text-amber-100">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-semibold">File APK Publik Belum Dipublikasikan</p>
                <p className="text-[0.6875rem] leading-relaxed opacity-90">
                  {distribution.message} NEXORA tidak menyediakan file palsu, demo, atau tautan
                  kedaluwarsa.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pl-6">
              <a
                href={APK_RELEASES_PAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-[0.6875rem] font-semibold text-white hover:bg-amber-500"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka GitHub Releases
              </a>
              <button
                type="button"
                onClick={() => setMirrorOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-600/40 bg-white/40 px-3 text-[0.6875rem] font-semibold text-amber-950 hover:bg-white/60 dark:bg-white/10 dark:text-amber-100"
              >
                <Globe className="h-3.5 w-3.5" />
                Atur Mirror HTTPS Resmi
              </button>
            </div>
            <div className="pl-6 text-[0.6875rem] opacity-85">
              URL permanen setelah rilis pertama terbit:{' '}
              <code className="font-mono-tabular break-all rounded bg-black/8 px-1.5 py-0.5 dark:bg-white/10">
                {APK_LATEST_DIRECT_URL}
              </code>
            </div>
          </div>
        )}

        {/* SHA-256 Checksum & Hosting Source */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/35 px-3 py-2.5 text-[0.6875rem] dark:border-white/10 dark:bg-slate-950/30">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              SHA-256 Checksum
            </div>
            <p className="font-mono-tabular mt-0.5 break-all text-slate-600 dark:text-slate-300">
              {activeAsset?.sha256 ||
                downloadState.sha256Actual ||
                'Disediakan otomatis saat APK dipublikasikan melalui GitHub Releases (SHA256SUMS.txt).'}
            </p>
          </div>
          {(activeAsset?.sha256 || downloadState.sha256Actual) && (
            <button
              type="button"
              onClick={() =>
                void handleCopy('sha', activeAsset?.sha256 || downloadState.sha256Actual || '')
              }
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-300/80 bg-white/70 px-2.5 font-medium text-slate-800 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-100"
            >
              {copiedKey === 'sha' ? (
                <Check className="h-3 w-3 text-emerald-500" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              Salin
            </button>
          )}
        </div>

        {/* Mirror / CDN Configuration Toggle */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-slate-500 dark:text-slate-400">
          <span>
            Hosting publik:{' '}
            <a
              href={APK_RELEASES_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              github.com/{APK_REPO_SLUG}
            </a>
          </span>
          <button
            type="button"
            onClick={() => setMirrorOpen((v) => !v)}
            className="font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            {mirrorOpen ? 'Tutup Mirror HTTPS' : 'Konfigurasi CDN / Mirror HTTPS'}
          </button>
        </div>

        {mirrorOpen && (
          <form
            onSubmit={handleSaveMirror}
            className="mt-2.5 space-y-2 rounded-xl border border-slate-200/80 bg-white/50 p-3 text-xs dark:border-white/12 dark:bg-slate-950/40"
          >
            <label htmlFor="apk-mirror-url" className="block font-semibold">
              URL Mirror / Manifest HTTPS Publik (Opsional)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="apk-mirror-url"
                type="url"
                value={mirrorInput}
                onChange={(e) => setMirrorInput(e.target.value)}
                placeholder="https://cdn.domainanda.com/ArtDesk-latest.apk atau apk-manifest.json"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white/80 px-3 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-900"
              />
              <button
                type="submit"
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => {
                  setMirrorInput('');
                  saveMirrorUrl('');
                  setMirrorError(null);
                  setMirrorOpen(false);
                  void refreshDistribution('', true);
                }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
              >
                Reset
              </button>
            </div>
            {mirrorError && <p className="text-[0.6875rem] text-rose-600 dark:text-rose-400">{mirrorError}</p>}
          </form>
        )}
      </section>

      {/* Device Compatibility Checker */}
      {compat && compatMeta && (
        <section className={`hd-settings-card space-y-3 rounded-2xl p-4 text-xs ${compatMeta.cls}`}>
          <div className="flex items-start gap-2.5">
            {compatMeta.icon}
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold">{compat.headline}</h3>
              <p className="mt-0.5 text-[0.6875rem] leading-relaxed opacity-90">{compat.summary}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {compat.items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-black/8 bg-white/55 px-3 py-2 dark:border-white/10 dark:bg-slate-950/35"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
                  <span
                    className={`font-mono-tabular text-[0.6875rem] font-semibold ${
                      item.status === 'pass'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : item.status === 'fail'
                        ? 'text-rose-700 dark:text-rose-300'
                        : item.status === 'warn'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {item.value}
                  </span>
                </div>
                <p className="mt-0.5 text-[0.625rem] leading-snug text-slate-600 dark:text-slate-300">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Installation Guide & Minimum Requirements */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="hd-settings-card space-y-2.5 rounded-2xl p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <Smartphone className="h-4 w-4 text-sky-500" />
              Cara Instalasi Langsung (Android)
            </h3>
            {installGuideOpen && (
              <span className="text-[0.625rem] font-semibold text-emerald-600 dark:text-emerald-400">
                Siap Dipasang
              </span>
            )}
          </div>
          <ol className="list-decimal space-y-1.5 pl-4 text-[0.6875rem] leading-relaxed text-slate-600 dark:text-slate-300">
            <li>Tekan tombol <strong>Download APK</strong> dari Chrome Android (tanpa login).</li>
            <li>Tunggu sampai unduhan selesai penuh di bilah notifikasi Android.</li>
            <li>Ketuk file <strong>.apk</strong> yang selesai diunduh untuk membuka <strong>Package Installer</strong> bawaan Android.</li>
            <li>Jika diminta izin <em>Instal aplikasi tidak dikenal</em> untuk Chrome, aktifkan sekali lalu tekan <strong>Install</strong>.</li>
          </ol>
          <p className="rounded-lg border border-sky-400/30 bg-sky-500/8 px-2.5 py-2 text-[0.625rem] text-sky-900 dark:text-sky-200">
            <strong>Windows Engine bersifat opsional:</strong> NEXORA Launcher berjalan langsung
            sebagai aplikasi Android biasa. Windows Engine (Wine/Box64) hanya relevan jika nanti
            Anda ingin mencoba aplikasi PC .exe.
          </p>
        </section>

        <section className="hd-settings-card space-y-2.5 rounded-2xl p-4 text-xs">
          <h3 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
            <HardDrive className="h-4 w-4 text-indigo-500" />
            Minimum Spesifikasi Perangkat
          </h3>
          <dl className="space-y-1.5 text-[0.6875rem]">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">OS Minimum</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">
                {req?.minAndroidVersion || 'Android 6.0 (API 23)'}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Arsitektur CPU</dt>
              <dd className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                {(req?.architectures || ['arm64-v8a', 'armeabi-v7a']).join(', ')}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">RAM Minimum</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">
                1.5 GB (disarankan 3 GB)
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Ruang Kosong</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">
                ± {req?.minStorageMb ?? 150} MB
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Layar</dt>
              <dd className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                <Tablet className="h-3.5 w-3.5 text-sky-500" />
                HP &amp; Tablet
              </dd>
            </div>
          </dl>
          {req?.targetNote && (
            <p className="text-[0.625rem] leading-snug text-slate-500 dark:text-slate-400">
              {req.targetNote}
            </p>
          )}
        </section>
      </div>

      {/* Changelog & Available Files in Latest Release */}
      <section className="hd-settings-card space-y-3 rounded-2xl p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
            <History className="h-4 w-4 text-sky-500" />
            Changelog &amp; Riwayat Versi
          </h3>
          <a
            href={APK_LATEST_RELEASE_PAGE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[0.6875rem] font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            Semua rilis di GitHub
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        {/* Changelog notes */}
        <div className="rounded-xl border border-slate-200/70 bg-white/40 p-3 text-[0.6875rem] leading-relaxed text-slate-700 dark:border-white/10 dark:bg-slate-950/35 dark:text-slate-300">
          {latestRelease?.changelog ? (
            <pre className="whitespace-pre-wrap font-sans">{latestRelease.changelog}</pre>
          ) : (
            <ul className="list-disc space-y-1 pl-4">
              {(distribution?.staticChangelog ?? []).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>

        {/* Additional APK assets inside latest release */}
        {latestRelease && latestRelease.apkAssets.length > 1 && (
          <div className="space-y-1.5">
            <p className="text-[0.6875rem] font-semibold text-slate-700 dark:text-slate-200">
              File APK di rilis {latestRelease.tagName}:
            </p>
            <div className="divide-y divide-slate-200/70 overflow-hidden rounded-xl border border-slate-200/70 bg-white/45 dark:divide-white/10 dark:border-white/10 dark:bg-slate-950/35">
              {latestRelease.apkAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                      {asset.name}
                    </p>
                    <p className="font-mono-tabular text-[0.625rem] text-slate-500 dark:text-slate-400">
                      {asset.archLabel} · {formatApkSize(asset.sizeBytes)}
                      {asset.downloadCount !== null ? ` · ${asset.downloadCount} unduhan` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isBusyDownloading}
                    onClick={() => void startDownloadAsset(asset)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-sky-600 px-3 text-[0.6875rem] font-semibold text-white hover:bg-sky-500 disabled:opacity-45"
                  >
                    <Download className="h-3 w-3" />
                    Unduh
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Previous versions */}
        {distribution && distribution.previousReleases.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[0.6875rem] font-semibold text-slate-700 dark:text-slate-200">
              Versi Sebelumnya:
            </p>
            <div className="divide-y divide-slate-200/70 overflow-hidden rounded-xl border border-slate-200/70 bg-white/45 dark:divide-white/10 dark:border-white/10 dark:bg-slate-950/35">
              {distribution.previousReleases.map((rel: ApkReleaseInfo) => (
                <div
                  key={rel.tagName}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {rel.tagName}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        · {formatReleaseDate(rel.publishedAt)}
                      </span>
                    </p>
                    <p className="font-mono-tabular truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
                      {rel.primaryApk?.name} · {formatApkSize(rel.primaryApk?.sizeBytes ?? null)}
                    </p>
                  </div>
                  {rel.primaryApk && (
                    <button
                      type="button"
                      disabled={isBusyDownloading}
                      onClick={() => void startDownloadAsset(rel.primaryApk!)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300/80 bg-white/70 px-3 text-[0.6875rem] font-semibold text-slate-800 hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-100"
                    >
                      <Download className="h-3 w-3" />
                      Unduh {rel.tagName}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );

  if (standalone) {
    return (
      <div className="min-h-dvh w-full overflow-y-auto bg-gradient-to-br from-[#e0f2fe] via-[#f0f9ff] to-[#dbeafe] px-4 py-5 text-slate-900 sm:px-6 sm:py-8 dark:from-[#060f20] dark:via-[#0b1930] dark:to-[#081326] dark:text-slate-100">
        {content}
        {localNotice && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-white/15 bg-slate-950/90 px-4 py-2 text-xs font-medium text-white shadow-xl"
          >
            {localNotice}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="artdesk-scroll h-full w-full overflow-y-auto bg-white/15 p-3.5 sm:p-5 dark:bg-[#080b1c]/18">
      {content}
    </div>
  );
};
