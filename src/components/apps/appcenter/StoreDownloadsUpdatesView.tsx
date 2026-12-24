import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import { useDownloadInstaller } from '../../../context/DownloadInstallerContext';
import { useLauncher } from '../../../context/LauncherContext';
import { APP_CENTER_CATALOG } from '../../../data/appCenterCatalog';
import { formatBytes } from '../../../lib/androidBridge';
import type { UpdateCheckResult } from '../../../types/appCenter';

function normalizeVer(v: string): string {
  return v.trim().replace(/^v/i, '').split(/[+-]/)[0];
}

function compareSemver(a: string, b: string): number {
  const pa = normalizeVer(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVer(b).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export const StoreDownloadsUpdatesView: React.FC = () => {
  const { downloads, installedApps, setSelectedInstallerId } = useDownloadInstaller();
  const { openApp, showToast } = useLauncher();

  const [checking, setChecking] = useState(false);
  const [results, setResults] = useState<UpdateCheckResult[]>([]);
  const [lastChecked, setLastChecked] = useState<number | null>(null);

  const checkForUpdates = async () => {
    setChecking(true);
    try {
      const next: UpdateCheckResult[] = [];
      // Check installed apps that match catalog entries; query real GitHub Releases API where available
      const targets = installedApps.length > 0
        ? installedApps.map((ia) => ({
            appId: ia.id,
            name: ia.name,
            installedVersion: ia.version,
            catalog: APP_CENTER_CATALOG.find(
              (c) => c.name.toLowerCase() === ia.name.toLowerCase()
            ),
          }))
        : APP_CENTER_CATALOG.filter((c) => c.githubRepo)
            .slice(0, 6)
            .map((c) => ({
              appId: c.id,
              name: c.name,
              installedVersion: undefined,
              catalog: c,
            }));

      for (const t of targets) {
        const repo = t.catalog?.githubRepo;
        if (!repo) {
          next.push({
            appId: t.appId,
            installedVersion: t.installedVersion,
            latestVersion: null,
            status: 'unknown',
            source: t.catalog?.officialPageUrl || 'Official vendor site',
            checkedAt: Date.now(),
            note: 'No public automated release API configured — check the official vendor page.',
          });
          continue;
        }

        try {
          const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
            headers: { Accept: 'application/vnd.github+json' },
          });
          if (!res.ok) {
            next.push({
              appId: t.appId,
              installedVersion: t.installedVersion,
              latestVersion: null,
              status: 'error',
              source: `github.com/${repo}`,
              checkedAt: Date.now(),
              note: `Could not query GitHub Releases (HTTP ${res.status}).`,
            });
            continue;
          }
          const data = (await res.json()) as { tag_name?: string; html_url?: string };
          const tag = data.tag_name || null;
          if (!tag) {
            next.push({
              appId: t.appId,
              installedVersion: t.installedVersion,
              latestVersion: null,
              status: 'unknown',
              source: `github.com/${repo}`,
              checkedAt: Date.now(),
              note: 'Latest release tag unavailable.',
            });
            continue;
          }

          if (!t.installedVersion) {
            const cmpCatalog = t.catalog ? compareSemver(tag, t.catalog.version) : 0;
            next.push({
              appId: t.appId,
              installedVersion: t.catalog?.version,
              latestVersion: tag,
              status: cmpCatalog > 0 ? 'update-available' : 'up-to-date',
              source: `github.com/${repo}`,
              downloadUrl: data.html_url || t.catalog?.downloadUrl,
              checkedAt: Date.now(),
              note: 'Catalog reference version compared against latest GitHub release.',
            });
          } else {
            const cmp = compareSemver(tag, t.installedVersion);
            next.push({
              appId: t.appId,
              installedVersion: t.installedVersion,
              latestVersion: tag,
              status: cmp > 0 ? 'update-available' : 'up-to-date',
              source: `github.com/${repo}`,
              downloadUrl: data.html_url || t.catalog?.downloadUrl,
              checkedAt: Date.now(),
            });
          }
        } catch {
          next.push({
            appId: t.appId,
            installedVersion: t.installedVersion,
            latestVersion: null,
            status: 'error',
            source: `github.com/${repo}`,
            checkedAt: Date.now(),
            note: 'Network unavailable or request blocked.',
          });
        }
      }

      setResults(next);
      setLastChecked(Date.now());
      showToast('Update check complete');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Downloads &amp; Updates
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Track active downloads from Phase 5 and check real upstream release tags.
            {lastChecked ? ` · Last checked ${new Date(lastChecked).toLocaleTimeString()}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openApp('winengine', { winEngineTab: 'downloads' })}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Open Download Manager
          </button>
          <button
            type="button"
            disabled={checking}
            onClick={checkForUpdates}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking...' : 'Check for Updates'}
          </button>
        </div>
      </div>

      {/* Downloads Section */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
          Recent Downloads ({downloads.length})
        </h3>
        {downloads.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
            No downloads queued yet. Open any app from the Store to download from its official source.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-white/8 dark:border-white/10 dark:bg-slate-950/50">
            {downloads.slice(0, 8).map((dl) => (
              <div key={dl.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900 dark:text-white">{dl.fileName}</p>
                  <p className="font-mono-tabular mt-0.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                    <span className="capitalize">{dl.status}</span> · {formatBytes(dl.downloadedBytes)}
                    {dl.totalBytes ? ` / ${formatBytes(dl.totalBytes)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {dl.status === 'completed' && (dl.kind === 'exe' || dl.kind === 'msi') && !dl.verification?.corrupted && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedInstallerId(dl.id);
                        openApp('winengine', { winEngineTab: 'installer' });
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-md bg-sky-600 px-2.5 text-[0.6875rem] font-medium text-white hover:bg-sky-500"
                    >
                      <Wrench className="h-3 w-3" />
                      Install
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openApp('winengine', { winEngineTab: 'downloads' })}
                    className="rounded-md border border-slate-200 px-2 py-1 text-[0.6875rem] font-medium hover:bg-slate-900/5 dark:border-white/12 dark:hover:bg-white/10"
                  >
                    Manage
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Real Update Check Results */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
          Upstream Update Checks
        </h3>
        {results.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
            Click <span className="font-medium text-slate-700 dark:text-slate-200">Check for Updates</span> to query real GitHub release tags for supported open-source apps. No fake updates are generated.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-white/8 dark:border-white/10 dark:bg-slate-950/50">
            {results.map((r) => {
              const label =
                installedApps.find((ia) => ia.id === r.appId)?.name ||
                APP_CENTER_CATALOG.find((c) => c.id === r.appId)?.name ||
                r.appId;
              return (
                <div key={r.appId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {r.status === 'update-available' ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                      ) : r.status === 'up-to-date' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      <span className="font-semibold text-slate-900 dark:text-white">{label}</span>
                    </div>
                    <p className="font-mono-tabular mt-0.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      {r.installedVersion ? `Ref/Installed: ${r.installedVersion} · ` : ''}
                      {r.latestVersion ? `Latest: ${r.latestVersion} · ` : ''}
                      {r.source}
                    </p>
                    {r.note && (
                      <p className="mt-0.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">{r.note}</p>
                    )}
                  </div>

                  {r.downloadUrl && r.status === 'update-available' && (
                    <a
                      href={r.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-7 items-center gap-1 rounded-md bg-sky-600 px-2.5 text-[0.6875rem] font-medium text-white hover:bg-sky-500"
                    >
                      Get Update
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
