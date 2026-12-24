import React, { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  Globe,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { ICON_ACCENT_OPTIONS, ICON_GLYPH_OPTIONS } from '../../data/defaults';
import {
  OFFICIAL_WEB_APPS,
  WEB_APP_CATEGORIES,
  type WebAppCategory,
  type WebAppEntry,
} from '../../data/webApps';
import { isNativeAndroid, openExternalUrl, supportsNativeFloatingWebView } from '../../lib/androidBridge';
import {
  loadCustomWebApps,
  sanitizeWebUrl,
  saveCustomWebApps,
  subscribeCustomWebApps,
} from '../../lib/webEngine';
import type { IconGlyph } from '../../types/artdesk';
import { AppIcon } from '../AppIcon';

export const WebAppsApp: React.FC = () => {
  const { openApp, addShortcut, togglePinTaskbar, pinnedTaskbarIds, showToast } = useLauncher();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | WebAppCategory>('All');
  const [customApps, setCustomApps] = useState<WebAppEntry[]>(() => loadCustomWebApps());

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [urlDraft, setUrlDraft] = useState('');
  const [catDraft, setCatDraft] = useState<WebAppCategory>('Productivity');
  const [iconDraft, setIconDraft] = useState<IconGlyph>('globe');
  const [accentDraft, setAccentDraft] = useState<string>('from-sky-400 to-blue-600');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => subscribeCustomWebApps(setCustomApps), []);

  const native = isNativeAndroid();
  const hasNativeWebView = supportsNativeFloatingWebView();

  const allWebApps = useMemo(
    () => [...OFFICIAL_WEB_APPS, ...customApps],
    [customApps]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allWebApps.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [allWebApps, search, category]);

  const openInFloatingBrowser = (app: WebAppEntry) => {
    openApp('browser', { url: app.url, title: app.name });
  };

  const openInExternalBrowser = (app: WebAppEntry) => {
    if (openExternalUrl(app.url)) {
      showToast(native ? `Membuka ${app.name} di Chrome / Browser Android` : `Membuka ${app.name} di tab baru`);
    } else {
      showToast(`Gagal membuka ${app.url}`);
    }
  };

  const pinToDesktop = (app: WebAppEntry) => {
    addShortcut('browser', app.name, {
      icon: app.icon,
      accent: app.accent,
      customTargetPath: app.url,
    });
    showToast(`${app.name} ditambahkan ke Desktop`);
  };

  const startCreate = () => {
    setEditingId(null);
    setNameDraft('');
    setUrlDraft('');
    setCatDraft('Productivity');
    setIconDraft('globe');
    setAccentDraft('from-sky-400 to-blue-600');
    setFormError(null);
    setFormOpen(true);
  };

  const startEdit = (app: WebAppEntry) => {
    setEditingId(app.id);
    setNameDraft(app.name);
    setUrlDraft(app.url);
    setCatDraft(app.category);
    setIconDraft(app.icon);
    setAccentDraft(app.accent);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const name = nameDraft.trim();
    const url = sanitizeWebUrl(urlDraft);
    if (!name) {
      setFormError('Nama Web App wajib diisi.');
      return;
    }
    if (!url) {
      setFormError('Masukkan URL HTTP/HTTPS yang valid (contoh: https://notion.so).');
      return;
    }
    if (editingId) {
      const next = customApps.map((c) =>
        c.id === editingId
          ? {
              ...c,
              name,
              url,
              category: catDraft,
              icon: iconDraft,
              accent: accentDraft,
              description: `Web App kustom: ${url}`,
              shortTag: name.slice(0, 2).toUpperCase(),
            }
          : c
      );
      setCustomApps(next);
      saveCustomWebApps(next);
      showToast(`${name} diperbarui`);
    } else {
      const created: WebAppEntry = {
        id: `wa-custom-${Date.now()}`,
        name,
        url,
        category: catDraft,
        icon: iconDraft,
        accent: accentDraft,
        description: `Web App kustom: ${url}`,
        shortTag: name.slice(0, 2).toUpperCase(),
        isCustom: true,
      };
      const next = [...customApps, created];
      setCustomApps(next);
      saveCustomWebApps(next);
      showToast(`${created.name} ditambahkan ke Web Apps`);
    }
    setFormOpen(false);
    setEditingId(null);
  };

  const removeCustom = (id: string) => {
    const next = customApps.filter((c) => c.id !== id);
    setCustomApps(next);
    saveCustomWebApps(next);
    showToast('Web App kustom dihapus');
  };

  return (
    <div className="flex h-full w-full flex-col bg-transparent text-slate-900 dark:text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/25 bg-white/25 px-4 py-3 dark:border-white/12 dark:bg-[#081529]/35">
        <div className="flex items-center gap-2.5">
          <div className="hd-glass-icon flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#1677ff] to-[#38bdf8] text-white">
            <Globe className="h-4.5 w-4.5" />
          </div>
          <div>
            <h1 className="text-sm font-semibold">Universal Web App Manager</h1>
            <p className="text-[0.6875rem] text-slate-600 dark:text-slate-300">
              {hasNativeWebView
                ? 'Semua situs dibuka di Floating Window menggunakan Android Native WebView.'
                : 'Tambah, kelola, dan buka website apa pun dalam Floating Window NEXORA.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openApp('browser', { url: '' }, { forceNew: true })}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/35 bg-white/40 px-3 text-xs font-medium hover:bg-white/60 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/18"
          >
            <Globe className="h-3.5 w-3.5" />
            Browser Baru
          </button>
          <button
            type="button"
            onClick={() => togglePinTaskbar('webapps')}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/35 bg-white/40 px-3 text-xs font-medium hover:bg-white/60 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/18"
          >
            <Pin className="h-3.5 w-3.5" />
            {pinnedTaskbarIds.includes('webapps') ? 'Unpin Taskbar' : 'Pin Taskbar'}
          </button>
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#1677ff] px-3 text-xs font-medium text-white shadow-[0_4px_12px_rgba(22,119,255,0.28)] hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Website
          </button>
        </div>
      </div>

      {/* Add / Edit Custom Web App Form */}
      {formOpen && (
        <form
          onSubmit={handleSave}
          className="space-y-2.5 border-b border-white/20 bg-white/35 px-4 py-3 text-xs backdrop-blur-md dark:border-white/10 dark:bg-[#081529]/55"
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Nama (mis. Toko Saya / Notion)"
              className="min-w-[9rem] flex-1 rounded-xl border border-white/40 bg-white/70 px-3 py-1.5 outline-none focus:border-[#1677ff] dark:border-white/15 dark:bg-white/10"
            />
            <input
              type="text"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="URL (mis. https://example.com)"
              className="min-w-[12rem] flex-[1.5] rounded-xl border border-white/40 bg-white/70 px-3 py-1.5 outline-none focus:border-[#1677ff] dark:border-white/15 dark:bg-white/10"
            />
            <select
              value={catDraft}
              onChange={(e) => setCatDraft(e.target.value as WebAppCategory)}
              className="rounded-xl border border-white/40 bg-white/70 px-2.5 py-1.5 outline-none dark:border-white/15 dark:bg-slate-900"
            >
              {WEB_APP_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-xl bg-[#1677ff] px-3.5 py-1.5 font-medium text-white hover:bg-sky-500"
            >
              {editingId ? 'Simpan Perubahan' : 'Simpan'}
            </button>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className="rounded-xl p-1.5 hover:bg-black/10 dark:hover:bg-white/10"
              aria-label="Tutup form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[0.6875rem] font-medium text-slate-600 dark:text-slate-300">
                Ikon:
              </span>
              <select
                aria-label="Pilih ikon"
                value={iconDraft}
                onChange={(e) => setIconDraft(e.target.value as IconGlyph)}
                className="rounded-lg border border-white/40 bg-white/70 px-2 py-1 text-[0.6875rem] outline-none dark:border-white/15 dark:bg-slate-900"
              >
                {ICON_GLYPH_OPTIONS.map((opt) => (
                  <option key={opt.glyph} value={opt.glyph}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[0.6875rem] font-medium text-slate-600 dark:text-slate-300">
                Warna:
              </span>
              {ICON_ACCENT_OPTIONS.map((acc) => (
                <button
                  key={acc.value}
                  type="button"
                  title={acc.label}
                  onClick={() => setAccentDraft(acc.value)}
                  className={`h-5 w-5 rounded-full ${acc.swatch} ${
                    accentDraft === acc.value ? 'ring-2 ring-[#1677ff] ring-offset-1' : 'opacity-70 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          {formError && <p className="text-[0.6875rem] text-rose-600 dark:text-rose-400">{formError}</p>}
        </form>
      )}

      {/* Search & Categories */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/20 bg-white/15 px-4 py-2.5 dark:border-white/10 dark:bg-[#081529]/20">
        <div className="flex min-w-[10rem] flex-1 items-center gap-2 rounded-full border border-white/40 bg-white/55 px-3 py-1.5 dark:border-white/15 dark:bg-white/10">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari Web App (YouTube, Gmail, GitHub, ChatGPT, atau situs sendiri...)"
            className="w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-slate-500 dark:placeholder:text-slate-400"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {WEB_APP_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-lg px-2.5 py-1 text-[0.6875rem] font-medium transition-colors whitespace-nowrap ${
                category === cat
                  ? 'border border-sky-400/50 bg-[#1677ff]/15 text-[#1677ff] dark:text-sky-200'
                  : 'border border-transparent text-slate-600 hover:bg-white/30 dark:text-slate-300 dark:hover:bg-white/10'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Grid of Web Apps */}
      <div className="artdesk-scroll flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((app) => (
            <div
              key={app.id}
              className="hd-settings-card flex flex-col justify-between gap-3 p-3.5 transition-all hover:border-sky-400/50"
            >
              <div className="flex items-start gap-3">
                <AppIcon glyph={app.icon} accent={app.accent} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <h3 className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                      {app.name}
                    </h3>
                    {app.isCustom && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Edit ${app.name}`}
                          onClick={() => startEdit(app)}
                          className="rounded p-1 text-slate-500 hover:bg-sky-500/12 hover:text-[#1677ff]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus ${app.name}`}
                          onClick={() => removeCustom(app.id)}
                          className="rounded p-1 text-rose-500 hover:bg-rose-500/12"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="truncate font-mono-tabular text-[0.625rem] text-[#1677ff] dark:text-sky-300/90">
                    {app.url}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[0.6875rem] leading-snug text-slate-600 dark:text-slate-300">
                    {app.description}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/20 pt-2.5 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => openInFloatingBrowser(app)}
                  className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg bg-[#1677ff] px-2.5 text-[0.6875rem] font-medium text-white hover:bg-sky-500 whitespace-nowrap"
                >
                  <Globe className="h-3 w-3" />
                  Floating Window
                </button>
                <button
                  type="button"
                  onClick={() => openInExternalBrowser(app)}
                  title="Buka di Chrome / Browser Eksternal"
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/35 bg-white/35 px-2.5 text-[0.6875rem] font-medium hover:bg-white/55 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/18 whitespace-nowrap"
                >
                  <ExternalLink className="h-3 w-3" />
                  Chrome
                </button>
                <button
                  type="button"
                  onClick={() => pinToDesktop(app)}
                  title="Buat Shortcut Desktop"
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/35 bg-white/35 px-2 text-[0.6875rem] font-medium hover:bg-white/55 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/18"
                >
                  <Pin className="h-3 w-3" />
                  Desktop
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
