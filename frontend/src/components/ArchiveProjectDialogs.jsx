import React, { useCallback, useEffect, useState } from 'react';
import { Archive, ArchiveRestore, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import ModalPortal from './ModalPortal';
import { exportFromSaved, reportsToExport } from '../utils/exportFromSaved';

const BUTTON = 'rounded border px-3 py-1.5 text-xs font-semibold disabled:opacity-50';
const STATE_TEXT = { ok: 'up to date', missing: 'missing', outdated: 'outdated' };

const Shell = ({ icon, title, onClose, children }) => (
  <ModalPortal>
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 px-4">
      <div role="dialog" aria-label={title} className="relative flex max-h-[85vh] w-[640px] max-w-full flex-col gap-4 overflow-y-auto rounded-xl border border-border bg-card p-6 text-foreground shadow-sm">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"><X size={20} /></button>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/15 text-primary">{icon}</div>
          <h3 className="text-lg font-bold">{title}</h3>
        </div>
        {children}
      </div>
    </div>
  </ModalPortal>
);

// "Archive project?" with the check of reports and runs (roadmap 9f).
export const ArchiveProjectDialog = ({ apiBaseUrl, projectPath, projectName, onCancel, onArchived }) => {
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`${apiBaseUrl}/archive_check?projectPath=${encodeURIComponent(projectPath)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'The archive check failed.');
      setCheck(data);
    } catch (err) {
      setError(err.message || 'The archive check failed.');
    }
  }, [apiBaseUrl, projectPath]);

  useEffect(() => { load(); }, [load]);

  const exportMissing = async () => {
    setBusy('export');
    setError('');
    const failures = [];
    for (const report of reportsToExport(check)) {
      try {
        await exportFromSaved(apiBaseUrl, projectPath, report.kind, report.format);
      } catch (err) {
        failures.push(`${report.label} ${report.format.toUpperCase()}: ${err.message}`);
      }
    }
    if (failures.length) setError(`Not exported: ${failures.join('; ')}`);
    await load();
    setBusy('');
  };

  const archive = async () => {
    setBusy('archive');
    setError('');
    try {
      const res = await fetch(`${apiBaseUrl}/update_project_status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectPath, status: 'archived' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not archive the project.');
      onArchived(data.status);
    } catch (err) {
      setError(err.message || 'Could not archive the project.');
      setBusy('');
    }
  };

  const reports = check?.reports || [];
  const byLabel = reports.reduce((acc, r) => ({ ...acc, [r.label]: { ...(acc[r.label] || {}), [r.format]: r } }), {});
  const toExport = reportsToExport(check);
  const openRuns = check?.runs?.open || [];
  const missingRuns = check?.runs?.missingMetadata || [];
  const warnings = check ? toExport.length + openRuns.length + missingRuns.length : 0;

  return (
    <Shell icon={<Archive size={20} />} title={`Archive ${projectName || 'project'}?`} onClose={onCancel}>
      <p className="text-sm text-muted-foreground">
        An archived project is read-only: nothing can be changed until someone unarchives it, with their name and a reason.
        Check that the campaign is complete first.
      </p>
      {!check && !error && <p className="text-sm text-muted-foreground">Checking reports and runs…</p>}
      {check && (
        <>
          <div>
            <div className="mb-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Reports</div>
            <table className="w-full text-xs" aria-label="Reports">
              <thead>
                <tr className="border-b border-border text-left text-[11px] text-muted-foreground"><th className="py-1">Export</th><th className="py-1">PDF</th><th className="py-1">CSV</th></tr>
              </thead>
              <tbody>
                {Object.entries(byLabel).map(([label, formats]) => (
                  <tr key={label} className="border-b border-border/50">
                    <td className="py-1.5 font-semibold">{label}</td>
                    {['pdf', 'csv'].map((fmt) => {
                      const r = formats[fmt];
                      const ok = r?.state === 'ok';
                      return (
                        <td key={fmt} className={`py-1.5 ${ok ? 'text-success' : 'text-warning'}`}
                          title={r?.latestFile ? `${r.latestFile}${r.dataChangedAt ? `; data changed ${r.dataChangedAt}` : ''}` : 'No export yet'}>
                          {ok ? <CheckCircle2 size={12} className="mr-1 inline" /> : <AlertTriangle size={12} className="mr-1 inline" />}
                          {STATE_TEXT[r?.state] || '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-[11px] text-muted-foreground">Outdated: the data changed after the latest export.</p>
          </div>
          <div>
            <div className="mb-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Runs ({check.runs?.total || 0})</div>
            {openRuns.length === 0 && missingRuns.length === 0 ? (
              <p className="text-xs text-success"><CheckCircle2 size={12} className="mr-1 inline" />All runs are done or canceled, with their metadata.</p>
            ) : (
              <ul className="space-y-1 text-xs text-warning">
                {openRuns.length > 0 && <li><AlertTriangle size={12} className="mr-1 inline" />{openRuns.length} still open: {openRuns.join(', ')}</li>}
                {missingRuns.length > 0 && <li><AlertTriangle size={12} className="mr-1 inline" />{missingRuns.length} with missing metadata: {missingRuns.join(', ')}</li>}
              </ul>
            )}
          </div>
        </>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className={`${BUTTON} border-border text-foreground hover:bg-muted`}>Cancel</button>
        {toExport.length > 0 && (
          <button type="button" onClick={exportMissing} disabled={!!busy} className={`${BUTTON} border-primary/40 bg-primary/10 text-primary hover:bg-primary/20`}>
            {busy === 'export' ? 'Exporting…' : `Export ${toExport.length} missing or outdated report${toExport.length === 1 ? '' : 's'} now`}
          </button>
        )}
        <button type="button" onClick={archive} disabled={!check || !!busy}
          className={`${BUTTON} ${warnings ? 'border-warning/50 bg-warning/10 text-warning hover:bg-warning/20' : 'border-primary/40 bg-primary/15 text-primary hover:bg-primary/25'}`}>
          {busy === 'archive' ? 'Archiving…' : warnings ? `Archive anyway (${warnings} warning${warnings === 1 ? '' : 's'})` : 'Archive'}
        </button>
      </div>
    </Shell>
  );
};

// Unarchive: back to Active only with a name and a reason (recorded).
export const UnarchiveProjectDialog = ({ apiBaseUrl, projectPath, projectName, archivedAt, targetStatus = 'active', onCancel, onUnarchived }) => {
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = name.trim() && reason.trim();

  const unarchive = async () => {
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`${apiBaseUrl}/update_project_status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectPath, status: targetStatus, unarchivedBy: name.trim(), reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not unarchive the project.');
      onUnarchived(data.status);
    } catch (err) {
      setError(err.message || 'Could not unarchive the project.');
      setBusy(false);
    }
  };

  return (
    <Shell icon={<ArchiveRestore size={20} />} title={`Unarchive ${projectName || 'project'}?`} onClose={onCancel}>
      <p className="text-sm text-muted-foreground">
        {archivedAt ? `Archived on ${String(archivedAt).slice(0, 10)}. ` : ''}
        The project becomes {targetStatus === 'planning' ? 'Planning' : 'Active'} and can be changed again. Your name and the reason are kept in the project&apos;s archive history.
      </p>
      <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
        Your name (required)
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Your name"
          className="rounded border border-border bg-background px-2 py-1.5 text-sm font-normal text-foreground outline-none focus:border-primary" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
        Reason (required)
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} aria-label="Reason"
          placeholder="e.g. late calibration certificate to add; correction of a gas-mixing value"
          className="rounded border border-border bg-background px-2 py-1.5 text-sm font-normal text-foreground outline-none focus:border-primary" />
      </label>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={`${BUTTON} border-border text-foreground hover:bg-muted`}>Cancel</button>
        <button type="button" onClick={unarchive} disabled={!ready || busy}
          className={`${BUTTON} border-primary/40 bg-primary/15 text-primary hover:bg-primary/25`}>
          {busy ? 'Unarchiving…' : 'Unarchive'}
        </button>
      </div>
    </Shell>
  );
};
