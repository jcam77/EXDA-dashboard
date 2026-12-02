# EXDA developer overview

How the EXDA code is organised, where each calculation lives, how it is
verified today, and what to improve before the calculations are extended.

- **Audience:** developers working on EXDA (not end users; see
  [EXDA-UserGuide.md](../EXDA-User-Guide/EXDA-UserGuide.md) for those).
- **State described:** release 7.0.0 on `CLAUDE-Updates`
  (2 December 2026). `versioning.sh` writes this version line at each
  release; the text is updated with each change. Releases 4.0.13–5.0.5
  changed the install layout, the shortcuts, the projects folder, the
  capabilities cloud, the picker start folder, Windows path handling and
  added the technical skills field; releases 5.0.10–6.0.5 added the Linux
  `.venv-linux` environment, isolated end-to-end tests, the reorganised Plan
  tab and Checklist, and release-script options (all in the table below).
  Sections 1–4, 7, 8 and 10 are updated for this state. The findings in
  section 6 were first written for 4.0.0. The calculation modules they
  refer to (`pressure_analysis`, `ewt_analysis`, `gas_mixing`,
  `flame_analysis`, `useAnalysisPipeline`) have not changed since, so
  F1–F16 still apply. F17–F19 come from the
  "no default values" audit of November 2026; F17–F19 were fixed after
  6.1.0.
- **Evidence:** every finding in section 6 was checked against the code;
  the numbers quoted were reproduced by running the current code.
- **Development and AI assistance:** EXDA was designed and developed by
  Javier I. Camacho, with the assistance of AI coding tools (OpenAI Codex and
  Anthropic Claude, including Claude Opus 5.5) for code, tests and
  documentation, including this overview. The tools worked within the
  repository's own checks (unit tests, lint, the allow-listed release script);
  every change was reviewed, and every release was run, by the author.

## Changes since 4.0.0 that matter for developers

| Area | Change | Where |
| --- | --- | --- |
| Preview reduction | Min/max envelope instead of keeping every k-th sample; readers report the true sample count and rate (`sampleInfo`) | [signal_reduction.py](../../backend/modules/signal_reduction.py), [EXDA-Plot-Data-Reduction.md](EXDA-Plot-Data-Reduction.md) |
| Screening peak table | Max and time of max per selected channel in a required time range, read at full resolution, not saved | [screening_peaks.py](../../backend/modules/screening_peaks.py), `/channel_peaks` in [state.py](../../backend/routes/state.py#L3220), [PeakTable.jsx](../../frontend/src/components/PeakTable.jsx) |
| Project marker | New projects get `exda-project.json`; older projects are still recognised by their `Plan/` content | [project_manager.py:71](../../backend/modules/project_manager.py#L71) |
| Project Description | New first tab, stored in `Plan/project_description.json` (own blueprint) | [project_description.py](../../backend/modules/project_description.py), [routes/project_description.py](../../backend/routes/project_description.py) |
| Plan file selection | `project_description.json` and the status file are never picked as the plan | `NON_PLAN_FILENAMES` in [project_manager.py:203](../../backend/modules/project_manager.py#L203) |
| Capabilities cloud | Projects page card with the capability terms (methods, measured quantities, facility, fuels, keywords) of the listed projects, sized by the number of projects and packed on a spiral (some smaller words vertical); colours are the theme tokens `--cloud-*` (index.css), a categorical palette checked with a colour-vision validator in both themes; follows the folder and status filters; click a word to search, with a visible filter bar and Show all. Computed in the browser from `capabilities` in `/list_projects`; read-only | [CapabilityCloud.jsx](../../frontend/src/components/CapabilityCloud.jsx), [capabilityCloud.js](../../frontend/src/utils/capabilityCloud.js), `CAPABILITY_FIELD_IDS` in [project_description.py](../../backend/modules/project_description.py) |
| Design guide and readability | [EXDA-Design-Guide.md](../EXDA-Design-Guide.md) replaces `design_guidelines.json`: tokens, type (minimum 11 px), components, light/dark and chart-colour rules. Warning and error tokens raised to ≥ 4.5:1 text contrast; checkboxes use `primary`; status badges and the read-only banner use tokens instead of fixed colours; top-bar buttons never break inside a word; 8–10 px text raised to 11 px on MVP screens | `index.css`, `WorkspacePage.jsx`, `Projects.jsx`, MVP pages |
| Fewer duplicate requests | Pages fetched the same lists several times per visit (StrictMode runs effects twice; Projects counted then loaded each folder; plan summaries were re-requested). Read requests now go through [sharedFetch.js](../../frontend/src/utils/sharedFetch.js): identical requests in flight share one answer, answers are reused for 2 s, any POST/PUT/DELETE clears them (`clientId.js` fetch wrapper), and Refresh/reloads after changes force fresh data. Measured: Projects page 6× → 1× per folder. Windows launcher now shows backend messages in its window (no hidden temp log); launchers hide the harmless Browserslist notice and the browser data was updated | `sharedFetch.js`, `Projects.jsx`, `Home.jsx`, `Run-EXDA-*` |
| Backend port and start check | Default backend port 5000 → 5077 (macOS AirPlay Receiver also listens on 5000 and answered the browser instead of EXDA, so the page showed "Backend not running?" although the backend had started). `/exda_health` identifies EXDA; all three launchers run [check_exda_backend.py](../../scripts/check_exda_backend.py) after starting the backend and stop with a clear message if nothing or another program answers. The launchers no longer start the backend in debug mode (no Werkzeug debugger, no double start); `EXDA_BACKEND_DEBUG=1` switches it on for development | `config/exda-defaults.env`, `backend/app.py`, `Run-EXDA-*` |
| Theme tokens everywhere | All ~500 fixed palette classes moved to theme tokens and the legacy `zinc` compatibility layer in `index.css` removed (only modal backdrops keep `bg-black/60–80`); plot channels use validated `--series-1..8` (canvas via `utils/themeColors.js`, redrawn on theme switch); Plan timeline status/group colours on tokens; markdown styles fixed for light theme; 11 px minimum also on advanced screens and in charts; paths wrap only at separators (`PathText`) | `index.css`, `themeColors.js`, `PathText.jsx`, `HighResMultiChannelPlot.jsx`, `Plan.jsx` |
| Technical skills | New standard Project Description field, picked from the team's skills list (categories → skills) so the same skill has one name; missing skills are added on purpose (category required, `addedBy`/`addedAt` recorded); feeds the capabilities cloud (violet). Projects store the names as text; names outside the list are kept and marked | [skills_catalog.py](../../backend/modules/skills_catalog.py) (`/skills_catalog`, `/add_skill_to_catalog`), [SkillPicker.jsx](../../frontend/src/components/SkillPicker.jsx), [skillsCatalog.js](../../frontend/src/utils/skillsCatalog.js) |
| Windows folder names | Projects page folder chips show only the folder name (`folderName` in pathCrumbs.js), as on macOS/Linux; CFD import helpers accept `\\` | [Projects.jsx](../../frontend/src/pages/Projects.jsx), [dataImportRules.js](../../frontend/src/features/workspace/dataImportRules.js) |
| Run data files on Windows | Relative paths sent to the browser (`/list_raw_data`, project-state data files, Literature) always use "/", as stored in the plan; before, Windows sent "\\", so the run card found no files. The run card never drops linked files on save; links to files not found on this computer are listed and only removed with "Unlink these files" | [runFiles.js](../../frontend/src/utils/runFiles.js), `Plan.jsx`, [test_raw_data_listing.py](../../backend/tests/test_raw_data_listing.py) |
| Picker start folder | Open/Create Project start in a projects folder (the one holding the last project, else the default `EXDA-Projects`), never at an old project path that may no longer exist | [pickerStart.js](../../frontend/src/utils/pickerStart.js), used by `WorkspacePage.jsx` and `ProjectPickerModal.jsx` |
| Projects page | Folder picker styled like the app, project groups, collapsible | [ProjectPickerModal.jsx](../../frontend/src/components/ProjectPickerModal.jsx), [Projects.jsx](../../frontend/src/pages/Projects.jsx) |
| Page headers | One `PageHeader` component for every tab | [PageHeader.jsx](../../frontend/src/components/PageHeader.jsx) |
| Launchers | `Setup-EXDA-*` installs requirements on first start; `Run-EXDA-*` only checks and starts; recommended layout `EXDA/` with the app, `EXDA-Projects/` and the EXDA shortcut | repository root, [make_shortcuts.ps1](../../scripts/make_shortcuts.ps1) |
| User guide | Media regenerated from synthetic demo projects by two scripts | [docs/EXDA-User-Guide/tools/](../EXDA-User-Guide/tools) |
| Linux environment (6.0.0) | Linux uses `.venv-linux`, like `.venv-mac` and `.venv-win`; a working plain `.venv` from older installs is still used until setup has run. Setup archives any `.venv-linux` whose Python does not run from the app folder (broken link, a Windows or macOS venv) instead of reusing it; the launcher reports a broken environment and points to setup | `Setup-EXDA-LINUX.sh`, `Run-EXDA-LINUX.sh`, [run-python.mjs](../../scripts/run-python.mjs), `electron/main.cjs` |
| End-to-end tests (6.0.1) | Start their own backend (5055) and Vite (5175) with `EXDA_PROJECTS_ROOT` in a temporary folder and never reuse a running server, so a running EXDA and real project data are never used; selectors match the current screens | [playwright.config.ts](../../playwright.config.ts), [tests/e2e/](../../tests/e2e) |
| Plan tab (6.0.2–6.0.3; badge removal after 6.0.5) | Plan file bar, summary cards and Campaign Schedule on top, full width; run groups below as folded rows (schedule colour, run count, status summary, progress bar, objective), open state remembered per project in `localStorage`, Open all / Fold all. **New Run Group** creates a group with its first run; **Add Run** inside a group fills in the group and suggests the next run number; GENERAL and mixture groups ask for a full run name. Missing metadata is shown in the warning colour and each "Missing" item opens the run card at that field (`data-run-field`); no deadline shows "—". After 6.0.5 the schedule no longer draws an H2 % badge next to each run (the run card shows the mixture). Plan file format unchanged | [Plan.jsx](../../frontend/src/pages/Plan.jsx) |
| Checklist (6.0.2) | Complete groups fold to one line (✓ n/n), incomplete groups stay open; a header click folds or opens a group for this visit only; a group folded by hand shows "N open" | [Checklist.jsx](../../frontend/src/pages/Checklist.jsx) |
| Project Team (after 6.0.7) | Project Description gets a team: members (name, organisation, roles as free chips with 9 standard suggestions plus roles from other projects, responsibilities), days on site per campaign date (`present`/`absent`; no entry = not confirmed, never assumed), team notes. Campaign dates = every day Start..Deadline plus run Schedule Dates outside it. Stored under `team` in `Plan/project_description.json`; the file is written as `exda-project-description/2` only when it has a team, so an older EXDA refuses it instead of dropping the team on save. Beside Project Objectives when the page is ≥ 1440 px wide, else below the standard fields. The Metadata Report (CSV section, PDF page) lists the team; the "Responsible" line of every export comes from the team's Project lead / Test lead (no fixed name; "Not set" when missing) | [project_team.py](../../backend/modules/project_team.py), [ProjectTeam.jsx](../../frontend/src/components/ProjectTeam.jsx), [projectTeam.js](../../frontend/src/utils/projectTeam.js), `_export_responsible` in [state.py](../../backend/routes/state.py) |
| Automatic reopen (after 6.0.7) | The startup resume calls `/open_project_path` before loading, so the project EXDA reopens by itself also gets missing standard folders | [WorkspacePage.jsx](../../frontend/src/features/workspace/WorkspacePage.jsx) |
| Reference diagrams per project (after 6.0.7) | The measurement-chain, mixture-sampling and sensor-mounting PDFs were files of the app (`frontend/public/`) and every project's DAQ/Sensors tabs and exports showed them, with "Source: frontend/public/…". They are removed from the app; each project has `Diagrams/DAQ/`, `Diagrams/Sensors/`, `Diagrams/Cameras/`, `Diagrams/Gas-Mixing/` (standard folders), a panel per tab (list, preview, open folder, add file), and exports use only the project's files (every PDF page, images too) or say "None in this project". No fallback to app files | [diagrams.py](../../backend/modules/diagrams.py), [ReferenceDiagrams.jsx](../../frontend/src/components/ReferenceDiagrams.jsx), `_project_diagrams` / `_append_diagram_pages` in [state.py](../../backend/routes/state.py) |
| No project-specific content in the app (after 6.0.7) | New projects get a general safety checklist (`NEW_PROJECT_TEMPLATE`, no hall, valve or procedure names; `BUILTIN_V1` unchanged for old projects without a checklist file). "Copy checklist from another project" in the checklist editor (new ids, nothing saved before Save; read-only `/other_projects` in its own blueprint, reusable for other copy features). New sensors and cameras no longer start with "Kistler" or a fixed chamber origin: the origin list comes from the project's records, and a new record takes the origin its mapping shares. Old "VH2D-Project" demo lookups made generic; VH2D example texts made neutral | [checklist_definition.py](../../backend/modules/checklist_definition.py), [project_sources.py](../../backend/routes/project_sources.py), [CopyFromProject.jsx](../../frontend/src/components/CopyFromProject.jsx), [coordinateOrigins.js](../../frontend/src/utils/coordinateOrigins.js) |
| Safety Checks and Equipment & Setup (after 6.0.7) | Checklist tab: "Checks" renamed "Safety Checks"; Safety Checks, Safety Procedures and Equipment & Setup cards fold to one status line (remembered per project in localStorage via `useStoredOpen`). New Equipment & Setup list in `Reports/equipment.json` (`exda-equipment/1`; own blueprint `/get_equipment`, `/save_equipment`, tracked saves): groups of items with quantity and note, one tick ("ready") or, in travel mode, packed / on site / returned (group counts, bars and folding follow the list's current step, `currentStep` / `groupProgress`); never reset with the safety checks, not part of READY (shown as its own line, `bg-info` bars, in the Checklist Progress card). No file until the user starts one (7 standard groups) or copies one from another project (new ids, no ticks). Ticks show at once and are saved in order (quick clicks queued). In the Metadata Report (CSV section, PDF page) | [equipment.py](../../backend/modules/equipment.py), [routes/equipment.py](../../backend/routes/equipment.py), [EquipmentCard.jsx](../../frontend/src/components/EquipmentCard.jsx), [equipment.js](../../frontend/src/utils/equipment.js) |
| Data-integrity review (after 6.1.0) | Review of every path that writes project data (2 December 2026); results in section 7 (S10–S15). Fixed: (1) **unreadable JSON is never replaced**: `save_text_tracked` raises `UnreadableFileError` (409, `unreadableFile: true`) when a `.json` file exists but is empty or not valid JSON, instead of overwriting it with a History copy; (2) **damaged plan or checklist ticks are reported at open**: `/get_project_state` returns `planProblems` and `checklistProblem` (before, an unreadable plan was skipped silently, the page opened an empty plan and autosave wrote it); the workspace shows "Some project files cannot be read", does not save that file until the project is opened again, and Save Now saves the other modules and reports "Partly Saved"; (3) **Save Now reads before it writes**: if `/get_sensors_mapping` or `/get_cameras_mapping` fails, that mapping is not saved (before, an empty mapping was saved without `baseVersion`); (4) **delete (archive) only moves a project folder** (not a group or any other folder) and not while another window holds the project lock (423) | [project_store.py](../../backend/modules/project_store.py), `get_project_state` in [state.py](../../backend/routes/state.py), `archive_project` in [project_manager.py](../../backend/modules/project_manager.py), `syncProject` / `savePlan` / `saveProject` in [WorkspacePage.jsx](../../frontend/src/features/workspace/WorkspacePage.jsx), tests in [test_project_store.py](../../backend/tests/test_project_store.py) |
| Archiving closes the campaign (after 6.1.0) | Choosing Archived opens a check (`/archive_check`, own blueprint): each export (Metadata Report, Plan, DAQ, Sensors, Cameras, Gas; PDF and CSV) missing or outdated (latest export, by the time in its file name, older than the last real content change of its source in `change_log.jsonl`; EXDA format updates, every change an empty field added, do not count), runs open or with missing metadata; "Export … now" exports from the saved data (`exportFromSaved.js`). Archiving records `archivedAt` and an `archiveHistory` entry with the check summary in `project_status.json`. Only a user-set Archived makes the project read-only: `project_store.assert_can_write` raises `ProjectArchivedError` (423, `archived: true`) for every tracked save, diagram and rename; the status change itself (`allow_archived`), exports and delete stay allowed, and opening it does not rewrite the status file. Unarchiving needs a name and a reason (400 otherwise), recorded in `archiveHistory` and the change log | [archive_check.py](../../backend/modules/archive_check.py), [routes/archive.py](../../backend/routes/archive.py), `update_project_status` in [project_manager.py](../../backend/modules/project_manager.py), [ArchiveProjectDialogs.jsx](../../frontend/src/components/ArchiveProjectDialogs.jsx) |
| Plan: campaign dates and run filters (after 6.1.0) | The Campaign Schedule shows Start..Deadline of Project Description (axis over the whole campaign); runs dated outside are left out with a note, **Show all dates** restores the old view. Filter buttons above the run groups (All / Open / Errors / Missing metadata, with counts) show only matching groups, open, with only matching runs; display only. Impossible dates (2026-13-01) are not campaign dates | [planView.js](../../frontend/src/utils/planView.js), [Plan.jsx](../../frontend/src/pages/Plan.jsx) |
| Octave reference automated; stable time sort (after 6.1.0) | `test_octave_reference.py` compares EXDA's pressure metrics (read like a project file: `daq_reader` → `analyze_pressure_signal`) with the stored Octave CSV: raw ±1e-5, filtered ≤ 1e-3 relative. Comparison scripts take the unit explicitly instead of guessing by magnitude. The text reader's time sort is stable, so repeated time stamps keep the file order (it changed the impulse in the 5th decimal). Full-precision values in `processing.metricValues` | [test_octave_reference.py](../../backend/tests/test_octave_reference.py), [data_parser.py](../../backend/modules/data_parser.py), `backend/tests/scripts/comparison/` |
| AiRA models: local first, cloud marked (after 6.1.0) | `/ai_health` and `/get_models` list only installed models, local ones first, each with a `cloud` flag (`remote_host` or a tag ending in `cloud`); the page marks them "(this computer)" / "(cloud)" and its badge follows the selected model ("On this computer" / "Cloud model") instead of a fixed "Cloud-Powered". An Ollama 402/429 (cloud allowance used up) gives a "[Cloud limit: …]" message and a "Cloud Limit" badge, and a 410/404 (model retired or missing) a "[Model unavailable: …]" message with Ollama's suggestion and `ollama rm`, instead of "AI Offline". Before, the four preferred cloud models were always listed first, installed or not | `is_cloud_model`, `order_models`, `cloud_limit_message` in [ai.py](../../backend/routes/ai.py), [AiRA.jsx](../../frontend/src/pages/AiRA.jsx) |
| EWT second pass no longer crashes: F1 (after 6.1.0) | When the second EWT pass (cutoff estimate) fails, the first-pass result is returned with a warning and the cutoff is estimated from its modes, instead of a 500 error | [ewt_analysis.py](../../backend/modules/ewt_analysis.py) (`_ewt_core`) |
| EWT at full resolution: F4, F5 (after 6.1.0) | EWT on a project file reads every sample (`/analyze_ewt_file`, `daq_reader`), cuts the time window, and decimates with an anti-alias filter only above 200 000 samples (factor, filter and rates recorded and shown); before, it analysed the plot preview. The unit comes from the file (`auto`), no longer an assumed bar. EWT plot series is a min/max envelope | [ewt_analysis.py](../../backend/modules/ewt_analysis.py) (`analyze_ewt_signal`, `decimate_for_ewt`), `/analyze_ewt_file` in [calculation_api_routes.py](../../backend/routes/calculation_api_routes.py), [useAnalysisPipeline.js](../../frontend/src/features/workspace/hooks/useAnalysisPipeline.js), [EwtAnalysis.jsx](../../frontend/src/pages/EwtAnalysis.jsx) |
| Unit from channel name by whole words: F10 (after 6.1.0) | A channel without a unit in the file gets V (trigger) or ppm (concentration) from its name only when a whole word matches (`trigger`, `trig`, `ign`, `ignition`, `ttl`, `volt`, `voltage`; `conc`, `concentration`, `ppm`, `h2cm`, `hydrogen`), after splitting on separators, case changes and digits; "Signal" is no longer a trigger. The reason names the matched word | [channel_units.py](../../backend/modules/channel_units.py), `/preview_multichannel` in [calculation_api_routes.py](../../backend/routes/calculation_api_routes.py) |
| Assumed units shown: F19 (after 6.1.0) | Screening channels whose unit is not in the file carry a badge: "unit assumed" (from the channel name or export layout, reason in the tooltip), "no unit in file", or "unit set by you"; in the channel list, chips, plot titles and peak table. Backend adds `unitReason` per channel | [UnitOriginBadge.jsx](../../frontend/src/components/UnitOriginBadge.jsx), `unitOrigin` in [units.js](../../frontend/src/utils/units.js), `/preview_multichannel` in [calculation_api_routes.py](../../backend/routes/calculation_api_routes.py) |
| No assumed values: F17, F18 (after 6.1.0) | Gas Mixing no longer starts a run with a 0.9 m chamber and zero volume corrections: values come from the run's own record, or are copied from the project's last saved record with a note naming it, or stay empty so the calculation stops. TPC5 files missing a sample rate, scaling or trigger attribute are refused with a message naming the attribute (no 1 Hz, factor 1, offset 0), in the preview and the full-resolution reader; the preview also refuses channels with different timing | [gasMixing.js](../../frontend/src/utils/gasMixing.js) (`geometryForDraft`), [GasMixing.jsx](../../frontend/src/pages/GasMixing.jsx), [tpc5_parser.py](../../backend/modules/tpc5_parser.py) (`timing_and_scaling`), [daq_reader.py](../../backend/modules/daq_reader.py) |
| Release script (6.0.2–6.0.5) | `--push-only` commits allowed changes and pushes the development branch without a release; releases and push-only ask for the commit message; each release writes its version into the user guide, the design guide and this overview (`VERSION_DOCS`) and, after 6.0.5, rebuilds the Word user guide (python-docx, test-built before `main` is touched) | [versioning.sh](../../versioning.sh), [VERSIONING.md](../../VERSIONING.md) |

---

## Contents

1. [Architecture at a glance](#1-architecture-at-a-glance)
2. [Repository map](#2-repository-map)
3. [Request flows](#3-request-flows)
4. [Project data on disk](#4-project-data-on-disk)
5. [Calculation inventory](#5-calculation-inventory)
6. [Findings: calculations](#6-findings-calculations)
7. [Findings: code structure](#7-findings-code-structure)
8. [Verification today](#8-verification-today)
9. [Proposed verification test plan](#9-proposed-verification-test-plan)
10. [Running the tests](#10-running-the-tests)

---

## 1. Architecture at a glance

EXDA is a local web app: a React single-page app in the browser talks to a
Flask API on the same computer. The API reads instrument files and reads and
writes project folders on disk. There is no database; the project folder is
the record.

```mermaid
flowchart LR
  subgraph Browser["Browser (React 19 + Vite 7)"]
    WS["WorkspacePage.jsx<br/>shell, tabs, project state, lock"]
    Pages["pages/*.jsx<br/>Project Description, Plan, Gas Mixing,<br/>Mappings, Import, Screening, Report …"]
    Utils["utils/*.js<br/>gasMixing, units, peakFormat,<br/>fileVersions, clientId, sensorValidation"]
    WS --> Pages --> Utils
  end
  subgraph API["Flask API (backend/app.py)"]
    R1["routes/state.py<br/>project files, saves, exports, lock,<br/>channel peaks"]
    R2["routes/calculation_api_routes.py<br/>analysis + gas mixing"]
    R3["routes/projects.py<br/>create/open/list projects, folder picker"]
    R5["routes/project_description.py"]
    R4["routes/ai.py, literature.py"]
  end
  subgraph Modules["backend/modules"]
    Calc["gas_mixing, pressure_analysis,<br/>screening_peaks, ewt_analysis, flame_analysis"]
    IO["data_parser, daq_reader, signal_reduction,<br/>tpc5/mf4/h2s parsers"]
    Store["project_store, project_manager,<br/>project_description, gas_mixing_store"]
  end
  Disk[("Project folder<br/>EXDA-Projects/&lt;project&gt;/")]
  Browser -- "fetch + X-EXDA-Client header" --> API
  R1 --> Store
  R1 --> IO
  R1 --> Calc
  R5 --> Store
  R2 --> Calc
  R2 --> IO
  Store --> Disk
  IO -- read only --> Disk
```

| Layer | Technology | Entry point |
| --- | --- | --- |
| Frontend | React 19, Vite 7 (Node ^20.19 or ≥ 22.12), Tailwind, uPlot (screening plots), Recharts, vitest | [frontend/src/main.jsx](../../frontend/src/main.jsx) → [AppShell.jsx](../../frontend/src/app/AppShell.jsx) → [WorkspacePage.jsx](../../frontend/src/features/workspace/WorkspacePage.jsx) |
| Backend | Python 3, Flask (6 blueprints), NumPy, SciPy, h5py, asammdf, ewtpy, PyWavelets | [backend/app.py](../../backend/app.py) |
| Desktop build | Electron (starts the packaged backend) | [electron/main.cjs](../../electron/main.cjs) |
| Launchers | First start: `Setup-EXDA-*` creates the Python environment (`.venv-linux`, `.venv-mac`, `.venv-win`; never committed) and installs npm packages. Later starts: `Run-EXDA-*` checks the requirements, starts backend + Vite and opens the browser | `Setup-EXDA-*.{sh,command,bat}`, `Run-EXDA-*.{sh,command,bat}` |
| Configuration | Host/port defaults | [config/exda-defaults.env](../../config/exda-defaults.env), env vars `EXDA_*` |

### What the setup installs, and where

EXDA runs on colleagues' computers, so the setup is deliberately contained.
Users can see the same information in [RUN_EXDA.md](../../RUN_EXDA.md)
("Get EXDA", "The EXDA shortcut", "Where EXDA installs things") and in the
user guide. The setup scripts print the paths at the start and at the end.

Recommended layout (the user creates `EXDA/`, EXDA creates the rest):

```text
EXDA/
├── EXDA                shortcut (EXDA.lnk on Windows, relative symlink to EXDA.app on macOS)
├── EXDA-dashboard/     the app (repository); every package is installed in here
└── EXDA-Projects/      project data, created by the backend on first use
```

| What | Where | Done by | Admin rights |
| --- | --- | --- | --- |
| Python packages | `.venv-win` / `.venv-mac` / `.venv-linux` inside the app folder | `python -m venv` + `pip install -r backend/requirements*.txt` | No |
| Frontend packages | `node_modules` inside the app folder | `npm install` (never `-g`) | No |
| EXDA shortcut (Windows) | User's Start menu (`Programs`) always; the parent `EXDA` folder when the app is in its own folder, otherwise the app folder (`EXDA.lnk`, git-ignored); the Desktop only after a yes (an existing Desktop shortcut is just updated) | [scripts/make_shortcuts.ps1](../../scripts/make_shortcuts.ps1), called by `:make_shortcuts` | No |
| EXDA shortcut (macOS) | Relative symlink `EXDA` → `<app>/EXDA.app` in the parent folder, when the app is in its own folder; never the Dock or Desktop | `Setup-EXDA-MAC.command` (`in_own_folder`, `ln -sfn`) | No |
| Projects folder | `EXDA-Projects` next to the app folder, created when missing (unless an older `<app>/Projects` already holds projects) | `_projects_root_default()` in [projects.py](../../backend/routes/projects.py) | No |
| Python, only if missing and only after the user accepts | Windows: `winget … Python.Python.3.12 --scope user`; macOS: `brew install python@3.12` | `offer_install` | No |
| Node.js, only if missing and only after the user accepts | Windows: `winget … OpenJS.NodeJS.LTS` (the Node installer asks Windows for permission); macOS: `brew install node` | `offer_install` | Windows: yes (UAC prompt) |
| Download caches | npm and pip caches in the user folder (their normal behaviour) | npm, pip | No |

What the scripts never do (checked 25 November 2026):

- They never use `sudo`.
- They never edit the registry or shell profiles (`.bashrc`, `.zshrc`).
- They never change PATH permanently. `seed_path` / `seed_gui_path` add the
  usual Node.js and Python folders only for the running window.
- They never install npm or pip packages globally, and never start services
  or scheduled tasks.
- On Linux they install nothing system-wide. Node.js and Python must already
  be there.
- `-ExecutionPolicy Bypass` applies only to the PowerShell process that runs
  `make_shortcuts.ps1`. It does not change the computer's policy.

"In its own folder" (both systems): the parent is not a general place (drive
root, user folder, Desktop, Documents, Downloads; on macOS also a volume root)
and is either named `EXDA…` or holds nothing but `EXDA…` items and hidden
files. Otherwise setup prints a tip to use an `EXDA` folder. The macOS link is
relative, so it survives moving the whole `EXDA` folder. `EXDA.app` resolves
its real folder with `pwd -P`, so it also works when started through the link.

When the app folder is inside OneDrive, iCloud Drive, Dropbox or Google
Drive, the Windows and macOS setups warn and ask before continuing, because
syncing about 1–2 GB of package files is slow and can break the environment.

**Removing or replacing EXDA** therefore means replacing or deleting the app
folder only (plus the shortcuts, to remove it completely). Projects are safe
because the default projects folder is never inside the app folder for new
installs: `_projects_root_default()` creates `EXDA-Projects` next to the app
when it is missing (fixed S9). An older install whose `<app>/Projects` already
holds something keeps using it, so no project disappears from view. For that
case `/list_directories` returns `insideAppFolder: true` and
`recommendedProjectsRoot`, and the Projects page shows a warning with both
paths. EXDA never moves project data itself.

**Rule for changes to the launchers:**

- Anything installed goes inside the app folder.
- Anything outside it (a program, a shortcut) needs an explicit yes from the
  user and must be listed in this table, in RUN_EXDA.md and in the user
  guide.
- Batch files must keep CRLF line endings (see `.gitattributes`). Inside
  `( … )` blocks, use `!VAR!` for paths and keep parentheses out of `echo`
  text.

Key design rules (from [EXDA-Check.md](EXDA-Check.md), section 0) that every
change must respect:

1. Recorded experimental inputs are never changed by the app.
2. No silent defaults: a missing measured value stays missing.
3. No unit guessing from magnitudes.
4. Inconsistencies in saved records are reported, not repaired.
5. Recalculation is opt-in and never overwrites the original record.

---

## 2. Repository map

Sizes are lines of code (tracked files, November 2026).

### Backend ([backend/](../../backend))

| File | Lines | Role |
| --- | ---: | --- |
| [routes/state.py](../../backend/routes/state.py) | 6 017 | 40 routes: project state, plan/mapping/gas/checklist saves, exports (PDF/CSV), raw-file reading, channel peaks, procedures, lock, run renames |
| [routes/ai.py](../../backend/routes/ai.py) | 2 040 | AiRA assistant (Ollama), repository context |
| [routes/calculation_api_routes.py](../../backend/routes/calculation_api_routes.py) | 607 | `/analyze`, `/analyze_pressure`, `/analyze_vent`, `/analyze_ewt`, `/preview_multichannel`, `/aggregate_plot`, `/calculate_gas_mix`, `/calculation_verification` |
| [routes/projects.py](../../backend/routes/projects.py) | 453 | Create, open, rename, copy, delete, list projects (with capability terms); default projects folder created next to the app; projects overview and plan summary; folder listing for the picker; default projects folder |
| [routes/project_description.py](../../backend/routes/project_description.py) | 143 | `/get_project_description`, `/save_project_description`, `/project_description_suggestions` |
| [routes/diagrams.py](../../backend/routes/diagrams.py), [modules/diagrams.py](../../backend/modules/diagrams.py) | 49, 153 | `/list_diagrams`, `/add_diagram`: reference diagrams in `Diagrams/<tab>/` (never replaces a file; lock-checked; logged) |
| [modules/project_manager.py](../../backend/modules/project_manager.py) | 594 | Project folder structure, project marker, plan save/load, status |
| [modules/pressure_analysis.py](../../backend/modules/pressure_analysis.py) | 580 | Pressure processing chain and metrics (pMax, tMax, impulse), vent time |
| [modules/project_store.py](../../backend/modules/project_store.py) | 579 | Atomic writes, history copies, change log, content versions (409), project lock (423) |
| [modules/data_parser.py](../../backend/modules/data_parser.py) | 493 | Text/CSV parsing (two-column, tables, multichannel waveform), unit conversion for EWT |
| [modules/daq_reader.py](../../backend/modules/daq_reader.py) | 317 | Full-resolution channel reads (TPC5, MF4, text): one channel (`read_channel`) or all (`read_all_channels`) |
| [modules/ewt_analysis.py](../../backend/modules/ewt_analysis.py) | 276 | Empirical wavelet transform, mode energies, filter-cutoff suggestion |
| [modules/gas_mixing.py](../../backend/modules/gas_mixing.py) | 261 | H₂ fill model (ideal gas + MFC timing) |
| [modules/gas_mixing_checks.py](../../backend/modules/gas_mixing_checks.py) | 216 | Read-only consistency checks of saved gas/plan records |
| [modules/h2s_parser.py](../../backend/modules/h2s_parser.py) | 196 | H₂ sensor logs: block splitting, duplicates |
| [modules/folder_dialog.py](../../backend/modules/folder_dialog.py) | 196 | Native folder dialog fallback (per OS) |
| [modules/tpc5_parser.py](../../backend/modules/tpc5_parser.py), [mf4_parser.py](../../backend/modules/mf4_parser.py) | 186, 123 | Preview content from TPC5/MF4, reduced with the min/max envelope |
| [modules/project_description.py](../../backend/modules/project_description.py), [project_team.py](../../backend/modules/project_team.py) | 223, 244 | Project Description schema (`exda-project-description/1`, `/2` with a team), validation, suggestions from other projects; project team, campaign dates, report rows |
| [modules/checklist_definition.py](../../backend/modules/checklist_definition.py), [procedures.py](../../backend/modules/procedures.py) | 166, 84 | Editable checklist definition; list of campaign safety documents |
| [modules/gas_mixing_store.py](../../backend/modules/gas_mixing_store.py) | 163 | Gas record history and audit |
| [modules/plot_interpolation.py](../../backend/modules/plot_interpolation.py) | 152 | Merging series for overlay plots (display only) |
| [modules/flame_analysis.py](../../backend/modules/flame_analysis.py) | 85 | Flame speed from probe crossing times |
| [modules/signal_reduction.py](../../backend/modules/signal_reduction.py) | 69 | Min/max envelope row selection, `reduction_info`, median sampling rate |
| [modules/output_format.py](../../backend/modules/output_format.py) | 56 | Fixed-precision formatting for exports |
| [modules/skills_catalog.py](../../backend/modules/skills_catalog.py) | 142 | Team list of technical skills (`EXDA-Projects/exda-skills.json`; built-in default until the first skill is added), add with duplicate check |
| [modules/channel_units.py](../../backend/modules/channel_units.py) | 50 | Unit hint from a channel name by whole words (V / ppm), only for channels without a unit in the file (F10) |
| [modules/screening_peaks.py](../../backend/modules/screening_peaks.py) | 44 | Required time range, max and time of max in that range |
| [modules/aira_multi_role.py](../../backend/modules/aira_multi_role.py) | 266 | Not imported anywhere (candidate for removal) |
| [tests/](../../backend/tests) | 18 files | unittest suites, reference data, Octave comparison scripts, third-party EWT toolbox |

### Frontend ([frontend/src/](../../frontend/src))

| File | Lines | Role |
| --- | ---: | --- |
| [features/workspace/WorkspacePage.jsx](../../frontend/src/features/workspace/WorkspacePage.jsx) | 2 246 | App shell: tabs, tab headers, routing, project open/save, versions, lock, read-only banner |
| [pages/Plan.jsx](../../frontend/src/pages/Plan.jsx) | 2 466 | Campaign plan: overview, schedule, run groups (New Run Group, Add Run), run cards, renames, actual ignition time |
| [pages/RawDataScreeningCorePage.jsx](../../frontend/src/pages/RawDataScreeningCorePage.jsx) | 1 446 | Pressure and H₂ screening plots; unit and ppm conversions for display; peak range and channel choice (kept in localStorage) |
| [pages/GasMixing.jsx](../../frontend/src/pages/GasMixing.jsx) | 1 366 | Gas mixing form, calculate/save, calibration, record checks |
| [pages/SensorsMapping.jsx](../../frontend/src/pages/SensorsMapping.jsx), [CamerasMapping.jsx](../../frontend/src/pages/CamerasMapping.jsx) | 1 216, 1 043 | Sensor/camera mappings, per-run overrides |
| [pages/Projects.jsx](../../frontend/src/pages/Projects.jsx), [Home.jsx](../../frontend/src/pages/Home.jsx) | 1 058, 976 | Projects overview (capabilities cloud, filter bar, groups, collapsible), home page |
| [pages/ImportData.jsx](../../frontend/src/pages/ImportData.jsx) | 851 | Raw data folders per run and DAQ |
| [components/HighResMultiChannelPlot.jsx](../../frontend/src/components/HighResMultiChannelPlot.jsx) | 361 | uPlot multichannel plot; draws the peak-table time range |
| [components/ProjectPickerModal.jsx](../../frontend/src/components/ProjectPickerModal.jsx) | 308 | Folder picker in the app style (breadcrumbs from [pathCrumbs.js](../../frontend/src/utils/pathCrumbs.js); start folder from [pickerStart.js](../../frontend/src/utils/pickerStart.js)) |
| [pages/ProjectDescription.jsx](../../frontend/src/pages/ProjectDescription.jsx) | 292 | Project Description tab (with [useProjectDescription.js](../../frontend/src/hooks/useProjectDescription.js), [TagInput.jsx](../../frontend/src/components/TagInput.jsx)) |
| [components/PeakTable.jsx](../../frontend/src/components/PeakTable.jsx) | 194 | Peak pressures table: range, channel choice, calls `/channel_peaks`; values formatted by [peakFormat.js](../../frontend/src/utils/peakFormat.js) |
| [components/CapabilityCloud.jsx](../../frontend/src/components/CapabilityCloud.jsx) | 244 | Research and experimental capabilities word cloud on the Projects page, drawn as SVG (term counting and the deterministic spiral layout in [capabilityCloud.js](../../frontend/src/utils/capabilityCloud.js)) |
| [components/SkillPicker.jsx](../../frontend/src/components/SkillPicker.jsx) | 234 | Technical skills field: search the team list by skill or category, add a missing skill with its category |
| [components/PageHeader.jsx](../../frontend/src/components/PageHeader.jsx) | 19 | Title bar used by every tab |
| [features/analysis/PressureAnalysisWorkbench.jsx](../../frontend/src/features/analysis/PressureAnalysisWorkbench.jsx) | 766 | Pressure analysis and CFD-validation UI (advanced mode) |
| [pages/AppCalculationsVerification.jsx](../../frontend/src/pages/AppCalculationsVerification.jsx) | 651 | In-app verification page (Python vs Octave) |
| [pages/EwtAnalysis.jsx](../../frontend/src/pages/EwtAnalysis.jsx) | 475 | EWT UI |
| [features/workspace/hooks/useAnalysisPipeline.js](../../frontend/src/features/workspace/hooks/useAnalysisPipeline.js) | 398 | Calls the analysis endpoints |
| [utils/gasMixing.js](../../frontend/src/utils/gasMixing.js) | 287 | Unit conversion, request building, stale detection, **calibration correction** |
| [utils/units.js](../../frontend/src/utils/units.js) | 81 | Unit tokens, display conversion, `isVoltageOrTrigger` |

Placeholders: [FlameSpeedAnalysis.jsx](../../frontend/src/pages/FlameSpeedAnalysis.jsx)
(13 lines, no UI). [CFDValidation.jsx](../../frontend/src/pages/CFDValidation.jsx)
reuses the pressure workbench.

### Other

| Path | Role |
| --- | --- |
| [tests/e2e/](../../tests/e2e) | Playwright end-to-end tests |
| [scripts/](../../scripts) | Packaging/maintenance scripts |
| [docs/](..) | `EXDA-User-Guide/` (guide, Word version, screenshots, videos, build script, and `tools/` with the demo-project generator and the Playwright media recorder), `EXDA-Developer-Overview/` (this overview, EXDA-Check.md review brief, downsampling notes), `EXDA-Design-Guide.md` (look and feel, for EXDA and apps in the same style), `design/` (architecture animation sources), `assets/` (icons used by the README) |
| [versioning.sh](../../versioning.sh), [VERSIONING.md](../../VERSIONING.md) | Release assistant (allow-listed staging, tag, merge); `--push-only` pushes the development branch without a release; each release writes its version into the guides |

---

## 3. Request flows

### 3.1 Gas mixing: calculate and save

```mermaid
sequenceDiagram
  participant UI as GasMixing.jsx
  participant JS as utils/gasMixing.js
  participant API as /calculate_gas_mix
  participant M as gas_mixing.py
  participant S as /save_gas_mixing
  UI->>JS: buildCalcRequest(draft)  (°C→K, unit→Pa)
  UI->>API: POST payload
  API->>M: calculate_h2_mfc_fill(payload)
  M-->>UI: results + echoed inputs
  UI->>JS: applyDosageModel(results, a, b)  (calibration, in the browser)
  UI->>JS: findInputMismatches(draft, results)  (STALE check)
  UI->>S: POST records + baseVersion
  S-->>UI: 200 + new version, or 409 (outdated copy) / 423 (locked)
```

### 3.2 Pressure analysis of a raw file

1. The UI asks `/analyze_pressure_file` (state.py) with project path, file,
   channel and settings.
2. [daq_reader.read_channel](../../backend/modules/daq_reader.py) reads the
   channel at **full resolution** (TPC5 via h5py, MF4 via asammdf, text via
   data_parser) with its unit from the file header.
3. [pressure_analysis.analyze_pressure_signal](../../backend/modules/pressure_analysis.py#L381)
   runs: crop → unit → gauge/absolute (plan P0) → baseline (opt-in) →
   Butterworth (zero-phase) → metrics.
4. The response holds metrics, a full `processing` record (unit origin, filter,
   resampling, reference, baseline, warnings) and a min/max envelope for the plot.

### 3.3 Screening and EWT (preview path)

Screening uses **preview content** (EWT no longer does, see F4: it reads the
file through `/analyze_ewt_file`). `/read_project_file` reads the
file and, in fast preview, reduces TPC5/MF4/text to a row limit with a
**min/max envelope**
([signal_reduction.envelope_row_indices](../../backend/modules/signal_reduction.py#L18)):
each interval keeps the lowest and highest sample of every channel, so plotted
peaks equal the true peaks. The content is returned as text, together with
`sampleInfo` (true sample count, true sampling rate, reduction method).
`/preview_multichannel` passes `sourceInfo` through to its summary. Screening
converts units **in the browser**
([units.js](../../frontend/src/utils/units.js)). Details:
[EXDA-Plot-Data-Reduction.md](EXDA-Plot-Data-Reduction.md).

### 3.4 Screening peak table (full resolution)

```mermaid
sequenceDiagram
  participant UI as PeakTable.jsx
  participant API as /channel_peaks (state.py)
  participant R as daq_reader.read_all_channels
  participant P as screening_peaks
  UI->>API: projectPath, path, windowStart, windowEnd, channelIndices
  API->>P: parse_range(start, end)  (required, end > start, else 400)
  API->>R: read every channel at full resolution
  API->>P: peak_in_range(t, values, start, end) per selected channel
  P-->>UI: index, name, fileUnit, samplingRateHz, max, tMax, samples
```

- The values are the raw recorded values in the file unit: no filter, no
  baseline, no unit change. The browser converts them for display only.
- The user picks the channels (trigger and voltage channels are left out by
  default, via `isVoltageOrTrigger`).
- Nothing is written to the project. The range and the channel choice are
  kept per file in `localStorage`.
- The values are cleared whenever the range or the channel choice changes,
  so the table never mixes old and new results.
- The range is drawn on the plots (`highlightRange` prop).

### 3.5 Saves, versions and the lock

Every save goes through [project_store](../../backend/modules/project_store.py):
the old file is copied to `History/`, the change is appended to
`History/change_log.jsonl`, and the file is written atomically. Loads return a
content `version`; saves send it back as `baseVersion` and get **409** if the
file changed meanwhile. One window per project holds `.exda.lock`; other
windows get **423** on writes. The window id travels in the `X-EXDA-Client`
header (set by a fetch wrapper in [clientId.js](../../frontend/src/utils/clientId.js)).

Rules that protect recorded data (see the review in section 7, S10–S15):

- **A file that cannot be read is never replaced.** A `.json` file that is
  empty or not valid JSON (damaged, half copied from a shared or cloud
  folder) makes every tracked save raise `UnreadableFileError` (409 with
  `unreadableFile: true`). The user restores it from `History/` or moves it
  away. Gas Mixing had this rule already in its own route.
- **No silent empty load.** `/get_project_state` reports unreadable plan
  files (`planProblems`) and checklist ticks (`checklistProblem`). The
  workspace shows them when the project opens and keeps that file out of
  every save (`unreadableAtOpen`) until the project is opened again; the
  other modules still save and Save Now says "Partly Saved".
- **Read before write in Save Now.** `saveProject` re-saves DAQ, Gas Mixing,
  Sensors and Cameras Mapping from what the server returns. If that read
  fails, the module is not saved (never an empty state, never a save
  without `baseVersion`).
- **`baseVersion` is only omitted when this window never loaded the file**
  (`baseVersionFor` returns undefined). Such a save is not checked for
  changes made elsewhere; avoid adding new save paths that can run before
  their load has succeeded (see S12).
- **Delete is archive.** `/delete_project` moves an EXDA project folder (only
  a project folder) to `.trash/` next to it, and refuses (423) while another
  window or computer holds the project lock.
- **Archived = read-only.** When the user set the status to Archived
  (`project_status.json`), `assert_can_write` refuses every write with
  `ProjectArchivedError` (423, `archived: true`); callers that must still write
  pass `allow_archived=True` (the status change, delete). Exports do not go
  through `assert_can_write` and stay possible. The "archived" derived from all
  runs done is not stored and does not lock anything.

---

## 4. Project data on disk

```text
EXDA-Projects/exda-skills.json   team list of technical skills (written when the
                                 first skill is added; shared by all projects)
EXDA-Projects/[<group folder>/]<project>/
├── exda-project.json   project marker: {"schema": "exda-project/1", "projectId": …}
├── Plan/            <plan>.json (experiments, meta), project_status.json
│                    (status; archivedAt and archiveHistory when archived),
│                    project_description.json, exported plan CSV/PDF
├── Raw_Data/<run>/<DAQ>/   instrument files (read only for EXDA)
├── Clean_Data/, CFD_Data/, Literature/, aiChat/
├── Procedures/      RAMS/, RAMS-Appendices/, SOPs/ (campaign safety documents),
│                    Other-Procedures/ (facility rules, manuals, permits, …)
├── Diagrams/        DAQ/, Sensors/, Cameras/, Gas-Mixing/: reference diagrams of
│                    the campaign's setup (PDF/PNG/JPG), shown in the tabs and
│                    put into the exports in file-name order
├── Reports/         daq_systems.json, sensors_mapping.json, cameras_mapping.json,
│                    gas_mixing.json, checklist_state.json, checklist_runs.json,
│                    checklist.json, equipment.json (Equipment & Setup list),
│                    exported reports <project>_<kind>_<YYYY-MM-DD_HHMMSS>.{pdf,csv}
├── History/         previous versions of every saved file, change_log.jsonl,
│                    gas_mixing_audit.jsonl
└── .exda.lock       present while a window edits the project
```

The default projects folder ([`_projects_root_default`](../../backend/routes/projects.py#L32)):

1. `EXDA_PROJECTS_ROOT`, if set;
2. `EXDA-Projects` next to the app folder, if it exists;
3. `<app>/Projects`, only if it already holds something (older installs; the
   Projects page warns, see section 1);
4. otherwise `EXDA-Projects` next to the app folder is created (if that fails,
   `<app>/Projects` remains).

**What counts as a project.** A folder is a project if it holds a valid
`exda-project.json`, or, for projects made before the marker existed, a
`Plan/` folder with a status file or an `Experiment_Plan*.json`
([project_manager.py:79–116](../../backend/modules/project_manager.py#L79)).
Folders without either are treated as **groups**: they can hold several
projects, and the Projects page shows them as one collapsible block. Opening
a folder that is not a project asks before any project folders are created.

**Plan file selection.** Several places pick "the" plan JSON in `Plan/`.
They all go through `is_plan_json_name`, which skips `NON_PLAN_FILENAMES`
(`project_status.json`, `project_description.json`). A regression test covers
this, because picking the description as the plan made a finished project
look empty.

---

## 5. Calculation inventory

Status legend: **V** verified against an independent reference with a
tolerance; **T** unit-tested (behaviour, not independent values);
**–** no tests.

| # | Calculation | Where | Status |
| --- | --- | --- | --- |
| C1 | H₂ fill model (mass, volumes, fill time) | [gas_mixing.py:82](../../backend/modules/gas_mixing.py#L82) | T |
| C2 | Calibration (dosage) correction | [gasMixing.js:195](../../frontend/src/utils/gasMixing.js#L195) (browser) | T (vitest) |
| C3 | Gas/plan record consistency checks | [gas_mixing_checks.py:94](../../backend/modules/gas_mixing_checks.py#L94) | T |
| C4 | Pressure units, gauge/absolute, baseline | [pressure_analysis.py:264–362](../../backend/modules/pressure_analysis.py#L298) | T |
| C5 | Butterworth zero-phase filter (+ resampling) | [pressure_analysis.py:119](../../backend/modules/pressure_analysis.py#L119) | T (noise removal on the fixture); vs Octave on one fixture (manual) |
| C6 | pMax, tMax, impulse | [pressure_analysis.py:211](../../backend/modules/pressure_analysis.py#L211) | T (analytic triangle); vs Octave (manual) |
| C7 | Vent opening time | [pressure_analysis.py:555](../../backend/modules/pressure_analysis.py#L555) | – |
| C8 | EWT modes, energies, cutoff suggestion | [ewt_analysis.py:119](../../backend/modules/ewt_analysis.py#L119) | shape only; **disagrees** with Octave |
| C9 | Flame speed | [flame_analysis.py:42](../../backend/modules/flame_analysis.py#L42) | – |
| C10 | Preview reduction (min/max envelope) and display unit conversion | [signal_reduction.py](../../backend/modules/signal_reduction.py), [units.js](../../frontend/src/utils/units.js) | T (envelope keeps every extreme, first/last row, sample info; units) |
| C11 | ppm → vol.% for BGA/H₂ (÷ 10 000) | [RawDataScreeningCorePage.jsx](../../frontend/src/pages/RawDataScreeningCorePage.jsx) | – |
| C12 | Plot merging/interpolation (display only) | [plot_interpolation.py](../../backend/modules/plot_interpolation.py) | T |
| C13 | Screening peak table: max and time of max in a required range, full resolution | [screening_peaks.py:32](../../backend/modules/screening_peaks.py#L32), `/channel_peaks` | T (range rules, late spike outside the range, empty range, gaps; route: channel selection, required inputs, paths outside the project refused); display formatting T (vitest) |

### C1 H₂ fill model

Inputs: target H₂ `x` (vol.% / 100), chamber pressure `P` (Pa), temperature
`T` (K), chamber dimensions and volume corrections, MFC setpoint `Q` (SLPM).
Constants: `Ru = 8.314462618 J/(mol·K)`, `M_H2 = 2.01588e-3 kg/mol`,
`T_std = 298.15 K`, `P_std = 101 325 Pa`.

```text
V        = L·W·H + V_pipes + V_hotwire − V_welded − V_bolts     (or explicit V_chamber)
n_total  = P·V / (Ru·T)
n_H2     = x · n_total
m_H2     = n_H2 · M_H2                       → grams
V_H2,std = n_H2 · Ru · T_std / P_std         → litres
t_fill   = V_H2,std / (Q · 1e-3 / 60)        → s, min
```

Measured inputs are required (400 if blank); only the four constants above
may default.

### C2 Calibration correction (browser)

`m_corr = a · target + b` (target as fraction or vol.%), and
`t_fill,corr = t_fill · m_corr / m_H2`. Computed in
[applyDosageModel](../../frontend/src/utils/gasMixing.js#L195) and **saved as
part of the record** (`mH2CorrectedG`, `fillTimeCorrected_s`).

### C4–C6 Pressure chain

Order (fixed): crop → unit conversion → gauge/absolute → baseline → filter
→ metrics.

- **Units:** from the file header (`[bar]`, `[Pa]` …) or chosen explicitly;
  unknown units stay raw, volts are never converted.
- **Absolute:** `p_abs = p_gauge + P0`, P0 from the plan (never 101 325).
- **Baseline (opt-in):** subtract mean/median of a window.
- **Filter:** `scipy.signal.butter(order, fc, output='sos')` +
  `sosfiltfilt`. Non-uniform time axes are linearly resampled first, and
  this is recorded. Because the filter runs forward and backward, the
  magnitude response is squared: **−6 dB at the cutoff and an effective
  order of 2 × order**.
- **Metrics:** `pMax = max(p)`, `tMax` at the peak (DAQ time axis),
  `impulse = ∫ p dt` by trapezoid **from the first sample of the window**
  to the first sample after the peak where `p ≤ f·pMax` (default f = 5%).

### C8 EWT

Signal → `normalize_pressure_to_kpa` → uniform resampling → `ewtpy.EWT1D(N)`
→ energy per mode `Σ m²` (in %) and the periodogram peak frequency per mode.
It is run twice: N modes for display and ≥ 8 modes for the cutoff suggestion.
The suggested cutoff is the lowest mode-peak frequency where the cumulative
energy reaches 95%. The physical labels per mode use fixed thresholds
(< 30 Hz flame, < 100 Hz Helmholtz/external, > 350 Hz high frequency).

### C9 Flame speed

Crossing time of 0.5 per probe → `v = |Δx/Δt|` between neighbouring probes,
with `x` measured from a fixed ignition position of 2.4 m.

### C13 Screening peak in a range

`parse_range` requires both ends and `end > start`; there is no "whole
record" default, because a single electrical spike outside the event
would otherwise be reported as the peak. Inside `start ≤ t ≤ end`,
`peak_in_range` uses every finite sample and returns `max`, the time of the
first sample at that maximum, and the number of samples used (`None` and 0
when the range holds no samples). The values are in the file unit. The table
shows them in the user's display unit and notes the recorded unit.

---

## 6. Findings: calculations

Ordered by impact on results. "Verified" means the effect was reproduced by
running the current code.

### High

**F1 — EWT crashed when the second decomposition failed. Fixed after
6.1.0.** `perform_ewt_analysis` returns `None` on failure, and the second
pass (more modes, for the cutoff estimate) passed it on to
`calculate_energy`, so the user got a 500 error. *Now* the first-pass result
is kept, the cutoff is estimated from its modes (`kneeModesUsed` says how
many), and the warning names the failed pass. If the first pass fails, the
request ends with that error (400). Tests with a simulated failure in
`test_ewt_full_resolution.py` (`SecondPassFailureTests`).

**F2 — EWT energy includes the DC offset, so the suggested cutoff depends on
gauge vs absolute pressure** (verified). The same 5 + 50 Hz test signal gives a
suggested cutoff of **50 Hz** as gauge and **4 Hz** with a 101.3 kPa offset,
because mode 0 then holds 99.99% of the energy.
*Fix:* subtract the mean (or the baseline window) before computing
energies, and record that in the summary.

**F3 — The impulse depends on where the window starts** (verified). The
integral starts at the first sample of the window, not at ignition or at the
start of the positive phase. On the reference fixture, 1 s of pre-trigger
data at 0.05 kPa (a small drift) raises the impulse from 0.4109 to
0.4609 kPa·s (**+12%**).
*Fix:* define the integration start explicitly (ignition time, or the last
upward crossing of `f·pMax` / 0 before the peak), report it in `processing`,
and test it with a shifted window.

**F4 — EWT ran on reduced preview data. Fixed after 6.1.0.** In fast
preview the content is a min/max envelope: extremes at uneven times, not a
sampled signal. EWT resampled those rows to a uniform grid, so energy could
move to frequencies that are not in the recording, and the reported `fs` was
not the file's rate. *Now* project files go to `POST /analyze_ewt_file`
(analysis blueprint): `daq_reader.read_channel` reads every sample at the
file's own rate, the time window is cut, and only a signal longer than
`EWT_MAX_SAMPLES` (200 000) is reduced, with an anti-alias filter
(`scipy.signal.decimate`, FIR, zero phase, stages of at most 10; DAQ-1
1 MHz → 50 kHz, DAQ-2/3 200 kHz → 50 kHz). The result records the original
and used rate and sample count, the factor and the filter (`summary`,
`processing`); the EWT page shows them. Files from outside the project still
use `/analyze_ewt` with their text content. The EWT plot series is now a
min/max envelope too. On a real week-27 DAQ-1 channel the suggested cutoff is
unchanged (749 Hz) and the analysis takes 2.1 s instead of 15.7 s. Tests in
`test_ewt_full_resolution.py`.

**F5 — The EWT unit fell back to `bar`. Fixed after 6.1.0.** The frontend
sent `bar` when the EWT unit was "from file", so a Pa file was scaled
×100 000 (frequencies and energy shares were not affected, amplitudes and
units were). *Now* it sends `auto`; `/analyze_ewt_file` resolves the unit as
the pressure analysis does (file header wins, a conflicting selection is an
error) and reports `unitOrigin`.

### Medium

**F6 — Python EWT and Octave EWT disagree.** Stored results on the same
fixture ([backend/tests/results/](../../backend/tests/results)):

| Mode | Octave peak (Hz) | Octave energy % | Python peak (Hz) | Python energy % |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 1.33 | 99.19 | 4.02 | 82.99 |
| 1 | 70.47 | 0.58 | 10.04 | 16.19 |
| 2 | 119.66 | 0.21 | 70.28 | 0.47 |
| 3 | 178.16 | 0.01 | 70.28 | 0.15 |
| 4 | 212.73 | 0.004 | 120.48 | 0.19 |

The two implementations (ewtpy vs the Empirical-Wavelets toolbox) detect
different boundaries; Python also gives two modes the same peak (70.28 Hz).
The author found the same when comparing MATLAB's EWT with the Python one:
MATLAB's boundary detection is more elaborate (peak detection on a
regularised spectrum, other detection methods than plain local maxima),
while ewtpy splits the spectrum at its largest local maxima. The difference
is in how the frequency bands are chosen, not in the data path (since F4, EWT
reads the file at full resolution).
EWT output is therefore **not verified**, and the "guess" labels and the cutoff
suggestion inherit that.
*Fix:* fix the boundary-detection settings so both use the same method
(e.g. local maxima, same N, same regularisation), compare on synthetic
signals with known frequencies first, then on the fixture; until then,
label EWT results as indicative in the UI.

**F7 — The filter strongly reduces peaks, and that is not reported.** On the
reference fixture a 20 Hz, order-4 zero-phase filter lowers pMax from 7.10 to
5.54 kPa (−22%). The default cutoff is 100 Hz; the right value depends on the
signal.
*Fix:* always return the unfiltered pMax next to the filtered one, and offer
a cutoff sensitivity table (pMax/impulse at 2–3 cutoffs) in the processing
record.

**F8 — The calibration correction is computed in the browser.** The base
model (C1) runs in Python, but the corrected mass and fill time that are
**saved in the record** come from JavaScript (C2). Two languages share one
result, and the backend cannot recompute or check it independently (the record
checks re-derive it, but only for consistency).
*Fix:* move `applyDosageModel` to `gas_mixing.py`, return the corrected values
from `/calculate_gas_mix`, and keep the frontend for display only.

**F9 — Gas-model assumptions are implicit.** These should be written down
and checked, not changed silently:

- `P` is treated as the final total pressure of the mixture (constant-pressure
  fill with venting). For a closed-vessel fill from `P0`, the H₂ amount is
  `x/(1−x) · n_air`, which is larger (+19% at 16 vol.%).
- **Standard conditions must match the MFC calibration.** 25 °C (current
  constant) vs 0 °C ("normal" litres) changes the fill time by 9.2%
  (298.15/273.15). The defaults sit in
  [gas_mixing.py:20–21](../../backend/modules/gas_mixing.py#L20) and are
  also prefilled in the form
  ([GasMixing.jsx:172–173](../../frontend/src/pages/GasMixing.jsx#L172)).
  The values must be checked against the MFC datasheet (audit item #3).
- Relative humidity is recorded but not used. That is correct for the H₂
  amount, but it should be stated.
- No uncertainty is propagated (P, T, V, MFC accuracy).

*Fix:* document the fill procedure in the module docstring, make the MFC
standard temperature a recorded per-DAQ/MFC property, and add an
uncertainty estimate (linear propagation is enough here).

**F10 — Name-based unit guessing could mislabel channels. Fixed after
6.1.0.** A channel without a header unit was marked as a trigger (V) when its
name *contained* `ign` (which also matches "s**ign**al") or `volt`, and as ppm
when it contained `conc`/`hydrogen`. *Now*
[channel_units.py](../../backend/modules/channel_units.py) compares whole
words: the name is split on separators, case changes and digits
("5280A_TriggerIn" → … `trigger` …, "H2conc" → … `conc`), so "Signal",
"Revolt" or "concrete" no longer match. The hint is still only used when the
file has no unit, and the screening page marks it "unit assumed" with the
matched word (F19). On the current projects' raw files the result is
unchanged: the only unit-less channel matched by name is `5280A_TriggerIn`
(V, before and after). Tests in `test_channel_units.py`.

### Low

- **F11 — Metrics are returned as strings with 4 decimals** (`f"{p_max:.4f}"`,
  [pressure_analysis.py:475](../../backend/modules/pressure_analysis.py#L475)).
  This loses precision for small values (e.g. bar or MPa output) and forces
  re-parsing. Return floats and format in the UI. `calculate_metrics` also
  returns `0.0` for "no data", which looks like a measurement; return `None`.
- **F12 — Vent time** uses a fixed 0.5 threshold on an unscaled trace
  ([pressure_analysis.py:555](../../backend/modules/pressure_analysis.py#L555)),
  has no tests, and its plot uses stride decimation.
- **F13 — Flame speed** has a hard-coded ignition position (2.4 m), a fixed
  0.5 crossing threshold, `abs()` that hides ordering errors, no tests and no UI.
  Treat it as unfinished: parameterise it, take probe positions from the
  sensor mapping, and test with synthetic probe traces.
- **F14 — Impulse end threshold:** values > 1 are read as percent
  (`5` → 5%), so `1` means 100% and `1.5` means 1.5%. Accept one unit only.
- **F15 — Baseline after crop:** a baseline window outside the analysis
  window fails ("contains no samples"). Compute the baseline on the uncropped
  signal or say so in the error.
- **F16 — EWT labels** ("Flame Propagation …", "Helmholtz …") come from fixed
  frequency thresholds that are vessel-specific. Make them configurable or
  show them as hints.

### From the "no default values" audit (November 2026)

The audit checked that results are computed only from values the user gave
or the file recorded. Item #1 is fixed: the fast preview used to hide peaks,
by up to 46% on a real 1 MHz file, and now uses the min/max envelope.
Item #3 is F9 above. Items #2, #4 and #5 (F17–F19) were fixed after 6.1.0:

**F17 — Gas mixing prefilled the chamber geometry and the volume
corrections (high). Fixed after 6.1.0.** A new record started with
L = W = H = 0.9 m and the pipes, hot-wire, welded-parts and bolts volumes at
0, and a record without these fields was loaded with the same values. They
looked like entered values, so a run could be calculated with the wrong
volume (week 22 has two early records with pipes = 0 instead of 0.06708 m³).
*Now* (`geometryForDraft` in [gasMixing.js](../../frontend/src/utils/gasMixing.js)):
a saved record shows its own values, a missing one stays empty; a new record
copies all seven values from the project's most recently saved record that
has them, with a note naming that run ("check before you calculate"); with
no earlier record the fields are empty and the "required" check (frontend
and `gas_mixing._require`) stops the calculation. Stored records are not
changed. Tests in `gas-mixing-logic.test.js`.

**F18 — The TPC5 readers assumed values when attributes were missing
(medium). Fixed after 6.1.0.** The preview used 1 Hz for a missing
`sampleRateHertz`, and both readers used factor 1 and offset 0 for missing
scaling attributes and 0 for a missing trigger. *Now* both readers use
`tpc5_parser.timing_and_scaling`, which requires `sampleRateHertz` (> 0),
`triggerSample`, `triggerTimeSeconds`, `binToVoltFactor` (≠ 0),
`binToVoltConstant`, `voltToPhysicalFactor` (≠ 0) and
`voltToPhysicalConstant` and raises `Tpc5AttributeError` naming each missing
or invalid one; the file is not read. The preview also refuses a file whose
channels have different sample rates or trigger positions instead of timing
them all with the first channel. Checked against all 76 TPC5 files of the
current projects (406 channels): all attributes present, timing identical
across channels, all still read. Tests in `test_signal_reduction.py`
(`Tpc5MissingAttributeTests`).

**F19 — The UI did not show units that were assumed (medium). Fixed after
6.1.0.** `/preview_multichannel` returned a `unitSource` per channel, but the
screening page never showed it, so a unit taken from the channel name (see
F10) looked the same as one read from the file. *Now* each channel also gets
a `unitReason` (e.g. 'No unit in the file; V assumed because the channel name
contains "trigger"'), and `unitOrigin` in
[units.js](../../frontend/src/utils/units.js) turns it into a badge
([UnitOriginBadge.jsx](../../frontend/src/components/UnitOriginBadge.jsx)):
"unit assumed" or "no unit in file" (warning colour, reason in the tooltip),
"unit set by you" for a manual override, nothing for a unit from the file or
a documented logger convention (BGA `Conc*_TC` = ppm). Shown in the channel
list, the channel chips, the plot titles (also in compare mode) and the peak
table. F10 (name matching) was then changed to whole words. Tests in
`test_signal_reduction.py` (`UnitOriginTests`) and `units-trigger.test.js`.

---

## 7. Findings: code structure

| # | Finding | Suggestion |
| --- | --- | --- |
| S1 | `routes/state.py` has 6 017 lines and 40 routes (file I/O, exports, lock, renames, analysis, channel peaks). The Project Description already got its own blueprint, which is the pattern to follow. | Split into blueprints: `files`, `records` (plan/mappings/gas), `exports`, `lock`, `runs`. Move PDF/CSV export code to a module. |
| S2 | `WorkspacePage.jsx` (2 246) and `Plan.jsx` (2 466) hold most frontend state and logic. | Extract hooks (`useProjectLock`, `useProjectSave`, `usePlanEditor`) and keep pages presentational. |
| S3 | Four pressure-unit tables: [pressure_analysis.py:36](../../backend/modules/pressure_analysis.py#L36) (has psi), [data_parser.py:481](../../backend/modules/data_parser.py#L481) (no psi), [units.js:38](../../frontend/src/utils/units.js#L38) (no psi), [gasMixing.js:38](../../frontend/src/utils/gasMixing.js#L38) (Pa-based). | One backend table (`units.py`) exported as JSON to the frontend; test both sides against the same cases. |
| S4 | Duplicate helpers: `resample_uniform` in pressure_analysis and ewt_analysis; three `parse_data_content` wrappers; `flame_analysis` has its own parser. | One `signal_utils.py` (resample, decimate, uniformity check) and one parser entry point. |
| S5 | Two read paths: full-resolution `daq_reader` (pressure analysis, screening peak table) and reduced preview text (screening plots, EWT, vent, flame). | Make every calculation use `daq_reader`; keep preview text for display only. |
| S6 | `aira_multi_role.py` and `ArchitectureFlowMap.jsx` are not used. | Remove (see the earlier file audit). |
| S7 | No continuous integration: tests run only when someone runs them. | GitHub Actions: backend unittest + vitest + eslint on every push (free for public repos). |
| S9 | **Fixed (after 4.0.12).** The default projects folder used to fall back to `<app>/Projects` inside the app folder, so replacing the app folder could delete projects. | `EXDA-Projects` is now created next to the app; older `<app>/Projects` with content is kept and flagged (`insideAppFolder`), with a warning on the Projects page; tests in `test_projects_root.py`. |
| S8 | Analysis endpoints catch `Exception` and return `{"error": str(e)}` with 500. | Map known errors (PressureAnalysisError, ValueError) to 400 and log the rest with a traceback. |

### Data-integrity review (2 December 2026)

Every path that writes project data was read: the save layer
(`project_store`), every save route, the workspace autosave and Save Now, the
tab pages' load and save, run renames, and project rename, copy and delete.

**Found safe.** Raw data is never written (Import only links files; run
folder renames are dry-run first, all-or-nothing, rolled back on failure and
logged). Tracked saves are atomic, copy the previous version to `History/`
and log the change. Saves send `baseVersion` (409 on outdated copies) and
respect the project lock (423). Gas Mixing keeps record history and
`archivedRecords` from the file on disk, never from the client, and refuses
to overwrite a file it cannot read. Checklist run snapshots are append-only.
A project renamed or deleted while another window has it open is not
recreated or split: that window's saves fail with "Project path not found".
`rename_run_metadata_references` writes nothing when a file cannot be read.

| # | Finding | Status / suggestion |
| --- | --- | --- |
| S10 | Save Now (also run by every plan autosave) re-saved Sensors and Cameras Mapping; if reading them failed, it saved an **empty mapping without `baseVersion`** and reported success. | **Fixed:** the read must succeed, else that mapping is not saved and the error is shown. |
| S11 | An unreadable plan file was skipped by `/get_project_state` without a message; the workspace opened an **empty plan** and autosave wrote it (no `baseVersion`, since the plan was never loaded). Same for `checklist_state.json`. Tracked saves overwrote unreadable files (History copy only). | **Fixed:** `UnreadableFileError` in `project_store`; `planProblems` / `checklistProblem` at open; the file is kept out of saves. Tests: `test_unreadable_json_file_is_never_replaced`, `test_damaged_plan_is_reported_at_open_and_never_saved_over`, `test_damaged_checklist_ticks_are_reported_and_kept`. |
| S12 | Pages that fail to load (DAQ Systems, Gas Mixing) can still save afterwards, without `baseVersion`. Gas Mixing then moves the other records to `archivedRecords` (kept); DAQ Systems replaces the list (old file in `History/`). Only after a load error, which the page shows. | Open (low). Disable saving on a page until its load has succeeded. |
| S13 | `/delete_project` archived any folder it was given, and did not check the project lock. | **Fixed:** project folders only (`require_project_folder`), 423 while another window holds the lock. Rename does not check the lock yet (safe for data, but the other window's unsaved typing is lost). |
| S14 | The workspace loads the newest plan file (mtime) but saves under the `planName` inside it. A plan file copied under a new name without changing `planName` makes saves go to the other file. Not the case in the current projects (one plan each, names match). | Open (low). Save to the file that was loaded, or warn when name and file differ. |
| S15 | Autosave and Save Now re-save DAQ and Gas Mixing from a fresh read; a page save at the same moment can get a "changed elsewhere" (409) message. No data is lost. | Open (low). Save Now could skip modules that are not open or not changed. |

F17 (Gas Mixing chamber prefill) and F18 (TPC5 values assumed when attributes
are missing), which could change recorded or screened values, were fixed
right after this review (section 6), followed by F19 (assumed units shown).

---

## 8. Verification today

### Test suites

| Suite | Files | Tests | Notes |
| --- | --- | ---: | --- |
| Backend unittest | 29 in [backend/tests/](../../backend/tests) | 258 | 4 skipped: need week-27 campaign data (not in the repository) |
| Frontend vitest | 23 in [frontend/tests/](../../frontend/tests) | 124 | Gas-mixing logic, technical skills list, Windows paths, units (incl. trigger detection), peak formatting, capabilities cloud, picker start folder, run data files, mappings, versions, formatting, path crumbs, Project Description, Project Team |
| End-to-end | 2 in [tests/e2e/](../../tests/e2e) | 19 | Playwright; start their own app on 5055/5175 with a temporary projects folder (a running EXDA is not used); need Playwright's Chromium (`npx playwright install chromium`) |
| Guide media | [docs/EXDA-User-Guide/tools/](../EXDA-User-Guide/tools) | – | Not a test, but it clicks through every MVP tab on synthetic data, so a broken flow shows up when the media are regenerated |
| Octave comparison | [backend/tests/scripts/comparison/](../../backend/tests/scripts/comparison) | – | Manual scripts writing CSVs to `backend/tests/results/` |

### What is independently verified

| Quantity | Reference | Agreement | Automated? |
| --- | --- | --- | --- |
| pMax, tMax (raw) | Octave, 1 fixture (2 series) | identical to 5 decimals | Yes (`test_octave_reference.py`, ±1e-5) |
| impulse (raw) | Octave | identical to 5 decimals (0.41089) | Yes (±1e-5) |
| pMax, impulse (filtered 20 Hz) | Octave `filtfilt` | pMax identical to 5 decimals (5.53381); impulse 5e-5 relative (0.41374 vs 0.41372) | Yes (≤ 1e-3 relative) |
| EWT peaks/energies | Octave toolbox | **disagree** (F6) | No |
| Gas mixing | – | hand values only in tests | – |
| Analytic pMax/impulse | triangle pulse (6.5, 17.0) | exact | Yes |
| Preview envelope max | true max of the synthetic signal | exact (the envelope keeps existing samples) | Yes |
| Peak in range | known spike inside the range, larger spike outside it | exact | Yes |

### Gaps

- **Fixed after 6.1.0: the comparison scripts no longer guess the unit.** The
  Python script, the Octave core (`verify_pressure_metrics_core.m`) and the
  Octave EWT script converted by magnitude (`|y| > 1000 → (y − 101325)/1000`),
  which the app no longer does. They now take the unit explicitly (`InputUnit`,
  `inputUnit`; the fixtures are kPa); the regenerated Octave files are
  unchanged, so the guess never applied to them. The Python script now
  computes the metrics exactly as the app does (`daq_reader` →
  `analyze_pressure_signal`), and `test_octave_reference.py` compares that with
  the stored Octave CSV on every test run.
- **Fixed after 6.1.0: repeated time stamps keep the file order.** The text
  reader sorted by time with a non-stable sort, so values at repeated time
  stamps (21 in the fixture) could swap, which changed the impulse (0.41093
  instead of 0.41089) and the filtered peak (5.53673 instead of 5.53381). The
  0.05 % "edge padding" difference to Octave reported here before was this
  sort. `data_parser` now sorts stably; real DAQ files (strictly increasing
  time) are not affected.
- **The in-app verification page compares live Python results with Octave
  results stored once** at fixed settings (20 Hz, order 4, 5%). Changing the
  settings on the page compares different things, and there is no pass/fail
  tolerance.
- **The Butterworth reference test runs again** (after 6.1.0). It read
  `Projects/VH2D-Project/...`, which no longer exists, so it was skipped; it
  now reads the same trace from the fixture
  `reference_data/experimental_data_001_clean.csv`, and a missing fixture is
  a failure, not a skip. It checks that the 20 Hz filter removes added
  35/70/120 Hz noise (error 0.24 of the unfiltered error; limit 0.5).
- **The fixture is coarse** (348 samples, about 794 Hz): too few to test
  filters near real DAQ rates (tens of kHz) or decimation effects.
- **Untested:** vent time (C7), flame speed (C9), the ppm conversion (C11),
  the absolute-pressure path against a reference, and the frontend–backend
  agreement for the calibration correction.
- **No CI yet (S7):** the counts above are from running the suites by hand
  on 26 November 2026.

---

## 9. Proposed verification test plan

Goal: each calculation has (a) analytic tests with exact answers, (b) an
independent reference with an agreed tolerance, run automatically, and
(c) property tests that catch whole classes of errors.

### 9.1 Layers

| Layer | What | Examples |
| --- | --- | --- |
| L1 Analytic | Inputs with closed-form answers | Triangle/rectangle pulse → exact impulse; Friedlander waveform `p(t)=Ps(1−t/td)e^(−bt/td)` → analytic impulse `Ps·td·(1/b − (1−e^(−b))/b²)`; sine at fc through filtfilt → gain 0.5 (−6 dB); gas mixing at hand-checked values (e.g. 16 vol.%, 101 325 Pa, 293.15 K, 1 m³ → m_H2 = 13.408 g; at 10 SLPM → 976.4 s) |
| L2 Reference | Same inputs through an independent implementation (Octave/MATLAB, or a second Python implementation written from the equations) | pMax/tMax/impulse/filter on 3–5 fixtures at several settings; gas mixing vs the MATLAB `AuxFcn_H2_MFC_FillCalculator_000` |
| L3 Properties | Relations that must hold for any input | Unit scaling: bar vs Pa input give identical kPa metrics; time shift: tMax shifts, pMax/impulse unchanged; offset: pMax shifts by the offset; linearity of the filter; EWT energies sum to 100%; gas mass ∝ P·V/T and ∝ x |
| L4 Regression | Real (anonymised) runs with stored expected results | Week-27 DAQ1 channel subset at full rate; fails if a refactor changes a result beyond tolerance |
| L5 Cross-language | One set of JSON test vectors used by pytest **and** vitest | Unit conversions, calibration correction, stale-input detection |

### 9.2 Tolerances

| Quantity | Tolerance | Why |
| --- | --- | --- |
| Gas mixing outputs | 1e-9 relative | Closed-form; only floating point |
| pMax, tMax raw | exact sample / 1e-12 | No arithmetic beyond max |
| Impulse | 1e-6 relative vs analytic (fine grid); 1e-4 vs Octave | Trapezoid differences at the end index |
| Filtered pMax | 1e-3 relative vs Octave | Edge padding differs (scipy `padlen` vs Octave) — or align padding and tighten |
| EWT peak frequencies | ± one frequency bin (fs/N) on synthetic tones | After F6 is fixed |

### 9.3 Suggested layout

```text
backend/tests/verification/
├── vectors/                 JSON test vectors (inputs + expected + tolerance)
│   ├── gas_mixing.json      shared with frontend/tests (L5)
│   ├── units.json
│   └── pressure_analytic.json
├── fixtures/                small signals (kPa, s) incl. one at a real DAQ rate
├── reference/               Octave/MATLAB outputs, regenerated by one script,
│                            each file stating the settings used
├── test_gas_mixing_reference.py
├── test_pressure_reference.py    parameterised over fixtures × settings
├── test_properties.py
└── regenerate_reference.sh       runs Octave and rewrites reference/
```

Rules for the reference files: each one records its inputs, settings,
tool and version; the comparison test reads the settings from the file
(so the in-app page and the tests compare like with like); and the Octave
scripts take units explicitly instead of guessing.

### 9.4 Order of work

1. Done after 6.1.0: F1, F4, F5, F10 and the audit items F17–F19.
2. Done after 6.1.0: the skipped Butterworth test uses its fixture, the
   comparison scripts state the unit, and the Octave pressure CSV is an
   automated tolerance test. Left: more fixtures (one at a real DAQ rate),
   settings recorded in the reference files, the EWT comparison after F6.
3. Add L1 analytic tests for impulse (incl. window-start sensitivity, F3) and
   the filter gain at the cutoff.
4. Decide the impulse start definition (F3) and the EWT input path (F2, F4);
   implement them with tests.
5. Move the calibration correction to the backend (F8) with shared vectors (L5).
6. Add CI (S7) so all of the above runs on every push.
7. Then extend the calculations (uncertainty for gas mixing, flame speed).

---

## 10. Running the tests

`npm run test:all` runs all backend tests, the frontend unit tests and the
end-to-end tests (until December 2026 it ran only the 8 calculation reference
tests of the backend). What each test file checks:
[tests/README.md](../../tests/README.md).

```bash
# backend (from the repository root); also: npm run test:backend:all
python3 -m unittest discover -s backend/tests -v

# frontend
npx vitest run --config frontend/vitest.config.js

# lint
npx eslint --config frontend/eslint.config.js frontend

# end-to-end (starts its own app on 5055/5175; first time: npx playwright install chromium)
npm run test:e2e

# Octave comparison (writes backend/tests/results/*.csv)
bash backend/tests/run_octave_verification.sh
bash backend/tests/run_octave_ewt_verification.sh
```

Tests never write to project folders; they use temporary folders. Tests that
need real campaign data skip when it is not present.

### Regenerating the user-guide media

Run a separate test copy of the app on other ports, so a running EXDA
(5077/5173) is never touched. The end-to-end tests use the same ports, so do
not run both at the same time. Then generate the synthetic demo projects
and record the media:

```bash
# 1. synthetic demo projects (no real campaign data)
python3 docs/EXDA-User-Guide/tools/make_demo_project.py /tmp/EXDA-Demo

# 2. test copy of the app on 5055/5175, using the demo as projects folder
EXDA_BACKEND_PORT=5055 EXDA_FRONTEND_PORT=5175 EXDA_PROJECTS_ROOT=/tmp/EXDA-Demo/EXDA-Projects python3 backend/app.py &
EXDA_BACKEND_PORT=5055 npx vite --config frontend/vite.config.js --port 5175 &

# 3. screenshots + videos (all sections, or name some: plan gas-mixing …)
EXDA_URL=http://localhost:5175 CHROME_PATH=/snap/bin/chromium \
  node docs/EXDA-User-Guide/tools/record_guide_media.mjs /tmp/EXDA-Demo

# 4. Word version (each release also rebuilds it; needs python-docx)
node scripts/run-python.mjs docs/EXDA-User-Guide/build_userguide_docx.py
```

Raw recordings go to `docs/EXDA-User-Guide/tools/.raw-videos/` (ignored by
git). The recorder needs Playwright's ffmpeg (`npx playwright install ffmpeg`)
and the system `ffmpeg`.
