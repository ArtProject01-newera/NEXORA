import React from 'react';
import {
  Calculator,
  CalendarDays,
  Camera,
  Clock,
  Code2,
  Compass,
  Cpu,
  Download,
  FileText,
  Film,
  Folder,
  Gamepad2,
  Globe,
  Image,
  LayoutGrid,
  MapPin,
  MessageSquare,
  Music,
  Palette,
  Play,
  Settings,
  Shield,
  ShoppingBag,
  Star,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';
import type { IconGlyph } from '../types/artdesk';

const ICON_MAP: Record<IconGlyph, React.ComponentType<{ className?: string }>> = {
  folder: Folder,
  settings: Settings,
  image: Image,
  'file-text': FileText,
  calculator: Calculator,
  calendar: CalendarDays,
  clock: Clock,
  grid: LayoutGrid,
  trash: Trash2,
  globe: Globe,
  chrome: Globe,
  edge: Compass,
  firefox: Globe,
  opera: Globe,
  brave: Shield,
  'artdesk-browser': Globe,
  camera: Camera,
  music: Music,
  video: Film,
  download: Download,
  youtube: Play,
  message: MessageSquare,
  users: Users,
  'map-pin': MapPin,
  play: Play,
  star: Star,
  compass: Compass,
  palette: Palette,
  terminal: Terminal,
  shield: Shield,
  cpu: Cpu,
  store: ShoppingBag,
  gamepad: Gamepad2,
  code: Code2,
};

interface AppIconProps {
  glyph: IconGlyph;
  accent: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  iconDataUrl?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppIconProps['size']>, { box: string; icon: string; dayText: string }> = {
  xs: { box: 'h-5 w-5 rounded-[0.375rem]', icon: 'h-3 w-3', dayText: 'text-[0.55rem]' },
  sm: { box: 'h-8 w-8 rounded-[0.5625rem]', icon: 'h-4 w-4', dayText: 'text-[0.8rem]' },
  md: { box: 'h-10 w-10 rounded-[0.6875rem]', icon: 'h-5 w-5', dayText: 'text-[0.95rem]' },
  lg: { box: 'h-12 w-12 rounded-[0.8125rem]', icon: 'h-6 w-6', dayText: 'text-[1.15rem]' },
  xl: { box: 'h-14 w-14 rounded-[0.9375rem]', icon: 'h-7 w-7', dayText: 'text-[1.35rem]' },
};

const ChromeBadge: React.FC = () => (
  <svg viewBox="0 0 48 48" className="relative z-10 h-[78%] w-[78%]" aria-hidden="true">
    <circle cx="24" cy="24" r="20" fill="#ffffff" />
    <path d="M24 4a20 20 0 0 1 17.32 10H24a10 10 0 0 0-8.66 5L8.2 9.4A19.94 19.94 0 0 1 24 4Z" fill="#EA4335" />
    <path d="M41.32 14A20 20 0 0 1 24 44l8.66-15A10 10 0 0 0 24 14h17.32Z" fill="#FBBC05" />
    <path d="M8.2 9.4 15.34 19A10 10 0 0 0 24 34a9.93 9.93 0 0 0 4.66-1.16L24 44A20 20 0 0 1 8.2 9.4Z" fill="#34A853" />
    <circle cx="24" cy="24" r="9.5" fill="#ffffff" />
    <circle cx="24" cy="24" r="7.5" fill="#4285F4" />
  </svg>
);

const EdgeBadge: React.FC = () => (
  <svg viewBox="0 0 48 48" className="relative z-10 h-[80%] w-[80%]" aria-hidden="true">
    <defs>
      <linearGradient id="edge-a" x1="6" y1="36" x2="40" y2="12" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0C59A4" />
        <stop offset="55%" stopColor="#1A8FE3" />
        <stop offset="100%" stopColor="#35D0B8" />
      </linearGradient>
      <linearGradient id="edge-b" x1="12" y1="10" x2="42" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#3DE2B8" />
        <stop offset="100%" stopColor="#0078D4" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="19" fill="url(#edge-a)" />
    <path d="M41.8 29.8C39.2 38.1 31.6 43 23.6 43c-8.3 0-15.2-5.7-15.8-13.2-.3-4.6 2-8.7 5.8-11 2.2-1.3 5.2-1.8 7.5-.7-3.4 2.2-5.3 5.8-5.1 9.6.3 5 4.4 8.7 9.6 8.7 3.8 0 7.1-1.9 9.1-4.8 1.9 0 4.8-.6 7.1-1.8Z" fill="#0B4F91" opacity="0.88" />
    <path d="M9.6 15.8C12.8 8.9 19.6 5 26.8 5c9.2 0 16.2 6.8 16.2 14.5 0 4.2-2.7 7.1-6.9 7.1-4.5 0-8-2.9-8-7.4 0-3.3-2.6-6.2-6.5-6.2-5.1 0-9 2.4-12 2.8Z" fill="url(#edge-b)" />
    <circle cx="25.5" cy="24.5" r="7" fill="#ffffff" />
  </svg>
);

const FirefoxBadge: React.FC = () => (
  <svg viewBox="0 0 48 48" className="relative z-10 h-[80%] w-[80%]" aria-hidden="true">
    <defs>
      <radialGradient id="ff-globe" cx="45%" cy="40%" r="60%">
        <stop offset="0%" stopColor="#9059FF" />
        <stop offset="100%" stopColor="#3B1D8F" />
      </radialGradient>
      <linearGradient id="ff-flame" x1="8" y1="8" x2="40" y2="40" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFEA00" />
        <stop offset="45%" stopColor="#FF7139" />
        <stop offset="100%" stopColor="#E6225B" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="25" r="12" fill="url(#ff-globe)" />
    <path d="M38.5 11.2c3.5 3.6 5.5 8.5 5.5 13.8 0 10.5-8.5 19-19 19S6 35.5 6 25c0-6.2 2.9-11.7 7.4-15.2.8 4.4 2.5 7.4 5.7 9.4-3.7 1.3-6.1 4.6-6.1 8.5 0 5.4 4.5 9.8 10 9.8 5.2 0 9.5-3.8 9.9-8.8.2-2.8-1-5.6-3-7.4 2.3-.5 4.4-.1 6.3 1.2-.2-4.2-1.4-7.8-3.8-10.7 2.2-.8 4.3-1 6.1-.6Z" fill="url(#ff-flame)" />
    <path d="M18.6 13.2c2.1-2.5 5.1-3.9 8.1-4.1-2.4 2.2-3.2 4.8-2.4 7.7-2.6-1-4.6-2-5.7-3.6Z" fill="#FFD100" />
  </svg>
);

const OperaBadge: React.FC = () => (
  <svg viewBox="0 0 48 48" className="relative z-10 h-[78%] w-[78%]" aria-hidden="true">
    <defs>
      <linearGradient id="op-ring" x1="24" y1="5" x2="24" y2="43" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF1B2D" />
        <stop offset="100%" stopColor="#A70014" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="19" fill="url(#op-ring)" />
    <ellipse cx="24" cy="24" rx="7.6" ry="12.2" fill="#ffffff" />
    <ellipse cx="26.5" cy="24" rx="10.4" ry="14.5" fill="none" stroke="#FF4A5A" strokeWidth="1.5" opacity="0.4" />
  </svg>
);

const BraveBadge: React.FC = () => (
  <svg viewBox="0 0 48 48" className="relative z-10 h-[80%] w-[80%]" aria-hidden="true">
    <defs>
      <linearGradient id="br-bg" x1="12" y1="6" x2="36" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF7A18" />
        <stop offset="55%" stopColor="#FB542B" />
        <stop offset="100%" stopColor="#C81E3A" />
      </linearGradient>
    </defs>
    <path d="M15 7h18l6 6-3 18-12 11L12 31 9 13l6-6Z" fill="url(#br-bg)" />
    <path d="M17 15h14l3 4-4 4 2 5-8 6-8-6 2-5-4-4 3-4Z" fill="#ffffff" />
    <path d="M24 23l3 4-3 2-3-2 3-4Z" fill="#FB542B" />
    <path d="M18.5 19.5h3.5l-1 2.2-2.5-.5v-1.7Zm11 0H26l1 2.2 2.5-.5v-1.7Z" fill="#1f2937" />
  </svg>
);

const ArtDeskBrowserBadge: React.FC = () => (
  <svg viewBox="0 0 48 48" className="relative z-10 h-[80%] w-[80%]" aria-hidden="true">
    <defs>
      <linearGradient id="ad-br" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#4F46E5" />
        <stop offset="55%" stopColor="#2563EB" />
        <stop offset="100%" stopColor="#06B6D4" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="19" fill="url(#ad-br)" />
    <path d="M24 10c7.7 0 14 6.3 14 14s-6.3 14-14 14-14-6.3-14-14 6.3-14 14-14Z" fill="none" stroke="#ffffff" strokeWidth="2.4" opacity="0.88" />
    <path d="M10 24h28M24 10c4.5 4.2 6.8 8.9 6.8 14S28.5 33.8 24 38c-4.5-4.2-6.8-8.9-6.8-14S19.5 14.2 24 10Z" fill="none" stroke="#ffffff" strokeWidth="2.1" opacity="0.82" />
    <circle cx="24" cy="24" r="4.2" fill="#ffffff" />
  </svg>
);

const YouTubeBadge: React.FC = () => (
  <svg viewBox="0 0 48 48" className="relative z-10 h-[78%] w-[78%]" aria-hidden="true">
    <rect x="4" y="10" width="40" height="28" rx="9" fill="#FF0000" />
    <path d="M20 18.5 31 24l-11 5.5v-11Z" fill="#FFFFFF" />
  </svg>
);

const GalleryBadge: React.FC = () => (
  <svg viewBox="0 0 48 48" className="relative z-10 h-[74%] w-[74%]" aria-hidden="true">
    <path d="M24 24V7a8.5 8.5 0 0 1 8.5 8.5V24H24Z" fill="#FBBC05" />
    <path d="M24 24h17a8.5 8.5 0 0 1-8.5 8.5H24V24Z" fill="#EA4335" />
    <path d="M24 24v17a8.5 8.5 0 0 1-8.5-8.5V24H24Z" fill="#4285F4" />
    <path d="M24 24H7a8.5 8.5 0 0 1 8.5-8.5H24V24Z" fill="#34A853" />
  </svg>
);

export const AppIcon: React.FC<AppIconProps> = ({
  glyph,
  accent,
  size = 'md',
  className = '',
  iconDataUrl,
  alt = '',
}) => {
  const cfg = SIZE_CLASSES[size];

  // Real Android PackageManager launcher icon takes highest priority
  if (iconDataUrl) {
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 items-center justify-center overflow-hidden bg-white/15 ${cfg.box} ${className}`}
      >
        <img
          src={iconDataUrl}
          alt={alt}
          className="relative z-10 h-full w-full object-cover"
          draggable={false}
        />
      </div>
    );
  }

  if (glyph === 'chrome') {
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 items-center justify-center bg-white ${cfg.box} ${className}`}
      >
        <ChromeBadge />
      </div>
    );
  }

  if (glyph === 'edge') {
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 items-center justify-center bg-white ${cfg.box} ${className}`}
      >
        <EdgeBadge />
      </div>
    );
  }

  if (glyph === 'firefox') {
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 items-center justify-center bg-white ${cfg.box} ${className}`}
      >
        <FirefoxBadge />
      </div>
    );
  }

  if (glyph === 'opera') {
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 items-center justify-center bg-white ${cfg.box} ${className}`}
      >
        <OperaBadge />
      </div>
    );
  }

  if (glyph === 'brave') {
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 items-center justify-center bg-white ${cfg.box} ${className}`}
      >
        <BraveBadge />
      </div>
    );
  }

  if (glyph === 'artdesk-browser') {
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 items-center justify-center bg-white ${cfg.box} ${className}`}
      >
        <ArtDeskBrowserBadge />
      </div>
    );
  }

  if (glyph === 'youtube') {
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 items-center justify-center bg-white ${cfg.box} ${className}`}
      >
        <YouTubeBadge />
      </div>
    );
  }

  if (glyph === 'image') {
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 items-center justify-center bg-white ${cfg.box} ${className}`}
      >
        <GalleryBadge />
      </div>
    );
  }

  if (glyph === 'calendar') {
    const day = new Date().getDate();
    return (
      <div
        className={`hd-glass-icon inline-flex shrink-0 flex-col items-center justify-between overflow-hidden bg-white ${cfg.box} ${className}`}
      >
        <div className="relative z-10 h-[26%] w-full bg-[#1a73e8]" />
        <div
          className={`relative z-10 flex flex-1 items-center justify-center font-bold leading-none text-slate-900 tabular-nums ${cfg.dayText}`}
        >
          {day}
        </div>
      </div>
    );
  }

  const Icon = ICON_MAP[glyph] || LayoutGrid;
  return (
    <div
      className={`hd-glass-icon inline-flex shrink-0 items-center justify-center bg-gradient-to-br ${accent} text-white ${cfg.box} ${className}`}
    >
      <Icon className={`relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)] ${cfg.icon}`} />
    </div>
  );
};
