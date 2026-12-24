import React from 'react';
import { Power, RotateCcw } from 'lucide-react';
import { useLauncher } from '../context/LauncherContext';
import nexoraLogoUrl from '../assets/images/nexora_logo.png';

export const LoginScreen: React.FC = () => {
  const { sessionMode, setSessionMode } = useLauncher();

  if (sessionMode === 'restarting') {
    return (
      <div className="fixed inset-0 z-[210] flex flex-col items-center justify-center gap-4 bg-[#05040d] text-white">
        <img
          src={nexoraLogoUrl}
          alt="NEXORA"
          className="h-16 w-16 object-contain drop-shadow-[0_0_24px_rgba(99,102,241,0.45)]"
        />
        <RotateCcw className="h-6 w-6 animate-spin text-indigo-400" />
        <p className="text-sm font-medium tracking-wide text-slate-200">Restarting NEXORA...</p>
      </div>
    );
  }

  if (sessionMode === 'shutdown') {
    return (
      <div className="fixed inset-0 z-[210] flex flex-col items-center justify-center gap-5 bg-[#05040d] text-white">
        <img
          src={nexoraLogoUrl}
          alt="NEXORA"
          className="h-16 w-16 object-contain opacity-90 drop-shadow-[0_0_20px_rgba(99,102,241,0.35)]"
        />
        <div className="text-center">
          <h1 className="flex items-center justify-center gap-2 text-lg font-semibold tracking-tight">
            <Power className="h-4 w-4 text-indigo-300" />
            <span>NEXORA is paused</span>
          </h1>
          <p className="mt-1 text-xs text-slate-400">Your layout, shortcuts, and settings are saved locally.</p>
        </div>
        <button
          type="button"
          onClick={() => setSessionMode('active')}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#4f46e5] to-[#2563eb] px-5 py-2.5 text-sm font-medium text-white shadow-[0_10px_28px_rgba(79,70,229,0.4)] transition-transform duration-150 hover:brightness-110 active:scale-[0.98]"
        >
          Start NEXORA
        </button>
      </div>
    );
  }

  // Signed-out authentication UI is now handled by the real Firebase AccountModal
  return null;
};
