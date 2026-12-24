import React, { useEffect, useState } from 'react';
import { ICON_ACCENT_OPTIONS, ICON_GLYPH_OPTIONS } from '../data/defaults';
import { useLauncher } from '../context/LauncherContext';
import type { IconGlyph } from '../types/artdesk';
import { AppIcon } from './AppIcon';

export const ShortcutDialogs: React.FC = () => {
  const {
    shortcuts,
    renameDialogShortcutId,
    setRenameDialogShortcutId,
    renameShortcut,
    iconPickerShortcutId,
    setIconPickerShortcutId,
    customizeShortcutIcon,
  } = useLauncher();

  const renameTarget = shortcuts.find((s) => s.id === renameDialogShortcutId);
  const iconTarget = shortcuts.find((s) => s.id === iconPickerShortcutId);

  const [label, setLabel] = useState('');
  const [glyph, setGlyph] = useState<IconGlyph>('folder');
  const [accent, setAccent] = useState(ICON_ACCENT_OPTIONS[0].value);

  useEffect(() => {
    if (renameTarget) setLabel(renameTarget.label);
  }, [renameTarget]);

  useEffect(() => {
    if (iconTarget) {
      setGlyph(iconTarget.icon);
      setAccent(iconTarget.accent);
    }
  }, [iconTarget]);

  return (
    <>
      {renameTarget && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              renameShortcut(renameTarget.id, label);
              setRenameDialogShortcutId(null);
            }}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-white/12 dark:bg-slate-900 dark:text-slate-100 animate-artdesk-pop"
          >
            <h2 className="text-sm font-semibold">Rename shortcut</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Updates the desktop label without modifying the installed app.
            </p>
            <input
              type="text"
              autoFocus
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-4 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-950/60"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameDialogShortcutId(null)}
                className="rounded-lg px-3.5 py-2 text-xs font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {iconTarget && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-white/12 dark:bg-slate-900 dark:text-slate-100 animate-artdesk-pop">
            <div className="flex items-center gap-3">
              <AppIcon glyph={glyph} accent={accent} size="lg" />
              <div>
                <h2 className="text-sm font-semibold">Customize shortcut icon</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{iconTarget.label}</p>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                Color tone
              </div>
              <div className="flex flex-wrap gap-2">
                {ICON_ACCENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-label={opt.label}
                    onClick={() => setAccent(opt.value)}
                    className={`h-7 w-7 rounded-full ${opt.swatch} transition-transform ${
                      accent === opt.value ? 'scale-110 ring-2 ring-sky-400 ring-offset-2 dark:ring-offset-slate-900' : ''
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                Icon symbol
              </div>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
                {ICON_GLYPH_OPTIONS.map((opt) => (
                  <button
                    key={opt.glyph}
                    type="button"
                    onClick={() => setGlyph(opt.glyph)}
                    className={`flex flex-col items-center gap-1 rounded-xl p-2 transition-colors ${
                      glyph === opt.glyph
                        ? 'bg-sky-500/15 ring-1 ring-sky-500'
                        : 'hover:bg-slate-900/5 dark:hover:bg-white/8'
                    }`}
                  >
                    <AppIcon glyph={opt.glyph} accent={accent} size="sm" />
                    <span className="w-full truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
                      {opt.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIconPickerShortcutId(null)}
                className="rounded-lg px-3.5 py-2 text-xs font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  customizeShortcutIcon(iconTarget.id, glyph, accent);
                  setIconPickerShortcutId(null);
                }}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500"
              >
                Apply icon
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
