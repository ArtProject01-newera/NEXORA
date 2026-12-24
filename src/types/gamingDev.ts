import type { IconGlyph } from './artdesk';

export type GamePlatform = 'windows' | 'android';

export type GameCompatibility = 'compatible' | 'partial' | 'not-tested' | 'not-compatible';

export interface GameProfileConfig {
  containerId?: string;
  resolution: string;
  displayMode: 'windowed' | 'fullscreen' | 'borderless';
  virtualDesktop: boolean;
  graphicsPreset: 'low' | 'medium' | 'high' | 'custom';
  textureQuality: 'low' | 'medium' | 'high';
  shadowQuality: 'off' | 'low' | 'medium' | 'high';
  fpsLimit: 30 | 60 | 90 | 120;
  vsync: boolean;
  powerMode: 'battery-saver' | 'balanced' | 'performance';
  volumePercent: number;
  ramLimitMb: number;
  controlProfile: 'keyboard-mouse' | 'touchscreen' | 'custom';
}

export interface GameEntry {
  id: string;
  name: string;
  platform: GamePlatform;
  genre: string;
  installed: boolean;
  favorite: boolean;
  lastPlayedAt?: number;
  executablePath?: string;
  androidPackage?: string;
  compatibility: GameCompatibility;
  compatibilityNote: string;
  iconGlyph: IconGlyph;
  accent: string;
  profile: GameProfileConfig;
}

export interface KeyMappingItem {
  id: string;
  action: string;
  key: string;
  code: string;
}

export type DevLanguage =
  | 'html'
  | 'css'
  | 'js'
  | 'ts'
  | 'python'
  | 'java'
  | 'kotlin'
  | 'c'
  | 'cpp'
  | 'json'
  | 'xml'
  | 'md'
  | 'txt';

export interface DevFile {
  id: string;
  path: string; // e.g. 'index.html', 'src/app.js'
  language: DevLanguage;
  content: string;
  updatedAt: number;
}

export type DevTemplateKey = 'web' | 'python' | 'java' | 'kotlin' | 'cpp' | 'blank';

export interface DevProject {
  id: string;
  name: string;
  template: DevTemplateKey;
  files: DevFile[];
  lastOpenedAt: number;
  createdAt: number;
  locationLabel: string;
}
