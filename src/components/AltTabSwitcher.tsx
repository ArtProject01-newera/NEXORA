import React from 'react';
import { useLauncher } from '../context/LauncherContext';
import { AppIcon } from './AppIcon';

export const AltTabSwitcher: React.FC = () => {
  const { altTabOpen, altTabIndex, windows, activeWindowId, apps, focusWindow, cancelAltTab } = useLauncher();

  const ordered = [...windows].filter((w) => !w.isClosing).sort((a, b) => b.zIndex - a.zIndex);
  if (!altTabOpen || ordered.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/35 backdrop-blur-[2px]"
      onClick={cancelAltTab}
    >
      <div
        role="dialog"
        aria-label="Switch open window"
        className="flex max-w-[92vw] flex-col gap-3 rounded-2xl border border-white/15 bg-slate-950/90 p-5 shadow-2xl backdrop-blur-xl animate-artdesk-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-stretch justify-center gap-3">
          {ordered.map((win, idx) => {
            const app = apps.find((a) => a.id === win.appId);
            if (!app) return null;
            const selected = idx === altTabIndex;
            const isCurrent = win.id === activeWindowId && !win.minimized;
            const stateText = win.minimized
              ? 'Minimized'
              : win.maximized
              ? 'Maximized'
              : win.snapMode !== 'none'
              ? `Snapped ${win.snapMode}`
              : isCurrent
              ? 'Active'
              : 'Open';

            return (
              <button
                key={win.id}
                type="button"
                onClick={() => {
                  focusWindow(win.id);
                  cancelAltTab();
                }}
                className={`flex w-36 flex-col items-center gap-2 rounded-xl border p-3 text-center transition-colors ${
                  selected
                    ? 'border-sky-400 bg-sky-600/30 text-white'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/12'
                }`}
              >
                <div className="flex h-16 w-full items-center justify-center rounded-lg bg-white/8">
                  <AppIcon glyph={app.icon} accent={app.accent} iconDataUrl={app.iconDataUrl} alt={app.name} size="lg" />
                </div>
                <span className="w-full truncate text-xs font-semibold">{win.title}</span>
                <span className="text-[0.625rem] text-slate-300">{stateText}</span>
              </button>
            );
          })}
        </div>
        <div className="text-center text-[0.6875rem] text-slate-400">
          Arrow keys or Tab to select · Enter to switch · Esc to cancel
        </div>
      </div>
    </div>
  );
};
