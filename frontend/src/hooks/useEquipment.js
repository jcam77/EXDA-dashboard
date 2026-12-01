import { useCallback, useEffect, useState } from 'react';
import { baseVersionFor, isStoreConflict, rememberVersion, FILE_KINDS } from '../utils/fileVersions';

// The project's Equipment & Setup list (Reports/equipment.json); null until started.
export const useEquipment = (apiBaseUrl, projectPath) => {
  const [state, setState] = useState({ loading: true, error: '', equipment: null, standardGroups: [] });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!apiBaseUrl || !projectPath) {
      setState({ loading: false, error: '', equipment: null, standardGroups: [] });
      return;
    }
    setState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const res = await fetch(`${apiBaseUrl}/get_equipment?projectPath=${encodeURIComponent(projectPath)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not load the equipment list');
      rememberVersion(projectPath, FILE_KINDS.equipment, data.version);
      setState({ loading: false, error: '', equipment: data.equipment, standardGroups: data.standardGroups || [] });
    } catch (error) {
      // A network error here usually means the backend is older than this page (not restarted after an update).
      const unreachable = error instanceof TypeError;
      setState((prev) => ({
        ...prev,
        loading: false,
        error: unreachable
          ? 'Could not reach the EXDA backend for the equipment list. If EXDA was just updated, close and start it again.'
          : (error.message || 'Could not load the equipment list'),
      }));
    }
  }, [apiBaseUrl, projectPath]);

  useEffect(() => { load(); }, [load]);

  // Returns { ok: true } or { ok: false, error, conflict }.
  const save = useCallback(async (equipment) => {
    setSaving(true);
    try {
      const res = await fetch(`${apiBaseUrl}/save_equipment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectPath, equipment, baseVersion: baseVersionFor(projectPath, FILE_KINDS.equipment) }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { ok: false, error: data.error || 'Could not save the equipment list', conflict: isStoreConflict(res, data) };
      }
      rememberVersion(projectPath, FILE_KINDS.equipment, data.version);
      setState((prev) => ({ ...prev, error: '', equipment: data.equipment }));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message || 'Could not save the equipment list', conflict: false };
    } finally {
      setSaving(false);
    }
  }, [apiBaseUrl, projectPath]);

  return { ...state, saving, reload: load, save };
};

export default useEquipment;
