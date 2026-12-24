/**
 * Universal Windows Desktop Web Mode configuration shared across all NEXORA browsers
 * (NEXORA Browser, Chrome, Edge, Firefox, Opera, Brave, YouTube, Web Apps, Android WebView).
 *
 * Strictly safe defaults:
 * - Default mode: Windows Desktop (true)
 * - Default User-Agent: Windows 11 Chrome x64
 * - Default layout viewport width: 1280px (true desktop breakpoints without cutoff)
 * - Zoom bounds: 50%–200%
 */

export type UserAgentPresetId =
  | 'windows-chrome'
  | 'windows-edge'
  | 'windows-firefox'
  | 'android-mobile'
  | 'custom';

export type DefaultWebsiteView = 'desktop' | 'mobile';

export type DesktopPageWidthOption = 0 | 1024 | 1280 | 1366 | 1440 | 1920;

export interface BrowserDesktopSettings {
  desktopMode: boolean;
  defaultView: DefaultWebsiteView;
  zoomPercent: number;
  defaultPageWidth: DesktopPageWidthOption;
  userAgentPreset: UserAgentPresetId;
  customUserAgent: string;
  lowRamTabOptimization: boolean;
}

export interface UserAgentPresetMeta {
  id: UserAgentPresetId;
  label: string;
  shortLabel: string;
  platform: 'Windows' | 'Android' | 'Custom';
  userAgent: string;
  description: string;
}

export const ZOOM_MIN = 50;
export const ZOOM_MAX = 200;
export const ZOOM_STEPS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200] as const;

export const PAGE_WIDTH_OPTIONS: ReadonlyArray<{
  value: DesktopPageWidthOption;
  label: string;
  description: string;
}> = [
  { value: 0, label: 'Auto (Sesuai Jendela)', description: 'Mengikuti lebar jendela browser aktif' },
  { value: 1024, label: '1024 px', description: 'Desktop ringkas / laptop kecil' },
  { value: 1280, label: '1280 px (Default)', description: 'Standar desktop Windows untuk YouTube, Google, Gmail, GitHub' },
  { value: 1366, label: '1366 px', description: 'Laptop HD widescreen' },
  { value: 1440, label: '1440 px', description: 'Desktop lebar / monitor QHD' },
  { value: 1920, label: '1920 px', description: 'Desktop Full HD (1080p)' },
];

export const WINDOWS_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
export const WINDOWS_EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
export const WINDOWS_FIREFOX_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
export const ANDROID_MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

export const USER_AGENT_PRESETS: ReadonlyArray<UserAgentPresetMeta> = [
  {
    id: 'windows-chrome',
    label: 'Windows 11 · Chrome (Default)',
    shortLabel: 'Win Chrome',
    platform: 'Windows',
    userAgent: WINDOWS_CHROME_UA,
    description: 'Kompatibilitas desktop tertinggi untuk Google, YouTube, Gmail, GitHub, Discord, Facebook.',
  },
  {
    id: 'windows-edge',
    label: 'Windows 11 · Microsoft Edge',
    shortLabel: 'Win Edge',
    platform: 'Windows',
    userAgent: WINDOWS_EDGE_UA,
    description: 'Identitas desktop Chromium Edge pada Windows x64.',
  },
  {
    id: 'windows-firefox',
    label: 'Windows 11 · Firefox',
    shortLabel: 'Win Firefox',
    platform: 'Windows',
    userAgent: WINDOWS_FIREFOX_UA,
    description: 'Alternatif identitas desktop Gecko untuk situs tertentu.',
  },
  {
    id: 'android-mobile',
    label: 'Android · Mobile Chrome',
    shortLabel: 'Mobile',
    platform: 'Android',
    userAgent: ANDROID_MOBILE_UA,
    description: 'Gunakan hanya bila website khusus membutuhkan tampilan seluler.',
  },
  {
    id: 'custom',
    label: 'Kustom (User-Agent)',
    shortLabel: 'Kustom',
    platform: 'Custom',
    userAgent: '',
    description: 'Atur string User-Agent manual (tanpa karakter baris baru).',
  },
];

export const DEFAULT_BROWSER_DESKTOP_SETTINGS: BrowserDesktopSettings = {
  desktopMode: true,
  defaultView: 'desktop',
  zoomPercent: 100,
  defaultPageWidth: 1280,
  userAgentPreset: 'windows-chrome',
  customUserAgent: '',
  lowRamTabOptimization: true,
};

export function clampZoomPercent(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return 100;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(num)));
}

export function sanitizePageWidth(raw: unknown): DesktopPageWidthOption {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (num === 0 || num === 1024 || num === 1280 || num === 1366 || num === 1440 || num === 1920) {
    return num;
  }
  return 1280;
}

export function sanitizeCustomUserAgent(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t\0]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320);
}

export function sanitizeBrowserDesktopSettings(
  raw: Partial<BrowserDesktopSettings> | null | undefined
): BrowserDesktopSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BROWSER_DESKTOP_SETTINGS };
  }
  const presetIds: UserAgentPresetId[] = [
    'windows-chrome',
    'windows-edge',
    'windows-firefox',
    'android-mobile',
    'custom',
  ];
  const preset = presetIds.includes(raw.userAgentPreset as UserAgentPresetId)
    ? (raw.userAgentPreset as UserAgentPresetId)
    : DEFAULT_BROWSER_DESKTOP_SETTINGS.userAgentPreset;
  const defaultView: DefaultWebsiteView = raw.defaultView === 'mobile' ? 'mobile' : 'desktop';
  return {
    desktopMode:
      typeof raw.desktopMode === 'boolean'
        ? raw.desktopMode
        : DEFAULT_BROWSER_DESKTOP_SETTINGS.desktopMode,
    defaultView,
    zoomPercent: clampZoomPercent(raw.zoomPercent ?? 100),
    defaultPageWidth: sanitizePageWidth(raw.defaultPageWidth ?? 1280),
    userAgentPreset: preset,
    customUserAgent: sanitizeCustomUserAgent(raw.customUserAgent),
    lowRamTabOptimization:
      typeof raw.lowRamTabOptimization === 'boolean'
        ? raw.lowRamTabOptimization
        : DEFAULT_BROWSER_DESKTOP_SETTINGS.lowRamTabOptimization,
  };
}

export function resolveEffectiveUserAgent(
  settings: Pick<BrowserDesktopSettings, 'userAgentPreset' | 'customUserAgent'>,
  desktopMode: boolean
): string {
  if (!desktopMode) {
    return ANDROID_MOBILE_UA;
  }
  if (settings.userAgentPreset === 'custom') {
    const custom = sanitizeCustomUserAgent(settings.customUserAgent);
    return custom || WINDOWS_CHROME_UA;
  }
  if (settings.userAgentPreset === 'android-mobile') {
    // When Desktop Mode is explicitly ON, keep desktop compatibility unless user switched to Mobile Mode
    return WINDOWS_CHROME_UA;
  }
  const match = USER_AGENT_PRESETS.find((p) => p.id === settings.userAgentPreset);
  return match?.userAgent || WINDOWS_CHROME_UA;
}

export interface ComputedDesktopViewport {
  isDesktopViewport: boolean;
  /** Logical CSS width delivered to the page/iframe */
  renderWidthPx: number;
  /** Logical CSS height delivered to the page/iframe */
  renderHeightPx: number;
  /** Auto-fit ratio when container is narrower than desktop target width */
  fitScale: number;
  /** Combined scale = fitScale * (zoomPercent / 100) */
  effectiveScale: number;
  /** Outer wrapper width in CSS px inside the scroll viewport */
  scaledWidthPx: number;
  /** Outer wrapper height in CSS px inside the scroll viewport */
  scaledHeightPx: number;
  /** True when horizontal scrolling should be shown */
  horizontalScrollNeeded: boolean;
}

export function computeDesktopViewportLayout(params: {
  desktopMode: boolean;
  containerWidth: number;
  containerHeight: number;
  defaultPageWidth: DesktopPageWidthOption;
  zoomPercent: number;
}): ComputedDesktopViewport {
  const cw = Math.max(240, Math.floor(params.containerWidth || 0));
  const ch = Math.max(200, Math.floor(params.containerHeight || 0));
  const zoomFactor = clampZoomPercent(params.zoomPercent) / 100;

  if (!params.desktopMode) {
    const mobileW = Math.min(390, cw);
    const renderW = mobileW;
    const renderH = Math.max(200, Math.round(ch / zoomFactor));
    return {
      isDesktopViewport: false,
      renderWidthPx: renderW,
      renderHeightPx: renderH,
      fitScale: 1,
      effectiveScale: zoomFactor,
      scaledWidthPx: Math.round(renderW * zoomFactor),
      scaledHeightPx: Math.round(renderH * zoomFactor),
      horizontalScrollNeeded: renderW * zoomFactor > cw + 2,
    };
  }

  const targetWidth =
    params.defaultPageWidth > 0 ? params.defaultPageWidth : cw;
  const needsFitDown = targetWidth > cw;
  const renderW = needsFitDown ? targetWidth : Math.max(cw, targetWidth);
  const fitScale = needsFitDown ? cw / targetWidth : 1;
  const effectiveScale = fitScale * zoomFactor;
  const renderH = Math.max(200, Math.round(ch / effectiveScale));
  const scaledW = Math.round(renderW * effectiveScale);
  const scaledH = Math.round(renderH * effectiveScale);

  return {
    isDesktopViewport: true,
    renderWidthPx: renderW,
    renderHeightPx: renderH,
    fitScale,
    effectiveScale,
    scaledWidthPx: scaledW,
    scaledHeightPx: scaledH,
    horizontalScrollNeeded: scaledW > cw + 2,
  };
}

export const DESKTOP_COMPATIBILITY_SITES: ReadonlyArray<{
  name: string;
  host: string;
  status: 'desktop' | 'note';
  note: string;
}> = [
  {
    name: 'Google',
    host: 'www.google.com',
    status: 'desktop',
    note: 'Tampilan desktop penuh dengan UA Windows 11 Chrome & viewport lebar.',
  },
  {
    name: 'YouTube',
    host: 'www.youtube.com',
    status: 'desktop',
    note: 'Tata letak PC lengkap (sidebar, grid video, komentar & pemutar HD).',
  },
  {
    name: 'Gmail',
    host: 'mail.google.com',
    status: 'desktop',
    note: 'Antarmuka inbox desktop pada APK Android System WebView.',
  },
  {
    name: 'GitHub',
    host: 'github.com',
    status: 'desktop',
    note: 'Tampilan repositori, code diff, dan PR desktop penuh.',
  },
  {
    name: 'Facebook',
    host: 'www.facebook.com',
    status: 'desktop',
    note: 'Meminta versi desktop resmi www.facebook.com (bukan m.facebook.com).',
  },
  {
    name: 'Discord',
    host: 'discord.com/app',
    status: 'desktop',
    note: 'Antarmuka web desktop lengkap dengan dukungan WebSocket & audio.',
  },
];

export const DESKTOP_HOST_REDIRECT_MAP: ReadonlyArray<{
  mobileHostPattern: RegExp;
  desktopHost: string;
}> = [
  { mobileHostPattern: /^m\.youtube\.com$/i, desktopHost: 'www.youtube.com' },
  { mobileHostPattern: /^m\.facebook\.com$/i, desktopHost: 'www.facebook.com' },
  { mobileHostPattern: /^mbasic\.facebook\.com$/i, desktopHost: 'www.facebook.com' },
  { mobileHostPattern: /^touch\.facebook\.com$/i, desktopHost: 'www.facebook.com' },
  { mobileHostPattern: /^mobile\.twitter\.com$/i, desktopHost: 'x.com' },
  { mobileHostPattern: /^m\.wikipedia\.org$/i, desktopHost: 'en.wikipedia.org' },
];

/**
 * Rewrites well-known forced mobile subdomains (e.g. m.youtube.com, m.facebook.com)
 * to their official desktop counterparts ONLY when Desktop Mode is active.
 */
export function preferDesktopUrl(rawUrl: string, desktopMode: boolean): string {
  if (!desktopMode || !rawUrl) return rawUrl;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return rawUrl;
    const host = parsed.hostname.toLowerCase();
    for (const rule of DESKTOP_HOST_REDIRECT_MAP) {
      if (rule.mobileHostPattern.test(host)) {
        parsed.hostname = rule.desktopHost;
        // Strip legacy m=1 mobile query hints without harming auth parameters
        if (parsed.searchParams.get('app') === 'm') {
          parsed.searchParams.delete('app');
        }
        return parsed.toString();
      }
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}
