import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  FileCode2,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';
import { createProjectFromTemplate, detectDevLanguage } from '../../data/devTemplates';
import { loadStored, saveStored } from '../../lib/storage';
import type { DevFile, DevProject, DevTemplateKey } from '../../types/gamingDev';
import { CodeEditor } from './devcenter/CodeEditor';
import { DevTerminal } from './devcenter/DevTerminal';
import { WebPreviewPanel } from './devcenter/WebPreviewPanel';

const PROJECTS_KEY = 'devcenter_projects';

export const DevCenterApp: React.FC = () => {
  const { addShortcut, showToast } = useLauncher();

  const [projects, setProjects] = useState<DevProject[]>(() => {
    const saved = loadStored<DevProject[]>(PROJECTS_KEY, []);
    if (Array.isArray(saved) && saved.length > 0) return saved;
    return [createProjectFromTemplate('NEXORA Web Starter', 'web')];
  });

  const [activeProjectId, setActiveProjectId] = useState<string>(() => projects[0]?.id || '');
  const [openTabIds, setOpenTabIds] = useState<string[]>(() =>
    projects[0]?.files[0] ? [projects[0].files[0].id] : []
  );
  const [activeFileId, setActiveFileId] = useState<string>(() => projects[0]?.files[0]?.id || '');

  const [darkEditor, setDarkEditor] = useState(true);
  const [autosave, setAutosave] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [previewTick, setPreviewTick] = useState(1);
  const [bottomTab, setBottomTab] = useState<'terminal' | 'build'>('terminal');
  const [buildLogs, setBuildLogs] = useState<string[]>([]);
  const [runStatus, setRunStatus] = useState<'idle' | 'running' | 'error'>('idle');

  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjTemplate, setNewProjTemplate] = useState<DevTemplateKey>('web');
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [confirmDeleteProjId, setConfirmDeleteProjId] = useState<string | null>(null);
  const importFilesRef = useRef<HTMLInputElement>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const activeFile = useMemo(
    () => activeProject?.files.find((f) => f.id === activeFileId) || activeProject?.files[0] || null,
    [activeProject, activeFileId]
  );

  useEffect(() => {
    if (autosave) {
      saveStored(PROJECTS_KEY, projects);
    }
  }, [projects, autosave]);

  const manualSave = () => {
    saveStored(PROJECTS_KEY, projects);
    showToast(`Saved "${activeProject?.name || 'project'}"`);
  };

  const openFileTab = (file: DevFile) => {
    setOpenTabIds((prev) => (prev.includes(file.id) ? prev : [...prev, file.id]));
    setActiveFileId(file.id);
  };

  const closeFileTab = (fileId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenTabIds((prev) => {
      const next = prev.filter((id) => id !== fileId);
      if (activeFileId === fileId) {
        setActiveFileId(next[next.length - 1] || '');
      }
      return next;
    });
  };

  const selectProject = (proj: DevProject) => {
    setActiveProjectId(proj.id);
    const first = proj.files[0];
    setOpenTabIds(first ? [first.id] : []);
    setActiveFileId(first?.id || '');
    setRunStatus('idle');
    setShowPreview(false);
    setProjects((prev) =>
      prev.map((p) => (p.id === proj.id ? { ...p, lastOpenedAt: Date.now() } : p))
    );
  };

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createProjectFromTemplate(newProjName || 'New Project', newProjTemplate);
    setProjects((prev) => [created, ...prev]);
    selectProject(created);
    setNewProjName('');
    setNewProjOpen(false);
    showToast(`Created project "${created.name}"`);
  };

  const handleDuplicateProject = () => {
    if (!activeProject) return;
    const now = Date.now();
    const copy: DevProject = {
      ...activeProject,
      id: `proj-${now}`,
      name: `${activeProject.name} (Copy)`,
      createdAt: now,
      lastOpenedAt: now,
      files: activeProject.files.map((f) => ({
        ...f,
        id: `file-${Math.random().toString(36).slice(2, 8)}`,
      })),
    };
    setProjects((prev) => [copy, ...prev]);
    selectProject(copy);
    showToast(`Duplicated "${activeProject.name}"`);
  };

  const handleCreateOrUpdateFile = (rawPath: string, content = '') => {
    if (!activeProject) return;
    const clean = rawPath.trim().replace(/^\/+/, '');
    if (!clean || clean.includes('..')) {
      showToast('Invalid file path');
      return;
    }
    const existing = activeProject.files.find((f) => f.path === clean);
    if (existing) {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === activeProject.id
            ? {
                ...p,
                files: p.files.map((f) =>
                  f.id === existing.id ? { ...f, content, updatedAt: Date.now() } : f
                ),
              }
            : p
        )
      );
      openFileTab(existing);
      return;
    }
    const nextFile: DevFile = {
      id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      path: clean,
      language: detectDevLanguage(clean),
      content,
      updatedAt: Date.now(),
    };
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id ? { ...p, files: [...p.files, nextFile] } : p
      )
    );
    openFileTab(nextFile);
  };

  const handleDeleteFile = (path: string) => {
    if (!activeProject) return;
    const target = activeProject.files.find((f) => f.path === path);
    if (!target) return;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id
          ? { ...p, files: p.files.filter((f) => f.id !== target.id) }
          : p
      )
    );
    setOpenTabIds((prev) => prev.filter((id) => id !== target.id));
  };

  const handleUpdateFileContent = (content: string) => {
    if (!activeProject || !activeFile) return;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id
          ? {
              ...p,
              files: p.files.map((f) =>
                f.id === activeFile.id ? { ...f, content, updatedAt: Date.now() } : f
              ),
            }
          : p
      )
    );
  };

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0 || !activeProject) return;
    let imported = 0;
    for (const file of Array.from(fileList)) {
      if (file.size > 300_000) continue; // Keep 3 GB RAM devices safe
      const text = await file.text();
      handleCreateOrUpdateFile(file.name, text);
      imported += 1;
    }
    showToast(`Imported ${imported} source file(s) into "${activeProject.name}"`);
    e.target.value = '';
  };

  const handleExportProjectJson = () => {
    if (!activeProject) return;
    const blob = new Blob([JSON.stringify(activeProject, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.artdesk-project.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported "${activeProject.name}"`);
  };

  const handleBuildAndRun = () => {
    if (!activeProject) return;
    const time = new Date().toLocaleTimeString();
    const hasHtml = activeProject.files.some((f) => f.language === 'html');

    if (hasHtml) {
      setShowPreview(true);
      setPreviewTick((t) => t + 1);
      setRunStatus('running');
      setBottomTab('build');
      setBuildLogs((prev) => [
        ...prev.slice(-40),
        `[${time}] Built sandboxed HTML/CSS/JS preview for "${activeProject.name}".`,
      ]);
      showToast('Web Preview running in sandbox');
    } else {
      setRunStatus('error');
      setBottomTab('build');
      const lang = activeProject.template.toUpperCase();
      setBuildLogs((prev) => [
        ...prev.slice(-40),
        `[${time}] Cannot execute ${lang} in web preview: native interpreter/compiler toolchain (Python/JDK/GCC) is not installed in this browser environment.`,
      ]);
      showToast(`${lang} toolchain unavailable in web preview`);
    }
  };

  const deleteProjTarget = projects.find((p) => p.id === confirmDeleteProjId) || null;

  if (!activeProject) return null;

  return (
    <div className="flex h-full w-full flex-col bg-white/20 text-slate-900 dark:bg-[#080b1c]/25 dark:text-slate-100">
      {/* Top IDE Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/25 bg-white/30 px-3 py-1.5 text-xs dark:border-white/12 dark:bg-[#080b1c]/35">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select project"
            value={activeProject.id}
            onChange={(e) => {
              const target = projects.find((p) => p.id === e.target.value);
              if (target) selectProject(target);
            }}
            className="h-7 rounded-md border border-slate-300 bg-transparent px-2 text-xs font-medium outline-none dark:border-white/15 dark:bg-slate-900"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setNewProjOpen(true)}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New
          </button>

          <button
            type="button"
            onClick={() => importFilesRef.current?.click()}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Files
          </button>
          <input ref={importFilesRef} type="file" multiple className="hidden" onChange={handleImportFiles} />

          <button
            type="button"
            onClick={manualSave}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 font-medium hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            <Save className="h-3.5 w-3.5" />
            Save
          </button>

          <button
            type="button"
            onClick={handleDuplicateProject}
            title="Duplicate project"
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-slate-900/6 dark:hover:bg-white/10"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleExportProjectJson}
            title="Export project JSON"
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-slate-900/6 dark:hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              addShortcut('devcenter', activeProject.name, { icon: 'code', accent: 'from-teal-500 to-slate-800' })
            }
            title="Create desktop shortcut"
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-slate-900/6 dark:hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          {projects.length > 1 && (
            <button
              type="button"
              onClick={() => setConfirmDeleteProjId(activeProject.id)}
              title="Delete project"
              className="flex h-7 w-7 items-center justify-center rounded-md text-red-600 hover:bg-red-500/10 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 font-medium ${
              showPreview
                ? 'border-sky-500 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                : 'border-slate-300 hover:bg-slate-900/5 dark:border-white/15 dark:hover:bg-white/10'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </button>

          {runStatus === 'running' && (
            <button
              type="button"
              onClick={() => {
                setRunStatus('idle');
                setShowPreview(false);
                setBuildLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] Preview stopped.`]);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2.5 font-medium hover:bg-slate-900/5 dark:border-white/15"
            >
              <Square className="h-3 w-3" />
              Stop
            </button>
          )}

          <button
            type="button"
            onClick={handleBuildAndRun}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-sky-600 px-3 font-medium text-white hover:bg-sky-500"
          >
            <Play className="h-3 w-3" />
            Build &amp; Run
          </button>
        </div>
      </div>

      {/* Main IDE Area */}
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        {/* Left Project File Explorer */}
        <aside className="artdesk-scroll flex w-full shrink-0 flex-col border-b border-slate-200 bg-white sm:w-48 sm:border-r sm:border-b-0 dark:border-white/10 dark:bg-slate-950/60">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-1.5 text-[0.6875rem] font-semibold text-slate-500 dark:border-white/8 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <FolderOpen className="h-3.5 w-3.5" />
              Files
            </span>
            <button
              type="button"
              title="New file"
              onClick={() => setNewFileOpen(true)}
              className="rounded p-0.5 hover:bg-slate-500/15 hover:text-slate-900 dark:hover:text-white"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="artdesk-scroll flex gap-1 overflow-x-auto p-1.5 sm:flex-1 sm:flex-col sm:overflow-y-auto">
            {activeProject.files.map((f) => (
              <div
                key={f.id}
                onClick={() => openFileTab(f)}
                className={`group flex cursor-pointer items-center justify-between gap-1 rounded-md px-2 py-1.5 text-xs ${
                  activeFile?.id === f.id
                    ? 'bg-sky-500/14 font-medium text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 hover:bg-slate-900/5 dark:text-slate-300 dark:hover:bg-white/8'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{f.path}</span>
                </span>
                <button
                  type="button"
                  title="Delete file"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteFile(f.path);
                  }}
                  className="hidden rounded p-0.5 text-red-500 hover:bg-red-500/10 group-hover:inline-flex"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </aside>

        {/* Center Editor + Bottom Terminal */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Open Tabs */}
          <div className="artdesk-scroll flex shrink-0 overflow-x-auto border-b border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-slate-950/90">
            {openTabIds.map((tabId) => {
              const f = activeProject.files.find((x) => x.id === tabId);
              if (!f) return null;
              const isAct = f.id === activeFile?.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFileId(f.id)}
                  className={`flex shrink-0 items-center gap-2 border-r border-slate-200 px-3 py-1.5 text-[0.6875rem] dark:border-white/8 ${
                    isAct
                      ? 'bg-white font-semibold text-sky-600 dark:bg-slate-900 dark:text-sky-300'
                      : 'text-slate-500 hover:bg-white/50 dark:text-slate-400 dark:hover:bg-white/5'
                  }`}
                >
                  <span>{f.path}</span>
                  <X
                    onClick={(e) => closeFileTab(f.id, e)}
                    className="h-3 w-3 opacity-60 hover:opacity-100"
                  />
                </button>
              );
            })}
          </div>

          {/* Code Editor + Optional Preview Split */}
          <div className="flex min-h-0 flex-1">
            <div className="min-h-0 min-w-0 flex-1">
              {activeFile ? (
                <CodeEditor
                  file={activeFile}
                  darkEditor={darkEditor}
                  autosave={autosave}
                  onToggleTheme={() => setDarkEditor((v) => !v)}
                  onToggleAutosave={() => setAutosave((v) => !v)}
                  onChangeContent={handleUpdateFileContent}
                  onManualSave={manualSave}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  Select or create a file to start coding.
                </div>
              )}
            </div>

            {showPreview && (
              <div className="hidden w-[42%] min-w-[16.25rem] md:block">
                <WebPreviewPanel
                  project={activeProject}
                  refreshTick={previewTick}
                  onRefresh={() => setPreviewTick((t) => t + 1)}
                />
              </div>
            )}
          </div>

          {/* Bottom Terminal & Build Logs Panel */}
          <div className="flex h-40 shrink-0 flex-col border-t border-slate-200 dark:border-white/10">
            <div className="flex items-center gap-2 border-b border-white/10 bg-slate-900 px-3 py-1 text-[0.625rem] font-medium text-slate-400">
              <button
                type="button"
                onClick={() => setBottomTab('terminal')}
                className={bottomTab === 'terminal' ? 'text-sky-400' : 'hover:text-white'}
              >
                Terminal
              </button>
              <button
                type="button"
                onClick={() => setBottomTab('build')}
                className={bottomTab === 'build' ? 'text-sky-400' : 'hover:text-white'}
              >
                Build Logs ({buildLogs.length})
              </button>
              <span className="ml-auto font-mono-tabular uppercase text-slate-500">
                Status: {runStatus}
              </span>
            </div>

            <div className="min-h-0 flex-1">
              {bottomTab === 'terminal' ? (
                <DevTerminal
                  project={activeProject}
                  onCreateFile={handleCreateOrUpdateFile}
                  onDeleteFile={handleDeleteFile}
                  onRunRequested={handleBuildAndRun}
                />
              ) : (
                <div className="artdesk-scroll h-full overflow-y-auto bg-slate-950 px-3 py-2 font-mono-tabular text-[0.6875rem] leading-relaxed text-slate-200">
                  {buildLogs.length === 0 ? (
                    <p className="text-slate-500">Click &ldquo;Build &amp; Run&rdquo; to inspect build output.</p>
                  ) : (
                    buildLogs.map((l, i) => (
                      <p key={i} className={l.includes('Cannot execute') ? 'text-amber-300' : 'text-emerald-300'}>
                        {l}
                      </p>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* New Project Modal */}
      {newProjOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4">
          <form
            onSubmit={handleCreateProject}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/12 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold">New Project</h3>
            <label className="mt-3 block space-y-1 text-xs">
              <span className="text-slate-500">Project Name</span>
              <input
                type="text"
                autoFocus
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                placeholder="e.g., My Portfolio Site"
                className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 outline-none focus:border-sky-500 dark:border-white/15"
              />
            </label>
            <label className="mt-3 block space-y-1 text-xs">
              <span className="text-slate-500">Starter Template</span>
              <select
                value={newProjTemplate}
                onChange={(e) => setNewProjTemplate(e.target.value as DevTemplateKey)}
                className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 outline-none dark:border-white/15 dark:bg-slate-900"
              >
                <option value="web">Web (HTML / CSS / JS — Live Preview)</option>
                <option value="python">Python (Editor only without native toolchain)</option>
                <option value="java">Java (Editor only without native JDK)</option>
                <option value="kotlin">Kotlin (Editor only without native kotlinc)</option>
                <option value="cpp">C++ (Editor only without native GCC/Clang)</option>
                <option value="blank">Blank Project</option>
              </select>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setNewProjOpen(false)} className="rounded-lg px-3 py-1.5 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500">
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New File Modal */}
      {newFileOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleCreateOrUpdateFile(newFileName, '');
              setNewFileName('');
              setNewFileOpen(false);
            }}
            className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white p-4 shadow-xl dark:border-white/12 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold">New File</h3>
            <input
              type="text"
              autoFocus
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="e.g., script.js or notes.md"
              className="mt-3 w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-white/15"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setNewFileOpen(false)} className="rounded-lg px-3 py-1.5 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500">
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Project Confirmation */}
      {deleteProjTarget && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/12 dark:bg-slate-900">
            <h3 className="text-sm font-semibold">Delete &ldquo;{deleteProjTarget.name}&rdquo;?</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              All files inside this project will be permanently removed from NEXORA storage.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteProjId(null)} className="rounded-lg px-3 py-1.5 text-xs hover:bg-slate-900/6 dark:hover:bg-white/10">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = projects.filter((p) => p.id !== deleteProjTarget.id);
                  setProjects(next);
                  if (next[0]) selectProject(next[0]);
                  setConfirmDeleteProjId(null);
                  showToast(`Deleted "${deleteProjTarget.name}"`);
                }}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-500"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
