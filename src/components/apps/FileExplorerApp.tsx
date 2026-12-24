import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Box,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  File,
  FileText,
  Film,
  Folder,
  FolderPlus,
  Grid,
  HardDrive,
  Image as ImageIcon,
  Info,
  List,
  Music,
  Package,
  RefreshCw,
  Scissors,
  Search,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { useDownloadInstaller } from '../../context/DownloadInstallerContext';
import { useLauncher } from '../../context/LauncherContext';
import { useWinEngine } from '../../context/WinEngineContext';
import {
  createAndroidFolder,
  deleteAndroidFile,
  formatBytes,
  getAndroidStorageInfo,
  listAndroidDirectory,
  openAndroidFile,
  renameAndroidFile,
  requestAndroidStoragePermission,
  searchAndroidFiles,
  shareAndroidFile,
  subscribeAndroidStoragePermission,
  supportsNativeAndroidStorage,
  type AndroidFileEntry,
  type AndroidStorageInfo,
} from '../../lib/androidBridge';
import { validateWindowsBinary } from '../../lib/winEngineProbe';
import type { FileItem, FileType } from '../../types/artdesk';

type SidebarKey =
  | 'recent'
  | 'internal'
  | 'downloads'
  | 'documents'
  | 'pictures'
  | 'videos'
  | 'music'
  | 'installers'
  | 'win-apps'
  | 'container-files'
  | 'temp';

const SIDEBAR_ITEMS: Array<{ key: SidebarKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'recent', label: 'Recent Files', icon: Clock },
  { key: 'internal', label: 'Internal Storage', icon: HardDrive },
  { key: 'downloads', label: 'Download', icon: Download },
  { key: 'documents', label: 'Documents', icon: FileText },
  { key: 'pictures', label: 'Pictures', icon: ImageIcon },
  { key: 'videos', label: 'Videos', icon: Film },
  { key: 'music', label: 'Music', icon: Music },
  { key: 'installers', label: 'Installers', icon: Wrench },
  { key: 'win-apps', label: 'Windows Applications', icon: Cpu },
  { key: 'container-files', label: 'Container Files', icon: Box },
  { key: 'temp', label: 'Temporary Files', icon: Package },
];

const VIRTUAL_SPECIAL_KEYS = new Set<string>(['installers', 'win-apps', 'container-files']);

interface StorageQuotaState {
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  source: 'android' | 'browser' | 'unavailable';
}

const QUICK_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  internal: HardDrive,
  downloads: Download,
  dcim: ImageIcon,
  pictures: ImageIcon,
  documents: FileText,
  movies: Film,
  music: Music,
  android: Smartphone,
};

function getFileGlyph(type: FileType | AndroidFileEntry['fileType']) {
  switch (type) {
    case 'folder':
      return <Folder className="h-5 w-5 text-amber-500" />;
    case 'image':
      return <ImageIcon className="h-5 w-5 text-sky-500" />;
    case 'video':
      return <Film className="h-5 w-5 text-indigo-500" />;
    case 'audio':
      return <Music className="h-5 w-5 text-rose-500" />;
    case 'document':
      return <FileText className="h-5 w-5 text-emerald-500" />;
    case 'apk':
      return <Package className="h-5 w-5 text-teal-500" />;
    case 'archive':
      return <Archive className="h-5 w-5 text-violet-500" />;
    default:
      return <File className="h-5 w-5 text-slate-400" />;
  }
}

export const FileExplorerApp: React.FC<{ initialFolder?: string }> = ({ initialFolder }) => {
  const { files, setFiles, openApp, openContextMenu, showToast } = useLauncher();
  const { activeContainer, activeContainerId, addVirtualFileToContainer, addLog } = useWinEngine();
  const { downloads, installedApps } = useDownloadInstaller();

  const nativeStorageAvailable = useMemo(() => supportsNativeAndroidStorage(), []);
  const [androidMode, setAndroidMode] = useState<boolean>(
    () => nativeStorageAvailable && !VIRTUAL_SPECIAL_KEYS.has(initialFolder || '')
  );
  const [storageInfo, setStorageInfo] = useState<AndroidStorageInfo | null>(null);
  const [quota, setQuota] = useState<StorageQuotaState>({
    totalBytes: 0,
    usedBytes: 0,
    freeBytes: 0,
    source: 'unavailable',
  });
  const [androidPath, setAndroidPath] = useState<string>('');
  const [androidHistory, setAndroidHistory] = useState<string[]>([]);
  const [androidEntries, setAndroidEntries] = useState<AndroidFileEntry[]>([]);
  const [androidError, setAndroidError] = useState<string | null>(null);
  const [androidTruncated, setAndroidTruncated] = useState(false);
  const [androidTotalCount, setAndroidTotalCount] = useState<number>(0);
  const [showHidden, setShowHidden] = useState(false);
  const [selectedAndroidPath, setSelectedAndroidPath] = useState<string | null>(null);
  const [deleteConfirmEntry, setDeleteConfirmEntry] = useState<AndroidFileEntry | null>(null);
  const [renameAndroidEntry, setRenameAndroidEntry] = useState<AndroidFileEntry | null>(null);
  const [propertiesAndroidEntry, setPropertiesAndroidEntry] = useState<AndroidFileEntry | null>(null);

  const [currentFolder, setCurrentFolder] = useState<string>(initialFolder || 'internal');
  const [history, setHistory] = useState<string[]>([initialFolder || 'internal']);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'date' | 'size' | 'type'>('name');
  const [filterType, setFilterType] = useState<'all' | FileType>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [clipboard, setClipboard] = useState<{ mode: 'copy' | 'cut'; item: FileItem } | null>(null);
  const [propertiesItem, setPropertiesItem] = useState<FileItem | null>(null);
  const [renameItem, setRenameItem] = useState<FileItem | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('New Folder');
  const uploadRef = useRef<HTMLInputElement>(null);

  const refreshStorageQuota = useCallback(() => {
    if (nativeStorageAvailable) {
      const info = getAndroidStorageInfo();
      setStorageInfo(info);
      if (info && info.available) {
        setQuota({
          totalBytes: info.totalBytes,
          usedBytes: info.usedBytes,
          freeBytes: info.freeBytes,
          source: 'android',
        });
      }
      return info;
    }

    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      void navigator.storage
        .estimate()
        .then((est) => {
          const total = est.quota || 0;
          const used = est.usage || 0;
          if (total > 0) {
            setQuota({
              totalBytes: total,
              usedBytes: used,
              freeBytes: Math.max(0, total - used),
              source: 'browser',
            });
          }
        })
        .catch(() => {});
    }
    return null;
  }, [nativeStorageAvailable]);

  const loadAndroidDir = useCallback(
    (targetPath: string, pushHistory = false) => {
      const res = listAndroidDirectory(targetPath, showHidden);
      if (!res.ok) {
        setAndroidEntries([]);
        setAndroidError(res.error || 'Gagal membuka folder');
        setAndroidTruncated(false);
        setAndroidTotalCount(0);
        return;
      }
      const nextPath = res.path || targetPath;
      setAndroidError(null);
      setAndroidEntries(res.items);
      setAndroidPath(nextPath);
      setAndroidTruncated(Boolean(res.truncated));
      setAndroidTotalCount(res.totalCount ?? res.items.length);
      setSelectedAndroidPath(null);
      if (pushHistory) {
        setAndroidHistory((prev) => (prev[prev.length - 1] === nextPath ? prev : [...prev, nextPath]));
      }
    },
    [showHidden]
  );

  // Initial quota + Android root load
  useEffect(() => {
    const info = refreshStorageQuota();
    if (nativeStorageAvailable && info?.available) {
      const initialPath = info.rootPath;
      setAndroidPath(initialPath);
      setAndroidHistory([initialPath]);
      if (info.hasPermission) {
        const res = listAndroidDirectory(initialPath, showHidden);
        if (res.ok) {
          setAndroidEntries(res.items);
          setAndroidTruncated(Boolean(res.truncated));
          setAndroidTotalCount(res.totalCount ?? res.items.length);
          setAndroidError(null);
        } else {
          setAndroidError(res.error || null);
        }
      } else {
        setAndroidError('PERMISSION_REQUIRED');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativeStorageAvailable]);

  // Listen for permission granted callback from MainActivity.onResume / onRequestPermissionsResult
  useEffect(() => {
    if (!nativeStorageAvailable) return;
    return subscribeAndroidStoragePermission((granted) => {
      const info = refreshStorageQuota();
      if (granted && info?.available) {
        const target = androidPath || info.rootPath;
        loadAndroidDir(target, androidHistory.length === 0);
      }
    });
  }, [nativeStorageAvailable, androidPath, androidHistory.length, refreshStorageQuota, loadAndroidDir]);

  // Reload Android directory when hidden toggle changes or search clears
  useEffect(() => {
    if (!androidMode || !nativeStorageAvailable || !storageInfo?.hasPermission) return;
    const q = search.trim();
    if (q) {
      const timer = window.setTimeout(() => {
        const res = searchAndroidFiles(q, showHidden);
        if (res.ok) {
          setAndroidEntries(res.items);
          setAndroidTotalCount(res.items.length);
          setAndroidTruncated(false);
          setAndroidError(null);
        } else {
          setAndroidError(res.error || 'Pencarian gagal');
        }
      }, 220);
      return () => window.clearTimeout(timer);
    }
    if (androidPath) {
      loadAndroidDir(androidPath, false);
    }
  }, [androidMode, nativeStorageAvailable, storageInfo?.hasPermission, search, showHidden, androidPath, loadAndroidDir]);

  const navigateVirtual = (folderId: string) => {
    setAndroidMode(false);
    setCurrentFolder(folderId);
    setSelectedId(null);
    setHistory((prev) => [...prev, folderId]);
  };

  const navigateAndroid = (targetPath: string) => {
    setAndroidMode(true);
    setSearch('');
    loadAndroidDir(targetPath, true);
  };

  const goBack = () => {
    if (androidMode) {
      if (androidHistory.length <= 1) return;
      const next = androidHistory.slice(0, -1);
      setAndroidHistory(next);
      loadAndroidDir(next[next.length - 1], false);
      return;
    }
    if (history.length <= 1) return;
    const next = history.slice(0, -1);
    setHistory(next);
    setCurrentFolder(next[next.length - 1]);
    setSelectedId(null);
  };

  const androidBreadcrumbs = useMemo(() => {
    const root = storageInfo?.rootPath || '/storage/emulated/0';
    if (!androidPath || androidPath === root) {
      return [{ label: 'Internal Storage', path: root }];
    }
    const rel = androidPath.startsWith(root) ? androidPath.slice(root.length) : androidPath;
    const parts = rel.split('/').filter(Boolean);
    const chain = [{ label: 'Internal Storage', path: root }];
    let acc = root;
    for (const part of parts) {
      acc = `${acc}/${part}`;
      chain.push({ label: part, path: acc });
    }
    return chain;
  }, [androidPath, storageInfo?.rootPath]);

  const virtualBreadcrumbs = useMemo(() => {
    const chain: Array<{ id: string; name: string }> = [];
    let cursor = currentFolder;
    let guard = 0;
    while (cursor && guard < 10) {
      guard += 1;
      const sidebar = SIDEBAR_ITEMS.find((s) => s.key === cursor);
      if (sidebar) {
        chain.unshift({ id: sidebar.key, name: sidebar.label });
        break;
      }
      const folder = files.find((f) => f.id === cursor);
      if (!folder) break;
      chain.unshift({ id: folder.id, name: folder.name });
      cursor = folder.parentId;
    }
    return chain;
  }, [currentFolder, files]);

  const filteredAndroidEntries = useMemo(() => {
    let list = [...androidEntries];
    if (filterType !== 'all') {
      list = list.filter((e) => e.fileType === filterType);
    }
    list.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      if (sortBy === 'date') return b.lastModified - a.lastModified;
      if (sortBy === 'size') return b.size - a.size;
      if (sortBy === 'type') return a.fileType.localeCompare(b.fileType);
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [androidEntries, filterType, sortBy]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = files.filter((f) => !f.trashed);

    if (q) {
      list = list.filter((f) => f.name.toLowerCase().includes(q));
    } else if (currentFolder === 'recent') {
      list = list.filter((f) => f.type !== 'folder').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 18);
    } else if (currentFolder === 'installers') {
      const fromDl: FileItem[] = downloads
        .filter((d) => d.kind === 'exe' || d.kind === 'msi')
        .map((d) => ({
          id: `dl-view-${d.id}`,
          name: d.fileName,
          parentId: 'installers',
          type: 'other',
          size: d.downloadedBytes || d.totalBytes || 0,
          updatedAt: d.completedAt || d.createdAt,
        }));
      const fromFiles = list.filter((f) => {
        const lower = f.name.toLowerCase();
        return lower.endsWith('.exe') || lower.endsWith('.msi') || f.parentId === 'installers';
      });
      list = [...fromDl, ...fromFiles];
    } else if (currentFolder === 'win-apps') {
      list = installedApps.map((a) => ({
        id: `wa-view-${a.id}`,
        name: `${a.name} (${a.executablePath})`,
        parentId: 'win-apps',
        type: 'other',
        size: a.sizeBytes,
        updatedAt: a.installedAt,
      }));
    } else if (currentFolder === 'container-files') {
      list = (activeContainer?.virtualFiles || []).map((vf) => ({
        id: `cf-view-${vf.id}`,
        name: `${vf.name} (${vf.path})`,
        parentId: 'container-files',
        type: 'other',
        size: vf.size,
        updatedAt: vf.addedAt,
      }));
    } else {
      list = list.filter((f) => f.parentId === currentFolder);
    }

    if (filterType !== 'all') {
      list = list.filter((f) => f.type === filterType);
    }

    return [...list].sort((a, b) => {
      if (a.type === 'folder' && b.type !== 'folder') return -1;
      if (a.type !== 'folder' && b.type === 'folder') return 1;
      if (sortBy === 'date') return b.updatedAt - a.updatedAt;
      if (sortBy === 'size') return b.size - a.size;
      if (sortBy === 'type') return a.type.localeCompare(b.type);
      return a.name.localeCompare(b.name);
    });
  }, [files, currentFolder, search, filterType, sortBy, downloads, installedApps, activeContainer]);

  const selectedItem = visibleItems.find((f) => f.id === selectedId) || null;
  const selectedAndroid = filteredAndroidEntries.find((e) => e.path === selectedAndroidPath) || null;

  const usagePercent =
    quota.totalBytes > 0
      ? Math.min(100, Math.max(0, Math.round((quota.usedBytes / quota.totalBytes) * 100)))
      : 0;
  const barColor =
    usagePercent >= 90 ? 'bg-rose-500' : usagePercent >= 78 ? 'bg-amber-500' : 'bg-[#1677ff]';

  const createFolder = () => {
    const name = newFolderName.trim() || 'New Folder';
    if (androidMode) {
      const ok = createAndroidFolder(androidPath, name);
      setNewFolderOpen(false);
      setNewFolderName('New Folder');
      if (ok) {
        loadAndroidDir(androidPath, false);
        refreshStorageQuota();
        showToast(`Folder "${name}" dibuat`);
      } else {
        showToast(`Gagal membuat folder "${name}"`);
      }
      return;
    }
    const targetParent = currentFolder === 'recent' ? 'internal' : currentFolder;
    const folder: FileItem = {
      id: `folder-${Date.now()}`,
      name,
      parentId: targetParent,
      type: 'folder',
      size: 0,
      updatedAt: Date.now(),
    };
    setFiles((prev) => [folder, ...prev]);
    setNewFolderOpen(false);
    setNewFolderName('New Folder');
    showToast(`Created folder "${name}"`);
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const targetParent = currentFolder === 'recent' ? 'downloads' : currentFolder;

    Array.from(fileList).forEach((file) => {
      const lowerName = file.name.toLowerCase();
      const isWinBinary = lowerName.endsWith('.exe') || lowerName.endsWith('.msi');
      const type: FileType = file.type.startsWith('image/')
        ? 'image'
        : file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('audio/')
        ? 'audio'
        : lowerName.endsWith('.apk')
        ? 'apk'
        : lowerName.endsWith('.zip')
        ? 'archive'
        : isWinBinary
        ? 'other'
        : 'document';

      const baseItem: FileItem = {
        id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        parentId: targetParent,
        type,
        size: file.size,
        updatedAt: Date.now(),
      };

      if (isWinBinary) {
        setFiles((prev) => [baseItem, ...prev]);
        void validateWindowsBinary(file).then((check) => {
          if (activeContainerId) {
            addVirtualFileToContainer(activeContainerId, {
              id: `vf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              path: `C:\\Downloads\\${file.name}`,
              size: file.size,
              kind: check.kind === 'exe' ? 'exe' : 'msi',
              headerValid: check.headerValid,
              headerNote: check.headerNote,
              addedAt: Date.now(),
            });
            addLog(check.headerValid ? 'info' : 'warn', 'Explorer', `Imported ${file.name}: ${check.headerNote}`);
          }
        });
      } else if (type === 'image' && file.size < 2_500_000) {
        const reader = new FileReader();
        reader.onload = () => {
          setFiles((prev) => [{ ...baseItem, mediaUrl: String(reader.result) }, ...prev]);
        };
        reader.readAsDataURL(file);
      } else if (type === 'video' || type === 'audio' || type === 'image') {
        const url = URL.createObjectURL(file);
        setFiles((prev) => [{ ...baseItem, mediaUrl: url }, ...prev]);
      } else if (file.size < 150_000) {
        const reader = new FileReader();
        reader.onload = () => {
          setFiles((prev) => [{ ...baseItem, content: String(reader.result) }, ...prev]);
        };
        reader.readAsText(file);
      } else {
        setFiles((prev) => [baseItem, ...prev]);
      }
    });
    showToast(`Imported ${fileList.length} file${fileList.length > 1 ? 's' : ''}`);
    e.target.value = '';
  };

  const isWinBinItem = (item: FileItem) => {
    const lower = item.name.toLowerCase();
    return lower.endsWith('.exe') || lower.endsWith('.msi');
  };

  const copyItemToContainer = (item: FileItem, openRunner: boolean) => {
    if (!activeContainerId) {
      showToast('No active Windows container available');
      return;
    }
    const lower = item.name.toLowerCase();
    const kind = lower.endsWith('.exe') ? 'exe' : lower.endsWith('.msi') ? 'msi' : 'file';
    addVirtualFileToContainer(activeContainerId, {
      id: `vf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: item.name,
      path: `C:\\Downloads\\${item.name}`,
      size: item.size,
      kind,
      headerValid: kind === 'file' ? true : undefined,
      headerNote: kind === 'file' ? 'Copied from File Explorer' : 'Copied from File Explorer — import in App Runner to verify PE/OLE header bytes',
      addedAt: Date.now(),
    });
    showToast(`Staged "${item.name}" in ${activeContainer?.name || 'container'} (C:\\Downloads)`);
    if (openRunner) {
      openApp('winengine', { winEngineTab: kind === 'file' ? 'environment' : 'installer' });
    }
  };

  const shareFileItem = async (item: FileItem) => {
    const summary = `${item.name} (${formatBytes(item.size)})`;
    try {
      if (navigator.share) {
        await navigator.share({ title: item.name, text: summary });
        return;
      }
      await navigator.clipboard?.writeText(summary);
      showToast(`Copied file info for "${item.name}"`);
    } catch {
      // User cancelled share sheet
    }
  };

  const deleteItem = (item: FileItem) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === item.id ? { ...f, trashed: true, originalParentId: f.parentId } : f
      )
    );
    setSelectedId(null);
    showToast(`Moved "${item.name}" to Recycle Bin`);
  };

  const pasteItem = () => {
    if (!clipboard) return;
    const targetParent = currentFolder === 'recent' ? 'internal' : currentFolder;
    if (clipboard.mode === 'cut') {
      setFiles((prev) =>
        prev.map((f) =>
          f.id === clipboard.item.id ? { ...f, parentId: targetParent, updatedAt: Date.now() } : f
        )
      );
      setClipboard(null);
      showToast(`Moved "${clipboard.item.name}"`);
    } else {
      const copy: FileItem = {
        ...clipboard.item,
        id: `copy-${Date.now()}`,
        name: `${clipboard.item.name} (Copy)`,
        parentId: targetParent,
        updatedAt: Date.now(),
      };
      setFiles((prev) => [copy, ...prev]);
      showToast(`Copied "${clipboard.item.name}"`);
    }
  };

  const openFileItem = (item: FileItem) => {
    if (item.id.startsWith('dl-view-')) {
      openApp('winengine', { winEngineTab: 'installer' });
      return;
    }
    if (item.id.startsWith('wa-view-')) {
      openApp('winengine', { winEngineTab: 'library' });
      return;
    }
    if (item.id.startsWith('cf-view-')) {
      openApp('winengine', { winEngineTab: 'environment' });
      return;
    }
    if (item.type === 'folder') {
      navigateVirtual(item.id);
    } else {
      openApp('viewer', { fileId: item.id });
    }
  };

  const handleOpenAndroidEntry = (entry: AndroidFileEntry) => {
    if (entry.isDirectory) {
      navigateAndroid(entry.path);
      return;
    }
    const ok = openAndroidFile(entry.path);
    if (!ok) {
      showToast(`Tidak ada aplikasi untuk membuka "${entry.name}"`);
    }
  };

  const handleShareAndroidEntry = (entry: AndroidFileEntry) => {
    if (entry.isDirectory) return;
    if (!shareAndroidFile(entry.path)) {
      showToast(`Gagal membagikan "${entry.name}"`);
    }
  };

  const openAndroidContextMenu = (x: number, y: number, entry: AndroidFileEntry) => {
    openContextMenu(x, y, [
      { id: 'open', label: entry.isDirectory ? 'Buka folder' : 'Buka file', onSelect: () => handleOpenAndroidEntry(entry) },
      ...(!entry.isDirectory
        ? [{ id: 'share', label: 'Bagikan', onSelect: () => handleShareAndroidEntry(entry) }]
        : []),
      {
        id: 'rename',
        label: 'Ubah nama',
        onSelect: () => {
          setRenameAndroidEntry(entry);
          setRenameDraft(entry.name);
        },
      },
      {
        id: 'props',
        label: 'Info detail',
        dividerBefore: true,
        onSelect: () => setPropertiesAndroidEntry(entry),
      },
      {
        id: 'del',
        label: 'Hapus permanen',
        danger: true,
        onSelect: () => setDeleteConfirmEntry(entry),
      },
    ]);
  };

  const renderStorageCard = (compact = false) => {
    if (quota.source === 'unavailable' || quota.totalBytes <= 0) {
      return null;
    }
    return (
      <div
        className={
          compact
            ? 'flex items-center gap-2 border-b border-white/25 bg-white/30 px-3 py-1.5 text-[0.6875rem] sm:hidden dark:border-white/10 dark:bg-white/5'
            : 'mt-auto rounded-xl border border-white/45 bg-white/45 p-2.5 text-[0.6875rem] dark:border-white/12 dark:bg-white/6'
        }
      >
        <div className={compact ? 'flex min-w-0 flex-1 flex-col gap-1' : 'flex flex-col gap-1.5'}>
          <div className="flex items-center justify-between gap-2 font-medium text-slate-700 dark:text-slate-200">
            <span className="truncate">
              {quota.source === 'android' ? 'Penyimpanan HP' : 'Penyimpanan Browser'}
            </span>
            <span className="font-mono-tabular shrink-0 text-[0.625rem] text-slate-500 dark:text-slate-400">
              {usagePercent}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/12 dark:bg-white/15">
            <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${usagePercent}%` }} />
          </div>
          <div className="font-mono-tabular flex items-center justify-between gap-2 text-[0.625rem] text-slate-600 dark:text-slate-300">
            <span>Sisa {formatBytes(quota.freeBytes)}</span>
            <span>Total {formatBytes(quota.totalBytes)}</span>
          </div>
        </div>
      </div>
    );
  };

  const displayedCount = androidMode ? filteredAndroidEntries.length : visibleItems.length;

  return (
    <div className="flex h-full w-full flex-col bg-white/30 dark:bg-[#080b1c]/20">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/30 px-3 py-2 dark:border-white/12">
        <button
          type="button"
          onClick={goBack}
          disabled={androidMode ? androidHistory.length <= 1 : history.length <= 1}
          aria-label="Back"
          className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-900/6 disabled:opacity-35 dark:hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        {androidMode && (
          <button
            type="button"
            onClick={() => {
              refreshStorageQuota();
              if (androidPath) loadAndroidDir(androidPath, false);
            }}
            title="Muat ulang"
            aria-label="Muat ulang"
            className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-900/6 dark:hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setNewFolderOpen(true)}
          disabled={androidMode && !storageInfo?.hasPermission}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 text-xs font-medium whitespace-nowrap hover:bg-slate-200 disabled:opacity-45 dark:bg-white/8 dark:hover:bg-white/14"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          New folder
        </button>

        {!androidMode && (
          <>
            <button
              type="button"
              onClick={() => uploadRef.current?.click()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 text-xs font-medium whitespace-nowrap hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14"
            >
              <Upload className="h-3.5 w-3.5" />
              Import
            </button>
            <input ref={uploadRef} type="file" multiple className="hidden" onChange={handleUpload} />
          </>
        )}

        {androidMode && (
          <button
            type="button"
            onClick={() => setShowHidden((v) => !v)}
            title={showHidden ? 'Sembunyikan file tersembunyi' : 'Tampilkan file tersembunyi'}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
              showHidden
                ? 'bg-[#1677ff]/15 text-[#1677ff] dark:bg-sky-400/20 dark:text-sky-300'
                : 'bg-slate-100 hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/14'
            }`}
          >
            {showHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Hidden</span>
          </button>
        )}

        {!androidMode && selectedItem && (
          <>
            <button
              type="button"
              title="Copy"
              onClick={() => {
                setClipboard({ mode: 'copy', item: selectedItem });
                showToast(`Copied "${selectedItem.name}"`);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-900/6 dark:hover:bg-white/10"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Cut"
              onClick={() => {
                setClipboard({ mode: 'cut', item: selectedItem });
                showToast(`Cut "${selectedItem.name}"`);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-900/6 dark:hover:bg-white/10"
            >
              <Scissors className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Properties"
              onClick={() => setPropertiesItem(selectedItem)}
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-900/6 dark:hover:bg-white/10"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Delete"
              onClick={() => deleteItem(selectedItem)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-red-600 hover:bg-red-500/10 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}

        {androidMode && selectedAndroid && (
          <>
            {!selectedAndroid.isDirectory && (
              <button
                type="button"
                title="Bagikan"
                onClick={() => handleShareAndroidEntry(selectedAndroid)}
                className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                <Share2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              title="Info detail"
              onClick={() => setPropertiesAndroidEntry(selectedAndroid)}
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-900/6 dark:hover:bg-white/10"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Hapus"
              onClick={() => setDeleteConfirmEntry(selectedAndroid)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-red-600 hover:bg-red-500/10 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}

        {!androidMode && clipboard && (
          <button
            type="button"
            onClick={pasteItem}
            className="inline-flex h-8 shrink-0 items-center rounded-lg bg-sky-600 px-2.5 text-xs font-medium whitespace-nowrap text-white hover:bg-sky-500"
          >
            Paste
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          <select
            aria-label="Filter files"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as 'all' | FileType)}
            className="h-8 rounded-lg border border-slate-200 bg-transparent px-2 text-xs outline-none dark:border-white/12 dark:bg-slate-900"
          >
            <option value="all">All types</option>
            <option value="folder">Folders</option>
            <option value="image">Images</option>
            <option value="video">Videos</option>
            <option value="audio">Audio</option>
            <option value="document">Documents</option>
            <option value="apk">APK</option>
            <option value="archive">Archive</option>
          </select>

          <select
            aria-label="Sort files"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'date' | 'size' | 'type')}
            className="h-8 rounded-lg border border-slate-200 bg-transparent px-2 text-xs outline-none dark:border-white/12 dark:bg-slate-900"
          >
            <option value="name">Sort: Name</option>
            <option value="date">Sort: Date</option>
            <option value="size">Sort: Size</option>
            <option value="type">Sort: Type</option>
          </select>

          <div className="flex items-center rounded-lg border border-slate-200 p-0.5 dark:border-white/12">
            <button
              type="button"
              aria-label="List view"
              onClick={() => setViewMode('list')}
              className={`rounded-md p-1 ${viewMode === 'list' ? 'bg-slate-900/10 dark:bg-white/15' : ''}`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Grid view"
              onClick={() => setViewMode('grid')}
              className={`rounded-md p-1 ${viewMode === 'grid' ? 'bg-slate-900/10 dark:bg-white/15' : ''}`}
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Compact Mobile Storage Bar */}
      {renderStorageCard(true)}

      {/* Breadcrumb + Search Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/25 bg-white/25 px-3 py-1.5 dark:border-white/10 dark:bg-[#080b1c]/25">
        <nav aria-label="Breadcrumb" className="artdesk-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-xs">
          {androidMode
            ? androidBreadcrumbs.map((b, i) => (
                <React.Fragment key={b.path}>
                  {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                  <button
                    type="button"
                    onClick={() => navigateAndroid(b.path)}
                    className="shrink-0 rounded px-1.5 py-0.5 font-medium hover:bg-white/40 dark:hover:bg-white/12"
                  >
                    {b.label}
                  </button>
                </React.Fragment>
              ))
            : virtualBreadcrumbs.map((b, i) => (
                <React.Fragment key={b.id}>
                  {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                  <button
                    type="button"
                    onClick={() => navigateVirtual(b.id)}
                    className="truncate rounded px-1.5 py-0.5 font-medium hover:bg-white/40 dark:hover:bg-white/12"
                  >
                    {b.name}
                  </button>
                </React.Fragment>
              ))}
        </nav>

        <div className="flex w-full items-center gap-2 rounded-xl border border-white/35 bg-white/40 px-2.5 py-1 sm:w-56 dark:border-white/15 dark:bg-white/8">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={androidMode ? 'Cari di HP...' : 'Search files...'}
            className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Body: Sidebar + Content */}
      <div className="flex min-h-0 flex-1">
        <aside className="artdesk-scroll hidden w-52 shrink-0 flex-col overflow-y-auto border-r border-white/25 bg-white/20 p-2 sm:flex dark:border-white/10 dark:bg-[#080b1c]/25">
          {nativeStorageAvailable && (
            <div className="mb-2">
              <div className="px-2.5 pb-1 text-[0.625rem] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Penyimpanan Android
              </div>
              {(storageInfo?.quickFolders || []).map((qf) => {
                const Icon = QUICK_ICON_MAP[qf.key] || Folder;
                const active = androidMode && androidPath === qf.path && !search;
                return (
                  <button
                    key={qf.key}
                    type="button"
                    onClick={() => navigateAndroid(qf.path)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'text-slate-700 hover:bg-slate-900/5 dark:text-slate-300 dark:hover:bg-white/8'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{qf.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className={nativeStorageAvailable ? 'border-t border-white/25 pt-2 dark:border-white/10' : ''}>
            {nativeStorageAvailable && (
              <div className="px-2.5 pb-1 text-[0.625rem] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                NEXORA & Engine
              </div>
            )}
            {(nativeStorageAvailable
              ? SIDEBAR_ITEMS.filter((s) => VIRTUAL_SPECIAL_KEYS.has(s.key))
              : SIDEBAR_ITEMS
            ).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSearch('');
                  navigateVirtual(key);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                  !androidMode && currentFolder === key && !search
                    ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                    : 'text-slate-700 hover:bg-slate-900/5 dark:text-slate-300 dark:hover:bg-white/8'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          <div className="mt-3 pt-2">{renderStorageCard(false)}</div>
        </aside>

        <main className="artdesk-scroll flex-1 overflow-y-auto p-3">
          {/* Android Permission Prompt */}
          {androidMode && androidError === 'PERMISSION_REQUIRED' ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 py-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1677ff]/15 text-[#1677ff] dark:bg-sky-400/20 dark:text-sky-300">
                <ShieldCheck className="h-7 w-7" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Izin Akses File Android Diperlukan
              </h3>
              <p className="max-w-xs text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Aktifkan izin akses semua file agar NEXORA dapat menampilkan seluruh folder dan file di penyimpanan HP serta menghitung sisa ruang yang akurat.
              </p>
              <button
                type="button"
                onClick={() => {
                  requestAndroidStoragePermission();
                  showToast('Silakan aktifkan izin lalu kembali ke NEXORA');
                }}
                className="mt-1 inline-flex h-9 items-center gap-2 rounded-xl bg-[#1677ff] px-4 text-xs font-semibold text-white shadow-sm hover:bg-sky-500"
              >
                <HardDrive className="h-4 w-4" />
                Izinkan Akses Penyimpanan
              </button>
            </div>
          ) : androidMode && androidError ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 py-12 text-center">
              <Folder className="h-10 w-10 text-rose-400/70" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{androidError}</p>
              <button
                type="button"
                onClick={() => {
                  if (storageInfo?.rootPath) navigateAndroid(storageInfo.rootPath);
                }}
                className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium hover:bg-slate-200 dark:bg-white/10"
              >
                Kembali ke Internal Storage
              </button>
            </div>
          ) : androidMode ? (
            filteredAndroidEntries.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 py-12 text-center">
                <Folder className="h-10 w-10 text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  {search.trim() ? 'Tidak ada file yang cocok' : 'Folder kosong'}
                </p>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {filteredAndroidEntries.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => setSelectedAndroidPath(entry.path)}
                    onDoubleClick={() => handleOpenAndroidEntry(entry)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setSelectedAndroidPath(entry.path);
                      openAndroidContextMenu(e.clientX, e.clientY, entry);
                    }}
                    className={`flex flex-col items-center gap-2 rounded-xl p-3 text-center transition-colors ${
                      selectedAndroidPath === entry.path
                        ? 'bg-sky-500/14 ring-1 ring-sky-500/50'
                        : 'hover:bg-slate-900/5 dark:hover:bg-white/6'
                    }`}
                  >
                    <div className="flex h-16 w-full items-center justify-center rounded-lg bg-slate-100 dark:bg-white/5">
                      {getFileGlyph(entry.fileType)}
                    </div>
                    <span className="line-clamp-2 w-full break-words text-[0.6875rem] font-medium">
                      {entry.name}
                    </span>
                    <span className="font-mono-tabular text-[0.625rem] text-slate-500 dark:text-slate-400">
                      {entry.isDirectory
                        ? `${entry.childCount ?? 0} item`
                        : formatBytes(entry.size)}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Nama</th>
                    <th className="hidden py-2 pr-3 font-medium sm:table-cell">Tipe</th>
                    <th className="hidden py-2 pr-3 font-medium md:table-cell">Diubah</th>
                    <th className="py-2 text-right font-medium">Ukuran</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAndroidEntries.map((entry) => (
                    <tr
                      key={entry.path}
                      onClick={() => setSelectedAndroidPath(entry.path)}
                      onDoubleClick={() => handleOpenAndroidEntry(entry)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setSelectedAndroidPath(entry.path);
                        openAndroidContextMenu(e.clientX, e.clientY, entry);
                      }}
                      className={`cursor-pointer border-b border-slate-100 transition-colors dark:border-white/5 ${
                        selectedAndroidPath === entry.path
                          ? 'bg-sky-500/12 text-sky-900 dark:text-sky-100'
                          : 'hover:bg-slate-900/4 dark:hover:bg-white/5'
                      }`}
                    >
                      <td className="flex items-center gap-2.5 py-2.5 pr-3 font-medium">
                        {getFileGlyph(entry.fileType)}
                        <span className="truncate">{entry.name}</span>
                      </td>
                      <td className="hidden py-2.5 pr-3 capitalize text-slate-500 sm:table-cell dark:text-slate-400">
                        {entry.isDirectory ? 'Folder' : entry.extension || entry.fileType}
                      </td>
                      <td className="font-mono-tabular hidden py-2.5 pr-3 text-slate-500 md:table-cell dark:text-slate-400">
                        {entry.lastModified ? new Date(entry.lastModified).toLocaleDateString() : '—'}
                      </td>
                      <td className="font-mono-tabular py-2.5 text-right text-slate-500 dark:text-slate-400">
                        {entry.isDirectory
                          ? `${entry.childCount ?? 0} item`
                          : formatBytes(entry.size)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : visibleItems.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 py-12 text-center">
              <Folder className="h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                This folder is empty
              </p>
              <p className="text-xs text-slate-400">
                Create a folder or import local files from your device.
              </p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {visibleItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  onDoubleClick={() => openFileItem(item)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setSelectedId(item.id);
                    openContextMenu(e.clientX, e.clientY, [
                      { id: 'open', label: 'Open', onSelect: () => openFileItem(item) },
                      ...(isWinBinItem(item)
                        ? [
                            {
                              id: 'open-win',
                              label: 'Open with Windows Engine',
                              onSelect: () => copyItemToContainer(item, true),
                            },
                          ]
                        : []),
                      ...(item.type !== 'folder'
                        ? [
                            {
                              id: 'copy-ctr',
                              label: 'Copy to container (C:\\Downloads)',
                              onSelect: () => copyItemToContainer(item, false),
                            },
                          ]
                        : []),
                      {
                        id: 'rename',
                        label: 'Rename',
                        onSelect: () => {
                          setRenameItem(item);
                          setRenameDraft(item.name);
                        },
                      },
                      {
                        id: 'copy',
                        label: 'Copy',
                        onSelect: () => {
                          setClipboard({ mode: 'copy', item });
                          showToast(`Copied "${item.name}"`);
                        },
                      },
                      {
                        id: 'cut',
                        label: 'Cut',
                        onSelect: () => {
                          setClipboard({ mode: 'cut', item });
                          showToast(`Cut "${item.name}"`);
                        },
                      },
                      {
                        id: 'share',
                        label: 'Share',
                        onSelect: () => void shareFileItem(item),
                      },
                      {
                        id: 'props',
                        label: 'Properties',
                        dividerBefore: true,
                        onSelect: () => setPropertiesItem(item),
                      },
                      {
                        id: 'del',
                        label: 'Move to Recycle Bin',
                        danger: true,
                        onSelect: () => deleteItem(item),
                      },
                    ]);
                  }}
                  className={`flex flex-col items-center gap-2 rounded-xl p-3 text-center transition-colors ${
                    selectedId === item.id
                      ? 'bg-sky-500/14 ring-1 ring-sky-500/50'
                      : 'hover:bg-slate-900/5 dark:hover:bg-white/6'
                  }`}
                >
                  {item.type === 'image' && item.mediaUrl ? (
                    <img
                      src={item.mediaUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="h-16 w-full rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-full items-center justify-center rounded-lg bg-slate-100 dark:bg-white/5">
                      {getFileGlyph(item.type)}
                    </div>
                  )}
                  <span className="line-clamp-2 w-full break-words text-[0.6875rem] font-medium">
                    {item.name}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="hidden py-2 pr-3 font-medium sm:table-cell">Type</th>
                  <th className="hidden py-2 pr-3 font-medium md:table-cell">Modified</th>
                  <th className="py-2 text-right font-medium">Size</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    onDoubleClick={() => openFileItem(item)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setSelectedId(item.id);
                      openContextMenu(e.clientX, e.clientY, [
                        { id: 'open', label: 'Open', onSelect: () => openFileItem(item) },
                        ...(isWinBinItem(item)
                          ? [
                              {
                                id: 'open-win',
                                label: 'Open with Windows Engine',
                                onSelect: () => copyItemToContainer(item, true),
                              },
                            ]
                          : []),
                        ...(item.type !== 'folder'
                          ? [
                              {
                                id: 'copy-ctr',
                                label: 'Copy to container (C:\\Downloads)',
                                onSelect: () => copyItemToContainer(item, false),
                              },
                            ]
                          : []),
                        {
                          id: 'rename',
                          label: 'Rename',
                          onSelect: () => {
                            setRenameItem(item);
                            setRenameDraft(item.name);
                          },
                        },
                        {
                          id: 'copy',
                          label: 'Copy',
                          onSelect: () => setClipboard({ mode: 'copy', item }),
                        },
                        {
                          id: 'cut',
                          label: 'Cut',
                          onSelect: () => setClipboard({ mode: 'cut', item }),
                        },
                        {
                          id: 'share',
                          label: 'Share',
                          onSelect: () => void shareFileItem(item),
                        },
                        {
                          id: 'props',
                          label: 'Properties',
                          dividerBefore: true,
                          onSelect: () => setPropertiesItem(item),
                        },
                        {
                          id: 'del',
                          label: 'Move to Recycle Bin',
                          danger: true,
                          onSelect: () => deleteItem(item),
                        },
                      ]);
                    }}
                    className={`cursor-pointer border-b border-slate-100 transition-colors dark:border-white/5 ${
                      selectedId === item.id
                        ? 'bg-sky-500/12 text-sky-900 dark:text-sky-100'
                        : 'hover:bg-slate-900/4 dark:hover:bg-white/5'
                    }`}
                  >
                    <td className="flex items-center gap-2.5 py-2.5 pr-3 font-medium">
                      {getFileGlyph(item.type)}
                      <span className="truncate">{item.name}</span>
                    </td>
                    <td className="hidden py-2.5 pr-3 capitalize text-slate-500 sm:table-cell dark:text-slate-400">
                      {item.type}
                    </td>
                    <td className="font-mono-tabular hidden py-2.5 pr-3 text-slate-500 md:table-cell dark:text-slate-400">
                      {new Date(item.updatedAt).toLocaleDateString()}
                    </td>
                    <td className="font-mono-tabular py-2.5 text-right text-slate-500 dark:text-slate-400">
                      {item.type === 'folder' ? '—' : formatBytes(item.size)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </main>
      </div>

      {/* Footer Info Line */}
      <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 px-3 py-1.5 text-[0.6875rem] text-slate-500 dark:border-white/8 dark:text-slate-400">
        <span className="tabular-nums">
          {displayedCount} item{displayedCount === 1 ? '' : 's'}
          {androidMode && androidTruncated ? ` (menampilkan ${displayedCount} dari ${androidTotalCount})` : ''}
        </span>
        <span className="font-mono-tabular truncate">
          {quota.totalBytes > 0
            ? `Sisa ${formatBytes(quota.freeBytes)} / ${formatBytes(quota.totalBytes)}`
            : 'Penyimpanan siap'}
        </span>
      </div>

      {/* New Folder Dialog */}
      {newFolderOpen && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createFolder();
            }}
            className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-white/12 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold">Create folder</h3>
            <input
              type="text"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              className="mt-3 w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-white/15"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setNewFolderOpen(false)} className="rounded-lg px-3 py-1.5 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500">
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Virtual Item Dialog */}
      {renameItem && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nextName = renameDraft.trim();
              if (nextName) {
                setFiles((prev) =>
                  prev.map((f) =>
                    f.id === renameItem.id ? { ...f, name: nextName, updatedAt: Date.now() } : f
                  )
                );
              }
              setRenameItem(null);
            }}
            className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-white/12 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold">Rename item</h3>
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              className="mt-3 w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-white/15"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRenameItem(null)} className="rounded-lg px-3 py-1.5 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Android Entry Dialog */}
      {renameAndroidEntry && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nextName = renameDraft.trim();
              if (nextName && nextName !== renameAndroidEntry.name) {
                if (renameAndroidFile(renameAndroidEntry.path, nextName)) {
                  loadAndroidDir(androidPath, false);
                  showToast(`Nama diubah ke "${nextName}"`);
                } else {
                  showToast('Gagal mengubah nama');
                }
              }
              setRenameAndroidEntry(null);
            }}
            className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-white/12 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold">Ubah nama</h3>
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              className="mt-3 w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-white/15"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRenameAndroidEntry(null)} className="rounded-lg px-3 py-1.5 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10">
                Batal
              </button>
              <button type="submit" className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500">
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Android Entry Confirmation Modal */}
      {deleteConfirmEntry && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-white/12 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-rose-600 dark:text-rose-400">Hapus permanen?</h3>
            <p className="mt-2 break-words text-xs text-slate-600 dark:text-slate-300">
              {deleteConfirmEntry.name} akan dihapus dari penyimpanan HP dan tidak bisa dikembalikan.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmEntry(null)}
                className="rounded-lg px-3 py-1.5 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteConfirmEntry;
                  setDeleteConfirmEntry(null);
                  if (deleteAndroidFile(target.path)) {
                    setSelectedAndroidPath(null);
                    loadAndroidDir(androidPath, false);
                    refreshStorageQuota();
                    showToast(`"${target.name}" dihapus`);
                  } else {
                    showToast(`Gagal menghapus "${target.name}"`);
                  }
                }}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Android Entry Properties Dialog */}
      {propertiesAndroidEntry && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-white/12 dark:bg-slate-900">
            <h3 className="text-sm font-semibold">Info Detail</h3>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-white/8">
                <dt className="text-slate-500">Nama</dt>
                <dd className="truncate font-medium">{propertiesAndroidEntry.name}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-white/8">
                <dt className="text-slate-500">Lokasi</dt>
                <dd className="font-mono-tabular truncate text-right">{propertiesAndroidEntry.path}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-white/8">
                <dt className="text-slate-500">Tipe</dt>
                <dd className="font-medium capitalize">{propertiesAndroidEntry.isDirectory ? 'Folder' : propertiesAndroidEntry.mimeType}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-white/8">
                <dt className="text-slate-500">Ukuran</dt>
                <dd className="font-mono-tabular">
                  {propertiesAndroidEntry.isDirectory
                    ? `${propertiesAndroidEntry.childCount ?? 0} item`
                    : formatBytes(propertiesAndroidEntry.size)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Diubah</dt>
                <dd className="font-mono-tabular">
                  {propertiesAndroidEntry.lastModified
                    ? new Date(propertiesAndroidEntry.lastModified).toLocaleString()
                    : '—'}
                </dd>
              </div>
            </dl>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setPropertiesAndroidEntry(null)}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Virtual Properties Dialog */}
      {propertiesItem && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-white/12 dark:bg-slate-900">
            <h3 className="text-sm font-semibold">Properties</h3>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-white/8">
                <dt className="text-slate-500">Name</dt>
                <dd className="truncate font-medium">{propertiesItem.name}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-white/8">
                <dt className="text-slate-500">Type</dt>
                <dd className="font-medium capitalize">{propertiesItem.type}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-white/8">
                <dt className="text-slate-500">Location</dt>
                <dd className="font-mono-tabular">{propertiesItem.parentId}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2 dark:border-white/8">
                <dt className="text-slate-500">Size</dt>
                <dd className="font-mono-tabular">{formatBytes(propertiesItem.size)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Modified</dt>
                <dd className="font-mono-tabular">{new Date(propertiesItem.updatedAt).toLocaleString()}</dd>
              </div>
            </dl>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setPropertiesItem(null)}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
