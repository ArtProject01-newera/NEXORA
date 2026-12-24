import type { IconGlyph } from './artdesk';

export type StoreCategory =
  | 'Productivity'
  | 'Browser & Internet'
  | 'Design & Editing'
  | 'Development'
  | 'Education'
  | 'Multimedia'
  | 'File Management'
  | 'Utilities'
  | 'Communication'
  | 'Games';

export type CompatibilityStatus =
  | 'compatible'
  | 'partial'
  | 'not-tested'
  | 'not-compatible';

export interface StoreAppEntry {
  id: string;
  name: string;
  developer: string;
  category: StoreCategory;
  version: string;
  fileSizeMb: number;
  installerFormat: 'exe' | 'msi' | 'zip';
  downloadUrl: string; // Official HTTPS distribution URL
  directBinaryUrl?: boolean; // true if direct installer file link; false if official download portal
  officialPageUrl: string;
  githubRepo?: string; // Optional owner/repo for real GitHub Releases latest version check
  description: string;
  systemRequirements: string;
  compatibility: CompatibilityStatus;
  compatibilityNote: string;
  iconGlyph: IconGlyph;
  accent: string;
  screenshotTone: 'sapphire' | 'slate' | 'emerald' | 'indigo' | 'amber';
  screenshotHighlights: string[];
  featured?: boolean;
  popular?: boolean;
  latest?: boolean;
  recommended?: boolean;
}

export interface UpdateCheckResult {
  appId: string;
  installedVersion?: string;
  latestVersion: string | null;
  status: 'up-to-date' | 'update-available' | 'unknown' | 'error';
  source: string;
  downloadUrl?: string;
  checkedAt: number;
  note?: string;
}

export const STORE_CATEGORIES: StoreCategory[] = [
  'Productivity',
  'Browser & Internet',
  'Design & Editing',
  'Development',
  'Education',
  'Multimedia',
  'File Management',
  'Utilities',
  'Communication',
  'Games',
];

export const COMPATIBILITY_META: Record<
  CompatibilityStatus,
  { label: string; toneClass: string; shortNote: string }
> = {
  compatible: {
    label: 'Compatible',
    toneClass: 'text-emerald-600 dark:text-emerald-400',
    shortNote: 'Widely reported working under Wine (still requires native engine on Android).',
  },
  partial: {
    label: 'Partially Compatible',
    toneClass: 'text-amber-600 dark:text-amber-400',
    shortNote: 'Core features may work under Wine; hardware acceleration or DRM may be limited.',
  },
  'not-tested': {
    label: 'Not Tested',
    toneClass: 'text-slate-500 dark:text-slate-400',
    shortNote: 'Not yet tested inside NEXORA on ARM64 Android Wine/Box64.',
  },
  'not-compatible': {
    label: 'Not Compatible',
    toneClass: 'text-red-600 dark:text-red-400',
    shortNote: 'Known anti-tamper or OS-level requirements prevent running under Wine on Android.',
  },
};
