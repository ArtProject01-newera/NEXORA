import React from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { formatBytes } from '../../lib/androidBridge';

export const RecycleBinApp: React.FC = () => {
  const { files, setFiles, showToast } = useLauncher();
  const trashed = files.filter((f) => f.trashed);

  const restore = (id: string) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === id ? { ...f, trashed: false, parentId: f.originalParentId || 'internal' } : f
      )
    );
    showToast('File restored');
  };

  const removeForever = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    showToast('Deleted permanently');
  };

  const emptyBin = () => {
    setFiles((prev) => prev.filter((f) => !f.trashed));
    showToast('Recycle Bin emptied');
  };

  return (
    <div className="flex h-full flex-col bg-white/20 p-5 dark:bg-[#080b1c]/20">
      <div className="flex items-center justify-between border-b border-white/25 pb-3 dark:border-white/10">
        <div>
          <h2 className="text-sm font-semibold">Recycle Bin</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {trashed.length} deleted item{trashed.length === 1 ? '' : 's'}
          </p>
        </div>
        {trashed.length > 0 && (
          <button
            type="button"
            onClick={emptyBin}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500"
          >
            Empty Recycle Bin
          </button>
        )}
      </div>

      <div className="artdesk-scroll flex-1 overflow-y-auto pt-3">
        {trashed.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Trash2 className="h-9 w-9 text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-medium text-slate-500">Recycle Bin is empty</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/8">
            {trashed.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-medium">{f.name}</div>
                  <div className="font-mono-tabular text-[0.6875rem] text-slate-400">
                    {f.originalParentId || 'internal'} · {formatBytes(f.size)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => restore(f.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 font-medium hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => removeForever(f.id)}
                    className="rounded-lg px-2.5 py-1.5 font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
