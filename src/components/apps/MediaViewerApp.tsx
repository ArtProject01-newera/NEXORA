import React from 'react';
import { useLauncher } from '../../context/LauncherContext';
import { formatBytes } from '../../lib/androidBridge';

export const MediaViewerApp: React.FC<{ fileId?: string }> = ({ fileId }) => {
  const { files, setFiles } = useLauncher();
  const file = files.find((f) => f.id === fileId);

  if (!file) {
    return (
      <div className="flex h-full items-center justify-center bg-white/20 p-6 text-sm text-slate-600 dark:bg-[#080b1c]/20 dark:text-slate-300">
        Select a file in File Explorer to preview it here.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-white/20 dark:bg-[#080b1c]/20">
      <div className="flex items-center justify-between border-b border-white/25 px-4 py-2 text-xs dark:border-white/12">
        <span className="truncate font-semibold">{file.name}</span>
        <span className="font-mono-tabular shrink-0 text-slate-500 dark:text-slate-300/80">
          {file.type} · {formatBytes(file.size)}
        </span>
      </div>

      <div className="artdesk-scroll flex flex-1 items-center justify-center overflow-auto bg-white/15 p-4 dark:bg-[#080b1c]/25">
        {file.type === 'image' && file.mediaUrl ? (
          <img
            src={file.mediaUrl}
            alt={file.name}
            referrerPolicy="no-referrer"
            className="max-h-full max-w-full rounded-lg object-contain shadow"
          />
        ) : file.type === 'video' && file.mediaUrl ? (
          <video src={file.mediaUrl} controls className="max-h-full max-w-full rounded-lg shadow" />
        ) : file.type === 'audio' && file.mediaUrl ? (
          <audio src={file.mediaUrl} controls className="w-full max-w-md" />
        ) : file.type === 'document' ? (
          <textarea
            value={file.content || ''}
            onChange={(e) => {
              const content = e.target.value;
              setFiles((prev) =>
                prev.map((item) =>
                  item.id === file.id ? { ...item, content, updatedAt: Date.now() } : item
                )
              );
            }}
            className="h-full w-full resize-none rounded-xl border border-slate-200 bg-white p-4 text-sm leading-relaxed outline-none dark:border-white/10 dark:bg-slate-900"
          />
        ) : (
          <div className="max-w-sm text-center text-xs text-slate-500 dark:text-slate-400">
            Preview is not available for this local sample file. Import a real image, video, audio, or text file inside File Explorer to inspect it live.
          </div>
        )}
      </div>
    </div>
  );
};
