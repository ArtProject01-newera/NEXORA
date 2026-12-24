import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getDesktopWorkspaceRect, useLauncher } from '../context/LauncherContext';

export const ContextMenu: React.FC = () => {
  const { contextMenu, closeContextMenu, settings } = useLauncher();
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!contextMenu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const ws = getDesktopWorkspaceRect(settings.taskbarSize, settings.showDynamicIsland, settings.uiScale);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.min(contextMenu.x, vw - rect.width - 10);
    const top = Math.min(contextMenu.y, vh - rect.height - ws.taskbarHeight - 4);
    setPos({ left: Math.max(8, left), top: Math.max(ws.top, top) });
  }, [contextMenu, settings.taskbarSize, settings.showDynamicIsland, settings.uiScale]);

  useEffect(() => {
    if (!contextMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeContextMenu();
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [contextMenu, closeContextMenu]);

  if (!contextMenu) return null;

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      className={`fixed z-[120] min-w-[13.5rem] max-w-[16.75rem] rounded-[1.25rem] p-1.5 shadow-2xl ${
        settings.transparency
          ? 'hd-glass-panel hd-iridescent-rim'
          : 'border border-slate-200/90 bg-white/95 dark:border-white/12 dark:bg-[#080b1c]/94'
      } text-slate-800 dark:text-slate-100 animate-artdesk-pop`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {contextMenu.entries.map((entry) => (
        <React.Fragment key={entry.id}>
          {entry.dividerBefore && (
            <div className="my-1 border-t border-slate-200/80 dark:border-white/10" />
          )}
          <button
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            onClick={() => {
              if (entry.disabled) return;
              closeContextMenu();
              entry.onSelect();
            }}
            className={`flex w-full items-center justify-between gap-4 rounded-lg px-2.5 py-2 text-left text-[0.8125rem] transition-colors ${
              entry.disabled
                ? 'cursor-not-allowed opacity-40'
                : entry.danger
                ? 'text-red-600 hover:bg-red-500/10 dark:text-red-400'
                : 'hover:bg-slate-900/5 dark:hover:bg-white/10'
            }`}
          >
            <span className="truncate font-medium">{entry.label}</span>
            {entry.shortcut && (
              <span className="font-mono-tabular shrink-0 text-[0.6875rem] text-slate-400 dark:text-slate-400">
                {entry.shortcut}
              </span>
            )}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
};
