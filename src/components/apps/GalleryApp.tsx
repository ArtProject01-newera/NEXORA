import React, { useMemo, useRef, useState } from 'react';
import { FolderOpen, ImagePlus, Trash2, X } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';

export const GalleryApp: React.FC = () => {
  const { files, setFiles, wallpapers, openApp, updateWallpaperConfig, addCustomWallpaper, showToast } = useLauncher();
  const [lightbox, setLightbox] = useState<{ id: string; title: string; src: string; isFile: boolean } | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const items = useMemo(() => {
    const filePhotos = files
      .filter((f) => !f.trashed && f.type === 'image' && f.mediaUrl)
      .map((f) => ({ id: f.id, title: f.name, src: f.mediaUrl!, isFile: true }));
    const wpPhotos = wallpapers
      .filter((w) => w.type === 'image')
      .map((w) => ({ id: `wp-${w.id}`, title: w.name, src: w.src, isFile: false }));
    return [...filePhotos, ...wpPhotos];
  }, [files, wallpapers]);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    if (!picked.length) return;
    picked.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setFiles((prev) => [
            {
              id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              parentId: 'pictures',
              type: 'image',
              size: file.size,
              updatedAt: Date.now(),
              mediaUrl: reader.result as string,
            },
            ...prev,
          ]);
        }
      };
      reader.readAsDataURL(file);
    });
    showToast(`${picked.length} foto ditambahkan ke Gallery`);
    e.target.value = '';
  };

  const applyWallpaper = (item: { id: string; title: string; src: string; isFile: boolean }) => {
    if (item.isFile) {
      const wpId = `custom-${item.id}`;
      addCustomWallpaper({
        id: wpId,
        name: item.title,
        type: 'image',
        src: item.src,
        themeHint: 'dark',
      });
      updateWallpaperConfig({ activeId: wpId });
    } else {
      updateWallpaperConfig({ activeId: item.id.replace(/^wp-/, '') });
    }
    showToast(`Wallpaper diterapkan: ${item.title}`);
  };

  const deletePhoto = (id: string) => {
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, trashed: true, originalParentId: f.parentId } : f)));
    setLightbox(null);
    showToast('Foto dipindahkan ke Recycle Bin');
  };

  return (
    <div className="relative flex h-full w-full flex-col bg-white/20 dark:bg-[#080b1c]/20">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/25 px-4 py-3 dark:border-white/10">
        <div>
          <h2 className="text-sm font-semibold">Gallery</h2>
          <p className="text-[0.6875rem] text-slate-600 dark:text-slate-300/80">
            {items.length} foto &amp; gambar
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Impor Foto
          </button>
          <input ref={uploadRef} type="file" accept="image/*" multiple className="hidden" onChange={handleUpload} />
          <button
            type="button"
            onClick={() => openApp('explorer', { folderId: 'pictures' })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/30 px-3 py-1.5 text-xs font-medium hover:bg-white/50 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/20"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Folder Pictures
          </button>
        </div>
      </div>

      <div className="artdesk-scroll flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="hd-settings-card group overflow-hidden p-0"
            >
              <button
                type="button"
                onClick={() => setLightbox(item)}
                className="block w-full overflow-hidden"
              >
                <img
                  src={item.src}
                  alt={item.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="aspect-video w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
              </button>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                <span className="truncate text-[0.6875rem] font-medium">{item.title}</span>
                <button
                  type="button"
                  onClick={() => applyWallpaper(item)}
                  className="shrink-0 text-[0.625rem] font-semibold text-sky-600 hover:underline dark:text-sky-300"
                >
                  Wallpaper
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {lightbox && (
        <div
          className="absolute inset-0 z-30 flex flex-col bg-black/90 p-4 text-white animate-artdesk-fade-in"
          onClick={() => setLightbox(null)}
        >
          <div className="flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
            <span className="truncate text-sm font-semibold">{lightbox.title}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyWallpaper(lightbox)}
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium hover:bg-sky-500"
              >
                Jadikan Wallpaper
              </button>
              {lightbox.isFile && (
                <button
                  type="button"
                  onClick={() => deletePhoto(lightbox.id)}
                  className="rounded-lg bg-red-600/80 p-1.5 hover:bg-red-500"
                  aria-label="Hapus foto"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="rounded-lg bg-white/15 p-1.5 hover:bg-white/25"
                aria-label="Tutup preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightbox.src}
              alt={lightbox.title}
              className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
