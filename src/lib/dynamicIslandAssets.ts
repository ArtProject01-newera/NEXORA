import angryImg from '../assets/images/yandere_angry_pout_1798043350052.jpg';
import batteryLowImg from '../assets/images/di_anime_battery_low_1798047226321.jpg';
import blushImg from '../assets/images/yandere_blush_love_1798043349406.jpg';
import chargingImg from '../assets/images/di_anime_charging_1798047228493.jpg';
import happyImg from '../assets/images/yandere_happy_1798043346912.jpg';
import musicImg from '../assets/images/di_anime_music_1798047224879.jpg';
import sadImg from '../assets/images/yandere_sad_cry_1798043350212.jpg';
import sleepyImg from '../assets/images/yandere_sleepy_1798043349537.jpg';
import surprisedImg from '../assets/images/di_anime_surprised_1798047229296.jpg';
import thinkingImg from '../assets/images/di_anime_thinking_1798047229908.jpg';
import winkImg from '../assets/images/di_anime_wink_1798047227809.jpg';
import type { CompanionExpressionId } from '../types/companion';

export type IslandExpressionKey =
  | 'happy'
  | 'sleepy'
  | 'wink'
  | 'thinking'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'blush'
  | 'charging'
  | 'battery_low'
  | 'music'
  | 'silent';

export interface IslandExpressionPreset {
  key: IslandExpressionKey;
  label: string;
  moodLine: string;
  image: string;
  /** Mapped CompanionExpressionId for settings/custom PNG override compatibility */
  companionId: CompanionExpressionId;
  /** Neon rim & glow palette (matches dark purple / black / neon blue / pink theme + condition accents) */
  borderColor: string;
  glowColor: string;
  secondaryGlow: string;
  pillGradient: string;
  textAccent: string;
  badgeIcon:
    | 'heart'
    | 'moon'
    | 'sparkles'
    | 'brain'
    | 'droplet'
    | 'flame'
    | 'alarm'
    | 'blush'
    | 'charging'
    | 'low_battery'
    | 'music'
    | 'silent';
  motion: 'bob' | 'drowsy' | 'bounce' | 'tilt' | 'shake' | 'alarm' | 'pulse' | 'music';
}

export const ISLAND_EXPRESSIONS: IslandExpressionPreset[] = [
  {
    key: 'happy',
    label: 'Happy',
    moodLine: 'Senang menemanimu!',
    image: happyImg,
    companionId: 'happy',
    borderColor: '#ec4899',
    glowColor: 'rgba(236, 72, 153, 0.52)',
    secondaryGlow: 'rgba(56, 189, 248, 0.32)',
    pillGradient: 'linear-gradient(135deg, rgba(22, 9, 38, 0.94) 0%, rgba(11, 6, 22, 0.96) 52%, rgba(28, 12, 48, 0.94) 100%)',
    textAccent: 'text-pink-200',
    badgeIcon: 'heart',
    motion: 'bob',
  },
  {
    key: 'sleepy',
    label: 'Sleepy',
    moodLine: 'Sedang mengantuk...',
    image: sleepyImg,
    companionId: 'sleepy',
    borderColor: '#8b5cf6',
    glowColor: 'rgba(139, 92, 246, 0.48)',
    secondaryGlow: 'rgba(59, 130, 246, 0.28)',
    pillGradient: 'linear-gradient(135deg, rgba(16, 10, 34, 0.95) 0%, rgba(8, 5, 20, 0.97) 55%, rgba(20, 12, 42, 0.95) 100%)',
    textAccent: 'text-violet-200',
    badgeIcon: 'moon',
    motion: 'drowsy',
  },
  {
    key: 'wink',
    label: 'Wink',
    moodLine: 'Mantap! Berhasil~',
    image: winkImg,
    companionId: 'wink',
    borderColor: '#38bdf8',
    glowColor: 'rgba(56, 189, 248, 0.52)',
    secondaryGlow: 'rgba(244, 114, 182, 0.36)',
    pillGradient: 'linear-gradient(135deg, rgba(10, 20, 44, 0.94) 0%, rgba(10, 6, 24, 0.96) 52%, rgba(30, 12, 48, 0.94) 100%)',
    textAccent: 'text-sky-200',
    badgeIcon: 'sparkles',
    motion: 'bounce',
  },
  {
    key: 'thinking',
    label: 'Thinking',
    moodLine: 'Lagi mikir sebentar...',
    image: thinkingImg,
    companionId: 'thinking',
    borderColor: '#818cf8',
    glowColor: 'rgba(129, 140, 248, 0.5)',
    secondaryGlow: 'rgba(56, 189, 248, 0.32)',
    pillGradient: 'linear-gradient(135deg, rgba(14, 12, 40, 0.95) 0%, rgba(9, 6, 22, 0.97) 55%, rgba(18, 16, 48, 0.95) 100%)',
    textAccent: 'text-indigo-200',
    badgeIcon: 'brain',
    motion: 'tilt',
  },
  {
    key: 'sad',
    label: 'Sad',
    moodLine: 'Koneksi sedang terputus...',
    image: sadImg,
    companionId: 'sad',
    borderColor: '#60a5fa',
    glowColor: 'rgba(96, 165, 250, 0.48)',
    secondaryGlow: 'rgba(99, 102, 241, 0.3)',
    pillGradient: 'linear-gradient(135deg, rgba(11, 18, 40, 0.95) 0%, rgba(8, 8, 22, 0.97) 55%, rgba(18, 14, 40, 0.95) 100%)',
    textAccent: 'text-blue-200',
    badgeIcon: 'droplet',
    motion: 'drowsy',
  },
  {
    key: 'angry',
    label: 'Angry',
    moodLine: 'Hei, hati-hati!',
    image: angryImg,
    companionId: 'angry',
    borderColor: '#f43f5e',
    glowColor: 'rgba(244, 63, 94, 0.62)',
    secondaryGlow: 'rgba(190, 24, 93, 0.38)',
    pillGradient: 'linear-gradient(135deg, rgba(44, 8, 24, 0.95) 0%, rgba(16, 5, 16, 0.97) 52%, rgba(42, 10, 28, 0.95) 100%)',
    textAccent: 'text-rose-200',
    badgeIcon: 'flame',
    motion: 'shake',
  },
  {
    key: 'surprised',
    label: 'Surprised',
    moodLine: 'Eh! Ada peringatan baru!',
    image: surprisedImg,
    companionId: 'surprised',
    borderColor: '#fb923c',
    glowColor: 'rgba(251, 146, 60, 0.62)',
    secondaryGlow: 'rgba(244, 63, 94, 0.4)',
    pillGradient: 'linear-gradient(135deg, rgba(42, 16, 12, 0.95) 0%, rgba(18, 6, 20, 0.97) 52%, rgba(40, 12, 32, 0.95) 100%)',
    textAccent: 'text-orange-200',
    badgeIcon: 'alarm',
    motion: 'alarm',
  },
  {
    key: 'blush',
    label: 'Blush',
    moodLine: 'Malu deh kalau ditatap...',
    image: blushImg,
    companionId: 'blushing',
    borderColor: '#f472b6',
    glowColor: 'rgba(244, 114, 182, 0.58)',
    secondaryGlow: 'rgba(192, 132, 252, 0.36)',
    pillGradient: 'linear-gradient(135deg, rgba(38, 10, 34, 0.94) 0%, rgba(14, 6, 24, 0.96) 52%, rgba(36, 12, 42, 0.94) 100%)',
    textAccent: 'text-pink-200',
    badgeIcon: 'blush',
    motion: 'tilt',
  },
  {
    key: 'charging',
    label: 'Charging',
    moodLine: 'Mengisi daya dengan penuh semangat!',
    image: chargingImg,
    companionId: 'charging',
    borderColor: '#22c55e',
    glowColor: 'rgba(34, 197, 94, 0.6)',
    secondaryGlow: 'rgba(16, 185, 129, 0.36)',
    pillGradient: 'linear-gradient(135deg, rgba(6, 36, 24, 0.95) 0%, rgba(6, 16, 18, 0.97) 52%, rgba(8, 34, 28, 0.95) 100%)',
    textAccent: 'text-emerald-200',
    badgeIcon: 'charging',
    motion: 'bounce',
  },
  {
    key: 'battery_low',
    label: 'Battery Low',
    moodLine: 'Segera isi daya ya!',
    image: batteryLowImg,
    companionId: 'battery_critical',
    borderColor: '#ef4444',
    glowColor: 'rgba(239, 68, 68, 0.68)',
    secondaryGlow: 'rgba(220, 38, 38, 0.38)',
    pillGradient: 'linear-gradient(135deg, rgba(46, 8, 16, 0.95) 0%, rgba(20, 5, 12, 0.97) 52%, rgba(44, 10, 20, 0.95) 100%)',
    textAccent: 'text-red-200',
    badgeIcon: 'low_battery',
    motion: 'pulse',
  },
  {
    key: 'music',
    label: 'Music',
    moodLine: 'Menikmati alunan musik...',
    image: musicImg,
    companionId: 'happy',
    borderColor: '#a855f7',
    glowColor: 'rgba(168, 85, 247, 0.6)',
    secondaryGlow: 'rgba(56, 189, 248, 0.42)',
    pillGradient: 'linear-gradient(135deg, rgba(16, 16, 56, 0.95) 0%, rgba(28, 10, 48, 0.96) 52%, rgba(44, 12, 58, 0.95) 100%)',
    textAccent: 'text-fuchsia-200',
    badgeIcon: 'music',
    motion: 'music',
  },
  {
    key: 'silent',
    label: 'Silent',
    moodLine: 'Notifikasi dibisukan',
    image: sleepyImg,
    companionId: 'dnd_quiet',
    borderColor: '#9333ea',
    glowColor: 'rgba(147, 51, 234, 0.56)',
    secondaryGlow: 'rgba(59, 130, 246, 0.35)',
    pillGradient: 'linear-gradient(135deg, rgba(24, 10, 48, 0.95) 0%, rgba(9, 5, 24, 0.97) 52%, rgba(12, 18, 48, 0.95) 100%)',
    textAccent: 'text-purple-200',
    badgeIcon: 'silent',
    motion: 'drowsy',
  },
];

export const ISLAND_EXPRESSION_MAP: Record<IslandExpressionKey, IslandExpressionPreset> =
  ISLAND_EXPRESSIONS.reduce(
    (acc, item) => {
      acc[item.key] = item;
      return acc;
    },
    {} as Record<IslandExpressionKey, IslandExpressionPreset>
  );

export function getIslandExpression(key: IslandExpressionKey): IslandExpressionPreset {
  return ISLAND_EXPRESSION_MAP[key] || ISLAND_EXPRESSIONS[0];
}

export function mapCompanionToIslandKey(id: CompanionExpressionId): IslandExpressionKey {
  switch (id) {
    case 'charging':
    case 'fast_charging':
    case 'fully_charged':
      return 'charging';
    case 'battery_worried':
    case 'battery_anxious':
    case 'battery_panicked':
    case 'battery_critical':
    case 'battery_almost_fainted':
    case 'battery_empty':
      return 'battery_low';
    case 'sleepy':
    case 'sleeping':
    case 'idle_sleeping':
    case 'night_mode_sleepy':
    case 'lock_sleepy':
      return 'sleepy';
    case 'dnd_quiet':
      return 'silent';
    case 'wink':
      return 'wink';
    case 'thinking':
    case 'curious':
    case 'settings_thinking':
    case 'quick_settings_curious':
      return 'thinking';
    case 'sad':
    case 'crying':
    case 'wifi_disconnected':
    case 'airplane_mode':
    case 'charger_disconnected':
    case 'charging_interrupted':
      return 'sad';
    case 'angry':
    case 'jealous':
    case 'yandere_smile':
    case 'pout':
    case 'app_error':
    case 'battery_overheating':
      return 'angry';
    case 'surprised':
    case 'shocked':
    case 'notification':
    case 'many_notifications':
      return 'surprised';
    case 'blushing':
    case 'shy':
    case 'love':
      return 'blush';
    default:
      return 'happy';
  }
}
