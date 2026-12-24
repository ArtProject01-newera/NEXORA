/**
 * NEXORA Local Live Video Wallpaper storage (IndexedDB), MP4 H.264 validator,
 * adaptive resolution optimizer, and single-active-player policy helpers.
 * All MP4 video blobs stay 100% local on the user's device — zero server uploads.
 */

import type { SessionMode, VideoWallpaperResolution } from '../types/artdesk';

export type VideoOrientation = 'landscape' | 'portrait' | 'square';
export type VideoResolutionTier = '480p' | '720p' | '1080p' | 'above-1080p' | 'unknown';

export interface StoredVideoWallpaperMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  durationSec: number;
  orientation: VideoOrientation;
  resolutionTier: VideoResolutionTier;
  createdAt: number;
  nativeUri?: string | null;
}

export interface VideoValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
  meta?: Omit<StoredVideoWallpaperMeta, 'id' | 'createdAt' | 'nativeUri'>;
}

export interface VideoWallpaperPlaybackPolicy {
  shouldPlayDesktop: boolean;
  shouldPlayLockScreen: boolean;
  activePlayer: 'desktop' | 'lockscreen' | 'none';
}

const DB_NAME = 'nexora_video_wallpapers_db';
const DB_VERSION = 1;
const STORE_NAME = 'videos';
const MAX_VIDEO_FILE_BYTES = 180 * 1024 * 1024; // 180 MB safety cap for mobile memory

interface StoredVideoRecord extends StoredVideoWallpaperMeta {
  blob: Blob;
}

const objectUrlCache = new Map<string, string>();
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribeVideoWallpapers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Pure helper: inspects MP4 ISO-BMFF header bytes for the "ftyp" box signature
 * at offset 4..8 so renamed non-MP4 files are rejected cleanly.
 */
export function hasMp4FtypHeader(headerBytes: Uint8Array): boolean {
  if (!headerBytes || headerBytes.length < 12) return false;
  return (
    headerBytes[4] === 0x66 && // f
    headerBytes[5] === 0x74 && // t
    headerBytes[6] === 0x79 && // y
    headerBytes[7] === 0x70 // p
  );
}

export function detectVideoOrientation(width: number, height: number): VideoOrientation {
  if (!width || !height || width === height) return 'square';
  return width > height ? 'landscape' : 'portrait';
}

export function classifyResolutionTier(width: number, height: number): VideoResolutionTier {
  if (!width || !height) return 'unknown';
  const shortSide = Math.min(width, height);
  const longSide = Math.max(width, height);
  if (shortSide <= 540 && longSide <= 960) return '480p';
  if (shortSide <= 760 && longSide <= 1400) return '720p';
  if (shortSide <= 1120 && longSide <= 2050) return '1080p';
  return 'above-1080p';
}

export function recommendVideoResolution(
  ramGb: number | null | undefined,
  lowRamVideoMode = false
): Exclude<VideoWallpaperResolution, 'auto'> {
  if (lowRamVideoMode) return '480p';
  if (ramGb != null && ramGb <= 3.2) return '480p';
  if (ramGb != null && ramGb <= 6.2) return '720p';
  return '1080p';
}

export function getDeviceRamGbHint(): number | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { ArtDeskBridge?: { getDeviceRamMb?: () => number } })
    .ArtDeskBridge;
  if (bridge?.getDeviceRamMb) {
    try {
      const mb = bridge.getDeviceRamMb();
      if (typeof mb === 'number' && Number.isFinite(mb) && mb > 0) {
        return Math.round((mb / 1024) * 10) / 10;
      }
    } catch {
      // Fall through
    }
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory) && nav.deviceMemory > 0) {
    return nav.deviceMemory;
  }
  return null;
}

/**
 * Pure single-player guarantee: NEVER allows both Lock Screen and Desktop video
 * players to decode/play at the same time. Pauses when hidden, off, or battery saver is active.
 */
export function resolveVideoWallpaperPlayback(params: {
  sessionMode: SessionMode;
  documentHidden: boolean;
  hasDesktopVideo: boolean;
  hasLockScreenVideo: boolean;
  pauseOnBatterySaver: boolean;
  batterySaverActive: boolean;
  lowRamVideoMode?: boolean;
  hasOpenMaximizedWindow?: boolean;
}): VideoWallpaperPlaybackPolicy {
  if (params.documentHidden) {
    return { shouldPlayDesktop: false, shouldPlayLockScreen: false, activePlayer: 'none' };
  }
  if (params.sessionMode === 'locked') {
    if (params.hasLockScreenVideo) {
      return { shouldPlayDesktop: false, shouldPlayLockScreen: true, activePlayer: 'lockscreen' };
    }
    return { shouldPlayDesktop: false, shouldPlayLockScreen: false, activePlayer: 'none' };
  }
  if (params.sessionMode === 'active') {
    if (params.pauseOnBatterySaver && params.batterySaverActive) {
      return { shouldPlayDesktop: false, shouldPlayLockScreen: false, activePlayer: 'none' };
    }
    if (params.lowRamVideoMode && params.hasOpenMaximizedWindow) {
      return { shouldPlayDesktop: false, shouldPlayLockScreen: false, activePlayer: 'none' };
    }
    if (params.hasDesktopVideo) {
      return { shouldPlayDesktop: true, shouldPlayLockScreen: false, activePlayer: 'desktop' };
    }
  }
  return { shouldPlayDesktop: false, shouldPlayLockScreen: false, activePlayer: 'none' };
}

export function formatVideoSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatVideoDuration(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return '0:00';
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export async function validateMp4VideoFile(file: File): Promise<VideoValidationResult> {
  if (!file) {
    return { valid: false, error: 'File video tidak ditemukan.' };
  }

  const lowerName = (file.name || '').toLowerCase();
  const isMp4Ext = lowerName.endsWith('.mp4') || lowerName.endsWith('.m4v');
  const isMp4Mime = !file.type || file.type === 'video/mp4' || file.type === 'application/mp4';

  if (!isMp4Ext && !isMp4Mime) {
    return {
      valid: false,
      error: `Format "${file.type || lowerName}" tidak didukung. Pilih file video MP4 (H.264).`,
    };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'File video kosong atau rusak.' };
  }

  if (file.size > MAX_VIDEO_FILE_BYTES) {
    return {
      valid: false,
      error: `Ukuran video terlalu besar (${formatVideoSize(file.size)}). Batas maksimal 180 MB agar launcher tetap ringan.`,
    };
  }

  // Verify ISO-BMFF MP4 "ftyp" magic signature locally
  try {
    const slice = file.slice(0, 16);
    const buf = await slice.arrayBuffer();
    if (!hasMp4FtypHeader(new Uint8Array(buf))) {
      return {
        valid: false,
        error: 'File bukan container MP4 (H.264) yang valid. Pastikan file benar-benar berformat MP4.',
      };
    }
  } catch {
    return { valid: false, error: 'Gagal membaca header file video MP4.' };
  }

  // Check real HTML5 H.264 playback metadata & resolution
  if (typeof document === 'undefined') {
    return { valid: false, error: 'Validasi video memerlukan lingkungan browser.' };
  }

  const probeVideo = document.createElement('video');
  const h264Support = probeVideo.canPlayType('video/mp4; codecs="avc1.42E01E"');
  if (h264Support === '') {
    return {
      valid: false,
      error: 'Perangkat/browser ini tidak mendukung decoding codec video MP4 H.264.',
    };
  }

  const tempUrl = URL.createObjectURL(file);
  try {
    const metadata = await new Promise<{ width: number; height: number; duration: number }>(
      (resolve, reject) => {
        const timeout = window.setTimeout(() => {
          reject(new Error('Waktu pembacaan metadata video habis. File mungkin rusak atau codec tidak didukung.'));
        }, 8000);
        probeVideo.preload = 'metadata';
        probeVideo.muted = true;
        probeVideo.playsInline = true;
        probeVideo.onloadedmetadata = () => {
          window.clearTimeout(timeout);
          if (!probeVideo.videoWidth || !probeVideo.videoHeight) {
            reject(new Error('Codec video tidak didukung (tidak ditemukan trek video H.264 yang dapat didekode).'));
            return;
          }
          resolve({
            width: probeVideo.videoWidth,
            height: probeVideo.videoHeight,
            duration: Number.isFinite(probeVideo.duration) ? probeVideo.duration : 0,
          });
        };
        probeVideo.onerror = () => {
          window.clearTimeout(timeout);
          reject(new Error('Video gagal dimuat. Pastikan encoding menggunakan MP4 (H.264).'));
        };
        probeVideo.src = tempUrl;
      }
    );

    const orientation = detectVideoOrientation(metadata.width, metadata.height);
    const resolutionTier = classifyResolutionTier(metadata.width, metadata.height);
    const ramGb = getDeviceRamGbHint();
    let warning: string | undefined;
    if (resolutionTier === 'above-1080p') {
      warning = `Resolusi video ${metadata.width}×${metadata.height} di atas 1080p. Perangkat spesifikasi rendah mungkin mengalami lag; disarankan 720p atau 480p.`;
    } else if (ramGb != null && ramGb <= 3.2 && resolutionTier === '1080p') {
      warning = 'RAM perangkat terdeteksi terbatas (≤ 3 GB). Mode Hemat RAM disarankan agar launcher tetap halus.';
    }

    return {
      valid: true,
      warning,
      meta: {
        name: file.name.replace(/\.[^.]+$/, '') || 'Video Wallpaper',
        mimeType: 'video/mp4',
        sizeBytes: file.size,
        width: metadata.width,
        height: metadata.height,
        durationSec: metadata.duration,
        orientation,
        resolutionTier,
      },
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Format video MP4 tidak kompatibel.',
    };
  } finally {
    probeVideo.removeAttribute('src');
    probeVideo.load();
    URL.revokeObjectURL(tempUrl);
  }
}

function openVideoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia pada lingkungan ini.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka penyimpanan video lokal.'));
  });
}

export async function saveVideoWallpaperBlob(
  file: File,
  meta: Omit<StoredVideoWallpaperMeta, 'id' | 'createdAt' | 'nativeUri'>
): Promise<StoredVideoWallpaperMeta> {
  const db = await openVideoDb();
  const id = `vw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const record: StoredVideoRecord = {
    id,
    ...meta,
    createdAt: Date.now(),
    blob: file,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan video ke perangkat.'));
  });
  db.close();
  const url = URL.createObjectURL(file);
  objectUrlCache.set(id, url);
  notifyListeners();
  const { blob: _ignored, ...cleanMeta } = record;
  void _ignored;
  return cleanMeta;
}

export async function listStoredVideoWallpapers(): Promise<StoredVideoWallpaperMeta[]> {
  try {
    const db = await openVideoDb();
    const records = await new Promise<StoredVideoRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredVideoRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records
      .map(({ blob: _b, ...meta }) => {
        void _b;
        return meta;
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function getVideoWallpaperObjectUrl(id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const cached = objectUrlCache.get(id);
  if (cached) return cached;
  try {
    const db = await openVideoDb();
    const record = await new Promise<StoredVideoRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredVideoRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record?.blob) return null;
    const url = URL.createObjectURL(record.blob);
    objectUrlCache.set(id, url);
    return url;
  } catch {
    return null;
  }
}

export async function deleteVideoWallpaperBlob(id: string): Promise<void> {
  const existingUrl = objectUrlCache.get(id);
  if (existingUrl) {
    URL.revokeObjectURL(existingUrl);
    objectUrlCache.delete(id);
  }
  try {
    const db = await openVideoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore missing store
  }
  notifyListeners();
}

export function syncNativeVideoWallpaperConfig(payload: {
  desktopVideoId: string | null;
  lockScreenVideoId: string | null;
  desktopVolume: number;
  desktopMuted: boolean;
  lockScreenVolume: number;
  lockScreenMuted: boolean;
  lowRamVideoMode: boolean;
  maxResolution: VideoWallpaperResolution;
}): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = (
    window as unknown as {
      ArtDeskBridge?: { setVideoWallpaperConfigJson?: (json: string) => boolean };
    }
  ).ArtDeskBridge;
  if (!bridge?.setVideoWallpaperConfigJson) return false;
  try {
    return Boolean(bridge.setVideoWallpaperConfigJson(JSON.stringify(payload)));
  } catch {
    return false;
  }
}
