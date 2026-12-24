import React, { useEffect, useRef } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Expand,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  RotateCcw,
  Shrink,
  Trash2,
  X,
} from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import { AppIcon } from './AppIcon';

export const WindowManagerPanel: React.FC = () => {
  const {
    apps,
    windows,
    activeWindowId,
    windowManagerOpen,
    setWindowManagerOpen,
    focusWindow,
    sendWindowToBack,
    minimizeWindow,
    toggleMaximizeWindow,
    toggleFullscreenWindow,
    closeWindow,
    minimizeAllWindows,
    restoreAllWindows,
    closeAllWindows,
    settings,
    deviceMemory,
    maxWindowsLimit,
  } = useLauncher();

  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!windowManagerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (!target.closest('footer')) {
          setWindowManagerOpen(false);
        }
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [windowManagerOpen, setWindowManagerOpen]);

  if (!windowManagerOpen) return null;

  const liveWindows = [...windows]
    .filter((w) => !w.isClosing)
    .sort((a, b) => b.zIndex - a.zIndex);

  const bottomOffset =
    settings.taskbarSize === 'compact' ? 'bottom-13' : settings.taskbarSize === 'large' ? 'bottom-17' : 'bottom-15';

  return (
    <aside
      ref={panelRef}
      aria-label="Window Manager"
      className={`fixed left-1/2 -translate-x-1/2 ${bottomOffset} z-[92] flex w-[min(27.5rem,calc(100vw-1.25rem))] max-h-[min(32.5rem,calc(100dvh-5.5rem))] flex-col overflow-hidden rounded-[1.5rem] shadow-2xl ${
        settings.transparency
          ? 'hd-glass-panel hd-iridescent-rim'
          : 'border border-slate-200/90 bg-white/95 dark:border-white/15 dark:bg-[#080b1c]/94'
      } text-slate-900 dark:text-slate-100 animate-artdesk-slide-up`}
    >
      <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-white/10">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-500" />
          <h2 className="text-sm font-semibold">Window Manager</h2>
        </div>
        <span className="font-mono-tabular text-[0.6875rem] text-slate-500 dark:text-slate-400">
          {liveWindows.length}/{maxWindowsLimit} · {deviceMemory.ramGb} GB
        </span>
      </div>

      {/* Bulk actions */}
      {liveWindows.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5 border-b border-slate-200/70 px-3 py-2 dark:border-white/8">
          <button
            type="button"
            onClick={minimizeAllWindows}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1.5 text-[0.6875rem] font-medium hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14 whitespace-nowrap"
          >
            <Minus className="h-3.5 w-3.5" />
            Minimize all
          </button>
          <button
            type="button"
            onClick={restoreAllWindows}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1.5 text-[0.6875rem] font-medium hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restore all
          </button>
          <button
            type="button"
            onClick={closeAllWindows}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-red-500/10 px-2 py-1.5 text-[0.6875rem] font-medium text-red-600 hover:bg-red-500/18 dark:text-red-400 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Close all
          </button>
        </div>
      )}

      {/* Open windows list */}
      <div className="artdesk-scroll flex-1 space-y-1.5 overflow-y-auto p-3">
        {liveWindows.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              No windows open
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Open apps from Desktop, Start Menu, or Taskbar.
            </p>
          </div>
        ) : (
          liveWindows.map((win) => {
            const app = apps.find((a) => a.id === win.appId);
            if (!app) return null;
            const isActive = win.id === activeWindowId && !win.minimized;
            const isFull = Boolean(win.fullscreen || win.snapMode === 'fullscreen');
            const stateLabel = win.minimized
              ? 'Minimized'
              : isFull
              ? 'Fullscreen'
              : win.maximized
              ? 'Maximized'
              : win.snapMode !== 'none'
              ? `Snapped ${win.snapMode}`
              : isActive
              ? 'Active'
              : 'Open';

            return (
              <div
                key={win.id}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition-colors ${
                  isActive
                    ? 'border-sky-500/40 bg-sky-500/10'
                    : 'border-slate-200/70 bg-slate-50/70 dark:border-white/8 dark:bg-white/5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => focusWindow(win.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <AppIcon glyph={app.icon} accent={app.accent} iconDataUrl={app.iconDataUrl} alt={app.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold">{win.title}</div>
                    <div className="truncate text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      {stateLabel} · {win.windowKind === 'internal' ? 'Internal' : 'Android Native'}
                    </div>
                    <div className="font-mono-tabular truncate text-[0.625rem] text-slate-400">
                      {Math.round(win.x)},{Math.round(win.y)} · {Math.round(win.width)}×{Math.round(win.height)} · z{win.zIndex}
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    title="Bring to front"
                    aria-label={`Bring ${win.title} to front`}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      focusWindow(win.id);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-900/10 dark:text-slate-300 dark:hover:bg-white/12"
                  >
                    <ArrowUpToLine className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Send to back"
                    aria-label={`Send ${win.title} to back`}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      sendWindowToBack(win.id);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-900/10 dark:text-slate-300 dark:hover:bg-white/12"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={win.maximized && !isFull ? 'Restore' : 'Maximize'}
                    aria-label={`${win.maximized && !isFull ? 'Restore' : 'Maximize'} ${win.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      toggleMaximizeWindow(win.id);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-900/10 dark:text-slate-300 dark:hover:bg-white/12"
                  >
                    {win.maximized && !isFull ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    title={isFull ? 'Keluar Fullscreen' : 'Fullscreen'}
                    aria-label={`${isFull ? 'Exit Fullscreen' : 'Fullscreen'} ${win.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      toggleFullscreenWindow(win.id);
                    }}
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                      isFull
                        ? 'bg-[#1677ff]/15 text-[#1677ff] dark:bg-sky-400/20 dark:text-sky-300'
                        : 'text-slate-500 hover:bg-slate-900/10 dark:text-slate-300 dark:hover:bg-white/12'
                    }`}
                  >
                    {isFull ? (
                      <Shrink className="h-3.5 w-3.5" />
                    ) : (
                      <Expand className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    title="Minimize"
                    aria-label={`Minimize ${win.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      minimizeWindow(win.id);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-900/10 dark:text-slate-300 dark:hover:bg-white/12"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Close"
                    aria-label={`Close ${win.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      closeWindow(win.id);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-red-500 hover:text-white dark:text-slate-300"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
