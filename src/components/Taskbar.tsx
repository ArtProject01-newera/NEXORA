import React, { useEffect, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  Bell,
  ChevronUp,
  Layers,
  LayoutGrid,
  Moon,
} from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import { OFFICIAL_WEB_APPS } from '../data/webApps';
import type { AppId, IconGlyph, OpenWindow } from '../types/artdesk';
import { AppIcon } from './AppIcon';

function matchWebAppMeta(url?: string): { icon: IconGlyph; accent: string; name: string } | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^m\./, 'www.');
    const found = OFFICIAL_WEB_APPS.find((wa) => {
      try {
        const waHost = new URL(wa.url).hostname.toLowerCase().replace(/^m\./, 'www.');
        return waHost === host || host.endsWith(`.${waHost.replace(/^www\./, '')}`);
      } catch {
        return false;
      }
    });
    return found ? { icon: found.icon, accent: found.accent, name: found.name } : null;
  } catch {
    return null;
  }
}

export const Taskbar: React.FC = () => {
  const {
    apps,
    windows,
    activeWindowId,
    pinnedTaskbarIds,
    activeExternalAndroidAppId,
    settings,
    updateSettings,
    quickSettings,
    updateQuickSettings,
    battery,
    systemStatus,
    now,
    notifications,
    startMenuOpen,
    setStartMenuOpen,
    setMiniControlOpen,
    windowManagerOpen,
    setWindowManagerOpen,
    notificationCenterOpen,
    setNotificationCenterOpen,
    dynamicIslandExpanded,
    setDynamicIslandExpanded,
    openApp,
    openSettingsTab,
    focusWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    toggleFullscreenWindow,
    closeWindow,
    closeAllWindows,
    minimizeAllWindows,
    showDesktop,
    togglePinTaskbar,
    openContextMenu,
  } = useLauncher();

  const [revealBar, setRevealBar] = useState(false);

  const hasFullscreenWindow = windows.some(
    (w) => !w.isClosing && !w.minimized && (w.fullscreen || w.snapMode === 'fullscreen')
  );
  const hasMaximizedWindow = windows.some(
    (w) => !w.isClosing && !w.minimized && (w.maximized || w.snapMode === 'maximized')
  );
  const autoHideActive =
    (hasFullscreenWindow || (Boolean(settings.hideTaskbarOnMaximize) && hasMaximizedWindow)) &&
    !startMenuOpen &&
    !notificationCenterOpen &&
    !windowManagerOpen;

  useEffect(() => {
    if (!hasMaximizedWindow && !hasFullscreenWindow) setRevealBar(false);
  }, [hasMaximizedWindow, hasFullscreenWindow]);

  const openWindows: OpenWindow[] = windows.filter((w) => !w.isClosing && w.state !== 'CLOSED');
  const openWebsiteWindows: OpenWindow[] = openWindows.filter((w) => Boolean(w.payload?.url));
  const groupedAppIds: AppId[] = Array.from(
    new Set(openWindows.filter((w) => !w.payload?.url).map((w) => w.appId))
  );

  // Deduplicated dock list for non-website apps + pinned Android apps + last launched active Android app
  const pinnedAndroidTaskbarIds = pinnedTaskbarIds.filter((id) => id.startsWith('apk:'));
  const dockAppIds: AppId[] = Array.from(
    new Set([
      ...groupedAppIds,
      ...pinnedAndroidTaskbarIds,
      ...(activeExternalAndroidAppId ? [activeExternalAndroidAppId] : []),
    ])
  );

  const openWindowCount = openWindows.length;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const heightClass =
    settings.taskbarSize === 'compact'
      ? 'h-9.5'
      : settings.taskbarSize === 'large'
      ? 'h-12'
      : 'h-10.5';
  const iconBtnSize =
    settings.taskbarSize === 'compact'
      ? 'h-7 w-7'
      : settings.taskbarSize === 'large'
      ? 'h-9 w-9'
      : 'h-8 w-8';

  const alignClass =
    settings.taskbarAlign === 'left'
      ? 'left-3'
      : 'left-1/2 -translate-x-1/2';

  const useGlass = settings.transparency;

  const timeText = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: settings.showSecondsInClock ? '2-digit' : undefined,
    hour12: !settings.use24HourClock,
  });
  const dateText = now.toLocaleDateString([], {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });

  const handleDockAppClick = (appId: AppId) => {
    const appWindows = openWindows.filter((w) => w.appId === appId && !w.payload?.url);
    if (appWindows.length === 0) {
      openApp(appId);
      return;
    }
    const current = appWindows.find((w) => w.id === activeWindowId && !w.minimized);
    if (current) {
      if (appWindows.length > 1) {
        const sorted = [...appWindows].sort((a, b) => a.zIndex - b.zIndex);
        focusWindow(sorted[0].id);
      } else {
        minimizeWindow(current.id);
      }
    } else {
      const target = [...appWindows].sort((a, b) => b.zIndex - a.zIndex)[0];
      focusWindow(target.id);
    }
  };

  const openTaskbarMenu = (x: number, y: number) => {
    openContextMenu(x, y, [
      { id: 'show-desktop', label: 'Show desktop', shortcut: 'Win+D', onSelect: showDesktop },
      {
        id: 'toggle-align',
        label: settings.taskbarAlign === 'center' ? 'Align capsule left' : 'Align capsule center',
        dividerBefore: true,
        onSelect: () =>
          updateSettings({ taskbarAlign: settings.taskbarAlign === 'center' ? 'left' : 'center' }),
      },
      {
        id: 'taskbar-settings',
        label: 'Taskbar settings',
        dividerBefore: true,
        onSelect: () => openSettingsTab('taskbar'),
      },
    ]);
  };

  return (
    <>
      {autoHideActive && !revealBar && (
        <button
          type="button"
          onClick={() => setRevealBar(true)}
          aria-label="Tampilkan Taskbar"
          title="Tampilkan Taskbar"
          className="fixed bottom-1 left-1/2 z-[81] flex h-5 -translate-x-1/2 items-center gap-1 rounded-full border border-white/50 bg-white/70 px-3 text-[0.625rem] font-medium text-slate-800 shadow-lg backdrop-blur-md transition-opacity hover:bg-white/90 dark:border-white/20 dark:bg-slate-900/75 dark:text-white"
        >
          <ChevronUp className="h-3 w-3" />
          <span>Taskbar</span>
        </button>
      )}

      {/* Sleek compact bottom capsule matching Frame 03 exactly: [ ⊞  ☾  🔔  🔋 28%  14:41 ] */}
      <footer
        aria-label="Taskbar capsule"
        onMouseLeave={() => {
          if (autoHideActive) setRevealBar(false);
        }}
        onContextMenu={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          e.preventDefault();
          openTaskbarMenu(e.clientX, e.clientY);
        }}
        className={`fixed bottom-3 z-[80] flex max-w-[calc(100vw-1rem)] ${heightClass} ${alignClass} items-center gap-1.5 rounded-full px-3 text-slate-900 transition-transform duration-200 dark:text-slate-100 ${
          autoHideActive && !revealBar
            ? 'pointer-events-none translate-y-24 opacity-0'
            : 'translate-y-0 opacity-100'
        } ${
          useGlass
            ? 'hd-glass-dock hd-iridescent-rim'
            : 'border border-slate-200 bg-white/95 shadow-lg dark:border-white/15 dark:bg-slate-900/94'
        }`}
      >
        {/* 1. Start / Apps Grid icon (⊞) */}
        <button
          type="button"
          onClick={() => {
            setNotificationCenterOpen(false);
            setWindowManagerOpen(false);
            setDynamicIslandExpanded(false);
            setMiniControlOpen(false);
            setStartMenuOpen((prev) => !prev);
          }}
          title="Start Menu (Win)"
          aria-label="Start Menu"
          aria-expanded={startMenuOpen}
          className={`flex ${iconBtnSize} shrink-0 items-center justify-center rounded-full transition-colors ${
            startMenuOpen
              ? 'bg-[#1677ff] text-white shadow-sm'
              : 'text-slate-800 hover:bg-white/55 dark:text-slate-100 dark:hover:bg-white/15'
          }`}
        >
          <LayoutGrid className="h-[1.0625rem] w-[1.0625rem]" />
        </button>

        {/* Running website windows, grouped apps & pinned Android favorite apps */}
        {(openWebsiteWindows.length > 0 || dockAppIds.length > 0) && (
          <>
            <span className="h-4 w-px shrink-0 bg-slate-900/12 dark:bg-white/18" aria-hidden="true" />
            <div className="no-scrollbar flex max-w-[46vw] items-center gap-0.5 overflow-x-auto">
              {openWebsiteWindows.map((win) => {
                const app = apps.find((a) => a.id === win.appId);
                if (!app) return null;
                const webMeta = matchWebAppMeta(win.payload?.url);
                const label = win.title || webMeta?.name || app.name;
                const isActive = win.id === activeWindowId && !win.minimized;
                const isFull = Boolean(win.fullscreen || win.snapMode === 'fullscreen');
                const isMax = Boolean(win.maximized || win.snapMode === 'maximized');

                return (
                  <button
                    key={win.id}
                    type="button"
                    title={win.minimized ? `${label} (Minimized)` : isFull ? `${label} (Fullscreen)` : label}
                    aria-label={label}
                    onClick={() => {
                      if (isActive) {
                        minimizeWindow(win.id);
                      } else {
                        focusWindow(win.id);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      openContextMenu(e.clientX, e.clientY, [
                        {
                          id: 'focus',
                          label: isActive ? 'Minimize' : 'Restore / Focus',
                          onSelect: () => (isActive ? minimizeWindow(win.id) : focusWindow(win.id)),
                        },
                        {
                          id: 'maximize',
                          label: isMax && !isFull ? 'Restore size' : 'Maximize',
                          onSelect: () => toggleMaximizeWindow(win.id),
                        },
                        {
                          id: 'fullscreen',
                          label: isFull ? 'Keluar Fullscreen' : 'Fullscreen',
                          onSelect: () => toggleFullscreenWindow(win.id),
                        },
                        {
                          id: 'new-win',
                          label: 'Open new window',
                          onSelect: () =>
                            openApp(
                              win.appId,
                              { url: win.payload?.url, title: label },
                              { forceNew: true }
                            ),
                        },
                        {
                          id: 'close',
                          label: 'Close window',
                          danger: true,
                          dividerBefore: true,
                          onSelect: () => closeWindow(win.id),
                        },
                        {
                          id: 'close-all',
                          label: 'Close all windows',
                          danger: true,
                          onSelect: closeAllWindows,
                        },
                      ]);
                    }}
                    className={`relative flex ${iconBtnSize} shrink-0 items-center justify-center rounded-full transition-colors ${
                      isActive
                        ? 'bg-white/65 dark:bg-white/18'
                        : 'hover:bg-white/45 dark:hover:bg-white/12'
                    }`}
                  >
                    <AppIcon
                      glyph={webMeta?.icon || app.icon}
                      accent={webMeta?.accent || app.accent}
                      iconDataUrl={webMeta ? undefined : app.iconDataUrl}
                      alt={label}
                      size="xs"
                      className="!h-5 !w-5 !rounded-[0.4375rem]"
                    />
                    <span
                      aria-hidden="true"
                      className={`absolute bottom-0.5 h-[0.14rem] rounded-full transition-all ${
                        isActive ? 'w-3 bg-[#1677ff]' : 'w-1 bg-slate-500/70 dark:bg-white/55'
                      }`}
                    />
                  </button>
                );
              })}

              {dockAppIds.map((appId) => {
                const app = apps.find((a) => a.id === appId);
                if (!app) return null;
                const appWindows = openWindows.filter((w) => w.appId === appId && !w.payload?.url);
                const isRunningInternal = appWindows.length > 0;
                const isActive =
                  appWindows.some((w) => w.id === activeWindowId && !w.minimized) ||
                  activeExternalAndroidAppId === appId;
                const isPinned = pinnedTaskbarIds.includes(appId);

                return (
                  <button
                    key={appId}
                    type="button"
                    title={isRunningInternal ? `${app.name} (${appWindows.length})` : app.name}
                    aria-label={app.name}
                    onClick={() => handleDockAppClick(appId)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      openContextMenu(e.clientX, e.clientY, [
                        { id: 'open', label: `Open ${app.name}`, onSelect: () => openApp(app.id) },
                        ...(!app.isExternalAndroid
                          ? [
                              {
                                id: 'new-win',
                                label: 'Open new window',
                                onSelect: () => openApp(app.id, undefined, { forceNew: true }),
                              },
                            ]
                          : [
                              {
                                id: 'android-details',
                                label: 'Launch options & details',
                                onSelect: () => openApp(app.id, { showAndroidDetails: true }),
                              },
                            ]),
                        {
                          id: 'pin',
                          label: isPinned ? 'Unpin from taskbar' : 'Pin to taskbar',
                          dividerBefore: true,
                          onSelect: () => togglePinTaskbar(app.id),
                        },
                        ...(isRunningInternal
                          ? [
                              {
                                id: 'min-all',
                                label: 'Minimize all windows',
                                dividerBefore: true,
                                onSelect: minimizeAllWindows,
                              },
                              {
                                id: 'close',
                                label: 'Close window',
                                danger: true,
                                onSelect: () => appWindows.forEach((w) => closeWindow(w.id)),
                              },
                              {
                                id: 'close-all',
                                label: 'Close all windows',
                                danger: true,
                                onSelect: closeAllWindows,
                              },
                            ]
                          : []),
                      ]);
                    }}
                    className={`relative flex ${iconBtnSize} shrink-0 items-center justify-center rounded-full transition-colors ${
                      isActive
                        ? 'bg-white/65 dark:bg-white/18'
                        : 'hover:bg-white/45 dark:hover:bg-white/12'
                    }`}
                  >
                    <AppIcon
                      glyph={app.icon}
                      accent={app.accent}
                      iconDataUrl={app.iconDataUrl}
                      alt={app.name}
                      size="xs"
                      className="!h-5 !w-5 !rounded-[0.4375rem]"
                    />
                    {(isRunningInternal || isActive) && (
                      <span
                        aria-hidden="true"
                        className={`absolute bottom-0.5 h-[0.14rem] rounded-full transition-all ${
                          isActive ? 'w-3 bg-[#1677ff]' : 'w-1 bg-slate-500/70 dark:bg-white/55'
                        }`}
                      />
                    )}
                  </button>
                );
              })}

              {openWindowCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStartMenuOpen(false);
                    setNotificationCenterOpen(false);
                    setDynamicIslandExpanded(false);
                    setMiniControlOpen(false);
                    setWindowManagerOpen((prev) => !prev);
                  }}
                  title="Window Manager (Alt+Tab)"
                  aria-label="Open Window Manager"
                  className={`relative flex ${iconBtnSize} shrink-0 items-center justify-center rounded-full transition-colors ${
                    windowManagerOpen
                      ? 'bg-[#1677ff] text-white'
                      : 'text-slate-700 hover:bg-white/50 dark:text-slate-200 dark:hover:bg-white/15'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span className="font-mono-tabular absolute right-0.5 bottom-0.5 rounded-full bg-[#1677ff] px-1 text-[0.5rem] font-bold leading-tight text-white">
                    {openWindowCount}
                  </span>
                </button>
              )}
            </div>
            <span className="h-4 w-px shrink-0 bg-slate-900/12 dark:bg-white/18" aria-hidden="true" />
          </>
        )}

        {/* 2. DND / Moon toggle (☾) */}
        <button
          type="button"
          title={quickSettings.dnd ? 'Do Not Disturb aktif' : 'Aktifkan Do Not Disturb'}
          aria-label="Toggle Do Not Disturb"
          aria-pressed={quickSettings.dnd}
          onClick={() => updateQuickSettings({ dnd: !quickSettings.dnd })}
          className={`flex ${iconBtnSize} shrink-0 items-center justify-center rounded-full transition-colors ${
            quickSettings.dnd
              ? 'bg-indigo-500 text-white shadow-sm'
              : 'text-slate-800 hover:bg-white/55 dark:text-slate-100 dark:hover:bg-white/15'
          }`}
        >
          <Moon className="h-[1rem] w-[1rem]" />
        </button>

        {/* 3. Notifications Bell (🔔) */}
        <button
          type="button"
          title={`Notifikasi (${unreadCount} belum dibaca)`}
          aria-label="Notifikasi"
          aria-expanded={notificationCenterOpen}
          onClick={() => {
            setStartMenuOpen(false);
            setDynamicIslandExpanded(false);
            setMiniControlOpen(false);
            setWindowManagerOpen(false);
            setNotificationCenterOpen((prev) => !prev);
          }}
          className={`relative flex ${iconBtnSize} shrink-0 items-center justify-center rounded-full transition-colors ${
            notificationCenterOpen
              ? 'bg-[#1677ff] text-white shadow-sm'
              : 'text-slate-800 hover:bg-white/55 dark:text-slate-100 dark:hover:bg-white/15'
          }`}
        >
          <Bell className="h-[1rem] w-[1rem]" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#1677ff] ring-2 ring-white/90" />
          )}
        </button>

        {/* 4. Battery icon + percentage (opens Control Center) */}
        <button
          type="button"
          title={
            battery.supported
              ? `Baterai ${battery.level}%${battery.charging ? ' (Mengisi daya)' : ''}${
                  systemStatus.batterySaver ? ' · Hemat Daya' : ''
                }`
              : 'Control Center (baterai tidak terbaca di browser)'
          }
          aria-label={battery.supported ? `Baterai ${battery.level}%` : 'Control Center'}
          onClick={() => {
            setStartMenuOpen(false);
            setNotificationCenterOpen(false);
            setMiniControlOpen(false);
            setWindowManagerOpen(false);
            setDynamicIslandExpanded(!dynamicIslandExpanded);
          }}
          className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
            dynamicIslandExpanded
              ? 'bg-white/65 text-[#1677ff] dark:bg-white/16 dark:text-sky-300'
              : 'text-slate-800 hover:bg-white/55 dark:text-slate-100 dark:hover:bg-white/15'
          }`}
        >
          {battery.charging ? (
            <BatteryCharging className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Battery className={`h-4 w-4 ${battery.supported && battery.level < 20 ? 'text-rose-500' : ''}`} />
          )}
          <span>{battery.supported ? `${battery.level}%` : '--'}</span>
        </button>

        {/* 5. Time (14:41) */}
        <button
          type="button"
          title={dateText}
          aria-label={`Jam ${timeText}, ${dateText}`}
          onClick={() => {
            setStartMenuOpen(false);
            setDynamicIslandExpanded(false);
            setMiniControlOpen(false);
            setWindowManagerOpen(false);
            setNotificationCenterOpen((prev) => !prev);
          }}
          className="flex h-8 shrink-0 items-center rounded-full px-2 text-xs font-semibold tabular-nums text-slate-900 transition-colors hover:bg-white/55 dark:text-slate-100 dark:hover:bg-white/15 whitespace-nowrap"
        >
          {timeText}
        </button>
      </footer>
    </>
  );
};
