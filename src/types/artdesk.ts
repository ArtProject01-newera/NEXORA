export type BuiltInAppId =
  | 'explorer'
  | 'settings'
  | 'wallpaper'
  | 'notes'
  | 'calculator'
  | 'calendar'
  | 'clock'
  | 'apps'
  | 'recycle'
  | 'viewer'
  | 'browser'
  | 'edge'
  | 'firefox'
  | 'opera'
  | 'brave'
  | 'artdesk_browser'
  | 'gallery'
  | 'music'
  | 'videoplayer'
  | 'downloads'
  | 'youtube'
  | 'camera'
  | 'messages'
  | 'contacts'
  | 'maps'
  | 'winengine'
  | 'nexorastore'
  | 'gaming'
  | 'devcenter'
  | 'webapps'
  | 'apkdownload';

export type AppId = BuiltInAppId | `apk:${string}`;

export type AppCategory = 'System' | 'Productivity' | 'Media' | 'Android Apps' | 'Utilities';

export type IconGlyph =
  | 'folder'
  | 'settings'
  | 'image'
  | 'file-text'
  | 'calculator'
  | 'calendar'
  | 'clock'
  | 'grid'
  | 'trash'
  | 'globe'
  | 'chrome'
  | 'edge'
  | 'firefox'
  | 'opera'
  | 'brave'
  | 'artdesk-browser'
  | 'camera'
  | 'music'
  | 'video'
  | 'download'
  | 'youtube'
  | 'message'
  | 'users'
  | 'map-pin'
  | 'play'
  | 'star'
  | 'compass'
  | 'palette'
  | 'terminal'
  | 'shield'
  | 'cpu'
  | 'store'
  | 'gamepad'
  | 'code';

export interface DesktopApp {
  id: AppId;
  name: string;
  packageName: string;
  category: AppCategory;
  icon: IconGlyph;
  iconDataUrl?: string; // Real base64/data URL icon from Android PackageManager
  accent: string; // Tailwind gradient classes
  description: string;
  version: string;
  defaultWindowSize: { width: number; height: number };
  pinnedToStart?: boolean;
  pinnedToTaskbar?: boolean;
  isSystem?: boolean;
  isSystemApp?: boolean;
  isExternalAndroid?: boolean;
  androidCategory?: string;
  versionCode?: number;
  installedAt?: number;
  updatedAt?: number;
  launchable?: boolean;
}

export interface DesktopShortcut {
  id: string;
  appId: AppId;
  label: string;
  icon: IconGlyph;
  accent: string;
  col: number;
  row: number;
  customTargetPath?: string;
  winContainerId?: string;
  winAppName?: string;
  iconDataUrl?: string;
  packageName?: string;
}

export type SnapMode =
  | 'none'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'maximized'
  | 'fullscreen'
  | 'center';

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type WindowState = 'OPEN' | 'MINIMIZED' | 'MAXIMIZED' | 'FULLSCREEN' | 'CLOSED';

export interface OpenWindow {
  id: string;
  appId: AppId;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minimized: boolean;
  maximized: boolean;
  fullscreen?: boolean;
  state?: WindowState;
  snapMode: SnapMode;
  restoreBounds?: WindowBounds;
  isClosing?: boolean;
  windowKind: 'internal' | 'android-compat';
  zIndex: number;
  payload?: {
    fileId?: string;
    folderId?: string;
    settingsTab?: SettingsTab;
    winEngineTab?: string;
    appsTab?: 'all' | 'android';
    showAndroidDetails?: boolean;
    url?: string;
    title?: string;
  };
}

export type FileFolderKey =
  | 'internal'
  | 'downloads'
  | 'documents'
  | 'pictures'
  | 'videos'
  | 'music';

export type FileType = 'folder' | 'image' | 'video' | 'audio' | 'document' | 'archive' | 'apk' | 'other';

export interface FileItem {
  id: string;
  name: string;
  parentId: string; // 'internal', 'downloads', etc., or another folder's id
  type: FileType;
  size: number; // bytes
  updatedAt: number;
  content?: string; // text content for docs/notes
  mediaUrl?: string; // data URL or generated image URL for images/videos
  trashed?: boolean;
  originalParentId?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  appId: AppId;
  timestamp: number;
  read: boolean;
}

export type WallpaperFit = 'cover' | 'contain' | 'fill' | 'center';

export interface WallpaperItem {
  id: string;
  name: string;
  type: 'image' | 'video';
  src: string;
  themeHint: 'dark' | 'light';
  builtIn?: boolean;
}

export type VideoWallpaperResolution = 'auto' | '480p' | '720p' | '1080p';

export interface WallpaperConfig {
  activeId: string;
  fit: WallpaperFit;
  focalX: number; // 0-100
  focalY: number; // 0-100
  dimAmount: number; // 0-60
  pauseVideoOnBatterySaver: boolean;
  // Local-only MP4 Live Video Wallpaper settings (never uploaded to server)
  desktopVideoId?: string | null;
  lockScreenVideoId?: string | null;
  desktopVolume?: number; // 0-100, default 0
  desktopMuted?: boolean; // default true
  lockScreenVolume?: number; // 0-100, default 0
  lockScreenMuted?: boolean; // default true
  lowRamVideoMode?: boolean;
  videoMaxResolution?: VideoWallpaperResolution;
}

export type TaskbarSize = 'compact' | 'normal' | 'large';
export type TaskbarAlign = 'center' | 'left';
export type SettingsTab =
  | 'account'
  | 'personalization'
  | 'desktop'
  | 'taskbar'
  | 'display'
  | 'wallpaper'
  | 'companion'
  | 'winengine'
  | 'lockscreen'
  | 'notifications'
  | 'input'
  | 'about';

export type GlassPreset = 'fresh-ice' | 'ultra-clear' | 'frosted-matte' | 'ocean-tint' | 'custom';
export type GlassTint = 'ice' | 'crystal' | 'azure' | 'slate';

export interface LauncherSettings {
  theme: 'dark' | 'light';
  accentColor: 'blue' | 'slate' | 'emerald' | 'amber';
  transparency: boolean;
  glassPreset: GlassPreset;
  glassBlur: number; // 0 - 40 px
  glassOpacity: number; // 15 - 85 %
  glassBorderOpacity: number; // 10 - 90 %
  glassSaturation: number; // 100 - 220 %
  glassTint: GlassTint;
  windowOpacity: number; // 70 - 100
  animations: boolean;
  lowRamMode: boolean;
  restoreSessionOnBoot: boolean;
  iconSize: 'small' | 'medium' | 'large';
  autoArrange: boolean;
  showDesktopIcons: boolean;
  showDesktopLabels: boolean;
  taskbarSize: TaskbarSize;
  taskbarAlign: TaskbarAlign;
  hideTaskbarOnMaximize?: boolean;
  showSearchInTaskbar: boolean;
  showDynamicIsland: boolean;
  uiScale: number; // 0.65 | 0.75 | 0.85 | 1 | 1.1 | 1.25
  fontScale: number; // 0.9 - 1.15
  nightLight: boolean;
  lockScreenEnabled: boolean;
  lockPinEnabled: boolean;
  lockPin: string;
  notificationsEnabled: boolean;
  soundEffects: boolean;
  doubleClickOpen: boolean;
  showKeyboardHints: boolean;
  use24HourClock: boolean;
  showSecondsInClock: boolean;
  wallpaper: WallpaperConfig;
}

export interface QuickSettingsState {
  wifi: boolean;
  bluetooth: boolean;
  cellular: boolean;
  dnd: boolean;
  airplaneMode: boolean;
  darkMode: boolean;
  brightness: number; // 30-100
  volume: number; // 0-100
  muted: boolean;
  batterySaver: boolean;
}

export interface UserProfile {
  name: string;
  email: string;
  role: string;
  avatarUrl: string;
}

export type SessionMode = 'loading' | 'active' | 'locked' | 'signed-out' | 'restarting' | 'shutdown';

export interface ContextMenuEntry {
  id: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

export interface ContextMenuState {
  x: number;
  y: number;
  entries: ContextMenuEntry[];
}

export interface NoteItem {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
}
