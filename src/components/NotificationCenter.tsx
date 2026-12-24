import React, { useEffect, useRef } from 'react';
import {
  BatteryCharging,
  Bluetooth,
  ExternalLink,
  Moon,
  Plane,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';

export const NotificationCenter: React.FC = () => {
  const {
    now,
    online,
    settings,
    quickSettings,
    updateQuickSettings,
    toggleDarkMode,
    openAndroidPanel,
    notifications,
    dismissNotification,
    clearNotifications,
    markNotificationsRead,
    notificationCenterOpen,
    setNotificationCenterOpen,
    openApp,
    openSettingsTab,
  } = useLauncher();

  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (notificationCenterOpen) {
      markNotificationsRead();
    }
  }, [notificationCenterOpen, markNotificationsRead]);

  useEffect(() => {
    if (!notificationCenterOpen) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (!target.closest('footer') && !target.closest('#hd-dynamic-island')) {
          setNotificationCenterOpen(false);
        }
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [notificationCenterOpen, setNotificationCenterOpen]);

  if (!notificationCenterOpen) return null;

  const bottomOffset =
    settings.taskbarSize === 'compact' ? 'bottom-13' : settings.taskbarSize === 'large' ? 'bottom-17' : 'bottom-15';

  const dateFull = now.toLocaleDateString([], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeFull = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: !settings.use24HourClock,
  });

  return (
    <aside
      ref={panelRef}
      aria-label="Notification Center and Quick Settings"
      className={`artdesk-scroll fixed right-3 ${bottomOffset} z-[90] flex w-[min(23rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-5.5rem)] flex-col gap-3 overflow-y-auto animate-artdesk-slide-right`}
    >
      {/* Notifications Card */}
      <div
        className={`flex max-h-[18.125rem] shrink-0 flex-col rounded-[1.5rem] p-4 shadow-2xl ${
          settings.transparency
            ? 'hd-glass-panel hd-iridescent-rim'
            : 'border border-slate-200/80 bg-white/95 dark:border-white/15 dark:bg-[#080b1c]/94'
        } text-slate-900 dark:text-slate-100`}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Notifications</h2>
            <p className="font-mono-tabular text-[0.6875rem] text-slate-500 dark:text-slate-400">
              {timeFull} · {dateFull}
            </p>
          </div>
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={clearNotifications}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-sky-600 transition-colors hover:bg-sky-500/10 dark:text-sky-400 whitespace-nowrap shrink-0"
            >
              Clear all
            </button>
          )}
        </div>

        <div className="artdesk-scroll flex-1 space-y-2 overflow-y-auto pr-0.5">
          {notifications.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No new notifications
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className="group relative rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/8 dark:bg-white/5"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      openApp(n.appId);
                      setNotificationCenterOpen(false);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-semibold">{n.title}</div>
                    <p className="mt-0.5 text-[0.6875rem] leading-relaxed text-slate-600 dark:text-slate-300">
                      {n.body}
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => dismissNotification(n.id)}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-900/10 hover:text-slate-700 dark:hover:bg-white/12 dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Quick Settings Card */}
      <div
        className={`rounded-[1.5rem] p-4 shadow-2xl ${
          settings.transparency
            ? 'hd-glass-panel hd-iridescent-rim'
            : 'border border-slate-200/80 bg-white/95 dark:border-white/15 dark:bg-[#080b1c]/94'
        } text-slate-900 dark:text-slate-100`}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Quick Settings</h2>
          <button
            type="button"
            onClick={() => {
              setNotificationCenterOpen(false);
              openSettingsTab('display');
            }}
            className="text-[0.6875rem] font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            All settings
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => openAndroidPanel('wifi')}
            className={`flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition-colors ${
              online
                ? 'border-sky-500/40 bg-sky-600 text-white'
                : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/8 dark:text-slate-200'
            }`}
          >
            <div className="flex w-full items-center justify-between">
              <Wifi className="h-4 w-4" />
              <ExternalLink className="h-3 w-3 opacity-70" />
            </div>
            <span className="text-[0.6875rem] font-medium leading-tight">
              {online ? 'Online' : 'Offline'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => openAndroidPanel('bluetooth')}
            className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-2.5 text-left text-slate-700 transition-colors hover:bg-slate-200/80 dark:border-white/10 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14"
          >
            <div className="flex w-full items-center justify-between">
              <Bluetooth className="h-4 w-4" />
              <ExternalLink className="h-3 w-3 opacity-60" />
            </div>
            <span className="text-[0.6875rem] font-medium leading-tight">Bluetooth</span>
          </button>

          <button
            type="button"
            onClick={() => openAndroidPanel('airplane')}
            className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-2.5 text-left text-slate-700 transition-colors hover:bg-slate-200/80 dark:border-white/10 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14"
          >
            <div className="flex w-full items-center justify-between">
              <Plane className="h-4 w-4" />
              <ExternalLink className="h-3 w-3 opacity-60" />
            </div>
            <span className="text-[0.6875rem] font-medium leading-tight">Airplane</span>
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-colors ${
              settings.theme === 'dark'
                ? 'border-sky-500/40 bg-sky-600 text-white'
                : 'border-slate-200 bg-slate-100 text-slate-800 hover:bg-slate-200/80 dark:border-white/10 dark:bg-white/8 dark:text-slate-200'
            }`}
          >
            {settings.theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            <span className="text-[0.6875rem] font-medium leading-tight">
              {settings.theme === 'dark' ? 'Dark' : 'Light'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => updateQuickSettings({ dnd: !quickSettings.dnd })}
            className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-colors ${
              quickSettings.dnd
                ? 'border-indigo-500/40 bg-indigo-600 text-white'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:border-white/10 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14'
            }`}
          >
            <Moon className="h-4 w-4" />
            <span className="text-[0.6875rem] font-medium leading-tight">DND</span>
          </button>

          <button
            type="button"
            onClick={() => updateQuickSettings({ batterySaver: !quickSettings.batterySaver })}
            className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-colors ${
              quickSettings.batterySaver
                ? 'border-emerald-500/40 bg-emerald-600 text-white'
                : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:border-white/10 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14'
            }`}
          >
            <BatteryCharging className="h-4 w-4" />
            <span className="text-[0.6875rem] font-medium leading-tight">Saver</span>
          </button>
        </div>

        {/* Brightness & Volume Sliders */}
        <div className="mt-4 space-y-3">
          <div className="flex items-center gap-3">
            <Sun className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-300" />
            <input
              type="range"
              min={30}
              max={100}
              aria-label="Screen brightness"
              value={quickSettings.brightness}
              onChange={(e) => updateQuickSettings({ brightness: Number(e.target.value) })}
              className="hd-glass-slider flex-1 cursor-pointer"
            />
            <span className="font-mono-tabular w-9 text-right text-[0.6875rem] text-slate-500 dark:text-slate-400">
              {quickSettings.brightness}%
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Toggle mute"
              onClick={() => updateQuickSettings({ muted: !quickSettings.muted })}
              className="text-slate-500 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white"
            >
              {quickSettings.muted || quickSettings.volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              aria-label="Volume level"
              value={quickSettings.muted ? 0 : quickSettings.volume}
              onChange={(e) =>
                updateQuickSettings({ volume: Number(e.target.value), muted: false })
              }
              className="hd-glass-slider flex-1 cursor-pointer"
            />
            <span className="font-mono-tabular w-9 text-right text-[0.6875rem] text-slate-500 dark:text-slate-400">
              {quickSettings.muted ? '0%' : `${quickSettings.volume}%`}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};
