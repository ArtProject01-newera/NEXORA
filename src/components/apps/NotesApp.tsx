import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useLauncher } from '../../context/LauncherContext';

export const NotesApp: React.FC = () => {
  const { notes, setNotes, showToast } = useLauncher();
  const [activeId, setActiveId] = useState<string>(notes[0]?.id || '');

  const activeNote = notes.find((n) => n.id === activeId) || notes[0];

  const createNote = () => {
    const id = `note-${Date.now()}`;
    const item = { id, title: 'Untitled note', body: '', updatedAt: Date.now() };
    setNotes((prev) => [item, ...prev]);
    setActiveId(id);
  };

  const updateNote = (id: string, patch: { title?: string; body?: string }) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n))
    );
  };

  const deleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    showToast('Note deleted');
  };

  return (
    <div className="flex h-full flex-col bg-white/25 sm:flex-row dark:bg-[#080b1c]/20">
      <aside className="flex max-h-40 w-full shrink-0 flex-col border-b border-white/25 bg-white/25 sm:max-h-none sm:w-48 sm:border-r sm:border-b-0 dark:border-white/12 dark:bg-[#080b1c]/28">
        <div className="flex items-center justify-between border-b border-white/25 px-3 py-2.5 dark:border-white/10">
          <span className="text-xs font-semibold">Notes</span>
          <button
            type="button"
            onClick={createNote}
            aria-label="New note"
            className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-slate-900/8 dark:hover:bg-white/12"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        <div className="artdesk-scroll flex-1 overflow-y-auto p-1.5 space-y-1">
          {notes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setActiveId(n.id)}
              className={`block w-full rounded-lg px-2.5 py-2 text-left transition-colors ${
                activeNote?.id === n.id
                  ? 'bg-sky-500/14 text-sky-900 dark:text-sky-100'
                  : 'hover:bg-slate-900/5 dark:hover:bg-white/8'
              }`}
            >
              <div className="truncate text-xs font-medium">{n.title || 'Untitled note'}</div>
              <div className="font-mono-tabular mt-0.5 text-[0.625rem] text-slate-400">
                {new Date(n.updatedAt).toLocaleDateString()}
              </div>
            </button>
          ))}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {activeNote ? (
          <>
            <div className="flex items-center justify-between gap-2 border-b border-white/25 px-4 py-2 dark:border-white/10">
              <input
                type="text"
                value={activeNote.title}
                onChange={(e) => updateNote(activeNote.id, { title: e.target.value })}
                className="w-full bg-transparent text-sm font-semibold outline-none"
                placeholder="Note title..."
              />
              <button
                type="button"
                aria-label="Delete note"
                onClick={() => deleteNote(activeNote.id)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <textarea
              value={activeNote.body}
              onChange={(e) => updateNote(activeNote.id, { body: e.target.value })}
              placeholder="Write something..."
              className="artdesk-scroll flex-1 resize-none bg-transparent p-4 text-sm leading-relaxed outline-none"
            />
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-slate-500">No notes yet</p>
            <button
              type="button"
              onClick={createNote}
              className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-500"
            >
              Create first note
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
