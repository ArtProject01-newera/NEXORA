import { OFFICIAL_WEB_APPS, type WebAppEntry } from '../data/webApps';
import { loadStored, saveStored } from './storage';

export type SearchEngineId = 'google' | 'duckduckgo' | 'bing';

export const CUSTOM_WEBAPPS_KEY = 'custom_web_apps';
export const SEARCH_ENGINE_KEY = 'browser_search_engine';

export const SEARCH_ENGINES: Array<{ id: SearchEngineId; label: string; template: string }> = [
  { id: 'google', label: 'Google', template: 'https://www.google.com/search?q=' },
  { id: 'duckduckgo', label: 'DuckDuckGo', template: 'https://duckduckgo.com/?q=' },
  { id: 'bing', label: 'Bing', template: 'https://www.bing.com/search?q=' },
];

export function isSafeWebUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (typeof window !== 'undefined' && parsed.origin === window.location.origin) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function sanitizeWebUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return isSafeWebUrl(candidate) ? new URL(candidate).toString() : null;
}

export function buildSearchUrl(query: string, engine: SearchEngineId): string {
  const found = SEARCH_ENGINES.find((e) => e.id === engine) || SEARCH_ENGINES[0];
  return `${found.template}${encodeURIComponent(query)}`;
}

export function normalizeBrowserInput(raw: string, engine: SearchEngineId = 'google'): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return isSafeWebUrl(trimmed) ? new URL(trimmed).toString() : '';
  }
  if (!/\s/.test(trimmed) && (trimmed.includes('.') || /^localhost(:\d+)?(\/|$)/i.test(trimmed))) {
    const prefix = /^localhost(:\d+)?(\/|$)/i.test(trimmed) ? 'http://' : 'https://';
    const candidate = prefix + trimmed;
    if (isSafeWebUrl(candidate)) return new URL(candidate).toString();
  }
  return buildSearchUrl(trimmed, engine);
}

export function extractSiteTitle(url: string): string {
  if (!url) return 'New Tab';
  const all = [...OFFICIAL_WEB_APPS, ...loadCustomWebApps()];
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const matched = all.find((w) => {
      try {
        return new URL(w.url).hostname.replace(/^www\./, '') === host;
      } catch {
        return false;
      }
    });
    if (matched) return matched.name;
    return host || url.slice(0, 32);
  } catch {
    return url.slice(0, 32);
  }
}

export function loadCustomWebApps(): WebAppEntry[] {
  const items = loadStored<WebAppEntry[]>(CUSTOM_WEBAPPS_KEY, []);
  return Array.isArray(items)
    ? items.filter((item) => item && typeof item.id === 'string' && isSafeWebUrl(item.url))
    : [];
}

const webAppsSubscribers = new Set<(apps: WebAppEntry[]) => void>();

function notifyWebAppsSubscribers(next: WebAppEntry[]) {
  webAppsSubscribers.forEach((cb) => {
    try {
      cb(next);
    } catch {
      // Isolate listener errors
    }
  });
}

export function saveCustomWebApps(next: WebAppEntry[]): void {
  saveStored(CUSTOM_WEBAPPS_KEY, next);
  notifyWebAppsSubscribers(next);
}

export function subscribeCustomWebApps(cb: (apps: WebAppEntry[]) => void): () => void {
  webAppsSubscribers.add(cb);
  return () => {
    webAppsSubscribers.delete(cb);
  };
}
