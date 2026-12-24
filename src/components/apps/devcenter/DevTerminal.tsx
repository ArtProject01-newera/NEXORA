import React, { useRef, useState } from 'react';
import { Terminal as TermIcon, Trash2 } from 'lucide-react';
import type { DevProject } from '../../../types/gamingDev';

interface TermLine {
  id: string;
  kind: 'cmd' | 'out' | 'warn';
  text: string;
}

export const DevTerminal: React.FC<{
  project: DevProject;
  onCreateFile: (path: string, content?: string) => void;
  onDeleteFile: (path: string) => void;
  onRunRequested: () => void;
}> = ({ project, onCreateFile, onDeleteFile, onRunRequested }) => {
  const [lines, setLines] = useState<TermLine[]>([
    {
      id: 'init-1',
      kind: 'out',
      text: `NEXORA Workspace Shell (Sandboxed — Not root Linux) · Project: ${project.name}`,
    },
    { id: 'init-2', kind: 'out', text: 'Type "help" to see available commands.' },
  ]);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const bottomRef = useRef<HTMLDivElement>(null);

  const append = (kind: TermLine['kind'], text: string) => {
    setLines((prev) => [
      ...prev.slice(-150),
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind, text },
    ]);
    window.requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }));
  };

  const runCommand = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    append('cmd', `artdesk:${project.locationLabel}$ ${trimmed}`);
    setHistory((prev) => [trimmed, ...prev.filter((c) => c !== trimmed)].slice(0, 30));
    setHistIdx(-1);

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ');

    switch (cmd) {
      case 'help':
        append(
          'out',
          'Commands: help, ls, pwd, cat <file>, touch <file>, rm <file>, echo <text> > <file>, run, date, whoami, uname, clear'
        );
        break;
      case 'ls':
      case 'dir':
        append(
          'out',
          project.files.length > 0
            ? project.files.map((f) => `${f.path} (${f.content.length}B)`).join('\n')
            : '(empty project)'
        );
        break;
      case 'pwd':
        append('out', project.locationLabel);
        break;
      case 'whoami':
        append('out', 'artdesk-user (non-root sandbox)');
        break;
      case 'uname':
        append('out', 'NEXORA-Web-Sandbox (native Linux shell requires Android PRoot/Termux bridge)');
        break;
      case 'date':
        append('out', new Date().toString());
        break;
      case 'clear':
        setLines([]);
        break;
      case 'cat': {
        const f = project.files.find((x) => x.path === arg);
        if (!f) append('warn', `File not found: ${arg}`);
        else append('out', f.content || '(empty file)');
        break;
      }
      case 'touch': {
        if (!arg || arg.includes('..') || arg.startsWith('/')) {
          append('warn', 'Provide a valid relative filename (e.g. notes.txt).');
        } else {
          onCreateFile(arg, '');
          append('out', `Created ${arg}`);
        }
        break;
      }
      case 'rm': {
        const f = project.files.find((x) => x.path === arg);
        if (!f) append('warn', `File not found: ${arg}`);
        else {
          onDeleteFile(arg);
          append('out', `Removed ${arg}`);
        }
        break;
      }
      case 'echo': {
        const redir = trimmed.match(/^echo\s+(.+?)\s*>\s*(\S+)$/i);
        if (redir && !redir[2].includes('..') && !redir[2].startsWith('/')) {
          const text = redir[1].replace(/^["']|["']$/g, '');
          onCreateFile(redir[2], text);
          append('out', `Wrote to ${redir[2]}`);
        } else {
          append('out', arg);
        }
        break;
      }
      case 'run':
        onRunRequested();
        break;
      case 'sudo':
      case 'su':
        append('warn', 'Root access is disabled. NEXORA does not require or grant root privileges.');
        break;
      default:
        append(
          'warn',
          `Command "${cmd}" is not available in the browser workspace shell. Install the native Android terminal bridge for full CLI toolchains.`
        );
    }
  };

  return (
    <div className="flex h-full flex-col bg-slate-950 font-mono-tabular text-[0.6875rem] text-slate-200">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-[0.625rem] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <TermIcon className="h-3 w-3 text-sky-400" />
          Workspace Shell (Non-Root Sandbox)
        </span>
        <button
          type="button"
          onClick={() => setLines([])}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white/10 hover:text-white"
        >
          <Trash2 className="h-3 w-3" />
          Clear
        </button>
      </div>

      <div className="artdesk-scroll min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-2 leading-relaxed">
        {lines.map((l) => (
          <pre
            key={l.id}
            className={`whitespace-pre-wrap break-words font-mono-tabular ${
              l.kind === 'cmd'
                ? 'text-sky-300'
                : l.kind === 'warn'
                ? 'text-amber-300'
                : 'text-slate-200'
            }`}
          >
            {l.text}
          </pre>
        ))}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runCommand(input);
          setInput('');
        }}
        className="flex items-center gap-2 border-t border-white/10 px-3 py-1.5"
      >
        <span className="shrink-0 text-emerald-400">$</span>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && history.length > 0) {
              e.preventDefault();
              const nextIdx = Math.min(history.length - 1, histIdx + 1);
              setHistIdx(nextIdx);
              setInput(history[nextIdx]);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (histIdx <= 0) {
                setHistIdx(-1);
                setInput('');
              } else {
                const nextIdx = histIdx - 1;
                setHistIdx(nextIdx);
                setInput(history[nextIdx]);
              }
            }
          }}
          placeholder="Enter command (help, ls, cat, run...)"
          className="w-full bg-transparent text-[0.6875rem] text-white outline-none placeholder:text-slate-500"
        />
      </form>
    </div>
  );
};
