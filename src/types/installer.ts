export type DownloadStatus =
  | 'waiting'
  | 'connecting'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type DownloadFileKind = 'exe' | 'msi' | 'zip' | 'other';

export interface FileVerificationResult {
  checkedAt: number;
  mimeType: string;
  extension: string;
  detectedKind: DownloadFileKind;
  headerValid: boolean | null; // null for non-binary/unknown kinds
  headerNote: string;
  sizeBytes: number;
  sha256: string | null;
  expectedSha256?: string;
  sha256Matches: boolean | null; // null when no expected hash supplied
  suspiciousWarning?: string;
  corrupted: boolean;
}

export interface DownloadItem {
  id: string;
  url: string;
  displayUrl: string; // sanitized URL safe for logs/history
  fileName: string;
  kind: DownloadFileKind;
  mimeType: string;
  status: DownloadStatus;
  totalBytes: number | null;
  downloadedBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  supportsRange: boolean;
  hasLocalBlob: boolean;
  isHttps: boolean;
  isLocalImport?: boolean;
  favorite?: boolean;
  errorMessage?: string;
  corsBlocked?: boolean;
  expectedSha256?: string;
  verification?: FileVerificationResult;
  createdAt: number;
  completedAt?: number;
}

export type WinAppCompatStatus =
  | 'engine-required'
  | 'verified-native'
  | 'header-warning'
  | 'needs-check';

export interface InstalledWinApp {
  id: string;
  name: string;
  containerId: string;
  executablePath: string; // e.g., C:\Program Files\MyApp\app.exe
  installLocation: string; // e.g., C:\Program Files\MyApp
  installerKind: 'exe' | 'msi' | 'zip';
  version?: string;
  sizeBytes: number;
  iconGlyph: 'cpu' | 'terminal' | 'globe' | 'play' | 'file-text' | 'star';
  accent: string;
  favorite: boolean;
  installedAt: number;
  sourceFileId?: string;
  detectedFromScan?: boolean;
  headerValid?: boolean | null;
  headerNote?: string;
  sha256?: string | null;
  compatibilityStatus?: WinAppCompatStatus;
}

export interface InstallLogEntry {
  id: string;
  level: 'info' | 'warn' | 'error';
  stage:
    | 'Download'
    | 'Verification'
    | 'Container'
    | 'Wizard'
    | 'Installer'
    | 'Scanner'
    | 'Shortcut'
    | 'System';
  message: string;
  timestamp: number;
}

export type WizardStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;
