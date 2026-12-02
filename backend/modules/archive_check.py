"""What to check before a project is archived (roadmap 9f). Read-only.

Reports: for each export (Metadata Report, Plan, DAQ Systems, Sensors Mapping,
Cameras Mapping, Gas Mixing) and each format (PDF, CSV), the latest exported
file and whether it is missing or outdated, i.e. older than the last change of
the data it shows. The time of an export comes from its file name
(<stem>_YYYY-MM-DD_HHMMSS, local time); the time of a change comes from
History/change_log.jsonl, so saves that changed nothing do not count, and
neither do format updates by EXDA (every change an empty field added).

Runs: runs still open (not done, not canceled) and runs without the metadata
a run needs (H2 %, ignition, vent, a data file; preparation runs need none).
"""

from __future__ import annotations

import json
import os
import re
from datetime import datetime

from modules import project_manager, project_store

FORMATS = ("pdf", "csv")
# kind, label, folder, stem template ({project} or {plan}), source files
EXPORTS = (
    ("metadata", "Metadata Report", "Reports", "{project}_Metadata_Report", None),
    ("plan", "Plan", "Plan", "{plan}", ("{planfile}",)),
    ("daq", "DAQ Systems", "Reports", "{project}_DAQ_Systems", ("Reports/daq_systems.json",)),
    ("sensors", "Sensors Mapping", "Reports", "{project}_Sensors_Mapping", ("Reports/sensors_mapping.json",)),
    ("cameras", "Cameras Mapping", "Reports", "{project}_Cameras_Mapping", ("Reports/cameras_mapping.json",)),
    ("gas", "Gas Mixing", "Reports", "{project}_Gas_Mixing", ("Reports/gas_mixing.json",)),
)
# The Metadata Report combines these.
METADATA_SOURCES = (
    "{planfile}", "Plan/project_description.json", "Reports/daq_systems.json",
    "Reports/sensors_mapping.json", "Reports/cameras_mapping.json", "Reports/gas_mixing.json",
    "Reports/equipment.json",
)
_STAMP = re.compile(r"_(\d{4}-\d{2}-\d{2}_\d{6})(?:_\d+)?\.(pdf|csv)$", re.IGNORECASE)
_EMPTY_VALUES = {"", "null", "[]", "{}", '""'}


def _is_content_change(entry):
    """False for EXDA's own format updates (every change an empty field added)."""
    changes = entry.get("changes") or []
    if entry.get("changesTruncated") or not changes:
        return True
    return not all(c.get("kind") == "added" and str(c.get("new", "")).strip() in _EMPTY_VALUES for c in changes)


def last_changes(project_root):
    """{relative file: epoch seconds of its last real content change} from the change log."""
    path = os.path.join(project_root, project_store.HISTORY_DIRNAME, project_store.CHANGE_LOG_FILENAME)
    latest = {}
    if not os.path.isfile(path):
        return latest
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            rel = entry.get("file")
            kind = str(entry.get("kind") or "")
            if not rel or not (kind.startswith("created") or kind.startswith("modified")):
                continue
            if not _is_content_change(entry):
                continue
            try:
                when = datetime.fromisoformat(str(entry.get("timestamp"))).timestamp()
            except (TypeError, ValueError):
                continue
            latest[rel] = max(when, latest.get(rel, 0.0))
    return latest


def _latest_export(folder, stem, fmt):
    """(file name, epoch) of the newest <stem>_<stamp>.<fmt> in folder, or None."""
    if not os.path.isdir(folder):
        return None
    best = None
    for name in os.listdir(folder):
        if not name.lower().startswith(stem.lower() + "_") or not name.lower().endswith("." + fmt):
            continue
        match = _STAMP.search(name)
        if not match or name[: match.start()].lower() != stem.lower():
            continue
        try:
            when = datetime.strptime(match.group(1), "%Y-%m-%d_%H%M%S").timestamp()  # local time
        except ValueError:
            continue
        if best is None or when > best[1]:
            best = (name, when)
    return best


def _iso(epoch):
    return datetime.fromtimestamp(epoch).astimezone().isoformat(timespec="seconds") if epoch else None


def _plan(project_root):
    plan_path = project_manager._latest_plan_file(os.path.join(project_root, "Plan"))
    if not plan_path:
        return None, None
    try:
        with open(plan_path, "r", encoding="utf-8-sig") as handle:
            data = json.load(handle)
    except Exception:
        return plan_path, None
    return plan_path, data if isinstance(data, dict) else None


def _missing_metadata(exp):
    meta = exp.get("meta") or {}
    if meta.get("isPreparation"):
        return False
    files = meta.get("dataFiles")
    return not (meta.get("h2") and meta.get("ignition") and meta.get("vent") and isinstance(files, list) and files)


def check(project_root, stem_for):
    """Archive check. stem_for(text, fallback) must be the export name rule
    (routes.state._sanitize_export_stem), so names match the exports exactly."""
    project_name = os.path.basename(project_root.rstrip("/\\")) or "Project"
    plan_path, plan = _plan(project_root)
    plan_rel = f"Plan/{os.path.basename(plan_path)}" if plan_path else None
    plan_name = (plan or {}).get("planName") or (os.path.splitext(os.path.basename(plan_path))[0] if plan_path else "")
    changes = last_changes(project_root)

    def source_time(sources):
        times = []
        for template in sources:
            rel = plan_rel if template == "{planfile}" else template
            if rel and rel in changes:
                times.append(changes[rel])
        return max(times) if times else None

    reports = []
    for kind, label, folder_name, stem_template, sources in EXPORTS:
        if kind == "plan" and not plan_path:
            continue
        stem = stem_for(stem_template.format(project=project_name, plan=plan_name),
                        "Experiment_Plan" if kind == "plan" else label.replace(" ", "_"))
        changed = source_time(METADATA_SOURCES if sources is None else sources)
        for fmt in FORMATS:
            latest = _latest_export(os.path.join(project_root, folder_name), stem, fmt)
            if latest is None:
                state = "missing"
            elif changed is not None and changed > latest[1] + 1:
                state = "outdated"
            else:
                state = "ok"
            reports.append({
                "kind": kind,
                "label": label,
                "format": fmt,
                "folder": folder_name,
                "latestFile": latest[0] if latest else None,
                "latestAt": _iso(latest[1]) if latest else None,
                "dataChangedAt": _iso(changed),
                "state": state,
            })

    experiments = [e for e in ((plan or {}).get("experiments") or []) if isinstance(e, dict)]
    open_runs = [str(e.get("name") or "") for e in experiments
                 if not e.get("done") and not (e.get("meta") or {}).get("isCanceled")]
    missing = [str(e.get("name") or "") for e in experiments if _missing_metadata(e)]
    problems = [r for r in reports if r["state"] != "ok"]
    return {
        "reports": reports,
        "runs": {"total": len(experiments), "open": open_runs, "missingMetadata": missing},
        "warningCount": len(problems) + len(open_runs) + len(missing),
        "archived": project_store.archived_status(project_root),
    }


def summary(result):
    """Short record for the change log when the project is archived."""
    return {
        "reportsMissing": [f"{r['label']} {r['format'].upper()}" for r in result["reports"] if r["state"] == "missing"],
        "reportsOutdated": [f"{r['label']} {r['format'].upper()}" for r in result["reports"] if r["state"] == "outdated"],
        "openRuns": len(result["runs"]["open"]),
        "runsMissingMetadata": len(result["runs"]["missingMetadata"]),
    }
