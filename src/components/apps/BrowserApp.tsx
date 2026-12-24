import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Home,
  LayoutGrid,
  Lock,
  LogIn,
  LogOut,
  MailCheck,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  PictureInPicture2,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Settings2,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
  Star,
  Trash2,
  User,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLauncher } from '../../context/LauncherContext';
import { OFFICIAL_WEB_APPS, isProbablyFrameBlocked, type WebAppEntry } from '../../data/webApps';
import {
  clearNativeSiteCookies,
  clearNativeWebViewData,
  flushNativeWebViewCookies,
  getNativeCookieStatus,
  isNativeAndroid,
  openExternalUrl,
  openNativeWebViewUrl,
  shareWebUrl,
  subscribeNativeWebViewEvents,
  supportsNativeFloatingWebView,
  syncNativeWebViewBounds,
  type NativeCookieStatus,
} from '../../lib/androidBridge';
import {
  BROWSER_ENGINE_NOTE,
  BROWSER_PROFILES,
  getBrowserProfileById,
  type BrowserProfile,
} from '../../lib/browserProfiles';
import {
  ENGINE_COOKIE_LIMITATION_NOTE,
  classifyAuthSite,
  getProfileStorageKeys,
  getProfileTabSessionKey,
  isSecureHttpsUrl,
} from '../../lib/browserSession';
import {
  DEFAULT_BROWSER_DESKTOP_SETTINGS,
  DESKTOP_COMPATIBILITY_SITES,
  PAGE_WIDTH_OPTIONS,
  USER_AGENT_PRESETS,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEPS as DESKTOP_ZOOM_STEPS,
  clampZoomPercent,
  computeDesktopViewportLayout,
  preferDesktopUrl,
  resolveEffectiveUserAgent,
  sanitizeBrowserDesktopSettings,
  sanitizeCustomUserAgent,
  type BrowserDesktopSettings,
  type DesktopPageWidthOption,
  type UserAgentPresetId,
} from '../../lib/browserDesktopConfig';
import { loadStored, saveStored } from '../../lib/storage';
import {
  SEARCH_ENGINES,
  extractSiteTitle,
  isSafeWebUrl,
  loadCustomWebApps,
  normalizeBrowserInput,
  subscribeCustomWebApps,
  type SearchEngineId,
} from '../../lib/webEngine';
import type { AppId } from '../../types/artdesk';
import { AppIcon } from '../AppIcon';

interface BrowserBookmark {
  id: string;
  title: string;
  url: string;
}

interface BrowserHistoryItem {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

interface BrowserDownloadItem {
  id: string;
  fileName: string;
  url: string;
  size?: number;
  status: 'started' | 'error';
  message?: string;
  startedAt: number;
}

interface BrowserErrorState {
  url: string;
  code?: number;
  description: string;
  kind: 'network' | 'http' | 'ssl';
}

interface BrowserTab {
  id: string;
  title: string;
  url: string; // '' means Start / New Tab page
  history: string[];
  historyIndex: number;
  loading: boolean;
  progress: number;
  iframeKey: number;
  viewportMode: 'desktop' | 'mobile';
  pinned?: boolean;
  canGoBackNative: boolean;
  canGoForwardNative: boolean;
  error: BrowserErrorState | null;
}

interface ClosedTabSnapshot {
  title: string;
  url: string;
  viewportMode: 'desktop' | 'mobile';
}

interface AutocompleteSuggestion {
  id: string;
  kind: 'url' | 'search' | 'bookmark' | 'history' | 'webapp';
  title: string;
  subtitle: string;
  value: string;
}

interface TabContextMenuState {
  tabId: string;
  x: number;
  y: number;
}

const HOME_URL = '';
const MAX_CLOSED_TABS = 15;
const ZOOM_STEPS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];

const DEFAULT_BOOKMARKS: BrowserBookmark[] = [
  { id: 'bm-yt', title: 'YouTube', url: 'https://www.youtube.com/' },
  { id: 'bm-google', title: 'Google', url: 'https://www.google.com/' },
  { id: 'bm-gmail', title: 'Gmail', url: 'https://mail.google.com/' },
  { id: 'bm-gdrive', title: 'Drive', url: 'https://drive.google.com/' },
  { id: 'bm-gmaps', title: 'Maps', url: 'https://maps.google.com/' },
  { id: 'bm-wiki', title: 'Wikipedia', url: 'https://www.wikipedia.org/' },
  { id: 'bm-github', title: 'GitHub', url: 'https://github.com/' },
  { id: 'bm-chatgpt', title: 'ChatGPT', url: 'https://chatgpt.com/' },
  { id: 'bm-wa', title: 'WhatsApp', url: 'https://web.whatsapp.com/' },
  { id: 'bm-discord', title: 'Discord', url: 'https://discord.com/app' },
];

function looksLikeDirectUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed || trimmed.includes(' ')) return false;
  return /^https?:\/\//i.test(trimmed) || /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:].*)?$/i.test(trimmed);
}

function makeTab(
  url = HOME_URL,
  engine: SearchEngineId = 'google',
  pinned = false,
  defaultView: 'desktop' | 'mobile' = 'desktop'
): BrowserTab {
  const normalized = url ? normalizeBrowserInput(url, engine) : HOME_URL;
  const clean = normalized ? preferDesktopUrl(normalized, defaultView === 'desktop') : HOME_URL;
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: extractSiteTitle(clean),
    url: clean,
    history: [clean],
    historyIndex: 0,
    loading: Boolean(clean),
    progress: clean ? 12 : 0,
    iframeKey: 1,
    viewportMode: defaultView,
    pinned,
    canGoBackNative: false,
    canGoForwardNative: false,
    error: null,
  };
}

function getSessionKey(profileId: string, windowId?: string): string {
  return getProfileTabSessionKey(profileId, windowId);
}

function orderTabs(list: BrowserTab[]): BrowserTab[] {
  const pinned = list.filter((t) => t.pinned);
  const regular = list.filter((t) => !t.pinned);
  return [...pinned, ...regular];
}

export interface BrowserAppProps {
  initialUrl?: string;
  windowId?: string;
  appId?: AppId;
  browserProfile?: BrowserProfile;
  defaultTitle?: string;
}

export const BrowserApp: React.FC<BrowserAppProps> = ({
  initialUrl,
  windowId,
  appId,
  browserProfile,
}) => {
  const {
    openApp,
    windows,
    activeWindowId,
    startMenuOpen,
    dynamicIslandExpanded,
    notificationCenterOpen,
    windowManagerOpen,
    sessionMode,
    toggleMaximizeWindow,
    toggleFullscreenWindow,
    snapWindow,
    showToast,
  } = useLauncher();

  const {
    firebaseUser,
    cloudProfile,
    setAuthModalOpen,
    signInWithGoogle,
    resendVerificationEmail,
    refreshAuthUser,
    signOutAccount,
    authBusy,
  } = useAuth();

  const profile = useMemo(
    () => browserProfile || getBrowserProfileById(appId || 'browser'),
    [browserProfile, appId]
  );

  // Strictly isolated storage keys per browser profile (Chrome, NEXORA, Edge, Firefox, Opera, Brave, etc.)
  const profileKeys = useMemo(() => getProfileStorageKeys(profile.id), [profile.id]);

  const [searchEngine, setSearchEngine] = useState<SearchEngineId>(() => {
    const stored = loadStored<SearchEngineId | null>(profileKeys.searchEngine, null);
    return stored || profile.defaultSearchEngine || 'google';
  });

  const [tabs, setTabs] = useState<BrowserTab[]>(() => {
    const key = getSessionKey(profile.id, windowId);
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw) as BrowserTab[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            return orderTabs(
              parsed.map((t) => ({
                ...t,
                loading: false,
                error: null,
                viewportMode: t.viewportMode || 'desktop',
              }))
            );
          }
        }
      } catch {
        // Ignore session parse errors
      }
    }
    const defaultEngine =
      loadStored<SearchEngineId | null>(profileKeys.searchEngine, null) ||
      profile.defaultSearchEngine ||
      'google';
    return [makeTab(initialUrl || HOME_URL, defaultEngine)];
  });

  const [activeTabId, setActiveTabId] = useState<string>('');
  const [closedTabs, setClosedTabs] = useState<ClosedTabSnapshot[]>([]);
  const [tabContextMenu, setTabContextMenu] = useState<TabContextMenuState | null>(null);

  const [addressDraft, setAddressDraft] = useState('');
  const [addressFocused, setAddressFocused] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);

  const [homeQuery, setHomeQuery] = useState('');
  const [customWebApps, setCustomWebApps] = useState<WebAppEntry[]>(() => loadCustomWebApps());
  const [desktopSettings, setDesktopSettings] = useState<BrowserDesktopSettings>(() => {
    const saved = loadStored<Partial<BrowserDesktopSettings> | null>(
      profileKeys.desktopSettings,
      null
    );
    return sanitizeBrowserDesktopSettings(saved);
  });
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 720,
  });
  const [zoomPercent, setZoomPercent] = useState<number>(() => {
    const savedSettings = loadStored<Partial<BrowserDesktopSettings> | null>(
      profileKeys.desktopSettings,
      null
    );
    if (savedSettings && typeof savedSettings.zoomPercent === 'number') {
      return clampZoomPercent(savedSettings.zoomPercent);
    }
    const saved = loadStored<number>(profileKeys.zoom, 100);
    return clampZoomPercent(saved);
  });
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);

  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showDownloadsDrawer, setShowDownloadsDrawer] = useState(false);
  const [showWebAppsMenu, setShowWebAppsMenu] = useState(false);
  const [showBrowserInfoDrawer, setShowBrowserInfoDrawer] = useState(false);
  const [showAccountDrawer, setShowAccountDrawer] = useState(false);
  const [confirmGlobalClear, setConfirmGlobalClear] = useState(false);
  const [cookieStatus, setCookieStatus] = useState<NativeCookieStatus | null>(null);
  const [showBookmarksBar, setShowBookmarksBar] = useState(true);

  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findResult, setFindResult] = useState<{ active: number; total: number } | null>(null);

  const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>(() =>
    loadStored<BrowserBookmark[]>(profileKeys.bookmarks, DEFAULT_BOOKMARKS)
  );
  const [historyItems, setHistoryItems] = useState<BrowserHistoryItem[]>(() =>
    loadStored<BrowserHistoryItem[]>(profileKeys.history, [])
  );
  const [downloadItems, setDownloadItems] = useState<BrowserDownloadItem[]>(() =>
    loadStored<BrowserDownloadItem[]>(profileKeys.downloads, [])
  );
  const [loadNotice, setLoadNotice] = useState<Record<string, boolean>>({});

  const rootRef = useRef<HTMLDivElement>(null);
  const loadTimersRef = useRef<Record<string, number>>({});
  const addressInputRef = useRef<HTMLInputElement>(null);
  const addressContainerRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const viewportHostRef = useRef<HTMLDivElement>(null);

  const native = isNativeAndroid();
  const hasNativeWebView = supportsNativeFloatingWebView();

  const hostWindow = useMemo(
    () => (windowId ? windows.find((w) => w.id === windowId) : undefined),
    [windows, windowId]
  );
  const isWindowFullscreen = Boolean(hostWindow?.fullscreen || hostWindow?.snapMode === 'fullscreen');
  const isMaximized = Boolean(hostWindow?.maximized || hostWindow?.snapMode === 'maximized' || isWindowFullscreen);
  const isWindowMinimized = Boolean(hostWindow?.minimized);
  const isWindowClosing = Boolean(hostWindow?.isClosing) || (Boolean(windowId) && !hostWindow);
  const isWindowFocused = !windowId || activeWindowId === windowId;
  const closingRef = useRef(isWindowClosing);
  closingRef.current = isWindowClosing;
  const unmountedRef = useRef(false);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );
  const activeTabIdRef = useRef<string>(activeTab?.id || '');
  activeTabIdRef.current = activeTab?.id || '';
  const activeTabTitleRef = useRef<string>(activeTab?.title || '');
  activeTabTitleRef.current = activeTab?.title || '';

  const allWebApps = useMemo(
    () => [...OFFICIAL_WEB_APPS, ...customWebApps],
    [customWebApps]
  );

  const overlayBlockingNative =
    sessionMode !== 'active' ||
    startMenuOpen ||
    dynamicIslandExpanded ||
    notificationCenterOpen ||
    windowManagerOpen ||
    showHistoryDrawer ||
    showDownloadsDrawer ||
    showWebAppsMenu ||
    showBrowserInfoDrawer ||
    showAccountDrawer ||
    Boolean(tabContextMenu) ||
    (addressFocused && addressDraft.trim().length >= 0) ||
    isWindowMinimized ||
    isWindowClosing ||
    !isWindowFocused;

  useEffect(() => subscribeCustomWebApps(setCustomWebApps), []);

  useEffect(() => {
    if (!activeTabId && tabs[0]) {
      setActiveTabId(tabs[0].id);
    }
  }, [activeTabId, tabs]);

  useEffect(() => {
    setAddressDraft(activeTab?.url || '');
  }, [activeTab?.id, activeTab?.url]);

  useEffect(() => {
    if (closingRef.current || unmountedRef.current || isWindowClosing) return;
    const key = getSessionKey(profile.id, windowId);
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(key, JSON.stringify(tabs));
    } catch {
      // Ignore quota issues
    }
  }, [tabs, profile.id, windowId, isWindowClosing]);

  useEffect(() => {
    saveStored(profileKeys.bookmarks, bookmarks);
  }, [profileKeys.bookmarks, bookmarks]);

  useEffect(() => {
    saveStored(profileKeys.history, historyItems);
  }, [profileKeys.history, historyItems]);

  useEffect(() => {
    saveStored(profileKeys.downloads, downloadItems);
  }, [profileKeys.downloads, downloadItems]);

  useEffect(() => {
    saveStored(profileKeys.searchEngine, searchEngine);
  }, [profileKeys.searchEngine, searchEngine]);

  useEffect(() => {
    saveStored(profileKeys.zoom, zoomPercent);
    setDesktopSettings((prev) =>
      prev.zoomPercent === zoomPercent ? prev : { ...prev, zoomPercent }
    );
  }, [profileKeys.zoom, zoomPercent]);

  useEffect(() => {
    saveStored(profileKeys.desktopSettings, desktopSettings);
  }, [profileKeys.desktopSettings, desktopSettings]);

  // Measure browser content viewport for true proportional desktop layout scaling
  const previewContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasNativeWebView, activeTab?.url]);

  useEffect(() => {
    if (showAccountDrawer) {
      setCookieStatus(getNativeCookieStatus(activeTab?.url || ''));
    } else {
      setConfirmGlobalClear(false);
    }
  }, [showAccountDrawer, activeTab?.url]);

  useEffect(() => {
    return () => {
      Object.values(loadTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  // Track real browser Fullscreen API status
  useEffect(() => {
    const onFsChange = () => {
      const fsEl = document.fullscreenElement;
      setIsBrowserFullscreen(Boolean(fsEl && rootRef.current?.contains(fsEl)));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Close tab context menu & autocomplete on outside click
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (addressContainerRef.current && !addressContainerRef.current.contains(target)) {
        setAddressFocused(false);
        setActiveSuggestionIdx(-1);
      }
      if (tabContextMenu) {
        setTabContextMenu(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [tabContextMenu]);

  const closeAllDrawers = useCallback(() => {
    setShowHistoryDrawer(false);
    setShowDownloadsDrawer(false);
    setShowWebAppsMenu(false);
    setShowBrowserInfoDrawer(false);
    setShowAccountDrawer(false);
  }, []);

  const clearTabTimer = useCallback((tabId: string) => {
    if (loadTimersRef.current[tabId]) {
      window.clearTimeout(loadTimersRef.current[tabId]);
      delete loadTimersRef.current[tabId];
    }
  }, []);

  const recordHistory = useCallback((url: string, titleOverride?: string) => {
    if (!url || !isSafeWebUrl(url)) return;
    setHistoryItems((prev) => {
      const entry: BrowserHistoryItem = {
        id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: titleOverride || extractSiteTitle(url),
        url,
        visitedAt: Date.now(),
      };
      const deduped = prev.filter((item) => item.url !== url);
      return [entry, ...deduped].slice(0, 80);
    });
  }, []);

  // Subscribe to real events emitted by Android Native WebView (ArtDeskWebViewManager.java)
  useEffect(() => {
    if (!hasNativeWebView || !windowId) return;
    return subscribeNativeWebViewEvents((ev) => {
      if (ev.windowId !== windowId || closingRef.current || unmountedRef.current) return;
      if (ev.type === 'downloadStarted') {
        const item: BrowserDownloadItem = {
          id: `dl-${ev.downloadId ?? Date.now()}`,
          fileName: ev.fileName || 'download',
          url: ev.url || '',
          size: ev.size,
          status: 'started',
          startedAt: Date.now(),
        };
        setDownloadItems((prev) => [item, ...prev].slice(0, 50));
        showToast(`Mengunduh ${item.fileName}...`);
        return;
      }
      if (ev.type === 'downloadError') {
        const item: BrowserDownloadItem = {
          id: `dl-err-${Date.now()}`,
          fileName: extractSiteTitle(ev.url || '') || 'file',
          url: ev.url || '',
          status: 'error',
          message: ev.description || 'Download gagal',
          startedAt: Date.now(),
        };
        setDownloadItems((prev) => [item, ...prev].slice(0, 50));
        showToast(item.message || 'Download gagal');
        return;
      }
      if (ev.type === 'findResult') {
        setFindResult({ active: (ev.active ?? 0) + (ev.total ? 1 : 0), total: ev.total ?? 0 });
        return;
      }

      setTabs((prev) => {
        const targetId = activeTabIdRef.current || prev[0]?.id;
        return prev.map((t) => {
          if (t.id !== targetId) return t;
          if (ev.type === 'progress') {
            return {
              ...t,
              loading: (ev.progress ?? 0) < 100,
              progress: ev.progress ?? t.progress,
            };
          }
          if (ev.type === 'pageStarted') {
            const nextUrl = ev.url || t.url;
            return {
              ...t,
              url: nextUrl,
              title: extractSiteTitle(nextUrl),
              loading: true,
              progress: ev.progress ?? 10,
              canGoBackNative: Boolean(ev.canGoBack),
              canGoForwardNative: Boolean(ev.canGoForward),
              error: null,
            };
          }
          if (ev.type === 'pageFinished') {
            const nextUrl = ev.url || t.url;
            const nextTitle = ev.title?.trim() || extractSiteTitle(nextUrl);
            if (nextUrl) recordHistory(nextUrl, nextTitle);
            return {
              ...t,
              url: nextUrl,
              title: nextTitle,
              loading: false,
              progress: 100,
              canGoBackNative: Boolean(ev.canGoBack),
              canGoForwardNative: Boolean(ev.canGoForward),
            };
          }
          if (ev.type === 'title' || ev.type === 'historyUpdated') {
            const nextUrl = ev.url || t.url;
            return {
              ...t,
              url: nextUrl,
              title: ev.title?.trim() || t.title || extractSiteTitle(nextUrl),
              canGoBackNative:
                typeof ev.canGoBack === 'boolean' ? ev.canGoBack : t.canGoBackNative,
              canGoForwardNative:
                typeof ev.canGoForward === 'boolean' ? ev.canGoForward : t.canGoForwardNative,
            };
          }
          if (ev.type === 'error') {
            return {
              ...t,
              loading: false,
              progress: 0,
              error: {
                url: ev.url || t.url,
                code: ev.code,
                description: ev.description || 'Gagal memuat halaman website.',
                kind: ev.kind || 'network',
              },
            };
          }
          if (ev.type === 'httpError' && (ev.code ?? 0) >= 500) {
            return {
              ...t,
              loading: false,
              error: {
                url: ev.url || t.url,
                code: ev.code,
                description: ev.description || `HTTP ${ev.code}`,
                kind: 'http',
              },
            };
          }
          return t;
        });
      });
    });
  }, [hasNativeWebView, windowId, recordHistory, showToast]);

  const effectiveDesktopUa = useMemo(
    () => resolveEffectiveUserAgent(desktopSettings, activeTab?.viewportMode !== 'mobile'),
    [desktopSettings, activeTab?.viewportMode]
  );

  // Open/navigate Android Native Floating WebView ONLY when URL/mode changes while window is active and open
  useEffect(() => {
    if (!hasNativeWebView || !windowId || isWindowClosing || unmountedRef.current) return;
    if (!activeTab?.url || activeTab.error || overlayBlockingNative) return;
    const hostEl = viewportHostRef.current;
    const rect = hostEl?.getBoundingClientRect();
    openNativeWebViewUrl(activeTab.url, {
      windowId,
      title: activeTabTitleRef.current || extractSiteTitle(activeTab.url),
      desktopMode: activeTab.viewportMode !== 'mobile',
      pageWidth: desktopSettings.defaultPageWidth,
      zoomPercent,
      userAgent: effectiveDesktopUa,
      bounds: rect
        ? {
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            width: Math.max(1, Math.round(rect.width)),
            height: Math.max(1, Math.round(rect.height)),
            visible: rect.width > 12 && rect.height > 12,
          }
        : { x: 0, y: 0, width: 1, height: 1, visible: false },
    });
  }, [
    hasNativeWebView,
    windowId,
    isWindowClosing,
    activeTab?.url,
    activeTab?.viewportMode,
    activeTab?.error,
    overlayBlockingNative,
    desktopSettings.defaultPageWidth,
    zoomPercent,
    effectiveDesktopUa,
  ]);

  // Sync live zoom percentage to native WebView without full reload
  useEffect(() => {
    if (!hasNativeWebView || !windowId || isWindowClosing || unmountedRef.current) return;
    window.ArtDeskBridge?.webViewSetZoom?.(windowId, zoomPercent);
  }, [hasNativeWebView, windowId, isWindowClosing, zoomPercent]);

  // Synchronize Android Native Floating WebView bounds with this window's viewport box
  useEffect(() => {
    if (!hasNativeWebView || !windowId || isWindowClosing || unmountedRef.current) return;
    const hostEl = viewportHostRef.current;

    const pushBounds = () => {
      if (closingRef.current || unmountedRef.current) return;
      if (!activeTab?.url || activeTab.error || overlayBlockingNative || !hostEl) {
        syncNativeWebViewBounds(windowId, { x: 0, y: 0, width: 1, height: 1, visible: false });
        return;
      }
      const rect = hostEl.getBoundingClientRect();
      syncNativeWebViewBounds(windowId, {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
        visible: rect.width > 12 && rect.height > 12,
      });
    };

    pushBounds();
    const ro = hostEl ? new ResizeObserver(pushBounds) : null;
    if (hostEl && ro) ro.observe(hostEl);
    window.addEventListener('resize', pushBounds);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', pushBounds);
    };
  }, [
    hasNativeWebView,
    windowId,
    isWindowClosing,
    activeTab?.url,
    activeTab?.error,
    overlayBlockingNative,
    hostWindow?.x,
    hostWindow?.y,
    hostWindow?.width,
    hostWindow?.height,
    hostWindow?.maximized,
    hostWindow?.fullscreen,
    hostWindow?.snapMode,
  ]);

  // Ensure native WebView hides cleanly on unmount
  useEffect(() => {
    return () => {
      if (hasNativeWebView && windowId && !closingRef.current) {
        syncNativeWebViewBounds(windowId, { x: 0, y: 0, width: 1, height: 1, visible: false });
      }
    };
  }, [hasNativeWebView, windowId]);

  const startLoadWatch = useCallback(
    (tabId: string, url: string) => {
      if (hasNativeWebView) return;
      clearTabTimer(tabId);
      setLoadNotice((prev) => ({ ...prev, [tabId]: isProbablyFrameBlocked(url) }));
      if (!url) return;
      loadTimersRef.current[tabId] = window.setTimeout(() => {
        setTabs((prev) =>
          prev.map((t) => (t.id === tabId ? { ...t, loading: false, progress: 100 } : t))
        );
      }, 4500);
    },
    [clearTabTimer, hasNativeWebView]
  );

  const navigateTab = useCallback(
    (tabId: string, rawInput: string) => {
      const normalized = normalizeBrowserInput(rawInput, searchEngine);
      if (rawInput.trim() && !normalized) {
        showToast('URL tidak valid atau protokol diblokir demi keamanan.');
        return;
      }
      const tabIsDesktop = (activeTab?.viewportMode ?? desktopSettings.defaultView) !== 'mobile';
      const nextUrl = normalized ? preferDesktopUrl(normalized, tabIsDesktop) : '';
      if (nextUrl) recordHistory(nextUrl);
      closeAllDrawers();
      setAddressFocused(false);
      setActiveSuggestionIdx(-1);

      if (hasNativeWebView && windowId && !closingRef.current && !unmountedRef.current && !nextUrl) {
        syncNativeWebViewBounds(windowId, { x: 0, y: 0, width: 1, height: 1, visible: false });
      }

      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const sliced = t.history.slice(0, t.historyIndex + 1);
          const shouldPush = sliced[sliced.length - 1] !== nextUrl;
          const nextHistory = shouldPush ? [...sliced, nextUrl] : sliced;
          return {
            ...t,
            url: nextUrl,
            title: extractSiteTitle(nextUrl),
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
            loading: Boolean(nextUrl),
            progress: nextUrl ? 14 : 0,
            iframeKey: t.iframeKey + 1,
            error: null,
          };
        })
      );
      if (nextUrl) startLoadWatch(tabId, nextUrl);
      else clearTabTimer(tabId);
    },
    [
      searchEngine,
      recordHistory,
      closeAllDrawers,
      startLoadWatch,
      clearTabTimer,
      windowId,
      hasNativeWebView,
      activeTab?.viewportMode,
      desktopSettings.defaultView,
      showToast,
    ]
  );

  const goBack = useCallback(() => {
    if (!activeTab) return;
    if (hasNativeWebView && windowId && window.ArtDeskBridge?.webViewGoBack?.(windowId)) return;
    if (activeTab.historyIndex <= 0) return;
    const targetIdx = activeTab.historyIndex - 1;
    const targetUrl = activeTab.history[targetIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              historyIndex: targetIdx,
              url: targetUrl,
              title: extractSiteTitle(targetUrl),
              loading: Boolean(targetUrl),
              progress: targetUrl ? 14 : 0,
              iframeKey: t.iframeKey + 1,
              error: null,
            }
          : t
      )
    );
    if (targetUrl) startLoadWatch(activeTab.id, targetUrl);
    else clearTabTimer(activeTab.id);
  }, [activeTab, hasNativeWebView, windowId, startLoadWatch, clearTabTimer]);

  const goForward = useCallback(() => {
    if (!activeTab) return;
    if (hasNativeWebView && windowId && window.ArtDeskBridge?.webViewGoForward?.(windowId)) return;
    if (activeTab.historyIndex >= activeTab.history.length - 1) return;
    const targetIdx = activeTab.historyIndex + 1;
    const targetUrl = activeTab.history[targetIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              historyIndex: targetIdx,
              url: targetUrl,
              title: extractSiteTitle(targetUrl),
              loading: Boolean(targetUrl),
              progress: targetUrl ? 14 : 0,
              iframeKey: t.iframeKey + 1,
              error: null,
            }
          : t
      )
    );
    if (targetUrl) startLoadWatch(activeTab.id, targetUrl);
    else clearTabTimer(activeTab.id);
  }, [activeTab, hasNativeWebView, windowId, startLoadWatch, clearTabTimer]);

  const refreshTabById = useCallback(
    (tabId: string) => {
      const target = tabs.find((t) => t.id === tabId);
      if (!target?.url) return;
      setTabs((prev) =>
        prev.map((t) =>
          t.id === tabId
            ? { ...t, loading: true, progress: 14, error: null, iframeKey: t.iframeKey + 1 }
            : t
        )
      );
      if (tabId === activeTab?.id && hasNativeWebView && windowId && window.ArtDeskBridge?.webViewReload?.(windowId)) {
        return;
      }
      startLoadWatch(tabId, target.url);
    },
    [tabs, activeTab?.id, hasNativeWebView, windowId, startLoadWatch]
  );

  const refreshActiveTab = useCallback(() => {
    if (activeTab) refreshTabById(activeTab.id);
  }, [activeTab, refreshTabById]);

  const stopActiveTab = useCallback(() => {
    if (!activeTab) return;
    if (hasNativeWebView && windowId) {
      window.ArtDeskBridge?.webViewStop?.(windowId);
    }
    clearTabTimer(activeTab.id);
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, loading: false, progress: 0 } : t))
    );
  }, [activeTab, hasNativeWebView, windowId, clearTabTimer]);

  const addTab = useCallback(
    (url = HOME_URL) => {
      const next = makeTab(url, searchEngine, false, desktopSettings.defaultView);
      setTabs((prev) => orderTabs([...prev, next]));
      setActiveTabId(next.id);
      if (url) {
        recordHistory(next.url);
        startLoadWatch(next.id, next.url);
      } else {
        window.setTimeout(() => addressInputRef.current?.focus(), 40);
      }
    },
    [searchEngine, desktopSettings.defaultView, recordHistory, startLoadWatch]
  );

  const duplicateTab = useCallback(
    (tabId: string) => {
      const source = tabs.find((t) => t.id === tabId);
      if (!source) return;
      const copy: BrowserTab = {
        ...makeTab(source.url, searchEngine, false),
        title: source.title,
        viewportMode: source.viewportMode,
      };
      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        const clone = [...prev];
        clone.splice(idx + 1, 0, copy);
        return orderTabs(clone);
      });
      setActiveTabId(copy.id);
      if (copy.url) startLoadWatch(copy.id, copy.url);
      showToast('Tab diduplikasi');
    },
    [tabs, searchEngine, startLoadWatch, showToast]
  );

  const togglePinTab = useCallback(
    (tabId: string) => {
      setTabs((prev) =>
        orderTabs(
          prev.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned } : t))
        )
      );
      const target = tabs.find((t) => t.id === tabId);
      if (target) {
        showToast(target.pinned ? 'Pin tab dilepas' : 'Tab disematkan (Pinned)');
      }
    },
    [tabs, showToast]
  );

  const closeTab = useCallback(
    (tabId: string, e?: React.MouseEvent, force = false) => {
      e?.stopPropagation();
      const target = tabs.find((t) => t.id === tabId);
      if (!target) return;
      if (target.pinned && !force) {
        showToast('Lepas pin tab terlebih dahulu untuk menutup.');
        return;
      }

      clearTabTimer(tabId);
      if (target.url) {
        setClosedTabs((prev) =>
          [
            {
              title: target.title,
              url: target.url,
              viewportMode: target.viewportMode,
            },
            ...prev,
          ].slice(0, MAX_CLOSED_TABS)
        );
      }

      setTabs((prev) => {
        if (prev.length === 1) {
          const replacement = makeTab(HOME_URL, searchEngine);
          setActiveTabId(replacement.id);
          return [replacement];
        }
        const idx = prev.findIndex((t) => t.id === tabId);
        const next = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          const fallback = next[Math.max(0, idx - 1)] || next[0];
          setActiveTabId(fallback.id);
        }
        return next;
      });
    },
    [tabs, activeTabId, searchEngine, clearTabTimer, showToast]
  );

  const closeOtherTabs = useCallback(
    (keepTabId: string) => {
      setTabs((prev) => {
        const closed = prev.filter((t) => t.id !== keepTabId && !t.pinned);
        closed.forEach((t) => clearTabTimer(t.id));
        const snapshots = closed
          .filter((t) => Boolean(t.url))
          .map((t) => ({ title: t.title, url: t.url, viewportMode: t.viewportMode }));
        if (snapshots.length > 0) {
          setClosedTabs((stack) => [...snapshots, ...stack].slice(0, MAX_CLOSED_TABS));
        }
        const remaining = prev.filter((t) => t.id === keepTabId || t.pinned);
        return remaining.length > 0 ? orderTabs(remaining) : prev;
      });
      setActiveTabId(keepTabId);
      showToast('Tab lain ditutup');
    },
    [clearTabTimer, showToast]
  );

  const reopenClosedTab = useCallback(() => {
    setClosedTabs((prev) => {
      if (prev.length === 0) return prev;
      const [latest, ...rest] = prev;
      const restored: BrowserTab = {
        ...makeTab(latest.url, searchEngine),
        title: latest.title,
        viewportMode: latest.viewportMode,
      };
      setTabs((list) => orderTabs([...list, restored]));
      setActiveTabId(restored.id);
      if (restored.url) startLoadWatch(restored.id, restored.url);
      showToast(`Tab dibuka kembali: ${latest.title}`);
      return rest;
    });
  }, [searchEngine, startLoadWatch, showToast]);

  const toggleBookmark = () => {
    if (!activeTab?.url) return;
    const exists = bookmarks.some((b) => b.url === activeTab.url);
    if (exists) {
      setBookmarks((prev) => prev.filter((b) => b.url !== activeTab.url));
      showToast('Bookmark dihapus');
    } else {
      setBookmarks((prev) => [
        {
          id: `bm-${Date.now()}`,
          title: activeTab.title || extractSiteTitle(activeTab.url),
          url: activeTab.url,
        },
        ...prev,
      ]);
      showToast('Ditambahkan ke Bookmark');
    }
  };

  const toggleViewportMode = () => {
    if (!activeTab) return;
    const nextMode = activeTab.viewportMode === 'desktop' ? 'mobile' : 'desktop';
    const nextDesktop = nextMode === 'desktop';
    const nextUrl = activeTab.url ? preferDesktopUrl(activeTab.url, nextDesktop) : activeTab.url;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              viewportMode: nextMode,
              url: nextUrl,
              iframeKey: t.iframeKey + 1,
            }
          : t
      )
    );
    if (hasNativeWebView && windowId) {
      window.ArtDeskBridge?.webViewSetDesktopConfig?.(
        windowId,
        JSON.stringify({
          desktopMode: nextDesktop,
          pageWidth: desktopSettings.defaultPageWidth,
          zoomPercent,
          userAgent: resolveEffectiveUserAgent(desktopSettings, nextDesktop),
        })
      );
    }
    showToast(
      nextDesktop
        ? `Mode Desktop Windows aktif (${desktopSettings.defaultPageWidth || 'Auto'}px)`
        : 'Mode Mobile aktif'
    );
  };

  const applyDesktopSettingsUpdate = useCallback(
    (patch: Partial<BrowserDesktopSettings>, syncAllTabs = false) => {
      setDesktopSettings((prev) => {
        const merged = sanitizeBrowserDesktopSettings({ ...prev, ...patch });
        if (typeof patch.zoomPercent === 'number') {
          setZoomPercent(merged.zoomPercent);
        }
        if (syncAllTabs && typeof patch.desktopMode === 'boolean') {
          const mode = patch.desktopMode ? 'desktop' : 'mobile';
          setTabs((tabsPrev) =>
            tabsPrev.map((t) => ({
              ...t,
              viewportMode: mode,
              url: t.url ? preferDesktopUrl(t.url, patch.desktopMode!) : t.url,
              iframeKey: t.iframeKey + 1,
            }))
          );
        }
        if (hasNativeWebView && windowId) {
          const effectiveDesktop =
            typeof patch.desktopMode === 'boolean'
              ? patch.desktopMode
              : activeTab?.viewportMode !== 'mobile';
          window.ArtDeskBridge?.webViewSetDesktopConfig?.(
            windowId,
            JSON.stringify({
              desktopMode: effectiveDesktop,
              pageWidth: merged.defaultPageWidth,
              zoomPercent: merged.zoomPercent,
              userAgent: resolveEffectiveUserAgent(merged, effectiveDesktop),
            })
          );
        }
        return merged;
      });
    },
    [hasNativeWebView, windowId, activeTab?.viewportMode]
  );

  const restoreDefaultDesktopSettings = useCallback(() => {
    const defaults = { ...DEFAULT_BROWSER_DESKTOP_SETTINGS };
    setDesktopSettings(defaults);
    setZoomPercent(defaults.zoomPercent);
    setShowBookmarksBar(true);
    setTabs((prev) =>
      prev.map((t) => ({
        ...t,
        viewportMode: 'desktop',
        url: t.url ? preferDesktopUrl(t.url, true) : t.url,
        iframeKey: t.iframeKey + 1,
      }))
    );
    if (hasNativeWebView && windowId) {
      window.ArtDeskBridge?.webViewSetDesktopConfig?.(
        windowId,
        JSON.stringify({
          desktopMode: true,
          pageWidth: defaults.defaultPageWidth,
          zoomPercent: defaults.zoomPercent,
          userAgent: resolveEffectiveUserAgent(defaults, true),
        })
      );
    }
    showToast('Pengaturan tampilan desktop dikembalikan ke default (bookmark & sesi tetap aman).');
  }, [hasNativeWebView, windowId, showToast]);

  const adjustZoom = useCallback(
    (direction: 'in' | 'out' | 'reset') => {
      setZoomPercent((prev) => {
        if (direction === 'reset') return 100;
        const idx = ZOOM_STEPS.findIndex((z) => z >= prev);
        const currentIdx = idx === -1 ? ZOOM_STEPS.indexOf(100) : idx;
        if (direction === 'in') {
          return ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, currentIdx + 1)];
        }
        return ZOOM_STEPS[Math.max(0, currentIdx - 1)];
      });
    },
    []
  );

  const toggleFullscreen = useCallback(() => {
    if (windowId) {
      toggleFullscreenWindow(windowId);
      return;
    }
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
      return;
    }
    if (rootRef.current?.requestFullscreen && !hasNativeWebView) {
      void rootRef.current.requestFullscreen().catch(() => {});
    }
  }, [hasNativeWebView, windowId, toggleFullscreenWindow]);

  const handleCopyUrl = async () => {
    if (!activeTab?.url) return;
    try {
      await navigator.clipboard.writeText(activeTab.url);
      showToast('URL disalin ke clipboard');
    } catch {
      showToast('Gagal menyalin URL');
    }
  };

  const handlePasteUrl = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        showToast('Clipboard kosong');
        return;
      }
      setAddressDraft(text.trim());
      setAddressFocused(true);
      addressInputRef.current?.focus();
      showToast('Teks ditempel dari clipboard');
    } catch {
      addressInputRef.current?.focus();
      showToast('Izin clipboard diblokir — gunakan Ctrl+V atau tempel manual');
    }
  };

  const handleShareUrl = () => {
    if (!activeTab?.url) return;
    if (!shareWebUrl(activeTab.url, activeTab.title)) {
      void handleCopyUrl();
    }
  };

  const handleOpenExternal = (url: string) => {
    if (!url || !isSafeWebUrl(url)) return;
    if (openExternalUrl(url)) {
      showToast(native ? 'Membuka di Browser Android' : 'Membuka website di tab browser baru');
    } else {
      showToast('URL tidak dapat dibuka');
    }
  };

  const handleSwitchBrowser = (targetProfile: BrowserProfile) => {
    const urlToOpen = activeTab?.url || undefined;
    openApp(targetProfile.appId, { url: urlToOpen, title: targetProfile.name }, { forceNew: true });
    setShowBrowserInfoDrawer(false);
    setShowAccountDrawer(false);
    showToast(`Membuka ${targetProfile.name} dengan UI Desktop Windows 11`);
  };

  const runFindInPage = (forward: boolean) => {
    if (!findQuery.trim()) {
      setFindResult(null);
      if (hasNativeWebView && windowId) window.ArtDeskBridge?.webViewClearFind?.(windowId);
      return;
    }
    if (hasNativeWebView && windowId) {
      window.ArtDeskBridge?.webViewFindInPage?.(windowId, findQuery.trim(), forward);
    } else {
      showToast('Find in Page penuh berjalan melalui Android System WebView (APK).');
    }
  };

  const closeFindBar = () => {
    setFindOpen(false);
    setFindQuery('');
    setFindResult(null);
    if (hasNativeWebView && windowId) window.ArtDeskBridge?.webViewClearFind?.(windowId);
  };

  const handleClearProfileHistory = () => {
    setHistoryItems([]);
    showToast(`Riwayat profil ${profile.shortName} dibersihkan. Cookie situs tetap aman.`);
  };

  const handleClearCurrentSiteCookies = () => {
    if (!activeTab?.url) {
      showToast('Tidak ada situs aktif untuk dihapus cookienya.');
      return;
    }
    const cleared = clearNativeSiteCookies(activeTab.url);
    setCookieStatus(getNativeCookieStatus(activeTab.url));
    showToast(
      cleared
        ? `Cookie untuk ${authSiteInfo.host || 'situs ini'} dihapus tanpa memengaruhi situs lain.`
        : 'Penghapusan cookie per situs memerlukan APK Android System WebView.'
    );
  };

  const handleFlushCookies = () => {
    const flushed = flushNativeWebViewCookies();
    setCookieStatus(getNativeCookieStatus(activeTab?.url || ''));
    showToast(
      flushed
        ? 'Cookie & sesi login disimpan secara persisten ke WebView.'
        : 'Sesi akun NEXORA tersimpan otomatis oleh browser.'
    );
  };

  const handleClearGlobalSession = () => {
    const clearedNative = clearNativeWebViewData();
    setHistoryItems([]);
    setConfirmGlobalClear(false);
    setCookieStatus(getNativeCookieStatus(activeTab?.url || ''));
    showToast(
      clearedNative
        ? 'Semua cookie, cache, dan DOM Storage WebView Android dibersihkan.'
        : `Riwayat profil ${profile.shortName} dibersihkan.`
    );
  };

  // Live autocomplete suggestions from URL/search, bookmarks, history, and Web Apps
  const autocompleteSuggestions = useMemo<AutocompleteSuggestion[]>(() => {
    const query = addressDraft.trim();
    const q = query.toLowerCase();
    const items: AutocompleteSuggestion[] = [];
    const seen = new Set<string>();

    if (query) {
      const engineMeta = SEARCH_ENGINES.find((e) => e.id === searchEngine) || SEARCH_ENGINES[0];
      if (looksLikeDirectUrl(query)) {
        const normalized = normalizeBrowserInput(query, searchEngine);
        if (normalized) {
          items.push({
            id: 'direct-url',
            kind: 'url',
            title: normalized,
            subtitle: 'Buka alamat website langsung',
            value: normalized,
          });
          seen.add(normalized.toLowerCase());
        }
      }
      items.push({
        id: 'direct-search',
        kind: 'search',
        title: query,
        subtitle: `Cari di ${engineMeta.label}`,
        value: query,
      });
    }

    const pushUnique = (entry: AutocompleteSuggestion) => {
      const key = entry.value.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      items.push(entry);
    };

    for (const bm of bookmarks) {
      if (!q || bm.title.toLowerCase().includes(q) || bm.url.toLowerCase().includes(q)) {
        pushUnique({
          id: `bm-${bm.id}`,
          kind: 'bookmark',
          title: bm.title,
          subtitle: bm.url,
          value: bm.url,
        });
      }
      if (items.length >= 9) break;
    }

    for (const app of allWebApps) {
      if (items.length >= 9) break;
      if (!q || app.name.toLowerCase().includes(q) || app.url.toLowerCase().includes(q)) {
        pushUnique({
          id: `wa-${app.id}`,
          kind: 'webapp',
          title: app.name,
          subtitle: app.url,
          value: app.url,
        });
      }
    }

    for (const h of historyItems) {
      if (items.length >= 10) break;
      if (!q || h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)) {
        pushUnique({
          id: `his-${h.id}`,
          kind: 'history',
          title: h.title,
          subtitle: h.url,
          value: h.url,
        });
      }
    }

    return items.slice(0, 8);
  }, [addressDraft, searchEngine, bookmarks, allWebApps, historyItems]);

  const handleBrowserKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 't') {
      e.preventDefault();
      if (e.shiftKey) {
        reopenClosedTab();
      } else {
        addTab(HOME_URL);
      }
      return;
    }
    if (mod && e.key.toLowerCase() === 'w' && activeTab) {
      e.preventDefault();
      closeTab(activeTab.id);
      return;
    }
    if (mod && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      addressInputRef.current?.focus();
      addressInputRef.current?.select();
      return;
    }
    if (mod && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      refreshActiveTab();
      return;
    }
    if (mod && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setFindOpen(true);
      window.setTimeout(() => findInputRef.current?.focus(), 40);
      return;
    }
    if (mod && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      adjustZoom('in');
      return;
    }
    if (mod && e.key === '-') {
      e.preventDefault();
      adjustZoom('out');
      return;
    }
    if (mod && e.key === '0') {
      e.preventDefault();
      adjustZoom('reset');
      return;
    }
    if (e.key === 'F11') {
      e.preventDefault();
      toggleFullscreen();
    }
  };

  if (!activeTab) return null;

  const canGoBack = hasNativeWebView
    ? activeTab.canGoBackNative || activeTab.historyIndex > 0
    : activeTab.historyIndex > 0;
  const canGoForward = hasNativeWebView
    ? activeTab.canGoForwardNative || activeTab.historyIndex < activeTab.history.length - 1
    : activeTab.historyIndex < activeTab.history.length - 1;
  const isBookmarked = Boolean(activeTab.url && bookmarks.some((b) => b.url === activeTab.url));
  const isHttps = isSecureHttpsUrl(activeTab.url);
  const authSiteInfo = useMemo(() => classifyAuthSite(activeTab.url), [activeTab.url]);
  const frameBlockedHint = Boolean(
    !hasNativeWebView &&
      activeTab.url &&
      (isProbablyFrameBlocked(activeTab.url) || authSiteInfo.webPreviewBlocked)
  );
  const contextTargetTab = tabContextMenu
    ? tabs.find((t) => t.id === tabContextMenu.tabId) || null
    : null;
  const currentEngineMeta =
    SEARCH_ENGINES.find((e) => e.id === searchEngine) || SEARCH_ENGINES[0];

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={handleBrowserKeyDown}
      className="flex h-full w-full flex-col overflow-hidden bg-slate-100/65 text-slate-900 outline-none backdrop-blur-md dark:bg-[#0b1324]/78 dark:text-slate-100"
    >
      {/* Windows 11 Horizontal Tab Strip */}
      <div className="flex h-10 shrink-0 items-end gap-1 border-b border-slate-300/60 bg-slate-200/75 px-2 pt-1.5 backdrop-blur-xl dark:border-white/10 dark:bg-[#0f172a]/82">
        {/* Compact browser brand mark */}
        <button
          type="button"
          onClick={() => {
            setShowBrowserInfoDrawer((v) => !v);
            setShowHistoryDrawer(false);
            setShowDownloadsDrawer(false);
            setShowWebAppsMenu(false);
          }}
          title={`${profile.name} — Info Engine & Ganti Browser`}
          aria-label={`${profile.name} menu`}
          className="mb-1 mr-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/60 dark:hover:bg-white/10"
        >
          <AppIcon glyph={profile.glyph} accent={profile.accentGradient} size="xs" />
        </button>

        {/* Scrollable horizontal tabs */}
        <div className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const isCurrent = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isCurrent}
                tabIndex={0}
                title={tab.pinned ? `${tab.title} (Disematkan)` : tab.title}
                onClick={() => setActiveTabId(tab.id)}
                onAuxClick={(e) => {
                  if (e.button === 1 && !tab.pinned) closeTab(tab.id, e);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setTabContextMenu({
                    tabId: tab.id,
                    x: Math.min(e.clientX, window.innerWidth - 210),
                    y: Math.min(e.clientY, window.innerHeight - 260),
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setActiveTabId(tab.id);
                }}
                style={
                  isCurrent
                    ? {
                        borderTopColor: profile.accentHex,
                      }
                    : undefined
                }
                className={`group relative flex h-8 cursor-pointer items-center gap-1.5 rounded-t-[10px] text-xs transition-all select-none ${
                  tab.pinned
                    ? 'w-9 shrink-0 justify-center px-1.5'
                    : 'min-w-[7.5rem] max-w-[14rem] flex-1 px-2.5'
                } ${
                  isCurrent
                    ? 'border-x border-t-2 border-slate-300/80 bg-white/95 font-medium text-slate-900 shadow-[0_-1px_8px_rgba(15,23,42,0.08)] dark:border-white/15 dark:bg-[#162038] dark:text-white'
                    : 'border-x border-t border-transparent text-slate-600 hover:bg-white/50 dark:text-slate-300/85 dark:hover:bg-white/8'
                }`}
              >
                {tab.pinned ? (
                  <div className="relative flex items-center justify-center">
                    <Globe
                      className={`h-3.5 w-3.5 ${tab.loading ? 'animate-spin' : ''}`}
                      style={{ color: isCurrent ? profile.accentHex : undefined }}
                    />
                    <Pin
                      className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 text-slate-400"
                      aria-hidden="true"
                    />
                  </div>
                ) : (
                  <>
                    <Globe
                      className={`h-3.5 w-3.5 shrink-0 ${
                        tab.loading ? 'animate-spin' : isCurrent ? '' : 'text-slate-400'
                      }`}
                      style={isCurrent || tab.loading ? { color: profile.accentHex } : undefined}
                    />
                    <span className="min-w-0 flex-1 truncate">{tab.title}</span>
                    <button
                      type="button"
                      aria-label={`Close ${tab.title}`}
                      onClick={(e) => closeTab(tab.id, e)}
                      className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md text-slate-400 opacity-70 transition-colors hover:bg-slate-200/80 hover:text-slate-900 group-hover:opacity-100 dark:hover:bg-white/15 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Tab Bar Right Actions: New Tab, Reopen Closed Tab, Tab Menu */}
        <div className="mb-1 flex shrink-0 items-center gap-0.5 pl-1">
          <button
            type="button"
            onClick={() => addTab(HOME_URL)}
            title="Tab baru (Ctrl+T)"
            aria-label="New tab"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-white/70 dark:text-slate-200 dark:hover:bg-white/12"
          >
            <Plus className="h-4 w-4" />
          </button>

          {closedTabs.length > 0 && (
            <button
              type="button"
              onClick={reopenClosedTab}
              title={`Buka kembali tab tertutup (${closedTabs.length}) — Ctrl+Shift+T`}
              aria-label="Reopen closed tab"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white/70 dark:text-slate-300 dark:hover:bg-white/12"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setTabContextMenu({
                tabId: activeTab.id,
                x: Math.min(rect.right - 200, window.innerWidth - 210),
                y: rect.bottom + 4,
              });
            }}
            title="Menu tab aktif"
            aria-label="Tab actions menu"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white/70 dark:text-slate-300 dark:hover:bg-white/12"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Windows 11 Navigation & Smart Address Toolbar */}
      <div className="relative flex shrink-0 items-center gap-1 border-b border-slate-300/50 bg-white/92 px-2 py-1.5 backdrop-blur-md dark:border-white/10 dark:bg-[#162038]/96">
        <button
          type="button"
          disabled={!canGoBack}
          onClick={goBack}
          title="Back"
          aria-label="Back"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/70 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={!canGoForward}
          onClick={goForward}
          title="Forward"
          aria-label="Forward"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/70 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <ArrowRight className="h-4 w-4" />
        </button>
        {activeTab.loading ? (
          <button
            type="button"
            onClick={stopActiveTab}
            title="Stop Loading"
            aria-label="Stop loading"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-600 transition-colors hover:bg-rose-500/12 dark:text-rose-400"
          >
            <Square className="h-3 w-3 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={refreshActiveTab}
            title="Reload (Ctrl+R)"
            aria-label="Reload"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => navigateTab(activeTab.id, HOME_URL)}
          title="Home"
          aria-label="Home"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <Home className="h-4 w-4" />
        </button>

        {/* Rounded PC Address Bar with Autocomplete Dropdown */}
        <div ref={addressContainerRef} className="relative min-w-0 flex-1">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (activeSuggestionIdx >= 0 && autocompleteSuggestions[activeSuggestionIdx]) {
                navigateTab(activeTab.id, autocompleteSuggestions[activeSuggestionIdx].value);
              } else {
                navigateTab(activeTab.id, addressDraft);
              }
            }}
            style={
              addressFocused
                ? {
                    borderColor: profile.accentHex,
                  }
                : undefined
            }
            className="flex min-w-0 items-center gap-1.5 rounded-full border border-slate-300/80 bg-slate-100/90 px-3 py-1.5 transition-all dark:border-white/14 dark:bg-[#0b1324]/85"
          >
            {activeTab.url ? (
              isHttps ? (
                <Lock
                  className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-label="HTTPS Aman"
                />
              ) : (
                <ShieldAlert
                  className="h-3.5 w-3.5 shrink-0 text-amber-500"
                  aria-label="HTTP Tidak Terenkripsi"
                />
              )
            ) : (
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}

            <input
              ref={addressInputRef}
              type="text"
              value={addressDraft}
              onChange={(e) => {
                setAddressDraft(e.target.value);
                setAddressFocused(true);
                setActiveSuggestionIdx(-1);
              }}
              onFocus={(e) => {
                setAddressFocused(true);
                e.currentTarget.select();
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setAddressFocused(true);
                  setActiveSuggestionIdx((idx) =>
                    Math.min(autocompleteSuggestions.length - 1, idx + 1)
                  );
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveSuggestionIdx((idx) => Math.max(-1, idx - 1));
                } else if (e.key === 'Escape') {
                  setAddressFocused(false);
                  setActiveSuggestionIdx(-1);
                  setAddressDraft(activeTab.url || '');
                  addressInputRef.current?.blur();
                }
              }}
              placeholder={`Cari di ${currentEngineMeta.label} atau ketik alamat website...`}
              aria-label="Address bar"
              className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-slate-400"
            />

            {/* Inline action icons */}
            <button
              type="button"
              onClick={() => void handlePasteUrl()}
              title="Tempel URL dari clipboard"
              aria-label="Paste URL"
              className="hidden shrink-0 text-slate-400 transition-colors hover:text-slate-700 sm:inline-flex dark:hover:text-white"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
            </button>

            {activeTab.url && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  title="Salin URL"
                  aria-label="Copy URL"
                  className="hidden shrink-0 text-slate-400 transition-colors hover:text-slate-700 sm:inline-flex dark:hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleShareUrl}
                  title="Bagikan URL"
                  aria-label="Share URL"
                  className="hidden shrink-0 text-slate-400 transition-colors hover:text-slate-700 md:inline-flex dark:hover:text-white"
                >
                  <Share2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={toggleBookmark}
                  title={isBookmarked ? 'Hapus bookmark' : 'Simpan bookmark'}
                  aria-label={isBookmarked ? 'Remove bookmark' : 'Add bookmark'}
                  className="shrink-0 text-slate-400 transition-colors hover:text-amber-500"
                >
                  {isBookmarked ? (
                    <BookmarkCheck className="h-3.5 w-3.5 text-amber-500" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                </button>
              </>
            )}
          </form>

          {/* Live Autocomplete Dropdown */}
          {addressFocused && autocompleteSuggestions.length > 0 && (
            <div className="absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden rounded-2xl border border-slate-300/80 bg-white/98 p-1.5 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#0f172a]/98">
              {autocompleteSuggestions.map((sug, idx) => {
                const selected = idx === activeSuggestionIdx;
                return (
                  <button
                    key={sug.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      navigateTab(activeTab.id, sug.value);
                    }}
                    onMouseEnter={() => setActiveSuggestionIdx(idx)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                      selected
                        ? 'bg-slate-200/80 text-slate-900 dark:bg-white/14 dark:text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8'
                    }`}
                  >
                    {sug.kind === 'search' ? (
                      <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    ) : sug.kind === 'bookmark' ? (
                      <Star className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    ) : sug.kind === 'history' ? (
                      <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    ) : (
                      <Globe className="h-3.5 w-3.5 shrink-0" style={{ color: profile.accentHex }} />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{sug.title}</div>
                      <div className="truncate text-[0.65rem] text-slate-500 dark:text-slate-400">
                        {sug.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
              <div className="mt-1 flex items-center justify-between border-t border-slate-200/70 px-2.5 pt-1.5 pb-0.5 text-[0.625rem] text-slate-500 dark:border-white/10 dark:text-slate-400">
                <span>Mesin pencari: {currentEngineMeta.label}</span>
                <div className="flex items-center gap-1">
                  {SEARCH_ENGINES.map((eng) => (
                    <button
                      key={eng.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSearchEngine(eng.id);
                      }}
                      className={`rounded-md px-1.5 py-0.5 font-medium transition-colors ${
                        searchEngine === eng.id
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'hover:bg-slate-200 dark:hover:bg-white/10'
                      }`}
                    >
                      {eng.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Zoom Controls (50% - 200%, click % to reset) */}
        <div className="hidden items-center rounded-lg border border-slate-200/80 bg-slate-100/80 px-0.5 md:flex dark:border-white/10 dark:bg-white/6">
          <button
            type="button"
            onClick={() => adjustZoom('out')}
            disabled={zoomPercent <= ZOOM_STEPS[0]}
            title="Perkecil halaman (Ctrl+-)"
            aria-label="Zoom out"
            className="flex h-7 w-6 items-center justify-center rounded-md text-slate-600 hover:bg-white/80 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/12"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => adjustZoom('reset')}
            title="Reset zoom ke 100% (Ctrl+0)"
            className="font-mono-tabular px-1 text-[0.65rem] font-semibold text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={() => adjustZoom('in')}
            disabled={zoomPercent >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
            title="Perbesar halaman (Ctrl++)"
            aria-label="Zoom in"
            className="flex h-7 w-6 items-center justify-center rounded-md text-slate-600 hover:bg-white/80 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/12"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Desktop / Mobile Site Toggle */}
        <button
          type="button"
          onClick={toggleViewportMode}
          title={
            activeTab.viewportMode === 'desktop'
              ? 'Mode Desktop aktif — klik untuk beralih ke Mobile'
              : 'Mode Mobile aktif — klik untuk beralih ke Desktop'
          }
          aria-label="Toggle desktop or mobile site"
          className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/70 sm:flex dark:text-slate-200 dark:hover:bg-white/10"
        >
          {activeTab.viewportMode === 'desktop' ? (
            <Monitor className="h-3.5 w-3.5" style={{ color: profile.accentHex }} />
          ) : (
            <Smartphone className="h-3.5 w-3.5" style={{ color: profile.accentHex }} />
          )}
        </button>

        {/* Find in Page */}
        {activeTab.url && (
          <button
            type="button"
            onClick={() => {
              setFindOpen((v) => !v);
              window.setTimeout(() => findInputRef.current?.focus(), 40);
            }}
            title="Cari di halaman (Ctrl+F)"
            aria-label="Find in page"
            className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors sm:flex ${
              findOpen
                ? 'bg-slate-200 text-slate-900 dark:bg-white/16 dark:text-white'
                : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
          </button>
        )}

        {/* PiP (Native Android) */}
        {hasNativeWebView && activeTab.url && (
          <button
            type="button"
            onClick={() => window.ArtDeskBridge?.webViewEnterPip?.()}
            title="Picture-in-Picture"
            aria-label="Enter Picture-in-Picture"
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-200/70 lg:flex dark:text-slate-200 dark:hover:bg-white/10"
          >
            <PictureInPicture2 className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Web Apps Drawer */}
        <button
          type="button"
          onClick={() => {
            setShowWebAppsMenu((v) => !v);
            setShowHistoryDrawer(false);
            setShowDownloadsDrawer(false);
            setShowBrowserInfoDrawer(false);
            setShowAccountDrawer(false);
          }}
          title="Web Apps"
          aria-label="Toggle Web Apps menu"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            showWebAppsMenu
              ? 'bg-slate-200 text-slate-900 dark:bg-white/16 dark:text-white'
              : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10'
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
        </button>

        {/* Downloads Drawer */}
        <button
          type="button"
          onClick={() => {
            setShowDownloadsDrawer((v) => !v);
            setShowHistoryDrawer(false);
            setShowWebAppsMenu(false);
            setShowBrowserInfoDrawer(false);
            setShowAccountDrawer(false);
          }}
          title="Downloads"
          aria-label="Toggle downloads"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            showDownloadsDrawer
              ? 'bg-slate-200 text-slate-900 dark:bg-white/16 dark:text-white'
              : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10'
          }`}
        >
          <Download className="h-3.5 w-3.5" />
        </button>

        {/* History Drawer */}
        <button
          type="button"
          onClick={() => {
            setShowHistoryDrawer((v) => !v);
            setShowDownloadsDrawer(false);
            setShowWebAppsMenu(false);
            setShowBrowserInfoDrawer(false);
            setShowAccountDrawer(false);
          }}
          title="Riwayat & Cookies"
          aria-label="Toggle history"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            showHistoryDrawer
              ? 'bg-slate-200 text-slate-900 dark:bg-white/16 dark:text-white'
              : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
        </button>

        {/* Snap Left / Right */}
        {windowId && (
          <div className="hidden items-center gap-0.5 xl:flex">
            <button
              type="button"
              onClick={() => snapWindow(windowId, 'left')}
              title="Snap Kiri"
              aria-label="Snap window left"
              className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => snapWindow(windowId, 'right')}
              title="Snap Kanan"
              aria-label="Snap window right"
              className="flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <PanelRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Fullscreen (F11) */}
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isBrowserFullscreen || isWindowFullscreen ? 'Keluar Fullscreen (F11)' : 'Fullscreen (F11)'}
          aria-label="Toggle fullscreen"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            isBrowserFullscreen || isWindowFullscreen
              ? 'bg-[#1677ff]/15 text-[#1677ff] hover:bg-[#1677ff]/25 dark:bg-sky-400/20 dark:text-sky-300'
              : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10'
          }`}
        >
          {isBrowserFullscreen || isWindowFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>

        {/* Account & Session Drawer Trigger */}
        <button
          type="button"
          onClick={() => {
            setShowAccountDrawer((v) => !v);
            setShowBrowserInfoDrawer(false);
            setShowHistoryDrawer(false);
            setShowDownloadsDrawer(false);
            setShowWebAppsMenu(false);
          }}
          title={
            firebaseUser
              ? `Akun ${cloudProfile?.username || firebaseUser.displayName || firebaseUser.email} — Sesi & Cookie`
              : 'Masuk Akun & Pengelolaan Cookie'
          }
          aria-label="Account and session status"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            showAccountDrawer
              ? 'bg-slate-200 text-slate-900 dark:bg-white/16 dark:text-white'
              : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10'
          }`}
        >
          {firebaseUser ? (
            firebaseUser.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt={cloudProfile?.username || firebaseUser.displayName || 'Akun'}
                referrerPolicy="no-referrer"
                className="h-5 w-5 rounded-full object-cover ring-1 ring-white/40"
              />
            ) : (
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full text-[0.6rem] font-semibold text-white"
                style={{ backgroundColor: profile.accentHex }}
              >
                {(cloudProfile?.username || firebaseUser.displayName || firebaseUser.email || 'U')
                  .charAt(0)
                  .toUpperCase()}
              </span>
            )
          ) : (
            <User className="h-3.5 w-3.5" />
          )}
        </button>

        {/* Browser Settings & Engine Drawer */}
        <button
          type="button"
          onClick={() => {
            setShowBrowserInfoDrawer((v) => !v);
            setShowAccountDrawer(false);
            setShowHistoryDrawer(false);
            setShowDownloadsDrawer(false);
            setShowWebAppsMenu(false);
          }}
          title="Pengaturan Browser & Mode Desktop Windows"
          aria-label="Browser settings"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            showBrowserInfoDrawer
              ? 'bg-slate-200 text-slate-900 dark:bg-white/16 dark:text-white'
              : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-white/10'
          }`}
        >
          <Settings2 className="h-3.5 w-3.5" />
        </button>

        {/* External open button */}
        {activeTab.url && (
          <button
            type="button"
            onClick={() => handleOpenExternal(activeTab.url)}
            title="Buka di Browser Sistem"
            aria-label="Open in external browser"
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-slate-200/70 sm:flex dark:hover:bg-white/10"
            style={{ color: profile.accentHex }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Loading Progress Bar along bottom edge of toolbar */}
        {activeTab.loading && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-slate-200/70 dark:bg-slate-800">
            <div
              className="h-full transition-[width] duration-150"
              style={{
                backgroundColor: profile.accentHex,
                width: `${Math.max(10, Math.min(100, activeTab.progress || 30))}%`,
              }}
            />
          </div>
        )}
      </div>

      {/* Find in Page Bar */}
      {findOpen && (
        <div className="flex shrink-0 items-center gap-2 border-b border-slate-300/50 bg-slate-50/95 px-3 py-1.5 text-xs dark:border-white/10 dark:bg-[#0f1a31]/95">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <input
            ref={findInputRef}
            type="text"
            value={findQuery}
            onChange={(e) => {
              setFindQuery(e.target.value);
              if (hasNativeWebView && windowId) {
                if (e.target.value.trim()) {
                  window.ArtDeskBridge?.webViewFindInPage?.(windowId, e.target.value.trim(), true);
                } else {
                  window.ArtDeskBridge?.webViewClearFind?.(windowId);
                  setFindResult(null);
                }
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runFindInPage(!e.shiftKey);
              if (e.key === 'Escape') closeFindBar();
            }}
            placeholder="Cari teks di halaman..."
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
          {findResult && (
            <span className="font-mono-tabular text-[0.6875rem] text-slate-500 dark:text-slate-300">
              {findResult.active}/{findResult.total}
            </span>
          )}
          <button
            type="button"
            onClick={() => runFindInPage(false)}
            aria-label="Hasil sebelumnya"
            className="rounded p-1 hover:bg-black/8 dark:hover:bg-white/10"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => runFindInPage(true)}
            aria-label="Hasil berikutnya"
            className="rounded p-1 hover:bg-black/8 dark:hover:bg-white/10"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={closeFindBar}
            aria-label="Tutup pencarian"
            className="rounded p-1 hover:bg-black/8 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Windows 11 Horizontal Bookmarks Bar */}
      {showBookmarksBar && (
        <div className="flex h-8 shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-300/45 bg-slate-50/90 px-2.5 no-scrollbar dark:border-white/10 dark:bg-[#121c31]/90">
          {bookmarks.map((bm) => (
            <button
              key={bm.id}
              type="button"
              onClick={() => navigateTab(activeTab.id, bm.url)}
              className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[0.6875rem] font-medium text-slate-700 transition-colors hover:bg-slate-200/75 whitespace-nowrap dark:text-slate-200 dark:hover:bg-white/10"
            >
              <Star className="h-3 w-3 text-amber-500" />
              <span>{bm.title}</span>
            </button>
          ))}
          {bookmarks.length === 0 && (
            <span className="text-[0.6875rem] text-slate-400">
              Belum ada bookmark — klik ikon bintang di address bar untuk menambahkan situs.
            </span>
          )}
          <div className="ml-auto flex shrink-0 items-center pl-2">
            <button
              type="button"
              onClick={() => setShowBookmarksBar(false)}
              title="Sembunyikan bookmark bar"
              aria-label="Hide bookmarks bar"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <Minus className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {activeTab.url ? (
          <div className="relative flex h-full w-full flex-col bg-white dark:bg-slate-950">
            {/* Honest Compatibility Strip in Web Preview (non-APK) for X-Frame-Options/CSP & OAuth sites */}
            {!hasNativeWebView && (loadNotice[activeTab.id] || frameBlockedHint) && !activeTab.error && (
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-sky-400/25 bg-[#0b1d3a] px-3 py-2 text-[0.6875rem] text-sky-50">
                <span className="min-w-0 flex-1">
                  {authSiteInfo.serviceLabel
                    ? authSiteInfo.compatibilityNote
                    : `Di Web Preview browser, ${activeTab.title} membatasi tampilan dalam iframe. Di APK Android, situs ini dimuat lewat Android System WebView dengan cookies & pop-up OAuth aktif.`}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenExternal(activeTab.url)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1677ff] px-2.5 py-1 font-medium text-white hover:bg-sky-500"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Buka Halaman Login Asli
                  </button>
                  <button
                    type="button"
                    aria-label="Tutup banner"
                    onClick={() => setLoadNotice((prev) => ({ ...prev, [activeTab.id]: false }))}
                    className="rounded p-0.5 text-sky-200/70 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Real Error Screen (Network / SSL / HTTP 5xx) */}
            {activeTab.error ? (
              <div className="flex flex-1 flex-col items-center justify-center bg-slate-50 px-6 text-center dark:bg-[#081529]">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/12 text-rose-500">
                  {activeTab.error.kind === 'ssl' ? (
                    <ShieldAlert className="h-7 w-7" />
                  ) : activeTab.error.kind === 'http' ? (
                    <AlertTriangle className="h-7 w-7" />
                  ) : (
                    <WifiOff className="h-7 w-7" />
                  )}
                </div>
                <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                  {activeTab.error.kind === 'ssl'
                    ? 'Koneksi SSL Tidak Aman'
                    : activeTab.error.kind === 'http'
                    ? `Server Mengembalikan Error ${activeTab.error.code || ''}`
                    : 'Situs Tidak Dapat Dimuat'}
                </h2>
                <p className="mt-1.5 max-w-md text-xs text-slate-600 dark:text-slate-300">
                  {activeTab.error.description}
                </p>
                <p className="mt-1 font-mono-tabular text-[0.6875rem] text-slate-400">
                  {activeTab.error.url}
                  {typeof activeTab.error.code === 'number' ? ` · Kode ${activeTab.error.code}` : ''}
                </p>
                <p className="mt-2 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                  Status koneksi perangkat:{' '}
                  {typeof navigator !== 'undefined' && navigator.onLine ? 'Online' : 'Offline'}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={refreshActiveTab}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                    style={{ backgroundColor: profile.accentHex }}
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    Coba Lagi
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenExternal(activeTab.error?.url || activeTab.url)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-slate-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Buka di Browser Eksternal
                  </button>
                </div>
              </div>
            ) : hasNativeWebView ? (
              /* Native Android Floating WebView Viewport Anchor */
              <div
                ref={viewportHostRef}
                className="relative flex flex-1 items-center justify-center bg-white dark:bg-[#081529]"
              >
                {overlayBlockingNative && (
                  <div className="px-4 text-center text-xs text-slate-500 dark:text-slate-300">
                    Tampilan Android WebView dijeda sementara karena menu sedang terbuka.
                  </div>
                )}
              </div>
            ) : (
              /* Live Website iframe for Web Preview — active tab only for 3 GB RAM efficiency */
              (() => {
                const layout = computeDesktopViewportLayout({
                  desktopMode: activeTab.viewportMode !== 'mobile',
                  containerWidth: viewportSize.width,
                  containerHeight: viewportSize.height,
                  defaultPageWidth: desktopSettings.defaultPageWidth,
                  zoomPercent,
                });
                return (
                  <div
                    ref={previewContainerRef}
                    className={`flex min-h-0 flex-1 items-start bg-slate-200/70 dark:bg-slate-950 ${
                      layout.horizontalScrollNeeded ? 'justify-start overflow-x-auto' : 'justify-center overflow-x-hidden'
                    } overflow-y-auto`}
                  >
                    <div
                      style={{
                        width: `${layout.scaledWidthPx}px`,
                        height: `${layout.scaledHeightPx}px`,
                      }}
                      className={
                        layout.isDesktopViewport
                          ? 'relative shrink-0 overflow-hidden bg-white shadow-sm'
                          : 'relative shrink-0 overflow-hidden bg-white shadow-2xl'
                      }
                    >
                      <iframe
                        key={`${activeTab.id}-${activeTab.iframeKey}`}
                        src={activeTab.url}
                        title={activeTab.title}
                        referrerPolicy="no-referrer-when-downgrade"
                        sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation allow-downloads allow-same-origin allow-presentation"
                        allow="accelerometer; autoplay; clipboard-read; clipboard-write; encrypted-media; fullscreen; geolocation; gyroscope; microphone; camera; picture-in-picture"
                        allowFullScreen
                        onLoad={() => {
                          clearTabTimer(activeTab.id);
                          setTabs((prev) =>
                            prev.map((t) =>
                              t.id === activeTab.id ? { ...t, loading: false, progress: 100 } : t
                            )
                          );
                        }}
                        style={{
                          width: `${layout.renderWidthPx}px`,
                          height: `${layout.renderHeightPx}px`,
                          transform:
                            Math.abs(layout.effectiveScale - 1) > 0.001
                              ? `scale(${layout.effectiveScale})`
                              : undefined,
                          transformOrigin: '0 0',
                        }}
                        className="border-0 bg-white"
                      />
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        ) : (
          /* Windows 11 Glassmorphic Start / New Tab Page */
          <div className="artdesk-scroll flex h-full w-full flex-col items-center overflow-y-auto bg-gradient-to-br from-slate-50/90 via-white/75 to-sky-100/55 px-4 py-6 sm:py-9 dark:from-[#0b1324] dark:via-[#101c34] dark:to-[#0f2544]">
            <div className="w-full max-w-4xl">
              <div className="text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/80 shadow-lg ring-1 ring-slate-200/80 dark:bg-white/10 dark:ring-white/15">
                  <AppIcon glyph={profile.glyph} accent={profile.accentGradient} size="lg" />
                </div>
                <h1 className="mt-3 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {profile.name}
                </h1>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {hasNativeWebView ? BROWSER_ENGINE_NOTE.native : BROWSER_ENGINE_NOTE.preview}
                </p>
              </div>

              {/* Start Page Search Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!homeQuery.trim()) return;
                  navigateTab(activeTab.id, homeQuery);
                  setHomeQuery('');
                }}
                className="mx-auto mt-5 flex max-w-2xl items-center gap-2 rounded-full border border-slate-300/80 bg-white/95 px-4 py-2 shadow-sm transition-all focus-within:shadow-md dark:border-white/15 dark:bg-slate-900/75"
              >
                <Search className="h-4 w-4 shrink-0 text-slate-400" />
                <input
                  type="text"
                  value={homeQuery}
                  onChange={(e) => setHomeQuery(e.target.value)}
                  placeholder={`Cari di ${currentEngineMeta.label} atau ketik URL website...`}
                  className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                />
                <select
                  aria-label="Mesin pencari"
                  value={searchEngine}
                  onChange={(e) => setSearchEngine(e.target.value as SearchEngineId)}
                  className="hidden rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[0.6875rem] font-medium outline-none sm:block dark:border-white/15 dark:bg-white/10"
                >
                  {SEARCH_ENGINES.map((eng) => (
                    <option key={eng.id} value={eng.id} className="text-slate-900">
                      {eng.label}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="shrink-0 rounded-full px-4 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap"
                  style={{ backgroundColor: profile.accentHex }}
                >
                  Buka
                </button>
              </form>

              {/* Universal Windows 11 Browser Switcher Strip */}
              <div className="mt-6">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Semua Browser Desktop Windows 11
                  </h2>
                  {!showBookmarksBar && (
                    <button
                      type="button"
                      onClick={() => setShowBookmarksBar(true)}
                      className="text-[0.6875rem] font-medium text-slate-500 hover:underline dark:text-slate-400"
                    >
                      Tampilkan bookmark bar
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {BROWSER_PROFILES.map((bp) => {
                    const isActiveProfile = bp.id === profile.id;
                    return (
                      <button
                        key={bp.id}
                        type="button"
                        onClick={() => handleSwitchBrowser(bp)}
                        className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-center transition-all ${
                          isActiveProfile
                            ? 'border-slate-400/70 bg-white shadow-sm dark:border-white/25 dark:bg-white/12'
                            : 'border-slate-200/70 bg-white/60 hover:bg-white dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10'
                        }`}
                      >
                        <AppIcon glyph={bp.glyph} accent={bp.accentGradient} size="sm" />
                        <span className="w-full truncate text-[0.6875rem] font-medium text-slate-800 dark:text-slate-100">
                          {bp.shortName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Web Apps Grid */}
              <div className="mt-6">
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Web Apps ({allWebApps.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => openApp('webapps')}
                    className="text-[0.6875rem] font-medium hover:underline"
                    style={{ color: profile.accentHex }}
                  >
                    Kelola / Tambah situs →
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {allWebApps.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTab(activeTab.id, item.url)}
                      className="hd-settings-card group flex items-center gap-2.5 p-2.5 text-left transition-all hover:border-slate-400/60"
                    >
                      <AppIcon glyph={item.icon} accent={item.accent} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {item.name}
                        </div>
                        <div className="truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
                          {item.isCustom ? 'Custom' : item.category}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Recent History */}
              {historyItems.length > 0 && (
                <div className="mt-6">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Riwayat Terbaru
                    </h2>
                    <button
                      type="button"
                      onClick={handleClearProfileHistory}
                      className="text-[0.6875rem] font-medium text-slate-500 hover:text-rose-500 dark:text-slate-400"
                    >
                      Bersihkan Riwayat
                    </button>
                  </div>
                  <div className="hd-settings-card divide-y divide-slate-200/60 overflow-hidden dark:divide-white/8">
                    {historyItems.slice(0, 5).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTab(activeTab.id, item.url)}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-xs transition-colors hover:bg-white/60 dark:hover:bg-white/8"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{item.title}</div>
                          <div className="truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
                            {item.url}
                          </div>
                        </div>
                        <span className="font-mono-tabular shrink-0 text-[0.625rem] text-slate-400">
                          {new Date(item.visitedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Account, OAuth & Cookie Session Drawer */}
        {showAccountDrawer && (
          <aside className="hd-glass-panel absolute inset-y-0 right-0 z-20 flex w-80 max-w-full flex-col border-l border-white/25 dark:border-white/12">
            <div className="flex items-center justify-between border-b border-white/20 px-3.5 py-2.5 dark:border-white/10">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5" style={{ color: profile.accentHex }} />
                <span className="text-xs font-semibold">Akun &amp; Sesi Browser</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountDrawer(false)}
                aria-label="Close account drawer"
                className="rounded-md p-1 hover:bg-black/10 dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="artdesk-scroll flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
              {/* NEXORA & Google Account Section */}
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-white/10 dark:bg-white/6">
                <div className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Akun NEXORA &amp; Google OAuth 2.0
                </div>
                {firebaseUser ? (
                  <div className="mt-2 space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      {firebaseUser.photoURL ? (
                        <img
                          src={firebaseUser.photoURL}
                          alt={cloudProfile?.username || firebaseUser.displayName || 'Akun'}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-white/30"
                        />
                      ) : (
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
                          style={{ backgroundColor: profile.accentHex }}
                        >
                          {(cloudProfile?.username || firebaseUser.displayName || firebaseUser.email || 'U')
                            .charAt(0)
                            .toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-slate-900 dark:text-white">
                          {cloudProfile?.username || firebaseUser.displayName || 'Pengguna NEXORA'}
                        </div>
                        <div className="truncate text-[0.65rem] text-slate-500 dark:text-slate-400">
                          {firebaseUser.email || '—'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[0.65rem]">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          firebaseUser.emailVerified
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {firebaseUser.emailVerified ? 'Email Terverifikasi' : 'Belum Diverifikasi'}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {firebaseUser.providerData.map((p) => p.providerId).join(', ') || 'password'}
                      </span>
                    </div>

                    {!firebaseUser.emailVerified && (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={authBusy}
                          onClick={async () => {
                            try {
                              await resendVerificationEmail();
                              showToast('Email verifikasi telah dikirim ulang.');
                            } catch (e) {
                              showToast(e instanceof Error ? e.message : 'Gagal mengirim verifikasi.');
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-1 text-[0.65rem] font-medium text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                        >
                          <MailCheck className="h-3 w-3" />
                          Kirim Verifikasi
                        </button>
                        <button
                          type="button"
                          disabled={authBusy}
                          onClick={async () => {
                            await refreshAuthUser();
                            showToast('Status akun diperbarui.');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300/70 px-2 py-1 text-[0.65rem] font-medium hover:bg-slate-200/60 dark:border-white/15 dark:hover:bg-white/10"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Periksa
                        </button>
                      </div>
                    )}

                    <div className="flex gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAccountDrawer(false);
                          openApp('settings', { settingsTab: 'account' });
                        }}
                        className="flex-1 rounded-lg border border-slate-300/70 px-2.5 py-1.5 text-[0.65rem] font-medium hover:bg-slate-200/60 dark:border-white/15 dark:hover:bg-white/10"
                      >
                        Pengaturan Akun
                      </button>
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={async () => {
                          await signOutAccount();
                          showToast('Anda telah keluar dari akun NEXORA.');
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-500/12 px-2.5 py-1.5 text-[0.65rem] font-medium text-rose-600 hover:bg-rose-500/20 dark:text-rose-400"
                      >
                        <LogOut className="h-3 w-3" />
                        Keluar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 space-y-2">
                    <p className="text-[0.6875rem] leading-relaxed text-slate-600 dark:text-slate-300">
                      Masuk dengan akun Google OAuth 2.0 resmi atau email/password untuk sinkronisasi akun yang konsisten di semua browser NEXORA.
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAccountDrawer(false);
                          setAuthModalOpen(true);
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[0.65rem] font-semibold text-white hover:opacity-90"
                        style={{ backgroundColor: profile.accentHex }}
                      >
                        <LogIn className="h-3 w-3" />
                        Masuk / Daftar
                      </button>
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={async () => {
                          try {
                            await signInWithGoogle(true);
                            showToast('Berhasil masuk dengan Google.');
                          } catch (e) {
                            showToast(e instanceof Error ? e.message : 'Login Google gagal.');
                          }
                        }}
                        className="rounded-lg border border-slate-300/80 bg-white px-2.5 py-1.5 text-[0.65rem] font-semibold text-slate-800 hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/15"
                      >
                        Google
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Site Security & Cookie Session Status */}
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-white/10 dark:bg-white/6">
                <div className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Sesi &amp; Cookie Situs Saat Ini
                </div>
                <div className="mt-2 space-y-1.5 text-[0.6875rem]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Domain</span>
                    <span className="truncate font-mono-tabular font-medium">
                      {authSiteInfo.host || 'Halaman Awal'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Keamanan</span>
                    <span
                      className={`font-medium ${
                        !activeTab.url
                          ? 'text-slate-500'
                          : isHttps
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {!activeTab.url ? '—' : isHttps ? 'HTTPS Aman' : 'HTTP Non-Enkripsi'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Profil Browser</span>
                    <span className="font-medium">{profile.name}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Cookie Aktif</span>
                    <span className="font-mono-tabular font-medium">
                      {cookieStatus?.supported
                        ? cookieStatus.hasCookiesForSite
                          ? `Ya (${cookieStatus.cookieCount} kunci)`
                          : 'Belum ada'
                        : typeof navigator !== 'undefined' && navigator.cookieEnabled
                        ? 'Aktif (browser)'
                        : 'Nonaktif'}
                    </span>
                  </div>
                  {cookieStatus?.supported && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Cookie Pihak Ketiga</span>
                      <span className="font-medium">
                        {cookieStatus.thirdPartyCookies ? 'Diizinkan' : 'Dibatasi'}
                      </span>
                    </div>
                  )}
                </div>
                <p className="mt-2 text-[0.625rem] leading-relaxed text-slate-500 dark:text-slate-400">
                  {hasNativeWebView
                    ? ENGINE_COOKIE_LIMITATION_NOTE.android
                    : ENGINE_COOKIE_LIMITATION_NOTE.webPreview}
                </p>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleFlushCookies}
                    className="rounded-lg border border-slate-300/70 px-2 py-1 text-[0.65rem] font-medium hover:bg-slate-200/60 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    Simpan Sesi
                  </button>
                  {activeTab.url && (
                    <button
                      type="button"
                      onClick={handleClearCurrentSiteCookies}
                      className="rounded-lg border border-slate-300/70 px-2 py-1 text-[0.65rem] font-medium hover:bg-slate-200/60 dark:border-white/15 dark:hover:bg-white/10"
                    >
                      Hapus Cookie Situs Ini
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearProfileHistory}
                    className="rounded-lg border border-slate-300/70 px-2 py-1 text-[0.65rem] font-medium hover:bg-slate-200/60 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    Hapus Riwayat Profil
                  </button>
                </div>

                {!confirmGlobalClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmGlobalClear(true)}
                    className="mt-2 text-[0.625rem] font-medium text-rose-600 hover:underline dark:text-rose-400"
                  >
                    Hapus semua data WebView (memengaruhi semua browser)
                  </button>
                ) : (
                  <div className="mt-2 rounded-lg border border-rose-500/35 bg-rose-500/10 p-2 text-[0.65rem] text-rose-700 dark:text-rose-300">
                    <p>Semua cookie, cache, dan sesi login WebView akan dihapus permanen.</p>
                    <div className="mt-1.5 flex gap-1.5">
                      <button
                        type="button"
                        onClick={handleClearGlobalSession}
                        className="rounded-md bg-rose-600 px-2 py-1 font-semibold text-white hover:bg-rose-500"
                      >
                        Ya, Hapus Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmGlobalClear(false)}
                        className="rounded-md border border-rose-500/30 px-2 py-1 font-medium"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* OAuth / Login Compatibility & External Browser Launch */}
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3 dark:border-white/10 dark:bg-white/6">
                <div className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Kompatibilitas Login Modern
                </div>
                <p className="mt-1.5 text-[0.6875rem] leading-relaxed text-slate-600 dark:text-slate-300">
                  {authSiteInfo.compatibilityNote}
                </p>
                {activeTab.url && (
                  <button
                    type="button"
                    onClick={() => handleOpenExternal(activeTab.url)}
                    className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1677ff] px-2.5 py-1.5 text-[0.65rem] font-semibold text-white hover:bg-sky-500"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Buka di Browser Sistem (OAuth Penuh)
                  </button>
                )}
              </div>
            </div>
          </aside>
        )}

        {/* Browser Profile & Engine Info Drawer */}
        {showBrowserInfoDrawer && (
          <aside className="hd-glass-panel absolute inset-y-0 right-0 z-20 flex w-76 max-w-full flex-col border-l border-slate-300/60 dark:border-white/12">
            <div className="flex items-center justify-between border-b border-slate-200/70 px-3.5 py-2.5 dark:border-white/10">
              <div className="flex items-center gap-2">
                <AppIcon glyph={profile.glyph} accent={profile.accentGradient} size="xs" />
                <span className="text-xs font-semibold">{profile.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowBrowserInfoDrawer(false)}
                aria-label="Close browser info"
                className="rounded-md p-1 hover:bg-black/10 dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="artdesk-scroll flex-1 space-y-3 overflow-y-auto p-3 text-xs">
              <div className="rounded-xl border border-slate-200/80 bg-white/70 p-2.5 dark:border-white/10 dark:bg-white/6">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Engine &amp; Tampilan
                </div>
                <p className="mt-1 text-[0.6875rem] leading-relaxed text-slate-600 dark:text-slate-300">
                  {hasNativeWebView ? BROWSER_ENGINE_NOTE.native : BROWSER_ENGINE_NOTE.preview}
                </p>
                {profile.packageName && (
                  <p className="mt-1.5 font-mono-tabular text-[0.625rem] text-slate-500 dark:text-slate-400">
                    Paket: {profile.packageName}
                  </p>
                )}
              </div>

              <div className="space-y-3">
                {/* Desktop Mode ON/OFF */}
                <div className="flex items-center justify-between px-0.5 text-[0.6875rem] font-semibold text-slate-700 dark:text-slate-200">
                  <div>
                    <div>Desktop Mode</div>
                    <div className="text-[0.625rem] font-normal text-slate-500 dark:text-slate-400">
                      Standar PC Windows untuk semua situs
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      applyDesktopSettingsUpdate(
                        {
                          desktopMode: !desktopSettings.desktopMode,
                          defaultView: !desktopSettings.desktopMode ? 'desktop' : 'mobile',
                        },
                        true
                      )
                    }
                    className={`rounded-md px-2.5 py-1 text-[0.65rem] font-semibold transition-colors ${
                      desktopSettings.desktopMode
                        ? 'bg-sky-600 text-white hover:bg-sky-500'
                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-white/15 dark:text-slate-200'
                    }`}
                  >
                    {desktopSettings.desktopMode ? 'ON' : 'OFF'}
                  </button>
                </div>

                {/* Default Website View */}
                <div className="flex items-center justify-between px-0.5 text-[0.6875rem] font-semibold text-slate-700 dark:text-slate-200">
                  <span>Default Website View</span>
                  <div className="flex rounded-md bg-slate-200/80 p-0.5 dark:bg-white/10">
                    <button
                      type="button"
                      onClick={() =>
                        applyDesktopSettingsUpdate({ defaultView: 'desktop', desktopMode: true }, false)
                      }
                      className={`rounded px-2 py-0.5 text-[0.625rem] font-medium transition-colors ${
                        desktopSettings.defaultView === 'desktop'
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyDesktopSettingsUpdate({ defaultView: 'mobile', desktopMode: false }, false)
                      }
                      className={`rounded px-2 py-0.5 text-[0.625rem] font-medium transition-colors ${
                        desktopSettings.defaultView === 'mobile'
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Mobile
                    </button>
                  </div>
                </div>

                {/* Zoom 50% - 200% */}
                <div className="space-y-1.5 rounded-lg border border-slate-200/70 bg-white/60 p-2 dark:border-white/10 dark:bg-white/5">
                  <div className="flex items-center justify-between text-[0.6875rem] font-semibold text-slate-700 dark:text-slate-200">
                    <span>Zoom Halaman</span>
                    <button
                      type="button"
                      onClick={() => applyDesktopSettingsUpdate({ zoomPercent: 100 })}
                      className="font-mono-tabular text-[0.65rem] font-semibold text-sky-700 hover:underline dark:text-sky-300"
                    >
                      {zoomPercent}% · Reset
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => adjustZoom('out')}
                      disabled={zoomPercent <= DESKTOP_ZOOM_STEPS[0]}
                      className="flex h-6 w-6 items-center justify-center rounded border border-slate-300/80 text-slate-700 disabled:opacity-35 dark:border-white/15 dark:text-slate-200"
                      aria-label="Perkecil zoom"
                    >
                      <ZoomOut className="h-3 w-3" />
                    </button>
                    <input
                      type="range"
                      min={ZOOM_MIN}
                      max={ZOOM_MAX}
                      step={5}
                      value={zoomPercent}
                      onChange={(e) =>
                        applyDesktopSettingsUpdate({ zoomPercent: Number(e.target.value) })
                      }
                      aria-label="Zoom halaman"
                      className="h-1.5 flex-1 accent-sky-600"
                    />
                    <button
                      type="button"
                      onClick={() => adjustZoom('in')}
                      disabled={zoomPercent >= DESKTOP_ZOOM_STEPS[DESKTOP_ZOOM_STEPS.length - 1]}
                      className="flex h-6 w-6 items-center justify-center rounded border border-slate-300/80 text-slate-700 disabled:opacity-35 dark:border-white/15 dark:text-slate-200"
                      aria-label="Perbesar zoom"
                    >
                      <ZoomIn className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Default Page Width */}
                <label className="block space-y-1 px-0.5">
                  <span className="text-[0.6875rem] font-semibold text-slate-700 dark:text-slate-200">
                    Default Page Width
                  </span>
                  <select
                    value={desktopSettings.defaultPageWidth}
                    onChange={(e) =>
                      applyDesktopSettingsUpdate({
                        defaultPageWidth: Number(e.target.value) as DesktopPageWidthOption,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300/80 bg-white px-2.5 py-1.5 text-[0.6875rem] text-slate-900 outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {PAGE_WIDTH_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                {/* User-Agent Settings */}
                <div className="space-y-1.5 px-0.5">
                  <label className="block space-y-1">
                    <span className="text-[0.6875rem] font-semibold text-slate-700 dark:text-slate-200">
                      User-Agent Engine
                    </span>
                    <select
                      value={desktopSettings.userAgentPreset}
                      onChange={(e) =>
                        applyDesktopSettingsUpdate({
                          userAgentPreset: e.target.value as UserAgentPresetId,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300/80 bg-white px-2.5 py-1.5 text-[0.6875rem] text-slate-900 outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {USER_AGENT_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {desktopSettings.userAgentPreset === 'custom' && (
                    <input
                      type="text"
                      value={desktopSettings.customUserAgent}
                      onChange={(e) =>
                        applyDesktopSettingsUpdate({
                          customUserAgent: sanitizeCustomUserAgent(e.target.value),
                        })
                      }
                      placeholder="Mozilla/5.0 (Windows NT 10.0; Win64; x64)..."
                      className="w-full rounded-lg border border-slate-300/80 bg-white px-2.5 py-1.5 text-[0.625rem] text-slate-800 outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
                    />
                  )}
                  <p className="text-[0.625rem] leading-relaxed text-slate-500 dark:text-slate-400">
                    {hasNativeWebView
                      ? 'Diterapkan penuh pada Android System WebView untuk semua permintaan HTTP & popup login.'
                      : 'Pada APK Android, User-Agent dikirim langsung oleh System WebView; di Web Preview menggunakan penskalaan viewport desktop nyata.'}
                  </p>
                </div>

                {/* Bookmark Bar & Low RAM Tab Optimization */}
                <div className="flex items-center justify-between px-0.5 text-[0.6875rem] font-semibold text-slate-700 dark:text-slate-200">
                  <span>Bookmark Bar</span>
                  <button
                    type="button"
                    onClick={() => setShowBookmarksBar((v) => !v)}
                    className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[0.65rem] font-medium dark:bg-white/12"
                  >
                    {showBookmarksBar ? 'Sembunyikan' : 'Tampilkan'}
                  </button>
                </div>

                <div className="flex items-center justify-between px-0.5 text-[0.6875rem] font-semibold text-slate-700 dark:text-slate-200">
                  <div>
                    <div>Optimasi Tab (RAM 3 GB)</div>
                    <div className="text-[0.625rem] font-normal text-slate-500 dark:text-slate-400">
                      Jeda tab tersembunyi tanpa mematikan tab aktif
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      applyDesktopSettingsUpdate({
                        lowRamTabOptimization: !desktopSettings.lowRamTabOptimization,
                      })
                    }
                    className={`rounded-md px-2 py-0.5 text-[0.65rem] font-medium ${
                      desktopSettings.lowRamTabOptimization
                        ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200/80 text-slate-600 dark:bg-white/12 dark:text-slate-300'
                    }`}
                  >
                    {desktopSettings.lowRamTabOptimization ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>

                {/* Restore Default Settings */}
                <button
                  type="button"
                  onClick={restoreDefaultDesktopSettings}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300/80 bg-white px-2.5 py-1.5 text-[0.6875rem] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/15 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restore Default Settings
                </button>

                {/* Popular Desktop Compatibility Overview */}
                <div className="rounded-lg border border-slate-200/70 bg-white/55 p-2.5 dark:border-white/10 dark:bg-white/5">
                  <div className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Kompatibilitas Desktop Populer
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1 text-[0.65rem]">
                    {DESKTOP_COMPATIBILITY_SITES.map((s) => (
                      <button
                        key={s.name}
                        type="button"
                        onClick={() => navigateTab(activeTab.id, `https://${s.host}`)}
                        title={s.note}
                        className="flex items-center justify-between rounded-md px-1.5 py-1 text-left hover:bg-slate-200/60 dark:hover:bg-white/10"
                      >
                        <span className="font-medium">{s.name}</span>
                        <span className="text-[0.58rem] text-emerald-700 dark:text-emerald-400">
                          PC
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200/70 pt-2.5 dark:border-white/10">
                <div className="mb-1.5 text-[0.6875rem] font-semibold text-slate-600 dark:text-slate-300">
                  Buka URL Saat Ini di Browser Lain
                </div>
                <div className="space-y-1">
                  {BROWSER_PROFILES.map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      onClick={() => handleSwitchBrowser(bp)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-200/60 dark:hover:bg-white/10"
                    >
                      <AppIcon glyph={bp.glyph} accent={bp.accentGradient} size="xs" />
                      <span className="min-w-0 flex-1 truncate font-medium">{bp.name}</span>
                      {bp.id === profile.id && (
                        <span className="text-[0.6rem] font-medium text-slate-400">Aktif</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* Web Apps Quick Drawer */}
        {showWebAppsMenu && (
          <aside className="hd-glass-panel absolute inset-y-0 right-0 z-20 flex w-72 max-w-full flex-col border-l border-white/25 dark:border-white/12">
            <div className="flex items-center justify-between border-b border-white/20 px-3.5 py-2.5 dark:border-white/10">
              <span className="text-xs font-semibold">Web Apps ({allWebApps.length})</span>
              <button
                type="button"
                onClick={() => setShowWebAppsMenu(false)}
                aria-label="Close Web Apps menu"
                className="rounded-md p-1 hover:bg-black/10 dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="artdesk-scroll flex-1 space-y-1 overflow-y-auto p-2">
              {allWebApps.map((app) => (
                <div
                  key={app.id}
                  className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-white/25 dark:hover:bg-white/10"
                >
                  <button
                    type="button"
                    onClick={() => navigateTab(activeTab.id, app.url)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <AppIcon glyph={app.icon} accent={app.accent} size="xs" />
                    <span className="truncate text-xs font-medium">{app.name}</span>
                  </button>
                  <button
                    type="button"
                    title="Buka di Jendela Baru"
                    onClick={() => {
                      openApp(
                        profile.appId,
                        { url: app.url, title: app.name },
                        { forceNew: true }
                      );
                      setShowWebAppsMenu(false);
                    }}
                    className="rounded-lg p-1 hover:bg-slate-200/60 dark:hover:bg-white/12"
                    style={{ color: profile.accentHex }}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </aside>
        )}

        {/* Downloads Drawer */}
        {showDownloadsDrawer && (
          <aside className="hd-glass-panel absolute inset-y-0 right-0 z-20 flex w-72 max-w-full flex-col border-l border-white/25 dark:border-white/12">
            <div className="flex items-center justify-between border-b border-white/20 px-3.5 py-2.5 dark:border-white/10">
              <span className="text-xs font-semibold">Downloads</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openApp('downloads')}
                  className="rounded-md px-2 py-0.5 text-[0.625rem] font-medium hover:bg-slate-200/50 dark:hover:bg-white/10"
                  style={{ color: profile.accentHex }}
                >
                  Folder
                </button>
                <button
                  type="button"
                  onClick={() => setShowDownloadsDrawer(false)}
                  aria-label="Close downloads"
                  className="rounded-md p-1 hover:bg-black/10 dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="artdesk-scroll flex-1 space-y-1.5 overflow-y-auto p-2">
              {downloadItems.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada file unduhan dari browser
                </p>
              ) : (
                downloadItems.map((dl) => (
                  <div
                    key={dl.id}
                    className="rounded-xl border border-white/25 bg-white/35 p-2.5 text-xs dark:border-white/10 dark:bg-white/8"
                  >
                    <div className="truncate font-semibold">{dl.fileName}</div>
                    <div className="truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
                      {dl.status === 'error'
                        ? dl.message || 'Gagal'
                        : 'Dikirim ke Android DownloadManager'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}

        {/* History & Session Drawer */}
        {showHistoryDrawer && (
          <aside className="hd-glass-panel absolute inset-y-0 right-0 z-20 flex w-72 max-w-full flex-col border-l border-white/25 dark:border-white/12">
            <div className="flex items-center justify-between border-b border-white/20 px-3.5 py-2.5 dark:border-white/10">
              <span className="text-xs font-semibold">Riwayat &amp; Cookies</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleClearProfileHistory}
                  title={`Bersihkan riwayat profil ${profile.shortName} (cookie tetap aman)`}
                  aria-label="Clear profile history"
                  className="rounded-md p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowHistoryDrawer(false)}
                  aria-label="Close history"
                  className="rounded-md p-1 text-slate-400 hover:bg-black/10 dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="artdesk-scroll flex-1 space-y-1 overflow-y-auto p-2">
              {historyItems.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada riwayat penjelajahan
                </p>
              ) : (
                historyItems.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => navigateTab(activeTab.id, h.url)}
                    className="block w-full rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-white/25 dark:hover:bg-white/8"
                  >
                    <div className="truncate font-medium">{h.title}</div>
                    <div className="truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
                      {h.url}
                    </div>
                  </button>
                ))
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Tab Context Menu */}
      {tabContextMenu && contextTargetTab && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ left: tabContextMenu.x, top: tabContextMenu.y }}
          className="fixed z-[220] w-52 overflow-hidden rounded-xl border border-slate-300/80 bg-white/96 p-1 text-xs shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#0f172a]/96"
        >
          <button
            type="button"
            onClick={() => {
              addTab(HOME_URL);
              setTabContextMenu(null);
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <span className="flex items-center gap-2">
              <Plus className="h-3.5 w-3.5" /> Tab Baru
            </span>
            <span className="text-[0.625rem] text-slate-400">Ctrl+T</span>
          </button>
          <button
            type="button"
            onClick={() => {
              duplicateTab(contextTargetTab.id);
              setTabContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <Copy className="h-3.5 w-3.5" /> Duplikasi Tab
          </button>
          <button
            type="button"
            onClick={() => {
              togglePinTab(contextTargetTab.id);
              setTabContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            {contextTargetTab.pinned ? (
              <>
                <PinOff className="h-3.5 w-3.5" /> Lepas Pin Tab
              </>
            ) : (
              <>
                <Pin className="h-3.5 w-3.5" /> Sematkan Tab
              </>
            )}
          </button>
          {contextTargetTab.url && (
            <button
              type="button"
              onClick={() => {
                refreshTabById(contextTargetTab.id);
                setTabContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-200/70 dark:hover:bg-white/10"
            >
              <RotateCw className="h-3.5 w-3.5" /> Muat Ulang Tab
            </button>
          )}
          <div className="my-1 border-t border-slate-200/80 dark:border-white/10" />
          <button
            type="button"
            disabled={closedTabs.length === 0}
            onClick={() => {
              reopenClosedTab();
              setTabContextMenu(null);
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-200/70 disabled:opacity-40 dark:hover:bg-white/10"
          >
            <span className="flex items-center gap-2">
              <RotateCcw className="h-3.5 w-3.5" /> Buka Tab Tertutup
            </span>
            <span className="text-[0.625rem] text-slate-400">
              {closedTabs.length > 0 ? closedTabs.length : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              closeOtherTabs(contextTargetTab.id);
              setTabContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" /> Tutup Tab Lainnya
          </button>
          <button
            type="button"
            disabled={Boolean(contextTargetTab.pinned)}
            onClick={() => {
              closeTab(contextTargetTab.id);
              setTabContextMenu(null);
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-rose-600 hover:bg-rose-500/10 disabled:opacity-40 dark:text-rose-400"
          >
            <span className="flex items-center gap-2">
              <X className="h-3.5 w-3.5" /> Tutup Tab
            </span>
            <span className="text-[0.625rem] opacity-70">Ctrl+W</span>
          </button>
        </div>
      )}
    </div>
  );
};
