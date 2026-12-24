import React from 'react';
import { getDesktopWorkspaceRect, useLauncher } from '../context/LauncherContext';

export const SnapPreviewOverlay: React.FC = () => {
  const { snapPreview, settings } = useLauncher();
  if (!snapPreview) return null;

  const ws = getDesktopWorkspaceRect(settings.taskbarSize, settings.showDynamicIsland, settings.uiScale);
  const gap = Math.max(4, Math.round(8 * ws.uiScale));

  let style: React.CSSProperties = {};
  if (snapPreview === 'left') {
    style = { left: gap, top: ws.top + gap, width: ws.width / 2 - gap * 1.5, height: ws.height - gap * 2 };
  } else if (snapPreview === 'right') {
    style = {
      left: ws.width / 2 + gap * 0.5,
      top: ws.top + gap,
      width: ws.width / 2 - gap * 1.5,
      height: ws.height - gap * 2,
    };
  } else if (snapPreview === 'top') {
    style = { left: gap, top: ws.top + gap, width: ws.width - gap * 2, height: ws.height / 2 - gap * 1.5 };
  } else if (snapPreview === 'bottom') {
    style = {
      left: gap,
      top: ws.top + ws.height / 2 + gap * 0.5,
      width: ws.width - gap * 2,
      height: ws.height / 2 - gap * 1.5,
    };
  } else if (snapPreview === 'maximized') {
    style = { left: gap, top: ws.top + gap, width: ws.width - gap * 2, height: ws.height - gap * 2 };
  } else if (snapPreview === 'fullscreen') {
    style = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }

  return (
    <div
      aria-hidden="true"
      style={style}
      className="pointer-events-none fixed z-[68] rounded-2xl border-2 border-sky-400/80 bg-sky-500/20 backdrop-blur-[2px] transition-all duration-100"
    />
  );
};
