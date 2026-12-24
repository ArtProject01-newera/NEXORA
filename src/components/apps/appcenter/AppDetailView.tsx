import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderPlus,
  Play,
  ShieldCheck,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useDownloadInstaller } from '../../../context/DownloadInstallerContext';
import { useLauncher } from '../../../context/LauncherContext';
import { useWinEngine } from '../../../context/WinEngineContext';
import { sanitizeUrlForLog, validateDownloadUrl } from '../../../lib/downloadSecurity';
import { COMPATIBILITY_META, type StoreAppEntry } from '../../../types/appCenter';
import { AppIcon } from '../../AppIcon';

const PREVIEW_GRADIENTS: Record<StoreAppEntry['screenshotTone'], string> = {
  sapphire: 'from-slate-900 via-blue-950 to-sky-900',
  slate: 'from-slate-900 via-slate-800 to-zinc-900',
  emerald: 'from-slate-900 via-emerald-950 to-teal-900',
  indigo: 'from-slate-900 via-indigo-950 to-blue-950',
  amber: 'from-slate-900 via-amber-950 to-stone-900',
};

export const AppDetailView: React.FC<{
  app: StoreAppEntry;
  onBack: () => void;
}> = ({ app, onBack }) => {
  const {
    downloads,
    installedApps,
    startDownload,
    setSelectedInstallerId,
    removeInstalledApp,
  } = useDownloadInstaller();
  const { containers, requestExeLaunch, hardware } = useWinEngine();
  const { shortcuts, addShortcut, removeShortcut, openApp, showToast } = useLauncher();

  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [customInstallerUrl, setCustomInstallerUrl] = useState(app.directBinaryUrl ? app.downloadUrl : '');
  const [expectedSha, setExpectedSha] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [uninstallConfirmOpen, setUninstallConfirmOpen] = useState(false);

  const compat = COMPATIBILITY_META[app.compatibility];

  const installedRecord = useMemo(
    () =>
      installedApps.find(
        (ia) => ia.name.toLowerCase() === app.name.toLowerCase()
      ) || null,
    [installedApps, app.name]
  );

  const existingShortcut = useMemo(
    () =>
      installedRecord
        ? shortcuts.find(
            (sc) =>
              sc.winContainerId === installedRecord.containerId &&
              sc.customTargetPath === installedRecord.executablePath
          ) || null
        : null,
    [shortcuts, installedRecord]
  );

  const matchingDownload = useMemo(() => {
    const token = app.name.toLowerCase().split(' ')[0];
    return (
      downloads.find(
        (d) =>
          d.fileName.toLowerCase().includes(token) ||
          d.url === app.downloadUrl
      ) || null
    );
  }, [downloads, app.name, app.downloadUrl]);

  const containerName = installedRecord
    ? containers.find((c) => c.id === installedRecord.containerId)?.name || 'Wine Prefix'
    : null;

  const handleConfirmQueueDownload = (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    const targetUrl = customInstallerUrl.trim();
    if (!targetUrl) {
      setUrlError('Paste the direct HTTPS installer URL from the official vendor page below.');
      return;
    }
    const validation = validateDownloadUrl(targetUrl);
    if (!validation.valid) {
      setUrlError(validation.error || 'Invalid URL.');
      return;
    }
    const res = startDownload(targetUrl, expectedSha || undefined);
    if (!res.ok) {
      setUrlError(res.error || 'Could not queue download.');
      return;
    }
    setDownloadModalOpen(false);
    setExpectedSha('');
    showToast(`Queued "${app.name}" in Download Manager`);
  };

  const openInInstallerWizard = () => {
    if (matchingDownload) {
      setSelectedInstallerId(matchingDownload.id);
    }
    openApp('winengine', { winEngineTab: 'installer' });
  };

  return (
    <div className="space-y-5">
      {/* Back Header */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to store
      </button>

      {/* Hero Info Block */}
      <div className="flex flex-wrap items-start justify-between gap-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-950/50">
        <div className="flex min-w-0 items-start gap-4">
          <AppIcon glyph={app.iconGlyph} accent={app.accent} size="xl" />
          <div className="min-w-0">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              {app.name}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-sky-600 dark:text-sky-400">
              {app.developer}
            </p>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span>{app.category}</span>
              <span>·</span>
              <span className="font-mono-tabular">v{app.version}</span>
              <span>·</span>
              <span className="font-mono-tabular">{app.fileSizeMb} MB</span>
              <span>·</span>
              <span className="uppercase">{app.installerFormat}</span>
              <span>·</span>
              <span className={`font-medium ${compat.toneClass}`}>{compat.label}</span>
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {installedRecord ? (
            <>
              <button
                type="button"
                onClick={() => {
                  openApp('winengine', { winEngineTab: 'library' });
                  requestExeLaunch(installedRecord.containerId, {
                    id: installedRecord.id,
                    name: `${installedRecord.name}.exe`,
                    path: installedRecord.executablePath,
                    size: installedRecord.sizeBytes,
                    kind: 'exe',
                    headerValid: true,
                    addedAt: installedRecord.installedAt,
                  });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
              >
                <Play className="h-3.5 w-3.5" />
                Launch
              </button>

              {existingShortcut ? (
                <button
                  type="button"
                  onClick={() => removeShortcut(existingShortcut.id)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  Remove Shortcut
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    addShortcut('winengine', installedRecord.name, {
                      icon: installedRecord.iconGlyph,
                      accent: installedRecord.accent,
                      customTargetPath: installedRecord.executablePath,
                      winContainerId: installedRecord.containerId,
                      winAppName: installedRecord.name,
                    })
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Create Shortcut
                </button>
              )}

              <button
                type="button"
                onClick={() => setUninstallConfirmOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/40 px-3 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Uninstall
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setDownloadModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>

              {matchingDownload && matchingDownload.status === 'completed' && !matchingDownload.verification?.corrupted && (
                <button
                  type="button"
                  onClick={openInInstallerWizard}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Install via Wizard
                </button>
              )}

              <button
                type="button"
                onClick={() => openApp('winengine', { winEngineTab: 'installer' })}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Wrench className="h-3.5 w-3.5" />
                Install Local File
              </button>
            </>
          )}
        </div>
      </div>

      {/* Download progress indicator when queued in Phase 05 */}
      {matchingDownload &&
        (matchingDownload.status === 'downloading' ||
          matchingDownload.status === 'connecting' ||
          matchingDownload.status === 'waiting') && (
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/8 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-sky-900 dark:text-sky-200">
                Downloading in NEXORA Download Manager: {matchingDownload.fileName}
              </span>
              <button
                type="button"
                onClick={() => openApp('winengine', { winEngineTab: 'downloads' })}
                className="font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                Open Downloads
              </button>
            </div>
          </div>
        )}

      {/* Visual App Preview Card (clean self-contained architectural preview — no broken external URLs) */}
      <div
        className={`relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br ${PREVIEW_GRADIENTS[app.screenshotTone]} p-6 text-white shadow-lg`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-lg space-y-2">
            <p className="text-[0.6875rem] font-medium uppercase tracking-wider text-white/60">
              Application Preview · {app.installerFormat.toUpperCase()} Desktop Package
            </p>
            <h3 className="text-lg font-semibold tracking-tight">{app.name} Workspace Highlights</h3>
            <ul className="space-y-1.5 pt-1 text-xs text-white/85">
              {app.screenshotHighlights.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="hidden h-28 w-48 flex-col justify-between rounded-xl border border-white/15 bg-white/8 p-3 backdrop-blur-md sm:flex">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-white/30" />
              <span className="h-2 w-2 rounded-full bg-white/30" />
              <span className="h-2 w-2 rounded-full bg-white/30" />
            </div>
            <div className="flex items-center gap-2.5">
              <AppIcon glyph={app.iconGlyph} accent={app.accent} size="md" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">{app.name}</p>
                <p className="font-mono-tabular truncate text-[0.625rem] text-white/65">v{app.version}</p>
              </div>
            </div>
            <div className="h-1.5 w-3/4 rounded-full bg-white/20" />
          </div>
        </div>
      </div>

      {/* Compatibility & Runtime Status */}
      <div
        className={`flex items-start gap-3 rounded-xl border p-4 text-xs ${
          app.compatibility === 'not-compatible'
            ? 'border-red-500/30 bg-red-500/8 text-red-900 dark:text-red-200'
            : app.compatibility === 'partial'
            ? 'border-amber-500/30 bg-amber-500/8 text-amber-900 dark:text-amber-200'
            : 'border-slate-200 bg-white text-slate-700 dark:border-white/10 dark:bg-slate-950/50 dark:text-slate-300'
        }`}
      >
        {app.compatibility === 'not-compatible' ? (
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
        ) : app.compatibility === 'compatible' ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        )}
        <div className="space-y-1">
          <p className="font-semibold text-slate-900 dark:text-white">
            Compatibility Status: <span className={compat.toneClass}>{compat.label}</span>
          </p>
          <p className="leading-relaxed">{app.compatibilityNote}</p>
          {!hardware?.wineRuntimeAvailable && (
            <p className="text-[0.6875rem] opacity-80">
              Note: Native Wine/Box64 runtime is not attached in this web preview. Installing Windows binaries requires the native Android APK engine module.
            </p>
          )}
          {app.compatibility === 'not-compatible' && (
            <button
              type="button"
              onClick={() => openApp('winengine', { winEngineTab: 'roblox' })}
              className="mt-1 inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Open Remote Windows / Cloud PC Profiles
            </button>
          )}
        </div>
      </div>

      {/* Description & Specs */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.5fr_1fr]">
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-white/10 dark:bg-slate-950/50">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Overview</h3>
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">{app.description}</p>
          {installedRecord && (
            <div className="mt-3 border-t border-slate-200 pt-3 dark:border-white/8">
              <p className="font-semibold text-slate-900 dark:text-white">Installed Copy</p>
              <p className="font-mono-tabular mt-1 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                Container: {containerName} · {installedRecord.executablePath}
              </p>
            </div>
          )}
        </section>

        <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-white/10 dark:bg-slate-950/50">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Details &amp; Source</h3>
          <dl className="space-y-2 text-[0.6875rem]">
            <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-white/6">
              <dt className="text-slate-500">Publisher</dt>
              <dd className="text-right font-medium text-slate-900 dark:text-white">{app.developer}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-white/6">
              <dt className="text-slate-500">Reference Version</dt>
              <dd className="font-mono-tabular font-medium">{app.version}</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-white/6">
              <dt className="text-slate-500">Approx. Size</dt>
              <dd className="font-mono-tabular font-medium">{app.fileSizeMb} MB</dd>
            </div>
            <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5 dark:border-white/6">
              <dt className="text-slate-500">Installer Format</dt>
              <dd className="font-mono-tabular uppercase font-medium">{app.installerFormat}</dd>
            </div>
            <div className="space-y-0.5 border-b border-slate-100 pb-1.5 dark:border-white/6">
              <dt className="text-slate-500">System Requirements</dt>
              <dd className="font-medium text-slate-800 dark:text-slate-200">{app.systemRequirements}</dd>
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <dt className="text-slate-500">Official Page</dt>
              <dd>
                <a
                  href={app.officialPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  Open vendor site
                  <ExternalLink className="h-3 w-3" />
                </a>
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Download Confirmation Modal */}
      {downloadModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4">
          <form
            onSubmit={handleConfirmQueueDownload}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/12 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-sky-500" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Confirm Download: {app.name}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Official source:{' '}
                  <a
                    href={app.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    {sanitizeUrlForLog(app.downloadUrl)}
                  </a>
                </p>
              </div>
            </div>

            {app.compatibility === 'not-compatible' && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/8 px-3 py-2 text-[0.6875rem] text-red-700 dark:text-red-300">
                Warning: This application is not compatible with Wine on Android. Download only if you intend to use it on a real Windows PC.
              </p>
            )}

            <div className="space-y-2 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Direct HTTPS Installer URL ({app.installerFormat.toUpperCase()})
                </span>
                <input
                  type="url"
                  value={customInstallerUrl}
                  onChange={(e) => setCustomInstallerUrl(e.target.value)}
                  placeholder="https://official-vendor.example/setup.exe"
                  className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-white/15"
                />
                <span className="block text-[0.6875rem] text-slate-500 dark:text-slate-400">
                  Open the official download page below, copy the direct `.{app.installerFormat}` link, and paste it here to track &amp; verify it in NEXORA Download Manager.
                </span>
              </label>

              <label className="block space-y-1">
                <span className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                  Optional trusted SHA-256 checksum
                </span>
                <input
                  type="text"
                  value={expectedSha}
                  onChange={(e) => setExpectedSha(e.target.value)}
                  placeholder="64-character hex checksum"
                  className="font-mono-tabular w-full rounded-lg border border-slate-200 bg-transparent px-3 py-1.5 text-[0.6875rem] outline-none focus:border-sky-500 dark:border-white/10"
                />
              </label>
            </div>

            {urlError && (
              <p className="text-xs text-red-600 dark:text-red-400">{urlError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <a
                href={app.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Official Page
              </a>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDownloadModalOpen(false)}
                  className="h-8 rounded-lg px-3 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Send to Download Manager
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Uninstall Confirmation Dialog */}
      {uninstallConfirmOpen && installedRecord && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/12 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Uninstall {installedRecord.name}?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              This removes only this application entry from your library and its bound container record without deleting other apps or user documents.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUninstallConfirmOpen(false)}
                className="rounded-lg px-3 py-1.5 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await removeInstalledApp(installedRecord.id);
                  setUninstallConfirmOpen(false);
                  showToast(res.message);
                }}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-500"
              >
                Uninstall
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
