import React, { useRef, useState } from 'react';
import {
  Expand,
  Maximize2,
  Minimize2,
  Minus,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelTop,
  Shrink,
  Square,
  X,
} from 'lucide-react';
import {
  getDesktopWorkspaceRect,
  getScaledMinWindowSize,
  useLauncher,
} from '../context/LauncherContext';
import type { OpenWindow, SnapMode } from '../types/artdesk';
import { AppIcon } from './AppIcon';

interface WindowFrameProps {
  win: OpenWindow;
  children: React.ReactNode;
}

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const WindowFrame: React.FC<WindowFrameProps> = ({ win, children }) => {
  const {
    apps,
    settings,
    activeWindowId,
    focusWindow,
    sendWindowToBack,
    closeWindow,
    closeAllWindows,
    minimizeWindow,
    toggleMaximizeWindow,
    toggleFullscreenWindow,
    snapWindow,
    setSnapPreview,
    updateWindowBounds,
    openContextMenu,
  } = useLauncher();

  const frameRef = useRef<HTMLElement | null>(null);
  const closingTriggeredRef = useRef(false);
  const [snapMenuOpen, setSnapMenuOpen] = useState(false);
  const longPressTimer = useRef<number | null>(null);
  const app = apps.find((a) => a.id === win.appId);
  const isActive = activeWindowId === win.id && !win.isClosing;
  const isFull = Boolean(win.fullscreen || win.snapMode === 'fullscreen');
  const isMax = Boolean(win.maximized || win.snapMode === 'maximized' || isFull);
  const hideBar = isFull || (Boolean(settings.hideTaskbarOnMaximize) && isMax);
  const ws = getDesktopWorkspaceRect(settings.taskbarSize, settings.showDynamicIsland, settings.uiScale, hideBar);
  const minSize = getScaledMinWindowSize(settings.uiScale);
  const minWinW = Math.min(minSize.width, ws.width);
  const minWinH = Math.min(minSize.height, ws.height);

  if (win.minimized || !app) return null;

  const stopButtonEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const handleCloseClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (win.isClosing || closingTriggeredRef.current) return;
    closingTriggeredRef.current = true;
    setSnapMenuOpen(false);
    closeWindow(win.id);
  };

  const detectSnapZone = (clientX: number, clientY: number): SnapMode | null => {
    const edge = 14;
    if (clientY <= edge) return 'maximized';
    if (clientX <= 18) return 'left';
    if (clientX >= window.innerWidth - 18) return 'right';
    if (clientY >= window.innerHeight - ws.taskbarHeight - 18) return 'bottom';
    return null;
  };

  const openWindowMenu = (x: number, y: number) => {
    openContextMenu(x, y, [
      { id: 'snap-left', label: 'Snap Left', shortcut: 'Win+←', onSelect: () => snapWindow(win.id, 'left') },
      { id: 'snap-right', label: 'Snap Right', shortcut: 'Win+→', onSelect: () => snapWindow(win.id, 'right') },
      { id: 'snap-top', label: 'Snap Top', onSelect: () => snapWindow(win.id, 'top') },
      { id: 'snap-bottom', label: 'Snap Bottom', onSelect: () => snapWindow(win.id, 'bottom') },
      { id: 'center', label: 'Center window', onSelect: () => snapWindow(win.id, 'center') },
      {
        id: 'max',
        label: isMax && !isFull ? 'Restore size' : 'Maximize',
        shortcut: 'Win+↑',
        onSelect: () => toggleMaximizeWindow(win.id),
      },
      {
        id: 'fullscreen',
        label: isFull ? 'Keluar Fullscreen' : 'Fullscreen',
        shortcut: 'F11',
        onSelect: () => toggleFullscreenWindow(win.id),
      },
      {
        id: 'back',
        label: 'Send to back',
        dividerBefore: true,
        onSelect: () => sendWindowToBack(win.id),
      },
      {
        id: 'min',
        label: 'Minimize',
        shortcut: 'Win+↓',
        onSelect: () => minimizeWindow(win.id),
      },
      {
        id: 'close',
        label: 'Close window',
        shortcut: 'Alt+F4',
        danger: true,
        dividerBefore: true,
        onSelect: () => closeWindow(win.id),
      },
      {
        id: 'close-all',
        label: 'Close all windows',
        danger: true,
        onSelect: closeAllWindows,
      },
    ]);
  };

  const handleTitlePointerDown = (e: React.PointerEvent) => {
    if (win.isClosing || closingTriggeredRef.current) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (e.button === 2 || (e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    setSnapMenuOpen(false);
    focusWindow(win.id);

    const frameEl = frameRef.current;
    const startX = e.clientX;
    const startY = e.clientY;
    let originX = win.x;
    let originY = win.y;
    let originW = win.width;
    let originH = win.height;
    let latestX = originX;
    let latestY = originY;
    let detached = false;
    let moved = false;
    let rafId: number | null = null;
    let currentSnap: SnapMode | null = null;

    if (e.pointerType === 'touch') {
      longPressTimer.current = window.setTimeout(() => {
        if (!moved) openWindowMenu(startX, startY);
      }, 520);
    }

    const targetEl = e.currentTarget as HTMLElement;
    try {
      targetEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture issues on older WebViews
    }

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
        moved = true;
        if (longPressTimer.current) {
          window.clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
        }
        frameEl?.classList.add('hd-win-dragging');

        if (win.maximized || win.fullscreen || win.snapMode !== 'none') {
          const rw = win.restoreBounds?.width ?? Math.min(Math.round(720 * ws.uiScale), ws.width - Math.round(40 * ws.uiScale));
          const rh = win.restoreBounds?.height ?? Math.min(Math.round(480 * ws.uiScale), ws.height - Math.round(40 * ws.uiScale));
          originX = Math.max(0, Math.min(ws.width - rw, startX - rw / 2));
          originY = Math.max(ws.top, startY - Math.round(18 * ws.uiScale));
          originW = rw;
          originH = rh;
          detached = true;
          if (frameEl) {
            frameEl.style.left = `${originX}px`;
            frameEl.style.top = `${originY}px`;
            frameEl.style.width = `${originW}px`;
            frameEl.style.height = `${originH}px`;
            frameEl.style.borderRadius = '1.5rem';
          }
        }
      }
      if (!moved) return;

      latestX = Math.max(-originW + 120, Math.min(ws.width - 100, originX + dx));
      latestY = Math.max(ws.top, Math.min(ws.top + ws.height - 44, originY + dy));

      if (rafId === null && frameEl) {
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          frameEl.style.transform = `translate3d(${latestX - originX}px, ${latestY - originY}px, 0)`;
        });
      }

      const nextSnap = detectSnapZone(ev.clientX, ev.clientY);
      if (nextSnap !== currentSnap) {
        currentSnap = nextSnap;
        setSnapPreview(nextSnap);
      }
    };

    const cleanup = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (longPressTimer.current) {
        window.clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
      }
      if (frameEl) {
        frameEl.classList.remove('hd-win-dragging');
        frameEl.style.transform = '';
        frameEl.style.borderRadius = '';
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (currentSnap !== null) {
        setSnapPreview(null);
      }
      try {
        if (targetEl.hasPointerCapture(e.pointerId)) {
          targetEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    };

    const onCancel = () => {
      const wasMoved = moved;
      const wasDetached = detached;
      cleanup();
      if (wasMoved && !currentSnap) {
        updateWindowBounds(win.id, {
          x: latestX,
          y: latestY,
          ...(wasDetached ? { width: originW, height: originH } : {}),
          snapMode: 'none',
          maximized: false,
          fullscreen: false,
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      const wasMoved = moved;
      const wasDetached = detached;
      const snapToApply = currentSnap;
      cleanup();

      // Touch swipe-down fast minimize gesture
      if (
        ev.pointerType === 'touch' &&
        !snapToApply &&
        ev.clientY - startY > 140 &&
        Math.abs(ev.clientX - startX) < 70
      ) {
        minimizeWindow(win.id);
        return;
      }

      if (snapToApply) {
        snapWindow(win.id, snapToApply);
        return;
      }

      if (wasMoved) {
        updateWindowBounds(win.id, {
          x: latestX,
          y: latestY,
          ...(wasDetached ? { width: originW, height: originH } : {}),
          snapMode: 'none',
          maximized: false,
          fullscreen: false,
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const handleResizePointerDown = (dir: ResizeDir) => (e: React.PointerEvent) => {
    if (isMax || isFull || win.isClosing || closingTriggeredRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    focusWindow(win.id);

    const frameEl = frameRef.current;
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = win.x;
    const startTop = win.y;
    const startW = win.width;
    const startH = win.height;
    const maxW = ws.width;
    const maxH = ws.height;

    let latestX = startLeft;
    let latestY = startTop;
    let latestW = startW;
    let latestH = startH;
    let changed = false;
    let rafId: number | null = null;

    frameEl?.classList.add('hd-win-resizing');

    const targetEl = e.currentTarget as HTMLElement;
    try {
      targetEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      let x = startLeft;
      let y = startTop;
      let w = startW;
      let h = startH;

      if (dir.includes('e')) {
        w = Math.min(maxW - startLeft, Math.max(minWinW, startW + dx));
      }
      if (dir.includes('s')) {
        h = Math.min(ws.top + maxH - startTop, Math.max(minWinH, startH + dy));
      }
      if (dir.includes('w')) {
        const rawW = Math.min(startLeft + startW, Math.max(minWinW, startW - dx));
        x = Math.max(0, startLeft + (startW - rawW));
        w = startLeft + startW - x;
      }
      if (dir.includes('n')) {
        const maxBottom = startTop + startH;
        const rawTop = Math.max(ws.top, Math.min(maxBottom - minWinH, startTop + dy));
        y = rawTop;
        h = maxBottom - rawTop;
      }

      if (x === latestX && y === latestY && w === latestW && h === latestH) return;
      latestX = x;
      latestY = y;
      latestW = w;
      latestH = h;
      changed = true;

      if (rafId === null && frameEl) {
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          frameEl.style.left = `${latestX}px`;
          frameEl.style.top = `${latestY}px`;
          frameEl.style.width = `${latestW}px`;
          frameEl.style.height = `${latestH}px`;
        });
      }
    };

    const finishResize = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      frameEl?.classList.remove('hd-win-resizing');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finishResize);
      window.removeEventListener('pointercancel', finishResize);
      try {
        if (targetEl.hasPointerCapture(e.pointerId)) {
          targetEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      if (changed) {
        updateWindowBounds(win.id, {
          x: latestX,
          y: latestY,
          width: latestW,
          height: latestH,
          snapMode: 'none',
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finishResize);
    window.addEventListener('pointercancel', finishResize);
  };

  const frameStyle: React.CSSProperties = isFull
    ? {
        left: 0,
        top: 0,
        width: ws.width,
        height: ws.height,
        zIndex: isActive ? 85 : 84,
        opacity: win.isClosing ? 0 : 1,
      }
    : isMax
    ? {
        left: ws.left,
        top: ws.top,
        width: ws.width,
        height: ws.height,
        zIndex: win.zIndex,
        opacity: win.isClosing ? 0 : Math.min(1, Math.max(0.7, settings.windowOpacity / 100)),
      }
    : {
        left: win.x,
        top: win.y,
        width: win.width,
        height: win.height,
        zIndex: win.zIndex,
        opacity: win.isClosing ? 0 : Math.min(1, Math.max(0.7, settings.windowOpacity / 100)),
      };

  const useBlur = settings.transparency;

  return (
    <section
      ref={frameRef}
      style={frameStyle}
      aria-label={win.title}
      onMouseDown={(e) => {
        if (win.isClosing || closingTriggeredRef.current) {
          e.stopPropagation();
          e.preventDefault();
          return;
        }
        if ((e.target as HTMLElement).closest('button')) return;
        if (!isActive) focusWindow(win.id);
      }}
      onPointerDown={
        win.isClosing
          ? (e) => {
              e.stopPropagation();
              e.preventDefault();
            }
          : undefined
      }
      onClick={
        win.isClosing
          ? (e) => {
              e.stopPropagation();
              e.preventDefault();
            }
          : undefined
      }
      onDoubleClick={
        win.isClosing
          ? (e) => {
              e.stopPropagation();
              e.preventDefault();
            }
          : undefined
      }
      className={`fixed flex flex-col overflow-hidden transition-shadow duration-150 ${
        win.isClosing ? 'pointer-events-none opacity-0' : ''
      } ${
        isMax || isFull ? 'rounded-none border-0 shadow-none' : 'rounded-[1.5rem] hd-iridescent-rim'
      } ${
        !isMax && !isFull && isActive ? 'hd-iridescent-rim-active' : ''
      } ${
        useBlur
          ? `hd-glass-window ${isActive ? 'hd-glass-window-active' : ''} text-slate-900 dark:text-slate-100`
          : `border ${
              isActive
                ? 'border-sky-400/70 shadow-2xl dark:border-sky-400/55'
                : 'border-slate-200/75 shadow-lg dark:border-white/12'
            } bg-white/95 text-slate-900 dark:bg-[#0b0f26]/94 dark:text-slate-100`
      }`}
    >
      {/* Thin, touch-friendly 3D Glass Window Titlebar */}
      <header
        onPointerDown={handleTitlePointerDown}
        onDoubleClick={(e) => {
          if (win.isClosing || closingTriggeredRef.current) return;
          if ((e.target as HTMLElement).closest('button')) return;
          e.stopPropagation();
          toggleMaximizeWindow(win.id);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (win.isClosing || closingTriggeredRef.current) return;
          openWindowMenu(e.clientX, e.clientY);
        }}
        className={`relative z-10 flex h-10 shrink-0 touch-none items-center justify-between gap-2 border-b px-2.5 select-none ${
          useBlur
            ? isActive
              ? 'border-white/25 bg-white/22 dark:border-white/14 dark:bg-white/8'
              : 'border-white/15 bg-white/12 opacity-90 dark:border-white/8 dark:bg-[#080b1c]/28'
            : isActive
            ? 'border-slate-200/80 bg-slate-50 dark:border-white/12 dark:bg-[#080b1c]/80'
            : 'border-slate-200/60 bg-slate-100/90 opacity-90 dark:border-white/8 dark:bg-[#080b1c]/60'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 pl-1">
          <AppIcon glyph={app.icon} accent={app.accent} iconDataUrl={app.iconDataUrl} alt={app.name} size="xs" />
          <span className="truncate text-xs font-semibold">{win.title}</span>
          {win.windowKind === 'android-compat' && (
            <span className="hidden text-[0.625rem] text-slate-400 sm:inline">· Android target</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {/* Snap Layouts trigger */}
          <div className="relative">
            <button
              type="button"
              title="Snap layout"
              aria-label="Snap layout"
              disabled={Boolean(win.isClosing)}
              onPointerDown={stopButtonEvent}
              onMouseDown={stopButtonEvent}
              onTouchStart={stopButtonEvent}
              onDoubleClick={stopButtonEvent}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (win.isClosing || closingTriggeredRef.current) return;
                setSnapMenuOpen((v) => !v);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-900/8 dark:text-slate-300 dark:hover:bg-white/12"
            >
              <Square className="h-3.5 w-3.5" />
            </button>

            {snapMenuOpen && !win.isClosing && (
              <div
                onMouseLeave={() => setSnapMenuOpen(false)}
                onPointerDown={stopButtonEvent}
                onMouseDown={stopButtonEvent}
                className="absolute right-0 top-9 z-50 grid w-48 grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl dark:border-white/12 dark:bg-slate-900 animate-artdesk-pop"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    snapWindow(win.id, 'left');
                    setSnapMenuOpen(false);
                  }}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.6875rem] font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  <PanelLeft className="h-3.5 w-3.5" /> Left
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    snapWindow(win.id, 'right');
                    setSnapMenuOpen(false);
                  }}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.6875rem] font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  <PanelRight className="h-3.5 w-3.5" /> Right
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    snapWindow(win.id, 'top');
                    setSnapMenuOpen(false);
                  }}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.6875rem] font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  <PanelTop className="h-3.5 w-3.5" /> Top
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    snapWindow(win.id, 'bottom');
                    setSnapMenuOpen(false);
                  }}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.6875rem] font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  <PanelBottom className="h-3.5 w-3.5" /> Bottom
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    snapWindow(win.id, 'center');
                    setSnapMenuOpen(false);
                  }}
                  className="rounded-lg px-2 py-1.5 text-left text-[0.6875rem] font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  Center
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    snapWindow(win.id, 'restore');
                    setSnapMenuOpen(false);
                  }}
                  className="rounded-lg px-2 py-1.5 text-left text-[0.6875rem] font-medium hover:bg-slate-900/6 dark:hover:bg-white/10"
                >
                  Restore
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            title="Minimize"
            aria-label="Minimize"
            disabled={Boolean(win.isClosing)}
            onPointerDown={stopButtonEvent}
            onMouseDown={stopButtonEvent}
            onTouchStart={stopButtonEvent}
            onDoubleClick={stopButtonEvent}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (win.isClosing || closingTriggeredRef.current) return;
              setSnapMenuOpen(false);
              minimizeWindow(win.id);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-900/8 dark:text-slate-300 dark:hover:bg-white/12"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={isMax && !isFull ? 'Restore' : 'Maximize'}
            aria-label={isMax && !isFull ? 'Restore' : 'Maximize'}
            disabled={Boolean(win.isClosing)}
            onPointerDown={stopButtonEvent}
            onMouseDown={stopButtonEvent}
            onTouchStart={stopButtonEvent}
            onDoubleClick={stopButtonEvent}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (win.isClosing || closingTriggeredRef.current) return;
              setSnapMenuOpen(false);
              toggleMaximizeWindow(win.id);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-900/8 dark:text-slate-300 dark:hover:bg-white/12"
          >
            {isMax && !isFull ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            title={isFull ? 'Keluar Fullscreen (F11)' : 'Fullscreen (F11)'}
            aria-label={isFull ? 'Exit Fullscreen' : 'Fullscreen'}
            disabled={Boolean(win.isClosing)}
            onPointerDown={stopButtonEvent}
            onMouseDown={stopButtonEvent}
            onTouchStart={stopButtonEvent}
            onDoubleClick={stopButtonEvent}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (win.isClosing || closingTriggeredRef.current) return;
              setSnapMenuOpen(false);
              toggleFullscreenWindow(win.id);
            }}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              isFull
                ? 'bg-[#1677ff]/15 text-[#1677ff] hover:bg-[#1677ff]/25 dark:bg-sky-400/20 dark:text-sky-300'
                : 'text-slate-600 hover:bg-slate-900/8 dark:text-slate-300 dark:hover:bg-white/12'
            }`}
          >
            {isFull ? <Shrink className="h-3.5 w-3.5" /> : <Expand className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            title="Close"
            aria-label="Close"
            disabled={Boolean(win.isClosing)}
            onPointerDown={stopButtonEvent}
            onMouseDown={stopButtonEvent}
            onTouchStart={stopButtonEvent}
            onDoubleClick={stopButtonEvent}
            onClick={handleCloseClick}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-red-500 hover:text-white disabled:opacity-50 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Window Content — unmount immediately when closing so no child effect can relaunch/re-open */}
      <div className="hd-win-content relative min-h-0 flex-1 overflow-hidden">
        {!win.isClosing && children}
        {!isActive && !win.isClosing && (
          <div
            aria-hidden="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              focusWindow(win.id);
            }}
            className="absolute inset-0 z-30 bg-transparent"
          />
        )}
      </div>

      {/* 8-Direction Touch-Friendly Resize Handles (placed inside frame bounds so overflow-hidden never clips them) */}
      {!isMax && !isFull && !win.isClosing && (
        <>
          <div onPointerDown={handleResizePointerDown('n')} aria-hidden="true" className="absolute inset-x-5 top-0 z-40 h-2.5 cursor-ns-resize touch-none" />
          <div onPointerDown={handleResizePointerDown('s')} aria-hidden="true" className="absolute inset-x-5 bottom-0 z-40 h-3 cursor-ns-resize touch-none" />
          <div onPointerDown={handleResizePointerDown('w')} aria-hidden="true" className="absolute inset-y-5 left-0 z-40 w-3 cursor-ew-resize touch-none" />
          <div onPointerDown={handleResizePointerDown('e')} aria-hidden="true" className="absolute inset-y-5 right-0 z-40 w-3 cursor-ew-resize touch-none" />
          <div onPointerDown={handleResizePointerDown('nw')} aria-hidden="true" className="absolute left-0 top-0 z-40 h-6 w-6 cursor-nwse-resize touch-none sm:h-7 sm:w-7" />
          <div onPointerDown={handleResizePointerDown('ne')} aria-hidden="true" className="absolute right-0 top-0 z-40 h-6 w-6 cursor-nesw-resize touch-none sm:h-7 sm:w-7" />
          <div onPointerDown={handleResizePointerDown('sw')} aria-hidden="true" className="absolute bottom-0 left-0 z-40 h-6 w-6 cursor-nesw-resize touch-none sm:h-7 sm:w-7" />
          <div onPointerDown={handleResizePointerDown('se')} aria-hidden="true" className="absolute bottom-0 right-0 z-40 h-6 w-6 cursor-nwse-resize touch-none sm:h-7 sm:w-7" />
        </>
      )}
    </section>
  );
};
