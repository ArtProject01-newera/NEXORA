import type { IconGlyph } from '../types/artdesk';

export type WebAppCategory = 'Google' | 'Media' | 'Social & Chat' | 'Productivity' | 'Developer';

export interface WebAppEntry {
  id: string;
  name: string;
  url: string;
  category: WebAppCategory;
  icon: IconGlyph;
  accent: string;
  description: string;
  shortTag: string;
  prefersNativeWebView?: boolean;
  isCustom?: boolean;
}

export const OFFICIAL_WEB_APPS: WebAppEntry[] = [
  {
    id: 'wa-youtube',
    name: 'YouTube',
    url: 'https://www.youtube.com/',
    category: 'Media',
    icon: 'youtube',
    accent: 'from-red-500 to-rose-700',
    description: 'Tonton video, cari channel, dan nikmati YouTube resmi dengan dukungan fullscreen.',
    shortTag: 'YT',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-google',
    name: 'Google',
    url: 'https://www.google.com/',
    category: 'Google',
    icon: 'chrome',
    accent: 'from-blue-500 to-sky-600',
    description: 'Mesin pencari resmi Google dengan HTTPS.',
    shortTag: 'G',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-gmail',
    name: 'Gmail',
    url: 'https://mail.google.com/',
    category: 'Google',
    icon: 'message',
    accent: 'from-rose-500 to-red-600',
    description: 'Akses kotak masuk email Google resmi.',
    shortTag: 'M',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-gdrive',
    name: 'Google Drive',
    url: 'https://drive.google.com/',
    category: 'Google',
    icon: 'folder',
    accent: 'from-amber-400 to-emerald-500',
    description: 'Penyimpanan cloud, dokumen, dan file Google Drive.',
    shortTag: 'GD',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-gmaps',
    name: 'Google Maps',
    url: 'https://maps.google.com/',
    category: 'Google',
    icon: 'map-pin',
    accent: 'from-emerald-500 to-teal-600',
    description: 'Peta interaktif, rute, dan pencarian lokasi resmi Google.',
    shortTag: 'GM',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-wikipedia',
    name: 'Wikipedia',
    url: 'https://www.wikipedia.org/',
    category: 'Productivity',
    icon: 'globe',
    accent: 'from-slate-500 to-slate-800',
    description: 'Ensiklopedia bebas multibahasa.',
    shortTag: 'W',
    prefersNativeWebView: false,
  },
  {
    id: 'wa-discord',
    name: 'Discord Web',
    url: 'https://discord.com/app',
    category: 'Social & Chat',
    icon: 'message',
    accent: 'from-indigo-500 to-violet-700',
    description: 'Komunitas, chat teks, dan server suara melalui Discord Web.',
    shortTag: 'D',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-whatsapp',
    name: 'WhatsApp Web',
    url: 'https://web.whatsapp.com/',
    category: 'Social & Chat',
    icon: 'message',
    accent: 'from-emerald-500 to-green-600',
    description: 'Kirim dan terima pesan WhatsApp resmi langsung dari web.',
    shortTag: 'WA',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-github',
    name: 'GitHub',
    url: 'https://github.com/',
    category: 'Developer',
    icon: 'code',
    accent: 'from-slate-700 to-zinc-900',
    description: 'Repositori kode, pull request, dan kolaborasi developer.',
    shortTag: 'GH',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com/',
    category: 'Productivity',
    icon: 'compass',
    accent: 'from-teal-500 to-cyan-700',
    description: 'Akses situs resmi ChatGPT melalui browser atau Android WebView.',
    shortTag: 'CG',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-facebook',
    name: 'Facebook',
    url: 'https://www.facebook.com/',
    category: 'Social & Chat',
    icon: 'users',
    accent: 'from-blue-600 to-indigo-700',
    description: 'Jejaring sosial Facebook resmi.',
    shortTag: 'FB',
    prefersNativeWebView: true,
  },
  {
    id: 'wa-instagram',
    name: 'Instagram',
    url: 'https://www.instagram.com/',
    category: 'Social & Chat',
    icon: 'camera',
    accent: 'from-pink-500 via-rose-500 to-amber-500',
    description: 'Foto, Reels, dan pesan langsung Instagram resmi.',
    shortTag: 'IG',
    prefersNativeWebView: true,
  },
];

export const WEB_APP_CATEGORIES: Array<'All' | WebAppCategory> = [
  'All',
  'Google',
  'Media',
  'Social & Chat',
  'Productivity',
  'Developer',
];

export function isProbablyFrameBlocked(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return [
      'youtube.com',
      'google.com',
      'discord.com',
      'whatsapp.com',
      'github.com',
      'chatgpt.com',
      'openai.com',
      'facebook.com',
      'instagram.com',
    ].some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}
