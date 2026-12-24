import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Eye,
  EyeOff,
  HardDrive,
  Lock,
  LogOut,
  MemoryStick,
  Plus,
  Power,
  RotateCcw,
  Search,
  Settings,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLauncher } from '../context/LauncherContext';
import {
  isNativeAndroid,
  openAndroidAppInfo,
  uninstallAndroidPackage,
} from '../lib/androidBridge';
import { AppIcon } from './AppIcon';

interface MiniRingProps {
  valuePct: number;
  label: string;
  detail: string;
  icon: React.ReactNode;
  strokeColor: string;
}

const MiniRingWidget: React.FC<MiniRingProps> = ({ valuePct, label, detail, icon, strokeColor }) => {
  const clamped = Math.max(0, Math.min(100, valuePct));
  const r = 19;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="hd-glass-tile flex flex-col items-center rounded-[1.125rem] px-2.5 py-3 text-center">
      <div className="relative flex h-12 w-12 items-center justify-center">
        <svg className="h-12 w-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            className="text-slate-900/10 dark:text-white/12"
          />
          <circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke={strokeColor}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <span className="absolute flex items-center justify-center text-slate-700 dark:text-slate-200">
          {icon}
        </span>
      </div>
      <div className="mt-1.5 text-[0.6875rem] font-semibold leading-tight">{label}</div>
      <div className="font-mono-tabular mt-0.5 text-[0.625rem] text-slate-500 dark:text-slate-400">
        {detail}
      </div>
    </div>
  );
};

export const StartMenu: React.FC = () => {
  const { firebaseUser, cloudProfile, setAuthModalOpen, signOutAccount } = useAuth();
  const {
    apps,
    recentAppIds,
    pinnedStartIds,
    pinnedTaskbarIds,
    userProfile,
    settings,
    now,
    deviceMemory,
    updateSettings,
    startMenuOpen,
    setStartMenuOpen,
    setMiniControlOpen,
    setDynamicIslandExpanded,
    startSearchFocusTick,
    openApp,
    openSettingsTab,
    togglePinStart,
    togglePinTaskbar,
    shortcuts,
    addShortcut,
    removeShortcut,
    setSessionMode,
    restartLauncher,
    shutdownLauncher,
    openContextMenu,
    showToast,
  } = useLauncher();

  const [query, setQuery] = useState('');
  const [showAllApps, setShowAllApps] = useState(false);
  const [powerOpen, setPowerOpen] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{ pct: number; label: string }>({
    pct: 0,
    label: 'N/A',
  });
  const [heapPct, setHeapPct] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (startMenuOpen) {
      setDynamicIslandExpanded(false);
      setMiniControlOpen(false);
      setQuery('');
      setPowerOpen(false);
      window.setTimeout(() => inputRef.current?.focus(), 40);

      // Probe real browser storage estimate if supported
      if (navigator.storage?.estimate) {
        navigator.storage
          .estimate()
          .then(({ usage = 0, quota = 0 }) => {
            if (quota > 0) {
              const pct = Math.max(1, Math.min(100, Math.round((usage / quota) * 100)));
              const usedMb = (usage / (1024 * 1024)).toFixed(0);
              setStorageInfo({ pct, label: `${usedMb} MB` });
            }
          })
          .catch(() => {});
      }

      // Probe JS heap if supported (Chromium/Android WebView)
      const perf = performance as Performance & {
        memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
      };
      if (perf.memory && perf.memory.jsHeapSizeLimit > 0) {
        setHeapPct(
          Math.max(1, Math.min(99, Math.round((perf.memory.usedJSHeapSize / perf.memory.jsHeapSizeLimit) * 100)))
        );
      } else {
        setHeapPct(0);
      }
    }
  }, [startMenuOpen, startSearchFocusTick, setDynamicIslandExpanded, setMiniControlOpen, deviceMemory]);

  useEffect(() => {
    if (!startMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (!target.closest('footer') && !target.closest('[role="menu"]') && !target.closest('#hd-dynamic-island')) {
          setStartMenuOpen(false);
        }
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStartMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [startMenuOpen, setStartMenuOpen]);

  const pinnedApps = useMemo(
    () => pinnedStartIds.map((id) => apps.find((a) => a.id === id)).filter(Boolean) as typeof apps,
    [pinnedStartIds, apps]
  );

  // Recent apps opened by the user (up to 4)
  const recentApps = useMemo(
    () =>
      recentAppIds
        .map((id) => apps.find((a) => a.id === id))
        .filter(Boolean)
        .slice(0, 4) as typeof apps,
    [recentAppIds, apps]
  );

  // Recommended quick picks excluding already displayed pinned apps if possible
  const recommendedApps = useMemo(() => {
    const preferredIds = ['youtube', 'camera', 'downloads', 'calendar', 'videoplayer', 'browser', 'settings'];
    const pool = preferredIds
      .map((id) => apps.find((a) => a.id === id))
      .filter(Boolean) as typeof apps;
    return pool.filter((a) => !recentAppIds.slice(0, 4).includes(a.id)).slice(0, 4);
  }, [apps, recentAppIds]);

  const gridApps = useMemo(() => pinnedApps.slice(0, 12), [pinnedApps]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...apps].sort((a, b) => a.name.localeCompare(b.name));
    return apps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q)
    );
  }, [apps, query]);

  const calendarData = useMemo(() => {
    const year = now.getFullYear();
    const month = now.getMonth();
    const today = now.getDate();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthLabel = now.toLocaleDateString([], { month: 'long', year: 'numeric' });
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return { monthLabel, today, cells };
  }, [now]);

  if (!startMenuOpen) return null;

  const isSearching = query.trim().length > 0;
  const ramLabel = deviceMemory.ramGb ? `${deviceMemory.ramGb} GB` : heapPct > 0 ? `${heapPct}%` : 'N/A';

  return (
    <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center px-3 pt-14 pb-16 sm:px-6">
      <div
        id="start-menu"
        ref={panelRef}
        role="dialog"
        aria-label="Start Menu"
        className={`${
          settings.transparency
            ? 'hd-glass-panel hd-iridescent-rim hd-iridescent-rim-active'
            : 'border border-slate-300 bg-white/95 shadow-2xl dark:border-white/15 dark:bg-[#081529]/94'
        } hd-start-center pointer-events-auto flex h-[min(32rem,100%)] w-full max-w-[42rem] flex-col overflow-hidden rounded-[1.625rem] text-slate-900 dark:text-slate-100`}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4 sm:p-5 md:flex-row [@media(max-height:460px)]:p-3">
        {/* Left Side: Search + 4x3 App Grid + Footer Profile/Power */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Search Bar */}
          <div className="hd-glass-tile flex items-center gap-2.5 rounded-full px-4 py-2.5 focus-within:border-[#1677ff]">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search apps, tools, or settings..."
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Clear
              </button>
            )}
          </div>

          {/* Grid Header */}
          <div className="mt-4 mb-2 flex items-center justify-between px-1">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isSearching
                ? `Search results (${filteredApps.length})`
                : showAllApps
                ? `All applications (${apps.length})`
                : 'Pinned apps'}
            </h3>
            {!isSearching && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openApp('apps', { appsTab: 'android' })}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500/12 px-2 py-1 text-[0.6875rem] font-medium text-sky-700 transition-colors hover:bg-sky-500/20 dark:bg-sky-400/15 dark:text-sky-300"
                >
                  <Plus className="h-3 w-3" />
                  My Android Apps
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllApps((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[0.6875rem] font-medium text-slate-600 transition-colors hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  {showAllApps ? 'Grid' : 'All apps'}
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* App Grid or All Apps List */}
          <div className="artdesk-scroll flex-1 overflow-y-auto pr-0.5">
            {isSearching || showAllApps ? (
              filteredApps.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No applications match “{query}”.
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredApps.map((app) => {
                    const isPinned = pinnedStartIds.includes(app.id);
                    const isPinnedBar = pinnedTaskbarIds.includes(app.id);
                    const desktopSc = shortcuts.find((s) => s.appId === app.id);
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => openApp(app.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          openContextMenu(e.clientX, e.clientY, [
                            { id: 'open', label: 'Open app', onSelect: () => openApp(app.id) },
                            {
                              id: 'pin-start',
                              label: isPinned ? 'Unpin from Start' : 'Pin to Start',
                              onSelect: () => togglePinStart(app.id),
                            },
                            {
                              id: 'pin-taskbar',
                              label: isPinnedBar ? 'Unpin from Taskbar' : 'Pin to Taskbar',
                              onSelect: () => togglePinTaskbar(app.id),
                            },
                            desktopSc
                              ? {
                                  id: 'rm-shortcut',
                                  label: 'Remove from Desktop',
                                  onSelect: () => removeShortcut(desktopSc.id),
                                }
                              : {
                                  id: 'shortcut',
                                  label: 'Add to Desktop',
                                  onSelect: () => addShortcut(app.id),
                                },
                            ...(app.isExternalAndroid
                              ? [
                                  {
                                    id: 'app-info',
                                    label: 'App Information',
                                    dividerBefore: true,
                                    onSelect: () => {
                                      if (!isNativeAndroid()) {
                                        showToast(`App Information (${app.name}) tersedia di APK Android NEXORA.`);
                                        return;
                                      }
                                      if (!openAndroidAppInfo(app.packageName)) {
                                        showToast(`Gagal membuka App Information untuk ${app.name}.`);
                                      }
                                    },
                                  },
                                  ...(!app.isSystemApp
                                    ? [
                                        {
                                          id: 'uninstall',
                                          label: 'Uninstall (Android)',
                                          danger: true,
                                          onSelect: () => {
                                            if (!isNativeAndroid()) {
                                              showToast(`Uninstall (${app.name}) dijalankan via sistem Android di APK NEXORA.`);
                                              return;
                                            }
                                            if (!uninstallAndroidPackage(app.packageName)) {
                                              showToast(`Gagal membuka dialog uninstall untuk ${app.name}.`);
                                            }
                                          },
                                        },
                                      ]
                                    : []),
                                ]
                              : []),
                          ]);
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/60 dark:hover:bg-white/10"
                      >
                        <AppIcon glyph={app.icon} accent={app.accent} iconDataUrl={app.iconDataUrl} alt={app.name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold">{app.name}</div>
                          <div className="truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
                            {app.isExternalAndroid ? `${app.androidCategory || 'Android'} · ${app.packageName}` : app.category}
                          </div>
                        </div>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      </button>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-2">
                  {gridApps.map((app) => {
                    const isPinnedBar = pinnedTaskbarIds.includes(app.id);
                    const desktopSc = shortcuts.find((s) => s.appId === app.id);
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => openApp(app.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          openContextMenu(e.clientX, e.clientY, [
                            { id: 'open', label: 'Open', onSelect: () => openApp(app.id) },
                            {
                              id: 'pin-taskbar',
                              label: isPinnedBar ? 'Unpin from Taskbar' : 'Pin to Taskbar',
                              onSelect: () => togglePinTaskbar(app.id),
                            },
                            {
                              id: 'unpin',
                              label: 'Unpin from Start',
                              onSelect: () => togglePinStart(app.id),
                            },
                            desktopSc
                              ? {
                                  id: 'rm-desktop',
                                  label: 'Remove from Desktop',
                                  onSelect: () => removeShortcut(desktopSc.id),
                                }
                              : {
                                  id: 'add-desktop',
                                  label: 'Add to Desktop',
                                  onSelect: () => addShortcut(app.id),
                                },
                            ...(app.isExternalAndroid
                              ? [
                                  {
                                    id: 'app-info',
                                    label: 'App Information',
                                    dividerBefore: true,
                                    onSelect: () => {
                                      if (!isNativeAndroid()) {
                                        showToast(`App Information (${app.name}) tersedia di APK Android NEXORA.`);
                                        return;
                                      }
                                      if (!openAndroidAppInfo(app.packageName)) {
                                        showToast(`Gagal membuka App Information untuk ${app.name}.`);
                                      }
                                    },
                                  },
                                  ...(!app.isSystemApp
                                    ? [
                                        {
                                          id: 'uninstall',
                                          label: 'Uninstall (Android)',
                                          danger: true,
                                          onSelect: () => {
                                            if (!isNativeAndroid()) {
                                              showToast(`Uninstall (${app.name}) dijalankan via sistem Android di APK NEXORA.`);
                                              return;
                                            }
                                            if (!uninstallAndroidPackage(app.packageName)) {
                                              showToast(`Gagal membuka dialog uninstall untuk ${app.name}.`);
                                            }
                                          },
                                        },
                                      ]
                                    : []),
                                ]
                              : []),
                          ]);
                        }}
                        className="flex flex-col items-center gap-1.5 rounded-2xl p-2 text-center transition-colors hover:bg-white/58 dark:hover:bg-white/10"
                      >
                        <AppIcon glyph={app.icon} accent={app.accent} iconDataUrl={app.iconDataUrl} alt={app.name} size="md" />
                        <span className="w-full truncate text-[0.6875rem] font-medium">{app.name}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Recent Apps */}
                {recentApps.length > 0 && (
                  <div>
                    <div className="mb-1.5 px-1 text-[0.6875rem] font-semibold text-slate-600 dark:text-slate-300">
                      Recent apps
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {recentApps.map((app) => (
                        <button
                          key={`recent-${app.id}`}
                          type="button"
                          onClick={() => openApp(app.id)}
                          className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/55 dark:hover:bg-white/10"
                        >
                          <AppIcon glyph={app.icon} accent={app.accent} iconDataUrl={app.iconDataUrl} alt={app.name} size="xs" />
                          <span className="truncate text-[0.6875rem] font-medium">{app.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recommended Apps */}
                {recommendedApps.length > 0 && (
                  <div>
                    <div className="mb-1.5 px-1 text-[0.6875rem] font-semibold text-slate-600 dark:text-slate-300">
                      Recommended
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {recommendedApps.map((app) => (
                        <button
                          key={`rec-${app.id}`}
                          type="button"
                          onClick={() => openApp(app.id)}
                          className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/55 dark:hover:bg-white/10"
                        >
                          <AppIcon glyph={app.icon} accent={app.accent} iconDataUrl={app.iconDataUrl} alt={app.name} size="xs" />
                          <div className="min-w-0">
                            <div className="truncate text-[0.6875rem] font-medium">{app.name}</div>
                            <div className="truncate text-[0.5625rem] text-slate-500 dark:text-slate-400">
                              {app.category}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Left Bottom Bar: User Profile & Quick Power */}
          <div className="relative mt-3 flex items-center justify-between gap-2 border-t border-white/45 pt-3 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                if (firebaseUser) {
                  openSettingsTab('account');
                } else {
                  setStartMenuOpen(false);
                  setAuthModalOpen(true);
                }
              }}
              className="flex min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-white/55 dark:hover:bg-white/10"
            >
              <img
                src={firebaseUser?.photoURL || cloudProfile?.avatarUrl || userProfile.avatarUrl}
                alt={cloudProfile?.username || firebaseUser?.displayName || userProfile.name}
                referrerPolicy="no-referrer"
                className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-white/70 dark:ring-white/20"
              />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">
                  {firebaseUser
                    ? cloudProfile?.username || firebaseUser.displayName || 'NEXORA User'
                    : userProfile.name}
                </div>
                <div className="truncate text-[0.625rem] text-slate-600 dark:text-slate-400">
                  {firebaseUser ? firebaseUser.email : 'Sign in · NEXORA ID'}
                </div>
              </div>
            </button>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                title={settings.showDesktopIcons ? 'Hide desktop icons' : 'Show desktop icons'}
                aria-label={settings.showDesktopIcons ? 'Hide desktop icons' : 'Show desktop icons'}
                onClick={() => updateSettings({ showDesktopIcons: !settings.showDesktopIcons })}
                className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/60 dark:hover:bg-white/12"
              >
                {settings.showDesktopIcons ? (
                  <Eye className="h-4 w-4" />
                ) : (
                  <EyeOff className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                )}
              </button>
              <button
                type="button"
                title="Settings"
                aria-label="Open Settings"
                onClick={() => openApp('settings')}
                className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/60 dark:hover:bg-white/12"
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Power options"
                aria-label="Power options"
                onClick={() => setPowerOpen((p) => !p)}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                  powerOpen
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'hover:bg-white/60 dark:hover:bg-white/12'
                }`}
              >
                <Power className="h-4 w-4" />
              </button>
            </div>

            {powerOpen && (
              <div className="absolute right-0 bottom-12 z-20 w-48 rounded-2xl border border-white/50 bg-white/94 p-1.5 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/95 animate-artdesk-pop">
                <button
                  type="button"
                  onClick={() => {
                    setStartMenuOpen(false);
                    setSessionMode('locked');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Lock screen
                </button>
                <button
                  type="button"
                  onClick={restartLauncher}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restart launcher
                </button>
                {firebaseUser ? (
                  <button
                    type="button"
                    onClick={async () => {
                      setStartMenuOpen(false);
                      await signOutAccount();
                      showToast('Signed out (local settings preserved)');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out NEXORA ID
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setStartMenuOpen(false);
                      setAuthModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-sky-600 hover:bg-sky-500/10 dark:text-sky-400"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign in NEXORA ID
                  </button>
                )}
                <div className="my-1 border-t border-slate-200 dark:border-white/10" />
                <button
                  type="button"
                  onClick={shutdownLauncher}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
                >
                  <Power className="h-3.5 w-3.5" />
                  Shut down
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Unified Dynamic Widgets Panel (Frame 01) */}
        <aside className="artdesk-scroll hidden w-[13.25rem] shrink-0 flex-col gap-2.5 overflow-y-auto border-l border-white/40 pl-3.5 md:flex lg:w-[14rem] lg:gap-3 lg:pl-4 dark:border-white/10">
          {/* Top 2 Gauge Widgets: RAM & Storage */}
          <div className="grid grid-cols-2 gap-2.5">
            <MiniRingWidget
              valuePct={heapPct}
              label="Memory"
              detail={ramLabel}
              icon={<MemoryStick className="h-4 w-4" />}
              strokeColor="#1677ff"
            />
            <MiniRingWidget
              valuePct={storageInfo.pct}
              label="Storage"
              detail={storageInfo.label}
              icon={<HardDrive className="h-4 w-4" />}
              strokeColor="#00b4d8"
            />
          </div>

          {/* Calendar Mini Card */}
          <button
            type="button"
            onClick={() => openApp('clock')}
            className="hd-glass-tile flex flex-1 flex-col rounded-[1.125rem] p-3 text-left transition-colors hover:bg-white/48 dark:hover:bg-white/12"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">{calendarData.monthLabel}</span>
              <span className="font-mono-tabular text-[0.6875rem] font-medium text-sky-600 dark:text-sky-400">
                {now.toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: !settings.use24HourClock,
                })}
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-7 gap-y-1 text-center text-[0.625rem] font-medium text-slate-400">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, idx) => (
                <span key={`${d}-${idx}`}>{d}</span>
              ))}
            </div>
            <div className="font-mono-tabular mt-1 grid grid-cols-7 gap-y-1 text-center text-[0.6875rem]">
              {calendarData.cells.slice(0, 35).map((day, idx) => (
                <span
                  key={idx}
                  className={`mx-auto flex h-5 w-5 items-center justify-center rounded-full ${
                    day === calendarData.today
                      ? 'bg-[#1677ff] font-semibold text-white'
                      : day
                      ? 'text-slate-700 dark:text-slate-200'
                      : ''
                  }`}
                >
                  {day ?? ''}
                </span>
              ))}
            </div>
          </button>
        </aside>
      </div>
      </div>
    </div>
  );
};
