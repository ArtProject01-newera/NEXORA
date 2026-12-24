import React, { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';

export const ClockApp: React.FC = () => {
  const { settings, triggerIslandMood } = useLauncher();
  const [tab, setTab] = useState<'clock' | 'stopwatch' | 'timer'>('clock');
  const [now, setNow] = useState(() => new Date());

  // Stopwatch state
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  // Alarm / Timer state
  const [timerPresetSec, setTimerPresetSec] = useState(60);
  const [remainingSec, setRemainingSec] = useState(60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerLabel, setTimerLabel] = useState('Pengingat');

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!running) return;
    const start = Date.now() - elapsedMs;
    const id = window.setInterval(() => setElapsedMs(Date.now() - start), 40);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          triggerIslandMood('alarm', {
            title: timerLabel.trim() || 'Alarm berbunyi',
            body: 'Waktu habis',
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerLabel, triggerIslandMood]);

  const mins = Math.floor(elapsedMs / 60000);
  const secs = Math.floor((elapsedMs % 60000) / 1000);
  const centis = Math.floor((elapsedMs % 1000) / 10);

  const tMins = Math.floor(remainingSec / 60);
  const tSecs = remainingSec % 60;

  return (
    <div className="flex h-full flex-col bg-white/20 p-5 dark:bg-[#080b1c]/20">
      <div className="hd-glass-tile inline-flex self-center rounded-2xl p-1">
        {(['clock', 'stopwatch', 'timer'] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTab(item)}
            className={`hd-press-glow rounded-xl px-4 py-1.5 text-xs font-medium capitalize transition-all ${
              tab === item
                ? 'bg-gradient-to-r from-[#1677ff] to-[#38bdf8] text-white shadow-[0_4px_14px_rgba(22,119,255,0.3)]'
                : 'text-slate-700 hover:bg-white/25 dark:text-slate-200/80 dark:hover:bg-white/10'
            }`}
          >
            {item === 'timer' ? 'Alarm Timer' : item}
          </button>
        ))}
      </div>

      {tab === 'clock' ? (
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="font-mono-tabular text-5xl font-semibold tracking-tight sm:text-6xl">
            {now.toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: !settings.use24HourClock,
            })}
          </div>
          <div className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {now.toLocaleDateString([], {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {Intl.DateTimeFormat().resolvedOptions().timeZone}
          </div>
        </div>
      ) : tab === 'stopwatch' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6">
          <div className="font-mono-tabular text-5xl font-semibold tracking-tight">
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}.{String(centis).padStart(2, '0')}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="rounded-xl bg-sky-600 px-6 py-2 text-xs font-medium text-white hover:bg-sky-500"
            >
              {running ? 'Pause' : elapsedMs > 0 ? 'Resume' : 'Start'}
            </button>
            <button
              type="button"
              onClick={() => {
                setRunning(false);
                setElapsedMs(0);
              }}
              className="rounded-xl border border-slate-200 px-5 py-2 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
            >
              Reset
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-5">
          <div className="font-mono-tabular text-5xl font-semibold tracking-tight">
            {String(tMins).padStart(2, '0')}:{String(tSecs).padStart(2, '0')}
          </div>

          <input
            type="text"
            value={timerLabel}
            onChange={(e) => setTimerLabel(e.target.value)}
            placeholder="Label alarm..."
            aria-label="Label alarm"
            className="w-full max-w-[13.75rem] rounded-xl border border-slate-200 bg-transparent px-3 py-1.5 text-center text-xs outline-none focus:border-sky-500 dark:border-white/15"
          />

          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {[
              { label: '5 dtk', sec: 5 },
              { label: '1 mnt', sec: 60 },
              { label: '5 mnt', sec: 300 },
              { label: '10 mnt', sec: 600 },
            ].map((p) => (
              <button
                key={p.sec}
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerPresetSec(p.sec);
                  setRemainingSec(p.sec);
                }}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  timerPresetSec === p.sec
                    ? 'bg-sky-600/15 text-sky-700 dark:text-sky-300'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/8 dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (remainingSec <= 0) setRemainingSec(timerPresetSec);
                setTimerRunning((r) => !r);
              }}
              className="rounded-xl bg-sky-600 px-6 py-2 text-xs font-medium text-white hover:bg-sky-500"
            >
              {timerRunning ? 'Pause' : remainingSec > 0 && remainingSec < timerPresetSec ? 'Resume' : 'Mulai'}
            </button>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setRemainingSec(timerPresetSec);
              }}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() =>
                triggerIslandMood('alarm', {
                  title: timerLabel.trim() || 'Alarm berbunyi',
                  body: 'Uji dering di Dynamic Island',
                })
              }
              title="Uji alarm sekarang"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
            >
              <BellRing className="h-3.5 w-3.5 text-orange-500" />
              Uji
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
