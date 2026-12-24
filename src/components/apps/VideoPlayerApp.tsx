import React, { useMemo, useRef, useState } from 'react';
import { Film, FolderOpen, Upload } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { formatBytes } from '../../lib/androidBridge';

export const VideoPlayerApp: React.FC = () => {
  const { files, setFiles, openApp, showToast } = useLauncher();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const videos = useMemo(
    () => files.filter((f) => !f.trashed && f.type === 'video' && f.mediaUrl),
    [files]
  );

  const activeVideo = videos.find((v) => v.id === selectedId) || videos[0] || null;

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    if (!picked.length) return;
    let firstNewId: string | null = null;
    const additions = picked.map((file, idx) => {
      const id = `vid-${Date.now()}-${idx}`;
      if (idx === 0) firstNewId = id;
      return {
        id,
        name: file.name,
        parentId: 'videos',
        type: 'video' as const,
        size: file.size,
        updatedAt: Date.now(),
        mediaUrl: URL.createObjectURL(file),
      };
    });
    setFiles((prev) => [...additions, ...prev]);
    if (firstNewId) setSelectedId(firstNewId);
    showToast(`${picked.length} video ditambahkan`);
    e.target.value = '';
  };

  const applyRate = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-white/20 sm:flex-row dark:bg-[#080b1c]/20">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/25 px-4 py-2.5 dark:border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="h-4 w-4 shrink-0 text-[#1677ff] dark:text-sky-300" />
            <span className="truncate text-xs font-semibold">
              {activeVideo ? activeVideo.name : 'Video Player'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Kecepatan putar"
              value={playbackRate}
              onChange={(e) => applyRate(Number(e.target.value))}
              className="rounded-lg border border-white/30 bg-white/35 px-2 py-1 text-[0.6875rem] font-medium outline-none dark:border-white/15 dark:bg-white/10"
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                <option key={r} value={r} className="text-slate-900">
                  {r}x
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
            >
              <Upload className="h-3.5 w-3.5" />
              Buka Video
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              multiple
              className="hidden"
              onChange={handleImport}
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center bg-black/80 p-3">
          {activeVideo?.mediaUrl ? (
            <video
              ref={videoRef}
              key={activeVideo.id}
              src={activeVideo.mediaUrl}
              controls
              playsInline
              onLoadedMetadata={() => {
                if (videoRef.current) videoRef.current.playbackRate = playbackRate;
              }}
              className="max-h-full max-w-full rounded-xl shadow-2xl"
            />
          ) : (
            <div className="max-w-sm text-center text-white/90">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                <Film className="h-7 w-7 text-violet-300" />
              </div>
              <h3 className="mt-3 text-sm font-semibold">Belum ada video siap putar</h3>
              <p className="mt-1 text-xs text-white/65">
                Pilih file MP4/WebM dari perangkat Anda atau buka folder Videos di File Manager.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500"
                >
                  Pilih file video
                </button>
                <button
                  type="button"
                  onClick={() => openApp('explorer', { folderId: 'videos' })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  File Manager
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Playlist Sidebar */}
      <aside className="artdesk-scroll flex max-h-40 w-full shrink-0 flex-col overflow-y-auto border-t border-white/25 bg-white/20 p-3 sm:max-h-none sm:w-56 sm:border-t-0 sm:border-l dark:border-white/12 dark:bg-[#080b1c]/28">
        <div className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Daftar Video ({videos.length})
        </div>
        {videos.length === 0 ? (
          <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
            Video yang diimpor selama sesi ini akan muncul di sini.
          </p>
        ) : (
          <div className="space-y-1">
            {videos.map((v) => {
              const isActive = activeVideo?.id === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedId(v.id)}
                  className={`block w-full rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                    isActive
                      ? 'bg-sky-500/20 font-semibold text-sky-900 dark:text-sky-200'
                      : 'hover:bg-white/30 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="truncate">{v.name}</div>
                  <div className="font-mono-tabular mt-0.5 text-[0.625rem] text-slate-500 dark:text-slate-400">
                    {formatBytes(v.size)}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </aside>
    </div>
  );
};
