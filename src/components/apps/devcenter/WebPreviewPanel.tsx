import React, { useEffect, useMemo, useState } from 'react';
import { Monitor, RefreshCw, Smartphone } from 'lucide-react';
import type { DevProject } from '../../../types/gamingDev';

export const WebPreviewPanel: React.FC<{
  project: DevProject;
  refreshTick: number;
  onRefresh: () => void;
}> = ({ project, refreshTick, onRefresh }) => {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [consoleLogs, setConsoleLogs] = useState<string[]>([]);

  // Assemble HTML + CSS + JS strictly from project files inside an opaque-origin sandbox iframe
  const srcDoc = useMemo(() => {
    const htmlFile =
      project.files.find((f) => f.path.toLowerCase() === 'index.html') ||
      project.files.find((f) => f.language === 'html');
    const cssFiles = project.files.filter((f) => f.language === 'css');
    const jsFiles = project.files.filter((f) => f.language === 'js');

    if (!htmlFile) {
      return `<!doctype html><html><body style="font-family:system-ui;padding:20px;color:#cbd5e1;background:#0f172a">No HTML entry file found in this project.</body></html>`;
    }

    const consoleBridge = `<script>
      (function(){
        const send = (lvl, args) => {
          try {
            parent.postMessage({ source: 'artdesk-preview', level: lvl, text: args.map(String).join(' ') }, '*');
          } catch (e) {}
        };
        const origLog = console.log;
        console.log = (...a) => { send('log', a); origLog.apply(console, a); };
        const origErr = console.error;
        console.error = (...a) => { send('error', a); origErr.apply(console, a); };
        window.addEventListener('error', (ev) => send('error', [ev.message || 'Script error']));
      })();
    </script>`;

    const cssBlock = cssFiles.map((f) => `<style>\n${f.content}\n</style>`).join('\n');
    const jsBlock = jsFiles.map((f) => `<script>\n${f.content}\n</script>`).join('\n');

    let doc = htmlFile.content;
    // Strip local stylesheet/script link tags so bundled inline blocks don't double-404
    doc = doc.replace(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi, '');
    doc = doc.replace(/<script[^>]+src=["'][^"']+["'][^>]*><\/script>/gi, '');

    if (/<\/head>/i.test(doc)) {
      doc = doc.replace(/<\/head>/i, `${consoleBridge}\n${cssBlock}\n</head>`);
    } else {
      doc = `${consoleBridge}\n${cssBlock}\n${doc}`;
    }

    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${jsBlock}\n</body>`);
    } else {
      doc = `${doc}\n${jsBlock}`;
    }
    return doc;
  }, [project.files, refreshTick]);

  useEffect(() => {
    setConsoleLogs([]);
    const onMsg = (ev: MessageEvent) => {
      const data = ev.data as { source?: string; level?: string; text?: string } | null;
      if (data?.source === 'artdesk-preview' && typeof data.text === 'string') {
        const msgText = data.text.slice(0, 300);
        setConsoleLogs((prev) => [
          ...prev.slice(-25),
          `[${data.level === 'error' ? 'ERROR' : 'LOG'}] ${msgText}`,
        ]);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [refreshTick]);

  return (
    <div className="flex h-full flex-col border-l border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-1.5 text-[0.6875rem] dark:border-white/10">
        <span className="font-semibold text-slate-800 dark:text-slate-100">
          Sandboxed Web Preview
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Desktop viewport"
            onClick={() => setViewport('desktop')}
            className={`rounded p-1 ${viewport === 'desktop' ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400' : 'hover:bg-slate-500/10'}`}
          >
            <Monitor className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Mobile viewport"
            onClick={() => setViewport('mobile')}
            className={`rounded p-1 ${viewport === 'mobile' ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400' : 'hover:bg-slate-500/10'}`}
          >
            <Smartphone className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Refresh preview"
            onClick={onRefresh}
            className="rounded p-1 hover:bg-slate-500/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-slate-200/70 p-2 dark:bg-slate-950">
        <iframe
          key={refreshTick}
          title="NEXORA Web Preview"
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          className={`h-full rounded-lg border border-slate-300 bg-white shadow-sm transition-all dark:border-white/15 ${
            viewport === 'mobile' ? 'w-[320px] max-w-full' : 'w-full'
          }`}
        />
      </div>

      {consoleLogs.length > 0 && (
        <div className="max-h-24 overflow-y-auto border-t border-slate-200 bg-slate-950 px-3 py-1.5 font-mono-tabular text-[0.625rem] text-slate-300 dark:border-white/10">
          {consoleLogs.map((l, i) => (
            <div key={i} className={l.startsWith('[ERROR]') ? 'text-red-400' : 'text-slate-300'}>
              {l}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
