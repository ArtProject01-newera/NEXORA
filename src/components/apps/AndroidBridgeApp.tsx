import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Columns2,
  Download,
  ExternalLink,
  Info,
  Maximize2,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import {
  getAndroidLaunchCapabilities,
  launchAndroidPackageBestMode,
  openAndroidAppInfo,
  uninstallAndroidPackage,
} from '../../lib/androidBridge';
import type { AppId } from '../../types/artdesk';
import { AppIcon } from '../AppIcon';

export const AndroidBridgeApp: React.FC<{ appId: AppId }> = ({ appId }) => {
  const {
    apps,
    shortcuts,
    pinnedTaskbarIds,
    addShortcut,
    removeShortcut,
    togglePinTaskbar,
    openApp,
    showToast,
  } = useLauncher();
  const app = apps.find((a) => a.id === appId);
  if (!app) return null;

  const caps = getAndroidLaunchCapabilities();
  const desktopShortcut = shortcuts.find((s) => s.appId === app.id);
  const pinnedTaskbar = pinnedTaskbarIds.includes(app.id);

  const handleLaunch = (mode: 'freeform' | 'split-screen' | 'fullscreen') => {
    const res = launchAndroidPackageBestMode(app.packageName, mode, {
      x: 80,
      y: 80,
      width: 480,
      height: 620,
      windowId: `android-${app.packageName}`,
    });
    if (res === 'freeform') {
      showToast(`Membuka ${app.name} dalam mode Android Freeform / Pop-up`);
      return;
    }
    if (res === 'split-screen') {
      showToast(`Membuka ${app.name} dalam mode Android Split-Screen`);
      return;
    }
    if (res === 'native-fullscreen') {
      return;
    }
    if (res === 'unavailable') {
      showToast(
        `Peluncuran native membutuhkan APK Android NEXORA (${app.packageName}).`
      );
      return;
    }
    showToast(
      `Gagal membuka ${app.name} (${app.packageName}) dalam mode ${mode}. Pastikan aplikasi terinstal dan mendukung mode ini.`
    );
  };

  const handleAppInfo = () => {
    if (!caps.nativeAndroid) {
      showToast(`App Information (${app.name}) tersedia di APK Android NEXORA.`);
      return;
    }
    if (!openAndroidAppInfo(app.packageName)) {
      showToast(`Gagal membuka App Information untuk ${app.name}.`);
    }
  };

  const handleUninstall = () => {
    if (!caps.nativeAndroid) {
      showToast(`Uninstall (${app.name}) dijalankan melalui sistem Android di APK NEXORA.`);
      return;
    }
    if (!uninstallAndroidPackage(app.packageName)) {
      showToast(`Gagal membuka dialog uninstall sistem untuk ${app.name}.`);
    }
  };

  return (
    <div className="artdesk-scroll flex h-full flex-col items-center justify-center overflow-y-auto bg-white/15 p-5 text-center dark:bg-[#080b1c]/20">
      <AppIcon
        glyph={app.icon}
        accent={app.accent}
        iconDataUrl={app.iconDataUrl}
        alt={app.name}
        size="xl"
      />
      <h2 className="mt-4 text-lg font-semibold">{app.name}</h2>
      <p className="font-mono-tabular mt-1 text-xs text-slate-500 dark:text-slate-300/80">
        {app.packageName}
      </p>
      <p className="mt-1 text-[0.6875rem] text-slate-500 dark:text-slate-400">
        {app.androidCategory ? `${app.androidCategory} · ` : ''}
        {app.isSystemApp ? 'Aplikasi Sistem · ' : app.isExternalAndroid ? 'Aplikasi Pengguna · ' : ''}
        v{app.version}
      </p>

      {/* Honest Android Multi-Window Capability Card */}
      <div className="hd-settings-card mt-5 w-full max-w-sm space-y-2.5 p-4 text-left text-xs">
        <div className="flex items-center gap-2 font-semibold">
          {caps.freeform ? (
            <>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              <span>Android Freeform / Pop-up Didukung</span>
            </>
          ) : caps.splitScreen ? (
            <>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-500" />
              <span>Split-Screen Tersedia (Freeform Nonaktif)</span>
            </>
          ) : (
            <>
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
              <span>
                {caps.nativeAndroid
                  ? 'Mode Freeform Tidak Tersedia'
                  : 'Mode Pratinjau Web (Bukan APK)'}
              </span>
            </>
          )}
        </div>

        <p className="leading-relaxed text-slate-600 dark:text-slate-300">
          {caps.freeform
            ? 'Perangkat mendukung jendela freeform/pop-up resmi melalui Android Multi-Window API tanpa Accessibility Service.'
            : caps.splitScreen
            ? 'Perangkat tidak mengaktifkan freeform, tetapi mendukung Split-Screen Android atau peluncuran fullscreen native.'
            : caps.nativeAndroid
            ? 'Perangkat ini tidak mendukung freeform eksternal. Gunakan tombol di bawah untuk membuka aplikasi secara native fullscreen.'
            : 'Aplikasi Android asli tidak dapat dijalankan sebagai iframe/simulasi di browser. Fitur PackageManager, ikon resmi, Freeform, Split-Screen, dan Intent aktif di APK Android NEXORA.'}
        </p>

        <div className="grid grid-cols-3 gap-1.5 pt-1 text-[0.625rem] font-medium">
          <div
            className={`rounded-lg border px-2 py-1 text-center ${
              caps.freeform
                ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300'
                : 'border-slate-400/25 bg-slate-500/8 text-slate-500 dark:text-slate-400'
            }`}
          >
            Freeform: {caps.freeform ? 'Ya' : 'Tidak'}
          </div>
          <div
            className={`rounded-lg border px-2 py-1 text-center ${
              caps.splitScreen
                ? 'border-sky-500/40 bg-sky-500/12 text-sky-800 dark:text-sky-300'
                : 'border-slate-400/25 bg-slate-500/8 text-slate-500 dark:text-slate-400'
            }`}
          >
            Split: {caps.splitScreen ? 'Ya' : 'Tidak'}
          </div>
          <div
            className={`rounded-lg border px-2 py-1 text-center ${
              caps.nativeFullscreen
                ? 'border-indigo-500/40 bg-indigo-500/12 text-indigo-800 dark:text-indigo-300'
                : 'border-slate-400/25 bg-slate-500/8 text-slate-500 dark:text-slate-400'
            }`}
          >
            Native: {caps.nativeFullscreen ? 'Ya' : 'Web'}
          </div>
        </div>
      </div>

      {/* Primary Native Launch Actions */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {caps.freeform && (
          <button
            type="button"
            onClick={() => handleLaunch('freeform')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-110"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Buka Pop-Up / Freeform
          </button>
        )}
        {caps.splitScreen && (
          <button
            type="button"
            onClick={() => handleLaunch('split-screen')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3.5 py-2 text-xs font-medium text-sky-800 hover:bg-sky-500/25 dark:text-sky-200"
          >
            <Columns2 className="h-3.5 w-3.5" />
            Split-Screen
          </button>
        )}
        <button
          type="button"
          onClick={() => handleLaunch('fullscreen')}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/35 bg-white/30 px-3.5 py-2 text-xs font-medium hover:bg-white/45 dark:border-white/15 dark:bg-white/8 dark:hover:bg-white/14"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Buka Native di Android
        </button>
        {!caps.nativeAndroid && (
          <button
            type="button"
            onClick={() => openApp('apkdownload')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1677ff] to-[#0ea5e9] px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-110"
          >
            <Download className="h-3.5 w-3.5" />
            Download APK NEXORA
          </button>
        )}
      </div>

      {/* Desktop, Taskbar, App Info & Uninstall Actions */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {desktopShortcut ? (
          <button
            type="button"
            onClick={() => removeShortcut(desktopShortcut.id)}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/12 px-2.5 py-1.5 text-[0.6875rem] font-medium text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
          >
            <Trash2 className="h-3 w-3" />
            Hapus dari Desktop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => addShortcut(app.id)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/20 px-2.5 py-1.5 text-[0.6875rem] font-medium hover:bg-white/35 dark:border-white/12 dark:bg-white/8"
          >
            <Plus className="h-3 w-3" />
            Add to Desktop
          </button>
        )}
        <button
          type="button"
          onClick={() => togglePinTaskbar(app.id)}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[0.6875rem] font-medium ${
            pinnedTaskbar
              ? 'bg-sky-500/18 text-sky-700 dark:text-sky-300'
              : 'border border-white/25 bg-white/20 hover:bg-white/35 dark:border-white/12 dark:bg-white/8'
          }`}
        >
          <Pin className="h-3 w-3" />
          {pinnedTaskbar ? 'Tersemat di Taskbar' : 'Pin to Taskbar'}
        </button>
        <button
          type="button"
          onClick={handleAppInfo}
          className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/20 px-2.5 py-1.5 text-[0.6875rem] font-medium hover:bg-white/35 dark:border-white/12 dark:bg-white/8"
        >
          <Info className="h-3 w-3" />
          App Information
        </button>
        {!app.isSystemApp && (
          <button
            type="button"
            onClick={handleUninstall}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/12 px-2.5 py-1.5 text-[0.6875rem] font-medium text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
          >
            <Trash2 className="h-3 w-3" />
            Uninstall
          </button>
        )}
      </div>
    </div>
  );
};
