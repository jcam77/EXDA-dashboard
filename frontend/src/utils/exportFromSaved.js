// Export a report from the data saved in the project (not from a page's
// state), for the archive check (roadmap 9f). Same export routes as the tabs.

const getJson = async (url) => {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || data?.success === false) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
};

const loaders = {
  metadata: async () => ({ route: 'export_metadata_report_artifact', body: {} }),
  daq: async (base, q) => {
    const d = await getJson(`${base}/get_daq_systems?${q}`);
    return { route: 'export_daq_artifact', body: { daqSystems: d.daqSystems || [] } };
  },
  sensors: async (base, q) => {
    const d = await getJson(`${base}/get_sensors_mapping?${q}`);
    const mappingsByGroup = d.mappingsByGroup || {};
    return { route: 'export_sensors_mapping_artifact', body: { mappingsByGroup, groupNotes: d.groupNotes || {}, groupNames: Object.keys(mappingsByGroup) } };
  },
  cameras: async (base, q) => {
    const d = await getJson(`${base}/get_cameras_mapping?${q}`);
    const mappingsByGroup = d.mappingsByGroup || {};
    return { route: 'export_cameras_mapping_artifact', body: { mappingsByGroup, groupNotes: d.groupNotes || {}, groupNames: Object.keys(mappingsByGroup) } };
  },
  gas: async (base, q) => {
    const d = await getJson(`${base}/get_gas_mixing?${q}`);
    return { route: 'export_gas_mixing_artifact', body: { records: d.records || [], verificationMeta: d.verificationMeta } };
  },
  plan: async (base, q) => {
    const d = await getJson(`${base}/get_project_state?${q}`);
    if (!d.plan) throw new Error('No experiment plan could be read.');
    return {
      route: 'export_plan_artifact',
      body: { planName: d.plan.planName || (d.planFile || '').replace(/\.json$/i, ''), planMeta: d.plan.meta || {}, experiments: d.plan.experiments || [] },
    };
  },
};

export const exportFromSaved = async (apiBaseUrl, projectPath, kind, format) => {
  const load = loaders[kind];
  if (!load) throw new Error(`Unknown report: ${kind}`);
  const q = new URLSearchParams({ projectPath }).toString();
  const { route, body } = await load(apiBaseUrl, q);
  const res = await fetch(`${apiBaseUrl}/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectPath, format, ...body }),
  });
  const data = await res.json();
  if (!res.ok || !data?.success) throw new Error(data?.error || `Export failed (${res.status})`);
  return data.path;
};

// Reports that need exporting before archiving: missing or outdated.
export const reportsToExport = (check) => (check?.reports || []).filter((r) => r.state !== 'ok');
