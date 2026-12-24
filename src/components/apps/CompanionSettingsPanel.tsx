import React, { useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  Check,
  Cpu,
  Eye,
  Heart,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Wifi,
  Bell,
} from 'lucide-react';
import { useCompanion } from '../../context/CompanionContext';
import { useLauncher } from '../../context/LauncherContext';
import {
  COMPANION_CATEGORIES,
  COMPANION_EXPRESSIONS,
} from '../../data/companionExpressions';
import type {
  CompanionExpressionCategory,
  CompanionExpressionId,
} from '../../types/companion';
import { AnimeCompanionAvatar, AnimeIslandPeeker } from '../AnimeCompanion';

interface CompanionSettingsPanelProps {
  cardClass: string;
}

const SwitchRow: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  cardClass: string;
}> = ({ title, description, checked, onChange, cardClass }) => (
  <div className={`${cardClass} flex items-center justify-between gap-4 rounded-[1.375rem] px-4 py-3.5`}>
    <div className="min-w-0">
      <div className="text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">{title}</div>
      <div className="mt-0.5 text-[0.7188rem] leading-snug text-slate-500 dark:text-slate-300/80">
        {description}
      </div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full border transition-all duration-200 ${
        checked
          ? 'border-pink-300/70 bg-gradient-to-r from-pink-500 to-purple-500 shadow-[0_2px_10px_rgba(236,72,153,0.35)]'
          : 'border-white/25 bg-slate-300/60 dark:bg-white/12'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-[1.125rem] w-[1.125rem] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.3)] transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

export const CompanionSettingsPanel: React.FC<CompanionSettingsPanelProps> = ({ cardClass }) => {
  const {
    settings,
    updateSettings,
    resetSettings,
    setManualExpression,
    activeExpression,
    activeReason,
    activePriority,
    telemetry,
    customPngs,
    setCustomPng,
    clearCustomPng,
    resolveImageSrc,
  } = useCompanion();
  const { showToast, settings: launcherSettings } = useLauncher();

  const [category, setCategory] = useState<'all' | CompanionExpressionCategory>('all');
  const [search, setSearch] = useState('');
  const [uploadTargetId, setUploadTargetId] = useState<CompanionExpressionId | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredExpressions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return COMPANION_EXPRESSIONS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.englishLabel.toLowerCase().includes(q) ||
        item.triggerHint.toLowerCase().includes(q) ||
        item.assetFileName.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const animate = launcherSettings.animations && !launcherSettings.lowRamMode;
  const activeCustomOverride = customPngs[activeExpression.id] || null;

  const handleTriggerUpload = (id: CompanionExpressionId) => {
    setUploadTargetId(id);
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !uploadTargetId) return;
    if (!file.type.startsWith('image/')) {
      showToast('Pilih file gambar PNG atau WebP transparan.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const res = setCustomPng(uploadTargetId, dataUrl);
      if (res.ok) {
        showToast('PNG ekspresi berhasil dipasang.');
      } else {
        showToast(res.error || 'Gagal memasang gambar.');
      }
    };
    reader.readAsDataURL(file);
  };

  const telemetrySourceLabel =
    telemetry.source === 'android-bridge'
      ? 'Android Native Bridge aktif'
      : telemetry.source === 'web-api'
        ? 'Web API Perangkat aktif'
        : 'Data dasar browser';

  return (
    <div className="space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/webp"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[1.375rem] font-bold tracking-tight text-slate-900 dark:text-white">
            Karakter Anime (Dynamic Island)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Satu karakter anime terintegrasi penuh di Dynamic Island atas tengah dengan{' '}
            {COMPANION_EXPRESSIONS.length} ekspresi otomatis (tidak ada widget di bagian bawah desktop).
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetSettings();
            showToast('Pengaturan karakter direset ke bawaan');
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/60 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/18"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Default
        </button>
      </div>

      {/* Hero Live Preview — Dynamic Island Peeker */}
      <div className="relative overflow-hidden rounded-[1.5rem] border border-pink-400/35 bg-gradient-to-br from-[#160a28] via-[#1c0f38] to-[#0f1f42] p-4 text-white shadow-[0_14px_34px_rgba(14,5,30,0.45)] sm:p-5">
        <div
          className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full blur-3xl"
          style={{ background: `${activeExpression.glowColor}55` }}
        />
        <div className="relative flex flex-col items-center gap-4 sm:flex-row">
          <div className="flex shrink-0 flex-col items-center">
            <div className="-mb-[7px] z-10">
              <AnimeIslandPeeker
                meta={activeExpression}
                overridePngSrc={activeCustomOverride}
                width={172}
                animationSpeed={settings.animationSpeed}
                animate={animate}
                opacity={settings.opacity / 100}
              />
            </div>
            <div
              className="flex h-7 w-40 items-center justify-between rounded-full border bg-[#090414]/95 px-2.5 text-[9px] font-bold text-white"
              style={{
                borderColor: `${activeExpression.glowColor}cc`,
                boxShadow: `0 0 14px ${activeExpression.glowColor}55`,
              }}
            >
              <span className="text-pink-300">♥</span>
              <span className="h-1.5 w-1.5 rounded-full bg-sky-300 shadow-[0_0_6px_#38bdf8]" />
              <span className="rounded border border-white/60 px-1 py-[0.5px]">
                {telemetry.batteryLevel ?? 81}%
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <span className="inline-flex items-center gap-1 rounded-full border border-pink-300/40 bg-pink-500/20 px-2.5 py-0.5 text-[10px] font-bold text-pink-200">
                <Sparkles className="h-3 w-3" />
                Prioritas {activePriority}
              </span>
              <span className="rounded-full border border-sky-300/30 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-sky-200">
                {telemetrySourceLabel}
              </span>
              {settings.manualExpression && (
                <span className="rounded-full border border-amber-300/40 bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  Mode Manual
                </span>
              )}
            </div>

            <div className="mt-2 text-lg font-bold tracking-tight">
              {activeExpression.label}
              <span className="ml-2 text-xs font-medium text-pink-300/85">
                ({activeExpression.englishLabel})
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-200/90">&ldquo;{activeExpression.moodLine}&rdquo;</p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-300/85 sm:justify-start">
              <span>Pemicu: {activeReason}</span>
              {telemetry.batterySupported && telemetry.batteryLevel !== null && (
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <BatteryCharging className="h-3 w-3" />
                  {telemetry.batteryLevel}%{telemetry.charging ? ' (Mengisi)' : ''}
                </span>
              )}
              {telemetry.temperatureC !== null && (
                <span className="text-amber-300">{telemetry.temperatureC}°C</span>
              )}
              {telemetry.ramUsedPercent !== null && (
                <span className="inline-flex items-center gap-1 text-sky-300">
                  <Cpu className="h-3 w-3" />
                  RAM {telemetry.ramUsedPercent}%
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-violet-300">
                <Wifi className="h-3 w-3" />
                {telemetry.online ? 'Online' : 'Offline'}
              </span>
            </div>

            {settings.manualExpression && (
              <button
                type="button"
                onClick={() => setManualExpression(null)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/25"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Kembali ke Ekspresi Otomatis
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main toggles */}
      <SwitchRow
        title="Tampilkan Karakter di Dynamic Island"
        description="Karakter anime hanya muncul dari bagian atas tengah Dynamic Island."
        checked={settings.enabled}
        onChange={(v) => updateSettings({ enabled: v })}
        cardClass={cardClass}
      />
      <SwitchRow
        title="Ekspresi Otomatis"
        description="Ubah ekspresi secara otomatis berdasarkan prioritas kondisi perangkat."
        checked={settings.autoExpressions}
        onChange={(v) => {
          updateSettings({ autoExpressions: v, manualExpression: v ? null : settings.manualExpression });
        }}
        cardClass={cardClass}
      />

      {/* Category Reaction Toggles */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <SwitchRow
          title="Reaksi Baterai"
          description="100%–0%, mengisi daya, fast charge, suhu panas."
          checked={settings.enableBatteryExpressions}
          onChange={(v) => updateSettings({ enableBatteryExpressions: v })}
          cardClass={cardClass}
        />
        <SwitchRow
          title="Reaksi Jaringan"
          description="WiFi, offline, internet lambat, mode pesawat, Bluetooth."
          checked={settings.enableNetworkExpressions}
          onChange={(v) => updateSettings({ enableNetworkExpressions: v })}
          cardClass={cardClass}
        />
        <SwitchRow
          title="Reaksi Performa"
          description="RAM penuh, perangkat lambat, dan error aplikasi."
          checked={settings.enablePerformanceExpressions}
          onChange={(v) => updateSettings({ enablePerformanceExpressions: v })}
          cardClass={cardClass}
        />
        <SwitchRow
          title="Reaksi Notifikasi"
          description="Ekspresi terkejut/bingung saat notifikasi masuk."
          checked={settings.enableNotificationExpressions}
          onChange={(v) => updateSettings({ enableNotificationExpressions: v })}
          cardClass={cardClass}
        />
      </div>

      {/* Appearance & Motion Sliders */}
      <div className={`${cardClass} space-y-4 rounded-[1.375rem] p-4`}>
        <div className="text-[0.8125rem] font-semibold text-slate-800 dark:text-slate-100">
          Tampilan & Animasi
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Kecepatan animasi</span>
              <span className="font-mono-tabular text-pink-600 dark:text-pink-300">
                {settings.animationSpeed.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2}
              step={0.1}
              value={settings.animationSpeed}
              onChange={(e) => updateSettings({ animationSpeed: Number(e.target.value) })}
              className="hd-glass-slider mt-2 w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Ukuran karakter di Island</span>
              <span className="font-mono-tabular text-pink-600 dark:text-pink-300">
                {settings.size}px
              </span>
            </div>
            <input
              type="range"
              min={76}
              max={156}
              step={4}
              value={settings.size}
              onChange={(e) => updateSettings({ size: Number(e.target.value) })}
              className="hd-glass-slider mt-2 w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Opasitas karakter</span>
              <span className="font-mono-tabular text-pink-600 dark:text-pink-300">
                {settings.opacity}%
              </span>
            </div>
            <input
              type="range"
              min={30}
              max={100}
              step={5}
              value={settings.opacity}
              onChange={(e) => updateSettings({ opacity: Number(e.target.value) })}
              className="hd-glass-slider mt-2 w-full"
            />
          </div>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Mode <strong className="text-pink-600 dark:text-pink-300">Dynamic Island Only</strong> aktif:
          karakter anime hanya tampil di atas kapsul Dynamic Island (tidak ada avatar mengambang di
          pojok bawah layar).
        </p>
      </div>

      {/* Preview All Expressions Gallery */}
      <div className={`${cardClass} space-y-3 rounded-[1.375rem] p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[0.875rem] font-bold text-slate-800 dark:text-white">
              <Eye className="h-4 w-4 text-pink-500" />
              Pratinjau & Pilih Manual Semua Ekspresi ({COMPANION_EXPRESSIONS.length})
            </div>
            <p className="mt-0.5 text-[0.7188rem] text-slate-500 dark:text-slate-400">
              Ketuk ekspresi untuk mengujinya langsung. Gunakan tombol Unggah PNG jika ingin
              mengganti slot ekspresi dengan PNG transparan kustom (opsional juga tersedia lewat
              folder <code className="rounded bg-slate-200/70 px-1 py-0.5 text-[10px] dark:bg-white/10">public/assets/anime/</code>).
            </p>
          </div>
        </div>

        {/* Search + Category filter */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200/80 bg-white/75 px-3 py-1.5 dark:border-white/15 dark:bg-slate-900/60">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari ekspresi (contoh: happy, charging, wifi, angry)..."
              className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {COMPANION_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-pink-500 text-white shadow-xs'
                      : 'bg-white/55 text-slate-600 hover:bg-white/85 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/15'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {filteredExpressions.map((item) => {
            const img = resolveImageSrc(item);
            const isActive = activeExpression.id === item.id;
            const hasCustom = Boolean(customPngs[item.id]);
            return (
              <div
                key={item.id}
                className={`group flex flex-col items-center rounded-2xl border p-2.5 text-center transition ${
                  isActive
                    ? 'border-pink-400 bg-pink-500/12 shadow-[0_6px_18px_rgba(236,72,153,0.2)] dark:bg-pink-500/18'
                    : 'border-white/40 bg-white/45 hover:border-pink-300/60 hover:bg-white/75 dark:border-white/10 dark:bg-slate-900/45 dark:hover:bg-slate-900/75'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setManualExpression(item.id);
                    showToast(`Pratinjau ekspresi: ${item.label}`);
                  }}
                  className="flex w-full flex-col items-center"
                >
                  <div className="relative mb-2">
                    <AnimeCompanionAvatar
                      meta={item}
                      src={img.src}
                      isCustomPng={img.isCustomPng}
                      size={64}
                      animate={isActive && animate}
                    />
                    {isActive && (
                      <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-pink-500 text-white shadow">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <div className="line-clamp-1 w-full text-[11px] font-bold text-slate-800 dark:text-white">
                    {item.englishLabel}
                  </div>
                  <div className="line-clamp-1 w-full text-[10px] text-slate-500 dark:text-slate-400">
                    {item.label}
                  </div>
                  <div className="mt-1 line-clamp-1 w-full text-[9px] text-pink-600/85 dark:text-pink-300/80">
                    P{item.priority} • {item.assetFileName}
                  </div>
                </button>

                <div className="mt-2 flex w-full items-center justify-center gap-1 border-t border-slate-200/60 pt-1.5 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => handleTriggerUpload(item.id)}
                    className="inline-flex items-center gap-1 rounded-md bg-white/70 px-2 py-0.5 text-[9px] font-semibold text-slate-700 hover:bg-pink-500/20 dark:bg-white/10 dark:text-slate-200"
                    title={`Unggah PNG transparan untuk ${item.assetFileName}`}
                  >
                    <ImagePlus className="h-2.5 w-2.5" />
                    {hasCustom ? 'Ganti PNG' : 'PNG'}
                  </button>
                  {hasCustom && (
                    <button
                      type="button"
                      onClick={() => {
                        clearCustomPng(item.id);
                        showToast(`PNG kustom untuk ${item.label} dihapus.`);
                      }}
                      className="inline-flex items-center rounded-md bg-rose-500/15 p-1 text-rose-600 hover:bg-rose-500/25 dark:text-rose-300"
                      title="Hapus PNG kustom"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Priority Rules Reference */}
      <div className={`${cardClass} rounded-[1.375rem] p-4`}>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-white">
          <Heart className="h-3.5 w-3.5 text-pink-500" />
          Urutan Prioritas Reaksi Otomatis
        </div>
        <ol className="grid gap-1.5 text-[11px] text-slate-600 sm:grid-cols-2 dark:text-slate-300">
          <li>1. Baterai Kritis (0–9%)</li>
          <li>2. Perangkat Terlalu Panas (≥ 41°C)</li>
          <li>3. Baterai Rendah / Mengisi Daya / Saver</li>
          <li>4. Error Sistem & Penggunaan RAM</li>
          <li>5. Status Unduhan / Instalasi / Penyimpanan</li>
          <li>6. Status Jaringan (WiFi / Offline / Pesawat)</li>
          <li>7. Aktivitas Pengguna (Lock, Settings, Notifikasi)</li>
          <li>8. Idle / Mode Malam / Ekspresi Normal</li>
        </ol>
        <div className="mt-2.5 flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
          <Bell className="h-3 w-3 shrink-0" />
          <span>
            Jeda transisi anti-flicker aktif (3,8 detik) untuk perubahan non-kritis agar animasi tetap
            halus dan hemat RAM/CPU.
          </span>
        </div>
      </div>
    </div>
  );
};
