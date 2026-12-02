import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { 
    FlaskConical, AudioLines, ClipboardList, FileSpreadsheet, 
    Folder, Activity, Flame, FolderOpen, BrainCircuit, Droplets,
    FileText, Beaker, BookOpen, Home, Layers, Camera, Sun, Moon, FolderPlus, RefreshCw, X, Import, ShieldCheck, Save, HardDrive,
    ScrollText
} from 'lucide-react';

// --- MODULAR IMPORTS ---
import UnifiedModal from '../../components/UnifiedModal';
import PageHeader from '../../components/PageHeader';
import ProjectPickerModal from '../../components/ProjectPickerModal';
import PlanPickerModal from '../../components/PlanPickerModal';
import { getBackendBaseUrl } from '../../utils/backendUrl';
import { getPublicUrl } from '../../utils/assetUrl';
import { recordRecentProject } from '../../utils/recentProjects';
import { projectPickerStart, readSavedProjectFolders } from '../../utils/pickerStart';
import { DEFAULT_INPUT_UNIT, FROM_FILE_UNIT } from '../../utils/units';
import { EXDA_DISPLAY_TIME_ZONE, formatExdaClock } from '../../utils/timezone';
import { getClientId, renewClientId } from '../../utils/clientId';

// ISO time from the backend (UTC) shown in this computer's time zone.
const localTimeText = (iso) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? String(iso) : date.toLocaleString();
};
import { FILE_KINDS, baseVersionFor, forgetVersions, isStoreConflict, rememberVersion } from '../../utils/fileVersions';
import { useAnalysisPipeline } from './hooks/useAnalysisPipeline';
import { useDataImportPipeline } from './hooks/useDataImportPipeline';
import { ArchiveProjectDialog, UnarchiveProjectDialog } from '../../components/ArchiveProjectDialogs';
/* global __EXDA_MVP_MODE__, __EXDA_MVP_UNLOCK_PASSWORD__ */

/**
 * Feature Flags for modular control
 */
const FLAGS = {
    ENABLE_PLAN: true,
    ENABLE_SOURCES: true,
    ENABLE_ANALYSIS: true
};

const MVP_MODE_STORAGE_KEY = 'exda-mvp-mode';
const getMvpUnlockPassword = () => {
    if (typeof __EXDA_MVP_UNLOCK_PASSWORD__ === 'undefined') return 'exda';
    return String(__EXDA_MVP_UNLOCK_PASSWORD__ || 'exda').trim();
};

const isMvpModeEnabledByDefault = () => {
    if (typeof __EXDA_MVP_MODE__ === 'undefined') return false;
    return ['1', 'true', 'yes', 'on'].includes(String(__EXDA_MVP_MODE__).trim().toLowerCase());
};

const DISABLED_MVP_TABS = new Set([
    'verification',
    'ewt',
    'cfd_validation',
    'flame_speed',
    'ai',
    'resources',
    'data_preprocessing',
    'pressure_analysis',
]);

const HomePage = lazy(() => import('../../pages/Home'));
const ProjectsPage = lazy(() => import('../../pages/Projects'));
const AppCalculationsVerificationPage = lazy(() => import('../../pages/AppCalculationsVerification'));
const ChecklistPage = lazy(() => import('../../pages/Checklist'));
const ProjectDescriptionPage = lazy(() => import('../../pages/ProjectDescription'));
const PlanPage = lazy(() => import('../../pages/Plan'));
const DaqSystemsPage = lazy(() => import('../../pages/DaqSystems'));
const SensorsMappingPage = lazy(() => import('../../pages/SensorsMapping'));
const CamerasMappingPage = lazy(() => import('../../pages/CamerasMapping'));
const GasMixingPage = lazy(() => import('../../pages/GasMixing'));
const ImportDataPage = lazy(() => import('../../pages/ImportData'));
const RawDataScreeningCorePage = lazy(() => import('../../pages/RawDataScreeningCorePage'));
const RawDataPressureScreeningPage = lazy(() => import('../../pages/RawDataPressureScreening'));
const RawDataH2ConcentrationScreeningPage = lazy(() => import('../../pages/RawDataH2ConcentrationScreening'));
const EWTPage = lazy(() => import('../../pages/EwtAnalysis'));
const PressureAnalysisPage = lazy(() => import('../../pages/PressureAnalysis'));
const CFDValidationPage = lazy(() => import('../../pages/CFDValidation'));
const FlameSpeed = lazy(() => import('../../pages/FlameSpeedAnalysis'));
const AiRAPage = lazy(() => import('../../pages/AiRA'));
const ReportPage = lazy(() => import('../../pages/Report'));
const LiteraturePage = lazy(() => import('../../pages/Literature'));

const TAB_PATHS = {
    home: '/',
    projects: '/projects',
    verification: '/verification',
    checklist: '/checklist',
    plan: '/plan',
    project_description: '/description',
    daq_systems: '/daq-systems',
    sensors_mapping: '/sensors-mapping',
    cameras_mapping: '/cameras-mapping',
    gas: '/gas',
    data: '/data',
    data_preprocessing: '/data/preprocessing',
    raw_h2_concentration_analysis: '/analysis/raw-h2-concentration',
    raw_pressure_analysis: '/analysis/raw-pressure',
    ewt: '/analysis/ewt',
    pressure_analysis: '/analysis/pressure',
    cfd_validation: '/analysis/cfd-validation',
    flame_speed: '/analysis/flame',
    ai: '/ai',
    report: '/report',
    resources: '/literature',
};

const HEADER_SHORTCUT_TABS = ['home', 'projects', 'verification', 'ai'];
const PROJECT_WORKSPACE_TABS = [
    {id:'project_description', l:'Project Description', i:ScrollText, to: TAB_PATHS.project_description},
    {id:'checklist', l:'Checklist', i:ClipboardList, to: TAB_PATHS.checklist},
    {id:'plan', l:'Plan', i:FileSpreadsheet, to: TAB_PATHS.plan},
    {id:'daq_systems', l:'DAQ Systems', i:HardDrive, to: TAB_PATHS.daq_systems},
    {id:'sensors_mapping', l:'Sensors Mapping', i:Layers, to: TAB_PATHS.sensors_mapping},
    {id:'cameras_mapping', l:'Cameras Mapping', i:Camera, to: TAB_PATHS.cameras_mapping},
    {id:'gas', l:'Gas Mixing', i:FlaskConical, to: TAB_PATHS.gas},
    {id:'data', l:'Import Data', i:Import, to: TAB_PATHS.data},
    {id:'raw_h2_concentration_analysis', l:'Raw Data Screening — H2 Concentration', i:Droplets, to: TAB_PATHS.raw_h2_concentration_analysis},
    {id:'data_preprocessing', l:'Data Preprocessing', i:FolderOpen, to: TAB_PATHS.data_preprocessing},
    {id:'raw_pressure_analysis', l:'Raw Data Screening — Pressure', i:Activity, to: TAB_PATHS.raw_pressure_analysis},
    {id:'ewt', l:'EWT', i:AudioLines, to: TAB_PATHS.ewt},
    {id:'pressure_analysis', l:'Pressure Analysis', i:Activity, to: TAB_PATHS.pressure_analysis},
    {id:'cfd_validation', l:'CFD Validation', i:Beaker, to: TAB_PATHS.cfd_validation},
    {id:'flame_speed', l:'Flame Speed Analysis', i:Flame, to: TAB_PATHS.flame_speed},
    {id:'ai', l:'AiRA', i:BrainCircuit, to: TAB_PATHS.ai},
    {id:'report', l:'Report', i:FileText, to: TAB_PATHS.report},
    {id:'resources', l:'Literature', i:BookOpen, to: TAB_PATHS.resources},
];

const HEADER_ACTIONS = {
    home: { icon: Home, title: 'Home' },
    projects: { icon: Layers, title: 'Projects' },
    verification: { icon: ShieldCheck, title: 'Verification' },
    ai: { icon: BrainCircuit, title: 'AiRA' },
};
const PROJECT_STATUS_OPTIONS = ['planning', 'active', 'archived'];
const DEFAULT_PROJECT_TAB = 'project_description';

// Title bar for tabs whose page has no title of its own (the others render
// PageHeader themselves). The icon comes from the tab bar, so both always match.
const TAB_HEADERS = {
    plan: { title: 'Experiment Plan', subtitle: 'Runs, groups and schedule of the test campaign.' },
    data: { title: 'Import Data', subtitle: 'Select the experiment and simulation data to screen and analyse.' },
    data_preprocessing: { title: 'Data Preprocessing', subtitle: 'Check raw signals and choose channels and time windows before analysis.' },
    raw_pressure_analysis: { title: 'Raw Data Screening — Pressure', subtitle: 'Quick look at the raw pressure signals after each test.' },
    raw_h2_concentration_analysis: { title: 'Raw Data Screening — H2 Concentration', subtitle: 'Quick look at the measured hydrogen concentration after each test.' },
    ewt: { title: 'EWT', subtitle: 'Empirical Wavelet Transform of the pressure signals.' },
    pressure_analysis: { title: 'Pressure Analysis', subtitle: 'Pressure-time analysis of the selected experiments and simulations.' },
    cfd_validation: { title: 'CFD Validation', subtitle: 'Compare simulation results with the measured pressure data.' },
    flame_speed: { title: 'Flame Speed Analysis', subtitle: 'Flame arrival and flame speed from the probe data.' },
    ai: { title: 'AiRA', subtitle: 'AI research assistant for literature and project context.' },
};

const WorkspaceTabHeader = ({ id }) => {
    const header = TAB_HEADERS[id];
    if (!header) return null;
    const icon = PROJECT_WORKSPACE_TABS.find((tab) => tab.id === id)?.i;
    return <PageHeader icon={icon} title={header.title} subtitle={header.subtitle} />;
};

const resolveTabFromPath = (pathname) => {
    if (pathname === '/' || pathname === '/home') return 'home';
    if (pathname.startsWith('/projects')) return 'projects';
    if (pathname.startsWith('/verification')) return 'verification';
    if (pathname.startsWith('/checklist')) return 'checklist';
    if (pathname.startsWith('/plan')) return 'plan';
    if (pathname.startsWith('/description')) return 'project_description';
    if (pathname.startsWith('/daq-systems')) return 'daq_systems';
    if (pathname.startsWith('/sensors-mapping')) return 'sensors_mapping';
    if (pathname.startsWith('/cameras-mapping')) return 'cameras_mapping';
    if (pathname.startsWith('/gas')) return 'gas';
    if (pathname.startsWith('/analysis/raw-h2-concentration')) return 'raw_h2_concentration_analysis';
    if (pathname.startsWith('/analysis/raw-pressure')) return 'raw_pressure_analysis';
    if (pathname.startsWith('/data/preprocessing')) return 'data_preprocessing';
    if (pathname.startsWith('/data/clean')) return 'data_preprocessing';
    if (pathname.startsWith('/data')) return 'data';
    if (pathname.startsWith('/analysis')) {
        if (pathname.includes('calculations-verification')) return 'verification';
        if (pathname.includes('cfd-validation')) return 'cfd_validation';
        if (pathname.includes('ewt')) return 'ewt';
        if (pathname.includes('flame')) return 'flame_speed';
        return 'pressure_analysis';
    }
    if (pathname.startsWith('/ai')) return 'ai';
    if (pathname.startsWith('/report')) return 'report';
    if (pathname.startsWith('/literature')) return 'resources';
    return null;
};

/**
 * Error Boundary for specialized PhD modules
 */
class SafeComponent extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }
    static getDerivedStateFromError(error) { return { hasError: true, error }; }
    componentDidCatch(error, errorInfo) { console.error("Component Crash:", error, errorInfo); }
    render() {
        if (this.state.hasError) {
            return (
                <div className="p-4 bg-destructive/10 border border-destructive/50 rounded text-destructive text-xs font-mono">
                    <strong>Plugin Error:</strong> {this.state.error?.toString()}
                </div>
            );
        }
        return this.props.children;
    }
}

const TabFallback = () => (
    <div className="flex h-full min-h-[320px] items-center justify-center text-sm font-mono text-muted-foreground">
        Loading view...
    </div>
);

const WorkspacePage = () => {
    const apiBaseUrl = getBackendBaseUrl();
    const [isMvpMode, setIsMvpMode] = useState(() => {
        if (typeof window !== 'undefined') {
            const stored = window.localStorage.getItem(MVP_MODE_STORAGE_KEY);
            if (stored !== null) {
                return ['1', 'true', 'yes', 'on'].includes(String(stored).trim().toLowerCase());
            }
        }
        return isMvpModeEnabledByDefault();
    });
    const isTabAllowed = useCallback((tab) => {
        if (tab === 'raw_pressure_analysis' || tab === 'raw_h2_concentration_analysis') return isMvpMode;
        return !(isMvpMode && DISABLED_MVP_TABS.has(tab));
    }, [isMvpMode]);
    const headerTabs = HEADER_SHORTCUT_TABS.filter(isTabAllowed);
    const workspaceTabs = PROJECT_WORKSPACE_TABS.filter((tab) => isTabAllowed(tab.id));
    const fallbackProjectTab = workspaceTabs[0]?.id || DEFAULT_PROJECT_TAB;
    // Add flame folder picker state
    const [selectedFlameFolder, setSelectedFlameFolder] = useState("");
    const [flamePicker, setFlamePicker] = useState({ open: false });

    const onOpenFlamePicker = () => setFlamePicker({ open: true });
    const closeFlamePicker = () => setFlamePicker({ open: false });
    const handleFlameFolderPick = (pathValue) => {
        setSelectedFlameFolder(pathValue);
        closeFlamePicker();
        // Optionally, filter expFiles for flame CSVs here or trigger backend sync
        // You can add logic to fetch flame files if needed
    };
  const [projectPath, setProjectPath] = useState(null); 
    const [modal, setModal] = useState({ show: false, type: 'success', title: '', content: null });
    const [mvpUnlockPrompt, setMvpUnlockPrompt] = useState({ open: false, error: '' });
    const [mvpUnlockInput, setMvpUnlockInput] = useState('');
    const mvpUnlockInputRef = useRef(null);
    const [picker, setPicker] = useState({ open: false, mode: 'open' });
    const [dataPicker, setDataPicker] = useState({ open: false, type: 'sim' });
    const [planPickerOpen, setPlanPickerOpen] = useState(false);
    const location = useLocation();
    const navigate = useNavigate();
  const [aiChatHistory, setAiChatHistory] = useState([]); 
  const [checklistState, setChecklistState] = useState({});
  // Save function of the Project Description tab while it is open (see ProjectDescriptionPage).
  const descriptionSaveRef = useRef(null);
    const [projectsRefreshKey, setProjectsRefreshKey] = useState(0);
    const [isLight, setIsLight] = useState(() => {
            if (typeof window === 'undefined') return false;
            const stored = window.localStorage.getItem('exda-theme');
            if (stored === 'light') return true;
            if (stored === 'dark') return false;
            return window.matchMedia?.('(prefers-color-scheme: light)')?.matches ?? false;
    });

    useEffect(() => {
        if (typeof window === 'undefined') return;
        window.localStorage.setItem(MVP_MODE_STORAGE_KEY, isMvpMode ? 'true' : 'false');
    }, [isMvpMode]);

  // --- PLAN STATE ---
  const [experiments, setExperiments] = useState([]);
  const [planName, setPlanName] = useState("Experiment_Plan"); 
  const [planMeta, setPlanMeta] = useState({ objective: "", description: "" });
  
  const [saveFormat, setSaveFormat] = useState('json');
  // Files that could not be read when the project was opened (damaged or half
  // synced). They are never saved over: the app would replace them with an
  // empty plan or empty ticks. Cleared when the project is opened again.
  const [unreadableAtOpen, setUnreadableAtOpen] = useState({ plan: '', checklist: '' });
  const [simulationData, setSimulationData] = useState([]);
  const [experimentalData, setExperimentalData] = useState([]);
  const experimentalFlameData = null;
  const [selectedCases, setSelectedCases] = useState([]);
  const [projectStatusFromFile, setProjectStatusFromFile] = useState('');
  // 9f: date the user archived the project ('' when not archived), and the open archive dialog.
  const [projectArchivedAt, setProjectArchivedAt] = useState('');
  const [archiveDialog, setArchiveDialog] = useState(null);  // { mode: 'archive' } | { mode: 'unarchive', target }
  const [isUpdatingProjectStatus, setIsUpdatingProjectStatus] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [settings, setSettings] = useState({ 
    useRaw: false, cutoff: 100, order: 4, impulseDrop: 0.05, 
    showVentLines: true, useShortNames: true,
    ewtMaxNumPeaks: 5, ewtNumModes: 5, ewtSelectedPath: '', ewtMaxPoints: 2000,
    pressureChannelIndex: 0, ewtChannelIndex: 0,
    pressureInputUnit: FROM_FILE_UNIT, ewtInputUnit: DEFAULT_INPUT_UNIT,
    pressureConvertToKpa: true, ewtConvertToKpa: true,
    pressureTickCount: 10, ewtTickCount: 10,
    showRawReference: true,
    experimentalUseRaw: false,
    experimentalCutoff: 100,
    experimentalOrder: 4,
    // EXDA-Check B2/B4: explicit gauge/absolute choice; baseline is opt-in.
    pressureReference: 'gauge',
    simulationPressureReference: 'gauge',
    baselineEnabled: false,
    baselineMethod: 'mean',
    baselineStart: '',
    baselineEnd: '',
    analysisLimitTimeWindow: false,
    analysisWindowStart: '',
    analysisWindowEnd: '',
  });
  const [sessionFiles, setSessionFiles] = useState([]);
    const [expFiles, setExpFiles] = useState([]);
    const [selectedExpFolder, setSelectedExpFolder] = useState("");

  const activeTab = resolveTabFromPath(location.pathname) || 'home';
  const setActiveTab = useCallback((tab) => {
      const safeTab = isTabAllowed(tab) ? tab : (projectPath ? fallbackProjectTab : 'home');
      const nextPath = TAB_PATHS[safeTab] || '/';
      if (location.pathname !== nextPath) {
          navigate(nextPath);
      }
  }, [fallbackProjectTab, isTabAllowed, location.pathname, navigate, projectPath]);

  const renderHeaderTabButton = useCallback((tabId) => {
      const tabConfig = HEADER_ACTIONS[tabId];
      if (!tabConfig) return null;
      const Icon = tabConfig.icon;
      return (
          <button
              key={tabId}
              onClick={() => setActiveTab(tabId)}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-md border text-xs font-semibold transition ${activeTab === tabId ? 'border-primary bg-primary/15 text-primary' : 'border-border text-foreground hover:border-ring'}`}
              title={tabConfig.title}
              aria-label={tabConfig.title}
          >
              <Icon size={16} />
          </button>
      );
  }, [activeTab, setActiveTab]);

  const handleMvpModeToggle = useCallback(() => {
      if (!isMvpMode) {
          setIsMvpMode(true);
          return;
      }
      const configuredPassword = getMvpUnlockPassword();
      if (!configuredPassword) {
          setIsMvpMode(false);
          return;
      }
      setMvpUnlockInput('');
      setMvpUnlockPrompt({ open: true, error: '' });
  }, [isMvpMode]);

  const closeMvpUnlockPrompt = useCallback(() => {
      setMvpUnlockPrompt({ open: false, error: '' });
      setMvpUnlockInput('');
  }, []);

  const confirmMvpUnlockPrompt = useCallback(() => {
      const configuredPassword = getMvpUnlockPassword();
      if (mvpUnlockInput === configuredPassword) {
          setIsMvpMode(false);
          closeMvpUnlockPrompt();
          return;
      }
      setMvpUnlockPrompt({ open: true, error: 'Incorrect password. MVP mode remains enabled.' });
  }, [closeMvpUnlockPrompt, mvpUnlockInput]);

  const renderMvpModeButton = useCallback(() => (
      <button
          onClick={handleMvpModeToggle}
          className={`inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-md border px-3 text-[11px] font-semibold uppercase tracking-widest transition ${isMvpMode ? 'border-primary bg-primary/15 text-primary' : 'border-border text-foreground hover:border-ring'}`}
          aria-pressed={isMvpMode}
          title={isMvpMode ? 'Disable MVP mode (password protected when configured)' : 'Enable MVP mode'}
      >
          MVP
      </button>
  ), [handleMvpModeToggle, isMvpMode]);

  useEffect(() => {
      if (location.pathname === '/analysis') {
          navigate(TAB_PATHS[fallbackProjectTab], { replace: true });
          return;
      }
      if (!resolveTabFromPath(location.pathname)) {
          navigate('/', { replace: true });
          return;
      }
      if (!isTabAllowed(activeTab)) {
          navigate(projectPath ? TAB_PATHS[fallbackProjectTab] : TAB_PATHS.home, { replace: true });
      }
  }, [activeTab, fallbackProjectTab, isTabAllowed, location.pathname, navigate, projectPath]);

  useEffect(() => {
      if (!mvpUnlockPrompt.open) return;
      const timer = setTimeout(() => {
          mvpUnlockInputRef.current?.focus();
      }, 0);
      return () => clearTimeout(timer);
  }, [mvpUnlockPrompt.open]);

  const mvpUnlockModal = mvpUnlockPrompt.open ? (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm px-4">
          <div className="w-full max-w-md rounded-xl border border-sidebar-border bg-card shadow-sm p-5">
              <div className="flex items-start justify-between gap-4">
                  <div>
                      <h3 className="text-base font-bold text-foreground">Developer Password Required</h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                          Enter password to disable MVP mode.
                      </p>
                  </div>
                  <button
                      type="button"
                      onClick={closeMvpUnlockPrompt}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Close password prompt"
                  >
                      <X size={16} />
                  </button>
              </div>
              <div className="mt-4">
                  <input
                      ref={mvpUnlockInputRef}
                      type="password"
                      value={mvpUnlockInput}
                      onChange={(event) => {
                          setMvpUnlockInput(event.target.value);
                          if (mvpUnlockPrompt.error) {
                              setMvpUnlockPrompt({ open: true, error: '' });
                          }
                      }}
                      onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                              event.preventDefault();
                              confirmMvpUnlockPrompt();
                          }
                          if (event.key === 'Escape') {
                              event.preventDefault();
                              closeMvpUnlockPrompt();
                          }
                      }}
                      className="w-full rounded-md border border-sidebar-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                      placeholder="Password"
                      aria-label="MVP unlock password"
                  />
                  {mvpUnlockPrompt.error && (
                      <p className="mt-2 text-xs text-destructive">{mvpUnlockPrompt.error}</p>
                  )}
              </div>
              <div className="mt-5 flex justify-end gap-2">
                  <button
                      type="button"
                      onClick={closeMvpUnlockPrompt}
                      className="px-3 py-2 rounded-md border border-border bg-muted text-sm font-semibold text-foreground hover:bg-muted/80"
                  >
                      Cancel
                  </button>
                  <button
                      type="button"
                      onClick={confirmMvpUnlockPrompt}
                      className="px-3 py-2 rounded-md border border-primary/40 bg-primary/15 text-sm font-semibold text-primary hover:bg-primary/25"
                  >
                      Disable MVP
                  </button>
              </div>
          </div>
      </div>
  ) : null;


  /**
   * REFRESH PERSISTENCE LOGIC: Sync with Backend Folder State
   * Replaces volatile localStorage-only logic with server-side truth.
   */
  const fetchJsonWithRetry = useCallback(async (url, options = {}, retries = 4, delayMs = 600) => {
      let lastError = null;
      for (let attempt = 0; attempt <= retries; attempt += 1) {
          try {
              const res = await fetch(url, options);
              const data = await res.json();
              if (!res.ok) {
                  throw new Error(data?.error || `Request failed (${res.status})`);
              }
              return data;
          } catch (err) {
              lastError = err;
              if (attempt === retries) break;
              await new Promise((resolve) => setTimeout(resolve, delayMs));
          }
      }
      throw lastError || new Error('Request failed');
  }, []);

  useEffect(() => {
      const syncProject = async () => {
          const resumeOnStartup = localStorage.getItem('resumeOnStartup') === 'true';
          const resumeOnce = localStorage.getItem('resumeOnStartupOnce') === 'true';
          if (!resumeOnStartup && !resumeOnce) return;
          if (resumeOnce) localStorage.removeItem('resumeOnStartupOnce');
          const savedPath = localStorage.getItem('currentProjectPath');
          if (!savedPath) return;

          // Add any missing standard folders, as opening a project by hand
          // does. A folder that is not an EXDA project is left untouched (the
          // route answers needsSetup), and a failure here never blocks the resume.
          try {
              await fetch(`${apiBaseUrl}/open_project_path`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ projectPath: savedPath }),
              });
          } catch (e) {
              console.warn('Could not check the project folders on resume:', e);
          }

          try {
              // Pulse check: Fetch current directory state (Plan and Raw Data) from backend
              const state = await fetchJsonWithRetry(
                  `${apiBaseUrl}/get_project_state?projectPath=${encodeURIComponent(savedPath)}`
              );

              if (state.success) {
                  setProjectPath(savedPath);
                  if (state.planFile) rememberVersion(savedPath, FILE_KINDS.plan(state.planFile), state.planVersion);
                  rememberVersion(savedPath, FILE_KINDS.checklist, state.checklistVersion);
                  // Always start a loaded project on the first workspace tab
                  // unless a more specific pending tab was already requested.
                  if (!localStorage.getItem('pendingTab')) {
                      localStorage.setItem('pendingTab', fallbackProjectTab);
                  }
                  // 1. Recover the most recent Experiment Plan
                  if (state.plan) {
                      setExperiments(state.plan.experiments || []);
                      setPlanName(state.plan.planName || "Loaded_Plan");
                      if (state.plan.meta) setPlanMeta(state.plan.meta);
                  }
                  const statusFromFile = (state.project_status?.status || '').toString().toLowerCase();
                  setProjectStatusFromFile(statusFromFile);
                  setProjectArchivedAt(String(state.project_status?.archivedAt || ''));
                  
                  // 2. Recover the Data file list from the project folder
                  // This ensures the Data tab doesn't go empty after a browser refresh
                  if (state.data_files) {
                      setExpFiles(state.data_files);
                  }
                  if (state.checklist_state && typeof state.checklist_state === 'object') {
                      setChecklistState(state.checklist_state);
                  }
                  const planProblems = Array.isArray(state.planProblems) ? state.planProblems : [];
                  const checklistProblem = state.checklistProblem || null;
                  if (planProblems.length || checklistProblem) {
                      const describe = (items) => items.map((item) => `${item.file} (${item.error})`).join('; ');
                      setUnreadableAtOpen({
                          plan: planProblems.length ? describe(planProblems) : '',
                          checklist: checklistProblem ? describe([checklistProblem]) : '',
                      });
                      setModal({
                          show: true,
                          type: 'error',
                          title: 'Some project files cannot be read',
                          content: (
                              <div className="space-y-2 text-sm">
                                  <p>These files are damaged or incomplete (for example half copied from a shared or cloud folder):</p>
                                  <ul className="list-disc space-y-1 pl-5 text-xs">
                                      {[...planProblems, ...(checklistProblem ? [checklistProblem] : [])].map((item) => (
                                          <li key={item.file}><span className="font-semibold">{item.file}</span>: {item.error}</li>
                                      ))}
                                  </ul>
                                  <p>
                                      {planProblems.length ? 'The Plan and its runs are not saved' : 'The checklist ticks are not saved'}
                                      {planProblems.length && checklistProblem ? ', nor the checklist ticks,' : ''} until the file is fixed,
                                      so EXDA never replaces it with an empty version. The other tabs save as usual.
                                  </p>
                                  <p>
                                      Restore the file from the project&apos;s <span className="font-semibold">History</span> folder
                                      (or a backup), or move it away, then open the project again.
                                  </p>
                              </div>
                          ),
                      });
                  }
              }
          } catch (e) {
              console.error("Critical State Sync Error:", e);
              const message = (e?.message || '').toString();
              const missingSavedPath = /Project path (not found|is not a directory|required)/i.test(message);

              if (missingSavedPath) {
                  setProjectPath(null);
                  setExperiments([]);
                  setExpFiles([]);
                  setProjectStatusFromFile('');
                  localStorage.removeItem('currentProjectPath');
                  localStorage.removeItem('lastProjectPath');
                  localStorage.removeItem('pendingTab');
                  setModal({
                      show: true,
                      type: 'error',
                      title: 'Saved Project Not Available',
                      content: 'The last saved project path does not exist on this machine. This can happen when switching between macOS and Linux/VM environments. Please reopen the project from its local path.',
                  });
                  return;
              }

              setModal({
                  show: true,
                  type: 'error',
                  title: 'Sync Failed',
                  content: `Could not restore project state from disk.${message ? ` ${message}` : ''}`,
              });
          }
      };

      syncProject();
  }, [apiBaseUrl, fallbackProjectTab, fetchJsonWithRetry]); // Run once on mount/refresh

  /**
   * Effect: Local Backup (Redundancy)
   */
  useEffect(() => {
      if (projectPath) {
          localStorage.setItem('experimentPlanData', JSON.stringify({ 
              planName, 
              experiments, 
              meta: planMeta 
          }));
      }
  }, [experiments, planName, planMeta, projectPath]);

  useEffect(() => {
      if (!projectPath) return;
      const pendingTab = localStorage.getItem('pendingTab');
      const resolvedPendingTab = pendingTab === 'filter'
          ? (isMvpMode ? 'raw_pressure_analysis' : 'pressure_analysis')
          : pendingTab;
      if (resolvedPendingTab && TAB_PATHS[resolvedPendingTab]) {
          localStorage.removeItem('pendingTab');
          setActiveTab(resolvedPendingTab);
      }
  }, [isMvpMode, projectPath, setActiveTab]);

  useEffect(() => {
      const root = document.documentElement;
      root.classList.toggle('light', isLight);
      window.localStorage.setItem('exda-theme', isLight ? 'light' : 'dark');
  }, [isLight]);

  const notify = useCallback((type, title, content) => {
      setModal({ show: true, type, title, content });
  }, []);

  // A refused save (changed elsewhere / project open in another app) is shown
  // even during silent auto-save, once per message until the next success.
  const shownConflictsRef = useRef(new Set());
  const reportStoreConflict = useCallback((message) => {
      const text = String(message || 'Not saved: the file changed elsewhere.');
      if (shownConflictsRef.current.has(text)) return;
      shownConflictsRef.current.add(text);
      notify('error', 'Not saved', text);
  }, [notify]);

  // One writer per project: this window holds the project lock, or is read-only.
  const [projectLock, setProjectLock] = useState({ owned: null, holder: null });
  // Read-only: another window holds the project, or the user archived it (9f).
  const lockReadOnly = projectLock.owned === false;
  const isArchived = projectStatusFromFile === 'archived';
  const isReadOnly = lockReadOnly || isArchived;
  const callProjectLock = useCallback(async (action, extra = {}) => {
      if (!projectPath) return null;
      try {
          const res = await fetch(`${apiBaseUrl}/project_lock`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectPath, action, client: 'EXDA window', clientId: getClientId(), ...extra }),
              keepalive: action === 'release',
          });
          const data = await res.json();
          if (!res.ok || !data?.success) return null;
          return data;
      } catch {
          return null;
      }
  }, [apiBaseUrl, projectPath]);

  useEffect(() => {
      if (!projectPath) {
          setProjectLock({ owned: null, holder: null });
          return undefined;
      }
      let cancelled = false;
      const apply = (data) => {
          if (cancelled || !data) return;
          setProjectLock({ owned: Boolean(data.owned), holder: data.holder || null });
      };
      callProjectLock('acquire').then(apply);
      const timer = window.setInterval(() => {
          callProjectLock('heartbeat').then(apply);
      }, 30000);
      // When the page closes or reloads, release the lock and retire this window id
      // ('closing'): a lock request still in flight from this page is then ignored
      // by the backend instead of locking the project for a page that is gone.
      let closedId = null;
      const releaseOnUnload = () => {
          const id = getClientId();
          if (closedId === id) return; // beforeunload and pagehide both fire
          closedId = id;
          try {
              // text/plain: a beacon cannot send a CORS preflight; the backend parses the body as JSON.
              const blob = new Blob([JSON.stringify({ projectPath, action: 'release', clientId: id, closing: true })], { type: 'text/plain' });
              navigator.sendBeacon(`${apiBaseUrl}/project_lock`, blob);
          } catch {
              // best effort; a stale lock expires after 2 minutes
          }
      };
      // Page restored from the back/forward cache: its old id was retired, so
      // continue with a new one and ask for the lock again.
      const resumeFromCache = (event) => {
          if (!event.persisted) return;
          renewClientId();
          callProjectLock('acquire').then(apply);
      };
      window.addEventListener('beforeunload', releaseOnUnload);
      window.addEventListener('pagehide', releaseOnUnload);
      window.addEventListener('pageshow', resumeFromCache);
      return () => {
          cancelled = true;
          window.clearInterval(timer);
          window.removeEventListener('beforeunload', releaseOnUnload);
          window.removeEventListener('pagehide', releaseOnUnload);
          window.removeEventListener('pageshow', resumeFromCache);
          callProjectLock('release');
          forgetVersions(projectPath);
      };
  }, [apiBaseUrl, callProjectLock, projectPath]);

  const confirmWithModal = ({
      title,
      content,
      confirmLabel = 'Confirm',
      cancelLabel = 'Cancel',
      type = 'error',
      confirmVariant = 'destructive'
  }) => new Promise((resolve) => {
      let settled = false;
      const finalize = (value) => {
          if (settled) return;
          settled = true;
          setModal((prev) => ({ ...prev, show: false }));
          resolve(value);
      };
      setModal({
          show: true,
          type,
          title,
          content,
          onClose: () => finalize(false),
          actions: [
              {
                  label: cancelLabel,
                  variant: 'ghost',
                  onClick: () => {
                      finalize(false);
                  }
              },
              {
                  label: confirmLabel,
                  variant: confirmVariant,
                  onClick: () => {
                      finalize(true);
                  }
              }
          ]
      });
  });
  
  const formatName = useCallback((p) => {
      if (!p) return "Unknown";
      const parts = String(p).split(/[/\\]/).filter(Boolean);
      if (!parts.length) return "Unknown";
      const postProcessingIdx = parts.indexOf('postProcessing');
      const baseName =
          postProcessingIdx > 0
              ? (parts[postProcessingIdx - 1] || parts[parts.length - 1])
              : parts[parts.length - 1];

      if (!settings.useShortNames) return baseName;
      // Short name for case names such as "<PREFIX>-<SERIES>-<n>…-L…-D…".
      const m = baseName.match(/([A-Za-z0-9]+-[A-Za-z0-9]+-\d+).*?-(L\w+)-(D\w+)/);
      return m ? `${m[1]}-${m[2]}-${m[3]}` : baseName.length > 30 ? `${baseName.substring(0, 27)}...` : baseName;
  }, [settings.useShortNames]);
  
  const stringToColor = useCallback(
      (str) => `hsl(${Math.abs(String(str || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % 360}, 70%, 60%)`,
      []
  );

  const {
      plotData,
      analysisResults,
      isProcessing,
      processFile,
      requestAnalysis,
  } = useAnalysisPipeline({
      apiBaseUrl,
      projectPath,
      activeTab,
      selectedCases,
      experimentalData,
      experimentalFlameData,
      settings,
      formatName,
      stringToColor,
  });

  const {
      onSimFolder,
      onExpFolder,
      onFileSelect,
      onRemoveCase,
      onToggleCase,
  } = useDataImportPipeline({
      apiBaseUrl,
      projectPath,
      sessionFiles,
      expFiles,
      simulationData,
      experimentalData,
      settings,
      processFile,
      notify,
      setSessionFiles,
      setExpFiles,
      setSelectedExpFolder,
      setSimulationData,
      setSelectedCases,
      setExperimentalData,
  });

  const projectStatus = (() => {
      const fromFile = (projectStatusFromFile || '').toString().toLowerCase();
      if (['planning', 'active', 'archived'].includes(fromFile)) return fromFile;
      const explicit = (planMeta?.status || '').toString().toLowerCase();
      if (['planning', 'active', 'archived'].includes(explicit)) return explicit;
      const total = experiments.length;
      const done = experiments.filter((e) => e.done).length;
      if (!total) return 'planning';
      if (done >= total) return 'archived';
      return 'active';
  })();

  const projectStatusClassName = (() => {
      if (projectStatus === 'active') return 'bg-success/15 text-success border-success/40';
      if (projectStatus === 'planning') return 'bg-warning/15 text-warning border-warning/40';
      return 'bg-muted/20 text-muted-foreground border-border';
  })();

  const updateWorkspaceProjectStatus = useCallback(async (nextStatus) => {
      const normalized = String(nextStatus || '').toLowerCase().trim();
      if (!projectPath) return;
      if (!PROJECT_STATUS_OPTIONS.includes(normalized)) return;
      if (normalized === projectStatus) return;
      // Archiving checks the reports and runs first; unarchiving needs a name and a reason (9f).
      if (normalized === 'archived') {
          setArchiveDialog({ mode: 'archive' });
          return;
      }
      if (isArchived) {
          setArchiveDialog({ mode: 'unarchive', target: normalized });
          return;
      }

      setIsUpdatingProjectStatus(true);
      try {
          const res = await fetch(`${apiBaseUrl}/update_project_status`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectPath, status: normalized })
          });
          const data = await res.json();
          if (!res.ok || !data?.success) {
              throw new Error(data?.error || `Request failed (${res.status})`);
          }
          setProjectStatusFromFile(normalized);
          setPlanMeta((prev) => ({ ...(prev || {}), status: normalized }));
      } catch (error) {
          notify('error', 'Status Update Failed', error?.message || 'Could not update project status.');
      } finally {
          setIsUpdatingProjectStatus(false);
      }
  }, [apiBaseUrl, isArchived, notify, projectPath, projectStatus]);

  const formatLastSaved = (value) => {
      if (!value) return 'Not saved yet';
      try {
          const clock = formatExdaClock(value);
          return clock ? `Saved ${clock}` : 'Saved';
      } catch {
          return 'Saved';
      }
  };

  const openPicker = (mode) => setPicker({ open: true, mode });
  const closePicker = () => setPicker((prev) => ({ ...prev, open: false }));

    const openDataPicker = (type) => setDataPicker({ open: true, type });
    const closeDataPicker = () => setDataPicker((prev) => ({ ...prev, open: false }));

    const openProjectByPath = async (projectPathValue, nextTab = fallbackProjectTab) => {
      const normalizedRequestedTab = (() => {
          const raw = String(nextTab || '').trim();
          if (!raw) return fallbackProjectTab;
          if (TAB_PATHS[raw]) return raw;
          const fromPath = resolveTabFromPath(raw.startsWith('/') ? raw : `/${raw}`);
          return fromPath || fallbackProjectTab;
      })();
      try {
          const requestOpen = async (createStructure) => {
              const res = await fetch(`${apiBaseUrl}/open_project_path`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ projectPath: projectPathValue, createStructure })
              });
              return res.json();
          };
          let d = await requestOpen(false);
          if (!d.success && d.needsSetup) {
              // Never turn an ordinary folder into a project without asking.
              const folderName = String(projectPathValue).split(/[\\/]/).filter(Boolean).pop() || projectPathValue;
              const create = await confirmWithModal({
                  title: 'Not an EXDA project yet',
                  content: (
                      <div className="space-y-2">
                          <p>
                              <span className="font-semibold text-foreground">{folderName}</span> has no EXDA project folders.
                          </p>
                          <p>
                              Create them here (Plan, Raw_Data, Clean_Data, Reports, Procedures, …) and open it as a project?
                              If you meant a folder that contains projects, cancel and open one of the projects inside it.
                          </p>
                      </div>
                  ),
                  confirmLabel: 'Create project folders',
                  cancelLabel: 'Cancel',
                  type: 'question',
                  confirmVariant: 'primary',
              });
              if (!create) return;
              d = await requestOpen(true);
          }
              if (d.success) {
                  setProjectPath(d.path);
                  localStorage.setItem('currentProjectPath', d.path);
                  localStorage.setItem('lastProjectPath', d.path);
                  localStorage.setItem('resumeOnStartupOnce', 'true');
                  recordRecentProject(d.path);
                  const targetTab = isTabAllowed(normalizedRequestedTab) ? normalizedRequestedTab : fallbackProjectTab;
                  localStorage.setItem('pendingTab', targetTab);
                  window.location.reload();
              } else {
              notify('error', 'Open Failed', d.error || 'Could not open project');
          }
      } catch {
          notify('error', 'Connection Failed', 'Backend not running?');
      }
  };

  const createProjectAtPath = async (parentPath, projectName) => {
      try {
          const res = await fetch(`${apiBaseUrl}/create_project_at_path`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ parentPath, projectName })
          });
          const d = await res.json();
              if (d.success) {
                  setProjectPath(d.path);
                  localStorage.setItem('currentProjectPath', d.path);
                  localStorage.setItem('lastProjectPath', d.path);
                  localStorage.setItem('resumeOnStartupOnce', 'true');
                  recordRecentProject(d.path);
                  localStorage.setItem('pendingTab', fallbackProjectTab);
                  window.location.reload();
              } else {
              notify('error', 'Create Failed', d.error || 'Could not create project');
          }
      } catch {
          notify('error', 'Connection Failed', 'Backend not running?');
      }
  };

    const handleDataFolderPick = (pathValue, type) => {
            const manualEvent = { target: { manualPath: pathValue } };
            if (type === 'sim') onSimFolder(manualEvent);
            else onExpFolder(manualEvent);
    };

  const savePlan = useCallback(async ({ silent = false } = {}) => {
      if(!projectPath) {
          if (!silent) notify('error', 'Save Failed', 'No project selected');
          return { success: false, error: 'No project selected' };
      }
      if (unreadableAtOpen.plan) {
          const error = `The plan was not saved: ${unreadableAtOpen.plan} could not be read when the project was opened. Restore it, then open the project again.`;
          if (!silent) notify('error', 'Plan Not Saved', error);
          return { success: false, error, unreadable: true };
      }
      let content = JSON.stringify({ planName, experiments, meta: planMeta }, null, 2);
      const filename = `${planName}.${saveFormat}`;
      try {
          const res = await fetch(`${apiBaseUrl}/save_plan`, {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({
                  projectPath,
                  filename,
                  content,
                  baseVersion: baseVersionFor(projectPath, FILE_KINDS.plan(filename)),
              })
          });
          const d = await res.json();
          if (isStoreConflict(res, d)) {
              reportStoreConflict(d.error);
              return { success: false, error: d.error, conflict: true };
          }
          if(d.success) {
              rememberVersion(projectPath, FILE_KINDS.plan(filename), d.version);
              setLastSavedAt(new Date());
              if (!silent) notify('success', 'Plan Saved', d.path);
              return { success: true, path: d.path };
          } else if (!silent) {
              notify('error', 'Save Failed', d.error);
          }
          return { success: false, error: d.error || 'Save failed' };
      } catch {
          if (!silent) notify('error', 'Network Error', 'Save failed');
          return { success: false, error: 'Network error' };
      }
  }, [apiBaseUrl, experiments, notify, planMeta, planName, projectPath, reportStoreConflict, saveFormat, unreadableAtOpen.plan]);

  const normalizeSensorsStateForSave = useCallback((payload) => {
      if (!payload || typeof payload !== 'object') {
          return { selectedGroup: '', mappingsByGroup: {}, groupNotes: {} };
      }
      const rawGroups = payload?.mappingsByGroup && typeof payload.mappingsByGroup === 'object'
          ? payload.mappingsByGroup
          : {};
      const rawNotes = payload?.groupNotes && typeof payload.groupNotes === 'object'
          ? payload.groupNotes
          : {};
      const mappingsByGroup = Object.fromEntries(
          Object.entries(rawGroups).map(([groupName, sensors]) => ([
              String(groupName || '').trim(),
              Array.isArray(sensors) ? sensors : [],
          ])).filter(([groupName]) => Boolean(groupName)),
      );
      const groupNotes = Object.fromEntries(
          Object.entries(rawNotes).map(([groupName, note]) => ([
              String(groupName || '').trim(),
              String(note || ''),
          ])).filter(([groupName]) => Boolean(groupName)),
      );
      const selectedGroup = String(payload?.selectedGroup || '').trim();
      return { selectedGroup, mappingsByGroup, groupNotes };
  }, []);

  const hasSensorsStateForSave = useCallback((state) => {
      if (!state || typeof state !== 'object') return false;
      const groups = state.mappingsByGroup && typeof state.mappingsByGroup === 'object' ? state.mappingsByGroup : {};
      const notes = state.groupNotes && typeof state.groupNotes === 'object' ? state.groupNotes : {};
      if (Object.keys(groups).length > 0) return true;
      if (Object.keys(notes).length > 0) return true;
      return Boolean(String(state.selectedGroup || '').trim());
  }, []);

  const saveProject = useCallback(async ({ silent = false } = {}) => {
      if (!projectPath) {
          if (!silent) notify('error', 'Save Failed', 'No project selected');
          return { success: false, error: 'No project selected' };
      }
      if (isArchived) {
          const message = 'Read-only: this project is archived. Nothing was saved.';
          if (!silent) notify('error', 'Read-only', message);
          return { success: false, error: message, readOnly: true };
      }
      if (isReadOnly) {
          const holder = projectLock.holder || {};
          const where = holder.sameApp
              ? 'in another tab or window of this EXDA'
              : `on ${holder.host || 'another computer'} by ${holder.user || 'another user'}`;
          const message = `Read-only: this project is open for editing ${where}. Nothing was saved.`;
          if (!silent) notify('error', 'Read-only', message);
          return { success: false, error: message, readOnly: true };
      }

      // A file that could not be read at open is skipped (never saved over);
      // the other modules are still saved.
      const skipped = [];
      const planResult = await savePlan({ silent: true });
      if (planResult?.unreadable) {
          skipped.push(planResult.error);
      } else if (!planResult?.success) {
          if (!silent) notify('error', 'Save Failed', planResult?.error || 'Could not save plan');
          return { success: false, error: planResult?.error || 'Could not save plan' };
      }

      let sensorsPath = '';
      let camerasPath = '';
      let daqPath = '';
      let gasPath = '';
      let checklistPath = '';
      try {
          // Ensure DAQ metadata is also persisted to Reports/daq_systems.json
          const loadRes = await fetch(`${apiBaseUrl}/get_daq_systems?projectPath=${encodeURIComponent(projectPath)}`);
          const loadPayload = await loadRes.json();
          if (!loadRes.ok || !loadPayload?.success) {
              throw new Error(loadPayload?.error || 'Could not load DAQ systems for save');
          }
          const daqSystems = Array.isArray(loadPayload?.daqSystems) ? loadPayload.daqSystems : [];
          const saveRes = await fetch(`${apiBaseUrl}/save_daq_systems`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  projectPath,
                  daqSystems,
                  baseVersion: loadPayload.version,
              }),
          });
          const savePayload = await saveRes.json();
          if (isStoreConflict(saveRes, savePayload)) reportStoreConflict(savePayload.error);
          if (saveRes.ok && savePayload?.success) rememberVersion(projectPath, FILE_KINDS.daq, savePayload.version);
          if (!saveRes.ok || !savePayload?.success) {
              throw new Error(savePayload?.error || 'Could not save DAQ systems');
          }
          daqPath = savePayload.path || '';
      } catch (error) {
          if (!silent) notify('error', 'Partial Save', `DAQ Systems could not be saved; the modules after it were not saved either.${error?.message ? ` ${error.message}` : ''}`);
          return { success: false, error: error?.message || 'Could not save DAQ systems' };
      }

      try {
          // Ensure Gas Mixing state is persisted to Reports/gas_mixing.json
          const loadRes = await fetch(`${apiBaseUrl}/get_gas_mixing?projectPath=${encodeURIComponent(projectPath)}`);
          const loadPayload = await loadRes.json();
          if (!loadRes.ok || !loadPayload?.success) {
              throw new Error(loadPayload?.error || 'Could not load Gas Mixing state for save');
          }
          const records = Array.isArray(loadPayload?.records) ? loadPayload.records : [];
          const selectedGroup = String(loadPayload?.selectedGroup || '');
          const selectedRunName = String(loadPayload?.selectedRunName || '');
          const verificationMeta =
              loadPayload?.verificationMeta && typeof loadPayload.verificationMeta === 'object'
                  ? loadPayload.verificationMeta
                  : undefined;
          const saveRes = await fetch(`${apiBaseUrl}/save_gas_mixing`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  projectPath,
                  records,
                  selectedGroup,
                  selectedRunName,
                  verificationMeta,
                  baseVersion: loadPayload.version,
              }),
          });
          const savePayload = await saveRes.json();
          if (isStoreConflict(saveRes, savePayload)) reportStoreConflict(savePayload.error);
          if (saveRes.ok && savePayload?.success) rememberVersion(projectPath, FILE_KINDS.gas, savePayload.version);
          if (!saveRes.ok || !savePayload?.success) {
              throw new Error(savePayload?.error || 'Could not save Gas Mixing');
          }
          gasPath = savePayload.path || '';
      } catch (error) {
          if (!silent) notify('error', 'Partial Save', `Gas Mixing could not be saved; the modules after it were not saved either.${error?.message ? ` ${error.message}` : ''}`);
          return { success: false, error: error?.message || 'Could not save Gas Mixing' };
      }

      if (unreadableAtOpen.checklist) {
          skipped.push(`The checklist ticks were not saved: ${unreadableAtOpen.checklist} could not be read when the project was opened.`);
      } else try {
          const saveChecklistRes = await fetch(`${apiBaseUrl}/save_checklist_state`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  projectPath,
                  checklistState,
                  baseVersion: baseVersionFor(projectPath, FILE_KINDS.checklist),
              }),
          });
          const saveChecklistPayload = await saveChecklistRes.json();
          if (isStoreConflict(saveChecklistRes, saveChecklistPayload)) reportStoreConflict(saveChecklistPayload.error);
          if (saveChecklistRes.ok && saveChecklistPayload?.success) {
              rememberVersion(projectPath, FILE_KINDS.checklist, saveChecklistPayload.version);
          }
          if (!saveChecklistRes.ok || !saveChecklistPayload?.success) {
              throw new Error(saveChecklistPayload?.error || 'Could not save checklist state');
          }
          checklistPath = saveChecklistPayload.path || '';
      } catch (error) {
          if (!silent) notify('error', 'Partial Save', `The checklist ticks could not be saved; the modules after them were not saved either.${error?.message ? ` ${error.message}` : ''}`);
          return { success: false, error: error?.message || 'Could not save checklist state' };
      }

      try {
          const sensorsStorageKey = `exda:sensors-mapping:${projectPath}`;
          let localSensorsState = { selectedGroup: '', mappingsByGroup: {}, groupNotes: {} };
          try {
              const rawSensorsState = localStorage.getItem(sensorsStorageKey);
              const parsed = rawSensorsState ? JSON.parse(rawSensorsState) : {};
              localSensorsState = normalizeSensorsStateForSave(parsed);
          } catch {
              localSensorsState = { selectedGroup: '', mappingsByGroup: {}, groupNotes: {} };
          }

          // Read the saved mapping first. If it cannot be read, nothing is saved:
          // an empty mapping (or an old copy) without a version check would
          // replace the recorded one.
          const pageSensorsVersion = baseVersionFor(projectPath, FILE_KINDS.sensors);
          const getSensorsRes = await fetch(`${apiBaseUrl}/get_sensors_mapping?projectPath=${encodeURIComponent(projectPath)}`);
          const getSensorsPayload = await getSensorsRes.json();
          if (!getSensorsRes.ok || !getSensorsPayload?.success) {
              throw new Error(`The saved sensors mapping could not be read, so it was not saved. ${getSensorsPayload?.error || ''}`.trim());
          }
          const serverSensorsState = normalizeSensorsStateForSave(getSensorsPayload);
          const serverSensorsVersion = getSensorsPayload.version;

          const localHasState = hasSensorsStateForSave(localSensorsState);
          const serverHasState = hasSensorsStateForSave(serverSensorsState);
          let sensorsStateToSave = serverSensorsState;
          let sensorsBaseVersion = serverSensorsVersion;

          if (activeTab === 'sensors_mapping' && localHasState) {
              sensorsStateToSave = localSensorsState;
              // The local copy was edited from the version the page loaded.
              sensorsBaseVersion = pageSensorsVersion ?? serverSensorsVersion;
          } else if (serverHasState) {
              sensorsStateToSave = serverSensorsState;
          } else if (localHasState) {
              sensorsStateToSave = localSensorsState;
          }

          const response = await fetch(`${apiBaseUrl}/save_sensors_mapping`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  projectPath,
                  mappingsByGroup: sensorsStateToSave.mappingsByGroup || {},
                  groupNotes: sensorsStateToSave.groupNotes || {},
                  selectedGroup: String(sensorsStateToSave.selectedGroup || ''),
                  baseVersion: sensorsBaseVersion,
              }),
          });
          const payload = await response.json();
          if (isStoreConflict(response, payload)) reportStoreConflict(payload.error);
          if (response.ok && payload?.success) rememberVersion(projectPath, FILE_KINDS.sensors, payload.version);
          if (!response.ok || !payload?.success) {
              throw new Error(payload?.error || 'Could not save sensors mapping');
          }
          sensorsPath = payload.path || '';
      } catch (error) {
          if (!silent) notify('error', 'Partial Save', `Sensors Mapping could not be saved; the modules after it were not saved either.${error?.message ? ` ${error.message}` : ''}`);
          return { success: false, error: error?.message || 'Could not save sensors mapping' };
      }

      try {
          const camerasStorageKey = `exda:cameras-mapping:${projectPath}`;
          let localCamerasState = { selectedGroup: '', mappingsByGroup: {}, groupNotes: {} };
          try {
              const rawCamerasState = localStorage.getItem(camerasStorageKey);
              const parsed = rawCamerasState ? JSON.parse(rawCamerasState) : {};
              localCamerasState = normalizeSensorsStateForSave(parsed);
          } catch {
              localCamerasState = { selectedGroup: '', mappingsByGroup: {}, groupNotes: {} };
          }

          // Read the saved mapping first. If it cannot be read, nothing is saved:
          // an empty mapping (or an old copy) without a version check would
          // replace the recorded one.
          const pageCamerasVersion = baseVersionFor(projectPath, FILE_KINDS.cameras);
          const getCamerasRes = await fetch(`${apiBaseUrl}/get_cameras_mapping?projectPath=${encodeURIComponent(projectPath)}`);
          const getCamerasPayload = await getCamerasRes.json();
          if (!getCamerasRes.ok || !getCamerasPayload?.success) {
              throw new Error(`The saved cameras mapping could not be read, so it was not saved. ${getCamerasPayload?.error || ''}`.trim());
          }
          const serverCamerasState = normalizeSensorsStateForSave(getCamerasPayload);
          const serverCamerasVersion = getCamerasPayload.version;

          const localHasState = hasSensorsStateForSave(localCamerasState);
          const serverHasState = hasSensorsStateForSave(serverCamerasState);
          let camerasStateToSave = serverCamerasState;
          let camerasBaseVersion = serverCamerasVersion;

          if (activeTab === 'cameras_mapping' && localHasState) {
              camerasStateToSave = localCamerasState;
              // The local copy was edited from the version the page loaded.
              camerasBaseVersion = pageCamerasVersion ?? serverCamerasVersion;
          } else if (serverHasState) {
              camerasStateToSave = serverCamerasState;
          } else if (localHasState) {
              camerasStateToSave = localCamerasState;
          }

          const response = await fetch(`${apiBaseUrl}/save_cameras_mapping`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  projectPath,
                  mappingsByGroup: camerasStateToSave.mappingsByGroup || {},
                  groupNotes: camerasStateToSave.groupNotes || {},
                  selectedGroup: String(camerasStateToSave.selectedGroup || ''),
                  baseVersion: camerasBaseVersion,
              }),
          });
          const payload = await response.json();
          if (isStoreConflict(response, payload)) reportStoreConflict(payload.error);
          if (response.ok && payload?.success) rememberVersion(projectPath, FILE_KINDS.cameras, payload.version);
          if (!response.ok || !payload?.success) {
              throw new Error(payload?.error || 'Could not save cameras mapping');
          }
          camerasPath = payload.path || '';
      } catch (error) {
          if (!silent) notify('error', 'Partial Save', `Cameras Mapping could not be saved; Project Description was not saved either.${error?.message ? ` ${error.message}` : ''}`);
          return { success: false, error: error?.message || 'Could not save cameras mapping' };
      }

      // Project Description: pending changes in the open tab (otherwise already saved).
      if (descriptionSaveRef.current) {
          const descriptionResult = await descriptionSaveRef.current();
          if (!descriptionResult?.ok) {
              if (!silent) notify('error', 'Partial Save', `The other modules were saved, but Project Description could not be saved.${descriptionResult?.error ? ` ${descriptionResult.error}` : ''}`);
              return { success: false, error: descriptionResult?.error || 'Could not save the project description' };
          }
      }

      const savedItems = [
          { label: 'Project Description', ok: true },
          { label: 'Checklist', ok: Boolean(checklistPath) },
          { label: 'Plan', ok: Boolean(planResult?.path) },
          { label: 'DAQ Systems', ok: Boolean(daqPath) },
          { label: 'Sensors Mapping', ok: Boolean(sensorsPath) },
          { label: 'Cameras Mapping', ok: Boolean(camerasPath) },
          { label: 'Gas Mixing', ok: Boolean(gasPath) },
      ];

      const details = (
          <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Saved modules:</p>
              <ul className="space-y-1.5 text-xs">
                  {savedItems.map((item) => (
                      <li key={item.label} className="flex items-start gap-2">
                          <span className={item.ok ? 'text-success' : 'text-warning'}>
                              {item.ok ? '✓' : '•'}
                          </span>
                          <div className="min-w-0">
                              <div className="font-semibold text-foreground">
                                  {item.label}
                              </div>
                          </div>
                      </li>
                  ))}
              </ul>
          </div>
      );
      shownConflictsRef.current.clear();
      if (skipped.length) {
          if (!silent) {
              notify('error', 'Partly Saved', (
                  <div className="space-y-2">
                      {skipped.map((text) => <p key={text} className="text-xs text-warning">{text}</p>)}
                      {details}
                  </div>
              ));
          }
          return { success: false, error: skipped.join(' '), savedItems };
      }
      if (!silent) notify('success', 'Project Saved', details);
      return { success: true, savedItems };
  }, [activeTab, apiBaseUrl, checklistState, hasSensorsStateForSave, isArchived, isReadOnly, normalizeSensorsStateForSave, notify, projectLock.holder, projectPath, reportStoreConflict, savePlan, unreadableAtOpen.checklist]);

  const handleCloseProject = async () => {
      const confirmClose = await confirmWithModal({
          title: 'Close project?',
          content: 'Are you sure you want to close this project? This will return you to the home screen.',
          confirmLabel: 'Close Project',
          cancelLabel: 'Keep Open',
          type: 'error',
          confirmVariant: 'destructive'
      });
      if (!confirmClose) return;

      const confirmSave = await confirmWithModal({
          title: 'Save changes?',
          content: 'Do you want to save all project modules before closing?',
          confirmLabel: 'Save and Close',
          cancelLabel: 'Close Without Saving',
          type: 'success',
          confirmVariant: 'primary'
      });
      try {
          if (confirmSave) {
              const saveResult = await saveProject();
              if (!saveResult?.success) {
                  notify('error', 'Close Blocked', 'Project was not closed because save did not complete successfully.');
                  return;
              }
          }
      } catch {
          notify('error', 'Auto-save Failed', 'Could not save the latest project state before closing.');
          return;
      }
      setProjectPath(null);
      setProjectStatusFromFile('');
      localStorage.removeItem('currentProjectPath');
  };

  const openProjectFolder = async () => {
      if (!projectPath) return;
      try {
          const res = await fetch(`${apiBaseUrl}/reveal_project_path`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectPath })
          });
          const d = await res.json();
          if (!d.success) {
              notify('error', 'Open Folder Failed', d.error || 'Could not open project folder');
          }
      } catch {
          notify('error', 'Open Folder Failed', 'Could not connect to backend');
      }
  };

  const autoSaveRef = useRef({ ready: false });
  useEffect(() => {
      if (!projectPath) {
          autoSaveRef.current.ready = false;
          return;
      }
      if (!autoSaveRef.current.ready) {
          autoSaveRef.current.ready = true;
          return;
      }
      const timerId = setTimeout(() => {
          saveProject({ silent: true });
      }, 1200);
      return () => clearTimeout(timerId);
  }, [projectPath, saveProject]);

  useEffect(() => {
      const handler = (event) => {
          const target = event.target;
          const tag = target?.tagName?.toLowerCase();
          if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

          if (event.key === '?' || (event.shiftKey && event.key === '/')) {
              event.preventDefault();
              setShowShortcuts((prev) => !prev);
              return;
          }

          if (event.key.toLowerCase() === 'h' || event.code === 'KeyH') {
              setActiveTab('home');
          }
          if (event.key.toLowerCase() === 'p' || event.code === 'KeyP') {
              setActiveTab('projects');
          }
          if (event.key.toLowerCase() === 'd' || event.code === 'KeyD') {
              setActiveTab('data');
          }
      };
      window.addEventListener('keydown', handler);
      return () => window.removeEventListener('keydown', handler);
  }, [setActiveTab]);

  const importPlan = () => {
      if (!projectPath) return notify('error', 'Import Failed', 'Select project first');
      setPlanPickerOpen(true);
  };

  const loadPlanFromPath = async (filePath, fileName) => {
      try {
          const res = await fetch(
              `${apiBaseUrl}/read_project_file?path=${encodeURIComponent(filePath)}&projectPath=${encodeURIComponent(projectPath || '')}`
          );
          const d = await res.json();
          if (!d.success) {
              notify('error', 'Import Failed', d.error || 'Could not read plan');
              return;
          }
          const content = JSON.parse(d.content);
          const inferredPlanName = String(fileName || '')
              .replace(/\.json$/i, '')
              .trim();
          const importedPlanName = String(content.planName || '').trim();
          const shouldUseImportedName = importedPlanName && !/^loaded(?:_plan)?$/i.test(importedPlanName);
          setExperiments(content.experiments || []);
          setPlanName(shouldUseImportedName ? importedPlanName : (inferredPlanName || "Experiment_Plan"));
          if (content.meta) setPlanMeta(content.meta);
          notify('success', 'Imported', fileName || 'Plan');
      } catch {
          notify('error', 'Import Error', 'Failed to load plan');
      }
  };

  if (!projectPath) {
      return (
          <div className="w-full h-screen bg-background text-foreground flex flex-col overflow-hidden">
              {mvpUnlockModal}
              <header className="w-full sticky top-0 z-50 border-b border-sidebar-border/60 bg-background/80 backdrop-blur">
                  <div className="flex min-h-[96px] items-center justify-between gap-4 px-4 pt-3 pb-4 sm:px-6 lg:px-8">
                      <div className="flex items-center gap-4">
                          <a
                              href="https://www.lunduniversity.lu.se/lucat/group/v1000219"
                              target="_blank"
                              rel="noreferrer"
                              aria-label="University research group"
                          >
                              <img src={getPublicUrl('university_logo-DarkMode.png')} alt="U" className="h-12 object-contain logo-dark" onError={(e) => {e.target.style.display='none'}} />
                              <img src={getPublicUrl('university_logo-LightMode.png')} alt="U" className="h-12 object-contain logo-light" onError={(e) => {e.target.style.display='none'}} />
                          </a>
                          <div className="h-7 w-px bg-sidebar-border mx-1 hidden md:block"></div>
                          <a
                              href="https://brandogsikring.dk/en/research-and-development/energy-and-transport/validation-in-depth-analysis-and-development-of-available-explosion-models-for-p2x-applications/"
                              target="_blank"
                              rel="noreferrer"
                              aria-label="Institute research project"
                          >
                              <img src={getPublicUrl('institute_logo-DarkMode.png')} alt="I" className="h-12 object-contain logo-dark" onError={(e) => {e.target.style.display='none'}} />
                              <img src={getPublicUrl('institute_logo-LightMode.png')} alt="I" className="h-12 object-contain logo-light" onError={(e) => {e.target.style.display='none'}} />
                          </a>
                          {activeTab === 'projects' && (
                              <div className="ml-3 hidden md:block">
                                  <h1 className="text-lg font-bold text-foreground">Research Projects</h1>
                                  <p className="text-xs text-muted-foreground">
                                      Manage your experimental test campaigns
                                  </p>
                              </div>
                          )}
                          {activeTab === 'ai' && (
                              <div className="ml-3 hidden md:block">
                                  <h1 className="text-lg font-bold text-foreground">AiRA Workspace</h1>
                                  <p className="text-xs text-muted-foreground">
                                      Artificial Intelligence Research Assistant
                                  </p>
                                  <p className="text-[11px] text-muted-foreground uppercase tracking-[0.2em]">
                                      LLM-Based Analysis Module
                                  </p>
                              </div>
                          )}
                          {activeTab === 'verification' && (
                              <div className="ml-3 hidden md:block">
                                  <h1 className="text-lg font-bold text-foreground">Verification Workspace</h1>
                                  <p className="text-xs text-muted-foreground">
                                      Dedicated environment to verify app calculations
                                  </p>
                              </div>
                          )}
                      </div>
                      <div className="flex items-center gap-2">
                          <div className="hidden md:flex items-center gap-2">
                              {headerTabs.map(renderHeaderTabButton)}
                              {renderMvpModeButton()}
                          </div>
                          <div className="hidden md:flex items-center gap-3">
                              {activeTab === 'projects' && (
                                  <button
                                      onClick={() => setProjectsRefreshKey((value) => value + 1)}
                                      className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-xs font-semibold text-foreground hover:border-ring"
                                      title="Refresh"
                                      aria-label="Refresh"
                                  >
                                      <RefreshCw size={16} />
                                  </button>
                              )}
                              <button
                                  onClick={() => openPicker('open')}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-xs font-semibold text-foreground hover:border-ring"
                                  title="Open Project"
                                  aria-label="Open Project"
                              >
                                  <FolderOpen size={16} />
                              </button>
                              <button
                                  onClick={() => openPicker('create')}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-xs font-semibold text-foreground hover:border-ring"
                                  title="Create Project"
                                  aria-label="Create Project"
                              >
                                  <FolderPlus size={16} />
                              </button>
                          </div>
                          <button
                              onClick={() => setIsLight((value) => !value)}
                              className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground hover:text-foreground transition"
                              aria-pressed={isLight}
                              role="switch"
                              aria-checked={isLight}
                              title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
                          >
                              <span className={`relative inline-flex h-5 w-9 items-center rounded-full border border-sidebar-border transition ${isLight ? 'bg-primary/25' : 'bg-muted/60'}`}>
                                  <span
                                      className={`inline-flex h-3.5 w-3.5 transform items-center justify-center rounded-full bg-foreground text-background transition ${isLight ? 'translate-x-4' : 'translate-x-1'}`}
                                  >
                                      {isLight ? <Sun size={10} /> : <Moon size={10} />}
                                  </span>
                              </span>
                          </button>
                      </div>
                  </div>
              </header>
              <div className={`w-full px-6 py-10 flex-1 ${activeTab === 'home' ? 'overflow-hidden' : 'overflow-y-auto scroll-smooth'}`}>
                  {activeTab === 'projects' ? (
                      <ProjectsPage
                          onOpenProject={openProjectByPath}
                          onCreateProject={() => openPicker('create')}
                          onBackHome={() => setActiveTab('home')}
                          refreshKey={projectsRefreshKey}
                      />
                  ) : activeTab === 'verification' && isTabAllowed('verification') ? (
                      <AppCalculationsVerificationPage />
                  ) : activeTab === 'ai' ? (
                      <AiRAPage
                          projectPath={null}
                          chatHistory={aiChatHistory}
                          setChatHistory={setAiChatHistory}
                          planMeta={{}}
                          checklistState={{}}
                      />
                  ) : (
                          <HomePage
                          onSelectTab={setActiveTab}
                          onOpenProject={() => openPicker('open')}
                          onCreateProject={() => openPicker('create')}
                          onOpenProjectPath={openProjectByPath}
                          allowAira={isTabAllowed('ai')}
                          showHeader={false}
                      />
                  )}
              </div>
              <ProjectPickerModal
                  isOpen={picker.open}
                  mode={picker.mode}
                  initialPath={projectPickerStart(localStorage.getItem('lastProjectPath'), readSavedProjectFolders(localStorage))}
                  onClose={closePicker}
                  onOpen={(pathValue) => {
                      closePicker();
                      openProjectByPath(pathValue);
                  }}
                  onCreate={(parentPath, projectName) => {
                      closePicker();
                      createProjectAtPath(parentPath, projectName);
                  }}
              />
              <ProjectPickerModal
                  isOpen={dataPicker.open}
                  mode="pick"
                  title={dataPicker.type === 'sim' ? 'Select Simulation Folder' : 'Select Experiments Folder'}
                  confirmLabel="Use Folder"
                  initialPath={projectPath ? `${projectPath}/Raw_Data` : ''}
                  onClose={closeDataPicker}
                  onPick={(pathValue) => {
                      closeDataPicker();
                      handleDataFolderPick(pathValue, dataPicker.type);
                  }}
              />
              <PlanPickerModal
                  isOpen={planPickerOpen}
                  projectPath={projectPath}
                  onClose={() => setPlanPickerOpen(false)}
                  onSelect={(file) => {
                      setPlanPickerOpen(false);
                      loadPlanFromPath(file.path, file.name);
                  }}
              />
              <UnifiedModal modal={modal} setModal={setModal} />
              {showShortcuts && (
                  <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
                      <div className="bg-card border border-border rounded-xl w-[420px] p-6 shadow-sm">
                          <div className="flex items-center justify-between">
                              <h3 className="text-lg font-bold">Keyboard Shortcuts</h3>
                              <button
                                  onClick={() => setShowShortcuts(false)}
                                  className="text-muted-foreground hover:text-foreground"
                              >
                                  <X size={18} />
                              </button>
                          </div>
                          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                              <li className="flex items-center justify-between"><span>Toggle shortcuts</span><span className="font-mono text-foreground">?</span></li>
                              <li className="flex items-center justify-between"><span>Go to Home</span><span className="font-mono text-foreground">H</span></li>
                              <li className="flex items-center justify-between"><span>Go to Projects</span><span className="font-mono text-foreground">P</span></li>
                              <li className="flex items-center justify-between"><span>Go to Import Data</span><span className="font-mono text-foreground">D</span></li>
                          </ul>
                      </div>
                  </div>
              )}
          </div>
      );
  }

  return (
      <div className="w-full h-screen bg-background text-foreground overflow-hidden font-sans flex flex-col relative transition-colors duration-500">
          <UnifiedModal modal={modal} setModal={setModal} />
          {mvpUnlockModal}
                    <ProjectPickerModal
                        isOpen={picker.open}
                        mode={picker.mode}
                        initialPath={projectPickerStart(localStorage.getItem('lastProjectPath'), readSavedProjectFolders(localStorage))}
                        onClose={closePicker}
                        onOpen={(pathValue) => {
                            closePicker();
                            openProjectByPath(pathValue);
                        }}
                        onCreate={(parentPath, projectName) => {
                            closePicker();
                            createProjectAtPath(parentPath, projectName);
                        }}
                    />
                    <ProjectPickerModal
                        isOpen={dataPicker.open}
                        mode="pick"
                        title={dataPicker.type === 'sim' ? 'Select Simulation Folder' : 'Select Experiments Folder'}
                        confirmLabel="Use Folder"
                        initialPath={projectPath ? `${projectPath}/Raw_Data` : ''}
                        onClose={closeDataPicker}
                        onPick={(pathValue) => {
                            closeDataPicker();
                            handleDataFolderPick(pathValue, dataPicker.type);
                        }}
                    />
                    <PlanPickerModal
                        isOpen={planPickerOpen}
                        projectPath={projectPath}
                        onClose={() => setPlanPickerOpen(false)}
                        onSelect={(file) => {
                            setPlanPickerOpen(false);
                            loadPlanFromPath(file.path, file.name);
                        }}
                    />

                    {/* DASHBOARD HEADER */}
                    <header className="w-full sticky top-0 z-50 border-b border-sidebar-border/60 bg-background/80 backdrop-blur">
                        <div className="w-full min-h-[96px] px-6 pt-6 pb-4">
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                        <div className="flex items-center gap-4">
                                                <a
                                                    href="https://www.lunduniversity.lu.se/lucat/group/v1000219"
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    aria-label="University research group"
                                                >
                                                    <img src={getPublicUrl('university_logo-DarkMode.png')} alt="U" className="h-10 object-contain logo-dark" onError={(e) => {e.target.style.display='none'}} />
                                                    <img src={getPublicUrl('university_logo-LightMode.png')} alt="U" className="h-10 object-contain logo-light" onError={(e) => {e.target.style.display='none'}} />
                                                </a>
                                                <div className="h-8 w-px bg-sidebar-border mx-1 hidden md:block"></div> 
                                                <a
                                                    href="https://brandogsikring.dk/en/research-and-development/energy-and-transport/validation-in-depth-analysis-and-development-of-available-explosion-models-for-p2x-applications/"
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    aria-label="Institute research project"
                                                >
                                                    <img src={getPublicUrl('institute_logo-DarkMode.png')} alt="I" className="h-10 object-contain logo-dark" onError={(e) => {e.target.style.display='none'}} />
                                                    <img src={getPublicUrl('institute_logo-LightMode.png')} alt="I" className="h-10 object-contain logo-light" onError={(e) => {e.target.style.display='none'}} />
                                                </a>
                                            <div className="ml-4 min-w-0">
                                                <div className="flex flex-wrap items-center gap-3 min-w-0">
                                                    <h1
                                                        className="min-w-0 max-w-[24rem] text-lg xl:text-xl font-bold text-foreground flex items-center gap-2 cursor-pointer hover:text-primary transition"
                                                        title={projectPath}
                                                        aria-label={`Project path: ${projectPath}`}
                                                        role="button"
                                                        tabIndex={0}
                                                        onClick={openProjectFolder}
                                                        onKeyDown={(event) => {
                                                            if (event.key === 'Enter' || event.key === ' ') {
                                                                event.preventDefault();
                                                                openProjectFolder();
                                                            }
                                                        }}
                                                    >
                                                        <FlaskConical className="shrink-0 text-foreground"/><Activity className="shrink-0 text-destructive"/>
                                                        {/* One line; a long name ends in "…" (full path on hover). */}
                                                        <span className="truncate [overflow-wrap:normal] [word-break:normal]">{projectPath.split(/[/\\]/).pop()}</span>
                                                    </h1>
                                                    <select
                                                        value={projectStatus}
                                                        onChange={(event) => updateWorkspaceProjectStatus(event.target.value)}
                                                        disabled={isUpdatingProjectStatus}
                                                        className={`rounded-md border px-2 py-1 text-[11px] font-semibold uppercase disabled:cursor-not-allowed ${projectStatusClassName}`}
                                                        aria-label="Project status"
                                                        title="Project status"
                                                    >
                                                        {PROJECT_STATUS_OPTIONS.map((statusOption) => (
                                                            <option key={statusOption} value={statusOption} className="bg-background text-foreground">
                                                                {statusOption}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                
                                            </div>
                                        </div>
                                    <div className="flex items-center gap-3">
                                            <div className="hidden md:flex items-center gap-2">
                                                {headerTabs.map(renderHeaderTabButton)}
                                                {renderMvpModeButton()}
                                            </div>
                                            <div className="hidden md:flex items-center gap-2">
                                                <button
                                                    onClick={() => setProjectsRefreshKey((value) => value + 1)}
                                                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-xs font-semibold text-foreground hover:border-ring"
                                                    title="Refresh"
                                                    aria-label="Refresh"
                                                >
                                                    <RefreshCw size={16} />
                                                </button>
                                                <button
                                                    onClick={() => openPicker('open')}
                                                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-xs font-semibold text-foreground hover:border-ring"
                                                    title="Open Project"
                                                    aria-label="Open Project"
                                                >
                                                    <FolderOpen size={16} />
                                                </button>
                                                <button
                                                    onClick={() => openPicker('create')}
                                                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-xs font-semibold text-foreground hover:border-ring"
                                                    title="Create Project"
                                                    aria-label="Create Project"
                                                >
                                                    <FolderPlus size={16} />
                                                </button>
                                            </div>
                                            <button
                                                onClick={() => setIsLight((value) => !value)}
                                                className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground hover:text-foreground transition"
                                                aria-pressed={isLight}
                                                role="switch"
                                                aria-checked={isLight}
                                                title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
                                            >
                                                <span className={`relative inline-flex h-5 w-9 items-center rounded-full border border-sidebar-border transition ${isLight ? 'bg-primary/25' : 'bg-muted/60'}`}>
                                                    <span
                                                        className={`inline-flex h-3.5 w-3.5 transform items-center justify-center rounded-full bg-foreground text-background transition ${isLight ? 'translate-x-4' : 'translate-x-1'}`}
                                                    >
                                                        {isLight ? <Sun size={10} /> : <Moon size={10} />}
                                                    </span>
                                                </span>
                                            </button>
                                            <div className="hidden 2xl:block whitespace-nowrap text-[11px] text-muted-foreground uppercase tracking-wider">
                                                Press ? for shortcuts
                                            </div>
                                            <div
                                                className="hidden lg:block whitespace-nowrap text-[11px] text-muted-foreground uppercase tracking-wider"
                                                title={`Time zone: ${EXDA_DISPLAY_TIME_ZONE}`}
                                            >
                                                {formatLastSaved(lastSavedAt)}
                                            </div>
                                            <button
                                                onClick={saveProject}
                                                className="shrink-0 whitespace-nowrap text-xs font-bold uppercase tracking-wider bg-primary/15 px-3 py-2 rounded border border-primary/40 hover:bg-primary/25 transition-all shadow-sm text-primary flex items-center gap-2"
                                                title="Save Project"
                                                aria-label="Save Project"
                                            >
                                                <Save size={12} /> Save Now
                                            </button>
                                            <button 
                                                onClick={handleCloseProject} 
                                                className="shrink-0 whitespace-nowrap text-xs font-bold uppercase tracking-wider bg-destructive/15 px-3 py-2 rounded border border-destructive/40 hover:bg-destructive/25 transition-all shadow-sm text-destructive flex items-center gap-2"
                                            >
                                                <X size={12} /> Close Project
                                            </button>
                                    </div>
                            </div>

                            {/* MAIN NAVIGATION */}
                            <nav className="mt-4 flex flex-wrap gap-2 pb-3">
                                        {workspaceTabs.map(t=>{
                                            const isActive = activeTab === t.id;
                                            return (
                                                    <NavLink 
                                                        key={t.id} 
                                                        to={t.to} 
                                                        title={t.id === 'ewt' ? 'Empirical Wavelet Transform filter data analysis' : undefined}
                                                        aria-label={t.id === 'ewt' ? 'Empirical Wavelet Transform filter data analysis' : t.l}
                                                        className={`flex items-center gap-2 whitespace-nowrap px-3 py-2 rounded-md border text-sm font-semibold transition ${isActive ? 'border-primary bg-primary/15 text-primary' : 'border-sidebar-border text-muted-foreground hover:border-primary/60 hover:text-foreground'}`}
                                                    >
                                                        <t.i size={16} className={isActive ? 'text-primary' : 'text-muted-foreground'} />
                                                        <span className="tracking-wide">{t.l}</span>
                                                    </NavLink>
                                            );
                                    })}
                            </nav>
                        </div>
                    </header>

          <div className={`w-full p-6 flex-1 animate-in fade-in slide-in-from-bottom-2 duration-700 relative z-0 ${activeTab === 'home' ? 'overflow-hidden' : 'overflow-y-auto scroll-smooth'}`}>
              {isArchived && !lockReadOnly && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground" role="status">
                      <span>
                          <strong className="text-foreground">Archived{projectArchivedAt ? ` on ${String(projectArchivedAt).slice(0, 10)}` : ''}: read-only.</strong>{' '}
                          The campaign is closed; nothing can be changed, and changes made on screen are not saved. Exports are still possible.
                      </span>
                      <button
                          type="button"
                          className="rounded border border-border px-3 py-1 font-semibold text-foreground hover:bg-muted"
                          onClick={() => setArchiveDialog({ mode: 'unarchive', target: 'active' })}
                      >
                          Unarchive…
                      </button>
                  </div>
              )}
              {archiveDialog?.mode === 'archive' && (
                  <ArchiveProjectDialog
                      apiBaseUrl={apiBaseUrl}
                      projectPath={projectPath}
                      projectName={String(projectPath || '').split(/[\\/]/).filter(Boolean).pop() || ''}
                      onCancel={() => setArchiveDialog(null)}
                      onArchived={(status) => {
                          setArchiveDialog(null);
                          setProjectStatusFromFile('archived');
                          setProjectArchivedAt(String(status?.archivedAt || ''));
                          setPlanMeta((prev) => ({ ...(prev || {}), status: 'archived' }));
                      }}
                  />
              )}
              {archiveDialog?.mode === 'unarchive' && (
                  <UnarchiveProjectDialog
                      apiBaseUrl={apiBaseUrl}
                      projectPath={projectPath}
                      projectName={String(projectPath || '').split(/[\\/]/).filter(Boolean).pop() || ''}
                      archivedAt={projectArchivedAt}
                      targetStatus={archiveDialog.target || 'active'}
                      onCancel={() => setArchiveDialog(null)}
                      onUnarchived={(status) => {
                          const next = String(status?.status || archiveDialog.target || 'active');
                          setArchiveDialog(null);
                          setProjectStatusFromFile(next);
                          setProjectArchivedAt('');
                          setPlanMeta((prev) => ({ ...(prev || {}), status: next }));
                      }}
                  />
              )}
              {lockReadOnly && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning">
                      <span>
                          <strong>Read-only.</strong>{' '}
                          {projectLock.holder?.sameApp ? (
                              <>This project is open for editing in another tab or window of this EXDA</>
                          ) : (
                              <>
                                  This project is open for editing on{' '}
                                  <strong>{projectLock.holder?.host || 'another computer'}</strong> by{' '}
                                  <strong>{projectLock.holder?.user || 'another user'}</strong>
                              </>
                          )}
                          {projectLock.holder?.acquiredAt ? ` since ${localTimeText(projectLock.holder.acquiredAt)}` : ''}. Changes made here are not saved.
                      </span>
                      <button
                          type="button"
                          className="rounded border border-warning/50 px-3 py-1 font-semibold hover:bg-warning/20"
                          onClick={async () => {
                              const ok = await confirmWithModal({
                                  title: 'Take over editing?',
                                  content: `Only do this if ${projectLock.holder?.sameApp ? 'the other tab or window' : `EXDA on ${projectLock.holder?.host || 'the other computer'}`} is closed or crashed. The other window becomes read-only and its unsaved changes are lost. Reload this window afterwards so it shows the latest saved data.`,
                                  confirmLabel: 'Take over',
                                  type: 'error',
                              });
                              if (!ok) return;
                              const data = await callProjectLock('acquire', { force: true });
                              if (data) setProjectLock({ owned: Boolean(data.owned), holder: data.holder || null });
                          }}
                      >
                          Take over editing
                      </button>
                  </div>
              )}
              {activeTab === 'home' && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <HomePage
                              onSelectTab={setActiveTab}
                              onOpenProjectPath={openProjectByPath}
                              showHeader={false}
                              allowAira={isTabAllowed('ai')}
                          />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'projects' && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <ProjectsPage
                              activeProjectPath={projectPath}
                              onOpenProject={openProjectByPath}
                          />
                      </Suspense>
                  </SafeComponent>
              )}
              {activeTab === 'verification' && isTabAllowed('verification') && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <AppCalculationsVerificationPage />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'checklist' && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <ChecklistPage
                              checklistState={checklistState}
                              setChecklistState={setChecklistState}
                              apiBaseUrl={apiBaseUrl}
                              projectPath={projectPath}
                              readOnly={isReadOnly}
                          />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'project_description' && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <ProjectDescriptionPage
                              apiBaseUrl={apiBaseUrl}
                              projectPath={projectPath}
                              readOnly={isReadOnly}
                              planMeta={planMeta}
                              setPlanMeta={setPlanMeta}
                              experiments={experiments}
                              saveRef={descriptionSaveRef}
                          />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'plan' && FLAGS.ENABLE_PLAN && <WorkspaceTabHeader id="plan" />}
              {activeTab === 'plan' && FLAGS.ENABLE_PLAN && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <PlanPage 
                              experiments={experiments} setExperiments={setExperiments} 
                              planName={planName} setPlanName={setPlanName} 
                              planMeta={planMeta} setPlanMeta={setPlanMeta}
                              saveFormat={saveFormat} setSaveFormat={setSaveFormat} 
                              projectPath={projectPath}
                              onSave={savePlan} onImport={importPlan}
                          />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'daq_systems' && FLAGS.ENABLE_PLAN && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <DaqSystemsPage key={projectPath || 'global'} projectPath={projectPath} readOnly={isReadOnly} />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'sensors_mapping' && FLAGS.ENABLE_PLAN && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <SensorsMappingPage key={projectPath || 'global'} projectPath={projectPath} readOnly={isReadOnly} />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'cameras_mapping' && FLAGS.ENABLE_PLAN && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <CamerasMappingPage key={projectPath || 'global'} projectPath={projectPath} readOnly={isReadOnly} />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'gas' && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <GasMixingPage 
                              projectPath={projectPath} 
                              readOnly={isReadOnly}
                              experiments={experiments}
                              checklistState={checklistState} 
                              setChecklistState={setChecklistState} 
                          />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'data' && FLAGS.ENABLE_SOURCES && <WorkspaceTabHeader id="data" />}
              {activeTab === 'data' && FLAGS.ENABLE_SOURCES && (
                                    <SafeComponent>
                                        <Suspense fallback={<TabFallback />}>
                                            <ImportDataPage 
                                                    apiBaseUrl={apiBaseUrl}
                                                    projectPath={projectPath}
                                                    onSimFolderSelect={onSimFolder} 
                                                    onExpFolderSelect={onExpFolder} 
                                                    onOpenSimPicker={() => openDataPicker('sim')}
                                                    onOpenExpPicker={() => openDataPicker('exp')}
                                                    onOpenFlamePicker={onOpenFlamePicker}
                                                    sessionFiles={sessionFiles} 
                                                    expFiles={expFiles} 
                                                    selectedExpFolder={selectedExpFolder}
                                                    selectedFlameFolder={selectedFlameFolder}
                                                    simulationData={simulationData} 
                                                    selectedCases={selectedCases} 
                                                    experimentalData={experimentalData} 
                                                    onSelectionChange={onFileSelect} 
                                                    onRemoveCase={onRemoveCase} 
                                                    onToggleCase={onToggleCase} 
                                                    showSimulationSection={!isMvpMode}
                                                    formatName={formatName} 
                                            />
                                        </Suspense>
                                        <ProjectPickerModal
                                                isOpen={flamePicker.open}
                                                mode="pick"
                                                title="Select Flame Folder"
                                                confirmLabel="Use Folder"
                                                initialPath={projectPath ? `${projectPath}/Raw_Data` : ''}
                                                onClose={closeFlamePicker}
                                                onPick={handleFlameFolderPick}
                                        />
                                    </SafeComponent>
              )}
              {activeTab === 'data_preprocessing' && FLAGS.ENABLE_SOURCES && isTabAllowed('data_preprocessing') && <WorkspaceTabHeader id="data_preprocessing" />}
              {activeTab === 'data_preprocessing' && FLAGS.ENABLE_SOURCES && isTabAllowed('data_preprocessing') && (
                                    <SafeComponent>
                                        <Suspense fallback={<TabFallback />}>
                                            <RawDataScreeningCorePage
                                                apiBaseUrl={apiBaseUrl}
                                                projectPath={projectPath}
                                                selectedCases={selectedCases}
                                            />
                                        </Suspense>
                                    </SafeComponent>
              )}
              {activeTab === 'raw_pressure_analysis' && FLAGS.ENABLE_SOURCES && isTabAllowed('raw_pressure_analysis') && <WorkspaceTabHeader id="raw_pressure_analysis" />}
              {activeTab === 'raw_pressure_analysis' && FLAGS.ENABLE_SOURCES && isTabAllowed('raw_pressure_analysis') && (
                                    <SafeComponent>
                                        <Suspense fallback={<TabFallback />}>
                                            <RawDataPressureScreeningPage
                                                apiBaseUrl={apiBaseUrl}
                                                projectPath={projectPath}
                                                selectedCases={selectedCases}
                                            />
                                        </Suspense>
                                    </SafeComponent>
              )}
              {activeTab === 'raw_h2_concentration_analysis' && FLAGS.ENABLE_SOURCES && isTabAllowed('raw_h2_concentration_analysis') && <WorkspaceTabHeader id="raw_h2_concentration_analysis" />}
              {activeTab === 'raw_h2_concentration_analysis' && FLAGS.ENABLE_SOURCES && isTabAllowed('raw_h2_concentration_analysis') && (
                                    <SafeComponent>
                                        <Suspense fallback={<TabFallback />}>
                                            <RawDataH2ConcentrationScreeningPage
                                                apiBaseUrl={apiBaseUrl}
                                                projectPath={projectPath}
                                                selectedCases={selectedCases}
                                            />
                                        </Suspense>
                                    </SafeComponent>
              )}

                             {activeTab === 'ewt' && FLAGS.ENABLE_ANALYSIS && isTabAllowed('ewt') && <WorkspaceTabHeader id="ewt" />}
                             {activeTab === 'ewt' && FLAGS.ENABLE_ANALYSIS && isTabAllowed('ewt') && (
                                 <SafeComponent>
                                     <Suspense fallback={<TabFallback />}>
                                         <EWTPage
                                             plotData={plotData}
                                             analysisResults={analysisResults}
                                             experimentalData={experimentalData}
                                             isProcessing={isProcessing}
                                             settings={settings}
                                             setSettings={setSettings}
                                             selectedCases={selectedCases}
                                             formatName={formatName}
                                         />
                                     </Suspense>
                                 </SafeComponent>
                             )}
                             {activeTab === 'pressure_analysis' && FLAGS.ENABLE_ANALYSIS && isTabAllowed('pressure_analysis') && <WorkspaceTabHeader id="pressure_analysis" />}
                             {activeTab === 'pressure_analysis' && FLAGS.ENABLE_ANALYSIS && isTabAllowed('pressure_analysis') && (
                                 <SafeComponent>
                                     <Suspense fallback={<TabFallback />}>
                                         <PressureAnalysisPage
                                             plotData={plotData}
                                             analysisResults={analysisResults}
                                             experimentalData={experimentalData}
                                             selectedCases={selectedCases}
                                             isProcessing={isProcessing}
                                             settings={settings}
                                             setSettings={setSettings}
                                             simulationData={simulationData}
                                             onRunAnalysis={requestAnalysis}
                                             formatName={formatName}
                                         />
                                     </Suspense>
                                 </SafeComponent>
                             )}
                             {activeTab === 'cfd_validation' && FLAGS.ENABLE_ANALYSIS && isTabAllowed('cfd_validation') && <WorkspaceTabHeader id="cfd_validation" />}
                             {activeTab === 'cfd_validation' && FLAGS.ENABLE_ANALYSIS && isTabAllowed('cfd_validation') && (
                                 <SafeComponent>
                                     <Suspense fallback={<TabFallback />}>
                                         <CFDValidationPage
                                             plotData={plotData}
                                             analysisResults={analysisResults}
                                             experimentalData={experimentalData}
                                             selectedCases={selectedCases}
                                             isProcessing={isProcessing}
                                             settings={settings}
                                             setSettings={setSettings}
                                             simulationData={simulationData}
                                             onRunAnalysis={requestAnalysis}
                                             formatName={formatName}
                                         />
                                     </Suspense>
                                 </SafeComponent>
                             )}
                             {activeTab === 'flame_speed' && FLAGS.ENABLE_ANALYSIS && isTabAllowed('flame_speed') && <WorkspaceTabHeader id="flame_speed" />}
                             {activeTab === 'flame_speed' && FLAGS.ENABLE_ANALYSIS && isTabAllowed('flame_speed') && (
                                 <SafeComponent>
                                     <Suspense fallback={<TabFallback />}>
                                         <FlameSpeed
                                             plotData={plotData}
                                             analysisResults={analysisResults}
                                             experimentalData={experimentalData}
                                             isProcessing={isProcessing}
                                             settings={settings}
                                             setSettings={setSettings}
                                         />
                                     </Suspense>
                                 </SafeComponent>
                             )}

              {activeTab === 'ai' && <WorkspaceTabHeader id="ai" />}
              {activeTab === 'ai' && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <AiRAPage 
                              projectPath={projectPath} 
                              chatHistory={aiChatHistory} 
                              setChatHistory={setAiChatHistory} 
                              planMeta={planMeta}
                              checklistState={checklistState}
                              />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'report' && (
                  <SafeComponent>
                      <Suspense fallback={<TabFallback />}>
                          <ReportPage 
                              projectPath={projectPath}
                              planName={planName}
                              experiments={experiments} 
                              checklistState={checklistState} 
                              analysisResults={analysisResults} 
                              planMeta={planMeta} 
                          />
                      </Suspense>
                  </SafeComponent>
              )}

              {activeTab === 'resources' && 
              <SafeComponent>
                  <Suspense fallback={<TabFallback />}>
                    <LiteraturePage 
                        projectPath={projectPath} />
                  </Suspense>
                </SafeComponent>}
          </div>
          {showShortcuts && (
              <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
                  <div className="bg-card border border-border rounded-xl w-[420px] p-6 shadow-sm">
                      <div className="flex items-center justify-between">
                          <h3 className="text-lg font-bold">Keyboard Shortcuts</h3>
                          <button
                              onClick={() => setShowShortcuts(false)}
                              className="text-muted-foreground hover:text-foreground"
                          >
                              <X size={18} />
                          </button>
                      </div>
                      <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                          <li className="flex items-center justify-between"><span>Toggle shortcuts</span><span className="font-mono text-foreground">?</span></li>
                          <li className="flex items-center justify-between"><span>Go to Home</span><span className="font-mono text-foreground">H</span></li>
                          <li className="flex items-center justify-between"><span>Go to Projects</span><span className="font-mono text-foreground">P</span></li>
                          <li className="flex items-center justify-between"><span>Go to Import Data</span><span className="font-mono text-foreground">D</span></li>
                      </ul>
                  </div>
              </div>
          )}
      </div>
  );
};

export default WorkspacePage;
