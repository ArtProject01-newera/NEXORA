import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  X,
} from 'lucide-react';
import nexoraLogoUrl from '../assets/images/nexora_logo.png';
import { useAuth } from '../context/AuthContext';
import { useLauncher } from '../context/LauncherContext';

type AuthView = 'login' | 'register' | 'forgot';

export const AccountModal: React.FC = () => {
  const {
    authModalOpen,
    setAuthModalOpen,
    registerWithEmail,
    signInWithEmail,
    signInWithGoogle,
    signInWithMicrosoft,
    sendPasswordReset,
    authBusy,
    authError,
    clearAuthError,
    enterOfflineMode,
  } = useAuth();
  const { activeWallpaper, showToast, setSessionMode, sessionMode } = useLauncher();

  const [view, setView] = useState<AuthView>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const visible = authModalOpen || sessionMode === 'signed-out';
  if (!visible) return null;

  const resetMessages = () => {
    setLocalError(null);
    setInfoMessage(null);
    clearAuthError();
  };

  const handleClose = () => {
    setAuthModalOpen(false);
    if (sessionMode === 'signed-out') {
      enterOfflineMode();
      setSessionMode('active');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    const emailTrim = email.trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim);
    if (!emailValid) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (view === 'forgot') {
      try {
        await sendPasswordReset(emailTrim);
        setInfoMessage('Password reset link sent. Please check your email inbox.');
      } catch {
        // Error surfaced via authError
      }
      return;
    }

    if (view === 'register') {
      if (username.trim().length < 2) {
        setLocalError('Username must be at least 2 characters.');
        return;
      }
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        setLocalError('Password must be at least 8 characters and include letters and numbers.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      if (!acceptedTerms) {
        setLocalError('Please accept the Terms & Conditions to create a NEXORA ID.');
        return;
      }
      try {
        await registerWithEmail(username.trim(), emailTrim, password);
        showToast('NEXORA ID created! Check your email to verify.');
        setSessionMode('active');
      } catch {
        // Error surfaced via authError
      }
      return;
    }

    // Login
    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }
    try {
      await signInWithEmail(emailTrim, password, rememberMe);
      showToast('Signed in with NEXORA ID');
      setSessionMode('active');
    } catch {
      // Error surfaced via authError
    }
  };

  const handleGoogle = async () => {
    resetMessages();
    try {
      await signInWithGoogle(rememberMe);
      showToast('Signed in with Google');
      setSessionMode('active');
    } catch {
      // Error surfaced via authError
    }
  };

  const handleMicrosoft = async () => {
    resetMessages();
    try {
      await signInWithMicrosoft(rememberMe);
      showToast('Signed in with Microsoft');
      setSessionMode('active');
    } catch {
      // Error surfaced via authError
    }
  };

  const displayError = localError || authError;

  return (
    <div className="fixed inset-0 z-[220] flex items-start justify-center overflow-y-auto bg-slate-950/75 p-3 backdrop-blur-md animate-artdesk-fade-in sm:items-center sm:p-4">
      {activeWallpaper.type === 'image' && (
        <img
          src={activeWallpaper.src}
          alt={activeWallpaper.name}
          referrerPolicy="no-referrer"
          className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-35"
        />
      )}

      <div className="artdesk-scroll relative z-10 my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-[27.5rem] overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/88 p-5 text-white shadow-2xl backdrop-blur-2xl sm:p-6 [@media(max-height:460px)]:max-w-[30rem] [@media(max-height:460px)]:p-4">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close sign in"
          className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Brand Mark */}
        <div className="flex items-center gap-2.5">
          <img
            src={nexoraLogoUrl}
            alt="NEXORA"
            className="h-10 w-10 shrink-0 object-contain drop-shadow-[0_6px_16px_rgba(79,70,229,0.45)]"
          />
          <div>
            <h1 className="text-base font-semibold tracking-tight">
              {view === 'login'
                ? 'Welcome back'
                : view === 'register'
                ? 'Create NEXORA ID'
                : 'Reset password'}
            </h1>
            <p className="text-xs text-slate-400">
              {view === 'login'
                ? 'Sign in with your NEXORA ID to sync settings'
                : view === 'register'
                ? 'Set up your personal desktop account'
                : 'We will email a secure password reset link'}
            </p>
          </div>
        </div>

        {/* Alerts */}
        {displayError && (
          <div className="mt-4 rounded-xl border border-red-500/35 bg-red-500/12 px-3.5 py-2.5 text-xs leading-relaxed text-red-200">
            {displayError}
          </div>
        )}
        {infoMessage && (
          <div className="mt-4 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200">
            {infoMessage}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {view === 'register' && (
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Username</span>
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Your display name"
                className="mt-1 w-full rounded-xl border border-white/15 bg-white/8 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-400"
              />
            </label>
          )}

          <label className="block">
            <span className="text-xs font-medium text-slate-300">Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="mt-1 w-full rounded-xl border border-white/15 bg-white/8 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-400"
            />
          </label>

          {view !== 'forgot' && (
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Password</span>
              <div className="relative mt-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={view === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={view === 'register' ? 'Min. 8 chars (letters & numbers)' : 'Enter password'}
                  className="w-full rounded-xl border border-white/15 bg-white/8 px-3.5 py-2.5 pr-10 text-sm text-white outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>
          )}

          {view === 'register' && (
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Confirm password</span>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="mt-1 w-full rounded-xl border border-white/15 bg-white/8 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-400"
              />
            </label>
          )}

          {view === 'login' && (
            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 text-slate-300">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-3.5 w-3.5 accent-sky-500"
                />
                Remember me
              </label>
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  setView('forgot');
                }}
                className="text-sky-400 hover:underline"
              >
                Forgot password?
              </button>
            </div>
          )}

          {view === 'register' && (
            <label className="flex items-start gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-sky-500"
              />
              <span>
                I agree to the NEXORA Terms & Conditions and understand Cloud Sync only backs up launcher preferences I select.
              </span>
            </label>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-60"
          >
            {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            {view === 'login'
              ? 'Sign in'
              : view === 'register'
              ? 'Create account'
              : 'Send reset link'}
          </button>
        </form>

        {/* OAuth Providers */}
        {view !== 'forgot' && (
          <>
            <div className="my-4 flex items-center gap-3 text-[0.6875rem] text-slate-500">
              <div className="h-px flex-1 bg-white/10" />
              <span>or continue with</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={authBusy}
                onClick={handleGoogle}
                className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/8 px-3 py-2.5 text-xs font-medium text-white transition-colors hover:bg-white/14 disabled:opacity-50"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z" />
                </svg>
                Google
              </button>

              <button
                type="button"
                disabled={authBusy}
                onClick={handleMicrosoft}
                className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/8 px-3 py-2.5 text-xs font-medium text-white transition-colors hover:bg-white/14 disabled:opacity-50"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#F25022" d="M2 2h9.5v9.5H2z" />
                  <path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z" />
                  <path fill="#00A4EF" d="M2 12.5h9.5V22H2z" />
                  <path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z" />
                </svg>
                Microsoft
              </button>
            </div>
            <p className="mt-3 text-center text-[0.65rem] leading-relaxed text-slate-400">
              Autentikasi memakai Firebase Auth &amp; Google OAuth 2.0 resmi. Password tidak pernah disimpan dalam teks biasa.
            </p>
          </>
        )}

        {/* Footer switchers */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          {view === 'login' ? (
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setView('register');
              }}
              className="font-medium text-sky-400 hover:underline"
            >
              Create account
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setView('login');
              }}
              className="font-medium text-sky-400 hover:underline"
            >
              Back to sign in
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="text-slate-400 hover:text-white"
          >
            Continue offline
          </button>
        </div>
      </div>
    </div>
  );
};
