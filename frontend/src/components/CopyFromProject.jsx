import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import { readProjectRoots } from '../utils/projectRoots';

const BUTTON = 'inline-flex items-center gap-1 rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60 disabled:opacity-50';

// "Copy from another project": pick one of the other projects, then
// onPick({ path, name }) loads what is copied. Nothing is saved here.
const CopyFromProject = ({ apiBaseUrl, projectPath, label = 'Copy from another project', onPick, disabled = false }) => {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState(null);
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setOpen(true);
    setError('');
    setChosen('');
    try {
      const params = new URLSearchParams({ projectPath });
      readProjectRoots().forEach((root) => params.append('root', root));
      const res = await fetch(`${apiBaseUrl}/other_projects?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not list the projects');
      setProjects(data.projects || []);
    } catch (err) {
      setError(err.message || 'Could not list the projects');
    }
  };

  const pick = async () => {
    const project = (projects || []).find((item) => item.path === chosen);
    if (!project) return;
    setBusy(true);
    setError('');
    try {
      await onPick(project);
      setOpen(false);
    } catch (err) {
      setError(err.message || 'Could not copy');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={start} className={BUTTON} disabled={disabled}>
        <Copy size={12} /> {label}
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Project to copy from"
        value={chosen}
        onChange={(event) => setChosen(event.target.value)}
        className="max-w-[22rem] rounded border border-sidebar-border bg-background px-2 py-1 text-[12px] text-foreground"
      >
        <option value="">{projects === null ? 'Loading projects…' : projects.length ? 'Choose a project…' : 'No other projects found'}</option>
        {(projects || []).map((item) => (
          <option key={item.path} value={item.path}>{item.group ? `${item.group} / ${item.name}` : item.name}</option>
        ))}
      </select>
      <button type="button" onClick={pick} className={BUTTON} disabled={!chosen || busy}>{busy ? 'Copying…' : 'Copy'}</button>
      <button type="button" onClick={() => setOpen(false)} className={BUTTON}>Cancel</button>
      {error && <span className="text-[11px] text-destructive">{error}</span>}
    </div>
  );
};

export default CopyFromProject;
