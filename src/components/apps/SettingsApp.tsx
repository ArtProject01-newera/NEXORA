import React, { useEffect, useMemo, useState } from 'react';
import nexoraLogoUrl from '../../assets/images/nexora_logo.png';
import {
  AppWindow,
  ArrowLeft,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Bell,
  Bluetooth,
  Check,
  ChevronRight,
  Clock,
  Cpu,
  Download,
  FolderOpen,
  Globe,
  HardDrive,
  Home,
  Image as ImageIcon,
  Keyboard,
  Layers,
  LayoutGrid,
  Lock,
  Monitor,
  Paintbrush,
  Plane,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Signal,
  Sparkles,
  Store,
  Sun,
  User,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLauncher } from '../../context/LauncherContext';
import {
  DEFAULT_UI_SCALE,
  GLASS_PRESETS,
  GLASS_TINT_OPTIONS,
  UI_SCALE_OPTIONS,
  normalizeUiScale,
} from '../../data/defaults';
import { formatBytes, isNativeAndroid, playSubtleChime } from '../../lib/androidBridge';
import { getDeviceLabel } from '../../lib/firebase';
import type { SettingsTab } from '../../types/artdesk';
import { AccountSettingsPanel } from './AccountSettingsPanel';
import { CompanionSettingsPanel } from './CompanionSettingsPanel';
import { WallpaperStudioApp } from './WallpaperStudioApp';
import { WindowsEnginePanel } from './WindowsEnginePanel';

type SettingsSection =
  | 'system'
  | 'devices'
  | 'personalization'
  | 'companion'
  | 'windows-engine'
  | 'apps'
  | 'account'
  | 'time'
  | 'privacy'
  | 'updates';

type SettingsRoute =
  | SettingsSection
  | 'sys-display'
  | 'sys-sound'
  | 'sys-storage'
  | 'sys-multitask'
  | 'sys-launcher'
  | 'dev-input'
  | 'pers-wallpaper';

const DEVICE_NAME_STORAGE_KEY = 'artdesk_device_name';

function mapInitialTabToRoute(tab?: SettingsTab): SettingsRoute {
  switch (tab) {
    case 'account':
      return 'account';
    case 'personalization':
      return 'personalization';
    case 'wallpaper':
      return 'pers-wallpaper';
    case 'companion':
      return 'companion';
    case 'winengine':
      return 'windows-engine';
    case 'display':
      return 'sys-display';
    case 'desktop':
    case 'taskbar':
      return 'sys-launcher';
    case 'lockscreen':
    case 'notifications':
      return 'privacy';
    case 'input':
      return 'dev-input';
    case 'about':
      return 'updates';
    default:
      return 'system';
  }
}

function getActiveSection(route: SettingsRoute): SettingsSection {
  if (route.startsWith('sys-')) return 'system';
  if (route === 'dev-input') return 'devices';
  if (route === 'pers-wallpaper') return 'personalization';
  return route as SettingsSection;
}

const SIDEBAR_ITEMS: Array<{
  id: SettingsSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  iconBg: string;
}> = [
  {
    id: 'system',
    label: 'Sistem',
    icon: Monitor,
    iconColor: 'text-sky-600 dark:text-sky-300',
    iconBg: 'bg-sky-500/15 dark:bg-sky-400/20',
  },
  {
    id: 'devices',
    label: 'Bluetooth & perangkat',
    icon: Bluetooth,
    iconColor: 'text-blue-600 dark:text-blue-300',
    iconBg: 'bg-blue-500/15 dark:bg-blue-400/20',
  },
  {
    id: 'personalization',
    label: 'Personalisasi',
    icon: Paintbrush,
    iconColor: 'text-cyan-600 dark:text-cyan-300',
    iconBg: 'bg-cyan-500/15 dark:bg-cyan-400/20',
  },
  {
    id: 'companion',
    label: 'Karakter Anime',
    icon: Sparkles,
    iconColor: 'text-pink-600 dark:text-pink-300',
    iconBg: 'bg-pink-500/15 dark:bg-pink-400/20',
  },
  {
    id: 'apps',
    label: 'Aplikasi',
    icon: LayoutGrid,
    iconColor: 'text-indigo-600 dark:text-indigo-300',
    iconBg: 'bg-indigo-500/15 dark:bg-indigo-400/20',
  },
  {
    id: 'windows-engine',
    label: 'Windows Engine',
    icon: Cpu,
    iconColor: 'text-sky-600 dark:text-sky-300',
    iconBg: 'bg-sky-500/15 dark:bg-sky-400/20',
  },
  {
    id: 'account',
    label: 'Akun',
    icon: User,
    iconColor: 'text-teal-600 dark:text-teal-300',
    iconBg: 'bg-teal-500/15 dark:bg-teal-400/20',
  },
  {
    id: 'time',
    label: 'Waktu dan bahasa',
    icon: Globe,
    iconColor: 'text-emerald-600 dark:text-emerald-300',
    iconBg: 'bg-emerald-500/15 dark:bg-emerald-400/20',
  },
  {
    id: 'privacy',
    label: 'Privasi dan keamanan',
    icon: Shield,
    iconColor: 'text-slate-600 dark:text-slate-200',
    iconBg: 'bg-slate-500/15 dark:bg-slate-400/20',
  },
  {
    id: 'updates',
    label: 'Pembaruan OS',
    icon: RefreshCw,
    iconColor: 'text-sky-600 dark:text-sky-300',
    iconBg: 'bg-sky-500/15 dark:bg-sky-400/20',
  },
];

interface SearchIndexEntry {
  route: SettingsRoute;
  title: string;
  sectionLabel: string;
  description: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  iconBg: string;
}

const SEARCH_INDEX: SearchIndexEntry[] = [
  {
    route: 'system',
    title: 'Sistem & Informasi Perangkat',
    sectionLabel: 'Sistem',
    description: 'Nama perangkat, platform, baterai, dan ringkasan RAM',
    keywords: 'sistem device nama perangkat ganti nama baterai ram platform info',
    icon: Monitor,
    iconColor: 'text-sky-600 dark:text-sky-300',
    iconBg: 'bg-sky-500/15',
  },
  {
    route: 'sys-display',
    title: 'Tampilan',
    sectionLabel: 'Sistem',
    description: 'Skala tampilan UI (65%–125%), kecerahan, warna, mode gelap/terang, night light',
    keywords: 'tampilan display skala scale ui 65 75 85 100 110 125 kecerahan brightness font night light gelap terang dark light tema warna resolusi',
    icon: Sun,
    iconColor: 'text-sky-600 dark:text-sky-300',
    iconBg: 'bg-sky-500/15',
  },
  {
    route: 'sys-sound',
    title: 'Suara',
    sectionLabel: 'Sistem',
    description: 'Volume, bisukan, dan sistem efek suara notifikasi',
    keywords: 'suara sound audio volume mute bisukan chime nada dering',
    icon: Volume2,
    iconColor: 'text-blue-600 dark:text-blue-300',
    iconBg: 'bg-blue-500/15',
  },
  {
    route: 'sys-storage',
    title: 'Penyimpanan',
    sectionLabel: 'Sistem',
    description: 'Ruang penyimpanan, kuota peramban, drive, dan sistem berkas',
    keywords: 'penyimpanan storage ruang disk memori drive file explorer berkas',
    icon: HardDrive,
    iconColor: 'text-indigo-600 dark:text-indigo-300',
    iconBg: 'bg-indigo-500/15',
  },
  {
    route: 'sys-multitask',
    title: 'Multitugas',
    sectionLabel: 'Sistem',
    description: 'Mode hemat RAM, batas jendela, transparansi, dan animasi',
    keywords: 'multitugas multitask window jendela low ram hemat ram transparansi blur animasi opasitas opacity split',
    icon: Layers,
    iconColor: 'text-cyan-600 dark:text-cyan-300',
    iconBg: 'bg-cyan-500/15',
  },
  {
    route: 'sys-launcher',
    title: 'Peluncur default',
    sectionLabel: 'Sistem',
    description: 'Ikon desktop, ukuran ikon, Dynamic Island, dan taskbar',
    keywords: 'peluncur launcher default desktop ikon icon taskbar dock dynamic island auto arrange susun pencarian',
    icon: Home,
    iconColor: 'text-amber-600 dark:text-amber-300',
    iconBg: 'bg-amber-500/15',
  },
  {
    route: 'devices',
    title: 'Bluetooth & perangkat',
    sectionLabel: 'Bluetooth & perangkat',
    description: 'Wi-Fi, Bluetooth, Data Seluler, Mode Pesawat, dan perangkat keras',
    keywords: 'bluetooth wifi jaringan data seluler pesawat airplane perangkat device',
    icon: Bluetooth,
    iconColor: 'text-blue-600 dark:text-blue-300',
    iconBg: 'bg-blue-500/15',
  },
  {
    route: 'dev-input',
    title: 'Keyboard & Mouse',
    sectionLabel: 'Bluetooth & perangkat',
    description: 'Klik ganda ikon dan daftar pintasan keyboard aktif',
    keywords: 'keyboard mouse shortcut pintasan sentuh touch double click klik ganda',
    icon: Keyboard,
    iconColor: 'text-slate-600 dark:text-slate-300',
    iconBg: 'bg-slate-500/15',
  },
  {
    route: 'personalization',
    title: 'Personalisasi',
    sectionLabel: 'Personalisasi',
    description: 'Profil tampilan, mode terang/gelap, transparansi kaca, dan tema',
    keywords: 'personalisasi tema theme gelap terang dark light transparansi kaca glass glassmorphism blur buram preset saturasi nama profil',
    icon: Paintbrush,
    iconColor: 'text-cyan-600 dark:text-cyan-300',
    iconBg: 'bg-cyan-500/15',
  },
  {
    route: 'pers-wallpaper',
    title: 'Studio Wallpaper',
    sectionLabel: 'Personalisasi',
    description: 'Pilih wallpaper bawaan, unggah gambar/video, dan atur peredupan',
    keywords: 'wallpaper latar belakang background gambar video studio',
    icon: ImageIcon,
    iconColor: 'text-sky-600 dark:text-sky-300',
    iconBg: 'bg-sky-500/15',
  },
  {
    route: 'companion',
    title: 'Karakter Anime (Yandere V2)',
    sectionLabel: 'Karakter Anime',
    description: 'Ekspresi otomatis, baterai, jaringan, ukuran, animasi, dan pratinjau PNG',
    keywords: 'anime yandere karakter ekspresi companion png baterai animasi ukuran posisi',
    icon: Sparkles,
    iconColor: 'text-pink-600 dark:text-pink-300',
    iconBg: 'bg-pink-500/15',
  },
  {
    route: 'apps',
    title: 'Aplikasi',
    sectionLabel: 'Aplikasi',
    description: 'Daftar aplikasi terpasang dan NEXORA Store',
    keywords: 'aplikasi apps nexora store terpasang install',
    icon: LayoutGrid,
    iconColor: 'text-indigo-600 dark:text-indigo-300',
    iconBg: 'bg-indigo-500/15',
  },
  {
    route: 'windows-engine',
    title: 'Windows Engine',
    sectionLabel: 'Windows Engine',
    description: 'Status engine, automatic setup, runtime Wine/Box64, repair, dan update',
    keywords: 'windows engine wine box64 fex dxvk exe container start stop repair update low resource',
    icon: Cpu,
    iconColor: 'text-sky-600 dark:text-sky-300',
    iconBg: 'bg-sky-500/15',
  },
  {
    route: 'account',
    title: 'Akun & NEXORA ID',
    sectionLabel: 'Akun',
    description: 'Login, sinkronisasi cloud, kata sandi, dan perangkat terhubung',
    keywords: 'akun account login sync sinkronisasi cloud password sandi google microsoft hapus',
    icon: User,
    iconColor: 'text-teal-600 dark:text-teal-300',
    iconBg: 'bg-teal-500/15',
  },
  {
    route: 'time',
    title: 'Waktu dan bahasa',
    sectionLabel: 'Waktu dan bahasa',
    description: 'Format 24 jam, tampilan detik, zona waktu, dan bahasa',
    keywords: 'waktu jam clock tanggal bahasa language zona waktu timezone 24 detik',
    icon: Globe,
    iconColor: 'text-emerald-600 dark:text-emerald-300',
    iconBg: 'bg-emerald-500/15',
  },
  {
    route: 'privacy',
    title: 'Privasi dan keamanan',
    sectionLabel: 'Privasi dan keamanan',
    description: 'Layar kunci, PIN 4 digit, notifikasi, dan mode Jangan Ganggu',
    keywords: 'privasi keamanan security lockscreen layar kunci pin notifikasi notification dnd jangan ganggu',
    icon: Shield,
    iconColor: 'text-slate-600 dark:text-slate-300',
    iconBg: 'bg-slate-500/15',
  },
  {
    route: 'updates',
    title: 'Pembaruan OS & Tentang NEXORA',
    sectionLabel: 'Pembaruan OS',
    description: 'Versi sistem, status bridge Android, dan reset pengaturan',
    keywords: 'pembaruan update os versi tentang about reset default pabrik apk android',
    icon: RefreshCw,
    iconColor: 'text-sky-600 dark:text-sky-300',
    iconBg: 'bg-sky-500/15',
  },
];

const SHORTCUTS_LIST = [
  { keys: 'Win / Ctrl + Esc', action: 'Buka atau tutup Menu Start' },
  { keys: 'Win + E', action: 'Buka File Explorer' },
  { keys: 'Win + D', action: 'Tampilkan atau pulihkan Desktop' },
  { keys: 'Win + L', action: 'Kunci layar NEXORA' },
  { keys: 'Win + Panah Kiri / Kanan', action: 'Snap jendela aktif ke kiri atau kanan' },
  { keys: 'Win + Panah Atas / Bawah', action: 'Perbesar, pulihkan, atau minimalkan jendela' },
  { keys: 'Alt + Tab', action: 'Berpindah antar jendela terbuka' },
  { keys: 'Alt + F4', action: 'Tutup jendela aktif' },
  { keys: 'Ctrl + C / X / V', action: 'Salin, potong, atau tempel item terpilih' },
  { keys: 'Ctrl + A', action: 'Pilih semua pintasan desktop' },
  { keys: 'F2', action: 'Ganti nama pintasan desktop terpilih' },
  { keys: 'Klik kanan / Tekan lama', action: 'Buka menu konteks' },
];

const GlassToggle: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  cardClass: string;
}> = ({ title, description, checked, onChange, cardClass }) => (
  <div className={`${cardClass} hd-light-sheen flex items-center justify-between gap-4 rounded-[1.375rem] px-4 py-3.5`}>
    <div className="min-w-0">
      <div className="text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">{title}</div>
      <div className="mt-0.5 text-[0.7188rem] leading-snug text-slate-500 dark:text-slate-300/80">
        {description}
      </div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`hd-press-glow relative h-6 w-11 shrink-0 rounded-full border transition-all duration-200 ${
        checked
          ? 'border-sky-300/70 bg-gradient-to-r from-[#1677ff] to-[#38bdf8] shadow-[0_2px_10px_rgba(22,119,255,0.32)]'
          : 'border-white/25 bg-slate-300/60 dark:bg-white/12'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-[1.125rem] w-[1.125rem] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.3)] transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

const NavRowCard: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  iconBg: string;
  title: string;
  description: string;
  onClick: () => void;
  cardClass: string;
  trailingText?: string;
}> = ({ icon: Icon, iconColor, iconBg, title, description, onClick, cardClass, trailingText }) => (
  <button
    type="button"
    onClick={onClick}
    className={`${cardClass} hd-settings-card-hover hd-light-sheen hd-press-glow flex w-full items-center gap-3.5 rounded-[1.375rem] px-4 py-3 text-left`}
  >
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 shadow-[0_6px_14px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.4)] ${iconBg}`}
    >
      <Icon className={`h-[1.125rem] w-[1.125rem] drop-shadow-[0_0_6px_rgba(56,189,248,0.35)] ${iconColor}`} />
    </div>
    <div className="min-w-0 flex-1">
      <div className="truncate text-[0.8125rem] font-semibold text-slate-800 dark:text-white">
        {title}
      </div>
      <div className="truncate text-[0.7188rem] text-slate-500 dark:text-slate-300/75">
        {description}
      </div>
    </div>
    {trailingText && (
      <span className="hidden shrink-0 text-[0.6875rem] font-medium text-sky-600 sm:inline dark:text-sky-300">
        {trailingText}
      </span>
    )}
    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-300/60" />
  </button>
);

const SubPageHeader: React.FC<{
  parentLabel: string;
  title: string;
  subtitle: string;
  onBack: () => void;
}> = ({ parentLabel, title, subtitle, onBack }) => (
  <div className="mb-4">
    <button
      type="button"
      onClick={onBack}
      className="mb-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-sky-700 transition hover:bg-white/60 dark:text-sky-300 dark:hover:bg-white/10"
    >
      <ArrowLeft className="h-3.5 w-3.5" />
      <span>Kembali ke {parentLabel}</span>
    </button>
    <h2 className="text-[1.375rem] font-bold tracking-tight text-slate-900 dark:text-white">{title}</h2>
    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
  </div>
);

export const SettingsApp: React.FC<{ initialTab?: SettingsTab }> = ({ initialTab }) => {
  const {
    settings,
    updateSettings,
    quickSettings,
    updateQuickSettings,
    toggleDarkMode,
    userProfile,
    updateUserProfile,
    activeWallpaper,
    apps,
    battery,
    online,
    systemStatus,
    requestSystemPermissions,
    deviceMemory,
    maxWindowsLimit,
    now,
    autoArrangeShortcuts,
    openAndroidPanel,
    openApp,
    pushNotification,
    resetAllData,
    showToast,
  } = useLauncher();

  const { firebaseUser, cloudProfile } = useAuth();

  const [route, setRoute] = useState<SettingsRoute>(() => mapInitialTabToRoute(initialTab));
  const [searchQuery, setSearchQuery] = useState('');
  const [pinDraft, setPinDraft] = useState(settings.lockPin);

  // Device name (persisted locally)
  const [deviceName, setDeviceName] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(DEVICE_NAME_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // ignore storage errors
    }
    return 'NEXORA-PC';
  });
  const [editingDeviceName, setEditingDeviceName] = useState(false);
  const [deviceNameDraft, setDeviceNameDraft] = useState(deviceName);

  // Live storage estimate
  const [storageEstimate, setStorageEstimate] = useState<{
    usage: number;
    quota: number;
    supported: boolean;
  }>({ usage: 0, quota: 0, supported: false });

  useEffect(() => {
    if (initialTab) {
      setRoute(mapInitialTabToRoute(initialTab));
    }
  }, [initialTab]);

  useEffect(() => {
    setPinDraft(settings.lockPin);
  }, [settings.lockPin]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return;
    let active = true;
    navigator.storage
      .estimate()
      .then((est) => {
        if (!active) return;
        setStorageEstimate({
          usage: est.usage ?? 0,
          quota: est.quota ?? 0,
          supported: Boolean(est.quota && est.quota > 0),
        });
      })
      .catch(() => {
        // leave unsupported
      });
    return () => {
      active = false;
    };
  }, [route]);

  const useGlass = settings.transparency;
  const cardClass = useGlass
    ? 'hd-settings-card'
    : 'bg-white/95 border border-slate-200/90 shadow-xs dark:bg-slate-800/95 dark:border-white/10';
  const inputSurfaceClass = useGlass
    ? 'bg-white/68 border border-white/80 focus-within:bg-white/90 focus-within:border-sky-400/70 dark:bg-slate-900/55 dark:border-white/15 dark:focus-within:bg-slate-900/80 dark:focus-within:border-sky-400/60'
    : 'bg-white border border-slate-200 focus-within:border-sky-500 dark:bg-slate-900 dark:border-white/15';
  const paneTransitionClass =
    settings.animations && !settings.lowRamMode ? 'animate-artdesk-fade-in' : '';

  const activeSection = getActiveSection(route);
  const deviceLabelInfo = useMemo(() => getDeviceLabel(), []);

  const profileName =
    cloudProfile?.username || firebaseUser?.displayName || userProfile.name || 'User';
  const profileAvatar =
    firebaseUser?.photoURL || cloudProfile?.avatarUrl || userProfile.avatarUrl;
  const profileSubtitle =
    firebaseUser?.email || userProfile.email || (isNativeAndroid() ? 'Android APK' : 'Akun lokal');

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const searchResults = useMemo(() => {
    if (!trimmedQuery) return [];
    return SEARCH_INDEX.filter(
      (item) =>
        item.title.toLowerCase().includes(trimmedQuery) ||
        item.sectionLabel.toLowerCase().includes(trimmedQuery) ||
        item.description.toLowerCase().includes(trimmedQuery) ||
        item.keywords.toLowerCase().includes(trimmedQuery)
    );
  }, [trimmedQuery]);

  const handleNavigate = (target: SettingsRoute) => {
    setRoute(target);
    setSearchQuery('');
  };

  const handleSaveDeviceName = () => {
    const cleaned = deviceNameDraft.trim();
    if (!cleaned) {
      showToast('Nama perangkat tidak boleh kosong');
      return;
    }
    setDeviceName(cleaned);
    try {
      window.localStorage.setItem(DEVICE_NAME_STORAGE_KEY, cleaned);
    } catch {
      // ignore storage errors
    }
    setEditingDeviceName(false);
    showToast(`Nama perangkat diubah menjadi ${cleaned}`);
  };

  const renderBatteryIcon = () => {
    const cls = battery.charging
      ? 'h-5 w-5 text-emerald-600 dark:text-emerald-400'
      : battery.level <= 20
        ? 'h-5 w-5 text-rose-500 dark:text-rose-400'
        : 'h-5 w-5 text-slate-700 dark:text-slate-200';
    if (battery.charging) return <BatteryCharging className={cls} />;
    if (battery.level <= 20) return <BatteryLow className={cls} />;
    if (battery.level <= 60) return <BatteryMedium className={cls} />;
    return <BatteryFull className={cls} />;
  };

  const formattedClock = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: settings.showSecondsInClock ? '2-digit' : undefined,
    hour12: !settings.use24HourClock,
  });

  const formattedDate = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const timezoneLabel = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Lokal';
    } catch {
      return 'Lokal';
    }
  })();

  const storagePercent =
    storageEstimate.supported && storageEstimate.quota > 0
      ? Math.min(100, Math.max(1, Math.round((storageEstimate.usage / storageEstimate.quota) * 100)))
      : 0;

  return (
    <div
      className={`flex h-full w-full flex-col sm:flex-row ${
        useGlass
          ? 'bg-gradient-to-br from-sky-100/45 via-white/35 to-blue-100/45 dark:from-slate-950/55 dark:via-slate-900/45 dark:to-sky-950/45'
          : 'bg-slate-50 dark:bg-slate-900'
      }`}
    >
      {/* Left Sidebar */}
      <aside
        className={`flex shrink-0 flex-col border-b sm:w-[14.875rem] sm:border-r sm:border-b-0 ${
          useGlass
            ? 'border-white/45 bg-white/22 dark:border-white/10 dark:bg-slate-950/24'
            : 'border-slate-200 bg-white/80 dark:border-white/10 dark:bg-slate-950/40'
        }`}
      >
        {/* User Profile Row */}
        <button
          type="button"
          onClick={() => handleNavigate('account')}
          className="mx-3 mt-3 mb-2.5 flex items-center gap-2.5 rounded-2xl p-2 text-left transition hover:bg-white/45 dark:hover:bg-white/8"
        >
          <img
            src={profileAvatar}
            alt={profileName}
            referrerPolicy="no-referrer"
            className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-white/85 shadow-sm dark:ring-white/20"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[0.8125rem] font-semibold text-slate-900 dark:text-white">
              {profileName}
            </div>
            <div className="truncate text-[0.6563rem] text-slate-500 dark:text-slate-400">
              {profileSubtitle}
            </div>
          </div>
        </button>

        {/* Sidebar Search Input */}
        <div className="px-3 pb-2.5">
          <div
            className={`${inputSurfaceClass} flex items-center gap-2 rounded-full px-3 py-1.5 shadow-2xs transition`}
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari setelan..."
              aria-label="Cari setelan di sidebar"
              className="w-full min-w-0 bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* 8 Navigation Categories */}
        <nav
          aria-label="Kategori Pengaturan"
          className="artdesk-scroll flex gap-1.5 overflow-x-auto px-3 pb-3 sm:flex-1 sm:flex-col sm:overflow-y-auto"
        >
          {SIDEBAR_ITEMS.map(({ id, label, icon: Icon, iconColor, iconBg }) => {
            const isActive = activeSection === id && !trimmedQuery;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[0.7813rem] whitespace-nowrap transition sm:w-full ${
                  useGlass
                    ? isActive
                      ? 'hd-settings-sidebar-item-active font-semibold text-slate-900 dark:text-white'
                      : 'hd-settings-sidebar-item font-medium text-slate-700 dark:text-slate-200'
                    : isActive
                      ? 'border border-sky-200 bg-sky-50 font-semibold text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/20 dark:text-white'
                      : 'border border-transparent font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/8'
                }`}
              >
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${iconBg}`}>
                  <Icon className={`h-3.5 w-3.5 ${iconColor}`} />
                </span>
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Content Panel */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Wide Search Bar */}
        <div className="shrink-0 px-4 pt-3.5 pb-2 sm:px-6">
          <div
            className={`${inputSurfaceClass} flex items-center gap-2.5 rounded-full px-4 py-2 shadow-xs transition`}
          >
            <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari pengaturan"
              aria-label="Cari pengaturan"
              className="w-full min-w-0 bg-transparent text-[0.8125rem] text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Bersihkan pencarian"
                className="rounded-full p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="artdesk-scroll min-w-0 flex-1 overflow-y-auto px-4 pt-2 pb-6 sm:px-6">
          {/* Search Results View */}
          {trimmedQuery ? (
            <div key={`search-${trimmedQuery}`} className={`max-w-3xl space-y-2.5 ${paneTransitionClass}`}>
              <h2 className="mb-3 text-lg font-bold text-slate-900 dark:text-white">
                Hasil pencarian untuk &ldquo;{searchQuery.trim()}&rdquo;
              </h2>
              {searchResults.length === 0 ? (
                <div className={`${cardClass} rounded-2xl p-6 text-center`}>
                  <Search className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                  <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Pengaturan tidak ditemukan
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Coba kata kunci lain seperti tampilan, suara, wallpaper, baterai, pin, atau taskbar.
                  </p>
                </div>
              ) : (
                searchResults.map((item) => (
                  <NavRowCard
                    key={item.route}
                    icon={item.icon}
                    iconColor={item.iconColor}
                    iconBg={item.iconBg}
                    title={item.title}
                    description={item.description}
                    trailingText={item.sectionLabel}
                    cardClass={cardClass}
                    onClick={() => handleNavigate(item.route)}
                  />
                ))
              )}
            </div>
          ) : route === 'account' ? (
            <div
              key="account"
              className={`${cardClass} overflow-hidden rounded-2xl ${paneTransitionClass}`}
            >
              <AccountSettingsPanel />
            </div>
          ) : route === 'pers-wallpaper' ? (
            <div key="pers-wallpaper" className={`flex h-full min-h-[26.25rem] flex-col ${paneTransitionClass}`}>
              <button
                type="button"
                onClick={() => setRoute('personalization')}
                className="mb-2.5 inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-sky-700 transition hover:bg-white/60 dark:text-sky-300 dark:hover:bg-white/10"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Kembali ke Personalisasi</span>
              </button>
              <div className={`${cardClass} min-h-0 flex-1 overflow-hidden rounded-2xl`}>
                <WallpaperStudioApp />
              </div>
            </div>
          ) : route === 'companion' ? (
            <div key="companion" className={`max-w-4xl ${paneTransitionClass}`}>
              <CompanionSettingsPanel cardClass={cardClass} />
            </div>
          ) : (
            <div key={route} className={`max-w-3xl space-y-2.5 ${paneTransitionClass}`}>
              {/* ===================== SISTEM ===================== */}
              {route === 'system' && (
                <>
                  <h2 className="mb-3 text-[1.375rem] font-bold tracking-tight text-slate-900 dark:text-white">
                    Sistem
                  </h2>

                  {/* Hero Device Info Card */}
                  <div className={`${cardClass} mb-3.5 rounded-2xl p-4 sm:p-5`}>
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-4">
                        {/* Miniature Monitor displaying active ArtDesk wallpaper */}
                        <div className="flex shrink-0 flex-col items-center">
                          <div className="relative h-[3.75rem] w-[6rem] overflow-hidden rounded-lg border-[3px] border-slate-800 bg-sky-900 shadow-md dark:border-slate-300/75">
                            {activeWallpaper.type === 'image' ? (
                              <img
                                src={activeWallpaper.src}
                                alt={activeWallpaper.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="h-full w-full bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-700" />
                            )}
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-white/0 via-white/10 to-white/30" />
                          </div>
                          <div className="h-2 w-5 rounded-b-sm bg-slate-300 dark:bg-slate-600" />
                          <div className="h-1 w-11 rounded-full bg-slate-300/90 shadow-xs dark:bg-slate-500" />
                        </div>

                        <div className="min-w-0">
                          {editingDeviceName ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                type="text"
                                value={deviceNameDraft}
                                onChange={(e) => setDeviceNameDraft(e.target.value.slice(0, 32))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveDeviceName();
                                  if (e.key === 'Escape') {
                                    setEditingDeviceName(false);
                                    setDeviceNameDraft(deviceName);
                                  }
                                }}
                                autoFocus
                                aria-label="Nama perangkat baru"
                                className="w-40 rounded-lg border border-sky-400 bg-white/90 px-2.5 py-1 text-sm font-semibold text-slate-900 outline-none dark:bg-slate-900 dark:text-white"
                              />
                              <button
                                type="button"
                                onClick={handleSaveDeviceName}
                                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-500"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDeviceName(false);
                                  setDeviceNameDraft(deviceName);
                                }}
                                className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-white/10"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="truncate text-[1.0625rem] font-bold tracking-tight text-slate-900 dark:text-white">
                              {deviceName}
                            </div>
                          )}

                          <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                            {deviceLabelInfo.platform} • {deviceMemory.ramGb} GB RAM
                          </div>
                          <div className="mt-0.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                            {isNativeAndroid() ? 'Mode Android APK aktif' : 'Mode Pratinjau Web'}
                            {storageEstimate.supported && storageEstimate.usage > 0
                              ? ` • Terpakai ${formatBytes(storageEstimate.usage)}`
                              : ''}
                          </div>

                          {!editingDeviceName && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeviceNameDraft(deviceName);
                                setEditingDeviceName(true);
                              }}
                              className="mt-1.5 inline-flex items-center rounded-md bg-sky-500/12 px-2 py-0.5 text-[0.7188rem] font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:bg-sky-400/15 dark:text-sky-300 dark:hover:bg-sky-400/25"
                            >
                              Ganti nama
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Right Battery Status */}
                      <div className="flex items-center gap-2 border-t border-slate-200/60 pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0 dark:border-white/10">
                        <div className="flex items-center gap-1.5">
                          {renderBatteryIcon()}
                          <span className="font-mono-tabular text-lg font-bold text-slate-900 dark:text-white">
                            {battery.supported ? `${battery.level}%` : '--'}
                          </span>
                        </div>
                        <span className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                          {battery.charging
                            ? 'Sedang mengisi daya'
                            : systemStatus.batterySaver
                              ? 'Penghemat baterai aktif'
                              : battery.supported
                                ? 'Baterai perangkat'
                                : 'Tidak terbaca di browser'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 5 System Menu Cards matching reference */}
                  <NavRowCard
                    icon={Sun}
                    iconColor="text-sky-600 dark:text-sky-300"
                    iconBg="bg-sky-500/15 dark:bg-sky-400/20"
                    title="Tampilan"
                    description="Skala UI, kecerahan, warna, penskalaan teks"
                    trailingText={`${Math.round(normalizeUiScale(settings.uiScale) * 100)}%`}
                    cardClass={cardClass}
                    onClick={() => setRoute('sys-display')}
                  />
                  <NavRowCard
                    icon={quickSettings.muted ? VolumeX : Volume2}
                    iconColor="text-blue-600 dark:text-blue-300"
                    iconBg="bg-blue-500/15 dark:bg-blue-400/20"
                    title="Suara"
                    description="Volume, perangkat suara, sistem suara"
                    trailingText={quickSettings.muted ? 'Bisukan' : `${quickSettings.volume}%`}
                    cardClass={cardClass}
                    onClick={() => setRoute('sys-sound')}
                  />
                  <NavRowCard
                    icon={HardDrive}
                    iconColor="text-indigo-600 dark:text-indigo-300"
                    iconBg="bg-indigo-500/15 dark:bg-indigo-400/20"
                    title="Penyimpanan"
                    description="Ruang penyimpanan, drive, sistem berkas"
                    trailingText={
                      storageEstimate.supported ? formatBytes(storageEstimate.usage) : undefined
                    }
                    cardClass={cardClass}
                    onClick={() => setRoute('sys-storage')}
                  />
                  <NavRowCard
                    icon={Layers}
                    iconColor="text-cyan-600 dark:text-cyan-300"
                    iconBg="bg-cyan-500/15 dark:bg-cyan-400/20"
                    title="Multitugas"
                    description="Sistem jendela, split screen, tugas"
                    trailingText={settings.lowRamMode ? 'Hemat RAM' : `Maks ${maxWindowsLimit} jendela`}
                    cardClass={cardClass}
                    onClick={() => setRoute('sys-multitask')}
                  />
                  <NavRowCard
                    icon={Home}
                    iconColor="text-amber-600 dark:text-amber-300"
                    iconBg="bg-amber-500/15 dark:bg-amber-400/20"
                    title="Peluncur default"
                    description="Atur peluncur default sistem"
                    cardClass={cardClass}
                    onClick={() => setRoute('sys-launcher')}
                  />
                </>
              )}

              {/* ===================== SISTEM > TAMPILAN ===================== */}
              {route === 'sys-display' && (
                <>
                  <SubPageHeader
                    parentLabel="Sistem"
                    title="Tampilan"
                    subtitle="Atur kecerahan overlay, mode warna, penskalaan teks, dan filter malam."
                    onBack={() => setRoute('system')}
                  />

                  <div className={`${cardClass} rounded-2xl p-4`}>
                    <div className="mb-2.5 text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                      Mode tampilan
                    </div>
                    <div className="inline-flex rounded-xl bg-slate-200/60 p-1 dark:bg-white/10">
                      {([
                        { id: 'light', label: 'Terang' },
                        { id: 'dark', label: 'Gelap' },
                      ] as const).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            if (settings.theme !== m.id) toggleDarkMode();
                          }}
                          className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                            settings.theme === m.id
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={`${cardClass} rounded-2xl p-4`}>
                    <div className="flex justify-between text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                      <span>Kecerahan peluncur</span>
                      <span className="font-mono-tabular text-sky-600 dark:text-sky-300">
                        {quickSettings.brightness}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={100}
                      value={quickSettings.brightness}
                      onChange={(e) => updateQuickSettings({ brightness: Number(e.target.value) })}
                      className="hd-glass-slider mt-3 w-full"
                    />
                  </div>

                  <div className={`${cardClass} rounded-2xl p-4`}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                          Skala tampilan (UI Scale)
                        </div>
                        <p className="mt-0.5 text-[0.7188rem] leading-snug text-slate-500 dark:text-slate-400">
                          Mengatur ukuran seluruh antarmuka NEXORA secara langsung tanpa mengubah resolusi sistem Android.
                        </p>
                      </div>
                      <span className="font-mono-tabular shrink-0 rounded-md bg-sky-500/15 px-2 py-0.5 text-[0.75rem] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                        {Math.round(normalizeUiScale(settings.uiScale) * 100)}%
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {UI_SCALE_OPTIONS.map((scale) => {
                        const pct = Math.round(scale * 100);
                        const active = normalizeUiScale(settings.uiScale) === scale;
                        const isDefault = scale === DEFAULT_UI_SCALE;
                        return (
                          <button
                            key={scale}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              updateSettings({ uiScale: scale });
                              showToast(`Skala tampilan diubah ke ${pct}%`);
                            }}
                            className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 transition ${
                              active
                                ? 'border-sky-500 bg-sky-500 text-white shadow-sm'
                                : 'border-slate-200/80 bg-white/70 text-slate-700 hover:border-sky-400/60 hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
                            }`}
                          >
                            <span className="font-mono-tabular text-xs font-bold leading-none">
                              {pct}%
                            </span>
                            {isDefault && (
                              <span
                                className={`mt-1 text-[0.5625rem] font-medium leading-none ${
                                  active ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                Default
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={`${cardClass} rounded-2xl p-4`}>
                    <div className="flex justify-between text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                      <span>Skala teks tambahan</span>
                      <span className="font-mono-tabular text-sky-600 dark:text-sky-300">
                        {Math.round(settings.fontScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={90}
                      max={115}
                      step={5}
                      value={Math.round(settings.fontScale * 100)}
                      onChange={(e) => updateSettings({ fontScale: Number(e.target.value) / 100 })}
                      className="hd-glass-slider mt-3 w-full"
                    />
                  </div>

                  <GlassToggle
                    title="Filter cahaya malam hangat"
                    description="Tambahkan lapisan amber lembut agar mata nyaman di malam hari."
                    checked={settings.nightLight}
                    onChange={(v) => updateSettings({ nightLight: v })}
                    cardClass={cardClass}
                  />

                  <button
                    type="button"
                    onClick={() => openAndroidPanel('display')}
                    className={`${cardClass} hd-settings-card-hover mt-1 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                  >
                    <Monitor className="h-4 w-4 text-sky-600 dark:text-sky-300" />
                    Buka Setelan Tampilan Android
                  </button>
                </>
              )}

              {/* ===================== SISTEM > SUARA ===================== */}
              {route === 'sys-sound' && (
                <>
                  <SubPageHeader
                    parentLabel="Sistem"
                    title="Suara"
                    subtitle="Kelola volume media, status bisukan, dan bunyi notifikasi NEXORA."
                    onBack={() => setRoute('system')}
                  />

                  <div className={`${cardClass} rounded-2xl p-4`}>
                    <div className="flex justify-between text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                      <span>Volume utama</span>
                      <span className="font-mono-tabular text-sky-600 dark:text-sky-300">
                        {quickSettings.muted ? 'Bisukan' : `${quickSettings.volume}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={quickSettings.muted ? 0 : quickSettings.volume}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        updateQuickSettings({ volume: val, muted: val === 0 });
                      }}
                      className="hd-glass-slider mt-3 w-full"
                    />
                  </div>

                  <GlassToggle
                    title="Bisukan semua suara"
                    description="Matikan sementara keluaran audio dan bunyi peringatan."
                    checked={quickSettings.muted}
                    onChange={(v) => updateQuickSettings({ muted: v })}
                    cardClass={cardClass}
                  />

                  <GlassToggle
                    title="Efek suara notifikasi"
                    description="Putar nada lembut Web Audio saat notifikasi baru masuk."
                    checked={settings.soundEffects}
                    onChange={(v) => updateSettings({ soundEffects: v })}
                    cardClass={cardClass}
                  />

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        playSubtleChime(quickSettings.volume, quickSettings.muted);
                        showToast(
                          quickSettings.muted
                            ? 'Suara sedang dibisukan'
                            : 'Memutar nada uji NEXORA'
                        );
                      }}
                      className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-500"
                    >
                      Uji suara notifikasi
                    </button>
                    <button
                      type="button"
                      onClick={() => openAndroidPanel('sound')}
                      className={`${cardClass} hd-settings-card-hover rounded-xl px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                    >
                      Buka Setelan Suara Android
                    </button>
                  </div>
                </>
              )}

              {/* ===================== SISTEM > PENYIMPANAN ===================== */}
              {route === 'sys-storage' && (
                <>
                  <SubPageHeader
                    parentLabel="Sistem"
                    title="Penyimpanan"
                    subtitle="Pantau penggunaan ruang penyimpanan lokal dan kapasitas memori perangkat."
                    onBack={() => setRoute('system')}
                  />

                  <div className={`${cardClass} rounded-2xl p-4 sm:p-5`}>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                          Penyimpanan lokal NEXORA
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {storageEstimate.supported
                            ? `${formatBytes(storageEstimate.usage)} digunakan dari kuota ${formatBytes(storageEstimate.quota)}`
                            : 'Estimasi kuota penyimpanan tidak tersedia di peramban ini.'}
                        </div>
                      </div>
                      {storageEstimate.supported && (
                        <span className="font-mono-tabular text-sm font-bold text-sky-600 dark:text-sky-300">
                          {storagePercent}%
                        </span>
                      )}
                    </div>
                    <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-600 transition-all"
                        style={{ width: `${storageEstimate.supported ? storagePercent : 0}%` }}
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[0.7188rem] text-slate-600 dark:text-slate-300">
                      <span>Profil RAM: {deviceMemory.ramGb} GB ({deviceMemory.source})</span>
                      <span>Batas jendela aktif: {maxWindowsLimit} jendela</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openApp('explorer')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-500"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Buka File Explorer
                    </button>
                    <button
                      type="button"
                      onClick={() => openAndroidPanel('storage')}
                      className={`${cardClass} hd-settings-card-hover rounded-xl px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                    >
                      Buka Penyimpanan Android
                    </button>
                  </div>
                </>
              )}

              {/* ===================== SISTEM > MULTITUGAS ===================== */}
              {route === 'sys-multitask' && (
                <>
                  <SubPageHeader
                    parentLabel="Sistem"
                    title="Multitugas"
                    subtitle="Optimalkan jendela mengambang, mode hemat RAM, efek kaca, dan animasi."
                    onBack={() => setRoute('system')}
                  />

                  <GlassToggle
                    title="Mode performa hemat RAM (Low-RAM)"
                    description={`Nonaktifkan blur berat & animasi untuk HP RAM 2–3 GB. Batas saat ini: ${maxWindowsLimit} jendela (${deviceMemory.ramGb} GB RAM).`}
                    checked={settings.lowRamMode}
                    onChange={(v) => updateSettings({ lowRamMode: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Pulihkan jendela saat mulai ulang"
                    description="Simpan posisi, ukuran, dan status snap jendela internal secara lokal."
                    checked={settings.restoreSessionOnBoot}
                    onChange={(v) => updateSettings({ restoreSessionOnBoot: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Transparansi kaca (Acrylic Glassmorphism)"
                    description="Aktifkan efek blur lembut pada jendela Pengaturan, taskbar, dan menu."
                    checked={settings.transparency}
                    onChange={(v) => updateSettings({ transparency: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Animasi halus"
                    description="Transisi ringan yang dioptimalkan untuk responsivitas sentuhan."
                    checked={settings.animations}
                    onChange={(v) => updateSettings({ animations: v })}
                    cardClass={cardClass}
                  />

                  <div className={`${cardClass} rounded-2xl p-4`}>
                    <div className="flex justify-between text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                      <span>Opasitas jendela</span>
                      <span className="font-mono-tabular text-sky-600 dark:text-sky-300">
                        {settings.windowOpacity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={70}
                      max={100}
                      step={1}
                      value={settings.windowOpacity}
                      onChange={(e) => updateSettings({ windowOpacity: Number(e.target.value) })}
                      className="hd-glass-slider mt-3 w-full"
                    />
                  </div>
                </>
              )}

              {/* ===================== SISTEM > PELUNCUR DEFAULT ===================== */}
              {route === 'sys-launcher' && (
                <>
                  <SubPageHeader
                    parentLabel="Sistem"
                    title="Peluncur default"
                    subtitle="Atur ikon desktop, taskbar, Dynamic Island, dan pengaturan peluncur sistem."
                    onBack={() => setRoute('system')}
                  />

                  <div className={`${cardClass} rounded-2xl p-4`}>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Ukuran ikon desktop
                        </div>
                        <div className="inline-flex rounded-xl bg-slate-200/60 p-1 dark:bg-white/10">
                          {([
                            { id: 'small', label: 'Kecil' },
                            { id: 'medium', label: 'Sedang' },
                            { id: 'large', label: 'Besar' },
                          ] as const).map((sz) => (
                            <button
                              key={sz.id}
                              type="button"
                              onClick={() => updateSettings({ iconSize: sz.id })}
                              className={`rounded-lg px-2.5 py-1 text-[0.7188rem] font-medium transition ${
                                settings.iconSize === sz.id
                                  ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500 dark:text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {sz.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Ukuran taskbar
                        </div>
                        <div className="inline-flex rounded-xl bg-slate-200/60 p-1 dark:bg-white/10">
                          {([
                            { id: 'compact', label: 'Kecil' },
                            { id: 'normal', label: 'Normal' },
                            { id: 'large', label: 'Besar' },
                          ] as const).map((sz) => (
                            <button
                              key={sz.id}
                              type="button"
                              onClick={() => updateSettings({ taskbarSize: sz.id })}
                              className={`rounded-lg px-2.5 py-1 text-[0.7188rem] font-medium transition ${
                                settings.taskbarSize === sz.id
                                  ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500 dark:text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {sz.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Perataan taskbar
                        </div>
                        <div className="inline-flex rounded-xl bg-slate-200/60 p-1 dark:bg-white/10">
                          {([
                            { id: 'center', label: 'Tengah' },
                            { id: 'left', label: 'Kiri' },
                          ] as const).map((al) => (
                            <button
                              key={al.id}
                              type="button"
                              onClick={() => updateSettings({ taskbarAlign: al.id })}
                              className={`rounded-lg px-3 py-1 text-[0.7188rem] font-medium transition ${
                                settings.taskbarAlign === al.id
                                  ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500 dark:text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {al.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <GlassToggle
                    title="Tampilkan ikon di desktop"
                    description="Matikan untuk tampilan desktop bersih khas HyperDesk."
                    checked={settings.showDesktopIcons}
                    onChange={(v) => updateSettings({ showDesktopIcons: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Susun ikon otomatis"
                    description="Rapikan pintasan desktop secara otomatis ke dalam kolom."
                    checked={settings.autoArrange}
                    onChange={(v) => updateSettings({ autoArrange: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Tampilkan label pintasan"
                    description="Munculkan nama aplikasi di bawah ikon desktop."
                    checked={settings.showDesktopLabels}
                    onChange={(v) => updateSettings({ showDesktopLabels: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Tampilkan Dynamic Island"
                    description="Kapsul status AI interaktif di bagian atas layar."
                    checked={settings.showDynamicIsland}
                    onChange={(v) => updateSettings({ showDynamicIsland: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Tampilkan pencarian di taskbar"
                    description="Munculkan tombol pencarian cepat di samping tombol Start."
                    checked={settings.showSearchInTaskbar}
                    onChange={(v) => updateSettings({ showSearchInTaskbar: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Sembunyikan taskbar saat maximize"
                    description="Saat jendela diperbesar penuh, sembunyikan taskbar agar ruang kerja maksimal (tombol tampilkan tetap tersedia di bawah)."
                    checked={Boolean(settings.hideTaskbarOnMaximize)}
                    onChange={(v) => updateSettings({ hideTaskbarOnMaximize: v })}
                    cardClass={cardClass}
                  />

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={autoArrangeShortcuts}
                      className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-500"
                    >
                      Rapikan ikon desktop sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() => openAndroidPanel('apps')}
                      className={`${cardClass} hd-settings-card-hover rounded-xl px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                    >
                      Setelan Aplikasi Default Android
                    </button>
                  </div>
                </>
              )}

              {/* ===================== BLUETOOTH & PERANGKAT ===================== */}
              {route === 'devices' && (() => {
                const isNative = systemStatus.source === 'android-native' || isNativeAndroid();
                const wifiDesc = !isNative
                  ? online
                    ? 'Mode pratinjau web: internet terdeteksi browser.'
                    : 'Mode pratinjau web: tidak ada koneksi internet.'
                  : systemStatus.wifiStatus === 'connected'
                    ? `Terhubung${systemStatus.wifiSsid ? ` · ${systemStatus.wifiSsid}` : ''}${
                        systemStatus.wifiSignalLevel !== null ? ` · Sinyal ${systemStatus.wifiSignalLevel}/4` : ''
                      }${systemStatus.wifiRssiDbm !== null ? ` (${systemStatus.wifiRssiDbm} dBm)` : ''}`
                    : systemStatus.wifiStatus === 'connected_no_internet'
                      ? `Terhubung tanpa internet${systemStatus.wifiSsid ? ` · ${systemStatus.wifiSsid}` : ''}`
                      : systemStatus.wifiStatus === 'enabled_disconnected'
                        ? 'Wi-Fi aktif tetapi belum terhubung ke jaringan.'
                        : systemStatus.wifiStatus === 'airplane'
                          ? 'Nonaktif karena Mode Pesawat.'
                          : 'Wi-Fi mati. Ketuk untuk membuka Pengaturan Wi-Fi Android.';

                const btDesc = !isNative
                  ? 'Kontrol perangkat Bluetooth asli tersedia di APK Android NEXORA.'
                  : !systemStatus.bluetoothEnabled
                    ? 'Bluetooth mati. Ketuk untuk membuka Pengaturan Bluetooth Android.'
                    : systemStatus.bluetoothConnected
                      ? `Terhubung ke ${Math.max(1, systemStatus.bluetoothConnectedCount)} perangkat Bluetooth.`
                      : systemStatus.bluetoothNeedsPermission
                        ? 'Bluetooth aktif. Beri izin Bluetooth untuk melihat perangkat terhubung.'
                        : 'Bluetooth aktif · Tidak ada perangkat terhubung.';

                const cellDesc = !isNative
                  ? 'Deteksi tipe sinyal 2G/3G/4G/LTE/5G asli aktif di APK Android NEXORA.'
                  : systemStatus.mobileDataState === 'airplane'
                    ? 'Nonaktif karena Mode Pesawat.'
                    : systemStatus.mobileDataState === 'no_sim'
                      ? 'SIM tidak terdeteksi atau belum siap.'
                      : systemStatus.mobileDataState === 'no_signal'
                        ? 'Tidak ada sinyal seluler (No Signal).'
                        : systemStatus.mobileDataState === 'connected'
                          ? `Internet seluler terhubung · ${systemStatus.cellularNetworkType}${
                              systemStatus.operatorName ? ` (${systemStatus.operatorName})` : ''
                            }${systemStatus.cellularSignalLevel !== null ? ` · Sinyal ${systemStatus.cellularSignalLevel}/4` : ''}`
                          : systemStatus.mobileDataState === 'connected_no_internet'
                            ? `Jaringan seluler tersedia (${systemStatus.cellularNetworkType}) tetapi tanpa akses internet.`
                            : systemStatus.mobileDataState === 'enabled_standby'
                              ? `Data seluler aktif · Siaga (${systemStatus.cellularNetworkType})${
                                  systemStatus.cellularSignalLevel !== null ? ` · Sinyal ${systemStatus.cellularSignalLevel}/4` : ''
                                }.`
                              : 'Data seluler mati. Ketuk untuk membuka Pengaturan Data Seluler Android.';

                const missingPerms = isNative ? systemStatus.permissions?.missingRuntime ?? [] : [];

                return (
                  <>
                    <h2 className="mb-3 text-[1.375rem] font-bold tracking-tight text-slate-900 dark:text-white">
                      Bluetooth & perangkat
                    </h2>

                    <GlassToggle
                      title="Wi-Fi"
                      description={wifiDesc}
                      checked={isNative ? Boolean(systemStatus.wifiEnabled) : online}
                      onChange={() => openAndroidPanel('internet')}
                      cardClass={cardClass}
                    />
                    <GlassToggle
                      title="Bluetooth"
                      description={btDesc}
                      checked={isNative ? Boolean(systemStatus.bluetoothEnabled) : false}
                      onChange={() => openAndroidPanel('bluetooth')}
                      cardClass={cardClass}
                    />
                    <GlassToggle
                      title="Data Seluler"
                      description={cellDesc}
                      checked={
                        isNative
                          ? Boolean(systemStatus.mobileDataEnabled || systemStatus.cellularConnected)
                          : false
                      }
                      onChange={() => openAndroidPanel('mobile_data')}
                      cardClass={cardClass}
                    />
                    <GlassToggle
                      title="Mode Pesawat"
                      description={
                        isNative
                          ? systemStatus.airplaneMode
                            ? 'Mode Pesawat aktif di sistem Android.'
                            : 'Mode Pesawat tidak aktif.'
                          : 'Pengaturan Mode Pesawat asli tersedia di APK Android NEXORA.'
                      }
                      checked={isNative ? systemStatus.airplaneMode : false}
                      onChange={() => openAndroidPanel('airplane')}
                      cardClass={cardClass}
                    />

                    {missingPerms.length > 0 && (
                      <div className={`${cardClass} mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-amber-400/40 bg-amber-500/10 p-3`}>
                        <div className="min-w-0 text-xs text-amber-900 dark:text-amber-100">
                          Beberapa izin opsional belum diberikan ({missingPerms.length}) untuk membaca SSID Wi-Fi, generasi jaringan 4G/5G, dan perangkat Bluetooth terhubung.
                        </div>
                        <button
                          type="button"
                          onClick={() => requestSystemPermissions()}
                          className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-500"
                        >
                          Minta Izin
                        </button>
                      </div>
                    )}

                    <NavRowCard
                      icon={Keyboard}
                      iconColor="text-slate-600 dark:text-slate-300"
                      iconBg="bg-slate-500/15 dark:bg-slate-400/20"
                      title="Keyboard & Mouse"
                      description="Klik ganda ikon dan daftar pintasan keyboard aktif"
                      cardClass={cardClass}
                      onClick={() => setRoute('dev-input')}
                    />

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openAndroidPanel('wifi')}
                        className={`${cardClass} hd-settings-card-hover inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                      >
                        <Wifi className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" />
                        Wi-Fi Android
                      </button>
                      <button
                        type="button"
                        onClick={() => openAndroidPanel('mobile_data')}
                        className={`${cardClass} hd-settings-card-hover inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                      >
                        <Signal className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" />
                        Data Seluler
                      </button>
                      <button
                        type="button"
                        onClick={() => openAndroidPanel('bluetooth')}
                        className={`${cardClass} hd-settings-card-hover inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                      >
                        <Bluetooth className="h-3.5 w-3.5 text-blue-600 dark:text-blue-300" />
                        Bluetooth Android
                      </button>
                      <button
                        type="button"
                        onClick={() => openAndroidPanel('airplane')}
                        className={`${cardClass} hd-settings-card-hover inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                      >
                        <Plane className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
                        Mode Pesawat Android
                      </button>
                      <button
                        type="button"
                        onClick={() => openAndroidPanel('battery_saver')}
                        className={`${cardClass} hd-settings-card-hover inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                      >
                        <BatteryCharging className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                        Hemat Baterai
                      </button>
                      <div className={`${cardClass} inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300`}>
                        <Signal className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        {isNative
                          ? systemStatus.internetValidated
                            ? `Online (${systemStatus.activeTransport === 'cellular' ? systemStatus.cellularNetworkType : 'Wi-Fi'})`
                            : systemStatus.wifiConnected || systemStatus.cellularConnected
                              ? 'Tanpa Internet'
                              : 'Offline'
                          : online
                            ? 'Online'
                            : 'Offline'}
                      </div>
                    </div>
                  </>
                );
              })()}

              {/* ===================== BLUETOOTH & PERANGKAT > INPUT ===================== */}
              {route === 'dev-input' && (
                <>
                  <SubPageHeader
                    parentLabel="Bluetooth & perangkat"
                    title="Keyboard & Mouse"
                    subtitle="Atur interaksi sentuh/mouse dan lihat pintasan keyboard NEXORA."
                    onBack={() => setRoute('devices')}
                  />

                  <GlassToggle
                    title="Klik ganda untuk membuka ikon desktop"
                    description="Klik tunggal memilih ikon; matikan agar nyaman untuk satu sentuhan di HP."
                    checked={settings.doubleClickOpen}
                    onChange={(v) => updateSettings({ doubleClickOpen: v })}
                    cardClass={cardClass}
                  />

                  <div className={`${cardClass} rounded-2xl p-4`}>
                    <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Pintasan keyboard aktif
                    </div>
                    <div className="divide-y divide-slate-200/70 dark:divide-white/10">
                      {SHORTCUTS_LIST.map((s) => (
                        <div
                          key={s.keys}
                          className="flex items-center justify-between gap-4 py-2 text-xs"
                        >
                          <span className="text-slate-700 dark:text-slate-200">{s.action}</span>
                          <span className="font-mono-tabular shrink-0 rounded-md bg-white/70 px-2 py-0.5 text-[0.6875rem] font-semibold text-slate-700 ring-1 ring-slate-200/70 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
                            {s.keys}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* ===================== PERSONALISASI ===================== */}
              {route === 'personalization' && (
                <>
                  <h2 className="mb-3 text-[1.375rem] font-bold tracking-tight text-slate-900 dark:text-white">
                    Personalisasi
                  </h2>

                  {/* Profile card */}
                  <div className={`${cardClass} flex items-center gap-4 rounded-2xl p-4`}>
                    <img
                      src={profileAvatar}
                      alt={profileName}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-white/85 shadow-sm dark:ring-white/20"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <label className="block text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                        Nama tampilan lokal
                      </label>
                      <input
                        type="text"
                        aria-label="Nama tampilan"
                        value={userProfile.name}
                        onChange={(e) => updateUserProfile({ name: e.target.value })}
                        className="w-full max-w-xs rounded-xl border border-slate-200/80 bg-white/70 px-3 py-1.5 text-sm font-medium text-slate-900 outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-900/60 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Theme toggle */}
                  <div className={`${cardClass} rounded-2xl p-4`}>
                    <div className="mb-2 text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                      Tema antarmuka
                    </div>
                    <div className="inline-flex rounded-xl bg-slate-200/60 p-1 dark:bg-white/10">
                      {([
                        { id: 'light', label: 'Mode Terang' },
                        { id: 'dark', label: 'Mode Gelap' },
                      ] as const).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => updateSettings({ theme: mode.id })}
                          className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                            settings.theme === mode.id
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500 dark:text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>

                    <div className="mt-4">
                      <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <span>Opasitas jendela</span>
                        <span className="font-mono-tabular text-sky-600 dark:text-sky-300">
                          {settings.windowOpacity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={70}
                        max={100}
                        step={1}
                        value={settings.windowOpacity}
                        onChange={(e) => updateSettings({ windowOpacity: Number(e.target.value) })}
                        className="hd-glass-slider mt-2.5 w-full"
                      />
                    </div>
                  </div>

                  <NavRowCard
                    icon={ImageIcon}
                    iconColor="text-sky-600 dark:text-sky-300"
                    iconBg="bg-sky-500/15 dark:bg-sky-400/20"
                    title="Studio Wallpaper"
                    description={`Wallpaper aktif: ${activeWallpaper.name}`}
                    cardClass={cardClass}
                    onClick={() => setRoute('pers-wallpaper')}
                  />
                  <NavRowCard
                    icon={Home}
                    iconColor="text-amber-600 dark:text-amber-300"
                    iconBg="bg-amber-500/15 dark:bg-amber-400/20"
                    title="Desktop & Taskbar"
                    description="Ukuran ikon, Dynamic Island, dan perataan taskbar"
                    cardClass={cardClass}
                    onClick={() => setRoute('sys-launcher')}
                  />

                  <GlassToggle
                    title="Transparansi kaca (Glassmorphism)"
                    description="Aktifkan permukaan akrilik semi-transparan di seluruh antarmuka."
                    checked={settings.transparency}
                    onChange={(v) => updateSettings({ transparency: v })}
                    cardClass={cardClass}
                  />

                  {/* Glassmorphism Studio */}
                  <div className={`${cardClass} space-y-4 rounded-2xl p-4`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                          Glassmorphism Studio
                        </div>
                        <div className="mt-0.5 text-[0.7188rem] text-slate-500 dark:text-slate-300/80">
                          Sesuaikan tingkat blur, transparansi, border, saturasi, dan warna kaca sesuai selera.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const fresh = GLASS_PRESETS[0];
                          updateSettings({
                            transparency: true,
                            glassPreset: fresh.id,
                            ...fresh.values,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/70 bg-white/60 px-2.5 py-1.5 text-[0.6875rem] font-semibold text-slate-700 transition hover:bg-white/90 dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/18"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    </div>

                    {/* Live Preview over Active Wallpaper */}
                    <div className="relative h-28 overflow-hidden rounded-2xl border border-white/45 bg-gradient-to-br from-sky-200 via-sky-400 to-blue-700 dark:border-white/15">
                      {activeWallpaper.type === 'image' && activeWallpaper.src && (
                        <img
                          src={activeWallpaper.src}
                          alt="Pratinjau kaca"
                          className="h-full w-full object-cover"
                        />
                      )}
                      {activeWallpaper.type === 'video' && activeWallpaper.src && (
                        <video
                          src={activeWallpaper.src}
                          muted
                          loop
                          autoPlay
                          playsInline
                          className="h-full w-full object-cover"
                        />
                      )}
                      <div className="absolute inset-0 flex items-center justify-center p-3">
                        <div
                          className={`hd-glass-panel flex w-full max-w-xs items-center justify-between gap-3 rounded-2xl px-4 py-3 ${
                            settings.transparency ? '' : 'bg-white/95 dark:bg-slate-900/95'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                              Pratinjau Kaca Buram
                            </div>
                            <div className="font-mono-tabular mt-0.5 text-[0.625rem] text-slate-600 dark:text-slate-300">
                              Blur {settings.glassBlur}px · Opasitas {settings.glassOpacity}% · Sat {settings.glassSaturation}%
                            </div>
                          </div>
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#1677ff] to-[#38bdf8] text-white shadow-sm">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quick Presets */}
                    <div>
                      <div className="mb-2 flex items-center justify-between text-[0.7188rem] font-semibold text-slate-700 dark:text-slate-200">
                        <span>Preset kaca</span>
                        {settings.glassPreset === 'custom' && (
                          <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[0.625rem] font-semibold text-[#1677ff] dark:text-sky-300">
                            Custom
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {GLASS_PRESETS.map((preset) => {
                          const active = settings.glassPreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                updateSettings({
                                  transparency: true,
                                  glassPreset: preset.id,
                                  ...preset.values,
                                })
                              }
                              className={`rounded-xl border px-3 py-2 text-left transition ${
                                active
                                  ? 'border-[#1677ff] bg-[#1677ff]/12 text-[#1677ff] shadow-xs dark:border-sky-400 dark:bg-sky-400/18 dark:text-sky-200'
                                  : 'border-white/40 bg-white/40 text-slate-700 hover:bg-white/65 dark:border-white/12 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14'
                              }`}
                            >
                              <div className="text-xs font-semibold">{preset.label}</div>
                              <div className="mt-0.5 text-[0.625rem] leading-tight opacity-75">
                                {preset.desc}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Sliders */}
                    <div className={`grid gap-3.5 sm:grid-cols-2 ${settings.transparency ? '' : 'opacity-50'}`}>
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                          <span>Blur kaca</span>
                          <span className="font-mono-tabular text-[#1677ff] dark:text-sky-300">
                            {settings.glassBlur}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={40}
                          step={1}
                          value={settings.glassBlur}
                          disabled={!settings.transparency}
                          onChange={(e) =>
                            updateSettings({
                              glassPreset: 'custom',
                              glassBlur: Number(e.target.value),
                            })
                          }
                          className="hd-glass-slider mt-2 w-full"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                          <span>Opasitas kaca</span>
                          <span className="font-mono-tabular text-[#1677ff] dark:text-sky-300">
                            {settings.glassOpacity}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={15}
                          max={85}
                          step={1}
                          value={settings.glassOpacity}
                          disabled={!settings.transparency}
                          onChange={(e) =>
                            updateSettings({
                              glassPreset: 'custom',
                              glassOpacity: Number(e.target.value),
                            })
                          }
                          className="hd-glass-slider mt-2 w-full"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                          <span>Ketebalan border kaca</span>
                          <span className="font-mono-tabular text-[#1677ff] dark:text-sky-300">
                            {settings.glassBorderOpacity}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={90}
                          step={1}
                          value={settings.glassBorderOpacity}
                          disabled={!settings.transparency}
                          onChange={(e) =>
                            updateSettings({
                              glassPreset: 'custom',
                              glassBorderOpacity: Number(e.target.value),
                            })
                          }
                          className="hd-glass-slider mt-2 w-full"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                          <span>Saturasi warna kaca</span>
                          <span className="font-mono-tabular text-[#1677ff] dark:text-sky-300">
                            {settings.glassSaturation}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={100}
                          max={220}
                          step={5}
                          value={settings.glassSaturation}
                          disabled={!settings.transparency}
                          onChange={(e) =>
                            updateSettings({
                              glassPreset: 'custom',
                              glassSaturation: Number(e.target.value),
                            })
                          }
                          className="hd-glass-slider mt-2 w-full"
                        />
                      </div>
                    </div>

                    {/* Glass Tint Selector */}
                    <div>
                      <div className="mb-2 text-[0.7188rem] font-semibold text-slate-700 dark:text-slate-200">
                        Nuansa warna kaca
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {GLASS_TINT_OPTIONS.map((opt) => {
                          const active = settings.glassTint === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={!settings.transparency}
                              onClick={() =>
                                updateSettings({
                                  glassPreset: 'custom',
                                  glassTint: opt.id,
                                })
                              }
                              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                                active
                                  ? 'border-[#1677ff] bg-[#1677ff]/12 text-[#1677ff] dark:border-sky-400 dark:bg-sky-400/18 dark:text-sky-200'
                                  : 'border-white/40 bg-white/40 text-slate-700 hover:bg-white/65 dark:border-white/12 dark:bg-white/8 dark:text-slate-200'
                              }`}
                            >
                              <span
                                className={`h-3.5 w-3.5 rounded-full border border-slate-400/40 ${opt.swatch}`}
                              />
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <GlassToggle
                    title="Animasi halus"
                    description="Transisi halus saat membuka jendela dan berpindah halaman setelan."
                    checked={settings.animations}
                    onChange={(v) => updateSettings({ animations: v })}
                    cardClass={cardClass}
                  />
                </>
              )}

              {/* ===================== APLIKASI ===================== */}
              {route === 'apps' && (
                <>
                  <h2 className="mb-3 text-[1.375rem] font-bold tracking-tight text-slate-900 dark:text-white">
                    Aplikasi
                  </h2>

                  <div className={`${cardClass} flex items-center justify-between rounded-2xl p-4`}>
                    <div>
                      <div className="text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                        Aplikasi terpasang di NEXORA
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Total {apps.length} aplikasi internal & sistem siap digunakan.
                      </div>
                    </div>
                    <span className="font-mono-tabular rounded-xl bg-sky-500/15 px-3 py-1.5 text-sm font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                      {apps.length}
                    </span>
                  </div>

                  <NavRowCard
                    icon={AppWindow}
                    iconColor="text-indigo-600 dark:text-indigo-300"
                    iconBg="bg-indigo-500/15 dark:bg-indigo-400/20"
                    title="Aplikasi Terpasang"
                    description="Lihat dan kelola seluruh daftar aplikasi launcher"
                    cardClass={cardClass}
                    onClick={() => openApp('apps')}
                  />
                  <NavRowCard
                    icon={Store}
                    iconColor="text-sky-600 dark:text-sky-300"
                    iconBg="bg-sky-500/15 dark:bg-sky-400/20"
                    title="NEXORA Store"
                    description="Jelajahi katalog aplikasi, pembaruan, dan perpustakaan"
                    cardClass={cardClass}
                    onClick={() => openApp('nexorastore')}
                  />
                  <NavRowCard
                    icon={Cpu}
                    iconColor="text-sky-600 dark:text-sky-300"
                    iconBg="bg-sky-500/15 dark:bg-sky-400/20"
                    title="Windows Engine"
                    description="Kontrol engine, automatic setup, dependency check, dan repair"
                    cardClass={cardClass}
                    onClick={() => setRoute('windows-engine')}
                  />
                  <NavRowCard
                    icon={FolderOpen}
                    iconColor="text-amber-600 dark:text-amber-300"
                    iconBg="bg-amber-500/15 dark:bg-amber-400/20"
                    title="File Explorer"
                    description="Kelola file APK, EXE, ZIP, dan dokumen internal"
                    cardClass={cardClass}
                    onClick={() => openApp('explorer')}
                  />
                  <button
                    type="button"
                    onClick={() => openAndroidPanel('apps')}
                    className={`${cardClass} hd-settings-card-hover mt-1 rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                  >
                    Buka Setelan Aplikasi Android
                  </button>
                </>
              )}

              {/* ===================== WINDOWS ENGINE (UNIFIED PANEL) ===================== */}
              {route === 'windows-engine' && (
                <WindowsEnginePanel embedded onNotify={showToast} />
              )}

              {/* ===================== WAKTU DAN BAHASA ===================== */}
              {route === 'time' && (
                <>
                  <h2 className="mb-3 text-[1.375rem] font-bold tracking-tight text-slate-900 dark:text-white">
                    Waktu dan bahasa
                  </h2>

                  <div className={`${cardClass} rounded-2xl p-4 sm:p-5`}>
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="font-mono-tabular text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                          {formattedClock}
                        </div>
                        <div className="mt-1 text-xs capitalize text-slate-600 dark:text-slate-300">
                          {formattedDate}
                        </div>
                        <div className="mt-0.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                          Zona waktu: {timezoneLabel}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openApp('clock')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-sky-500"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Buka Jam & Alarm
                      </button>
                    </div>
                  </div>

                  <GlassToggle
                    title="Format jam 24 jam"
                    description="Gunakan format 24 jam pada taskbar, Dynamic Island, dan layar kunci."
                    checked={settings.use24HourClock}
                    onChange={(v) => updateSettings({ use24HourClock: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Tampilkan detik di jam taskbar"
                    description="Matikan untuk menghemat daya dan kerja latar belakang pada perangkat RAM kecil."
                    checked={settings.showSecondsInClock}
                    onChange={(v) => updateSettings({ showSecondsInClock: v })}
                    cardClass={cardClass}
                  />

                  <div className={`${cardClass} flex items-center gap-3.5 rounded-2xl px-4 py-3.5`}>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 dark:bg-emerald-400/20">
                      <Globe className="h-[1.125rem] w-[1.125rem] text-emerald-600 dark:text-emerald-300" />
                    </div>
                    <div>
                      <div className="text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
                        Bahasa Indonesia (ID)
                      </div>
                      <div className="text-[0.7188rem] text-slate-500 dark:text-slate-400">
                        Bahasa antarmuka utama yang aktif pada Pengaturan NEXORA.
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* ===================== PRIVASI DAN KEAMANAN ===================== */}
              {route === 'privacy' && (
                <>
                  <h2 className="mb-3 text-[1.375rem] font-bold tracking-tight text-slate-900 dark:text-white">
                    Privasi dan keamanan
                  </h2>

                  <div className="flex items-center gap-2 pt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <Lock className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" />
                    Layar Kunci
                  </div>
                  <GlassToggle
                    title="Tampilkan layar kunci saat mulai ulang"
                    description="Munculkan jam dan profil NEXORA ketika peluncur dimulai ulang."
                    checked={settings.lockScreenEnabled}
                    onChange={(v) => updateSettings({ lockScreenEnabled: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Wajibkan PIN 4 digit"
                    description="Minta PIN sebelum kembali masuk ke desktop NEXORA."
                    checked={settings.lockPinEnabled}
                    onChange={(v) => updateSettings({ lockPinEnabled: v })}
                    cardClass={cardClass}
                  />

                  {settings.lockPinEnabled && (
                    <div className={`${cardClass} flex flex-wrap items-end gap-2.5 rounded-2xl p-4`}>
                      <label className="block">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          PIN 4 digit
                        </span>
                        <input
                          type="password"
                          maxLength={4}
                          inputMode="numeric"
                          value={pinDraft}
                          onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          className="font-mono-tabular mt-1 block w-36 rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2 text-sm tracking-widest text-slate-900 outline-none focus:border-sky-500 dark:border-white/15 dark:bg-slate-900/70 dark:text-white"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (pinDraft.length !== 4) {
                            showToast('PIN harus terdiri dari tepat 4 digit');
                            return;
                          }
                          updateSettings({ lockPin: pinDraft });
                          showToast('PIN layar kunci berhasil diperbarui');
                        }}
                        className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-500"
                      >
                        Simpan PIN
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <Bell className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" />
                    Notifikasi
                  </div>
                  <GlassToggle
                    title="Aktifkan notifikasi"
                    description="Tampilkan peringatan masuk di Notification Center NEXORA."
                    checked={settings.notificationsEnabled}
                    onChange={(v) => updateSettings({ notificationsEnabled: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Jangan Ganggu (DND)"
                    description="Hentikan pop-up notifikasi sementara di Dynamic Island."
                    checked={quickSettings.dnd}
                    onChange={(v) => updateQuickSettings({ dnd: v })}
                    cardClass={cardClass}
                  />
                  <GlassToggle
                    title="Nada peringatan halus"
                    description="Putar bunyi lembut untuk notifikasi baru saat suara tidak dibisukan."
                    checked={settings.soundEffects}
                    onChange={(v) => updateSettings({ soundEffects: v })}
                    cardClass={cardClass}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      pushNotification(
                        'Notifikasi Uji',
                        'Pusat notifikasi NEXORA berfungsi dengan baik.',
                        'settings'
                      );
                      showToast('Notifikasi uji telah dikirim');
                    }}
                    className={`${cardClass} hd-settings-card-hover mt-1 rounded-xl px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100`}
                  >
                    Kirim notifikasi uji
                  </button>
                </>
              )}

              {/* ===================== PEMBARUAN OS ===================== */}
              {route === 'updates' && (
                <>
                  <h2 className="mb-3 text-[1.375rem] font-bold tracking-tight text-slate-900 dark:text-white">
                    Pembaruan OS
                  </h2>

                  <div className={`${cardClass} rounded-2xl p-4 sm:p-5`}>
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        <img
                          src={nexoraLogoUrl}
                          alt="NEXORA"
                          className="h-12 w-12 shrink-0 object-contain drop-shadow-[0_6px_18px_rgba(67,56,202,0.4)]"
                        />
                        <div>
                          <div className="text-[0.875rem] font-bold text-slate-900 dark:text-white">
                            NEXORA Launcher
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {isNativeAndroid()
                              ? 'Android APK Bridge aktif'
                              : 'Mode Pratinjau Web (siap dibangun ke APK)'}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openApp('apkdownload')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1677ff] to-[#0ea5e9] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download APK Publik
                        </button>
                        <button
                          type="button"
                          onClick={() => openApp('nexorastore')}
                          className="rounded-xl border border-slate-300/80 bg-white/60 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-100"
                        >
                          Buka NEXORA Store
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className={`${cardClass} rounded-2xl px-4 py-1`}>
                    <dl className="divide-y divide-slate-200/70 text-xs dark:divide-white/10">
                      <div className="flex justify-between gap-4 py-3">
                        <dt className="text-slate-500 dark:text-slate-400">Nama perangkat</dt>
                        <dd className="font-semibold text-slate-800 dark:text-slate-100">
                          {deviceName}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-3">
                        <dt className="text-slate-500 dark:text-slate-400">Platform</dt>
                        <dd className="font-semibold text-slate-800 dark:text-slate-100">
                          {deviceLabelInfo.platform}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-3">
                        <dt className="text-slate-500 dark:text-slate-400">Profil RAM</dt>
                        <dd className="font-semibold text-slate-800 dark:text-slate-100">
                          {deviceMemory.ramGb} GB (maks {maxWindowsLimit} jendela)
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-3">
                        <dt className="text-slate-500 dark:text-slate-400">Penyimpanan data</dt>
                        <dd className="font-semibold text-slate-800 dark:text-slate-100">
                          Penyimpanan lokal peramban + sinkronisasi cloud opsional
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4 py-3">
                        <dt className="text-slate-500 dark:text-slate-400">Integrasi Android</dt>
                        <dd className="font-semibold text-slate-800 dark:text-slate-100">
                          Siap untuk bridge PackageManager & SAF
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className={`${cardClass} flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4`}>
                    <div>
                      <div className="text-[0.8125rem] font-semibold text-rose-600 dark:text-rose-400">
                        Reset pengaturan bawaan
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Kembalikan tata letak ikon, tema, dan setelan NEXORA ke kondisi awal.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={resetAllData}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300/80 px-3.5 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/10 dark:border-rose-500/35 dark:text-rose-400"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset ke bawaan
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
