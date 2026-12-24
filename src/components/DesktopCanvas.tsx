import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import { useWinEngine } from '../context/WinEngineContext';
import { normalizeUiScale } from '../data/defaults';
import {
  isNativeAndroid,
  openAndroidAppInfo,
  uninstallAndroidPackage,
} from '../lib/androidBridge';
import {
  getVideoWallpaperObjectUrl,
  resolveVideoWallpaperPlayback,
} from '../lib/videoWallpaper';
import type { DesktopShortcut } from '../types/artdesk';
import { AppIcon } from './AppIcon';

export const DesktopCanvas: React.FC = () => {
  const {
    apps,
    activeWallpaper,
    settings,
    quickSettings,
    shortcuts,
    pinnedTaskbarIds,
    togglePinTaskbar,
    selectedShortcutIds,
    setSelectedShortcutIds,
    moveShortcut,
    removeShortcut,
    autoArrangeShortcuts,
    refreshDesktop,
    copySelectedShortcuts,
    cutSelectedShortcuts,
    pasteShortcuts,
    shortcutClipboard,
    selectAllShortcuts,
    openApp,
    openSettingsTab,
    updateSettings,
    openContextMenu,
    closeContextMenu,
    setStartMenuOpen,
    setMiniControlOpen,
    setNotificationCenterOpen,
    setDynamicIslandExpanded,
    setRenameDialogShortcutId,
    setIconPickerShortcutId,
    desktopRefreshTick,
    sessionMode,
    windows,
    invalidShortcutIds,
    showToast,
  } = useLauncher();
  const { requestExeLaunch } = useWinEngine();

  const launchShortcut = (shortcut: DesktopShortcut) => {
    if (shortcut.winContainerId && shortcut.customTargetPath) {
      openApp('winengine', { winEngineTab: 'library' });
      requestExeLaunch(shortcut.winContainerId, {
        id: shortcut.id,
        name: shortcut.winAppName || shortcut.label,
        path: shortcut.customTargetPath,
        size: 0,
        kind: 'exe',
        headerValid: true,
        addedAt: Date.now(),
      });
      return;
    }
    if (shortcut.customTargetPath && /^https?:\/\//i.test(shortcut.customTargetPath)) {
      openApp('browser', { url: shortcut.customTargetPath, title: shortcut.label });
      return;
    }
    openApp(shortcut.appId);
  };

  const canvasRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const longPressTimer = useRef<number | null>(null);
  const pointerDownShortcutIdRef = useRef<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [dragPointer, setDragPointer] = useState<{ x: number; y: number } | null>(null);
  const [hoverCell, setHoverCell] = useState<{ col: number; row: number } | null>(null);
  const [wallpaperFailed, setWallpaperFailed] = useState(false);
  const [desktopVideoUrl, setDesktopVideoUrl] = useState<string | null>(null);
  const [viewportH, setViewportH] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight : 768
  );

  useEffect(() => {
    const onResize = () => setViewportH(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const uiScale = normalizeUiScale(settings.uiScale);
  const cellGap = Math.max(4, Math.round(8 * uiScale));
  const cellW = Math.round((settings.iconSize === 'small' ? 84 : settings.iconSize === 'large' ? 104 : 92) * uiScale);
  const cellH = Math.round((settings.iconSize === 'small' ? 88 : settings.iconSize === 'large' ? 110 : 100) * uiScale);
  const padX = Math.max(6, Math.round(10 * uiScale));
  const padY = Math.round((settings.showDynamicIsland ? 54 : 12) * uiScale);
  const bottomClear = Math.round((settings.taskbarSize === 'compact' ? 62 : settings.taskbarSize === 'large' ? 78 : 70) * uiScale);

  const desktopVideoId = settings.wallpaper.desktopVideoId || null;
  const effectiveDesktopVideoSrc =
    desktopVideoUrl || (activeWallpaper.type === 'video' ? activeWallpaper.src : null);
  const hasOpenMaximizedWindow = windows.some(
    (w) => !w.minimized && !w.isClosing && (w.maximized || w.snapMode === 'maximized')
  );

  useEffect(() => {
    let alive = true;
    if (!desktopVideoId) {
      setDesktopVideoUrl(null);
      return;
    }
    getVideoWallpaperObjectUrl(desktopVideoId).then((url) => {
      if (alive) setDesktopVideoUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [desktopVideoId]);

  // Optimize video wallpaper: single-player guarantee, pause on hidden/locked/battery saver/low-RAM
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const muted = settings.wallpaper.desktopMuted !== false;
    const volume = Math.max(0, Math.min(1, (settings.wallpaper.desktopVolume ?? 0) / 100));
    vid.muted = muted;
    vid.volume = muted ? 0 : volume;

    const syncPlayback = () => {
      const policy = resolveVideoWallpaperPlayback({
        sessionMode,
        documentHidden: document.hidden,
        hasDesktopVideo: Boolean(effectiveDesktopVideoSrc),
        hasLockScreenVideo: Boolean(settings.wallpaper.lockScreenVideoId),
        pauseOnBatterySaver: settings.wallpaper.pauseVideoOnBatterySaver,
        batterySaverActive: quickSettings.batterySaver,
        lowRamVideoMode: Boolean(settings.wallpaper.lowRamVideoMode),
        hasOpenMaximizedWindow,
      });
      if (policy.shouldPlayDesktop) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    };
    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      document.removeEventListener('visibilitychange', syncPlayback);
      vid.pause();
    };
  }, [
    effectiveDesktopVideoSrc,
    sessionMode,
    settings.wallpaper.desktopMuted,
    settings.wallpaper.desktopVolume,
    settings.wallpaper.lockScreenVideoId,
    settings.wallpaper.pauseVideoOnBatterySaver,
    settings.wallpaper.lowRamVideoMode,
    quickSettings.batterySaver,
    hasOpenMaximizedWindow,
  ]);

  useEffect(() => {
    setWallpaperFailed(false);
  }, [activeWallpaper.src, effectiveDesktopVideoSrc]);

  const computeCellFromPoint = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const ox = rect ? clientX - rect.left : clientX;
    const oy = rect ? clientY - rect.top : clientY;
    const maxCols = Math.max(2, Math.floor(((rect?.width || window.innerWidth) - padX * 2) / cellW));
    const maxRows = Math.max(2, Math.floor(((rect?.height || window.innerHeight) - padY - bottomClear) / cellH));
    const col = Math.min(maxCols - 1, Math.max(0, Math.floor((ox - padX) / cellW)));
    const row = Math.min(maxRows - 1, Math.max(0, Math.floor((oy - padY) / cellH)));
    return { col, row };
  };

  const openShortcutMenu = (shortcut: DesktopShortcut, x: number, y: number) => {
    if (!selectedShortcutIds.includes(shortcut.id)) {
      setSelectedShortcutIds([shortcut.id]);
    }
    const isOnTaskbar = pinnedTaskbarIds.includes(shortcut.appId);
    const appMeta = apps.find((a) => a.id === shortcut.appId);
    const isApkShortcut = shortcut.appId.startsWith('apk:');
    const pkgName = shortcut.packageName || (isApkShortcut ? shortcut.appId.slice(4) : appMeta?.packageName);
    const isInvalid = invalidShortcutIds.includes(shortcut.id);

    openContextMenu(x, y, [
      { id: 'open', label: 'Open', shortcut: 'Enter', onSelect: () => launchShortcut(shortcut) },
      ...(isApkShortcut && !isInvalid
        ? [
            {
              id: 'android-details',
              label: 'Launch options & details',
              onSelect: () => openApp(shortcut.appId, { showAndroidDetails: true }),
            },
            {
              id: 'app-info',
              label: 'App Information',
              onSelect: () => {
                if (!pkgName) return;
                if (!isNativeAndroid()) {
                  showToast(`App Information (${shortcut.label}) tersedia di APK Android NEXORA.`);
                  return;
                }
                if (!openAndroidAppInfo(pkgName)) {
                  showToast(`Gagal membuka info aplikasi untuk ${shortcut.label}.`);
                }
              },
            },
            ...(!appMeta?.isSystemApp
              ? [
                  {
                    id: 'uninstall-app',
                    label: 'Uninstall app (Android)',
                    danger: true,
                    onSelect: () => {
                      if (!pkgName) return;
                      if (!isNativeAndroid()) {
                        showToast(`Uninstall (${shortcut.label}) dijalankan via sistem Android di APK NEXORA.`);
                        return;
                      }
                      if (!uninstallAndroidPackage(pkgName)) {
                        showToast(`Gagal membuka dialog uninstall untuk ${shortcut.label}.`);
                      }
                    },
                  },
                ]
              : []),
          ]
        : []),
      {
        id: 'pin-taskbar',
        label: isOnTaskbar ? 'Unpin from Taskbar' : 'Pin to Taskbar',
        onSelect: () => togglePinTaskbar(shortcut.appId),
      },
      {
        id: 'rename',
        label: 'Rename shortcut',
        dividerBefore: true,
        onSelect: () => setRenameDialogShortcutId(shortcut.id),
      },
      {
        id: 'change-icon',
        label: 'Change icon',
        onSelect: () => setIconPickerShortcutId(shortcut.id),
      },
      {
        id: 'copy',
        label: 'Copy',
        shortcut: 'Ctrl+C',
        dividerBefore: true,
        onSelect: copySelectedShortcuts,
      },
      {
        id: 'cut',
        label: 'Cut',
        shortcut: 'Ctrl+X',
        onSelect: cutSelectedShortcuts,
      },
      {
        id: 'remove',
        label: 'Remove shortcut (keep app)',
        danger: true,
        dividerBefore: true,
        onSelect: () => removeShortcut(shortcut.id),
      },
    ]);
  };

  const openDesktopMenu = (x: number, y: number) => {
    openContextMenu(x, y, [
      {
        id: 'toggle-icons',
        label: settings.showDesktopIcons ? 'Hide desktop icons (Clean view)' : 'Show desktop icons',
        onSelect: () => updateSettings({ showDesktopIcons: !settings.showDesktopIcons }),
      },
      { id: 'refresh', label: 'Refresh desktop', dividerBefore: true, onSelect: refreshDesktop },
      { id: 'arrange', label: 'Auto arrange icons', onSelect: autoArrangeShortcuts },
      { id: 'select-all', label: 'Select all', shortcut: 'Ctrl+A', onSelect: selectAllShortcuts },
      {
        id: 'paste',
        label: 'Paste shortcut',
        shortcut: 'Ctrl+V',
        disabled: !shortcutClipboard,
        onSelect: pasteShortcuts,
      },
      {
        id: 'wallpaper',
        label: 'Wallpaper Studio',
        dividerBefore: true,
        onSelect: () => openApp('wallpaper'),
      },
      {
        id: 'personalize',
        label: 'Personalize',
        onSelect: () => openSettingsTab('personalization'),
      },
      {
        id: 'display',
        label: 'Display settings',
        onSelect: () => openSettingsTab('display'),
      },
      {
        id: 'add-android',
        label: 'My Android Apps',
        dividerBefore: true,
        onSelect: () => openApp('apps', { appsTab: 'android' }),
      },
      {
        id: 'all-apps',
        label: 'All Applications',
        onSelect: () => openApp('apps', { appsTab: 'all' }),
      },
    ]);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === 'true') {
      setSelectedShortcutIds([]);
      setStartMenuOpen(false);
      setMiniControlOpen(false);
      setNotificationCenterOpen(false);
      setDynamicIslandExpanded(false);
      closeContextMenu();
    }
  };

  const handleShortcutPointerDown = (e: React.PointerEvent, shortcut: DesktopShortcut) => {
    if (e.button === 2) return;
    e.stopPropagation();
    pointerDownShortcutIdRef.current = shortcut.id;
    setStartMenuOpen(false);
    setMiniControlOpen(false);
    setNotificationCenterOpen(false);
    setDynamicIslandExpanded(false);
    closeContextMenu();

    if (e.ctrlKey || e.metaKey) {
      setSelectedShortcutIds((prev) =>
        prev.includes(shortcut.id) ? prev.filter((id) => id !== shortcut.id) : [...prev, shortcut.id]
      );
    } else {
      setSelectedShortcutIds([shortcut.id]);
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    let moved = false;

    // Touch long-press context menu
    if (e.pointerType === 'touch') {
      longPressTimer.current = window.setTimeout(() => {
        if (!moved) {
          openShortcutMenu(shortcut, startX, startY);
        }
      }, 520);
    }

    const onMove = (ev: PointerEvent) => {
      const dx = Math.abs(ev.clientX - startX);
      const dy = Math.abs(ev.clientY - startY);
      if (!moved && (dx > 6 || dy > 6)) {
        moved = true;
        if (longPressTimer.current) {
          window.clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
        }
        setDraggingId(shortcut.id);
        setDragOffset({ x: startX - rect.left, y: startY - rect.top });
      }
      if (moved) {
        setDragPointer({ x: ev.clientX, y: ev.clientY });
        setHoverCell(computeCellFromPoint(ev.clientX, ev.clientY));
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (longPressTimer.current) {
        window.clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        const target = computeCellFromPoint(ev.clientX, ev.clientY);
        moveShortcut(shortcut.id, target.col, target.row);
      }
      setDraggingId(null);
      setDragOffset(null);
      setDragPointer(null);
      setHoverCell(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const wallpaperFitStyle: React.CSSProperties = {
    objectFit:
      settings.wallpaper.fit === 'center' ? 'none' : settings.wallpaper.fit,
    objectPosition: `${settings.wallpaper.focalX}% ${settings.wallpaper.focalY}%`,
  };

  // Brightness & Night Light filter overlay
  const brightnessDarkness = Math.max(0, (100 - quickSettings.brightness) * 0.65);

  return (
    <div
      ref={canvasRef}
      data-canvas-bg="true"
      className="relative h-full w-full overflow-hidden"
      onPointerDown={handleCanvasPointerDown}
      onContextMenu={(e) => {
        if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === 'true') {
          e.preventDefault();
          openDesktopMenu(e.clientX, e.clientY);
        }
      }}
    >
      {/* Wallpaper Media Layer */}
      <div
        data-canvas-bg="true"
        className="pointer-events-none absolute inset-0 bg-[#0b2548]"
        style={{
          backgroundImage:
            'radial-gradient(60% 55% at 18% 22%, rgba(125,211,252,0.52), transparent 65%), radial-gradient(50% 50% at 52% 48%, rgba(56,189,248,0.42), transparent 68%), radial-gradient(55% 50% at 76% 78%, rgba(22,119,255,0.48), transparent 68%), linear-gradient(160deg, #9ed2fa 0%, #3b93e6 48%, #0a469c 100%)',
        }}
      >
        {!wallpaperFailed && effectiveDesktopVideoSrc ? (
          <video
            ref={videoRef}
            src={effectiveDesktopVideoSrc}
            autoPlay={sessionMode === 'active'}
            loop
            muted={settings.wallpaper.desktopMuted !== false}
            playsInline
            preload={sessionMode === 'active' ? 'auto' : 'metadata'}
            style={wallpaperFitStyle}
            onError={() => setWallpaperFailed(true)}
            className="h-full w-full"
          />
        ) : !wallpaperFailed ? (
          <img
            src={activeWallpaper.src}
            alt={activeWallpaper.name}
            referrerPolicy="no-referrer"
            style={wallpaperFitStyle}
            onError={() => setWallpaperFailed(true)}
            className="h-full w-full"
          />
        ) : null}
      </div>

      {/* Measured contrast & dim overlay */}
      <div
        data-canvas-bg="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          backgroundColor: `rgba(8, 12, 20, ${settings.wallpaper.dimAmount / 100})`,
        }}
      />

      {/* Desktop Icon Grid (hidden in Clean Desktop mode, toggleable via right-click or Settings) */}
      <div
        key={desktopRefreshTick}
        data-canvas-bg="true"
        className="relative h-full w-full"
      >
        {settings.showDesktopIcons && hoverCell && draggingId && (
          <div
            className="pointer-events-none absolute rounded-xl border border-dashed border-sky-300/70 bg-sky-400/15 transition-transform duration-75"
            style={{
              left: padX + hoverCell.col * cellW,
              top: padY + hoverCell.row * cellH,
              width: cellW - cellGap,
              height: cellH - cellGap,
            }}
          />
        )}

        {settings.showDesktopIcons && shortcuts.map((shortcut, index) => {
          const isSelected = selectedShortcutIds.includes(shortcut.id);
          const isDragging = draggingId === shortcut.id;
          const appMeta = apps.find((a) => a.id === shortcut.appId);
          const isInvalid = invalidShortcutIds.includes(shortcut.id);
          const maxRows = Math.max(3, Math.floor((viewportH - padY - bottomClear) / cellH));
          const col = settings.autoArrange ? Math.floor(index / maxRows) : shortcut.col;
          const row = settings.autoArrange ? index % maxRows : shortcut.row;
          const left =
            isDragging && dragPointer && dragOffset
              ? dragPointer.x - dragOffset.x
              : padX + col * cellW;
          const top =
            isDragging && dragPointer && dragOffset
              ? dragPointer.y - dragOffset.y
              : padY + row * cellH;

          return (
            <button
              key={shortcut.id}
              type="button"
              data-shortcut-id={shortcut.id}
              aria-label={isInvalid ? `${shortcut.label} (tidak terpasang)` : shortcut.label}
              title={
                isInvalid
                  ? `Aplikasi tidak ditemukan (${shortcut.packageName || shortcut.appId.slice(4)})`
                  : appMeta?.description || shortcut.label
              }
              onPointerDown={(e) => handleShortcutPointerDown(e, shortcut)}
              onClick={(e) => {
                e.stopPropagation();
                if (pointerDownShortcutIdRef.current !== shortcut.id) return;
                if (!settings.doubleClickOpen) {
                  pointerDownShortcutIdRef.current = null;
                  launchShortcut(shortcut);
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (pointerDownShortcutIdRef.current !== shortcut.id) return;
                pointerDownShortcutIdRef.current = null;
                launchShortcut(shortcut);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') launchShortcut(shortcut);
                if (e.key === 'F2') setRenameDialogShortcutId(shortcut.id);
                if (e.key === 'Delete') removeShortcut(shortcut.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openShortcutMenu(shortcut, e.clientX, e.clientY);
              }}
              style={{
                left,
                top,
                width: cellW - cellGap,
                minHeight: cellH - Math.round(12 * uiScale),
                zIndex: isDragging ? 45 : 5,
              }}
              className={`group absolute flex flex-col items-center justify-start gap-1.5 rounded-[1.125rem] px-1.5 py-2 text-center outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isInvalid ? 'opacity-65' : ''
              } ${
                isDragging
                  ? `scale-105 cursor-grabbing border border-white/30 bg-white/18 shadow-[0_16px_36px_rgba(0,0,0,0.45),0_0_20px_rgba(56,189,248,0.28)] ${settings.lowRamMode ? '' : 'backdrop-blur-md'}`
                  : isSelected
                  ? 'border border-sky-300/60 bg-white/18 shadow-[0_8px_22px_rgba(0,0,0,0.28),0_0_18px_rgba(56,189,248,0.25),inset_0_1px_0_rgba(255,255,255,0.45)]'
                  : 'border border-transparent hover:border-white/25 hover:bg-white/12 hover:shadow-[0_8px_20px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.3)]'
              }`}
            >
              <div className="relative">
                <AppIcon
                  glyph={shortcut.icon}
                  accent={shortcut.accent}
                  iconDataUrl={appMeta?.iconDataUrl || shortcut.iconDataUrl}
                  alt={shortcut.label}
                  size={settings.iconSize === 'small' ? 'md' : settings.iconSize === 'large' ? 'xl' : 'lg'}
                  className="transition-transform duration-150 group-hover:scale-[1.04]"
                />
                {isInvalid && (
                  <span
                    title="Aplikasi sudah dihapus dari perangkat"
                    className="absolute -right-1 -bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-white shadow ring-1 ring-white"
                  >
                    <AlertTriangle className="h-2.5 w-2.5" />
                  </span>
                )}
              </div>
              {settings.showDesktopLabels && (
                <span className="desktop-label-shadow line-clamp-2 w-full break-words text-xs font-medium leading-tight text-white">
                  {shortcut.label}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Screen Brightness Overlay */}
      {brightnessDarkness > 0 && (
        <div
          className="pointer-events-none fixed inset-0 z-[140] bg-black transition-opacity duration-150"
          style={{ opacity: brightnessDarkness / 100 }}
        />
      )}

      {/* Night Light Warm Filter */}
      {settings.nightLight && (
        <div className="pointer-events-none fixed inset-0 z-[139] bg-amber-500/12 mix-blend-multiply" />
      )}
    </div>
  );
};
