import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FolderPlus,
  Gamepad2,
  Keyboard,
  Layers,
  Play,
  Search,
  Settings2,
  Star,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { useDownloadInstaller } from '../../context/DownloadInstallerContext';
import { useLauncher } from '../../context/LauncherContext';
import { useWinEngine } from '../../context/WinEngineContext';
import { DEFAULT_GAMES, DEFAULT_KEY_MAPPINGS } from '../../data/devTemplates';
import { loadStored, saveStored } from '../../lib/storage';
import { validateWindowsBinary } from '../../lib/winEngineProbe';
import type { GameEntry, GamePlatform, GameProfileConfig, KeyMappingItem } from '../../types/gamingDev';
import { AppIcon } from '../AppIcon';
import { GamingOverlay } from './gaming/GamingOverlay';

type GamingNav = 'library' | 'recent' | 'favorites' | 'not-installed' | 'keymapping' | 'checker';

const GAMES_STORAGE_KEY = 'gaming_library';
const KEYMAP_STORAGE_KEY = 'gaming_keymappings';

export const GamingCenterApp: React.FC = () => {
  const { containers, activeContainerId, hardware, maxSafeRamMb, addVirtualFileToContainer, requestExeLaunch } =
    useWinEngine();
  const { installedApps } = useDownloadInstaller();
  const { addShortcut, openApp, showToast } = useLauncher();

  const [games, setGames] = useState<GameEntry[]>(() =>
    loadStored<GameEntry[]>(GAMES_STORAGE_KEY, DEFAULT_GAMES)
  );
  const [keyMappings, setKeyMappings] = useState<KeyMappingItem[]>(() =>
    loadStored<KeyMappingItem[]>(KEYMAP_STORAGE_KEY, DEFAULT_KEY_MAPPINGS)
  );

  const [nav, setNav] = useState<GamingNav>('library');
  const [platformFilter, setPlatformFilter] = useState<'all' | GamePlatform>('all');
  const [search, setSearch] = useState('');
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [capturingMapId, setCapturingMapId] = useState<string | null>(null);
  const [overlayGame, setOverlayGame] = useState<GameEntry | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const persistGames = (updater: (prev: GameEntry[]) => GameEntry[]) => {
    setGames((prev) => {
      const next = updater(prev);
      saveStored(GAMES_STORAGE_KEY, next);
      return next;
    });
  };

  // Merge user-installed Windows apps from Phase 05 cleanly without duplicating
  const combinedGames = useMemo(() => {
    const existingKeys = new Set(games.map((g) => g.executablePath?.toLowerCase()).filter(Boolean));
    const fromInstalled: GameEntry[] = installedApps
      .filter((ia) => !existingKeys.has(ia.executablePath.toLowerCase()))
      .map((ia) => ({
        id: `win-inst-${ia.id}`,
        name: ia.name,
        platform: 'windows',
        genre: 'Installed Windows App',
        installed: true,
        favorite: ia.favorite,
        lastPlayedAt: ia.installedAt,
        executablePath: ia.executablePath,
        compatibility: 'not-tested',
        compatibilityNote: 'Installed in your local Wine container; test compatibility with your container renderer.',
        iconGlyph: ia.iconGlyph,
        accent: ia.accent,
        profile: {
          containerId: ia.containerId,
          resolution: '1280x720',
          displayMode: 'windowed',
          virtualDesktop: true,
          graphicsPreset: 'low',
          textureQuality: 'low',
          shadowQuality: 'low',
          fpsLimit: 30,
          vsync: true,
          powerMode: 'balanced',
          volumePercent: 80,
          ramLimitMb: Math.min(2048, maxSafeRamMb),
          controlProfile: 'keyboard-mouse',
        },
      }));
    return [...fromInstalled, ...games];
  }, [games, installedApps, maxSafeRamMb]);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combinedGames.filter((g) => {
      if (platformFilter !== 'all' && g.platform !== platformFilter) return false;
      if (nav === 'favorites' && !g.favorite) return false;
      if (nav === 'recent' && !g.lastPlayedAt) return false;
      if (nav === 'not-installed' && g.installed) return false;
      if (nav === 'library' && !g.installed && q === '') return true;
      if (q && !g.name.toLowerCase().includes(q) && !g.genre.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [combinedGames, platformFilter, nav, search]);

  const selectedGame = combinedGames.find((g) => g.id === selectedGameId) || null;

  const updateGameProfile = (gameId: string, patch: Partial<GameProfileConfig>) => {
    persistGames((prev) =>
      prev.map((g) => (g.id === gameId ? { ...g, profile: { ...g.profile, ...patch } } : g))
    );
  };

  const applyPreset = (gameId: string, preset: GameProfileConfig['graphicsPreset']) => {
    if (preset === 'low') {
      updateGameProfile(gameId, {
        graphicsPreset: 'low',
        resolution: '800x600',
        textureQuality: 'low',
        shadowQuality: 'off',
        fpsLimit: 30,
        powerMode: 'battery-saver',
      });
    } else if (preset === 'medium') {
      updateGameProfile(gameId, {
        graphicsPreset: 'medium',
        resolution: '1280x720',
        textureQuality: 'medium',
        shadowQuality: 'low',
        fpsLimit: 60,
        powerMode: 'balanced',
      });
    } else if (preset === 'high') {
      updateGameProfile(gameId, {
        graphicsPreset: 'high',
        resolution: '1920x1080',
        textureQuality: 'high',
        shadowQuality: 'medium',
        fpsLimit: 60,
        powerMode: 'performance',
      });
    } else {
      updateGameProfile(gameId, { graphicsPreset: 'custom' });
    }
  };

  const handleImportGameExe = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = await validateWindowsBinary(file);
    const ctrId = activeContainerId || containers[0]?.id || '';
    const vPath = `C:\\Downloads\\${file.name}`;
    if (ctrId) {
      addVirtualFileToContainer(ctrId, {
        id: `vf-game-${Date.now()}`,
        name: file.name,
        path: vPath,
        size: file.size,
        kind: check.kind === 'msi' ? 'msi' : 'exe',
        headerValid: check.headerValid,
        headerNote: check.headerNote,
        addedAt: Date.now(),
      });
    }
    const newGame: GameEntry = {
      id: `game-imp-${Date.now()}`,
      name: file.name.replace(/\.(exe|msi)$/i, ''),
      platform: 'windows',
      genre: 'Imported PC Game',
      installed: true,
      favorite: false,
      executablePath: vPath,
      compatibility: 'not-tested',
      compatibilityNote: check.headerNote,
      iconGlyph: 'gamepad',
      accent: 'from-indigo-500 to-slate-800',
      profile: {
        containerId: ctrId,
        resolution: '1280x720',
        displayMode: 'windowed',
        virtualDesktop: true,
        graphicsPreset: 'low',
        textureQuality: 'low',
        shadowQuality: 'low',
        fpsLimit: 30,
        vsync: true,
        powerMode: 'balanced',
        volumePercent: 80,
        ramLimitMb: Math.min(2048, maxSafeRamMb),
        controlProfile: 'keyboard-mouse',
      },
    };
    persistGames((prev) => [newGame, ...prev]);
    setSelectedGameId(newGame.id);
    showToast(`Imported "${newGame.name}" into Gaming Center`);
    e.target.value = '';
  };

  const launchGame = (game: GameEntry) => {
    persistGames((prev) =>
      prev.map((g) => (g.id === game.id ? { ...g, lastPlayedAt: Date.now() } : g))
    );
    setOverlayGame(game);

    if (game.platform === 'windows') {
      const targetCtr = game.profile.containerId || activeContainerId || containers[0]?.id || '';
      if (!game.installed || !game.executablePath) {
        openApp('nexorastore');
        showToast('Game is not installed — check NEXORA Store or import its EXE');
        return;
      }
      openApp('winengine', { winEngineTab: 'runner' });
      requestExeLaunch(targetCtr, {
        id: game.id,
        name: `${game.name}.exe`,
        path: game.executablePath,
        size: 0,
        kind: 'exe',
        headerValid: true,
        addedAt: Date.now(),
      });
    } else {
      showToast(
        window.ArtDeskBridge?.launchPackage?.(game.androidPackage || '')
          ? `Launching ${game.name}`
          : `${game.name} requires Android APK PackageManager bridge to launch externally`
      );
    }
  };

  const handleCaptureKey = (e: React.KeyboardEvent, mapId: string) => {
    if (capturingMapId !== mapId) return;
    e.preventDefault();
    e.stopPropagation();
    const next = keyMappings.map((m) =>
      m.id === mapId ? { ...m, key: e.key === ' ' ? 'Space' : e.key.toUpperCase(), code: e.code } : m
    );
    setKeyMappings(next);
    saveStored(KEYMAP_STORAGE_KEY, next);
    setCapturingMapId(null);
    showToast(`Mapped to ${e.key === ' ' ? 'Space' : e.key}`);
  };

  return (
    <div className="flex h-full w-full flex-col bg-white/20 sm:flex-row dark:bg-[#080b1c]/20">
      {/* Sidebar */}
      <aside className="artdesk-scroll flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/25 bg-white/25 p-2 sm:w-48 sm:flex-col sm:items-stretch sm:border-r sm:border-b-0 dark:border-white/12 dark:bg-[#080b1c]/28">
        {(
          [
            ['library', 'Game Library', Gamepad2],
            ['recent', 'Recently Played', Play],
            ['favorites', 'Favorites', Star],
            ['not-installed', 'Catalog / Uninstalled', Wrench],
            ['keymapping', 'Key Mapping', Keyboard],
            ['checker', 'Device Check', Cpu],
          ] as Array<[GamingNav, string, React.ComponentType<{ className?: string }>]>
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setNav(id);
              setSelectedGameId(null);
            }}
            className={`flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
              nav === id && !selectedGameId
                ? 'bg-sky-500/14 text-sky-700 dark:text-sky-300'
                : 'text-slate-600 hover:bg-slate-900/5 dark:text-slate-300 dark:hover:bg-white/8'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}

        <div className="hidden pt-3 sm:mt-auto sm:block">
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500"
          >
            <Upload className="h-3.5 w-3.5" />
            Import EXE / MSI
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".exe,.msi"
            className="hidden"
            onChange={handleImportGameExe}
          />
        </div>
      </aside>

      {/* Main Content */}
      <main className="artdesk-scroll min-w-0 flex-1 overflow-y-auto p-4 sm:p-5">
        {nav === 'keymapping' ? (
          <div className="space-y-4">
            <div className="border-b border-slate-200 pb-3 dark:border-white/10">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Keyboard &amp; Mouse Key Mapping
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Supports USB &amp; Bluetooth keyboards/mice inside NEXORA. Does not override Android global inputs.
              </p>
            </div>

            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-white/8 dark:border-white/10 dark:bg-slate-950/50">
              {keyMappings.map((km) => (
                <div
                  key={km.id}
                  tabIndex={0}
                  onKeyDown={(e) => handleCaptureKey(e, km.id)}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-xs outline-none focus:bg-sky-500/8"
                >
                  <span className="font-medium text-slate-900 dark:text-white">{km.action}</span>
                  <button
                    type="button"
                    onClick={() => setCapturingMapId(capturingMapId === km.id ? null : km.id)}
                    className={`font-mono-tabular min-w-[6rem] rounded-lg border px-3 py-1.5 text-center text-[0.6875rem] font-semibold ${
                      capturingMapId === km.id
                        ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-slate-300 bg-slate-50 hover:bg-slate-100 dark:border-white/15 dark:bg-slate-900'
                    }`}
                  >
                    {capturingMapId === km.id ? 'Press key...' : km.key}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : nav === 'checker' ? (
          <div className="space-y-4">
            <div className="border-b border-slate-200 pb-3 dark:border-white/10">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Performance &amp; Compatibility Checker
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Real device capability summary (no synthetic benchmarks or promised FPS).
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              {[
                { label: 'CPU Architecture', val: hardware?.cpuArch || 'Checking...', note: hardware?.cpuCores != null ? `${hardware.cpuCores} logical cores` : 'Cores: Unknown' },
                { label: 'System RAM', val: hardware?.ramGb != null ? `${hardware.ramSource === 'web-api' ? '~' : ''}${hardware.ramGb} GB` : 'Not Available', note: hardware?.ramGb == null ? 'Not exposed by browser' : hardware.ramGb < 4 ? 'Entry-level — use Low preset' : 'Meets baseline' },
                { label: 'Platform / OS', val: hardware?.androidVersion || '—', note: hardware?.environmentLabel || 'Checking...' },
                { label: 'GPU Renderer', val: hardware?.gpuVendor || '—', note: hardware?.webgl2Supported ? 'WebGL2 available' : 'No WebGL2' },
                { label: 'Storage Quota', val: hardware?.storageFreeGb != null ? `${hardware.storageFreeGb} GB free` : 'Not Available', note: hardware?.storageSource === 'android-native-api' ? 'Android Native API' : hardware?.storageSource === 'web-api' ? 'Browser storage estimate' : 'Not exposed' },
                { label: 'Wine Engine', val: hardware?.wineRuntimeAvailable ? 'Engine Ready' : hardware?.isNativeAndroidShell ? 'Not Installed' : 'Runtime Required', note: hardware?.vulkanSupported ? 'Vulkan available' : 'Vulkan unavailable' },
              ].map((row) => (
                <div key={row.label} className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-slate-950/50">
                  <p className="text-[0.6875rem] text-slate-500 dark:text-slate-400">{row.label}</p>
                  <p className="font-mono-tabular mt-1 text-sm font-semibold text-slate-900 dark:text-white">{row.val}</p>
                  <p className="mt-0.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">{row.note}</p>
                </div>
              ))}
            </div>
          </div>
        ) : selectedGame ? (
          /* Per-Game Profile & Settings */
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
              <div className="flex items-center gap-3">
                <AppIcon glyph={selectedGame.iconGlyph} accent={selectedGame.accent} size="lg" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">{selectedGame.name}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedGame.platform === 'windows' ? 'Windows Game' : 'Android Game'} · {selectedGame.genre} ·{' '}
                    <span className="capitalize">{selectedGame.compatibility.replace('-', ' ')}</span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedGameId(null)}
                  className="h-8 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setOverlayGame(overlayGame?.id === selectedGame.id ? null : selectedGame)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Overlay
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addShortcut(selectedGame.platform === 'windows' ? 'winengine' : 'gaming', selectedGame.name, {
                      icon: selectedGame.iconGlyph,
                      accent: selectedGame.accent,
                      customTargetPath: selectedGame.executablePath,
                      winContainerId: selectedGame.profile.containerId,
                      winAppName: selectedGame.name,
                    })
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Shortcut
                </button>
                <button
                  type="button"
                  onClick={() => launchGame(selectedGame)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  <Play className="h-3.5 w-3.5" />
                  {selectedGame.installed ? 'Play' : 'Install'}
                </button>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-slate-950/50">
              {selectedGame.compatibility === 'compatible' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              )}
              <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                {selectedGame.compatibilityNote}
              </p>
            </div>

            {/* Per-Game Performance Profile */}
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-white/10 dark:bg-slate-950/50">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Settings2 className="h-4 w-4 text-sky-500" />
                Per-Game Profile Settings
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {selectedGame.platform === 'windows' && (
                  <label className="space-y-1">
                    <span className="text-[0.6875rem] text-slate-500">Wine Container</span>
                    <select
                      value={selectedGame.profile.containerId || activeContainerId}
                      onChange={(e) => updateGameProfile(selectedGame.id, { containerId: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 outline-none dark:border-white/15 dark:bg-slate-900"
                    >
                      {containers.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="space-y-1">
                  <span className="text-[0.6875rem] text-slate-500">Graphics Preset</span>
                  <select
                    value={selectedGame.profile.graphicsPreset}
                    onChange={(e) => applyPreset(selectedGame.id, e.target.value as GameProfileConfig['graphicsPreset'])}
                    className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 outline-none dark:border-white/15 dark:bg-slate-900"
                  >
                    <option value="low">Low (Best for 3 GB RAM)</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="custom">Custom</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[0.6875rem] text-slate-500">Resolution</span>
                  <select
                    value={selectedGame.profile.resolution}
                    onChange={(e) => updateGameProfile(selectedGame.id, { resolution: e.target.value, graphicsPreset: 'custom' })}
                    className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 outline-none dark:border-white/15 dark:bg-slate-900"
                  >
                    <option value="800x600">800 × 600</option>
                    <option value="1024x576">1024 × 576</option>
                    <option value="1280x720">1280 × 720</option>
                    <option value="1920x1080">1920 × 1080</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[0.6875rem] text-slate-500">Display Mode</span>
                  <select
                    value={selectedGame.profile.displayMode}
                    onChange={(e) => updateGameProfile(selectedGame.id, { displayMode: e.target.value as GameProfileConfig['displayMode'] })}
                    className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 outline-none dark:border-white/15 dark:bg-slate-900"
                  >
                    <option value="windowed">Windowed</option>
                    <option value="borderless">Borderless</option>
                    <option value="fullscreen">Fullscreen</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[0.6875rem] text-slate-500">FPS Limiter</span>
                  <select
                    value={selectedGame.profile.fpsLimit}
                    onChange={(e) => updateGameProfile(selectedGame.id, { fpsLimit: Number(e.target.value) as 30 | 60 | 90 | 120 })}
                    className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 outline-none dark:border-white/15 dark:bg-slate-900"
                  >
                    <option value={30}>30 FPS</option>
                    <option value={60}>60 FPS</option>
                    <option value={90}>90 FPS</option>
                    <option value={120}>120 FPS</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[0.6875rem] text-slate-500">Control Profile</span>
                  <select
                    value={selectedGame.profile.controlProfile}
                    onChange={(e) => updateGameProfile(selectedGame.id, { controlProfile: e.target.value as GameProfileConfig['controlProfile'] })}
                    className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 outline-none dark:border-white/15 dark:bg-slate-900"
                  >
                    <option value="keyboard-mouse">Keyboard &amp; Mouse</option>
                    <option value="touchscreen">Touchscreen</option>
                    <option value="custom">Custom Mapping</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                <label className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[0.6875rem] text-slate-500">RAM Limit</span>
                    <span className="font-mono-tabular font-semibold">
                      {Math.min(selectedGame.profile.ramLimitMb, maxSafeRamMb)} MB / {maxSafeRamMb} MB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={512}
                    max={maxSafeRamMb}
                    step={256}
                    value={Math.min(selectedGame.profile.ramLimitMb, maxSafeRamMb)}
                    onChange={(e) => updateGameProfile(selectedGame.id, { ramLimitMb: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </label>

                <label className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[0.6875rem] text-slate-500">Audio Volume</span>
                    <span className="font-mono-tabular font-semibold">{selectedGame.profile.volumePercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={selectedGame.profile.volumePercent}
                    onChange={(e) => updateGameProfile(selectedGame.id, { volumePercent: Number(e.target.value) })}
                    className="w-full accent-sky-600"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                {selectedGame.platform === 'windows' && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedGame.profile.virtualDesktop}
                      onChange={(e) => updateGameProfile(selectedGame.id, { virtualDesktop: e.target.checked })}
                      className="h-4 w-4 accent-sky-600"
                    />
                    <span>Wine Virtual Desktop</span>
                  </label>
                )}
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selectedGame.profile.vsync}
                    onChange={(e) => updateGameProfile(selectedGame.id, { vsync: e.target.checked })}
                    className="h-4 w-4 accent-sky-600"
                  />
                  <span>VSync</span>
                </label>
              </div>
            </div>
          </div>
        ) : (
          /* Game Library Grid */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  NEXORA Gaming Center
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Separate Windows and Android libraries with independent per-game profiles.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'windows', 'android'] as const).map((pf) => (
                  <button
                    key={pf}
                    type="button"
                    onClick={() => setPlatformFilter(pf)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize ${
                      platformFilter === pf
                        ? 'bg-sky-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-white/10 dark:bg-slate-950/60 dark:text-slate-200'
                    }`}
                  >
                    {pf === 'all' ? 'All Platforms' : `${pf} Games`}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-white/15 dark:bg-slate-900">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search games or genres..."
                className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
              />
            </div>

            {filteredGames.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-4 py-12 text-center text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
                No games match this filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredGames.map((g) => (
                  <div
                    key={g.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-white/10 dark:bg-slate-950/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <AppIcon glyph={g.iconGlyph} accent={g.accent} size="md" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{g.name}</p>
                          <p className="truncate text-[0.6875rem] text-slate-500 dark:text-slate-400">
                            {g.platform === 'windows' ? 'Windows' : 'Android'} · {g.genre}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          persistGames((prev) =>
                            prev.map((x) => (x.id === g.id ? { ...x, favorite: !x.favorite } : x))
                          )
                        }
                        className={`p-1 ${g.favorite ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'}`}
                        aria-label="Toggle favorite"
                      >
                        <Star className={`h-4 w-4 ${g.favorite ? 'fill-current' : ''}`} />
                      </button>
                    </div>

                    <p className="line-clamp-2 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      {g.compatibilityNote}
                    </p>

                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-white/6">
                      <button
                        type="button"
                        onClick={() => setSelectedGameId(g.id)}
                        className="font-medium text-slate-600 hover:text-sky-600 dark:text-slate-300 dark:hover:text-sky-400"
                      >
                        Profile &amp; Settings
                      </button>
                      <div className="flex items-center gap-1.5">
                        {g.id.startsWith('game-imp-') && (
                          <button
                            type="button"
                            onClick={() => persistGames((prev) => prev.filter((x) => x.id !== g.id))}
                            className="flex h-7 w-7 items-center justify-center rounded-md text-red-600 hover:bg-red-500/10 dark:text-red-400"
                            title="Uninstall"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => launchGame(g)}
                          className="inline-flex h-7 items-center gap-1 rounded-md bg-sky-600 px-3 text-[0.6875rem] font-medium text-white hover:bg-sky-500"
                        >
                          <Play className="h-3 w-3" />
                          {g.installed ? 'Play' : 'Install'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <GamingOverlay
        visible={Boolean(overlayGame)}
        gameName={overlayGame?.name || ''}
        controlProfile={overlayGame?.profile.controlProfile || 'keyboard-mouse'}
        volumePercent={overlayGame?.profile.volumePercent ?? 80}
        onVolumeChange={(val) => {
          if (overlayGame) {
            updateGameProfile(overlayGame.id, { volumePercent: val });
            setOverlayGame({ ...overlayGame, profile: { ...overlayGame.profile, volumePercent: val } });
          }
        }}
        onClose={() => setOverlayGame(null)}
      />
    </div>
  );
};
