# EXDA tests

What is tested, where the tests are, and how to run them. All tests use
temporary folders and synthetic data; they never touch a real project or a
running EXDA.

## Commands

| Command | Runs | Count |
| --- | --- | ---: |
| `npm run test:all` (also `npm test`) | Full backend suite, frontend unit tests, end-to-end tests | 258 + 124 + 19 |
| `npm run test:backend:all` | Every backend test (`unittest discover -s backend/tests`) | 258 (4 skipped) |
| `npm run test:backend` | Only the calculation reference tests (quick check) | 8 |
| `npm run test:frontend` | Frontend unit tests (vitest) | 124 |
| `npm run test:e2e` | End-to-end tests (Playwright) | 19 |
| `npm run lint` | ESLint on the frontend | – |
| `npm run test:report` | Opens the last Playwright HTML report | – |

Counts as of December 2026. Run the tests and lint before calling a change
done. `test:all` ran only the 8 calculation reference tests of the backend
until December 2026; it now runs the full backend suite.

**Skipped tests** (4) need week-27 campaign files, which are not in the
repository: the gas-mixing consistency report, the H2S logs, the DAQ-1 file at
full resolution and the ignition-time candidates. They are skipped, not
failed, when that data is missing. Test data that belongs to the tests (for
example the pressure trace in `backend/tests/reference_data/`) is in the
repository, so those tests always run.

**End-to-end tests** start their own backend (port 5055) and frontend (5175)
with a temporary projects folder (`playwright.config.ts`); a running EXDA on
5077/5173 is never used. First time: `npx playwright install chromium`.
Output goes to `test-report-results/`.

## Backend (`backend/tests/`, unittest)

| File | Tests | What it checks |
| --- | ---: | --- |
| `test_calculations_reference.py` | 8 | Pressure metrics (pMax, tMax, impulse) at several cutoffs, the 20 Hz Butterworth filter removes added 35/70/120 Hz noise from a measured trace, API results equal module results, plot interpolation is display only, EWT result shape, waveform parsing |
| `test_octave_reference.py` | 3 | EXDA's pMax, tMax and impulse equal the stored Octave reference (raw to 5 decimals, filtered within 0.1 %); repeated time stamps keep the file order |
| `test_pressure_processing.py` | 13 | Pressure analysis at full resolution, explicit units (file header wins), absolute/gauge with the run's P0, baseline, recorded processing |
| `test_signal_reduction.py` | 18 | Plot reduction keeps every peak and clipping (min/max envelope), true sample count and rate; TPC5 files without timing or scaling attributes are refused; where each channel unit comes from |
| `test_ewt_full_resolution.py` | 7 | EWT reads the file at full resolution, filtered decimation (no folded frequencies), unit from the file, time window; a failing second EWT pass gives a warning, not a crash |
| `test_screening_peaks.py` | 7 | Peak table: required time range, max and time of max from every sample |
| `test_channel_units.py` | 4 | Unit from a channel name only by whole words ("Signal" is not a trigger) |
| `test_h2s_bga.py` | 6 | H2S logs split into recordings (never joined), BGA columns in ppm |
| `test_gas_mixing.py` | 18 | Gas mixing: required inputs, record history and archive, read-only consistency check |
| `test_project_store.py` | 13 | Atomic saves, previous versions in History/, change log, unreadable files never overwritten, damaged plan reported at open, delete only project folders |
| `test_archive.py` | 5 | Archive check (reports missing, ok, outdated; format updates ignored; runs), archive date and history, read-only while archived, unarchive only with a name and a reason, all-runs-done stays editable |
| `test_concurrency.py` | 14 | Outdated copies refused (409), one writer per project (423) |
| `test_rename_runs.py` | 4 | Run-folder renames: preview, all-or-nothing, logged |
| `test_checklist_and_overrides.py` | 3 | Checklist snapshot per run; run overrides follow renames |
| `test_checklist_definition.py` | 10 | Editable checklist per project, neutral template for new projects |
| `test_equipment.py` | 9 | Equipment & Setup list: no file until started, validation, ticks kept |
| `test_project_description.py` | 18 | Project description fields, schema, suggestions |
| `test_project_team.py` | 21 | Project team: members, roles, days on site, Responsible line |
| `test_skills_catalog.py` | 7 | Team list of technical skills |
| `test_diagrams.py` | 10 | Reference diagrams per tab belong to the project, added files never replace others |
| `test_procedures.py` | 9 | Safety procedures listing and opening project items |
| `test_project_sources.py` | 2 | Other projects to copy from: read-only, current project left out |
| `test_projects_root.py` | 12 | Projects folder outside the app folder, standard folders |
| `test_folder_picker.py` | 16 | Folder picker and project search |
| `test_raw_data_listing.py` | 3 | Raw data paths always with "/" (Windows) |
| `test_report_filenames.py` | 6 | Exports get a timestamped name and never overwrite an earlier one |
| `test_run_metadata.py` | 4 | Informational project path; actual ignition time |
| `test_health.py` | 2 | `/exda_health` identifies EXDA for the launchers |
| `test_ai_models.py` | 6 | AiRA lists only installed models, local ones first and cloud ones marked; an Ollama cloud quota error or a retired model gives a clear message (Ollama mocked) |

Data and scripts: reference inputs in `backend/tests/reference_data/`, result
exports in `backend/tests/results/`, Octave and Python comparison scripts in
`backend/tests/scripts/comparison/`, auxiliary scripts in
`backend/tests/scripts/auxiliary/python/`. The calculation definitions they
check are in [backend/VERIFICATION.md](../backend/VERIFICATION.md).

## Frontend (`frontend/tests/`, vitest)

| File | Tests | What it checks |
| --- | ---: | --- |
| `gas-mixing-logic.test.js` | 19 | Stale results, calculation request, pressure units, dosage model, chamber geometry never assumed |
| `project-team.test.js` | 12 | Campaign dates, days on site, order, role suggestions |
| `plan-view.test.js` | 5 | Plan: campaign window of the schedule, runs outside it, run filters (open, errors, missing metadata) |
| `capability-cloud.test.js` | 8 | Capabilities cloud on the Projects page |
| `mapping-validation.test.js` | 8 | Sensor and camera record validation |
| `checklist-definition.test.js` | 7 | Checklist editing helpers, copy with new ids |
| `picker-start.test.js` | 6 | Folder picker start folder |
| `project-description.test.js` | 6 | Project description helpers |
| `pressure-processing.test.js` | 5 | Unit conversion without a fixed 101325 Pa offset |
| `units-trigger.test.js` | 5 | Trigger channels in the peak table; unit origin badges |
| `coordinate-origins.test.js` | 4 | Coordinate origins come from the project |
| `equipment.test.js` | 4 | Equipment list helpers, travel-mode step |
| `file-versions.test.js` | 4 | Stored file versions for the outdated-copy check |
| `path-crumbs.test.js` | 4 | Folder picker path helpers |
| `run-files.test.js` | 4 | Run card data files |
| `shared-fetch.test.js` | 4 | Identical reads shared, cleared after a change |
| `skills-catalog.test.js` | 4 | Technical skills list |
| `formatting.test.js` | 3 | Output formatting |
| `recent-projects.test.js` | 3 | Recent projects list |
| `windows-paths.test.js` | 3 | Windows paths |
| `backend-url.test.js` | 2 | Backend address |
| `path-text.test.js` | 2 | Paths wrap only at separators |
| `peak-format.test.js` | 2 | Peak table number format |

## End-to-end (`tests/e2e/`, Playwright)

- `app-workflow-and-api.spec.ts` (15): home page and shortcuts overlay, all
  workspace tabs, navigation, API smoke tests (directories, projects overview,
  project state, pressure analysis and plot aggregation, invalid requests
  refused, AI endpoints), no console errors, desktop and tablet layouts.
- `import-data-selection.spec.ts` (4): Import Data file queue (pressure and
  flame files, only files selectable, queue and selector in sync).

## Octave and Python comparisons (manual)

| Command | Writes |
| --- | --- |
| `npm run test:octave` | `backend/tests/results/pressure_metrics_octave.csv` |
| `python3 backend/tests/scripts/comparison/python/verify_pressure_metrics_python.py` | `backend/tests/results/pressure_metrics_python.csv` |
| `npm run test:ewt:octave` | EWT reference for the Verification page |

These regenerate the reference files; they need Octave and are not part of
`test:all`. The pressure reference is checked automatically on every run by
`test_octave_reference.py`; rerun `npm run test:octave` only when the
fixtures or the metric definitions change. The scripts take the unit
explicitly (the fixtures are kPa). The EWT comparison stays manual until
finding F6 (Python and Octave EWT disagree) is resolved. See the Developer
Overview, section 8, for what is and is not independently verified.
