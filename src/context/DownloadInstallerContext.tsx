import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  extractFileNameFromUrl,
  sanitizeUrlForLog,
  validateDownloadUrl,
  verifyDownloadedBlob,
} from '../lib/downloadSecurity';
import { loadStored, saveStored } from '../lib/storage';
import type {
  DownloadItem,
  InstalledWinApp,
  InstallLogEntry,
} from '../types/installer';
import { useWinEngine } from './WinEngineContext';
import type { NativeWinEngineBridge } from '../lib/winEngineProbe';

const MAX_CONCURRENT_DOWNLOADS = 2;
const MAX_INSTALL_LOGS = 200;

const STORAGE_KEYS = {
  downloads: 'wininstaller_downloads',
  installedApps: 'wininstaller_apps',
  installLogs: 'wininstaller_logs',
} as const;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function getWinBridge(): NativeWinEngineBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { ArtDeskWinEngine?: NativeWinEngineBridge }).ArtDeskWinEngine;
}

interface DownloadRuntime {
  controller: AbortController;
  chunks: BlobPart[];
  action: 'pause' | 'cancel' | null;
}

interface DownloadInstallerContextValue {
  downloads: DownloadItem[];
  startDownload: (rawUrl: string, expectedSha256?: string) => { ok: boolean; id?: string; error?: string; warning?: string };
  pauseDownload: (id: string) => void;
  resumeDownload: (id: string) => void;
  cancelDownload: (id: string) => void;
  retryDownload: (id: string) => void;
  removeDownloadRecord: (id: string) => void;
  toggleDownloadFavorite: (id: string) => void;
  verifyDownloadWithSha256: (id: string, expectedSha256: string) => Promise<{ ok: boolean; message: string }>;
  saveDownloadToDisk: (id: string) => boolean;
  openDirectBrowserDownload: (id: string) => void;
  importLocalInstaller: (file: File, expectedSha256?: string) => Promise<DownloadItem>;
  getDownloadBlob: (id: string) => Blob | undefined;
  clearTemporaryBuffers: () => number;

  installedApps: InstalledWinApp[];
  scanContainerApps: (containerId?: string) => Promise<number>;
  toggleAppFavorite: (appId: string) => void;
  renameInstalledApp: (appId: string, nextName: string) => void;
  removeInstalledApp: (appId: string) => Promise<{ ok: boolean; message: string }>;
  runNativeInstaller: (params: {
    containerId: string;
    installerName: string;
    installerPath: string;
    installerKind: 'exe' | 'msi' | 'zip';
    appName: string;
    installLocation: string;
    sizeBytes: number;
    sourceFileId?: string;
    headerValid?: boolean | null;
    headerNote?: string;
    corrupted?: boolean;
    sha256?: string | null;
  }) => Promise<{
    ok: boolean;
    nativeUnavailable?: boolean;
    invalidFile?: boolean;
    failedStage?: 'validate' | 'container' | 'engine' | 'execute';
    app?: InstalledWinApp;
    error?: string;
  }>;

  installLogs: InstallLogEntry[];
  addInstallLog: (level: InstallLogEntry['level'], stage: InstallLogEntry['stage'], message: string) => void;
  clearInstallLogs: () => void;
  exportInstallLogs: () => void;

  selectedInstallerId: string | null;
  setSelectedInstallerId: (id: string | null) => void;
}

const DownloadInstallerContext = createContext<DownloadInstallerContextValue | null>(null);

export const DownloadInstallerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { containers, hardware, addVirtualFileToContainer, removeVirtualFile, addLog } = useWinEngine();

  const [downloads, setDownloads] = useState<DownloadItem[]>(() => {
    const saved = loadStored<DownloadItem[]>(STORAGE_KEYS.downloads, []);
    if (!Array.isArray(saved)) return [];
    // Clear volatile runtime flags on reload honestly (blobs live in memory only)
    return saved.map((d) => ({
      ...d,
      hasLocalBlob: false,
      speedBytesPerSec: 0,
      etaSeconds: null,
      status:
        d.status === 'downloading' || d.status === 'connecting' || d.status === 'waiting'
          ? 'paused'
          : d.status,
    }));
  });

  const [installedApps, setInstalledApps] = useState<InstalledWinApp[]>(() => {
    const saved = loadStored<InstalledWinApp[]>(STORAGE_KEYS.installedApps, []);
    return Array.isArray(saved) ? saved : [];
  });

  const [installLogs, setInstallLogs] = useState<InstallLogEntry[]>(() => {
    const saved = loadStored<InstallLogEntry[]>(STORAGE_KEYS.installLogs, []);
    if (Array.isArray(saved) && saved.length > 0) return saved.slice(-MAX_INSTALL_LOGS);
    return [
      {
        id: makeId('ilog'),
        level: 'info',
        stage: 'System',
        message: 'Download Manager & Windows Installer Center initialized.',
        timestamp: Date.now(),
      },
    ];
  });

  const [selectedInstallerId, setSelectedInstallerId] = useState<string | null>(null);

  const runtimesRef = useRef<Map<string, DownloadRuntime>>(new Map());
  const blobCacheRef = useRef<Map<string, Blob>>(new Map());
  const downloadsRef = useRef<DownloadItem[]>(downloads);
  downloadsRef.current = downloads;

  useEffect(() => {
    saveStored(STORAGE_KEYS.downloads, downloads);
  }, [downloads]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.installedApps, installedApps);
  }, [installedApps]);

  useEffect(() => {
    saveStored(STORAGE_KEYS.installLogs, installLogs);
  }, [installLogs]);

  const addInstallLog = useCallback(
    (level: InstallLogEntry['level'], stage: InstallLogEntry['stage'], message: string) => {
      setInstallLogs((prev) =>
        [
          ...prev,
          { id: makeId('ilog'), level, stage, message, timestamp: Date.now() },
        ].slice(-MAX_INSTALL_LOGS)
      );
      if (stage === 'Installer' || stage === 'Container' || stage === 'Verification') {
        addLog(level, stage, message);
      }
    },
    [addLog]
  );

  const patchDownload = useCallback((id: string, patch: Partial<DownloadItem>) => {
    setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }, []);

  const pumpQueueRef = useRef<() => void>(() => {});

  const executeDownload = useCallback(
    async (id: string, resumeFromBytes = 0) => {
      const target = downloadsRef.current.find((d) => d.id === id);
      if (!target) return;

      const controller = new AbortController();
      const prevRuntime = runtimesRef.current.get(id);
      const chunks: BlobPart[] =
        resumeFromBytes > 0 && prevRuntime ? [...prevRuntime.chunks] : [];
      const runtime: DownloadRuntime = { controller, chunks, action: null };
      runtimesRef.current.set(id, runtime);

      patchDownload(id, {
        status: 'connecting',
        errorMessage: undefined,
        corsBlocked: false,
        speedBytesPerSec: 0,
        etaSeconds: null,
      });
      addInstallLog(
        'info',
        'Download',
        `${resumeFromBytes > 0 ? 'Resuming' : 'Connecting to'} ${target.displayUrl}`
      );

      try {
        const headers: Record<string, string> = {};
        if (resumeFromBytes > 0) {
          headers.Range = `bytes=${resumeFromBytes}-`;
        }

        const response = await fetch(target.url, {
          method: 'GET',
          headers,
          signal: controller.signal,
          mode: 'cors',
          credentials: 'omit',
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status} ${response.statusText || 'Request failed'}`);
        }

        const acceptRanges = response.headers.get('accept-ranges') || '';
        const contentRange = response.headers.get('content-range') || '';
        const contentLengthHeader = response.headers.get('content-length');
        const contentType = response.headers.get('content-type') || target.mimeType || 'application/octet-stream';
        const contentDisp = response.headers.get('content-disposition');
        const resolvedName = contentDisp
          ? extractFileNameFromUrl(target.url, contentDisp)
          : target.fileName;

        let totalBytes: number | null = target.totalBytes;
        let actualStart = resumeFromBytes;

        if (response.status === 206 && contentRange) {
          const match = contentRange.match(/\/(\d+)$/);
          if (match) totalBytes = Number(match[1]);
        } else {
          // Server ignored Range header — start fresh from byte 0
          if (resumeFromBytes > 0) {
            runtime.chunks = [];
            actualStart = 0;
          }
          totalBytes = contentLengthHeader ? Number(contentLengthHeader) : null;
        }

        const supportsRange = acceptRanges.toLowerCase().includes('bytes') || response.status === 206;

        patchDownload(id, {
          status: 'downloading',
          fileName: resolvedName,
          mimeType: contentType,
          totalBytes,
          supportsRange,
          downloadedBytes: actualStart,
        });

        if (!response.body) {
          throw new Error('Streaming response body is not supported by this browser.');
        }

        const reader = response.body.getReader();
        let received = actualStart;
        let windowStart = performance.now();
        let windowBytes = 0;
        let lastUiUpdate = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            runtime.chunks.push(value);
            received += value.byteLength;
            windowBytes += value.byteLength;

            const now = performance.now();
            if (now - lastUiUpdate >= 160) {
              const elapsedSec = Math.max(0.05, (now - windowStart) / 1000);
              const speed = windowBytes / elapsedSec;
              const eta = totalBytes && speed > 0 ? Math.max(0, (totalBytes - received) / speed) : null;
              patchDownload(id, {
                downloadedBytes: received,
                speedBytesPerSec: speed,
                etaSeconds: eta,
              });
              lastUiUpdate = now;
              if (elapsedSec > 2.5) {
                windowStart = now;
                windowBytes = 0;
              }
            }
          }
        }

        // Complete — assemble Blob and run real verification
        const finalBlob = new Blob(runtime.chunks, { type: contentType });
        blobCacheRef.current.set(id, finalBlob);
        runtimesRef.current.delete(id);

        patchDownload(id, {
          status: 'completed',
          downloadedBytes: finalBlob.size,
          totalBytes: finalBlob.size,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          hasLocalBlob: true,
          completedAt: Date.now(),
        });

        addInstallLog('info', 'Download', `Completed "${resolvedName}" (${finalBlob.size} bytes). Verifying integrity...`);

        const verification = await verifyDownloadedBlob(
          finalBlob,
          resolvedName,
          contentType,
          target.expectedSha256
        );
        patchDownload(id, { verification, kind: verification.detectedKind });
        addInstallLog(
          verification.corrupted ? 'warn' : 'info',
          'Verification',
          `${resolvedName}: ${verification.headerNote}${
            verification.sha256 ? ` · SHA-256: ${verification.sha256.slice(0, 16)}...` : ''
          }${verification.suspiciousWarning ? ` · ${verification.suspiciousWarning}` : ''}`
        );
      } catch (err) {
        const currentRuntime = runtimesRef.current.get(id);
        if (currentRuntime?.action === 'pause') {
          patchDownload(id, { status: 'paused', speedBytesPerSec: 0, etaSeconds: null });
          addInstallLog('info', 'Download', `Paused "${target.fileName}".`);
          pumpQueueRef.current();
          return;
        }
        if (currentRuntime?.action === 'cancel') {
          runtimesRef.current.delete(id);
          patchDownload(id, {
            status: 'cancelled',
            speedBytesPerSec: 0,
            etaSeconds: null,
            downloadedBytes: 0,
          });
          addInstallLog('info', 'Download', `Cancelled "${target.fileName}".`);
          pumpQueueRef.current();
          return;
        }

        runtimesRef.current.delete(id);
        const msg = err instanceof Error ? err.message : 'Download failed';
        const isCorsOrNetwork =
          msg.toLowerCase().includes('failed to fetch') ||
          msg.toLowerCase().includes('networkerror') ||
          msg.toLowerCase().includes('load failed');

        patchDownload(id, {
          status: 'failed',
          speedBytesPerSec: 0,
          etaSeconds: null,
          corsBlocked: isCorsOrNetwork,
          errorMessage: isCorsOrNetwork
            ? 'Blocked by server CORS policy or network error. Use "Direct Browser Download" or wrap NEXORA in the Android APK native DownloadManager.'
            : msg,
        });
        addInstallLog('error', 'Download', `Failed "${target.fileName}": ${msg}`);
      } finally {
        pumpQueueRef.current();
      }
    },
    [patchDownload, addInstallLog]
  );

  const pumpQueue = useCallback(() => {
    const activeCount = downloadsRef.current.filter(
      (d) => d.status === 'downloading' || d.status === 'connecting'
    ).length;
    if (activeCount >= MAX_CONCURRENT_DOWNLOADS) return;
    const slots = MAX_CONCURRENT_DOWNLOADS - activeCount;
    const waiting = downloadsRef.current.filter((d) => d.status === 'waiting').slice(0, slots);
    waiting.forEach((item) => {
      void executeDownload(item.id, 0);
    });
  }, [executeDownload]);

  pumpQueueRef.current = pumpQueue;

  const startDownload = useCallback(
    (rawUrl: string, expectedSha256?: string) => {
      const check = validateDownloadUrl(rawUrl);
      if (!check.valid) {
        addInstallLog('warn', 'Download', `Rejected URL: ${check.error}`);
        return { ok: false, error: check.error };
      }

      const item: DownloadItem = {
        id: makeId('dl'),
        url: check.normalizedUrl,
        displayUrl: check.sanitizedUrl,
        fileName: check.fileName,
        kind: check.kind,
        mimeType: 'application/octet-stream',
        status: 'waiting',
        totalBytes: null,
        downloadedBytes: 0,
        speedBytesPerSec: 0,
        etaSeconds: null,
        supportsRange: false,
        hasLocalBlob: false,
        isHttps: check.isHttps,
        expectedSha256: expectedSha256?.trim() || undefined,
        createdAt: Date.now(),
      };

      setDownloads((prev) => [item, ...prev]);
      downloadsRef.current = [item, ...downloadsRef.current];
      addInstallLog('info', 'Download', `Queued "${item.fileName}" from ${item.displayUrl}`);
      if (check.warning) {
        addInstallLog('warn', 'Verification', check.warning);
      }

      window.setTimeout(() => pumpQueueRef.current(), 0);
      return { ok: true, id: item.id, warning: check.warning };
    },
    [addInstallLog]
  );

  const pauseDownload = useCallback(
    (id: string) => {
      const rt = runtimesRef.current.get(id);
      if (rt) {
        rt.action = 'pause';
        rt.controller.abort();
      } else {
        patchDownload(id, { status: 'paused', speedBytesPerSec: 0, etaSeconds: null });
      }
    },
    [patchDownload]
  );

  const resumeDownload = useCallback(
    (id: string) => {
      const target = downloadsRef.current.find((d) => d.id === id);
      if (!target) return;
      const resumeOffset = target.supportsRange ? target.downloadedBytes : 0;
      void executeDownload(id, resumeOffset);
    },
    [executeDownload]
  );

  const cancelDownload = useCallback(
    (id: string) => {
      const rt = runtimesRef.current.get(id);
      if (rt) {
        rt.action = 'cancel';
        rt.controller.abort();
      } else {
        blobCacheRef.current.delete(id);
        patchDownload(id, {
          status: 'cancelled',
          speedBytesPerSec: 0,
          etaSeconds: null,
          hasLocalBlob: false,
        });
      }
    },
    [patchDownload]
  );

  const retryDownload = useCallback(
    (id: string) => {
      blobCacheRef.current.delete(id);
      runtimesRef.current.delete(id);
      patchDownload(id, {
        status: 'waiting',
        downloadedBytes: 0,
        errorMessage: undefined,
        corsBlocked: false,
        hasLocalBlob: false,
      });
      window.setTimeout(() => pumpQueueRef.current(), 0);
    },
    [patchDownload]
  );

  const removeDownloadRecord = useCallback((id: string) => {
    const rt = runtimesRef.current.get(id);
    if (rt) {
      rt.action = 'cancel';
      rt.controller.abort();
      runtimesRef.current.delete(id);
    }
    blobCacheRef.current.delete(id);
    setDownloads((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const toggleDownloadFavorite = useCallback((id: string) => {
    setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, favorite: !d.favorite } : d)));
  }, []);

  const verifyDownloadWithSha256 = useCallback(
    async (id: string, expectedSha256: string) => {
      const target = downloadsRef.current.find((d) => d.id === id);
      const blob = blobCacheRef.current.get(id);
      if (!target || !blob) {
        return {
          ok: false,
          message: 'Binary buffer is not in memory (re-download or import the local file to compute SHA-256).',
        };
      }
      const verification = await verifyDownloadedBlob(
        blob,
        target.fileName,
        target.mimeType,
        expectedSha256
      );
      patchDownload(id, { verification, expectedSha256: expectedSha256.trim() || undefined });
      addInstallLog(
        verification.corrupted || verification.sha256Matches === false ? 'warn' : 'info',
        'Verification',
        `Re-verified "${target.fileName}": ${
          verification.sha256Matches === true
            ? 'SHA-256 matched expected checksum.'
            : verification.sha256Matches === false
            ? 'SHA-256 MISMATCH!'
            : verification.headerNote
        }`
      );
      return {
        ok: !verification.corrupted && verification.sha256Matches !== false,
        message:
          verification.sha256Matches === true
            ? 'SHA-256 checksum matches.'
            : verification.sha256Matches === false
            ? 'SHA-256 checksum mismatch! Do not run this file.'
            : verification.headerNote,
      };
    },
    [patchDownload, addInstallLog]
  );

  const saveDownloadToDisk = useCallback((id: string) => {
    const target = downloadsRef.current.find((d) => d.id === id);
    const blob = blobCacheRef.current.get(id);
    if (!target || !blob) return false;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = target.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  }, []);

  const openDirectBrowserDownload = useCallback(
    (id: string) => {
      const target = downloadsRef.current.find((d) => d.id === id);
      if (!target) return;
      const check = validateDownloadUrl(target.url);
      if (!check.valid) return;
      const a = document.createElement('a');
      a.href = check.normalizedUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = target.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      addInstallLog('info', 'Download', `Handed off "${target.fileName}" to browser download manager.`);
    },
    [addInstallLog]
  );

  const importLocalInstaller = useCallback(
    async (file: File, expectedSha256?: string): Promise<DownloadItem> => {
      const id = makeId('loc');
      blobCacheRef.current.set(id, file);
      const verification = await verifyDownloadedBlob(
        file,
        file.name,
        file.type || 'application/octet-stream',
        expectedSha256
      );
      const item: DownloadItem = {
        id,
        url: '',
        displayUrl: `Local device import (${file.name})`,
        fileName: file.name,
        kind: verification.detectedKind,
        mimeType: file.type || 'application/octet-stream',
        status: 'completed',
        totalBytes: file.size,
        downloadedBytes: file.size,
        speedBytesPerSec: 0,
        etaSeconds: 0,
        supportsRange: false,
        hasLocalBlob: true,
        isHttps: true,
        isLocalImport: true,
        expectedSha256: expectedSha256?.trim() || undefined,
        verification,
        createdAt: Date.now(),
        completedAt: Date.now(),
      };
      setDownloads((prev) => [item, ...prev]);
      addInstallLog(
        verification.corrupted ? 'warn' : 'info',
        'Verification',
        `Imported "${file.name}" (${file.size} bytes): ${verification.headerNote}`
      );
      return item;
    },
    [addInstallLog]
  );

  const getDownloadBlob = useCallback((id: string) => blobCacheRef.current.get(id), []);

  const clearTemporaryBuffers = useCallback(() => {
    const count = blobCacheRef.current.size;
    blobCacheRef.current.clear();
    setDownloads((prev) => prev.map((d) => ({ ...d, hasLocalBlob: false })));
    addInstallLog('info', 'System', `Cleared ${count} in-memory temporary download buffer(s). User files were untouched.`);
    return count;
  }, [addInstallLog]);

  const scanContainerApps = useCallback(
    async (containerId?: string) => {
      const targets = containerId
        ? containers.filter((c) => c.id === containerId)
        : containers;
      const bridge = getWinBridge();
      let foundCount = 0;

      const discovered: InstalledWinApp[] = [];
      for (const ctr of targets) {
        if (bridge?.scanInstalledApps) {
          try {
            const nativeApps = await bridge.scanInstalledApps(ctr.id);
            for (const na of nativeApps) {
              discovered.push({
                id: makeId('wapp'),
                name: na.name,
                containerId: ctr.id,
                executablePath: na.executablePath,
                installLocation: na.executablePath.replace(/\\[^\\]+$/, ''),
                installerKind: 'exe',
                version: na.version,
                sizeBytes: na.sizeBytes || 0,
                iconGlyph: 'cpu',
                accent: 'from-blue-600 to-slate-800',
                favorite: false,
                installedAt: Date.now(),
                detectedFromScan: true,
                compatibilityStatus: 'verified-native',
              });
            }
          } catch {
            addInstallLog('warn', 'Scanner', `Native scan failed for container "${ctr.name}".`);
          }
        }

        // Also detect staged .exe/.msi/.zip entries in virtual container files
        for (const vf of ctr.virtualFiles) {
          if (
            (vf.kind === 'exe' || vf.kind === 'msi' || vf.kind === 'zip') &&
            vf.path.toLowerCase().includes('program files')
          ) {
            discovered.push({
              id: makeId('wapp'),
              name: vf.name.replace(/\.(exe|msi|zip)$/i, ''),
              containerId: ctr.id,
              executablePath: vf.path,
              installLocation: vf.path.replace(/\\[^\\]+$/, ''),
              installerKind: vf.kind,
              sizeBytes: vf.size,
              iconGlyph: 'terminal',
              accent: 'from-sky-600 to-indigo-700',
              favorite: false,
              installedAt: vf.addedAt,
              sourceFileId: vf.id,
              detectedFromScan: true,
              headerValid: vf.headerValid ?? null,
              headerNote: vf.headerNote,
              compatibilityStatus:
                vf.headerValid === false
                  ? 'header-warning'
                  : hardware?.wineRuntimeAvailable
                  ? 'needs-check'
                  : 'engine-required',
            });
          }
        }
      }

      if (discovered.length > 0) {
        setInstalledApps((prev) => {
          const existingKeys = new Set(
            prev.map((a) => `${a.containerId}::${a.executablePath.toLowerCase()}`)
          );
          const fresh = discovered.filter(
            (d) => !existingKeys.has(`${d.containerId}::${d.executablePath.toLowerCase()}`)
          );
          foundCount = fresh.length;
          return fresh.length > 0 ? [...fresh, ...prev] : prev;
        });
      }

      addInstallLog(
        'info',
        'Scanner',
        `Scanned ${targets.length} container(s); discovered ${foundCount} new application(s).`
      );
      return foundCount;
    },
    [containers, addInstallLog]
  );

  const toggleAppFavorite = useCallback((appId: string) => {
    setInstalledApps((prev) =>
      prev.map((a) => (a.id === appId ? { ...a, favorite: !a.favorite } : a))
    );
  }, []);

  const renameInstalledApp = useCallback((appId: string, nextName: string) => {
    const clean = nextName.trim();
    if (!clean) return;
    setInstalledApps((prev) => prev.map((a) => (a.id === appId ? { ...a, name: clean } : a)));
  }, []);

  const removeInstalledApp = useCallback(
    async (appId: string) => {
      const target = installedApps.find((a) => a.id === appId);
      if (!target) return { ok: false, message: 'Application entry not found.' };
      const bridge = getWinBridge();
      if (bridge?.uninstallWindowsApp) {
        const res = await bridge.uninstallWindowsApp(target.containerId, target.installLocation);
        if (!res.ok) {
          addInstallLog('error', 'Installer', `Uninstall failed for "${target.name}": ${res.error || 'Unknown error'}`);
          return { ok: false, message: res.error || 'Native uninstall failed.' };
        }
      }
      if (target.sourceFileId) {
        removeVirtualFile(target.containerId, target.sourceFileId);
      }
      setInstalledApps((prev) => prev.filter((a) => a.id !== appId));
      addInstallLog('info', 'Installer', `Removed "${target.name}" from library without touching other apps.`);
      return { ok: true, message: `Removed "${target.name}".` };
    },
    [installedApps, removeVirtualFile, addInstallLog]
  );

  const runNativeInstaller = useCallback(
    async (params: {
      containerId: string;
      installerName: string;
      installerPath: string;
      installerKind: 'exe' | 'msi' | 'zip';
      appName: string;
      installLocation: string;
      sizeBytes: number;
      sourceFileId?: string;
      headerValid?: boolean | null;
      headerNote?: string;
      corrupted?: boolean;
      sha256?: string | null;
    }) => {
      // 1. Validate file header & integrity honestly before touching container or engine
      if (params.corrupted || params.headerValid === false) {
        const error = `Validasi file gagal untuk "${params.installerName}": ${
          params.headerNote || 'header binary tidak valid atau file rusak'
        }. File asli Anda tidak diubah atau dihapus.`;
        addInstallLog('error', 'Verification', error);
        return { ok: false, invalidFile: true, failedStage: 'validate' as const, error };
      }

      if (params.sizeBytes <= 0) {
        const error = `File installer "${params.installerName}" berukuran 0 byte atau tidak dapat dibaca. Proses dihentikan.`;
        addInstallLog('error', 'Verification', error);
        return { ok: false, invalidFile: true, failedStage: 'validate' as const, error };
      }

      // 2. Verify container exists
      const ctr = containers.find((c) => c.id === params.containerId);
      if (!ctr) {
        const error = 'Container target tidak ditemukan. Pilih atau buat container terlebih dahulu.';
        addInstallLog('error', 'Container', error);
        return { ok: false, failedStage: 'container' as const, error };
      }

      addInstallLog(
        'info',
        'Container',
        `Container "${ctr.name}" (${ctr.windowsVersion.toUpperCase()}, ${ctr.renderer}) siap untuk staging.`
      );
      addInstallLog(
        'info',
        'Installer',
        `Memeriksa kesiapan engine untuk "${params.installerName}" (${params.installerKind.toUpperCase()}) → ${params.installLocation}.`
      );

      // Stage metadata safely in C:\Downloads using REAL header check status (never hardcode true!)
      addVirtualFileToContainer(params.containerId, {
        id: params.sourceFileId || makeId('vf'),
        name: params.installerName,
        path: params.installerPath,
        size: params.sizeBytes,
        kind: params.installerKind,
        headerValid: params.headerValid ?? undefined,
        headerNote: params.headerNote || 'Metadata staged oleh Installer Wizard (file asli tetap aman)',
        addedAt: Date.now(),
      });

      // 3. Check real native Windows Compatibility Engine availability
      const bridge = getWinBridge();
      if (!hardware?.isNativeBridge || !hardware?.wineRuntimeAvailable || !bridge?.runWindowsInstaller) {
        const error = hardware?.isAndroid
          ? hardware.isNativeAndroidShell
            ? 'APK Android terdeteksi, tetapi modul native Wine/Box64 (window.ArtDeskWinEngine) belum disertakan atau belum terpasang pada build ini. Instalasi dihentikan agar tidak membuat status palsu.'
            : 'Perangkat Android (browser) terdeteksi. Browser Android tidak dapat menjalankan installer EXE/MSI/ZIP Windows secara langsung. Dibutuhkan NEXORA APK ARM64 dengan modul kompatibilitas Wine/Box64.'
          : 'Runtime kompatibilitas Windows native (Wine/Box64) tidak tersedia pada lingkungan ini. Instalasi dihentikan dengan jujur — file installer asli Anda tetap aman.';
        addInstallLog('warn', 'Installer', error);
        return {
          ok: false,
          nativeUnavailable: true,
          failedStage: 'engine' as const,
          error,
        };
      }

      // 4. Execute through real native bridge only
      try {
        const res = await bridge.runWindowsInstaller(params.containerId, params.installerPath, {
          appName: params.appName,
          installLocation: params.installLocation,
          kind: params.installerKind,
        });
        if (!res.ok) {
          const error = res.error || 'Installer mengembalikan kode error non-nol.';
          addInstallLog('error', 'Installer', `Instalasi gagal: ${error}`);
          return { ok: false, failedStage: 'execute' as const, error };
        }

        const app: InstalledWinApp = {
          id: makeId('wapp'),
          name: params.appName,
          containerId: params.containerId,
          executablePath: res.executablePath || `${params.installLocation}\\${params.appName}.exe`,
          installLocation: params.installLocation,
          installerKind: params.installerKind,
          version: res.version,
          sizeBytes: params.sizeBytes,
          iconGlyph: 'cpu',
          accent: 'from-blue-600 to-slate-800',
          favorite: false,
          installedAt: Date.now(),
          sourceFileId: params.sourceFileId,
          headerValid: params.headerValid ?? null,
          headerNote: params.headerNote,
          sha256: params.sha256 ?? null,
          compatibilityStatus: 'verified-native',
        };
        setInstalledApps((prev) => [app, ...prev]);
        addInstallLog(
          'info',
          'Installer',
          `Instalasi selesai melalui runtime native: "${app.name}" di ${app.executablePath}.`
        );
        return { ok: true, app };
      } catch (err) {
        const error = err instanceof Error ? err.message : 'Error tidak terduga saat inisialisasi Wine.';
        addInstallLog('error', 'Installer', error);
        return { ok: false, failedStage: 'execute' as const, error };
      }
    },
    [containers, hardware, addVirtualFileToContainer, addInstallLog]
  );

  const clearInstallLogs = useCallback(() => {
    setInstallLogs([
      {
        id: makeId('ilog'),
        level: 'info',
        stage: 'System',
        message: 'Installation logs cleared.',
        timestamp: Date.now(),
      },
    ]);
  }, []);

  const exportInstallLogs = useCallback(() => {
    const text = installLogs
      .map(
        (l) =>
          `[${new Date(l.timestamp).toISOString()}] [${l.level.toUpperCase()}] [${l.stage}] ${l.message}`
      )
      .join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `artdesk-installer-logs-${new Date().toISOString().slice(0, 10)}.log`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [installLogs]);

  return (
    <DownloadInstallerContext.Provider
      value={{
        downloads,
        startDownload,
        pauseDownload,
        resumeDownload,
        cancelDownload,
        retryDownload,
        removeDownloadRecord,
        toggleDownloadFavorite,
        verifyDownloadWithSha256,
        saveDownloadToDisk,
        openDirectBrowserDownload,
        importLocalInstaller,
        getDownloadBlob,
        clearTemporaryBuffers,
        installedApps,
        scanContainerApps,
        toggleAppFavorite,
        renameInstalledApp,
        removeInstalledApp,
        runNativeInstaller,
        installLogs,
        addInstallLog,
        clearInstallLogs,
        exportInstallLogs,
        selectedInstallerId,
        setSelectedInstallerId,
      }}
    >
      {children}
    </DownloadInstallerContext.Provider>
  );
};

export function useDownloadInstaller(): DownloadInstallerContextValue {
  const ctx = useContext(DownloadInstallerContext);
  if (!ctx) throw new Error('useDownloadInstaller must be used inside DownloadInstallerProvider');
  return ctx;
}
