import storeBannerImg from '../../assets/images/artdesk_store_banner_1797952279679.jpg';
import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Download,
  FolderPlus,
  Grid,
  Home,
  Library,
  Play,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useDownloadInstaller } from '../../context/DownloadInstallerContext';
import { useLauncher } from '../../context/LauncherContext';
import { useWinEngine } from '../../context/WinEngineContext';
import { APP_CENTER_CATALOG } from '../../data/appCenterCatalog';
import { loadStored, saveStored } from '../../lib/storage';
import {
  COMPATIBILITY_META,
  STORE_CATEGORIES,
  type CompatibilityStatus,
  type StoreAppEntry,
  type StoreCategory,
} from '../../types/appCenter';
import { AppIcon } from '../AppIcon';
import { AppDetailView } from './appcenter/AppDetailView';
import { StoreDownloadsUpdatesView } from './appcenter/StoreDownloadsUpdatesView';

type StoreNav = 'home' | 'categories' | 'downloads' | 'library';
const SEARCH_HISTORY_KEY = 'store_search_history';
const PAGE_BATCH = 8; // Progressive rendering keeps DOM light on 3 GB RAM devices

const BANNER_SRC = storeBannerImg;

const AppCard: React.FC<{
  app: StoreAppEntry;
  onSelect: (app: StoreAppEntry) => void;
}> = ({ app, onSelect }) => {
  const compat = COMPATIBILITY_META[app.compatibility];
  return (
    <button
      type="button"
      onClick={() => onSelect(app)}
      className="group flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-all duration-150 hover:border-sky-500/45 hover:shadow-md dark:border-white/10 dark:bg-slate-950/55 dark:hover:border-sky-400/40"
    >
      <div className="flex items-start gap-3">
        <AppIcon glyph={app.iconGlyph} accent={app.accent} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-slate-900 group-hover:text-sky-600 dark:text-white dark:group-hover:text-sky-400">
            {app.name}
          </p>
          <p className="truncate text-[0.6875rem] text-slate-500 dark:text-slate-400">
            {app.developer}
          </p>
          <p className="mt-1 text-[0.625rem] font-medium text-slate-500 dark:text-slate-400">
            {app.category} · <span className={compat.toneClass}>{compat.label}</span>
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-[0.6875rem] text-slate-500 dark:border-white/6 dark:text-slate-400">
        <span className="font-mono-tabular">
          {app.fileSizeMb} MB · {app.installerFormat.toUpperCase()}
        </span>
        <span className="font-medium text-sky-600 dark:text-sky-400">Details</span>
      </div>
    </button>
  );
};

export const AppCenterApp: React.FC = () => {
  const { installedApps, scanContainerApps, removeInstalledApp } = useDownloadInstaller();
  const { containers, requestExeLaunch } = useWinEngine();
  const { shortcuts, addShortcut, removeShortcut, openApp, showToast } = useLauncher();

  const [nav, setNav] = useState<StoreNav>('home');
  const [selectedCategory, setSelectedCategory] = useState<StoreCategory | 'All'>('All');
  const [selectedApp, setSelectedApp] = useState<StoreAppEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [compatFilter, setCompatFilter] = useState<'all' | CompatibilityStatus>('all');
  const [sizeFilter, setSizeFilter] = useState<'all' | 'small' | 'medium' | 'large'>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_BATCH);
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    loadStored<string[]>(SEARCH_HISTORY_KEY, [])
  );
  const [libraryQuery, setLibraryQuery] = useState('');
  const [scanning, setScanning] = useState(false);
  const [confirmUninstallId, setConfirmUninstallId] = useState<string | null>(null);

  const isSearching =
    searchQuery.trim().length > 0 || compatFilter !== 'all' || sizeFilter !== 'all';

  const commitSearchHistory = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      saveStored(SEARCH_HISTORY_KEY, next);
      return next;
    });
  };

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return APP_CENTER_CATALOG.filter((app) => {
      if (selectedCategory !== 'All' && nav === 'categories' && app.category !== selectedCategory) {
        return false;
      }
      if (q && !app.name.toLowerCase().includes(q) && !app.category.toLowerCase().includes(q) && !app.developer.toLowerCase().includes(q) && !app.description.toLowerCase().includes(q)) {
        return false;
      }
      if (compatFilter !== 'all' && app.compatibility !== compatFilter) return false;
      if (sizeFilter === 'small' && app.fileSizeMb > 25) return false;
      if (sizeFilter === 'medium' && (app.fileSizeMb <= 25 || app.fileSizeMb > 120)) return false;
      if (sizeFilter === 'large' && app.fileSizeMb <= 120) return false;
      return true;
    });
  }, [searchQuery, selectedCategory, nav, compatFilter, sizeFilter]);

  const featuredApp = useMemo(
    () => APP_CENTER_CATALOG.find((a) => a.featured) || APP_CENTER_CATALOG[0],
    []
  );
  const popularApps = useMemo(() => APP_CENTER_CATALOG.filter((a) => a.popular), []);
  const latestApps = useMemo(() => APP_CENTER_CATALOG.filter((a) => a.latest), []);
  const recommendedApps = useMemo(() => APP_CENTER_CATALOG.filter((a) => a.recommended), []);

  const filteredLibrary = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    if (!q) return installedApps;
    return installedApps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) || a.executablePath.toLowerCase().includes(q)
    );
  }, [installedApps, libraryQuery]);

  const handleSelectApp = (app: StoreAppEntry) => {
    if (searchQuery.trim()) commitSearchHistory(searchQuery);
    setSelectedApp(app);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCompatFilter('all');
    setSizeFilter('all');
    setVisibleCount(PAGE_BATCH);
  };

  const navItems: Array<{ id: StoreNav; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'categories', label: 'Categories', icon: Grid },
    { id: 'downloads', label: 'Downloads', icon: Download },
    { id: 'library', label: 'Library', icon: Library },
  ];

  const confirmUninstallApp = installedApps.find((a) => a.id === confirmUninstallId) || null;

  return (
    <div className="flex h-full w-full flex-col bg-white/20 sm:flex-row dark:bg-[#080b1c]/20">
      {/* Microsoft Store-style Left Rail */}
      <aside className="artdesk-scroll flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/25 bg-white/25 p-2 sm:w-44 sm:flex-col sm:items-stretch sm:border-r sm:border-b-0 dark:border-white/12 dark:bg-[#080b1c]/28">
        <div className="hidden items-center gap-2 px-2.5 py-2 sm:flex">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-sm">
            <ShoppingBag className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
              NEXORA Store
            </p>
            <p className="truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
              Software &amp; APK Store
            </p>
          </div>
        </div>

        <div className="flex flex-1 gap-1 sm:mt-2 sm:flex-col">
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = nav === id && !selectedApp;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSelectedApp(null);
                  setNav(id);
                }}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/14 text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 hover:bg-slate-900/5 dark:text-slate-300 dark:hover:bg-white/8'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Search & Filter Header */}
        {!selectedApp && (nav === 'home' || nav === 'categories') && (
          <header className="space-y-2 border-b border-slate-200 bg-white/85 px-4 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[11.25rem] flex-1 items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 dark:border-white/15 dark:bg-slate-900">
                <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(PAGE_BATCH);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitSearchHistory(searchQuery);
                  }}
                  placeholder="Search Windows apps, developers, or categories..."
                  className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <select
                aria-label="Filter compatibility"
                value={compatFilter}
                onChange={(e) => setCompatFilter(e.target.value as 'all' | CompatibilityStatus)}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs outline-none dark:border-white/15 dark:bg-slate-900"
              >
                <option value="all">All compatibility</option>
                <option value="compatible">Compatible</option>
                <option value="partial">Partially Compatible</option>
                <option value="not-tested">Not Tested</option>
                <option value="not-compatible">Not Compatible</option>
              </select>

              <select
                aria-label="Filter file size"
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value as 'all' | 'small' | 'medium' | 'large')}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs outline-none dark:border-white/15 dark:bg-slate-900"
              >
                <option value="all">Any size</option>
                <option value="small">Under 25 MB</option>
                <option value="medium">25 – 120 MB</option>
                <option value="large">Over 120 MB</option>
              </select>
            </div>

            {searchHistory.length > 0 && !searchQuery && (
              <div className="flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                <Clock className="h-3 w-3" />
                <span>Recent:</span>
                {searchHistory.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setSearchQuery(term)}
                    className="rounded px-1.5 py-0.5 font-medium text-slate-600 hover:bg-slate-900/6 dark:text-slate-300 dark:hover:bg-white/10"
                  >
                    {term}
                  </button>
                ))}
              </div>
            )}
          </header>
        )}

        <main className="artdesk-scroll min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {selectedApp ? (
            <AppDetailView app={selectedApp} onBack={() => setSelectedApp(null)} />
          ) : nav === 'downloads' ? (
            <StoreDownloadsUpdatesView />
          ) : nav === 'library' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    My Windows Library
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Installed Windows apps managed through your isolated Wine containers.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={scanning}
                  onClick={async () => {
                    setScanning(true);
                    try {
                      const found = await scanContainerApps();
                      showToast(found > 0 ? `Detected ${found} new app(s)` : 'Library is up to date');
                    } finally {
                      setScanning(false);
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
                  Scan Containers
                </button>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-white/15 dark:bg-slate-900">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={libraryQuery}
                  onChange={(e) => setLibraryQuery(e.target.value)}
                  placeholder="Search installed applications..."
                  className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
                />
              </div>

              {filteredLibrary.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-4 py-12 text-center text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
                  No installed Windows applications found in your library yet. Browse the Store or open the{' '}
                  <button
                    type="button"
                    onClick={() => openApp('winengine', { winEngineTab: 'installer' })}
                    className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    Windows Installer Wizard
                  </button>
                  .
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredLibrary.map((ia) => {
                    const ctr = containers.find((c) => c.id === ia.containerId);
                    const sc = shortcuts.find(
                      (s) =>
                        s.winContainerId === ia.containerId &&
                        s.customTargetPath === ia.executablePath
                    );
                    const catalogMatch = APP_CENTER_CATALOG.find(
                      (c) => c.name.toLowerCase() === ia.name.toLowerCase()
                    );

                    return (
                      <div
                        key={ia.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-slate-950/50"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <AppIcon glyph={ia.iconGlyph} accent={ia.accent} size="md" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900 dark:text-white">
                              {ia.name}
                              {ia.version ? ` v${ia.version}` : ''}
                            </p>
                            <p className="font-mono-tabular truncate text-[0.6875rem] text-slate-500 dark:text-slate-400">
                              {ctr?.name || 'Container'} ({ctr?.status || 'unknown'}) · {ia.executablePath}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              openApp('winengine', { winEngineTab: 'library' });
                              requestExeLaunch(ia.containerId, {
                                id: ia.id,
                                name: `${ia.name}.exe`,
                                path: ia.executablePath,
                                size: ia.sizeBytes,
                                kind: 'exe',
                                headerValid: true,
                                addedAt: ia.installedAt,
                              });
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded-md bg-sky-600 px-2.5 text-[0.6875rem] font-medium text-white hover:bg-sky-500"
                          >
                            <Play className="h-3 w-3" />
                            Launch
                          </button>

                          {catalogMatch && (
                            <button
                              type="button"
                              onClick={() => setSelectedApp(catalogMatch)}
                              className="h-7 rounded-md border border-slate-200 px-2 text-[0.6875rem] font-medium hover:bg-slate-900/5 dark:border-white/12 dark:hover:bg-white/10"
                            >
                              Details
                            </button>
                          )}

                          {sc ? (
                            <button
                              type="button"
                              onClick={() => removeShortcut(sc.id)}
                              className="h-7 rounded-md border border-slate-200 px-2 text-[0.6875rem] font-medium hover:bg-slate-900/5 dark:border-white/12 dark:hover:bg-white/10"
                            >
                              Remove Shortcut
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                addShortcut('winengine', ia.name, {
                                  icon: ia.iconGlyph,
                                  accent: ia.accent,
                                  customTargetPath: ia.executablePath,
                                  winContainerId: ia.containerId,
                                  winAppName: ia.name,
                                })
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[0.6875rem] font-medium hover:bg-slate-900/5 dark:border-white/12 dark:hover:bg-white/10"
                            >
                              <FolderPlus className="h-3 w-3" />
                              Shortcut
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setConfirmUninstallId(ia.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-md text-red-600 hover:bg-red-500/10 dark:text-red-400"
                            title="Uninstall"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : isSearching || nav === 'categories' ? (
            <div className="space-y-4">
              {nav === 'categories' && (
                <div className="flex flex-wrap gap-1.5">
                  {(['All', ...STORE_CATEGORIES] as Array<'All' | StoreCategory>).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat);
                        setVisibleCount(PAGE_BATCH);
                      }}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        selectedCategory === cat
                          ? 'bg-sky-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-950/50 dark:text-slate-200 dark:hover:bg-white/10'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {filteredCatalog.length} app{filteredCatalog.length === 1 ? '' : 's'} found
                  {nav === 'categories' && selectedCategory !== 'All' ? ` in ${selectedCategory}` : ''}
                </span>
                {isSearching && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    Reset filters
                  </button>
                )}
              </div>

              {filteredCatalog.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-4 py-12 text-center text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
                  No applications match your current search or filters.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {filteredCatalog.slice(0, visibleCount).map((app) => (
                      <AppCard key={app.id} app={app} onSelect={handleSelectApp} />
                    ))}
                  </div>
                  {visibleCount < filteredCatalog.length && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((c) => c + PAGE_BATCH)}
                        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium hover:bg-slate-50 dark:border-white/15 dark:bg-slate-950/60 dark:hover:bg-white/10"
                      >
                        Load more ({filteredCatalog.length - visibleCount} remaining)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            /* Home View */
            <div className="space-y-6">
              {/* Featured Hero Banner */}
              <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-xl">
                <img
                  src={BANNER_SRC}
                  alt="NEXORA Store"
                  className="h-56 w-full object-cover object-right opacity-90 sm:h-64"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/75 to-transparent" />
                <div className="absolute inset-0 flex flex-col justify-center p-6 sm:max-w-lg sm:p-8">
                  <p className="text-[0.6875rem] font-medium uppercase tracking-wider text-sky-300">
                    NEXORA Store
                  </p>
                  <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    Windows apps, verified at the source.
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    Browse official open-source Windows packages, inspect honest Wine compatibility notes, verify checksums, and stage installs into isolated containers.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectApp(featuredApp)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 text-xs font-semibold text-white hover:bg-sky-500"
                    >
                      View {featuredApp.name}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setNav('categories')}
                      className="inline-flex h-8 items-center rounded-lg border border-white/20 bg-white/10 px-3.5 text-xs font-medium text-white backdrop-blur-sm hover:bg-white/18"
                    >
                      Explore Categories
                    </button>
                  </div>
                </div>
              </div>

              {/* Categories Strip */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Categories
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('All');
                      setNav('categories');
                    }}
                    className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    See all
                  </button>
                </div>
                <div className="artdesk-scroll flex gap-2 overflow-x-auto pb-1">
                  {STORE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat);
                        setNav('categories');
                      }}
                      className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-sky-500/40 hover:text-sky-600 dark:border-white/10 dark:bg-slate-950/55 dark:text-slate-200 dark:hover:text-sky-400 whitespace-nowrap"
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </section>

              {/* Recommended for Low-RAM Devices */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Recommended
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {recommendedApps.map((app) => (
                    <AppCard key={app.id} app={app} onSelect={handleSelectApp} />
                  ))}
                </div>
              </section>

              {/* Popular */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Popular
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {popularApps.slice(0, 6).map((app) => (
                    <AppCard key={app.id} app={app} onSelect={handleSelectApp} />
                  ))}
                </div>
              </section>

              {/* Latest */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Latest Additions
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {latestApps.slice(0, 4).map((app) => (
                    <AppCard key={app.id} app={app} onSelect={handleSelectApp} />
                  ))}
                </div>
              </section>

              {/* Installed Snapshot */}
              {installedApps.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Installed on This Device
                    </h3>
                    <button
                      type="button"
                      onClick={() => setNav('library')}
                      className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Open Library
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-white/8 dark:border-white/10 dark:bg-slate-950/50">
                    {installedApps.slice(0, 4).map((ia) => (
                      <div key={ia.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                        <div className="flex items-center gap-2.5">
                          <AppIcon glyph={ia.iconGlyph} accent={ia.accent} size="sm" />
                          <span className="font-medium text-slate-900 dark:text-white">{ia.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setNav('library')}
                          className="text-[0.6875rem] font-medium text-sky-600 hover:underline dark:text-sky-400"
                        >
                          Manage
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Library Uninstall Confirmation */}
      {confirmUninstallApp && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/12 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Uninstall {confirmUninstallApp.name}?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              This removes only this application entry from your library without deleting other apps or user documents.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmUninstallId(null)}
                className="rounded-lg px-3 py-1.5 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await removeInstalledApp(confirmUninstallApp.id);
                  setConfirmUninstallId(null);
                  showToast(res.message);
                }}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-500"
              >
                Uninstall
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const NexoraStoreApp = AppCenterApp;
