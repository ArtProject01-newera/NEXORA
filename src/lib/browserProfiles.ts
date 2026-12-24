import type { AppId, BuiltInAppId, IconGlyph } from '../types/artdesk';
import type { SearchEngineId } from './webEngine';

export interface BrowserProfile {
  id: string;
  appId: AppId;
  name: string;
  shortName: string;
  packageName: string;
  accentHex: string;
  accentSoftClass: string;
  accentGradient: string;
  accentRingClass: string;
  glyph: IconGlyph;
  defaultSearchEngine: SearchEngineId;
  description: string;
  packagePatterns: string[];
  namePatterns: string[];
  isBuiltIn: boolean;
}

export const BROWSER_ENGINE_NOTE = {
  native:
    'Menggunakan Android System WebView (satu mesin bersama yang ringan, mendukung login/cookies, upload/download, dan Mode Desktop).',
  preview:
    'Mode Web Preview memuat situs melalui iframe langsung. Pada APK Android, semua browser memakai Android System WebView (bukan Chromium bundle terpisah).',
};

export const BROWSER_PROFILES: BrowserProfile[] = [
  {
    id: 'chrome',
    appId: 'browser',
    name: 'Chrome Browser',
    shortName: 'Chrome',
    packageName: 'com.android.chrome',
    accentHex: '#1a73e8',
    accentSoftClass: 'bg-blue-500/12 text-blue-600 dark:text-sky-300',
    accentGradient: 'from-blue-500 to-sky-400',
    accentRingClass: 'border-blue-500/60',
    glyph: 'chrome',
    defaultSearchEngine: 'google',
    description: 'Browser desktop gaya Windows 11 untuk Chrome berbasis Android WebView.',
    packagePatterns: ['com.android.chrome', 'com.chrome.', 'org.chromium.'],
    namePatterns: ['chrome', 'chromium'],
    isBuiltIn: true,
  },
  {
    id: 'edge',
    appId: 'edge',
    name: 'Microsoft Edge',
    shortName: 'Edge',
    packageName: 'com.microsoft.emmx',
    accentHex: '#0078d4',
    accentSoftClass: 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300',
    accentGradient: 'from-[#0078d4] via-sky-500 to-emerald-400',
    accentRingClass: 'border-cyan-500/60',
    glyph: 'edge',
    defaultSearchEngine: 'bing',
    description: 'Browser desktop gaya Windows 11 untuk Microsoft Edge.',
    packagePatterns: ['com.microsoft.emmx'],
    namePatterns: ['microsoft edge', 'edge browser'],
    isBuiltIn: true,
  },
  {
    id: 'firefox',
    appId: 'firefox',
    name: 'Firefox',
    shortName: 'Firefox',
    packageName: 'org.mozilla.firefox',
    accentHex: '#ff6611',
    accentSoftClass: 'bg-orange-500/12 text-orange-600 dark:text-orange-300',
    accentGradient: 'from-orange-500 via-rose-500 to-violet-600',
    accentRingClass: 'border-orange-500/60',
    glyph: 'firefox',
    defaultSearchEngine: 'google',
    description: 'Browser desktop gaya Windows 11 untuk Mozilla Firefox.',
    packagePatterns: ['org.mozilla.firefox', 'org.mozilla.fenix', 'org.mozilla.focus', 'org.mozilla.rocket'],
    namePatterns: ['firefox', 'mozilla'],
    isBuiltIn: true,
  },
  {
    id: 'opera',
    appId: 'opera',
    name: 'Opera',
    shortName: 'Opera',
    packageName: 'com.opera.browser',
    accentHex: '#ff1b2d',
    accentSoftClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-300',
    accentGradient: 'from-rose-600 to-red-500',
    accentRingClass: 'border-rose-500/60',
    glyph: 'opera',
    defaultSearchEngine: 'google',
    description: 'Browser desktop gaya Windows 11 untuk Opera Browser.',
    packagePatterns: ['com.opera.browser', 'com.opera.mini', 'com.opera.gx', 'com.opera.touch'],
    namePatterns: ['opera'],
    isBuiltIn: true,
  },
  {
    id: 'brave',
    appId: 'brave',
    name: 'Brave',
    shortName: 'Brave',
    packageName: 'com.brave.browser',
    accentHex: '#fb542b',
    accentSoftClass: 'bg-orange-600/12 text-orange-700 dark:text-amber-300',
    accentGradient: 'from-[#fb542b] to-amber-500',
    accentRingClass: 'border-orange-500/60',
    glyph: 'brave',
    defaultSearchEngine: 'duckduckgo',
    description: 'Browser desktop gaya Windows 11 untuk Brave Browser.',
    packagePatterns: ['com.brave.browser'],
    namePatterns: ['brave'],
    isBuiltIn: true,
  },
  {
    id: 'artdesk_browser',
    appId: 'artdesk_browser',
    name: 'NEXORA Browser',
    shortName: 'NEXORA',
    packageName: 'com.artdesk.launcher.browser',
    accentHex: '#4f46e5',
    accentSoftClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300',
    accentGradient: 'from-indigo-600 via-blue-500 to-cyan-400',
    accentRingClass: 'border-indigo-500/60',
    glyph: 'artdesk-browser',
    defaultSearchEngine: 'google',
    description: 'Browser desktop bawaan NEXORA bergaya Windows 11.',
    packagePatterns: ['com.artdesk.launcher.browser'],
    namePatterns: ['artdesk browser'],
    isBuiltIn: true,
  },
];

export const BUILT_IN_BROWSER_IDS: BuiltInAppId[] = [
  'browser',
  'edge',
  'firefox',
  'opera',
  'brave',
  'artdesk_browser',
];

export const GENERIC_BROWSER_PROFILE: BrowserProfile = {
  id: 'external-browser',
  appId: 'browser',
  name: 'Desktop Browser',
  shortName: 'Browser',
  packageName: '',
  accentHex: '#2563eb',
  accentSoftClass: 'bg-blue-500/12 text-blue-600 dark:text-sky-300',
  accentGradient: 'from-blue-600 to-sky-400',
  accentRingClass: 'border-blue-500/60',
  glyph: 'globe',
  defaultSearchEngine: 'google',
  description: 'Browser Android eksternal yang dijalankan dengan UI desktop Windows 11.',
  packagePatterns: [],
  namePatterns: [],
  isBuiltIn: false,
};

const EXTERNAL_BROWSER_PACKAGE_HINTS = [
  'com.sec.android.app.sbrowser',
  'com.vivaldi.browser',
  'com.duckduckgo.mobile.android',
  'com.kiwibrowser.browser',
  'mark.via.gp',
  'com.yandex.browser',
  'com.ucmobile',
  'mobi.mgeek.tunnybrowser',
  'com.cloudmosa.puffinfree',
  'org.torproject.torbrowser',
  'com.aloha.browser',
  'com.ecosia.android',
  'net.waterfox.android',
  'com.qwant.liberty',
  'com.microsoft.bing',
  'com.avg.securebrowser',
  'com.avast.android.secure.browser',
  'browser',
];

const EXTERNAL_BROWSER_NAME_HINTS = [
  'browser',
  'samsung internet',
  'vivaldi',
  'duckduckgo',
  'kiwi',
  'waterfox',
  'yandex',
  'uc browser',
  'dolphin',
  'aloha',
  'ecosia',
  'tor browser',
  'chromium',
  'peramban',
];

const NON_BROWSER_EXCLUSIONS = [
  'file manager',
  'file browser',
  'root browser',
  'music',
  'video',
  'gallery',
  'sql browser',
  'font browser',
  'android system webview',
];

export function getBrowserProfileById(appId?: AppId | string): BrowserProfile {
  const found = BROWSER_PROFILES.find((p) => p.appId === appId || p.id === appId);
  return found || BROWSER_PROFILES[0];
}

export function detectBrowserProfile(app?: {
  id: string;
  packageName?: string;
  name?: string;
  iconDataUrl?: string;
}): BrowserProfile | null {
  if (!app) return null;

  const direct = BROWSER_PROFILES.find((p) => p.appId === app.id);
  if (direct) return direct;

  const pkg = (app.packageName || '').toLowerCase();
  const name = (app.name || '').toLowerCase();

  // Never hijack non-browser utility apps that happen to contain "browser" in their label
  if (NON_BROWSER_EXCLUSIONS.some((word) => name.includes(word) || pkg.includes(word))) {
    return null;
  }

  for (const profile of BROWSER_PROFILES) {
    if (pkg && profile.packagePatterns.some((pat) => pkg.includes(pat))) {
      return {
        ...profile,
        appId: app.id as AppId,
        name: app.name || profile.name,
        packageName: app.packageName || profile.packageName,
        isBuiltIn: false,
      };
    }
    if (name && profile.namePatterns.some((pat) => name.includes(pat))) {
      return {
        ...profile,
        appId: app.id as AppId,
        name: app.name || profile.name,
        packageName: app.packageName || profile.packageName,
        isBuiltIn: false,
      };
    }
  }

  const matchesPkg = pkg && EXTERNAL_BROWSER_PACKAGE_HINTS.some((hint) => pkg.includes(hint));
  const matchesName = name && EXTERNAL_BROWSER_NAME_HINTS.some((hint) => name.includes(hint));

  if (matchesPkg || matchesName) {
    return {
      ...GENERIC_BROWSER_PROFILE,
      id: app.id,
      appId: app.id as AppId,
      name: app.name || 'Desktop Browser',
      shortName: (app.name || 'Browser').split(/\s+/)[0].slice(0, 12),
      packageName: app.packageName || '',
    };
  }

  return null;
}

export function isBrowserApp(app?: {
  id: string;
  packageName?: string;
  name?: string;
}): boolean {
  return detectBrowserProfile(app) !== null;
}
