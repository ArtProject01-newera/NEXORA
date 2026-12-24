/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useState } from 'react';
import { AccountModal } from './components/AccountModal';
import { AltTabSwitcher } from './components/AltTabSwitcher';
import { AndroidBridgeApp } from './components/apps/AndroidBridgeApp';
import { AppHubApp } from './components/apps/AppHubApp';
import { CalculatorApp } from './components/apps/CalculatorApp';
import { CalendarApp } from './components/apps/CalendarApp';
import { ClockApp } from './components/apps/ClockApp';
import { FileExplorerApp } from './components/apps/FileExplorerApp';
import { GalleryApp } from './components/apps/GalleryApp';
import { MediaViewerApp } from './components/apps/MediaViewerApp';
import { MusicApp } from './components/apps/MusicApp';
import { NotesApp } from './components/apps/NotesApp';
import { RecycleBinApp } from './components/apps/RecycleBinApp';
import { SettingsApp } from './components/apps/SettingsApp';
import { ContextMenu } from './components/ContextMenu';
import { DesktopCanvas } from './components/DesktopCanvas';
import { DynamicIsland } from './components/DynamicIsland';
import { LoadingScreen } from './components/LoadingScreen';
import { LockScreen } from './components/LockScreen';
import { LoginScreen } from './components/LoginScreen';
import { MiniQuickControl } from './components/MiniQuickControl';
import { NotificationCenter } from './components/NotificationCenter';
import { ShortcutDialogs } from './components/ShortcutDialogs';
import { SnapPreviewOverlay } from './components/SnapPreviewOverlay';
import { StartMenu } from './components/StartMenu';
import { Taskbar } from './components/Taskbar';
import { WindowErrorBoundary } from './components/WindowErrorBoundary';
import { WindowFrame } from './components/WindowFrame';
import { WindowManagerPanel } from './components/WindowManagerPanel';
import { AuthProvider } from './context/AuthContext';
import { CompanionProvider } from './context/CompanionContext';
import { DownloadInstallerProvider } from './context/DownloadInstallerContext';
import { LauncherProvider, useLauncher } from './context/LauncherContext';
import { WinEngineProvider } from './context/WinEngineContext';
import { detectBrowserProfile, getBrowserProfileById } from './lib/browserProfiles';
import type { OpenWindow } from './types/artdesk';

// Lazy-load heavier apps to keep initial load and 3GB RAM Android footprint light
const BrowserApp = lazy(() =>
  import('./components/apps/BrowserApp').then((m) => ({ default: m.BrowserApp }))
);
const VideoPlayerApp = lazy(() =>
  import('./components/apps/VideoPlayerApp').then((m) => ({ default: m.VideoPlayerApp }))
);
const CameraApp = lazy(() =>
  import('./components/apps/CameraApp').then((m) => ({ default: m.CameraApp }))
);
const YouTubeApp = lazy(() =>
  import('./components/apps/YouTubeApp').then((m) => ({ default: m.YouTubeApp }))
);
const WallpaperStudioApp = lazy(() =>
  import('./components/apps/WallpaperStudioApp').then((m) => ({ default: m.WallpaperStudioApp }))
);
const WindowsEngineApp = lazy(() =>
  import('./components/apps/WindowsEngineApp').then((m) => ({ default: m.WindowsEngineApp }))
);
const NexoraStoreApp = lazy(() =>
  import('./components/apps/AppCenterApp').then((m) => ({ default: m.NexoraStoreApp }))
);
const GamingCenterApp = lazy(() =>
  import('./components/apps/GamingCenterApp').then((m) => ({ default: m.GamingCenterApp }))
);
const DevCenterApp = lazy(() =>
  import('./components/apps/DevCenterApp').then((m) => ({ default: m.DevCenterApp }))
);
const WebAppsApp = lazy(() =>
  import('./components/apps/WebAppsApp').then((m) => ({ default: m.WebAppsApp }))
);
const ApkDownloadApp = lazy(() =>
  import('./components/apps/ApkDownloadApp').then((m) => ({ default: m.ApkDownloadApp }))
);

const WindowFallback: React.FC = () => (
  <div className="flex h-full w-full items-center justify-center bg-white/10 text-xs text-slate-500 dark:bg-[#080b1c]/20 dark:text-slate-300">
    Memuat aplikasi...
  </div>
);

const WindowContent: React.FC<{ win: OpenWindow }> = ({ win }) => {
  const { apps } = useLauncher();

  switch (win.appId) {
    case 'explorer':
      return <FileExplorerApp initialFolder={win.payload?.folderId} />;
    case 'downloads':
      return <FileExplorerApp initialFolder="downloads" />;
    case 'gallery':
      return <GalleryApp />;
    case 'settings':
      return <SettingsApp initialTab={win.payload?.settingsTab} />;
    case 'wallpaper':
      return <WallpaperStudioApp />;
    case 'apps':
      return <AppHubApp initialTab={win.payload?.appsTab} />;
    case 'notes':
      return <NotesApp />;
    case 'calculator':
      return <CalculatorApp />;
    case 'calendar':
      return <CalendarApp />;
    case 'clock':
      return <ClockApp />;
    case 'recycle':
      return <RecycleBinApp />;
    case 'viewer':
      return <MediaViewerApp fileId={win.payload?.fileId} />;
    case 'winengine':
      return <WindowsEngineApp initialTab={win.payload?.winEngineTab} />;
    case 'nexorastore':
      return <NexoraStoreApp />;
    case 'gaming':
      return <GamingCenterApp />;
    case 'devcenter':
      return <DevCenterApp />;
    case 'browser':
    case 'edge':
    case 'firefox':
    case 'opera':
    case 'brave':
    case 'artdesk_browser':
      return (
        <BrowserApp
          initialUrl={win.payload?.url}
          windowId={win.id}
          appId={win.appId}
          browserProfile={getBrowserProfileById(win.appId)}
        />
      );
    case 'webapps':
      return <WebAppsApp />;
    case 'music':
      return <MusicApp />;
    case 'videoplayer':
      return <VideoPlayerApp />;
    case 'camera':
      return <CameraApp />;
    case 'youtube':
      return <YouTubeApp windowId={win.id} />;
    case 'apkdownload':
      return <ApkDownloadWindowWrapper />;
    default: {
      const matchedApp = apps.find((a) => a.id === win.appId);
      const browserProfile = detectBrowserProfile(matchedApp);
      if (browserProfile) {
        return (
          <BrowserApp
            initialUrl={win.payload?.url}
            windowId={win.id}
            appId={win.appId}
            browserProfile={browserProfile}
          />
        );
      }
      return <AndroidBridgeApp appId={win.appId} />;
    }
  }
};

const ArtDeskShell: React.FC = () => {
  const { windows, toast } = useLauncher();

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-slate-950 text-slate-900 dark:text-slate-100">
      <DesktopCanvas />
      <SnapPreviewOverlay />

      {windows.map((win) => (
        <WindowFrame key={win.id} win={win}>
          <WindowErrorBoundary windowTitle={win.title}>
            <Suspense fallback={<WindowFallback />}>
              <WindowContent win={win} />
            </Suspense>
          </WindowErrorBoundary>
        </WindowFrame>
      ))}

      <DynamicIsland />
      <StartMenu />
      <MiniQuickControl />
      <WindowManagerPanel />
      <NotificationCenter />
      <Taskbar />
      <ContextMenu />
      <ShortcutDialogs />
      <AltTabSwitcher />
      <LockScreen />
      <LoadingScreen />
      <LoginScreen />
      <AccountModal />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-18 left-1/2 z-[180] -translate-x-1/2 rounded-xl border border-white/15 bg-slate-950/90 px-4 py-2 text-xs font-medium text-white shadow-xl backdrop-blur-md animate-artdesk-pop"
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};

function isStandaloneApkDownloadRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    params.get('download') === 'apk' ||
    path === '/download' ||
    path === '/download/' ||
    path === '/apk' ||
    hash === '#download' ||
    hash === '#download-apk'
  );
}

const ApkDownloadWindowWrapper: React.FC = () => {
  const { showToast } = useLauncher();
  return <ApkDownloadApp onNotify={showToast} />;
};

export default function App() {
  const [standaloneDownload, setStandaloneDownload] = useState<boolean>(() =>
    isStandaloneApkDownloadRoute()
  );

  if (standaloneDownload) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-dvh w-full items-center justify-center bg-slate-950 text-sm text-slate-200">
            Memuat halaman unduhan APK NEXORA...
          </div>
        }
      >
        <ApkDownloadApp
          standalone
          onOpenWebDesktop={() => {
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('download');
              if (url.pathname.startsWith('/download') || url.pathname === '/apk') {
                url.pathname = '/';
              }
              if (url.hash === '#download' || url.hash === '#download-apk') {
                url.hash = '';
              }
              window.history.replaceState({}, '', url.toString());
            } catch {
              // Ignore history rewrite failures
            }
            setStandaloneDownload(false);
          }}
        />
      </Suspense>
    );
  }

  return (
    <AuthProvider>
      <WinEngineProvider>
        <DownloadInstallerProvider>
          <LauncherProvider>
            <CompanionProvider>
              <ArtDeskShell />
            </CompanionProvider>
          </LauncherProvider>
        </DownloadInstallerProvider>
      </WinEngineProvider>
    </AuthProvider>
  );
}
