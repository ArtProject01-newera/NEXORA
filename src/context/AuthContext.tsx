import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  unlink,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  applyAuthPersistence,
  auth,
  googleProvider,
  mapAuthError,
  microsoftProvider,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  deleteAllUserCloudData,
  ensureCloudProfile,
  fetchLoginHistory,
  fetchUserDevices,
  pullSyncPreferences,
  pushSyncPreferences,
  recordDeviceSession,
  recordLoginEvent,
  removeUserDevice,
  updateCloudProfileFields,
  type CloudDeviceRecord,
  type CloudLoginHistoryEntry,
  type CloudSyncPayload,
  type CloudUserProfile,
} from '../lib/cloudSync';
import type { AppId, DesktopShortcut, LauncherSettings } from '../types/artdesk';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'conflict' | 'error' | 'unverified' | 'offline';

interface SyncSnapshot {
  settings: LauncherSettings;
  shortcuts: DesktopShortcut[];
  pinnedStartIds: AppId[];
  pinnedTaskbarIds: AppId[];
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  cloudProfile: CloudUserProfile | null;
  authError: string | null;
  clearAuthError: () => void;
  authBusy: boolean;
  firestoreConnected: boolean;

  // Sign-in modal / offline mode
  authModalOpen: boolean;
  setAuthModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  offlineMode: boolean;
  enterOfflineMode: () => void;

  // Auth actions
  registerWithEmail: (username: string, email: string, password: string) => Promise<void>;
  signInWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  signInWithGoogle: (rememberMe: boolean) => Promise<void>;
  signInWithMicrosoft: (rememberMe: boolean) => Promise<void>;
  linkGoogleAccount: () => Promise<void>;
  linkMicrosoftAccount: () => Promise<void>;
  unlinkProviderAccount: (providerId: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  changeAccountPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateAccountProfile: (username: string, avatarUrl?: string) => Promise<void>;
  signOutAccount: () => Promise<void>;
  deleteArtDeskAccount: (currentPassword?: string) => Promise<void>;

  // Cloud sync
  syncStatus: SyncStatus;
  lastSyncAt: number | null;
  syncError: string | null;
  cloudConflict: CloudSyncPayload | null;
  dismissConflict: () => void;
  setCloudSyncEnabled: (enabled: boolean, snapshot?: SyncSnapshot) => Promise<void>;
  syncNow: (snapshot: SyncSnapshot) => Promise<void>;
  fetchCloudSnapshot: () => Promise<CloudSyncPayload | null>;

  // Security & devices
  devices: CloudDeviceRecord[];
  loginHistory: CloudLoginHistoryEntry[];
  refreshSecurityData: () => Promise<void>;
  revokeDevice: (deviceId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudProfile, setCloudProfile] = useState<CloudUserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [firestoreConnected, setFirestoreConnected] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [cloudConflict, setCloudConflict] = useState<CloudSyncPayload | null>(null);
  const [devices, setDevices] = useState<CloudDeviceRecord[]>([]);
  const [loginHistory, setLoginHistory] = useState<CloudLoginHistoryEntry[]>([]);

  useEffect(() => {
    let active = true;
    const probe = (force = false) => {
      testFirestoreConnection(force).then((ok) => {
        if (active) setFirestoreConnected(ok);
      });
    };
    probe(false);

    const handleOnline = () => probe(true);
    const handleOffline = () => {
      if (active) setFirestoreConnected(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setOfflineMode(false);
        try {
          const profile = await ensureCloudProfile(user);
          setCloudProfile(profile);
          setSyncStatus(user.emailVerified ? (profile.cloudSyncEnabled ? 'synced' : 'idle') : 'unverified');
        } catch {
          // Offline or rule issue: stay logged in gracefully without crash loop
          setSyncStatus(navigator.onLine ? 'error' : 'offline');
        }
      } else {
        setCloudProfile(null);
        setDevices([]);
        setLoginHistory([]);
        setSyncStatus('idle');
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);
  const dismissConflict = useCallback(() => setCloudConflict(null), []);

  const enterOfflineMode = useCallback(() => {
    setOfflineMode(true);
    setAuthModalOpen(false);
  }, []);

  const refreshSecurityData = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const [devs, hist] = await Promise.all([
        fetchUserDevices(firebaseUser),
        fetchLoginHistory(firebaseUser),
      ]);
      setDevices(devs);
      setLoginHistory(hist);
    } catch {
      // Non-fatal; surfaced when user opens security panel
    }
  }, [firebaseUser]);

  const registerWithEmail = useCallback(async (username: string, email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await applyAuthPersistence(true);
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: username.trim() });
      await sendEmailVerification(cred.user);
      const profile = await ensureCloudProfile(cred.user, username.trim());
      setCloudProfile(profile);
      setSyncStatus('unverified');
      setAuthModalOpen(false);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string, rememberMe: boolean) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await applyAuthPersistence(rememberMe);
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const profile = await ensureCloudProfile(cred.user);
      setCloudProfile(profile);
      if (cred.user.emailVerified) {
        await Promise.all([
          recordDeviceSession(cred.user),
          recordLoginEvent(cred.user, 'password'),
        ]).catch(() => {});
        setSyncStatus(profile.cloudSyncEnabled ? 'synced' : 'idle');
      } else {
        setSyncStatus('unverified');
      }
      setAuthModalOpen(false);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signInWithGoogle = useCallback(async (rememberMe: boolean) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await applyAuthPersistence(rememberMe);
      const cred = await signInWithPopup(auth, googleProvider);
      const profile = await ensureCloudProfile(cred.user);
      setCloudProfile(profile);
      if (cred.user.emailVerified) {
        await Promise.all([
          recordDeviceSession(cred.user),
          recordLoginEvent(cred.user, 'google.com'),
        ]).catch(() => {});
        setSyncStatus(profile.cloudSyncEnabled ? 'synced' : 'idle');
      }
      setAuthModalOpen(false);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signInWithMicrosoft = useCallback(async (rememberMe: boolean) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await applyAuthPersistence(rememberMe);
      const cred = await signInWithPopup(auth, microsoftProvider);
      const profile = await ensureCloudProfile(cred.user);
      setCloudProfile(profile);
      if (cred.user.emailVerified) {
        await Promise.all([
          recordDeviceSession(cred.user),
          recordLoginEvent(cred.user, 'microsoft.com'),
        ]).catch(() => {});
        setSyncStatus(profile.cloudSyncEnabled ? 'synced' : 'idle');
      } else {
        setSyncStatus('unverified');
      }
      setAuthModalOpen(false);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const linkGoogleAccount = useCallback(async () => {
    if (!firebaseUser) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await linkWithPopup(firebaseUser, googleProvider);
      await reload(firebaseUser);
      await updateCloudProfileFields(firebaseUser, { accountType: 'linked' });
      const profile = await ensureCloudProfile(firebaseUser);
      setCloudProfile(profile);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, [firebaseUser]);

  const linkMicrosoftAccount = useCallback(async () => {
    if (!firebaseUser) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await linkWithPopup(firebaseUser, microsoftProvider);
      await reload(firebaseUser);
      await updateCloudProfileFields(firebaseUser, { accountType: 'linked' });
      const profile = await ensureCloudProfile(firebaseUser);
      setCloudProfile(profile);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, [firebaseUser]);

  const unlinkProviderAccount = useCallback(
    async (providerId: string) => {
      if (!firebaseUser) return;
      if (firebaseUser.providerData.length <= 1) {
        throw new Error('You cannot unlink your only active sign-in method.');
      }
      setAuthBusy(true);
      try {
        await unlink(firebaseUser, providerId);
        await reload(firebaseUser);
        const profile = await ensureCloudProfile(firebaseUser);
        setCloudProfile(profile);
      } catch (err) {
        throw new Error(mapAuthError(err));
      } finally {
        setAuthBusy(false);
      }
    },
    [firebaseUser]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!firebaseUser) return;
    setAuthBusy(true);
    try {
      await sendEmailVerification(firebaseUser);
    } catch (err) {
      throw new Error(mapAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, [firebaseUser]);

  const refreshAuthUser = useCallback(async () => {
    if (!firebaseUser) return;
    setAuthBusy(true);
    try {
      await reload(firebaseUser);
      const updated = auth.currentUser;
      setFirebaseUser(updated);
      if (updated) {
        const profile = await ensureCloudProfile(updated);
        setCloudProfile(profile);
        setSyncStatus(updated.emailVerified ? (profile.cloudSyncEnabled ? 'synced' : 'idle') : 'unverified');
      }
    } finally {
      setAuthBusy(false);
    }
  }, [firebaseUser]);

  const changeAccountPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!firebaseUser || !firebaseUser.email) {
        throw new Error('No email/password account is signed in.');
      }
      setAuthBusy(true);
      try {
        const cred = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
        await reauthenticateWithCredential(firebaseUser, cred);
        await updatePassword(firebaseUser, newPassword);
      } catch (err) {
        throw new Error(mapAuthError(err));
      } finally {
        setAuthBusy(false);
      }
    },
    [firebaseUser]
  );

  const updateAccountProfile = useCallback(
    async (username: string, avatarUrl?: string) => {
      if (!firebaseUser) return;
      setAuthBusy(true);
      try {
        await updateProfile(firebaseUser, {
          displayName: username.trim(),
          photoURL: avatarUrl !== undefined ? avatarUrl : firebaseUser.photoURL,
        });
        if (firebaseUser.emailVerified) {
          await updateCloudProfileFields(firebaseUser, { username, avatarUrl });
        }
        setCloudProfile((prev) =>
          prev
            ? {
                ...prev,
                username: username.trim(),
                avatarUrl: avatarUrl !== undefined ? avatarUrl : prev.avatarUrl,
              }
            : prev
        );
      } catch (err) {
        throw new Error(err instanceof Error ? err.message : 'Failed to update profile');
      } finally {
        setAuthBusy(false);
      }
    },
    [firebaseUser]
  );

  const signOutAccount = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setOfflineMode(false);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const deleteArtDeskAccount = useCallback(
    async (currentPassword?: string) => {
      if (!firebaseUser) return;
      setAuthBusy(true);
      try {
        const hasPasswordProvider = firebaseUser.providerData.some((p) => p.providerId === 'password');
        if (hasPasswordProvider && firebaseUser.email && currentPassword) {
          const cred = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
          await reauthenticateWithCredential(firebaseUser, cred);
        }
        await deleteAllUserCloudData(firebaseUser);
        await deleteUser(firebaseUser);
        setCloudProfile(null);
      } catch (err) {
        throw new Error(mapAuthError(err));
      } finally {
        setAuthBusy(false);
      }
    },
    [firebaseUser]
  );

  const setCloudSyncEnabled = useCallback(
    async (enabled: boolean, snapshot?: SyncSnapshot) => {
      if (!firebaseUser) throw new Error('Sign in with NEXORA ID to enable Cloud Sync.');
      if (!firebaseUser.emailVerified) {
        setSyncStatus('unverified');
        throw new Error('Verify your email address first to enable Cloud Sync.');
      }
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await updateCloudProfileFields(firebaseUser, { cloudSyncEnabled: enabled });
        setCloudProfile((prev) => (prev ? { ...prev, cloudSyncEnabled: enabled } : prev));
        if (enabled && snapshot) {
          const ts = await pushSyncPreferences(
            firebaseUser,
            snapshot.settings,
            snapshot.shortcuts,
            snapshot.pinnedStartIds,
            snapshot.pinnedTaskbarIds
          );
          setLastSyncAt(ts);
          setSyncStatus('synced');
        } else {
          setSyncStatus('idle');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud Sync update failed.';
        setSyncError(msg);
        setSyncStatus('error');
        throw new Error(msg);
      }
    },
    [firebaseUser]
  );

  const syncNow = useCallback(
    async (snapshot: SyncSnapshot) => {
      if (!firebaseUser) throw new Error('Sign in with NEXORA ID first.');
      if (!navigator.onLine) {
        setSyncStatus('offline');
        throw new Error('You are currently offline. Changes remain saved locally.');
      }
      if (!firebaseUser.emailVerified) {
        setSyncStatus('unverified');
        throw new Error('Please verify your email address before syncing.');
      }
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        // Conflict detection: compare cloud updatedAt vs lastSyncAt
        const existing = await pullSyncPreferences(firebaseUser);
        if (existing?.updatedAt && lastSyncAt) {
          const cloudMs = existing.updatedAt.toMillis();
          if (cloudMs > lastSyncAt + 2000) {
            setCloudConflict(existing);
            setSyncStatus('conflict');
            return;
          }
        }
        const ts = await pushSyncPreferences(
          firebaseUser,
          snapshot.settings,
          snapshot.shortcuts,
          snapshot.pinnedStartIds,
          snapshot.pinnedTaskbarIds
        );
        setLastSyncAt(ts);
        setCloudConflict(null);
        setSyncStatus('synced');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed.';
        setSyncError(msg);
        setSyncStatus('error');
        throw new Error(msg);
      }
    },
    [firebaseUser, lastSyncAt]
  );

  const fetchCloudSnapshot = useCallback(async () => {
    if (!firebaseUser) return null;
    if (!navigator.onLine) {
      setSyncStatus('offline');
      return null;
    }
    const data = await pullSyncPreferences(firebaseUser);
    if (data?.updatedAt) {
      setLastSyncAt(data.updatedAt.toMillis());
    }
    return data;
  }, [firebaseUser]);

  const revokeDevice = useCallback(
    async (deviceId: string) => {
      if (!firebaseUser) return;
      await removeUserDevice(firebaseUser, deviceId);
      setDevices((prev) => prev.filter((d) => d.id !== deviceId));
    },
    [firebaseUser]
  );

  const value: AuthContextValue = {
    authReady,
    firebaseUser,
    cloudProfile,
    authError,
    clearAuthError,
    authBusy,
    firestoreConnected,
    authModalOpen,
    setAuthModalOpen,
    offlineMode,
    enterOfflineMode,
    registerWithEmail,
    signInWithEmail,
    signInWithGoogle,
    signInWithMicrosoft,
    linkGoogleAccount,
    linkMicrosoftAccount,
    unlinkProviderAccount,
    sendPasswordReset,
    resendVerificationEmail,
    refreshAuthUser,
    changeAccountPassword,
    updateAccountProfile,
    signOutAccount,
    deleteArtDeskAccount,
    syncStatus,
    lastSyncAt,
    syncError,
    cloudConflict,
    dismissConflict,
    setCloudSyncEnabled,
    syncNow,
    fetchCloudSnapshot,
    devices,
    loginHistory,
    refreshSecurityData,
    revokeDevice,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
