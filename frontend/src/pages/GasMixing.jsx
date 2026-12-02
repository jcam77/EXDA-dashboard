import React, { useEffect, useMemo, useState } from 'react';
import PageHeader from '../components/PageHeader';
import ReferenceDiagrams from '../components/ReferenceDiagrams';
import { FlaskConical, Beaker, ClipboardCheck, Gauge, RefreshCw, Save, Trash2 } from 'lucide-react';
import { getBackendBaseUrl } from '../utils/backendUrl';
import { EXDA_DISPLAY_TIME_ZONE, formatExdaClock, formatExdaDateTime } from '../utils/timezone';
import UnifiedModal from '../components/UnifiedModal';
import ExportFormatButtons from '../components/ExportFormatButtons';
import { useAppDialog } from '../hooks/useAppDialog';
import { baseVersionFor, rememberVersion, FILE_KINDS } from '../utils/fileVersions';
import {
  KELVIN_OFFSET,
  PRESSURE_UNITS,
  applyDosageModel,
  buildCalcRequest,
  celsiusToKelvin,
  dosageModelsDiffer,
  fillTimeFields,
  findInputMismatches,
  fromPa,
  geometryForDraft,
  STANDARD_T_C,
  kelvinToCelsiusString,
  normalizeDosageModel,
  parseFiniteNumber,
  planP0ToPa,
  pressureRangeWarning,
  recordDosageModel,
  savedRecordResults,
  toPa,
} from '../utils/gasMixing';
import { formatTempC, formatTempK } from '../utils/formatting';

const RUN_NAME_ORDER_RE = /^(.*)-(\d+)(?:-([Rr])(\d+))?$/;

const parseRunNameOrder = (runName) => {
  const cleanName = String(runName || '').trim();
  const match = cleanName.match(RUN_NAME_ORDER_RE);
  if (!match) {
    return {
      group: cleanName,
      runNumber: Number.POSITIVE_INFINITY,
      repetitionNumber: -1,
      raw: cleanName,
    };
  }
  return {
    group: String(match[1] || '').trim(),
    runNumber: Number.parseInt(match[2], 10),
    repetitionNumber: match[4] ? Number.parseInt(match[4], 10) : -1,
    raw: cleanName,
  };
};

const compareRunNames = (leftName, rightName) => {
  const left = parseRunNameOrder(leftName);
  const right = parseRunNameOrder(rightName);

  const groupCompare = left.group.localeCompare(right.group, undefined, { numeric: true, sensitivity: 'base' });
  if (groupCompare !== 0) return groupCompare;
  if (left.runNumber !== right.runNumber) return left.runNumber - right.runNumber;
  if (left.repetitionNumber !== right.repetitionNumber) return left.repetitionNumber - right.repetitionNumber;
  return left.raw.localeCompare(right.raw, undefined, { numeric: true, sensitivity: 'base' });
};

const firstNonBlank = (...values) => {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }
  return '';
};
const formatKelvinPreview = (kelvinValue) => {
  if (!Number.isFinite(kelvinValue)) return '-';
  return `${kelvinValue.toFixed(2)} K`;
};

const formatTempCWithK = (celsiusValue, kelvinValue) => {
  const celsius = parseFiniteNumber(celsiusValue);
  const kelvin = parseFiniteNumber(kelvinValue);
  if (celsius !== null && kelvin !== null) {
    return `${formatTempC(celsius)} (${formatTempK(kelvin)} K)`;
  }
  if (celsius !== null) {
    return `${formatTempC(celsius)} (${formatTempK(celsius + KELVIN_OFFSET)} K)`;
  }
  if (kelvin !== null) {
    return `${formatTempC(kelvin - KELVIN_OFFSET)} (${formatTempK(kelvin)} K)`;
  }
  return '-';
};

const recordKey = (groupName, runName) => `${String(groupName || '').trim()}::${String(runName || '').trim()}`;
const pickMetaValue = (meta, keys = []) => {
  const source = meta && typeof meta === 'object' ? meta : {};
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }
  return '';
};

const formatResultValue = (value, maxDecimals = 3) => {
  const numeric = Number.parseFloat(String(value ?? '').trim());
  if (!Number.isFinite(numeric)) return '-';
  return numeric.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
};

const formatResultFixed = (value, decimals = 2) => {
  const numeric = Number.parseFloat(String(value ?? '').trim());
  if (!Number.isFinite(numeric)) return '-';
  return numeric.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

const getRecordChamberVolumeL = (item) => {
  const fromLiters = Number.parseFloat(String(item?.vChamberL ?? '').trim());
  if (Number.isFinite(fromLiters)) return fromLiters;
  const fromM3 = Number.parseFloat(String(item?.vChamberCorrectedM3 ?? '').trim());
  if (Number.isFinite(fromM3)) return fromM3 * 1000.0;
  return Number.NaN;
};

const isRecordCorrectionApplied = (item) =>
  String(item?.calibrationApplied || '').trim().toLowerCase() === 'yes';

const getRecordEstimatedH2MassG = (item) => {
  const direct = parseFiniteNumber(item?.mH2EstimatedG);
  if (direct !== null) return direct;
  const fromResults = parseFiniteNumber(item?.results?.m_H2_injected_g);
  if (fromResults !== null) return fromResults;
  // Legacy records stored the uncorrected estimate in mH2InjectedG before calibration existed.
  if (!isRecordCorrectionApplied(item)) return parseFiniteNumber(item?.mH2InjectedG);
  return null;
};

const hasNonZeroValue = (value) => {
  const numeric = parseFiniteNumber(value);
  return numeric !== null && Math.abs(numeric) > 1e-12;
};

const GasMixingPage = ({ projectPath, experiments = [], readOnly = false }) => {
  const apiBaseUrl = getBackendBaseUrl();

  const [records, setRecords] = useState([]);
  const [verificationMeta, setVerificationMeta] = useState({
    isMatlabVerified: false,
    verificationRefFileA: 'scripts/GasMixingVerificationFiles/H2_MFC_Fill_Calculator_v000.m',
    verificationRefFileB: 'scripts/GasMixingVerificationFiles/AuxFcn_H2_MFC_FillCalculator_000.m',
  });
  const [selectedGroup, setSelectedGroup] = useState('');
  const [selectedRunName, setSelectedRunName] = useState('');
  const [draft, setDraft] = useState({
    targetVol: '',
    relativeHumidityPct: '',
    pChamberPa: '',
    tChamberC: '',
    mfcFlowSlpm: '',
    // Chamber geometry and volume corrections: never assumed (F17), see geometryForDraft.
    lM: '',
    wM: '',
    hM: '',
    volPipesM3: '',
    hotwireAssemblyM3: '',
    weldedPartsM3: '',
    boltsM3: '',
    tStdC: STANDARD_T_C,
    pStdPa: '101325',
    ru: '8.314462618',
    mH2: '2.01588e-3',
    notes: '',
  });
  const [baseResults, setBaseResults] = useState(null);
  // Where the geometry shown came from: { kind: 'record' | 'copied' | 'none', runName, savedAt }.
  const [geometrySource, setGeometrySource] = useState({ kind: 'none' });
  // 'record': results loaded from a saved record; 'calculation': from Calculate.
  const [resultsSource, setResultsSource] = useState(null);
  // Pressure is entered in an explicitly chosen unit; draft.pChamberPa is always Pa.
  const [pressureUnit, setPressureUnit] = useState('Pa');
  const [pressureInput, setPressureInput] = useState('');
  const [dosageModel, setDosageModel] = useState(() => normalizeDosageModel({ enabled: false, modelType: 'linear_targetVol_to_mass', targetBasis: 'fraction_0_1', a: '', b: '0', notes: '' }));
  const [showAdvancedConstants, setShowAdvancedConstants] = useState(false);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [busyFormat, setBusyFormat] = useState('');
  const [status, setStatus] = useState('');
  const [checkReport, setCheckReport] = useState(null);
  const [isChecking, setIsChecking] = useState(false);
  const { dialogModal, setDialogModal, showAlert, showConfirm } = useAppDialog();
  const visibleCorrectionColumns = useMemo(() => ({
    hotwire: records.some((item) => hasNonZeroValue(item?.hotwireAssemblyM3)),
    welded: records.some((item) => hasNonZeroValue(item?.weldedPartsM3)),
    bolts: records.some((item) => hasNonZeroValue(item?.boltsM3)),
  }), [records]);
  const savedRecordsColumnCount = 18
    + Number(visibleCorrectionColumns.hotwire)
    + Number(visibleCorrectionColumns.welded)
    + Number(visibleCorrectionColumns.bolts);

  const groupedRuns = useMemo(() => {
    const sorted = [...(Array.isArray(experiments) ? experiments : [])].sort((a, b) =>
      compareRunNames(a?.name, b?.name),
    );
    const map = {};
    sorted.forEach((exp) => {
      const runName = String(exp?.name || '').trim();
      if (!runName) return;
      const parsed = parseRunNameOrder(runName);
      const groupName = parsed.group || 'GENERAL';
      if (!map[groupName]) map[groupName] = [];
      map[groupName].push(exp);
    });
    return map;
  }, [experiments]);

  const groupNames = useMemo(
    () => Object.keys(groupedRuns).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })),
    [groupedRuns],
  );

  const selectedRuns = useMemo(() => groupedRuns[selectedGroup] || [], [groupedRuns, selectedGroup]);
  const selectedExperiment = useMemo(
    () => selectedRuns.find((item) => String(item?.name || '') === String(selectedRunName || '')) || null,
    [selectedRuns, selectedRunName],
  );

  const currentSavedRecord = useMemo(
    () => records.find((item) => recordKey(item?.group, item?.runName) === recordKey(selectedGroup, selectedRunName)) || null,
    [records, selectedGroup, selectedRunName],
  );
  const planTargetVol = useMemo(() => {
    const meta = selectedExperiment?.meta || {};
    return String(pickMetaValue(meta, ['h2', 'H2', 'h2Vol', 'h2_vol', 'h2Percent', 'h2_percent'])).trim();
  }, [selectedExperiment]);
  const planPressurePa = useMemo(() => {
    const meta = selectedExperiment?.meta || {};
    return planP0ToPa(pickMetaValue(meta, ['p0', 'P0', 'p_0']));
  }, [selectedExperiment]);

  // Saved records are shown with their own stored a, b and saved values (item 5).
  const viewingSavedRecord = resultsSource === 'record' && Boolean(currentSavedRecord?.results);
  const effectiveDosageModel = useMemo(
    () => (viewingSavedRecord ? recordDosageModel(currentSavedRecord) : dosageModel),
    [viewingSavedRecord, currentSavedRecord, dosageModel],
  );
  const results = useMemo(
    () => (viewingSavedRecord
      ? savedRecordResults(currentSavedRecord)
      : applyDosageModel(baseResults, draft.targetVol, dosageModel)),
    [viewingSavedRecord, currentSavedRecord, baseResults, draft.targetVol, dosageModel],
  );
  const savedModelDiffersFromGlobal = viewingSavedRecord
    && (effectiveDosageModel.enabled || dosageModel.enabled)
    && dosageModelsDiffer(effectiveDosageModel, dosageModel);

  // Results are only valid for the exact inputs they were calculated with (item 1).
  const staleMismatches = useMemo(
    () => findInputMismatches(draft, baseResults),
    [draft, baseResults],
  );
  const resultsAreStale = Boolean(baseResults) && staleMismatches.length > 0;
  const pressureWarning = pressureRangeWarning(draft.pChamberPa);

  const setPressureFromInput = (value, unit = pressureUnit) => {
    setPressureInput(value);
    const pa = unit === 'Pa' ? String(value ?? '').trim() : toPa(value, unit);
    setDraft((prev) => ({ ...prev, pChamberPa: pa === null ? '' : String(pa) }));
  };
  const changePressureUnit = (nextUnit) => {
    setPressureUnit(nextUnit);
    setPressureInput(fromPa(draft.pChamberPa, nextUnit));
  };

  useEffect(() => {
    if (!groupNames.length) {
      setSelectedGroup('');
      setSelectedRunName('');
      return;
    }
    if (!selectedGroup || !groupNames.includes(selectedGroup)) {
      setSelectedGroup(groupNames[0]);
    }
  }, [groupNames, selectedGroup]);

  useEffect(() => {
    const runs = groupedRuns[selectedGroup] || [];
    if (!runs.length) {
      setSelectedRunName('');
      return;
    }
    const names = runs.map((item) => String(item?.name || '').trim()).filter(Boolean);
    if (!selectedRunName || !names.includes(selectedRunName)) {
      setSelectedRunName(names[0]);
    }
  }, [groupedRuns, selectedGroup, selectedRunName]);

  useEffect(() => {
    let cancelled = false;
    const loadState = async () => {
      if (!projectPath) {
        if (!cancelled) {
          setRecords([]);
          setStatus('');
        }
        return;
      }
      try {
        const response = await fetch(`${apiBaseUrl}/get_gas_mixing?projectPath=${encodeURIComponent(projectPath)}`);
        const payload = await response.json();
        if (!response.ok || !payload?.success) {
          throw new Error(payload?.error || 'Failed to load gas mixing state');
        }
        if (cancelled) return;
        rememberVersion(projectPath, FILE_KINDS.gas, payload.version);
        const loadedRecords = Array.isArray(payload?.records) ? payload.records : [];
        setRecords(loadedRecords);
        const loadedVerification = payload?.verificationMeta && typeof payload.verificationMeta === 'object'
          ? payload.verificationMeta
          : {};
        const loadedDosageModel = normalizeDosageModel(payload?.dosageModel);
        setVerificationMeta({
          isMatlabVerified: Boolean(loadedVerification?.isMatlabVerified),
          verificationRefFileA: String(loadedVerification?.verificationRefFileA || loadedVerification?.verificationRefFile || 'scripts/GasMixingVerificationFiles/H2_MFC_Fill_Calculator_v000.m'),
          verificationRefFileB: String(loadedVerification?.verificationRefFileB || 'scripts/GasMixingVerificationFiles/AuxFcn_H2_MFC_FillCalculator_000.m'),
        });
        setDosageModel(loadedDosageModel);
        if (payload?.selectedGroup) setSelectedGroup(String(payload.selectedGroup));
        if (payload?.selectedRunName) setSelectedRunName(String(payload.selectedRunName));
      } catch (err) {
        if (!cancelled) setStatus(`Load error: ${err?.message || 'Unknown error'}`);
      }
    };
    loadState();
    return () => { cancelled = true; };
  }, [apiBaseUrl, projectPath]);

  useEffect(() => {
    const meta = selectedExperiment?.meta || {};
    const fallbackTarget = String(pickMetaValue(meta, ['h2', 'H2', 'h2Vol', 'h2_vol', 'h2Percent', 'h2_percent'])).trim();
    const fallbackPressurePa = planP0ToPa(pickMetaValue(meta, ['p0', 'P0', 'p_0']));
    const fromRecord = currentSavedRecord || {};
    const geometry = geometryForDraft(currentSavedRecord, records);
    setGeometrySource(geometry.source);
    const initialPressurePa = String(fromRecord?.pChamberPa ?? fallbackPressurePa ?? '');

    setPressureUnit('Pa');
    setPressureInput(initialPressurePa);
    setDraft({
      targetVol: String(fromRecord?.targetVol ?? fallbackTarget ?? ''),
      relativeHumidityPct: String(fromRecord?.relativeHumidityPct ?? ''),
      pChamberPa: initialPressurePa,
      // No default temperature: blank unless recorded.
      tChamberC: String(firstNonBlank(
        fromRecord?.tChamberC,
        kelvinToCelsiusString(fromRecord?.tChamberK),
      )),
      mfcFlowSlpm: String(fromRecord?.mfcFlowSlpm ?? ''),
      ...geometry.values,
      tStdC: String(firstNonBlank(
        fromRecord?.tStdC,
        kelvinToCelsiusString(fromRecord?.tStdK),
        // Documented standard-condition constant (not a measurement): 25 °C.
        STANDARD_T_C,
      )),
      pStdPa: String(fromRecord?.pStdPa ?? '101325'),
      ru: String(fromRecord?.ru ?? '8.314462618'),
      mH2: String(fromRecord?.mH2 ?? '2.01588e-3'),
      notes: String(fromRecord?.notes ?? ''),
    });
    setBaseResults(fromRecord?.results || null);
    setResultsSource(fromRecord?.results ? 'record' : null);
    // records: a run chosen before the records loaded still gets the copied geometry.
  }, [selectedExperiment, currentSavedRecord, records]);

  const calculateInBackend = async () => {
    if (!selectedGroup || !selectedRunName) {
      setStatus('Select a group and run first.');
      return;
    }
    const requiredInputs = [
      ['Target H2 Vol %', draft.targetVol],
      ['MFC Setpoint (SLPM)', draft.mfcFlowSlpm],
      ['Chamber Pressure Pchamber', draft.pChamberPa],
      ['Chamber Temperature Tchamber (°C)', draft.tChamberC],
      ['Length L (m)', draft.lM],
      ['Width W (m)', draft.wM],
      ['Height H (m)', draft.hM],
      ['Pipes (m³)', draft.volPipesM3],
      ['Hotwire Assembly (m³)', draft.hotwireAssemblyM3],
      ['Welded Parts (m³)', draft.weldedPartsM3],
      ['Bolts (m³)', draft.boltsM3],
    ];
    for (const [label, value] of requiredInputs) {
      if (String(value ?? '').trim() === '') {
        setStatus(`Calculation failed: ${label} is required.`);
        return;
      }
      const numeric = parseFiniteNumber(value);
      if (numeric === null) {
        setStatus(`Calculation failed: ${label} must be numeric.`);
        return;
      }
    }
    if ((parseFiniteNumber(draft.mfcFlowSlpm) ?? 0) <= 0) {
      setStatus('Calculation failed: MFC Setpoint (SLPM) must be greater than zero.');
      return;
    }
    setIsCalculating(true);
    setStatus('');
    try {
      const res = await fetch(`${apiBaseUrl}/calculate_gas_mix`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...buildCalcRequest(draft),
          group: selectedGroup,
          runName: selectedRunName,
          projectPath,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Calculation failed (${res.status})`);
      }
      setBaseResults(data.results || null);
      setResultsSource('calculation');
      setStatus(pressureWarning ? `Calculation completed. Warning: ${pressureWarning}` : 'Calculation completed.');
    } catch (err) {
      setStatus(`Calculation failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsCalculating(false);
    }
  };

  const saveGasState = async (nextRecords, groupOverride = selectedGroup, runOverride = selectedRunName) => {
    if (!projectPath) {
      setStatus('No project selected.');
      return { success: false };
    }
    setIsSaving(true);
    try {
      const response = await fetch(`${apiBaseUrl}/save_gas_mixing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectPath,
          selectedGroup: groupOverride,
          selectedRunName: runOverride,
          records: nextRecords,
          verificationMeta,
          dosageModel,
          baseVersion: baseVersionFor(projectPath, FILE_KINDS.gas),
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || 'Could not save gas mixing state');
      }
      rememberVersion(projectPath, FILE_KINDS.gas, payload.version);
      setStatus(`Saved (${formatExdaClock(new Date())} ${EXDA_DISPLAY_TIME_ZONE})`);
      return { success: true, path: payload.path };
    } catch (err) {
      setStatus(`Save failed: ${err?.message || 'Unknown error'}`);
      return { success: false };
    } finally {
      setIsSaving(false);
    }
  };

  const saveVerificationMeta = async () => {
    const result = await saveGasState(records);
    if (result?.success) {
      setStatus(`Verification metadata saved (${formatExdaClock(new Date())} ${EXDA_DISPLAY_TIME_ZONE})`);
    }
  };

  const saveCurrentRecord = async () => {
    if (!selectedGroup || !selectedRunName) {
      setStatus('Select a group and run first.');
      return;
    }
    // Never save results that do not belong to the inputs on screen (item 1).
    if (!baseResults) {
      setStatus('Save blocked: no calculation results. Press Calculate before saving.');
      await showAlert({
        title: 'Save Blocked',
        content: 'There are no calculation results for these inputs. Press Calculate before saving.',
        type: 'error',
      });
      return;
    }
    if (resultsAreStale) {
      const details = staleMismatches
        .map((m) => `${m.label}: used ${m.used ?? '(missing)'}${m.unit ? ` ${m.unit}` : ''}, now ${m.current ?? '(blank)'}${m.unit ? ` ${m.unit}` : ''}`)
        .join('\n');
      setStatus('Save blocked: inputs changed since last calculation — recalculate before saving.');
      await showAlert({
        title: 'Inputs Changed Since Last Calculation',
        content: `Recalculate before saving.\n\n${details}`,
        type: 'error',
      });
      return;
    }

    const nowStamp = new Date().toISOString();
    const usedInputs = baseResults?.inputs || {};
    const scalar = (value) => (Array.isArray(value) ? value[0] : value);
    const estimatedH2MassG = results?.m_H2_injected_g;
    const nextRecord = {
      group: selectedGroup,
      runName: selectedRunName,
      targetVol: String(draft.targetVol || '').trim(),
      relativeHumidityPct: String(draft.relativeHumidityPct || '').trim(),
      pChamberPa: String(draft.pChamberPa || '').trim(),
      tChamberC: String(draft.tChamberC || '').trim(),
      // Exactly the K used by the calculation (not re-derived or kept from an older save).
      tChamberK: String(scalar(usedInputs.T_chamber_K) ?? ''),
      mfcFlowSlpm: String(draft.mfcFlowSlpm || '').trim(),
      lM: String(draft.lM || '').trim(),
      wM: String(draft.wM || '').trim(),
      hM: String(draft.hM || '').trim(),
      volPipesM3: String(draft.volPipesM3 || '').trim(),
      hotwireAssemblyM3: String(draft.hotwireAssemblyM3 || '').trim(),
      weldedPartsM3: String(draft.weldedPartsM3 || '').trim(),
      boltsM3: String(draft.boltsM3 || '').trim(),
      tStdC: String(draft.tStdC || '').trim(),
      tStdK: String(scalar(usedInputs.T_std_K) ?? ''),
      pStdPa: String(draft.pStdPa || '').trim(),
      ru: String(draft.ru || '').trim(),
      mH2: String(draft.mH2 || '').trim(),
      mH2EstimatedG: String(estimatedH2MassG ?? ''),
      mH2CorrectedG: String(results?.correction?.applied ? results?.correction?.correctedMassG : (results?.m_H2_injected_g ?? '')),
      mH2InjectedG: String(results?.correction?.applied ? results?.correction?.correctedMassG : results?.m_H2_injected_g ?? ''),
      vH2InjectedL: String(results?.V_H2_injected_L ?? ''),
      vH2StdL: String(results?.V_H2_std_L ?? ''),
      injectionTimeS: String(results?.correction?.applied ? (results?.correction?.correctedFillTimeS ?? results?.InjectionTime_s) : results?.InjectionTime_s ?? ''),
      injectionTimeMin: String(results?.correction?.applied ? (results?.correction?.correctedFillTimeMin ?? results?.InjectionTime_min) : results?.InjectionTime_min ?? ''),
      vChamberL: String(results?.V_chamber_L ?? ''),
      vChamberCorrectedM3: String(results?.V_chamber_corrected_m3 ?? ''),
      ...fillTimeFields(results),
      results: baseResults || null,
      // The model the shown results were computed with: the record's own model
      // when re-saving a saved record, the current model after Calculate.
      calibrationModelType: String(effectiveDosageModel.modelType || 'linear_targetVol_to_mass'),
      calibrationTargetBasis: String(effectiveDosageModel.targetBasis || 'fraction_0_1'),
      calibrationEnabled: effectiveDosageModel.enabled ? 'Yes' : 'No',
      calibrationApplied: results?.correction?.applied ? 'Yes' : 'No',
      calibrationA: String(effectiveDosageModel.a || '').trim(),
      calibrationB: String(effectiveDosageModel.b || '').trim(),
      calibrationNotes: String(effectiveDosageModel.notes || '').trim(),
      notes: String(draft.notes || '').trim(),
      updatedAt: nowStamp,
    };

    const nextRecords = (() => {
      const key = recordKey(selectedGroup, selectedRunName);
      const filtered = records.filter((item) => recordKey(item?.group, item?.runName) !== key);
      return [...filtered, nextRecord];
    })();
    setRecords(nextRecords);
    await saveGasState(nextRecords);
  };

  const deleteSavedRecord = async (groupName, runName) => {
    const label = `${groupName || '-'} / ${runName || '-'}`;
    const shouldDelete = await showConfirm({
      title: 'Delete Saved Record?',
      content: `Remove the gas mixing record for ${label} from the active list? It is archived in gas_mixing.json (archivedRecords) and logged in gas_mixing_audit.jsonl, not destroyed.`,
      type: 'error',
      confirmLabel: 'Delete',
      confirmVariant: 'destructive',
    });
    if (!shouldDelete) return;

    const targetKey = recordKey(groupName, runName);
    const previousRecords = records;
    const nextRecords = previousRecords.filter((item) => recordKey(item?.group, item?.runName) !== targetKey);
    setRecords(nextRecords);
    const saveResult = await saveGasState(nextRecords);
    if (!saveResult?.success) {
      setRecords(previousRecords);
      setStatus('Delete failed. Previous records were restored.');
      return;
    }
    setStatus(`Deleted record (${label}).`);
  };

  // Read-only consistency report (item 7): nothing is written or corrected.
  const runRecordsCheck = async () => {
    if (!projectPath) {
      setStatus('No project selected.');
      return;
    }
    setIsChecking(true);
    try {
      const response = await fetch(`${apiBaseUrl}/check_gas_mixing_records?projectPath=${encodeURIComponent(projectPath)}`);
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || 'Check failed');
      }
      setCheckReport(payload);
    } catch (err) {
      setCheckReport(null);
      setStatus(`Check failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsChecking(false);
    }
  };

  const downloadCheckCsv = async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/check_gas_mixing_records?projectPath=${encodeURIComponent(projectPath)}&format=csv`);
      if (!response.ok) throw new Error(`CSV download failed (${response.status})`);
      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = match ? match[1] : 'Gas_Mixing_Check.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setStatus(`Check CSV failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const exportGasArtifact = async (format) => {
    if (!projectPath) {
      await showAlert({
        title: 'Project Required',
        content: 'Open a project first. Export files are saved to the project Reports folder.',
        type: 'error',
      });
      return;
    }
    try {
      setBusyFormat(format);
      const response = await fetch(`${apiBaseUrl}/export_gas_mixing_artifact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectPath,
          records,
          verificationMeta,
          format,
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.error || `Failed to export ${format.toUpperCase()}`);
      }
      await showAlert({
        title: `${format.toUpperCase()} Exported`,
        content: payload.path,
        type: 'success',
        closeLabel: 'OK',
      });
    } catch (exportError) {
      await showAlert({
        title: `${format.toUpperCase()} Export Failed`,
        content: exportError?.message || 'Unknown error',
        type: 'error',
      });
    } finally {
      setBusyFormat('');
    }
  };

  return (
    <div className="flex flex-col bg-background animate-in fade-in duration-500 overflow-y-auto custom-scrollbar space-y-4">
      <PageHeader
        icon={FlaskConical}
        title="Gas Mixing"
        subtitle="Mixture preparation per campaign group and run, with the calculation inputs kept for each run."
        className="!mb-2"
      >
        <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${
          verificationMeta.isMatlabVerified
            ? 'border-primary/40 bg-primary/10 text-primary'
            : 'border-warning/40 bg-warning/10 text-warning'
        }`}>
          {verificationMeta.isMatlabVerified ? 'MATLAB Verified' : 'MATLAB Not Verified'}
        </span>
      </PageHeader>
      <ReferenceDiagrams
        apiBaseUrl={apiBaseUrl}
        projectPath={projectPath}
        section="gas_mixing"
        title="Gas Mixing Reference Diagrams"
        readOnly={readOnly}
      />
      <div className="rounded-xl border border-sidebar-border bg-card/80 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="text-xs">
            <span className="mb-1 block font-semibold text-muted-foreground">Verification Reference File A</span>
            <input
              type="text"
              value={verificationMeta.verificationRefFileA}
              onChange={(e) => setVerificationMeta((prev) => ({ ...prev, verificationRefFileA: e.target.value }))}
              className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
            />
          </label>
          <label className="text-xs">
            <span className="mb-1 block font-semibold text-muted-foreground">Verification Reference File B</span>
            <input
              type="text"
              value={verificationMeta.verificationRefFileB}
              onChange={(e) => setVerificationMeta((prev) => ({ ...prev, verificationRefFileB: e.target.value }))}
              className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
            />
          </label>
          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={Boolean(verificationMeta.isMatlabVerified)}
                onChange={(e) => setVerificationMeta((prev) => ({ ...prev, isMatlabVerified: e.target.checked }))}
                className="h-4 w-4 rounded border-sidebar-border bg-background text-primary"
              />
              MATLAB Verified
            </label>
            <button
              type="button"
              onClick={saveVerificationMeta}
              className="inline-flex items-center justify-center gap-2 rounded border border-sidebar-border bg-muted/30 px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted/60"
            >
              <Save size={12} />
              Save Verification
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-sidebar-border bg-card/60 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-[220px] text-xs">
            <span className="mb-1 block font-semibold text-muted-foreground">Campaign Group</span>
            <select
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
            >
              {groupNames.length ? (
                groupNames.map((groupName) => (
                  <option key={groupName} value={groupName}>{groupName}</option>
                ))
              ) : (
                <option value="">No groups in plan</option>
              )}
            </select>
          </label>

          <label className="min-w-[260px] text-xs">
            <span className="mb-1 block font-semibold text-muted-foreground">Run / Test</span>
            <select
              value={selectedRunName}
              onChange={(e) => setSelectedRunName(e.target.value)}
              className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
            >
              {(selectedRuns || []).map((item) => {
                const runName = String(item?.name || '');
                return <option key={runName} value={runName}>{runName}</option>;
              })}
            </select>
          </label>
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-sidebar-border bg-card/60 p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Beaker size={16} className="text-primary" /> Run Inputs
          </h3>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
            <div className="rounded-lg border border-sidebar-border/70 bg-background/30 p-3 xl:col-span-7">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-primary">Run Conditions</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                <label className="text-xs">
                  <span className="mb-1 block font-semibold text-muted-foreground">Target H2 Vol %</span>
                  <input
                    type="number"
                    value={draft.targetVol}
                    onChange={(e) => setDraft((prev) => ({ ...prev, targetVol: e.target.value }))}
                    className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                  />
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">Plan value: {planTargetVol || '-'}</span>
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, targetVol: planTargetVol || '' }))}
                      className="rounded border border-sidebar-border bg-muted/30 px-2 py-0.5 text-[11px] font-semibold text-foreground hover:bg-muted/60"
                    >
                      Use Plan
                    </button>
                  </div>
                </label>
                <label className="text-xs">
                  <span className="mb-1 block font-semibold text-muted-foreground">Relative Humidity RH (%)</span>
                  <input
                    type="number"
                    value={draft.relativeHumidityPct}
                    onChange={(e) => setDraft((prev) => ({ ...prev, relativeHumidityPct: e.target.value }))}
                    placeholder="e.g. 45"
                    className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                  />
                </label>
                <label className="text-xs">
                  <span className="mb-1 block font-semibold text-muted-foreground">MFC Setpoint (SLPM)</span>
                  <input
                    type="number"
                    value={draft.mfcFlowSlpm}
                    onChange={(e) => setDraft((prev) => ({ ...prev, mfcFlowSlpm: e.target.value }))}
                    placeholder="e.g. 20"
                    className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                  />
                </label>
                <label className="text-xs">
                  <span className="mb-1 block font-semibold text-muted-foreground">Chamber Pressure Pchamber</span>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      value={pressureInput}
                      onChange={(e) => setPressureFromInput(e.target.value)}
                      placeholder={pressureUnit === 'Pa' ? 'e.g. 101500' : ''}
                      className="w-full min-w-0 rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                    />
                    <select
                      value={pressureUnit}
                      onChange={(e) => changePressureUnit(e.target.value)}
                      aria-label="Pressure unit"
                      className="rounded border border-sidebar-border bg-background px-1 py-2 text-xs text-foreground"
                    >
                      {Object.entries(PRESSURE_UNITS).map(([unit, spec]) => (
                        <option key={unit} value={unit}>{spec.label}</option>
                      ))}
                    </select>
                  </div>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    Used in calculation: {draft.pChamberPa !== '' ? `${draft.pChamberPa} Pa` : '-'}
                  </span>
                  {pressureWarning && (
                    <span className="mt-1 block text-[11px] font-semibold text-warning">{pressureWarning}</span>
                  )}
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">Plan value: {planPressurePa ? `${planPressurePa} Pa` : '-'}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPressureUnit('Pa');
                        setPressureFromInput(planPressurePa || '', 'Pa');
                      }}
                      className="rounded border border-sidebar-border bg-muted/30 px-2 py-0.5 text-[11px] font-semibold text-foreground hover:bg-muted/60"
                    >
                      Use Plan
                    </button>
                  </div>
                </label>
                <label className="text-xs">
                  <span className="mb-1 block font-semibold text-muted-foreground">Chamber Temperature Tchamber (°C)</span>
                  <input
                    type="number"
                    value={draft.tChamberC}
                    onChange={(e) => setDraft((prev) => ({ ...prev, tChamberC: e.target.value }))}
                    placeholder="e.g. 20"
                    className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                  />
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    Used in calculation: {formatKelvinPreview(celsiusToKelvin(draft.tChamberC))}
                  </span>
                </label>
              </div>
            </div>

            <div className="rounded-lg border border-sidebar-border/70 bg-background/30 p-3 xl:col-span-5">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-primary">Chamber Geometry</p>
              {geometrySource.kind === 'copied' && (
                <p className="mb-2 text-[11px] text-warning" data-testid="geometry-source">
                  Chamber size and volume corrections copied from {geometrySource.runName || 'the last saved record'}
                  {geometrySource.savedAt ? ` (saved ${String(geometrySource.savedAt).slice(0, 10)})` : ''}.
                  Check that they are still right for this run before you calculate.
                </p>
              )}
              {geometrySource.kind === 'none' && (
                <p className="mb-2 text-[11px] text-warning" data-testid="geometry-source">
                  No earlier gas record in this project: enter the chamber size and the volume corrections
                  (0 where there is none). EXDA does not assume them.
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="text-xs">
                  <span className="mb-1 block font-semibold text-muted-foreground">Length L (m)</span>
                  <input type="number" value={draft.lM} onChange={(e) => setDraft((prev) => ({ ...prev, lM: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                </label>
                <label className="text-xs">
                  <span className="mb-1 block font-semibold text-muted-foreground">Width W (m)</span>
                  <input type="number" value={draft.wM} onChange={(e) => setDraft((prev) => ({ ...prev, wM: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                </label>
                <label className="text-xs">
                  <span className="mb-1 block font-semibold text-muted-foreground">Height H (m)</span>
                  <input type="number" value={draft.hM} onChange={(e) => setDraft((prev) => ({ ...prev, hM: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                </label>
              </div>
            </div>

            <div className="rounded-lg border border-sidebar-border/70 bg-background/30 p-3 xl:col-span-5 xl:col-start-8 xl:row-start-2">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-primary">Volume Corrections</p>

              <div className="rounded border border-sidebar-border/60 bg-background/40 p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Added Volumes</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Pipes (m³)</span>
                    <input type="number" value={draft.volPipesM3} onChange={(e) => setDraft((prev) => ({ ...prev, volPipesM3: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                  </label>
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Hotwire Assembly (m³)</span>
                    <input type="number" value={draft.hotwireAssemblyM3} onChange={(e) => setDraft((prev) => ({ ...prev, hotwireAssemblyM3: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                  </label>
                </div>
              </div>

              <div className="mt-3 rounded border border-sidebar-border/60 bg-background/40 p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Subtracted Volumes</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Welded Parts (m³)</span>
                    <input type="number" value={draft.weldedPartsM3} onChange={(e) => setDraft((prev) => ({ ...prev, weldedPartsM3: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                  </label>
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Bolts (m³)</span>
                    <input type="number" value={draft.boltsM3} onChange={(e) => setDraft((prev) => ({ ...prev, boltsM3: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                  </label>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-sidebar-border/70 bg-background/30 p-3 xl:col-span-7 xl:col-start-1 xl:row-start-2">
              <div className="mb-4 rounded border border-primary/30 bg-primary/5 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">Dosage Calibration Model</p>
                <p className="mt-1 text-xs text-muted-foreground">Use your final equation only (no regression fitting in app).</p>
                <label className="mt-2 inline-flex items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={Boolean(dosageModel.enabled)}
                    onChange={(e) => setDosageModel((prev) => ({ ...prev, enabled: e.target.checked }))}
                    className="h-4 w-4 rounded border-sidebar-border bg-background text-primary"
                  />
                  Enable correction model
                </label>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Model Type</span>
                    <input
                      value="Linear: H2_corrected_g = a * target + b"
                      readOnly
                      className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground/85"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Target Basis</span>
                    <select
                      value={dosageModel.targetBasis}
                      onChange={(e) => setDosageModel((prev) => ({ ...prev, targetBasis: e.target.value }))}
                      className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                    >
                      <option value="fraction_0_1">Fraction (0-1 scale)</option>
                      <option value="percent">Percent (0-100 scale)</option>
                    </select>
                  </label>
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Coefficient a</span>
                    <input
                      type="number"
                      value={dosageModel.a}
                      onChange={(e) => setDosageModel((prev) => ({ ...prev, a: e.target.value }))}
                      placeholder="e.g. 0.65"
                      className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Coefficient b</span>
                    <input
                      type="number"
                      value={dosageModel.b}
                      onChange={(e) => setDosageModel((prev) => ({ ...prev, b: e.target.value }))}
                      placeholder="e.g. 0.10"
                      className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                    />
                  </label>
                </div>
                <p className="mt-2 rounded border border-sidebar-border/60 bg-background/50 px-2 py-1.5 font-mono text-[11px] text-foreground/85">
                  Equation: H2_corrected_g = a * target + b
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Model target value used: {results?.correction?.targetForModel ?? '-'} ({dosageModel.targetBasis === 'fraction_0_1' ? 'fraction basis' : 'percent basis'})
                </p>
                <label className="mt-2 block text-xs">
                  <span className="mb-1 block font-semibold text-muted-foreground">Model Notes</span>
                  <input
                    type="text"
                    value={dosageModel.notes}
                    onChange={(e) => setDosageModel((prev) => ({ ...prev, notes: e.target.value }))}
                    className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                    placeholder="Source/version of external calibration equation"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">Standards & Constants (Advanced)</p>
                <button
                  type="button"
                  onClick={() => setShowAdvancedConstants((prev) => !prev)}
                  className="rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60"
                >
                  {showAdvancedConstants ? 'Hide' : 'Show'}
                </button>
              </div>

              {!showAdvancedConstants && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Documented constants, not measurements: Tstd = {draft.tStdC || '-'} °C, Pstd = {draft.pStdPa || '-'} Pa,
                  Ru = {draft.ru || '-'} J/(mol·K), M_H2 = {draft.mH2 || '-'} kg/mol. Open to change them.
                </p>
              )}

              {showAdvancedConstants && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Standard Temperature Tstd (°C)</span>
                    <input
                      type="number"
                      value={draft.tStdC}
                      onChange={(e) => setDraft((prev) => ({ ...prev, tStdC: e.target.value }))}
                      className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                    />
                    <span className="mt-1 block text-[11px] text-muted-foreground">
                      Used in calculation: {formatKelvinPreview(celsiusToKelvin(draft.tStdC))}
                    </span>
                  </label>
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Standard Pressure Pstd (Pa)</span>
                    <input type="number" value={draft.pStdPa} onChange={(e) => setDraft((prev) => ({ ...prev, pStdPa: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                  </label>
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">Ru (J/mol·K)</span>
                    <input type="number" value={draft.ru} onChange={(e) => setDraft((prev) => ({ ...prev, ru: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                  </label>
                  <label className="text-xs">
                    <span className="mb-1 block font-semibold text-muted-foreground">M_H2 (kg/mol)</span>
                    <input type="number" value={draft.mH2} onChange={(e) => setDraft((prev) => ({ ...prev, mH2: e.target.value }))} className="w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground" />
                  </label>
                </div>
              )}
            </div>

            <label className="text-xs xl:col-span-12">
              <span className="mb-1 block font-semibold text-muted-foreground">Notes</span>
              <textarea
                value={draft.notes}
                onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
                className="min-h-[90px] w-full rounded border border-sidebar-border bg-background px-2 py-2 text-sm text-foreground"
                placeholder="Run-specific gas preparation notes..."
              />
            </label>

          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={calculateInBackend}
              disabled={isCalculating || !selectedRunName}
              className="inline-flex items-center gap-2 rounded border border-primary/40 bg-primary/15 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/25 disabled:opacity-60"
            >
              {isCalculating ? <RefreshCw size={14} className="animate-spin" /> : <Gauge size={14} />}
              Calculate
            </button>
            <button
              type="button"
              onClick={saveCurrentRecord}
              disabled={isSaving || !selectedRunName}
              title={resultsAreStale || !baseResults ? 'Recalculate before saving' : undefined}
              className={`inline-flex items-center gap-2 rounded border px-3 py-2 text-xs font-semibold disabled:opacity-60 ${
                resultsAreStale || !baseResults
                  ? 'border-warning/40 bg-warning/10 text-warning hover:bg-warning/20'
                  : 'border-sidebar-border bg-muted/30 text-foreground hover:bg-muted/60'
              }`}
            >
              <Save size={14} />
              Save Run
            </button>
            <span className="text-xs text-muted-foreground">{status || 'Ready'}</span>
          </div>
        </div>

        <div className="rounded-xl border border-sidebar-border bg-card/60 p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
            Calculation Results
            {results && resultsAreStale && (
              <span className="rounded-full border border-warning/50 bg-warning/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-warning">
                Stale
              </span>
            )}
            {results && viewingSavedRecord && !resultsAreStale && (
              <span className="rounded-full border border-sidebar-border bg-muted/30 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                As saved
              </span>
            )}
          </h3>
          {results ? (
            <div className="space-y-4">
              {resultsAreStale && (
                <div className="rounded border border-warning/50 bg-warning/10 px-3 py-2 text-xs text-warning">
                  <p className="font-semibold">
                    Inputs changed since last calculation — these results do not match the inputs above. Recalculate before saving.
                  </p>
                  <ul className="mt-1 list-disc pl-5">
                    {staleMismatches.map((m) => (
                      <li key={m.key}>
                        {m.label}: used {m.used ?? '(missing)'}{m.unit ? ` ${m.unit}` : ''}, now {m.current ?? '(blank)'}{m.unit ? ` ${m.unit}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {savedModelDiffersFromGlobal && (
                <div className="rounded border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-primary">
                  This record was saved with calibration {effectiveDosageModel.enabled ? 'enabled' : 'disabled'} (a = {effectiveDosageModel.a || '-'}, b = {effectiveDosageModel.b || '-'}).
                  The current model is {dosageModel.enabled ? 'enabled' : 'disabled'} (a = {dosageModel.a || '-'}, b = {dosageModel.b || '-'}).
                  Values below are as saved; press Calculate to apply the current model.
                </div>
              )}
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Rounded display for readability
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <div className={`rounded-lg p-3 ${results?.correction?.applied ? 'border-2 border-success/60 bg-success/10 shadow-[0_0_0_1px_hsl(var(--success)/0.25)]' : 'border border-primary/35 bg-primary/10'}`}>
                  <p className="text-[11px] uppercase tracking-wider text-primary/90">
                    {results?.correction?.applied ? 'Required H2 Mass (g) - Corrected (MFC Input)' : 'Required H2 Mass (g)'}
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                    {formatResultValue(results?.correction?.applied ? results?.correction?.correctedMassG : results?.m_H2_injected_g, 3)}
                  </p>
                  {results?.correction?.applied && (
                    <p className="mt-1 text-[11px] font-semibold text-success">Use this corrected mass as the MFC dosage input.</p>
                  )}
                </div>
                <div className="rounded-lg border border-primary/35 bg-primary/10 p-3">
                  <p className="text-[11px] uppercase tracking-wider text-primary/90">
                    {results?.correction?.applied ? 'Fill Time on MFC (s) - Corrected' : 'Fill Time on MFC (s) - Estimated (uncorrected)'}
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                    {formatResultValue(results?.correction?.applied ? results?.correction?.correctedFillTimeS : results?.InjectionTime_s, 1)}
                  </p>
                </div>
                <div className="rounded-lg border border-primary/35 bg-primary/10 p-3">
                  <p className="text-[11px] uppercase tracking-wider text-primary/90">
                    {results?.correction?.applied ? 'Fill Time on MFC (min) - Corrected' : 'Fill Time on MFC (min) - Estimated (uncorrected)'}
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-foreground">
                    {formatResultValue(results?.correction?.applied ? results?.correction?.correctedFillTimeMin : results?.InjectionTime_min, 1)}
                  </p>
                </div>
              </div>

              {results?.correction && (
                <div className="rounded border border-sidebar-border bg-background/50 px-3 py-2 text-xs text-foreground/85">
                  {results.correction.applied
                    ? `Calibration applied (${results.correction.modelType}): ${results.correction.equation}`
                    : `Calibration not applied: ${results.correction.reason || 'n/a'}`}
                </div>
              )}

              {results?.correction?.applied && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <div className="rounded-lg border border-sidebar-border bg-background/50 p-3">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Before Correction: H2 Mass (g)</p>
                    <p className="mt-1 font-mono text-xl text-foreground">{formatResultValue(results?.m_H2_injected_g, 3)}</p>
                  </div>
                  <div className="rounded-lg border border-sidebar-border bg-background/50 p-3">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Estimated Fill Time (s) - uncorrected, not for MFC</p>
                    <p className="mt-1 font-mono text-xl text-foreground">{formatResultValue(results?.InjectionTime_s, 1)}</p>
                  </div>
                  <div className="rounded-lg border border-sidebar-border bg-background/50 p-3">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Estimated Fill Time (min) - uncorrected, not for MFC</p>
                    <p className="mt-1 font-mono text-xl text-foreground">{formatResultValue(results?.InjectionTime_min, 1)}</p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <div className="rounded-lg border border-sidebar-border bg-background/50 p-3">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Corrected Chamber Volume (L)</p>
                  <p className="mt-1 font-mono text-xl text-foreground">{formatResultFixed(results.V_chamber_L, 2)}</p>
                </div>
                <div className="rounded-lg border border-sidebar-border bg-background/50 p-3">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Required H2 Injected Volume (L)</p>
                  <p className="mt-1 font-mono text-xl text-foreground">{formatResultValue(results.V_H2_injected_L, 2)}</p>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm italic text-muted-foreground">Select a run and calculate to see results.</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-sidebar-border bg-card/60 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">Saved Gas Mixing Records</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={runRecordsCheck}
              disabled={isChecking || !projectPath}
              title="Read-only consistency check: reports problems, changes nothing"
              className="inline-flex items-center gap-1 rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60 disabled:opacity-60"
            >
              {isChecking ? <RefreshCw size={12} className="animate-spin" /> : <ClipboardCheck size={12} />}
              Check records
            </button>
            <ExportFormatButtons
              onExportCsv={() => exportGasArtifact('csv')}
              onExportPdf={() => exportGasArtifact('pdf')}
              busyFormat={busyFormat}
              size="sm"
            />
          </div>
        </div>
        {checkReport && (
          <div className="mb-4 rounded border border-sidebar-border bg-background/50 p-3 text-xs">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-foreground">
                Consistency check (read-only): {checkReport.issues?.length || 0} finding(s) in {checkReport.recordsChecked} record(s)
                and {checkReport.planRunsChecked} plan run(s). Nothing was changed.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={downloadCheckCsv}
                  className="rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60"
                >
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => setCheckReport(null)}
                  className="rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60"
                >
                  Close
                </button>
              </div>
            </div>
            {checkReport.issues?.length ? (
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs">
                  <thead>
                    <tr className="border-b border-sidebar-border text-left text-muted-foreground">
                      <th className="py-1 pr-3">Source</th>
                      <th className="py-1 pr-3">Run/Test</th>
                      <th className="py-1 pr-3">Check</th>
                      <th className="py-1 pr-3">Field</th>
                      <th className="py-1 pr-3">Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkReport.issues.map((issue, idx) => (
                      <tr key={`${issue.source}-${issue.runName}-${issue.check}-${issue.field}-${idx}`} className="border-b border-sidebar-border/40">
                        <td className="py-1 pr-3">{issue.source === 'plan' ? 'Plan' : 'Gas Mixing'}</td>
                        <td className="py-1 pr-3 font-semibold">{issue.runName || '-'}</td>
                        <td className="py-1 pr-3">{issue.check}</td>
                        <td className="py-1 pr-3 font-mono">{issue.field || '-'}</td>
                        <td className="py-1 pr-3">{issue.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-success">No inconsistencies found.</p>
            )}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead>
              <tr className="border-b border-sidebar-border text-left text-muted-foreground">
                <th className="py-2 pr-3">Group</th>
                <th className="py-2 pr-3">Run/Test</th>
                <th className="py-2 pr-3">H2 (vol.%)</th>
                <th className="py-2 pr-3">RH (%)</th>
                <th className="py-2 pr-3">Pchamber (Pa)</th>
                <th className="py-2 pr-3">Tchamber (°C [K])</th>
                <th className="py-2 pr-3">L (m)</th>
                <th className="py-2 pr-3">W (m)</th>
                <th className="py-2 pr-3">H (m)</th>
                <th className="py-2 pr-3">Pipes + (m³)</th>
                {visibleCorrectionColumns.hotwire && <th className="py-2 pr-3">Hotwire + (m³)</th>}
                {visibleCorrectionColumns.welded && <th className="py-2 pr-3">Welded - (m³)</th>}
                {visibleCorrectionColumns.bolts && <th className="py-2 pr-3">Bolts - (m³)</th>}
                <th className="py-2 pr-3">Vchamber corr. (L)</th>
                <th className="py-2 pr-3">H2 est. (g)</th>
                <th className="py-2 pr-3">H2 corr. (g)</th>
                <th className="py-2 pr-3">H2 inj. vol (L)</th>
                <th className="py-2 pr-3">MFC (SLPM)</th>
                <th className="py-2 pr-3" title="Fill time applied on the MFC: corrected when calibration was applied, otherwise estimated">Fill time on MFC (s)</th>
                <th className="py-2 pr-3">Updated</th>
                <th className="py-2 pr-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {!records.length ? (
                <tr>
                  <td colSpan={savedRecordsColumnCount} className="py-3 text-center text-muted-foreground">No saved gas mixing records yet.</td>
                </tr>
              ) : (
                [...records]
                  .sort((a, b) => compareRunNames(a?.runName, b?.runName))
                  .map((item) => (
                    <tr key={recordKey(item?.group, item?.runName)} className="border-b border-sidebar-border/40">
                      {(() => {
                        const correctionApplied = isRecordCorrectionApplied(item);
                        return (
                          <>
                      <td className="py-2 pr-3">{item.group || '-'}</td>
                      <td className="py-2 pr-3 font-semibold">{item.runName || '-'}</td>
                      <td className="py-2 pr-3">{formatResultFixed(item.targetVol, 2)}</td>
                      <td className="py-2 pr-3">{formatResultFixed(item.relativeHumidityPct, 1)}</td>
                      <td className="py-2 pr-3">{formatResultFixed(item.pChamberPa, 0)}</td>
                      <td className="py-2 pr-3">{formatTempCWithK(item.tChamberC, item.tChamberK)}</td>
                      <td className="py-2 pr-3">{formatResultFixed(item.lM, 3)}</td>
                      <td className="py-2 pr-3">{formatResultFixed(item.wM, 3)}</td>
                      <td className="py-2 pr-3">{formatResultFixed(item.hM, 3)}</td>
                      <td className="py-2 pr-3">{formatResultFixed(item.volPipesM3, 4)}</td>
                      {visibleCorrectionColumns.hotwire && <td className="py-2 pr-3">{formatResultFixed(item.hotwireAssemblyM3, 4)}</td>}
                      {visibleCorrectionColumns.welded && <td className="py-2 pr-3">{formatResultFixed(item.weldedPartsM3, 4)}</td>}
                      {visibleCorrectionColumns.bolts && <td className="py-2 pr-3">{formatResultFixed(item.boltsM3, 4)}</td>}
                      <td className="py-2 pr-3">{formatResultFixed(getRecordChamberVolumeL(item), 2)}</td>
                      <td className="py-2 pr-3">{formatResultFixed(getRecordEstimatedH2MassG(item), 3)}</td>
                      <td className="py-2 pr-3">
                        {correctionApplied
                          ? formatResultFixed(item.mH2CorrectedG ?? item.mH2InjectedG, 3)
                          : <span className="text-muted-foreground">Not corrected by model</span>}
                      </td>
                      <td className="py-2 pr-3">{formatResultFixed(item?.results?.V_H2_injected_L ?? item.vH2InjectedL, 2)}</td>
                      <td className="py-2 pr-3">{formatResultFixed(item.mfcFlowSlpm, 2)}</td>
                      <td className="py-2 pr-3">{formatResultFixed(item.injectionTimeS, 1)}</td>
                      <td className="py-2 pr-3">{item.updatedAt ? formatExdaDateTime(item.updatedAt) : '-'}</td>
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => deleteSavedRecord(item?.group, item?.runName)}
                          className="p-1 rounded hover:bg-destructive/20 text-destructive transition-colors"
                          title="Delete saved record"
                          aria-label="Delete saved record"
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                          </>
                        );
                      })()}
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <UnifiedModal modal={dialogModal} setModal={setDialogModal} />
    </div>
  );
};

export default GasMixingPage;
