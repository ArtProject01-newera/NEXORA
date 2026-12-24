import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Music, Pause, Play, SkipBack, SkipForward, Upload, Volume2, VolumeX } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { formatBytes } from '../../lib/androidBridge';

interface TrackEntry {
  id: string;
  title: string;
  artist: string;
  kind: 'ambient' | 'file';
  freq?: number;
  mediaUrl?: string;
  size?: number;
}

const AMBIENT_LIST: TrackEntry[] = [
  { id: 'amb-1', title: 'Azure Horizon', artist: 'Focus Ambient (Tone)', kind: 'ambient', freq: 220 },
  { id: 'amb-2', title: 'Glass Rain', artist: 'Calm Ambient (Tone)', kind: 'ambient', freq: 196 },
  { id: 'amb-3', title: 'Evening Tide', artist: 'Deep Ambient (Tone)', kind: 'ambient', freq: 174.6 },
];

export const MusicApp: React.FC = () => {
  const { files, setFiles, quickSettings, updateQuickSettings, showToast } = useLauncher();
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const tracks = useMemo<TrackEntry[]>(() => {
    const fileTracks: TrackEntry[] = files
      .filter((f) => !f.trashed && f.type === 'audio' && f.mediaUrl)
      .map((f) => ({
        id: f.id,
        title: f.name.replace(/\.[^.]+$/, ''),
        artist: 'Imported Audio',
        kind: 'file',
        mediaUrl: f.mediaUrl,
        size: f.size,
      }));
    return [...fileTracks, ...AMBIENT_LIST];
  }, [files]);

  const currentTrack = tracks[activeIndex % tracks.length] || AMBIENT_LIST[0];

  const stopAmbient = useCallback(() => {
    try {
      oscRef.current?.stop();
    } catch {
      // already stopped
    }
    oscRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    gainRef.current = null;
  }, []);

  const startAmbient = useCallback(
    (freq: number) => {
      stopAmbient();
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        osc.type = 'sine';
        osc.frequency.value = freq;
        filter.type = 'lowpass';
        filter.frequency.value = 460;
        gain.gain.value = quickSettings.muted ? 0 : (quickSettings.volume / 100) * 0.08;
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        audioCtxRef.current = ctx;
        gainRef.current = gain;
        oscRef.current = osc;
      } catch {
        // Ignore Web Audio blocks
      }
    },
    [quickSettings.muted, quickSettings.volume, stopAmbient]
  );

  useEffect(() => {
    if (gainRef.current && audioCtxRef.current) {
      const target = quickSettings.muted ? 0 : (quickSettings.volume / 100) * 0.08;
      gainRef.current.gain.setTargetAtTime(target, audioCtxRef.current.currentTime, 0.05);
    }
    if (audioElRef.current) {
      audioElRef.current.volume = quickSettings.muted ? 0 : quickSettings.volume / 100;
    }
  }, [quickSettings.volume, quickSettings.muted]);

  useEffect(() => {
    if (!playing) {
      stopAmbient();
      audioElRef.current?.pause();
      return;
    }
    if (currentTrack.kind === 'ambient' && currentTrack.freq) {
      audioElRef.current?.pause();
      startAmbient(currentTrack.freq);
    } else if (currentTrack.kind === 'file' && audioElRef.current) {
      stopAmbient();
      audioElRef.current.play().catch(() => {
        setPlaying(false);
        showToast('Could not start audio playback');
      });
    }
    return () => {
      stopAmbient();
    };
  }, [playing, currentTrack, startAmbient, stopAmbient, showToast]);

  // Broadcast real playback state to Dynamic Island
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('artdesk:music-state', {
        detail: {
          source: 'music-app',
          playing,
          title: currentTrack.title,
          artist: currentTrack.artist,
        },
      })
    );
  }, [playing, currentTrack.title, currentTrack.artist]);

  useEffect(() => {
    return () => {
      window.dispatchEvent(
        new CustomEvent('artdesk:music-state', {
          detail: { source: 'music-app', playing: false, title: '', artist: '' },
        })
      );
    };
  }, []);

  useEffect(() => {
    const onControl = (ev: Event) => {
      const cmd = (ev as CustomEvent<{ action?: 'toggle' | 'prev' | 'next' }>).detail?.action;
      if (cmd === 'toggle') setPlaying((p) => !p);
      else if (cmd === 'prev') setActiveIndex((i) => (i - 1 + tracks.length) % tracks.length);
      else if (cmd === 'next') setActiveIndex((i) => (i + 1) % tracks.length);
    };
    window.addEventListener('artdesk:music-control', onControl);
    return () => window.removeEventListener('artdesk:music-control', onControl);
  }, [tracks.length]);

  const handleUploadAudio = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    Array.from(fileList).forEach((file) => {
      const mediaUrl = URL.createObjectURL(file);
      setFiles((prev) => [
        {
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          parentId: 'music',
          type: 'audio',
          size: file.size,
          updatedAt: Date.now(),
          mediaUrl,
        },
        ...prev,
      ]);
    });
    showToast('Audio added to Music library');
    e.target.value = '';
  };

  return (
    <div className="flex h-full flex-col bg-white/20 dark:bg-[#080b1c]/20">
      <div className="flex items-center justify-between border-b border-white/25 px-4 py-3 dark:border-white/10">
        <div>
          <h2 className="text-sm font-semibold">Music</h2>
          <p className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
            Play imported audio files or ambient focus tones
          </p>
        </div>
        <button
          type="button"
          onClick={() => uploadRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
        >
          <Upload className="h-3.5 w-3.5" />
          Add audio
        </button>
        <input
          ref={uploadRef}
          type="file"
          accept="audio/*"
          multiple
          className="hidden"
          onChange={handleUploadAudio}
        />
      </div>

      {/* Now Playing */}
      <div className="flex flex-col items-center justify-center border-b border-white/25 bg-white/20 px-4 py-6 text-center dark:border-white/10 dark:bg-[#080b1c]/25">
        <div className="hd-glass-icon hd-float-subtle flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1677ff] to-[#38bdf8] text-white shadow-[0_10px_24px_rgba(22,119,255,0.32)]">
          <Music className="h-8 w-8" />
        </div>
        <div className="mt-3 text-sm font-semibold">{currentTrack.title}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{currentTrack.artist}</div>

        {currentTrack.kind === 'file' && currentTrack.mediaUrl && (
          <audio
            ref={audioElRef}
            src={currentTrack.mediaUrl}
            onEnded={() => setActiveIndex((i) => (i + 1) % tracks.length)}
            className="mt-3 hidden"
          />
        )}

        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            aria-label="Previous track"
            onClick={() => setActiveIndex((i) => (i - 1 + tracks.length) % tracks.length)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
          >
            <SkipBack className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={playing ? 'Pause' : 'Play'}
            onClick={() => setPlaying((p) => !p)}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-sky-600 text-white shadow-sm hover:bg-sky-500"
          >
            {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-[1px]" />}
          </button>
          <button
            type="button"
            aria-label="Next track"
            onClick={() => setActiveIndex((i) => (i + 1) % tracks.length)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex w-full max-w-[15rem] items-center gap-2">
          <button
            type="button"
            aria-label="Toggle mute"
            onClick={() => updateQuickSettings({ muted: !quickSettings.muted })}
            className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
          >
            {quickSettings.muted || quickSettings.volume === 0 ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={quickSettings.muted ? 0 : quickSettings.volume}
            onChange={(e) => updateQuickSettings({ volume: Number(e.target.value), muted: false })}
            className="hd-glass-slider flex-1"
          />
          <span className="font-mono-tabular w-8 text-right text-[0.6875rem] text-slate-500">
            {quickSettings.muted ? '0%' : `${quickSettings.volume}%`}
          </span>
        </div>
      </div>

      {/* Track List */}
      <div className="artdesk-scroll flex-1 overflow-y-auto p-3">
        <div className="space-y-1">
          {tracks.map((t, idx) => {
            const active = idx === activeIndex % tracks.length;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveIndex(idx);
                  setPlaying(true);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                  active
                    ? 'bg-sky-500/14 font-semibold text-sky-800 dark:text-sky-200'
                    : 'hover:bg-slate-200/70 dark:hover:bg-white/8'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate">{t.title}</div>
                  <div className="truncate text-[0.625rem] font-normal text-slate-500 dark:text-slate-400">
                    {t.artist}
                  </div>
                </div>
                <span className="font-mono-tabular shrink-0 text-[0.625rem] text-slate-400">
                  {t.size ? formatBytes(t.size) : 'Tone'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
