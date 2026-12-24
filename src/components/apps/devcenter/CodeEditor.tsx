import React, { useMemo, useRef, useState } from 'react';
import { Moon, Redo2, Replace, Save, Search, Sun, Undo2, X } from 'lucide-react';
import type { DevFile } from '../../../types/gamingDev';

const KEYWORDS_BY_GROUP =
  /\b(const|let|var|function|return|if|else|for|while|class|public|private|static|void|int|float|double|string|boolean|def|import|from|export|default|fun|val|async|await|try|catch|new|true|false|null|None|include|printf|println)\b/g;

function renderHighlightedTokens(code: string, lang: DevFile['language']): React.ReactNode[] {
  // Lightweight safe token coloring using React nodes (zero dangerouslySetInnerHTML!)
  const lines = code.split('\n');
  return lines.map((line, lineIdx) => {
    const isCommentLine =
      (lang === 'python' && line.trimStart().startsWith('#')) ||
      ((lang === 'js' || lang === 'ts' || lang === 'java' || lang === 'kotlin' || lang === 'c' || lang === 'cpp' || lang === 'css') &&
        line.trimStart().startsWith('//'));

    if (isCommentLine) {
      return (
        <div key={lineIdx} className="min-h-[1.25rem] whitespace-pre text-slate-400 italic">
          {line || ' '}
        </div>
      );
    }

    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    const regex =
      lang === 'html' || lang === 'xml'
        ? /(<\/?[a-zA-Z0-9-]+|\/?>|"[^"]*"|'[^']*')/g
        : new RegExp(
            `("[^"]*"|'[^']*'|\\\`[^\\\`]*\\\`|${KEYWORDS_BY_GROUP.source})`,
            'g'
          );

    let match: RegExpExecArray | null;
    let tokIdx = 0;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        parts.push(line.slice(lastIndex, match.index));
      }
      const token = match[0];
      const isStr = token.startsWith('"') || token.startsWith("'") || token.startsWith('`');
      const isTag = token.startsWith('<') || token.endsWith('>');
      parts.push(
        <span
          key={`${lineIdx}-${tokIdx}`}
          className={
            isStr
              ? 'text-emerald-400'
              : isTag
              ? 'text-sky-400'
              : 'text-indigo-300 font-medium'
          }
        >
          {token}
        </span>
      );
      lastIndex = match.index + token.length;
      tokIdx += 1;
    }
    if (lastIndex < line.length) {
      parts.push(line.slice(lastIndex));
    }

    return (
      <div key={lineIdx} className="min-h-[1.25rem] whitespace-pre">
        {parts.length > 0 ? parts : ' '}
      </div>
    );
  });
}

export const CodeEditor: React.FC<{
  file: DevFile;
  darkEditor: boolean;
  autosave: boolean;
  onToggleTheme: () => void;
  onToggleAutosave: () => void;
  onChangeContent: (next: string) => void;
  onManualSave: () => void;
}> = ({
  file,
  darkEditor,
  autosave,
  onToggleTheme,
  onToggleAutosave,
  onChangeContent,
  onManualSave,
}) => {
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const linesCount = useMemo(() => file.content.split('\n').length, [file.content]);
  const highlightedNodes = useMemo(
    () => (darkEditor ? renderHighlightedTokens(file.content, file.language) : null),
    [file.content, file.language, darkEditor]
  );

  const pushChange = (next: string) => {
    setUndoStack((prev) => [...prev.slice(-30), file.content]);
    setRedoStack([]);
    onChangeContent(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, file.content]);
    onChangeContent(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, file.content]);
    onChangeContent(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onManualSave();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setFindOpen(true);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      handleRedo();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = `${file.content.slice(0, start)}  ${file.content.slice(end)}`;
      pushChange(next);
      window.requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
    }
  };

  const handleReplaceAll = () => {
    if (!findQuery) return;
    const next = file.content.split(findQuery).join(replaceText);
    if (next !== file.content) pushChange(next);
  };

  const syncScroll = () => {
    if (textareaRef.current && overlayRef.current) {
      overlayRef.current.scrollTop = textareaRef.current.scrollTop;
      overlayRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const matchCount = findQuery
    ? file.content.split(findQuery).length - 1
    : 0;

  return (
    <div className={`flex h-full flex-col ${darkEditor ? 'bg-slate-950 text-slate-100' : 'bg-white text-slate-900'}`}>
      {/* Mini Editor Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 text-[0.6875rem] dark:border-white/10">
        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
          <span className="font-mono-tabular uppercase font-semibold text-sky-600 dark:text-sky-400">
            {file.language}
          </span>
          <span>·</span>
          <span className="font-mono-tabular">{linesCount} lines</span>
          {(file.language === 'python' || file.language === 'java' || file.language === 'kotlin' || file.language === 'c' || file.language === 'cpp') && (
            <>
              <span>·</span>
              <span>Editor mode (native compiler needed to run)</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button type="button" title="Undo (Ctrl+Z)" onClick={handleUndo} className="rounded p-1 hover:bg-slate-500/15">
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Redo (Ctrl+Y)" onClick={handleRedo} className="rounded p-1 hover:bg-slate-500/15">
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Find & Replace (Ctrl+F)" onClick={() => setFindOpen((v) => !v)} className="rounded p-1 hover:bg-slate-500/15">
            <Search className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleAutosave}
            className={`rounded px-2 py-0.5 text-[0.625rem] font-medium ${autosave ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'text-slate-400 hover:bg-slate-500/15'}`}
          >
            Autosave: {autosave ? 'On' : 'Off'}
          </button>
          <button type="button" title="Save (Ctrl+S)" onClick={onManualSave} className="rounded p-1 hover:bg-slate-500/15">
            <Save className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Toggle editor theme" onClick={onToggleTheme} className="rounded p-1 hover:bg-slate-500/15">
            {darkEditor ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Find & Replace Bar */}
      {findOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-3 py-1.5 text-xs dark:border-white/10 dark:bg-slate-900">
          <input
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Find..."
            className="w-36 rounded border border-slate-300 bg-white px-2 py-1 text-xs outline-none dark:border-white/15 dark:bg-slate-950"
          />
          <input
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replace..."
            className="w-36 rounded border border-slate-300 bg-white px-2 py-1 text-xs outline-none dark:border-white/15 dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={handleReplaceAll}
            className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[0.6875rem] font-medium text-white hover:bg-sky-500"
          >
            <Replace className="h-3 w-3" />
            Replace All
          </button>
          <span className="font-mono-tabular text-[0.6875rem] text-slate-500">
            {findQuery ? `${matchCount} match${matchCount === 1 ? '' : 'es'}` : ''}
          </span>
          <button type="button" onClick={() => setFindOpen(false)} className="ml-auto rounded p-1 hover:bg-slate-500/15">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Editor Surface with Line Numbers */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden font-mono-tabular text-[0.75rem] leading-[1.25rem]">
        <div
          aria-hidden="true"
          className={`w-10 shrink-0 select-none overflow-hidden border-r py-2 pr-2 text-right text-[0.6875rem] ${
            darkEditor
              ? 'border-white/8 bg-slate-950 text-slate-600'
              : 'border-slate-200 bg-slate-50 text-slate-400'
          }`}
        >
          {Array.from({ length: linesCount }).map((_, i) => (
            <div key={i} className="h-[1.25rem]">
              {i + 1}
            </div>
          ))}
        </div>

        <div className="relative min-w-0 flex-1 overflow-hidden">
          {darkEditor && highlightedNodes && (
            <div
              ref={overlayRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden p-2 whitespace-pre"
            >
              {highlightedNodes}
            </div>
          )}
          <textarea
            ref={textareaRef}
            value={file.content}
            onChange={(e) => pushChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onScroll={syncScroll}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label={`Code editor for ${file.path}`}
            className={`absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent p-2 font-mono-tabular text-[0.75rem] leading-[1.25rem] whitespace-pre outline-none ${
              darkEditor ? 'text-transparent caret-sky-400' : 'text-slate-900 caret-sky-600'
            }`}
          />
        </div>
      </div>
    </div>
  );
};
