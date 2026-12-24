import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  History,
  Link2,
  Loader2,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLauncher } from '../../context/LauncherContext';
import type { DesktopShortcut } from '../../types/artdesk';

type AccountSubTab = 'profile' | 'sync' | 'security' | 'connected' | 'history' | 'devices' | 'delete';

export const AccountSettingsPanel: React.FC = () => {
  const {
    firebaseUser,
    cloudProfile,
    setAuthModalOpen,
    authBusy,
    syncStatus,
    lastSyncAt,
    syncError,
    cloudConflict,
    dismissConflict,
    setCloudSyncEnabled,
    syncNow,
    fetchCloudSnapshot,
    updateAccountProfile,
    changeAccountPassword,
    resendVerificationEmail,
    refreshAuthUser,
    linkGoogleAccount,
    linkMicrosoftAccount,
    unlinkProviderAccount,
    signOutAccount,
    deleteArtDeskAccount,
    devices,
    loginHistory,
    refreshSecurityData,
    revokeDevice,
    firestoreConnected,
  } = useAuth();

  const {
    settings,
    updateSettings,
    updateWallpaperConfig,
    shortcuts,
    pinnedStartIds,
    pinnedTaskbarIds,
    showToast,
    userProfile,
    updateUserProfile,
  } = useLauncher();

  const [subTab, setSubTab] = useState<AccountSubTab>('profile');
  const [nameDraft, setNameDraft] = useState('');
  const [avatarDraft, setAvatarDraft] = useState('');
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [deletePass, setDeletePass] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [panelNotice, setPanelNotice] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);

  useEffect(() => {
    if (cloudProfile) {
      setNameDraft(cloudProfile.username);
      setAvatarDraft(cloudProfile.avatarUrl || firebaseUser?.photoURL || '');
    }
  }, [cloudProfile, firebaseUser]);

  useEffect(() => {
    if (firebaseUser && (subTab === 'devices' || subTab === 'history')) {
      refreshSecurityData();
    }
  }, [firebaseUser, subTab, refreshSecurityData]);

  const applyCloudSnapshot = (data: NonNullable<typeof cloudConflict>) => {
    updateSettings({
      theme: data.theme,
      accentColor: data.accentColor,
      transparency: data.transparency,
      windowOpacity: data.windowOpacity,
      animations: data.animations,
      lowRamMode: data.lowRamMode,
      iconSize: data.iconSize,
      autoArrange: data.autoArrange,
      showDesktopLabels: data.showDesktopLabels,
      taskbarSize: data.taskbarSize,
      taskbarAlign: data.taskbarAlign,
      showSearchInTaskbar: data.showSearchInTaskbar,
      showDynamicIsland: data.showDynamicIsland,
      fontScale: data.fontScale,
      nightLight: data.nightLight,
      use24HourClock: data.use24HourClock,
      showSecondsInClock: data.showSecondsInClock,
    });
    updateWallpaperConfig({
      activeId: data.wallpaperId,
      fit: data.wallpaperFit,
      focalX: data.wallpaperFocalX,
      focalY: data.wallpaperFocalY,
      dimAmount: data.wallpaperDimAmount,
    });
    showToast('Cloud preferences restored');
  };

  if (!firebaseUser) {
    return (
      <div className="max-w-xl p-6">
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 dark:border-white/10 dark:bg-white/5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600 text-white">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold">NEXORA ID</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Currently using offline local desktop profile
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Sign in with your NEXORA ID, Google, or Microsoft account to enable verified profile syncing, device management, login history, and preference backup across sessions. Local desktop files are never uploaded automatically.
          </p>

          {!firestoreConnected && (
            <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              Firebase server appears unreachable right now. You can keep working offline.
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-xl bg-sky-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              Sign in or Create NEXORA ID
            </button>
          </div>
        </div>
      </div>
    );
  }

  const providerIds = firebaseUser.providerData.map((p) => p.providerId);
  const hasPassword = providerIds.includes('password');
  const hasGoogle = providerIds.includes('google.com');
  const hasMicrosoft = providerIds.includes('microsoft.com');
  const snapshot = { settings, shortcuts, pinnedStartIds, pinnedTaskbarIds };

  const SUB_TABS: Array<{ id: AccountSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'profile', label: 'My Account', icon: UserCheck },
    { id: 'sync', label: 'Cloud Sync', icon: Cloud },
    { id: 'security', label: 'Security', icon: ShieldCheck },
    { id: 'connected', label: 'Connected', icon: Link2 },
    { id: 'history', label: 'Login History', icon: History },
    { id: 'devices', label: 'Devices', icon: MonitorSmartphone },
    { id: 'delete', label: 'Delete Account', icon: Trash2 },
  ];

  const clearAlerts = () => {
    setPanelNotice(null);
    setPanelError(null);
  };

  return (
    <div className="max-w-3xl p-6">
      {/* Header Profile Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5 dark:border-white/10">
        <div className="flex min-w-0 items-center gap-3.5">
          <img
            src={firebaseUser.photoURL || cloudProfile?.avatarUrl || userProfile.avatarUrl}
            alt={cloudProfile?.username || firebaseUser.displayName || 'User'}
            referrerPolicy="no-referrer"
            className="h-14 w-14 shrink-0 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/15"
          />
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold">
              {cloudProfile?.username || firebaseUser.displayName || 'NEXORA User'}
            </h2>
            <div className="truncate text-xs text-slate-500 dark:text-slate-400">
              {firebaseUser.email}
            </div>
            <div className="font-mono-tabular mt-0.5 text-[0.6875rem] text-slate-400">
              {cloudProfile?.artDeskId || 'NEXORA ID'} · {firebaseUser.emailVerified ? 'Verified' : 'Unverified email'} · {cloudProfile?.accountType || 'standard'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            await signOutAccount();
            showToast('Signed out (local desktop settings preserved)');
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>

      {/* Email Verification Warning */}
      {!firebaseUser.emailVerified && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Verify your email address to enable Cloud Sync, profile updates, and device history.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={authBusy}
              onClick={async () => {
                clearAlerts();
                try {
                  await resendVerificationEmail();
                  setPanelNotice('Verification email sent. Check your inbox.');
                } catch (e) {
                  setPanelError(e instanceof Error ? e.message : 'Failed to send email.');
                }
              }}
              className="rounded-lg bg-amber-600 px-2.5 py-1.5 text-[0.6875rem] font-medium text-white hover:bg-amber-500"
            >
              Resend email
            </button>
            <button
              type="button"
              disabled={authBusy}
              onClick={async () => {
                await refreshAuthUser();
                showToast('Refreshed verification status');
              }}
              className="rounded-lg border border-amber-600/40 px-2.5 py-1.5 text-[0.6875rem] font-medium hover:bg-amber-500/15"
            >
              I verified
            </button>
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="mt-4 flex flex-wrap gap-1 border-b border-slate-200 pb-3 dark:border-white/10">
        {SUB_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              clearAlerts();
              setSubTab(id);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === id
                ? 'bg-sky-600 text-white'
                : id === 'delete'
                ? 'text-red-600 hover:bg-red-500/10 dark:text-red-400'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {panelError && (
        <div className="mt-4 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
          {panelError}
        </div>
      )}
      {panelNotice && (
        <div className="mt-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          {panelNotice}
        </div>
      )}

      {/* Tab Body */}
      <div className="mt-5">
        {subTab === 'profile' && (
          <div className="space-y-4">
            <label className="block max-w-sm">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Username</span>
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-white/15"
              />
            </label>
            <label className="block max-w-md">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Avatar URL (optional)</span>
              <input
                type="url"
                value={avatarDraft}
                onChange={(e) => setAvatarDraft(e.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-white/15"
              />
            </label>
            <button
              type="button"
              disabled={authBusy}
              onClick={async () => {
                clearAlerts();
                try {
                  await updateAccountProfile(nameDraft, avatarDraft || undefined);
                  updateUserProfile({
                    name: nameDraft.trim() || userProfile.name,
                    avatarUrl: avatarDraft || userProfile.avatarUrl,
                  });
                  setPanelNotice('Profile updated successfully.');
                } catch (e) {
                  setPanelError(e instanceof Error ? e.message : 'Update failed.');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {authBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save profile
            </button>

            <dl className="mt-4 divide-y divide-slate-100 border-t border-slate-200 text-xs dark:divide-white/8 dark:border-white/10">
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">NEXORA ID</dt>
                <dd className="font-mono-tabular font-medium">{cloudProfile?.artDeskId || '—'}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Registered</dt>
                <dd className="font-mono-tabular">
                  {cloudProfile?.createdAt ? cloudProfile.createdAt.toDate().toLocaleString() : '—'}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500">Last login</dt>
                <dd className="font-mono-tabular">
                  {cloudProfile?.lastLogin ? cloudProfile.lastLogin.toDate().toLocaleString() : '—'}
                </dd>
              </div>
            </dl>
          </div>
        )}

        {subTab === 'sync' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-white/10">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {cloudProfile?.cloudSyncEnabled ? (
                    <Cloud className="h-4 w-4 text-sky-500" />
                  ) : (
                    <CloudOff className="h-4 w-4 text-slate-400" />
                  )}
                  <span>Cloud Sync: {cloudProfile?.cloudSyncEnabled ? 'Enabled' : 'Disabled'}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Syncs theme, taskbar, wallpaper selection, icon layout, and preferences only. Device files are never uploaded.
                </p>
                <div className="font-mono-tabular mt-1.5 text-[0.6875rem] text-slate-400">
                  Status: {syncStatus}
                  {lastSyncAt ? ` · Last sync: ${new Date(lastSyncAt).toLocaleString()}` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={authBusy}
                onClick={async () => {
                  clearAlerts();
                  try {
                    await setCloudSyncEnabled(!cloudProfile?.cloudSyncEnabled, snapshot);
                    setPanelNotice(
                      !cloudProfile?.cloudSyncEnabled
                        ? 'Cloud Sync enabled and initial snapshot saved.'
                        : 'Cloud Sync disabled. Local data stays intact.'
                    );
                  } catch (e) {
                    setPanelError(e instanceof Error ? e.message : 'Unable to update Cloud Sync.');
                  }
                }}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500"
              >
                {cloudProfile?.cloudSyncEnabled ? 'Disable Sync' : 'Enable Sync'}
              </button>
            </div>

            {syncError && (
              <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                {syncError}
              </div>
            )}

            {cloudConflict && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
                <div className="font-semibold text-amber-800 dark:text-amber-200">
                  Sync conflict detected
                </div>
                <p className="mt-1 text-amber-700 dark:text-amber-300">
                  A newer cloud backup exists from another session. Choose which preferences to keep.
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      applyCloudSnapshot(cloudConflict);
                      dismissConflict();
                    }}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-500"
                  >
                    Use Cloud version
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dismissConflict();
                      syncNow(snapshot).catch(() => {});
                    }}
                    className="rounded-lg border border-amber-600/40 px-3 py-1.5 font-medium"
                  >
                    Keep Local version
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={syncStatus === 'syncing'}
                onClick={async () => {
                  clearAlerts();
                  try {
                    await syncNow(snapshot);
                    setPanelNotice('Preferences synced to Firestore.');
                  } catch (e) {
                    setPanelError(e instanceof Error ? e.message : 'Sync failed.');
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                Sync now
              </button>
              <button
                type="button"
                onClick={async () => {
                  clearAlerts();
                  try {
                    const data = await fetchCloudSnapshot();
                    if (!data) {
                      setPanelNotice('No cloud backup found yet.');
                      return;
                    }
                    applyCloudSnapshot(data);
                    setPanelNotice(
                      `Restored settings (${(data.shortcuts as DesktopShortcut[]).length} shortcuts saved in cloud snapshot).`
                    );
                  } catch (e) {
                    setPanelError(e instanceof Error ? e.message : 'Restore failed.');
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" />
                Manual restore from cloud
              </button>
            </div>
          </div>
        )}

        {subTab === 'security' && (
          <div className="max-w-sm space-y-4">
            <h3 className="text-sm font-semibold">Change password</h3>
            {hasPassword ? (
              <>
                <input
                  type="password"
                  placeholder="Current password"
                  value={currPass}
                  onChange={(e) => setCurrPass(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-white/15"
                />
                <input
                  type="password"
                  placeholder="New password (min. 8 characters)"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-white/15"
                />
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={async () => {
                    clearAlerts();
                    if (newPass.length < 8) {
                      setPanelError('New password must be at least 8 characters.');
                      return;
                    }
                    try {
                      await changeAccountPassword(currPass, newPass);
                      setCurrPass('');
                      setNewPass('');
                      setPanelNotice('Password updated successfully.');
                    } catch (e) {
                      setPanelError(e instanceof Error ? e.message : 'Password update failed.');
                    }
                  }}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500"
                >
                  Update password
                </button>
              </>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your account signs in through an external OAuth provider ({providerIds.join(', ')}). Manage password security directly with your provider.
              </p>
            )}
          </div>
        )}

        {subTab === 'connected' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 dark:border-white/10">
              <div>
                <div className="text-xs font-semibold">Google</div>
                <div className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                  {hasGoogle ? 'Connected to your NEXORA ID' : 'Not connected'}
                </div>
              </div>
              {hasGoogle ? (
                <button
                  type="button"
                  onClick={async () => {
                    clearAlerts();
                    try {
                      await unlinkProviderAccount('google.com');
                      setPanelNotice('Google account disconnected.');
                    } catch (e) {
                      setPanelError(e instanceof Error ? e.message : 'Could not disconnect.');
                    }
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    clearAlerts();
                    try {
                      await linkGoogleAccount();
                      setPanelNotice('Google account linked.');
                    } catch (e) {
                      setPanelError(e instanceof Error ? e.message : 'Link failed.');
                    }
                  }}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  Connect Google
                </button>
              )}
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 dark:border-white/10">
              <div>
                <div className="text-xs font-semibold">Microsoft</div>
                <div className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                  {hasMicrosoft ? 'Connected to your NEXORA ID' : 'Not connected'}
                </div>
              </div>
              {hasMicrosoft ? (
                <button
                  type="button"
                  onClick={async () => {
                    clearAlerts();
                    try {
                      await unlinkProviderAccount('microsoft.com');
                      setPanelNotice('Microsoft account disconnected.');
                    } catch (e) {
                      setPanelError(e instanceof Error ? e.message : 'Could not disconnect.');
                    }
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    clearAlerts();
                    try {
                      await linkMicrosoftAccount();
                      setPanelNotice('Microsoft account linked.');
                    } catch (e) {
                      setPanelError(e instanceof Error ? e.message : 'Link failed.');
                    }
                  }}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  Connect Microsoft
                </button>
              )}
            </div>
            <p className="text-[0.6875rem] text-slate-400">
              Note: Microsoft OAuth requires enabling the Microsoft provider in Firebase Console (Authentication → Sign-in method).
            </p>
          </div>
        )}

        {subTab === 'history' && (
          <div className="space-y-2">
            {loginHistory.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No verified sign-in history entries recorded yet.
              </p>
            ) : (
              loginHistory.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 px-3.5 py-2.5 text-xs dark:border-white/10"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    <span className="font-medium">{h.deviceLabel}</span>
                    <span className="text-slate-400">· {h.provider}</span>
                  </div>
                  <span className="font-mono-tabular text-[0.6875rem] text-slate-400">
                    {h.createdAt ? h.createdAt.toDate().toLocaleString() : '—'}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'devices' && (
          <div className="space-y-2">
            {devices.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No registered devices found.
              </p>
            ) : (
              devices.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 px-3.5 py-2.5 text-xs dark:border-white/10"
                >
                  <div>
                    <div className="font-medium">{d.deviceName}</div>
                    <div className="font-mono-tabular text-[0.6875rem] text-slate-400">
                      {d.platform} · Last active:{' '}
                      {d.lastActive ? d.lastActive.toDate().toLocaleString() : '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await revokeDevice(d.id);
                      showToast('Device removed');
                    }}
                    className="rounded-lg px-2.5 py-1 text-red-600 hover:bg-red-500/10 dark:text-red-400"
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'delete' && (
          <div className="max-w-md space-y-3 rounded-xl border border-red-500/35 bg-red-500/5 p-4">
            <h3 className="text-sm font-semibold text-red-600 dark:text-red-400">
              Delete NEXORA ID permanently
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              This permanently removes your NEXORA profile, Cloud Sync backup, device records, and login history from Firestore, then deletes your Firebase Auth account. Local files on this device are not touched.
            </p>
            {hasPassword && (
              <input
                type="password"
                placeholder="Confirm your current password"
                value={deletePass}
                onChange={(e) => setDeletePass(e.target.value)}
                className="w-full rounded-lg border border-red-300 bg-transparent px-3 py-2 text-xs outline-none dark:border-red-500/40"
              />
            )}
            <input
              type="text"
              placeholder='Type "DELETE" to confirm'
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              className="w-full rounded-lg border border-red-300 bg-transparent px-3 py-2 text-xs outline-none dark:border-red-500/40"
            />
            <button
              type="button"
              disabled={authBusy || deleteConfirmText !== 'DELETE'}
              onClick={async () => {
                clearAlerts();
                try {
                  await deleteArtDeskAccount(deletePass || undefined);
                  showToast('NEXORA ID permanently deleted');
                } catch (e) {
                  setPanelError(e instanceof Error ? e.message : 'Account deletion failed.');
                }
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-40"
            >
              Delete account permanently
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
