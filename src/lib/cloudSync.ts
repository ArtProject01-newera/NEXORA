import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { AppId, DesktopShortcut, LauncherSettings } from '../types/artdesk';
import {
  db,
  generateArtDeskId,
  getDeviceLabel,
  handleFirestoreError,
  OperationType,
} from './firebase';

export interface CloudUserProfile {
  ownerId: string;
  artDeskId: string;
  username: string;
  email: string;
  avatarUrl?: string;
  accountType: 'standard' | 'google' | 'microsoft' | 'linked';
  cloudSyncEnabled: boolean;
  createdAt?: Timestamp;
  lastLogin?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CloudSyncPayload {
  ownerId: string;
  theme: 'dark' | 'light';
  accentColor: 'blue' | 'slate' | 'emerald' | 'amber';
  transparency: boolean;
  windowOpacity: number;
  animations: boolean;
  lowRamMode: boolean;
  iconSize: 'small' | 'medium' | 'large';
  autoArrange: boolean;
  showDesktopLabels: boolean;
  taskbarSize: 'compact' | 'normal' | 'large';
  taskbarAlign: 'center' | 'left';
  showSearchInTaskbar: boolean;
  showDynamicIsland: boolean;
  fontScale: number;
  nightLight: boolean;
  use24HourClock: boolean;
  showSecondsInClock: boolean;
  wallpaperId: string;
  wallpaperFit: 'cover' | 'contain' | 'fill' | 'center';
  wallpaperFocalX: number;
  wallpaperFocalY: number;
  wallpaperDimAmount: number;
  shortcuts: Array<{
    id: string;
    appId: AppId;
    label: string;
    icon: string;
    accent: string;
    col: number;
    row: number;
  }>;
  pinnedStartIds: string[];
  pinnedTaskbarIds: string[];
  updatedAt?: Timestamp;
}

export interface CloudDeviceRecord {
  id: string;
  ownerId: string;
  deviceName: string;
  platform: string;
  createdAt?: Timestamp;
  lastActive?: Timestamp;
}

export interface CloudLoginHistoryEntry {
  id: string;
  ownerId: string;
  provider: 'password' | 'google.com' | 'microsoft.com';
  deviceLabel: string;
  createdAt?: Timestamp;
}

function resolveAccountType(user: User): CloudUserProfile['accountType'] {
  const ids = user.providerData.map((p) => p.providerId);
  if (ids.length > 1) return 'linked';
  if (ids.includes('google.com')) return 'google';
  if (ids.includes('microsoft.com')) return 'microsoft';
  return 'standard';
}

export async function ensureCloudProfile(
  user: User,
  preferredUsername?: string
): Promise<CloudUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as CloudUserProfile;
      if (user.emailVerified) {
        await updateDoc(ref, {
          lastLogin: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return existing;
    }

    const rawName = (preferredUsername || user.displayName || user.email?.split('@')[0] || 'NEXORA User').trim();
    const safeName = rawName.slice(0, 40).padEnd(2, 'U');
    const safeEmail = (user.email || 'unknown@local').slice(0, 160);
    const profilePayload: Record<string, unknown> = {
      ownerId: user.uid,
      artDeskId: generateArtDeskId(user.uid),
      username: safeName,
      email: safeEmail,
      accountType: resolveAccountType(user),
      cloudSyncEnabled: false,
      createdAt: serverTimestamp(),
      lastLogin: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL && user.photoURL.length <= 500) {
      profilePayload.avatarUrl = user.photoURL;
    }

    await setDoc(ref, profilePayload);
    const createdSnap = await getDoc(ref);
    return (createdSnap.data() || profilePayload) as CloudUserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudProfileFields(
  user: User,
  patch: { username?: string; avatarUrl?: string; cloudSyncEnabled?: boolean; accountType?: CloudUserProfile['accountType'] }
): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Please verify your email address before updating cloud account settings.');
  }
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.username !== undefined) payload.username = patch.username.trim().slice(0, 40);
    if (patch.avatarUrl !== undefined) payload.avatarUrl = patch.avatarUrl.slice(0, 500);
    if (patch.cloudSyncEnabled !== undefined) payload.cloudSyncEnabled = Boolean(patch.cloudSyncEnabled);
    if (patch.accountType !== undefined) {
      payload.accountType = patch.accountType;
      payload.email = (user.email || '').slice(0, 160);
    }
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function pushSyncPreferences(
  user: User,
  settings: LauncherSettings,
  shortcuts: DesktopShortcut[],
  pinnedStartIds: AppId[],
  pinnedTaskbarIds: AppId[]
): Promise<number> {
  if (!user.emailVerified) {
    throw new Error('Please verify your email before enabling Cloud Sync.');
  }
  const path = `users/${user.uid}/sync/preferences`;
  const ref = doc(db, 'users', user.uid, 'sync', 'preferences');

  const safeWallpaperId = settings.wallpaper.activeId.startsWith('wp-')
    ? 'bloom'
    : settings.wallpaper.activeId.slice(0, 80);

  const payload = {
    ownerId: user.uid,
    theme: settings.theme,
    accentColor: settings.accentColor,
    transparency: settings.transparency,
    windowOpacity: Math.min(100, Math.max(70, Math.round(settings.windowOpacity))),
    animations: settings.animations,
    lowRamMode: settings.lowRamMode,
    iconSize: settings.iconSize,
    autoArrange: settings.autoArrange,
    showDesktopLabels: settings.showDesktopLabels,
    taskbarSize: settings.taskbarSize,
    taskbarAlign: settings.taskbarAlign,
    showSearchInTaskbar: settings.showSearchInTaskbar,
    showDynamicIsland: settings.showDynamicIsland,
    fontScale: Math.min(1.25, Math.max(0.85, Number(settings.fontScale))),
    nightLight: settings.nightLight,
    use24HourClock: settings.use24HourClock,
    showSecondsInClock: settings.showSecondsInClock,
    wallpaperId: safeWallpaperId || 'bloom',
    wallpaperFit: settings.wallpaper.fit,
    wallpaperFocalX: Math.min(100, Math.max(0, Math.round(settings.wallpaper.focalX))),
    wallpaperFocalY: Math.min(100, Math.max(0, Math.round(settings.wallpaper.focalY))),
    wallpaperDimAmount: Math.min(65, Math.max(0, Math.round(settings.wallpaper.dimAmount))),
    shortcuts: shortcuts.slice(0, 40).map((s) => ({
      id: s.id.slice(0, 80),
      appId: s.appId,
      label: s.label.slice(0, 40),
      icon: s.icon,
      accent: s.accent.slice(0, 80),
      col: Math.max(0, Math.round(s.col)),
      row: Math.max(0, Math.round(s.row)),
    })),
    pinnedStartIds: pinnedStartIds.slice(0, 30),
    pinnedTaskbarIds: pinnedTaskbarIds.slice(0, 20),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return Date.now();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pullSyncPreferences(user: User): Promise<CloudSyncPayload | null> {
  const path = `users/${user.uid}/sync/preferences`;
  const ref = doc(db, 'users', user.uid, 'sync', 'preferences');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return snap.data() as CloudSyncPayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function recordDeviceSession(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const { deviceId, deviceName, platform } = getDeviceLabel();
  const path = `users/${user.uid}/devices/${deviceId}`;
  const ref = doc(db, 'users', user.uid, 'devices', deviceId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        deviceName,
        platform,
        lastActive: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: user.uid,
        deviceName,
        platform,
        createdAt: serverTimestamp(),
        lastActive: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserDevices(user: User): Promise<CloudDeviceRecord[]> {
  const path = `users/${user.uid}/devices`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'devices'),
      where('ownerId', '==', user.uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CloudDeviceRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function removeUserDevice(user: User, deviceId: string): Promise<void> {
  const path = `users/${user.uid}/devices/${deviceId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'devices', deviceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordLoginEvent(
  user: User,
  provider: 'password' | 'google.com' | 'microsoft.com'
): Promise<void> {
  if (!user.emailVerified) return;
  const { deviceName } = getDeviceLabel();
  const entryId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const path = `users/${user.uid}/loginHistory/${entryId}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'loginHistory', entryId), {
      ownerId: user.uid,
      provider,
      deviceLabel: deviceName.slice(0, 80),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchLoginHistory(user: User): Promise<CloudLoginHistoryEntry[]> {
  const path = `users/${user.uid}/loginHistory`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'loginHistory'),
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(15)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CloudLoginHistoryEntry, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteAllUserCloudData(user: User): Promise<void> {
  const uid = user.uid;
  try {
    // Delete sync doc
    await deleteDoc(doc(db, 'users', uid, 'sync', 'preferences')).catch(() => {});

    // Delete device records
    const devSnap = await getDocs(
      query(collection(db, 'users', uid, 'devices'), where('ownerId', '==', uid), limit(50))
    );
    await Promise.all(devSnap.docs.map((d) => deleteDoc(d.ref)));

    // Delete login history
    const logSnap = await getDocs(
      query(collection(db, 'users', uid, 'loginHistory'), where('ownerId', '==', uid), limit(50))
    );
    await Promise.all(logSnap.docs.map((d) => deleteDoc(d.ref)));

    // Delete root profile doc
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}
