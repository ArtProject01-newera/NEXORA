import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILTIN_WALLPAPERS,
  DEFAULT_FILES,
  DEFAULT_NOTES,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_QUICK_SETTINGS,
  DEFAULT_SETTINGS,
  DEFAULT_SHORTCUTS,
  DEFAULT_UI_SCALE,
  DEFAULT_USER_PROFILE,
  DESKTOP_APPS,
  GLASS_TINT_OPTIONS,
  normalizeUiScale,
} from '../data/defaults';
import {
  createDefaultSystemDeviceStatus,
  getAndroidLaunchCapabilities,
  getDeviceMemoryInfo,
  isNativeAndroid,
  launchAndroidPackageBestMode,
  openSystemSettingsPanel,
  playSubtleChime,
  queryInstalledAndroidPackages,
  readBatteryStatus,
  readSystemBrightness,
  readSystemDeviceStatusSync,
  readSystemVolume,
  requestAndroidSystemPermissions,
  setNativeImmersiveFullscreen,
  subscribeAndroidPackageChanges,
  subscribeSystemDeviceStatus,
  type AndroidPackageChangeEvent,
  type AndroidPackageInfo,
  type AndroidSettingsPanel,
  type BatteryStatus,
  type DeviceMemoryInfo,
  type SystemDeviceStatus,
} from '../lib/androidBridge';
import { loadStored, saveStored } from '../lib/storage';
import type {
  AppId,
  ContextMenuEntry,
  ContextMenuState,
  DesktopApp,
  DesktopShortcut,
  FileItem,
  IconGlyph,
  LauncherSettings,
  NoteItem,
  NotificationItem,
  OpenWindow,
  QuickSettingsState,
  SessionMode,
  SettingsTab,
  SnapMode,
  UserProfile,
  WallpaperConfig,
  WallpaperItem,
} from '../types/artdesk';

export interface ToastNotice {
  id: string;
  message: string;
}

const WEBSITE_BROWSER_APP_IDS = new Set<string>([
  'browser',
  'edge',
  'firefox',
  'opera',
  'brave',
  'artdesk_browser',
  'youtube',
]);

function normalizeWebsiteKey(rawUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    let host = parsed.hostname.toLowerCase();
    if (host === 'm.youtube.com') host = 'www.youtube.com';
    if (host === 'm.facebook.com' || host === 'mbasic.facebook.com' || host === 'touch.facebook.com') {
      host = 'www.facebook.com';
    }
    if (host === 'mobile.twitter.com') host = 'x.com';
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${host}${pathname}`;
  } catch {
    return null;
  }
}

function clearBrowserSessionStorageForWindow(windowId: string): void {
  if (typeof window === 'undefined' || !windowId) return;
  try {
    const suffix = `:${windowId}`;
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.endsWith(suffix) && k.includes('browser')) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

export type IslandMood =
  | 'idle'
  | 'low-battery'
  | 'charging'
  | 'battery-full'
  | 'angry'
  | 'alarm'
  | 'relieved'
  | 'notif'
  | 'music'
  | 'silent'
  | 'screenshot'
  | 'device'
  | 'wifi'
  | 'bluetooth'
  | 'tap-peek';

export interface IslandActivity {
  mood: IslandMood;
  title?: string;
  body?: string;
  metaText?: string;
  thumbnailUrl?: string;
  nonce: number;
}

interface ShortcutClipboard {
  mode: 'copy' | 'cut';
  items: DesktopShortcut[];
}

export const MIN_WINDOW_WIDTH = 300;
export const MIN_WINDOW_HEIGHT = 220;

export function getScaledMinWindowSize(uiScale: number = DEFAULT_UI_SCALE) {
  const s = normalizeUiScale(uiScale);
  return {
    width: Math.round(MIN_WINDOW_WIDTH * s),
    height: Math.round(MIN_WINDOW_HEIGHT * s),
  };
}

export function getDesktopWorkspaceRect(
  taskbarSize: LauncherSettings['taskbarSize'],
  _showDynamicIsland: boolean,
  uiScale: number = DEFAULT_UI_SCALE,
  hideTaskbar: boolean = false
) {
  const s = normalizeUiScale(uiScale);
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const vw = Math.round(
    typeof window !== 'undefined'
      ? (vv && vv.scale === 1 && vv.width > 0 ? vv.width : window.innerWidth)
      : 1280
  );
  const vh = Math.round(
    typeof window !== 'undefined'
      ? (vv && vv.scale === 1 && vv.height > 0 ? vv.height : window.innerHeight)
      : 800
  );
  // Matches exact Taskbar capsule heights: compact h-9.5 (38px), normal h-10.5 (42px), large h-12 (48px) + bottom-3 (12px)
  const baseBar = taskbarSize === 'compact' ? 38 : taskbarSize === 'large' ? 48 : 42;
  const taskbarHeight = hideTaskbar ? 0 : Math.round((baseBar + 12) * s);
  const top = 0;
  const height = Math.max(Math.round(180 * s), vh - taskbarHeight - top);
  return { left: 0, top, width: vw, height, taskbarHeight, uiScale: s };
}

export function computeSnapBounds(
  mode: SnapMode | 'restore',
  ws: ReturnType<typeof getDesktopWorkspaceRect>,
  win: OpenWindow
) {
  const minSize = getScaledMinWindowSize(ws.uiScale);
  const minW = Math.min(minSize.width, ws.width);
  const minH = Math.min(minSize.height, ws.height);
  const gap = Math.max(2, Math.round(4 * ws.uiScale));
  switch (mode) {
    case 'left':
      return { x: ws.left + gap, y: ws.top + gap, width: Math.floor(ws.width / 2) - gap * 1.5, height: ws.height - gap * 2 };
    case 'right':
      return {
        x: ws.left + Math.floor(ws.width / 2) + gap * 0.5,
        y: ws.top + gap,
        width: Math.floor(ws.width / 2) - gap * 1.5,
        height: ws.height - gap * 2,
      };
    case 'top':
      return { x: ws.left + gap, y: ws.top + gap, width: ws.width - gap * 2, height: Math.floor(ws.height / 2) - gap * 1.5 };
    case 'bottom':
      return {
        x: ws.left + gap,
        y: ws.top + Math.floor(ws.height / 2) + gap * 0.5,
        width: ws.width - gap * 2,
        height: Math.floor(ws.height / 2) - gap * 1.5,
      };
    case 'fullscreen':
    case 'maximized':
      return { x: ws.left, y: ws.top, width: ws.width, height: ws.height };
    case 'center': {
      const w = Math.min(Math.max(minW, win.restoreBounds?.width ?? win.width), Math.max(minW, ws.width - Math.round(24 * ws.uiScale)));
      const h = Math.min(Math.max(minH, win.restoreBounds?.height ?? win.height), Math.max(minH, ws.height - Math.round(24 * ws.uiScale)));
      return {
        x: Math.round((ws.width - w) / 2),
        y: ws.top + Math.round((ws.height - h) / 2),
        width: w,
        height: h,
      };
    }
    case 'restore':
    default: {
      const rb = win.restoreBounds;
      if (!rb) return { x: win.x, y: win.y, width: win.width, height: win.height };
      const width = Math.min(Math.max(minW, rb.width), ws.width);
      const height = Math.min(Math.max(minH, rb.height), ws.height);
      const visibleX = Math.min(Math.round(140 * ws.uiScale), width);
      const x = Math.max(0, Math.min(ws.width - visibleX, rb.x));
      const y = Math.max(ws.top, Math.min(ws.top + ws.height - Math.round(44 * ws.uiScale), rb.y));
      return { x, y, width, height };
    }
  }
}

interface LauncherContextValue {
  apps: DesktopApp[];
  androidPackages: AndroidPackageInfo[];
  lastAndroidSyncAt: number | null;
  invalidShortcutIds: string[];
  cleanupInvalidShortcuts: () => number;
  activeExternalAndroidAppId: AppId | null;
  syncAndroidPackages: (showFeedback?: boolean, event?: AndroidPackageChangeEvent | null) => void;
  recentAppIds: AppId[];
  now: Date;
  battery: BatteryStatus;
  online: boolean;
  systemStatus: SystemDeviceStatus;
  requestSystemPermissions: () => boolean;
  deviceMemory: DeviceMemoryInfo;
  maxWindowsLimit: number;
  sessionMode: SessionMode;
  setSessionMode: (mode: SessionMode) => void;
  finishBootLoading: () => void;
  userProfile: UserProfile;
  updateUserProfile: (patch: Partial<UserProfile>) => void;
  signOut: () => void;
  signIn: (name?: string, email?: string) => void;
  restartLauncher: () => void;
  shutdownLauncher: () => void;

  settings: LauncherSettings;
  updateSettings: (patch: Partial<LauncherSettings>) => void;
  updateWallpaperConfig: (patch: Partial<WallpaperConfig>) => void;
  quickSettings: QuickSettingsState;
  updateQuickSettings: (patch: Partial<QuickSettingsState>) => void;
  toggleDarkMode: () => void;
  openAndroidPanel: (panel: AndroidSettingsPanel) => void;

  wallpapers: WallpaperItem[];
  activeWallpaper: WallpaperItem;
  addCustomWallpaper: (item: WallpaperItem) => void;
  removeCustomWallpaper: (id: string) => void;

  shortcuts: DesktopShortcut[];
  selectedShortcutIds: string[];
  setSelectedShortcutIds: React.Dispatch<React.SetStateAction<string[]>>;
  moveShortcut: (id: string, col: number, row: number) => void;
  addShortcut: (
    appId: AppId,
    label?: string,
    meta?: Partial<Pick<DesktopShortcut, 'icon' | 'accent' | 'customTargetPath' | 'winContainerId' | 'winAppName'>>
  ) => void;
  removeShortcut: (id: string) => void;
  renameShortcut: (id: string, label: string) => void;
  customizeShortcutIcon: (id: string, icon: IconGlyph, accent: string) => void;
  autoArrangeShortcuts: () => void;
  refreshDesktop: () => void;
  copySelectedShortcuts: () => void;
  cutSelectedShortcuts: () => void;
  pasteShortcuts: () => void;
  selectAllShortcuts: () => void;
  shortcutClipboard: ShortcutClipboard | null;

  pinnedStartIds: AppId[];
  pinnedTaskbarIds: AppId[];
  togglePinStart: (appId: AppId) => void;
  togglePinTaskbar: (appId: AppId) => void;

  // Centralized Window Manager (Tahap 2)
  windows: OpenWindow[];
  activeWindowId: string | null;
  snapPreview: SnapMode | null;
  setSnapPreview: (mode: SnapMode | null) => void;
  windowManagerOpen: boolean;
  setWindowManagerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openApp: (appId: AppId, payload?: OpenWindow['payload'], options?: { forceNew?: boolean }) => void;
  closeWindow: (id: string) => void;
  closeAllWindows: () => void;
  closeActiveWindow: () => void;
  focusWindow: (id: string) => void;
  sendWindowToBack: (id: string) => void;
  minimizeWindow: (id: string) => void;
  minimizeAllWindows: () => void;
  restoreAllWindows: () => void;
  toggleMaximizeWindow: (id: string) => void;
  toggleFullscreenWindow: (id: string) => void;
  snapWindow: (id: string, mode: SnapMode | 'restore') => void;
  updateWindowBounds: (
    id: string,
    bounds: Partial<
      Pick<OpenWindow, 'x' | 'y' | 'width' | 'height' | 'snapMode' | 'maximized' | 'fullscreen' | 'restoreBounds'>
    >
  ) => void;
  showDesktop: () => void;
  desktopHiddenByToggle: boolean;
  cycleAltTab: (direction?: 1 | -1) => void;
  altTabOpen: boolean;
  altTabIndex: number;
  setAltTabIndex: React.Dispatch<React.SetStateAction<number>>;
  confirmAltTab: () => void;
  cancelAltTab: () => void;

  startMenuOpen: boolean;
  setStartMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  startSearchFocusTick: number;
  openStartWithSearch: () => void;
  miniControlOpen: boolean;
  setMiniControlOpen: React.Dispatch<React.SetStateAction<boolean>>;
  notificationCenterOpen: boolean;
  setNotificationCenterOpen: React.Dispatch<React.SetStateAction<boolean>>;
  contextMenu: ContextMenuState | null;
  openContextMenu: (x: number, y: number, entries: ContextMenuEntry[]) => void;
  closeContextMenu: () => void;

  notifications: NotificationItem[];
  pushNotification: (title: string, body: string, appId?: AppId) => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
  markNotificationsRead: () => void;

  files: FileItem[];
  setFiles: React.Dispatch<React.SetStateAction<FileItem[]>>;
  notes: NoteItem[];
  setNotes: React.Dispatch<React.SetStateAction<NoteItem[]>>;

  toast: ToastNotice | null;
  showToast: (message: string) => void;
  desktopRefreshTick: number;
  renameDialogShortcutId: string | null;
  setRenameDialogShortcutId: React.Dispatch<React.SetStateAction<string | null>>;
  iconPickerShortcutId: string | null;
  setIconPickerShortcutId: React.Dispatch<React.SetStateAction<string | null>>;
  dynamicIslandExpanded: boolean;
  setDynamicIslandExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  islandActivity: IslandActivity;
  triggerIslandMood: (
    mood: IslandMood,
    opts?: { title?: string; body?: string; metaText?: string; thumbnailUrl?: string; durationMs?: number }
  ) => void;
  dismissIslandAlarm: () => void;
  snoozeIslandAlarm: (minutes?: number) => void;
  openSettingsTab: (tab: SettingsTab) => void;
  resetAllData: () => void;
}

const LauncherContext = createContext<LauncherContextValue | null>(null);

const MULTI_INSTANCE_APPS = new Set<AppId>([
  'explorer',
  'notes',
  'calculator',
  'viewer',
  'browser',
  'clock',
  'settings',
  'devcenter',
]);

export const LauncherProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [now, setNow] = useState(() => new Date());
  const [systemStatus, setSystemStatus] = useState<SystemDeviceStatus>(() =>
    readSystemDeviceStatusSync()
  );
  const [battery, setBattery] = useState<BatteryStatus>(() => {
    const initial = readSystemDeviceStatusSync();
    if (initial.source === 'android-native' && initial.batterySupported && initial.batteryLevel !== null) {
      return {
        level: initial.batteryLevel,
        charging: initial.charging,
        supported: true,
      };
    }
    return { level: 0, charging: false, supported: false };
  });
  const [online, setOnline] = useState<boolean>(() => {
    const initial = readSystemDeviceStatusSync();
    if (initial.source === 'android-native') return initial.internetValidated;
    return typeof navigator !== 'undefined' ? navigator.onLine : false;
  });
  const [sessionMode, setSessionMode] = useState<SessionMode>('loading');
  const [androidPackages, setAndroidPackages] = useState<AndroidPackageInfo[]>(() =>
    queryInstalledAndroidPackages(true)
  );
  const [lastAndroidSyncAt, setLastAndroidSyncAt] = useState<number | null>(() =>
    isNativeAndroid() ? Date.now() : null
  );
  const [invalidShortcutIds, setInvalidShortcutIds] = useState<string[]>([]);
  const [activeExternalAndroidAppId, setActiveExternalAndroidAppId] = useState<AppId | null>(null);
  const [recentAppIds, setRecentAppIds] = useState<AppId[]>(() =>
    loadStored<AppId[]>('recent_apps', ['browser', 'explorer', 'gallery', 'youtube'])
  );
  const deviceMemory = useMemo(() => getDeviceMemoryInfo(), []);

  const [userProfile, setUserProfile] = useState<UserProfile>(() =>
    loadStored('profile', DEFAULT_USER_PROFILE)
  );
  const [settings, setSettings] = useState<LauncherSettings>(() => {
    const saved = loadStored<Partial<LauncherSettings>>('settings', {});
    const freshMigrated = loadStored<boolean>('fresh_ice_v1_migrated', false);
    const blurFixV2 = loadStored<boolean>('glass_blur_always_on_v2', false);
    if (!freshMigrated) {
      saveStored('fresh_ice_v1_migrated', true);
      saveStored('glass_blur_always_on_v2', true);
      const nextSettings: LauncherSettings = {
        ...DEFAULT_SETTINGS,
        ...saved,
        theme: 'light',
        glassPreset: 'fresh-ice',
        glassBlur: DEFAULT_SETTINGS.glassBlur,
        glassOpacity: DEFAULT_SETTINGS.glassOpacity,
        glassBorderOpacity: DEFAULT_SETTINGS.glassBorderOpacity,
        glassSaturation: DEFAULT_SETTINGS.glassSaturation,
        glassTint: DEFAULT_SETTINGS.glassTint,
        transparency: true,
        showDesktopIcons: false,
        lowRamMode: false,
        uiScale: normalizeUiScale(saved.uiScale ?? DEFAULT_UI_SCALE),
        wallpaper: {
          ...DEFAULT_SETTINGS.wallpaper,
          ...(saved.wallpaper || {}),
          activeId: 'hyperdesk-wave',
        },
      };
      saveStored('settings', nextSettings);
      return nextSettings;
    }
    const nextSettings: LauncherSettings = {
      ...DEFAULT_SETTINGS,
      ...saved,
      transparency: !blurFixV2 ? true : (saved.transparency ?? true),
      lowRamMode: !blurFixV2 ? false : (saved.lowRamMode ?? false),
      glassPreset: saved.glassPreset ?? DEFAULT_SETTINGS.glassPreset,
      glassBlur: Number.isFinite(saved.glassBlur) ? Math.min(40, Math.max(0, Number(saved.glassBlur))) : DEFAULT_SETTINGS.glassBlur,
      glassOpacity: Number.isFinite(saved.glassOpacity) ? Math.min(85, Math.max(15, Number(saved.glassOpacity))) : DEFAULT_SETTINGS.glassOpacity,
      glassBorderOpacity: Number.isFinite(saved.glassBorderOpacity) ? Math.min(90, Math.max(10, Number(saved.glassBorderOpacity))) : DEFAULT_SETTINGS.glassBorderOpacity,
      glassSaturation: Number.isFinite(saved.glassSaturation) ? Math.min(220, Math.max(100, Number(saved.glassSaturation))) : DEFAULT_SETTINGS.glassSaturation,
      glassTint: saved.glassTint ?? DEFAULT_SETTINGS.glassTint,
      uiScale: normalizeUiScale(saved.uiScale ?? DEFAULT_UI_SCALE),
      wallpaper: {
        ...DEFAULT_SETTINGS.wallpaper,
        ...(saved.wallpaper || {}),
      },
    };
    if (!blurFixV2) {
      saveStored('glass_blur_always_on_v2', true);
      saveStored('settings', nextSettings);
    }
    return nextSettings;
  });
  const [quickSettings, setQuickSettings] = useState<QuickSettingsState>(() => {
    const saved = loadStored<Partial<QuickSettingsState>>('quick_settings', {});
    const freshMigrated = loadStored<boolean>('fresh_ice_qs_v1', false);
    if (!freshMigrated) {
      saveStored('fresh_ice_qs_v1', true);
      const next = { ...DEFAULT_QUICK_SETTINGS, ...saved, darkMode: false };
      saveStored('quick_settings', next);
      return next;
    }
    return { ...DEFAULT_QUICK_SETTINGS, ...saved };
  });
  const [customWallpapers, setCustomWallpapers] = useState<WallpaperItem[]>(() => {
    const stored = loadStored<WallpaperItem[]>('custom_wallpapers', []);
    return stored.filter((w) => w.src && !w.src.startsWith('blob:'));
  });
  const [shortcuts, setShortcuts] = useState<DesktopShortcut[]>(() => {
    const isLegacyAppCenter = (s: DesktopShortcut) =>
      String(s.appId) === 'appcenter' ||
      s.label.trim().toLowerCase() === 'app center' ||
      s.packageName?.toLowerCase() === 'com.artdesk.launcher.appcenter';

    const migrated = loadStored<boolean>('catalog_v2_migrated', false);
    if (!migrated) {
      saveStored('catalog_v2_migrated', true);
      saveStored('webapps_shortcuts_v1', true);
      saveStored('shortcuts', DEFAULT_SHORTCUTS);
      return DEFAULT_SHORTCUTS;
    }
    const existing = loadStored<DesktopShortcut[]>('shortcuts', DEFAULT_SHORTCUTS).filter(
      (s) => s && !isLegacyAppCenter(s)
    );
    const webAppsMigrated = loadStored<boolean>('webapps_shortcuts_v1', false);
    if (!webAppsMigrated) {
      saveStored('webapps_shortcuts_v1', true);
      const additions = DEFAULT_SHORTCUTS.filter(
        (d) =>
          (d.id === 'sc-google' || d.id === 'sc-gmail' || d.id === 'sc-webapps') &&
          !existing.some((e) => e.id === d.id || e.label === d.label)
      );
      if (additions.length > 0) {
        const merged = [...existing, ...additions];
        saveStored('shortcuts', merged);
        return merged;
      }
    }
    return existing;
  });
  const [pinnedStartIds, setPinnedStartIds] = useState<AppId[]>(() => {
    const migrated = loadStored<boolean>('pins_v2_migrated', false);
    const defaults = DESKTOP_APPS.filter((a) => a.pinnedToStart).map((a) => a.id);
    if (!migrated) {
      saveStored('pins_v2_migrated', true);
      saveStored('pinned_start', defaults);
      return defaults;
    }
    return loadStored<AppId[]>('pinned_start', defaults).filter((id) => String(id) !== 'appcenter');
  });
  const [pinnedTaskbarIds, setPinnedTaskbarIds] = useState<AppId[]>(() => {
    const migrated = loadStored<boolean>('taskbar_v2_migrated', false);
    const defaults = DESKTOP_APPS.filter((a) => a.pinnedToTaskbar).map((a) => a.id);
    if (!migrated) {
      saveStored('taskbar_v2_migrated', true);
      saveStored('pinned_taskbar', defaults);
      return defaults;
    }
    return loadStored<AppId[]>('pinned_taskbar', defaults).filter((id) => String(id) !== 'appcenter');
  });
  const [files, setFiles] = useState<FileItem[]>(() => loadStored('files', DEFAULT_FILES));
  const [notes, setNotes] = useState<NoteItem[]>(() => loadStored('notes', DEFAULT_NOTES));
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    loadStored('notifications', DEFAULT_NOTIFICATIONS)
  );

  // Restore internal ArtDesk windows safely if session persistence enabled
  const [windows, setWindows] = useState<OpenWindow[]>(() => {
    const savedSettings = loadStored<Partial<LauncherSettings>>('settings', {});
    if (savedSettings.restoreSessionOnBoot === false) return [];
    const saved = loadStored<OpenWindow[]>('open_windows', []);
    if (!Array.isArray(saved)) return [];
    const uiScale = normalizeUiScale(savedSettings.uiScale ?? DEFAULT_UI_SCALE);
    const minSize = getScaledMinWindowSize(uiScale);
    return saved
      .filter((w) => w && String(w.appId) !== 'appcenter' && w.windowKind !== 'android-compat' && DESKTOP_APPS.some((a) => a.id === w.appId))
      .map((w, idx) => {
        const isFull = Boolean(w.fullscreen || w.snapMode === 'fullscreen');
        const isMax = Boolean(w.maximized || w.snapMode === 'maximized' || isFull);
        const ws = getDesktopWorkspaceRect(
          savedSettings.taskbarSize || DEFAULT_SETTINGS.taskbarSize,
          savedSettings.showDynamicIsland ?? DEFAULT_SETTINGS.showDynamicIsland,
          uiScale,
          isFull || (Boolean(savedSettings.hideTaskbarOnMaximize) && isMax)
        );
        const minW = Math.min(minSize.width, ws.width);
        const minH = Math.min(minSize.height, ws.height);
        if (isFull || isMax) {
          return {
            ...w,
            x: ws.left,
            y: ws.top,
            width: ws.width,
            height: ws.height,
            maximized: isMax,
            fullscreen: isFull,
            state: (isFull ? 'FULLSCREEN' : 'MAXIMIZED') as OpenWindow['state'],
            snapMode: isFull ? 'fullscreen' : 'maximized',
            windowKind: 'internal' as const,
            zIndex: Math.min(70, 21 + idx),
            isClosing: false,
          };
        }
        const width = Math.min(Math.max(minW, w.width || Math.round(640 * uiScale)), ws.width);
        const height = Math.min(Math.max(minH, w.height || Math.round(440 * uiScale)), ws.height);
        const x = Math.max(0, Math.min(ws.width - Math.min(Math.round(140 * uiScale), width), w.x || Math.round(40 * uiScale)));
        const y = Math.max(ws.top, Math.min(ws.top + ws.height - Math.round(44 * uiScale), w.y || ws.top + Math.round(16 * uiScale)));
        return {
          ...w,
          x,
          y,
          width,
          height,
          fullscreen: false,
          snapMode: w.snapMode || 'none',
          windowKind: 'internal' as const,
          zIndex: Math.min(70, 21 + idx),
          isClosing: false,
        };
      });
  });

  const [activeWindowId, setActiveWindowId] = useState<string | null>(() => {
    const top = [...windows].filter((w) => !w.minimized && !w.isClosing).sort((a, b) => b.zIndex - a.zIndex)[0];
    return top ? top.id : null;
  });
  const zCounter = useRef<number>(
    windows.reduce((max, w) => Math.max(max, w.zIndex || 20), 20) + 1
  );
  const windowsRef = useRef<OpenWindow[]>(windows);
  const activeWindowIdRef = useRef<string | null>(activeWindowId);
  const closingIdsRef = useRef<Set<string>>(new Set());
  const closedIdsRef = useRef<Set<string>>(new Set());
  const closeTimersRef = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    windowsRef.current = windows;
  }, [windows]);
  useEffect(() => {
    activeWindowIdRef.current = activeWindowId;
  }, [activeWindowId]);
  useEffect(() => {
    const timers = closeTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);
  const [snapPreview, setSnapPreview] = useState<SnapMode | null>(null);
  const [windowManagerOpen, setWindowManagerOpen] = useState(false);

  const [selectedShortcutIds, setSelectedShortcutIds] = useState<string[]>([]);
  const [shortcutClipboard, setShortcutClipboard] = useState<ShortcutClipboard | null>(null);
  const [desktopHiddenByToggle, setDesktopHiddenByToggle] = useState(false);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [startSearchFocusTick, setStartSearchFocusTick] = useState(0);
  const [miniControlOpen, setMiniControlOpen] = useState(false);
  const [notificationCenterOpen, setNotificationCenterOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [desktopRefreshTick, setDesktopRefreshTick] = useState(0);
  const [renameDialogShortcutId, setRenameDialogShortcutId] = useState<string | null>(null);
  const [iconPickerShortcutId, setIconPickerShortcutId] = useState<string | null>(null);
  const [dynamicIslandExpanded, setDynamicIslandExpanded] = useState(false);
  const [altTabOpen, setAltTabOpen] = useState(false);
  const [altTabIndex, setAltTabIndex] = useState(0);

  const maxWindowsLimit = useMemo(() => {
    if (settings.lowRamMode) return Math.min(6, deviceMemory.maxWindows);
    return deviceMemory.maxWindows;
  }, [settings.lowRamMode, deviceMemory.maxWindows]);

  const prevUiScaleRef = useRef<number>(normalizeUiScale(settings.uiScale));

  // Sync Tailwind .dark class, motion preference, live Glassmorphism CSS variables, and UI scale on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (settings.animations && !settings.lowRamMode) {
      root.classList.remove('no-motion');
    } else {
      root.classList.add('no-motion');
    }
    if (settings.transparency) {
      root.classList.remove('no-blur');
    } else {
      root.classList.add('no-blur');
    }

    const rawBlur = Math.min(40, Math.max(0, Number(settings.glassBlur ?? 24)));
    // Use lighter GPU-friendly blur radius when lowRamMode is on instead of stripping glass blur completely
    const blurPx = settings.lowRamMode ? Math.min(16, rawBlur) : rawBlur;
    const opacityPct = Math.min(85, Math.max(15, Number(settings.glassOpacity ?? 50)));
    const borderPct = Math.min(90, Math.max(10, Number(settings.glassBorderOpacity ?? 62)));
    const saturatePct = Math.min(220, Math.max(100, Number(settings.glassSaturation ?? 175)));
    const tintOpt = GLASS_TINT_OPTIONS.find((t) => t.id === settings.glassTint) || GLASS_TINT_OPTIONS[0];

    const lightAlpha = (opacityPct / 100).toFixed(2);
    const lightSoftAlpha = Math.max(0.12, (opacityPct - 14) / 100).toFixed(2);
    const lightStrongAlpha = Math.min(0.92, (opacityPct + 16) / 100).toFixed(2);
    const darkAlpha = Math.min(0.88, (opacityPct + 8) / 100).toFixed(2);
    const darkSoftAlpha = Math.max(0.18, (opacityPct - 10) / 100).toFixed(2);
    const borderAlpha = (borderPct / 100).toFixed(2);
    const darkBorderAlpha = Math.min(0.55, Math.max(0.08, (borderPct * 0.42) / 100)).toFixed(2);

    root.style.setProperty('--hd-glass-blur', `${blurPx}px`);
    root.style.setProperty('--hd-glass-tile-blur', `${Math.round(blurPx * 0.72)}px`);
    root.style.setProperty('--hd-glass-saturate', `${saturatePct}%`);
    root.style.setProperty('--hd-glass-alpha', lightAlpha);
    root.style.setProperty('--hd-glass-soft-alpha', lightSoftAlpha);
    root.style.setProperty('--hd-glass-strong-alpha', lightStrongAlpha);
    root.style.setProperty('--hd-glass-dark-alpha', darkAlpha);
    root.style.setProperty('--hd-glass-dark-soft-alpha', darkSoftAlpha);
    root.style.setProperty('--hd-glass-border-alpha', borderAlpha);
    root.style.setProperty('--hd-glass-dark-border-alpha', darkBorderAlpha);
    root.style.setProperty('--hd-glass-tint-rgb', tintOpt.lightRgb);
    root.style.setProperty('--hd-glass-dark-tint-rgb', tintOpt.darkRgb);

    const uiScale = normalizeUiScale(settings.uiScale);
    const fontScale = Number.isFinite(settings.fontScale) ? Math.min(1.15, Math.max(0.9, settings.fontScale)) : 1;
    root.style.setProperty('--artdesk-ui-scale', String(uiScale));
    root.style.fontSize = `${(uiScale * fontScale * 16).toFixed(2)}px`;
  }, [
    settings.theme,
    settings.animations,
    settings.lowRamMode,
    settings.transparency,
    settings.glassBlur,
    settings.glassOpacity,
    settings.glassBorderOpacity,
    settings.glassSaturation,
    settings.glassTint,
    settings.uiScale,
    settings.fontScale,
  ]);

  // Build unified apps catalog = built-in ArtDesk apps + live Android PackageManager APKs
  const allApps = useMemo<DesktopApp[]>(() => {
    const builtInPkgs = new Set(DESKTOP_APPS.map((a) => a.packageName));
    const apkApps: DesktopApp[] = androidPackages
      .filter((pkg) => !builtInPkgs.has(pkg.packageName))
      .map((pkg) => ({
        id: `apk:${pkg.packageName}` as AppId,
        name: pkg.name,
        packageName: pkg.packageName,
        category: 'Android Apps',
        androidCategory: pkg.category || (pkg.isSystemApp ? 'System' : 'Other'),
        icon: 'grid',
        iconDataUrl: pkg.iconDataUrl,
        accent: pkg.isSystemApp ? 'from-slate-500 to-slate-700' : 'from-sky-500 to-indigo-600',
        description: `${pkg.isSystemApp ? 'Aplikasi sistem Android' : 'Aplikasi pengguna Android'} · ${pkg.packageName}`,
        version: pkg.versionName || (pkg.versionCode ? String(pkg.versionCode) : '—'),
        versionCode: pkg.versionCode,
        installedAt: pkg.installedAt,
        updatedAt: pkg.updatedAt,
        isSystemApp: Boolean(pkg.isSystemApp),
        launchable: pkg.launchable !== false,
        defaultWindowSize: { width: 520, height: 540 },
        pinnedToStart: false,
        pinnedToTaskbar: false,
        isExternalAndroid: true,
      }));
    return [...DESKTOP_APPS, ...apkApps];
  }, [androidPackages]);

  const bootCompletedRef = useRef(false);
  const lockScreenEnabledRef = useRef(settings.lockScreenEnabled);
  useEffect(() => {
    lockScreenEnabledRef.current = settings.lockScreenEnabled;
  }, [settings.lockScreenEnabled]);

  const finishBootLoading = useCallback(() => {
    if (bootCompletedRef.current) return;
    bootCompletedRef.current = true;
    setSessionMode((prev) => {
      if (prev !== 'loading') return prev;
      return lockScreenEnabledRef.current ? 'locked' : 'active';
    });
  }, []);

  // Adapt windows cleanly per window on UI scale change, viewport resize, Android rotation (landscape/portrait), or soft keyboard
  useEffect(() => {
    const applyLayout = (scaleRatio: number) => {
      const uiScale = normalizeUiScale(settings.uiScale);
      const baseWs = getDesktopWorkspaceRect(settings.taskbarSize, settings.showDynamicIsland, uiScale, false);
      const fullWs = getDesktopWorkspaceRect(settings.taskbarSize, settings.showDynamicIsland, uiScale, true);
      const minSize = getScaledMinWindowSize(uiScale);
      const isNarrow = baseWs.width < 520;
      setWindows((prev) =>
        prev.map((w) => {
          if (w.isClosing || closingIdsRef.current.has(w.id)) return w;
          const isFull = Boolean(w.fullscreen || w.snapMode === 'fullscreen');
          const isMax = Boolean(w.maximized || w.snapMode === 'maximized');
          const winWs = isFull || (Boolean(settings.hideTaskbarOnMaximize) && isMax) ? fullWs : baseWs;
          const minW = Math.min(minSize.width, winWs.width);
          const minH = Math.min(minSize.height, winWs.height);
          if (isFull || isMax || isNarrow) {
            return {
              ...w,
              x: winWs.left,
              y: winWs.top,
              width: winWs.width,
              height: winWs.height,
              maximized: isNarrow ? true : isMax,
              fullscreen: isFull,
              state: (isFull ? 'FULLSCREEN' : 'MAXIMIZED') as OpenWindow['state'],
              snapMode: isFull ? 'fullscreen' : isNarrow ? 'maximized' : w.snapMode,
            };
          }
          if (w.snapMode !== 'none' && w.snapMode !== 'center') {
            return { ...w, ...computeSnapBounds(w.snapMode, winWs, w) };
          }
          const nextRawW = scaleRatio !== 1 ? Math.round(w.width * scaleRatio) : w.width;
          const nextRawH = scaleRatio !== 1 ? Math.round(w.height * scaleRatio) : w.height;
          const width = Math.min(Math.max(minW, nextRawW), winWs.width);
          const height = Math.min(Math.max(minH, nextRawH), winWs.height);
          const centeredX = scaleRatio !== 1 ? Math.round(w.x + (w.width - width) / 2) : w.x;
          const centeredY = scaleRatio !== 1 ? Math.round(w.y + (w.height - height) / 2) : w.y;
          const visibleX = Math.min(Math.round(140 * uiScale), width);
          const x = Math.max(0, Math.min(winWs.width - visibleX, centeredX));
          const y = Math.max(winWs.top, Math.min(winWs.top + winWs.height - Math.round(44 * uiScale), centeredY));
          return {
            ...w,
            x,
            y,
            width,
            height,
            restoreBounds: w.restoreBounds
              ? {
                  x,
                  y,
                  width,
                  height,
                }
              : undefined,
          };
        })
      );
    };

    const currentScale = normalizeUiScale(settings.uiScale);
    const scaleRatio = prevUiScaleRef.current !== currentScale ? currentScale / prevUiScaleRef.current : 1;
    prevUiScaleRef.current = currentScale;
    applyLayout(scaleRatio);

    const onResize = () => applyLayout(1);
    const onOrientationChange = () => {
      window.setTimeout(() => applyLayout(1), 150);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onOrientationChange);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [settings.taskbarSize, settings.showDynamicIsland, settings.uiScale, settings.hideTaskbarOnMaximize]);

  // Persist launcher state
  useEffect(() => saveStored('profile', userProfile), [userProfile]);
  useEffect(() => saveStored('settings', settings), [settings]);
  useEffect(() => saveStored('quick_settings', quickSettings), [quickSettings]);
  useEffect(() => {
    const persistable = customWallpapers.filter((w) => !w.src.startsWith('blob:'));
    saveStored('custom_wallpapers', persistable);
  }, [customWallpapers]);
  useEffect(() => saveStored('shortcuts', shortcuts), [shortcuts]);
  useEffect(() => saveStored('pinned_start', pinnedStartIds), [pinnedStartIds]);
  useEffect(() => saveStored('pinned_taskbar', pinnedTaskbarIds), [pinnedTaskbarIds]);
  useEffect(() => saveStored('recent_apps', recentAppIds), [recentAppIds]);
  useEffect(() => saveStored('files', files), [files]);
  useEffect(() => saveStored('notes', notes), [notes]);
  useEffect(() => saveStored('notifications', notifications), [notifications]);
  // Persist ONLY internal ArtDesk windows (never unsafe external Android app state)
  useEffect(() => {
    if (!settings.restoreSessionOnBoot) {
      saveStored('open_windows', []);
      return;
    }
    const persistable = windows.filter((w) => !w.isClosing && w.windowKind === 'internal');
    saveStored('open_windows', persistable);
  }, [windows, settings.restoreSessionOnBoot]);

  // Sync native Android immersive fullscreen automatically with visible fullscreen floating windows
  useEffect(() => {
    const anyFullscreen = windows.some(
      (w) => !w.isClosing && !w.minimized && (w.fullscreen || w.snapMode === 'fullscreen')
    );
    setNativeImmersiveFullscreen(anyFullscreen);
  }, [windows]);

  // Clock ticker — pause on loading/locked (LockScreen runs its own isolated minute timer)
  useEffect(() => {
    if (sessionMode !== 'active') return;
    setNow(new Date());
    const intervalMs = settings.showSecondsInClock ? 1000 : 15000;
    const id = window.setInterval(() => {
      if (!document.hidden) setNow(new Date());
    }, intervalMs);
    const onVisible = () => {
      if (!document.hidden) setNow(new Date());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [settings.showSecondsInClock, sessionMode]);

  // Real-time native Android system status + Web API listeners (zero simulated states)
  useEffect(() => {
    let active = true;
    let prevCharging: boolean | null = null;
    let webBatteryRef: {
      level: number;
      charging: boolean;
      addEventListener?: (t: string, fn: () => void) => void;
      removeEventListener?: (t: string, fn: () => void) => void;
    } | null = null;

    const applyBatterySnapshot = (b: BatteryStatus) => {
      if (!active) return;
      if (b.supported && prevCharging === false && b.charging) {
        triggerIslandMoodRef.current?.(b.level >= 100 ? 'battery-full' : 'charging', {
          title: b.level >= 100 ? 'Baterai Penuh' : 'Mengisi Daya',
          body: `${b.level}%`,
          durationMs: 4200,
        });
      }
      if (b.supported) {
        prevCharging = b.charging;
      }
      setBattery(b);
    };

    const applySystemStatus = (next: SystemDeviceStatus) => {
      if (!active) return;
      setSystemStatus(next);
      setOnline(next.source === 'android-native' ? next.internetValidated : next.online);
      if (next.source === 'android-native') {
        if (next.batterySupported && next.batteryLevel !== null) {
          applyBatterySnapshot({
            level: next.batteryLevel,
            charging: next.charging,
            supported: true,
          });
        }
        setQuickSettings((prev) => {
          const nextWifi = next.wifiEnabled ?? prev.wifi;
          const nextCell =
            next.mobileDataEnabled !== null
              ? next.mobileDataEnabled || Boolean(next.cellularConnected)
              : next.cellularConnected ?? prev.cellular;
          const nextBt = next.bluetoothEnabled ?? prev.bluetooth;
          const nextAirplane = next.airplaneMode;
          const nextSaver = next.batterySaver ?? prev.batterySaver;
          if (
            prev.wifi === nextWifi &&
            prev.cellular === nextCell &&
            prev.bluetooth === nextBt &&
            prev.airplaneMode === nextAirplane &&
            prev.batterySaver === nextSaver
          ) {
            return prev;
          }
          return {
            ...prev,
            wifi: nextWifi,
            cellular: nextCell,
            bluetooth: nextBt,
            airplaneMode: nextAirplane,
            batterySaver: nextSaver,
          };
        });
      }
    };

    // Initial read from native bridge or browser APIs
    applySystemStatus(readSystemDeviceStatusSync());

    const unsubscribeStatus = subscribeSystemDeviceStatus(applySystemStatus);

    const onWebBatteryChange = () => {
      if (!active || isNativeAndroid() || !webBatteryRef) return;
      applyBatterySnapshot({
        level: Math.max(0, Math.min(100, Math.round(webBatteryRef.level * 100))),
        charging: Boolean(webBatteryRef.charging),
        supported: true,
      });
    };

    const refreshBattery = async () => {
      if (isNativeAndroid()) {
        const nativeSnap = readSystemDeviceStatusSync();
        if (nativeSnap.source === 'android-native') {
          applySystemStatus(nativeSnap);
          return;
        }
      }
      const b = await readBatteryStatus();
      applyBatterySnapshot(b);
    };
    void refreshBattery();

    if (!isNativeAndroid() && typeof navigator !== 'undefined') {
      const nav = navigator as Navigator & {
        getBattery?: () => Promise<NonNullable<typeof webBatteryRef>>;
      };
      if (typeof nav.getBattery === 'function') {
        nav
          .getBattery()
          .then((bat) => {
            if (!active || !bat) return;
            webBatteryRef = bat;
            onWebBatteryChange();
            bat.addEventListener?.('chargingchange', onWebBatteryChange);
            bat.addEventListener?.('levelchange', onWebBatteryChange);
          })
          .catch(() => {
            // Honest unsupported state
          });
      }
    }

    const onFocusOrVisible = () => {
      if (document.hidden) return;
      if (isNativeAndroid()) {
        applySystemStatus(readSystemDeviceStatusSync());
      } else {
        setSystemStatus((prev) => ({
          ...createDefaultSystemDeviceStatus(),
          ...prev,
          online: navigator.onLine,
          internetValidated: navigator.onLine,
          hasInternetCapability: navigator.onLine,
        }));
        setOnline(navigator.onLine);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    // Lightweight safety poll only for browser preview (native Android uses push events)
    const batteryPoll = !isNativeAndroid()
      ? window.setInterval(() => {
          if (!document.hidden) void refreshBattery();
        }, 30000)
      : null;

    return () => {
      active = false;
      unsubscribeStatus();
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      if (batteryPoll !== null) window.clearInterval(batteryPoll);
      if (webBatteryRef) {
        webBatteryRef.removeEventListener?.('chargingchange', onWebBatteryChange);
        webBatteryRef.removeEventListener?.('levelchange', onWebBatteryChange);
      }
    };
  }, []);

  const [islandActivity, setIslandActivity] = useState<IslandActivity>({ mood: 'idle', nonce: 0 });
  const islandTimerRef = useRef<number | null>(null);
  const alarmSnoozeTimerRef = useRef<number | null>(null);
  const lastIslandEventRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });
  const triggerIslandMoodRef = useRef<
    | ((
        mood: IslandMood,
        opts?: { title?: string; body?: string; metaText?: string; thumbnailUrl?: string; durationMs?: number }
      ) => void)
    | null
  >(null);

  const triggerIslandMood = useCallback(
    (
      mood: IslandMood,
      opts?: { title?: string; body?: string; metaText?: string; thumbnailUrl?: string; durationMs?: number }
    ) => {
      // Prevent duplicate identical notifications from firing repeatedly inside a short cooldown window
      const sig = `${mood}|${opts?.title ?? ''}|${opts?.body ?? ''}`;
      const now = Date.now();
      if (mood !== 'idle' && lastIslandEventRef.current.sig === sig && now - lastIslandEventRef.current.at < 2400) {
        return;
      }
      lastIslandEventRef.current = { sig, at: now };

      if (islandTimerRef.current) {
        window.clearTimeout(islandTimerRef.current);
        islandTimerRef.current = null;
      }
      setIslandActivity({
        mood,
        title: opts?.title,
        body: opts?.body,
        metaText: opts?.metaText,
        thumbnailUrl: opts?.thumbnailUrl,
        nonce: now + Math.random(),
      });
      if (opts?.durationMs && opts.durationMs > 0) {
        islandTimerRef.current = window.setTimeout(() => {
          setIslandActivity((prev) =>
            prev.mood === mood ? { mood: 'idle', nonce: Date.now() } : prev
          );
          islandTimerRef.current = null;
        }, opts.durationMs);
      }
    },
    []
  );

  triggerIslandMoodRef.current = triggerIslandMood;

  const dismissIslandAlarm = useCallback(() => {
    if (alarmSnoozeTimerRef.current) {
      window.clearTimeout(alarmSnoozeTimerRef.current);
      alarmSnoozeTimerRef.current = null;
    }
    triggerIslandMood('relieved', {
      title: 'Alarm dimatikan',
      durationMs: 2200,
    });
  }, [triggerIslandMood]);

  const snoozeIslandAlarm = useCallback(
    (minutes = 5) => {
      if (alarmSnoozeTimerRef.current) {
        window.clearTimeout(alarmSnoozeTimerRef.current);
      }
      triggerIslandMood('relieved', {
        title: `Tunda ${minutes} menit`,
        durationMs: 2200,
      });
      alarmSnoozeTimerRef.current = window.setTimeout(() => {
        triggerIslandMood('alarm', {
          title: 'Alarm berbunyi',
          body: 'Pengingat setelah ditunda',
        });
      }, minutes * 60 * 1000);
    },
    [triggerIslandMood]
  );

  useEffect(() => {
    return () => {
      if (islandTimerRef.current) window.clearTimeout(islandTimerRef.current);
      if (alarmSnoozeTimerRef.current) window.clearTimeout(alarmSnoozeTimerRef.current);
    };
  }, []);

  const showToast = useCallback((message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: String(Date.now()), message });
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const updateSettings = useCallback((patch: Partial<LauncherSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.theme && patch.theme !== prev.theme) {
        setQuickSettings((qs) => ({ ...qs, darkMode: patch.theme === 'dark' }));
      }
      return next;
    });
  }, []);

  const updateWallpaperConfig = useCallback((patch: Partial<WallpaperConfig>) => {
    setSettings((prev) => ({
      ...prev,
      wallpaper: { ...prev.wallpaper, ...patch },
    }));
  }, []);

  const updateQuickSettings = useCallback((patch: Partial<QuickSettingsState>) => {
    setQuickSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.darkMode !== undefined && patch.darkMode !== prev.darkMode) {
        setSettings((s) => ({ ...s, theme: patch.darkMode ? 'dark' : 'light' }));
      }
      return next;
    });
  }, []);

  const toggleDarkMode = useCallback(() => {
    setSettings((prev) => {
      const nextTheme = prev.theme === 'dark' ? 'light' : 'dark';
      setQuickSettings((qs) => ({ ...qs, darkMode: nextTheme === 'dark' }));
      return { ...prev, theme: nextTheme };
    });
  }, []);

  const syncAndroidPackages = useCallback(
    (showFeedback = false, event?: AndroidPackageChangeEvent | null) => {
      const native = isNativeAndroid();
      const next = queryInstalledAndroidPackages(true);
      setAndroidPackages(next);
      if (native) {
        setLastAndroidSyncAt(Date.now());
      }

      const byPkg = new Map(next.map((p) => [p.packageName, p]));

      // Refresh icons & metadata on existing apk:* shortcuts, without overwriting custom labels
      if (next.length > 0) {
        setShortcuts((prev) => {
          let changed = false;
          const updated = prev.map((s) => {
            if (!s.appId.startsWith('apk:')) return s;
            const pkgName = s.packageName || s.appId.slice(4);
            const live = byPkg.get(pkgName);
            if (!live) return s;
            const nextIcon = live.iconDataUrl || s.iconDataUrl;
            const nextLabel = !s.label || s.label === pkgName ? live.name : s.label;
            if (nextIcon !== s.iconDataUrl || nextLabel !== s.label || s.packageName !== live.packageName) {
              changed = true;
              return {
                ...s,
                packageName: live.packageName,
                iconDataUrl: nextIcon,
                label: nextLabel,
              };
            }
            return s;
          });
          return changed ? updated : prev;
        });
      }

      // Prune uninstalled apk:* entries from recent apps only on native Android
      if (native) {
        setRecentAppIds((prev) =>
          prev.filter((id) => !id.startsWith('apk:') || byPkg.has(id.slice(4)))
        );
      }

      if (showFeedback) {
        if (event?.packageName) {
          const pkgInfo = byPkg.get(event.packageName);
          const displayName = pkgInfo?.name || event.packageName;
          if (event.action === 'added') {
            showToast(`Aplikasi baru terdeteksi: ${displayName}`);
            return;
          }
          if (event.action === 'removed') {
            showToast(`Aplikasi dihapus: ${displayName}`);
            return;
          }
          if (event.action === 'updated') {
            showToast(`Aplikasi diperbarui: ${displayName}`);
            return;
          }
        }
        showToast(
          next.length > 0
            ? `Tersinkronisasi: ${next.length} aplikasi Android terdeteksi`
            : native
            ? 'Tidak ada aplikasi Android eksternal yang terdeteksi'
            : 'Mode pratinjau web: daftar APK asli aktif di APK Android NEXORA'
        );
      }
    },
    [showToast]
  );

  // Detect invalid desktop shortcuts whose Android package has been uninstalled (native Android only)
  useEffect(() => {
    if (!isNativeAndroid()) {
      setInvalidShortcutIds((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const installedSet = new Set(androidPackages.map((p) => p.packageName));
    const builtInPkgs = new Set(DESKTOP_APPS.map((a) => a.packageName));
    const missing = shortcuts
      .filter((s) => s.appId.startsWith('apk:'))
      .filter((s) => {
        const pkg = s.packageName || s.appId.slice(4);
        return !installedSet.has(pkg) && !builtInPkgs.has(pkg);
      })
      .map((s) => s.id);
    setInvalidShortcutIds(missing);
  }, [androidPackages, shortcuts]);

  const cleanupInvalidShortcuts = useCallback(() => {
    const invalidSet = new Set(invalidShortcutIds);
    if (invalidSet.size === 0) return 0;
    const count = invalidSet.size;
    setShortcuts((prev) => prev.filter((s) => !invalidSet.has(s.id)));
    setSelectedShortcutIds((prev) => prev.filter((id) => !invalidSet.has(id)));
    setInvalidShortcutIds([]);
    showToast(`${count} shortcut tidak valid telah dibersihkan`);
    return count;
  }, [invalidShortcutIds, showToast]);

  // Sync Android PackageManager, AudioManager volume, and Screen brightness on focus/resume
  useEffect(() => {
    const syncHardware = () => {
      // Returning focus to NEXORA clears active external app highlight honestly
      setActiveExternalAndroidAppId(null);
      syncAndroidPackages(false);
      const sysVol = readSystemVolume();
      const sysBri = readSystemBrightness();
      if (sysVol || sysBri !== null) {
        setQuickSettings((prev) => ({
          ...prev,
          ...(sysVol ? { volume: sysVol.volume, muted: sysVol.muted } : {}),
          ...(sysBri !== null ? { brightness: sysBri } : {}),
        }));
      }
    };
    syncHardware();
    const unsubscribePkg = subscribeAndroidPackageChanges((detail) => {
      syncAndroidPackages(true, detail);
    });
    window.addEventListener('focus', syncHardware);
    return () => {
      window.removeEventListener('focus', syncHardware);
      unsubscribePkg();
    };
  }, [syncAndroidPackages]);

  const openAndroidPanel = useCallback(
    (panel: AndroidSettingsPanel) => {
      openSystemSettingsPanel(panel, (msg) => showToast(msg));
    },
    [showToast]
  );

  const requestSystemPermissions = useCallback(() => {
    if (!isNativeAndroid()) {
      showToast('Izin sistem Android hanya berlaku di APK Android NEXORA.');
      return false;
    }
    const ok = requestAndroidSystemPermissions();
    if (!ok) {
      showToast('Tidak dapat membuka dialog izin sistem Android.');
    }
    return ok;
  }, [showToast]);

  const wallpapers = useMemo(() => [...BUILTIN_WALLPAPERS, ...customWallpapers], [customWallpapers]);

  const activeWallpaper = useMemo(
    () => wallpapers.find((w) => w.id === settings.wallpaper.activeId) || BUILTIN_WALLPAPERS[0],
    [wallpapers, settings.wallpaper.activeId]
  );

  const addCustomWallpaper = useCallback((item: WallpaperItem) => {
    setCustomWallpapers((prev) => [item, ...prev.filter((w) => w.id !== item.id)]);
  }, []);

  const removeCustomWallpaper = useCallback((id: string) => {
    setCustomWallpapers((prev) => {
      const target = prev.find((w) => w.id === id);
      if (target?.src.startsWith('blob:')) {
        URL.revokeObjectURL(target.src);
      }
      return prev.filter((w) => w.id !== id);
    });
    setSettings((prev) =>
      prev.wallpaper.activeId === id
        ? { ...prev, wallpaper: { ...prev.wallpaper, activeId: BUILTIN_WALLPAPERS[0].id } }
        : prev
    );
  }, []);

  const pushNotification = useCallback(
    (title: string, body: string, appId: AppId = 'settings') => {
      if (!settings.notificationsEnabled) return;
      const item: NotificationItem = {
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        body,
        appId,
        timestamp: Date.now(),
        read: false,
      };
      setNotifications((prev) => [item, ...prev].slice(0, 30));
      if (!quickSettings.dnd) {
        triggerIslandMood('notif', {
          title,
          body,
          durationMs: 3800,
        });
      }
      if (settings.soundEffects && !quickSettings.dnd) {
        playSubtleChime(quickSettings.volume, quickSettings.muted);
      }
    },
    [settings.notificationsEnabled, settings.soundEffects, quickSettings.volume, quickSettings.muted, quickSettings.dnd, triggerIslandMood]
  );

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);
  const clearNotifications = useCallback(() => setNotifications([]), []);
  const markNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const findNextFreeCell = useCallback((existing: DesktopShortcut[]) => {
    const occupied = new Set(existing.map((s) => `${s.col}:${s.row}`));
    const maxRows = Math.max(4, Math.floor((window.innerHeight - 130) / 104));
    for (let col = 0; col < 12; col++) {
      for (let row = 0; row < maxRows; row++) {
        if (!occupied.has(`${col}:${row}`)) return { col, row };
      }
    }
    return { col: 0, row: existing.length };
  }, []);

  const moveShortcut = useCallback((id: string, col: number, row: number) => {
    setShortcuts((prev) => {
      const clampedCol = Math.max(0, col);
      const clampedRow = Math.max(0, row);
      const taken = prev.find((s) => s.id !== id && s.col === clampedCol && s.row === clampedRow);
      if (taken) {
        const current = prev.find((s) => s.id === id);
        if (!current) return prev;
        return prev.map((s) => {
          if (s.id === id) return { ...s, col: clampedCol, row: clampedRow };
          if (s.id === taken.id) return { ...s, col: current.col, row: current.row };
          return s;
        });
      }
      return prev.map((s) => (s.id === id ? { ...s, col: clampedCol, row: clampedRow } : s));
    });
  }, []);

  const addShortcut = useCallback(
    (
      appId: AppId,
      label?: string,
      meta?: Partial<
        Pick<
          DesktopShortcut,
          'icon' | 'accent' | 'customTargetPath' | 'winContainerId' | 'winAppName' | 'iconDataUrl' | 'packageName'
        >
      >
    ) => {
      const app = allApps.find((a) => a.id === appId);
      if (!app) return;
      let duplicated = false;
      setShortcuts((prev) => {
        const exists = prev.some(
          (s) =>
            s.appId === appId &&
            (s.customTargetPath || '') === (meta?.customTargetPath || '') &&
            (s.winContainerId || '') === (meta?.winContainerId || '')
        );
        if (exists) {
          duplicated = true;
          return prev;
        }
        const cell = findNextFreeCell(prev);
        return [
          ...prev,
          {
            id: `sc-${appId.replace(/[:.]/g, '-')}-${Date.now()}`,
            appId,
            label: label || app.name,
            icon: meta?.icon || app.icon,
            accent: meta?.accent || app.accent,
            iconDataUrl: meta?.iconDataUrl || app.iconDataUrl,
            packageName: meta?.packageName || app.packageName,
            col: cell.col,
            row: cell.row,
            customTargetPath: meta?.customTargetPath,
            winContainerId: meta?.winContainerId,
            winAppName: meta?.winAppName,
          },
        ];
      });
      if (!settings.showDesktopIcons) {
        setSettings((prev) => ({ ...prev, showDesktopIcons: true }));
      }
      if (duplicated) {
        showToast(`"${label || app.name}" sudah ada di desktop`);
      } else {
        showToast(`Ditambahkan "${label || app.name}" ke desktop`);
      }
    },
    [allApps, findNextFreeCell, settings.showDesktopIcons, showToast]
  );

  const removeShortcut = useCallback(
    (id: string) => {
      const removed = shortcuts.find((s) => s.id === id);
      setShortcuts((prev) => prev.filter((s) => s.id !== id));
      setSelectedShortcutIds((prev) => prev.filter((x) => x !== id));
      triggerIslandMood('angry', {
        title: removed ? `${removed.label} dihapus` : 'Shortcut dihapus',
        durationMs: 3400,
      });
      showToast('Shortcut removed (app remains installed)');
    },
    [shortcuts, showToast, triggerIslandMood]
  );

  const renameShortcut = useCallback((id: string, label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    setShortcuts((prev) => prev.map((s) => (s.id === id ? { ...s, label: trimmed } : s)));
  }, []);

  const customizeShortcutIcon = useCallback((id: string, icon: IconGlyph, accent: string) => {
    setShortcuts((prev) => prev.map((s) => (s.id === id ? { ...s, icon, accent } : s)));
  }, []);

  const autoArrangeShortcuts = useCallback(() => {
    setShortcuts((prev) => {
      const maxRows = Math.max(3, Math.floor((window.innerHeight - 130) / 104));
      return prev.map((s, idx) => ({
        ...s,
        col: Math.floor(idx / maxRows),
        row: idx % maxRows,
      }));
    });
    showToast('Desktop icons arranged');
  }, [showToast]);

  const refreshDesktop = useCallback(() => {
    setDesktopRefreshTick((t) => t + 1);
    setSelectedShortcutIds([]);
    setContextMenu(null);
    showToast('Desktop refreshed');
  }, [showToast]);

  const copySelectedShortcuts = useCallback(() => {
    if (selectedShortcutIds.length === 0) return;
    const items = shortcuts.filter((s) => selectedShortcutIds.includes(s.id));
    setShortcutClipboard({ mode: 'copy', items });
    showToast(`Copied ${items.length} shortcut${items.length > 1 ? 's' : ''}`);
  }, [selectedShortcutIds, shortcuts, showToast]);

  const cutSelectedShortcuts = useCallback(() => {
    if (selectedShortcutIds.length === 0) return;
    const items = shortcuts.filter((s) => selectedShortcutIds.includes(s.id));
    setShortcutClipboard({ mode: 'cut', items });
    showToast(`Cut ${items.length} shortcut${items.length > 1 ? 's' : ''}`);
  }, [selectedShortcutIds, shortcuts, showToast]);

  const pasteShortcuts = useCallback(() => {
    if (!shortcutClipboard || shortcutClipboard.items.length === 0) return;
    if (shortcutClipboard.mode === 'cut') {
      setShortcuts((prev) => {
        const next = [...prev];
        for (const item of shortcutClipboard.items) {
          const idx = next.findIndex((s) => s.id === item.id);
          if (idx >= 0) {
            const cell = findNextFreeCell(next.filter((s) => s.id !== item.id));
            next[idx] = { ...next[idx], col: cell.col, row: cell.row };
          }
        }
        return next;
      });
      setShortcutClipboard(null);
      showToast('Moved shortcuts');
      return;
    }
    setShortcuts((prev) => {
      const next = [...prev];
      for (const item of shortcutClipboard.items) {
        const cell = findNextFreeCell(next);
        next.push({
          ...item,
          id: `sc-${item.appId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          label: `${item.label} Copy`,
          col: cell.col,
          row: cell.row,
        });
      }
      return next;
    });
    showToast('Pasted shortcuts');
  }, [shortcutClipboard, findNextFreeCell, showToast]);

  const selectAllShortcuts = useCallback(() => {
    setSelectedShortcutIds(shortcuts.map((s) => s.id));
  }, [shortcuts]);

  const togglePinStart = useCallback((appId: AppId) => {
    setPinnedStartIds((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId]
    );
  }, []);

  const togglePinTaskbar = useCallback((appId: AppId) => {
    setPinnedTaskbarIds((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId]
    );
  }, []);

  // ---------- Window Manager Operations ----------
  const pickTopVisibleWindowId = useCallback((list: OpenWindow[], excludeId?: string): string | null => {
    const top = [...list]
      .filter(
        (w) =>
          w.id !== excludeId &&
          !w.minimized &&
          !w.isClosing &&
          !closingIdsRef.current.has(w.id) &&
          !closedIdsRef.current.has(w.id)
      )
      .sort((a, b) => b.zIndex - a.zIndex)[0];
    return top ? top.id : null;
  }, []);

  const normalizeWindowZ = useCallback((list: OpenWindow[], bringId?: string): OpenWindow[] => {
    const sorted = [...list].sort((a, b) => a.zIndex - b.zIndex);
    const map = new Map<string, number>();
    let cursor = 20;
    for (const w of sorted) {
      if (bringId && w.id === bringId) continue;
      map.set(w.id, cursor);
      cursor += 1;
    }
    if (bringId) {
      map.set(bringId, cursor);
      cursor += 1;
    }
    zCounter.current = Math.min(72, cursor);
    return list.map((w) => (map.has(w.id) ? { ...w, zIndex: map.get(w.id)! } : w));
  }, []);

  const focusWindow = useCallback(
    (id: string) => {
      if (closingIdsRef.current.has(id) || closedIdsRef.current.has(id)) return;
      const target = windowsRef.current.find((w) => w.id === id && !w.isClosing);
      if (!target) return;
      try {
        window.ArtDeskBridge?.focusFloatingWebView?.(id);
        window.ArtDeskBridge?.focusNativeAppWindow?.(id);
      } catch {
        // Ignore bridge unavailability
      }
      const nextBase = windowsRef.current.map((w) =>
        w.id === id && !w.isClosing
          ? {
              ...w,
              minimized: false,
              state: (w.fullscreen
                ? 'FULLSCREEN'
                : w.maximized
                ? 'MAXIMIZED'
                : 'OPEN') as OpenWindow['state'],
            }
          : w
      );
      let nextWindows: OpenWindow[];
      if (zCounter.current >= 68) {
        nextWindows = normalizeWindowZ(nextBase, id);
      } else {
        zCounter.current += 1;
        const z = zCounter.current;
        nextWindows = nextBase.map((w) => (w.id === id && !w.isClosing ? { ...w, zIndex: z } : w));
      }
      windowsRef.current = nextWindows;
      setWindows(nextWindows);
      activeWindowIdRef.current = id;
      setActiveWindowId(id);
      setDesktopHiddenByToggle(false);
      setWindowManagerOpen(false);
    },
    [normalizeWindowZ]
  );

  const sendWindowToBack = useCallback(
    (id: string) => {
      if (closingIdsRef.current.has(id) || closedIdsRef.current.has(id)) return;
      const current = windowsRef.current;
      if (!current.some((w) => w.id === id && !w.isClosing)) return;
      const minZ = current.reduce((min, w) => Math.min(min, w.zIndex), 20);
      const updated = current.map((w) =>
        w.id === id ? { ...w, zIndex: Math.max(10, minZ - 1) } : w
      );
      windowsRef.current = updated;
      setWindows(updated);
      const nextActive = pickTopVisibleWindowId(updated);
      activeWindowIdRef.current = nextActive;
      setActiveWindowId(nextActive);
    },
    [pickTopVisibleWindowId]
  );

  const openApp = useCallback(
    (appId: AppId, payload?: OpenWindow['payload'], options?: { forceNew?: boolean }) => {
      const app = allApps.find((a) => a.id === appId);
      if (!app) {
        if (appId.startsWith('apk:')) {
          const pkg = appId.slice(4);
          showToast(`Aplikasi Android (${pkg}) tidak ditemukan. Mungkin sudah dihapus dari perangkat.`);
        }
        return;
      }

      setStartMenuOpen(false);
      setMiniControlOpen(false);
      setNotificationCenterOpen(false);
      setWindowManagerOpen(false);
      setContextMenu(null);
      setDesktopHiddenByToggle(false);
      setRecentAppIds((prev) => [appId, ...prev.filter((id) => id !== appId)].slice(0, 8));

      const isAndroidCompat = app.category === 'Android Apps';

      // For real installed Android apps on native Android APK, launch directly via Android Intent
      // (Freeform when supported, otherwise normal fullscreen) — never open a fake window.
      if (isAndroidCompat && app.isExternalAndroid && !payload?.showAndroidDetails && isNativeAndroid()) {
        const caps = getAndroidLaunchCapabilities();
        let result = caps.freeform
          ? launchAndroidPackageBestMode(app.packageName, 'freeform', {
              x: 90,
              y: 90,
              width: 520,
              height: 700,
              windowId: `android-${app.packageName}`,
            })
          : 'failed';
        if (result !== 'freeform') {
          result = launchAndroidPackageBestMode(app.packageName, 'fullscreen');
        }
        if (result === 'freeform' || result === 'native-fullscreen' || result === 'split-screen') {
          setActiveExternalAndroidAppId(app.id);
          return;
        }
        showToast(`Gagal membuka ${app.name}. Membuka detail aplikasi Android.`);
      }

      const prev = windowsRef.current;
      const requestedUrlKey = normalizeWebsiteKey(payload?.url);
      const isWebsiteLaunch = WEBSITE_BROWSER_APP_IDS.has(appId) && Boolean(requestedUrlKey);
      const allowMultiple = Boolean(
        options?.forceNew || (!isWebsiteLaunch && MULTI_INSTANCE_APPS.has(appId))
      );
      const existing = !allowMultiple
        ? prev.find((w) => {
            if (
              w.isClosing ||
              closingIdsRef.current.has(w.id) ||
              closedIdsRef.current.has(w.id)
            ) {
              return false;
            }
            if (isWebsiteLaunch && requestedUrlKey) {
              const winUrl =
                w.payload?.url ||
                (w.appId === 'youtube' ? 'https://www.youtube.com/' : undefined);
              return (
                WEBSITE_BROWSER_APP_IDS.has(w.appId) &&
                normalizeWebsiteKey(winUrl) === requestedUrlKey
              );
            }
            return w.appId === appId;
          })
        : undefined;

      zCounter.current += 1;
      const z = zCounter.current;

      if (existing) {
        try {
          window.ArtDeskBridge?.focusFloatingWebView?.(existing.id);
          window.ArtDeskBridge?.focusNativeAppWindow?.(existing.id);
        } catch {
          // Ignore bridge unavailability
        }
        const updatedBase = prev.map((w) =>
          w.id === existing.id
            ? {
                ...w,
                minimized: false,
                state: (w.fullscreen
                  ? 'FULLSCREEN'
                  : w.maximized
                  ? 'MAXIMIZED'
                  : 'OPEN') as OpenWindow['state'],
                payload: payload ?? w.payload,
              }
            : w
        );
        const updated =
          zCounter.current >= 68
            ? normalizeWindowZ(updatedBase, existing.id)
            : updatedBase.map((w) => (w.id === existing.id ? { ...w, zIndex: z } : w));
        windowsRef.current = updated;
        setWindows(updated);
        activeWindowIdRef.current = existing.id;
        setActiveWindowId(existing.id);
        return;
      }

      const activeCount = prev.filter(
        (w) => !w.isClosing && !closingIdsRef.current.has(w.id)
      ).length;
      if (activeCount >= maxWindowsLimit) {
        showToast(
          `Window limit reached (${maxWindowsLimit}) for ${deviceMemory.ramGb} GB RAM profile. Close a window to open another.`
        );
        return;
      }

      const uiScale = normalizeUiScale(settings.uiScale);
      const ws = getDesktopWorkspaceRect(settings.taskbarSize, settings.showDynamicIsland, uiScale);
      const minSize = getScaledMinWindowSize(uiScale);
      const isSmallScreen = ws.width < 520;
      const targetW = Math.round(app.defaultWindowSize.width * uiScale);
      const targetH = Math.round(app.defaultWindowSize.height * uiScale);
      const width = Math.min(
        targetW,
        Math.max(Math.min(minSize.width, ws.width), ws.width - Math.round(24 * uiScale))
      );
      const height = Math.min(
        targetH,
        Math.max(Math.min(minSize.height, ws.height), ws.height - Math.round(20 * uiScale))
      );
      const cascade = (activeCount % 6) * Math.round(28 * uiScale);
      const x = isSmallScreen
        ? 0
        : Math.max(
            Math.round(8 * uiScale),
            Math.min(ws.width - width - Math.round(8 * uiScale), Math.round((ws.width - width) / 2) + cascade - Math.round(40 * uiScale))
          );
      const y = isSmallScreen
        ? ws.top
        : Math.max(
            ws.top + Math.round(4 * uiScale),
            Math.min(ws.top + ws.height - height - Math.round(8 * uiScale), ws.top + Math.round((ws.height - height) / 2) + cascade - Math.round(32 * uiScale))
          );

      const sameAppCount = prev.filter(
        (w) => w.appId === appId && !w.isClosing && !closingIdsRef.current.has(w.id)
      ).length;
      const baseTitle = payload?.title?.trim() || app.name;
      const title = payload?.title?.trim()
        ? baseTitle
        : sameAppCount > 0
        ? `${app.name} (${sameAppCount + 1})`
        : app.name;

      const newWin: OpenWindow = {
        id: `win-${appId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        appId,
        title,
        x,
        y,
        width,
        height,
        minimized: false,
        maximized: isSmallScreen,
        fullscreen: false,
        state: isSmallScreen ? 'MAXIMIZED' : 'OPEN',
        snapMode: isSmallScreen ? 'maximized' : 'none',
        restoreBounds: { x, y, width, height },
        windowKind: isAndroidCompat ? 'android-compat' : 'internal',
        zIndex: Math.min(72, z),
        payload,
      };
      const next = zCounter.current >= 68 ? normalizeWindowZ([...prev, newWin], newWin.id) : [...prev, newWin];
      windowsRef.current = next;
      setWindows(next);
      activeWindowIdRef.current = newWin.id;
      setActiveWindowId(newWin.id);
    },
    [allApps, settings.taskbarSize, settings.showDynamicIsland, settings.uiScale, maxWindowsLimit, deviceMemory.ramGb, showToast, normalizeWindowZ]
  );

  const openSettingsTab = useCallback(
    (tab: SettingsTab) => {
      openApp('settings', { settingsTab: tab });
    },
    [openApp]
  );

  const closeWindow = useCallback(
    (id: string) => {
      if (!id || closedIdsRef.current.has(id)) return;
      const exists = windowsRef.current.some((w) => w.id === id);
      if (!exists) return;

      closingIdsRef.current.add(id);
      closedIdsRef.current.add(id);

      const existingTimer = closeTimersRef.current.get(id);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        closeTimersRef.current.delete(id);
      }

      try {
        window.ArtDeskBridge?.closeFloatingWebView?.(id);
        window.ArtDeskBridge?.closeNativeAppWindow?.(id);
      } catch {
        // Ignore bridge unavailability
      }

      clearBrowserSessionStorageForWindow(id);

      const remaining = windowsRef.current.filter((w) => w.id !== id);
      windowsRef.current = remaining;
      setWindows(remaining);
      saveStored(
        'open_windows',
        settings.restoreSessionOnBoot
          ? remaining.filter((w) => !w.isClosing && w.windowKind === 'internal')
          : []
      );
      closingIdsRef.current.delete(id);

      const nextActive =
        activeWindowIdRef.current === id
          ? pickTopVisibleWindowId(remaining)
          : activeWindowIdRef.current;
      activeWindowIdRef.current = nextActive;
      setActiveWindowId(nextActive);
    },
    [settings.restoreSessionOnBoot, pickTopVisibleWindowId]
  );

  const closeAllWindows = useCallback(() => {
    closeTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    closeTimersRef.current.clear();
    const current = windowsRef.current;
    for (const w of current) {
      closedIdsRef.current.add(w.id);
      closingIdsRef.current.delete(w.id);
      clearBrowserSessionStorageForWindow(w.id);
      try {
        window.ArtDeskBridge?.closeFloatingWebView?.(w.id);
        window.ArtDeskBridge?.closeNativeAppWindow?.(w.id);
      } catch {
        // Ignore bridge unavailability
      }
    }
    windowsRef.current = [];
    setWindows([]);
    saveStored('open_windows', []);
    activeWindowIdRef.current = null;
    setActiveWindowId(null);
    setWindowManagerOpen(false);
    showToast('Closed all windows');
  }, [showToast]);

  const closeActiveWindow = useCallback(() => {
    const id = activeWindowIdRef.current;
    if (id) closeWindow(id);
  }, [closeWindow]);

  const minimizeWindow = useCallback(
    (id: string) => {
      if (closingIdsRef.current.has(id) || closedIdsRef.current.has(id)) return;
      const current = windowsRef.current;
      if (!current.some((w) => w.id === id && !w.isClosing)) return;
      const updated = current.map((w) =>
        w.id === id ? { ...w, minimized: true, state: 'MINIMIZED' as OpenWindow['state'] } : w
      );
      windowsRef.current = updated;
      setWindows(updated);
      const nextActive = pickTopVisibleWindowId(updated);
      activeWindowIdRef.current = nextActive;
      setActiveWindowId(nextActive);
    },
    [pickTopVisibleWindowId]
  );

  const minimizeAllWindows = useCallback(() => {
    const updated = windowsRef.current.map((w) =>
      w.isClosing ? w : { ...w, minimized: true, state: 'MINIMIZED' as OpenWindow['state'] }
    );
    windowsRef.current = updated;
    setWindows(updated);
    activeWindowIdRef.current = null;
    setActiveWindowId(null);
    setDesktopHiddenByToggle(true);
    setWindowManagerOpen(false);
  }, []);

  const restoreAllWindows = useCallback(() => {
    const restored = windowsRef.current.map((w) =>
      w.isClosing
        ? w
        : {
            ...w,
            minimized: false,
            state: (w.maximized ? 'MAXIMIZED' : 'OPEN') as OpenWindow['state'],
          }
    );
    windowsRef.current = restored;
    setWindows(restored);
    const nextActive = pickTopVisibleWindowId(restored);
    activeWindowIdRef.current = nextActive;
    setActiveWindowId(nextActive);
    setDesktopHiddenByToggle(false);
    setWindowManagerOpen(false);
  }, [pickTopVisibleWindowId]);

  const snapWindow = useCallback(
    (id: string, mode: SnapMode | 'restore') => {
      if (closingIdsRef.current.has(id) || closedIdsRef.current.has(id)) return;
      const current = windowsRef.current;
      if (!current.some((w) => w.id === id && !w.isClosing)) return;
      const hideBar =
        mode === 'fullscreen' || (Boolean(settings.hideTaskbarOnMaximize) && mode === 'maximized');
      const ws = getDesktopWorkspaceRect(
        settings.taskbarSize,
        settings.showDynamicIsland,
        settings.uiScale,
        hideBar
      );
      zCounter.current += 1;
      const z = Math.min(72, zCounter.current);
      const updatedBase = current.map((w) => {
        if (w.id !== id || w.isClosing) return w;
        const nextRestore =
          w.snapMode === 'none' && !w.maximized && !w.fullscreen
            ? { x: w.x, y: w.y, width: w.width, height: w.height }
            : w.restoreBounds || { x: w.x, y: w.y, width: w.width, height: w.height };
        const bounds = computeSnapBounds(mode, ws, { ...w, restoreBounds: nextRestore });
        const isFull = mode === 'fullscreen';
        const isMax = mode === 'maximized' || isFull;
        return {
          ...w,
          ...bounds,
          minimized: false,
          maximized: isMax,
          fullscreen: isFull,
          state: (isFull ? 'FULLSCREEN' : isMax ? 'MAXIMIZED' : 'OPEN') as OpenWindow['state'],
          snapMode: mode === 'restore' ? 'none' : mode,
          restoreBounds: nextRestore,
          zIndex: z,
        };
      });
      const updated = zCounter.current >= 68 ? normalizeWindowZ(updatedBase, id) : updatedBase;
      windowsRef.current = updated;
      setWindows(updated);
      activeWindowIdRef.current = id;
      setActiveWindowId(id);
    },
    [settings.taskbarSize, settings.showDynamicIsland, settings.uiScale, settings.hideTaskbarOnMaximize, normalizeWindowZ]
  );

  const toggleMaximizeWindow = useCallback(
    (id: string) => {
      if (closingIdsRef.current.has(id) || closedIdsRef.current.has(id)) return;
      const target = windowsRef.current.find((w) => w.id === id && !w.isClosing);
      if (!target) return;
      if (target.fullscreen || target.snapMode === 'fullscreen') {
        snapWindow(id, 'maximized');
      } else if (target.maximized || target.snapMode === 'maximized') {
        snapWindow(id, 'restore');
      } else {
        snapWindow(id, 'maximized');
      }
    },
    [snapWindow]
  );

  const toggleFullscreenWindow = useCallback(
    (id: string) => {
      if (closingIdsRef.current.has(id) || closedIdsRef.current.has(id)) return;
      const target = windowsRef.current.find((w) => w.id === id && !w.isClosing);
      if (!target) return;
      if (target.fullscreen || target.snapMode === 'fullscreen') {
        snapWindow(id, target.restoreBounds ? 'restore' : 'maximized');
      } else {
        snapWindow(id, 'fullscreen');
      }
    },
    [snapWindow]
  );

  const updateWindowBounds = useCallback(
    (
      id: string,
      bounds: Partial<
        Pick<OpenWindow, 'x' | 'y' | 'width' | 'height' | 'snapMode' | 'maximized' | 'fullscreen' | 'restoreBounds'>
      >
    ) => {
      if (closingIdsRef.current.has(id) || closedIdsRef.current.has(id)) return;
      const current = windowsRef.current;
      if (!current.some((w) => w.id === id && !w.isClosing)) return;
      const updated = current.map((w) =>
        w.id === id && !w.isClosing ? { ...w, ...bounds } : w
      );
      windowsRef.current = updated;
      setWindows(updated);
    },
    []
  );

  const showDesktop = useCallback(() => {
    setStartMenuOpen(false);
    setNotificationCenterOpen(false);
    setWindowManagerOpen(false);
    setContextMenu(null);
    const current = windowsRef.current;
    const anyVisible = current.some((w) => !w.minimized && !w.isClosing);
    if (anyVisible) {
      const minimized = current.map((w) => (w.isClosing ? w : { ...w, minimized: true }));
      windowsRef.current = minimized;
      setWindows(minimized);
      activeWindowIdRef.current = null;
      setActiveWindowId(null);
      setDesktopHiddenByToggle(true);
      return;
    }
    const restored = current.map((w) => (w.isClosing ? w : { ...w, minimized: false }));
    windowsRef.current = restored;
    setWindows(restored);
    const nextActive = pickTopVisibleWindowId(restored);
    activeWindowIdRef.current = nextActive;
    setActiveWindowId(nextActive);
    setDesktopHiddenByToggle(false);
  }, [pickTopVisibleWindowId]);

  const cycleAltTab = useCallback(
    (direction: 1 | -1 = 1) => {
      const live = windows.filter((w) => !w.isClosing);
      if (live.length === 0) return;
      setAltTabOpen(true);
      setAltTabIndex((prev) => {
        if (!altTabOpen) return live.length > 1 ? 1 : 0;
        return (prev + direction + live.length) % live.length;
      });
    },
    [windows, altTabOpen]
  );

  const confirmAltTab = useCallback(() => {
    const ordered = [...windows].filter((w) => !w.isClosing).sort((a, b) => b.zIndex - a.zIndex);
    const chosen = ordered[altTabIndex] || ordered[0];
    if (chosen) focusWindow(chosen.id);
    setAltTabOpen(false);
  }, [windows, altTabIndex, focusWindow]);

  const cancelAltTab = useCallback(() => setAltTabOpen(false), []);

  const openStartWithSearch = useCallback(() => {
    setNotificationCenterOpen(false);
    setWindowManagerOpen(false);
    setContextMenu(null);
    setStartMenuOpen(true);
    setStartSearchFocusTick((n) => n + 1);
  }, []);

  const openContextMenu = useCallback((x: number, y: number, entries: ContextMenuEntry[]) => {
    setContextMenu({ x, y, entries });
  }, []);

  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  const updateUserProfile = useCallback((patch: Partial<UserProfile>) => {
    setUserProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  const signOut = useCallback(() => {
    setStartMenuOpen(false);
    setNotificationCenterOpen(false);
    setWindowManagerOpen(false);
    setContextMenu(null);
    setSessionMode('signed-out');
  }, []);

  const signIn = useCallback((name?: string, email?: string) => {
    if (name?.trim()) {
      setUserProfile((prev) => ({
        ...prev,
        name: name.trim(),
        email: email?.trim() || prev.email,
      }));
    }
    setSessionMode('active');
  }, []);

  const restartLauncher = useCallback(() => {
    setStartMenuOpen(false);
    setNotificationCenterOpen(false);
    setWindowManagerOpen(false);
    setContextMenu(null);
    setSessionMode('restarting');
    window.setTimeout(() => {
      setSelectedShortcutIds([]);
      setSessionMode(settings.lockScreenEnabled ? 'locked' : 'active');
    }, 1000);
  }, [settings.lockScreenEnabled]);

  const shutdownLauncher = useCallback(() => {
    setStartMenuOpen(false);
    setNotificationCenterOpen(false);
    setWindowManagerOpen(false);
    setContextMenu(null);
    setSessionMode('shutdown');
  }, []);

  const resetAllData = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    setQuickSettings(DEFAULT_QUICK_SETTINGS);
    setShortcuts(DEFAULT_SHORTCUTS);
    setFiles(DEFAULT_FILES);
    setNotes(DEFAULT_NOTES);
    setNotifications(DEFAULT_NOTIFICATIONS);
    setWindows([]);
    setActiveWindowId(null);
    setPinnedStartIds(DESKTOP_APPS.filter((a) => a.pinnedToStart).map((a) => a.id));
    setPinnedTaskbarIds(DESKTOP_APPS.filter((a) => a.pinnedToTaskbar).map((a) => a.id));
    setCustomWallpapers([]);
    setUserProfile(DEFAULT_USER_PROFILE);
    showToast('NEXORA reset to default layout');
  }, [showToast]);

  // Global keyboard shortcuts (Tahap 1 + Tahap 2)
  useEffect(() => {
    let metaDown = false;
    let metaComboUsed = false;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (sessionMode !== 'active') return;

      if (e.key === 'Meta') {
        metaDown = true;
        metaComboUsed = false;
        return;
      }
      if (metaDown) {
        metaComboUsed = true;
      }

      if (altTabOpen) {
        if (e.key === 'ArrowRight' || (e.altKey && e.key === 'Tab' && !e.shiftKey)) {
          e.preventDefault();
          cycleAltTab(1);
          return;
        }
        if (e.key === 'ArrowLeft' || (e.altKey && e.key === 'Tab' && e.shiftKey)) {
          e.preventDefault();
          cycleAltTab(-1);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          confirmAltTab();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          cancelAltTab();
          return;
        }
      }

      if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (windowManagerOpen) {
          setWindowManagerOpen(false);
          return;
        }
        if (startMenuOpen) {
          setStartMenuOpen(false);
          return;
        }
        if (notificationCenterOpen) {
          setNotificationCenterOpen(false);
          return;
        }
        if (dynamicIslandExpanded) {
          setDynamicIslandExpanded(false);
          return;
        }
        if (activeWindowId) {
          const active = windows.find((w) => w.id === activeWindowId);
          if (active && (active.fullscreen || active.snapMode === 'fullscreen')) {
            e.preventDefault();
            toggleFullscreenWindow(activeWindowId);
            return;
          }
        }
      }

      if (e.key === 'F11' && activeWindowId && !isEditing) {
        e.preventDefault();
        toggleFullscreenWindow(activeWindowId);
        return;
      }

      // Meta / Win combos
      if (e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'e') {
          e.preventDefault();
          openApp('explorer');
          return;
        }
        if (lower === 'd') {
          e.preventDefault();
          showDesktop();
          return;
        }
        if (lower === 'l') {
          e.preventDefault();
          setSessionMode('locked');
          return;
        }
        if (activeWindowId) {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            snapWindow(activeWindowId, 'left');
            return;
          }
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            snapWindow(activeWindowId, 'right');
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            snapWindow(activeWindowId, 'maximized');
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            const active = windows.find((w) => w.id === activeWindowId);
            if (active && (active.maximized || active.snapMode !== 'none')) {
              snapWindow(activeWindowId, 'restore');
            } else {
              minimizeWindow(activeWindowId);
            }
            return;
          }
        }
      }

      if (e.ctrlKey && e.key === 'Escape') {
        e.preventDefault();
        setStartMenuOpen((prev) => !prev);
        return;
      }

      if (e.altKey && e.key === 'Tab') {
        e.preventDefault();
        cycleAltTab(e.shiftKey ? -1 : 1);
        return;
      }
      if (e.altKey && e.key === 'F4') {
        e.preventDefault();
        closeActiveWindow();
        return;
      }

      if (!isEditing && !activeWindowId && (e.ctrlKey || e.metaKey)) {
        const lower = e.key.toLowerCase();
        if (lower === 'a') {
          e.preventDefault();
          selectAllShortcuts();
        } else if (lower === 'c') {
          e.preventDefault();
          copySelectedShortcuts();
        } else if (lower === 'x') {
          e.preventDefault();
          cutSelectedShortcuts();
        } else if (lower === 'v') {
          e.preventDefault();
          pasteShortcuts();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Meta') {
        if (metaDown && !metaComboUsed && sessionMode === 'active') {
          setStartMenuOpen((prev) => !prev);
        }
        metaDown = false;
        metaComboUsed = false;
      }
      if (e.key === 'Alt' && altTabOpen) {
        confirmAltTab();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    sessionMode,
    altTabOpen,
    contextMenu,
    windowManagerOpen,
    startMenuOpen,
    notificationCenterOpen,
    dynamicIslandExpanded,
    activeWindowId,
    windows,
    openApp,
    showDesktop,
    snapWindow,
    toggleFullscreenWindow,
    minimizeWindow,
    cycleAltTab,
    closeActiveWindow,
    selectAllShortcuts,
    copySelectedShortcuts,
    cutSelectedShortcuts,
    pasteShortcuts,
    confirmAltTab,
    cancelAltTab,
  ]);

  const value: LauncherContextValue = {
    apps: allApps,
    androidPackages,
    lastAndroidSyncAt,
    invalidShortcutIds,
    cleanupInvalidShortcuts,
    activeExternalAndroidAppId,
    syncAndroidPackages,
    recentAppIds,
    now,
    battery,
    online,
    systemStatus,
    requestSystemPermissions,
    deviceMemory,
    maxWindowsLimit,
    sessionMode,
    setSessionMode,
    finishBootLoading,
    userProfile,
    updateUserProfile,
    signOut,
    signIn,
    restartLauncher,
    shutdownLauncher,
    settings,
    updateSettings,
    updateWallpaperConfig,
    quickSettings,
    updateQuickSettings,
    toggleDarkMode,
    openAndroidPanel,
    wallpapers,
    activeWallpaper,
    addCustomWallpaper,
    removeCustomWallpaper,
    shortcuts,
    selectedShortcutIds,
    setSelectedShortcutIds,
    moveShortcut,
    addShortcut,
    removeShortcut,
    renameShortcut,
    customizeShortcutIcon,
    autoArrangeShortcuts,
    refreshDesktop,
    copySelectedShortcuts,
    cutSelectedShortcuts,
    pasteShortcuts,
    selectAllShortcuts,
    shortcutClipboard,
    pinnedStartIds,
    pinnedTaskbarIds,
    togglePinStart,
    togglePinTaskbar,
    windows,
    activeWindowId,
    snapPreview,
    setSnapPreview,
    windowManagerOpen,
    setWindowManagerOpen,
    openApp,
    closeWindow,
    closeAllWindows,
    closeActiveWindow,
    focusWindow,
    sendWindowToBack,
    minimizeWindow,
    minimizeAllWindows,
    restoreAllWindows,
    toggleMaximizeWindow,
    toggleFullscreenWindow,
    snapWindow,
    updateWindowBounds,
    showDesktop,
    desktopHiddenByToggle,
    cycleAltTab,
    altTabOpen,
    altTabIndex,
    setAltTabIndex,
    confirmAltTab,
    cancelAltTab,
    startMenuOpen,
    setStartMenuOpen,
    startSearchFocusTick,
    openStartWithSearch,
    miniControlOpen,
    setMiniControlOpen,
    notificationCenterOpen,
    setNotificationCenterOpen,
    contextMenu,
    openContextMenu,
    closeContextMenu,
    notifications,
    pushNotification,
    dismissNotification,
    clearNotifications,
    markNotificationsRead,
    files,
    setFiles,
    notes,
    setNotes,
    toast,
    showToast,
    desktopRefreshTick,
    renameDialogShortcutId,
    setRenameDialogShortcutId,
    iconPickerShortcutId,
    setIconPickerShortcutId,
    dynamicIslandExpanded,
    setDynamicIslandExpanded,
    islandActivity,
    triggerIslandMood,
    dismissIslandAlarm,
    snoozeIslandAlarm,
    openSettingsTab,
    resetAllData,
  };

  return <LauncherContext.Provider value={value}>{children}</LauncherContext.Provider>;
};

export function useLauncher(): LauncherContextValue {
  const ctx = useContext(LauncherContext);
  if (!ctx) throw new Error('useLauncher must be used inside LauncherProvider');
  return ctx;
}
