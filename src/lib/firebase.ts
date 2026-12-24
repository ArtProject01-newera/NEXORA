import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const microsoftProvider = new OAuthProvider('microsoft.com');
microsoftProvider.setCustomParameters({ prompt: 'select_account' });

export async function applyAuthPersistence(rememberMe: boolean): Promise<void> {
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionPromise: Promise<boolean> | null = null;
export async function testFirestoreConnection(forceRetry = false): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  if (connectionPromise && !forceRetry) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
        return true;
      } catch (error) {
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? String((error as { code?: unknown }).code)
            : '';
        const message = error instanceof Error ? error.message : String(error);

        // Permission denied from default-deny rules proves Firestore backend is reachable
        if (code === 'permission-denied' || message.includes('Missing or insufficient permissions')) {
          return true;
        }

        const isOfflineOrTransient =
          code === 'unavailable' ||
          message.toLowerCase().includes('the client is offline') ||
          message.toLowerCase().includes('could not reach cloud firestore');

        if (isOfflineOrTransient && attempt === 0) {
          await new Promise((resolve) => window.setTimeout(resolve, 1500));
          continue;
        }

        if (isOfflineOrTransient) {
          console.warn(
            'Firestore backend is currently unreachable; operating in local offline mode until connectivity is restored.'
          );
          return false;
        }

        return true;
      }
    }
    return false;
  })();

  return connectionPromise;
}

export function mapAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Invalid email address format.';
    case 'auth/user-disabled':
      return 'This NEXORA ID has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return 'This email is already registered with another NEXORA ID.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters including letters and numbers.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Pop-up login diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.';
    case 'auth/cancelled-popup-request':
      return 'Permintaan pop-up sebelumnya dibatalkan. Silakan tekan tombol login kembali.';
    case 'auth/unauthorized-domain':
      return 'Domain ini belum diotorisasi di Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/web-storage-unsupported':
      return 'Penyimpanan browser (cookies/IndexedDB) diblokir atau tidak didukung. Aktifkan cookies agar sesi login dapat disimpan.';
    case 'auth/operation-not-allowed':
      return 'Penyedia login ini belum diaktifkan di Firebase Console (Authentication → Sign-in method).';
    case 'auth/network-request-failed':
      return 'Jaringan tidak tersedia. Anda dapat tetap menggunakan NEXORA dalam mode offline.';
    case 'auth/requires-recent-login':
      return 'Demi keamanan, silakan login ulang sebelum melakukan tindakan sensitif ini.';
    case 'auth/account-exists-with-different-credential':
      return 'Akun sudah terdaftar dengan email ini menggunakan penyedia login lain.';
    default:
      return error instanceof Error ? error.message : 'Permintaan autentikasi gagal.';
  }
}

export const OAUTH_CLIENT_CONFIGURED = Boolean(
  typeof firebaseConfig.oAuthClientId === 'string' &&
    firebaseConfig.oAuthClientId.trim().length > 0
);

export function generateArtDeskId(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
  return `AD-${clean.padEnd(6, 'X')}`;
}

export function getDeviceLabel(): { deviceId: string; deviceName: string; platform: string } {
  const key = 'artdesk_v1_device_id';
  let deviceId = '';
  try {
    deviceId = localStorage.getItem(key) || '';
    if (!deviceId) {
      deviceId = `dev-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem(key, deviceId);
    }
  } catch {
    deviceId = `dev-session-${Date.now().toString(36)}`;
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Windows/i.test(ua)
    ? 'Windows'
    : /Mac/i.test(ua)
    ? 'macOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Web';
  const browser = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
    ? 'Chrome'
    : /Firefox/i.test(ua)
    ? 'Firefox'
    : /Safari/i.test(ua)
    ? 'Safari'
    : 'Browser';
  return { deviceId, deviceName: `${platform} · ${browser}`, platform };
}
