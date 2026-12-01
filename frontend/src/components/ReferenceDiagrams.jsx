import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FolderOpen, Image as ImageIcon, Plus, RefreshCw } from 'lucide-react';

// Reference diagrams of this project for one tab (Diagrams/<tab>/ in the
// project folder): the measurement chain, sensor positions, a camera layout…
// They belong to the campaign, so they are read from the project, never from
// the app. Several diagrams per tab, in file-name order.

const BUTTON = 'inline-flex items-center gap-1 rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60 disabled:opacity-50';

const formatDate = (iso) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const ReferenceDiagrams = ({ apiBaseUrl, projectPath, section, title = 'Reference Diagrams', readOnly = false, className = '' }) => {
  const [state, setState] = useState({ loading: true, error: '', folder: '', diagrams: [], ignored: [] });
  const [preview, setPreview] = useState('');
  const [message, setMessage] = useState({ tone: '', text: '' });
  const [adding, setAdding] = useState(false);
  const fileInput = useRef(null);

  const fileUrl = useCallback((path, download = false) => (
    `${apiBaseUrl}/project_artifact_file?projectPath=${encodeURIComponent(projectPath)}&path=${encodeURIComponent(path)}${download ? '&download=1' : ''}`
  ), [apiBaseUrl, projectPath]);

  const load = useCallback(async () => {
    if (!apiBaseUrl || !projectPath) return;
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    try {
      const params = new URLSearchParams({ projectPath, section });
      const res = await fetch(`${apiBaseUrl}/list_diagrams?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not list the diagrams');
      setState({ loading: false, error: '', folder: data.folder, diagrams: data.diagrams || [], ignored: data.ignored || [] });
    } catch (error) {
      setState((previous) => ({ ...previous, loading: false, error: error.message || 'Could not list the diagrams' }));
    }
  }, [apiBaseUrl, projectPath, section]);

  useEffect(() => { load(); }, [load]);

  const openFolder = async () => {
    setMessage({ tone: '', text: '' });
    try {
      const res = await fetch(`${apiBaseUrl}/open_project_item`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectPath, path: state.folder }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not open the folder');
    } catch (error) {
      setMessage({ tone: 'error', text: error.message || 'Could not open the folder' });
    }
  };

  const addFiles = async (files) => {
    if (!files?.length) return;
    setAdding(true);
    setMessage({ tone: '', text: '' });
    const added = [];
    const problems = [];
    for (const file of files) {
      const form = new FormData();
      form.append('projectPath', projectPath);
      form.append('section', section);
      form.append('file', file, file.name);
      try {
        const res = await fetch(`${apiBaseUrl}/add_diagram`, { method: 'POST', body: form });
        const data = await res.json();
        if (!res.ok || !data.success) problems.push(data.error || `Could not add ${file.name}`);
        else added.push(data.fileName);
      } catch (error) {
        problems.push(error.message || `Could not add ${file.name}`);
      }
    }
    setAdding(false);
    if (fileInput.current) fileInput.current.value = '';
    setMessage(problems.length
      ? { tone: 'error', text: problems.join(' ') }
      : { tone: 'ok', text: `Added to ${state.folder}/: ${added.join(', ')}` });
    load();
  };

  const { loading, error, folder, diagrams, ignored } = state;

  return (
    <section aria-label={title} className={`w-full rounded-xl border border-sidebar-border bg-card/60 p-4 ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <ImageIcon size={18} className="mt-0.5 text-primary" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            <p className="text-[11px] text-muted-foreground">
              From this project&apos;s folder {folder || 'Diagrams/'}/ (PDF, PNG, JPG), in file-name order; exports include them.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={load} className={BUTTON} title="Read the folder again">
            <RefreshCw size={12} /> Refresh
          </button>
          <button type="button" onClick={openFolder} className={BUTTON} disabled={!folder}>
            <FolderOpen size={12} /> Open folder
          </button>
          {!readOnly && (
            <>
              <button type="button" onClick={() => fileInput.current?.click()} className={BUTTON} disabled={adding}>
                <Plus size={12} /> {adding ? 'Adding…' : 'Add file'}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                multiple
                hidden
                onChange={(event) => addFiles([...event.target.files])}
              />
            </>
          )}
        </div>
      </div>

      {error && <p className="mb-2 text-[11px] text-destructive">{error}</p>}
      {message.text && (
        <p className={`mb-2 text-[11px] ${message.tone === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>{message.text}</p>
      )}

      {!loading && !error && diagrams.length === 0 && (
        <p className="text-[12px] text-muted-foreground">
          No diagrams in this project yet. Use Add file, or put PDF or image files in {folder}/ and click Refresh.
          Start the names with a number (01_, 02_ …) to set the order.
        </p>
      )}

      {diagrams.length > 0 && (
        <div className="space-y-2">
          {diagrams.map((item) => {
            const showing = preview === item.path;
            return (
              <div key={item.path}>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sidebar-border/60 bg-background/40 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-foreground" title={item.path}>{item.title}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {item.format}{item.modified ? ` — modified ${formatDate(item.modified)}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setPreview(showing ? '' : item.path)} className={BUTTON}>
                      {showing ? 'Hide Preview' : 'Preview'}
                    </button>
                    <a href={fileUrl(item.path)} target="_blank" rel="noreferrer" className={BUTTON}>Open {item.format}</a>
                    <a href={fileUrl(item.path, true)} download className={BUTTON}>Download</a>
                  </div>
                </div>
                {showing && (
                  <div className="mt-1 overflow-hidden rounded-lg border border-sidebar-border bg-background">
                    {item.kind === 'pdf' ? (
                      <iframe title={`Preview of ${item.title}`} src={fileUrl(item.path)} className="h-[420px] w-full" />
                    ) : (
                      <img src={fileUrl(item.path)} alt={item.title} className="mx-auto max-h-[420px] object-contain" />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {ignored.length > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Not shown (only PDF, PNG and JPG are diagrams): {ignored.join(', ')}
        </p>
      )}
    </section>
  );
};

export default ReferenceDiagrams;
