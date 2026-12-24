export type CompanionBasePortrait =
  | 'happy'
  | 'blush_love'
  | 'smirk'
  | 'angry_pout'
  | 'sad_cry'
  | 'sleepy';

export type CompanionExpressionCategory =
  | 'emotion'
  | 'battery'
  | 'device'
  | 'network'
  | 'storage'
  | 'activity';

export type CompanionEffectType =
  | 'hearts'
  | 'sparkles'
  | 'lightning'
  | 'tears'
  | 'zzz'
  | 'heat'
  | 'charging'
  | 'fast_charge'
  | 'blush'
  | 'alert'
  | 'question'
  | 'sweat'
  | 'quiet'
  | 'wifi_off'
  | 'shield'
  | 'none';

export type CompanionMotionPreset = 'bob' | 'tilt' | 'shake' | 'bounce' | 'drowsy' | 'none';

export type CompanionExpressionId =
  // 20 Emotion expressions
  | 'happy'
  | 'very_happy'
  | 'cute_smile'
  | 'blushing'
  | 'shy'
  | 'angry'
  | 'jealous'
  | 'yandere_smile'
  | 'crying'
  | 'sad'
  | 'sleepy'
  | 'sleeping'
  | 'surprised'
  | 'shocked'
  | 'love'
  | 'wink'
  | 'pout'
  | 'laughing'
  | 'thinking'
  | 'curious'
  // 10 Battery percentage expressions
  | 'battery_super_happy'
  | 'battery_happy'
  | 'battery_cute_smile'
  | 'battery_normal'
  | 'battery_worried'
  | 'battery_anxious'
  | 'battery_panicked'
  | 'battery_critical'
  | 'battery_almost_fainted'
  | 'battery_empty'
  // 7 Special battery expressions
  | 'charging'
  | 'fast_charging'
  | 'fully_charged'
  | 'charger_disconnected'
  | 'charging_interrupted'
  | 'battery_saver'
  | 'battery_overheating'
  // 6 RAM & performance expressions
  | 'ram_normal'
  | 'ram_warning'
  | 'ram_full'
  | 'device_slow'
  | 'device_relieved'
  | 'app_error'
  // 7 Network expressions
  | 'wifi_connected'
  | 'wifi_disconnected'
  | 'internet_slow'
  | 'internet_restored'
  | 'airplane_mode'
  | 'bluetooth_active'
  | 'bluetooth_disconnected'
  // 6 Storage / download / install expressions
  | 'storage_ok'
  | 'storage_warning'
  | 'storage_full'
  | 'download_success'
  | 'download_failed'
  | 'install_success'
  // 12 Activity expressions
  | 'welcome'
  | 'lock_sleepy'
  | 'unlock_happy'
  | 'quick_settings_curious'
  | 'settings_thinking'
  | 'notification'
  | 'many_notifications'
  | 'dnd_quiet'
  | 'night_mode_sleepy'
  | 'idle_sleeping'
  | 'user_returned'
  | 'update_complete';

export type CompanionPositionPreset =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'quick-control'
  | 'custom';

export type CompanionPriorityLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface CompanionExpressionMeta {
  id: CompanionExpressionId;
  label: string;
  englishLabel: string;
  category: CompanionExpressionCategory;
  basePortrait: CompanionBasePortrait;
  /** Expected transparent PNG filename under public/assets/anime/ */
  assetFileName: string;
  moodLine: string;
  triggerHint: string;
  priority: CompanionPriorityLevel;
  effect: CompanionEffectType;
  motion: CompanionMotionPreset;
  glowColor: string;
  filterCss?: string;
  blinkEnabled: boolean;
  /** Optional subtle SVG facial accent overlay on top of the canonical portrait */
  overlay?:
    | 'none'
    | 'wink'
    | 'exclamation'
    | 'double_exclamation'
    | 'question'
    | 'sweat'
    | 'blush_boost'
    | 'heart_eyes_glow'
    | 'spiral_daze'
    | 'zzz'
    | 'anger_vein'
    | 'dim_sleep';
}

export interface CompanionSettings {
  enabled: boolean;
  autoExpressions: boolean;
  manualExpression: CompanionExpressionId | null;
  enableBatteryExpressions: boolean;
  enableNetworkExpressions: boolean;
  enablePerformanceExpressions: boolean;
  enableNotificationExpressions: boolean;
  animationSpeed: number; // 0.4 - 2.0
  size: number; // 76 - 176 px
  position: CompanionPositionPreset;
  customXPercent: number; // 0 - 100
  customYPercent: number; // 0 - 100
  opacity: number; // 30 - 100
  showMoodBadge: boolean;
}

export type CompanionEventKind =
  | 'download_success'
  | 'download_failed'
  | 'install_success'
  | 'update_complete'
  | 'app_error'
  | 'device_slow'
  | 'device_relieved'
  | 'charger_disconnected'
  | 'charging_interrupted'
  | 'wifi_disconnected'
  | 'internet_restored'
  | 'bluetooth_active'
  | 'bluetooth_disconnected'
  | 'notification'
  | 'user_returned';

export interface CompanionEventDetail {
  kind: CompanionEventKind;
  reason?: string;
  durationMs?: number;
}
