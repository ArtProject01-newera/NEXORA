import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import {
  isNativeAndroid,
  openAndroidAppInfo,
  uninstallAndroidPackage,
} from '../../lib/androidBridge';
import type { AppCategory } from '../../types/artdesk';
import { AppIcon } from '../AppIcon';

const CATEGORIES: Array<'All' | AppCategory> = [
  'All',
  'System',
  'Productivity',
  'Media',
  'Utilities',
  'Android Apps',
];

type AndroidTypeFilter = 'all' | 'user' | 'system';

export const AppHubApp: React.FC<{ initialTab?: 'all' | 'android' }> = ({ initialTab }) => {
  const {
    apps,
    androidPackages,
    lastAndroidSyncAt,
    invalidShortcutIds,
    cleanupInvalidShortcuts,
    syncAndroidPackages,
    shortcuts,
    pinnedStartIds,
    pinnedTaskbarIds,
    togglePinStart,
    togglePinTaskbar,
    addShortcut,
    removeShortcut,
    openApp,
    showToast,
  } = useLauncher();

  const [tab, setTab] = useState<'all' | 'android'>(initialTab || 'all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | AppCategory>('All');
  const [androidTypeFilter, setAndroidTypeFilter] = useState<AndroidTypeFilter>('all');
  const [androidCategoryFilter, setAndroidCategoryFilter] = useState<string>('All');
  const [confirmUninstallTarget, setConfirmUninstallTarget] = useState<{
    packageName: string;
    name: string;
  } | null>(null);
  const native = isNativeAndroid();

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab]);

  const allAndroidApps = useMemo(
    () => apps.filter((a) => a.isExternalAndroid || a.category === 'Android Apps'),
    [apps]
  );

  const userAndroidCount = useMemo(
    () => allAndroidApps.filter((a) => !a.isSystemApp).length,
    [allAndroidApps]
  );
  const systemAndroidCount = useMemo(
    () => allAndroidApps.filter((a) => Boolean(a.isSystemApp)).length,
    [allAndroidApps]
  );

  const dynamicAndroidCategories = useMemo(() => {
    const set = new Set<string>();
    for (const app of allAndroidApps) {
      if (androidTypeFilter === 'user' && app.isSystemApp) continue;
      if (androidTypeFilter === 'system' && !app.isSystemApp) continue;
      if (app.androidCategory) set.add(app.androidCategory);
    }
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [allAndroidApps, androidTypeFilter]);

  useEffect(() => {
    if (
      androidCategoryFilter !== 'All' &&
      !dynamicAndroidCategories.includes(androidCategoryFilter)
    ) {
      setAndroidCategoryFilter('All');
    }
  }, [androidCategoryFilter, dynamicAndroidCategories]);

  const filteredAll = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((a) => {
      if (category !== 'All' && a.category !== category) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q) ||
        (a.androidCategory || '').toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
      );
    });
  }, [apps, category, query]);

  const filteredAndroid = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allAndroidApps.filter((a) => {
      if (androidTypeFilter === 'user' && a.isSystemApp) return false;
      if (androidTypeFilter === 'system' && !a.isSystemApp) return false;
      if (
        androidCategoryFilter !== 'All' &&
        (a.androidCategory || 'Other') !== androidCategoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q) ||
        (a.androidCategory || '').toLowerCase().includes(q)
      );
    });
  }, [allAndroidApps, androidTypeFilter, androidCategoryFilter, query]);

  const invalidShortcuts = useMemo(
    () => shortcuts.filter((s) => invalidShortcutIds.includes(s.id)),
    [shortcuts, invalidShortcutIds]
  );

  const displayList = tab === 'android' ? filteredAndroid : filteredAll;

  const handleOpenAppInfo = (packageName: string, name: string) => {
    if (!native) {
      showToast(`Info aplikasi (${name}) dibuka melalui Android Settings di APK NEXORA.`);
      return;
    }
    if (!openAndroidAppInfo(packageName)) {
      showToast(`Tidak dapat membuka info aplikasi untuk ${name}.`);
    }
  };

  const detectedLegacyAppCenter = useMemo(
    () =>
      allAndroidApps.filter((a) => {
        if (a.isSystemApp) return false;
        const lowerName = a.name.trim().toLowerCase();
        const lowerPkg = a.packageName.toLowerCase();
        return (
          lowerName === 'app center' ||
          lowerName === 'appcenter' ||
          lowerPkg === 'com.artdesk.launcher.appcenter'
        );
      }),
    [allAndroidApps]
  );

  const handleUninstall = (packageName: string, name: string) => {
    setConfirmUninstallTarget({ packageName, name });
  };

  const confirmOfficialUninstall = () => {
    if (!confirmUninstallTarget) return;
    const { packageName, name } = confirmUninstallTarget;
    setConfirmUninstallTarget(null);
    if (!native) {
      showToast(`Hapus instalasi (${name}) menggunakan dialog sistem Android di APK NEXORA.`);
      return;
    }
    if (!uninstallAndroidPackage(packageName)) {
      showToast(`Gagal membuka dialog uninstall sistem untuk ${name}.`);
    }
  };

  return (
    <div className="flex h-full flex-col bg-white/20 dark:bg-[#080b1c]/20">
      <div className="space-y-3 border-b border-white/25 p-4 dark:border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">
              {tab === 'android' ? 'My Android Apps' : 'All Applications'}
            </h2>
            <p className="text-[0.6875rem] text-slate-600 dark:text-slate-300/80">
              {tab === 'android'
                ? 'Aplikasi Android asli dari perangkat via PackageManager. Tambah ke Desktop tanpa menyalin APK.'
                : 'Buka aplikasi, sematkan ke Desktop/Taskbar/Start, atau kelola pintasan tanpa menghapus APK.'}
            </p>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/35 bg-white/40 px-3 py-1.5 sm:w-56 dark:border-white/15 dark:bg-white/8">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari aplikasi, kategori, paket..."
                className="w-full min-w-0 bg-transparent text-xs outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => syncAndroidPackages(true)}
              title="Perbarui daftar aplikasi Android"
              aria-label="Refresh App List"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-white/30 bg-white/50 px-2.5 text-xs font-medium transition hover:bg-white/75 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/18"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Main tabs: All Applications / My Android Apps */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-200/60 p-1 dark:bg-white/10">
            <button
              type="button"
              onClick={() => setTab('all')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                tab === 'all'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              All Applications ({apps.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('android')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                tab === 'android'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              My Android Apps ({androidPackages.length})
            </button>
          </div>

          {tab === 'all' ? (
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-lg px-2.5 py-1 text-[0.6875rem] font-medium transition-colors whitespace-nowrap ${
                    category === cat
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/14'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: 'all', label: `Semua (${allAndroidApps.length})` },
                { id: 'user', label: `Pengguna (${userAndroidCount})` },
                { id: 'system', label: `Sistem (${systemAndroidCount})` },
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAndroidTypeFilter(item.id)}
                  className={`rounded-lg px-2.5 py-1 text-[0.6875rem] font-medium transition-colors whitespace-nowrap ${
                    androidTypeFilter === item.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/14'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Dynamic Android category filter chips (only derived from real installed apps) */}
        {tab === 'android' && dynamicAndroidCategories.length > 2 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap gap-1.5">
              {dynamicAndroidCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAndroidCategoryFilter(cat)}
                  className={`rounded-lg px-2 py-0.5 text-[0.625rem] font-medium transition-colors whitespace-nowrap ${
                    androidCategoryFilter === cat
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white/45 text-slate-600 hover:bg-white/75 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/14'
                  }`}
                >
                  {cat === 'All' ? 'Semua Kategori' : cat}
                </button>
              ))}
            </div>
            {lastAndroidSyncAt && (
              <span className="font-mono-tabular text-[0.625rem] text-slate-500 dark:text-slate-400">
                Sinkron: {new Date(lastAndroidSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="artdesk-scroll flex-1 overflow-y-auto p-4">
        {/* Invalid Shortcut Detection Banner (native Android only) */}
        {invalidShortcuts.length > 0 && (
          <div className="hd-settings-card mb-4 flex flex-wrap items-center justify-between gap-3 border-amber-400/40 bg-amber-500/10 p-3.5 text-xs">
            <div className="flex min-w-0 items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <div className="font-semibold text-amber-900 dark:text-amber-200">
                  {invalidShortcuts.length} shortcut desktop tidak lagi valid
                </div>
                <p className="mt-0.5 text-[0.6875rem] text-amber-800/85 dark:text-amber-300/85">
                  Aplikasi berikut sudah tidak terpasang: {invalidShortcuts.map((s) => s.label).join(', ')}.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => cleanupInvalidShortcuts()}
              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-[0.6875rem] font-semibold text-white hover:bg-amber-500"
            >
              Bersihkan Shortcut
            </button>
          </div>
        )}

        {detectedLegacyAppCenter.length > 0 && (
          <div className="hd-settings-card mb-4 flex flex-wrap items-center justify-between gap-3 border-rose-400/40 bg-rose-500/10 p-3.5 text-xs">
            <div className="flex min-w-0 items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <div className="font-semibold text-rose-900 dark:text-rose-200">
                  APK App Center lama terdeteksi
                </div>
                <p className="mt-0.5 text-[0.6875rem] text-rose-800/85 dark:text-rose-300/85">
                  {detectedLegacyAppCenter.map((a) => `${a.name} (${a.packageName})`).join(', ')}. Hapus melalui proses uninstall Android resmi jika tidak lagi diperlukan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                handleUninstall(
                  detectedLegacyAppCenter[0].packageName,
                  detectedLegacyAppCenter[0].name
                )
              }
              className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-[0.6875rem] font-semibold text-white hover:bg-rose-500"
            >
              Uninstall Resmi
            </button>
          </div>
        )}

        {tab === 'android' && androidPackages.length === 0 && (
          <div className="hd-settings-card mb-4 flex items-start gap-3 p-4 text-xs">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div className="space-y-1 text-slate-700 dark:text-slate-200">
              <div className="font-semibold">
                {native
                  ? 'Belum ada aplikasi Android eksternal yang terdeteksi'
                  : 'Mode pratinjau web (bukan APK Android)'}
              </div>
              <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                {native
                  ? 'Pastikan izin QUERY_ALL_PACKAGES / <queries> aktif pada build APK Android lalu tekan Refresh.'
                  : 'Tidak ada aplikasi dummy atau ikon palsu yang ditampilkan. Daftar aplikasi asli, ikon resmi, kategori, versi, dan peluncuran Android Intent dibaca langsung melalui PackageManager saat NEXORA dijalankan sebagai APK Android.'}
              </p>
            </div>
          </div>
        )}

        {displayList.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            {tab === 'android' && androidPackages.length === 0 && !query.trim()
              ? 'Daftar aplikasi Android akan muncul otomatis di APK NEXORA.'
              : `Tidak ada aplikasi yang cocok${query.trim() ? ` dengan pencarian “${query}”` : ''}.`}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {displayList.map((app) => {
              const onStart = pinnedStartIds.includes(app.id);
              const onTaskbar = pinnedTaskbarIds.includes(app.id);
              const desktopShortcut = shortcuts.find((s) => s.appId === app.id);

              return (
                <div
                  key={app.id}
                  className="hd-settings-card hd-settings-card-hover flex flex-col justify-between gap-3 p-3.5"
                >
                  <div className="flex items-start gap-3">
                    <AppIcon
                      glyph={app.icon}
                      accent={app.accent}
                      iconDataUrl={app.iconDataUrl}
                      alt={app.name}
                      size="lg"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-sm font-semibold">{app.name}</h3>
                        <span className="font-mono-tabular shrink-0 text-[0.625rem] text-slate-400">
                          v{app.version}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[0.6875rem] text-slate-500 dark:text-slate-400">
                        {app.isExternalAndroid
                          ? `${app.androidCategory || 'Other'} · ${app.isSystemApp ? 'Sistem' : 'Pengguna'}`
                          : app.category}
                        {' · '}
                        {app.packageName}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[0.625rem]">
                        {app.isExternalAndroid ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/12 px-1.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            Terinstal
                          </span>
                        ) : (
                          <span className="rounded-md bg-sky-500/12 px-1.5 py-0.5 font-medium text-sky-700 dark:text-sky-300">
                            Bawaan NEXORA
                          </span>
                        )}
                        {app.isExternalAndroid && app.isSystemApp && (
                          <span className="rounded-md bg-slate-500/12 px-1.5 py-0.5 font-medium text-slate-600 dark:text-slate-300">
                            Aplikasi Sistem
                          </span>
                        )}
                        {desktopShortcut && (
                          <span className="rounded-md bg-indigo-500/12 px-1.5 py-0.5 font-medium text-indigo-700 dark:text-indigo-300">
                            Di Desktop
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100/80 pt-2.5 dark:border-white/8">
                    <button
                      type="button"
                      onClick={() => openApp(app.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                    >
                      {app.isExternalAndroid && <ExternalLink className="h-3 w-3" />}
                      Open App
                    </button>

                    {desktopShortcut ? (
                      <button
                        type="button"
                        onClick={() => removeShortcut(desktopShortcut.id)}
                        title="Hapus pintasan dari desktop tanpa menghapus APK asli"
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/12 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove from Desktop
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addShortcut(app.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14"
                      >
                        <Plus className="h-3 w-3" />
                        Add to Desktop
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => togglePinTaskbar(app.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                        onTaskbar
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'bg-slate-100 hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14'
                      }`}
                    >
                      {onTaskbar ? 'Unpin Taskbar' : 'Taskbar'}
                    </button>

                    <button
                      type="button"
                      onClick={() => togglePinStart(app.id)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                        onStart
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'bg-slate-100 hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14'
                      }`}
                    >
                      <Pin className="h-3 w-3" />
                      {onStart ? 'On Start' : 'Start'}
                    </button>

                    {app.isExternalAndroid && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenAppInfo(app.packageName, app.name)}
                          title="Buka App Information di Android Settings"
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14"
                        >
                          <Info className="h-3 w-3" />
                          Info
                        </button>
                        {!app.isSystemApp && (
                          <button
                            type="button"
                            onClick={() => handleUninstall(app.packageName, app.name)}
                            title="Uninstall aplikasi melalui sistem Android"
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                            Uninstall
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirmUninstallTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Uninstall Aplikasi"
          className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          onClick={() => setConfirmUninstallTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold">Uninstall {confirmUninstallTarget.name}?</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              NEXORA akan membuka dialog uninstall resmi sistem Android untuk paket{' '}
              <span className="font-mono-tabular font-medium">{confirmUninstallTarget.packageName}</span>.
              Tidak ada aplikasi lain yang dihapus.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmUninstallTarget(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/10"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmOfficialUninstall}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Lanjutkan Uninstall
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
