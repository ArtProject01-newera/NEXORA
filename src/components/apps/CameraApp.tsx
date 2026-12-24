import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ExternalLink, RefreshCw, VideoOff } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { isNativeAndroid } from '../../lib/androidBridge';

export const CameraApp: React.FC = () => {
  const { setFiles, openApp, showToast, triggerIslandMood } = useLauncher();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [status, setStatus] = useState<'loading' | 'active' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastShot, setLastShot] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const startCamera = useCallback(async (mode: 'environment' | 'user') => {
    stopStream();
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('error');
      setErrorMsg('Browser atau WebView ini belum mendukung akses kamera langsung (getUserMedia).');
      return;
    }
    setStatus('loading');
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setStatus('active');
    } catch {
      setStatus('error');
      setErrorMsg('Izin kamera ditolak atau kamera sedang dipakai aplikasi lain.');
    }
  }, [stopStream]);

  useEffect(() => {
    startCamera(facing);
    return () => stopStream();
  }, [facing, startCamera, stopStream]);

  const capturePhoto = () => {
    const vid = videoRef.current;
    if (!vid || status !== 'active') return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth || 1280;
    canvas.height = vid.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    setLastShot(dataUrl);
    setFiles((prev) => [
      {
        id: `cam-${Date.now()}`,
        name: `IMG_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.jpg`,
        parentId: 'pictures',
        type: 'image',
        size: Math.round(dataUrl.length * 0.75),
        updatedAt: Date.now(),
        mediaUrl: dataUrl,
      },
      ...prev,
    ]);
    showToast('Foto tersimpan ke Gallery & File Manager');
    triggerIslandMood('screenshot', {
      title: 'Screenshot Diambil',
      body: 'Gambar tersimpan di galeri',
      thumbnailUrl: dataUrl,
      durationMs: 4200,
    });
  };

  const openNativeCamera = () => {
    if (window.ArtDeskBridge?.launchPackage?.('com.android.camera2')) {
      return;
    }
    showToast(
      isNativeAndroid()
        ? 'Tidak dapat membuka kamera Android bawaan.'
        : 'Intent kamera Android tersedia di aplikasi APK NEXORA.'
    );
  };

  return (
    <div className="flex h-full w-full flex-col bg-black text-white">
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover ${status === 'active' ? 'block' : 'hidden'}`}
        />

        {status === 'loading' && (
          <div className="text-center text-xs text-white/75">Mengaktifkan kamera...</div>
        )}

        {status === 'error' && (
          <div className="max-w-sm px-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
              <VideoOff className="h-7 w-7 text-amber-400" />
            </div>
            <h3 className="mt-3 text-sm font-semibold">Kamera tidak tersedia</h3>
            <p className="mt-1 text-xs text-white/70">{errorMsg}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => startCamera(facing)}
                className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500"
              >
                Coba lagi
              </button>
              <button
                type="button"
                onClick={openNativeCamera}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-medium hover:bg-white/20"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Kamera Android
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Shutter Bar */}
      <div className="flex items-center justify-between gap-4 border-t border-white/15 bg-black/80 px-6 py-3">
        <button
          type="button"
          onClick={() => openApp('gallery')}
          title="Buka Gallery"
          className="h-11 w-11 overflow-hidden rounded-xl border border-white/25 bg-white/10"
        >
          {lastShot ? (
            <img src={lastShot} alt="Foto terakhir" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[0.625rem] text-white/60">
              Galeri
            </div>
          )}
        </button>

        <button
          type="button"
          disabled={status !== 'active'}
          onClick={capturePhoto}
          aria-label="Ambil foto"
          className="flex h-14 w-14 items-center justify-center rounded-full border-4 border-white/80 bg-white/20 transition-transform active:scale-95 disabled:opacity-40"
        >
          <Camera className="h-6 w-6 text-white" />
        </button>

        <button
          type="button"
          aria-label="Ganti kamera"
          title="Ganti kamera depan/belakang"
          onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/12 hover:bg-white/22"
        >
          <RefreshCw className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};
