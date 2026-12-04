import { useEffect, useRef, useState } from 'react';
import { getMode } from '../lib/prefs';

type Monaco = typeof import('monaco-editor/editor/editor.api');

/**
 * Monaco editor for Python, loaded lazily. Until it loads (or if it fails), a plain textarea is shown, so the
 * page always works and stays usable with a screen reader.
 */
export function CodeEditor({ value, onChange, label, onRun }: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  /** Ctrl/Cmd + Enter */
  onRun?: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editorRef = useRef<ReturnType<Monaco['editor']['create']> | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const latest = useRef({ onChange, onRun });
  latest.current = { onChange, onRun };

  useEffect(() => {
    let disposed = false;
    import('../runner/monacoSetup').then(({ monaco }) => {
      if (disposed || !host.current) return;
      const editor = monaco.editor.create(host.current, {
        value,
        language: 'python',
        theme: getMode() === 'night' ? 'vs-dark' : 'vs',
        ariaLabel: label,
        automaticLayout: true,
        minimap: { enabled: false },
        fontSize: 14,
        tabSize: 4,
        insertSpaces: true,
        scrollBeyondLastLine: false,
        wordWrap: 'on',
      });
      editor.onDidChangeModelContent(() => latest.current.onChange(editor.getValue()));
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => latest.current.onRun?.());
      editorRef.current = editor;
      setStatus('ready');
    }).catch(() => setStatus('fallback'));
    return () => { disposed = true; editorRef.current?.dispose(); editorRef.current = null; };
    // The editor is created once; later value changes come from the editor itself or from `reset` below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Replace the content when the parent sets a different value (for example "Reset to starter code").
  useEffect(() => {
    const ed = editorRef.current;
    if (ed && ed.getValue() !== value) ed.setValue(value);
  }, [value]);

  return (
    <div>
      <div
        ref={host}
        className={status === 'ready' ? 'h-80 overflow-hidden rounded-xl border border-line' : 'hidden'}
        data-testid="code-editor"
      />
      {status !== 'ready' && (
        <label className="block">
          <span className="sr-only">{label}</span>
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') onRun?.(); }}
            rows={14}
            spellCheck={false}
            className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-sm"
          />
          {status === 'fallback' && <span className="text-sm text-muted">The rich editor could not load; this plain editor works the same.</span>}
        </label>
      )}
    </div>
  );
}
