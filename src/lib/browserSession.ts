/**
 * Per-profile browser storage isolation and auth/cookie compatibility helpers.
 * Strictly separates bookmarks, history, downloads, tabs, search engine, and zoom
 * per browser profile (Chrome, NEXORA Browser, Edge, Firefox, Opera, Brave, custom WebViews).
 * Never stores raw passwords, never copies cookies across websites, and never exposes tokens.
 */

export interface ProfileStorageKeys {
  profileId: string;
  bookmarks: string;
  history: string;
  downloads: string;
  tabs: string;
  searchEngine: string;
  zoom: string;
  desktopSettings: string;
}

export interface AuthSiteClassification {
  host: string;
  serviceLabel: string | null;
  isHttps: boolean;
  isKnownAuthService: boolean;
  prefersSystemBrowserForGoogleOAuth: boolean;
  webPreviewBlocked: boolean;
  compatibilityNote: string;
}

function sanitizeProfileId(rawId?: string): string {
  const clean = (rawId || 'browser').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return clean || 'browser';
}

export function getProfileStorageKeys(profileId?: string): ProfileStorageKeys {
  const id = sanitizeProfileId(profileId);
  return {
    profileId: id,
    bookmarks: `nexora_browser_${id}_bookmarks_v1`,
    history: `nexora_browser_${id}_history_v1`,
    downloads: `nexora_browser_${id}_downloads_v1`,
    tabs: `nexora_browser_${id}_tabs_v1`,
    searchEngine: `nexora_browser_${id}_search_v1`,
    zoom: `nexora_browser_${id}_zoom_v1`,
    desktopSettings: `nexora_browser_${id}_desktop_settings_v1`,
  };
}

export function getProfileTabSessionKey(profileId?: string, windowId?: string): string {
  const id = sanitizeProfileId(profileId);
  if (windowId) {
    const win = windowId.replace(/[^a-zA-Z0-9_-]/g, '');
    return `nexora_browser_${id}_win_${win}_tabs_v1`;
  }
  return `nexora_browser_${id}_tabs_v1`;
}

export function isSecureHttpsUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeBrowserNavigationUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const AUTH_SERVICE_RULES: Array<{
  pattern: RegExp;
  label: string;
  googleWebViewStrict: boolean;
  iframeBlocked: boolean;
  note: string;
}> = [
  {
    pattern: /(^|\.)accounts\.google\.com$/i,
    label: 'Google OAuth',
    googleWebViewStrict: true,
    iframeBlocked: true,
    note: 'Google menerapkan kebijakan keamanan ketat yang dapat menolak login langsung di WebView tertentu (disallowed_useragent). Gunakan tombol Buka di Browser Sistem bila ditolak.',
  },
  {
    pattern: /(^|\.)youtube\.com$/i,
    label: 'YouTube',
    googleWebViewStrict: true,
    iframeBlocked: true,
    note: 'YouTube menggunakan akun Google. Di APK Android, situs berjalan penuh lewat WebView; jika login Google dibatasi, buka autentikasi di browser sistem.',
  },
  {
    pattern: /(^|\.)mail\.google\.com$/i,
    label: 'Gmail',
    googleWebViewStrict: true,
    iframeBlocked: true,
    note: 'Gmail memerlukan HTTPS & autentikasi Google. Jika iframe Web Preview atau WebView membatasi login, buka langsung di browser sistem.',
  },
  {
    pattern: /(^|\.)google\.com$/i,
    label: 'Google',
    googleWebViewStrict: true,
    iframeBlocked: true,
    note: 'Layanan Google memerlukan cookie HTTPS penuh dan menolak embedding di iframe Web Preview.',
  },
  {
    pattern: /(^|\.)github\.com$/i,
    label: 'GitHub',
    googleWebViewStrict: false,
    iframeBlocked: true,
    note: 'GitHub mendukung login via Android System WebView (cookie & pop-up OAuth aktif). Diblokir di iframe Web Preview oleh kebijakan CSP GitHub.',
  },
  {
    pattern: /(^|\.)facebook\.com$|(^|\.)m\.facebook\.com$/i,
    label: 'Facebook',
    googleWebViewStrict: false,
    iframeBlocked: true,
    note: 'Facebook memerlukan cookie pihak ketiga & HTTPS untuk menjaga sesi login tetap aktif.',
  },
  {
    pattern: /(^|\.)login\.microsoftonline\.com$|(^|\.)account\.microsoft\.com$/i,
    label: 'Microsoft',
    googleWebViewStrict: false,
    iframeBlocked: true,
    note: 'Autentikasi Microsoft mendukung OAuth 2.0 HTTPS di Android System WebView dengan pop-up aktif.',
  },
];

export function classifyAuthSite(rawUrl?: string): AuthSiteClassification {
  if (!rawUrl || !rawUrl.trim()) {
    return {
      host: '',
      serviceLabel: null,
      isHttps: false,
      isKnownAuthService: false,
      prefersSystemBrowserForGoogleOAuth: false,
      webPreviewBlocked: false,
      compatibilityNote: 'Buka website HTTPS untuk memeriksa status koneksi, cookie, dan sesi.',
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {
      host: '',
      serviceLabel: null,
      isHttps: false,
      isKnownAuthService: false,
      prefersSystemBrowserForGoogleOAuth: false,
      webPreviewBlocked: false,
      compatibilityNote: 'Format URL tidak valid.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isHttps = parsed.protocol === 'https:';

  for (const rule of AUTH_SERVICE_RULES) {
    if (rule.pattern.test(host)) {
      return {
        host,
        serviceLabel: rule.label,
        isHttps,
        isKnownAuthService: true,
        prefersSystemBrowserForGoogleOAuth: rule.googleWebViewStrict,
        webPreviewBlocked: rule.iframeBlocked,
        compatibilityNote: rule.note,
      };
    }
  }

  const looksLikeLoginPath = /\/(login|signin|sign-in|oauth|auth|sso)(\/|$|\?)/i.test(
    parsed.pathname + parsed.search
  );

  return {
    host,
    serviceLabel: looksLikeLoginPath ? 'Halaman Login' : null,
    isHttps,
    isKnownAuthService: looksLikeLoginPath,
    prefersSystemBrowserForGoogleOAuth: false,
    webPreviewBlocked: false,
    compatibilityNote: isHttps
      ? 'Koneksi terenkripsi HTTPS. Cookie & sesi dikelola oleh engine browser tanpa menghapus sesi saat berpindah halaman.'
      : 'Peringatan: Situs ini menggunakan HTTP (tidak terenkripsi). Hindari memasukkan password di koneksi non-HTTPS.',
  };
}

export const ENGINE_COOKIE_LIMITATION_NOTE = {
  android:
    'Android System WebView menyimpan cookie secara persisten di penyimpanan aplikasi. Data tab, riwayat, bookmark, dan preferensi diisolasi per profil browser NEXORA; namun pada satu proses APK Android, CookieManager sistem bersifat bersama antar-WebView sehingga penghapusan global memengaruhi semua browser internal.',
  webPreview:
    'Mode Web Preview memakai iframe browser. Situs login modern (Google, YouTube, Gmail, GitHub, Facebook) memblokir iframe melalui X-Frame-Options/CSP; gunakan tombol Buka di Browser Sistem atau APK Android untuk login langsung.',
};
