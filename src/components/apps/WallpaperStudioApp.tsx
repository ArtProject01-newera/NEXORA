import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Film,
  Loader2,
  Lock,
  Monitor,
  RotateCcw,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { BUILTIN_WALLPAPERS } from '../../data/defaults';
import {
  deleteVideoWallpaperBlob,
  formatVideoDuration,
  formatVideoSize,
  getDeviceRamGbHint,
  getVideoWallpaperObjectUrl,
  listStoredVideoWallpapers,
  recommendVideoResolution,
  saveVideoWallpaperBlob,
  syncNativeVideoWallpaperConfig,
  validateMp4VideoFile,
  type StoredVideoWallpaperMeta,
} from '../../lib/videoWallpaper';
import type { VideoWallpaperResolution, WallpaperFit, WallpaperItem } from '../../types/artdesk';

export const WallpaperStudioApp: React.FC = () => {
  const {
    wallpapers,
    activeWallpaper,
    settings,
    updateWallpaperConfig,
    addCustomWallpaper,
    removeCustomWallpaper,
    showToast,
  } = useLauncher();

  const [previewId, setPreviewId] = useState(activeWallpaper.id);
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(
    settings.wallpaper.desktopVideoId || settings.wallpaper.lockScreenVideoId || null
  );
  const [storedVideos, setStoredVideos] = useState<StoredVideoWallpaperMeta[]>([]);
  const [videoUrls, setVideoUrls] = useState<Record<string, string>>({});
  const [videoBusy, setVideoBusy] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [validationWarning, setValidationWarning] = useState<string | null>(null);
  const [previewMuted, setPreviewMuted] = useState<boolean>(
    settings.wallpaper.lockScreenMuted !== false
  );
  const [previewVolume, setPreviewVolume] = useState<number>(
    settings.wallpaper.lockScreenVolume ?? 0
  );

  const [fit, setFit] = useState<WallpaperFit>(settings.wallpaper.fit);
  const [focalX, setFocalX] = useState(settings.wallpaper.focalX);
  const [focalY, setFocalY] = useState(settings.wallpaper.focalY);
  const [dimAmount, setDimAmount] = useState(settings.wallpaper.dimAmount);
  const [lowRamVideoMode, setLowRamVideoMode] = useState<boolean>(
    Boolean(settings.wallpaper.lowRamVideoMode)
  );
  const [maxRes, setMaxRes] = useState<VideoWallpaperResolution>(
    settings.wallpaper.videoMaxResolution || 'auto'
  );

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);

  const ramHintGb = useMemo(() => getDeviceRamGbHint(), []);
  const recommendedRes = useMemo(
    () => recommendVideoResolution(ramHintGb, lowRamVideoMode),
    [ramHintGb, lowRamVideoMode]
  );

  // Hydrate persistent local MP4 videos from IndexedDB (survives reload & device restart)
  useEffect(() => {
    let alive = true;
    const loadVideos = async () => {
      const list = await listStoredVideoWallpapers();
      if (!alive) return;
      setStoredVideos(list);
      const urlMap: Record<string, string> = {};
      for (const item of list) {
        const u = await getVideoWallpaperObjectUrl(item.id);
        if (u) urlMap[item.id] = u;
      }
      if (!alive) return;
      setVideoUrls(urlMap);
      if (!selectedVideoId && list[0]) {
        setSelectedVideoId(list[0].id);
      }
    };
    loadVideos();
    return () => {
      alive = false;
    };
  }, []);

  const selectedVideo = useMemo(
    () => storedVideos.find((v) => v.id === selectedVideoId) || null,
    [storedVideos, selectedVideoId]
  );
  const activeDesktopVideo = useMemo(
    () => storedVideos.find((v) => v.id === settings.wallpaper.desktopVideoId) || null,
    [storedVideos, settings.wallpaper.desktopVideoId]
  );
  const activeLockVideo = useMemo(
    () => storedVideos.find((v) => v.id === settings.wallpaper.lockScreenVideoId) || null,
    [storedVideos, settings.wallpaper.lockScreenVideoId]
  );
  const previewItem = wallpapers.find((w) => w.id === previewId) || activeWallpaper;
  const previewVideoSrc = selectedVideo ? videoUrls[selectedVideo.id] || null : null;

  useEffect(() => {
    const vid = previewVideoRef.current;
    if (!vid) return;
    vid.muted = previewMuted;
    vid.volume = previewMuted ? 0 : Math.max(0, Math.min(1, previewVolume / 100));
  }, [previewMuted, previewVolume, previewVideoSrc]);

  const syncNative = (next: {
    desktopVideoId?: string | null;
    lockScreenVideoId?: string | null;
    desktopMuted?: boolean;
    desktopVolume?: number;
    lockScreenMuted?: boolean;
    lockScreenVolume?: number;
    lowRamVideoMode?: boolean;
    videoMaxResolution?: VideoWallpaperResolution;
  }) => {
    syncNativeVideoWallpaperConfig({
      desktopVideoId:
        next.desktopVideoId !== undefined
          ? next.desktopVideoId
          : settings.wallpaper.desktopVideoId ?? null,
      lockScreenVideoId:
        next.lockScreenVideoId !== undefined
          ? next.lockScreenVideoId
          : settings.wallpaper.lockScreenVideoId ?? null,
      desktopMuted:
        next.desktopMuted !== undefined
          ? next.desktopMuted
          : settings.wallpaper.desktopMuted !== false,
      desktopVolume:
        next.desktopVolume !== undefined
          ? next.desktopVolume
          : settings.wallpaper.desktopVolume ?? 0,
      lockScreenMuted:
        next.lockScreenMuted !== undefined
          ? next.lockScreenMuted
          : settings.wallpaper.lockScreenMuted !== false,
      lockScreenVolume:
        next.lockScreenVolume !== undefined
          ? next.lockScreenVolume
          : settings.wallpaper.lockScreenVolume ?? 0,
      lowRamVideoMode:
        next.lowRamVideoMode !== undefined ? next.lowRamVideoMode : lowRamVideoMode,
      maxResolution:
        next.videoMaxResolution !== undefined ? next.videoMaxResolution : maxRes,
    });
  };

  const handleChooseVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setValidationError(null);
    setValidationWarning(null);
    setVideoBusy(true);
    try {
      const check = await validateMp4VideoFile(file);
      if (!check.valid || !check.meta) {
        setValidationError(check.error || 'Format video MP4 tidak didukung.');
        showToast(check.error || 'Format video tidak didukung.');
        return;
      }
      const saved = await saveVideoWallpaperBlob(file, check.meta);
      const url = await getVideoWallpaperObjectUrl(saved.id);
      setStoredVideos((prev) => [saved, ...prev.filter((v) => v.id !== saved.id)]);
      if (url) {
        setVideoUrls((prev) => ({ ...prev, [saved.id]: url }));
      }
      setSelectedVideoId(saved.id);
      if (check.warning) setValidationWarning(check.warning);
      showToast(
        `Video MP4 "${saved.name}" (${saved.width}×${saved.height}, ${saved.orientation}) siap diterapkan.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat video lokal.';
      setValidationError(msg);
      showToast(msg);
    } finally {
      setVideoBusy(false);
    }
  };

  const handleImportImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const item: WallpaperItem = {
        id: `wp-img-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        type: 'image',
        src: String(reader.result),
        themeHint: 'dark',
      };
      addCustomWallpaper(item);
      setSelectedVideoId(null);
      setPreviewId(item.id);
      showToast('Gambar kustom berhasil diimpor.');
    };
    reader.readAsDataURL(file);
  };

  const applyVideoToTarget = (target: 'desktop' | 'lockscreen' | 'both') => {
    if (!selectedVideo) {
      setValidationError('Pilih atau tambahkan video MP4 terlebih dahulu.');
      return;
    }
    const patch = {
      fit,
      focalX,
      focalY,
      dimAmount,
      lowRamVideoMode,
      videoMaxResolution: maxRes,
      ...(target === 'desktop' || target === 'both'
        ? {
            desktopVideoId: selectedVideo.id,
            desktopMuted: previewMuted,
            desktopVolume: previewVolume,
          }
        : {}),
      ...(target === 'lockscreen' || target === 'both'
        ? {
            lockScreenVideoId: selectedVideo.id,
            lockScreenMuted: previewMuted,
            lockScreenVolume: previewVolume,
          }
        : {}),
    };
    updateWallpaperConfig(patch);
    syncNative(patch);
    showToast(
      target === 'both'
        ? `Live Wallpaper "${selectedVideo.name}" diterapkan ke Lock Screen & Desktop.`
        : target === 'lockscreen'
        ? `Live Wallpaper "${selectedVideo.name}" diterapkan ke Lock Screen.`
        : `Live Wallpaper "${selectedVideo.name}" diterapkan ke Desktop NEXORA.`
    );
  };

  const handleRemoveVideo = async (videoId: string) => {
    const targetName = storedVideos.find((v) => v.id === videoId)?.name || 'video';
    await deleteVideoWallpaperBlob(videoId);
    setStoredVideos((prev) => prev.filter((v) => v.id !== videoId));
    setVideoUrls((prev) => {
      const next = { ...prev };
      delete next[videoId];
      return next;
    });
    const patch = {
      desktopVideoId:
        settings.wallpaper.desktopVideoId === videoId ? null : settings.wallpaper.desktopVideoId,
      lockScreenVideoId:
        settings.wallpaper.lockScreenVideoId === videoId
          ? null
          : settings.wallpaper.lockScreenVideoId,
    };
    updateWallpaperConfig(patch);
    syncNative(patch);
    if (selectedVideoId === videoId) {
      setSelectedVideoId(null);
    }
    showToast(`Video wallpaper "${targetName}" dihapus dari perangkat.`);
  };

  const handleRemoveActiveVideoAssignments = () => {
    const patch = { desktopVideoId: null, lockScreenVideoId: null };
    updateWallpaperConfig(patch);
    syncNative(patch);
    showToast('Live Video Wallpaper dilepas dari Desktop & Lock Screen.');
  };

  const handleResetDefaultWallpaper = () => {
    const defaultId = BUILTIN_WALLPAPERS[0].id;
    const patch = {
      activeId: defaultId,
      fit: 'cover' as WallpaperFit,
      focalX: 50,
      focalY: 50,
      dimAmount: 0,
      pauseVideoOnBatterySaver: true,
      desktopVideoId: null,
      lockScreenVideoId: null,
      desktopVolume: 0,
      desktopMuted: true,
      lockScreenVolume: 0,
      lockScreenMuted: true,
      lowRamVideoMode: false,
      videoMaxResolution: 'auto' as VideoWallpaperResolution,
    };
    setFit('cover');
    setFocalX(50);
    setFocalY(50);
    setDimAmount(0);
    setPreviewMuted(true);
    setPreviewVolume(0);
    setLowRamVideoMode(false);
    setMaxRes('auto');
    setPreviewId(defaultId);
    setSelectedVideoId(null);
    updateWallpaperConfig(patch);
    syncNative(patch);
    showToast('Wallpaper dikembalikan ke bawaan NEXORA.');
  };

  const applyStaticWallpaper = () => {
    updateWallpaperConfig({
      activeId: previewItem.id,
      fit,
      focalX,
      focalY,
      dimAmount,
      desktopVideoId: null,
      lockScreenVideoId: null,
    });
    syncNative({ desktopVideoId: null, lockScreenVideoId: null });
    showToast(`Wallpaper statis "${previewItem.name}" diterapkan.`);
  };

  return (
    <div className="artdesk-scroll flex h-full flex-col overflow-y-auto bg-white/20 p-5 dark:bg-[#080b1c]/20">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Wallpaper Manager</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola Live Video Wallpaper MP4 (H.264) lokal untuk Lock Screen &amp; Desktop NEXORA tanpa upload server.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={videoBusy}
            onClick={() => videoInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-60"
          >
            {videoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Film className="h-3.5 w-3.5" />}
            Choose Video (MP4)
          </button>
          <input
            ref={videoInputRef}
            type="file"
            accept="video/mp4,.mp4,.m4v"
            className="hidden"
            onChange={handleChooseVideo}
          />
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:border-white/12 dark:bg-white/8 dark:hover:bg-white/14"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Gambar
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleImportImage}
          />
          <button
            type="button"
            onClick={handleResetDefaultWallpaper}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:border-white/12 dark:hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Default Wallpaper
          </button>
        </div>
      </div>

      {/* Validation Messages */}
      {validationError && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}
      {validationWarning && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{validationWarning}</span>
        </div>
      )}

      {/* Active Assignment Status Strip */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3 dark:border-white/10 dark:bg-white/6">
          <div className="flex items-center gap-1.5 text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
            <Lock className="h-3.5 w-3.5" />
            Lock Screen
          </div>
          <div className="mt-1 truncate text-xs font-semibold">
            {activeLockVideo ? `MP4: ${activeLockVideo.name}` : activeWallpaper.name}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3 dark:border-white/10 dark:bg-white/6">
          <div className="flex items-center gap-1.5 text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
            <Monitor className="h-3.5 w-3.5" />
            Windows Desktop
          </div>
          <div className="mt-1 truncate text-xs font-semibold">
            {activeDesktopVideo ? `MP4: ${activeDesktopVideo.name}` : activeWallpaper.name}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3 dark:border-white/10 dark:bg-white/6">
          <div className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
            Optimasi Hardware &amp; RAM
          </div>
          <div className="mt-1 text-xs font-semibold">
            {maxRes === 'auto' ? `Otomatis (${recommendedRes})` : `Batas ${maxRes}`} ·{' '}
            {lowRamVideoMode ? 'Hemat RAM Aktif' : 'Normal'}
          </div>
        </div>
      </div>

      {/* Live Preview + Controls */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="relative aspect-video overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-white/12">
            {previewVideoSrc ? (
              <video
                ref={previewVideoRef}
                src={previewVideoSrc}
                autoPlay
                loop
                muted={previewMuted}
                playsInline
                style={{
                  objectFit: fit === 'center' ? 'none' : fit,
                  objectPosition: `${focalX}% ${focalY}%`,
                }}
                className="h-full w-full"
              />
            ) : previewItem.type === 'video' ? (
              <video
                src={previewItem.src}
                autoPlay
                loop
                muted={previewMuted}
                playsInline
                style={{
                  objectFit: fit === 'center' ? 'none' : fit,
                  objectPosition: `${focalX}% ${focalY}%`,
                }}
                className="h-full w-full"
              />
            ) : (
              <img
                src={previewItem.src}
                alt={previewItem.name}
                referrerPolicy="no-referrer"
                style={{
                  objectFit: fit === 'center' ? 'none' : fit,
                  objectPosition: `${focalX}% ${focalY}%`,
                }}
                className="h-full w-full"
              />
            )}
            <div
              className="pointer-events-none absolute inset-0"
              style={{ backgroundColor: `rgba(8, 12, 20, ${dimAmount / 100})` }}
            />
            {selectedVideo && (
              <div className="pointer-events-none absolute top-2.5 left-2.5 rounded-md bg-slate-950/70 px-2 py-1 text-[0.625rem] font-medium text-white backdrop-blur-sm">
                {selectedVideo.width}×{selectedVideo.height} · {selectedVideo.orientation} ·{' '}
                {selectedVideo.resolutionTier} · {formatVideoDuration(selectedVideo.durationSec)} ·{' '}
                {formatVideoSize(selectedVideo.sizeBytes)}
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-7 items-center justify-center bg-slate-950/65 backdrop-blur-sm">
              <div className="flex gap-2">
                {[0, 1, 2, 3].map((n) => (
                  <div key={n} className="h-3.5 w-3.5 rounded-[0.25rem] bg-white/40" />
                ))}
              </div>
            </div>
          </div>

          {/* Primary Apply / Remove Action Buttons */}
          {selectedVideo ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyVideoToTarget('lockscreen')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/16"
              >
                <Lock className="h-3.5 w-3.5" />
                Apply to Lock Screen
              </button>
              <button
                type="button"
                onClick={() => applyVideoToTarget('desktop')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/16"
              >
                <Monitor className="h-3.5 w-3.5" />
                Apply to Desktop
              </button>
              <button
                type="button"
                onClick={() => applyVideoToTarget('both')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-500"
              >
                <Check className="h-3.5 w-3.5" />
                Apply to Both
              </button>
              {(activeDesktopVideo || activeLockVideo) && (
                <button
                  type="button"
                  onClick={handleRemoveActiveVideoAssignments}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Video Wallpaper
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={applyStaticWallpaper}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500"
              >
                <Check className="h-3.5 w-3.5" />
                Terapkan Wallpaper Statis
              </button>
              {(activeDesktopVideo || activeLockVideo) && (
                <button
                  type="button"
                  onClick={handleRemoveActiveVideoAssignments}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Video Wallpaper
                </button>
              )}
            </div>
          )}
        </div>

        {/* Controls Sidebar */}
        <div className="space-y-4">
          {/* Volume / Mute (Default Mute) */}
          <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3 dark:border-white/10 dark:bg-white/6">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Audio Video (Default Mute)
              </span>
              <button
                type="button"
                onClick={() => {
                  const nextMuted = !previewMuted;
                  setPreviewMuted(nextMuted);
                  const patch = {
                    lockScreenMuted: nextMuted,
                    desktopMuted: nextMuted,
                  };
                  updateWallpaperConfig(patch);
                  syncNative(patch);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300/70 px-2 py-0.5 text-[0.65rem] font-medium hover:bg-slate-200/60 dark:border-white/15 dark:hover:bg-white/10"
              >
                {previewMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                {previewMuted ? 'Mute' : 'Aktif'}
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                value={previewMuted ? 0 : previewVolume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setPreviewVolume(val);
                  const muted = val === 0;
                  setPreviewMuted(muted);
                  const patch = {
                    lockScreenVolume: val,
                    lockScreenMuted: muted,
                    desktopVolume: val,
                    desktopMuted: muted,
                  };
                  updateWallpaperConfig(patch);
                  syncNative(patch);
                }}
                className="h-1.5 w-full accent-sky-600"
              />
              <span className="w-8 text-right font-mono-tabular text-[0.6875rem] text-slate-500">
                {previewMuted ? '0%' : `${previewVolume}%`}
              </span>
            </div>
          </div>

          {/* Scaling & Crop */}
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Mode Skalasi (Landscape / Portrait)
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {(['cover', 'contain', 'fill', 'center'] as WallpaperFit[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFit(mode)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                    fit === mode
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-slate-200 hover:bg-slate-100 dark:border-white/12 dark:hover:bg-white/10'
                  }`}
                >
                  {mode === 'cover' ? 'Fill / Crop' : mode}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300">Posisi Horizontal</span>
              <span className="font-mono-tabular text-slate-500">{focalX}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={focalX}
              onChange={(e) => setFocalX(Number(e.target.value))}
              className="h-1.5 w-full accent-sky-600"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300">Posisi Vertikal</span>
              <span className="font-mono-tabular text-slate-500">{focalY}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={focalY}
              onChange={(e) => setFocalY(Number(e.target.value))}
              className="h-1.5 w-full accent-sky-600"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300">Redup Overlay (Kontras Teks)</span>
              <span className="font-mono-tabular text-slate-500">{dimAmount}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={55}
              value={dimAmount}
              onChange={(e) => setDimAmount(Number(e.target.value))}
              className="h-1.5 w-full accent-sky-600"
            />
          </div>

          {/* Adaptive Resolution & Low-RAM Controls */}
          <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white/60 p-3 dark:border-white/10 dark:bg-white/6">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Resolusi Maksimal (ExoPlayer)
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(['auto', '480p', '720p', '1080p'] as VideoWallpaperResolution[]).map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => {
                    setMaxRes(res);
                    updateWallpaperConfig({ videoMaxResolution: res });
                    syncNative({ videoMaxResolution: res });
                  }}
                  className={`rounded-md border py-1 text-[0.65rem] font-medium ${
                    maxRes === res
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-slate-200 hover:bg-slate-100 dark:border-white/12 dark:hover:bg-white/10'
                  }`}
                >
                  {res === 'auto' ? 'Auto' : res}
                </button>
              ))}
            </div>
            <label className="flex items-center justify-between gap-2 pt-1 text-xs">
              <span className="text-slate-600 dark:text-slate-300">Mode hemat RAM video</span>
              <input
                type="checkbox"
                checked={lowRamVideoMode}
                onChange={(e) => {
                  const val = e.target.checked;
                  setLowRamVideoMode(val);
                  updateWallpaperConfig({ lowRamVideoMode: val });
                  syncNative({ lowRamVideoMode: val });
                }}
                className="h-4 w-4 accent-sky-600"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-300">Jeda saat hemat baterai</span>
              <input
                type="checkbox"
                checked={settings.wallpaper.pauseVideoOnBatterySaver}
                onChange={(e) =>
                  updateWallpaperConfig({ pauseVideoOnBatterySaver: e.target.checked })
                }
                className="h-4 w-4 accent-sky-600"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Stored Local MP4 Video Library */}
      <div className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Video MP4 Lokal ({storedVideos.length})
          </h3>
          <span className="text-[0.65rem] text-slate-500 dark:text-slate-400">
            Tersimpan di perangkat (IndexedDB / Android Media3 ExoPlayer)
          </span>
        </div>
        {storedVideos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/35 px-4 py-6 text-center text-xs text-slate-500 dark:border-white/15 dark:bg-white/4 dark:text-slate-400">
            Belum ada video MP4 lokal. Tekan <strong>Choose Video (MP4)</strong> untuk memilih video dari galeri/penyimpanan HP Anda.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {storedVideos.map((vid) => {
              const isSelected = selectedVideoId === vid.id;
              const isDesk = settings.wallpaper.desktopVideoId === vid.id;
              const isLock = settings.wallpaper.lockScreenVideoId === vid.id;
              return (
                <div key={vid.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => setSelectedVideoId(vid.id)}
                    className={`block w-full overflow-hidden rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'border-sky-500 ring-2 ring-sky-500/35'
                        : 'border-slate-200 hover:border-slate-300 dark:border-white/10 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="relative aspect-video bg-slate-900">
                      {videoUrls[vid.id] ? (
                        <video
                          src={videoUrls[vid.id]}
                          muted
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-300">
                          <Film className="h-6 w-6" />
                        </div>
                      )}
                      {(isDesk || isLock) && (
                        <div className="absolute bottom-1.5 left-1.5 flex gap-1">
                          {isLock && (
                            <span className="rounded bg-slate-950/75 px-1.5 py-0.5 text-[0.6rem] font-medium text-white">
                              Lock
                            </span>
                          )}
                          {isDesk && (
                            <span className="rounded bg-sky-600/90 px-1.5 py-0.5 text-[0.6rem] font-medium text-white">
                              Desktop
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="px-2.5 py-2">
                      <div className="truncate text-[0.6875rem] font-medium">{vid.name}</div>
                      <div className="truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
                        {vid.width}×{vid.height} · {vid.orientation} · {formatVideoSize(vid.sizeBytes)}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Hapus video ${vid.name}`}
                    onClick={() => handleRemoveVideo(vid.id)}
                    className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Static Collection */}
      <div className="mt-6">
        <h3 className="mb-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
          Koleksi Wallpaper NEXORA ({wallpapers.length})
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {wallpapers.map((wp) => {
            const isSelected = !selectedVideoId && previewId === wp.id;
            const isActive =
              !activeDesktopVideo && !activeLockVideo && activeWallpaper.id === wp.id;
            return (
              <div key={wp.id} className="group relative">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedVideoId(null);
                    setPreviewId(wp.id);
                  }}
                  className={`block w-full overflow-hidden rounded-xl border text-left transition-all ${
                    isSelected
                      ? 'border-sky-500 ring-2 ring-sky-500/35'
                      : 'border-slate-200 hover:border-slate-300 dark:border-white/10 dark:hover:border-white/25'
                  }`}
                >
                  <div className="relative aspect-video bg-slate-900">
                    {wp.type === 'video' ? (
                      <div className="flex h-full w-full items-center justify-center bg-slate-800 text-slate-300">
                        <Film className="h-6 w-6" />
                      </div>
                    ) : (
                      <img
                        src={wp.src}
                        alt={wp.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between px-2.5 py-2">
                    <span className="truncate text-[0.6875rem] font-medium">{wp.name}</span>
                    {isActive && <Check className="h-3.5 w-3.5 shrink-0 text-sky-500" />}
                  </div>
                </button>
                {!wp.builtIn && (
                  <button
                    type="button"
                    aria-label={`Remove ${wp.name}`}
                    onClick={() => removeCustomWallpaper(wp.id)}
                    className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/65 text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
